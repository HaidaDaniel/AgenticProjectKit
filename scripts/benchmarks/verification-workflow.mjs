// Offline paired measurements for v0.6.8. Use committed CLI artifacts in disposable local projects.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const repo = realpathSync(fileURLToPath(new URL("../../", import.meta.url)));
const observer = new URL("./verification-observer.mjs", import.meta.url).href;
export const commits = {
  baseline: "0c2b359a816d8ef3b8ac900688ea7df94b0bc4ec",
  guarded: "e8f56bb7f44181b355e933fe76330be642e5b100",
};
const card = ".tasks/0001-example.md";
const check = `const fs = require("node:fs");
const started = performance.now();
const data = JSON.parse(fs.readFileSync("rows.json", "utf8"));
const pass = data.every((r, i) => r.value === r.id * 2 && (!i || r.id > data[i-1].id));
fs.appendFileSync(".measurement/checks", JSON.stringify({ pass, ms: performance.now() - started }) + "\\n");
process.exitCode = pass ? 0 : 1;
`;

function scratchDirectory() {
  let base = repo;
  for (const name of ["tmp", "apk"]) {
    base = join(base, name);
    if (!lstatSync(base, { throwIfNoEntry: false })) mkdirSync(base);
    assert.ok(lstatSync(base).isDirectory() && realpathSync(base) === base, "Use real scratch directories");
  }
  return mkdtempSync(join(base, "verification-"));
}

function archivedCli(cwd, arm, options, revisions) {
  const path = join(cwd, arm);
  mkdirSync(path);
  const type = execFileSync("git", ["--no-replace-objects", "cat-file", "-t", revisions[arm]],
    { ...options, cwd: repo }).toString().trim();
  assert.equal(type, "commit");
  const archive = execFileSync("git", ["--no-replace-objects", "archive", "--format=tar", revisions[arm],
    "dist", "package.json"], { ...options, cwd: repo });
  execFileSync("tar", ["-xf", "-"], { ...options, cwd: path, input: archive });
  return join(path, "dist/cli/index.js");
}

const elapsed = start => Math.round(performance.now() - start);
const round = n => Math.round(n * 100) / 100;
const read = file => readFileSync(file, "utf8");
// A parent can have multiple Git children alive at once. Close order is
// independent of start order. Do not add the category totals to the union.
export function gitMetrics(intervals) {
  const sorted = intervals.toSorted((a, b) => a[1] - b[1]);
  function union(rows) {
    let end = 0;
    let ms = 0;
    for (const [, start, stop] of rows) {
      assert.ok(Number.isFinite(start) && start >= 0 && Number.isFinite(stop) && stop >= start);
      ms += Math.max(0, stop - Math.max(end, start));
      end = Math.max(stop, end);
    }
    return Math.round(ms);
  }
  const stats = { gitMs: union(sorted) };
  for (const kind of ["tree", "resolve", "other"]) {
    const rows = sorted.filter(row => row[0] === kind);
    stats[kind] = rows.length;
    stats[kind + "Ms"] = union(rows);
  }
  assert.equal(stats.tree + stats.resolve + stats.other, intervals.length);
  return stats;
}

function records(file) {
  if (!lstatSync(file, { throwIfNoEntry: false })) return [];
  return read(file).trim().split("\n").map(line => JSON.parse(line));
}

// Finish each batch before teardown, including on a failed assertion.
async function batch(jobs) {
  const results = await Promise.allSettled(jobs);
  const failure = results.find(r => r.status === "rejected");
  if (failure) throw failure.reason;
  return results.map(r => r.value);
}

