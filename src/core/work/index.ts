import { continuation, continuationResultAudit, hasActiveContinuation, requireRepairOutput, reserveContinuation } from "../tasks/review-continuation.js";
import { withLifecycleAdmission, withLifecyclePublication } from "../repository/lifecycle-publication.js";
import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readFile, readdir, realpath, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

import { appendRunLog, listAgents, requireAgent } from "../agents/index.js";
import { readAgenticConfigFile } from "../config/index.js";
import { resolveContainedAgenticPath } from "../config/paths.js";
import { buildTaskPromptInput, parsePromptAgent, renderTaskPrompt } from "../docs/prompt.js";
import { readDiagnosticSnapshot } from "../tasks/diagnostics.js";
import { workerContextInputs, type WorkerContextInputs, type ContextBudgetDiagnostic, type ContextLevel } from "../docs/context.js";
import {
  appendTaskEvidence,
  compareTaskEvidenceFreshness,
  isTechnicalReviewFailure,
  readTaskEvidence,
  readTaskEvidenceWithSources,
  renderReviewFindings,
  renderWorkerExecution,
  TASK_EVIDENCE_PATH,
  type TaskEvidenceRecord,
} from "../tasks/evidence.js";
import {
  captureTaskCompletionCandidate,
  evaluateTaskCompletionGate,
  isGateEligibleEvidence,
  reviewSpending,
  selectTaskReview,
  readTaskFrontierUsage,
  type TaskCompletionGateResult,
} from "../tasks/gate.js";
import { resolveTaskPolicy, reviewMeetsExplicitFloor } from "../tasks/policy.js";
import {
  asTaskReviewRecord,
  cleanupPreparedWorkerReview,
  prepareTaskReview,
  recordTaskReview,
  withTaskReviewBudgetLock,
  type TaskReviewRecord,
  type TaskReviewOutcome,
  type TaskReviewPreparation,
} from "../tasks/review.js";
import { directBranchAdmission, recheckBranchPlan, type BranchPlan } from "../workspaces/branch-plan.js";
import { withCommonTaskLock } from "../tasks/common-lock.js";
import { claimTask, requireTaskActor, reviewTask } from "../tasks/workflow.js";
import { readTaskBaselineHistory, renderTaskMarkdown, assessTaskContractPin, taskContractSnapshot, findTaskFile, loadTaskFile, withTaskMutationLock, conditionalDependencyBlockers, evaluateTaskDependencyAdmission, type ProjectTask } from "../tasks/index.js";
import type { TaskEvidenceCandidateSubject } from "../tasks/evidence.js";
import {
  createWorkerPackage,
  parseWorkerPackage,
  parseWorkerResult,
  SELF_REPORT_LISTS,
  serializeWorkerPackage,
  validateWorkerRunId,
  validateWorkerInputs,
  WORKER_PROTOCOL,
  WORKER_ROLES,
  WORKER_STATUSES,
  type WorkerPackage,
  type WorkerProvenance,
  type WorkerResult,
  type WorkerRole,
  type WorkerStatus,
  type WorkerHandoff,
  type WorkerReviewBinding,
} from "./contract.js";
import { readActiveWorkerSession, withWorkerReviewLifecycleLock, WORK_SESSION_DIRECTORY } from "./session.js";

export * from "./contract.js";

export type WorkLevel = ContextLevel | "auto";

export interface WorkOptions {
  onBranchWarning?: (message: string) => void;
  rootDirectory: string;
  taskId: string;
  owner: string;
  target: string;
  resourceId?: string;
  level: WorkLevel;
  role?: WorkerRole;
  writeSession?: boolean;
  budget?: number;
  expectInput?: string;
  /** Test-only seam for failure after review preparation but before worker-session publication. */
  afterReviewPreparation?: (preparation: TaskReviewPreparation) => Promise<void>;
  /** Test-only seam for exercising the review issuance transaction boundary. */
  beforeReviewActivation?: () => Promise<void>;
}

export interface WorkResult {
  preview?: WorkPreview;
  task: ProjectTask;
  runId: string;
  workerPackage: WorkerPackage;
  prompt: string;
  claimed: boolean;
  sessionPath?: string;
  packagePath: string;
  metadataPath: string;
  activationPath: string;
  nextRole?: WorkerRole;
  next: string[];
  warnings: string[];
}

export interface WorkerRunResult {
  task: ProjectTask;
  result: WorkerResult;
  evidence: TaskEvidenceRecord;
  /** Repository-relative file, or null when the accepted report could not be saved. */
  selfReportPath?: string | null;
  nextRole?: WorkerRole;
  nextAction: string;
}

export interface IssuedWorkerRunMetadata {
  protocol: typeof WORKER_PROTOCOL;
  taskId: string;
  runId: string;
  owner: string;
  target: string;
  resourceId?: string;
  role: WorkerRole;
  issuedAt: string;
  baselineId?: string;
  candidateId?: string;
  worktreeId?: string;
  comparisonKnown: boolean;
  worktreeLocationId: string;
  packageHash: string;
  issuedSubject: WorkerProvenance;
}

export interface WorkerRunActivation {
  protocol: typeof WORKER_PROTOCOL;
  taskId: string;
  runId: string;
  packageHash: string;
  activatedAt: string;
}

function resolveLevel(task: ProjectTask, level: WorkLevel): ContextLevel {
  if (level !== "auto") {
    return level;
  }

  return task.risk === "high" ? 3 : 2;
}

