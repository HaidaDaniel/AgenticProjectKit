import { createHash, randomUUID } from "node:crypto";
import type { TaskDiagnosticSnapshot } from "./diagnostics.js";
import { appendRunLog, requireAgent, listAgents, readAuthoritativeRunLog, readRunLog, type RunLogEvent } from "../agents/index.js";
import { observedExecFile } from "../perf/index.js";
import { lifecycleGitArgs, lifecycleGitEnvironment, readLifecycleTextFiles, type LifecycleSourceDiscovery } from "../repository/lifecycle-sources.js";
import { withLifecycleAdmission } from "../repository/lifecycle-publication.js";
import { listWorkerSessions, readActiveWorkerSession } from "../work/session.js";
import { readTaskReservation, reservationCheckoutBinding } from "../workspaces/reservations.js";
import { currentApkIdentity } from "./apk-verification.js";
import { withCommonTaskLock } from "./common-lock.js";
import { appendTaskEvidence, normalizeEvidenceRecord, readTaskEvidenceWithSources, TASK_EVIDENCE_PATH,
  type TaskEvidenceRecord as Row, type TaskEvidenceCandidateSubject as Subject } from "./evidence.js";
import type { TaskCompletionGateResult as Gate, TaskGateVerification } from "./gate.js";
import { getTaskVerification, verificationEvidenceType, readTaskBaselineHistory, taskContractSnapshot, verifyTaskFileScope, type ProjectTask } from "./index.js";
import { resolveTaskPolicy } from "./policy.js";
import { readVerificationRunRecords, type VerificationRunRecord } from "./verification-runs.js";

type Options = { rootDirectory: string; taskDirectory: string; taskId: string };
type Approval = { actor: string; owner: string; reason: string; approval: string; expect: string; exclusiveBuild: string };
type Phase = "fix" | "fix-issued" | "verify" | "review" | "review-issued" | "passed" | "blocked";
export interface Continuation {
  phase: Phase;
  reason: string;
  decisionId?: string;
  runId?: string;
  agent?: string;
  digest?: string;
  objection?: string;
}

// Keep the legacy gate and worker wire formats unchanged.
export const continuation = Symbol("review-continuation");
export const continuationPreflight = Symbol("review-continuation-preflight");

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error("Review continuation: " + reason);
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function same(a: Partial<Subject>, b: Subject) {
  return a.repository === "git" && b.repository === "git" && a.baselineId === b.baselineId
    && a.headSha === b.headSha && a.candidateId === b.candidateId && a.worktreeId === b.worktreeId;
}

async function git(root: string, ...args: string[]) {
  return (await observedExecFile("git", lifecycleGitArgs(args), {
    cwd: root, env: lifecycleGitEnvironment(), maxBuffer: 2 * 1024 * 1024, timeout: 10000,
  })).stdout;
}

async function claimBinding(root: string, task: ProjectTask) {
  const reservation = await readTaskReservation(root, task.id);
  const branch = (await git(root, "symbolic-ref", "HEAD")).trim();
  check(reservation && reservation.owner === task.owner && (await reservationCheckoutBinding(root, reservation)).invoking
    && (!reservation.branch || branch === "refs/heads/" + reservation.branch), "wrong reservation, checkout or owner");
  return hash([branch, reservation]);
}

async function materialRepair(root: string, task: ProjectTask, before: Subject, after: Subject, card: string) {
  check(before.headSha && after.headSha && before.baselineId === after.baselineId
    && after.candidateId !== before.candidateId && after.headSha !== before.headSha, "a new committed repair is required");
  const parents = (await git(root, "rev-list", "--parents", "-1", after.headSha)).trim();
  check(parents === after.headSha + " " + before.headSha, "expected one direct repair commit");
  const raw = await git(root, "diff-tree", "--no-commit-id", "-r", "--no-renames", "-z", "--raw",
    before.headSha, after.headSha);
  const parts = raw.split("\0");
  const files: string[] = [];
  let material = false;
  for (let i = 0; i < parts.length - 1; i += 2) {
    const path = parts[i + 1];
    const [, , oldBlob, newBlob] = parts[i].split(" ");
    check(path && !path.includes("\ufffd") && oldBlob && newBlob, "ambiguous repair diff");
    if (path === card || path === "docs/progress.md" || /^(?:\.agentic|\.tasks)\//.test(path)) continue;
    files.push(path);
    if (oldBlob !== newBlob) material = true;
  }
  const scope = verifyTaskFileScope(task, files);
  check(material && !scope.outOfScopeFiles.length && !scope.forbiddenTouchedFiles.length, "material in-scope repair required");
}

async function clean(root: string, subject: Subject) {
  check(subject.repository === "git" && subject.headSha === (await git(root, "rev-parse", "HEAD")).trim()
    && !(await git(root, "status", "--porcelain", "--untracked-files=all")), "clean exact Git candidate required");
}

function validateApproval(actor: string, owner: string, reference: string, reason: string, agents: Set<string>) {
  check(/^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,119}$/.test(actor) && actor !== owner && !agents.has(actor)
    && agents.has(owner), "a distinct human project owner and registered recorder are required");
  check(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,159}$/.test(reference) && reason.trim() && reason.length <= 320
    && !/[\r\n]/.test(reason), "a compact approval reference and a reason are required");
}

