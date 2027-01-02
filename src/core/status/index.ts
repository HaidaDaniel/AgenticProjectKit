import { continuation, type Continuation } from "../tasks/review-continuation.js";
import { countLiveWorktreeRegistrations, LIFECYCLE_WORKTREE_WARNING, MAX_LIFECYCLE_RECOVERY_WORKTREES, MAX_LIFECYCLE_WORKTREES, readLifecycleWriterProtocolWarning, readPendingLifecycleRemoval, type PendingLifecycleRemovalView } from "../repository/lifecycle-sources.js";
import { DiagnosticSnapshotError, HomeDirectoryActivity, withDiagnosticSnapshot, type TaskDiagnosticSnapshot } from "../tasks/diagnostics.js";
import { constants } from "node:fs";
import { lstat, open, opendir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { readRunLog, REASON_DISPLAY_LIMIT, summarizeReasonText, type RunLogEvent } from "../agents/index.js";
import { syncAgentExports } from "../sync/index.js";
import {
  buildTaskProvenance,
  evaluateTaskCompletionGate,
  parseTaskMarkdown,
  selectNextTaskWithAdmission,
  type ProjectTask,
  type ProjectTaskFile,
  type TaskCompletionGateResult,
  type TaskProvenance,
  TASK_STATES,
  type TaskState,
} from "../tasks/index.js";
import { TASK_EVIDENCE_LOCK_PATH } from "../tasks/evidence.js";
import { inspectLocalMutationLock, renderLocalLockInspection } from "../tasks/lock.js";
import { detectRepositoryRelocation, listCommonGitWorktreeInventory, listWorkspaceStatuses } from "../workspaces/index.js";

const MAX_ACTIVE_TASKS = 32;
const MAX_STATUS_BLOCKERS = 8;

export interface ActiveTaskStatus {
  [continuation]?: Continuation["phase"];
  id: string;
  title: string;
  state: TaskState;
  owner: string;
  risk: ProjectTask["risk"];
  policy: {
    classifications: string[];
    verification: "required" | "optional";
    scope: "required" | "not-required";
    review: "none" | "lightweight" | "independent";
    evidence: "required" | "not-required";
    evidenceCategories: string[];
  };
  dependencies: {
    ready: string[];
    blocked: string[];
  };
  verification: {
    required: number;
    passed: number;
    failed: number;
    pending: number;
    missing: number;
    stale: number;
    unknown: number;
  };
  scope: {
    status: "pass" | "fail" | "not-started" | "unavailable";
    changed: number;
    outOfScope: number;
    forbidden: number;
  };
  review: {
    status: "current" | "stale" | "unknown" | "missing" | "not-required";
    reviewer?: string;
    outcome?: string;
    reason: string;
    budget?: {
      maxReviewPasses: number;
      passesUsed: number;
      grantedPasses: number;
      effectiveMaxReviewPasses: number;
      exhausted: boolean;
      maxFrontierReviewPasses: number;
      frontierPassesUsed: number;
      maxFrontierRuns: number;
      frontierRunsUsed: number;
      frontierExhausted: boolean;
    };
    decision?: {
      decision: string;
      actor: string;
      freshness: string;
      evidenceId: string;
      resolvedBlocker?: string;
    };
  };
  evidence: {
    total: number;
    current: number;
    stale: number;
    unknown: number;
  };
  gate: {
    status: "pass" | "blocked" | "unavailable";
    blockers: string[];
  };
  provenance: {
    baselineId?: string;
    candidateId: string;
    worktreeId: string;
    runs: number;
    changedFiles: number;
    completion: "pass" | "stale" | "none";
  };
  nextAction: string;
  humanDecisionRequired: boolean;
  diagnostics: string[];
}

export interface StatusSummary {
  mode: string;
  config: "ok" | "missing";
  taskCounts: Record<TaskState, number>;
  archived: number;
  nextTask?: {
    id: string;
    title: string;
  };
  generated: {
    current: number;
    missing: number;
    stale: number;
  };
  latestRun?: RunLogEvent;
  activeTasks: ActiveTaskStatus[];
  /** Unresolved workspace removal (one at a time per repository). */
  pendingRemoval?: PendingLifecycleRemovalView;
  warnings: string[];
  coverage?: {
    selected: number;
    omitted: number;
    omittedActionable: number;
    inventoryComplete: boolean;
  };
}

// Diagnostic-only inventory: lifecycle commands retain the canonical strict parser.
// Bounds apply to enumeration and each read; counts are explicitly partial if hit.
const MAX_STATUS_DIRECTORY_ENTRIES = 10_000;
const MAX_STATUS_TASK_BYTES = 1024 * 1024;

export async function readStatusTaskInventory(rootDirectory: string, taskDirectory: string, diagnosticSnapshot?: TaskDiagnosticSnapshot) {
  diagnosticSnapshot?.assertLocation(rootDirectory, taskDirectory);
  const scan = async () => {
    const diagnostics: string[] = [];
    let failures = 0;
    const problem = (message: string) => {
      failures += 1;
      if (diagnostics.length < MAX_STATUS_BLOCKERS) diagnostics.push(`task parse warning: ${capStatusText(message)}`);
    };
    const readDirectory = async (directory: string): Promise<ProjectTaskFile[]> => {
      const files: ProjectTaskFile[] = [];
      try {
        const entries = await opendir(directory);
        let count = 0;
        for await (const entry of entries) {
          if (++count > MAX_STATUS_DIRECTORY_ENTRIES) {
            problem(`${directory}: directory entry limit exceeded`);
            break;
          }
          if (!entry.name.endsWith(".md")) continue;
          const path = join(directory, entry.name);
          try {
            const bytes = async () => {
              const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
              try {
                const info = await handle.stat();
                if (!info.isFile() || info.size > MAX_STATUS_TASK_BYTES) throw new Error("task is not a regular file within the 1 MiB read limit");
                const buffer = Buffer.alloc(MAX_STATUS_TASK_BYTES + 1);
                let size = 0;
                while (size < buffer.length) {
                  const { bytesRead } = await handle.read(buffer, size, buffer.length - size, null);
                  if (bytesRead === 0) break;
                  size += bytesRead;
                }
                if (size > MAX_STATUS_TASK_BYTES) throw new Error("task exceeds the 1 MiB read limit");
                return buffer.subarray(0, size);
              } finally { await handle.close(); }
            };
            const content = await (diagnosticSnapshot?.readBytes(rootDirectory, path, bytes) ?? bytes());
            if (content.length > MAX_STATUS_TASK_BYTES) throw new Error("task exceeds the 1 MiB read limit");
            const parse = async () => ({ path, task: parseTaskMarkdown(content.toString("utf8")) });
            files.push(await (diagnosticSnapshot?.memo(rootDirectory, `task-file:${resolve(path)}`, parse) ?? parse()));
          } catch (error: unknown) {
            problem(`${path}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
          }
        }
      } catch (error: unknown) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) {
          problem(`${directory}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      return files.sort(compareTaskFiles);
    };
    const active = await readDirectory(join(rootDirectory, taskDirectory));
    const archived = await readDirectory(join(rootDirectory, taskDirectory, "archive"));
    if (failures > 0) diagnostics.push(`task inventory incomplete (${failures} read/parse failures); counts cover parsed tasks only; next task unknown; gates unavailable`);
    return { active, archived, diagnostics, complete: failures === 0 };
  };
  return diagnosticSnapshot ? diagnosticSnapshot.memo(rootDirectory, "status-inventory", scan) : scan();
}

function compareTaskFiles(left: ProjectTaskFile, right: ProjectTaskFile): number {
  // Match canonical numeric-ID ordering, including leading-zero IDs.
  const leftId = Number.parseInt(left.task.id, 10);
  const rightId = Number.parseInt(right.task.id, 10);
  const byId = (Number.isNaN(leftId) ? Number.MAX_SAFE_INTEGER : leftId)
    - (Number.isNaN(rightId) ? Number.MAX_SAFE_INTEGER : rightId);
  return byId || left.path.localeCompare(right.path);
}



function emptyTaskCounts(): Record<TaskState, number> {
  return Object.fromEntries(TASK_STATES.map((state) => [state, 0])) as Record<TaskState, number>;
}

function duplicateTaskIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const id of ids) {
    if (seen.has(id)) {
      duplicates.add(id);
    }
    seen.add(id);
  }

  return [...duplicates].sort();
}

async function localLockWarnings(rootDirectory: string, taskDirectory: string): Promise<string[]> {
  const [taskLock, evidenceLock] = await Promise.all([
    inspectLocalMutationLock(join(rootDirectory, taskDirectory, ".apk.lock")),
    inspectLocalMutationLock(join(rootDirectory, TASK_EVIDENCE_LOCK_PATH)),
  ]);
  const locks = [["task", taskLock], ["evidence", evidenceLock]] as const;
  return locks
    .filter(([, inspection]) => inspection.state !== "absent")
    .map(([label, inspection]) => `${label} lock: ${renderLocalLockInspection(inspection)}`);
}

function capStatusText(value: string, maxLength = REASON_DISPLAY_LIMIT): string {
  return summarizeReasonText(value, maxLength);
}

function taskDependencies(
  task: ProjectTask,
  ready: readonly string[],
): ActiveTaskStatus["dependencies"] {
  const readySet = new Set(ready);
  return {
    ready: [...ready].sort(),
    blocked: task.dependsOn.filter((dependency) => !readySet.has(dependency)).sort(),
  };
}

function verificationStatus(gate: TaskCompletionGateResult): ActiveTaskStatus["verification"] {
  return {
    required: gate.verification.length,
    passed: gate.verification.filter((check) => check.result === "pass" && check.freshness === "current").length,
    failed: gate.verification.filter((check) => check.result === "fail" || check.result === "changes_requested").length,
    pending: gate.verification.filter((check) => check.result === "pending" || check.result === "unavailable" || check.result === "not-run").length,
    missing: gate.verification.filter((check) => check.result === "missing" && check.freshness === "missing").length,
    stale: gate.verification.filter((check) => check.freshness === "stale").length,
    unknown: gate.verification.filter((check) => check.freshness === "unknown").length,
  };
}

function provenanceStatus(provenance: TaskProvenance | undefined, gate: TaskCompletionGateResult): ActiveTaskStatus["provenance"] {
  if (!provenance) {
    return {
      baselineId: gate.attribution?.baselineId,
      candidateId: gate.subject.candidateId,
      worktreeId: gate.subject.worktreeId,
      runs: 0,
      changedFiles: gate.changedFiles.length,
      completion: "none",
    };
  }
  return {
    baselineId: provenance.baseline?.baselineId,
    candidateId: provenance.currentSubject.candidateId,
    worktreeId: provenance.currentSubject.worktreeId,
    runs: provenance.runs.length,
    changedFiles: provenance.taskAttributedFiles.length,
    completion: provenance.completion
      ? provenance.completion.currentFreshness === "current" ? "pass" : "stale"
      : "none",
  };
}

function evidenceStatus(provenance: TaskProvenance | undefined): ActiveTaskStatus["evidence"] {
  if (!provenance) return { total: 0, current: 0, stale: 0, unknown: 0 };
  return {
    total: provenance.evidence.length,
    current: provenance.evidence.filter((record) => record.freshness === "current").length,
    stale: provenance.evidence.filter((record) => record.freshness === "stale").length,
    unknown: provenance.evidence.filter((record) => record.freshness === "unknown").length,
  };
}

function requiresHumanDecision(gate: TaskCompletionGateResult): boolean {
  if (gate[continuation]) return gate[continuation].phase === "blocked";
  const budget = gate.review.budget;
  if (!budget) return false;
  const decision = gate.review.decision;
  const accepted = decision?.freshness === "current"
    && (decision.decision === "accept-current" || decision.decision === "grant-review-passes");
  if (accepted) return false;
  const passing = gate.review.freshness === "current" && gate.review.outcome === "pass";
  if (budget.exhausted && !passing) return true;
  return budget.passesUsed > budget.effectiveMaxReviewPasses
    || (budget.frontierPassesUsed !== Number.MAX_SAFE_INTEGER
      && (budget.frontierPassesUsed > budget.maxFrontierReviewPasses
        || (budget.frontierPassesUsed >= budget.maxFrontierReviewPasses && !passing)))
    || (budget.frontierRunsUsed !== Number.MAX_SAFE_INTEGER
      && (budget.frontierRunsUsed > budget.maxFrontierRuns
        || (budget.frontierRunsUsed >= budget.maxFrontierRuns && !passing)));
}

function nextTaskAction(
  task: ProjectTask,
  gate: TaskCompletionGateResult,
  dependencies: ActiveTaskStatus["dependencies"],
): string {
  if (task.state === "todo") {
    return dependencies.blocked.length > 0
      ? `wait for dependencies: ${dependencies.blocked.join(",")}`
      : "claim with --owner <agent-id>";
  }
  if (task.state === "blocked") {
    return gate.blockers.length > 0
      ? `resolve: ${capStatusText(gate.blockers[0])}`
      : "review blockers and reopen task";
  }
  if (gate.passed) {
    return `mark done with --owner ${task.owner}`;
  }
  const phase = gate[continuation]?.phase;
  if (phase) {
    const inspect = `apk task continuation ${task.id}`;
    switch (phase) {
      case "fix": return `issue the authorized fix as ${task.owner} after checking ${inspect}`;
      case "verify": return `verify the repair with apk task verify ${task.id} --owner ${task.owner} --profile all`;
      case "review": return `issue the authorized independent review after checking ${inspect}`;
      case "fix-issued":
      case "review-issued": return `recover the reserved ${phase === "fix-issued" ? "fix" : "review"} run with ${inspect}`;
      case "blocked": return `hold for operator inspection with ${inspect}`;
      case "passed": return `resolve the remaining gate blockers for ${task.id}`;
    }
  }
  if (gate.review.freshness === "current" && gate.review.outcome !== undefined && gate.review.outcome !== "pass") {
    return `run fixer for ${task.id}`;
  }
  if (gate.verification.some((check) => check.result !== "pass" || check.freshness !== "current")) {
    return `run verification for ${task.id}`;
  }
  if (gate.review.freshness !== "current" && gate.review.reason !== "independent review is not required") {
    return `request independent review for ${task.id}`;
  }
  if (gate.outOfScopeFiles.length > 0 || gate.forbiddenTouchedFiles.length > 0) {
    return `fix file scope for ${task.id}`;
  }
  return gate.blockers.length > 0
    ? `resolve: ${capStatusText(gate.blockers[0])}`
    : `inspect gate for ${task.id}`;
}

async function summarizeActiveTask(
  rootDirectory: string,
  taskDirectory: string,
  file: ProjectTaskFile,
  warnings: string[],
  inventoryComplete = true,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<ActiveTaskStatus> {
  const changedFiles = file.task.state === "todo" ? [] : undefined;
  let gate: TaskCompletionGateResult;
  try {
    if (!inventoryComplete) throw new Error("task inventory incomplete; gate unavailable");
    gate = await evaluateTaskCompletionGate({
      rootDirectory,
      taskDirectory,
      taskId: file.task.id,
      changedFiles,
      diagnosticSnapshot,
    });
  } catch (error: unknown) {
    const message = capStatusText(error instanceof Error ? error.message.split("\n")[0] : String(error));
    diagnosticSnapshot?.markIncomplete();
    warnings.push(`task status warning: ${file.task.id}: gate unavailable: ${message}`);
    return {
      id: file.task.id,
      title: file.task.title,
      state: file.task.state,
      owner: file.task.owner,
      risk: file.task.risk,
      policy: {
        classifications: [],
        verification: "required",
        scope: "not-required",
        review: "none",
        evidence: "not-required",
        evidenceCategories: [],
      },
      dependencies: { ready: [], blocked: [...file.task.dependsOn] },
      verification: { required: 0, passed: 0, failed: 0, pending: 0, missing: 0, stale: 0, unknown: 0 },
      scope: { status: "unavailable", changed: 0, outOfScope: 0, forbidden: 0 },
      review: { status: "unknown", reason: message },
      evidence: { total: 0, current: 0, stale: 0, unknown: 0 },
      gate: { status: "unavailable", blockers: [message] },
      provenance: {
        candidateId: "unavailable",
        worktreeId: "unavailable",
        runs: 0,
        changedFiles: 0,
        completion: "none",
      },
      nextAction: `inspect task ${file.task.id} status error`,
      humanDecisionRequired: false,
      diagnostics: [message],
    };
  }

  let provenance: TaskProvenance | undefined;
  if (file.task.state !== "todo") {
    try {
      provenance = await buildTaskProvenance(rootDirectory, taskDirectory, file.task.id, diagnosticSnapshot);
    } catch (error: unknown) {
      const message = capStatusText(error instanceof Error ? error.message.split("\n")[0] : String(error));
      diagnosticSnapshot?.markIncomplete();
      warnings.push(`task provenance warning: ${file.task.id}: ${message}`);
    }
  }
  const dependencies = taskDependencies(file.task, gate.dependencies);
  const verification = verificationStatus(gate);
  const scopeStatus = file.task.state === "todo"
    ? "not-started"
    : !gate.comparisonKnown
      ? "unavailable"
    : gate.outOfScopeFiles.length > 0 || gate.forbiddenTouchedFiles.length > 0 ? "fail" : "pass";
  return {
    id: file.task.id,
    title: file.task.title,
    state: file.task.state,
    owner: file.task.owner,
    risk: file.task.risk,
    policy: {
      classifications: [...gate.policy.classifications],
      verification: gate.policy.requirements.automatedVerification ? "required" : "optional",
      scope: gate.policy.requirements.scope ? "required" : "not-required",
      review: gate.policy.requirements.independentReview ? gate.policy.requirements.reviewLevel : "none",
      evidence: gate.policy.requirements.evidenceRequired ? "required" : "not-required",
      evidenceCategories: [...gate.policy.requirements.evidenceCategories],
    },
    dependencies,
    verification,
    scope: {
      status: scopeStatus,
      changed: gate.changedFiles.length,
      outOfScope: gate.outOfScopeFiles.length,
      forbidden: gate.forbiddenTouchedFiles.length,
    },
    review: {
      status: !gate.policy.requirements.independentReview ? "not-required" : gate.review.freshness,
      ...(gate.review.reviewer ? { reviewer: gate.review.reviewer } : {}),
      ...(gate.review.outcome ? { outcome: gate.review.outcome } : {}),
      reason: gate.review.reason,
      ...(gate.review.budget ? { budget: gate.review.budget } : {}),
      ...(gate.review.decision ? {
        decision: {
          decision: gate.review.decision.decision,
          actor: gate.review.decision.actor,
          freshness: gate.review.decision.freshness,
          evidenceId: gate.review.decision.evidenceId,
          ...(gate.review.decision.resolvedBlocker ? { resolvedBlocker: gate.review.decision.resolvedBlocker } : {}),
        },
      } : {}),
    },
    evidence: evidenceStatus(provenance),
    gate: {
      status: gate.passed ? "pass" : "blocked",
      blockers: gate.blockers.slice(0, MAX_STATUS_BLOCKERS).map((blocker) => capStatusText(blocker)),
    },
    provenance: provenanceStatus(provenance, gate),
    nextAction: nextTaskAction(file.task, gate, dependencies),
    humanDecisionRequired: requiresHumanDecision(gate),
    ...(gate[continuation] ? { [continuation]: gate[continuation].phase } : {}),
    diagnostics: (() => {
      const safetyPattern = /bound|truncat|stopped at|exceed(?:s|ed) the|conflict|was refused|is not a (?:regular file|directory)|is unreadable|symbolic link|omitted/i;
      const priorityPattern = /bound|truncat|stopped at|exceed(?:s|ed) the|omitted/i;
      const combined = [...gate.diagnostics, ...(provenance?.diagnostics ?? [])];
      const safety = combined.filter((diagnostic) => safetyPattern.test(diagnostic));
      const rest = combined.filter((diagnostic) => !safetyPattern.test(diagnostic));
      const prioritized = [
        ...safety.filter((diagnostic) => priorityPattern.test(diagnostic)),
        ...safety.filter((diagnostic) => !priorityPattern.test(diagnostic)),
      ];
      return [...new Set([...prioritized, ...rest])]
        .slice(0, MAX_STATUS_BLOCKERS)
        .map((diagnostic) => capStatusText(diagnostic));
    })(),
  };
}

/** Status and attention also allow one retry for lifecycle publication. The
 * failed snapshot has already been disposed, including all memoized bytes. */
export async function readStatusSnapshot<T>(
  rootDirectory: string,
  taskDirectory: string | undefined,
  project: (snapshot: TaskDiagnosticSnapshot) => Promise<T>,
): Promise<T> {
  const started = performance.now();
  try {
    return await withDiagnosticSnapshot(rootDirectory, taskDirectory, project);
  } catch (error) {
    if (!(error instanceof HomeDirectoryActivity || (error instanceof DiagnosticSnapshotError && error.transient))) throw error;
    // One verification publishes several times. An immediate second read
    // often collides with its next write. Directory activity is a scheduling
    // hint only. Never use it to validate or reuse the prior projection.
    const common = error.publicationDirectory;
    if (common) {
      let previous = (await lstat(common, { bigint: true })).ctimeNs;
      let quietSince = performance.now();
      for (let probe = 0; probe < 16 && performance.now() - started < 4_500; probe++) {
        await delay(200);
        const current = (await lstat(common, { bigint: true })).ctimeNs;
        if (current !== previous) quietSince = performance.now();
        else if (performance.now() - quietSince >= 800) break;
        previous = current;
      }
    }
    if (performance.now() - started >= 5_000) throw error;
    return withDiagnosticSnapshot(rootDirectory, taskDirectory, project);
  }
}

export async function summarizeStatus(rootDirectory: string, diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<StatusSummary> {
  return diagnosticSnapshot
    ? summarizeCapturedStatus(rootDirectory, diagnosticSnapshot)
    : readStatusSnapshot(rootDirectory, undefined, (snapshot) => summarizeCapturedStatus(rootDirectory, snapshot));
}

async function summarizeCapturedStatus(rootDirectory: string, diagnosticSnapshot: TaskDiagnosticSnapshot): Promise<StatusSummary> {
  diagnosticSnapshot.assertLocation(rootDirectory);
  const configExists = diagnosticSnapshot.configExists;
  const config = diagnosticSnapshot.config;
  diagnosticSnapshot.assertLocation(rootDirectory, config.taskDirectory);
  const warnings: string[] = [];
  const taskCounts = emptyTaskCounts();
  let archivedCount = 0;
  let nextTask: StatusSummary["nextTask"];
  const activeTaskStatuses: ActiveTaskStatus[] = [];
  let coverage: StatusSummary["coverage"];
  const liveWorktrees = await diagnosticSnapshot.memo(rootDirectory, "status-live-worktrees", () => (
    countLiveWorktreeRegistrations(rootDirectory).catch(() => undefined)
  ));
  const pendingRemoval = await diagnosticSnapshot.memo(rootDirectory, "status-pending-removal", () => (
    readPendingLifecycleRemoval(rootDirectory, liveWorktrees)
  ));
  const writerProtocol = await diagnosticSnapshot.memo(rootDirectory, "status-writer-protocol", () => (
    readLifecycleWriterProtocolWarning(rootDirectory)
  ));
  const relocation = await diagnosticSnapshot.memo(rootDirectory, "status-relocation", () => (
    detectRepositoryRelocation(rootDirectory).catch(() => undefined)
  ));

  if (!configExists) {
    warnings.push("config missing; using defaults");
  }
  if (writerProtocol) warnings.push(writerProtocol);
  if (relocation) warnings.push(relocation);
  if (liveWorktrees !== undefined && liveWorktrees >= LIFECYCLE_WORKTREE_WARNING) {
    warnings.push(liveWorktrees > MAX_LIFECYCLE_WORKTREES
      ? `${liveWorktrees} live worktrees exceed the ${MAX_LIFECYCLE_WORKTREES}-worktree lifecycle bound. ${liveWorktrees > MAX_LIFECYCLE_RECOVERY_WORKTREES ? `Reduce excess registrations through their owning workflows before APK cleanup (recovery ceiling ${MAX_LIFECYCLE_RECOVERY_WORKTREES}).` : "Inspect eligible integrated workspaces for APK cleanup."}`
      : `${liveWorktrees} of ${MAX_LIFECYCLE_WORKTREES} live worktrees used; new workspaces are refused at the bound, clean up integrated workspaces.`);
  }

  // Inspect workspaces before opening the ownership journals. Their Git
  // queries must not extend the journal validation window.
  const workspaceWarnings: string[] = [];
  workspaceWarnings.push(...await localLockWarnings(rootDirectory, config.taskDirectory));

  const workspaceStatusResult = await diagnosticSnapshot.memo(rootDirectory, "workspace-statuses", async () => {
    try {
      return { ok: true as const, value: await listWorkspaceStatuses(rootDirectory) };
    } catch (error: unknown) {
      return { ok: false as const, error: error instanceof Error ? error.message.split("\n")[0] ?? "" : String(error) };
    }
  });
  if (!workspaceStatusResult.ok) {
    workspaceWarnings.push(`workspace status warning: ${capStatusText(workspaceStatusResult.error)}`);
  } else {
    for (const workspace of workspaceStatusResult.value) {
      if (!workspace.safeToCleanup) {
        workspaceWarnings.push(`workspace ${workspace.id} (task ${workspace.taskId}) ${workspace.state}: ${capStatusText(workspace.reason)}; next: ${capStatusText(workspace.nextAction)}`);
      }
    }
  }

  const worktreeInventoryResult = await diagnosticSnapshot.memo(rootDirectory, "worktree-inventory", async () => {
    try {
      return { ok: true as const, value: await listCommonGitWorktreeInventory(rootDirectory) };
    } catch (error: unknown) {
      return { ok: false as const, error: error instanceof Error ? error.message.split("\n")[0] ?? "" : String(error) };
    }
  });
  if (!worktreeInventoryResult.ok) {
    workspaceWarnings.push(`worktree inventory warning: ${capStatusText(worktreeInventoryResult.error)}`);
  } else {
    for (const diagnostic of worktreeInventoryResult.value.diagnostics) workspaceWarnings.push(`worktree inventory warning: ${capStatusText(diagnostic)}`);
    for (const entry of worktreeInventoryResult.value.entries) {
      if (entry.state === "managed" || entry.state === "primary") continue;
      if (entry.state === "unmanaged-external" || entry.state === "unmanaged-internal") continue;
      workspaceWarnings.push(`worktree ${entry.worktreeId.slice(0, 16)} ${entry.state}: ${capStatusText(entry.reason)}`);
    }
  }

  const sync = await syncAgentExports(rootDirectory);
  if (sync.hasDrift) {
    workspaceWarnings.push("generated instructions out of sync");
  }

  try {
    const inventory = await readStatusTaskInventory(rootDirectory, config.taskDirectory, diagnosticSnapshot);
    const { active: activeTasks, archived: archivedTasks } = inventory;
    warnings.push(...inventory.diagnostics);

    for (const file of [...activeTasks, ...archivedTasks]) {
      taskCounts[file.task.state] += 1;
    }
    archivedCount = archivedTasks.length;

    const next = inventory.complete
      ? await selectNextTaskWithAdmission(rootDirectory, config.taskDirectory, activeTasks, archivedTasks, diagnosticSnapshot)
      : undefined;
    if (next) {
      nextTask = {
        id: next.task.id,
        title: next.task.title,
      };
    }

    const duplicateIds = duplicateTaskIds([...activeTasks, ...archivedTasks].map((file) => file.task.id));
    if (duplicateIds.length > 0) {
      warnings.push(`duplicate task ids: ${duplicateIds.join(",")}`);
    }

    const stateRank: Record<TaskState, number> = { doing: 0, review: 1, blocked: 2, todo: 3, done: 4, canceled: 5 };
    const activeFiles = activeTasks.filter((file) => !["done", "canceled"].includes(file.task.state))
      .sort((left, right) => stateRank[left.task.state] - stateRank[right.task.state] || compareTaskFiles(left, right));
    const selected = activeFiles.slice(0, MAX_ACTIVE_TASKS);
    const omitted = activeFiles.slice(MAX_ACTIVE_TASKS);
    coverage = {
      selected: selected.length,
      omitted: omitted.length,
      omittedActionable: omitted.filter((file) => file.task.state !== "todo").length,
      inventoryComplete: inventory.complete,
    };
    for (const file of selected) {
      activeTaskStatuses.push(await summarizeActiveTask(rootDirectory, config.taskDirectory, file, warnings, inventory.complete, diagnosticSnapshot));
    }
    // Compact status must not hide lifecycle discovery bounds, truncation, or
    // conflicts behind `--detail`; promote the safety-relevant diagnostics to
    // the always-rendered warnings list, bounded to avoid noise.
    const MAX_LIFECYCLE_WARNINGS = 16;
    const lifecycleWarnings = activeTaskStatuses.flatMap((status) => status.diagnostics
      .filter((diagnostic) => /bound|truncat|exceed(?:s|ed)|omitted|conflict|limit/i.test(diagnostic))
      .map((diagnostic) => `task ${status.id}: ${diagnostic}`));
    for (const warning of lifecycleWarnings.slice(0, MAX_LIFECYCLE_WARNINGS)) warnings.push(warning);
    if (lifecycleWarnings.length > MAX_LIFECYCLE_WARNINGS) {
      warnings.push(`lifecycle diagnostics truncated at ${MAX_LIFECYCLE_WARNINGS}; ${lifecycleWarnings.length - MAX_LIFECYCLE_WARNINGS} more omitted from compact warnings`);
    }
    if (omitted.length > 0) {
      warnings.push(`active task status truncated at ${MAX_ACTIVE_TASKS} tasks; detailed projection incomplete; omitted=${coverage.omitted}; omitted actionable=${coverage.omittedActionable}${inventory.complete ? "" : " (parsed inventory only)"}`);
    }
  } catch (error: unknown) {
    diagnosticSnapshot?.markIncomplete();
    warnings.push(`task parse warning: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  }

  warnings.push(...workspaceWarnings);
  const runs = await readRunLog(rootDirectory, diagnosticSnapshot);
  const sources = await diagnosticSnapshot.lifecycleSources(rootDirectory);
  if (!sources.complete) {
    warnings.push("Lifecycle source discovery is incomplete. Historical authority cannot be established.");
    for (const detail of sources.diagnostics.slice(0, 3)) warnings.push(capStatusText(detail));
  }

  return {
    mode: config.defaultMode,
    config: configExists ? "ok" : "missing",
    taskCounts,
    archived: archivedCount,
    nextTask,
    generated: {
      current: sync.current.length,
      missing: sync.missing.length,
      stale: sync.stale.length,
    },
    latestRun: runs.at(-1),
    activeTasks: activeTaskStatuses,
    ...(pendingRemoval ? { pendingRemoval } : {}),
    coverage,
    warnings,
  };
}

function renderLatestRun(event: RunLogEvent | undefined): string {
  if (!event) {
    return "Latest run: none";
  }

  const task = event.task ? ` task ${event.task}` : "";
  return `Latest run: ${event.event}${task} by ${event.agent} at ${event.time}`;
}

function renderActiveTaskCompact(task: ActiveTaskStatus): string {
  const blockers = task.gate.blockers.length > 0
    ? ` blockers=${task.gate.blockers.slice(0, 2).join(" | ")}`
    : "";
  return `- ${task.id} [${task.state}] owner=${task.owner} risk=${task.risk} policy=review:${task.policy.review},scope:${task.policy.scope},evidence:${task.policy.evidence} deps=${task.dependencies.blocked.length > 0 ? `blocked(${task.dependencies.blocked.join(",")})` : "ready"} verify=${task.verification.passed}/${task.verification.required} scope=${task.scope.status} review=${task.review.status} evidence=${task.evidence.current}/${task.evidence.total} gate=${task.gate.status}${blockers} next=${task.nextAction}`;
}

function renderActiveTaskDetail(task: ActiveTaskStatus): string[] {
  return [
    `Task ${task.id}: ${task.title}`,
    `  State: ${task.state}; owner=${task.owner}; risk=${task.risk}`,
    `  Policy: review=${task.policy.review}; verification=${task.policy.verification}; scope=${task.policy.scope}; evidence=${task.policy.evidence}; classifications=${task.policy.classifications.join(",") || "none"}; categories=${task.policy.evidenceCategories.join(",") || "none"}`,
    `  Dependencies: ready=${task.dependencies.ready.join(",") || "none"}; blocked=${task.dependencies.blocked.join(",") || "none"}`,
    `  Verification: required=${task.verification.required}; passed=${task.verification.passed}; failed=${task.verification.failed}; pending=${task.verification.pending}; missing=${task.verification.missing}; stale=${task.verification.stale}; unknown=${task.verification.unknown}`,
    `  Scope: ${task.scope.status}; changed=${task.scope.changed}; out-of-scope=${task.scope.outOfScope}; forbidden=${task.scope.forbidden}`,
    `  Review: ${task.review.status}${task.review.reviewer ? ` reviewer=${task.review.reviewer}` : ""}${task.review.outcome ? ` outcome=${task.review.outcome}` : ""}; ${task.review.reason}`,
    ...(task.review.budget ? [`  Review budget: max=${task.review.budget.maxReviewPasses}; used=${task.review.budget.passesUsed}; granted=${task.review.budget.grantedPasses}; effective=${task.review.budget.effectiveMaxReviewPasses}; exhausted=${task.review.budget.exhausted}; frontier=${task.review.budget.frontierPassesUsed}/${task.review.budget.maxFrontierReviewPasses} passes, ${task.review.budget.frontierRunsUsed}/${task.review.budget.maxFrontierRuns} runs`] : []),
    ...(task.review.decision ? [`  Human decision: ${task.review.decision.decision}; actor=${task.review.decision.actor}; freshness=${task.review.decision.freshness}; evidence=${task.review.decision.evidenceId}${task.review.decision.resolvedBlocker ? `; resolves=${task.review.decision.resolvedBlocker}` : ""}`] : []),
    `  Evidence: total=${task.evidence.total}; current=${task.evidence.current}; stale=${task.evidence.stale}; unknown=${task.evidence.unknown}`,
    `  Gate: ${task.gate.status}`,
    ...(task.gate.blockers.length > 0 ? ["  Blockers:", ...task.gate.blockers.map((blocker) => `    - ${blocker}`)] : []),
    `  Provenance: baseline=${task.provenance.baselineId ?? "none"}; candidate=${task.provenance.candidateId}; worktree=${task.provenance.worktreeId}; runs=${task.provenance.runs}; changed-files=${task.provenance.changedFiles}; completion=${task.provenance.completion}`,
    `  Next: ${task.nextAction}`,
    ...(task.diagnostics.length > 0 ? ["  Diagnostics:", ...task.diagnostics.map((diagnostic) => `    - ${diagnostic}`)] : []),
  ];
}

export function renderPendingRemoval(removal: PendingLifecycleRemovalView): string {
  return `Pending workspace removal: ${removal.workspaceId} [${removal.state}] ${removal.detail}; only that checkout is fenced. next=${removal.next}`;
}

export function renderStatus(summary: StatusSummary, options: { detail?: boolean } = {}): string {
  const tasks = TASK_STATES
    .map((state) => `${state}:${summary.taskCounts[state]}`)
    .join(", ");

  return [
    `Mode: ${summary.mode}`,
    `Config: ${summary.config}`,
    `Tasks: ${tasks}, archived:${summary.archived}`,
    `Next task: ${summary.nextTask ? `${summary.nextTask.id} ${summary.nextTask.title}` : "none"}`,
    `Generated instructions: current:${summary.generated.current}, missing:${summary.generated.missing}, stale:${summary.generated.stale}`,
    renderLatestRun(summary.latestRun),
    "Active tasks:",
    ...(summary.activeTasks.length > 0
      ? (options.detail
        ? summary.activeTasks.flatMap((task) => renderActiveTaskDetail(task))
        : summary.activeTasks.map(renderActiveTaskCompact))
      : ["- none"]),
    ...(summary.pendingRemoval ? [renderPendingRemoval(summary.pendingRemoval)] : []),
    `Warnings: ${summary.warnings.length === 0 ? "none" : summary.warnings.join("; ")}`,
    "",
  ].join("\n");
}
