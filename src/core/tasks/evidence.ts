import { createHash } from "node:crypto";
import { MAX_TASK_ATTRIBUTION_COMMITS, MAX_TASK_ATTRIBUTION_FILES } from "./attribution.js";
import type { TaskDiagnosticSnapshot } from "./diagnostics.js";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

import { resolveContainedAgenticPath } from "../config/paths.js";
import { withLifecycleAdmission, withLifecyclePublication } from "../repository/lifecycle-publication.js";
import { assertLifecycleInputVersions, assertLifecycleSourceInventory, listLifecycleSources, readMergedLifecycleJsonl, type LifecycleSourceDiscovery } from "../repository/lifecycle-sources.js";
import { withLocalMutationLock } from "./lock.js";
import type { ResourceCostClass } from "../resources/index.js";
import { TASK_APK_OPERATIONS, type TaskApkOperation } from "./apk-verification.js";
import { TASK_OUTCOMES, type TaskOutcome } from "./outcomes.js";

export const TASK_EVIDENCE_PATH = ".agentic/evidence.jsonl";
export const TASK_EVIDENCE_LOCK_PATH = ".agentic/evidence.append.lock";
export const TASK_EVIDENCE_REFERENCE_MAX_LENGTH = 240;
export const TASK_EVIDENCE_COMMAND_MAX_LENGTH = 240;
export const TASK_EVIDENCE_SUMMARY_MAX_LENGTH = 1000;

export const REVIEW_FINDINGS_PROTOCOL = "apk-review-findings-v1" as const;
export const REVIEW_FINDING_SEVERITIES = ["blocking", "advisory"] as const;
export const REVIEW_FINDING_SCOPES = ["in-scope", "pre-existing", "out-of-scope"] as const;
const REVIEW_FINDINGS_LIMIT = 32;
const REVIEW_FINDING_TEXT_LIMIT = 320;

export interface ReviewFinding {
  /** Chosen by the reviewer. The same defect keeps its key across candidates. */
  key: string;
  severity: (typeof REVIEW_FINDING_SEVERITIES)[number];
  scope: (typeof REVIEW_FINDING_SCOPES)[number];
  claim: string;
  location?: string;
  evidence?: string;
  detector?: string;
  /** Earlier review run of this task that recorded the same key. A link, never a verdict. */
  repeats?: string;
}

export interface ReviewFindings {
  protocol: typeof REVIEW_FINDINGS_PROTOCOL;
  items: ReviewFinding[];
}

export function renderReviewFindings(findings: ReviewFindings, indent = ""): string[] {
  return ["Typed findings:", ...findings.items.map((item) => [
    `  - [${item.key}] ${item.severity} ${item.scope}: ${item.claim}`,
    ...(item.location ? [`location=${item.location}`] : []),
    ...(item.evidence ? [`evidence=${item.evidence}`] : []),
    ...(item.detector ? [`detector=${item.detector}`] : []),
    ...(item.repeats ? [`repeats=${item.repeats}`] : []),
  ].join("; "))].map((line) => indent + line);
}

/** Throws on anything it cannot represent exactly. Nothing is shortened or dropped. */
export function parseReviewFindings(value: unknown, label = "typedFindings"): ReviewFindings {
  const fail = (reason: string): never => { throw new Error(`${label} ${reason}`); };
  const fields = (raw: unknown, allowed: readonly string[], at: string): Record<string, unknown> => {
    if (!isRecord(raw)) return fail(`${at}must be an object.`);
    const extra = Object.keys(raw).filter((key) => !allowed.includes(key));
    return extra.length > 0 ? fail(`${at}supports only: ${allowed.join(", ")}.`) : raw;
  };
  const root = fields(value, ["protocol", "items"], "");
  if (root.protocol !== REVIEW_FINDINGS_PROTOCOL) fail(`protocol must be ${REVIEW_FINDINGS_PROTOCOL}.`);
  const list: unknown[] = Array.isArray(root.items) ? root.items : fail("items must be an array.");
  if (list.length === 0 || list.length > REVIEW_FINDINGS_LIMIT) fail(`must contain 1 to ${REVIEW_FINDINGS_LIMIT} items.`);
  const items = list.map((entry, index): ReviewFinding => {
    const at = `items[${index}] `;
    const raw = fields(entry, ["key", "severity", "scope", "claim", "location", "evidence", "detector", "repeats"], at);
    const line = (name: string): string => {
      const item = raw[name];
      if (typeof item !== "string" || !item.trim() || item.length > REVIEW_FINDING_TEXT_LIMIT
        || /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(item)) {
        return fail(`${at}${name} must be one nonblank line of at most ${REVIEW_FINDING_TEXT_LIMIT} characters without control characters.`);
      }
      return item.replace(/\s+/g, " ").trim();
    };
    const choice = <T extends string>(name: string, allowed: readonly T[]): T => (
      allowed.find((option) => option === raw[name]) ?? fail(`${at}${name} must be one of: ${allowed.join(", ")}.`)
    );
    const identifier = (name: string, limit: number): string => {
      const item = raw[name];
      return typeof item === "string" && item.length <= limit && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item)
        ? item : fail(`${at}${name} must be a compact identifier of at most ${limit} characters.`);
    };
    const finding: ReviewFinding = {
      key: identifier("key", 64),
      severity: choice("severity", REVIEW_FINDING_SEVERITIES),
      scope: choice("scope", REVIEW_FINDING_SCOPES),
      claim: line("claim"),
      ...(raw.location === undefined ? {} : { location: line("location") }),
      ...(raw.evidence === undefined ? {} : { evidence: line("evidence") }),
      ...(raw.detector === undefined ? {} : { detector: line("detector") }),
      ...(raw.repeats === undefined ? {} : { repeats: identifier("repeats", 120) }),
    };
    // A blocker is an instruction to the fixer, whose scope is this task.
    if (finding.severity === "blocking" && finding.scope !== "in-scope") {
      fail(`${at}is ${finding.scope} and cannot block this task; record it as advisory.`);
    }
    // Readers of v1 see only the string form, so it has to fit unshortened.
    if (reviewFindingText(finding).length > REVIEW_FINDING_TEXT_LIMIT) {
      fail(`${at}key, claim and location must fit ${REVIEW_FINDING_TEXT_LIMIT} characters together; move detail to evidence.`);
    }
    return finding;
  });
  if (new Set(items.map((item) => item.key)).size !== items.length) fail("must not repeat a key.");
  return { protocol: REVIEW_FINDINGS_PROTOCOL, items };
}

