import { continuation, continuationResultAudit, hasActiveContinuation } from "./review-continuation.js";
import { withLifecycleAdmission, withLifecyclePublication } from "../repository/lifecycle-publication.js";
import type { TaskDiagnosticSnapshot } from "./diagnostics.js";
import { appendRunLog, requireAgent } from "../agents/index.js";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { readAgenticConfigFile } from "../config/file.js";
import { resolveContainedAgenticPath } from "../config/paths.js";
import {
  captureTaskEvidenceSubject,
  findTaskFile,
  loadTaskFile,
  readTaskBaseline,
  captureTaskScope,
  conditionalDependencyBlockers,
  currentTaskAttributionApproval,
  evaluateTaskDependencyAdmission,
  validateTaskAttributionApproval,
  type ProjectTask,
} from "./index.js";
import {
  TASK_DECISION_TRUST_MODEL,
  TASK_ATTRIBUTION_BLOCKER,
  TASK_HUMAN_DECISIONS,
  TASK_REVIEW_EXHAUSTION_BLOCKER,
  TASK_EVIDENCE_SUMMARY_MAX_LENGTH,
  appendTaskEvidence,
  assertReviewFindingsVerdict,
  compareTaskEvidenceFreshness,
  parseReviewFindings,
  readTaskEvidence,
  renderReviewFindings,
  reviewFindingStrings,
  type ReviewFindings,
  type WorkerExecution,
  type TaskEvidenceCandidateSubject,
  type TaskEvidenceRecord,
  type TaskEvidenceFreshness,
  type TaskHumanDecisionKind,
} from "./evidence.js";
import { assertAdvisoryNotes, isSafeRunId } from "../work/contract.js";
import { resolveTaskPolicy, reviewMeetsExplicitFloor, type AssuranceLevel } from "./policy.js";
import type { ResourceCostClass } from "../resources/index.js";
import {
  readActiveWorkerSession,
  withWorkerReviewLifecycleLock,
} from "../work/session.js";
import { withLocalMutationLock } from "./lock.js";
import { withCommonTaskLock } from "./common-lock.js";

export const TASK_REVIEW_OUTCOMES = ["pass", "changes_requested", "fail"] as const;
export type TaskReviewOutcome = (typeof TASK_REVIEW_OUTCOMES)[number];
export type TaskReviewOrigin = "standalone" | "worker";

/** Structured blocker condition id resolved by a human accept-current decision. */
export const TASK_DECISION_RESOLVED_BLOCKER = TASK_REVIEW_EXHAUSTION_BLOCKER;
/** Bounded cap on additive per-candidate review-budget extension. */
export const MAX_HUMAN_REVIEW_GRANT_PASSES = 2;

export interface TaskReviewPromptInput {
  task: ProjectTask;
  reviewer: string;
  subject: TaskEvidenceCandidateSubject;
  baselineHeadSha?: string;
  changedFiles: readonly string[];
  reviewRunId?: string;
}

export interface TaskReviewPreparation {
  reviewRunId: string;
  task: ProjectTask;
  reviewer: string;
  subject: TaskEvidenceCandidateSubject;
  changedFiles: string[];
  baselineHeadSha?: string;
  prompt: string;
  preparedAt: string;
}

export interface TaskReviewOptions {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  reviewer: string;
  reviewRunId?: string;
  outcome: TaskReviewOutcome;
  findings?: readonly string[];
  /** Replaces `findings`. Every path parses it again before recording. */
  typedFindings?: unknown;
  execution?: WorkerExecution;
  /** Reason from the reviewer. Recorded as the summary of typed findings. */
  reason?: string;
  implementationRunId?: string;
  changedFiles?: readonly string[];
  workerProtocol?: string;
  workerRole?: string;
  workerStatus?: string;
  assuranceLevel?: AssuranceLevel;
  resourceId?: string;
  resourceCostClass?: ResourceCostClass;
  resourceFamily?: string;
  expectedSubject?: TaskEvidenceCandidateSubject;
  expectedChangedFiles?: readonly string[];
}

export interface TaskReviewRecord extends TaskEvidenceRecord {
  type: "review";
  result: TaskReviewOutcome;
  reviewer: string;
  findings: string[];
  implementationRunId?: string;
}

export interface TaskReviewResult {
  taskId: string;
  runId: string;
  reviewer: string;
  outcome: TaskReviewOutcome;
  findings: string[];
  subject: TaskEvidenceCandidateSubject;
  changedFiles: string[];
  evidence: TaskReviewRecord;
  prompt: string;
}

export interface TaskReviewAssessment {
  record: TaskReviewRecord;
  freshness: TaskEvidenceFreshness;
  reason: string;
}

