import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { BENCHMARK_PROTOCOL, buildCounters, compareProjection, distribution, parseArchivePreview, parseObserverStderr, verifyTrackedComparison } from "./v0613.mjs";
import { hashDirectory } from "../standalone-qualification.mjs";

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


test("0613-0491 every reported counter, archive decision and payload identity is observed and tracked", async () => {
  const raw = readFileSync(new URL("../../docs/research/v0613-performance.json", import.meta.url), "utf8");
  assert.doesNotMatch(raw, /\/home\/|\/tmp\/|[A-Za-z]:\\\\|@|example\.invalid|\.agentic\//);
  const report = JSON.parse(raw);
  assert.equal(report.projections.matchingProjections, 328);
  assert.equal(report.projections.auditSamples, 3);
  assert.equal(report.decisions.cards, true);
  assert.equal(report.decisions.staleRefusals, true);
  assert.equal(report.decisions.zeroValidReruns, true);
  assert.ok(report.counters.filesRead.reference > 0 && report.counters.filesRead.bulk > 0);
  assert.ok(report.counters.bytesDecoded.reference > 0 && report.counters.bytesDecoded.bulk > 0);
  assert.ok(Number.isInteger(report.counters.directGitChildren.reference) && report.counters.directGitChildren.reference >= 0);
  assert.ok(Number.isInteger(report.counters.directGitChildren.bulk) && report.counters.directGitChildren.bulk >= 0);
  assert.equal(report.counters.staleRefusals, 2);
  assert.equal(report.counters.zeroValidReruns, true);
  for (const arm of ["baseline", "candidate"]) {
    const observed = report.verification.arms[arm];
    assert.equal(observed.staleRefused, true, arm);
    assert.equal(observed.validVerified, true, arm);
    assert.equal(observed.resumeAction, "reuse", arm);
    assert.equal(observed.resumeVerified, true, arm);
    assert.equal(observed.resumeLaunches, 0, arm);
  }
  assert.equal(report.archive.baseline.exitCode, 0);
  assert.equal(report.archive.baseline.decision, "skipped");
  assert.equal(report.archive.baseline.supported, false);
  assert.ok(report.archive.baseline.skipReasons.length > 0);
  assert.ok(report.archive.baseline.skipReasons.some((reason) => reason.includes("1048576")));
  assert.equal(report.archive.candidate.decision, "archive");
  assert.equal(report.archive.candidate.supported, true);
  assert.deepEqual(report.archive.candidate.skipReasons, []);
  assert.ok(report.memory.maxRssKb > 0 && report.memory.peakMemoryBytes === report.memory.maxRssKb * 1024);
  assert.ok(Number.isFinite(report.timings.coldWarm.coldBulkAuditMs) && Number.isFinite(report.timings.coldWarm.warmBulkAuditMs));
  assert.ok(Array.isArray(report.gaps) && report.gaps.length >= 2);
  assert.equal(report.timings.auditRaw.length, 3);
  assert.ok(report.timings.reference.wallMs > 0 && report.timings.bulk.wallMs > 0);
  const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
  const dist = await hashDirectory(join(projectRoot, "dist"));
  assert.equal(report.payload.candidate.distSha256, dist.treeHash);
  assert.equal(report.payload.candidate.fileCount, dist.fileCount);
  const manifest = readFileSync(join(projectRoot, "package.json"));
  assert.equal(report.payload.candidate.manifestSha256, createHash("sha256").update(manifest).digest("hex"));
});

test("0613-0491 changed observations and archive decisions change tracked comparison outcomes", () => {
  const tracked = JSON.parse(readFileSync(new URL("../../docs/research/v0613-performance.json", import.meta.url), "utf8"));
  const measured = structuredClone(tracked);
  assert.deepEqual(verifyTrackedComparison(tracked, measured), []);
  const counterChanged = structuredClone(tracked);
  counterChanged.counters.filesRead.bulk += 1;
  assert.ok(verifyTrackedComparison(tracked, counterChanged).some((issue) => issue.includes("counter")));
  const verificationChanged = structuredClone(tracked);
  verificationChanged.verification.arms.candidate.staleRefused = false;
  assert.ok(verifyTrackedComparison(tracked, verificationChanged).some((issue) => issue.includes("verification")));
  const decisionsChanged = structuredClone(tracked);
  decisionsChanged.decisions.zeroValidReruns = false;
  assert.ok(verifyTrackedComparison(tracked, decisionsChanged).some((issue) => issue.includes("decisions")));
  const archiveChanged = structuredClone(tracked);
  archiveChanged.archive.baseline = { ...archiveChanged.archive.baseline, decision: "archive", supported: true, skipReasons: [] };
  assert.ok(verifyTrackedComparison(tracked, archiveChanged).some((issue) => issue.includes("archive")));
  const baselineSkip = parseArchivePreview({ status: 0, stdout: "Archive preview\n  Skip reason: Archive reference scan cannot inspect bin/blob.bin; file exceeds the 1048576-byte safety limit.\n" });
  assert.equal(baselineSkip.decision, "skipped");
  assert.equal(baselineSkip.supported, false);
  assert.equal(baselineSkip.skipReasons.length, 1);
  const candidateArchive = parseArchivePreview({ status: 0, stdout: "Archive preview\n  Decision: archive\n" });
  assert.equal(candidateArchive.decision, "archive");
  assert.equal(candidateArchive.supported, true);
  assert.deepEqual(candidateArchive.skipReasons, []);
});


test("0613-0491 observer counters are parsed strictly and changed observations change report counters", () => {
  const raw = JSON.stringify({ git: 2, filesRead: 3, bytesDecoded: 400, fsPromises: 5, parses: 6, hashCalls: 7, maxRssKb: 8, intervals: [] });
  const parsed = parseObserverStderr(`APK_COUNTS ${raw}\n`);
  assert.deepEqual(parsed.metrics, { git: 2, filesRead: 3, bytesDecoded: 400, fsPromises: 5, parses: 6, hashCalls: 7, maxRssKb: 8 });
  assert.throws(() => parseObserverStderr("no observer output\n"), /Missing observer metrics/);
  assert.throws(() => parseObserverStderr('APK_COUNTS {"git":2}\n'), /Malformed observer metrics/);
  const sample = (filesRead, bytesDecoded) => [
    { metrics: { bulk: { git: 0, filesRead, bytesDecoded, fsPromises: 1, parses: 1, hashCalls: 1, maxRssKb: 10 }, reference: { git: 1, filesRead: filesRead * 2, bytesDecoded: bytesDecoded * 2, fsPromises: 2, parses: 2, hashCalls: 2, maxRssKb: 12 } } },
  ];
  const arm = { staleRefused: true, resumeVerified: true, resumeLaunches: 0, resumeAction: "reuse" };
  const before = buildCounters(sample(10, 100), { baseline: arm, candidate: arm });
  const after = buildCounters(sample(11, 110), { baseline: arm, candidate: arm });
  assert.equal(before.filesRead.bulk, 10);
  assert.equal(after.filesRead.bulk, 11);
  assert.equal(before.bytesDecoded.bulk, 100);
  assert.equal(after.bytesDecoded.bulk, 110);
  assert.notDeepEqual(after, before);
});