// Local order is part of the proof. Merged journals can deduplicate identical
// copies across worktrees. The original checkout must retain each raw row once.
async function localHistory(root: string, id: string, records: Row[]) {
  const discovery = await readLifecycleTextFiles(root, TASK_EVIDENCE_PATH);
  const journals = discovery.files.filter(f => !f.source.preserved).map(f => ({
    source: f.source, ids: f.content.split("\n").filter(line => line.trim()).map(line => JSON.parse(line))
      .filter(row => row.taskId === id).map(row => row.id as string),
  })).filter(f => f.ids.length);
  check(discovery.complete && journals.length === 1, "need one original live journal");
  const [{ ids, source }] = journals;
  const byId = new Map(records.map(r => [r.id, r]));
  check(ids.length === records.length && new Set(ids).size === ids.length && ids.every(key => byId.has(key)),
    "missing, foreign or duplicate evidence");
  return { rows: ids.map(key => byId.get(key)!), source };
}

// Only continuation operations add a result digest. Existing worker
// and review events retain their historical text and interpretation.
export function continuationResultAudit(row: Row) {
  const marker = row.type === "review" ? `independent review ${row.result} (${row.runId})`
    : `worker ${row.workerRole} ${row.workerStatus}`;
  return row.runId.startsWith("work-cont-") ? marker + ": " + hash(row) : marker;
}

// An issuance is never proof of settlement. A terminal audit without
// evidence is equally insufficient to allow a second result.
function checkWorkerAudit(audits: RunLogEvent[], runId: string, actor: string, row?: Row) {
  const events = audits.filter(e => e.runId === runId && (e.event === "review" || e.event === "work"));
  const issued = events.filter(e => e.event === "work" && e.reason?.startsWith("worker package "));
  const terminal = events.filter(e => !issued.includes(e));
  check(issued.length === 1 && issued[0].outcome === "ok" && issued[0].agent === actor
    && terminal.length === (row ? 1 : 0), "missing or conflicting worker audit");
  if (!row) return;
  const [event] = terminal;
  check(event.task === row.taskId && event.agent === actor, "worker audit identity mismatch");
  if (row.type === "review") {
    check(event.event === "review" && event.outcome === "ok"
      && event.reason === continuationResultAudit(row), "review audit mismatch");
  } else {
    const expected = continuationResultAudit(row);
    check(event.event === "work" && event.outcome === (row.workerStatus === "completed" ? "ok" : "error")
      && (event.reason === expected || (!runId.startsWith("work-cont-") && event.reason?.startsWith(expected + ": "))),
    "worker result audit mismatch");
  }
}

// The normal gate can select the newest row for a check. For this exception
// the underlying operation must also be unambiguous, including failed tries.
function reconcileChecks(task: ProjectTask, rows: Row[], runs: VerificationRunRecord[], audits: RunLogEvent[]) {
  const contract = getTaskVerification(task);
  const seen = new Set<string>();
  for (const row of rows) {
    const key = JSON.stringify([row.runId, row.checkId]);
    const spec = contract.find(c => c.id === row.checkId);
    check(spec && !seen.has(key) && row.subject.taskId === task.id && row.subject.runId === row.runId
      && !row.workerRole && row.type === verificationEvidenceType(spec) && row.command === spec.command
      && row.profile === spec.profile && row.apkOperation === spec.apkOperation && row.artifact === spec.artifact
      && row.evidence === (spec.evidenceRef ?? spec.evidence), "duplicate or substituted verification check");
    seen.add(key);
    const events = runs.filter(v => v.runId === row.runId);
    const [begin, end] = events;
    check(events.length === 2 && begin.event === "started" && end.event === "terminal"
      && begin.time <= row.time && row.time <= end.time && events.every(v => v.owner === row.agent
        && v.agent?.id === row.agent && v.checkout && same(v.checkout, row.subject)), "unproven verification history");
    const log = audits.filter(e => e.runId === row.runId);
    const pass = end.outcome === "pass";
    check((pass || end.outcome === "fail") && (!pass || !spec.required || row.result !== "fail")
      && log.length === 1 && log[0].event === "verify" && log[0].task === task.id && log[0].agent === row.agent
      && log[0].outcome === (pass ? "ok" : "error") && log[0].reason === end.reason
      && end.reason === `verify ${pass ? "passed" : "failed"} (${row.runId})`, "conflicting verification audit");
  }
}