async function prepare({ scratch, options, cli, arm, id, scenario, mergeFiles }) {
  const cwd = join(scratch, arm + "-" + id);
  mkdirSync(cwd);
  mkdirSync(join(cwd, ".measurement"));
  const write = (name, data) => writeFileSync(join(cwd, name), data);
  const get = name => records(join(cwd, name));
  const config = { ...options, cwd, encoding: "utf8" };
  const git = async (...args) => (await exec("git", args, config)).stdout.trim();
  const guarded = mergeFiles !== undefined || arm === "guarded";
  const held = scenario === "held";
  const owner = ["--owner", "actor-" + id];
  const counts = { git: 0, fsPromises: 0, parses: 0, hashCalls: 0, ...gitMetrics([]) };
  let measuring = false;
  async function apk(args, expected = 0) {
    const command = [...(measuring ? ["--import", observer] : []), cli, ...args];
    let result;
    try {
      result = { ...await exec(process.execPath, command, config), code: 0 };
    } catch (error) {
      if (error.killed || error.signal || error.code !== expected) throw error;
      result = error;
    }
    assert.equal(result.code, expected, "Unexpected CLI status for " + args[0]);
    if (measuring) {
      const lines = result.stderr.match(/^APK_COUNTS (.+)$/gm);
      assert.equal(lines?.length, 1, "Missing observer output");
      const observed = JSON.parse(lines[0].slice("APK_COUNTS ".length));
      assert.equal(observed.git, observed.intervals.length);
      Object.assign(observed, gitMetrics(observed.intervals));
      for (const key of Object.keys(counts)) {
        if (observed[key] == null) counts[key] = null;
        else if (counts[key] !== null) counts[key] += observed[key];
      }
    }
    return result;
  }
  await git("init", "-q", "--initial-branch=main");
  assert.equal(await git("rev-parse", "--show-toplevel"), cwd);
  await git("config", "user.name", "Fixture");
  await git("config", "user.email", "fixture@example.invalid");
  write(".gitignore", ".agentic/\n.measurement/\n");
  write("check.cjs", check);
  write("rows.json", "[]");
  const checks = [{ id: "unit", type: "automated", required: true, environment: "local",
    profile: "deterministic", command: "node check.cjs" }];
  if (held) checks.push({ id: "hosted", type: "automated", required: true, environment: "ci",
    profile: "trusted", command: "node check.cjs" });
  await apk(["task", "create", "--title", "Example", "--mode", "mvp", "--lane", "tests", "--scope", "tests",
    "--context", "rows.json", "--risk", "low", "--allowed", "rows.json", "--verification-json", JSON.stringify(checks)]);
  const sideCard = ".tasks/0002-guide.md";
  const files = Array.from({ length: mergeFiles ?? 0 }, (_, i) => "guide/page-" + i + ".md");
  if (mergeFiles) {
    await apk(["task", "create", "--title", "Guide", "--mode", "mvp", "--lane", "tests", "--scope", "tests",
      "--context", "rows.json", "--risk", "low", "--allowed", "guide/**", "--verification", "node --version"]);
  }
  await git("add", "--", ".gitignore", "rows.json", "check.cjs", card, ...(mergeFiles ? [sideCard] : []));
  await git("commit", "-qm", "baseline");
  await git("switch", "-qc", "local-change");
  await apk(["agent", "register", "--id", owner[1], "--platform", "generic", "--model", "fixture"]);
  // A prior, independently completed docs task on an incoming branch.
  // Its claim and completion are real, outside the timed reclaim window.
  if (mergeFiles) {
    await apk(["claim", "0001", ...owner]);
    await apk(["release", "0001", ...owner]);
    await git("switch", "-qc", "documentation");
    await apk(["claim", "0002", ...owner]);
    mkdirSync(join(cwd, "guide"));
    for (const file of files) write(file, "# " + file + "\n");
    await git("add", "--", sideCard, ...files);
    await git("commit", "-qm", "guide");
    await apk(["task", "verify", "0002", ...owner]);
    await apk(["done", "0002", ...owner]);
    await git("add", "--", sideCard);
    await git("commit", "-qm", "guide completion");
    await git("switch", "-q", "local-change");
    await git("merge", "--no-ff", "-qm", "include guide", "documentation");
  }
  const data = Array.from({ length: id * 500 }, (_, i) => ({ id: i, value: 2 * i }));
  const rows = JSON.stringify(data);
  data[0].value = -1;
  const stale = JSON.stringify(data);
  const args = ["task", "verify", "0001", ...owner, "--resume", "--profile", "deterministic"];
  const markers = () => get(".measurement/checks");
  const prior = get(".agentic/verification-runs.jsonl");
  assert.equal(prior.length, mergeFiles ? 2 : 0);
  assert.ok(prior.every(record => record.taskId === "0002"));
  const journal = () => {
    const current = get(".agentic/verification-runs.jsonl");
    assert.deepEqual(current.slice(0, prior.length), prior);
    return current.slice(prior.length);
  };
  const ms = {};
  const commandMs = [];
  async function phase(name, action) {
    const t = performance.now();
    const value = await action();
    ms[name] = elapsed(t);
    return value;
  }
  async function plan(name, action) {
    const result = await phase(name, () => apk([...args, "--plan", "--json"]));
    const p = JSON.parse(result.stdout);
    assert.deepEqual(p.blockers, []);
    assert.equal(p.checks[0].action, action);
    if (guarded) {
      assert.match(p.planId, /^plan:[a-f0-9]{64}$/);
      assert.deepEqual(p.summary.missingExternal, held ? ["hosted"] : []);
    }
    return p;
  }
  async function verify(name, p, expected) {
    const result = await phase(name, () => apk([...args, ...(guarded ? ["--expect-plan", p.planId] : [])], expected));
    for (const match of result.stdout.matchAll(/node check\.cjs.*? duration=(\d+)ms/g)) commandMs.push(Number(match[1]));
    return result;
  }

  return async () => {
    measuring = true;
    await phase("idle", () => apk(["status"]));
    const idleCounts = { ...counts };
    for (const key of Object.keys(counts)) counts[key] = 0;
    const started = performance.now();
    await phase("claim", () => apk(["claim", "0001", ...owner]));
    const sha = await phase("edit", async () => {
      write("rows.json", rows);
      await git("add", "--", "rows.json", card);
      await git("commit", "-qm", "candidate");
      return git("rev-parse", "HEAD");
    });
    let p = await plan("plan", "run");
    if (scenario === "stale") {
      write("rows.json", stale);
      const rejected = await verify("stale", p, 1);
      if (guarded) assert.match(rejected.stderr, /plan changed or blocked/);
      assert.deepEqual(markers().map(c => c.pass), guarded ? [] : [false]);
      assert.deepEqual(journal().filter(r => r.outcome).map(r => r.outcome), guarded ? [] : ["fail"]);
      if (guarded) assert.deepEqual(journal(), []);
      write("rows.json", rows);
      await phase("refresh", () => git("update-index", "--refresh"));
      p = await plan("replan", "run");
    }
    const verified = await verify("verify", p, held ? 1 : 0);
    if (mergeFiles) {
      assert.match(verified.stdout, /Changed files: 1\nFile scope: pass\nScope attribution: .* lineage=attributed/);
      const merge = verified.stdout.match(/^  - merge [0-9a-f]+ parents=[0-9a-f]+,([0-9a-f]+) inherited-from=\1 files=(.+)$/m);
      assert.deepEqual(merge?.[2].split(","), [sideCard, ...files].sort());
      assert.match(verified.stdout, /task=0002 kind=task-candidate/);
      assert.match(verified.stdout, /task=0002 kind=completion-bookkeeping/);
    }
    const successful = markers();
    assert.deepEqual(successful.map(c => c.pass), scenario === "stale" && !guarded ? [false, true] : [true]);
    const resume = await plan("resumePlan", "reuse");
    assert.equal(resume.candidateId, p.candidateId);
    await verify("resume", resume, held ? 1 : 0);
    assert.deepEqual(markers(), successful);
    const result = await phase("gate", () => apk(["task", "gate", "0001", "--json"], held ? 1 : 0));
    const gate = JSON.parse(result.stdout);
    assert.equal(gate.passed, !held);
    assert.equal(gate.subject.headSha, sha);
    assert.equal(gate.subject.candidateId, p.candidateId);
    const unit = gate.verification.find(v => v.checkId === "unit");
    assert.equal(unit.result, "pass");
    assert.equal(unit.freshness, "current");
    assert.ok(unit.evidenceId);
    assert.equal(unit.evidenceId, resume.checks[0].evidenceId);
    assert.equal(commandMs.length, successful.length);
    const proof = get(".agentic/evidence.jsonl").find(e => e.id === unit.evidenceId);
    assert.equal(proof.subject.candidateId, p.candidateId);
    assert.equal(proof.result, "pass");
    assert.equal(proof.gateEligible, true);
    assert.equal(proof.checkId, "unit");
    if (held) {
      assert.equal(gate.verification.find(v => v.checkId === "hosted").result, "missing");
    } else {
      await phase("done", () => apk(["done", "0001", ...owner]));
      await phase("integrate", async () => {
        await git("add", "--", card);
        await git("commit", "-qm", "completion");
        const final = await git("rev-parse", "HEAD");
        await git("switch", "-q", "main");
        await git("merge", "--ff-only", "-q", "local-change");
        assert.equal(await git("rev-parse", "HEAD"), final);
        assert.equal(await git("status", "--porcelain"), "");
      });
    }
    ms.wall = elapsed(started);
    assert.equal(journal().length, (successful.length + 1) * 2);
    const outcomes = journal().filter(r => r.outcome).map(r => r.outcome);
    assert.deepEqual(outcomes, held ? ["fail", "fail"] : successful.length === 2 ? ["fail", "pass", "pass"] : ["pass", "pass"]);
    return { id, scenario, mergeFiles, ms, counts, idleCounts, outcomes, gate: gate.passed ? "integrated" : "held",
      unit: "current-pass", hosted: held ? "missing" : null, commandMs,
      checkBodyMs: successful.map(c => round(c.ms)), launches: successful.length };
  };
}