/** The single-line form stored in `findings`, which handoffs and older readers use. */
export function reviewFindingText(finding: ReviewFinding): string {
  return `${finding.severity === "advisory" ? "advisory: " : ""}[${finding.key}] ${finding.claim}${finding.location ? ` (${finding.location})` : ""}`;
}

/**
 * A pass lists advisory notes. Any other verdict lists only blockers, because
 * every string recorded there becomes work for the fixer.
 */
export function reviewFindingStrings(findings: ReviewFindings, result: string): string[] {
  const severity = result === "pass" ? "advisory" : "blocking";
  return findings.items.filter((item) => item.severity === severity).map(reviewFindingText);
}

/** One rule for every path that accepts or reads a verdict. */
export function assertReviewFindingsVerdict(findings: ReviewFindings, result: string, label = "typedFindings"): void {
  const blocking = findings.items.some((item) => item.severity === "blocking");
  if (result === "pass" && blocking) {
    throw new Error(`${label} contains a blocking finding, which a passing review cannot carry. Submit changes_requested.`);
  }
  if (result === "changes_requested" && !blocking) {
    throw new Error(`${label} needs at least one blocking finding to request changes.`);
  }
}

export const WORKER_EXECUTION_PROTOCOL = "apk-worker-execution-v1" as const;
export const WORKER_FAILURES = ["timeout", "quota", "lost-reply", "unavailable", "other"] as const;
const WORKER_USAGE_FIELDS = ["inputTokens", "outputTokens", "durationMs", "costUsd"] as const;

/**
 * What the caller observed about the run. APK did not measure any of it.
 * An absent field is unknown and is never read as zero.
 */
export interface WorkerExecution {
  protocol: typeof WORKER_EXECUTION_PROTOCOL;
  /** The run broke before it produced a verdict or an output. */
  failure?: (typeof WORKER_FAILURES)[number];
  /** Whether the provider call began. Separate from the APK activation, which always counts. */
  providerCall?: "started" | "not-started";
  observed?: { provider?: string; model?: string };
  usage?: Partial<Record<(typeof WORKER_USAGE_FIELDS)[number], number>>;
}

export function parseWorkerExecution(value: unknown, status: string | undefined, label = "execution"): WorkerExecution {
  const fail = (reason: string): never => { throw new Error(`${label} ${reason}`); };
  const fields = (raw: unknown, allowed: readonly string[], at: string): Record<string, unknown> => {
    if (!isRecord(raw) || Object.keys(raw).some((key) => !allowed.includes(key))) {
      return fail(`${at}must be an object with only: ${allowed.join(", ")}.`);
    }
    return raw;
  };
  const raw = fields(value, ["protocol", "failure", "providerCall", "observed", "usage"], "");
  if (raw.protocol !== WORKER_EXECUTION_PROTOCOL) fail(`protocol must be ${WORKER_EXECUTION_PROTOCOL}.`);
  const execution: WorkerExecution = { protocol: WORKER_EXECUTION_PROTOCOL };
  if (raw.failure !== undefined) {
    execution.failure = WORKER_FAILURES.find((kind) => kind === raw.failure)
      ?? fail(`failure must be one of: ${WORKER_FAILURES.join(", ")}.`);
    if (status !== "failed") fail("failure requires status failed. Submit a real verdict without it.");
  }
  if (raw.providerCall !== undefined) {
    execution.providerCall = raw.providerCall === "started" || raw.providerCall === "not-started"
      ? raw.providerCall : fail("providerCall must be started or not-started. Omit it when unknown.");
  }
  if (raw.observed !== undefined) {
    const observed = fields(raw.observed, ["provider", "model"], "observed ");
    execution.observed = {};
    for (const key of ["provider", "model"] as const) {
      const item = observed[key];
      if (item === undefined) continue;
      if (typeof item !== "string" || !item.trim() || item.length > 120 || /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(item)) {
        fail(`observed.${key} must be one nonblank line of at most 120 characters.`);
      } else execution.observed[key] = item;
    }
  }
  if (raw.usage !== undefined) {
    const usage = fields(raw.usage, WORKER_USAGE_FIELDS, "usage ");
    execution.usage = {};
    for (const key of WORKER_USAGE_FIELDS) {
      const item = usage[key];
      if (item === undefined) continue;
      if (typeof item !== "number" || !Number.isFinite(item) || item < 0 || item > Number.MAX_SAFE_INTEGER
        || (key !== "costUsd" && !Number.isInteger(item))) {
        fail(`usage.${key} must be a nonnegative ${key === "costUsd" ? "number" : "integer"}. Omit it when unknown.`);
      } else execution.usage[key] = item;
    }
  }
  return execution;
}

/** A review that broke down. It holds no verdict, but its budget use stands. */
export function isTechnicalReviewFailure(record: Pick<TaskEvidenceRecord, "type" | "execution">): boolean {
  return record.type === "review" && record.execution?.failure !== undefined;
}

export function renderWorkerExecution(execution: WorkerExecution | undefined, requested: string | undefined): string {
  const { failure, providerCall, observed, usage } = execution ?? {};
  return [
    `Resources: requested=${requested ?? "unspecified"}`,
    `provider=${observed?.provider ? JSON.stringify(observed.provider) : "unknown"}`,
    `model=${observed?.model ? JSON.stringify(observed.model) : "unknown"}`,
    `provider-call=${providerCall ?? "unknown"}`,
    ...WORKER_USAGE_FIELDS.map((key) => `${key}=${usage?.[key] ?? "unknown"}`),
    ...(failure ? [`technical-failure=${failure}`] : []),
  ].join("; ") + " (reported by the caller)";
}

export const TASK_EVIDENCE_TYPES = [
  "automated-test",
  "ci",
  "live",
  "manual",
  "benchmark",
  "dogfood",
  "report",
  "review",
  "human-decision",
  "review-continuation",
  "outcome",
  "completion",
] as const;
export type TaskEvidenceType = (typeof TASK_EVIDENCE_TYPES)[number];

export const TASK_HUMAN_DECISIONS = [
  "accept-current",
  "accept-attribution",
  "grant-review-passes",
  "changes-required",
] as const;
export type TaskHumanDecisionKind = (typeof TASK_HUMAN_DECISIONS)[number];