function reviewRunId(): string {
  return `review-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const TASK_REVIEW_SESSIONS_PATH = ".agentic/reviews";

/** Serialize review-budget consumption with scarce worker issuance per task. */
export async function withTaskReviewBudgetLock<T>(
  rootDirectory: string,
  taskId: string,
  run: () => Promise<T>,
): Promise<T> {
  return withLocalMutationLock({
    path: await resolveContainedAgenticPath(rootDirectory, `${TASK_REVIEW_SESSIONS_PATH}/.budget-locks/${taskId}.lock`),
    kind: "task-review-budget",
    command: "task review budget",
    taskId,
    timeoutMs: 10_000,
  }, run);
}

interface StoredTaskReviewPreparation {
  protocol: "review-v1";
  reviewRunId: string;
  taskId: string;
  reviewer: string;
  origin: TaskReviewOrigin;
  workerRunId?: string;
  subject: TaskEvidenceCandidateSubject;
  changedFiles: string[];
  baselineHeadSha?: string;
  preparedAt: string;
}

function reviewSessionPath(rootDirectory: string, taskId: string, id: string): string {
  return join(rootDirectory, TASK_REVIEW_SESSIONS_PATH, taskId, `${id}.json`);
}

function validateReviewRunId(value: string): string {
  if (!isSafeRunId(value)) {
    throw new Error("Review run id must be a compact identifier.");
  }
  return value;
}

async function writePreparedReview(
  rootDirectory: string,
  preparation: StoredTaskReviewPreparation,
): Promise<void> {
  const content = `${JSON.stringify(preparation)}\n`;
  return withLifecyclePublication(rootDirectory, "review preparation publication", async () => {
    const path = reviewSessionPath(rootDirectory, preparation.taskId, preparation.reviewRunId);
    await resolveContainedAgenticPath(rootDirectory, relative(rootDirectory, path).replace(/\\/g, "/"), "file");
    await mkdir(join(rootDirectory, TASK_REVIEW_SESSIONS_PATH, preparation.taskId), { recursive: true });
    try {
      await writeFile(path, content, { encoding: "utf8", flag: "wx" });
    } catch (error: unknown) {
      if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
        throw new Error(`Review run already exists: ${preparation.reviewRunId}.`);
      }
      throw error;
    }
  });
}

async function readPreparedReview(
  rootDirectory: string,
  taskId: string,
  id: string,
): Promise<StoredTaskReviewPreparation> {
  const reviewRunIdValue = validateReviewRunId(id);
  let value: unknown;
  try {
    value = JSON.parse(await readFile(reviewSessionPath(rootDirectory, taskId, reviewRunIdValue), "utf8"));
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      throw new Error(`Prepared review run not found: ${reviewRunIdValue}. Run --prompt first.`);
    }
    throw error;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Prepared review run is malformed: ${reviewRunIdValue}.`);
  }
  const raw = value as Record<string, unknown>;
  if (raw.protocol !== "review-v1" || raw.reviewRunId !== reviewRunIdValue || raw.taskId !== taskId) {
    throw new Error(`Prepared review run identity mismatch: ${reviewRunIdValue}.`);
  }
  if (typeof raw.reviewer !== "string" || !raw.subject || typeof raw.subject !== "object" || Array.isArray(raw.subject)) {
    throw new Error(`Prepared review run is malformed: ${reviewRunIdValue}.`);
  }
  if (!Array.isArray(raw.changedFiles) || typeof raw.preparedAt !== "string") {
    throw new Error(`Prepared review run is malformed: ${reviewRunIdValue}.`);
  }
  const origin = raw.origin === undefined ? "standalone" : raw.origin;
  if (origin !== "standalone" && origin !== "worker") {
    throw new Error(`Prepared review run is malformed: ${reviewRunIdValue}.`);
  }
  let workerRunId: string | undefined;
  if (raw.workerRunId !== undefined) {
    if (typeof raw.workerRunId !== "string") {
      throw new Error(`Prepared review run origin binding is malformed: ${reviewRunIdValue}.`);
    }
    workerRunId = validateReviewRunId(raw.workerRunId);
  }
  if ((origin === "worker" && workerRunId !== reviewRunIdValue) || (origin === "standalone" && workerRunId !== undefined)) {
    throw new Error(`Prepared review run origin binding is malformed: ${reviewRunIdValue}.`);
  }
  return {
    protocol: "review-v1",
    reviewRunId: reviewRunIdValue,
    taskId,
    reviewer: raw.reviewer,
    origin,
    ...(workerRunId ? { workerRunId } : {}),
    subject: raw.subject as TaskEvidenceCandidateSubject,
    changedFiles: raw.changedFiles.filter((path): path is string => typeof path === "string"),
    ...(typeof raw.baselineHeadSha === "string" ? { baselineHeadSha: raw.baselineHeadSha } : {}),
    preparedAt: raw.preparedAt,
  };
}

function normalizedFindings(findings: readonly string[] | undefined): string[] {
  return [...new Set((findings ?? [])
    .map((finding) => finding.replace(/\s+/g, " ").trim())
    .filter((finding) => finding.length > 0))];
}

function requireReviewableTask(task: ProjectTask, reviewer: string): void {
  if (task.state !== "doing" && task.state !== "review") {
    throw new Error(`Task ${task.id} is ${task.state}; expected doing or review for independent review.`);
  }
  if (task.owner === "none") {
    throw new Error(`Task ${task.id} has no implementation owner for independent review.`);
  }
  if (task.owner === reviewer) {
    throw new Error("Implementation owner cannot certify the same task as independent reviewer.");
  }
}

function reviewSubject(
  subject: TaskEvidenceCandidateSubject,
  baselineId: string | undefined,
): TaskEvidenceCandidateSubject {
  return baselineId ? { ...subject, baselineId } : subject;
}

async function resolveReviewResourceCostClass(options: {
  rootDirectory: string;
  resourceId?: string;
  resourceCostClass?: ResourceCostClass;
}): Promise<ResourceCostClass | undefined> {
  if (options.resourceCostClass !== undefined) return options.resourceCostClass;
  if (options.resourceId === undefined) return undefined;
  const config = await readAgenticConfigFile(options.rootDirectory);
  return config.resources?.workers.find((worker) => worker.id === options.resourceId)?.costClass;
}

function reviewSummary(
  outcome: TaskReviewOutcome,
  findings: readonly string[],
): string {
  if (outcome === "pass") return "Independent review passed.";
  const joined = findings.join("; ");
  // The complete list stays in `findings`. An oversized summary must not
  // make a valid objection impossible to record.
  return joined.length > TASK_EVIDENCE_SUMMARY_MAX_LENGTH
    ? `Independent review ${outcome} with ${findings.length} findings.`
    : joined || `Independent review ${outcome}.`;
}

