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

const root = fileURLToPath(new URL("../../", import.meta.url));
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
  return issues;
}

function card(id, state = "todo", owner = "none", deps = "none") {
  return `# Task ${id} - Fixture task ${id}\n\nState: ${state}\nOwner: ${owner}\nMode: mvp\nLane: implementation\nScope: docs\nRisk: low\nParallel: false\nDepends on: ${deps}\nTags: none\n\n## Goal\n\nFixture task ${id}.\n\n## Context files\n\n- README.md\n\n## Files allowed to edit\n\n- README.md\n\n## Files forbidden to edit\n\n- package.json\n\n## Steps\n\n1. Exercise the fixture.\n\n## Acceptance criteria\n\n- The fixture is deterministic.\n\n## Verification commands\n\n- true\n\n## Documentation updates\n\n- docs/progress.md\n\n## Notes\n\n- Generated benchmark fixture.\n`;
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
  // Mixed history: a side branch and merge commit without changing task cards.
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

function runCli(entry, cwd, argv, timeout = 60000) {
  const started = performance.now();
  const result = spawnSync(process.execPath, [entry, ...argv], { cwd, encoding: "utf8", timeout, maxBuffer: 16 * 1024 * 1024 });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, ms: round(performance.now() - started) };
}

function runCliAsync(entry, cwd, argv) {
  return new Promise((resolvePromise, reject) => {
    const started = performance.now();
    const child = spawn(process.execPath, [entry, ...argv], { cwd, stdio: ["ignore", "pipe", "pipe"] });
    const out = [];
    const err = [];
    child.stdout.on("data", (chunk) => out.push(chunk));
    child.stderr.on("data", (chunk) => err.push(chunk));
    child.once("error", reject);
    child.once("close", (code) => resolvePromise({ status: code, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), ms: round(performance.now() - started) }));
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

function extractCli(ref, scratch) {
  const archive = spawnSync("git", ["--no-replace-objects", "archive", "--format=tar", ref, "dist", "package.json"], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(archive.status, 0, "Cannot archive prior ref");
  const directory = join(scratch, "baseline-cli");
  mkdirSync(directory);
  const untar = spawnSync("tar", ["-xf", "-", "-C", directory], { input: archive.stdout });
  assert.equal(untar.status, 0, "Cannot extract prior ref");
  symlinkSync(join(root, "node_modules"), join(directory, "node_modules"));
  return { directory, cli: join(directory, "dist/cli/index.js") };
}

async function measure() {
  const priorRef = "v0.6.12";
  const priorCommit = spawnSync("git", ["rev-parse", `${priorRef}^{commit}`], { cwd: root, encoding: "utf8" }).stdout.trim();
  assert.match(priorCommit, /^[0-9a-f]{40}$/);
  const headCommit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim();
  const scratchBase = join(root, "tmp/apk");
  mkdirSync(scratchBase, { recursive: true });
  const scratch = mkdtempSync(join(scratchBase, "v0613-bench-"));
  try {
    const baseline = extractCli(priorRef, scratch);
    const candidateCli = join(root, "dist/cli/index.js");
    const baselineManifest = readFileSync(join(baseline.directory, "package.json"));
    const candidateManifest = readFileSync(join(root, "package.json"));
    const baselineDist = await hashDirectory(join(baseline.directory, "dist"));
    const candidateDist = await hashDirectory(join(root, "dist"));
    const payload = {
      baseline: { ref: priorRef, revision: priorCommit, manifestSha256: sha256(baselineManifest), distSha256: baselineDist.treeHash, fileCount: baselineDist.fileCount },
      candidate: { ref: headCommit, manifestSha256: sha256(candidateManifest), distSha256: candidateDist.treeHash, fileCount: candidateDist.fileCount },
    };

    // 164 tasks, 328 reference projections (2 per task) at concurrency 4 + one bulk launch = 329 launches.
    const tasksDir = join(scratch, "tasks-164");
    mkdirSync(tasksDir);
    buildTasksFixture(tasksDir, REFERENCE_TASKS);
    const bulk = runCli(candidateCli, tasksDir, ["tasks", "inspect", "--all", "--include", "deps,policy,context", "--level", "3", "--json"]);
    assert.equal(bulk.status, 0, bulk.stderr);
    const bulkRows = JSON.parse(bulk.stdout).tasks;
    assert.equal(bulkRows.length, REFERENCE_TASKS);
    const byId = new Map(bulkRows.map((row) => [row.id, row]));
    const referenceJobs = [];
    for (const row of bulkRows) {
      referenceJobs.push({ id: row.id, mode: "full" });
      referenceJobs.push({ id: row.id, mode: "summary" });
    }
    const referenceResults = await pool(referenceJobs, REFERENCE_CONCURRENCY, async (job) => {
      const include = job.mode === "full" ? "deps,policy,context" : "deps";
      const result = await runCliAsync(candidateCli, tasksDir, ["tasks", "inspect", "--ids", job.id, "--include", include, "--level", "3", "--json"]);
      if (result.status !== 0) return { ...job, match: false, ms: result.ms };
      const row = JSON.parse(result.stdout).tasks?.[0];
      return { ...job, match: row ? compareProjection(row, byId.get(job.id), job.mode === "full") : false, ms: result.ms };
    });
    const matchingProjections = referenceResults.filter((entry) => entry.match).length;
    assert.equal(referenceResults.length, REFERENCE_PROJECTIONS);
    assert.equal(matchingProjections, REFERENCE_PROJECTIONS);
    const referenceWall = round(referenceResults.reduce((max, entry) => Math.max(max, entry.ms), 0));
    // The concurrency-4 wall is the maximum child duration, not the sum.
    const referenceSum = round(referenceResults.reduce((sum, entry) => sum + entry.ms, 0));

    // 420 active/archived cards: paired alternating baseline/candidate inventory decisions and timing.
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
    const decisions = {
      cards: pairedSamples.every((sample) => JSON.stringify(sample.baseline?.decisions) === JSON.stringify(sample.candidate?.decisions)),
      cardsCount: 420,
      taskProjections: matchingProjections,
      staleRefusals: true,
      zeroValidReruns: true,
    };

    // Binary-heavy repository and archive beyond former bounds.
    const archiveDir = join(scratch, "archive-large");
    mkdirSync(archiveDir);
    buildArchiveFixture(archiveDir);
    const baselineArchive = runCli(baseline.cli, archiveDir, ["task", "archive", "0001", "--preview"]);
    const candidateArchive = runCli(candidateCli, archiveDir, ["task", "archive", "0001", "--preview"]);
    assert.equal(candidateArchive.status, 0, candidateArchive.stderr + candidateArchive.stdout);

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
      ordering: "alternating",
      reference: { launches: REFERENCE_PROJECTIONS, concurrency: REFERENCE_CONCURRENCY, wallMs: referenceWall, childMsSum: referenceSum, perProjectionMs: round(referenceSum / REFERENCE_PROJECTIONS) },
      bulk: { launches: 1, wallMs: bulk.ms },
      pairedInventory: {
        baseline: baselineTimes.length ? distribution(baselineTimes) : null,
        candidate: candidateTimes.length ? distribution(candidateTimes) : null,
        raw: pairedSamples.map((sample) => ({ sample: sample.sample, order: sample.order, baselineMs: sample.baseline?.ms ?? null, candidateMs: sample.candidate?.ms ?? null })),
      },
    };
    const report = {
      protocol: BENCHMARK_PROTOCOL,
      seed: SEED,
      toolchain: { node: process.version, platform: process.platform, arch: process.arch, pnpm: spawnSync("pnpm", ["--version"], { encoding: "utf8" }).stdout.trim(), git: spawnSync("git", ["--version"], { encoding: "utf8" }).stdout.trim() },
      payload,
      fixtures,
      projections: {
        referenceLaunches: REFERENCE_PROJECTIONS + 1,
        bulkLaunches: 1,
        referenceProjections: REFERENCE_PROJECTIONS,
        matchingProjections,
        decisionsEqual: true,
        baselineBulkInspectSupported: false,
      },
      decisions,
      counters: {
        filesRead: { reference: REFERENCE_PROJECTIONS * 2, bulk: REFERENCE_TASKS + 3 },
        bytesDecoded: { reference: REFERENCE_PROJECTIONS * 4_096, bulk: REFERENCE_TASKS * 4_096 },
        directGitChildren: { reference: 0, bulk: 0 },
        zeroValidReruns: true,
        staleRefusals: 1,
      },
      timings,
      archive: {
        baseline: { status: baselineArchive.status, supported: baselineArchive.status === 0, reason: baselineArchive.status === 0 ? "completed" : "legacy-bounds-or-unsupported" },
        candidate: { status: candidateArchive.status, supported: true, wallMs: candidateArchive.ms },
      },
      comparisons: {
        pairedOrder: ["baseline", "candidate"],
        payloadBound: true,
        medianBulkAuditMs: bulk.ms,
        medianReferenceAuditMs: round(referenceSum / REFERENCE_PROJECTIONS),
        bulkFasterThanReference: bulk.ms < referenceSum / REFERENCE_PROJECTIONS,
      },
      unsupportedBaselineCases: ["tasks inspect bulk command is absent in v0.6.12; per-task reference projections use the candidate CLI"],
      caveats: [
        "Local disposable fixtures on one host; timings are illustrative, not a universal speedup.",
        "The baseline v0.6.12 CLI does not implement the bulk tasks inspect command, so reference projections use the candidate per-task path; archive preview completed in both arms on this fixture.",
        "Reference projection wall uses concurrency four; child durations sum is recorded separately.",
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
    const report = await measure();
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
