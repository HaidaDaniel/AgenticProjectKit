import { continuation, continuationPreflight, continuationResultAudit, inspectContinuation, type Continuation } from "./review-continuation.js";
import { renderScopeAttribution } from "./attribution.js";
import { readDiagnosticSnapshot, type TaskDiagnosticSnapshot } from "./diagnostics.js";
// Type-only: erased at compile time, so this cannot create a runtime import
// cycle with claim-recovery.ts (which imports this module statically).
import type { TaskCompletionDeduplication, TaskRecoveryRecord } from "./claim-recovery.js";
import { relative } from "node:path";

import {
  listAgents, readAuthoritativeRunLog, type RunLogEvent,
} from "../agents/index.js";
import {
  allTaskFiles,
  assessCompletionGitTree,
  assessTaskContractPin,
  captureTaskScope,
  captureTaskEvidenceSubject,
  localTaskInputWarnings,
  currentTaskAttributionApproval,
  evaluateTaskDependencyAdmission,
  findTaskFile,
  getTaskVerification,
  loadTaskFile,
  normalizeRepoPath,
  proveTaskCompletionOwner,
  readTaskBaseline,
  readTaskBaselineHistory,
  readMergedTaskBaselineHistory,
  readTaskBaselineLocations,
  sameEvidenceCandidate,
  linkedClaimHistories,
  validLinkedClaimTransition,
  validatePinnedCommitProvenance,
  verifyTaskFileScope,
  type CompletionGitTreeAssessment,
  type ProjectTask,
  type TaskClaimBaseline,
  type TaskFileScopeResult,
  type TaskState,
  type TaskVerificationCheck,
} from "./index.js";
import {
  compareTaskEvidenceFreshness,
  isTechnicalReviewFailure,
  validCompletionExclusions,
  readTaskEvidenceWithSources,
  type TaskCompletionTimeSnapshot,
  type TaskEvidenceCandidateSubject,
  type TaskEvidenceFreshness,
  type TaskEvidenceRecord,
} from "./evidence.js";
import {
  assessTaskHumanDecisions,
  assessTaskReviews,
  listTaskHumanDecisions,
  asTaskReviewRecord,
  listTaskReviews,
  MAX_HUMAN_REVIEW_GRANT_PASSES,
  TASK_DECISION_RESOLVED_BLOCKER,
  type TaskReviewAssessment,
  type TaskReviewRecord,
} from "./review.js";
import {
  INDEPENDENT_REVIEW_TAG,
  reviewMeetsExplicitFloor,
  MAX_EFFECTIVE_REVIEW_PASSES,
  resolveTaskPolicy,
  type EffectiveTaskPolicy,
} from "./policy.js";
import {
  isPackagedInputPath,
  packagedDistTaskContractBlockers,
  repositoryPackagedDistContract,
} from "./package-contract.js";
import type { ResourceCostClass } from "../resources/index.js";
import { isSafeRunId, type WorkerRole } from "../work/contract.js";
import { listWorkerSessions, readActiveWorkerSession } from "../work/session.js";
import {
  readTaskReconciliations,
  readTaskReconciliation,
  validateTaskReconciliationForGate,
  type TaskReconciliationRecord,
} from "./reconciliation.js";

export interface TaskCompletionCandidate {
  task: ProjectTask;
  taskPath: string;
  baseline?: TaskClaimBaseline;
  subject: TaskEvidenceCandidateSubject;
  changedFiles: string[];
  scope: TaskFileScopeResult;
  comparisonKnown: boolean;
  diagnostics: string[];
}

export interface TaskGateVerification {
  checkId: string;
  required: boolean;
  evidenceType?: "benchmark";
  artifact?: string;
  result: TaskEvidenceRecord["result"] | "missing";
  freshness: TaskEvidenceFreshness | "missing";
  evidenceId?: string;
  reason: string;
}

export interface TaskGateReview {
  reviewer?: string;
  outcome?: TaskEvidenceRecord["result"];
  freshness: TaskEvidenceFreshness | "missing";
  evidenceId?: string;
  reason: string;
  decision?: TaskGateReviewDecision;
  budget?: TaskGateReviewBudget;
}

/** Structured human-decision state for the semantic-review exhaustion condition. */
export interface TaskGateReviewDecision {
  decision: string;
  actor: string;
  freshness: TaskEvidenceFreshness;
  evidenceId: string;
  resolvedBlocker?: string;
  reason: string;
}

/** Structured review/budget state used by gate correctness instead of blocker text. */
export interface TaskGateReviewBudget {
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
}

const optionalSpending = Symbol("optional review spending");

/**
 * The budget that limits further review runs. An optional review reports no
 * budget in the gate, where consumers read one as a requirement. Technical
 * failures still spend passes there, so the ceiling is kept beside it.
 */
export function reviewSpending(gate: TaskCompletionGateResult): TaskGateReviewBudget | undefined {
  return gate.review.budget ?? gate[optionalSpending];
}

export interface TaskCompletionGateResult {
  [optionalSpending]?: TaskGateReviewBudget;
  [continuation]?: Continuation;
  [continuationPreflight]?: boolean;
  taskId: string;
  passed: boolean;
  subject: TaskEvidenceCandidateSubject;
  changedFiles: string[];
  outOfScopeFiles: string[];
  forbiddenTouchedFiles: string[];
  attribution?: TaskFileScopeResult["attribution"];
  policy: EffectiveTaskPolicy;
  dependencies: string[];
  verification: TaskGateVerification[];
  review: TaskGateReview;
  evidenceIds: string[];
  blockers: string[];
  diagnostics: string[];
  comparisonKnown: boolean;
  /** True when the evaluated gate required verification evidence, evidence categories, or independent review (0362). */
  evidenceRequiredAtDone?: boolean;
  /**
   * Review/frontier resource usage counted by this evaluation (0363). The
   * done-time gate persists this into the completion record's snapshot so a
   * historical re-proof never re-counts consumption against live state.
   */
  resourceUsageAtEval: {
    passesUsed: number;
    frontierPasses: number;
    frontierRuns: number;
  };
}

export const TASK_GATE_JSON_PROTOCOL = "apk-task-gate-v1" as const;

export interface TaskGateJsonProjection extends TaskCompletionGateResult {
  protocol: typeof TASK_GATE_JSON_PROTOCOL;
  state: TaskState;
  nextRole: WorkerRole | null;
  reviewVerdict: TaskEvidenceRecord["result"] | null;
}

export function projectTaskGateJson(
  result: TaskCompletionGateResult,
  state: TaskState,
  nextRole: WorkerRole | null,
): TaskGateJsonProjection {
  return {
    protocol: TASK_GATE_JSON_PROTOCOL,
    ...result,
    state,
    nextRole,
    reviewVerdict: result.review.outcome ?? null,
  };
}

export class TaskCompletionGateError extends Error {
  readonly gate: TaskCompletionGateResult;

  constructor(gate: TaskCompletionGateResult) {
    super(renderTaskCompletionGate(gate));
    this.name = "TaskCompletionGateError";
    this.gate = gate;
  }
}

function subjectWithBaseline(
  subject: TaskEvidenceCandidateSubject,
  baseline: TaskClaimBaseline | undefined,
): TaskEvidenceCandidateSubject {
  return baseline ? { ...subject, baselineId: baseline.baselineId } : subject;
}

function unknownSubject(
  task: ProjectTask,
  baseline: TaskClaimBaseline | undefined,
): TaskEvidenceCandidateSubject {
  return {
    taskId: task.id,
    repository: "none",
    baselineId: baseline?.baselineId ?? "unknown",
    candidateId: "candidate:unknown",
    worktreeId: "worktree:unknown",
  };
}

export async function captureTaskCompletionCandidate(options: {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  changedFiles?: readonly string[];
  diagnosticSnapshot?: TaskDiagnosticSnapshot;
}): Promise<TaskCompletionCandidate> {
  options.diagnosticSnapshot?.assertLocation(options.rootDirectory, options.taskDirectory);
  const capture = async (): Promise<TaskCompletionCandidate> => {
    const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory, options.diagnosticSnapshot);
    const { task } = await loadTaskFile(taskPath, options.diagnosticSnapshot);
    const baseline = await readTaskBaseline(options.rootDirectory, task.id, options.diagnosticSnapshot);
    const snapshot = await captureTaskScope({
      rootDirectory: options.rootDirectory,
      task,
      taskPath,
      baseline,
      changedFiles: options.changedFiles,
      diagnosticSnapshot: options.diagnosticSnapshot,
    });
    const scope = snapshot;
    let capturedSubject: TaskEvidenceCandidateSubject;
    try {
      capturedSubject = await captureTaskEvidenceSubject(
        options.rootDirectory,
        task,
        scope.changedFiles,
        baseline,
        { allowUnresolvedLineage: true, taskPath: relative(options.rootDirectory, taskPath), diagnosticSnapshot: options.diagnosticSnapshot },
      );
    } catch (error: unknown) {
      snapshot.diagnostics.push(error instanceof Error ? error.message : String(error));
      snapshot.comparisonKnown = false;
      capturedSubject = unknownSubject(task, baseline);
    }
    // Persist the live-capture exclusion set on the subject (0362): historical
    // replay must subtract exactly the files that proven other-task attribution
    // excluded before fingerprinting, or an interleaved completion cannot be
    // re-proven from the committed tree.
    const proven = snapshot.comparisonKnown ? scope.attribution : undefined;
    const excludedFiles = [...new Set((proven?.excludedFiles ?? []).map((path) => normalizeRepoPath(path)))]
      .filter((path) => path.length > 0)
      .sort();
    const excludedCommitShas = [...new Set((proven?.excludedCommits ?? []).map((commit) => commit.sha))]
      .filter((sha) => sha.length > 0)
      .sort();
    const subjectWithExclusions = excludedFiles.length > 0 || excludedCommitShas.length > 0
      ? { ...capturedSubject, excludedFiles, excludedCommitShas }
      : capturedSubject;
    return {
      task,
      taskPath,
      baseline,
      subject: subjectWithBaseline(subjectWithExclusions, baseline),
      changedFiles: scope.changedFiles,
      scope,
      comparisonKnown: snapshot.comparisonKnown,
      diagnostics: snapshot.diagnostics,
    };
  };
  const result = await (options.diagnosticSnapshot
    ? options.diagnosticSnapshot.memo(options.rootDirectory, `candidate:${options.taskId}:${JSON.stringify(options.changedFiles ?? null)}`, capture)
    : capture());
  options.diagnosticSnapshot?.bindCandidate(result.subject);
  return result;
}

function currentRecord(
  records: readonly TaskEvidenceRecord[],
  subject: TaskEvidenceCandidateSubject,
): { record?: TaskEvidenceRecord; freshness: TaskEvidenceFreshness | "missing" } {
  if (records.length === 0) {
    return { freshness: "missing" };
  }
  const assessments = records.map((record) => ({
    record,
    freshness: compareTaskEvidenceFreshness(record, subject),
  }));
  const current = assessments.filter((assessment) => assessment.freshness.freshness === "current");
  if (current.length > 0) {
    const latest = current[current.length - 1];
    return { record: latest.record, freshness: "current" };
  }
  return {
    freshness: assessments.some((assessment) => assessment.freshness.freshness === "unknown")
      ? "unknown"
      : "stale",
  };
}