/** A repeat must name a review of this task that recorded the same key. */
async function assertKnownRepeats(rootDirectory: string, taskId: string, typed: ReviewFindings): Promise<void> {
  if (!typed.items.some((item) => item.repeats)) return;
  const records = await readTaskEvidence(rootDirectory, taskId);
  for (const { key, repeats } of typed.items) {
    if (repeats && !records.some((record) => record.type === "review" && record.runId === repeats
      && record.typedFindings?.items.some((item) => item.key === key))) {
      throw new Error(`Finding ${key} repeats ${repeats}, but no review of task ${taskId} with that run recorded the key. Correct or omit repeats.`);
    }
  }
}

async function assertReviewBudgetAllowsRecord(options: {
  issuance?: boolean;
  resultRun?: string;
  technicalFailure?: boolean;
  reviewer: string;
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  resourceCostClass?: ResourceCostClass;
}): Promise<void> {
  // Keep the canonical gate as the budget authority without introducing a
  // second grant/decision implementation in the review recorder.
  const { evaluateTaskCompletionGate, reviewSpending } = await import("./gate.js");
  const gate = await evaluateTaskCompletionGate({
    rootDirectory: options.rootDirectory,
    taskDirectory: options.taskDirectory,
    taskId: options.taskId,
  });
  const budget = reviewSpending(gate);
  const state = gate[continuation];
  if (state) {
    if (options.resourceCostClass === "scarce-frontier"
      || !(options.issuance ? state.phase === "review"
        : state.phase === "review-issued" && state.runId === options.resultRun && state.agent === options.reviewer)) {
      throw new Error("Review continuation requires its single reserved independent review worker.");
    }
    return;
  }
  if (!budget) return;
  // An optional review cannot hold completion, so a verdict from an issued run
  // must stay recordable. Only another technical failure stops here.
  if (!gate.review.budget && options.resultRun && !options.technicalFailure) return;
  if (budget.passesUsed >= budget.effectiveMaxReviewPasses) {
    throw new Error(
      `Review budget exhausted for task ${options.taskId}; an explicit human decision is required before another review record.`,
    );
  }
  if (options.resourceCostClass === "scarce-frontier"
    && budget.frontierPassesUsed >= budget.maxFrontierReviewPasses) {
    throw new Error(
      `Frontier review budget exhausted for task ${options.taskId}; no additional scarce-frontier review record may be appended.`,
    );
  }
}

function sameReviewSubject(
  left: TaskEvidenceCandidateSubject,
  right: TaskEvidenceCandidateSubject,
): boolean {
  return left.taskId === right.taskId
    && left.repository === right.repository
    && left.baselineId === right.baselineId
    && left.candidateId === right.candidateId
    && left.worktreeId === right.worktreeId;
}

function renderCorrectnessRequirements(task: ProjectTask): string[] {
  const groups: Array<[string, string[] | undefined]> = [
    ["Assumptions", task.correctnessAssumptions],
    ["Invariants", task.invariants],
    ["Required evidence", task.requiredEvidence],
    ["Review questions", task.reviewQuestions],
    ["Counterexample searches", task.counterexampleSearches],
  ];
  const populated = groups.filter(([, items]) => items && items.length > 0);
  if (populated.length === 0) return [];
  return [
    "Correctness requirements:",
    ...populated.flatMap(([label, items]) => [label + ":", ...(items ?? []).map((item) => `- ${item}`)]),
    "",
  ];
}

export function renderTaskReviewPrompt(input: TaskReviewPromptInput): string {
  const baseline = input.baselineHeadSha ?? "unavailable";
  const current = input.subject.headSha ?? "unavailable";
  const changed = input.changedFiles.length > 0
    ? input.changedFiles.map((path) => `- ${path}`)
    : ["- none detected"];
  const findingsRule = "Record concrete findings for the fixer; an empty finding list is valid only when the review passes.";

  return [
    `Reviewer: ${input.reviewer}`,
    `Review run: ${input.reviewRunId ?? "pending"}`,
    `Task: ${input.task.id} - ${input.task.title}`,
    `Review assurance: ${resolveTaskPolicy(input.task).requirements.assurance}`,
    `Evaluated HEAD: ${current}`,
    `Baseline: ${input.subject.baselineId}`,
    `Candidate: ${input.subject.candidateId}`,
    `Worktree: ${input.subject.worktreeId}`,
    "",
    "Baseline-to-current diff:",
    `- baseline HEAD: ${baseline}`,
    `- current HEAD: ${current}`,
    ...changed,
    "",
    "Review instructions:",
    "- Inspect the implementation and task diff; do not continue implementation work.",
    "- Review two explicit axes and label each finding with the axis it concerns (for example \"Spec: ...\" or \"Engineering: ...\").",
    "  - Spec correctness: goal and acceptance criteria, external and missing behavior, declared scope, scope creep, invariants, and required claims/evidence.",
    "  - Engineering quality: repository conventions, unnecessary complexity or duplication, poor abstraction, speculative generality, primitive obsession, leaky boundaries, coupling/module ownership, avoidable smells or dependencies, and maintainability.",
    "- Keep findings concrete and proportional; a matter of taste is not an invented blocker and does not authorize unrelated refactoring.",
    "- Disclose coverage explicitly: state what was not inspected rather than implying exhaustive completeness.",
    "- Report one Overall outcome, and keep it conservative: if either axis requires changes or fails, the Overall outcome cannot be pass.",
    "- Check every acceptance criterion and the declared scope.",
    "- Challenge hidden assumptions, failure paths, and counterexamples.",
    "- Green tests alone are not correctness proof; inspect behavior and risk explicitly.",
    "- Inspect current candidate-bound, registered, gate-eligible verification evidence with apk task gate <task-id> or apk task provenance <task-id> --json. Stale, failed, missing, or untrusted evidence cannot be reused.",
    "- Run focused counterexamples for unresolved risks. Do not automatically rerun the full suite, coverage, build, or release pipeline already proved by current trusted evidence; justify a broader rerun when that evidence is insufficient.",
    "- Read the task, baseline-to-current diff, and exact relevant context in a fresh review context; do not inherit the implementation conversation or dump unrelated source/test output.",
    `- ${findingsRule}`,
    "- Optional typed findings (apk-review-findings-v1) record severity, scope and a stable key. Give a defect seen in an earlier review the same key. Only in-scope defects can block; note anything older or unrelated as advisory.",
    "",
    "Acceptance criteria:",
    ...input.task.acceptanceCriteria.map((criterion) => `- ${criterion}`),
    "",
    ...renderCorrectnessRequirements(input.task),
    "Allowed files:",
    ...input.task.allowedFiles.map((path) => `- ${path}`),
    "",
    "Forbidden files:",
    ...input.task.forbiddenFiles.map((path) => `- ${path}`),
    "",
    "Submit one Overall outcome: pass, changes_requested, or fail.",
    "",
  ].join("\n");
}