export const reference = "5a5f50b46e94db6aa5f38dbb05233699d187fe14";
const widths = [0, 24, 8, 32, 0, 48, 1, 12, 24, 40, 0];

export async function measure(sample, candidate) {
  if (candidate !== undefined) assert.match(candidate, /^[a-f0-9]{40}$/);
  const revisions = candidate ? { baseline: reference, guarded: candidate } : commits;
  const scratch = scratchDirectory();
  try {
    const env = { PATH: process.env.PATH, LC_ALL: "C", HOME: scratch, TMPDIR: scratch,
      GIT_CONFIG_SYSTEM: join(scratch, "system-config"), GIT_NO_LAZY_FETCH: "1", GIT_OPTIONAL_LOCKS: "0" };
    const options = { env, timeout: 60_000, maxBuffer: 16 * 1024 * 1024 };
    const git = execFileSync("git", ["--version"], options).toString().trim();
    const clis = Object.fromEntries(Object.keys(revisions).map(arm => [arm, archivedCli(scratch, arm, options, revisions)]));
    const batches = [];
    let next = 1;
    for (const size of sample ? [1, 1, 2, 2, 4, 1] : [1, 1]) {
      const held = next === (sample ? 11 : 2);
      const tasks = Array.from({ length: size }, () => {
        const id = next++;
        const width = sample ? widths[id - 1] : held ? 0 : 24;
        return { id, mergeFiles: candidate ? width : undefined, scenario: held ? "held" : id % 2 ? "stale" : "unchanged" };
      });
      const order = batches.length % 2 ? ["guarded", "baseline"] : ["baseline", "guarded"];
      const row = { size, order };
      for (const arm of order) {
        const workflows = await batch(tasks.map(task => prepare({ scratch, options, cli: clis[arm], arm, ...task })));
        const start = performance.now();
        const runs = await batch(workflows.map(run => run()));
        row[arm] = { batchMs: elapsed(start), runs };
      }
      batches.push(row);
    }
    return { commits: revisions, node: process.version, git, batches,
      unmeasured: ["operator", "hosted-time", "models", "cache-state", "blocked-wait"] };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function distribution(values) {
  assert.ok(values.length && values.every(Number.isFinite));
  const sorted = values.toSorted((a, b) => a - b);
  const mid = sorted.length / 2;
  return { median: round((sorted[Math.ceil(mid) - 1] + sorted[Math.floor(mid)]) / 2),
    p95: round(sorted[Math.ceil(sorted.length * 0.95) - 1]) };
}

export function summarize(report) {
  const batches = report.batches.filter(b => b.baseline.runs[0].scenario !== "held");
  const summary = {};
  for (const arm of Object.keys(commits)) {
    const runs = batches.flatMap(batch => batch[arm].runs);
    const stats = rows => distribution(rows.map(r => r.ms.wall));
    const pool = runs.flatMap(r => Object.keys(r.ms));
    const metrics = [...new Set(pool)].map(name =>
      [name, distribution(runs.map(r => r.ms[name]).filter(n => n !== undefined))]);
    const counts = Object.keys(runs[0].counts).map(key => {
      const values = runs.map(r => r.counts[key]);
      return [key, values.includes(null) ? null : distribution(values)];
    });
    summary[arm] = {
      launches: runs.reduce((n, r) => n + r.launches, 0),
      perHour: round(runs.length * 3_600_000 / batches.reduce((n, b) => n + b[arm].batchMs, 0)),
      phases: Object.fromEntries(metrics), counts: Object.fromEntries(counts),
      command: distribution(runs.flatMap(r => r.commandMs)),
      stale: stats(runs.filter(r => r.scenario === "stale")),
      unchanged: stats(runs.filter(r => r.scenario === "unchanged")),
    };
  }
  const pairs = batches.flatMap(batch => batch.guarded.runs.map((run, i) => {
    const before = batch.baseline.runs[i];
    assert.equal(run.id, before.id);
    assert.equal(run.scenario, before.scenario);
    assert.equal(run.mergeFiles, before.mergeFiles);
    return { scenario: run.scenario, delta: run.ms.wall - before.ms.wall };
  }));
  summary.pairedMs = Object.fromEntries(["all", "unchanged", "stale"].map(scenario =>
    [scenario, distribution(pairs.filter(p => scenario === "all" || p.scenario === scenario).map(p => p.delta))]));
  return summary;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const mode = process.argv[2];
  const compare = mode === "--compare" || mode === "--probe";
  assert.ok(compare ? process.argv.length === 4 :
    process.argv.length === 3 && ["--sample", "--smoke"].includes(mode));
  const sample = mode === "--sample" || mode === "--compare";
  const report = await measure(sample, compare ? process.argv[3] : undefined);
  if (sample) report.summary = summarize(report);
  console.log(JSON.stringify(report, null, 2));
}