/** Shared per-check selection. A current observation alone never implies a passing gate. */
export function selectVerificationObservation(
  task: ProjectTask, check: TaskVerificationCheck, records: readonly TaskEvidenceRecord[],
  registeredAgents: ReadonlySet<string>, subject: TaskEvidenceCandidateSubject,
  inEvidenceSet: (id: string) => boolean = () => true,
) {
  // Local automated verification evidence is bound to the current task owner.
  // Hosted CI trials are recorded externally, and manual/live observations may
  // come from an operator or reviewer, so they stay outside this binding.
  const ownerBoundAutomated = check.type === "automated" && check.environment !== "ci";
  const checkRecords = records.filter((record) => (
    inEvidenceSet(record.id) &&
    record.type !== "review" &&
    record.type !== "completion" &&
    isGateEligibleEvidence(record, registeredAgents) &&
    (!ownerBoundAutomated || (task.owner !== "none" && record.agent === task.owner)) &&
    record.checkId === check.id &&
    (check.environment !== "ci" || record.type === "ci") &&
    (check.evidenceType !== "benchmark" || record.type === "benchmark") &&
    (!check.artifact || record.artifact === check.artifact)
  ));
  return { checkRecords, selected: currentRecord(checkRecords, subject) };
}

function isOtherCandidate(record: TaskEvidenceRecord, subject: TaskEvidenceCandidateSubject): boolean {
  return record.subject.candidateId !== subject.candidateId;
}

export function isGateEligibleEvidence(
  record: TaskEvidenceRecord,
  registeredAgents: ReadonlySet<string>,
): boolean {
  if (record.agent.trim().length === 0 || record.agent === "unknown" || record.gateEligible === false) {
    return false;
  }
  return record.gateEligible === true && registeredAgents.has(record.agent);
}

function evidenceCategoryMatches(
  record: TaskEvidenceRecord,
  category: string,
  requiredArtifactReferences: ReadonlySet<string>,
): boolean {
  if (category === "artifact") return Boolean(record.artifact && requiredArtifactReferences.has(record.artifact));
  if (category === "evidence") return Boolean(record.evidence);
  if (category === "manual") return record.type === "manual";
  if (category === "report") return record.type === "report"
    || (record.type === "ci" && record.profile === "report");
  return record.type === category;
}

function appendUnique(target: string[], value: string | undefined): void {
  if (value && !target.includes(value)) {
    target.push(value);
  }
}

function selectEvidenceCategories(
  task: ProjectTask, policy: EffectiveTaskPolicy, records: readonly TaskEvidenceRecord[],
  registeredAgents: ReadonlySet<string>, subject: TaskEvidenceCandidateSubject,
  inEvidenceSet: (id: string) => boolean = () => true,
) {
  const requiredCategories = new Set(policy.requirements.evidenceCategories);
  if (policy.requirements.evidenceRequired) {
    for (const category of policy.declaredEvidenceCategories) {
      requiredCategories.add(category);
    }
  }
  const requiredArtifactReferences = new Set(
    getTaskVerification(task)
      .filter((check) => check.required && check.artifact)
      .map((check) => check.artifact!),
  );
  return [...requiredCategories].map((category) => {
    const categoryRecords = records.filter((record) => (
      inEvidenceSet(record.id) &&
      record.type !== "review" &&
      record.type !== "completion" &&
      isGateEligibleEvidence(record, registeredAgents) &&
      record.result === "pass" &&
      evidenceCategoryMatches(record, category, requiredArtifactReferences)
    ));
    const currentCategory = categoryRecords.find((record) => (
      compareTaskEvidenceFreshness(record, subject).freshness === "current"
    ));
    return { category, categoryRecords, currentCategory };
  });
}

function sameDependencies(declared: readonly string[], pinned: readonly string[]): boolean {
  const declaredIds = new Set(declared);
  return new Set(pinned).size === pinned.length && declaredIds.size === declared.length
    && pinned.length === declared.length && pinned.every(id => declaredIds.has(id));
}

function sameEvidenceOrder(ids: readonly string[], selected: readonly string[]): boolean {
  return ids.length === selected.length && ids.every((id, i) => id === selected[i]);
}

/**
 * Replay a foreign task's selection from the already bounded journal. Checking
 * only the listed rows would also accept an empty or partial list. Never fill
 * gaps with later evidence or depend on today's agent registry.
 */
export function validForeignCompletionEvidence(
  task: ProjectTask, completion: TaskEvidenceRecord, records: readonly TaskEvidenceRecord[],
): boolean {
  const snapshot = completion.completionTimeSnapshot;
  if (!snapshot || task.id !== completion.taskId || task.id !== completion.subject.taskId
    || completion.type !== "completion" || completion.result !== "pass"
    || task.owner !== completion.agent || !validCompletionExclusions(completion)
    || !sameDependencies(task.dependsOn, snapshot.dependencyIds)) return false;
  const agents = new Set(snapshot.agentIds);
  const ids = completion.evidenceSet ?? [];
  const references = new Set(ids);
  if (!isGateEligibleEvidence(completion, agents) || references.size !== ids.length
    || (!ids.length && completion.evidenceRequiredAtDone !== false)) return false;
  const rows = records.filter(row => references.has(row.id));
  if (rows.length !== ids.length || new Set(rows.map(row => row.id)).size !== ids.length
    || rows.some(row => row.type === "completion" || row.result !== "pass"
      || !isGateEligibleEvidence(row, agents) || !sameEvidenceCandidate(row.subject, completion.subject))) return false;

  const policy = resolveTaskPolicy(task);
  if (policy.blockers.length) return false;
  const expected: string[] = [];
  const approval = records.filter(row => row.type === "human-decision" && row.decision === "accept-attribution"
    && snapshot.decisionIds.includes(row.id) && row.actor !== row.agent && Array.isArray(row.acceptedCommits)
    && isGateEligibleEvidence(row, agents) && sameEvidenceCandidate(row.subject, completion.subject))
    .sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id)).at(-1);
  appendUnique(expected, approval?.id);
  for (const check of getTaskVerification(task)) {
    if (!check.required) continue;
    const { selected } = selectVerificationObservation(task, check, rows, agents, completion.subject);
    if (!selected.record) return false;
    appendUnique(expected, selected.record.id);
  }
  for (const { currentCategory } of selectEvidenceCategories(task, policy, rows, agents, completion.subject)) {
    if (!currentCategory) return false;
    appendUnique(expected, currentCategory.id);
  }
  const reviews = rows.filter(row => row.type === "review");
  if (policy.requirements.independentReview || reviews.length) {
    if (!reviews.length || reviews.some(row => row.reviewer !== row.agent || row.reviewer === task.owner
      || !reviewMeetsExplicitFloor(task, row.assuranceLevel))) return false;
    appendUnique(expected, reviews.at(-1)?.id);
    if (policy.requirements.assurance === "diverse") {
      const contributing = reviews.filter(row => row.resourceFamily);
      if (new Set(contributing.map(row => row.resourceFamily)).size < 2) return false;
      for (const row of contributing) appendUnique(expected, row.id);
    }
  }
  return sameEvidenceOrder(ids, expected);
}

/** Evidence and audit are separate appends. Check both directions for
 * surviving signs of loss. Never infer a verdict or grant credit from text. */
function linkedReviewHistoryComplete(
  subject: TaskEvidenceCandidateSubject, records: readonly TaskEvidenceRecord[],
  registeredAgents: ReadonlySet<string>, audits: readonly RunLogEvent[],
  chains: readonly TaskClaimBaseline[][],
): boolean {
  const results = new Map<string, TaskEvidenceRecord>();
  for (const row of records) {
    if (row.subject.repository !== subject.repository) continue;
    if (row.type !== "review" && (row.workerRole === "review" || row.reviewer !== undefined)) return false;
    if (row.type !== "review" && row.type !== "human-decision") continue;
    if (results.has(row.runId)) return false;
    results.set(row.runId, row);
    if (row.type === "human-decision") continue;
    const review = asTaskReviewRecord(row);
    if (!review || review.reviewer !== review.agent || !isGateEligibleEvidence(review, registeredAgents)) return false;
    const status = { pass: "completed", fail: "failed", changes_requested: "changes_requested" }[review.result];
    if ((review.workerRole !== undefined && review.workerRole !== "review")
      || (review.workerStatus !== undefined && review.workerStatus !== status)) return false;
  }
  // A worker issuance can identify a damaged result event. Issuance on
  // its own says nothing about whether a verdict was submitted.
  const issued = new Set<string>();
  for (const event of audits) {
    if (event.task === subject.taskId && event.event === "work" && event.runId) issued.add(event.runId);
  }
  // The claim journal also covers task recover, whose audit event is
  // work, not claim. Each active claim permits one owner transition. Its
  // free-text reason is never a verdict. A runless event from an inspector
  // cannot be that transition, even when its reason has been lost.
  const transitioned = new Set<string>();
  return audits.every(event => {
    const { runId, reason, task, agent } = event;
    const sameTask = task === subject.taskId;
    const bound = runId && issued.has(runId);
    if (sameTask && !runId) {
      if (event.event === "claim" || event.event === "release" || event.event === "block" || event.event === "cancel") return true;
      if (event.event === "review") {
        if (!agent || event.state !== "review" || event.outcome !== "ok") return false;
        const claims = new Set<string>();
        for (const chain of chains) {
          const last = chain.filter(row => row.taskId === task && row.phase !== "epoch" && row.time <= event.time).at(-1);
          if (last?.phase === "claim") {
            if (last.owner !== agent) return false;
            claims.add(last.baselineId);
          }
        }
        const [claim] = claims;
        if (claims.size !== 1 || transitioned.has(claim)) return false;
        transitioned.add(claim);
        return true;
      }
    }
    if (event.event === "work" && reason?.startsWith("worker ")) return true;
    // A surviving run ID links a damaged result to its issuance even if
    // task and agent were lost. A marker can only signal inconsistency.
    const marker = /^independent review (?:pass|changes_requested|fail) \((.+)\)$/.exec(reason ?? "");
    if (!sameTask && !bound && !(marker && issued.has(marker[1]))) return true;
    if (event.event !== "review") {
      if (bound && event.event !== "work") return false;
      return !(marker && isSafeRunId(marker[1])) && !/^human decision \S+ actor=.+ \(operator-asserted\)$/.test(reason ?? "");
    }
    if (!sameTask || !runId || event.outcome !== "ok") return false;
    const row = results.get(runId);
    if (!row || row.agent !== event.agent) return false;
    if (row.type === "human-decision") {
      return Boolean(row.decision && event.reason?.startsWith(`human decision ${row.decision} actor=`));
    }
    return event.reason === continuationResultAudit(row);
  });
}

/** A linked checkout has its own baseline chain. A release after the
 * objection and before this checkout's claim carries only a review obligation.
 * Never join separate source fragments into a synthetic release history. */
