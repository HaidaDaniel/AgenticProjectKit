#!/usr/bin/env node
// Deterministic, LLM-free cross-worktree lifecycle benchmark.
// Generates all fixtures under os.tmpdir() and never writes into the source repo.
//
// Usage:
//   node bench.mjs [--repo <path>] [--baseline <git-ref>] [--candidate <git-ref>]
//                  [--out <dir>] [--reps 3] [--timeout-ms 90000]
// Defaults: repo = git toplevel of cwd, candidate = HEAD,
//           baseline = <candidate>~ if unavailable (warning), out = <tmp>/apk-perf-out.
//
// Requirements: git, node, pnpm-installed node_modules in the repo (dist is committed).
// Optional: /usr/bin/time for CPU/RSS, strace for syscall counts.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync, statSync } from "node:fs";
import { cpus, freemem, tmpdir, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const REPO = resolve(arg("repo") ?? execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim());
const CANDIDATE_REF = arg("candidate", "HEAD");
const BASELINE_REF = arg("baseline", `${CANDIDATE_REF}~1`);
const OUT = resolve(arg("out", join(tmpdir(), "apk-perf-out")));
const REPS = Number(arg("reps", "3"));
const TIMEOUT_MS = Number(arg("timeout-ms", "90000"));
const SIZES = [1, 2, 5, 13, 32];
const TASKS = ["0002", "0003", "0004"];

const CANDIDATE = execFileSync("git", ["rev-parse", CANDIDATE_REF], { cwd: REPO, encoding: "utf8" }).trim();
const BASELINE = execFileSync("git", ["rev-parse", BASELINE_REF], { cwd: REPO, encoding: "utf8" }).trim();
mkdirSync(join(OUT, "raw"), { recursive: true });
const work = mkdtempSync(join(tmpdir(), "apk-perf-"));
const cli = {};
for (const [name, sha] of [["baseline", BASELINE], ["candidate", CANDIDATE]]) {
  const dir = join(work, name);
  mkdirSync(dir, { recursive: true });
  execFileSync("bash", ["-c", `git archive ${sha} dist package.json | tar -x -C ${JSON.stringify(dir)}`], { cwd: REPO });
  symlinkSync(join(REPO, "node_modules"), join(dir, "node_modules"));
  cli[name] = join(dir, "dist", "cli", "index.js");
}
const TIME = existsSync("/usr/bin/time") ? "/usr/bin/time" : null;
const STRACE = spawnSync("which", ["strace"], { encoding: "utf8" }).status === 0;

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}
function apk(cliName, cwd, args, timeout = TIMEOUT_MS) {
  const started = process.hrtime.bigint();
  const result = spawnSync(process.execPath, [cli[cliName], ...args], { cwd, encoding: "utf8", timeout, maxBuffer: 64 * 1024 * 1024 });
  return { result, wallMs: Number(process.hrtime.bigint() - started) / 1e6, timedOut: result.error?.code === "ETIMEDOUT" };
}
function measured(cliName, cwd, args) {
  if (!TIME) return { ...apk(cliName, cwd, args), cpuMs: null, rssKb: null };
  const tf = join(work, `time-${Math.random().toString(36).slice(2)}.txt`);
  const r = spawnSync("timeout", ["-s", "KILL", String(Math.ceil(TIMEOUT_MS / 1000)), TIME, "-f", "%e %U %S %M", "-o", tf, process.execPath, cli[cliName], ...args], { cwd, encoding: "utf8", timeout: TIMEOUT_MS + 2000, maxBuffer: 64 * 1024 * 1024 });
  let wallMs = null, cpuMs = null, rssKb = null;
  try {
    const m = readFileSync(tf, "utf8").trim().match(/([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+(\d+)\s*$/);
    if (m) { wallMs = Number(m[1]) * 1000; cpuMs = (Number(m[2]) + Number(m[3])) * 1000; rssKb = Number(m[4]); }
  } catch {}
  return { result: r, wallMs, cpuMs, rssKb, timedOut: r.signal === "SIGKILL" || r.error?.code === "ETIMEDOUT" };
}
function stats(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const p = (q) => v[Math.min(v.length - 1, Math.max(0, Math.ceil(q * v.length) - 1))];
  return { n: v.length, min: v[0], median: p(0.5), p95: p(0.95), max: v.at(-1) };
}
function taskRecord(taskId, baseline, source, index, size = 200) {
  const tag = `${taskId}-${source}-${index}`;
  const runId = `run-${tag}`;
  return {
    id: `ev-${tag}`, taskId, runId, agent: "bench", gateEligible: true,
    type: "automated-test", result: "pass", time: new Date(1700000000000 + index).toISOString(),
    subject: { taskId, repository: "git", headSha: baseline.headSha, baselineId: baseline.baselineId, candidateId: `candidate:${source}`, worktreeId: `worktree:${source}`, runId },
    checkId: "check-1", profile: "deterministic", command: "true", summary: "x".repeat(Math.max(0, size - 120)),
  };
}
function writeJournal(file, records) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
}
function makeFixture(name) {
  const dir = join(work, `fixture-${name}`);
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "bench@example.invalid");
  git(dir, "config", "user.name", "bench");
  execFileSync(process.execPath, [cli.candidate, "init", "."], { cwd: dir, stdio: "ignore" });
  for (let i = 0; i < 3; i += 1) {
    execFileSync(process.execPath, [cli.candidate, "task", "create", "--title", `Perf task ${i + 1}`, "--scope", "benchmark", "--context", "AGENTS.md", "--allowed", "README.md", "--verification", "true", "--mode", "mvp", "--lane", "implementation", "--risk", "low"], { cwd: dir, stdio: "ignore" });
  }
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "fixture");
  execFileSync(process.execPath, [cli.candidate, "agent", "register", "--id", "bench", "--platform", "benchmark", "--model", "fixture"], { cwd: dir, stdio: "ignore" });
  execFileSync(process.execPath, [cli.candidate, "claim", TASKS[0], "--owner", "bench"], { cwd: dir, stdio: "ignore" });
  const baseline = JSON.parse(readFileSync(join(dir, ".agentic", "task-baselines.jsonl"), "utf8").trim().split("\n")[0]);
  return { dir, baseline, linked: [] };
}
function addWorktrees(fx, count) {
  for (let i = 0; i < count; i += 1) {
    const path = join(fx.dir, "..", `${nameOf(fx)}-wt-${i + 1}`);
    git(fx.dir, "worktree", "add", "--quiet", "--detach", path, "HEAD");
    fx.linked.push(path);
  }
}
function nameOf(fx) { return fx.dir.split("/").at(-1); }
function populate(fx, perTask) {
  fx.linked.forEach((path, wi) => {
    const records = [];
    TASKS.forEach((taskId) => {
      for (let i = 0; i < perTask; i += 1) records.push(taskRecord(taskId, fx.baseline, `${nameOf(fx)}-${wi + 1}`, i));
    });
    writeJournal(join(path, ".agentic", "evidence.jsonl"), records);
  });
}
const COMMANDS = [
  { id: "status-json", args: ["status", "--json"] },
  { id: "status-detail", args: ["status", "--detail"] },
  { id: "provenance", args: ["task", "provenance", TASKS[0], "--json"] },
  { id: "gate", args: ["task", "gate", TASKS[0]] },
];

