import { withLifecycleAdmission } from "../repository/lifecycle-publication.js";
import type { TaskDiagnosticSnapshot } from "./diagnostics.js";
import { createHash } from "node:crypto";
import { appendFile, mkdir, unlink, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import { dirname, join, relative } from "node:path";

import { resolveContainedAgenticPath } from "../config/paths.js";
import { observedExecFile } from "../perf/index.js";
import {
  assertLifecycleSourceInventory, lifecycleGitArgs, lifecycleGitEnvironment, listLifecycleSources,
  readMergedLifecycleJsonl, requireCompleteGitHistory,
} from "../repository/lifecycle-sources.js";
import { resolveReservationContext } from "../workspaces/reservations.js";
import {
  findTaskFile,
  loadTaskFile,
  verifyTaskFileScope,
  withTaskMutationLock,
  type ProjectTask,
} from "./index.js";

export const TASK_RECONCILIATIONS_PATH = ".agentic/task-reconciliations.jsonl";
export const TASK_RECONCILIATION_PROTOCOL = "apk-task-reconciliation-v1";
export const MAX_RECONCILIATION_COMMITS = 512;
export const MAX_RECONCILIATION_FILES = 4096;

export class TaskReconciliationError extends Error {
  readonly issues: string[];

  constructor(issues: readonly string[]) {
    super(`Historical reconciliation failed:\n- ${issues.join("\n- ")}`);
    this.name = "TaskReconciliationError";
    this.issues = [...issues];
  }
}

export interface TaskReconciliationCommit {
  sha: string;
  parents: string[];
  files: string[];
}

export interface TaskReconciliationRecord {
  protocol: typeof TASK_RECONCILIATION_PROTOCOL;
  id: string;
  taskId: string;
  actor: string;
  reason: string;
  baseRef: string;
  headRef: string;
  baseSha: string;
  headSha: string;
  rangeDigest: string;
  binding: "task-file" | "operator-asserted";
  commits: TaskReconciliationCommit[];
  files: string[];
  time: string;
}

export interface TaskReconciliationPreview {
  taskId: string;
  taskFile: string;
  state: ProjectTask["state"];
  baseRef: string;
  headRef: string;
  baseSha: string;
  headSha: string;
  rangeDigest: string;
  binding: "task-file" | "operator-asserted";
  commits: TaskReconciliationCommit[];
  files: string[];
  blockers: string[];
  diagnostics: string[];
  existing?: TaskReconciliationRecord;
  alreadyApplied: boolean;
  record: TaskReconciliationRecord;
}

interface GitRangeCommit {
  sha: string;
  parents: string[];
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "");
}

function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function gitText(rootDirectory: string, args: readonly string[]): Promise<string> {
  return (await observedExecFile("git", lifecycleGitArgs(args), {
    cwd: rootDirectory,
    env: lifecycleGitEnvironment(),
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  })).stdout.trim();
}

async function resolveCommit(rootDirectory: string, ref: string): Promise<string> {
  if (ref.trim().length === 0) throw new TaskReconciliationError(["A historical ref must be a non-empty string."]);
  try {
    const sha = await gitText(rootDirectory, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]);
    if (!/^[0-9a-f]{40,64}$/.test(sha)) {
      throw new Error("resolved ref is not a commit object id");
    }
    return sha;
  } catch (error: unknown) {
    throw new TaskReconciliationError([
      `Historical ref ${JSON.stringify(ref)} does not resolve to a commit (${error instanceof Error ? error.message : String(error)}).`,
    ]);
  }
}