export async function prepareTaskReview(
  options: {
    rootDirectory: string;
    taskDirectory: string;
    taskId: string;
    reviewer: string;
    changedFiles?: readonly string[];
    reviewRunId?: string;
    origin?: TaskReviewOrigin;
    workerRunId?: string;
    resourceId?: string;
    resourceCostClass?: ResourceCostClass;
  },
): Promise<TaskReviewPreparation> {
  return withLifecycleAdmission(options.rootDirectory, () => prepareTaskReviewAdmitted(options));
}

async function prepareTaskReviewAdmitted(options: Parameters<typeof prepareTaskReview>[0]): Promise<TaskReviewPreparation> {
  const reviewer = await requireAgent(options.rootDirectory, options.reviewer);
  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  requireReviewableTask(task, reviewer.id);
  if (task.dependsOn.length > 0) {
    const admission = await evaluateTaskDependencyAdmission({
      rootDirectory: options.rootDirectory,
      taskDirectory: options.taskDirectory,
      task,
    });
    const blockers = conditionalDependencyBlockers(admission);
    if (blockers.length > 0) {
      throw new Error(`Task ${task.id} cannot be admitted for review: ${blockers.join("; ")}`);
    }
  }
  const resourceCostClass = await resolveReviewResourceCostClass(options);
  await assertReviewBudgetAllowsRecord({
    rootDirectory: options.rootDirectory,
    taskDirectory: options.taskDirectory,
    taskId: task.id,
    reviewer: reviewer.id,
    issuance: options.origin === "worker" && options.workerRunId?.startsWith("work-cont-"),
    resourceCostClass,
  });
  const baseline = await readTaskBaseline(options.rootDirectory, task.id);
  const taskRelativePath = relative(options.rootDirectory, taskPath).replace(/\\/g, "/");
  const snapshot = await captureTaskScope({
    rootDirectory: options.rootDirectory,
    task,
    taskPath: taskRelativePath,
    baseline,
    changedFiles: options.changedFiles,
  });
  const changedFiles = snapshot.changedFiles;
  const capturedSubject = await captureTaskEvidenceSubject(
    options.rootDirectory,
    task,
    changedFiles,
    baseline,
    { allowUnresolvedLineage: true, taskPath: taskRelativePath },
  );
  const subject = reviewSubject(capturedSubject, baseline?.baselineId);
  if (!snapshot.comparisonKnown) {
    const attributionApproval = await currentTaskAttributionApproval({
      rootDirectory: options.rootDirectory,
      task,
      baseline,
      subject,
      changedFiles,
      outOfScopeFiles: snapshot.outOfScopeFiles,
      forbiddenTouchedFiles: snapshot.forbiddenTouchedFiles,
    });
    if (!attributionApproval?.valid) {
      throw new Error(`Cannot prepare review for an ambiguous candidate: ${snapshot.diagnostics.join(" ")}`);
    }
  }
  const preparedAt = new Date().toISOString();
  const preparedRunId = validateReviewRunId(options.reviewRunId ?? reviewRunId());
  const origin = options.origin ?? "standalone";
  const workerRunId = options.workerRunId === undefined ? undefined : validateReviewRunId(options.workerRunId);
  if ((origin === "worker" && workerRunId !== preparedRunId) || (origin === "standalone" && workerRunId !== undefined)) {
    throw new Error(`Review run origin binding is malformed: ${preparedRunId}.`);
  }
  await withWorkerReviewLifecycleLock(options.rootDirectory, task.id, preparedRunId, async () => {
    if (task.dependsOn.length > 0) {
      const currentAdmission = await evaluateTaskDependencyAdmission({
        rootDirectory: options.rootDirectory,
        taskDirectory: options.taskDirectory,
        task,
      });
      const blockers = conditionalDependencyBlockers(currentAdmission);
      if (blockers.length > 0) {
        throw new Error(`Task ${task.id} cannot be admitted for review: ${blockers.join("; ")}`);
      }
    }
    await writePreparedReview(options.rootDirectory, {
      protocol: "review-v1",
      reviewRunId: preparedRunId,
      taskId: task.id,
      reviewer: reviewer.id,
      origin,
      ...(workerRunId ? { workerRunId } : {}),
      subject,
      changedFiles,
      ...(baseline?.headSha ? { baselineHeadSha: baseline.headSha } : {}),
      preparedAt,
    });
  });
  return {
    reviewRunId: preparedRunId,
    task,
    reviewer: reviewer.id,
    subject,
    changedFiles,
    ...(baseline?.headSha ? { baselineHeadSha: baseline.headSha } : {}),
    prompt: renderTaskReviewPrompt({
      task,
      reviewer: reviewer.id,
      subject,
      baselineHeadSha: baseline?.headSha,
      changedFiles,
      reviewRunId: preparedRunId,
    }),
    preparedAt,
  };
}

