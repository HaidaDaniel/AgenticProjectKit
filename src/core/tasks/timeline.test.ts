import assert from "node:assert/strict";
import { test } from "node:test";
import { projectTaskTimeline, renderTaskTimeline } from "./timeline.js";

type Inputs = Parameters<typeof projectTaskTimeline>[0];
const base: Inputs = {
  task: { id: "0001", state: "doing" }, checkIds: ["unit"], runs: [], baselines: [], evidence: [],
  evidenceComplete: true, baselinesComplete: true,
};
const at = (n: number) => new Date(n * 1000).toISOString();
const start = (runId: string, n: number) => ({ runId, event: "started" as const, time: at(n) });
const finish = (runId: string, n: number) => ({
  runId, event: "terminal" as const, time: at(n), endTime: at(n), outcome: "pass" as const,
});
const subject = {
  taskId: "0001", runId: "private-run", repository: "git" as const, worktreeId: "private-tree",
  headSha: "a".repeat(40), candidateId: "private-candidate", baselineId: "private-baseline",
};

test("task timeline counts a union of observed intervals and ignores interrupted and pending time", () => {
  const result = projectTaskTimeline({ ...base, runs: [
    start("one", 2), start("two", 4), start("three", 5), finish("three", 6),
    finish("one", 7), { ...finish("two", 8), outcome: "fail" },
    start("four", 10), finish("four", 11),
    start("crash", 12), { ...finish("crash", 3600), outcome: "interrupted" },
    start("pending", 3700),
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
  const empty = projectTaskTimeline(base);
  assert.equal(empty.verification.observedWallMs, null);
  assert.match(renderTaskTimeline(empty), /No recorded events/);
  const reversed = projectTaskTimeline({ ...base, runs: [
    start("reversed", 10), finish("reversed", 9), { ...start("bad", 1), time: "invalid" }, finish("bad", 9),
  ] });
  assert.equal(reversed.verification.observedWallMs, null);
  assert.equal(reversed.verification.unknownDurations, 2);
  assert.equal(reversed.coverage.undatedEvents, 1);
  assert.equal(projectTaskTimeline({ ...base, runs: [start("zero", 4), finish("zero", 4)] }).verification.observedWallMs, 0);
});

test("task timeline preserves separate decisions and diagnostics without free text or hidden actor data", () => {
  const row = { subject, result: "pass" as const, time: at(9), gateEligible: true };
  const timeline = projectTaskTimeline({ ...base, evidenceComplete: false,
    baselines: [{ phase: "claim", time: at(1) }, { phase: "block", time: at(4) }, { phase: "claim", time: at(6) }],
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

test("task timeline caps the displayed events without truncating totals", () => {
  const timeline = projectTaskTimeline({ ...base,
    runs: Array.from({ length: 64 }, (_, i) => [start(String(i), i), finish(String(i), i + 1)]).flat(),
  });
  assert.equal(timeline.events.length, 60);
  assert.equal(timeline.events[0].at, at(4));
  assert.equal(timeline.coverage.omittedEvents, 4);
  assert.equal(timeline.verification.observedWallMs, 64000);
});