function workRunId(): string {
  return `work-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function worktreeLocationId(rootDirectory: string): Promise<string> {
  const location = await realpath(rootDirectory).catch(() => rootDirectory);
  return `worktree-location:${hashText(location.replace(/\\/g, "/"))}`;
}

function issuedSessionDirectory(rootDirectory: string, taskId: string, runId: string): string {
  return join(rootDirectory, WORK_SESSION_DIRECTORY, taskId, runId);
}

function issuedActivationPath(rootDirectory: string, taskId: string, runId: string): string {
  return join(issuedSessionDirectory(rootDirectory, taskId, runId), "activation.json");
}

function provenanceForSubject(subject: TaskEvidenceCandidateSubject, resourceId?: string): WorkerProvenance {
  return {
    ...(resourceId ? { resourceId } : {}),
    repository: subject.repository,
    ...(subject.headSha ? { headSha: subject.headSha } : {}),
    baselineId: subject.baselineId,
    candidateId: subject.candidateId,
    worktreeId: subject.worktreeId,
  };
}

function sameCandidateSubject(
  left: TaskEvidenceCandidateSubject,
  right: TaskEvidenceCandidateSubject,
): boolean {
  return left.taskId === right.taskId
    && left.repository === right.repository
    && left.headSha === right.headSha
    && left.baselineId === right.baselineId
    && left.candidateId === right.candidateId
    && left.worktreeId === right.worktreeId;
}

function suppliedProvenanceMatches(
  supplied: WorkerProvenance | undefined,
  expected: WorkerProvenance,
): boolean {
  if (!supplied) return true;
  return (["resourceId", "repository", "headSha", "baselineId", "candidateId", "worktreeId"] as const)
    .every((field) => supplied[field] === undefined || supplied[field] === expected[field]);
}

function pathExists(path: string): Promise<boolean> {
  return stat(path).then(() => true).catch((error: unknown) => {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return false;
    }
    throw error;
  });
}

async function persistIssuedWorkerRun(options: {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  runId: string;
  owner: string;
  target: string;
  workerPackage: WorkerPackage;
  comparisonKnown: boolean;
  issuedAt: string;
  worktreeLocationId: string;
  writePrompt?: string;
  recheckInputs?: () => Promise<void>;
}): Promise<{ packagePath: string; metadataPath: string; packageHash: string; promptPath?: string }> {
  const packageContent = serializeWorkerPackage(options.workerPackage);
  const metadata: IssuedWorkerRunMetadata = {
    protocol: WORKER_PROTOCOL,
    taskId: options.taskId,
    runId: options.runId,
    owner: options.owner,
    target: options.target,
    ...(options.workerPackage.provenance.resourceId ? { resourceId: options.workerPackage.provenance.resourceId } : {}),
    role: options.workerPackage.role,
    issuedAt: options.issuedAt,
    ...(options.workerPackage.provenance.baselineId ? { baselineId: options.workerPackage.provenance.baselineId } : {}),
    ...(options.workerPackage.provenance.candidateId ? { candidateId: options.workerPackage.provenance.candidateId } : {}),
    ...(options.workerPackage.provenance.worktreeId ? { worktreeId: options.workerPackage.provenance.worktreeId } : {}),
    comparisonKnown: options.comparisonKnown,
    worktreeLocationId: options.worktreeLocationId,
    packageHash: hashText(packageContent),
    issuedSubject: provenanceForSubject({
      taskId: options.taskId,
      repository: options.workerPackage.provenance.repository ?? "none",
      ...(options.workerPackage.provenance.headSha ? { headSha: options.workerPackage.provenance.headSha } : {}),
      baselineId: options.workerPackage.provenance.baselineId ?? "unknown",
      candidateId: options.workerPackage.provenance.candidateId ?? "unknown",
      worktreeId: options.workerPackage.provenance.worktreeId ?? "unknown",
    }, options.workerPackage.provenance.resourceId),
  };
  const metadataContent = `${JSON.stringify(metadata)}\n`;
  return withTaskMutationLock(options.rootDirectory, options.taskDirectory, "worker session staging", options.taskId, async () => {
    validateWorkerRunId(options.runId);
    await options.recheckInputs?.();
    const directory = issuedSessionDirectory(options.rootDirectory, options.taskId, options.runId);
    const parent = join(options.rootDirectory, WORK_SESSION_DIRECTORY, options.taskId);
    await resolveContainedAgenticPath(options.rootDirectory, relative(options.rootDirectory, parent).replace(/\\/g, "/"), "directory");
    await mkdir(parent, { recursive: true });
    if (await pathExists(directory)) {
      throw new Error(`Worker run collision: issued run ${options.runId} already exists; existing session is immutable.`);
    }
    const temporaryDirectory = join(parent, `.${options.runId}.tmp-${Math.random().toString(36).slice(2, 8)}`);
    let temporaryCreated = false;
    try {
      await mkdir(temporaryDirectory);
      temporaryCreated = true;
      const packagePath = join(temporaryDirectory, "package.json");
      const metadataPath = join(temporaryDirectory, "metadata.json");
      await writeFile(packagePath, `${packageContent}\n`, { encoding: "utf8", flag: "wx" });
      await writeFile(metadataPath, metadataContent, { encoding: "utf8", flag: "wx" });
      let promptPath: string | undefined;
      if (options.writePrompt !== undefined) {
        promptPath = join(temporaryDirectory, "prompt.md");
        await writeFile(promptPath, options.writePrompt, { encoding: "utf8", flag: "wx" });
      }
      try {
        await withLifecyclePublication(options.rootDirectory, "worker session publication", async () => {
          await resolveContainedAgenticPath(options.rootDirectory, relative(options.rootDirectory, parent).replace(/\\/g, "/"), "directory");
          if (await pathExists(directory)) throw new Error(`Worker run collision: issued run ${options.runId} already exists; existing session is immutable.`);
          await options.recheckInputs?.();
          await rename(temporaryDirectory, directory);
        });
        temporaryCreated = false;
      } catch (error: unknown) {
        if (await pathExists(directory)) {
          throw new Error(`Worker run collision: issued run ${options.runId} already exists; existing session is immutable.`);
        }
        throw error;
      }
      const finalPackagePath = join(directory, "package.json");
      const finalMetadataPath = join(directory, "metadata.json");
      const finalPromptPath = options.writePrompt === undefined ? undefined : join(directory, "prompt.md");
      return {
        packageHash: metadata.packageHash,
        packagePath: relative(options.rootDirectory, finalPackagePath).replace(/\\/g, "/"),
        metadataPath: relative(options.rootDirectory, finalMetadataPath).replace(/\\/g, "/"),
        ...(finalPromptPath ? { promptPath: relative(options.rootDirectory, finalPromptPath).replace(/\\/g, "/") } : {}),
      };
    } catch (error: unknown) {
      if (temporaryCreated) {
        await rm(temporaryDirectory, { recursive: true, force: true });
      }
      throw error;
    }
  });
}

async function activateIssuedWorkerRun(options: {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  runId: string;
  packageHash: string;
  recheckInputs?: () => Promise<void>;
}): Promise<string> {
  const { rootDirectory, taskDirectory, taskId, runId, packageHash } = options;
  validateWorkerRunId(runId);
  const marker = `${WORK_SESSION_DIRECTORY}/${taskId}/${runId}/activation.json`;
  const temporary = `${marker}.${randomUUID()}.tmp`;
  const activation: WorkerRunActivation = {
    protocol: WORKER_PROTOCOL, taskId, runId, packageHash, activatedAt: new Date().toISOString(),
  };
  // T fences checkout removal while the private file is prepared. Only the
  // exclusive link publishes an active session, including on a lost response.
  return withTaskMutationLock(rootDirectory, taskDirectory, "worker activation", taskId, async () => {
    const stage = await resolveContainedAgenticPath(rootDirectory, temporary, "file");
    const fd = await open(stage, "wx", 0o600);
    try {
      try {
        await fd.writeFile(`${JSON.stringify(activation)}\n`);
        await fd.sync();
      } finally {
        await fd.close();
      }
      await withLifecyclePublication(rootDirectory, "worker activation publication", async () => {
        const path = await resolveContainedAgenticPath(rootDirectory, marker, "file");
        await resolveContainedAgenticPath(rootDirectory, temporary, "file");
        await options.recheckInputs?.();
        await link(stage, path).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "EEXIST") throw error;
          throw new Error(`Worker run ${runId} is already activated; issued sessions are immutable.`);
        });
      });
      return marker;
    } finally {
      await resolveContainedAgenticPath(rootDirectory, temporary, "file");
      await unlink(stage).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
  });
}

async function readIssuedWorkerRun(
  rootDirectory: string,
  taskId: string,
  runId: string,
): Promise<{ workerPackage: WorkerPackage; metadata: IssuedWorkerRunMetadata }> {
  validateWorkerRunId(runId);
  const directory = issuedSessionDirectory(rootDirectory, taskId, runId);
  let packageValue: string;
  let metadataValue: string;
  let activationValue: string;
  try {
    [packageValue, metadataValue, activationValue] = await Promise.all([
      readFile(join(directory, "package.json"), "utf8"),
      readFile(join(directory, "metadata.json"), "utf8"),
      readFile(join(directory, "activation.json"), "utf8"),
    ]);
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      if (await pathExists(directory)) {
        throw new Error(`Issued worker run ${runId} is not activated; startWork did not finish successfully.`);
      }
      throw new Error(`Issued worker run not found: ${runId} for task ${taskId}.`);
    }
    throw error;
  }
  const workerPackage = parseWorkerPackage(packageValue);
  const raw = JSON.parse(metadataValue) as Partial<IssuedWorkerRunMetadata>;
  const activation = JSON.parse(activationValue) as Partial<WorkerRunActivation>;
  if (
    activation.protocol !== WORKER_PROTOCOL ||
    activation.taskId !== taskId ||
    activation.runId !== runId ||
    typeof activation.packageHash !== "string" ||
    typeof activation.activatedAt !== "string"
  ) {
    throw new Error(`Issued worker run activation is malformed: ${runId}.`);
  }
  const issuedSubject = raw.issuedSubject;
  if (
    raw.protocol !== WORKER_PROTOCOL ||
    raw.taskId !== taskId || workerPackage.task.id !== taskId ||
    raw.runId !== runId || workerPackage.provenance.runId !== runId ||
    typeof raw.owner !== "string" ||
    typeof raw.target !== "string" ||
    raw.resourceId !== workerPackage.provenance.resourceId ||
    raw.role !== workerPackage.role ||
    typeof raw.issuedAt !== "string" ||
    typeof raw.packageHash !== "string" ||
    typeof raw.comparisonKnown !== "boolean" ||
    typeof raw.worktreeLocationId !== "string" ||
    !issuedSubject ||
    typeof issuedSubject !== "object" ||
    typeof issuedSubject.repository !== "string" ||
    typeof issuedSubject.baselineId !== "string" ||
    typeof issuedSubject.candidateId !== "string" ||
    typeof issuedSubject.worktreeId !== "string"
  ) {
    throw new Error(`Issued worker run metadata is malformed: ${runId}.`);
  }
  if (
    issuedSubject.repository !== (workerPackage.provenance.repository ?? "none") ||
    issuedSubject.resourceId !== workerPackage.provenance.resourceId ||
    issuedSubject.headSha !== workerPackage.provenance.headSha ||
    issuedSubject.baselineId !== (workerPackage.provenance.baselineId ?? "unknown") ||
    issuedSubject.candidateId !== (workerPackage.provenance.candidateId ?? "unknown") ||
    issuedSubject.worktreeId !== (workerPackage.provenance.worktreeId ?? "unknown")
  ) {
    throw new Error(`Issued worker run metadata subject mismatch: ${runId}.`);
  }
  if (raw.packageHash !== hashText(serializeWorkerPackage(workerPackage))) {
    throw new Error(`Issued worker package hash mismatch: ${runId}.`);
  }
  if (activation.packageHash !== raw.packageHash) {
    throw new Error(`Issued worker run activation hash mismatch: ${runId}.`);
  }
  return { workerPackage, metadata: raw as IssuedWorkerRunMetadata };
}

function evidenceResult(status: WorkerStatus): TaskEvidenceRecord["result"] {
  if (status === "completed") return "pass";
  if (status === "failed") return "fail";
  return "changes_requested";
}

export function resolveWorkerRoleFromGate(
  task: Pick<ProjectTask, "state" | "owner">,
  gate: TaskCompletionGateResult,
): WorkerRole | undefined {
  if (task.state === "todo") return "implement";
  if (task.state !== "doing" && task.state !== "review") return undefined;
  const state = gate[continuation];
  if (state) return state.phase === "fix" || state.phase === "verify" || state.phase === "review" ? state.phase : undefined;
  if (gate.review.freshness === "current" && gate.review.outcome !== undefined && gate.review.outcome !== "pass") {
    return "fix";
  }
  if (gate.verification.some((check) => check.result !== "pass" || check.freshness !== "current")) {
    return "verify";
  }
  if (gate.policy.requirements.independentReview || gate.review.freshness === "stale") {
    const currentIndependentPass = gate.review.freshness === "current"
      && gate.review.outcome === "pass"
      && gate.review.reviewer !== task.owner;
    if (!currentIndependentPass) return "review";
  }
  return undefined;
}

async function resolveCanonicalWorkerRole(
  rootDirectory: string,
  taskDirectory: string,
  task: ProjectTask,
): Promise<WorkerRole | undefined> {
  if (task.state === "todo") return "implement";
  if (task.state !== "doing" && task.state !== "review") return undefined;
  const gate = await evaluateTaskCompletionGate({
    rootDirectory,
    taskDirectory,
    taskId: task.id,
  });
  return resolveWorkerRoleFromGate(task, gate);
}

async function nextWorkerRoleAfterResult(
  rootDirectory: string,
  taskDirectory: string,
  task: ProjectTask,
  result: WorkerResult,
): Promise<WorkerRole | undefined> {
  if (result.runId.startsWith("work-cont-")) return resolveCanonicalWorkerRole(rootDirectory, taskDirectory, task);
  if (result.status !== "completed" && !(result.role === "review" && result.execution?.failure)) {
    return result.role === "review" ? "fix" : result.role;
  }
  return resolveCanonicalWorkerRole(rootDirectory, taskDirectory, task);
}

async function resolveWorkRole(
  rootDirectory: string,
  task: ProjectTask,
): Promise<WorkerRole | undefined> {
  const config = await readAgenticConfigFile(rootDirectory);
  return resolveCanonicalWorkerRole(rootDirectory, config.taskDirectory, task);
}

function workerFindings(result: WorkerResult): string[] {
  const findings = [...(result.reviewFindings ?? [])]
    .map((finding) => finding.replace(/\s+/g, " ").trim())
    .filter((finding) => finding.length > 0);
  if (findings.length === 0 && result.reason) {
    findings.push(result.reason);
  }
  return [...new Set(findings)].slice(0, 32);
}

/** Generated handoffs are bounded summaries; their source run stays authoritative. */
function handoffText(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  const singleLine = value.replace(/[\r\n]+/g, " ");
  if (singleLine.length <= 320) return singleLine;
  const suffix = `… [full: ${TASK_EVIDENCE_PATH}; fromRunId]`;
  let prefix = "";
  for (const character of singleLine) {
    if (prefix.length + character.length > 320 - suffix.length) break;
    prefix += character;
  }
  return prefix.trimEnd() + suffix;
}

function boundedHandoff(handoff: WorkerHandoff): WorkerHandoff {
  const findings = handoff.findings.map(handoffText).filter((finding): finding is string => finding !== undefined);
  const bounded = findings.slice(0, 32);
  if (findings.length > 32) {
    bounded[31] = `… [${findings.length - 31} findings omitted; full: ${TASK_EVIDENCE_PATH}; fromRunId]`;
  }
  const reason = handoffText(handoff.reason);
  return {
    fromRunId: handoff.fromRunId,
    fromRole: handoff.fromRole,
    status: handoff.status,
    findings: bounded,
    ...(reason === undefined ? {} : { reason }),
  };
}

interface CurrentHandoffEvidence {
  record: TaskEvidenceRecord;
  kind: "worker" | "review";
  outcome: "pass" | "changes_requested" | "failed";
}

function hasCompleteCandidateProvenance(subject: TaskEvidenceCandidateSubject): boolean {
  if (
    subject.taskId.trim().length === 0
    || subject.baselineId.trim().length === 0
    || subject.candidateId.trim().length === 0
    || subject.worktreeId.trim().length === 0
    || (subject.repository === "git" && !subject.headSha?.trim())
  ) {
    return false;
  }
  return subject.baselineId !== "unknown"
    && subject.candidateId !== "candidate:unknown"
    && subject.worktreeId !== "worktree:unknown";
}

function hasWorkerProvenanceFields(record: TaskEvidenceRecord): boolean {
  return record.workerProtocol !== undefined
    || record.workerRole !== undefined
    || record.workerStatus !== undefined;
}

function validateWorkerProvenance(record: TaskEvidenceRecord): { role: WorkerRole; status: WorkerStatus } {
  if (record.workerProtocol !== WORKER_PROTOCOL) {
    throw new Error(
      `Cannot resolve fix handoff: worker evidence ${record.id} is missing ${WORKER_PROTOCOL} protocol provenance.`,
    );
  }
  if (
    !record.workerRole
    || !record.workerStatus
    || !(WORKER_ROLES as readonly string[]).includes(record.workerRole)
    || !(WORKER_STATUSES as readonly string[]).includes(record.workerStatus)
  ) {
    throw new Error(
      `Cannot resolve fix handoff: worker evidence ${record.id} is missing a valid worker role/status provenance pair.`,
    );
  }
  const role = record.workerRole as WorkerRole;
  const status = record.workerStatus as WorkerStatus;
  const expectedResult = status === "completed" ? "pass" : status === "failed" ? "fail" : "changes_requested";
  if (record.result !== expectedResult) {
    throw new Error(
      `Cannot resolve fix handoff: worker evidence ${record.id} has contradictory status/result provenance.`,
    );
  }
  if (!hasCompleteCandidateProvenance(record.subject)) {
    throw new Error(`Cannot resolve fix handoff: worker evidence ${record.id} is missing complete candidate provenance.`);
  }
  return { role, status };
}

function classifyHandoffEvidence(record: TaskEvidenceRecord): CurrentHandoffEvidence | undefined {
  if (record.type === "review") {
    const outcome = record.result === "pass"
      ? "pass"
      : record.result === "changes_requested" ? "changes_requested" : record.result === "fail" ? "failed" : undefined;
    if (outcome === undefined) return undefined;
    if (hasWorkerProvenanceFields(record)) validateWorkerProvenance(record);
    if (!record.reviewer?.trim()) {
      throw new Error(`Cannot resolve fix handoff: review evidence ${record.id} is missing reviewer provenance.`);
    }
    if (!hasCompleteCandidateProvenance(record.subject)) {
      throw new Error(`Cannot resolve fix handoff: review evidence ${record.id} is missing complete candidate provenance.`);
    }
    return { record, kind: "review", outcome };
  }
  if (!hasWorkerProvenanceFields(record)) return undefined;
  const { role, status } = validateWorkerProvenance(record);
  if (role === "review" || status === "completed") return undefined;
  return {
    record,
    kind: "worker",
    outcome: status === "failed" ? "failed" : "changes_requested",
  };
}

function handoffFromWorkerRecord(record: TaskEvidenceRecord): WorkerHandoff {
  const findings = [...(record.findings ?? [])];
  if (findings.length === 0 && record.summary) findings.push(record.summary);
  return boundedHandoff({
    fromRunId: record.runId,
    fromRole: record.workerRole as WorkerRole,
    status: record.workerStatus as WorkerStatus,
    findings,
    ...(record.summary ? { reason: record.summary } : {}),
  });
}

function handoffFromReviewRecord(record: TaskEvidenceRecord): WorkerHandoff {
  return boundedHandoff({
    fromRunId: record.runId,
    fromRole: "review",
    status: record.result === "changes_requested" ? "changes_requested" : "failed",
    findings: record.findings ?? [record.summary ?? "Review requires fixes."],
    ...(record.summary ? { reason: record.summary } : {}),
  });
}

export async function resolveLatestHandoff(
  rootDirectory: string,
  task: ProjectTask,
  currentSubject: TaskEvidenceCandidateSubject,
): Promise<WorkerHandoff | undefined> {
  if (!hasCompleteCandidateProvenance(currentSubject)) {
    throw new Error("Cannot resolve fix handoff: the current candidate provenance is incomplete.");
  }
  const evidence = await readTaskEvidenceWithSources(rootDirectory, task.id);
  if (!evidence.complete) {
    throw new Error(
      `Cannot resolve fix handoff: task evidence sources are incomplete.${evidence.diagnostics.length > 0 ? ` ${evidence.diagnostics.join(" ")}` : ""}`,
    );
  }
  const agents = new Set((await listAgents(rootDirectory)).map(agent => agent.id));
  const reviews: TaskReviewRecord[] = [];
  const current: Array<{ evidence: CurrentHandoffEvidence; time: number }> = [];
  for (const record of evidence.records) {
    const classified = classifyHandoffEvidence(record);
    if (!classified || isTechnicalReviewFailure(record)) continue;
    if (classified.kind === "review") {
      if (!isGateEligibleEvidence(record, agents) || record.reviewer !== record.agent
        || (record.result === "pass" && (record.agent === task.owner || !reviewMeetsExplicitFloor(task, record.assuranceLevel)))) continue;
      const review = asTaskReviewRecord(record);
      if (review) reviews.push(review);
    }
    const freshness = compareTaskEvidenceFreshness(record, currentSubject);
    if (freshness.freshness === "stale") continue;
    if (freshness.freshness !== "current") {
      throw new Error(
        `Cannot resolve fix handoff: evidence ${record.id} has unknown candidate freshness (${freshness.reason}).`,
      );
    }
    const time = Date.parse(record.time);
    if (Number.isNaN(time)) {
      throw new Error(`Cannot resolve fix handoff: evidence ${record.id} has an invalid timestamp.`);
    }
    current.push({ evidence: classified, time });
  }
  if (current.length === 0) return undefined;
  current.sort((left, right) => left.time - right.time);
  for (let index = 1; index < current.length; index += 1) {
    if (current[index]!.time === current[index - 1]!.time) {
      throw new Error(
        `Cannot resolve fix handoff: current evidence ${current[index - 1]!.evidence.record.id} and ${current[index]!.evidence.record.id} have ambiguous ordering (identical timestamps).`,
      );
    }
  }
  // An unrelated worker failure cannot replace the gate's current objection.
  const { selected } = selectTaskReview(reviews, currentSubject, task.owner);
  if (selected?.freshness === "current" && selected.record.result !== "pass") {
    return handoffFromReviewRecord(selected.record);
  }
  const latest = current[current.length - 1]!.evidence;
  if (latest.kind === "review" && latest.outcome === "pass") return undefined;
  return latest.kind === "worker"
    ? handoffFromWorkerRecord(latest.record)
    : handoffFromReviewRecord(latest.record);
}

function summarizeWorkerEvidence(result: WorkerResult): string | undefined {
  if (!result.evidence || result.evidence.length === 0) {
    return undefined;
  }
  const summary = result.evidence.map((reference) => (
    `${reference.id}:${reference.type}=${reference.result}${reference.reference ? ` (${reference.reference})` : ""}`
  )).join("; ");
  return summary.slice(0, 240);
}

function requireWorkRole(task: ProjectTask, owner: string, target: string, role: WorkerRole): void {
  if (task.state === "todo") {
    if (role !== "implement") {
      throw new Error(`Task ${task.id} is todo; the first worker role must be implement.`);
    }
    return;
  }
  if (task.state !== "doing" && task.state !== "review") {
    throw new Error(`Task ${task.id} is ${task.state}; expected doing or review for a worker run.`);
  }
  if (role === "review") {
    if (task.owner === owner) {
      throw new Error(
        `Independent review requires a reviewer different from ${task.owner}. Run: pnpm exec apk work ${task.id} --owner <reviewer> --target ${target} --role review`,
      );
    }
    return;
  }
  if (role === "fix" && task.state !== "review") {
    throw new Error(
      `Task ${task.id} has review findings but is still doing. Run: pnpm exec apk review ${task.id} --owner ${task.owner}; then retry the fixer worker run.`,
    );
  }
  if (role !== "fix" && task.owner !== owner) {
    throw new Error(`Task ${task.id} is owned by ${task.owner}, not ${owner}.`);
  }
}

function workNextCommands(task: ProjectTask, target: string, owner: string, runId: string, role: WorkerRole): string[] {
  if (runId.startsWith("work-cont-")) return [
    `pnpm exec apk work result ${task.id} --owner ${owner} --run-id ${runId} --role ${role} --status completed`
      + (role === "fix" ? " --commit-id <repair-sha>" : ""),
    `Inspect apk task continuation ${task.id} before proceeding. A negative result stops this continuation.`,
  ];
  const commands = [
    `pnpm exec apk work result ${task.id} --owner ${owner} --run-id ${runId} --role ${role} --status completed`,
  ];
  if (role === "implement" || role === "fix") {
    commands.push(`pnpm exec apk task verify ${task.id} --owner ${task.owner}`);
  } else if (role === "verify") {
    commands.push(`pnpm exec apk task verify ${task.id} --owner ${task.owner}`);
    if (resolveTaskPolicy(task).requirements.independentReview) {
      commands.push(`pnpm exec apk work ${task.id} --owner <reviewer> --target ${target} --role review`);
    } else {
      commands.push(`pnpm exec apk task gate ${task.id}`);
    }
  } else {
    commands.push(`After PASS: pnpm exec apk task gate ${task.id}`);
    commands.push(`After changes_requested/fail: pnpm exec apk work ${task.id} --owner <fixer> --target ${target} --role fix`);
  }
  return commands;
}

function workerNextAction(
  task: ProjectTask,
  target: string,
  owner: string,
  result: WorkerResult,
  nextRole: WorkerRole | undefined,
): string {
  if (result.status !== "completed") {
    if (result.runId.startsWith("work-cont-")) return `Continuation spent. Inspect apk task continuation ${task.id}.`;
    if (result.role === "review" && result.execution?.failure) {
      return `No verdict was recorded and one review pass was used. Inspect the remaining budget with pnpm exec apk task gate ${task.id}`
        + (nextRole === "review" ? `, then request a fresh review: pnpm exec apk work ${task.id} --owner <reviewer> --target ${target} --role review` : ".");
    }
    if (result.role === "review") {
      return `Issue a fixer package with findings: pnpm exec apk work ${task.id} --owner <fixer> --target ${target} --role fix`;
    }
    return `Resolve the ${result.role} result and issue a fresh ${result.role} package for task ${task.id}.`;
  }
  if (result.role === "implement" || result.role === "fix") {
    if (nextRole === "review") {
      return `Request an independent reviewer: pnpm exec apk work ${task.id} --owner <reviewer> --target ${target} --role review`;
    }
    if (nextRole === "verify") {
      return `Run canonical verification: pnpm exec apk task verify ${task.id} --owner ${task.owner}` + (result.runId.startsWith("work-cont-") ? " --profile all" : "");
    }
    return `Run pnpm exec apk task gate ${task.id}, then inspect the remaining blocker.`;
  }
  if (result.role === "verify") {
    return nextRole === "review"
      ? `Request an independent reviewer: pnpm exec apk work ${task.id} --owner <reviewer> --target ${target} --role review`
      : `Run canonical verification and inspect the gate: pnpm exec apk task verify ${task.id} --owner ${task.owner}`;
  }
  return `Run pnpm exec apk task gate ${task.id}, then pnpm exec apk done ${task.id} --owner ${task.owner}.`;
}

async function sameWorktreeWarnings(
  rootDirectory: string,
  taskId: string,
  locationId: string,
): Promise<string[]> {
  const warnings: string[] = [];
  const tasksDirectory = join(rootDirectory, WORK_SESSION_DIRECTORY);
  let taskDirectories: string[] = [];
  try {
    taskDirectories = await readdir(tasksDirectory);
  } catch {
    return warnings;
  }
  for (const otherTaskId of taskDirectories) {
    if (otherTaskId === taskId) continue;
    let runDirectories: string[] = [];
    try {
      runDirectories = await readdir(join(tasksDirectory, otherTaskId));
    } catch {
      continue;
    }
    for (const otherRunId of runDirectories) {
      try {
        const metadata = JSON.parse(await readFile(
          join(tasksDirectory, otherTaskId, otherRunId, "metadata.json"),
          "utf8",
        )) as Partial<IssuedWorkerRunMetadata>;
        if (metadata.worktreeLocationId !== locationId) continue;
        if (metadata.role !== "implement" && metadata.role !== "fix" && metadata.role !== "verify") continue;
        try {
          await readActiveWorkerSession(rootDirectory, otherTaskId, otherRunId);
        } catch {
          continue;
        }
        const evidence = await readTaskEvidence(rootDirectory, otherTaskId);
        const settled = evidence.some((record) => record.runId === otherRunId && (
          record.workerProtocol === WORKER_PROTOCOL || record.type === "review"
        ));
        if (!settled) {
          warnings.push(
            `Concurrent mutable task ${otherTaskId} has issued run ${otherRunId} in the same Git worktree; use apk workspaces prepare to preserve scope attribution.`,
          );
        }
      } catch {
        // A malformed/partial session is diagnosed by result submission; it cannot prove an active run.
      }
    }
  }
  return [...new Set(warnings)];
}

// A lost response after activation must not spend another run. A fresh run
// is permitted after terminal evidence or a change of candidate.
async function rejectDuplicateIssuance(options: WorkOptions, role: WorkerRole, subject: TaskEvidenceCandidateSubject): Promise<void> {
  const parent = join(options.rootDirectory, WORK_SESSION_DIRECTORY, subject.taskId);
  if (!await pathExists(parent)) return;
  const terminal = new Set((await readTaskEvidence(options.rootDirectory, subject.taskId))
    .filter((record) => record.workerProtocol === WORKER_PROTOCOL || record.type === "review").map((record) => record.runId));
  for (const entry of await readdir(parent, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || terminal.has(entry.name)) continue;
    if (!await pathExists(issuedActivationPath(options.rootDirectory, subject.taskId, entry.name))) continue;
    const { metadata, workerPackage } = await readIssuedWorkerRun(options.rootDirectory, subject.taskId, entry.name);
    if (metadata.owner !== options.owner || metadata.target !== options.target || metadata.resourceId !== options.resourceId
      || (metadata.role !== role && (options.role !== undefined || metadata.role !== "implement"))
      || workerPackage.provenance.baselineId !== subject.baselineId || workerPackage.provenance.candidateId !== subject.candidateId
      || workerPackage.provenance.worktreeId !== subject.worktreeId || workerPackage.provenance.headSha !== subject.headSha) continue;
    throw new Error(`Worker run ${entry.name} is already active. Inspect ${WORK_SESSION_DIRECTORY}/${subject.taskId}/${entry.name}/package.json and task ownership before submitting its result. A released task needs an explicit claim first.`);
  }
}

/**
 * Serialize review issuance with review evidence recording for one task. The
 * inner implementation re-reads the task after the lock is acquired so a
 * concurrent caller cannot issue against stale budget or candidate state.
 */
export const WORK_PREVIEW_PROTOCOL = "apk-work-preview-v1";
export type WorkPreviewOptions = Pick<WorkOptions, "rootDirectory" | "taskId" | "owner" | "target" | "role" | "level" | "resourceId" | "budget">;

export interface WorkPreview {
  protocol: typeof WORK_PREVIEW_PROTOCOL;
  taskId: string;
  role: WorkerRole;
  owner: string;
  target: string;
  resourceId?: string;
  level: ContextLevel;
  budget?: number;
  estimatedUnits: number;
  entries: WorkerContextInputs["entries"];
  outputs: string[];
  files: string[];
  diagnostics: ContextBudgetDiagnostic[];
  inputId: string;
}

type Projection = Awaited<ReturnType<typeof projectWorkerInputs>>;

async function projectWorkerInputs(options: WorkPreviewOptions) {
  const { rootDirectory: root, taskId, owner, target, resourceId, budget } = options;
  if (![root, taskId, owner, target].every(value => typeof value === "string" && value.trim())
    || ![1, 2, 3, "auto"].includes(options.level)
    || (options.role !== undefined && !WORKER_ROLES.includes(options.role))
    || (resourceId !== undefined && (typeof resourceId !== "string" || !resourceId))
    || (budget !== undefined && (!Number.isSafeInteger(budget) || budget < 1 || budget > 1_000_000))) {
    throw new Error("Invalid worker inputs. Use a budget between 1 and 1000000.");
  }
  requireTaskActor(owner);
  parsePromptAgent(target);
  return readDiagnosticSnapshot(root, undefined, async snapshot => {
    const { config, taskDirectory } = snapshot;
    const agent = await requireAgent(root, owner, snapshot);
    const taskPath = await findTaskFile(root, taskId, taskDirectory, snapshot);
    const { task } = await loadTaskFile(taskPath, snapshot);
    const taskFile = relative(root, taskPath).replace(/\\/g, "/");
    if (resourceId && !config.resources?.workers.some(worker => worker.id === resourceId)) {
      throw new Error(`Unknown worker resource: ${resourceId}.`);
    }
    const subjectOptions = { rootDirectory: root, taskId, taskDirectory, diagnosticSnapshot: snapshot };
    const role = options.role ?? (task.state === "todo" ? "implement" :
      resolveWorkerRoleFromGate(task, await evaluateTaskCompletionGate(subjectOptions)));
    if (!role) throw new Error(`Task ${task.id} has no pending worker role.`);
    requireWorkRole(task, owner, target, role);
    const candidate = role === "fix" || role === "review"
      ? await captureTaskCompletionCandidate(subjectOptions) : undefined;
    const handoff = role === "fix" && candidate
      ? await resolveLatestHandoff(root, task, candidate.subject) : undefined;
    const level = resolveLevel(task, options.level);
    const claimed = task.state === "todo";
    const reviewing = role === "review" && task.state === "doing";
    const raw = (await snapshot.readBytes(root, taskPath)).toString("utf8");
    const plannedTask = claimed ? renderTaskMarkdown({ ...task, state: "doing", owner })
      : reviewing ? renderTaskMarkdown({ ...task, state: "review" }) : raw;
    const { context, entries, estimatedUnits, outputs, digest } = await workerContextInputs(root, task, level, {
      budget, taskDirectory, docsDirectory: config.docsDirectory, taskFile, plannedTask,
      ...(role === "review" ? { reviewPaths: candidate?.changedFiles } : {}),
    });
    validateWorkerInputs(task, context, role === "review" ? candidate?.changedFiles : undefined, handoff);
    const history = await readTaskBaselineHistory(root, taskId, snapshot);
    const configHash = snapshot.configExists
      ? createHash("sha256").update(await snapshot.readBytes(root, join(root, ".agentic/config.json"))).digest("hex")
      : null;
    const view = {
      protocol: WORK_PREVIEW_PROTOCOL, taskId, role, owner, target, level,
      ...(resourceId ? { resourceId } : {}), ...(budget === undefined ? {} : { budget }),
      entries, estimatedUnits, outputs, files: context.files, diagnostics: context.diagnostics ?? [],
    } as const;
    // A new claim creates a baseline and rewrites the card. Keep those
    // predecessor inputs separate from material that cannot change.
    const material = hashText(JSON.stringify([view, agent, configHash, await worktreeLocationId(root),
      await snapshot.verificationCheckout(), taskFile, plannedTask, digest, handoff, candidate?.subject, candidate?.changedFiles]));
    const inputId = hashText(JSON.stringify([material, raw, history]));
    const preview: WorkPreview = { ...view, inputId };
    return { preview, material, raw, plannedTask, claimed, reviewing, history, context, taskFile, handoff };
  });
}

export async function previewWork(options: WorkPreviewOptions): Promise<WorkPreview> {
  const fields = ["rootDirectory", "taskId", "owner", "target", "role", "level", "resourceId", "budget"];
  if (!options || Object.keys(options).some(field => !fields.includes(field))) throw new Error("Unsupported worker preview option.");
  return (await projectWorkerInputs(options)).preview;
}

function requireFit(view: WorkPreview): void {
  if (view.diagnostics.length) {
    const required = view.entries.filter(entry => entry.tier === "required")
      .map(entry => `${entry.path} (${entry.units})`);
    throw new Error(`${view.diagnostics[0].message} Required inputs: ${required.join(", ")}`);
  }
}

function staleInputs(): never {
  throw new Error("Worker inputs changed. Repeat work preview with the current task, owner and budget.");
}

async function recheckWorkerInputs(options: WorkOptions, plan: Projection, claimedBaseline?: string, activating = false): Promise<void> {
  const now = await projectWorkerInputs(claimedBaseline ? { ...options, role: plan.preview.role } : options);
  requireFit(now.preview);
  if (activating && plan.reviewing) {
    if (now.reviewing || now.raw !== plan.plannedTask || now.material !== plan.material
      || JSON.stringify(now.history) !== JSON.stringify(plan.history)) staleInputs();
    return;
  }
  if (!claimedBaseline) {
    if (now.preview.inputId !== plan.preview.inputId) staleInputs();
    return;
  }
  const latest = now.history.at(-1);
  if (!plan.claimed || now.claimed || now.raw !== plan.plannedTask || now.material !== plan.material
    || !latest || latest.baselineId !== claimedBaseline || latest.phase !== "claim"
    || latest.owner !== options.owner || latest.taskFile !== plan.taskFile
    || JSON.stringify(now.history.slice(0, -1)) !== JSON.stringify(plan.history)) staleInputs();
}

export function renderWorkPreview(view: WorkPreview): string {
  return [
    `Task: ${view.taskId} (${view.role}, level ${view.level})`,
    `Input: ${view.inputId}`,
    `Estimated units: ${view.estimatedUnits}${view.budget === undefined ? "" : " / " + view.budget}`,
    ...view.entries.map(entry => `- ${entry.path} [${entry.units} units, ${entry.source}, ${entry.reason}]`),
    ...view.outputs.map(path => `- ${path} [write-only output]`),
    ...view.diagnostics.map(issue => issue.message),
  ].join("\n");
}

export async function startWork(options: WorkOptions): Promise<WorkResult> {
  const plan = options.budget !== undefined || options.expectInput !== undefined
    ? await projectWorkerInputs(options) : undefined;
  if (plan) {
    requireFit(plan.preview);
    if (options.expectInput !== undefined && options.expectInput !== plan.preview.inputId) staleInputs();
  }
  return withLifecycleAdmission(options.rootDirectory, () => startAdmittedWork(options, plan));
}

async function startAdmittedWork(options: WorkOptions, plan?: Projection): Promise<WorkResult> {
  const config = await readAgenticConfigFile(options.rootDirectory);
  const taskFile = await findTaskFile(options.rootDirectory, options.taskId, config.taskDirectory);
  const { task } = await loadTaskFile(taskFile);
  const role = options.role ?? await resolveWorkRole(options.rootDirectory, task);
  const selectedResource = options.resourceId !== undefined
    ? config.resources?.workers.find((worker) => worker.id === options.resourceId)
    : undefined;
  const needsBudgetLock = role === "review" || role === "fix" || selectedResource?.costClass === "scarce-frontier";
  const branchPlan = role === "implement" || role === "fix" ? await directBranchAdmission(options.rootDirectory, task.id) : undefined;
  const issue = () => withCommonTaskLock(options.rootDirectory, task.id, "worker issuance",
    () => issueCoordinatedWork(options, needsBudgetLock, branchPlan, plan));
  if (!needsBudgetLock) return issue();
  return withTaskReviewBudgetLock(
    options.rootDirectory,
    task.id,
    issue,
  );
}

async function issueCoordinatedWork(options: WorkOptions, budgetHeld: boolean, branchPlan?: BranchPlan, plan?: Projection): Promise<WorkResult> {
  const config = await readAgenticConfigFile(options.rootDirectory);
  const selectedResource = options.resourceId !== undefined
    ? config.resources?.workers.find((worker) => worker.id === options.resourceId)
    : undefined;
  if (options.resourceId !== undefined && !selectedResource) {
    throw new Error(`Unknown worker resource: ${options.resourceId}. Configure a validated resource before issuing work.`);
  }
  const agent = await requireAgent(options.rootDirectory, options.owner);
  requireTaskActor(agent.id);
  const taskFile = await findTaskFile(options.rootDirectory, options.taskId, config.taskDirectory);
  let { task } = await loadTaskFile(taskFile);
  if (task.dependsOn.length > 0) {
    const admission = await evaluateTaskDependencyAdmission({
      rootDirectory: options.rootDirectory,
      taskDirectory: config.taskDirectory,
      task,
    });
    const blockers = conditionalDependencyBlockers(admission);
    if (blockers.length > 0) {
      throw new Error(`Task ${task.id} cannot be admitted: ${blockers.join("; ")}`);
    }
  }
  const role = options.role ?? await resolveWorkRole(options.rootDirectory, task);
  if (!role) {
    throw new Error(`Task ${task.id} has no pending worker role; run apk task gate ${task.id} or apk done ${task.id} --owner ${options.owner}.`);
  }
  if (!budgetHeld && (role === "review" || selectedResource?.costClass === "scarce-frontier")) {
    throw new Error("Worker role or cost changed during admission. Retry with the current configuration.");
  }
  requireWorkRole(task, options.owner, options.target, role);
  if (role === "implement" || role === "fix") {
    recheckBranchPlan(branchPlan, await directBranchAdmission(options.rootDirectory, task.id), options);
  }
  // The registry validates protocol support. Role aliases and availability
  // belong to execution routing, not the explicit resource identity binding.
  const claimed = task.state === "todo";
  if (plan && (plan.claimed !== claimed || plan.preview.role !== role)) staleInputs();
  const projected = claimed ? { ...task, state: "doing" as const, owner: options.owner } : task;
  const promptInput = buildTaskPromptInput(
    options.target,
    projected,
    resolveLevel(task, options.level),
    {
      docsDirectory: config.docsDirectory,
      taskDirectory: config.taskDirectory,
      taskFile: relative(options.rootDirectory, taskFile).replace(/\\/g, "/"),
    },
  );
  if (plan) promptInput.context = plan.context;
  const continuing = await hasActiveContinuation(options.rootDirectory, task.id);
  const continuedGate = continuing ? await evaluateTaskCompletionGate({
    rootDirectory: options.rootDirectory, taskDirectory: config.taskDirectory, taskId: task.id,
  }) : undefined;
  if (continuing && (!budgetHeld || (role !== "fix" && role !== "review")
    || continuedGate?.[continuation]?.phase !== role || selectedResource?.costClass === "scarce-frontier")) {
    throw new Error("Review continuation has no available reservation for this role or resource.");
  }
  if (continuing) {
    if (role === "fix" && options.owner !== task.owner) {
      throw new Error("The review continuation fix requires the original active owner.");
    }
    if (role === "review" && ((await readTaskBaselineHistory(options.rootDirectory, task.id)).some(c => c.owner === options.owner)
      || (await readTaskEvidence(options.rootDirectory, task.id)).some(r => r.agent === options.owner
        && (r.workerRole === "implement" || r.workerRole === "fix")))) {
      throw new Error("A prior implementer cannot review the repair continuation.");
    }
  }
  const runId = continuing ? workRunId().replace("work-", "work-cont-") : workRunId();
  if (selectedResource?.costClass === "scarce-frontier") {
    const budget = resolveTaskPolicy(task).requirements.reviewBudget;
    if (budget) {
      const frontierUsage = await readTaskFrontierUsage(options.rootDirectory, task.id);
      if (frontierUsage.frontierRunsUsed >= budget.maxFrontierRuns) {
        throw new Error(
          `Frontier run budget exhausted for task ${task.id}; no additional scarce-frontier run may be issued.`,
        );
      }
      if (role === "review" && frontierUsage.frontierPassesUsed >= budget.maxFrontierReviewPasses) {
        throw new Error(
          `Frontier review budget exhausted for task ${task.id}; no additional scarce-frontier review run may be issued.`,
        );
      }
    }
  }
  if (role === "review") {
    const gate = await evaluateTaskCompletionGate({
      rootDirectory: options.rootDirectory,
      taskDirectory: config.taskDirectory,
      taskId: task.id,
    });
    const budget = reviewSpending(gate);
    if (!continuing && budget && budget.passesUsed >= budget.effectiveMaxReviewPasses) {
      throw new Error(
        `Review budget exhausted for task ${task.id}; an explicit human decision is required before another review run.`,
      );
    }
    if (gate.verification.some((check) => check.result !== "pass" || check.freshness !== "current")) {
      throw new Error(`Canonical verification is not current for task ${task.id}; run pnpm exec apk task verify ${task.id} --owner ${task.owner} before issuing a review worker package.`);
    }
  }
  const draft = createWorkerPackage(projected, promptInput.context, {
    role, runId,
    ...(selectedResource ? { resourceId: selectedResource.id, resourceCostClass: selectedResource.costClass,
      resourceFamily: config.resources?.models.find((model) => model.id === selectedResource.modelId)?.family } : {}),
  });
  const initialPrompt = role === "review" ? ""
    : renderTaskPrompt({ ...promptInput, selfReport: role === "implement" || role === "fix" });
  const directory = issuedSessionDirectory(options.rootDirectory, task.id, runId);
  await resolveContainedAgenticPath(options.rootDirectory, relative(options.rootDirectory, directory).replace(/\\/g, "/"), "directory");
  if (await pathExists(directory)) throw new Error(`Worker run collision: issued run ${runId} already exists.`);
  const capture = () => captureTaskCompletionCandidate({
    rootDirectory: options.rootDirectory, taskDirectory: config.taskDirectory, taskId: task.id,
  });
  // Release preserves the baseline and may leave an unfinished package.
  // Never reacquire the claim merely to discover that package.
  if (claimed && await pathExists(join(options.rootDirectory, WORK_SESSION_DIRECTORY, task.id))) {
    await rejectDuplicateIssuance(options, role, (await capture()).subject);
  }
  let reviewPreparation: TaskReviewPreparation | undefined;
  // A reclaim appends a new claim marker. Its verification baseline is
  // still the original claim or the authoritative epoch.
  let claimMarker: string | undefined;
  let publishing = claimed;
  try {
    if (claimed) {
      task = await claimTask({
        rootDirectory: options.rootDirectory, taskDirectory: config.taskDirectory,
        taskId: options.taskId, owner: options.owner, coordinationHeld: true, expectedContract: draft.contractSnapshot,
        ...(plan ? {
          beforeReservation: () => recheckWorkerInputs(options, plan),
          onClaimRecorded: (id: string) => { claimMarker = id; },
        } : {}),
      });
    }
    const candidate = await capture();
    if (taskContractSnapshot(candidate.task) !== draft.contractSnapshot
      || candidate.task.owner !== task.owner || candidate.task.state !== task.state) {
      throw new Error("Task changed during worker issuance.");
    }
    const pin = await assessTaskContractPin(options.rootDirectory, task, candidate.baseline);
    if (pin.mismatch) throw new Error(pin.mismatch);
    await rejectDuplicateIssuance(options, role, candidate.subject);
    const handoff = role === "fix"
      ? await resolveLatestHandoff(options.rootDirectory, task, candidate.subject)
      : undefined;
    const recheckInputs = plan ? () => recheckWorkerInputs(options, plan, claimMarker) : undefined;
    if (plan && JSON.stringify(handoff) !== JSON.stringify(plan.handoff)) staleInputs();
    if (role === "review") await recheckInputs?.();
    publishing = true;
    reviewPreparation = role === "review"
      ? await prepareTaskReview({
          rootDirectory: options.rootDirectory,
          taskDirectory: config.taskDirectory,
          taskId: task.id,
          reviewer: options.owner,
          reviewRunId: runId,
          origin: "worker",
          workerRunId: runId,
          ...(options.resourceId ? { resourceId: options.resourceId } : {}),
          ...(selectedResource ? { resourceCostClass: selectedResource.costClass } : {}),
        })
      : undefined;
    if (reviewPreparation && options.afterReviewPreparation) {
      await options.afterReviewPreparation(reviewPreparation);
    }
    const prompt = reviewPreparation?.prompt ?? initialPrompt;
    const subject = reviewPreparation?.subject ?? candidate.subject;
    const workerPackage = parseWorkerPackage({
      ...draft,
      ...(handoff ? { handoff } : {}),
      provenance: { ...draft.provenance, ...provenanceForSubject(subject, options.resourceId) },
      ...(reviewPreparation ? {
        review: {
          reviewRunId: reviewPreparation.reviewRunId,
          taskId: task.id,
          reviewer: reviewPreparation.reviewer,
          baselineId: reviewPreparation.subject.baselineId,
          repository: reviewPreparation.subject.repository,
          ...(reviewPreparation.subject.headSha ? { headSha: reviewPreparation.subject.headSha } : {}),
          candidateId: reviewPreparation.subject.candidateId,
          worktreeId: reviewPreparation.subject.worktreeId,
          changedFiles: reviewPreparation.changedFiles,
        } satisfies WorkerReviewBinding,
      } : {}),
    });
    const worktreeId = await worktreeLocationId(options.rootDirectory);
    const issuedAt = new Date().toISOString();
    const persisted = await persistIssuedWorkerRun({
      recheckInputs,
      rootDirectory: options.rootDirectory,
      taskDirectory: config.taskDirectory,
      taskId: task.id,
      runId,
      owner: options.owner,
      target: options.target,
      workerPackage,
      comparisonKnown: reviewPreparation ? true : candidate.comparisonKnown,
      issuedAt,
      worktreeLocationId: worktreeId,
      ...(options.writeSession ? { writePrompt: prompt } : {}),
    });
    if (role === "review" && options.beforeReviewActivation) {
      await options.beforeReviewActivation();
    }
    if (role === "review" && task.state === "doing") {
      task = await reviewTask({
        rootDirectory: options.rootDirectory,
        taskDirectory: config.taskDirectory,
        taskId: task.id,
        owner: task.owner,
        coordinationHeld: true,
      });
    }
    const warnings = await sameWorktreeWarnings(options.rootDirectory, task.id, worktreeId);

    const recordIssuance = () => appendRunLog(options.rootDirectory, {
      event: "work",
      agent,
      task: task.id,
      runId,
      state: task.state,
      outcome: "ok",
      reason: `worker package ${persisted.packagePath}`,
    });
    if (!continuing) await recordIssuance();
    const nextRole = continuing || role === "review"
      ? undefined
      : await nextWorkerRoleAfterResult(options.rootDirectory, config.taskDirectory, task, {
        protocol: WORKER_PROTOCOL,
        taskId: task.id,
        role,
        runId,
        status: "completed",
      });
    const next = workNextCommands(task, options.target, options.owner, runId, role);
    {
      const confirmedCandidate = await capture();
      if (
        taskContractSnapshot(confirmedCandidate.task) !== draft.contractSnapshot
        || confirmedCandidate.task.owner !== task.owner || confirmedCandidate.task.state !== task.state
        || !sameCandidateSubject(confirmedCandidate.subject, subject)
        || JSON.stringify([...confirmedCandidate.changedFiles].sort()) !== JSON.stringify([...(reviewPreparation?.changedFiles ?? candidate.changedFiles)].sort())
      ) {
        throw new Error(`Worker candidate changed during issuance for task ${task.id}; the issued run remains inactive.`);
      }
    }
    if (continuedGate) {
      const current = await evaluateTaskCompletionGate({
        rootDirectory: options.rootDirectory, taskDirectory: config.taskDirectory, taskId: task.id,
      });
      if (current[continuation]?.digest !== continuedGate[continuation]?.digest
        || !sameCandidateSubject(current.subject, subject)) throw new Error("Stale review continuation.");
      // An audit without a reservation is evidence of lost history. Publish
      // the reservation first, then its audit, both before activation.
      await reserveContinuation(options.rootDirectory, current, role, options.owner, runId, persisted.packageHash);
      await recordIssuance();
    }
    const activate = () => activateIssuedWorkerRun({
      recheckInputs: plan ? () => recheckWorkerInputs(
        continuedGate ? { ...options, role: plan.preview.role } : options, plan, claimMarker, true,
      ) : undefined,
      rootDirectory: options.rootDirectory,
      taskDirectory: config.taskDirectory,
      taskId: task.id,
      runId,
      packageHash: persisted.packageHash,
    });
    const activationPath = role === "review"
      ? await withWorkerReviewLifecycleLock(options.rootDirectory, task.id, runId, activate)
      : await activate();

    return {
      task,
      runId,
      workerPackage,
      ...(plan ? { preview: plan.preview } : {}),
      prompt,
      claimed,
      ...(persisted.promptPath ? { sessionPath: persisted.promptPath } : {}),
      packagePath: persisted.packagePath,
      metadataPath: persisted.metadataPath,
      activationPath,
      ...(nextRole === undefined ? {} : { nextRole }),
      next,
      warnings,
    };
  } catch (error: unknown) {
    if (reviewPreparation) {
      try {
        await cleanupPreparedWorkerReview({
          rootDirectory: options.rootDirectory,
          preparation: reviewPreparation,
        });
      } catch {
        // Preserve the original issuance failure; cleanup remains fail-closed.
      }
    }
    if (!publishing) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    if (continuing) {
      throw new Error(`${reason} Inspect apk task continuation ${task.id} and provenance for ${runId}. Never replace a reserved run.`, { cause: error });
    }
    throw new Error(`${reason} Inspect task provenance for ${runId}. If inactive, correct the cause and retry apk work with the same owner, target, resource, level and --role ${role}. An existing claim is retained.`, { cause: error });
  }
}

export async function recordWorkerResult(options: {
  rootDirectory: string;
  taskDirectory: string;
  owner: string;
  result: string | WorkerResult;
}): Promise<WorkerRunResult> {
  return withLifecycleAdmission(options.rootDirectory, () => {
    const result = parseWorkerResult(options.result);
    const record = () => recordWorkerResultAdmitted(options, result);
    // Review results already take budget then common task coordination.
    // Other reports need the same task ordering from capture through append.
    return result.role === "review" ? record()
      : withCommonTaskLock(options.rootDirectory, result.taskId, "worker result", record);
  });
}

/**
 * Keep the author's claims beside the issued package, bound to the evidence
 * they accompany. The evidence journal, which older readers parse strictly,
 * stays unchanged. The result is already recorded here, so a storage problem
 * is reported and never turns an accepted result into an error.
 */
async function saveSelfReport(rootDirectory: string, result: WorkerResult, evidence: TaskEvidenceRecord): Promise<string | null> {
  const path = `${WORK_SESSION_DIRECTORY}/${result.taskId}/${result.runId}/self-report.json`;
  try {
    await writeFile(await resolveContainedAgenticPath(rootDirectory, path, "file"), `${JSON.stringify({
      ...result.selfReport, taskId: result.taskId, runId: result.runId, role: result.role, agent: evidence.agent,
      evidenceId: evidence.id, subject: evidence.subject, verified: false,
    }, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    return path;
  } catch {
    return null;
  }
}

async function recordWorkerResultAdmitted(
  options: Parameters<typeof recordWorkerResult>[0], result: WorkerResult,
): Promise<WorkerRunResult> {
  const agent = await requireAgent(options.rootDirectory, options.owner);
  const taskFile = await findTaskFile(options.rootDirectory, result.taskId, options.taskDirectory);
  const { task } = await loadTaskFile(taskFile);
  if (task.state !== "doing" && task.state !== "review") {
    throw new Error(`Task ${task.id} is ${task.state}; expected doing or review for a worker result.`);
  }
  const issued = await readIssuedWorkerRun(options.rootDirectory, task.id, result.runId);
  if (issued.metadata.owner !== options.owner) {
    throw new Error(`Issued worker run ${result.runId} belongs to ${issued.metadata.owner}, not ${options.owner}.`);
  }
  if (issued.metadata.taskId !== result.taskId || issued.workerPackage.task.id !== result.taskId) {
    throw new Error(`Worker result taskId ${result.taskId} does not match issued run ${result.runId}.`);
  }
  if (issued.workerPackage.provenance.runId !== result.runId) {
    throw new Error(`Worker result runId ${result.runId} does not match the issued package.`);
  }
  if (issued.workerPackage.role !== result.role || issued.metadata.role !== result.role) {
    throw new Error(`Worker result role ${result.role} does not match issued role ${issued.workerPackage.role}.`);
  }
  const findings = workerFindings(result);
  const resultCandidate = result.role === "review"
    ? undefined
    : await captureTaskCompletionCandidate({
      rootDirectory: options.rootDirectory,
      taskDirectory: options.taskDirectory,
      taskId: task.id,
    });
  let evidence: TaskEvidenceRecord;
  if (result.role === "review") {
    const binding = issued.workerPackage.review;
    if (!binding) {
      throw new Error(`Issued review run ${result.runId} has no canonical prepared review binding.`);
    }
    if (binding.reviewRunId !== result.runId || binding.taskId !== task.id || binding.reviewer !== options.owner) {
      throw new Error(`Issued review run ${result.runId} has a mismatched canonical review binding.`);
    }
    if (!suppliedProvenanceMatches(result.provenance, {
      ...(issued.workerPackage.provenance.resourceId ? { resourceId: issued.workerPackage.provenance.resourceId } : {}),
      repository: binding.repository,
      ...(binding.headSha ? { headSha: binding.headSha } : {}),
      baselineId: binding.baselineId,
      candidateId: binding.candidateId,
      worktreeId: binding.worktreeId,
    })) {
      throw new Error(`Worker review result provenance does not match the issued review subject.`);
    }
    const resourceId = issued.workerPackage.provenance.resourceId;
    // The worker package is the issuance-time source of truth. A missing class
    // stays unknown so gate accounting fails closed instead of reclassifying
    // historical spend from the current registry.
    const resourceCostClass = issued.workerPackage.provenance.resourceCostClass;
    const review = await recordTaskReview({
      rootDirectory: options.rootDirectory,
      taskDirectory: options.taskDirectory,
      taskId: task.id,
      reviewer: options.owner,
      reviewRunId: binding.reviewRunId,
      outcome: (result.status === "completed" ? "pass" : result.status === "changes_requested" ? "changes_requested" : "fail") as TaskReviewOutcome,
      ...(result.typedFindings ? { typedFindings: result.typedFindings, reason: result.reason } : { findings }),
      ...(result.execution ? { execution: result.execution } : {}),
      expectedSubject: {
        taskId: binding.taskId,
        repository: binding.repository,
        ...(binding.headSha ? { headSha: binding.headSha } : {}),
        baselineId: binding.baselineId,
        candidateId: binding.candidateId,
        worktreeId: binding.worktreeId,
      },
      expectedChangedFiles: binding.changedFiles,
      workerProtocol: result.protocol,
      workerRole: result.role,
      workerStatus: result.status,
      resourceId,
      resourceCostClass,
    });
    evidence = review.evidence;
  } else {
    if (!resultCandidate) {
      throw new Error(`Worker result ${result.runId} has no captured output candidate.`);
    }
    await requireRepairOutput(options.rootDirectory, options.taskDirectory, task, result.runId,
      resultCandidate.subject, result.commitIds, result.status === "completed");
    const outputProvenance = provenanceForSubject(resultCandidate.subject, issued.workerPackage.provenance.resourceId);
    if (!suppliedProvenanceMatches(result.provenance, outputProvenance)) {
      throw new Error(`Worker result provenance does not match the captured output candidate.`);
    }
    evidence = await appendTaskEvidence(options.rootDirectory, {
      taskId: task.id,
      runId: result.runId,
      agent: agent.id,
      gateEligible: false,
      type: "report",
      result: evidenceResult(result.status),
      subject: {
        taskId: task.id,
        repository: resultCandidate.subject.repository,
        ...(resultCandidate.subject.headSha ? { headSha: resultCandidate.subject.headSha } : {}),
        baselineId: resultCandidate.subject.baselineId,
        candidateId: resultCandidate.subject.candidateId,
        worktreeId: resultCandidate.subject.worktreeId,
      },
      ...(findings.length > 0 ? { findings } : {}),
      ...(result.execution ? {
        execution: result.execution,
        ...(issued.workerPackage.provenance.resourceId ? { resourceId: issued.workerPackage.provenance.resourceId } : {}),
      } : {}),
      ...(summarizeWorkerEvidence(result) ? { evidence: summarizeWorkerEvidence(result) } : {}),
      ...(result.commitIds ? { workerCommitIds: result.commitIds } : {}),
      ...(result.diffId ? { workerDiffId: result.diffId } : {}),
      ...(result.evidence ? { workerEvidence: result.evidence.map((reference) => reference.id) } : {}),
      workerProtocol: result.protocol,
      workerRole: result.role,
      workerStatus: result.status,
      summary: result.reason ?? `Worker ${result.role} ${result.status}.`,
    }, {
      conflictsWith: (record) => record.runId === result.runId && (
        record.workerProtocol === WORKER_PROTOCOL || record.type === "review"
      ),
      conflictMessage: `Worker result already recorded for run ${result.runId}.`,
    });
    await appendRunLog(options.rootDirectory, {
      event: "work",
      agent,
      task: task.id,
      runId: result.runId,
      state: task.state,
      outcome: result.status === "completed" ? "ok" : "error",
      reason: result.runId.startsWith("work-cont-") ? continuationResultAudit(evidence)
        : `worker ${result.role} ${result.status}${result.reason ? `: ${result.reason}` : ""}`,
    });
  }

  const selfReportPath = result.selfReport ? await saveSelfReport(options.rootDirectory, result, evidence) : undefined;
  const nextRole = await nextWorkerRoleAfterResult(options.rootDirectory, options.taskDirectory, task, result);
  const nextAction = workerNextAction(task, issued.metadata.target, options.owner, result, nextRole);
  return {
    task,
    result,
    evidence,
    ...(selfReportPath === undefined ? {} : { selfReportPath }),
    ...(nextRole ? { nextRole } : {}),
    nextAction,
  };
}

function renderSelfReport({ result: { selfReport }, selfReportPath }: WorkerRunResult): string[] {
  if (!selfReport) return [];
  return [
    "Self-report (author claims, not verified, no review credit):",
    ...SELF_REPORT_LISTS.flatMap((key) => selfReport[key] ? [`  ${key}:`, ...selfReport[key].map((item) => `    - ${item}`)] : []),
    selfReportPath ? `  Saved: ${selfReportPath}` : "  Not saved. The worker result above is recorded; do not submit it again.",
  ];
}

export function renderWorkerRunResult(result: WorkerRunResult): string {
  return [
    `Task: ${result.task.id}`,
    `Run: ${result.result.runId}`,
    `Worker role: ${result.result.role}`,
    `Outcome: ${result.result.status}`,
    `Evidence: ${result.evidence.id}`,
    ...(result.result.reason ? [`Reason: ${result.result.reason}`] : []),
    ...(result.result.reviewFindings && result.result.reviewFindings.length > 0
      ? ["Review findings:", ...result.result.reviewFindings.map((finding) => `  - ${finding}`)]
      : []),
    ...(result.result.typedFindings ? renderReviewFindings(result.result.typedFindings) : []),
    ...(result.result.execution ? [renderWorkerExecution(result.result.execution, result.evidence.resourceId)] : []),
    ...renderSelfReport(result),
    `Next role: ${result.nextRole ?? "gate/done"}`,
    `Next action: ${result.nextAction}`,
    "",
  ].join("\n");
}

export function renderWorkResult(result: WorkResult): string {
  const nextRole = result.nextRole
    ?? (result.workerPackage.role === "review" ? "pending review result" : "gate/done");
  return [
    `Task: ${result.task.id}`,
    `State: ${result.task.state}`,
    `Owner: ${result.task.owner}`,
    `Run: ${result.runId}`,
    `Worker role: ${result.workerPackage.role}`,
    `Package: ${result.packagePath}`,
    `Metadata: ${result.metadataPath}`,
    `Activation: ${result.activationPath}`,
    `Next role: ${nextRole}`,
    `Claimed: ${result.claimed ? "yes" : "no"}`,
    ...(result.preview ? [renderWorkPreview(result.preview)] : []),
    ...(result.sessionPath ? [`Session: ${result.sessionPath}`] : []),
    "",
    result.prompt,
    ...(result.warnings.length > 0 ? ["Warnings:", ...result.warnings.map((warning) => `- ${warning}`), ""] : []),
    "Next commands:",
    ...result.next.map((command) => `- ${command}`),
    "",
  ].join("\n");
}