function reconcileGrants(task: ProjectTask, prior: Row[], reviews: Row[], audits: RunLogEvent[]) {
  const budget = resolveTaskPolicy(task).requirements.reviewBudget;
  check(budget, "missing ordinary budget");
  const grants = prior.filter(r => r.type === "human-decision");
  for (const row of grants) {
    const log = audits.filter(e => e.runId === row.runId);
    check(row.decision === "grant-review-passes" && row.gateEligible && row.result === "pass"
      && row.subject.taskId === task.id && row.subject.runId === row.runId && row.actor && row.summary
      && row.trustModel === "operator-asserted" && reviews.some(r => same(row.subject, r.subject))
      && log.length === 1 && log[0].event === "review" && log[0].agent === row.agent && log[0].outcome === "ok"
      && log[0].reason === `human decision grant-review-passes actor=${row.actor} (operator-asserted)`,
    "unproven historical grant");
  }
  for (const [index, review] of reviews.entries()) {
    if (index < budget.maxReviewPasses) continue;
    const issuance = audits.find(e => e.runId === review.runId && e.event === "work");
    const granted = grants.filter(g => issuance && g.time <= issuance.time && prior.indexOf(g) < prior.indexOf(review)
      && same(g.subject, review.subject)).reduce((n, g) => n + (g.reviewBudgetGrant ?? 0), 0);
    check(index < budget.maxReviewPasses + granted, "missing candidate grant at review issuance");
  }
}

