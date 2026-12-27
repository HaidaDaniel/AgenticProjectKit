import { join } from "node:path";
import { readRunLog, type RunLogEvent } from "../agents/index.js";
import { withDiagnosticSnapshot } from "./diagnostics.js";
import { readTaskEvidenceWithSources, TASK_HUMAN_DECISIONS, type TaskEvidenceRecord } from "./evidence.js";
import {
  findTaskFile, getTaskVerification, loadTaskFile, readMergedTaskBaselineHistory, type ProjectTask, type TaskClaimBaseline,
} from "./index.js";
import { readVerificationRunRecords, VERIFICATION_RUNS_PATH, type VerificationRunRecord } from "./verification-runs.js";

const MAX_ROWS = 60;
type TimelineInputs = {
  task: Pick<ProjectTask, "id" | "state">;
  checkIds: readonly string[];
  transitions: readonly Pick<RunLogEvent, "time" | "state" | "runId" | "outcome" | "event">[];
  runs: readonly Pick<VerificationRunRecord, "runId" | "event" | "time" | "endTime" | "outcome" | "checkout">[];
  baselines: readonly Pick<TaskClaimBaseline, "phase" | "time" | "headSha">[];
  evidence: readonly Pick<TaskEvidenceRecord, "type" | "time" | "result" | "decision" | "subject" | "workerRole" | "checkId" | "gateEligible">[];
  evidenceComplete: boolean;
  baselinesComplete: boolean;
};

type TimelineEvent = {
  source: "local-run" | "baseline" | "evidence" | "transition";
  phase: string;
  at: string | null;
  result?: string;
  checkId?: string;
  diagnostic?: boolean;
  headSha: string | null;
  end?: string | null;
  durationMs?: number | null;
};

function iso(value?: string): string | null {
  if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return null;
  // Date.parse normalizes impossible dates (e.g. April 31) and 24:00.
  const day = value.slice(0, 10);
  const midnight = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== day ||
      Number(value.slice(11, 13)) > 23) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function revision(value?: string) {
  return value && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value) ? value : null;
}

function unionMs(intervals: [number, number][]) {
  if (!intervals.length) return null;
  let total = 0;
  let through = -Infinity;
  for (const [start, end] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, end - Math.max(start, through));
    through = Math.max(through, end);
  }
  return total;
}

/** Project recorded facts only. Timing metrics cover this checkout's run journal. */
export function projectTaskTimeline(input: TimelineInputs) {
  const events: TimelineEvent[] = input.baselines.map(row => ({
    source: "baseline", phase: row.phase ?? "claim", at: iso(row.time), headSha: revision(row.headSha),
  }));
  for (const transition of input.transitions) {
    // Recorded review verdicts and human decisions also use the review event
    // but carry a run ID and already have their own evidence row.
    if (transition.outcome !== "ok" || transition.runId !== undefined) continue;
    const phase = transition.event === "review" && transition.state === "review" ? "entered-review"
      : transition.event === "cancel" && transition.state === "canceled" ? "canceled" : undefined;
    // canonicalRunEvent substitutes the epoch for missing legacy timestamps.
    const at = transition.time === "1970-01-01T00:00:00.000Z" ? null : iso(transition.time);
    if (phase) events.push({ source: "transition", phase, at, headSha: null });
  }
  const intervals: [number, number][] = [];
  const outcomes = { pass: 0, fail: 0, interrupted: 0, unsettled: 0 };
  const terminals = new Map(input.runs.filter(r => r.event === "terminal").map(r => [r.runId, r]));
  const starts = new Set<string>();
  for (const start of input.runs) {
    if (start.event !== "started") continue;
    if (starts.has(start.runId)) throw new Error("Ambiguous verification start.");
    starts.add(start.runId);
    const terminal = terminals.get(start.runId);
    const result = terminal?.outcome ?? "unsettled";
    outcomes[result]++;
    const at = iso(start.time);
    // Recovery time can be hours after a crash. Never attribute that gap to execution.
    const end = result === "pass" || result === "fail" ? iso(terminal?.endTime) : null;
    const known = at && end && Date.parse(end) >= Date.parse(at);
    if (known) intervals.push([Date.parse(at), Date.parse(end)]);
    events.push({
      source: "local-run", phase: "verify", at, result, headSha: revision(start.checkout?.headSha),
      end: known ? end : null, durationMs: known ? Date.parse(end) - Date.parse(at) : null,
    });
  }
  const knownChecks = new Set(input.checkIds.filter(id => /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}$/.test(id)));
  for (const record of input.evidence) {
    const decision = TASK_HUMAN_DECISIONS.find(item => item === record.decision);
    // Worker reports are diagnostic milestones, even if their role was verify.
    const phase = record.type === "human-decision" ? decision ?? "human-decision"
      : record.type === "report" && record.workerRole ? "worker-report" : record.type;
    events.push({
      ...(record.checkId && knownChecks.has(record.checkId) ? { checkId: record.checkId } : {}),
      diagnostic: record.gateEligible !== true,
      source: "evidence", phase, result: record.result, at: iso(record.time), headSha: revision(record.subject.headSha),
    });
  }
  events.sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
  return {
    protocol: "apk-task-timeline-v1" as const, taskId: input.task.id, state: input.task.state,
    coverage: {
      verification: "current-checkout" as const, baselinesComplete: input.baselinesComplete,
      evidenceComplete: input.evidenceComplete, omittedEvents: Math.max(0, events.length - MAX_ROWS),
      undatedEvents: events.filter(event => !event.at).length,
    },
    verification: {
      attempts: starts.size, outcomes, knownDurations: intervals.length, unknownDurations: starts.size - intervals.length,
      observedWallMs: unionMs(intervals),
    },
    unmeasured: ["human-work", "operator-wait", "hosted-ci-duration", "integration"],
    events: events.slice(-MAX_ROWS),
  };
}