const TASK_RESOURCE_COST_CLASSES = ["local-free", "cheap", "standard", "scarce-frontier"] as const;

/** Every human/operator decision is an explicit out-of-band operator assertion. */
export const TASK_DECISION_TRUST_MODEL = "operator-asserted" as const;

/** Structured blocker condition id resolved by a human accept-current decision. */
export const TASK_REVIEW_EXHAUSTION_BLOCKER = "review-budget-exhausted" as const;

/** Structured blocker condition resolved only by explicit attribution approval. */
export const TASK_ATTRIBUTION_BLOCKER = "scope-attribution" as const;

export const TASK_EVIDENCE_RESULTS = [
  "pass",
  "changes_requested",
  "fail",
  "pending",
  "unavailable",
  "not-run",
] as const;
export type TaskEvidenceResult = (typeof TASK_EVIDENCE_RESULTS)[number];

export const TASK_EVIDENCE_REPOSITORIES = ["git", "none"] as const;
export type TaskEvidenceRepository = (typeof TASK_EVIDENCE_REPOSITORIES)[number];

export interface TaskEvidenceCandidateSubject {
  taskId: string;
  repository: TaskEvidenceRepository;
  headSha?: string;
  baselineId: string;
  candidateId: string;
  worktreeId: string;
  /** Files excluded from candidate identity by proven other-task attribution at capture time (0362 exclusion replay). */
  excludedFiles?: string[];
  /** SHAs of the proven other-task commits whose files were excluded at capture time (0362 exclusion replay). */
  excludedCommitShas?: string[];
}

export interface TaskEvidenceSubject extends TaskEvidenceCandidateSubject {
  runId: string;
}

export interface TaskEvidenceMetrics {
  actionCount?: number;
  toolCallCount?: number;
  contextUnits?: number;
  durationMs?: number;
  latencyMs?: number;
}

/** Review/frontier resource consumption counted at a gate evaluation (0363). */
export interface TaskCompletionTimeSnapshotReviewUsage {
  passesUsed: number;
  frontierPasses: number;
  frontierRuns: number;
}

/**
 * Policy inputs captured at completion time and pinned into the completion
 * record (0363). Historical re-proofs evaluate the completion against this
 * snapshot instead of live registry, dependency, human-decision,
 * reconciliation, or resource-usage state. An absent snapshot marks a
 * legacy/unknown completion, which fails closed.
 */
export interface TaskCompletionTimeSnapshot {
  /** Registered agent ids at completion time. */
  agentIds: string[];
  /** Declared dependency ids of the task at completion time. */
  dependencyIds: string[];
  /** Human-decision record ids present in the journal at completion time. */
  decisionIds: string[];
  /** Latest reconciliation record id at completion time; null when none existed. */
  reconciliationId: string | null;
  /** Digest of the source-local baseline trail proving the completing owner. */
  ownershipTrailDigest?: string;
  /** Review/frontier resource consumption counted at completion time. */
  reviewUsage: TaskCompletionTimeSnapshotReviewUsage;
}

export interface TaskEvidenceRecord {
  id: string;
  taskId: string;
  runId: string;
  agent: string;
  gateEligible?: boolean;
  type: TaskEvidenceType;
  result: TaskEvidenceResult;
  time: string;
  subject: TaskEvidenceSubject;
  checkId?: string;
  profile?: string;
  command?: string;
  apkOperation?: TaskApkOperation;
  resolvedApkIdentity?: string;
  artifact?: string;
  evidence?: string;
  summary?: string;
  reviewer?: string;
  implementationRunId?: string;
  workerProtocol?: string;
  workerRole?: string;
  workerStatus?: string;
  assuranceLevel?: string;
  resourceId?: string;
  /** Cost class captured when a resource-backed record was produced. */
  resourceCostClass?: ResourceCostClass;
  resourceFamily?: string;
  outcome?: TaskOutcome;
  /** Human-decision records: the bounded decision, operator actor, resolved blocker condition, and trust model. */
  decision?: string;
  actor?: string;
  resolvedBlocker?: string;
  acceptedCommits?: string[];
  reviewBudgetGrant?: number;
  trustModel?: string;
  workerCommitIds?: string[];
  workerDiffId?: string;
  workerEvidence?: string[];
  findings?: string[];
  /** Review records only. `findings` holds its exact v1 string form. */
  typedFindings?: ReviewFindings;
  /** Worker and review results only. Caller observations. */
  execution?: WorkerExecution;
  evidenceSet?: string[];
  /** Binds ordered completion exclusions and evidence IDs without changing candidate identity. */
  exclusionDigest?: string;
  /** True when the done-time gate required verification evidence, evidence categories, or independent review (0362). */
  evidenceRequiredAtDone?: boolean;
  /** Completion-time policy snapshot pinned into the completion record (0363). */
  completionTimeSnapshot?: TaskCompletionTimeSnapshot;
  continuationDigest?: string;
  reservedRunId?: string;
  reservedPackageHash?: string;
  scenario?: string;
  tool?: string;
  taskGoal?: string;
  startedAt?: string;
  endedAt?: string;
  failures?: string[];
  retries?: number;
  observations?: string[];
  issues?: string[];
  metrics?: TaskEvidenceMetrics;
}

export interface AddTaskEvidenceInput {
  id?: string;
  taskId: string;
  runId: string;
  agent: string;
  gateEligible?: boolean;
  type: TaskEvidenceType;
  result: TaskEvidenceResult;
  time?: string;
  subject: TaskEvidenceCandidateSubject;
  checkId?: string;
  profile?: string;
  command?: string;
  apkOperation?: TaskApkOperation;
  resolvedApkIdentity?: string;
  artifact?: string;
  evidence?: string;
  summary?: string;
  reviewer?: string;
  implementationRunId?: string;
  workerProtocol?: string;
  workerRole?: string;
  workerStatus?: string;
  assuranceLevel?: string;
  resourceId?: string;
  resourceCostClass?: ResourceCostClass;
  resourceFamily?: string;
  outcome?: TaskOutcome;
  decision?: TaskHumanDecisionKind;
  actor?: string;
  resolvedBlocker?: string;
  acceptedCommits?: string[];
  reviewBudgetGrant?: number;
  trustModel?: string;
  workerCommitIds?: string[];
  workerDiffId?: string;
  workerEvidence?: string[];
  findings?: string[];
  typedFindings?: ReviewFindings;
  execution?: WorkerExecution;
  evidenceSet?: string[];
  evidenceRequiredAtDone?: boolean;
  completionTimeSnapshot?: TaskCompletionTimeSnapshot;
  continuationDigest?: string;
  reservedRunId?: string;
  reservedPackageHash?: string;
  scenario?: string;
  tool?: string;
  taskGoal?: string;
  startedAt?: string;
  endedAt?: string;
  failures?: string[];
  retries?: number;
  observations?: string[];
  issues?: string[];
  metrics?: TaskEvidenceMetrics;
}