function releasedObjection(
  record: TaskReviewRecord, claim: TaskClaimBaseline | undefined, chains: readonly TaskClaimBaseline[][],
): boolean {
  if (!claim || claim.repository !== "git") return false;
  const reviewed = Date.parse(record.time);
  const chain = chains.find(rows => rows.some(row => row.baselineId === record.subject.baselineId));
  if (!chain) return false;
  const trail = chain.slice(chain.findIndex(row => row.baselineId === record.subject.baselineId));
  const original = trail[0];
  if ((original.phase !== "claim" && original.phase !== "epoch") || Date.parse(original.time) > reviewed) return false;
  for (const [index, row] of trail.entries()) {
    const previous = trail[index - 1];
    if (row.repository !== claim.repository || row.taskId !== claim.taskId || row.taskFile !== original.taskFile
      || !row.headSha || Date.parse(row.time) < Date.parse(previous?.time ?? row.time)) return false;
    if (!previous) continue;
    if (!validLinkedClaimTransition(previous, row)) return false;
    if (row.phase === "release" && reviewed <= Date.parse(row.time)) {
      return Date.parse(row.time) < Date.parse(claim.time);
    }
  }
  return false;
}

/** An objection follows the claim across epochs. Only a current pass can settle it.
 * Content can return to an earlier revision, so an older pass on that
 * revision must not clear a subsequent objection on the same claim. */
export function selectTaskReview(
  records: readonly TaskReviewRecord[],
  subject: TaskEvidenceCandidateSubject,
  owner: string,
  predecessors: ReadonlySet<string> = new Set(),
): { selected?: TaskReviewAssessment; repair: boolean; ambiguous: boolean } {
  // Admission checks who owned the task at submission. A later handoff
  // must not erase an objection or let the new owner certify the repair.
  // A technical failure holds no verdict. It neither objects nor settles one.
  const lineage = records.filter(record => !isTechnicalReviewFailure(record)).filter(({ agent, reviewer, result, subject: other }) =>
    reviewer === agent && (result !== "pass" || reviewer !== owner) && other.taskId === subject.taskId
    && other.repository === subject.repository
    && (other.baselineId === subject.baselineId
      ? other.candidateId !== subject.candidateId || other.worktreeId === subject.worktreeId
      : result !== "pass" && predecessors.has(other.baselineId)));
  const assessments = assessTaskReviews(lineage, subject)
    .sort((a, b) => Date.parse(a.record.time) - Date.parse(b.record.time));
  const current = assessments.filter(item => item.freshness === "current");
  const last = current.at(-1);
  const objection = assessments.filter(item => item.record.result !== "pass").at(-1);
  const previous = current.at(-2);
  const ambiguous = last !== undefined && previous !== undefined
    && Date.parse(previous.record.time) === Date.parse(last.record.time);
  const awaitingRepair = objection && (!last || (last.record.result === "pass"
    && Date.parse(last.record.time) <= Date.parse(objection.record.time)));
  const selected = awaitingRepair ? objection : last ?? assessments.at(-1);
  return { selected, repair: Boolean(objection), ambiguous };
}

// 0368 H5: every currently-passing review with a resource family bound to the
// candidate contributes diverse-assurance evidence; the done-time gate must
// persist all of them so the authoritative evidence set keeps at least two
// model/resource families for historical re-proof.
export function diverseAssuranceContributingReviews(
  records: readonly TaskReviewRecord[],
  subject: TaskEvidenceCandidateSubject,
): TaskReviewRecord[] {
  return records.filter((record) => (
    record.result === "pass"
    && Boolean(record.resourceFamily)
    && compareTaskEvidenceFreshness(record, subject).freshness === "current"
  ));
}

export interface TaskFrontierUsage {
  frontierPassesUsed: number;
  frontierRunsUsed: number;
  diagnostics: string[];
}

interface FrontierUsageCount {
  frontierPasses: number;
  frontierRuns: number;
  diagnostics: string[];
}

function recordedResourceCostClass(record: TaskReviewRecord): ResourceCostClass | undefined {
  return record.resourceCostClass;
}

interface SessionResourceProvenance {
  resourceId?: string;
  resourceCostClass?: ResourceCostClass;
  packageReadable: boolean;
}