export function asTaskReviewRecord(record: TaskEvidenceRecord): TaskReviewRecord | undefined {
  if (
    record.type !== "review" ||
    !TASK_REVIEW_OUTCOMES.includes(record.result as TaskReviewOutcome) ||
    !record.reviewer
  ) {
    return undefined;
  }
  return {
    ...record,
    type: "review",
    result: record.result as TaskReviewOutcome,
    reviewer: record.reviewer,
    findings: record.findings ?? [],
  };
}

export async function recordTaskReview(options: TaskReviewOptions): Promise<TaskReviewResult> {
  // Issuance can transition doing to review while holding this same budget.
  // Both paths must acquire the budget before common task coordination.
  return withLifecycleAdmission(options.rootDirectory, () =>
    withTaskReviewBudgetLock(options.rootDirectory, options.taskId, () =>
      withCommonTaskLock(options.rootDirectory, options.taskId, "review result", () =>
        recordTaskReviewAdmitted(options))));
}

async function recordTaskReviewAdmitted(options: Parameters<typeof recordTaskReview>[0]): Promise<TaskReviewResult> {
  let resourceId = options.resourceId;
  let resourceFamily = options.resourceFamily;
  let resourceCostClass = options.resourceCostClass;
  let prepared: TaskReviewPreparation;
  if (options.reviewRunId) {
    const stored = await readPreparedReview(
      options.rootDirectory,
      options.taskId,
      options.reviewRunId,
    );
    const reviewer = await requireAgent(options.rootDirectory, options.reviewer);
    const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
    const { task } = await loadTaskFile(taskPath);
    requireReviewableTask(task, reviewer.id);
    if (stored.reviewer !== reviewer.id) {
      throw new Error(`Prepared review run ${stored.reviewRunId} belongs to reviewer ${stored.reviewer}, not ${reviewer.id}.`);
    }
    if (stored.origin === "worker") {
      const workerRunId = stored.workerRunId;
      if (!workerRunId) {
        throw new Error(`Worker-bound review run ${stored.reviewRunId} has no worker run binding.`);
      }
      const activeSession = await readActiveWorkerSession(
        options.rootDirectory,
        task.id,
        workerRunId,
      );
      if (
        activeSession.runId !== stored.reviewRunId
        || activeSession.owner !== reviewer.id
        || activeSession.role !== "review"
        || activeSession.workerPackage.review?.reviewRunId !== stored.reviewRunId
        || activeSession.workerPackage.review?.taskId !== task.id
        || activeSession.workerPackage.review?.reviewer !== reviewer.id
      ) {
        throw new Error(`Worker-bound review run ${stored.reviewRunId} does not match an active worker session.`);
      }
      // Worker-bound evidence must inherit the immutable issuance provenance.
      // Do not consult the current registry: a reclassification must not alter
      // the historical cost class, and an old package without one remains
      // unknown for the gate's fail-closed accounting.
      resourceId = activeSession.workerPackage.provenance.resourceId;
      resourceCostClass = activeSession.workerPackage.provenance.resourceCostClass;
      // Both result entrypoints use the package. Never backfill a missing
      // historical family from a later registry.
      resourceFamily = activeSession.workerPackage.provenance.resourceFamily;
    } else {
      resourceCostClass = await resolveReviewResourceCostClass(options);
    }
    const baseline = await readTaskBaseline(options.rootDirectory, task.id);
    const snapshot = await captureTaskScope({
      rootDirectory: options.rootDirectory,
      task,
      taskPath: relative(options.rootDirectory, taskPath).replace(/\\/g, "/"),
      baseline,
    });
    const currentCaptured = await captureTaskEvidenceSubject(
      options.rootDirectory,
      task,
      snapshot.changedFiles,
      baseline,
      { allowUnresolvedLineage: true, taskPath: relative(options.rootDirectory, taskPath).replace(/\\/g, "/") },
    );
    const currentSubject = reviewSubject(currentCaptured, baseline?.baselineId);
    if (!snapshot.comparisonKnown) {
      const attributionApproval = await currentTaskAttributionApproval({
        rootDirectory: options.rootDirectory,
        task,
        baseline,
        subject: currentSubject,
        changedFiles: snapshot.changedFiles,
        outOfScopeFiles: snapshot.outOfScopeFiles,
        forbiddenTouchedFiles: snapshot.forbiddenTouchedFiles,
      });
      if (!attributionApproval?.valid) {
        throw new Error(`Cannot record review for an ambiguous candidate: ${snapshot.diagnostics.join(" ")}`);
      }
    }
    if (!sameReviewSubject(stored.subject, currentSubject)) {
      throw new Error(
        `Review run ${stored.reviewRunId} is stale/mixed-revision: prepared candidate ${stored.subject.candidateId} differs from current candidate ${currentSubject.candidateId}. Prepare a new review prompt.`,
      );
    }
    prepared = {
      task,
      reviewer: reviewer.id,
      reviewRunId: stored.reviewRunId,
      subject: stored.subject,
      changedFiles: snapshot.changedFiles,
      ...(stored.baselineHeadSha ? { baselineHeadSha: stored.baselineHeadSha } : {}),
      prompt: renderTaskReviewPrompt({
        task,
        reviewer: reviewer.id,
        subject: stored.subject,
        baselineHeadSha: stored.baselineHeadSha,
        changedFiles: snapshot.changedFiles,
        reviewRunId: stored.reviewRunId,
      }),
      preparedAt: stored.preparedAt,
    };
  } else {
    resourceCostClass = await resolveReviewResourceCostClass(options);
    prepared = await prepareTaskReview({
      ...options,
      reviewRunId: reviewRunId(),
      resourceCostClass,
    });
  }
  if (options.expectedSubject && !sameReviewSubject(options.expectedSubject, prepared.subject)) {
    throw new Error(`Review run ${prepared.reviewRunId} does not match the issued worker review subject.`);
  }
  if (options.expectedChangedFiles && JSON.stringify([...options.expectedChangedFiles].sort()) !== JSON.stringify([...prepared.changedFiles].sort())) {
    throw new Error(`Review run ${prepared.reviewRunId} changed files do not match the issued worker review package.`);
  }
  const runId = prepared.reviewRunId;
  const typed = options.typedFindings === undefined ? undefined : parseReviewFindings(options.typedFindings);
  if (typed) {
    if (options.findings?.length) throw new Error("Use either typed findings or string findings in one review, not both.");
    assertReviewFindingsVerdict(typed, options.outcome);
    await assertKnownRepeats(options.rootDirectory, prepared.task.id, typed);
  }
  if (options.outcome === "pass") {
    assertAdvisoryNotes([...(options.findings ?? []), ...(typed && options.reason ? [options.reason] : [])]);
  }
  const strings = typed ? reviewFindingStrings(typed, options.outcome) : [];
  const findings = strings.length > 0 ? strings : normalizedFindings(typed && options.reason ? [options.reason] : options.findings);
  await assertReviewBudgetAllowsRecord({
    rootDirectory: options.rootDirectory,
    taskDirectory: options.taskDirectory,
    taskId: prepared.task.id,
    reviewer: prepared.reviewer,
    resultRun: runId,
    technicalFailure: options.execution?.failure !== undefined,
    resourceCostClass,
  });
  const reserved = runId.startsWith("work-cont-");
  const assuranceLevel = options.assuranceLevel ?? (reserved ? "independent" : resolveTaskPolicy(prepared.task).requirements.assurance);
  if (reserved && options.outcome === "pass" && (assuranceLevel !== "independent"
    || (options.workerRole !== undefined && options.workerRole !== "review")
    || (options.workerStatus !== undefined && options.workerStatus !== "completed")
    || (options.workerProtocol !== undefined && options.workerProtocol !== "apk-worker-v1"))) {
    throw new Error("Review continuation requires an independent worker pass.");
  }
  if (options.outcome === "pass" && !reviewMeetsExplicitFloor(prepared.task, assuranceLevel)) {
    throw new Error("The review-independent tag requires independent or diverse assurance.");
  }
  const evidence = await appendTaskEvidence(options.rootDirectory, {
    taskId: prepared.task.id,
    runId,
    agent: prepared.reviewer,
    type: "review",
    result: options.outcome,
    gateEligible: true,
    subject: prepared.subject,
    reviewer: prepared.reviewer,
    implementationRunId: options.implementationRunId,
    workerProtocol: options.workerProtocol,
    workerRole: options.workerRole,
    workerStatus: options.workerStatus,
    assuranceLevel,
    resourceId,
    resourceCostClass,
    resourceFamily,
    findings,
    ...(typed ? { typedFindings: typed } : {}),
    ...(options.execution ? { execution: options.execution } : {}),
    summary: (typed && options.reason) || reviewSummary(options.outcome, findings),
  }, {
    conflictsWith: (record) => record.type === "review" && record.runId === runId,
    conflictMessage: `Review run already has a result: ${runId}.`,
  });
  const reviewRecord = asTaskReviewRecord(evidence);
  if (!reviewRecord) {
    throw new Error("Review evidence did not produce a valid review record.");
  }
  const reviewerAgent = await requireAgent(options.rootDirectory, prepared.reviewer);
  await appendRunLog(options.rootDirectory, {
    event: "review",
    agent: reviewerAgent,
    task: prepared.task.id,
    runId,
    state: prepared.task.state,
    outcome: "ok",
    reason: continuationResultAudit(evidence),
  });
  return {
    taskId: prepared.task.id,
    runId,
    reviewer: prepared.reviewer,
    outcome: options.outcome,
    findings,
    subject: prepared.subject,
    changedFiles: prepared.changedFiles,
    evidence: reviewRecord,
    prompt: renderTaskReviewPrompt({
      task: prepared.task,
      reviewer: prepared.reviewer,
      subject: prepared.subject,
      baselineHeadSha: prepared.baselineHeadSha,
      changedFiles: prepared.changedFiles,
      reviewRunId: runId,
    }),
  };
}

