#!/usr/bin/env node
// Paired v0.6.12 vs integrated v0.6.13 benchmark. Uses disposable fixtures and
// committed CLI artifacts; never mutates the repository or consumer projects.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hashDirectory } from "../standalone-qualification.mjs";

export const BENCHMARK_PROTOCOL = "apk-v0613-performance-v1";
export const SEED = 613;
export const REFERENCE_TASKS = 164;
export const REFERENCE_PROJECTIONS = 328;
export const REFERENCE_CONCURRENCY = 4;
export const AUDIT_SAMPLES = 3;

const root = fileURLToPath(new URL("../../", import.meta.url));
const observerPath = join(root, "scripts", "benchmarks", "verification-observer.mjs");
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const round = (value) => Math.round(value * 100) / 100;

export function distribution(values) {
  assert.ok(Array.isArray(values) && values.length > 0 && values.every((value) => Number.isFinite(value)));
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
  return { median, p95 };
}

export function compareProjection(expected, actual, includeDeps = true) {
  if (!includeDeps) {
    for (const key of ["id", "state", "owner", "lane", "risk", "parallel"]) {
      if (JSON.stringify(expected[key]) !== JSON.stringify(actual[key])) return false;
    }
    return true;
  }
  return JSON.stringify(expected) === JSON.stringify(actual);
}

export function parseArchivePreview(result) {
  const stdout = String(result.stdout ?? "");
  const skipReasons = [...stdout.matchAll(/^\s*Skip reason:\s*(.+)$/gm)].map((match) => match[1].trim());
  const decision = /^\s*Decision:\s*archive\s*$/m.test(stdout)
    ? "archive"
    : skipReasons.length > 0
      ? "skipped"
      : result.status === 0 ? "unknown" : "unavailable";
  return {
    exitCode: result.status ?? null,
    decision,
    supported: result.status === 0 && decision === "archive" && skipReasons.length === 0,
    skipReasons,
  };
}

export function verifyTrackedComparison(tracked, measured) {
  const issues = [];
  const require = (condition, message) => { if (!condition) issues.push(message); };
  require(tracked.protocol === BENCHMARK_PROTOCOL, "protocol differs");
  require(tracked.seed === measured.seed, "seed differs");
  const stablePayload = (payload) => ({
    baseline: payload.baseline,
    candidate: {
      manifestSha256: payload.candidate.manifestSha256,
      distSha256: payload.candidate.distSha256,
      fileCount: payload.candidate.fileCount,
    },
  });
  require(JSON.stringify(stablePayload(tracked.payload)) === JSON.stringify(stablePayload(measured.payload)), "measured payload identities differ");
  require(tracked.projections.referenceLaunches === measured.projections.referenceLaunches, "reference launch count differs");
  require(tracked.projections.bulkLaunches === measured.projections.bulkLaunches, "bulk launch count differs");
  require(tracked.projections.referenceProjections === measured.projections.referenceProjections, "reference projection count differs");
  require(tracked.projections.matchingProjections === measured.projections.matchingProjections, "matching projection count differs");
  require(tracked.projections.decisionsEqual === measured.projections.decisionsEqual, "decision parity differs");
  require(JSON.stringify(tracked.fixtures) === JSON.stringify(measured.fixtures), "fixture counts differ");
  require(JSON.stringify(tracked.decisions) === JSON.stringify(measured.decisions), "deterministic decisions differ");
  require(JSON.stringify(tracked.counters) === JSON.stringify(measured.counters), "deterministic counters differ");
  const stableVerification = (verification) => ({
    staleRefusals: verification.staleRefusals,
    zeroValidReruns: verification.zeroValidReruns,
    arms: Object.fromEntries(Object.entries(verification.arms).map(([name, arm]) => [name, {
      staleRefused: arm.staleRefused, staleExitCode: arm.staleExitCode, validVerified: arm.validVerified,
      resumeAction: arm.resumeAction, resumeVerified: arm.resumeVerified, resumeLaunches: arm.resumeLaunches,
    }])),
  });
  require(JSON.stringify(stableVerification(tracked.verification)) === JSON.stringify(stableVerification(measured.verification)), "verification observations differ");
  const archiveStable = (archive) => ({
    baseline: { decision: archive.baseline.decision, supported: archive.baseline.supported, skipReasons: archive.baseline.skipReasons, exitCode: archive.baseline.exitCode },
    candidate: { decision: archive.candidate.decision, supported: archive.candidate.supported, skipReasons: archive.candidate.skipReasons, exitCode: archive.candidate.exitCode },
  });
  require(JSON.stringify(archiveStable(tracked.archive)) === JSON.stringify(archiveStable(measured.archive)), "archive decision observations differ");
  return issues;
}

