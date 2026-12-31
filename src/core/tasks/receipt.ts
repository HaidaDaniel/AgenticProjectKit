import { createHash } from "node:crypto";
import { TASK_INSPECTION_LIMITS } from "../config/compatibility.js";
import { localGit } from "../collaboration/git.js";
import {
  assessTaskContractPin,
  evaluateTaskCompletionGate,
  findTaskFile,
  getTaskVerification,
  loadTaskFile,
  parseTaskMarkdown,
  readTaskBaseline,
  readTaskBaselineHistory,
  readTaskEvidenceWithSources,
  resolveTaskPolicy,
  taskContractHash,
  type ProjectTask,
  type TaskEvidenceRecord,
} from "./index.js";
import { compareTaskEvidenceFreshness } from "./evidence.js";
import { DEFAULT_CONFIG } from "../config/defaults.js";
import { readCommittedProject } from "./branch-comparison.js";

export const TASK_COMPLETION_RECEIPT_PROTOCOL = "apk-task-completion-receipt-v1" as const;
export type ReceiptFieldStatus = "observed" | "unverified" | "unavailable";

export interface TaskCompletionReceipt {
  protocol: typeof TASK_COMPLETION_RECEIPT_PROTOCOL;
  digest: string;
  taskId: string;
  status: ReceiptFieldStatus;
  contract: { hash: string | null; status: ReceiptFieldStatus };
  epoch: { id: string | null; baselineId: string | null; status: ReceiptFieldStatus };
  candidate: {
    reviewedSha: string | null;
    source: "review-evidence" | "completion-subject" | "explicit-revision" | "unavailable";
    status: ReceiptFieldStatus;
  };
  build: {
    identity: string | null;
    status: ReceiptFieldStatus;
    basis: "verification-evidence" | "unavailable";
  };
  checks: Array<{
    id: string;
    required: boolean;
    type: string;
    environment: string;
    profile: string;
    result: string;
    freshness: string;
    status: ReceiptFieldStatus;
  }>;
  review: {
    level: string;
    status: "pass" | "missing" | "stale" | "not-required" | "unavailable";
    reviewedSha: string | null;
    statusKind: ReceiptFieldStatus;
  };
  gate: {
    status: "pass" | "blocked" | "unavailable";
    blockers: number;
    statusKind: ReceiptFieldStatus;
  };
  lifecycleTip: { sha: string | null; status: ReceiptFieldStatus };
  omissions: string[];
}

export function isLegacyVersionOnlyApkIdentity(value: string): boolean {
  return /:current-process$/.test(value);
}

const OMISSIONS = [
  "owners", "reviewers", "prompts", "commands", "arguments", "tokens",
  "logs", "summaries", "paths", "publisher-identity", "remote-freshness",
] as const;