async function isAncestor(rootDirectory: string, ancestor: string, descendant: string): Promise<boolean> {
  if (ancestor === descendant) return true;
  try {
    await observedExecFile("git", lifecycleGitArgs(["merge-base", "--is-ancestor", ancestor, descendant]), {
      cwd: rootDirectory,
      env: lifecycleGitEnvironment(),
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

async function readLinearRange(
  rootDirectory: string,
  baseSha: string,
  headSha: string,
): Promise<{ commits: GitRangeCommit[]; blockers: string[] }> {
  if (baseSha === headSha) {
    return { commits: [], blockers: ["The historical base and head resolve to the same commit; the range is empty."] };
  }
  let lines: string[];
  try {
    await requireCompleteGitHistory(rootDirectory);
    const output = await gitText(rootDirectory, [
      "rev-list", "--reverse", "--topo-order", "--parents", `${baseSha}..${headSha}`,
    ]);
    lines = output.split(/\r?\n/).filter((line) => line.length > 0);
  } catch (error: unknown) {
    return { commits: [], blockers: [`Git could not enumerate the historical range (${error instanceof Error ? error.message : String(error)}).`] };
  }
  if (lines.length === 0) {
    return { commits: [], blockers: ["The historical range contains no commits."] };
  }
  if (lines.length > MAX_RECONCILIATION_COMMITS) {
    return {
      commits: [],
      blockers: [`The historical range contains ${lines.length} commits, exceeding the ${MAX_RECONCILIATION_COMMITS}-commit reconciliation bound.`],
    };
  }
  const commits: GitRangeCommit[] = [];
  const blockers: string[] = [];
  let previous = baseSha;
  for (const line of lines) {
    const [sha, ...parents] = line.split(" ");
    if (!sha) {
      blockers.push("Git returned an empty commit identity in the historical range.");
      break;
    }
    if (parents.length === 0) {
      blockers.push(`Historical commit ${sha.slice(0, 12)} is a root commit inside a non-empty range; ancestry is not linear.`);
      break;
    }
    if (parents.length > 1) {
      blockers.push(
        `Historical commit ${sha.slice(0, 12)} is a merge commit (${parents.length} parents). Merge-dependent historical integration cannot be reconciled automatically; supply an explicit linear range or a dedicated follow-up task.`,
      );
      break;
    }
    if (parents[0] !== previous) {
      blockers.push(
        `Historical commit ${sha.slice(0, 12)} has parent ${parents[0]!.slice(0, 12)}, not the preceding commit ${previous.slice(0, 12)}; the range is not a single linear chain.`,
      );
      break;
    }
    commits.push({ sha, parents });
    previous = sha;
  }
  if (blockers.length === 0 && previous !== headSha) {
    blockers.push(`The linear chain ended at ${previous.slice(0, 12)} instead of the requested head ${headSha.slice(0, 12)}.`);
  }
  return { commits, blockers };
}

async function readCommitFiles(rootDirectory: string, sha: string): Promise<string[]> {
  const result = await observedExecFile("git", lifecycleGitArgs([
    "diff-tree", "--no-commit-id", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-r", "-z", sha,
  ]), {
    cwd: rootDirectory,
    env: lifecycleGitEnvironment(),
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  return String((result as { stdout: unknown }).stdout)
    .split("\0")
    .filter((path) => path.length > 0)
    .map(normalizePath);
}

function derivedFiles(commits: readonly TaskReconciliationCommit[]): string[] {
  return [...new Set(commits.flatMap((commit) => commit.files.map(normalizePath)))].sort();
}

function rangeDigestFor(
  taskId: string,
  baseSha: string,
  headSha: string,
  commits: readonly TaskReconciliationCommit[],
  files: readonly string[],
): string {
  return hashText(JSON.stringify({
    protocol: TASK_RECONCILIATION_PROTOCOL,
    taskId,
    baseSha,
    headSha,
    commits: commits.map((commit) => ({ sha: commit.sha, files: commit.files.map(normalizePath) })),
    files: [...files].map(normalizePath).sort(),
  }));
}

function reconciliationId(taskId: string, digest: string): string {
  return `reconciliation:${hashText(`${taskId}\0${digest}`).slice(0, 40)}`;
}

function normalizedTaskDirectory(taskDirectory: string | undefined): string {
  const normalized = normalizePath(taskDirectory ?? ".tasks").replace(/^\.\//, "").replace(/\/$/, "");
  return normalized === "." ? "" : normalized;
}

function taskFileDirectory(path: string): { directory: string; basename: string } {
  const normalized = normalizePath(path);
  const slash = normalized.lastIndexOf("/");
  return slash === -1
    ? { directory: "", basename: normalized }
    : { directory: normalized.slice(0, slash), basename: normalized.slice(slash + 1) };
}

function taskFileMatches(path: string, taskId: string, taskDirectory?: string): boolean {
  const { directory, basename } = taskFileDirectory(path);
  const root = normalizedTaskDirectory(taskDirectory);
  const directories = new Set(root ? [root, `${root}/archive`] : [""]);
  return directories.has(directory) && basename.startsWith(`${taskId}-`) && basename.endsWith(".md");
}

function taskFilesOfOtherTasks(files: readonly string[], taskId: string, taskDirectory?: string): string[] {
  const root = normalizedTaskDirectory(taskDirectory);
  const directories = new Set(root ? [root, `${root}/archive`] : [""]);
  const foreign = new Map<string, string>();
  for (const file of files) {
    const normalized = normalizePath(file);
    const { directory, basename } = taskFileDirectory(normalized);
    if (!directories.has(directory)) continue;
    const match = /^(\d+)-.*\.md$/.exec(basename);
    if (!match || match[1] === taskId) continue;
    foreign.set(normalized, match[1]!);
  }
  return [...foreign.keys()].sort();
}

function normalizeReconciliation(value: unknown, lineNumber: number): TaskReconciliationRecord {
  const issues: string[] = [];
  const record = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
  if (!record) throw new TaskReconciliationError([`Reconciliation line ${lineNumber} must be a JSON object.`]);
  if (record.protocol !== TASK_RECONCILIATION_PROTOCOL) {
    issues.push(`Reconciliation line ${lineNumber}.protocol must be ${TASK_RECONCILIATION_PROTOCOL}.`);
  }
  const stringField = (key: string): string => {
    const value = record[key];
    if (typeof value !== "string" || value.trim().length === 0) {
      issues.push(`Reconciliation line ${lineNumber}.${key} must be a non-empty string.`);
      return "";
    }
    return value;
  };
  const id = stringField("id");
  const taskId = stringField("taskId");
  const actor = stringField("actor");
  const reason = stringField("reason");
  const baseRef = stringField("baseRef");
  const headRef = stringField("headRef");
  const baseSha = stringField("baseSha");
  const headSha = stringField("headSha");
  const digest = stringField("rangeDigest");
  const binding = record.binding;
  if (binding !== "task-file" && binding !== "operator-asserted") {
    issues.push(`Reconciliation line ${lineNumber}.binding must be task-file or operator-asserted.`);
  }
  const time = stringField("time");
  if (Number.isNaN(Date.parse(time))) issues.push(`Reconciliation line ${lineNumber}.time must be an ISO timestamp.`);
  const rawCommits = Array.isArray(record.commits) ? record.commits : [];
  const commits: TaskReconciliationCommit[] = [];
  for (const entry of rawCommits) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      issues.push(`Reconciliation line ${lineNumber}.commits entries must be objects.`);
      continue;
    }
    const commit = entry as Record<string, unknown>;
    if (typeof commit.sha !== "string" || !/^[0-9a-f]{40,64}$/.test(commit.sha)) {
      issues.push(`Reconciliation line ${lineNumber}.commits[].sha must be a commit id.`);
      continue;
    }
    const parents = Array.isArray(commit.parents) ? commit.parents.filter((parent): parent is string => typeof parent === "string") : [];
    const files = Array.isArray(commit.files) ? commit.files.filter((file): file is string => typeof file === "string") : [];
    commits.push({ sha: commit.sha, parents, files });
  }
  const files = Array.isArray(record.files) ? record.files.filter((file): file is string => typeof file === "string").map(normalizePath).sort() : [];
  if (baseSha === headSha) issues.push(`Reconciliation line ${lineNumber} has an empty historical range.`);
  if (commits.length === 0) issues.push(`Reconciliation line ${lineNumber} has no commits.`);
  if (issues.length === 0) {
    const expectedFiles = derivedFiles(commits);
    if (JSON.stringify(files) !== JSON.stringify(expectedFiles)) {
      issues.push(`Reconciliation line ${lineNumber}.files must equal the union of its commit files.`);
    }
    if (digest !== rangeDigestFor(taskId, baseSha, headSha, commits, expectedFiles)) {
      issues.push(`Reconciliation line ${lineNumber} has a range digest that does not match its commits, files, and refs.`);
    }
  }
  if (issues.length > 0) throw new TaskReconciliationError(issues);
  return {
    protocol: TASK_RECONCILIATION_PROTOCOL,
    id,
    taskId,
    actor,
    reason,
    baseRef,
    headRef,
    baseSha,
    headSha,
    rangeDigest: digest,
    binding: binding as TaskReconciliationRecord["binding"],
    commits,
    files,
    time,
  };
}

export async function readTaskReconciliations(
  rootDirectory: string,
  sourceInventory?: Awaited<ReturnType<typeof listLifecycleSources>>,
  snapshot?: TaskDiagnosticSnapshot,
): Promise<{
  records: TaskReconciliationRecord[];
  complete: boolean;
  diagnostics: string[];
  sourceCount: number;
}> {
  if (!sourceInventory && snapshot) {
    return snapshot.memo(rootDirectory, "all-reconciliations", async () => (
      readTaskReconciliations(rootDirectory, await snapshot.lifecycleSources(rootDirectory))
    ));
  }
  const discovery = sourceInventory ?? await listLifecycleSources(rootDirectory, true);
  const merged = await readMergedLifecycleJsonl({
    rootDirectory,
    relativePath: TASK_RECONCILIATIONS_PATH,
    parse: (value, lineNumber) => normalizeReconciliation(value, lineNumber),
    key: (record) => record.id,
    order: (record) => [record.taskId, record.time],
    onConflict: "error",
    preserveSingleFileOrder: true,
    discovery,
  });
  // A caller-supplied inventory may be deliberately scoped (for example to
  // the current checkout plus one selected workspace). It owns the proof that
  // its scope is still present; a fresh global re-listing would reject that
  // scoped read for an unrelated unavailable registration.
  if (!sourceInventory && merged.complete) await assertLifecycleSourceInventory(rootDirectory, discovery);
  return { records: merged.records, complete: merged.complete, diagnostics: merged.diagnostics, sourceCount: merged.sources.length };
}

export async function readTaskReconciliation(
  rootDirectory: string,
  taskId: string,
  sourceInventory?: Awaited<ReturnType<typeof listLifecycleSources>>,
  snapshot?: TaskDiagnosticSnapshot,
): Promise<{ record?: TaskReconciliationRecord; diagnostics: string[] }> {
  const all = await readTaskReconciliations(rootDirectory, sourceInventory, snapshot);
  if (!all.complete) throw new TaskReconciliationError(["Incomplete lifecycle source discovery.", ...all.diagnostics]);
  const records = all.records.filter((record) => record.taskId === taskId);
  if (records.length === 0) return { diagnostics: all.diagnostics };
  // The latest applied reconciliation is authoritative, but every prior record
  // remains an immutable part of the append-only audit trail.
  const [record] = records.slice(-1);
  return { ...(record ? { record } : {}), diagnostics: all.diagnostics };
}

export interface PreviewHistoricalReconciliationOptions {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  baseRef: string;
  headRef: string;
  actor: string;
  reason: string;
  operatorConfirm?: boolean;
  agent?: string;
}

export async function previewHistoricalReconciliation(
  options: PreviewHistoricalReconciliationOptions,
): Promise<TaskReconciliationPreview> {
  const blockers: string[] = [];
  const diagnostics: string[] = [];
  if (options.actor.trim().length === 0) blockers.push("An explicit operator --actor is required.");
  if (options.reason.trim().length === 0) blockers.push("An explicit --reason is required so the retrospective intent stays auditable.");

  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  if (task.state === "doing" || task.state === "review") {
    blockers.push(
      `Task ${task.id} is ${task.state}; release the active claim before reconciling historical implementation so a live owner cannot be silently overridden.`,
    );
  }
  const baseSha = await resolveCommit(options.rootDirectory, options.baseRef);
  const headSha = await resolveCommit(options.rootDirectory, options.headRef);

  if (!(await isAncestor(options.rootDirectory, baseSha, headSha))) {
    blockers.push(`Historical base ${baseSha.slice(0, 12)} is not an ancestor of head ${headSha.slice(0, 12)}.`);
  }
  const range = await readLinearRange(options.rootDirectory, baseSha, headSha);
  blockers.push(...range.blockers);

  const commits: TaskReconciliationCommit[] = [];
  const fileSet = new Set<string>();
  let fileCount = 0;
  for (const commit of range.commits) {
    const files = await readCommitFiles(options.rootDirectory, commit.sha);
    fileCount += files.length;
    for (const file of files) fileSet.add(file);
    commits.push({ sha: commit.sha, parents: [...commit.parents], files });
  }
  if (fileCount > MAX_RECONCILIATION_FILES) {
    blockers.push(`The historical range touches ${fileCount} paths across its commits, exceeding the ${MAX_RECONCILIATION_FILES}-path reconciliation bound.`);
  }
  const files = [...fileSet].sort();

  const foreignTaskFiles = taskFilesOfOtherTasks(files, task.id, options.taskDirectory);
  if (foreignTaskFiles.length > 0) {
    blockers.push(
      `The historical range touches unrelated task contracts (${foreignTaskFiles.slice(0, 5).join(", ")}); multi-task attribution is ambiguous and fails closed.`,
    );
  }

  const taskRelativePath = normalizePath(relative(options.rootDirectory, taskPath));
  const linkedToTaskFile = commits.some((commit) => commit.files.some((file) => taskFileMatches(file, task.id, options.taskDirectory)));
  const binding: TaskReconciliationRecord["binding"] = linkedToTaskFile ? "task-file" : "operator-asserted";
  if (!linkedToTaskFile && options.operatorConfirm !== true) {
    blockers.push(
      "The historical range does not touch this task's own contract file. Re-run with --operator-confirm to record an operator-asserted retrospective attribution.",
    );
  }

  const implementationFiles = files.filter((file) => file !== taskRelativePath && !taskFileMatches(file, task.id, options.taskDirectory));
  if (implementationFiles.length === 0) {
    blockers.push(
      "The historical range contains no implementation paths beyond this task's own contract file; a contract-only range is not implementation proof.",
    );
  }
  const scope = verifyTaskFileScope(task, implementationFiles);
  for (const file of scope.outOfScopeFiles) blockers.push(`Historical range path is outside the current task scope: ${file}.`);
  for (const file of scope.forbiddenTouchedFiles) blockers.push(`Historical range touches a forbidden path: ${file}.`);

  const rangeDigest = rangeDigestFor(task.id, baseSha, headSha, commits, files);
  const existingRead = await readTaskReconciliation(options.rootDirectory, task.id);
  diagnostics.push(...existingRead.diagnostics);
  const record: TaskReconciliationRecord = {
    protocol: TASK_RECONCILIATION_PROTOCOL,
    id: reconciliationId(task.id, rangeDigest),
    taskId: task.id,
    actor: options.actor,
    reason: options.reason,
    baseRef: options.baseRef,
    headRef: options.headRef,
    baseSha,
    headSha,
    rangeDigest,
    binding,
    commits,
    files,
    time: new Date().toISOString(),
  };
  const existing = existingRead.record;
  const alreadyApplied = Boolean(
    existing
    && existing.id === record.id
    && existing.rangeDigest === record.rangeDigest
    && existing.headSha === record.headSha,
  );
  if (existing && !alreadyApplied) {
    blockers.push(
      `Task ${task.id} already has a different historical reconciliation ${existing.id} (${existing.baseSha.slice(0, 12)}..${existing.headSha.slice(0, 12)}); supply a new explicit follow-up decision instead of silently replacing it.`,
    );
  }

  return {
    taskId: task.id,
    taskFile: taskRelativePath,
    state: task.state,
    baseRef: options.baseRef,
    headRef: options.headRef,
    baseSha,
    headSha,
    rangeDigest,
    binding,
    commits,
    files,
    blockers: [...new Set(blockers)],
    diagnostics: [...new Set(diagnostics)],
    ...(existing ? { existing } : {}),
    alreadyApplied,
    record,
  };
}

async function acquireReconciliationLock(rootDirectory: string, taskId: string): Promise<() => Promise<void>> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(taskId)) {
    throw new TaskReconciliationError([`Unsafe task id for reconciliation lock: ${taskId}`]);
  }
  const context = await resolveReservationContext(rootDirectory);
  if (!context?.commonDir) {
    await resolveContainedAgenticPath(rootDirectory, ".agentic/reconciliation-locks", "directory");
  }
  const directory = context
    ? join(context.commonDir, "apk-reconciliation-locks")
    : join(rootDirectory, ".agentic", "reconciliation-locks");
  const path = join(directory, `${taskId}.lock`);
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(path, `${JSON.stringify({
      protocol: TASK_RECONCILIATION_PROTOCOL,
      taskId,
      pid: process.pid,
      hostname: hostname(),
      created: new Date().toISOString(),
    }, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
      throw new TaskReconciliationError([
        `A reconciliation lock already exists for task ${taskId} at ${path}. Another reconciliation may be in progress; inspect it and remove it only after confirming no reconciliation is running.`,
      ]);
    }
    throw error;
  }
  return async () => { await unlink(path).catch(() => undefined); };
}

export async function applyHistoricalReconciliation(
  options: PreviewHistoricalReconciliationOptions,
): Promise<TaskReconciliationPreview> {
  return withLifecycleAdmission(options.rootDirectory, () => applyAdmittedReconciliation(options));
}

async function applyAdmittedReconciliation(
  options: PreviewHistoricalReconciliationOptions,
): Promise<TaskReconciliationPreview> {
  await requireCompleteGitHistory(options.rootDirectory);
  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
  const directory = dirname(taskPath);
  const taskDirectory = relative(options.rootDirectory, directory).replace(/\\/g, "/");
  const release = await acquireReconciliationLock(options.rootDirectory, options.taskId);
  try {
    return await withTaskMutationLock(
      options.rootDirectory,
      taskDirectory === "." ? options.taskDirectory : taskDirectory,
      "reconcile",
      options.taskId,
      async () => {
        const preview = await previewHistoricalReconciliation(options);
        if (preview.blockers.length > 0) throw new TaskReconciliationError(preview.blockers);
        if (preview.alreadyApplied) return preview;
        await resolveContainedAgenticPath(options.rootDirectory, TASK_RECONCILIATIONS_PATH, "file");
        const path = join(options.rootDirectory, TASK_RECONCILIATIONS_PATH);
        await mkdir(dirname(path), { recursive: true });
        await appendFile(path, `${JSON.stringify(preview.record)}\n`, "utf8");
        return { ...preview, existing: preview.record, alreadyApplied: true };
      },
    );
  } finally {
    await release();
  }
}

export function renderTaskReconciliation(preview: TaskReconciliationPreview): string {
  return [
    `Task: ${preview.taskId}`,
    `Reconciliation: ${preview.record.id}`,
    `Historical range: ${preview.baseSha.slice(0, 12)}..${preview.headSha.slice(0, 12)} (${preview.commits.length} commits, ${preview.files.length} paths)`,
    `Binding: ${preview.binding}`,
    `Range digest: ${preview.rangeDigest}`,
    `Actor: ${preview.record.actor}`,
    `Reason: ${preview.record.reason}`,
    ...(preview.alreadyApplied ? ["Status: already applied (idempotent)"] : ["Status: preview only; re-run with --apply to record it"]),
    ...(preview.blockers.length > 0 ? ["Blockers:", ...preview.blockers.map((blocker) => `  - ${blocker}`)] : []),
    ...(preview.diagnostics.length > 0 ? ["Diagnostics:", ...preview.diagnostics.map((entry) => `  - ${entry}`)] : []),
    "",
  ].join("\n");
}

/**
 * The historical reconciliation binds an explicit, linear, in-scope commit
 * range to a task without manufacturing a claim, timestamp, verification, or
 * review. The gate still requires fresh verification and independent review
 * for the current candidate; this helper only proves the historical linkage.
 */
export async function validateTaskReconciliationForGate(options: {
  rootDirectory: string;
  task: ProjectTask;
  reconciliation: TaskReconciliationRecord;
  currentHeadSha?: string;
  taskDirectory?: string;
}): Promise<{ blockers: string[]; diagnostics: string[] }> {
  const blockers: string[] = [];
  const diagnostics: string[] = [];
  const record = options.reconciliation;
  if (record.taskId !== options.task.id) {
    blockers.push(`Historical reconciliation ${record.id} belongs to task ${record.taskId}, not ${options.task.id}.`);
    return { blockers, diagnostics };
  }
  if (record.baseSha === record.headSha || record.commits.length === 0) {
    blockers.push(`Historical reconciliation ${record.id} has an empty range and cannot prove implementation.`);
  }
  if (!(await isAncestor(options.rootDirectory, record.baseSha, record.headSha))) {
    blockers.push(`Historical reconciliation ${record.id} base is no longer an ancestor of its recorded head.`);
  }
  if (options.currentHeadSha && !(await isAncestor(options.rootDirectory, record.headSha, options.currentHeadSha))) {
    blockers.push(`Historical reconciliation head ${record.headSha.slice(0, 12)} is not an ancestor of current HEAD; the recorded implementation is no longer integrated.`);
  }
  // Re-derive the range from Git instead of trusting the journal's file list.
  // A hand-edited record must not narrow scope or hide a forbidden path.
  try {
    const range = await readLinearRange(options.rootDirectory, record.baseSha, record.headSha);
    if (range.blockers.length > 0) {
      blockers.push(...range.blockers.map((blocker) => `Historical reconciliation ${record.id}: ${blocker}`));
    } else {
      const commits: TaskReconciliationCommit[] = [];
      for (const commit of range.commits) {
        commits.push({ sha: commit.sha, parents: [...commit.parents], files: await readCommitFiles(options.rootDirectory, commit.sha) });
      }
      const derived = derivedFiles(commits);
      const recordedCommits = JSON.stringify(record.commits.map((commit) => ({ sha: commit.sha, files: [...commit.files].map(normalizePath).sort() })));
      const currentCommits = JSON.stringify(commits.map((commit) => ({ sha: commit.sha, files: [...commit.files].sort() })));
      if (recordedCommits !== currentCommits
        || JSON.stringify([...record.files].sort()) !== JSON.stringify(derived)
        || record.rangeDigest !== rangeDigestFor(record.taskId, record.baseSha, record.headSha, commits, derived)) {
        blockers.push(`Historical reconciliation ${record.id} does not match the actual Git range; the journal record is inconsistent or was edited.`);
      }
    }
  } catch (error: unknown) {
    blockers.push(
      `Historical reconciliation ${record.id} could not be re-verified against Git: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const implementationFiles = record.files.filter((file) => !taskFileMatches(file, options.task.id, options.taskDirectory));
  if (implementationFiles.length === 0) {
    blockers.push(`Historical reconciliation ${record.id} contains no implementation paths beyond the task contract file.`);
  }
  const scope = verifyTaskFileScope(options.task, implementationFiles);
  for (const file of scope.outOfScopeFiles) blockers.push(`Reconciled historical path is outside the current task scope: ${file}.`);
  for (const file of scope.forbiddenTouchedFiles) blockers.push(`Reconciled historical path is now forbidden: ${file}.`);
  const foreign = taskFilesOfOtherTasks(record.files, options.task.id, options.taskDirectory);
  if (foreign.length > 0) {
    blockers.push(`Reconciliation ${record.id} overlaps unrelated task contracts: ${foreign.slice(0, 5).join(", ")}.`);
  }
  diagnostics.push(
    `Historical reconciliation ${record.id} (${record.baseSha.slice(0, 12)}..${record.headSha.slice(0, 12)}, binding=${record.binding}) is the implementation proof for task ${options.task.id}; it does not replace fresh verification or independent review of the current candidate.`,
  );
  return { blockers, diagnostics };
}