export async function readTaskTimeline(root: string, taskId: string) {
  if (!/^\d{4,}$/.test(taskId)) throw new Error("Expected a task ID of at least four digits.");
  return withDiagnosticSnapshot(root, undefined, async snapshot => {
    const path = await findTaskFile(root, taskId, snapshot.taskDirectory, snapshot);
    const { task } = await loadTaskFile(path, snapshot);
    if (task.id !== taskId) throw new Error("Task ID mismatch.");
    await snapshot.watchInput(root, join(root, VERIFICATION_RUNS_PATH));
    const runs = await readVerificationRunRecords(root, task.id);
    const transitions = (await readRunLog(root, snapshot)).filter(event => event.task === task.id);
    const baselines = await readMergedTaskBaselineHistory(root, task.id, snapshot);
    const evidence = await readTaskEvidenceWithSources(root, task.id, snapshot);
    return projectTaskTimeline({
      task, runs, transitions, checkIds: getTaskVerification(task).map(check => check.id), baselines: baselines.records, evidence: evidence.records,
      baselinesComplete: baselines.complete, evidenceComplete: evidence.complete,
    });
  }).catch(() => {
    throw new Error("Task timeline unavailable. Check the task ID, checkout and local journals.");
  });
}

export function renderTaskTimeline(timeline: ReturnType<typeof projectTaskTimeline>): string {
  const { verification: v, coverage, events } = timeline;
  const wall = v.observedWallMs === null ? "unknown" : v.observedWallMs + " ms";
  const lines = [
    `Task ${timeline.taskId} (${timeline.state}) — recorded events`,
    `Local verification: ${v.attempts} attempts, ${v.outcomes.pass} passed, ${v.outcomes.fail} failed, ${v.outcomes.interrupted} interrupted, ${v.outcomes.unsettled} unsettled`,
    `Observed local verification wall time: ${wall} (${v.unknownDurations} unknown durations, overlaps counted once)`,
    "Local attempts cover this checkout only. Evidence and claim history may include other checkouts.",
  ];
  if (!coverage.baselinesComplete || !coverage.evidenceComplete) lines.push("Warning: incomplete lifecycle sources.");
  if (coverage.undatedEvents) lines.push(`Events without a reliable timestamp: ${coverage.undatedEvents}`);
  if (coverage.omittedEvents) lines.push(`Earlier events omitted: ${coverage.omittedEvents}`);
  if (!events.length) lines.push("No recorded events.");
  for (const event of events) {
    const elapsed = event.source === "local-run" ? (event.durationMs === null ? " (unknown duration)" : ` (${event.durationMs} ms)`) : "";
    lines.push([event.at ?? "unknown", event.source, event.phase, event.checkId, event.result,
      event.diagnostic ? "(diagnostic)" : "", event.headSha?.slice(0, 12)].filter(Boolean).join("  ") + elapsed);
  }
  lines.push("Human time, hosted CI duration and integration are unmeasured. Use task gate for current eligibility.");
  return lines.join("\n");
}