const TOP_KEYS = [
  "protocol", "digest", "taskId", "status", "contract", "epoch", "candidate",
  "build", "checks", "review", "gate", "lifecycleTip", "omissions",
] as const;

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(",")}}`;
}

function digestOf(receipt: Omit<TaskCompletionReceipt, "digest">): string {
  return createHash("sha256").update(canonicalJson(receipt)).digest("hex");
}

function completionRecord(records: readonly TaskEvidenceRecord[], taskId: string): TaskEvidenceRecord | undefined {
  return [...records].reverse().find((record) => (
    record.type === "completion" && record.subject.taskId === taskId && record.result === "pass" && record.gateEligible === true
  ));
}

function reviewRecord(records: readonly TaskEvidenceRecord[], taskId: string): TaskEvidenceRecord | undefined {
  return [...records].reverse().find((record) => (
    record.type === "review" && record.subject.taskId === taskId && record.result === "pass" && record.gateEligible === true
  ));
}

function headSha(rootDirectory: string): string | null {
  try {
    const git = localGit(rootDirectory);
    const value = git(["rev-parse", "HEAD"]).toString("utf8").trim();
    return /^[0-9a-f]{40}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

export async function buildTaskCompletionReceipt(
  rootDirectory: string,
  taskDirectory: string,
  taskId: string,
  options: { candidate?: string } = {},
): Promise<TaskCompletionReceipt> {
  const taskPath = await findTaskFile(rootDirectory, taskId, taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  const gate = await evaluateTaskCompletionGate({ rootDirectory, taskDirectory, taskId: task.id });
  const evidenceRead = await readTaskEvidenceWithSources(rootDirectory, task.id);
  const records = evidenceRead.records;
  const completion = completionRecord(records, task.id);
  const review = reviewRecord(records, task.id);
  const baselineHistory = await readTaskBaselineHistory(rootDirectory, task.id);
  const authoritativeBaseline = completion
    ? baselineHistory.find((record) => record.baselineId === completion.subject.baselineId)
    : await readTaskBaseline(rootDirectory, task.id);
  const policy = resolveTaskPolicy(task);
  const pin = await assessTaskContractPin(rootDirectory, task, authoritativeBaseline);
  const contractStatus: ReceiptFieldStatus = pin.mismatch ? "unverified" : "observed";
  const epoch = {
    id: authoritativeBaseline?.epochId ?? null,
    baselineId: authoritativeBaseline?.baselineId ?? null,
    status: (authoritativeBaseline ? "observed" : "unavailable") as ReceiptFieldStatus,
  };

  let reviewedSha: string | null = null;
  let candidateSource: TaskCompletionReceipt["candidate"]["source"] = "unavailable";
  if (options.candidate && /^[0-9a-f]{40}$/.test(options.candidate)) {
    reviewedSha = options.candidate;
    candidateSource = "explicit-revision";
  } else if (review?.subject.headSha) {
    reviewedSha = review.subject.headSha;
    candidateSource = "review-evidence";
  } else if (completion?.subject.headSha) {
    reviewedSha = completion.subject.headSha;
    candidateSource = "completion-subject";
  }
  const candidateStatus: ReceiptFieldStatus = reviewedSha ? "observed" : "unavailable";

  const evidenceSet = new Set(completion?.evidenceSet ?? gate.evidenceIds);
  const identityValues = [...new Set(records
    .filter((record) => evidenceSet.has(record.id) && record.resolvedApkIdentity)
    .map((record) => record.resolvedApkIdentity!))];
  const build = identityValues.some(isLegacyVersionOnlyApkIdentity)
    ? { identity: null, status: "unverified" as const, basis: "verification-evidence" as const }
    : identityValues.length === 1
      ? { identity: identityValues[0]!, status: "observed" as const, basis: "verification-evidence" as const }
      : identityValues.length > 1
        ? { identity: null, status: "unverified" as const, basis: "verification-evidence" as const }
        : { identity: null, status: "unavailable" as const, basis: "unavailable" as const };

  const requiredChecks = getTaskVerification(task).filter((check) => check.required);
  const checks = requiredChecks.map((check) => {
    const row = gate.verification.find((entry) => entry.checkId === check.id);
    const result = row?.result ?? "missing";
    const freshness = row?.freshness ?? "missing";
    return {
      id: check.id,
      required: true,
      type: check.type,
      environment: check.environment,
      profile: check.profile,
      result,
      freshness,
      status: (row ? "observed" : "unavailable") as ReceiptFieldStatus,
    };
  });

  const requiresReview = policy.requirements.independentReview;
  const reviewFreshness = review && completion
    ? compareTaskEvidenceFreshness(review, completion.subject).freshness
    : review && gate.subject ? compareTaskEvidenceFreshness(review, gate.subject).freshness : "missing";
  const reviewStatus: TaskCompletionReceipt["review"]["status"] = !requiresReview
    ? (review && reviewFreshness === "stale" ? "stale" : "not-required")
    : gate.review.outcome === "pass" && gate.review.freshness === "current"
      ? "pass"
      : gate.review.outcome === "pass" && gate.review.freshness !== "current"
        ? "stale"
        : "missing";
  const reviewData = {
    level: policy.requirements.reviewLevel,
    status: reviewStatus,
    reviewedSha: review?.subject.headSha ?? null,
    statusKind: (gate.subject ? "observed" : "unavailable") as ReceiptFieldStatus,
  };

  const gateStatus = gate.passed ? "pass" : "blocked";
  const gateData = {
    status: gateStatus as "pass" | "blocked",
    blockers: gate.blockers.length,
    statusKind: "observed" as const,
  };
  const lifecycleSha = headSha(rootDirectory);
  const lifecycleTip = { sha: lifecycleSha, status: (lifecycleSha ? "observed" : "unavailable") as ReceiptFieldStatus };
  const checksObserved = checks.every((check) => check.status === "observed" && check.result === "pass" && check.freshness === "current");
  const status: ReceiptFieldStatus = task.state === "done" && gate.passed && checksObserved
    && (reviewStatus === "pass" || reviewStatus === "not-required")
    && candidateStatus === "observed"
    ? "observed"
    : "unverified";
  const payload: Omit<TaskCompletionReceipt, "digest"> = {
    protocol: TASK_COMPLETION_RECEIPT_PROTOCOL,
    taskId: task.id,
    status,
    contract: { hash: taskContractHash(task), status: contractStatus },
    epoch,
    candidate: { reviewedSha, source: candidateSource, status: candidateStatus },
    build,
    checks,
    review: reviewData,
    gate: gateData,
    lifecycleTip,
    omissions: [...OMISSIONS],
  };
  return { ...payload, digest: digestOf(payload) };
}

export interface ReceiptCheckResult {
  protocol: typeof TASK_COMPLETION_RECEIPT_PROTOCOL;
  valid: boolean;
  verified: boolean;
  status: "verified" | "unverified" | "unavailable" | "invalid";
  issues: string[];
  digest: "ok" | "changed" | "invalid";
  revision: { requested: string; resolvedSha: string | null; status: ReceiptFieldStatus };
  identity: {
    supplied: boolean;
    status: ReceiptFieldStatus;
    receiptStatus: ReceiptFieldStatus | "invalid";
    receiptValue: string | null;
    matches: boolean | null;
  };
  contract: { localHash: string | null; matches: boolean };
  candidate: { reviewedSha: string | null; relation: "current" | "ancestor" | "unrelated" | "unknown" };
  review: { status: string; stale: boolean };
  gate: { status: string; passed: boolean };
  warnings: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function validateReceiptShape(raw: unknown): { receipt?: TaskCompletionReceipt; issues: string[]; digest: "ok" | "changed" | "invalid" } {
  const issues: string[] = [];
  if (!isRecord(raw)) return { issues: ["Receipt must be a JSON object."], digest: "invalid" };
  if (!exactKeys(raw, TOP_KEYS)) issues.push("Receipt contains missing or non-allowlisted top-level fields.");
  if (raw.protocol !== TASK_COMPLETION_RECEIPT_PROTOCOL) issues.push("Unsupported receipt protocol.");
  if (typeof raw.taskId !== "string" || !raw.taskId) issues.push("Receipt taskId is invalid.");
  if (!isRecord(raw.contract) || !exactKeys(raw.contract, ["hash", "status"])) issues.push("Receipt contract fields are invalid.");
  if (!isRecord(raw.epoch) || !exactKeys(raw.epoch, ["id", "baselineId", "status"])) issues.push("Receipt epoch fields are invalid.");
  if (!isRecord(raw.candidate) || !exactKeys(raw.candidate, ["reviewedSha", "source", "status"])) issues.push("Receipt candidate fields are invalid.");
  if (!isRecord(raw.build) || !exactKeys(raw.build, ["identity", "status", "basis"])) issues.push("Receipt build fields are invalid.");
  if (!Array.isArray(raw.checks)) issues.push("Receipt checks must be an array.");
  else for (const check of raw.checks) {
    if (!isRecord(check) || !exactKeys(check, ["id", "required", "type", "environment", "profile", "result", "freshness", "status"])) {
      issues.push("Receipt check fields are invalid or non-allowlisted.");
      break;
    }
  }
  if (!isRecord(raw.review) || !exactKeys(raw.review, ["level", "status", "reviewedSha", "statusKind"])) issues.push("Receipt review fields are invalid.");
  if (!isRecord(raw.gate) || !exactKeys(raw.gate, ["status", "blockers", "statusKind"])) issues.push("Receipt gate fields are invalid.");
  if (!isRecord(raw.lifecycleTip) || !exactKeys(raw.lifecycleTip, ["sha", "status"])) issues.push("Receipt lifecycleTip fields are invalid.");
  if (!Array.isArray(raw.omissions) || raw.omissions.some((entry) => typeof entry !== "string")) issues.push("Receipt omissions are invalid.");
  if (typeof raw.digest !== "string" || !/^[a-f0-9]{64}$/.test(raw.digest)) issues.push("Receipt digest is invalid.");
  if (issues.length > 0) return { issues, digest: "invalid" };
  const { digest, ...payload } = raw as unknown as TaskCompletionReceipt;
  const expected = digestOf(payload as Omit<TaskCompletionReceipt, "digest">);
  if (expected !== digest) {
    issues.push("Receipt digest changed; payload and digest disagree.");
    return { issues, digest: "changed" };
  }
  return { receipt: raw as unknown as TaskCompletionReceipt, issues, digest: "ok" };
}

const FULL_COMMIT = /^[0-9a-f]{40}$/;
const ABBREVIATED_COMMIT = /^[0-9a-f]{4,39}$/;

function resolveReceiptRevision(git: ReturnType<typeof localGit>, input: string): { sha: string | null; ambiguous: boolean } {
  if (FULL_COMMIT.test(input)) {
    try {
      const type = git(["cat-file", "-t", input]).toString("utf8").trim();
      return { sha: type === "commit" ? input : null, ambiguous: false };
    } catch {
      return { sha: null, ambiguous: false };
    }
  }
  const candidates = new Map<string, string>();
  const refs = input.startsWith("refs/")
    ? [input]
    : [`refs/heads/${input}`, `refs/remotes/${input}`, `refs/tags/${input}`];
  for (const ref of refs) {
    try {
      const fields = git(["for-each-ref", "--format=%(objectname)%00%(objecttype)", ref]).toString("utf8").trim().split("\0");
      if (fields.length !== 2 || !FULL_COMMIT.test(fields[0]!)) continue;
      if (fields[1] === "commit") {
        candidates.set(ref, fields[0]!);
      } else if (fields[1] === "tag") {
        try {
          const resolved = git(["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]).toString("utf8").trim();
          if (FULL_COMMIT.test(resolved)) candidates.set(ref, resolved);
        } catch {
          // An annotated tag that does not peel to a commit is not a usable revision.
        }
      }
    } catch {
      // Missing local ref is not an error for this candidate.
    }
  }
  const unique = new Set(candidates.values());
  if (unique.size > 1) return { sha: null, ambiguous: true };
  if (unique.size === 1) return { sha: [...unique][0]!, ambiguous: false };
  if (input === "HEAD") {
    try {
      const resolved = git(["rev-parse", "--verify", "--end-of-options", "HEAD^{commit}"]).toString("utf8").trim();
      return FULL_COMMIT.test(resolved) ? { sha: resolved, ambiguous: false } : { sha: null, ambiguous: false };
    } catch {
      return { sha: null, ambiguous: false };
    }
  }
  if (ABBREVIATED_COMMIT.test(input)) {
    try {
      const matches = git(["rev-parse", `--disambiguate=${input}`], undefined, 64 * 1024)
        .toString("utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => FULL_COMMIT.test(line));
      if (matches.length > 1) return { sha: null, ambiguous: true };
      if (matches.length === 0) return { sha: null, ambiguous: false };
      const oid = matches[0]!;
      const type = git(["cat-file", "-t", oid]).toString("utf8").trim();
      return { sha: type === "commit" ? oid : null, ambiguous: false };
    } catch {
      return { sha: null, ambiguous: true };
    }
  }
  return { sha: null, ambiguous: false };
}

function taskAtRevision(
  git: ReturnType<typeof localGit>,
  commit: string,
  taskId: string,
  taskDirectory: string,
): { task?: ProjectTask; issue?: string } {
  let records: Array<{ oid: string; path: string }>;
  const prefix = `${taskDirectory}/`;
  try {
    const output = git(["ls-tree", "-r", "-z", commit, "--", taskDirectory], undefined, 4 * 1024 * 1024).toString("binary");
    records = [];
    for (const raw of output.split("\0")) {
      if (!raw) continue;
      const tab = raw.indexOf("\t");
      if (tab <= 0) return { issue: "Local task inventory is malformed." };
      const [mode, type, oid] = raw.slice(0, tab).split(" ");
      const path = Buffer.from(raw.slice(tab + 1), "binary").toString("utf8");
      if (!path.startsWith(prefix) || !path.endsWith(".md")) continue;
      const rest = path.slice(prefix.length);
      if (rest.startsWith("backlog/") || (rest.includes("/") && !rest.startsWith("archive/"))) continue;
      if (mode && type === "blob" && oid && /^[0-9a-f]{40}$/.test(oid)) records.push({ oid, path });
    }
  } catch {
    return { issue: "Local task inventory is unavailable at the selected revision." };
  }
  if (records.length > TASK_INSPECTION_LIMITS.files) return { issue: "Local task inventory exceeds the bounded task-file limit." };
  const matches: ProjectTask[] = [];
  for (const record of records) {
    try {
      const size = Number(git(["cat-file", "-s", record.oid]).toString("utf8").trim());
      if (!Number.isInteger(size) || size < 0 || size > TASK_INSPECTION_LIMITS.bytesPerFile) return { issue: "Local task card exceeds the bounded task-card size." };
      const text = new TextDecoder("utf-8", { fatal: true }).decode(git(["cat-file", "blob", record.oid], undefined, size + 1024));
      const parsed = parseTaskMarkdown(text);
      if (parsed.id === taskId) matches.push(parsed);
    } catch {
      return { issue: "Local task card is invalid or unreadable at the selected revision." };
    }
  }
  if (matches.length === 0) return { issue: "Task card is missing at the selected revision." };
  if (matches.length > 1) return { issue: "Task id is ambiguous at the selected revision." };
  return { task: matches[0] };
}

export async function checkTaskCompletionReceipt(
  rootDirectory: string,
  rawReceipt: unknown,
  options: { revision: string; identity?: string; branch?: string },
): Promise<ReceiptCheckResult> {
  const validation = validateReceiptShape(rawReceipt);
  const issues = [...validation.issues];
  const receipt = validation.receipt;
  let git: ReturnType<typeof localGit>;
  try {
    git = localGit(rootDirectory);
  } catch {
    return {
      protocol: TASK_COMPLETION_RECEIPT_PROTOCOL, valid: false, verified: false, status: "unavailable",
      issues: [...issues, "Local Git repository is unavailable."], digest: validation.digest,
      revision: { requested: options.revision, resolvedSha: null, status: "unavailable" },
      identity: { supplied: options.identity !== undefined, status: "unavailable", receiptStatus: "invalid", receiptValue: null, matches: null },
      contract: { localHash: null, matches: false },
      candidate: { reviewedSha: null, relation: "unknown" }, review: { status: "unavailable", stale: false },
      gate: { status: "unavailable", passed: false },
      warnings: [],
    };
  }
  let requested = options.revision;
  if (options.branch) {
    const branch = resolveReceiptRevision(git, options.branch);
    if (branch.ambiguous) issues.push("Branch selection is ambiguous; supply an exact full commit, HEAD, an unambiguous abbreviated commit, or a local branch, remote, or tag ref.");
    else if (!branch.sha) issues.push("Branch source is missing or unsupported; supply HEAD, an exact full commit, an abbreviated commit with a unique prefix, or a local branch, remote, or tag ref.");
    else requested = branch.sha;
  }
  const revision = resolveReceiptRevision(git, requested);
  if (revision.ambiguous) issues.push("Local revision is ambiguous; supply an exact full commit, HEAD, an unambiguous abbreviated commit, or a local branch, remote, or tag ref.");
  else if (!revision.sha) issues.push("Local revision or source object is missing or unsupported; supply an exact full commit, HEAD, an abbreviated commit with a unique prefix, or a local branch, remote, or tag ref.");
  const warnings: string[] = [];
  const project = revision.sha ? readCommittedProject(git, revision.sha) : undefined;
  if (project?.status === "missing") {
    warnings.push(`Project configuration is missing at the selected revision; default taskDirectory ${project.taskDirectory ?? DEFAULT_CONFIG.taskDirectory} is used.`);
  }
  if (project && project.taskDirectory === null) {
    issues.push(`Project configuration at the selected revision is ${project.status}; task directory is unresolved.`);
  }
  const localTask = revision.sha && receipt && project?.taskDirectory
    ? taskAtRevision(git, revision.sha, receipt.taskId, project.taskDirectory)
    : {};
  if (localTask.issue) issues.push(localTask.issue);
  const localHash = localTask.task ? taskContractHash(localTask.task) : null;
  const contractMatches = Boolean(receipt && localHash && receipt.contract.hash === localHash && receipt.contract.status === "observed");
  if (receipt && !contractMatches) issues.push("Task contract hash does not match the selected local revision or is unproven.");
  if (receipt && receipt.candidate.reviewedSha && revision.sha) {
    if (receipt.candidate.reviewedSha === revision.sha) {
      // current
    } else {
      try {
        git(["merge-base", "--is-ancestor", receipt.candidate.reviewedSha, revision.sha]);
      } catch {
        issues.push("Reviewed SHA is not retained as an ancestor of the selected revision.");
      }
    }
  } else if (receipt && !receipt.candidate.reviewedSha) {
    issues.push("Receipt has no observed reviewed SHA.");
  }
  let candidateRelation: ReceiptCheckResult["candidate"]["relation"] = "unknown";
  if (receipt?.candidate.reviewedSha && revision.sha) {
    if (receipt.candidate.reviewedSha === revision.sha) candidateRelation = "current";
    else {
      try {
        git(["merge-base", "--is-ancestor", receipt.candidate.reviewedSha, revision.sha]);
        candidateRelation = "ancestor";
      } catch {
        candidateRelation = "unrelated";
      }
    }
  }
  const reviewStale = Boolean(receipt && (
    (receipt.review.status !== "pass" && receipt.review.status !== "not-required")
    || (receipt.review.reviewedSha && receipt.candidate.reviewedSha && receipt.review.reviewedSha !== receipt.candidate.reviewedSha)
  ));
  if (receipt && reviewStale) {
    const mismatch = Boolean(receipt.review.reviewedSha && receipt.candidate.reviewedSha && receipt.review.reviewedSha !== receipt.candidate.reviewedSha);
    issues.push(receipt.review.status === "stale" || mismatch ? "Receipt review is stale." : "Receipt review is not proven.");
  }
  if (receipt && receipt.gate.status !== "pass") issues.push("Receipt gate did not pass.");
  if (receipt && receipt.checks.some((check) => check.required && (check.status !== "observed" || check.result !== "pass" || check.freshness !== "current"))) {
    issues.push("Required check proof is missing or not current.");
  }
  const identitySupplied = options.identity !== undefined;
  const buildObserved = receipt?.build.status === "observed" && typeof receipt.build.identity === "string";
  const versionOnlyIdentity = buildObserved && isLegacyVersionOnlyApkIdentity(receipt!.build.identity!);
  if (versionOnlyIdentity) issues.push("Historical build identity is version-only and cannot verify the current package content.");
  let identityMatches: boolean | null = null;
  let identityStatus: ReceiptFieldStatus = "unavailable";
  if (buildObserved && identitySupplied) {
    identityMatches = !versionOnlyIdentity && receipt!.build.identity === options.identity;
    identityStatus = identityMatches ? "observed" : "unverified";
    if (!identityMatches && !versionOnlyIdentity) issues.push("Build identity does not match the independently supplied identity.");
  } else if (buildObserved && !versionOnlyIdentity) {
    identityStatus = "observed";
  } else if (receipt) {
    issues.push("Historical build identity is unavailable or unverified.");
  }
  if (receipt && !identitySupplied) issues.push("Independent build identity was not supplied.");
  const valid = validation.digest !== "invalid" && Boolean(receipt);
  const verified = valid && validation.digest === "ok" && issues.length === 0 && identitySupplied && identityMatches === true;
  return {
    protocol: TASK_COMPLETION_RECEIPT_PROTOCOL,
    valid,
    verified,
    status: !valid ? "invalid" : verified ? "verified" : revision.sha ? "unverified" : "unavailable",
    issues: [...new Set(issues)],
    digest: validation.digest,
    revision: { requested: options.revision, resolvedSha: revision.sha, status: revision.sha ? "observed" : "unavailable" },
    identity: {
      supplied: identitySupplied,
      status: identityStatus,
      receiptStatus: receipt ? receipt.build.status : "invalid",
      receiptValue: receipt?.build.identity ?? null,
      matches: identityMatches,
    },
    contract: { localHash, matches: contractMatches },
    candidate: { reviewedSha: receipt?.candidate.reviewedSha ?? null, relation: candidateRelation },
    review: { status: receipt?.review.status ?? "invalid", stale: reviewStale },
    gate: { status: receipt?.gate.status ?? "invalid", passed: receipt?.gate.status === "pass" },
    warnings,
  };
}

export function renderTaskCompletionReceipt(receipt: TaskCompletionReceipt): string {
  return `${JSON.stringify(receipt, null, 2)}\n`;
}

export function renderTaskReceiptCheck(result: ReceiptCheckResult, json = false): string {
  if (json) return `${JSON.stringify(result, null, 2)}\n`;
  return [
    `Receipt check: ${result.status}`,
    `Digest: ${result.digest}`,
    `Revision: ${result.revision.resolvedSha ?? "unavailable"} (${result.revision.status})`,
    `Contract: ${result.contract.matches ? "match" : "mismatch"} (${result.contract.localHash ?? "unavailable"})`,
    `Candidate reviewed SHA relation: ${result.candidate.relation}`,
    `Build identity: receipt=${result.identity.receiptStatus} supplied=${result.identity.supplied ? result.identity.status : "none"} matches=${result.identity.matches ?? "unknown"}`,
    `Review: ${result.review.status} stale=${result.review.stale}`,
    `Gate: ${result.gate.status}`,
    ...(result.warnings.length > 0 ? ["Warnings:", ...result.warnings.map((warning) => `  - ${warning}`)] : []),
    ...(result.issues.length > 0 ? ["Issues:", ...result.issues.map((issue) => `  - ${issue}`)] : []),
    "",
  ].join("\n");
}
