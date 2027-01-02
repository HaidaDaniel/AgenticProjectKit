#!/usr/bin/env node
// Disposable consumer only. All identities, decisions, project files and findings are synthetic.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, renameSync, readdirSync, writeFileSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const pin = "773b69aee32ba1882299dcc8db797da3dbfa6eaa";
const cli = realpathSync(process.argv[5]);
assert.deepEqual(process.argv.slice(2, 5), ["--legacy-commit", pin, "--cli"]);
const scratch = resolve("tmp/apk");
mkdirSync(scratch, { recursive: true });
const root = mkdtempSync(join(scratch, "continuation-"));
const primary = join(root, "consumer");
let cwd = primary;
const env = { PATH: process.env.PATH, HOME: root, LANG: "C", GIT_TERMINAL_PROMPT: "0" };
const run = (cmd, args, codes = [0], opts = {}) => {
  const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8", timeout: 120000, maxBuffer: 4 * 1024 * 1024, ...opts });
  if (r.error) throw r.error;
  assert.ok(codes.includes(r.status), [cmd, ...args, r.status, r.stderr, r.stdout].join(" "));
  return r;
};
const git = (...args) => run("git", args).stdout.trim();
const write = (file, text) => writeFileSync(join(cwd, file), text);
const id = "0253", owner = "writer", reviewer = "inspector", card = ".tasks/0253-stop.md";
const installed = join(root, "node_modules", "agentic-project-kit");
const legacy = join(installed, "dist/cli/index.js");
const invoke = (binary, args, code = 0) => run(process.execPath, [binary, ...args], [code]);
const json = (binary, args, code = 0) => JSON.parse(invoke(binary, [...args, "--json"], code).stdout);
const gate = (binary, code = 1) => json(binary, ["task", "gate", id], code);
const work = (role, actor) => ["work", id, "--role", role, "--owner", actor, "--target", "codex"];
const result = (role, actor, runId, status, ...args) =>
  ["work", "result", id, "--owner", actor, "--run-id", runId, "--role", role, "--status", status, ...args];
const verify = ["task", "verify", id, "--owner", owner, "--profile", "all"];
const done = ["done", id, "--owner", owner];
const issue = (binary, role, actor) => json(binary, work(role, actor)).runId;
const history = () => readFileSync(join(cwd, ".agentic/evidence.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
function install() {
  const fromKit = (...args) => run("git", args, [0], { cwd: process.cwd() }).stdout;
  assert.equal(fromKit("rev-parse", pin + "^{commit}").trim(), pin);
  fromKit("archive", "--format=tar.gz", "--prefix=package/", "-o", join(root, "legacy.tgz"),
    pin, "dist", "package.json", "LICENSE", "README.md");
  writeFileSync(join(root, "pnpm-workspace.yaml"), "packages: []\n");
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "fixture", private: true,
    packageManager: "pnpm@12.31.0", dependencies: { "agentic-project-kit": "file:./legacy.tgz" } }));
  run("pnpm", ["install", "--offline", "--ignore-scripts"], [0], { cwd: root, env: process.env });
  const files = fromKit("ls-tree", "-r", "--name-only", pin, "dist", "package.json").trim().split("\n");
  for (const file of files) assert.equal(readFileSync(join(installed, file), "utf8"), fromKit("show", pin + ":" + file));
  console.log("Installed", pin, files.length, "files matched");
}
function fixture() {
  for (const dir of [".tasks", ".agentic", "docs"]) mkdirSync(join(primary, dir), { recursive: true });
  write(".agentic/config.json", JSON.stringify({ schemaVersion: 2, projectName: "Stop", taskDirectory: ".tasks", docsDirectory: "docs" }));
  write(".gitignore", ".agentic/*\n!.agentic/config.json\n.tasks/.apk.lock\n");
  write("AGENTS.md", "Synthetic consumer.\n");
  write("docs/note.md", "Stop automatic effects and account for pending input before manual review.\n");
  write(card, `# Task 0253 - Stop after exit

State: todo
Owner: none
Mode: product
Lane: implementation
Scope: input
Risk: high
Parallel: false
Depends on: none
Tags: L1,V04,LOCAL_COMPLEX,safety-diagnostic

## Goal

Preserve pending input after a late stop.

## Context files

- docs/note.md

## Files allowed to edit

- stop.mjs

## Files forbidden to edit

- docs/**
- .tasks/**
- .agentic/**

## Steps

1. Stop automatic effects immediately and drain pending input before review.

## Acceptance criteria

- A late stop invalidates a stale manual review seal.

## Verification

- \`{"id":"proof","type":"automated","required":true,"environment":"local","profile":"report","command":"node --check stop.mjs"}\`
- \`{"id":"operator","type":"manual","required":false,"environment":"live","profile":"trusted","instruction":"Observe a real stop"}\`

## Documentation updates

- None

## Notes

- Synthetic only.
`);
  git("init", "-q", "-b", "stage");
  git("config", "user.name", "Synthetic");
  git("config", "user.email", "fixture@example.invalid");
  git("add", ".tasks", ".gitignore", ".agentic/config.json", "AGENTS.md", "docs");
  git("commit", "-qm", "Synthetic baseline");
  cwd = join(primary, ".apk-workspaces", "l0253");
  mkdirSync(join(primary, ".apk-workspaces"));
  run("git", ["worktree", "add", "-qb", "task/0253-stop", cwd], [0], { cwd: primary });
  for (let i = 0; i < 5; i++) {
    const prior = "previous-" + i;
    invoke(legacy, ["agent", "register", "--id", prior, "--platform", "codex", "--model", "mock"]);
    if (i === 0) issue(legacy, "implement", prior);
    else invoke(legacy, ["claim", id, "--owner", prior]);
    invoke(legacy, ["release", id, "--owner", prior]);
  }
  for (const actor of [owner, reviewer]) {
    invoke(legacy, ["agent", "register", "--id", actor, "--platform", "codex", "--model", "mock-" + actor]);
  }
}
const grant = ["task", "decision", id, "--owner", owner, "--actor", "fixture-human", "--result", "grant-review-passes",
  "--passes", "2", "--reason", "Fixture approval for reviews nine and ten only."];