export interface TaskEvidenceUniqueness {
  conflictsWith: (record: TaskEvidenceRecord) => boolean;
  conflictMessage: string;
}

export type TaskEvidenceFreshness = "current" | "stale" | "unknown";

export interface TaskEvidenceFreshnessResult {
  freshness: TaskEvidenceFreshness;
  reason: string;
}

export class TaskEvidenceFormatError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid task evidence:\n- ${issues.join("\n- ")}`);
    this.name = "TaskEvidenceFormatError";
    this.issues = issues;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function textValue(
  value: unknown,
  label: string,
  issues: string[],
  maxLength = 160,
): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    issues.push(`${label} must be a non-empty string.`);
    return "";
  }
  if (value.includes("\n") || value.includes("\r")) {
    issues.push(`${label} must be single-line.`);
  }
  if (value.length > maxLength) {
    issues.push(`${label} must be at most ${maxLength} characters.`);
  }
  return value;
}

function optionalText(
  value: unknown,
  label: string,
  issues: string[],
  maxLength = 240,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return textValue(value, label, issues, maxLength);
}

function optionalTextList(
  value: unknown,
  label: string,
  issues: string[],
  maxItems = 32,
  maxItemLength = 320,
): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    issues.push(`${label} must be an array when provided.`);
    return undefined;
  }
  if (value.length > maxItems) {
    issues.push(`${label} must contain at most ${maxItems} items.`);
  }
  return value.map((item, index) => textValue(item, `${label}[${index}]`, issues, maxItemLength));
}

function optionalBoolean(
  value: unknown,
  label: string,
  issues: string[],
): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") {
    issues.push(`${label} must be true or false when provided.`);
    return undefined;
  }
  return value;
}

function optionalNonNegativeInteger(
  value: unknown,
  label: string,
  issues: string[],
  max = 1_000_000,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max) {
    issues.push(`${label} must be a non-negative integer at most ${max}.`);
    return undefined;
  }
  return value;
}

function optionalMetrics(
  value: unknown,
  label: string,
  issues: string[],
): TaskEvidenceMetrics | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value)) {
    issues.push(`${label} must be an object when provided.`);
    return undefined;
  }

  const allowed = new Set(["actionCount", "toolCallCount", "contextUnits", "durationMs", "latencyMs"]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      issues.push(`${label}.${key} is not a supported metric.`);
    }
  }

  return {
    actionCount: optionalNonNegativeInteger(value.actionCount, `${label}.actionCount`, issues),
    toolCallCount: optionalNonNegativeInteger(value.toolCallCount, `${label}.toolCallCount`, issues),
    contextUnits: optionalNonNegativeInteger(value.contextUnits, `${label}.contextUnits`, issues),
    durationMs: optionalNonNegativeInteger(value.durationMs, `${label}.durationMs`, issues, 86_400_000),
    latencyMs: optionalNonNegativeInteger(value.latencyMs, `${label}.latencyMs`, issues, 86_400_000),
  };
}

function requiredTextList(
  value: unknown,
  label: string,
  issues: string[],
  maxItems: number,
  maxItemLength: number,
): string[] | undefined {
  if (value === undefined) {
    issues.push(`${label} is required in the completion-time snapshot.`);
    return undefined;
  }
  if (!Array.isArray(value)) {
    issues.push(`${label} must be an array when provided.`);
    return undefined;
  }
  if (value.length > maxItems) {
    issues.push(`${label} must contain at most ${maxItems} items.`);
  }
  return value.map((item, index) => textValue(item, `${label}[${index}]`, issues, maxItemLength));
}

/**
 * Strict parse of the completion-time policy snapshot (0363). Every field is
 * required inside a present snapshot; anything malformed adds an issue so the
 * whole journal file fails closed instead of silently dropping the snapshot.
 */
function parseCompletionTimeSnapshot(
  value: unknown,
  prefix: string,
  issues: string[],
): TaskCompletionTimeSnapshot | undefined {
  if (value === undefined) {
    return undefined;
  }
  const label = `${prefix}.completionTimeSnapshot`;
  if (!isRecord(value)) {
    issues.push(`${label} must be an object when provided.`);
    return undefined;
  }
  const allowed = new Set(["agentIds", "dependencyIds", "decisionIds", "reconciliationId", "reviewUsage", "ownershipTrailDigest"]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      issues.push(`${label}.${key} is not a supported completion-time snapshot field.`);
    }
  }

  const agentIds = requiredTextList(value.agentIds, `${label}.agentIds`, issues, 4096, 120);
  const dependencyIds = requiredTextList(value.dependencyIds, `${label}.dependencyIds`, issues, 128, 120);
  const decisionIds = requiredTextList(value.decisionIds, `${label}.decisionIds`, issues, 128, 160);

  let reconciliationId: string | null | undefined;
  if (value.reconciliationId === undefined) {
    issues.push(`${label}.reconciliationId is required in the completion-time snapshot; use null when no reconciliation existed at completion time.`);
  } else if (value.reconciliationId === null) {
    reconciliationId = null;
  } else {
    reconciliationId = optionalText(value.reconciliationId, `${label}.reconciliationId`, issues, 160);
  }

  const usageLabel = `${label}.reviewUsage`;
  let reviewUsage: TaskCompletionTimeSnapshotReviewUsage | undefined;
  if (value.reviewUsage === undefined) {
    issues.push(`${usageLabel} is required in the completion-time snapshot.`);
  } else if (!isRecord(value.reviewUsage)) {
    issues.push(`${usageLabel} must be an object.`);
  } else {
    const usageFields = new Set(["passesUsed", "frontierPasses", "frontierRuns"]);
    for (const key of Object.keys(value.reviewUsage)) {
      if (!usageFields.has(key)) {
        issues.push(`${usageLabel}.${key} is not a supported review-usage field.`);
      }
    }
    for (const field of usageFields) {
      if (value.reviewUsage[field] === undefined) {
        issues.push(`${usageLabel}.${field} is required in the completion-time snapshot.`);
      }
    }
    const passesUsed = optionalNonNegativeInteger(value.reviewUsage.passesUsed, `${usageLabel}.passesUsed`, issues);
    const frontierPasses = optionalNonNegativeInteger(value.reviewUsage.frontierPasses, `${usageLabel}.frontierPasses`, issues);
    const frontierRuns = optionalNonNegativeInteger(value.reviewUsage.frontierRuns, `${usageLabel}.frontierRuns`, issues);
    if (passesUsed !== undefined && frontierPasses !== undefined && frontierRuns !== undefined) {
      reviewUsage = { passesUsed, frontierPasses, frontierRuns };
    }
  }

  if (agentIds === undefined || dependencyIds === undefined || decisionIds === undefined
    || reconciliationId === undefined || reviewUsage === undefined) {
    return undefined;
  }
  const ownershipTrailDigest = optionalText(value.ownershipTrailDigest, `${label}.ownershipTrailDigest`, issues, 64);
  if (ownershipTrailDigest !== undefined && !/^[a-f0-9]{64}$/.test(ownershipTrailDigest)) {
    issues.push(`${label}.ownershipTrailDigest must be a SHA-256 digest.`);
  }
  return { agentIds, dependencyIds, decisionIds, reconciliationId, reviewUsage,
    ...(ownershipTrailDigest ? { ownershipTrailDigest } : {}) };
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
  issues: string[],
): T {
  if ((allowed as readonly unknown[]).includes(value)) {
    return value as T;
  }
  issues.push(`${label} must be one of: ${allowed.join(", ")}.`);
  return allowed[0];
}

function validateSubject(
  value: unknown,
  label: string,
  issues: string[],
): TaskEvidenceCandidateSubject {
  if (!isRecord(value)) {
    issues.push(`${label} must be an object.`);
    return {
      taskId: "",
      repository: "none",
      baselineId: "",
      candidateId: "",
      worktreeId: "",
    };
  }

  const repository = oneOf(
    value.repository,
    TASK_EVIDENCE_REPOSITORIES,
    `${label}.repository`,
    issues,
  );
  const subject: TaskEvidenceCandidateSubject = {
    taskId: textValue(value.taskId, `${label}.taskId`, issues),
    repository,
    baselineId: textValue(value.baselineId, `${label}.baselineId`, issues),
    candidateId: textValue(value.candidateId, `${label}.candidateId`, issues),
    worktreeId: textValue(value.worktreeId, `${label}.worktreeId`, issues),
  };

  subject.headSha = optionalText(value.headSha, `${label}.headSha`, issues, 160);
  if (repository === "git" && !subject.headSha) {
    issues.push(`${label}.headSha is required for git evidence.`);
  }
  subject.excludedFiles = optionalTextList(value.excludedFiles, `${label}.excludedFiles`, issues, MAX_TASK_ATTRIBUTION_FILES, 320);
  subject.excludedCommitShas = optionalTextList(value.excludedCommitShas, `${label}.excludedCommitShas`, issues, MAX_TASK_ATTRIBUTION_COMMITS, 160);

  return subject;
}

export function normalizeEvidenceRecord(
  value: unknown,
  lineNumber?: number,
): TaskEvidenceRecord {
  const prefix = lineNumber === undefined ? "Evidence" : `Evidence line ${lineNumber}`;
  const issues: string[] = [];
  if (!isRecord(value)) {
    throw new TaskEvidenceFormatError([`${prefix} must be a JSON object.`]);
  }

  const subject = validateSubject(value.subject, `${prefix}.subject`, issues);
  const subjectRunId = textValue(
    value.subject && isRecord(value.subject) ? value.subject.runId : undefined,
    `${prefix}.subject.runId`,
    issues,
    120,
  );
  const record: TaskEvidenceRecord = {
    id: textValue(value.id, `${prefix}.id`, issues, 120),
    taskId: textValue(value.taskId, `${prefix}.taskId`, issues),
    runId: textValue(value.runId, `${prefix}.runId`, issues, 120),
    agent: textValue(value.agent, `${prefix}.agent`, issues, 120),
    gateEligible: optionalBoolean(value.gateEligible, `${prefix}.gateEligible`, issues),
    type: oneOf(value.type, TASK_EVIDENCE_TYPES, `${prefix}.type`, issues),
    result: oneOf(value.result, TASK_EVIDENCE_RESULTS, `${prefix}.result`, issues),
    time: textValue(value.time, `${prefix}.time`, issues, 40),
    subject: {
      ...subject,
      runId: subjectRunId,
    },
    checkId: optionalText(value.checkId, `${prefix}.checkId`, issues, 120),
    profile: optionalText(value.profile, `${prefix}.profile`, issues, 120),
    command: optionalText(value.command, `${prefix}.command`, issues, TASK_EVIDENCE_COMMAND_MAX_LENGTH),
    apkOperation: value.apkOperation === undefined
      ? undefined
      : oneOf(value.apkOperation, TASK_APK_OPERATIONS, `${prefix}.apkOperation`, issues),
    resolvedApkIdentity: optionalText(value.resolvedApkIdentity, `${prefix}.resolvedApkIdentity`, issues, 120),
    artifact: optionalText(value.artifact, `${prefix}.artifact`, issues),
    evidence: optionalText(value.evidence, `${prefix}.evidence`, issues),
    summary: optionalText(value.summary, `${prefix}.summary`, issues, TASK_EVIDENCE_SUMMARY_MAX_LENGTH),
    reviewer: optionalText(value.reviewer, `${prefix}.reviewer`, issues, 120),
    implementationRunId: optionalText(value.implementationRunId, `${prefix}.implementationRunId`, issues, 120),
    workerProtocol: optionalText(value.workerProtocol, `${prefix}.workerProtocol`, issues, 80),
    workerRole: optionalText(value.workerRole, `${prefix}.workerRole`, issues, 40),
    workerStatus: optionalText(value.workerStatus, `${prefix}.workerStatus`, issues, 40),
    assuranceLevel: optionalText(value.assuranceLevel, `${prefix}.assuranceLevel`, issues, 40),
    resourceId: optionalText(value.resourceId, `${prefix}.resourceId`, issues, 160),
    resourceCostClass: value.resourceCostClass === undefined
      ? undefined
      : oneOf(value.resourceCostClass, TASK_RESOURCE_COST_CLASSES, `${prefix}.resourceCostClass`, issues),
    resourceFamily: optionalText(value.resourceFamily, `${prefix}.resourceFamily`, issues, 160),
    outcome: value.outcome === undefined
      ? undefined
      : oneOf(value.outcome, TASK_OUTCOMES, `${prefix}.outcome`, issues),
    decision: value.decision === undefined
      ? undefined
      : oneOf(value.decision, TASK_HUMAN_DECISIONS, `${prefix}.decision`, issues),
    actor: optionalText(value.actor, `${prefix}.actor`, issues, 120),
    resolvedBlocker: optionalText(value.resolvedBlocker, `${prefix}.resolvedBlocker`, issues, 120),
    acceptedCommits: optionalTextList(value.acceptedCommits, `${prefix}.acceptedCommits`, issues, 128, 64),
    reviewBudgetGrant: optionalNonNegativeInteger(value.reviewBudgetGrant, `${prefix}.reviewBudgetGrant`, issues, 2),
    trustModel: optionalText(value.trustModel, `${prefix}.trustModel`, issues, 60),
    workerCommitIds: optionalTextList(value.workerCommitIds, `${prefix}.workerCommitIds`, issues, 64, 160),
    workerDiffId: optionalText(value.workerDiffId, `${prefix}.workerDiffId`, issues, 160),
    workerEvidence: optionalTextList(value.workerEvidence, `${prefix}.workerEvidence`, issues, 64, 160),
    findings: optionalTextList(value.findings, `${prefix}.findings`, issues),
    evidenceSet: optionalTextList(value.evidenceSet, `${prefix}.evidenceSet`, issues),
    exclusionDigest: optionalText(value.exclusionDigest, `${prefix}.exclusionDigest`, issues, 64),
    evidenceRequiredAtDone: optionalBoolean(value.evidenceRequiredAtDone, `${prefix}.evidenceRequiredAtDone`, issues),
    completionTimeSnapshot: parseCompletionTimeSnapshot(value.completionTimeSnapshot, prefix, issues),
    continuationDigest: optionalText(value.continuationDigest, `${prefix}.continuationDigest`, issues, 64),
    reservedRunId: optionalText(value.reservedRunId, `${prefix}.reservedRunId`, issues, 120),
    reservedPackageHash: optionalText(value.reservedPackageHash, `${prefix}.reservedPackageHash`, issues, 120),
  };

  if (value.execution !== undefined) {
    const label = `${prefix}.execution`;
    try {
      if (!record.workerRole) issues.push(`${label} is only allowed on worker results.`);
      record.execution = parseWorkerExecution(value.execution, record.workerStatus, label);
      if (record.execution.failure && record.result !== "fail") issues.push(`${label}.failure requires a failed result.`);
      if (record.execution.failure && value.typedFindings !== undefined) issues.push(`${label}.failure cannot carry findings.`);
    } catch (error: unknown) {
      issues.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (value.typedFindings !== undefined) {
    const label = `${prefix}.typedFindings`;
    try {
      const typed = parseReviewFindings(value.typedFindings, label);
      assertReviewFindingsVerdict(typed, record.result, label);
      const strings = reviewFindingStrings(typed, record.result);
      if (record.type !== "review") issues.push(`${label} is only allowed on review evidence.`);
      if (strings.length > 0 && JSON.stringify(strings) !== JSON.stringify(record.findings)) {
        issues.push(`${label} disagrees with the recorded findings.`);
      }
      record.typedFindings = typed;
    } catch (error: unknown) {
      issues.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (record.type === "outcome") {
    if (!record.outcome) issues.push(`${prefix}.outcome is required for outcome evidence.`);
    if (record.result !== "pass") issues.push(`${prefix}.result must be pass for outcome evidence.`);
    if (record.gateEligible !== true) issues.push(`${prefix}.gateEligible must be true for outcome evidence.`);
    if (!record.evidenceSet || record.evidenceSet.length === 0) {
      issues.push(`${prefix}.evidenceSet must contain accepted evidence ids for outcome evidence.`);
    } else if (new Set(record.evidenceSet).size !== record.evidenceSet.length) {
      issues.push(`${prefix}.evidenceSet must not contain duplicate ids.`);
    }
  } else if (record.outcome !== undefined) {
    issues.push(`${prefix}.outcome is only allowed on outcome evidence records.`);
  }

  if (record.type !== "completion" && value.completionTimeSnapshot !== undefined) {
    issues.push(`${prefix}.completionTimeSnapshot is only allowed on completion evidence records.`);
  }

  if (record.type === "review-continuation") {
    if (record.gateEligible !== false || record.result !== "pending" || !record.continuationDigest
      || !["authorize", "fix", "review"].includes(record.profile ?? "")) {
      issues.push(`${prefix} requires a bound non-credit continuation record.`);
    }
  } else if (record.reservedRunId || record.reservedPackageHash
    || (record.continuationDigest && record.type !== "completion")) {
    issues.push(`${prefix} has misplaced continuation metadata.`);
  }

  if (record.type === "human-decision") {
    if (!record.decision) {
      issues.push(`${prefix}.decision is required for human-decision evidence.`);
    }
    if (!record.actor) {
      issues.push(`${prefix}.actor is required for human-decision evidence.`);
    }
    if (record.trustModel !== TASK_DECISION_TRUST_MODEL) {
      issues.push(`${prefix}.trustModel must be ${TASK_DECISION_TRUST_MODEL} for human-decision evidence.`);
    }
    if (record.decision === "accept-current") {
      if (record.result !== "pass") {
        issues.push(`${prefix}.result must be pass for accept-current decisions.`);
      }
      if (record.resolvedBlocker !== TASK_REVIEW_EXHAUSTION_BLOCKER) {
        issues.push(
          `${prefix}.resolvedBlocker must be ${TASK_REVIEW_EXHAUSTION_BLOCKER} for accept-current decisions.`,
        );
      }
    }
    if (record.decision === "accept-attribution") {
      if (record.result !== "pass") {
        issues.push(`${prefix}.result must be pass for accept-attribution decisions.`);
      }
      if (record.resolvedBlocker !== TASK_ATTRIBUTION_BLOCKER) {
        issues.push(
          `${prefix}.resolvedBlocker must be ${TASK_ATTRIBUTION_BLOCKER} for accept-attribution decisions.`,
        );
      }
      if (!record.acceptedCommits || record.acceptedCommits.length === 0) {
        issues.push(`${prefix}.acceptedCommits must contain at least one commit for accept-attribution decisions.`);
      }
    }
    if (record.decision === "grant-review-passes") {
      if (record.result !== "pass") {
        issues.push(`${prefix}.result must be pass for grant-review-passes decisions.`);
      }
      if ((record.reviewBudgetGrant ?? 0) < 1) {
        issues.push(`${prefix}.reviewBudgetGrant must be at least 1 for grant-review-passes decisions.`);
      }
    }
    if (record.decision === "changes-required" && record.result !== "changes_requested") {
      issues.push(`${prefix}.result must be changes_requested for changes-required decisions.`);
    }
  }

  if (record.type === "dogfood") {
    record.scenario = textValue(value.scenario, `${prefix}.scenario`, issues, 240);
    record.tool = textValue(value.tool, `${prefix}.tool`, issues, 120);
    record.taskGoal = textValue(value.taskGoal, `${prefix}.taskGoal`, issues, 320);
    record.startedAt = textValue(value.startedAt, `${prefix}.startedAt`, issues, 40);
    record.endedAt = textValue(value.endedAt, `${prefix}.endedAt`, issues, 40);
    record.failures = optionalTextList(value.failures, `${prefix}.failures`, issues, 16);
    record.retries = optionalNonNegativeInteger(value.retries, `${prefix}.retries`, issues, 1000) ?? 0;
    record.observations = optionalTextList(value.observations, `${prefix}.observations`, issues, 16);
    record.issues = optionalTextList(value.issues, `${prefix}.issues`, issues, 16);
    record.metrics = optionalMetrics(value.metrics, `${prefix}.metrics`, issues);

    if (record.result !== "pass" && record.result !== "fail") {
      issues.push(`${prefix}.result must be pass or fail for dogfood evidence.`);
    }
    if (Number.isNaN(Date.parse(record.startedAt))) {
      issues.push(`${prefix}.startedAt must be an ISO timestamp.`);
    }
    if (Number.isNaN(Date.parse(record.endedAt))) {
      issues.push(`${prefix}.endedAt must be an ISO timestamp.`);
    }
    if (!Number.isNaN(Date.parse(record.startedAt)) && !Number.isNaN(Date.parse(record.endedAt)) && Date.parse(record.endedAt) < Date.parse(record.startedAt)) {
      issues.push(`${prefix}.endedAt must not precede startedAt.`);
    }
  }

  if (Number.isNaN(Date.parse(record.time))) {
    issues.push(`${prefix}.time must be an ISO timestamp.`);
  }
  if (record.subject.taskId !== record.taskId) {
    issues.push(`${prefix}.subject.taskId must match taskId.`);
  }
  if (record.subject.runId !== record.runId) {
    issues.push(`${prefix}.subject.runId must match runId.`);
  }

  if (issues.length > 0) {
    throw new TaskEvidenceFormatError(issues);
  }

  return record;
}

function completionExclusionDigest(record: TaskEvidenceRecord): string {
  const { taskId, baselineId, headSha, candidateId, worktreeId, excludedFiles, excludedCommitShas } = record.subject;
  return createHash("sha256").update(JSON.stringify({
    taskId, baselineId, headSha, candidateId, worktreeId, excludedFiles, excludedCommitShas, evidenceSet: record.evidenceSet,
  })).digest("hex");
}

/** Replay must see the exact ordered inputs, even when a lost SHA leaves the file set unchanged. */
export function validCompletionExclusions(record: TaskEvidenceRecord): boolean {
  const { excludedFiles: files, excludedCommitShas: commits } = record.subject;
  if (!files && !commits) return record.exclusionDigest === undefined;
  const ordered = (items: string[]) => items.every((item, i) => !i || items[i - 1] < item);
  if (!files || !commits?.length || !ordered(files) || !ordered(commits)) return false;
  // Older completed subjects had no digest and could not exceed the original live bounds.
  if (!record.exclusionDigest) return files.length <= 128 && commits.length <= 16;
  return record.exclusionDigest === completionExclusionDigest(record);
}

function generatedEvidenceId(): string {
  return `evidence-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function withEvidenceAppendLock<T>(
  rootDirectory: string,
  run: () => Promise<T>,
): Promise<T> {
  return withLifecycleAdmission(rootDirectory, async () => {
    await resolveContainedAgenticPath(rootDirectory, TASK_EVIDENCE_LOCK_PATH, "file");
    const lockPath = join(rootDirectory, TASK_EVIDENCE_LOCK_PATH);
    return withLocalMutationLock({
      path: lockPath,
      kind: "evidence-append",
      command: "task evidence append",
      timeoutMs: 10_000,
    }, run);
  });
}