export async function cleanupPreparedWorkerReview(options: {
  rootDirectory: string;
  preparation: TaskReviewPreparation;
}): Promise<"removed" | "absent" | "preserved"> {
  const expected = options.preparation;
  return withWorkerReviewLifecycleLock(options.rootDirectory, expected.task.id, expected.reviewRunId, async () => {
    try {
      const active = await readActiveWorkerSession(options.rootDirectory, expected.task.id, expected.reviewRunId);
      if (
        active.role === "review"
        && active.owner === expected.reviewer
        && active.workerPackage.review?.reviewRunId === expected.reviewRunId
        && active.workerPackage.review.taskId === expected.task.id
        && active.workerPackage.review.reviewer === expected.reviewer
      ) {
        return "preserved";
      }
    } catch {
      // Missing, incomplete, or malformed worker state cannot protect a prepared review orphan.
    }

    let stored: StoredTaskReviewPreparation;
    try {
      stored = await readPreparedReview(options.rootDirectory, expected.task.id, expected.reviewRunId);
    } catch (error: unknown) {
      if (error instanceof Error && error.message.startsWith("Prepared review run not found:")) {
        return "absent";
      }
      return "preserved";
    }

    const exactWorkerPreparation = stored.origin === "worker"
      && stored.workerRunId === expected.reviewRunId
      && stored.taskId === expected.task.id
      && stored.reviewer === expected.reviewer
      && stored.preparedAt === expected.preparedAt
      && sameReviewSubject(stored.subject, expected.subject)
      && JSON.stringify([...stored.changedFiles].sort()) === JSON.stringify([...expected.changedFiles].sort());
    if (!exactWorkerPreparation) {
      return "preserved";
    }

    const removalPath = reviewSessionPath(options.rootDirectory, expected.task.id, expected.reviewRunId);
    await resolveContainedAgenticPath(options.rootDirectory, relative(options.rootDirectory, removalPath).replace(/\\/g, "/"), "file");
    await withLifecyclePublication(options.rootDirectory, "worker review preparation cleanup", () => rm(removalPath));
    return "removed";
  });
}

