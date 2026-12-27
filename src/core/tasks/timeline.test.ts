import assert from "node:assert/strict";
import { test } from "node:test";
import { projectTaskTimeline, renderTaskTimeline } from "./timeline.js";

type TimelineInputs = Parameters<typeof projectTaskTimeline>[0];
const emptyTimeline: TimelineInputs = {
  task: { id: "0001", state: "doing" }, checkIds: ["unit"], runs: [], baselines: [], evidence: [], transitions: [],
  evidenceComplete: true, baselinesComplete: true,
};
const timelineAt = (n: number) => new Date(n * 1000).toISOString();
const startTimelineRun = (runId: string, n: number) => ({ runId, event: "started" as const, time: timelineAt(n) });
const finishTimelineRun = (runId: string, n: number) => ({
  runId, event: "terminal" as const, time: timelineAt(n), endTime: timelineAt(n), outcome: "pass" as const,
});
const timelineSubject = {
  taskId: "0001", runId: "private-run", repository: "git" as const, worktreeId: "private-tree",
  headSha: "a".repeat(40), candidateId: "private-candidate", baselineId: "private-baseline",
};

test("task timeline counts a union of observed intervals and ignores interrupted and pending time", () => {
  const result = projectTaskTimeline({ ...emptyTimeline, runs: [
    startTimelineRun("one", 2), startTimelineRun("two", 4), startTimelineRun("three", 5), finishTimelineRun("three", 6),
    finishTimelineRun("one", 7), { ...finishTimelineRun("two", 8), outcome: "fail" },
    startTimelineRun("four", 10), finishTimelineRun("four", 11),
    startTimelineRun("crash", 12), { ...finishTimelineRun("crash", 3600), outcome: "interrupted" },
    startTimelineRun("pending", 3700),
  ] });
  assert.deepEqual(result.verification, {
    attempts: 6, outcomes: { pass: 3, fail: 1, interrupted: 1, unsettled: 1 },
    knownDurations: 4, unknownDurations: 2, observedWallMs: 7000,
  });
  assert.deepEqual(result.events.map(e => e.durationMs), [5000, 4000, 1000, 1000, null, null]);
  assert.equal(result.events.at(-2)?.end, null);
  assert.match(renderTaskTimeline(result), /7000 ms/);
});

test("task timeline never invents elapsed time from absent records, invalid times or a clock reversal", () => {
  const empty = projectTaskTimeline(emptyTimeline);
  assert.equal(empty.verification.observedWallMs, null);
  assert.match(renderTaskTimeline(empty), /No recorded events/);
  const reversed = projectTaskTimeline({ ...emptyTimeline, runs: [
    { ...startTimelineRun("invalid", 1), time: "2026-04-31T00:00:00Z" },
    { ...finishTimelineRun("invalid", 2), endTime: "2026-05-01T00:00:01Z" },
    startTimelineRun("reversed", 10), finishTimelineRun("reversed", 9), { ...startTimelineRun("bad", 1), time: "invalid" }, finishTimelineRun("bad", 9),
  ] });
  assert.equal(reversed.verification.observedWallMs, null);
  assert.equal(reversed.verification.unknownDurations, 3);
  assert.equal(reversed.coverage.undatedEvents, 2);
  assert.equal(projectTaskTimeline({ ...emptyTimeline, runs: [startTimelineRun("zero", 4), finishTimelineRun("zero", 4)] }).verification.observedWallMs, 0);
});

test("task timeline preserves separate decisions and diagnostics without free text or hidden actor data", () => {
  const row = { subject: timelineSubject, result: "pass" as const, time: timelineAt(9), gateEligible: true };
  const timeline = projectTaskTimeline({ ...emptyTimeline, evidenceComplete: false,
    baselines: [{ phase: "claim", time: timelineAt(1) }, { phase: "block", time: timelineAt(4) }, { phase: "claim", time: timelineAt(6) }],
    evidence: [
      { ...row, type: "ci", checkId: "unit" },
      { ...row, type: "review", result: "changes_requested" },
      { ...row, type: "human-decision", decision: "grant-review-passes" },
      { ...row, type: "human-decision", decision: "changes-required" },
      { ...row, type: "report", workerRole: "private-role", gateEligible: false, checkId: "private-check" },
      { ...row, type: "completion" },
    ] });
  assert.deepEqual(timeline.events.map(event => event.phase), [
    "claim", "block", "claim", "ci", "review", "grant-review-passes", "changes-required", "worker-report", "completion",
  ]);
  assert.equal(timeline.events[3].checkId, "unit");
  assert.match(renderTaskTimeline(timeline), /incomplete lifecycle sources/);
  assert.match(renderTaskTimeline(timeline), /diagnostic/);
  assert.doesNotMatch(JSON.stringify(timeline) + renderTaskTimeline(timeline), /private-/);
  assert.equal(timeline.verification.attempts, 0);
});

test("task timeline distinguishes entering review and canceling from recording a verdict", () => {
  const entry = { event: "review", state: "review", time: timelineAt(1), outcome: "ok" } as const;
  const report = projectTaskTimeline({ ...emptyTimeline, transitions: [
    entry, { ...entry, runId: "review-outcome" }, { ...entry, outcome: "error" },
    { event: "cancel", state: "canceled", time: timelineAt(3), outcome: "ok" },
  ], evidence: [{ subject: timelineSubject, type: "review", result: "changes_requested", time: timelineAt(2) }] });
  assert.deepEqual(report.events.map(row => row.phase), ["entered-review", "review", "canceled"]);
});

test("task timeline treats the legacy transition time fallback as unknown only in the run log", () => {
  const report = projectTaskTimeline({ ...emptyTimeline, transitions: [
    { event: "cancel", state: "canceled", time: timelineAt(0), outcome: "ok" },
  ], runs: [startTimelineRun("epoch", 0), finishTimelineRun("epoch", 1)] });
  assert.equal(report.coverage.undatedEvents, 1);
  assert.equal(report.events.find(e => e.phase === "canceled")?.at, null);
  assert.equal(report.verification.observedWallMs, 1000);
});

test("task timeline caps the displayed events without truncating totals", () => {
  const timeline = projectTaskTimeline({ ...emptyTimeline,
    runs: Array.from({ length: 64 }, (_, i) => [startTimelineRun(String(i), i), finishTimelineRun(String(i), i + 1)]).flat(),
  });
  assert.equal(timeline.events.length, 60);
  assert.equal(timeline.events[0].at, timelineAt(4));
  assert.equal(timeline.coverage.omittedEvents, 4);
  assert.equal(timeline.verification.observedWallMs, 64000);
});
