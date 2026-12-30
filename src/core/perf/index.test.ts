import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import test from "node:test";

import {
  buildPerfReport,
  getPerfStatus,
  observedExecFile,
  getPerfTracePath,
  readPerfReport,
  runPerfExec,
  runWithPerfInvocation,
  startPerfSession,
  stopPerfSession,
  withPerfSpan,
  type PerfClock,
  type PerfInvocationRecord,
} from "./index.js";

const execFileAsync = promisify(execFile);

async function withTempDirectory(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "apk-perf-test-"));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function fakeClock(...values: bigint[]): PerfClock {
  let index = 0;
  return { now: () => values[Math.min(index++, values.length - 1)]! };
}

test("profiling is off by default and writes no trace", async () => {
  await withTempDirectory(async (root) => {
    await runWithPerfInvocation(root, "status", async () => 0, fakeClock(0n, 10_000_000n));
    await assert.rejects(readFile(await getPerfTracePath(root), "utf8"), { code: "ENOENT" });
  });
});

test("session lifecycle records one invocation and preserves privacy", async () => {
  await withTempDirectory(async (root) => {
    const session = await startPerfSession(root, "agent-work");
    assert.equal((await getPerfStatus(root)).active, true);
    await runWithPerfInvocation(root, "task.verify", async () => {
      await withPerfSpan("git", "git", async () => undefined, { spanKind: "subprocess" });
      await withPerfSpan("external-check", "test", async () => undefined, { spanKind: "subprocess" });
    }, fakeClock(1_000_000_000n, 1_100_000_000n, 1_200_000_000n, 1_300_000_000n, 1_400_000_000n));
    const stopped = await stopPerfSession(root);
    assert.equal(stopped?.sessionId, session.sessionId);
    assert.equal((await getPerfStatus(root)).active, false);
    const report = await readPerfReport(root);
    assert.equal(report.invocationCount, 1);
    assert.equal(report.schemaVersion, 2);
    assert.equal(report.fullProcessAvailable, true);
    assert.equal(report.sessionId, session.sessionId);
    assert.equal(report.gitMs, 100);
    assert.equal(report.externalCheckMs, 100);
    assert.equal(report.rssSamplesBytes.length, 1);
    assert.equal(report.heapUsedSamplesBytes.length, 1);
    assert.ok(!JSON.stringify(report).includes("agent-work secret"));
  });
});

test("session start adds profiler state to local Git excludes for legacy checkouts", async () => {
  await withTempDirectory(async (root) => {
    await execFileAsync("git", ["init", "--quiet"], { cwd: root });
    await startPerfSession(root, "legacy-ignore");
    const ignored = await execFileAsync("git", ["check-ignore", "--no-index", ".agentic/perf/session.json"], { cwd: root });
    assert.equal(ignored.stdout.trim(), ".agentic/perf/session.json");
    assert.match(await readFile(join(root, ".git/info/exclude"), "utf8"), /\.agentic\/perf\/\*/);
    await stopPerfSession(root);
  });
});

test("malformed trace records are ignored with an incomplete coverage warning", async () => {
  await withTempDirectory(async (root) => {
    await startPerfSession(root, "malformed");
    const tracePath = await getPerfTracePath(root);
    await writeFile(tracePath, `${[
      "not-json",
      JSON.stringify({
        schemaVersion: 1,
        recordType: "invocation",
        sessionId: "bad",
        invocationId: "bad",
        commandKind: "status",
        interval: { startNs: "1", endNs: "2" },
        durationMs: 0.001,
        spans: [{ category: "external-check", interval: { startNs: "broken", endNs: "2" } }],
      }),
      "{\"schemaVersion\":1}",
    ].join("\n")}\n`, "utf8");
    const report = await readPerfReport(root);
    assert.equal(report.invocationCount, 0);
    assert.equal(report.malformedRecordCount, 2);
    assert.equal(report.incompleteCoverage, true);
  });
});