async function historyBinding(root: string, task: ProjectTask, prior: Row[], agents: Set<string>, decision?: Row) {
  const reviews = prior.filter(r => r.type === "review");
  const last = reviews.at(-1);
  check(last && reviews.length === 10 && new Set(reviews.map(r => r.runId)).size === 10
    && new Set(reviews.map(r => r.subject.headSha)).size === 10, "need ten distinct rejected revisions");
  const claims = await readTaskBaselineHistory(root, task.id);
  const claim = claims.at(-1);
  check(claim && claim.phase === "claim" && claim.owner === task.owner
    && claim.time <= last.time && claims.some(c => c.baselineId === last.subject.baselineId), "claim changed");
  const sessions = [];
  const required = getTaskVerification(task).filter(c => c.required);
  for (const row of reviews) {
    const activeClaim = claims.filter(c => c.time <= row.time).at(-1);
    check(activeClaim && activeClaim.phase === "claim" && row.agent !== activeClaim.owner
      && row.gateEligible && row.result === "changes_requested" && row.reviewer === row.agent
      && row.subject.runId === row.runId && row.agent !== task.owner && agents.has(row.agent)
      && row.subject.taskId === task.id && row.subject.baselineId === last.subject.baselineId
      && row.subject.repository === "git" && row.workerRole === "review", "incomplete independent objections");
    check(required.every(c => prior.some(r => r.checkId === c.id && r.time <= row.time
      && r.gateEligible && r.result === "pass" && same(r.subject, row.subject))), "missing original verification");
  }
  const earlierOpen: string[] = [];
  const audits = await readAuthoritativeRunLog(root);
  const ownership = audits.filter(e => e.task === task.id && e.outcome === "ok"
    && (e.event === "claim" || e.event === "release" || e.event === "block"));
  const transitions = claims.filter(c => c.phase !== "epoch");
  check(ownership.length === transitions.length && transitions.every((row, i) => {
    const event = ownership[i];
    const next = transitions[i + 1];
    return event.event === row.phase && event.agent === row.owner
      && event.state === (row.phase === "claim" ? "doing" : row.phase === "release" ? "todo" : "blocked")
      && event.time >= row.time && (!next || event.time <= next.time);
  }), "claim and handoff history disagrees with ownership audit");
  const inventory = (await listWorkerSessions(root)).filter(s => s.taskId === task.id && !s.runId.startsWith("work-cont-"));
  const priorAudits = audits.filter(e => e.task === task.id && e.runId && !e.runId.startsWith("work-cont-")
    && (e.event === "review" || (e.event === "work" && e.reason?.startsWith("worker "))));
  reconcileGrants(task, prior, reviews, priorAudits);
  for (const event of priorAudits) {
    if (event.event === "review") {
      check(prior.some(r => r.runId === event.runId && r.agent === event.agent
        && (r.type === "human-decision" || r.type === "review")), "missing review or grant evidence");
    } else check(inventory.some(s => s.runId === event.runId), "missing worker session");
  }
  check(prior.every(row => !row.workerRole || inventory.some(s => s.runId === row.runId)), "missing worker session");
  for (const session of inventory.sort((a, b) => a.runId.localeCompare(b.runId))) {
    check(session.state === "active", "incomplete session");
    const active = await readActiveWorkerSession(root, task.id, session.runId);
    const results = prior.filter(r => r.runId === active.runId);
    const [row] = results;
    if (row) {
      check(results.length === 1 && row.agent === active.owner && row.workerRole === active.role
        && row.subject.runId === active.runId, "mismatched worker result");
      if (active.role === "review") {
        const resource = active.workerPackage.provenance;
        check(same(resource, row.subject) && row.workerStatus === "changes_requested"
          && row.resourceCostClass === resource.resourceCostClass && row.resourceId === resource.resourceId
          && row.resourceFamily === resource.resourceFamily,
          "prior review session mismatch");
      } else if (row.workerCommitIds?.length) {
        check(row.subject.headSha && row.workerCommitIds.includes(row.subject.headSha), "prior worker output mismatch");
      }
    } else {
      check(active.owner !== task.owner && active.role === "implement"
        && active.activation.activatedAt < claim.time, "unsettled worker run");
      earlierOpen.push(session.runId);
    }
    checkWorkerAudit(priorAudits, active.runId, active.owner, row);
    sessions.push([active.owner, active.role, active.activation]);
  }
  const runs = await readVerificationRunRecords(root, task.id);
  // Freeze the entire history as observed before approval, including
  // checks after the tenth objection. A run without rows is ambiguous.
  const oldChecks = prior.filter(r => r.checkId);
  const priorRuns = runs.filter(r => !decision || r.time <= decision.time);
  const priorVerification = audits.filter(e => e.task === task.id && e.event === "verify"
    && (!decision || e.time <= decision.time));
  check([...priorVerification, ...priorRuns].every(e => oldChecks.some(c => c.runId === e.runId)),
    "unsettled verification or lost verification evidence");
  // Reconcile by exact run even if a conflicting terminal was added later.
  reconcileChecks(task, oldChecks, runs, audits);
  for (const review of reviews) {
    check(priorRuns.some(end => end.event === "terminal" && end.outcome === "pass" && end.time <= review.time
      && required.every(c => oldChecks.some(row => row.checkId === c.id && row.runId === end.runId
        && row.result === "pass" && row.gateEligible && same(row.subject, review.subject)))),
    "no successful verification run for objection");
  }
  const history = hash([taskContractSnapshot(task), claims, ownership, prior, sessions, priorRuns, priorAudits, priorVerification]);
  return { history, last, claim, runs, earlierOpen, audits };
}

function marker(row: Row, prior: string) {
  const { continuationDigest, ...payload } = row;
  check(row.type === "review-continuation" && row.runId === row.subject.runId
    && row.taskId === row.subject.taskId && continuationDigest === hash([prior, payload]), "invalid reservation chain");
}

type Stamp = Pick<Row, "profile" | "agent" | "resolvedApkIdentity" | "actor" | "summary" | "evidence"
  | "trustModel" | "reservedRunId" | "reservedPackageHash" | "evidenceSet">;

async function appendMarker(root: string, subject: Subject, stamp: Stamp, prior: string) {
  const runId = "continuation-" + randomUUID();
  const row = {
    id: "evidence-" + randomUUID(), taskId: subject.taskId, runId,
    gateEligible: false, type: "review-continuation" as const, result: "pending" as const,
    time: new Date().toISOString(), subject: { ...subject, runId }, ...stamp,
  };
  const normalized = normalizeEvidenceRecord({ ...row, continuationDigest: "pending" });
  delete normalized.continuationDigest;
  const payload = normalized;
  return appendTaskEvidence(root, { ...row, continuationDigest: hash([prior, payload]) }, {
    conflictsWith: other => other.type === row.type && other.profile === row.profile,
    conflictMessage: "Continuation already reserved.",
  });
}

export function hasContinuation(records: Row[]) {
  return records.some(r => r.type === "review-continuation" || r.continuationDigest || r.runId.startsWith("continuation-")
    || r.runId.startsWith("work-cont-"));
}

// Evidence, issuance and audit are separate writes. Losing the entire
// evidence suffix must not make an exhausted claim ordinary again.
function continuationAudit(event: RunLogEvent, id: string) {
  return event.task === id && (event.runId?.startsWith("work-cont-") || event.runId?.startsWith("continuation-"));
}