export async function appendTaskEvidence(
  rootDirectory: string,
  input: AddTaskEvidenceInput,
  uniqueness?: TaskEvidenceUniqueness,
): Promise<TaskEvidenceRecord> {
  const time = input.time ?? new Date().toISOString();
  const record = normalizeEvidenceRecord({
    ...input,
    id: input.id ?? generatedEvidenceId(),
    time,
    subject: {
      ...input.subject,
      runId: input.runId,
    },
  });
  if (record.type === "completion" && (record.subject.excludedCommitShas || record.subject.excludedFiles)) {
    record.exclusionDigest = completionExclusionDigest(record);
  }
  const line = `${JSON.stringify(record)}\n`;

  await withEvidenceAppendLock(rootDirectory, async () => {
    let discovery: LifecycleSourceDiscovery | undefined;
    if (uniqueness) {
      discovery = await listLifecycleSources(rootDirectory, true);
      const existing = await readTaskEvidenceWithSources(rootDirectory, input.taskId, undefined, discovery);
      if (!existing.complete) throw new Error("Cannot prove task evidence uniqueness across incomplete lifecycle sources.");
      if (existing.records.some(uniqueness.conflictsWith)) {
        throw new Error(uniqueness.conflictMessage);
      }
      await assertLifecycleSourceInventory(rootDirectory, discovery, true);
    }
    await withLifecyclePublication(rootDirectory, "task evidence append", async () => {
      if (discovery) await assertLifecycleInputVersions(discovery, true);
      const path = await resolveContainedAgenticPath(rootDirectory, TASK_EVIDENCE_PATH, "file");
      await mkdir(dirname(path), { recursive: true });
      await appendFile(path, line, "utf8");
    });
  });
  return record;
}

