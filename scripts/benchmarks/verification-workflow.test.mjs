import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { commits, distribution, gitMetrics, measure, reference, summarize } from "./verification-workflow.mjs";

function verifyPair(pair, task, scenario) {
  for (const arm of Object.keys(commits)) {
    const run = pair[arm].runs.find(r => r.id === task);
    const held = scenario === "held";
    const staleLaunch = arm === "baseline" && scenario === "stale" && run.mergeFiles === undefined;
    assert.equal(run.scenario, scenario);
    assert.equal(run.unit, "current-pass");
    assert.equal(run.hosted, held ? "missing" : null);
    assert.equal(run.gate, held ? "held" : "integrated");
    assert.equal(run.launches, staleLaunch ? 2 : 1);
    assert.deepEqual(run.outcomes, held ? ["fail", "fail"] : staleLaunch ? ["fail", "pass", "pass"] : ["pass", "pass"]);
    assert.equal(run.commandMs.length, run.launches);
    assert.equal(run.checkBodyMs.length, run.launches);
    const phases = ["idle", "claim", "edit", "plan", "verify", "resumePlan", "resume", "gate", "wall"];
    if (!held) phases.push("done", "integrate");
    if (scenario === "stale") phases.push("stale", "refresh", "replan");
    assert.deepEqual(Object.keys(run.ms).sort(), phases.sort());
    for (const n of [...Object.values(run.ms), ...run.commandMs, ...run.checkBodyMs]) {
      assert.ok(Number.isFinite(n) && n >= 0);
    }
    for (const key of ["git", "fsPromises", "parses", "hashCalls"]) {
      assert.ok(Number.isInteger(run.counts[key]) && run.counts[key] > 0);
    }
  }
}

test("paired measurement uses ordinary median and nearest-rank p95", () => {
  assert.deepEqual(distribution([3, 1, 4, 2]), { median: 2.5, p95: 4 });
  assert.deepEqual(distribution(Array.from({ length: 20 }, (_, i) => i + 1)), { median: 10.5, p95: 19 });
  assert.throws(() => distribution([]));
  assert.throws(() => distribution([null]));
});

test("recorded workflows pair all ten tasks, preserve holds and reproduce the summary", () => {
  const file = new URL("../../docs/research/v068-local-workflows.json", import.meta.url);
  const content = readFileSync(file, "utf8");
  assert.doesNotMatch(content, /\/home\/|\/tmp\/|[A-Za-z]:\\\\|@|example\.invalid|\.agentic\//);
  const report = JSON.parse(content);
  assert.deepEqual(report.commits, commits);
  assert.deepEqual(report.batches.map(row => row.size), [1, 1, 2, 2, 4, 1]);
  let id = 1;
  for (const [i, pair] of report.batches.entries()) {
    assert.deepEqual(pair.order, i % 2 ? ["guarded", "baseline"] : ["baseline", "guarded"]);
    for (const arm of pair.order) {
      assert.equal(pair[arm].runs.length, pair.size);
      assert.ok(pair[arm].batchMs >= Math.max(...pair[arm].runs.map(r => r.ms.wall)));
    }
    for (let j = 0; j < pair.size; j++, id++) verifyPair(pair, id, id === 11 ? "held" : id % 2 ? "stale" : "unchanged");
  }
  assert.deepEqual(report.summary, summarize(report));
  assert.equal(report.summary.baseline.launches - report.summary.guarded.launches, 5);
  report.batches[0].guarded.runs[0].id = 42;
  assert.throws(() => summarize(report));
});

test("offline CLI smoke prevents one stale launch and holds a missing hosted result", async () => {
  const { batches } = await measure(false);
  verifyPair(batches[0], 1, "stale");
  verifyPair(batches[1], 2, "held");
});

test("Git wall time counts nested and overlapping children only once", () => {
  assert.deepEqual(gitMetrics([["resolve", 3, 5], ["tree", 1, 6], ["tree", 4, 9], ["other", 11, 12]]),
    { gitMs: 9, tree: 2, treeMs: 8, resolve: 1, resolveMs: 2, other: 1, otherMs: 1 });
  assert.throws(() => gitMetrics([["tree", 2, 1]]));
  assert.throws(() => gitMetrics([["private", 2, 3]]));
});

test("guarded pairs validate prior merge attribution, refusal, reuse and held external proof", async () => {
  await assert.rejects(measure(false, "main"));
  const report = await measure(false, reference);
  assert.deepEqual(report.commits, { baseline: reference, guarded: reference });
  verifyPair(report.batches[0], 1, "stale");
  verifyPair(report.batches[1], 2, "held");
  for (const [i, pair] of report.batches.entries()) {
    for (const arm of pair.order) {
      const run = pair[arm].runs[0];
      assert.equal(run.mergeFiles, i === 0 ? 24 : 0);
      const { git, tree, resolve, other, treeMs, gitMs } = run.counts;
      assert.equal(git, tree + resolve + other);
      assert.equal(tree > 0, i === 0);
      assert.ok(gitMs >= treeMs && treeMs >= 0);
    }
  }
});