// A scope calculation can inspect hundreds of unrelated completions.
// Index the non-evidence witnesses once within the same observation.
export async function continuationTasks(root: string, audits: RunLogEvent[], inventory?: LifecycleSourceDiscovery,
  snapshot?: TaskDiagnosticSnapshot): Promise<ReadonlySet<string>> {
  const ids = new Set<string>();
  for (const audit of audits) {
    if (audit.task && continuationAudit(audit, audit.task)) ids.add(audit.task);
  }
  const sessions = await (snapshot?.memo(root, "worker-sessions", async () =>
    listWorkerSessions(root, await snapshot.lifecycleSources(root))) ?? listWorkerSessions(root, inventory));
  for (const session of sessions) {
    if (session.runId.startsWith("work-cont-")) ids.add(session.taskId);
  }
  return ids;
}

async function hasTrail(root: string, id: string, records: Row[], snapshot?: TaskDiagnosticSnapshot) {
  if (hasContinuation(records)) return true;
  // Discovery can only raise a hold. Reuse the diagnostic journal view
  // without applying today's ownership rules to an ordinary completion.
  // Actual issuance and continuation proof require the full history below.
  const audits = await readRunLog(root, snapshot);
  return (await continuationTasks(root, audits, undefined, snapshot)).has(id);
}

export async function hasActiveContinuation(root: string, taskId: string) {
  return hasTrail(root, taskId, (await readTaskEvidenceWithSources(root, taskId)).records);
}

async function reservation(root: string, row: Row, role: "fix" | "review", prior: string, subject: Subject) {
  marker(row, prior);
  check(row.profile === role && row.reservedRunId && row.reservedRunId.startsWith("work-cont-") && same(row.subject, subject),
    "wrong " + role + " reservation");
  const session = await readActiveWorkerSession(root, row.taskId, row.reservedRunId);
  check(session.owner === row.agent && session.role === role && session.packageHash === row.reservedPackageHash
    && same(session.workerPackage.provenance, subject), "reserved session mismatch");
  return session;
}

type Evaluation = {
  root: string; task: ProjectTask; subject: Subject; records: Row[]; agents: Set<string>;
  verification: TaskGateVerification[]; passes: number; historical: boolean;
  selectedId?: string; frontierAvailable: boolean; clear: boolean; snapshot?: TaskDiagnosticSnapshot;
};

export async function inspectContinuation(input: Evaluation): Promise<Continuation | undefined> {
  // Unknown discovery is an unavailable diagnostic, not evidence that
  // a continuation exists or an instruction to involve the operator.
  if (!await hasTrail(input.root, input.task.id, input.records, input.snapshot)) return;
  try {
    return await evaluate(input);
  } catch (error) {
    return { phase: "blocked", reason: error instanceof Error ? error.message : "unproven continuation" };
  }
}