test("valid records from other sessions are excluded without malformed warnings", async () => {
  await withTempDirectory(async (root) => {
    await startPerfSession(root, "first");
    await runWithPerfInvocation(root, "status", async () => 0, fakeClock(0n, 10_000_000n));
    await stopPerfSession(root);
    await startPerfSession(root, "second");
    await runWithPerfInvocation(root, "status", async () => 0, fakeClock(20_000_000n, 30_000_000n));
    await stopPerfSession(root);
    const report = await readPerfReport(root);
    assert.equal(report.invocationCount, 1);
    assert.equal(report.malformedRecordCount, 0);
    assert.equal(report.incompleteCoverage, false);
  });
});

test("concurrent child intervals use union rather than duration sum", () => {
  const record: PerfInvocationRecord = {
    schemaVersion: 2,
    recordType: "invocation",
    sessionId: "session",
    invocationId: "invocation",
    commandKind: "verify",
    fullProcessInterval: { startNs: "0", endNs: "1000000000" },
    interval: { startNs: "0", endNs: "1000000000" },
    durationMs: 1000,
    spans: [
      { spanKind: "subprocess", category: "external-check", commandKind: "test", interval: { startNs: "100000000", endNs: "700000000" }, durationMs: 600 },
      { spanKind: "subprocess", category: "external-check", commandKind: "lint", interval: { startNs: "400000000", endNs: "900000000" }, durationMs: 500 },
    ],
  };
  const report = buildPerfReport([record]);
  assert.equal(report.childDurationSumMs, 1100);
  assert.equal(report.childWallClockUnionMs, 800);
  assert.equal(report.externalCheckMs, 800);
  assert.equal(report.apkInternalInstrumentedMs, 200);
  assert.equal(report.commandKindMs.test! + report.commandKindMs.lint! + report.commandKindMs["apk-internal"]!, 1000);
  assert.equal(report.observedToolingWallMs, 1000);
});

test("Amdahl scenarios remain finite and bounded", () => {
  const report = buildPerfReport([{
    schemaVersion: 2,
    recordType: "invocation",
    sessionId: "session",
    invocationId: "invocation",
    commandKind: "status",
    fullProcessInterval: { startNs: "0", endNs: "1000000000" },
    interval: { startNs: "200000000", endNs: "1000000000" },
    durationMs: 800,
    spans: [],
  }]);
  const infinite = report.scenarios.find((item) => item.factor === 0)!;
  assert.equal(infinite.improvementPercent, 100);
  assert.ok(report.scenarios.every((item) => Number.isFinite(item.speedup)));
  assert.equal(report.apkStartupResidualMs, 200);
  assert.equal(report.apkRewriteSensitiveMs, 1000);
});

test("v1 traces remain readable without fabricated startup or rewrite ceiling", () => {
  const report = buildPerfReport([{
    schemaVersion: 1,
    recordType: "invocation",
    sessionId: "legacy",
    invocationId: "legacy-invocation",
    commandKind: "status",
    interval: { startNs: "0", endNs: "1000000000" },
    durationMs: 1000,
    spans: [],
  }]);
  assert.equal(report.schemaVersion, 2);
  assert.deepEqual(report.traceSchemaVersions, [1]);
  assert.equal(report.fullProcessAvailable, false);
  assert.equal(report.apkFullProcessUnionMs, null);
  assert.equal(report.apkStartupResidualMs, null);
  assert.equal(report.apkRewriteSensitiveMs, null);
  assert.deepEqual(report.scenarios, []);
  assert.match(report.warnings.join("\n"), /schemaVersion 1/);
});