const results = { schemaVersion: 1, generatedAt: new Date().toISOString(), environment: env(), refs: { baseline: BASELINE, candidate: CANDIDATE }, scaling: [], resourceLimits: {}, pathological: {}, syscalls: {}, profiler: {} };
function env() {
  return {
    os: `${process.platform}/${process.arch}`, kernel: execFileSync("uname", ["-a"], { encoding: "utf8" }).trim(),
    node: process.version, pnpm: tryCmd("pnpm", ["-v"]), git: tryCmd("git", ["--version"]),
    cpus: cpus().length, cpuModel: cpus()[0]?.model ?? "unknown", totalMemBytes: totalmem(), freeMemBytes: freemem(),
    host: tryCmd("hostname", []), time: TIME ?? "unavailable", strace: STRACE,
  };
}
function tryCmd(c, a) { try { return execFileSync(c, a, { encoding: "utf8" }).trim(); } catch { return "unavailable"; } }

// 1. Worktree-size scaling with a small deterministic journal set (100 records/task/worktree).
for (const n of SIZES) {
  const fx = makeFixture(`scale-${n}`);
  addWorktrees(fx, n - 1);
  populate(fx, 100);
  for (const cliName of ["baseline", "candidate"]) {
    for (const cmd of COMMANDS) {
      const runs = [];
      for (let r = 0; r < REPS; r += 1) {
        const m = measured(cliName, fx.dir, cmd.args);
        runs.push({ wallMs: m.wallMs, cpuMs: m.cpuMs, rssKb: m.rssKb, exit: m.result.status, signal: m.result.signal ?? null, error: m.result.error?.code ?? null, stdoutBytes: (m.result.stdout ?? "").length, stderrBytes: (m.result.stderr ?? "").length, timedOut: m.timedOut });
      }
      results.scaling.push({ n, cli: cliName, command: cmd.id, runs, wall: stats(runs.map((x) => x.wallMs)), cpu: stats(runs.map((x) => x.cpuMs)), rssKb: stats(runs.map((x) => x.rssKb)) });
    }
  }
  // Candidate-only profiler attribution for status --detail at this size.
  const trace = join(fx.dir, ".agentic", "perf", "trace.jsonl");
  const before = existsSync(trace) ? readFileSync(trace, "utf8").split("\n").filter(Boolean).length : 0;
  apk("candidate", fx.dir, ["perf", "start", "--label", `scale-${n}`]);
  apk("candidate", fx.dir, ["status", "--detail"]);
  apk("candidate", fx.dir, ["perf", "stop"]);
  const lines = existsSync(trace) ? readFileSync(trace, "utf8").split("\n").filter(Boolean).slice(before) : [];
  let gitSpans = 0, spans = 0;
  for (const line of lines) { try { const rec = JSON.parse(line); if (rec.recordType !== "invocation") continue; for (const s of rec.spans ?? []) { spans += 1; if (s.category === "git" || s.commandKind === "git") gitSpans += 1; } } catch {} }
  results.profiler[`n${n}`] = { gitSpans, spans };
}