function card(id, state = "todo", owner = "none", deps = "none", structured = false) {
  return `# Task ${id} - Fixture task ${id}\n\nState: ${state}\nOwner: ${owner}\nMode: mvp\nLane: implementation\nScope: docs\nRisk: low\nParallel: false\nDepends on: ${deps}\nTags: none\n\n## Goal\n\nFixture task ${id}.\n\n## Context files\n\n- README.md\n\n## Files allowed to edit\n\n- README.md\n\n## Files forbidden to edit\n\n- package.json\n\n## Steps\n\n1. Exercise the fixture.\n\n## Acceptance criteria\n\n- The fixture is deterministic.\n\n${structured ? `## Verification\n\n- {"id":"unit","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node check.cjs"}\n\n## Documentation updates\n` : "## Verification commands\n\n- true\n\n## Documentation updates\n"}\n\n- docs/progress.md\n\n## Notes\n\n- Generated benchmark fixture.\n`;
}

function initRepo(directory) {
  const git = (...argv) => {
    const result = spawnSync("git", argv, { cwd: directory, encoding: "utf8", timeout: 30000 });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git("init", "-q");
  git("config", "user.name", "Benchmark Fixture");
  git("config", "user.email", "benchmark@example.invalid");
  return git;
}

function buildTasksFixture(directory, count) {
  mkdirSync(join(directory, ".agentic"), { recursive: true });
  mkdirSync(join(directory, ".tasks"), { recursive: true });
  writeFileSync(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "Benchmark", taskDirectory: ".tasks", docsDirectory: "docs" }));
  writeFileSync(join(directory, "README.md"), "fixture\n");
  for (let index = 1; index <= count; index += 1) {
    const id = String(index).padStart(4, "0");
    const deps = index === 1 ? "none" : String(index - 1).padStart(4, "0");
    writeFileSync(join(directory, ".tasks", `${id}-fixture.md`), card(id, "todo", "none", deps));
  }
  const git = initRepo(directory);
  git("add", ".");
  git("commit", "-qm", "benchmark tasks fixture");
  git("checkout", "-qb", "side");
  writeFileSync(join(directory, "side.txt"), "side\n");
  git("add", "side.txt");
  git("commit", "-qm", "side history");
  git("checkout", "-q", "master");
  git("merge", "--no-ff", "-q", "side", "-m", "mixed merge history");
}

function buildCardsFixture(directory, total) {
  mkdirSync(join(directory, ".agentic"), { recursive: true });
  mkdirSync(join(directory, ".tasks/archive"), { recursive: true });
  writeFileSync(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "Benchmark", taskDirectory: ".tasks", docsDirectory: "docs" }));
  writeFileSync(join(directory, "README.md"), "fixture\n");
  for (let index = 1; index <= total; index += 1) {
    const id = String(index).padStart(4, "0");
    const archived = index > 300;
    writeFileSync(join(directory, archived ? ".tasks/archive" : ".tasks", `${id}-card.md`), card(id, archived ? "done" : "todo", archived ? "archive" : "none"));
  }
  const git = initRepo(directory);
  git("add", ".");
  git("commit", "-qm", "cards fixture");
}

function buildArchiveFixture(directory) {
  mkdirSync(join(directory, ".agentic"), { recursive: true });
  mkdirSync(join(directory, ".tasks"), { recursive: true });
  mkdirSync(join(directory, "bin"), { recursive: true });
  writeFileSync(join(directory, ".agentic/config.json"), "{}");
  writeFileSync(join(directory, "README.md"), "archive fixture\n");
  writeFileSync(join(directory, ".tasks/0001-archive.md"), card("0001", "done", "archive"));
  for (let index = 0; index < 17; index += 1) {
    writeFileSync(join(directory, "bin", `blob-${String(index).padStart(2, "0")}.bin`), Buffer.alloc(1_100_000, index % 251));
  }
  const git = initRepo(directory);
  git("add", ".");
  git("commit", "-qm", "archive beyond former bounds");
}