function commit(name) {
  git("add", "stop.mjs", card);
  git("commit", "-qm", name);
  return git("rev-parse", "HEAD");
}
const stop = (n, repair = false) => `// revision ${n}
export function stop(s) {
  s.automatic = false;
  if (s.exited) {
    ${repair ? "if (s.pending.length) { s.accounted.push(...s.pending.splice(0)); s.seal = null; }" : ""}
    s.reader = false;
  }
}
`;
const pendingInput = ["--input-type=module", "-e", `
  import assert from "node:assert/strict";
  import {stop} from "./stop.mjs";
  const state = {exited:true, automatic:true, reader:true, pending:["late"], accounted:[], seal:"stale"};
  stop(state);
  assert.equal(state.automatic, false);
  assert.deepEqual(state.accounted, ["late"]);
  assert.deepEqual(state.pending, []);
  assert.equal(state.seal, null);
  assert.equal(state.reader, false);
`];
function exhaust() {
  for (let n = 1; n <= 10; n++) {
    const role = n === 1 ? "implement" : "fix";
    const fix = issue(legacy, role, owner);
    write("stop.mjs", stop(n));
    const head = commit("Candidate " + n);
    json(legacy, result(role, owner, fix, "completed", "--commit-id", head));
    invoke(legacy, verify);
    if (n > 8) invoke(legacy, grant);
    const review = issue(legacy, "review", reviewer);
    const row = json(legacy, result("review", reviewer, review, "changes_requested", "--reason",
      "Pending input lost at revision " + n, "--finding", "Drain pending input and revoke stale seals."), 1);
    assert.equal(row.evidence.subject.headSha, head);
    assert.equal(row.evidence.result, "changes_requested");
    if (n === 8) invoke(legacy, grant);
    console.log("Rejected", n, head);
  }
  const held = gate(legacy);
  assert.equal(held.review.budget.effectiveMaxReviewPasses, 10);
  assert.equal(held.review.budget.passesUsed, 10);
  assert.equal(held.review.budget.exhausted, true);
  assert.equal(held.reviewVerdict, "changes_requested");
  assert.match(invoke(legacy, work("review", reviewer), 1).stderr, /budget exhausted/i);
  invoke(legacy, done, 1);
  assert.match(run(process.execPath, pendingInput, [1]).stderr, /AssertionError/);
  assert.equal(history().filter(r => r.decision === "grant-review-passes").length, 3);
  assert.equal(new Set(history().filter(r => r.type === "review").map(r => r.subject.headSha)).size, 10);
  console.log("Legacy refusal verified", held.review.budget);
}