export async function listTaskReviews(
  rootDirectory: string,
  taskId: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<TaskReviewRecord[]> {
  const records = await readTaskEvidence(rootDirectory, taskId, diagnosticSnapshot);
  return records
    .map(asTaskReviewRecord)
    .filter((record): record is TaskReviewRecord => record !== undefined);
}

export function assessTaskReview(
  record: TaskReviewRecord,
  currentSubject: TaskEvidenceCandidateSubject,
): TaskReviewAssessment {
  const freshness = compareTaskEvidenceFreshness(record, currentSubject);
  return {
    record,
    freshness: freshness.freshness,
    reason: freshness.reason,
  };
}

export function assessTaskReviews(
  records: readonly TaskReviewRecord[],
  currentSubject: TaskEvidenceCandidateSubject,
): TaskReviewAssessment[] {
  return records.map((record) => assessTaskReview(record, currentSubject));
}

export function renderTaskReviewResult(result: TaskReviewResult): string {
  return [
    `Task: ${result.taskId}`,
    `Review run: ${result.runId}`,
    `Reviewer: ${result.reviewer}`,
    `Outcome: ${result.outcome}`,
    `Changed files: ${result.changedFiles.length}`,
    `Subject: baseline=${result.subject.baselineId} candidate=${result.subject.candidateId} worktree=${result.subject.worktreeId}`,
    `Evidence: ${result.evidence.id}`,
    "Findings:",
    ...(result.findings.length > 0 ? result.findings.map((finding) => `  - ${finding}`) : ["  - none"]),
    ...(result.evidence.typedFindings ? renderReviewFindings(result.evidence.typedFindings) : []),
    "",
  ].join("\n");
}

export interface TaskHumanDecisionRecord extends TaskEvidenceRecord {
  type: "human-decision";
  decision: TaskHumanDecisionKind;
  actor: string;
  resolvedBlocker?: string;
  acceptedCommits?: string[];
  reviewBudgetGrant?: number;
  trustModel: string;
}

export interface TaskHumanDecisionAssessment {
  record: TaskHumanDecisionRecord;
  freshness: TaskEvidenceFreshness;
  reason: string;
  grantPasses: number;
}

export interface TaskDecisionRecordOptions {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  /** Registered agent appending the operator-relayed decision record. */
  recorder: string;
  /** Explicit human/operator identity making the decision; must be distinct from the recording agent. */
  actor: string;
  decision: TaskHumanDecisionKind;
  reason: string;
  reviewBudgetGrant?: number;
  acceptedCommits?: readonly string[];
}

export interface TaskHumanDecisionResult {
  taskId: string;
  runId: string;
  recorder: string;
  actor: string;
  decision: TaskHumanDecisionKind;
  reason: string;
  gateEligible: boolean;
  subject: TaskEvidenceCandidateSubject;
  evidence: TaskHumanDecisionRecord;
}

export async function recordTaskHumanDecision(
  options: TaskDecisionRecordOptions,
): Promise<TaskHumanDecisionResult> {
  return withLifecycleAdmission(options.rootDirectory, () =>
    withCommonTaskLock(options.rootDirectory, options.taskId, "human decision", () =>
      recordTaskHumanDecisionAdmitted(options)));
}

async function recordTaskHumanDecisionAdmitted(options: Parameters<typeof recordTaskHumanDecision>[0]): Promise<TaskHumanDecisionResult> {
  const recorderAgent = await requireAgent(options.rootDirectory, options.recorder);
  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  if (task.state !== "doing" && task.state !== "review") {
    throw new Error(`Task ${task.id} is ${task.state}; human decisions apply while doing or review.`);
  }
  if (await hasActiveContinuation(options.rootDirectory, task.id)) {
    throw new Error("A repair continuation cannot be renewed or replaced with a human decision.");
  }
  const actor = options.actor.replace(/\s+/g, " ").trim();
  if (actor.length === 0) {
    throw new Error("An explicit --actor human/operator identity is required.");
  }
  if (actor.length > 120) {
    throw new Error("Actor must be at most 120 characters.");
  }
  if (actor === recorderAgent.id) {
    throw new Error(
      "Operator actor must be distinct from the recording agent; an agent cannot authorize itself.",
    );
  }
  const reason = options.reason.replace(/\s+/g, " ").trim();
  if (reason.length === 0) {
    throw new Error("A non-empty decision reason is required.");
  }
  if (reason.length > 320) {
    throw new Error("Decision reason must be at most 320 characters.");
  }
  let grant: number | undefined;
  if (options.decision === "grant-review-passes") {
    const value = options.reviewBudgetGrant ?? 1;
    if (value < 1 || value > MAX_HUMAN_REVIEW_GRANT_PASSES) {
      throw new Error(`--passes must be between 1 and ${MAX_HUMAN_REVIEW_GRANT_PASSES}.`);
    }
    grant = value;
  } else if (options.reviewBudgetGrant !== undefined) {
    throw new Error("--passes is only valid for grant-review-passes decisions.");
  }
  const acceptedCommits = options.acceptedCommits === undefined
    ? undefined
    : [...new Set(options.acceptedCommits.map((commit) => commit.trim()).filter((commit) => commit.length > 0))];
  if (options.decision === "accept-attribution" && (!acceptedCommits || acceptedCommits.length === 0)) {
    throw new Error("--commits must name at least one intervening commit for accept-attribution.");
  }
  if (options.decision !== "accept-attribution" && acceptedCommits !== undefined) {
    throw new Error("--commits is only valid for accept-attribution.");
  }
  const baseline = await readTaskBaseline(options.rootDirectory, task.id);
  const snapshot = await captureTaskScope({
    rootDirectory: options.rootDirectory,
    task,
    taskPath,
    baseline,
  });
  const captured = await captureTaskEvidenceSubject(
    options.rootDirectory,
    task,
    snapshot.changedFiles,
    baseline,
    {
      allowUnresolvedLineage: options.decision === "accept-attribution",
      taskPath: relative(options.rootDirectory, taskPath).replace(/\\/g, "/"),
    },
  );
  const subject = baseline ? { ...captured, baselineId: baseline.baselineId } : captured;
  const attributionApproval = options.decision === "accept-attribution"
    ? await validateTaskAttributionApproval({
      rootDirectory: options.rootDirectory,
      task,
      baseline,
      changedFiles: snapshot.changedFiles,
      outOfScopeFiles: snapshot.outOfScopeFiles,
      forbiddenTouchedFiles: snapshot.forbiddenTouchedFiles,
      acceptedCommits: acceptedCommits ?? [],
    })
    : { valid: false, diagnostics: [] as string[] };
  if (options.decision === "accept-attribution" && !attributionApproval.valid) {
    throw new Error(attributionApproval.diagnostics.join(" ") || "Attribution approval does not cover the current scope blocker.");
  }
  const gateEligible = options.decision === "accept-attribution"
    ? attributionApproval.valid
    : snapshot.comparisonKnown
      && snapshot.outOfScopeFiles.length === 0
      && snapshot.forbiddenTouchedFiles.length === 0;
  const runId = `decision-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const appended = await appendTaskEvidence(options.rootDirectory, {
    taskId: task.id,
    runId,
    agent: recorderAgent.id,
    gateEligible,
    type: "human-decision",
    result: options.decision === "changes-required" ? "changes_requested" : "pass",
    subject,
    decision: options.decision,
    actor,
    ...(options.decision === "accept-current"
      ? { resolvedBlocker: TASK_REVIEW_EXHAUSTION_BLOCKER }
      : {}),
    ...(options.decision === "accept-attribution"
      ? { resolvedBlocker: TASK_ATTRIBUTION_BLOCKER, acceptedCommits }
      : {}),
    ...(grant !== undefined ? { reviewBudgetGrant: grant } : {}),
    trustModel: TASK_DECISION_TRUST_MODEL,
    summary: reason,
  });
  await appendRunLog(options.rootDirectory, {
    event: "review",
    agent: recorderAgent,
    task: task.id,
    runId,
    state: task.state,
    outcome: "ok",
    reason: `human decision ${options.decision} actor=${actor} (operator-asserted)`,
  });
  return {
    taskId: task.id,
    runId,
    recorder: recorderAgent.id,
    actor,
    decision: options.decision,
    reason,
    gateEligible,
    subject,
    evidence: appended as TaskHumanDecisionRecord,
  };
}

function asTaskHumanDecisionRecord(record: TaskEvidenceRecord): TaskHumanDecisionRecord | undefined {
  if (record.type !== "human-decision" || !TASK_HUMAN_DECISIONS.includes(record.decision as TaskHumanDecisionKind)) {
    return undefined;
  }
  return record as TaskHumanDecisionRecord;
}

export async function listTaskHumanDecisions(
  rootDirectory: string,
  taskId: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<TaskHumanDecisionRecord[]> {
  const records = await readTaskEvidence(rootDirectory, taskId, diagnosticSnapshot);
  return records
    .map(asTaskHumanDecisionRecord)
    .filter((record): record is TaskHumanDecisionRecord => record !== undefined);
}

export function assessTaskHumanDecision(
  record: TaskHumanDecisionRecord,
  currentSubject: TaskEvidenceCandidateSubject,
): TaskHumanDecisionAssessment {
  const freshness = compareTaskEvidenceFreshness(record, currentSubject);
  return {
    record,
    freshness: freshness.freshness,
    reason: freshness.reason,
    grantPasses: record.decision === "grant-review-passes"
      ? Math.min(MAX_HUMAN_REVIEW_GRANT_PASSES, record.reviewBudgetGrant ?? 0)
      : 0,
  };
}

export function assessTaskHumanDecisions(
  records: readonly TaskHumanDecisionRecord[],
  currentSubject: TaskEvidenceCandidateSubject,
): TaskHumanDecisionAssessment[] {
  return records.map((record) => assessTaskHumanDecision(record, currentSubject));
}

export function renderTaskHumanDecisionResult(record: TaskHumanDecisionRecord): string {
  return [
    `Task: ${record.taskId}`,
    `Decision: ${record.decision}`,
    `Actor: ${record.actor}`,
    `Trust model: ${record.trustModel}`,
    `Resolved blocker: ${record.resolvedBlocker ?? "none"}`,
    `Review budget grant: ${record.reviewBudgetGrant ?? 0}`,
    `Candidate: ${record.subject.candidateId}`,
    `Evidence: ${record.id}`,
    "",
  ].join("\n");
}