function normalizeMetrics(raw) {
  const keys = ["git", "filesRead", "bytesDecoded", "fsPromises", "parses", "hashCalls", "maxRssKb"];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Observer metrics were not a JSON object.");
  const normalized = {};
  for (const key of keys) {
    const value = raw[key];
    if (!Number.isInteger(value) || value < 0) throw new Error(`Observer metric ${key} is missing or invalid.`);
    normalized[key] = value;
  }
  return normalized;
}

export function parseObserverStderr(stderr) {
  let metrics = null;
  const kept = [];
  let seen = 0;
  for (const line of String(stderr ?? "").split("\n")) {
    if (line.startsWith("APK_COUNTS ")) {
      seen += 1;
      try {
        metrics = normalizeMetrics(JSON.parse(line.slice("APK_COUNTS ".length)));
      } catch (error) {
        throw new Error(`Malformed observer metrics: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else {
      kept.push(line);
    }
  }
  if (seen === 0) throw new Error("Missing observer metrics line.");
  if (seen > 1) throw new Error("Duplicate observer metrics line.");
  return { metrics, stderr: kept.join("\n") };
}

function sumMetrics(metricsList) {
  if (!metricsList.length) throw new Error("No observed metrics were provided.");
  const result = { git: 0, filesRead: 0, bytesDecoded: 0, fsPromises: 0, parses: 0, hashCalls: 0, maxRssKb: 0 };
  for (const metrics of metricsList) {
    if (!metrics) throw new Error("Missing metrics for an observed command.");
    for (const key of ["git", "filesRead", "bytesDecoded", "fsPromises", "parses", "hashCalls"]) result[key] += metrics[key];
    result.maxRssKb = Math.max(result.maxRssKb, metrics.maxRssKb);
  }
  return result;
}

export function buildCounters(auditSamples, verificationArms) {
  const aggregateMetric = (values, key) => medianInteger(values.map((value) => value[key]));
  const bulkMetrics = auditSamples.map((sample) => sample.metrics.bulk);
  const referenceMetrics = auditSamples.map((sample) => sample.metrics.reference);
  const staleRefusals = Object.values(verificationArms).filter((arm) => arm.staleRefused).length;
  const zeroValidReruns = Object.values(verificationArms).every((arm) => arm.resumeVerified && arm.resumeLaunches === 0 && arm.resumeAction === "reuse");
  return {
    filesRead: { reference: aggregateMetric(referenceMetrics, "filesRead"), bulk: aggregateMetric(bulkMetrics, "filesRead") },
    bytesDecoded: { reference: aggregateMetric(referenceMetrics, "bytesDecoded"), bulk: aggregateMetric(bulkMetrics, "bytesDecoded") },
    directGitChildren: { reference: aggregateMetric(referenceMetrics, "git"), bulk: aggregateMetric(bulkMetrics, "git") },
    zeroValidReruns,
    staleRefusals,
  };
}

function runCli(entry, cwd, argv, timeout = 60000, observed = false) {
  const started = performance.now();
  const result = spawnSync(process.execPath, [...(observed ? ["--import", observerPath] : []), entry, ...argv], {
    cwd, encoding: "utf8", timeout, maxBuffer: 16 * 1024 * 1024,
  });
  const parsed = observed ? parseObserverStderr(result.stderr) : { metrics: null, stderr: result.stderr };
  if (observed && !parsed.metrics) throw new Error("Observed command returned no metrics.");
  return { status: result.status, stdout: result.stdout, stderr: parsed.stderr, metrics: parsed.metrics, ms: round(performance.now() - started) };
}

function runCliAsync(entry, cwd, argv, observed = false) {
  return new Promise((resolvePromise, reject) => {
    const started = performance.now();
    const child = spawn(process.execPath, [...(observed ? ["--import", observerPath] : []), entry, ...argv], { cwd, stdio: ["ignore", "pipe", "pipe"] });
    const out = [];
    const err = [];
    child.stdout.on("data", (chunk) => out.push(chunk));
    child.stderr.on("data", (chunk) => err.push(chunk));
    child.once("error", reject);
    child.once("close", (code) => {
      try {
        const parsed = observed ? parseObserverStderr(Buffer.concat(err).toString("utf8")) : { metrics: null, stderr: Buffer.concat(err).toString("utf8") };
        if (observed && !parsed.metrics) throw new Error("Observed command returned no metrics.");
        resolvePromise({ status: code, stdout: Buffer.concat(out).toString("utf8"), stderr: parsed.stderr, metrics: parsed.metrics, ms: round(performance.now() - started) });
      } catch (error) {
        reject(error);
      }
    });
  });
}

async function pool(items, concurrency, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return results;
}

function extractCli(ref, scratch, name) {
  const archive = spawnSync("git", ["--no-replace-objects", "archive", "--format=tar", ref, "dist", "package.json"], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(archive.status, 0, "Cannot archive prior ref");
  const directory = join(scratch, name);
  mkdirSync(directory);
  const untar = spawnSync("tar", ["-xf", "-", "-C", directory], { input: archive.stdout });
  assert.equal(untar.status, 0, "Cannot extract prior ref");
  symlinkSync(join(root, "node_modules"), join(directory, "node_modules"));
  return { directory, cli: join(directory, "dist/cli/index.js") };
}

function medianInteger(values) {
  return Math.round(distribution(values).median);
}

export function measureVerificationArm(cli, scratch, arm) {
  const directory = join(scratch, `verification-${arm}`);
  mkdirSync(join(directory, ".measurement"), { recursive: true });
  mkdirSync(join(directory, ".agentic"), { recursive: true });
  mkdirSync(join(directory, ".tasks"), { recursive: true });
  const git = initRepo(directory);
  writeFileSync(join(directory, ".gitignore"), ".agentic/\n.measurement/\n");
  writeFileSync(join(directory, "README.md"), "fixture\n");
  writeFileSync(join(directory, "rows.json"), "[]\n");
  writeFileSync(join(directory, "check.cjs"), `const fs = require("node:fs");
const started = performance.now();
const data = JSON.parse(fs.readFileSync("rows.json", "utf8"));
fs.appendFileSync(".measurement/checks", JSON.stringify({ pass: data.length >= 0, ms: performance.now() - started }) + "\\n");
process.exitCode = data.length ? 0 : 1;
`);
  writeFileSync(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "Benchmark", taskDirectory: ".tasks", docsDirectory: "docs" }));
  writeFileSync(join(directory, ".tasks/0001-example.md"), card("0001", "todo", "none", "none", true).replace("## Files allowed to edit\n\n- README.md", "## Files allowed to edit\n\n- rows.json"));
  git("add", ".");
  git("commit", "-qm", "baseline");
  const runSync = (args) => runCli(cli, directory, args, 60000, true);
  const commands = [];
  const unobserved = (args) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: directory, encoding: "utf8", timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    return result;
  };
  const registered = unobserved(["agent", "register", "--id", "owner-a", "--platform", "generic", "--model", "fixture"]);
  const claimed = unobserved(["claim", "0001", "--owner", "owner-a"]);
  assert.equal(registered.status, 0, registered.stderr);
  assert.equal(claimed.status, 0, claimed.stderr);
  writeFileSync(join(directory, "rows.json"), JSON.stringify([{ id: 1, value: 2 }]) + "\n");
  git("add", "rows.json", ".tasks/0001-example.md");
  git("commit", "-qm", "candidate");
  const plan = runSync(["task", "verify", "0001", "--owner", "owner-a", "--plan", "--profile", "deterministic", "--json"]);
  commands.push(plan);
  assert.equal(plan.status, 0, plan.stderr);
  const planJson = JSON.parse(plan.stdout);
  assert.match(planJson.planId ?? "", /^plan:[a-f0-9]{64}$/);
  writeFileSync(join(directory, "rows.json"), "[]\n");
  const stale = runSync(["task", "verify", "0001", "--owner", "owner-a", "--expect-plan", planJson.planId, "--profile", "deterministic"]);
  commands.push(stale);
  assert.notEqual(stale.status, 0, "stale verification plan must be refused");
  assert.match(`${stale.stderr}${stale.stdout}`, /plan changed|plan blocked|stale|expect-plan/i);
  const markerAfterStale = existsSync(join(directory, ".measurement/checks"))
    ? readFileSync(join(directory, ".measurement/checks"), "utf8").trim().split("\n").filter(Boolean).length : 0;
  assert.equal(markerAfterStale, 0, "stale refusal must not launch checks");
  writeFileSync(join(directory, "rows.json"), JSON.stringify([{ id: 1, value: 2 }]) + "\n");
  git("update-index", "--refresh");
  const replan = runSync(["task", "verify", "0001", "--owner", "owner-a", "--plan", "--profile", "deterministic", "--json"]);
  commands.push(replan);
  assert.equal(replan.status, 0, replan.stderr);
  const replanJson = JSON.parse(replan.stdout);
  assert.match(replanJson.planId ?? "", /^plan:[a-f0-9]{64}$/);
  const verify = runSync(["task", "verify", "0001", "--owner", "owner-a", "--expect-plan", replanJson.planId, "--profile", "deterministic"]);
  commands.push(verify);
  assert.equal(verify.status, 0, verify.stderr);
  const markerAfterVerify = existsSync(join(directory, ".measurement/checks"))
    ? readFileSync(join(directory, ".measurement/checks"), "utf8").trim().split("\n").filter(Boolean).length : 0;
  assert.equal(markerAfterVerify, 1, "fresh verification must launch the shell check once");
  const resumePlan = runSync(["task", "verify", "0001", "--owner", "owner-a", "--plan", "--resume", "--profile", "deterministic", "--json"]);
  commands.push(resumePlan);
  assert.equal(resumePlan.status, 0, resumePlan.stderr);
  const resumePlanJson = JSON.parse(resumePlan.stdout);
  assert.match(resumePlanJson.planId ?? "", /^plan:[a-f0-9]{64}$/);
  const resume = runSync(["task", "verify", "0001", "--owner", "owner-a", "--expect-plan", resumePlanJson.planId, "--resume", "--profile", "deterministic"]);
  commands.push(resume);
  assert.equal(resume.status, 0, resume.stderr);
  const markerAfterResume = existsSync(join(directory, ".measurement/checks"))
    ? readFileSync(join(directory, ".measurement/checks"), "utf8").trim().split("\n").filter(Boolean).length : 0;
  assert.equal(markerAfterResume, markerAfterVerify, "valid resume must not relaunch checks");
  assert.match(resume.stdout, /Commands: none/);
  const counts = sumMetrics(commands.map((command) => command.metrics));
  return {
    staleRefused: stale.status !== 0 && markerAfterStale === 0,
    staleExitCode: stale.status,
    validVerified: verify.status === 0 && markerAfterVerify === 1,
    resumeAction: resumePlanJson.checks?.[0]?.action ?? null,
    resumeVerified: resume.status === 0 && /Commands: none/.test(resume.stdout),
    resumeLaunches: Math.max(0, markerAfterResume - markerAfterVerify),
    counts,
  };
}

export async function measure(priorRef = "v0.6.12") {
  const priorCommit = spawnSync("git", ["rev-parse", `${priorRef}^{commit}`], { cwd: root, encoding: "utf8" }).stdout.trim();
  assert.match(priorCommit, /^[0-9a-f]{40}$/);
  const headCommit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim();
  const scratchBase = join(root, "tmp/apk");
  mkdirSync(scratchBase, { recursive: true });
  const scratch = mkdtempSync(join(scratchBase, "v0613-bench-"));
  try {
    const baseline = extractCli(priorRef, scratch, "baseline-cli");
    const candidateCli = join(root, "dist/cli/index.js");
    const baselineManifest = readFileSync(join(baseline.directory, "package.json"));
    const candidateManifest = readFileSync(join(root, "package.json"));
    const baselineDist = await hashDirectory(join(baseline.directory, "dist"));
    const candidateDist = await hashDirectory(join(root, "dist"));
    const payload = {
      baseline: { ref: priorRef, revision: priorCommit, manifestSha256: sha256(baselineManifest), distSha256: baselineDist.treeHash, fileCount: baselineDist.fileCount },
      candidate: { ref: headCommit, manifestSha256: sha256(candidateManifest), distSha256: candidateDist.treeHash, fileCount: candidateDist.fileCount },
    };

    // 164 tasks, 328 reference projections at concurrency four plus one complete bulk audit.
    const tasksDir = join(scratch, "tasks-164");
    mkdirSync(tasksDir);
    buildTasksFixture(tasksDir, REFERENCE_TASKS);
    const referenceJobs = [];
    for (let index = 1; index <= REFERENCE_TASKS; index += 1) {
      const id = String(index).padStart(4, "0");
      referenceJobs.push({ id, mode: "full" }, { id, mode: "summary" });
    }
    const baselineBulkProbe = runCli(baseline.cli, tasksDir, ["tasks", "inspect", "--all", "--json"]);
    const baselineBulkInspectSupported = baselineBulkProbe.status === 0 && (() => {
      try { return JSON.parse(baselineBulkProbe.stdout).protocol === "apk-tasks-inspect-v1"; } catch { return false; }
    })();
    const auditSamples = [];
    for (let sample = 1; sample <= AUDIT_SAMPLES; sample += 1) {
      const order = sample % 2 === 1 ? ["bulk", "reference"] : ["reference", "bulk"];
      const record = { sample, order };
      for (const arm of order) {
        if (arm === "bulk") {
          const bulk = runCli(candidateCli, tasksDir, ["tasks", "inspect", "--all", "--include", "deps,policy,context", "--level", "3", "--json"], 120000, true);
          if (bulk.status !== 0) throw new Error(bulk.stderr);
          const rows = JSON.parse(bulk.stdout).tasks;
          if (rows.length !== REFERENCE_TASKS) throw new Error(`Bulk audit returned ${rows.length} tasks.`);
          record.bulk = { ms: bulk.ms, metrics: bulk.metrics, rows };
        } else {
          const started = performance.now();
          const referenceResults = await pool(referenceJobs, REFERENCE_CONCURRENCY, async (job) => {
            const include = job.mode === "full" ? "deps,policy,context" : "deps";
            const result = await runCliAsync(candidateCli, tasksDir, ["tasks", "inspect", "--ids", job.id, "--include", include, "--level", "3", "--json"], true);
            let row;
            if (result.status === 0) {
              try { row = JSON.parse(result.stdout).tasks?.[0]; } catch { row = undefined; }
            }
            return { job, status: result.status, ms: result.ms, metrics: result.metrics, row };
          });
          record.reference = {
            wallMs: round(performance.now() - started),
            childMsSum: round(referenceResults.reduce((sum, entry) => sum + entry.ms, 0)),
            metrics: sumMetrics(referenceResults.map((entry) => entry.metrics)),
            results: referenceResults,
          };
        }
      }
      const byId = new Map(record.bulk.rows.map((row) => [row.id, row]));
      const matchingProjections = record.reference.results.filter((entry) => {
        const expected = byId.get(entry.job.id);
        return entry.status === 0 && entry.row && expected && compareProjection(expected, entry.row, entry.job.mode === "full");
      }).length;
      auditSamples.push({
        sample, order, bulkMs: record.bulk.ms, referenceWallMs: record.reference.wallMs,
        referenceChildMsSum: record.reference.childMsSum, matchingProjections,
        referenceLaunches: REFERENCE_PROJECTIONS, bulkLaunches: 1,
        metrics: { bulk: record.bulk.metrics, reference: record.reference.metrics },
      });
    }
    const allProjectionsMatch = auditSamples.every((sample) => sample.matchingProjections === REFERENCE_PROJECTIONS);
    const matchingProjections = allProjectionsMatch ? REFERENCE_PROJECTIONS : Math.min(...auditSamples.map((sample) => sample.matchingProjections));
    const bulkTimes = auditSamples.map((sample) => sample.bulkMs);
    const referenceWallTimes = auditSamples.map((sample) => sample.referenceWallMs);
    const referenceChildSums = auditSamples.map((sample) => sample.referenceChildMsSum);
    const medianBulk = round(distribution(bulkTimes).median);
    const medianReference = round(distribution(referenceWallTimes).median);
    const medianReferenceChild = round(distribution(referenceChildSums).median);

    // 420 active/archived cards: paired alternating inventory decisions and timing.
    const cardsDir = join(scratch, "cards-420");
    mkdirSync(cardsDir);
    buildCardsFixture(cardsDir, 420);
    const pairedSamples = [];
    const baselineTimes = [];
    const candidateTimes = [];
    for (let sample = 1; sample <= 5; sample += 1) {
      const order = sample % 2 ? ["baseline", "candidate"] : ["candidate", "baseline"];
      const sampleResult = { sample, order };
      for (const arm of order) {
        const entry = arm === "baseline" ? baseline.cli : candidateCli;
        const result = runCli(entry, cardsDir, ["tasks", "--all", "--json"]);
        sampleResult[arm] = { status: result.status, ms: result.ms };
        if (result.status === 0) {
          const rows = JSON.parse(result.stdout);
          sampleResult[arm].count = rows.length;
          sampleResult[arm].decisions = rows.map((row) => `${row.id}:${row.state}:${row.owner}`).sort();
        }
      }
      pairedSamples.push(sampleResult);
      if (sampleResult.baseline.status === 0) baselineTimes.push(sampleResult.baseline.ms);
      if (sampleResult.candidate.status === 0) candidateTimes.push(sampleResult.candidate.ms);
    }
    const cardsEqual = pairedSamples.every((sample) => sample.baseline?.status === 0
      && sample.candidate?.status === 0
      && JSON.stringify(sample.baseline.decisions) === JSON.stringify(sample.candidate.decisions));

    // Exercise stale refusal and valid resume in both arms with the existing observer.
    const verificationArms = {
      baseline: measureVerificationArm(baseline.cli, scratch, "baseline"),
      candidate: measureVerificationArm(candidateCli, scratch, "candidate"),
    };
    const staleRefusalCount = Object.values(verificationArms).filter((arm) => arm.staleRefused).length;
    const zeroValidReruns = Object.values(verificationArms).every((arm) => arm.resumeVerified && arm.resumeLaunches === 0 && arm.resumeAction === "reuse");
    const verificationDecisionsEqual = verificationArms.baseline.staleRefused === verificationArms.candidate.staleRefused
      && verificationArms.baseline.resumeAction === verificationArms.candidate.resumeAction
      && verificationArms.baseline.resumeLaunches === verificationArms.candidate.resumeLaunches;

    // Binary-heavy repository and archive beyond former bounds.
    const archiveDir = join(scratch, "archive-large");
    mkdirSync(archiveDir);
    buildArchiveFixture(archiveDir);
    const baselineArchiveResult = runCli(baseline.cli, archiveDir, ["task", "archive", "0001", "--preview"]);
    const candidateArchiveResult = runCli(candidateCli, archiveDir, ["task", "archive", "0001", "--preview"]);
    const baselineArchive = { ...parseArchivePreview(baselineArchiveResult), wallMs: baselineArchiveResult.ms };
    const candidateArchive = { ...parseArchivePreview(candidateArchiveResult), wallMs: candidateArchiveResult.ms };

    const decisionsEqual = allProjectionsMatch && cardsEqual && verificationDecisionsEqual;
    const counters = buildCounters(auditSamples, verificationArms);
    const decisions = {
      cards: cardsEqual,
      cardsCount: 420,
      taskProjections: matchingProjections,
      staleRefusals: counters.staleRefusals === 2,
      zeroValidReruns: counters.zeroValidReruns,
    };
    const maxRssKb = Math.max(
      0,
      ...auditSamples.flatMap((sample) => [sample.metrics.bulk.maxRssKb, sample.metrics.reference.maxRssKb]),
      ...Object.values(verificationArms).map((arm) => arm.counts.maxRssKb),
    );
    const fixtures = {
      ordinaryTasks: REFERENCE_TASKS,
      referenceLaunches: REFERENCE_PROJECTIONS + 1,
      referenceConcurrency: REFERENCE_CONCURRENCY,
      activeAndArchivedCards: 420,
      binaryFiles: 17,
      binaryBytes: 17 * 1_100_000,
      mixedHistoryCommits: 3,
      archiveBeyondFormerBounds: true,
    };
    const timings = {
      samples: 5,
      auditSamples: AUDIT_SAMPLES,
      ordering: "alternating",
      reference: {
        launches: REFERENCE_PROJECTIONS,
        concurrency: REFERENCE_CONCURRENCY,
        wallMs: medianReference,
        childMsSum: medianReferenceChild,
        perProjectionMs: round(medianReferenceChild / REFERENCE_PROJECTIONS),
      },
      bulk: { launches: 1, wallMs: medianBulk },
      auditRaw: auditSamples,
      coldWarm: {
        coldBulkAuditMs: auditSamples[0]?.bulkMs ?? null,
        warmBulkAuditMs: auditSamples.length > 1 ? round(distribution(auditSamples.slice(1).map((sample) => sample.bulkMs)).median) : null,
        basis: "first versus subsequent complete bulk launches on the same prepared fixture; OS file caches were not flushed",
      },
      pairedInventory: {
        baseline: baselineTimes.length ? distribution(baselineTimes) : null,
        candidate: candidateTimes.length ? distribution(candidateTimes) : null,
        raw: pairedSamples.map((sample) => ({ sample: sample.sample, order: sample.order, baselineMs: sample.baseline?.ms ?? null, candidateMs: sample.candidate?.ms ?? null })),
      },
    };
    const report = {
      protocol: BENCHMARK_PROTOCOL,
      seed: SEED,
      toolchain: {
        node: process.version, platform: process.platform, arch: process.arch,
        pnpm: spawnSync("pnpm", ["--version"], { encoding: "utf8" }).stdout.trim(),
        git: spawnSync("git", ["--version"], { encoding: "utf8" }).stdout.trim(),
      },
      payload,
      fixtures,
      projections: {
        referenceLaunches: REFERENCE_PROJECTIONS + 1,
        auditSamples: AUDIT_SAMPLES,
        bulkLaunches: 1,
        referenceProjections: REFERENCE_PROJECTIONS,
        matchingProjections,
        decisionsEqual,
        baselineBulkInspectSupported,
      },
      decisions,
      counters,
      verification: {
        staleRefusals: staleRefusalCount,
        zeroValidReruns,
        arms: verificationArms,
      },
      memory: {
        basis: "maximum child-process maxRSS reported by verification-observer (KiB)",
        maxRssKb,
        peakMemoryBytes: maxRssKb * 1024,
      },
      gaps: [
        "Host-wide memory and OS file-cache memory are not measured; peakMemoryBytes is the maximum observed child-process maxRSS only.",
        "Cold/warm latency reflects the first versus later complete bulk launches on one host without flushing OS caches.",
        "Hosted CI, network filesystems and multi-host variance are outside local fixture measurements.",
      ],
      timings,
      archive: {
        baseline: baselineArchive,
        candidate: candidateArchive,
      },
      comparisons: {
        pairedOrder: "alternating",
        payloadBound: payload.baseline.distSha256 !== payload.candidate.distSha256 && payload.candidate.distSha256 === candidateDist.treeHash,
        medianBulkAuditMs: medianBulk,
        medianReferenceAuditMs: medianReference,
        bulkFasterThanReference: medianBulk < medianReference,
      },
      unsupportedBaselineCases: baselineBulkInspectSupported ? [] : ["tasks inspect bulk command is absent in v0.6.12; per-task reference projections use the candidate CLI"],
      caveats: [
        "Local disposable fixtures on one host; timings are illustrative, not a universal speedup.",
        "The baseline v0.6.12 CLI does not implement the bulk tasks inspect command, so reference projections use the candidate per-task path.",
        "The baseline archive preview exits zero but records skip reasons for files over the 1048576-byte limit; support is derived from its decision and skip reasons.",
        "No remote archive, hosted CI, enrollment or deployment is qualified by this report.",
      ],
    };
    return report;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
  try {
    const report = await measure(flag("--prior-ref") ?? "v0.6.12");
    const comparePath = flag("--compare");
    const outputPath = flag("--output");
    if (comparePath) {
      const tracked = JSON.parse(readFileSync(resolve(process.cwd(), comparePath), "utf8"));
      const issues = verifyTrackedComparison(tracked, report);
      report.comparison = { tracked: comparePath, matched: issues.length === 0, issues };
      if (issues.length > 0) {
        console.log(JSON.stringify(report, null, 2));
        console.error(`Tracked performance comparison mismatch: ${issues.join("; ")}`);
        process.exitCode = 1;
        return;
      }
    }
    if (outputPath) {
      const target = resolve(process.cwd(), outputPath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`);
    }
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