async function evaluate(input: Evaluation): Promise<Continuation> {
  const { task, subject, agents, verification, historical } = input;
  check(task.state === (historical ? "done" : "review"), "inactive claim");
  const { rows: all, source } = await localHistory(input.root, task.id, input.records);
  check(historical || source.current, "wrong original checkout");
  const root = source.root;
  const completions = all.filter(r => r.type === "completion");
  check(completions.length <= 1 && (!historical || completions.length === 1), "ambiguous completion");
  const completion = completions[0];
  const rows = completion ? all.slice(0, all.indexOf(completion)) : all;
  const start = rows.findIndex(r => r.type === "review-continuation");
  check(start >= 0, "missing authorization");
  const prior = rows.slice(0, start);
  check(!hasContinuation(prior), "prior continuation");
  const reserved = new Set(rows.filter(r => r.type === "review-continuation").map(r => r.reservedRunId));
  for (const session of await listWorkerSessions(root)) {
    if (session.taskId === task.id && session.activated && session.runId.startsWith("work-cont-")) {
      check(reserved.has(session.runId), "missing worker reservation");
    }
  }
  const { history, last, claim, runs, audits } = await historyBinding(root, task, prior, agents, rows[start]);
  check(!audits.some(e => e.task === task.id && e.runId?.startsWith("work-cont-") && !reserved.has(e.runId)),
    "audit without worker reservation");
  const pinnedRuns = new Set(rows.map(r => r.runId));
  check(!all.slice(rows.length).some(r => pinnedRuns.has(r.runId) || r.type === "review-continuation"
    || r.runId.startsWith("work-cont-")), "conflicting evidence after completion");
  const [decision, repair, fixed, ...tail] = rows.slice(start);
  const binding = decision.evidenceSet?.[1];
  const build = decision.resolvedApkIdentity;
  check(build && binding && decision.evidenceSet?.[0] === last.id && decision.profile === "authorize"
    && decision.agent === task.owner && decision.trustModel === "operator-asserted"
    && same(decision.subject, last.subject) && decision.time >= last.time, "authorization mismatch");
  const approvals = audits.filter(e => e.task === task.id && e.runId?.startsWith("continuation-"));
  check(approvals.length === 1 && approvals[0].runId === decision.runId && approvals[0].agent === task.owner
    && approvals[0].event === "work" && approvals[0].outcome === "ok"
    && approvals[0].reason === "review continuation " + decision.continuationDigest, "missing or conflicting authorization audit");
  validateApproval(decision.actor ?? "", task.owner, decision.evidence ?? "", decision.summary ?? "", agents);
  marker(decision, hash([history, binding, build]));
  if (!historical) {
    check(build === await currentApkIdentity() && binding === await claimBinding(root, task), "build or checkout changed");
    await clean(root, subject);
  }
  const base = { decisionId: decision.id, objection: last.runId };
  const pending = (phase: Phase, row?: Row): Continuation => {
    check(!completion && input.passes === 10 && input.frontierAvailable, "unexpected completion or usage");
    return { ...base, phase, reason: "one authorized repair", runId: row?.reservedRunId, agent: row?.agent,
      digest: hash(rows) };
  };
  if (!repair) {
    check(input.clear && same(subject, last.subject) && input.selectedId === last.id, "rejected candidate or admission changed");
    return pending("fix");
  }
  const fix = await reservation(root, repair, "fix", hash([...prior, decision]), last.subject);
  check(fix.owner === task.owner && fix.workerPackage.handoff?.fromRunId === last.runId, "wrong repair handoff");
  checkWorkerAudit(audits, fix.runId, fix.owner, fixed);
  if (!fixed) return pending("fix-issued", repair);
  check(fixed.type === "report" && !fixed.gateEligible && fixed.workerRole === "fix"
    && fixed.runId === fix.runId && fixed.subject.runId === fix.runId && fixed.agent === task.owner
    && fixed.result === "pass" && fixed.workerStatus === "completed" && same(fixed.subject, subject)
    && fixed.workerCommitIds?.length === 1 && fixed.workerCommitIds[0] === subject.headSha,
    "repair failed or frozen candidate changed");
  await materialRepair(root, task, last.subject, subject, claim.taskFile);
  const hold = tail.find(r => r.type === "review-continuation");
  const checks = hold ? tail.slice(0, tail.indexOf(hold)) : tail;
  const contract = new Map(getTaskVerification(task).map(c => [c.id, c]));
  check(checks.every(r => {
    const spec = r.checkId ? contract.get(r.checkId) : undefined;
    // Optional checks give no credit. An unexecuted one has no build to
    // attest and a hosted one is never gate eligible in a local run.
    const unexecuted = !spec?.required && r.result === "unavailable" && !r.resolvedApkIdentity;
    // A settled failure can leave the tree dirty or stop before the build is
    // resolved. It proves nothing, so the same clean commit may be rechecked.
    const failed = runs.some(v => v.runId === r.runId && v.event === "terminal" && v.outcome === "fail");
    return spec && same(r.subject, subject) && r.subject.runId === r.runId && r.agent === task.owner && !r.workerRole
      && (r.gateEligible || failed || (!spec.required && spec.environment === "ci"))
      && (r.resolvedApkIdentity === build || unexecuted || (failed && !r.resolvedApkIdentity));
  }), "unexpected repair evidence");
  reconcileChecks(task, checks, runs, audits);
  const duringRepair = (time: string) => time > decision.time && (!completion || time <= completion.time);
  const repairRuns = runs.filter(r => duringRepair(r.time));
  const repairAudits = audits.filter(e => e.task === task.id && e.event === "verify" && duringRepair(e.time));
  const required = getTaskVerification(task).filter(c => c.required);
  check(repairRuns.every(event => event.time >= fixed.time
    && required.every(spec => checks.some(c => c.runId === event.runId && c.checkId === spec.id)))
    && repairAudits.every(e => checks.some(c => c.runId === e.runId)), "lost repair verification evidence");
  const proofs = verification.map(v => checks.find(r => r.id === v.evidenceId && r.checkId === v.checkId));
  if (!hold && (!verification.length || verification.some(v => v.freshness !== "current" || v.result !== "pass")
    || proofs.some(p => !p))) return pending("verify");
  const run = proofs[0]?.runId;
  const verificationEvents = runs.filter(r => r.runId === run);
  const [begin, end] = verificationEvents;
  check(input.clear && run && proofs.every(p => p?.result === "pass" && p.runId === run)
    && verificationEvents.length === 2 && begin.event === "started" && begin.time >= fixed.time
    && end.event === "terminal" && end.outcome === "pass"
    && verificationEvents.every(e => e.owner === task.owner && e.agent?.id === task.owner && e.checkout && same(e.checkout, subject)),
    "fresh full verification of the repair is required");
  if (!hold) return pending("review");
  const review = await reservation(root, hold, "review", hash(rows.slice(0, rows.indexOf(hold))), subject);
  const resource = review.workerPackage.provenance;
  check(review.owner !== task.owner && agents.has(review.owner) && hold.time >= end.time
    && !(await readTaskBaselineHistory(root, task.id)).some(c => c.owner === review.owner)
    && !prior.some(r => r.agent === review.owner && (r.workerRole === "implement" || r.workerRole === "fix"))
    && resource.resourceCostClass !== "scarce-frontier", "independent review required");
  const results = rows.slice(rows.indexOf(hold) + 1);
  checkWorkerAudit(audits, review.runId, review.owner, results[0]);
  if (!results.length) return pending("review-issued", hold);
  const [result] = results;
  check(results.length === 1 && input.passes === 11 && result.type === "review"
    && result.id === input.selectedId && result.runId === review.runId && result.subject.runId === review.runId
    && result.agent === review.owner && result.reviewer === review.owner && result.gateEligible
    && result.assuranceLevel === "independent" && result.resourceId === resource.resourceId
    && result.resourceFamily === resource.resourceFamily && result.resourceCostClass === resource.resourceCostClass
    && (result.workerRole === undefined || result.workerRole === "review")
    && (result.workerProtocol === undefined || result.workerProtocol === "apk-worker-v1")
    && (result.workerStatus === undefined || result.workerStatus === "completed")
    && same(result.subject, subject) && result.result === "pass", "reserved review spent without a resolving pass");
  const digest = hash([rows, repairRuns, repairAudits, fix.activation, review.activation]);
  check(!completion || completion.continuationDigest === digest, "completion binding changed");
  return { ...base, phase: "passed", reason: "one repair and independent pass", runId: review.runId, digest };
}