async function sessionResourceProvenance(
  rootDirectory: string,
  session: Awaited<ReturnType<typeof listWorkerSessions>>[number],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<SessionResourceProvenance> {
  try {
    const active = await (diagnosticSnapshot?.memo(rootDirectory, `worker-session:${JSON.stringify([session.taskId, session.runId])}`, () => readActiveWorkerSession(rootDirectory, session.taskId, session.runId)) ?? readActiveWorkerSession(rootDirectory, session.taskId, session.runId));
    return {
      ...(active.workerPackage.provenance.resourceId ? { resourceId: active.workerPackage.provenance.resourceId } : {}),
      ...(active.workerPackage.provenance.resourceCostClass
        ? { resourceCostClass: active.workerPackage.provenance.resourceCostClass }
        : {}),
      packageReadable: true,
    };
  } catch {
    // An activation marker alone is not enough to prove issuance provenance.
    // Any package/metadata/hash mismatch therefore consumes the frontier
    // allowance conservatively instead of reopening it.
    return { packageReadable: false };
  }
}

/**
 * Count recorded scarce/frontier consumption for the task from existing
 * evidence: task-bound review records with a durable scarce-frontier class,
 * plus activated worker sessions with the same durable package provenance.
 * Legacy resource-bound history is unknown and therefore counted
 * conservatively as frontier spend; current registry reclassification cannot
 * erase historical consumption. Usage is task-bound and append-only; stale,
 * other-candidate, or non-gate-eligible records remain counted history.
 */
async function countFrontierUsage(
  rootDirectory: string,
  taskId: string,
  reviewRecords: readonly TaskReviewRecord[],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<FrontierUsageCount> {
  const diagnostics: string[] = [];
  let sessions: Awaited<ReturnType<typeof listWorkerSessions>>;
  try {
    sessions = await (diagnosticSnapshot?.memo(rootDirectory, "worker-sessions", async () => listWorkerSessions(rootDirectory, await diagnosticSnapshot.lifecycleSources(rootDirectory))) ?? listWorkerSessions(rootDirectory));
  } catch (error: unknown) {
    diagnostics.push(
      `Worker-session history could not be loaded; frontier run usage is blocked conservatively: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {
      frontierPasses: reviewRecords.some((record) => record.resourceId !== undefined) ? Number.MAX_SAFE_INTEGER : 0,
      frontierRuns: Number.MAX_SAFE_INTEGER,
      diagnostics,
    };
  }
  const sessionProvenance = new Map<string, SessionResourceProvenance>();
  for (const session of sessions) {
    if (!session.activated) continue;
    sessionProvenance.set(`${session.taskId}\0${session.runId}`, await sessionResourceProvenance(rootDirectory, session, diagnosticSnapshot));
  }
  const isFrontierReview = (record: TaskReviewRecord): boolean => {
    if (record.resourceId === undefined) return false;
    const sessionKey = `${taskId}\0${record.runId}`;
    const durableCost = recordedResourceCostClass(record);
    if (durableCost !== undefined) return durableCost === "scarce-frontier";
    const provenance = sessionProvenance.get(sessionKey);
    if (provenance) {
      // A legacy session without a durable class is unknown historical spend;
      // do not inherit the current registry's cheaper classification.
      return !provenance.packageReadable
        || (provenance.resourceId !== undefined && provenance.resourceCostClass === undefined)
        || provenance.resourceCostClass === "scarce-frontier";
    }
    // Legacy resource-bound review evidence has no durable cost class. It is
    // conservatively treated as frontier spend so reclassification/removal
    // cannot reopen an allowance.
    return true;
  };
  const frontierPasses = reviewRecords.filter(isFrontierReview).length;
  let frontierRuns = 0;
  for (const session of sessions) {
    if (session.taskId !== taskId || !session.activated) continue;
    const provenance = sessionProvenance.get(`${session.taskId}\0${session.runId}`);
    // An activated session with malformed or incomplete discovery metadata is
    // still task-bound spend. The canonical package may carry a resource that
    // discovery could not recover, so fail closed instead of treating it as
    // free capacity.
    if (session.state === "malformed" || !provenance?.packageReadable
      || provenance.resourceCostClass === "scarce-frontier"
      || (provenance.resourceId !== undefined && provenance.resourceCostClass === undefined)) {
      frontierRuns += 1;
    }
  }
  return { frontierPasses, frontierRuns, diagnostics };
}

/** Read task-bound scarce/frontier consumption for any worker role. */
export async function readTaskFrontierUsage(
  rootDirectory: string,
  taskId: string,
): Promise<TaskFrontierUsage> {
  const reviewRecords = await listTaskReviews(rootDirectory, taskId);
  const usage = await countFrontierUsage(rootDirectory, taskId, reviewRecords);
  return {
    frontierPassesUsed: usage.frontierPasses,
    frontierRunsUsed: usage.frontierRuns,
    diagnostics: usage.diagnostics,
  };
}

export async function evaluateTaskCompletionGate(options: {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  changedFiles?: readonly string[];
  diagnosticSnapshot?: TaskDiagnosticSnapshot;
}): Promise<TaskCompletionGateResult> {
  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory, options.diagnosticSnapshot);
  const { task } = await loadTaskFile(taskPath, options.diagnosticSnapshot);
  if (task.state === "done") {
    // A done task has no mutable candidate to capture. Its gate must be
    // re-proven from the persisted completion record instead of the live
    // worktree/HEAD state, which later tasks have legitimately moved on.
    return options.diagnosticSnapshot
      ? evaluateDoneTaskCompletionGate(options, task, taskPath)
      : readDiagnosticSnapshot(options.rootDirectory, options.taskDirectory, (diagnosticSnapshot) => (
        evaluateTaskCompletionGate({ ...options, diagnosticSnapshot })
      ));
  }
  const candidate = await captureTaskCompletionCandidate(options);
  return evaluateCompletionGateForCandidate(options, candidate, {
    blockers: [],
    diagnostics: await localTaskInputWarnings(
      options.rootDirectory, candidate.task, candidate.baseline, candidate.changedFiles, options.diagnosticSnapshot,
    ),
  });
}

interface HistoricalGateContext {
  blockers: string[];
  diagnostics: string[];
  /** Persisted completion evidence set; historical selection is bounded to these ids (0362). */
  evidenceSet?: readonly string[];
  /**
   * Completion-time policy snapshot pinned into the completion record (0363).
   * Eligibility, dependencies, decisions, reconciliation, and budget
   * accounting are evaluated against this snapshot instead of live state.
   */
  completionTimeSnapshot?: TaskCompletionTimeSnapshot;
}

/**
 * 0364: Honor committed completion-deduplication recovery records. A crash
 * inside doneTask's persistence sequence could leave duplicate completion
 * records before the append uniqueness guard existed; the supported
 * classification command (apk task recover --keep-run-id ... --apply) appends
 * a committed recovery record naming the run id to keep. The historical gate
 * excludes the classified duplicates so the kept completion can re-prove the
 * task. An unreadable journal, a conflicting classification, or a kept or
 * classified run id that no longer matches the evidence journal fails closed.
 */
async function classifyCompletionsForHistoricalGate(
  options: { rootDirectory: string; taskId: string; diagnosticSnapshot?: TaskDiagnosticSnapshot },
  gateEligibleCompletions: readonly TaskEvidenceRecord[],
  diagnostics: string[],
): Promise<
  | { status: "unchanged" }
  | { status: "applied"; completions: TaskEvidenceRecord[]; emptied: boolean }
  | { status: "blocked"; blocker: string }
> {
  // claim-recovery statically imports this module, so the journal reader is
  // loaded lazily to keep the module graph acyclic (same pattern as
  // workflow.ts's lazy review import).
  const { readTaskRecoveries } = await import("./claim-recovery.js");
  const journal = await readTaskRecoveries(options.rootDirectory, undefined, options.diagnosticSnapshot);
  if (!journal.complete) {
    return { status: "blocked", blocker: "Completion duplicate classification requires complete recovery history." };
  }
  const classifications = journal.records.filter((record): record is TaskRecoveryRecord & { completionDedup: TaskCompletionDeduplication } => (
    record.taskId === options.taskId
    && record.status === "committed"
    && record.completionDedup !== undefined
  ));
  if (classifications.length === 0) return { status: "unchanged" };
  const keepRunIds = new Set(classifications.map((record) => record.completionDedup.keepRunId));
  if (keepRunIds.size > 1) {
    return {
      status: "blocked",
      blocker: `Task ${options.taskId} has conflicting committed completion-deduplication classifications keeping run ids ${[...keepRunIds].sort().join(", ")}; the completion history is inconsistent and fails closed.`,
    };
  }
  const latest = classifications.at(-1);
  const dedup = latest?.completionDedup;
  if (!dedup) {
    return {
      status: "blocked",
      blocker: `Task ${options.taskId} has a committed completion-deduplication recovery record without a classification payload; the recovery journal is inconsistent and fails closed.`,
    };
  }
  const eligibleRunIds = gateEligibleCompletions.map((record) => record.runId);
  if (!eligibleRunIds.includes(dedup.keepRunId)) {
    return {
      status: "blocked",
      blocker: `The committed completion-deduplication record for task ${options.taskId} keeps run ${dedup.keepRunId}, which is not among the gate-eligible completion records (${eligibleRunIds.join(", ")}); the classification is inconsistent and fails closed.`,
    };
  }
  const unknownDuplicates = dedup.duplicateRunIds.filter((runId) => !eligibleRunIds.includes(runId));
  if (unknownDuplicates.length > 0) {
    return {
      status: "blocked",
      blocker: `The committed completion-deduplication record for task ${options.taskId} classifies run ids ${unknownDuplicates.join(", ")} as duplicates, but they are not among the gate-eligible completion records (${eligibleRunIds.join(", ")}); the classification is inconsistent and fails closed.`,
    };
  }
  const completions = gateEligibleCompletions.filter((record) => !dedup.duplicateRunIds.includes(record.runId));
  diagnostics.push(`Committed completion-deduplication record ${latest.id} classifies ${dedup.duplicateRunIds.length} duplicate completion record(s) for task ${options.taskId}; the historical gate re-proves completion from the kept run ${dedup.keepRunId}.`);
  return { status: "applied", completions, emptied: completions.length === 0 };
}

/**
 * Re-prove a done task from its persisted completion record. The record's
 * pinned commit must still be retained and ancestral to HEAD, the committed
 * tree at that commit must match the recorded candidate, and the bound
 * baseline, owner, and evidence-set integrity must all hold. Anything else
 * fails closed with an explicit historical/legacy diagnostic instead of
 * silently re-evaluating the live worktree.
 */
async function evaluateDoneTaskCompletionGate(
  options: {
    rootDirectory: string;
    taskDirectory: string;
    taskId: string;
    changedFiles?: readonly string[];
    diagnosticSnapshot?: TaskDiagnosticSnapshot;
  },
  task: ProjectTask,
  taskPath: string,
): Promise<TaskCompletionGateResult> {
  options.diagnosticSnapshot?.assertLocation(options.rootDirectory, options.taskDirectory);
  const evidenceRead = await readTaskEvidenceWithSources(options.rootDirectory, task.id, options.diagnosticSnapshot);
  const records = evidenceRead.records;
  const mergedBaselines = await readMergedTaskBaselineHistory(options.rootDirectory, task.id, options.diagnosticSnapshot);
  const baselineHistory = mergedBaselines.records;
  const diagnostics: string[] = [
    ...evidenceRead.diagnostics,
    ...mergedBaselines.diagnostics,
  ];
  if (!evidenceRead.complete || !mergedBaselines.complete) {
    return historicalBlockedResult(
      task,
      records.find((record) => record.type === "completion")?.subject ?? unknownSubject(task, undefined),
      [`Historical completion for task ${task.id} cannot be proven because lifecycle source discovery is incomplete. ${diagnostics.join(" ")}`.trim()],
      diagnostics,
    );
  }
  if (evidenceRead.sourceCount > 1) {
    diagnostics.push(`Lifecycle metadata was read from ${evidenceRead.sourceCount} linked Git worktrees; task identity remained bound to its canonical worktree, baseline, and candidate.`);
  }

  const completions = records.filter((record) => (
    record.type === "completion" && record.subject.taskId === task.id
  ));
  // 0363: Completion-record eligibility is judged by the registry captured in
  // the record's own completion-time snapshot; the live registry is not
  // consulted, so later agent changes can neither re-prove nor invalidate it.
  let gateEligibleCompletions = completions.filter((record) => (
    record.result === "pass"
    && record.completionTimeSnapshot !== undefined
    && isGateEligibleEvidence(record, new Set(record.completionTimeSnapshot.agentIds))
  ));
  // 0364: A committed completion-deduplication record classifies duplicates
  // left by a pre-fix crash window; only a duplicate situation can be changed
  // by it, so the journal is read only when more than one eligible record
  // remains and the single-completion path keeps its failure surface.
  let dedupEmptiedSelection = false;
  if (gateEligibleCompletions.length > 1) {
    let classification: Awaited<ReturnType<typeof classifyCompletionsForHistoricalGate>>;
    try {
      classification = await classifyCompletionsForHistoricalGate(options, gateEligibleCompletions, diagnostics);
    } catch (error) {
      return historicalBlockedResult(task, gateEligibleCompletions[0].subject, [
        `The task-recovery journal could not be read while classifying completion records for task ${task.id} (${error instanceof Error ? error.message : String(error)}); duplicate classification cannot be proven and fails closed.`,
      ], diagnostics);
    }
    if (classification.status === "blocked") {
      return historicalBlockedResult(task, gateEligibleCompletions[0].subject, [classification.blocker], diagnostics);
    }
    if (classification.status === "applied") {
      gateEligibleCompletions = classification.completions;
      dedupEmptiedSelection = classification.emptied;
    }
  }
  if (gateEligibleCompletions.length === 0) {
    let blocker: string;
    if (dedupEmptiedSelection) {
      // Unreachable by construction: the kept run is gate-eligible and can
      // never be classified as a duplicate. Fail closed anyway.
      blocker = `Task ${task.id} is done but every gate-eligible completion record was classified as a duplicate by a committed recovery record; no completion record remains to re-prove and the classification is inconsistent; fails closed.`;
    } else if (completions.length === 0) {
      blocker = `Task ${task.id} is done but its evidence journal contains no completion record; a legacy or unknown completion cannot be re-proven from committed history and fails closed.`;
    } else if (completions.every((record) => record.completionTimeSnapshot === undefined)) {
      blocker = `Task ${task.id} is done but its completion record carries no completion-time policy snapshot (legacy/unknown); historical completion fails closed.`;
    } else {
      const snapshotWithoutAgent = completions.find((record) => (
        record.result === "pass"
        && record.gateEligible === true
        && record.completionTimeSnapshot !== undefined
        && !record.completionTimeSnapshot.agentIds.includes(record.agent)
      ));
      blocker = snapshotWithoutAgent
        ? `The completion record for task ${task.id} carries a completion-time snapshot that does not include its recording agent ${snapshotWithoutAgent.agent}; the snapshot is inconsistent and fails closed.`
        : `Task ${task.id} is done but its completion record is not gate-eligible; a pass result from a registered agent is required and historical completion fails closed.`;
    }
    return historicalBlockedResult(task, completions[0]?.subject ?? unknownSubject(task, undefined), [blocker], diagnostics);
  }
  if (gateEligibleCompletions.length > 1) {
    // 0364: The block stays, but it now names the supported repair: the
    // operator classifies the duplicates with apk task recover --keep-run-id,
    // which appends a committed recovery record this gate then honors.
    const eligibleRunIds = gateEligibleCompletions.map((record) => record.runId).sort();
    return historicalBlockedResult(
      task,
      gateEligibleCompletions[0].subject,
      [`Task ${task.id} is done but ${gateEligibleCompletions.length} gate-eligible completion records exist; duplicated or forged completion history fails closed. Classify the duplicates with a supported recovery command, for example: apk task recover ${task.id} --keep-run-id <run-id> --apply --actor <operator-id> --reason <text>; gate-eligible run ids: ${eligibleRunIds.join(", ")}.`],
      diagnostics,
    );
  }
  const completion = gateEligibleCompletions[0];
  const completionSnapshot = completion.completionTimeSnapshot;
  if (!completionSnapshot) {
    // Unreachable: the selection above requires a snapshot. Fail closed anyway.
    return historicalBlockedResult(task, completion.subject, [
      `The completion record for task ${task.id} carries no completion-time policy snapshot (legacy/unknown); historical completion fails closed.`,
    ], diagnostics);
  }
  const subject = completion.subject;
  const headSha = subject.headSha;
  if (subject.repository !== "git" || !headSha) {
    return historicalBlockedResult(
      task,
      subject,
      [`The persisted completion record for task ${task.id} is not bound to a committed Git candidate (repository=${subject.repository}, head=${headSha ?? "none"}); historical completion fails closed.`],
      diagnostics,
    );
  }

  const taskRelativePath = normalizeRepoPath(relative(options.rootDirectory, taskPath));
  const activeTaskRelativePath = taskRelativePath.replace(/^(.*\/)archive\/([^/]+)$/, "$1$2");
  const baseline = [...baselineHistory]
    .filter((record) => (
      record.repository === "git"
      && record.baselineId === subject.baselineId
      && ((record.phase ?? "claim") === "claim" || record.phase === "epoch")
      && (record.taskFile === taskRelativePath || record.taskFile === activeTaskRelativePath)
    ))
    .at(-1);
  if (!baseline) {
    const locations = await readTaskBaselineLocations(options.rootDirectory, task.id, options.diagnosticSnapshot);
    if (locations.linked > 0) {
      diagnostics.push(
        `No claim baseline exists in this checkout for task ${task.id}, but ${locations.linked} claim/epoch record(s) exist in linked Git worktrees. The done task's historical completion cannot be re-validated here; run the lifecycle command from the claiming checkout.`,
      );
    }
    return historicalBlockedResult(
      task,
      subject,
      [`The completion record for task ${task.id} references baseline ${subject.baselineId}, but no matching claim/epoch baseline for ${taskRelativePath} exists in this checkout; historical completion fails closed.`],
      diagnostics,
    );
  }
  if (task.owner !== completion.agent) {
    return historicalBlockedResult(
      task,
      subject,
      [`Task ${task.id} is done, but its completion record was recorded by agent ${completion.agent} while the task file is owned by ${task.owner}; completion history is inconsistent and fails closed.`],
      diagnostics,
    );
  }
  try {
    await proveTaskCompletionOwner({
      rootDirectory: options.rootDirectory,
      taskId: task.id,
      taskFile: baseline.taskFile,
      baselineId: baseline.baselineId,
      owner: completion.agent,
      headSha,
      time: completion.time,
      chains: mergedBaselines.chains,
      diagnosticSnapshot: options.diagnosticSnapshot,
      ...(completionSnapshot.ownershipTrailDigest ? { pinnedDigest: completionSnapshot.ownershipTrailDigest } : {}),
    });
  } catch (error) {
    return historicalBlockedResult(task, subject, [error instanceof Error ? error.message : String(error)], diagnostics);
  }

  const historicalBlockers: string[] = [];
  if (!validCompletionExclusions(completion)) {
    historicalBlockers.push("Completion exclusion replay is incomplete, out of order or inconsistent with its recorded evidence.");
  }
  const evidenceSet = completion.evidenceSet ?? [];
  if (new Set(evidenceSet).size !== evidenceSet.length) {
    historicalBlockers.push(`The completion record for task ${task.id} lists duplicate ids in its evidence set.`);
  }
  for (const id of new Set(evidenceSet)) {
    const matchesById = records.filter((record) => record.id === id);
    if (matchesById.length !== 1) {
      historicalBlockers.push(`Completion evidence-set id ${id} matches ${matchesById.length} journal records for task ${task.id}; exactly one passing record bound to the completion candidate is required.`);
      continue;
    }
    const record = matchesById[0];
    if (record.type === "completion"
      || !sameEvidenceCandidate(record.subject, subject)) {
      historicalBlockers.push(`Completion evidence-set id ${id} is not a passing non-completion record bound to the completion candidate.`);
      continue;
    }
    // 0368 H6: role-based validation. The live gate legitimately persists the
    // selected review id even when that review is non-passing, because a
    // current accept-current decision resolved the structured
    // review-budget-exhaustion condition; review acceptability is decided by
    // the review assessment plus snapshot decisions below, not by the result
    // field here. Every other evidence role (verification, category) must
    // still pass.
    if (record.result !== "pass" && record.type !== "review") {
      historicalBlockers.push(`Completion evidence-set id ${id} is not a passing non-completion record bound to the completion candidate.`);
    }
  }

  if (evidenceSet.length === 0) {
    if (completion.evidenceRequiredAtDone === true) {
      historicalBlockers.push(`The completion record for task ${task.id} has an empty evidence set although the done-time gate required evidence; the record is tampered or inconsistent and fails closed.`);
    } else if (completion.evidenceRequiredAtDone === undefined) {
      historicalBlockers.push(`The completion record for task ${task.id} has an empty or absent evidence set and no persisted done-time evidence requirement (legacy/unknown); historical completion fails closed.`);
    }
    // evidenceRequiredAtDone === false: a legitimate zero-evidence completion;
    // selection stays bounded by the empty set below.
  }

  const provenance = await validatePinnedCommitProvenance(options.rootDirectory, headSha, options.diagnosticSnapshot);
  if (provenance.diagnostic) diagnostics.push(provenance.diagnostic);
  if (!provenance.retained || !provenance.ancestor) {
    historicalBlockers.push(
      `Historical completion of task ${task.id} is bound to commit ${headSha}, which ${provenance.retained ? `is not an ancestor of current HEAD ${provenance.currentHeadSha ?? "unknown"}` : "is not retained in this repository"}; the completion cannot be re-proven and fails closed.`,
    );
  }

  // options.changedFiles is a live-capture override and is meaningless for a
  // done task; the pinned committed tree is the only admissible candidate.
  let treeAssessment: CompletionGitTreeAssessment | undefined;
  let changedFiles: string[] = [];
  if (provenance.retained && provenance.ancestor) {
    treeAssessment = await assessCompletionGitTree(options.rootDirectory, task, baseline, completion);
    changedFiles = treeAssessment?.changedFiles ?? [];
  }
  if (treeAssessment && !treeAssessment.matches) {
    if (subject.excludedFiles === undefined && subject.excludedCommitShas === undefined) {
      diagnostics.push(`The completion record for task ${task.id} does not persist exclusion replay metadata (legacy/unknown); the recorded candidate cannot be reproduced from current history, and the mismatch fails closed.`);
    } else {
      diagnostics.push(`Exclusion replay for task ${task.id} did not reproduce the recorded candidate; the persisted exclusion metadata is inconsistent with current history.`);
    }
  }
  const scope = verifyTaskFileScope(task, changedFiles);
  return evaluateCompletionGateForCandidate(options, {
    task,
    taskPath,
    baseline,
    subject,
    changedFiles,
    scope,
    comparisonKnown: treeAssessment?.matches === true,
    diagnostics,
  }, {
    blockers: historicalBlockers,
    diagnostics: [],
    evidenceSet,
    completionTimeSnapshot: completionSnapshot,
  });
}

function historicalBlockedResult(
  task: ProjectTask,
  subject: TaskEvidenceCandidateSubject,
  blockers: string[],
  diagnostics: string[],
): TaskCompletionGateResult {
  return {
    taskId: task.id,
    passed: false,
    subject,
    changedFiles: [],
    outOfScopeFiles: [],
    forbiddenTouchedFiles: [],
    policy: resolveTaskPolicy(task),
    dependencies: [],
    verification: [],
    review: { freshness: "missing", reason: "historical completion cannot be proven" },
    evidenceIds: [],
    blockers: [...new Set(blockers)],
    diagnostics: [...new Set(diagnostics)],
    comparisonKnown: false,
    resourceUsageAtEval: { passesUsed: 0, frontierPasses: 0, frontierRuns: 0 },
  };
}

async function evaluateCompletionGateForCandidate(
  options: {
    rootDirectory: string;
    taskDirectory: string;
    taskId: string;
    changedFiles?: readonly string[];
    diagnosticSnapshot?: TaskDiagnosticSnapshot;
  },
  candidate: TaskCompletionCandidate,
  historical: HistoricalGateContext,
): Promise<TaskCompletionGateResult> {
  const { task, scope, subject } = candidate;
  const policy = resolveTaskPolicy(task);
  // Completion-time policy snapshot (0363): a historical re-proof evaluates
  // agent eligibility, dependencies, human decisions, reconciliation, and
  // resource usage against the snapshot pinned into the completion record
  // instead of live state that later activity may legitimately have moved.
  const snapshot = historical.completionTimeSnapshot;
  // Historical re-proof is bounded by the persisted completion evidence set
  // (0362): only records named by the completion may be selected as gate
  // evidence, so journal records appended after completion cannot re-prove it.
  const evidenceConstraint = historical.evidenceSet === undefined ? undefined : new Set(historical.evidenceSet);
  const inEvidenceSet = (id: string): boolean => evidenceConstraint === undefined || evidenceConstraint.has(id);
  const evidenceRead = await readTaskEvidenceWithSources(options.rootDirectory, task.id, options.diagnosticSnapshot);
  const records = evidenceRead.records;
  const registeredAgents = snapshot !== undefined
    ? new Set(snapshot.agentIds)
    : new Set((await listAgents(options.rootDirectory, options.diagnosticSnapshot)).map((agent) => agent.id));
  const blockers = [...historical.blockers, ...policy.blockers];
  // A local pass cannot exclude a conflicting record in an unreadable source,
  // even when there are no intervening commits to attribute.
  const baselines = await readMergedTaskBaselineHistory(options.rootDirectory, candidate.baseline ? task.id : undefined, options.diagnosticSnapshot);
  if (!evidenceRead.complete) blockers.push("Lifecycle evidence source discovery was incomplete.");
  if (!baselines.complete) blockers.push("Lifecycle baseline source discovery was incomplete.");
  const contractPin = await assessTaskContractPin(options.rootDirectory, task, candidate.baseline);
  if (contractPin.mismatch) blockers.push(contractPin.mismatch);
  const diagnostics = [
    ...historical.diagnostics,
    ...candidate.diagnostics,
    ...(scope.attribution?.diagnostics ?? []),
    ...policy.diagnostics,
    ...evidenceRead.diagnostics,
    ...baselines.diagnostics,
    ...(contractPin.diagnostic ? [contractPin.diagnostic] : []),
    ...(evidenceRead.sourceCount > 1
      ? [`Lifecycle metadata was read from ${evidenceRead.sourceCount} linked Git worktrees; task identity remained bound to its canonical worktree, baseline, and candidate.`]
      : []),
  ];
  const attributionApproval = await currentTaskAttributionApproval({
    rootDirectory: options.rootDirectory,
    task,
    baseline: candidate.baseline,
    subject,
    changedFiles: candidate.changedFiles,
    outOfScopeFiles: scope.outOfScopeFiles,
    forbiddenTouchedFiles: scope.forbiddenTouchedFiles,
    // 0369: A historical re-proof selects only the attribution decisions
    // pinned by the completion-time snapshot and validates them against the
    // pinned completion head; decision records appended after completion and
    // later HEAD movement cannot re-evaluate the historical approval.
    ...(snapshot !== undefined ? { decisionIds: snapshot.decisionIds } : {}),
    ...(snapshot !== undefined && subject.headSha ? { pinnedHeadSha: subject.headSha } : {}),
    diagnosticSnapshot: options.diagnosticSnapshot,
  });
  const attributionApproved = attributionApproval?.valid === true;
  if (attributionApproval && !attributionApproved) {
    diagnostics.push(...attributionApproval.diagnostics);
  }
  const packagedDistContract = await (options.diagnosticSnapshot?.memo(options.rootDirectory, "packaged-dist-contract", () => repositoryPackagedDistContract(options.rootDirectory))
    ?? repositoryPackagedDistContract(options.rootDirectory));
  if (packagedDistContract.shipsCommittedDist && candidate.changedFiles.some(isPackagedInputPath)) {
    blockers.push(...packagedDistTaskContractBlockers(task, {
      buildScriptAvailable: packagedDistContract.buildScriptAvailable,
      checkCommand: packagedDistContract.checkCommand,
    }));
  }
  if (!candidate.baseline) {
    const locations = await readTaskBaselineLocations(options.rootDirectory, task.id, options.diagnosticSnapshot);
    if (locations.linked > 0) {
      diagnostics.push(
        `No claim baseline exists in this checkout for task ${task.id}, but ${locations.linked} claim/epoch record(s) exist in linked Git worktrees. Evidence remains visible, but it cannot become current here; run the lifecycle command from the claiming checkout or start a new epoch there.`,
      );
    }
  }
  let reconciliation: TaskReconciliationRecord | undefined;
  try {
    if (snapshot !== undefined) {
      // 0363: Resolve the reconciliation pinned by the snapshot. Records
      // appended after completion are diagnostics only; they cannot
      // retroactively invalidate the completion.
      const all = await readTaskReconciliations(options.rootDirectory, undefined, options.diagnosticSnapshot);
      diagnostics.push(...all.diagnostics);
      if (!all.complete) {
        blockers.push(`Historical reconciliation metadata is unreadable for task ${task.id}: incomplete lifecycle source discovery.`);
      } else {
        const taskRecords = all.records.filter((record) => record.taskId === task.id);
        if (snapshot.reconciliationId === null) {
          if (taskRecords.length > 0) {
            diagnostics.push(
              `${taskRecords.length} reconciliation record(s) for task ${task.id} exist beyond the completion-time snapshot, which pinned none; they are diagnostics only and do not invalidate the historical completion.`,
            );
          }
        } else {
          const matches = taskRecords.filter((record) => record.id === snapshot.reconciliationId);
          if (matches.length !== 1) {
            blockers.push(
              `The completion-time snapshot for task ${task.id} references reconciliation ${snapshot.reconciliationId}, but ${matches.length} matching journal record(s) exist; the snapshot is inconsistent and fails closed.`,
            );
          } else {
            reconciliation = matches[0];
            const others = taskRecords.length - matches.length;
            if (others > 0) {
              diagnostics.push(
                `${others} additional reconciliation record(s) for task ${task.id} exist beyond the snapshot's reconciliation ${snapshot.reconciliationId}; they are diagnostics only and do not invalidate the historical completion.`,
              );
            }
          }
        }
      }
    } else {
      const reconciliationRead = await readTaskReconciliation(options.rootDirectory, task.id, undefined, options.diagnosticSnapshot);
      reconciliation = reconciliationRead.record;
      diagnostics.push(...reconciliationRead.diagnostics);
    }
  } catch (error: unknown) {
    // Malformed or conflicting reconciliation journals fail closed instead of
    // silently falling back to a zero-diff or baseline-only evaluation.
    blockers.push(
      `Historical reconciliation metadata is unreadable for task ${task.id}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  let reconciliationTime: number | undefined;
  if (reconciliation) {
    const validation = await validateTaskReconciliationForGate({
      rootDirectory: options.rootDirectory,
      task,
      reconciliation,
      ...(subject.headSha ? { currentHeadSha: subject.headSha } : {}),
      taskDirectory: options.taskDirectory,
    });
    blockers.push(...validation.blockers);
    diagnostics.push(...validation.diagnostics);
    const parsed = Date.parse(reconciliation.time);
    reconciliationTime = Number.isNaN(parsed) ? undefined : parsed;
  } else if (!candidate.baseline) {
    // A genuinely zero-diff candidate without a claim baseline is not proof
    // that the task was implemented. Tasks with real working-tree changes are
    // still evaluated normally; historical work must be explicitly reconciled.
    const taskRelativePath = relative(options.rootDirectory, candidate.taskPath).replace(/\\/g, "/");
    const nonBookkeeping = candidate.changedFiles.filter((file) => (
      file !== taskRelativePath && file !== "docs/progress.md"
    ));
    if (nonBookkeeping.length === 0) {
      blockers.push(
        `Task ${task.id} has no claim baseline and no historical reconciliation; a zero-diff claim is not accepted as implementation proof.`,
      );
    }
  }
  const predatesReconciliation = (time: string | undefined): boolean => {
    if (reconciliationTime === undefined || time === undefined) return false;
    const parsed = Date.parse(time);
    return Number.isNaN(parsed) || parsed < reconciliationTime;
  };
  if (!candidate.comparisonKnown && !attributionApproved) {
    blockers.push("Baseline-aware Git comparison could not be established; gate-eligible evidence is blocked.");
  }
  const evidenceIds: string[] = [];

  if (attributionApproved) {
    appendUnique(evidenceIds, attributionApproval?.evidenceId);
  } else {
    for (const file of scope.outOfScopeFiles) {
      blockers.push(`Scope violation: ${file}.`);
    }
    for (const file of scope.forbiddenTouchedFiles) {
      blockers.push(`Forbidden file touched: ${file}.`);
    }
  }

  const dependencies: string[] = [];
  const conditionalDependencies = task.dependsOn.filter((dependency) => task.dependencyOutcomes?.[dependency] !== undefined);
  let dependencyAdmission: Awaited<ReturnType<typeof evaluateTaskDependencyAdmission>> | undefined;
  if (conditionalDependencies.length > 0) {
    dependencyAdmission = await evaluateTaskDependencyAdmission({
      rootDirectory: options.rootDirectory,
      taskDirectory: options.taskDirectory,
      task,
      ...(options.diagnosticSnapshot ? { diagnosticSnapshot: options.diagnosticSnapshot } : {}),
    });
  }
  if (snapshot !== undefined) {
    // 0363: The dependency set declared at completion is snapshotted. The live
    // task-file declaration must still match (the contract pin also covers
    // it), but a dependency's current state belongs to that dependency's own
    // lifecycle and must not re-evaluate this completion.
    const declared = task.dependsOn;
    if (!sameDependencies(declared, snapshot.dependencyIds)) {
      blockers.push(
        `The completion-time snapshot for task ${task.id} lists dependencies [${snapshot.dependencyIds.join(",") || "none"}] that do not match the task's declared dependencies [${declared.join(",") || "none"}]; the snapshot is inconsistent and fails closed.`,
      );
    } else {
      for (const dependency of declared) {
        const conditional = conditionalDependencies.includes(dependency);
        if (!conditional) {
          dependencies.push(dependency);
          continue;
        }
        const admission = dependencyAdmission?.dependencies.find((entry) => entry.taskId === dependency);
        if (admission?.satisfied) dependencies.push(dependency);
        else blockers.push(admission?.blocker ?? `Dependency ${dependency} requires outcome ${task.dependencyOutcomes?.[dependency]}; admission proof is missing.`);
      }
    }
  } else if (dependencyAdmission) {
    for (const admission of dependencyAdmission.dependencies) {
      if (admission.satisfied) dependencies.push(admission.taskId);
      else if (admission.blocker) blockers.push(admission.blocker);
    }
  } else {
    const allFiles = await allTaskFiles(options.rootDirectory, options.taskDirectory, options.diagnosticSnapshot);
    for (const dependency of task.dependsOn) {
      const dependencyFile = allFiles.find((file) => file.task.id === dependency);
      if (!dependencyFile) {
        blockers.push(`Dependency ${dependency} is missing.`);
      } else if (dependencyFile.task.state !== "done") {
        blockers.push(`Dependency ${dependency} is ${dependencyFile.task.state}, not done.`);
      } else {
        dependencies.push(dependency);
      }
    }
  }

  const verification: TaskGateVerification[] = [];
  for (const check of getTaskVerification(task)) {
    if (!check.required) continue;
    const { checkRecords, selected } = selectVerificationObservation(
      task, check, records, registeredAgents, subject, inEvidenceSet,
    );
    if (!selected.record) {
      const otherCandidate = checkRecords.find((record) => isOtherCandidate(record, subject));
      const reason = checkRecords.length === 0
        ? `missing verification evidence for check ${check.id}`
        : otherCandidate
          ? `verification evidence belongs to another candidate revision for check ${check.id}`
          : `verification evidence stale for check ${check.id}`;
      verification.push({
        checkId: check.id,
        required: true,
        ...(check.evidenceType ? { evidenceType: check.evidenceType } : {}),
        ...(check.artifact ? { artifact: check.artifact } : {}),
        result: "missing",
        freshness: selected.freshness,
        reason,
      });
      blockers.push(`${reason}.`);
      continue;
    }
    const result = selected.record.result;
    verification.push({
      checkId: check.id,
      required: true,
      ...(check.evidenceType ? { evidenceType: check.evidenceType } : {}),
      ...(check.artifact ? { artifact: check.artifact } : {}),
      result,
      freshness: selected.freshness,
      evidenceId: selected.record.id,
      reason: result === "pass" ? "current verification evidence passed" : `required verification evidence is ${result}`,
    });
    appendUnique(evidenceIds, selected.record.id);
    if (result !== "pass") {
      blockers.push(`Required verification check ${check.id} is ${result}; pass evidence is required.`);
    }
    if (predatesReconciliation(selected.record.time)) {
      blockers.push(
        `Verification evidence for check ${check.id} predates the historical reconciliation ${reconciliation!.id}; fresh verification of the current candidate is required.`,
      );
    }
  }

  const requiredCategories = selectEvidenceCategories(task, policy, records, registeredAgents, subject, inEvidenceSet);
  for (const { category, categoryRecords, currentCategory } of requiredCategories) {
    if (currentCategory) {
      appendUnique(evidenceIds, currentCategory.id);
      if (predatesReconciliation(currentCategory.time)) {
        blockers.push(
          `Evidence category ${category} predates the historical reconciliation ${reconciliation!.id}; fresh evidence is required.`,
        );
      }
      continue;
    }
    const otherCandidate = categoryRecords.find((record) => isOtherCandidate(record, subject));
    blockers.push(otherCandidate
      ? `Evidence category ${category} belongs to another candidate revision.`
      : `Missing current ${category} evidence.`);
  }

  if (task.outcome) {
    const allOutcomeRecords = records.filter((record) => (
      record.type === "outcome"
      && isGateEligibleEvidence(record, registeredAgents)
      && inEvidenceSet(record.id)
    ));
    const currentOutcomes = allOutcomeRecords.filter((record) => (
      compareTaskEvidenceFreshness(record, subject).freshness === "current"
    ));
    const conflicting = currentOutcomes.filter((record) => (
      record.outcome !== task.outcome || record.result !== "pass"
    ));
    if (conflicting.length > 0) {
      blockers.push(
        `Conflicting outcome evidence for task ${task.id}: declared ${task.outcome}, observed ${conflicting.map((record) => record.outcome ?? "unknown").join(", ")}.`,
      );
    }
    if (currentOutcomes.length > 1) {
      blockers.push(`Multiple current outcome evidence records exist for task ${task.id}; exactly one accepted outcome is required.`);
    }
    const matchingOutcomes = currentOutcomes.filter((record) => (
      record.outcome === task.outcome && record.result === "pass"
    ));
    if (matchingOutcomes.length === 0) {
      const otherCandidate = allOutcomeRecords.find((record) => isOtherCandidate(record, subject));
      blockers.push(otherCandidate
        ? `Outcome evidence belongs to another candidate revision.`
        : `Missing current outcome evidence for declared outcome ${task.outcome}.`);
    } else if (matchingOutcomes.length === 1) {
      const currentOutcome = matchingOutcomes[0]!;
      appendUnique(evidenceIds, currentOutcome.id);
      if (predatesReconciliation(currentOutcome.time)) {
        blockers.push(`Outcome evidence predates the historical reconciliation ${reconciliation!.id}; fresh outcome evidence is required.`);
      }
      const cited = currentOutcome.evidenceSet ?? [];
      if (cited.length === 0) {
        blockers.push(`Outcome evidence ${currentOutcome.id} does not cite accepted evidence.`);
      }
      for (const evidenceId of cited) {
        const citedRecord = records.find((record) => record.id === evidenceId);
        const accepted = citedRecord !== undefined
          && citedRecord.taskId === task.id
          && citedRecord.result === "pass"
          && citedRecord.gateEligible === true
          && registeredAgents.has(citedRecord.agent)
          && citedRecord.type !== "outcome"
          && citedRecord.type !== "completion"
          && citedRecord.type !== "human-decision"
          && compareTaskEvidenceFreshness(citedRecord, currentOutcome.subject).freshness === "current"
          && inEvidenceSet(citedRecord.id);
        if (!accepted) {
          blockers.push(`Outcome evidence ${currentOutcome.id} cites ${evidenceId}, which is not accepted current evidence.`);
          continue;
        }
        appendUnique(evidenceIds, citedRecord.id);
      }
    }
  }

  const reviewBudget = policy.requirements.reviewBudget;
  const allReviewRecords = await listTaskReviews(options.rootDirectory, task.id, options.diagnosticSnapshot);
  const reviewRecords = allReviewRecords.filter((record) => isGateEligibleEvidence(record, registeredAgents));
  // 0363: Resource usage is always computed for the gate result (the
  // done-time snapshot persists it). With a completion-time snapshot, budget
  // accounting uses the usage pinned at completion; live journal and worker
  // session state is not re-counted.
  const passesUsed = snapshot !== undefined ? snapshot.reviewUsage.passesUsed : reviewRecords.length;
  // Frontier run usage is a task-level resource limit, including when the
  // current role is implementation, fix, verification, or another worker
  // role rather than semantic review.
  const frontierUsage = snapshot !== undefined
    ? {
        frontierPasses: snapshot.reviewUsage.frontierPasses,
        frontierRuns: snapshot.reviewUsage.frontierRuns,
        diagnostics: [] as string[],
      }
    : await countFrontierUsage(options.rootDirectory, task.id, allReviewRecords, options.diagnosticSnapshot);
  for (const diagnostic of frontierUsage.diagnostics) {
    diagnostics.push(diagnostic);
  }
  // Historical selection sees only pinned evidence, including an optional
  // repair pass when it was actually used to close the task.
  const reviewSelectionRecords = reviewRecords.filter(record => inEvidenceSet(record.id)
    && (record.result !== "pass" || reviewMeetsExplicitFloor(task, record.assuranceLevel)));
  // Consult linked history only for live negative verdicts. Historical
  // completions keep their pinned evidence and earlier passes stay stale.
  const predecessors = new Set<string>();
  const moved = new Set<string>();
  if (evidenceConstraint === undefined) {
    // A missing linked evidence journal can otherwise erase every
    // objection at once. A recorded result requires its matching evidence.
    // Discover sources independently of both journals. Losing the source
    // baseline as well as its evidence must not suppress this cross-check.
    const histories = linkedClaimHistories(baselines.chains, task.id);
    if (!histories) blockers.push("Conflicting linked claim histories. Inspect the source journals.");
    if (subject.repository === "git" && evidenceRead.sourceCount > 1 && histories) {
      const readAudits = async () => readAuthoritativeRunLog(options.rootDirectory,
        await options.diagnosticSnapshot?.lifecycleSources(options.rootDirectory));
      const audits = await (options.diagnosticSnapshot?.memo(options.rootDirectory, "linked-review-audits", readAudits)
        ?? readAudits());
      if (!linkedReviewHistoryComplete(subject, records, registeredAgents, audits, histories)) {
        blockers.push("Linked review history is incomplete. Restore the missing review evidence.");
      }
    }
    for (const row of reviewRecords) {
      if (!isTechnicalReviewFailure(row) || row.subject.candidateId !== subject.candidateId) continue;
      diagnostics.push(`Review run ${row.runId} ended in a technical failure (${row.execution?.failure}) without a verdict. It used one review pass.`);
    }
    const prior = allReviewRecords.filter(row => row.result !== "pass" && !isTechnicalReviewFailure(row) && row.gateEligible
      && row.subject.taskId === subject.taskId && row.subject.repository === subject.repository
      && row.subject.baselineId !== subject.baselineId);
    if (prior.length) {
      const local = await readTaskBaselineHistory(options.rootDirectory, task.id, options.diagnosticSnapshot);
      for (const entry of local) {
        if (entry.phase === "epoch" && entry.predecessorBaselineId) predecessors.add(entry.predecessorBaselineId);
        if (entry.baselineId === subject.baselineId) break;
      }
      const claim = local.filter(entry => entry.phase === "claim").at(-1);
      for (const row of prior) {
        const id = row.subject.baselineId;
        if (predecessors.has(id) || subject.repository !== "git") continue;
        if (!isGateEligibleEvidence(row, registeredAgents) || row.agent !== row.reviewer
          || !histories || !releasedObjection(row, claim, histories)) {
          blockers.push(`Cannot prove linked review history for objection ${row.id}. Inspect the original claim and release.`);
        }
        moved.add(id);
      }
      for (const id of moved) predecessors.add(id);
    }
  }
  const { selected, repair, ambiguous } = selectTaskReview(reviewSelectionRecords, subject, task.owner, predecessors);
  const clearForContinuation = !blockers.length && !ambiguous && policy.requirements.independentReview;
  const resume = await inspectContinuation({
    root: options.rootDirectory, task, subject, records, agents: registeredAgents, verification,
    passes: passesUsed, historical: snapshot !== undefined, selectedId: selected?.record.id,
    clear: clearForContinuation, snapshot: options.diagnosticSnapshot,
    frontierAvailable: !!reviewBudget && frontierUsage.frontierPasses < reviewBudget.maxFrontierReviewPasses
      && frontierUsage.frontierRuns < reviewBudget.maxFrontierRuns,
  });
  if (resume) {
    const note = `Review continuation ${resume.phase}: ${resume.reason}`;
    diagnostics.push(note);
    if (resume.phase !== "passed") blockers.push(note);
  }
  const reviewRequired = !!resume || policy.requirements.independentReview || repair
    || (evidenceConstraint !== undefined && selected !== undefined);
  if (ambiguous) blockers.push("Current reviews have ambiguous ordering. Obtain a fresh independent verdict.");
  if (reviewBudget && !reviewRequired
    && frontierUsage.frontierRuns > reviewBudget.maxFrontierRuns) {
    blockers.push(
      `Frontier run budget overrun: ${frontierUsage.frontierRuns} scarce-frontier worker runs recorded against a maximum of ${reviewBudget.maxFrontierRuns}; more frontier work requires an explicit policy change.`,
    );
  }

  const review: TaskGateReview = { freshness: "missing", reason: "independent review is not required" };
  if (!reviewRequired && selected?.freshness === "current") {
    review.freshness = "current";
    review.evidenceId = selected.record.id;
    review.reviewer = selected.record.reviewer;
    review.outcome = selected.record.result;
    review.reason = "optional independent review passed";
  }
  let spending: TaskGateReviewBudget | undefined;
  // Technical failures spend passes even where review is optional.
  reviewAccounting: if (reviewRequired || reviewRecords.some(isTechnicalReviewFailure)) {
    const allDecisionRecords = await listTaskHumanDecisions(options.rootDirectory, task.id, options.diagnosticSnapshot);
    // 0363: Only decisions that existed at completion are assessed. Later
    // decisions are diagnostics only; reopening stays an explicit operator path.
    const snapshotDecisionIds = snapshot !== undefined ? new Set(snapshot.decisionIds) : undefined;
    if (snapshotDecisionIds !== undefined) {
      const laterDecisions = allDecisionRecords.filter((record) => !snapshotDecisionIds.has(record.id));
      if (laterDecisions.length > 0) {
        diagnostics.push(
          `${laterDecisions.length} human-decision record(s) for task ${task.id} were recorded after the completion-time snapshot; they are diagnostics only and do not invalidate the historical completion.`,
        );
      }
    }
    const decisionAssessments = assessTaskHumanDecisions(
      allDecisionRecords
        .filter((record) => (
          (snapshotDecisionIds === undefined || snapshotDecisionIds.has(record.id))
          && isGateEligibleEvidence(record, registeredAgents)
        )),
      subject,
    );
    const decisionAssessmentsOrdered = [...decisionAssessments]
      .sort((left, right) => (
        left.record.time.localeCompare(right.record.time)
        || left.record.id.localeCompare(right.record.id)
      ));
    const decisionAssessmentsCurrent = decisionAssessmentsOrdered
      .filter((assessment) => assessment.freshness === "current");
    const latestDecision = decisionAssessmentsCurrent.at(-1) ?? decisionAssessmentsOrdered.at(-1);
    if (latestDecision && reviewRequired) {
      review.decision = {
        decision: latestDecision.record.decision,
        actor: latestDecision.record.actor,
        freshness: latestDecision.freshness,
        evidenceId: latestDecision.record.id,
        ...(latestDecision.record.resolvedBlocker ? { resolvedBlocker: latestDecision.record.resolvedBlocker } : {}),
        reason: latestDecision.reason,
      };
    }
    const grantedPasses = Math.min(
      Math.max(0, decisionAssessmentsCurrent
        .filter((assessment) => assessment.record.decision === "grant-review-passes")
        .reduce((sum, assessment) => sum + assessment.grantPasses, 0)),
      MAX_HUMAN_REVIEW_GRANT_PASSES,
    );
    // Only a current acceptance of structured exhaustion supersedes current grants.
    const decisionResolvesExhaustion = !resume && Boolean(
      latestDecision
      && latestDecision.record.decision === "accept-current"
      && latestDecision.record.resolvedBlocker === TASK_DECISION_RESOLVED_BLOCKER
      && latestDecision.freshness === "current",
    );
    const effectiveGrantPasses = decisionResolvesExhaustion ? 0 : grantedPasses;
    // Operator grants extend the budget additively but can never raise the
    // effective total review headroom above the hard cap.
    const effectiveMaxReviewPasses = reviewBudget !== undefined
      ? Math.min(reviewBudget.maxReviewPasses + effectiveGrantPasses, MAX_EFFECTIVE_REVIEW_PASSES)
      : undefined;
    const budgetExhausted = effectiveMaxReviewPasses !== undefined
      && passesUsed >= effectiveMaxReviewPasses;
    const budgetOverrun = effectiveMaxReviewPasses !== undefined
      && passesUsed > effectiveMaxReviewPasses;
    // Frontier consumption is resource spend, not completion proof: stale,
    // historical, or otherwise non-gate-eligible review records still count
    // against the task-bound scarce budget.
    const frontierReviewExhausted = reviewBudget !== undefined
      && frontierUsage.frontierPasses >= reviewBudget.maxFrontierReviewPasses;
    const frontierRunsExhausted = reviewBudget !== undefined
      && frontierUsage.frontierRuns >= reviewBudget.maxFrontierRuns;
    const frontierReviewOverrun = reviewBudget !== undefined
      && frontierUsage.frontierPasses > reviewBudget.maxFrontierReviewPasses;
    const frontierRunsOverrun = reviewBudget !== undefined
      && frontierUsage.frontierRuns > reviewBudget.maxFrontierRuns;
    const budget: TaskGateReviewBudget = {
      maxReviewPasses: reviewBudget?.maxReviewPasses ?? 0,
      passesUsed,
      grantedPasses: effectiveGrantPasses,
      effectiveMaxReviewPasses: effectiveMaxReviewPasses ?? passesUsed,
      exhausted: budgetExhausted,
      maxFrontierReviewPasses: reviewBudget?.maxFrontierReviewPasses ?? 0,
      frontierPassesUsed: frontierUsage.frontierPasses,
      maxFrontierRuns: reviewBudget?.maxFrontierRuns ?? 0,
      frontierRunsUsed: frontierUsage.frontierRuns,
      frontierExhausted: frontierReviewExhausted || frontierRunsExhausted,
    };
    // Spending alone does not turn an optional review into a requirement.
    if (!reviewRequired) {
      spending = budget;
      break reviewAccounting;
    }
    review.budget = budget;
    // Selection is bounded to the persisted set; budget and frontier usage
    // accounting above intentionally remain over all gate-eligible reviews
    // because resource spend is a historical fact, not completion proof.
    const currentPassingReview = selected?.freshness === "current" && selected.record.result === "pass";
    // A budget decision cannot turn a prior checkout's verdict into credit.
    if (moved.size && !currentPassingReview) {
      blockers.push("Unresolved review objection across checkouts. Obtain a newer independent pass on this candidate.");
    }
    // An exhausted-budget decision cannot supply the explicit independent pass.
    if (task.tags.includes(INDEPENDENT_REVIEW_TAG) && !currentPassingReview) {
      blockers.push("The review-independent tag requires a current independent review pass.");
    }
    if (reviewBudget && budgetOverrun && !resume) {
      blockers.push(
        `Review budget overrun: ${passesUsed} review passes recorded against an effective maximum of ${effectiveMaxReviewPasses}; an explicit policy change is required.`,
      );
    }
    // Frontier caps stop further frontier work at the configured count. A
    // current passing review recorded at the cap is still a valid completion;
    // an overrun remains a hard blocker even when the overrun eventually
    // produced a pass. Total-review grants and accept-current never lift the
    // frontier caps.
    if (reviewBudget && (frontierReviewOverrun || (frontierReviewExhausted && !currentPassingReview))) {
      blockers.push(
        `Frontier review budget exhausted: ${frontierUsage.frontierPasses} scarce-frontier review passes recorded against a maximum of ${reviewBudget.maxFrontierReviewPasses}; more frontier review requires an explicit policy change.`,
      );
    }
    if (reviewBudget && (frontierRunsOverrun || (frontierRunsExhausted && !currentPassingReview))) {
      blockers.push(
        `Frontier run budget exhausted: ${frontierUsage.frontierRuns} scarce-frontier worker runs recorded against a maximum of ${reviewBudget.maxFrontierRuns}; more frontier work requires an explicit policy change.`,
      );
    }
    // Blockers that belong to the structured review-budget-exhaustion condition; only a
    // current accept-current decision resolving that condition may remove them.
    const exhaustionBlockers: string[] = [];
    if (!selected) {
      review.freshness = "missing";
      review.reason = budgetExhausted ? "review budget exhausted" : "missing independent review evidence";
      const blocker = budgetExhausted
        ? "Review budget exhausted; request an explicit human decision."
        : "Missing independent review evidence.";
      if (budgetExhausted) exhaustionBlockers.push(blocker);
      blockers.push(blocker);
    } else if (selected.freshness !== "current") {
      review.freshness = "stale";
      review.evidenceId = selected.record.id;
      review.reviewer = selected.record.reviewer;
      review.outcome = selected.record.result;
      review.reason = isOtherCandidate(selected.record, subject)
        ? "review evidence belongs to another candidate revision"
        : "review evidence stale";
      blockers.push(`${review.reason}.`);
      if (budgetExhausted && !resume) {
        const exhaustedMessage = "Review budget exhausted; request an explicit human decision.";
        exhaustionBlockers.push(`${review.reason}.`, exhaustedMessage);
        blockers.push(exhaustedMessage);
      }
    } else {
      review.freshness = "current";
      review.evidenceId = selected.record.id;
      review.reviewer = selected.record.reviewer;
      review.outcome = selected.record.result;
      review.reason = selected.record.result === "pass"
        ? "current independent review passed"
        : `independent review is ${selected.record.result}`;
      appendUnique(evidenceIds, selected.record.id);
      if (selected.record.result === "pass" && selected.record.reviewer === task.owner) {
        blockers.push("Implementation owner cannot satisfy independent review.");
      }
      if (reconciliation && predatesReconciliation(selected.record.time)) {
        blockers.push(
          `Independent review predates the historical reconciliation ${reconciliation.id}; fresh review of the current candidate is required.`,
        );
      }
      if (selected.record.result !== "pass") {
        const message = `Independent review is ${selected.record.result}; pass review evidence is required.`;
        if (budgetExhausted && !resume) {
          // A non-passing review while the budget is exhausted is part of the structured exhaustion condition.
          exhaustionBlockers.push(message);
          blockers.push(message);
          const exhaustedMessage = selected.record.result === "changes_requested"
            ? "Review budget exhausted on a non-passing review; request an explicit human decision."
            : "Review budget exhausted; request an explicit human decision.";
          exhaustionBlockers.push(exhaustedMessage);
          blockers.push(exhaustedMessage);
        } else {
          blockers.push(message);
        }
      }
      if (selected.record.result === "pass" && policy.requirements.assurance === "diverse") {
        // 0368 H5: persist every contributing review so the authoritative
        // historical evidence set retains at least two model/resource
        // families; the selected review remains the latest current one.
        const contributing = diverseAssuranceContributingReviews(reviewSelectionRecords, subject);
        const families = new Set(contributing.map((record) => record.resourceFamily));
        if (families.size < 2) {
          blockers.push("Diverse assurance requires current passing review evidence from two model/resource families.");
        } else {
          for (const record of contributing) appendUnique(evidenceIds, record.id);
        }
      }
    }

    if (decisionResolvesExhaustion) {
      // Remove only the structured exhaustion-condition blockers; hard blockers are untouched.
      const resolved = new Set(exhaustionBlockers.filter((blocker) => blockers.includes(blocker)));
      for (let index = blockers.length - 1; index >= 0; index -= 1) {
        if (resolved.has(blockers[index])) {
          blockers.splice(index, 1);
        }
      }
      review.reason = `${review.reason} resolved by human decision (actor=${latestDecision!.record.actor}; blocker=${TASK_DECISION_RESOLVED_BLOCKER}; trust-model=operator-asserted)`;
    }
    if (latestDecision?.freshness === "current" && latestDecision.record.decision === "changes-required") {
      blockers.push(
        `Human decision changes-required (actor=${latestDecision.record.actor}) requires further changes; the gate needs an independent review pass.`,
      );
    }
  }

  // A positive live verdict needs the same ownership trail as completion.
  // Historical replay already checked its pinned owner and completion time.
  // done revalidates after recapturing the candidate, before persistence.
  if (!blockers.length && candidate.baseline && (task.state === "doing" || task.state === "review")) {
    try {
      await proveTaskCompletionOwner({
        rootDirectory: options.rootDirectory,
        taskId: task.id,
        taskFile: normalizeRepoPath(relative(options.rootDirectory, candidate.taskPath)),
        baselineId: subject.baselineId,
        owner: task.owner,
        time: new Date().toISOString(),
        chains: baselines.chains,
        diagnosticSnapshot: options.diagnosticSnapshot,
        ...(subject.headSha ? { headSha: subject.headSha } : {}),
      });
    } catch (error) {
      options.diagnosticSnapshot?.markIncomplete();
      blockers.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (historical.evidenceSet && !sameEvidenceOrder(historical.evidenceSet, evidenceIds)) {
    blockers.push("The completion evidence set is incomplete, reordered or inconsistent with gate selection.");
  }

  const evidenceRequiredAtDone = getTaskVerification(task).some((check) => check.required)
    || requiredCategories.length > 0
    || reviewRequired
    || Boolean(task.outcome);

  return {
    taskId: task.id,
    ...(resume ? { [continuation]: resume } : {}),
    ...(spending ? { [optionalSpending]: spending } : {}),
    ...(clearForContinuation && passesUsed === 10 ? { [continuationPreflight]: true } : {}),
    passed: blockers.length === 0,
    subject,
    changedFiles: candidate.changedFiles,
    outOfScopeFiles: scope.outOfScopeFiles,
    forbiddenTouchedFiles: scope.forbiddenTouchedFiles,
    attribution: scope.attribution,
    policy,
    dependencies,
    verification,
    review,
    evidenceIds: [...new Set(evidenceIds)],
    blockers: [...new Set(blockers)],
    diagnostics: [...new Set(diagnostics)],
    comparisonKnown: candidate.comparisonKnown || attributionApproved,
    evidenceRequiredAtDone,
    resourceUsageAtEval: {
      passesUsed,
      frontierPasses: frontierUsage.frontierPasses,
      frontierRuns: frontierUsage.frontierRuns,
    },
  };
}

export function renderTaskCompletionGate(result: TaskCompletionGateResult): string {
  const budget = reviewSpending(result);
  const lines = [
    `Task: ${result.taskId}`,
    `Gate: ${result.passed ? "pass" : "blocked"}`,
    `Subject: baseline=${result.subject.baselineId} candidate=${result.subject.candidateId} worktree=${result.subject.worktreeId}`,
    `Changed files: ${result.changedFiles.length}`,
    ...renderScopeAttribution(result.attribution),
    `Dependencies: ${result.dependencies.length > 0 ? result.dependencies.join(",") : "none"}`,
    `Policy blockers: ${result.policy.blockers.length}`,
    "Verification:",
    ...(result.verification.length > 0
      ? result.verification.map((check) => `  - ${check.checkId}: ${check.result} (${check.freshness})${check.evidenceType ? ` evidenceType=${check.evidenceType}` : ""}${check.artifact ? ` artifact=${check.artifact}` : ""}${check.evidenceId ? ` evidence=${check.evidenceId}` : ""}`)
      : ["  - none"]),
    `Review: ${result.review.reason}${result.review.evidenceId ? ` evidence=${result.review.evidenceId}` : ""}`,
    ...(budget ? [`Review budget: max=${budget.maxReviewPasses}; used=${budget.passesUsed}; granted=${budget.grantedPasses}; effective=${budget.effectiveMaxReviewPasses}; exhausted=${budget.exhausted}; frontier=${budget.frontierPassesUsed}/${budget.maxFrontierReviewPasses} passes, ${budget.frontierRunsUsed}/${budget.maxFrontierRuns} runs`] : []),
    ...(result.review.decision ? [`Human decision: ${result.review.decision.decision}; actor=${result.review.decision.actor}; freshness=${result.review.decision.freshness}; evidence=${result.review.decision.evidenceId}${result.review.decision.resolvedBlocker ? `; resolves=${result.review.decision.resolvedBlocker}` : ""}`] : []),
    `Evidence set: ${result.evidenceIds.length > 0 ? result.evidenceIds.join(",") : "none"}`,
  ];
  if (result.blockers.length > 0) {
    lines.push("Blockers:", ...result.blockers.map((blocker) => `  - ${blocker}`));
  }
  if (result.diagnostics.length > 0) {
    lines.push("Diagnostics:", ...result.diagnostics.map((diagnostic) => `  - ${diagnostic}`));
  }
  lines.push("");
  return lines.join("\n");
}