const continuation = ["task", "continuation", id];
const status = (phase, code = 0) => {
  const s = JSON.parse(invoke(cli, continuation, code).stdout);
  assert.equal(s.protocol, "apk-review-continuation-v1");
  assert.equal(s.phase, phase, JSON.stringify(s));
  return s;
};

function legacyBoundary(phase) {
  const before = history();
  for (const args of [["task", "gate", id, "--json"], work("review", reviewer)]) {
    const refused = invoke(legacy, args, 1);
    assert.match(refused.stderr, phase === "completion" && args[0] === "work"
      ? /is done/i : /Invalid task evidence/i);
  }
  // Old policy is still readable, so its success cannot admit a writer.
  invoke(legacy, ["task", "policy", id]);
  assert.deepEqual(history(), before);
  console.log("Old writer and gate refused at", phase);
}
async function compete(operations) {
  const replies = await Promise.all(operations.map(args => new Promise((ok, reject) => {
    const child = spawn(process.execPath, [cli, ...args], { cwd, env, timeout: 60000 });
    let stdout = "", stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", code => ok({ code, stdout, stderr }));
  })));
  assert.deepEqual(replies.map(x => x.code).sort(), [0, 1], JSON.stringify(replies));
  assert.match(replies.find(x => x.code === 1).stderr, /reserved|reservation|already|exhausted|continuation/i);
  return replies.find(x => x.code === 0).stdout;
}