export async function reserveContinuation(root: string, gate: Gate, role: string, agent: string,
  runId: string, packageHash: string) {
  const state = gate[continuation];
  if (!state) return;
  check((role === "fix" || role === "review") && state.phase === role && state.digest, "no available " + role);
  await appendMarker(root, gate.subject, { profile: role, agent, reservedRunId: runId, reservedPackageHash: packageHash },
    state.digest);
}

export async function requireRepairOutput(rootDirectory: string, taskDirectory: string, task: ProjectTask,
  runId: string, subject: Subject, commits: string[] | undefined, completed: boolean) {
  if (!await hasActiveContinuation(rootDirectory, task.id)) {
    check(!runId.startsWith("work-cont-"), "missing continuation authority");
    return;
  }
  const { evaluateTaskCompletionGate } = await import("./gate.js");
  const gate = await evaluateTaskCompletionGate({ rootDirectory, taskDirectory, taskId: task.id });
  const state = gate[continuation];
  check(state?.phase === "fix-issued" && state.runId === runId && same(gate.subject, subject), "wrong repair run");
  if (completed) {
    check(commits?.length === 1 && commits[0] === subject.headSha && gate.comparisonKnown
      && !gate.outOfScopeFiles.length && !gate.forbiddenTouchedFiles.length, "commit the exact in-scope repair first");
    const { records } = await readTaskEvidenceWithSources(rootDirectory, task.id);
    const decision = records.find(r => r.id === state.decisionId);
    const claim = (await readTaskBaselineHistory(rootDirectory, task.id)).at(-1);
    check(decision && claim, "missing authorization or claim");
    await materialRepair(rootDirectory, task, decision.subject, subject, claim.taskFile);
  }
}

