import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BENCHMARK_PROTOCOL, compareProjection, distribution, verifyTrackedComparison } from "./v0613.mjs";

const tracked = JSON.parse(readFileSync(new URL("../../docs/research/v0613-performance.json", import.meta.url), "utf8"));

test("0613-0479 performance report is sanitized and binds both payload identities", () => {
  const raw = readFileSync(new URL("../../docs/research/v0613-performance.json", import.meta.url), "utf8");
  assert.doesNotMatch(raw, /\/home\/|\/tmp\/|[A-Za-z]:\\\\|@|example\.invalid|\.agentic\//);
  assert.equal(tracked.protocol, BENCHMARK_PROTOCOL);
  assert.equal(tracked.seed, 613);
  assert.match(tracked.payload.baseline.revision, /^[0-9a-f]{40}$/);
  assert.match(tracked.payload.candidate.distSha256, /^[0-9a-f]{64}$/);
  assert.notEqual(tracked.payload.baseline.distSha256, tracked.payload.candidate.distSha256);
  assert.equal(tracked.projections.referenceLaunches, 329);
  assert.equal(tracked.projections.bulkLaunches, 1);
  assert.equal(tracked.projections.referenceProjections, 328);
  assert.equal(tracked.projections.matchingProjections, 328);
  assert.equal(tracked.projections.decisionsEqual, true);
  assert.equal(tracked.fixtures.ordinaryTasks, 164);
  assert.equal(tracked.fixtures.activeAndArchivedCards, 420);
  assert.equal(tracked.fixtures.referenceConcurrency, 4);
  assert.equal(tracked.timings.samples, 5);
  assert.equal(tracked.timings.ordering, "alternating");
  assert.equal(tracked.decisions.cards, true);
  assert.equal(tracked.comparisons.bulkFasterThanReference, true);
});

test("0613-0479 projection parity distinguishes full and summary projections", () => {
  const expected = { id: "0001", state: "todo", owner: "none", lane: "implementation", risk: "low", parallel: false, deps: { prerequisites: [] }, policy: { taskId: "0001" } };
  assert.equal(compareProjection(expected, { ...expected }, true), true);
  assert.equal(compareProjection(expected, { ...expected, policy: { taskId: "0002" } }, true), false);
  const summary = { id: "0001", state: "todo", owner: "none", lane: "implementation", risk: "low", parallel: false, deps: { prerequisites: [] } };
  assert.equal(compareProjection(summary, { ...summary }, false), true);
  assert.equal(compareProjection(summary, { ...summary, state: "done" }, false), false);
});

test("0613-0479 median/p95 and tracked comparison allow timing variance but reject deterministic drift", () => {
  assert.deepEqual(distribution([5, 1, 3, 2, 4]), { median: 3, p95: 5 });
  assert.deepEqual(distribution([1, 2, 3, 4, 5, 6]), { median: 3.5, p95: 6 });
  const measured = structuredClone(tracked);
  measured.timings.pairedInventory.candidate.median += 99;
  measured.payload.candidate.ref = "f".repeat(40);
  assert.deepEqual(verifyTrackedComparison(tracked, measured), []);
  measured.projections.matchingProjections = 327;
  assert.ok(verifyTrackedComparison(tracked, measured).some((issue) => issue.includes("matching projection")));
  const changedPayload = structuredClone(tracked);
  changedPayload.payload.candidate.distSha256 = "0".repeat(64);
  assert.ok(verifyTrackedComparison(tracked, changedPayload).some((issue) => issue.includes("payload")));
  const changedDecision = structuredClone(tracked);
  changedDecision.decisions.cards = false;
  assert.ok(verifyTrackedComparison(tracked, changedDecision).some((issue) => issue.includes("deterministic decisions")));
});