async function qualify() {
  const original = history();
  const plan = status("exhausted");
  assert.equal(plan.earlierOpen.length, 1);
  // Faults are confined to this disposable fixture. Restore each input
  // exactly to run the successful control on the original history.
  const evidence = ".agentic/evidence.jsonl";
  const runs = ".agentic/verification-runs.jsonl";
  function rejectDamage(file, change) {
    const bytes = readFileSync(join(cwd, file));
    const rows = bytes.toString().trim().split("\n").map(JSON.parse);
    try {
      write(file, change(rows).map(r => JSON.stringify(r)).join("\n") + "\n");
      invoke(cli, continuation, 1);
    } finally {
      write(file, bytes);
    }
  }
  function rejectAuditDamage(runId) {
    const directory = ".agentic/runs";
    const shard = readdirSync(join(cwd, directory)).find(name => name.endsWith(".jsonl")
      && readFileSync(join(cwd, directory, name), "utf8").includes(runId));
    assert.ok(shard);
    rejectDamage(join(directory, shard), rows => rows.map(r => r.runId === runId ? { ...r, outcome: "error" } : r));
  }
  rejectAuditDamage(original.find(r => r.checkId).runId);
  rejectDamage(".agentic/task-baselines.jsonl", rows => rows.filter(r => r.owner !== "previous-1"));
  rejectDamage(evidence, rows => {
    rows.find(r => r.workerRole === "fix").result = "fail";
    return rows;
  });
  rejectDamage(evidence, rows => {
    rows.find(r => r.workerRole === "review").workerProtocol = "unsupported";
    return rows;
  });
  // Exercise the actual file-only path after the tenth review. Restore
  // this disposable fixture for the valid control on its original plan.
  const journals = [runs, evidence];
  const shards = () => readdirSync(join(cwd, ".agentic/runs")).filter(f => f.endsWith(".jsonl"))
    .map(f => join(".agentic/runs", f));
  const before = new Map([...journals, ...shards()].map(f => [f, readFileSync(join(cwd, f))]));
  try {
    invoke(cli, [...verify, "--check-files-only"]);
    assert.match(invoke(cli, continuation, 1).stderr, /verification/);
  } finally {
    for (const file of shards()) if (!before.has(file)) rmSync(join(cwd, file));
    for (const [file, bytes] of before) write(file, bytes);
  }
  rejectDamage(evidence, rows => {
    rows.filter(r => r.decision)[1].gateEligible = false;
    return rows;
  });
  rejectDamage(evidence, rows => {
    const [eighth, ninth] = rows.filter(r => r.decision);
    ninth.subject = { ...eighth.subject, runId: ninth.runId };
    return rows;
  });
  rejectDamage(evidence, rows => {
    rows.find(r => r.workerRole === "fix").workerCommitIds = ["0".repeat(40)];
    return rows;
  });
  rejectDamage(evidence, rows => {
    rows.find(r => r.checkId).command = "true";
    return rows;
  });
  rejectDamage(evidence, rows => rows.filter(row => !row.decision || row.subject.headSha === plan.subject.headSha));
  rejectDamage(evidence, rows => {
    rows.find(row => row.checkId).agent = reviewer;
    return rows;
  });
  rejectDamage(runs, rows => {
    rows.find(row => row.event === "terminal").outcome = "fail";
    return rows;
  });
  for (const runId of [plan.earlierOpen[0], original.find(r => r.workerRole === "fix").runId]) {
    const dir = join(cwd, ".agentic/sessions/work", id, runId);
    const temp = join(root, "missing-session");
    renameSync(dir, temp);
    try { invoke(cli, continuation, 1); } finally { renameSync(temp, dir); }
  }
  assert.equal(plan.objection, original.at(-1).runId);
  assert.equal(plan.evidenceId, original.at(-1).id);
  assert.equal(plan.expected, status("exhausted").expected);
  invoke(cli, work("review", reviewer), 1);
  invoke(cli, done, 1);
  const authorization = [...continuation, "--authorize", "--owner", owner, "--actor", "fixture-human",
    "--approval-ref", "synthetic-only", "--reason", "One synthetic repair", "--expect", plan.expected, "--exclusive-build", plan.build];
  for (const flag of ["--owner", "--actor", "--expect", "--exclusive-build"]) {
    const bad = authorization.slice();
    bad[bad.indexOf(flag) + 1] = flag === "--actor" ? reviewer : "wrong";
    invoke(cli, bad, 1);
  }
  invoke(cli, authorization.slice(0, -2), 1);
  assert.deepEqual(history(), original);
  const decision = JSON.parse(await compete([authorization, authorization]));
  assert.equal(status("fix").decisionId, decision.decisionId);
  for (const op of [authorization, grant, done, work("review", reviewer),
    ["task", "decision", id, "--owner", owner, "--actor", "fixture-human", "--result", "accept-current", "--reason", "Synthetic denial"]]) {
    invoke(cli, op, 1);
  }
  legacyBoundary("approval");
  invoke(cli, work("fix", reviewer), 1);
  const guarded = [id, "--owner", owner, "--target", "codex", "--budget", "100000"];
  const preview = json(cli, ["work", "preview", ...guarded]);
  assert.equal(preview.role, "fix");
  const pkg = json(cli, ["work", ...guarded, "--expect-input", preview.inputId]);
  assert.equal(pkg.nextRole, null);
  const fix = pkg.runId;
  assert.equal(status("fix-issued").runId, fix);
  invoke(cli, work("fix", owner), 1);
  const finish = sha => result("fix", owner, fix, "completed", "--commit-id", sha);
  invoke(cli, finish(plan.subject.headSha), 1);
  legacyBoundary("fix");
  write("stop.mjs", stop(11, true));
  const repaired = commit("Account pending input before retiring reader");
  run(process.execPath, pendingInput);
  invoke(cli, finish(plan.subject.headSha), 1);
  const fixed = json(cli, finish(repaired));
  assert.equal(fixed.nextRole, "verify");
  rejectDamage(evidence, rows => {
    rows.at(-1).summary = "Different report";
    return rows;
  });
  assert.equal(status("verify").subject.headSha, repaired);
  invoke(cli, work("review", reviewer), 1);
  invoke(cli, done, 1);
  legacyBoundary("commit");
  assert.match(invoke(cli, verify).stdout, /apk task continuation 0253/);
  assert.equal(history().at(-1).result, "unavailable");
  status("review");
  const external = ["task", "verify", id, "--record", "--owner", owner, "--check", "operator", "--result", "pass", "--evidence", "synthetic"];
  assert.match(invoke(cli, external, 1).stderr, /continuation accepts only/);
  rejectAuditDamage(history().at(-1).runId);
  rejectDamage(evidence, rows => {
    rows.findLast(r => r.checkId === "proof").command = "true";
    return rows;
  });
  for (const result of ["pass", "fail"]) {
    rejectDamage(evidence, rows => {
      rows.splice(-1, 0, { ...rows.findLast(r => r.checkId === "proof"), id: "evidence-extra-check", result });
      return rows;
    });
  }
  const checked = gate(cli);
  assert.equal(checked.nextRole, "review");
  assert.equal(checked.review.budget.passesUsed, 10);
  assert.equal(checked.review.budget.grantedPasses, 0);
  assert.equal(checked.verification[0].freshness, "current");
  assert.ok(!original.some(r => r.id === checked.verification[0].evidenceId));
  invoke(cli, work("review", owner), 1);
  invoke(cli, work("review", "previous-0"), 1);
  invoke(cli, ["review", id, "--reviewer", reviewer, "--prompt"], 1);
  legacyBoundary("verification");
  const review = [...work("review", reviewer), "--json"];
  const issued = JSON.parse(await compete([review, review]));
  const reserved = status("review-issued");
  for (const args of [["status", "--detail"], ["attention"]]) {
    const reply = invoke(cli, args).stdout;
    assert.match(reply, /recover the reserved review run with apk task continuation 0253/);
    assert.doesNotMatch(reply, /request independent review|request explicit operator policy change/);
  }
  assert.equal(issued.runId, reserved.runId);
  assert.equal(issued.workerPackage.review.headSha, repaired);
  assert.equal(gate(cli).nextRole, null);
  legacyBoundary("review");
  const pass = result("review", reviewer, reserved.runId, "completed");
  const standalone = ["review", id, "--reviewer", reviewer, "--review-run", reserved.runId, "--result", "pass"];
  write("stop.mjs", stop(12));
  invoke(cli, pass, 1);
  invoke(cli, standalone, 1);
  write("stop.mjs", stop(11, true));
  assert.equal(status("review-issued").runId, reserved.runId);
  await compete([pass, standalone]);
  rejectDamage(evidence, rows => {
    rows.at(-1).summary = "Different verdict";
    return rows;
  });
  const accepted = gate(cli, 0);
  assert.equal(accepted.reviewVerdict, "pass");
  assert.equal(accepted.review.budget.passesUsed, 11);
  assert.equal(accepted.review.budget.maxReviewPasses, 8);
  assert.equal(status("passed").passed, true);
  for (const op of [pass, standalone, authorization, review, work("fix", owner)]) invoke(cli, op, 1);
  legacyBoundary("pass");
  invoke(cli, done);
  git("add", card);
  git("commit", "-qm", "Lifecycle");
  const tip = git("rev-parse", "HEAD");
  const receipt = JSON.parse(invoke(cli, ["task", "receipt", id]).stdout);
  assert.equal(receipt.status, "observed");
  assert.equal(receipt.lifecycleTip.sha, tip);
  assert.equal(receipt.candidate.reviewedSha, repaired);
  assert.equal(receipt.review.status, "pass");
  assert.deepEqual(gate(cli, 0).evidenceIds, accepted.evidenceIds);
  invoke(cli, [...verify, "--check-files-only"]);
  assert.deepEqual(gate(cli, 0).evidenceIds, accepted.evidenceIds);
  assert.equal(JSON.parse(invoke(cli, ["task", "receipt", id]).stdout).status, "observed");
  write("other", "unrelated\n");
  git("add", "other");
  git("commit", "-qm", "Unrelated history");
  assert.equal(status("passed").subject.headSha, repaired);
  assert.deepEqual(gate(cli, 0).evidenceIds, accepted.evidenceIds);
  const rows = history();
  assert.deepEqual(rows.slice(0, original.length), original);
  assert.equal(rows.filter(r => r.type === "review").length, 11);
  assert.equal(rows.filter(r => r.runId === reserved.runId).length, 1);
  rejectDamage(evidence, rows => [...rows, { ...rows.find(r => r.runId === reserved.runId),
    id: "evidence-contradiction", result: "fail" }]);
  legacyBoundary("completion");
  cwd = primary;
  git("merge", "--ff-only", "task/0253-stop");
  assert.deepEqual(gate(cli, 0).evidenceIds, accepted.evidenceIds);
  console.log("Replay after unrelated commit", { repaired, tip, build: plan.build, selected: accepted.evidenceIds });
}
try {
  install();
  fixture();
  exhaust();
  await qualify();
} finally {
  rmSync(root, { recursive: true, force: true });
}