export async function reviewContinuation(options: Options, approval?: Approval) {
  const { rootDirectory: root, taskDirectory, taskId } = options;
  const { evaluateTaskCompletionGate } = await import("./gate.js");
  const { findTaskFile, loadTaskFile } = await import("./index.js");
  const { withTaskReviewBudgetLock } = await import("./review.js");
  const inspect = async () => {
    const { task } = await loadTaskFile(await findTaskFile(root, taskId, taskDirectory));
    const gate = await evaluateTaskCompletionGate(options);
    const state = gate[continuation];
    const protocol = "apk-review-continuation-v1";
    if (state) {
      check(!approval, "already authorized or spent");
      return { protocol, taskId, ...state, subject: gate.subject, budget: gate.review.budget, passed: gate.passed };
    }
    const budget = gate.review.budget;
    check(task.state === "review" && budget?.passesUsed === 10 && budget.effectiveMaxReviewPasses === 10
      && budget.exhausted && !budget.frontierExhausted && gate.policy.requirements.independentReview
      && gate.review.outcome === "changes_requested" && gate.review.freshness === "current" && !gate.passed,
    "expected active unresolved 10/10 independent review");
    const required = getTaskVerification(task).filter(c => c.required);
    check(gate.policy.requirements.assurance !== "diverse" && gate.comparisonKnown && !gate.forbiddenTouchedFiles.length && !gate.outOfScopeFiles.length
      && !gate.policy.blockers.length && gate.verification.length && required.every(c =>
        c.type === "automated" && c.environment === "local")
      && gate.verification.every(c => c.result === "pass" && c.freshness === "current"), "local verified candidate required");
    const { records, complete } = await readTaskEvidenceWithSources(root, taskId);
    check(complete && !hasContinuation(records), "incomplete history or prior authorization");
    const { rows: prior, source } = await localHistory(root, taskId, records);
    check(source.current && !prior.some(r => r.type === "completion"), "wrong checkout or completed claim");
    const agents = new Set((await listAgents(root)).map(agent => agent.id));
    const { last, history, earlierOpen, audits } = await historyBinding(root, task, prior, agents);
    check(last.id === gate.review.evidenceId && same(last.subject, gate.subject), "stale final objection");
    const { resolveLatestHandoff } = await import("../work/index.js");
    const handoff = await resolveLatestHandoff(root, task, gate.subject);
    check(handoff?.fromRunId === last.runId, "unproven fix handoff");
    check(gate[continuationPreflight], "unresolved structural gate blockers");
    check(!audits.some(e => continuationAudit(e, taskId))
      && !(await listWorkerSessions(root)).some(s => s.taskId === task.id && s.runId.startsWith("work-cont-")),
      "unresolved continuation worker");
    await clean(root, gate.subject);
    const binding = await claimBinding(root, task);
    const build = await currentApkIdentity();
    const expected = hash([history, binding, build]);
    const plan = { protocol, taskId, owner: task.owner, build, expected, subject: gate.subject,
      objection: last.runId, evidenceId: last.id, budget, earlierOpen };
    if (!approval) return { ...plan, phase: "exhausted" };
    check(approval.expect === expected && approval.exclusiveBuild === build && approval.owner === task.owner,
      "stale plan, wrong recorder or unconfirmed exclusive build");
    const recorder = await requireAgent(root, approval.owner);
    validateApproval(approval.actor, approval.owner, approval.approval, approval.reason, agents);
    const row = await appendMarker(root, gate.subject, {
      profile: "authorize", agent: approval.owner, actor: approval.actor, summary: approval.reason, evidence: approval.approval,
      trustModel: "operator-asserted", resolvedApkIdentity: build, evidenceSet: [last.id, binding],
    }, expected);
    await appendRunLog(root, {
      event: "work", agent: recorder, task: taskId, runId: row.runId, state: task.state, outcome: "ok",
      reason: "review continuation " + row.continuationDigest,
    });
    return { ...plan, phase: "fix", decisionId: row.id };
  };
  return approval ? withLifecycleAdmission(root, () => withTaskReviewBudgetLock(root, taskId, () =>
    withCommonTaskLock(root, taskId, "review continuation", inspect))) : inspect();
}

// Foreign attribution uses the same sealed history without recursively
// evaluating another task's dependencies, which can include this task.
export async function proveForeignContinuation(root: string, task: ProjectTask, completion: Row, records: Row[],
  trails?: ReadonlySet<string>) {
  if (!hasContinuation(records)) {
    const found = trails ? trails.has(task.id) : await hasTrail(root, task.id, records);
    return !found;
  }
  const snapshot = completion.completionTimeSnapshot;
  if (!snapshot || !completion.continuationDigest) return false;
  const selected = records.filter(r => completion.evidenceSet?.includes(r.id));
  const verification: TaskGateVerification[] = getTaskVerification(task).filter(c => c.required).map(c => ({
    checkId: c.id, required: true, result: "pass", freshness: "current", reason: "selected at completion",
    evidenceId: selected.find(r => r.checkId === c.id)?.id,
  }));
  const result = await inspectContinuation({
    root, task: { ...task, state: "done" }, subject: completion.subject, records, agents: new Set(snapshot.agentIds),
    verification, passes: snapshot.reviewUsage.passesUsed, historical: true, clear: true,
    selectedId: selected.find(r => r.type === "review")?.id, frontierAvailable: false,
  });
  return result?.phase === "passed";
}