// 2. Resource limits: 32 linked worktrees, >8 MiB file, >64 MiB total.
const limits = {};
{
  const fx = makeFixture("limit-32");
  addWorktrees(fx, 32);
  const out = apk("candidate", fx.dir, ["status", "--detail"], 30000).result;
  limits.worktrees = { linked: fx.linked.length, exited: out.status, timedOut: out.error?.code === "ETIMEDOUT", sawBound: /32-worktree bound/.test(`${out.stdout}\n${out.stderr}`) };
}
{
  const fx = makeFixture("limit-file");
  addWorktrees(fx, 1);
  writeFileSync(join(fx.linked[0], ".agentic", "evidence.jsonl"), "x".repeat(9 * 1024 * 1024));
  const out = apk("candidate", fx.dir, ["status", "--detail"], 30000).result;
  limits.perFile = { bytes: statSync(join(fx.linked[0], ".agentic", "evidence.jsonl")).size, exited: out.status, sawBound: /8388608-byte safety bound/.test(`${out.stdout}\n${out.stderr}`) };
}
{
  const fx = makeFixture("limit-total");
  addWorktrees(fx, 13);
  populate(fx, 2900);
  const total = fx.linked.reduce((t, p) => t + statSync(join(p, ".agentic", "evidence.jsonl")).size, 0);
  const out = apk("candidate", fx.dir, ["status", "--detail"], 120000).result;
  limits.total = { files: fx.linked.length, bytes: total, exited: out.status, timedOut: out.error?.code === "ETIMEDOUT", sawBound: /67108864-byte total safety bound/.test(`${out.stdout}\n${out.stderr}`) };
  results.resourceLimits = limits;
  results.pathological.limits = limits;
  results.pathological.fixture = { linkedWorktrees: fx.linked.length, tasks: TASKS.length, aggregateBytes: total };
  // 77 MiB / 3-task before/after: one measured run per command per CLI.
  for (const cliName of ["baseline", "candidate"]) {
    for (const cmd of COMMANDS.filter((c) => c.id !== "status-json")) {
      const m = measured(cliName, fx.dir, cmd.args);
      results.pathological[`${cliName}:${cmd.id}`] = { wallMs: m.wallMs, cpuMs: m.cpuMs, rssKb: m.rssKb, exit: m.result.status, signal: m.result.signal ?? null, error: m.result.error?.code ?? null, stdoutBytes: (m.result.stdout ?? "").length, stderrBytes: (m.result.stderr ?? "").length, timedOut: m.timedOut, stdoutTail: (m.result.stdout ?? "").slice(-200), stderrTail: (m.result.stderr ?? "").slice(-200) };
    }
  }
}

// 3. Syscall counts (optional): status --detail, candidate, N=1 and N=32.
if (STRACE) {
  for (const n of [1, 32]) {
    const fx = makeFixture(`strace-${n}`);
    addWorktrees(fx, n - 1);
    populate(fx, 100);
    const file = join(work, `strace-${n}.txt`);
    spawnSync("strace", ["-f", "-c", "-e", "trace=read,openat,newfstatat", "-o", file, process.execPath, cli.candidate, "status", "--detail"], { cwd: fx.dir, encoding: "utf8", timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
    const text = existsSync(file) ? readFileSync(file, "utf8") : "";
    const row = {};
    for (const key of ["read", "openat", "newfstatat"]) {
      const line = text.split("\n").find((l) => l.trim().endsWith(key));
      if (line) row[key] = Number(line.trim().split(/\s+/)[3]);
    }
    results.syscalls[`n${n}`] = row;
  }
}

// 4. Gate/status/provenance functional outcomes per size (candidate, one run).
results.outcomes = {};
for (const row of results.scaling.filter((r) => r.cli === "candidate" && r.command === "gate")) {
  results.outcomes[`n${row.n}`] = { gateExit: row.runs[0]?.exit ?? null };
}

writeFileSync(join(OUT, "raw", "results.json"), JSON.stringify(results, null, 2));
mkdirSync(join(OUT, "raw", "logs"), { recursive: true });
writeFileSync(join(OUT, "raw", "logs", "environment.txt"), JSON.stringify(results.environment, null, 2));
console.log(JSON.stringify(results, null, 2));