test("reader preserves v1 compatibility warning for an actual v1 trace fixture", async () => {
  await withTempDirectory(async (root) => {
    await startPerfSession(root, "legacy-fixture");
    const status = await getPerfStatus(root);
    await writeFile(await getPerfTracePath(root), `${JSON.stringify({
      schemaVersion: 1,
      recordType: "invocation",
      sessionId: status.sessionId,
      invocationId: "legacy-fixture-invocation",
      commandKind: "status",
      interval: { startNs: "0", endNs: "1000000" },
      durationMs: 1,
      spans: [],
    })}\n`, "utf8");
    await stopPerfSession(root);
    const report = await readPerfReport(root);
    assert.deepEqual(report.traceSchemaVersions, [1]);
    assert.equal(report.apkRewriteSensitiveMs, null);
    assert.match(report.warnings.join("\n"), /schemaVersion 1/);
  });
});

test("v2 wrapped commands retain safe command-kind attribution without raw argv", async () => {
  await withTempDirectory(async (root) => {
    await startPerfSession(root, "privacy");
    await runWithPerfInvocation(root, "perf.exec", () => runPerfExec(root, "test", process.execPath, ["-e", "void 'SECRET_VALUE'"]));
    await stopPerfSession(root);
    const trace = await readFile(await getPerfTracePath(root), "utf8");
    const report = await readPerfReport(root);
    assert.ok(report.commandKindMs.test !== undefined);
    assert.ok(!trace.includes("SECRET_VALUE"));
    assert.ok(!JSON.stringify(report).includes("SECRET_VALUE"));
  });
});

test("0613-0470 invocation-local immutable Git lookups are shared without caching mutable or cross-invocation work", async () => {
  await withTempDirectory(async (root) => {
    const realGit = (await execFileAsync("which", ["git"])).stdout.trim();
    await execFileAsync("git", ["init", "--quiet"], { cwd: root });
    await execFileAsync("git", ["config", "user.name", "Fixture"], { cwd: root });
    await execFileAsync("git", ["config", "user.email", "fixture@example.invalid"], { cwd: root });
    await writeFile(join(root, "file.txt"), "content\n");
    await writeFile(join(root, "other.txt"), "other\n");
    await execFileAsync("git", ["add", "."], { cwd: root });
    await execFileAsync("git", ["commit", "-qm", "fixture"], { cwd: root });
    const sha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: root })).stdout.trim();
    const bin = join(root, "bin");
    const calls = join(root, "calls.log");
    await mkdir(bin, { recursive: true });
    const wrapper = join(bin, "git");
    await writeFile(wrapper, `#!${process.execPath}
const { appendFileSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
appendFileSync(${JSON.stringify(calls)}, process.argv.slice(2).join(" ") + "\\n");
const result = spawnSync(${JSON.stringify(realGit)}, process.argv.slice(2), { stdio: "inherit" });
process.exit(result.status ?? 1);
`);
    await chmod(wrapper, 0o755);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, LC_ALL: "C" };
    const count = async () => (await readFile(calls, "utf8").catch(() => "")).trim().split("\n").filter(Boolean).length;
    await runWithPerfInvocation(root, "fixture", async () => {
      await observedExecFile("git", ["--no-replace-objects", "show", `${sha}:file.txt`], { cwd: root, env });
      await observedExecFile("git", ["--no-replace-objects", "show", `${sha}:file.txt`], { cwd: root, env });
      await observedExecFile("git", ["--no-replace-objects", "show", `${sha}:other.txt`], { cwd: root, env });
      await observedExecFile("git", ["--no-replace-objects", "rev-parse", "HEAD"], { cwd: root, env });
      await observedExecFile("git", ["--no-replace-objects", "rev-parse", "HEAD"], { cwd: root, env });
      await observedExecFile("git", ["--no-replace-objects", "show", `${sha}:file.txt`], { cwd: root, env, maxBuffer: 1024 * 1024 });
    });
    assert.equal(await count(), 5, "same immutable lookup once; different object, option and mutable calls stay separate");
    await observedExecFile("git", ["--no-replace-objects", "show", `${sha}:file.txt`], { cwd: root, env });
    assert.equal(await count(), 6, "the cache ends with the invocation");
  });
});