export async function readTaskEvidence(
  rootDirectory: string,
  taskId?: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<TaskEvidenceRecord[]> {
  const result = await readTaskEvidenceWithSources(rootDirectory, taskId, diagnosticSnapshot);
  return result.records;
}

export async function readTaskEvidenceWithSources(
  rootDirectory: string,
  taskId?: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
  discovery?: LifecycleSourceDiscovery,
): Promise<{
  records: TaskEvidenceRecord[];
  complete: boolean;
  diagnostics: string[];
  sourceCount: number;
}> {
  const load = () => readMergedLifecycleJsonl({
    rootDirectory,
    relativePath: TASK_EVIDENCE_PATH,
    parse: (value, lineNumber) => normalizeEvidenceRecord(value, lineNumber),
    key: (record) => record.id,
    order: (record) => [record.time, record.id],
    onConflict: "error",
    snapshot: diagnosticSnapshot,
    discovery,
    preserveSingleFileOrder: true,
    jsonError: (lineNumber, detail, current) => new TaskEvidenceFormatError([
      current
        ? `Evidence line ${lineNumber} must be valid JSON (${detail}).`
        : `Evidence line ${lineNumber} in a linked worktree must be valid JSON (${detail}).`,
    ]),
  });
  const merged = diagnosticSnapshot && (!discovery || discovery === await diagnosticSnapshot.lifecycleSources(rootDirectory)) ? await diagnosticSnapshot.memo(rootDirectory, "evidence", load) : await load();
  return {
    records: taskId === undefined ? merged.records : filterTaskEvidence(merged.records, taskId),
    complete: merged.complete,
    diagnostics: merged.diagnostics,
    sourceCount: merged.sources.length,
  };
}

export function filterTaskEvidence(
  records: readonly TaskEvidenceRecord[],
  taskId: string,
  result?: TaskEvidenceResult,
): TaskEvidenceRecord[] {
  return records.filter((record) => (
    record.taskId === taskId && (result === undefined || record.result === result)
  ));
}

export function compareTaskEvidenceFreshness(
  record: TaskEvidenceRecord,
  current: TaskEvidenceCandidateSubject,
): TaskEvidenceFreshnessResult {
  const issues: string[] = [];
  const normalizedCurrent = validateSubject(current, "current subject", issues);
  if (issues.length > 0) {
    return {
      freshness: "unknown",
      reason: issues.join(" "),
    };
  }

  if (record.taskId !== normalizedCurrent.taskId) {
    return { freshness: "stale", reason: "evidence belongs to another task." };
  }

  const fields: (keyof TaskEvidenceCandidateSubject)[] = [
    "repository",
    "baselineId",
    "candidateId",
    "worktreeId",
  ];
  for (const field of fields) {
    if (record.subject[field] !== normalizedCurrent[field]) {
      return {
        freshness: "stale",
        reason: `evidence subject differs at ${field}.`,
      };
    }
  }

  return {
    freshness: "current",
    reason: record.subject.headSha === normalizedCurrent.headSha
      ? "evidence subject matches current task candidate."
      : "evidence content identity matches current task candidate; HEAD is retained as historical provenance.",
  };
}

export function renderTaskEvidence(
  records: readonly TaskEvidenceRecord[],
  taskId: string,
): string {
  const taskRecords = filterTaskEvidence(records, taskId);
  const lines = [`Task: ${taskId}`, `Evidence: ${taskRecords.length}`];

  if (taskRecords.length === 0) {
    lines.push("Records: none", "");
    return lines.join("\n");
  }

  lines.push("Records:");
  for (const record of taskRecords) {
    const check = record.checkId ? ` check=${record.checkId}` : "";
    const profile = record.profile ? ` profile=${record.profile}` : "";
    lines.push(`  - ${record.time} ${record.result} ${record.type} agent=${record.agent}${check}${profile}`);
    lines.push(`    Subject: baseline=${record.subject.baselineId} candidate=${record.subject.candidateId} worktree=${record.subject.worktreeId}`);
    if (record.artifact) {
      lines.push(`    Artifact reference: ${record.artifact}`);
    }
    if (record.evidence) {
      lines.push(`    Evidence reference: ${record.evidence}`);
    }
    if (record.apkOperation) {
      lines.push(`    APK operation: ${record.apkOperation}; resolved=${record.resolvedApkIdentity ?? "unknown"}`);
    }
    if (record.summary) {
      lines.push(`    Summary: ${record.summary}`);
    }
    if (record.gateEligible !== undefined) {
      lines.push(`    Trust: ${record.gateEligible ? "gate-eligible" : "diagnostic-only"}`);
    }
    if (record.workerRole || record.workerStatus) {
      lines.push(`    Worker: role=${record.workerRole ?? "unknown"} status=${record.workerStatus ?? "unknown"}`);
    }
    if (record.findings && record.findings.length > 0) {
      lines.push(`    Findings: ${record.findings.join("; ")}`);
    }
    if (record.typedFindings) lines.push(...renderReviewFindings(record.typedFindings, "    "));
    if (record.execution) lines.push(`    ${renderWorkerExecution(record.execution, record.resourceId)}`);
    if (record.type === "human-decision") {
      lines.push(`    Decision: ${record.decision}; actor=${record.actor}; resolves=${record.resolvedBlocker ?? "none"}; grant=${record.reviewBudgetGrant ?? 0}; trust-model=${record.trustModel}`);
    }
    if (record.type === "outcome") {
      lines.push(`    Outcome: ${record.outcome}; accepted-evidence=${record.evidenceSet?.join(",") ?? "none"}`);
    }
  if (record.type === "dogfood") {
      lines.push(`    Scenario: ${record.scenario}`);
      lines.push(`    Tool: ${record.tool}`);
      if (record.metrics) {
        lines.push(`    Metrics: ${Object.entries(record.metrics)
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => `${key}=${value}`)
          .join(", ") || "none"}`);
      }
      if (record.failures && record.failures.length > 0) {
        lines.push(`    Failures: ${record.failures.join("; ")}`);
      }
      if (record.issues && record.issues.length > 0) {
        lines.push(`    Issues: ${record.issues.join("; ")}`);
      }
    }
  }
  lines.push("");
  return lines.join("\n");
}
