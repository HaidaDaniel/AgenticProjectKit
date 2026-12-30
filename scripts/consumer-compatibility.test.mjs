// Disposable compatibility exercises only. No live adapter, deployment, enrollment or network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { test } from "node:test";
import { homedir } from "node:os";
import { assertModuleSurface, compareDistTrees, hashDirectory, hashText, packLocalPackage } from "./standalone-qualification.mjs";

const pin = "773b69aee32ba1882299dcc8db797da3dbfa6eaa";
const task = "0001";
const owner = "writer";
const reviewer = "inspector";
const card = ".tasks/0001-change-report.md";
const read = path => readFileSync(path, "utf8");
const env = {
  PATH: process.env.PATH, LC_ALL: "C", GIT_NO_LAZY_FETCH: "1",
  GIT_CONFIG_SYSTEM: resolve("tmp/apk/fixture-system"),
  GIT_CONFIG_GLOBAL: resolve("tmp/apk/fixture-global"),
};

function run(cwd, program, args, exit = 0, input) {
  const r = spawnSync(program, args, { cwd, env, input, maxBuffer: 16 * 1024 * 1024, timeout: 120000 });
  if (r.error) throw r.error;
  assert.equal(r.status, exit, [program, ...args, r.stderr, r.stdout.subarray(0, 500)].join(" "));
  return exit !== 0 && !r.stdout.length ? r.stderr : r.stdout;
}

const git = (cwd, ...args) => run(cwd, "git", args).toString().trim();
function commit(cwd, title, ...files) {
  git(cwd, "add", "--", ...files);
  git(cwd, "commit", "-qm", title);
  return git(cwd, "rev-parse", "HEAD");
}

function project(t) {
  const base = resolve("tmp/apk");
  mkdirSync(base, { recursive: true });
  assert.equal(realpathSync(base), base);
  const scratch = mkdtempSync(join(base, "adapter-"));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const root = join(scratch, "project");
  mkdirSync(root);
  git(root, "init", "-q", "--initial-branch=staging");
  git(root, "config", "user.name", "Fixture");
  git(root, "config", "user.email", "fixture@example.invalid");
  return { root, scratch };
}

async function payload(scratch, legacy) {
  // Pin bytes for the historical build. For the current build capture a local test
  // identity once. Neither synthetic tar digest is a published GitHub SRI.
  const source = legacy ? pin : git(".", "rev-parse", "HEAD");
  const archive = legacy
    ? run(".", "git", ["--no-replace-objects", "archive", "--format=tar", pin, "dist", "package.json"])
    : run(".", "tar", ["-cf", "-", "dist", "package.json"]);
  const dir = join(scratch, "payload");
  mkdirSync(dir);
  run(dir, "tar", ["-xf", "-"], 0, archive);
  const manifest = readFileSync(join(dir, "package.json"));
  const profile = {
    source, version: JSON.parse(manifest).version, manifest: hashText(manifest),
    dist: (await hashDirectory(join(dir, "dist"))).treeHash,
    localIntegrity: "sha512-" + createHash("sha512").update(archive).digest("base64"),
    gate: "apk-task-gate-v1", worker: "apk-worker-v1", inventory: "apk-worktree-inventory-v1",
    naming: legacy ? "legacy" : "apk-branch-plan-v1",
  };
  if (legacy) {
    assert.equal(profile.version, "0.6.6");
    assert.equal(profile.manifest, "822aa9a069dcb201c1bf40b8b3bc622cc9058ac9b3a18816e2597ce8d3ef76ad");
    assert.equal(profile.dist, "272902219a27f9018411fba415072896561332ef119b27ce9108d015399a13a0");
  }
  const entry = join(dir, "dist/cli/index.js");
  const cli = (cwd, args, exit) => run(cwd, process.execPath, [entry, ...args], exit).toString();
  const json = (cwd, args, exit) => JSON.parse(cli(cwd, [...args, "--json"], exit));
  return { cli, json, profile };
}

function seed(root, cli, legacy, held) {
  mkdirSync(join(root, ".agentic"));
  const branchPolicy = { mode: "enforce", stable: "master", integration: "staging", prefixes: { task: "change" } };
  writeFileSync(join(root, ".agentic/config.json"), JSON.stringify(legacy ? {} : { branchPolicy }));
  writeFileSync(join(root, ".gitignore"), ".agentic/*\n!.agentic/config.json\n.apk-workspaces/\n");
  writeFileSync(join(root, "report.txt"), "original\n");
  const checks = [{ id: "local", type: "automated", required: true, environment: "local",
    profile: "report", command: `node -e "if(!require('fs').readFileSync('report.txt','utf8').startsWith('change')) process.exit(1)"` }];
  if (held) checks.push({ ...checks[0], id: "hosted", environment: "ci", profile: "trusted" });
  cli(root, ["task", "create", "--mode", "mvp", "--lane", "tests", "--title", "Change report", "--scope", "report", "--risk", "high",
    "--allowed", "report.txt", "--context", "report.txt", "--parallel", "--verification-json", JSON.stringify(checks)]);
  const base = commit(root, "Contract", ".gitignore", ".agentic/config.json", "report.txt", card);
  git(root, "branch", "master", base);
  for (const agent of [owner, reviewer]) cli(root, ["agent", "register", "--id", agent, "--platform", "generic", "--model", "fixture"]);
  return base;
}

// Persist before dispatch. Exercise stale bindings and an interrupted response
// without creating another APK worker run. The real scheduler stays downstream.
function transition(path, assigned, event, receipts) {
  const state = JSON.parse(read(path));
  assert.deepEqual(state.assigned, assigned);
  const allowed = { prepared: ["launch", "cancel"], running: ["pause", "close"], paused: ["resume", "cancel"], canceled: ["close"] };
  assert.ok(allowed[state.phase]?.includes(event));
  if (event === "launch") {
    state.launches++;
    if (receipts) state.receipts = receipts;
  }
  if (event === "resume") assert.deepEqual(state.receipts, receipts);
  state.phase = { launch: "running", pause: "paused", resume: "running", cancel: "canceled", close: "closed" }[event];
  writeFileSync(path, JSON.stringify(state));
  return state;
}

function route(inventory, root, base, serialReady) {
  assert.equal(inventory.protocol, "apk-worktree-inventory-v1");
  assert.ok(inventory.complete && inventory.diagnostics.length === 0);
  assert.equal(inventory.primary.path, root);
  assert.equal(inventory.primary.head, base);
  const registered = inventory.entries.filter(e => {
    if (e.state !== "missing") {
      assert.ok(["primary", "managed", "detached", "locked", "unmanaged-internal", "unmanaged-external",
        "legacy-side-checkout", "stale"].includes(e.state));
      return true;
    }
    assert.ok(!e.head && e.ownership === "unknown" && e.bindingConfidence === "observed"
      && e.workspaceId && e.worktreeId && /^\d{4}$/.test(e.taskId) && e.path.startsWith("/"));
    return false;
  });
  const primary = registered.filter(e => e.state === "primary");
  assert.equal(primary.length, 1);
  assert.equal(primary[0].path, root);
  assert.equal(primary[0].head, base);
  assert.ok(registered.length <= 32);
  if (registered.length < 32) return "managed";
  assert.equal(serialReady, true);
  return "serial";
}

test("synthetic inventory distinguishes retained records, registered slots and serial admission", () => {
  const root = "/fixture";
  const head = "a".repeat(40);
  const primary = { state: "primary", path: root, head };
  const missing = { state: "missing", ownership: "unknown", bindingConfidence: "observed",
    workspaceId: "saved", taskId: task, worktreeId: "record", path: "/saved" };
  const inventory = { protocol: "apk-worktree-inventory-v1", complete: true, diagnostics: [], primary,
    entries: [primary, missing, ...Array.from({ length: 30 }, () => ({ state: "locked" }))] };
  assert.equal(route(inventory, root, head, false), "managed");
  assert.throws(() => route({ ...inventory, complete: false }, root, head));
  assert.throws(() => route({ ...inventory, diagnostics: ["changed"] }, root, head));
  assert.throws(() => route({ ...inventory, entries: [primary, { ...missing, head }] }, root, head));
  assert.throws(() => route({ ...inventory, entries: [primary, { state: "unrecognized" }] }, root, head));
  inventory.entries.push({ state: "detached" });
  assert.throws(() => route(inventory, root, head, false));
  assert.equal(route(inventory, root, head, true), "serial");
  inventory.entries.push({ state: "stale" });
  assert.throws(() => route(inventory, root, head, true));
});

function checkGate(g, expected, state) {
  assert.ok(Buffer.byteLength(JSON.stringify(g)) <= 1024 * 1024);
  const keys = "protocol taskId state passed subject changedFiles outOfScopeFiles forbiddenTouchedFiles attribution policy dependencies verification review reviewVerdict evidenceIds blockers diagnostics comparisonKnown evidenceRequiredAtDone resourceUsageAtEval nextRole".split(" ");
  assert.ok(Object.keys(g).every(k => keys.includes(k)));
  assert.ok(Object.keys(g.subject).every(k => ["taskId", "repository", "baselineId", "candidateId", "worktreeId", "headSha", "runId"].includes(k)));
  assert.equal(g.taskId, task);
  assert.equal(g.subject.taskId, task);
  assert.equal(g.protocol, "apk-task-gate-v1");
  assert.equal(g.state, state);
  for (const key of ["repository", "headSha", "candidateId", "baselineId", "worktreeId"]) {
    assert.equal(g.subject[key], expected.subject[key]);
  }
  assert.equal(g.subject.repository, "git");
  assert.match(g.subject.headSha, /^[0-9a-f]{40}$/);
  assert.match(g.subject.candidateId, /^candidate:[0-9a-f]{64}$/);
  assert.match(g.subject.baselineId, /^baseline:[0-9a-f]{64}$/);
  assert.match(g.subject.worktreeId, /^worktree:[0-9a-f]{64}$/);
  assert.equal(g.policy.taskId, task);
  assert.equal(g.policy.requirements.automatedVerification, true);
  assert.equal(g.policy.requirements.independentReview, true);
  assert.deepEqual(g.policy.blockers, []);
  assert.equal(g.comparisonKnown, true);
  assert.equal(g.passed, true);
  assert.equal(g.nextRole, null);
  assert.equal(g.reviewVerdict, "pass");
  assert.equal(g.review.reviewer, reviewer);
  assert.equal(g.review.freshness, "current");
  assert.equal(g.review.outcome, "pass");
  assert.equal(g.review.evidenceId, expected.review);
  for (const list of [g.blockers, g.outOfScopeFiles, g.forbiddenTouchedFiles]) assert.deepEqual(list, []);
  const required = g.verification.filter(v => v.required);
  assert.deepEqual(required.map(v => v.checkId), ["local"]);
  const proof = [...required.map(v => v.evidenceId), g.review.evidenceId];
  assert.equal(new Set(proof).size, proof.length);
  assert.ok(Array.isArray(g.evidenceIds) && proof.every(id => typeof id === "string" && g.evidenceIds.includes(id)));
  assert.equal(required[0].evidenceId, expected.check);
  assert.ok(g.verification.every(v => !v.required || (v.result === "pass" && v.freshness === "current")));
}

for (const legacy of [true, false]) {
  const label = legacy ? "0392" : "planned";
  test(label + " managed assignment retains profile, worker, review and completion across restart", async t => {
    const { root, scratch } = project(t);
    const { cli, json, profile } = await payload(scratch, legacy);
    const base = seed(root, cli, legacy, false);
    const plan = legacy ? { branch: "opencode/supervised-0001", baselineHeadSha: base, target: "staging" }
      : json(root, ["workspaces", "plan", "--task", task]);
    const { branch, target, baselineHeadSha } = plan;
    if (!legacy) {
      assert.equal(plan.protocol, profile.naming);
      assert.equal(plan.policyVersion, 1);
      assert.equal(branch, "change/0001-change-report");
      assert.equal(target, "staging");
      assert.equal(baselineHeadSha, base);
    }
    const name = legacy ? "supervised-0001" : "batch-0001";
    const cwd = join(root, ".apk-workspaces", name);
    const op = join(scratch, "operation.json");
    const assigned = { task, owner, profile, branch, cwd, target, baselineHeadSha,
      ...(legacy ? {} : { policy: plan.policyId, policyVersion: plan.policyVersion, plan: plan.planId }) };
    writeFileSync(op, JSON.stringify({ assigned, phase: "prepared", launches: 0 }));
    const prepare = ["workspaces", "prepare", "--task", task, "--owner", owner, "--name", name,
      "--branch", branch, "--baseline", base, ...(legacy ? [] : ["--expect-plan", plan.planId])];
    assert.equal(route(json(root, ["workspaces", "inventory", "--paths"]), root, base, false), "managed");
    const r = json(root, prepare);
    assert.equal(r.protocol, "apk-workspace-state-v1");
    assert.equal(r.claimed, true);
    assert.equal(r.checkoutPath, cwd);
    const w = r.workspace;
    assert.deepEqual([w.taskId, w.owner, w.branch, w.baselineHeadSha, w.worktreePath], [task, owner, branch, base, cwd]);
    assert.equal(json(root, prepare).workspace.id, w.id);
    assert.equal(git(cwd, "symbolic-ref", "--short", "HEAD"), branch);
    const inventory = json(root, ["workspaces", "inventory", "--paths"]);
    assert.equal(inventory.protocol, profile.inventory);
    assert.ok(inventory.complete && !inventory.diagnostics.length);
    const matches = inventory.entries.filter(e => e.taskId === task);
    assert.equal(matches.length, 1);
    const [binding] = matches;
    assert.equal(binding.path, cwd);
    assert.deepEqual([binding.ownership, binding.bindingConfidence, binding.workspaceId, binding.branch, binding.head],
      ["proved", "proved", w.id, "refs/heads/" + branch, base]);

    const issue = (role, agent, exit) => {
      const raw = cli(cwd, ["work", task, "--role", role, "--owner", agent, "--target", "codex", "--json"], exit);
      if (exit) return raw;
      const run = JSON.parse(raw);
      assert.equal(run.workerPackage.protocol, profile.worker);
      assert.equal(run.workerPackage.provenance.runId, run.runId);
      return run;
    };
    const submit = (run, agent, status, extra, exit) => cli(cwd, ["work", "result", task, "--owner", agent,
      "--run-id", run.runId, "--role", run.workerPackage.role, "--status", status, ...extra, "--json"], exit);
    const verify = () => cli(cwd, ["task", "verify", task, "--owner", owner]);
    const gate = exit => json(cwd, ["task", "gate", task], exit);
    const worker = issue("implement", owner);
    const receipts = () => Object.values(worker.session).map(path => hashText(read(join(cwd, path)).trim()));
    const saved = receipts();
    for (const key of Object.keys(profile)) {
      assert.throws(() => transition(op, { ...assigned, profile: { ...profile, [key]: "drift" } }, "launch"));
    }
    transition(op, assigned, "launch", saved);
    transition(op, assigned, "pause");
    for (const key of Object.keys(assigned)) assert.throws(() => transition(op, { ...assigned, [key]: "changed" }, "resume"));
    assert.throws(() => transition(op, assigned, "resume", [...saved, "changed"]));
    assert.equal(transition(op, assigned, "resume", receipts()).launches, 1);
    assert.deepEqual(receipts(), saved);
    writeFileSync(join(cwd, "report.txt"), "change\n");
    const first = commit(cwd, "Implementation", "report.txt", card);
    submit(worker, owner, "completed", ["--commit-id", first]);
    verify();
    issue("review", owner, 1);
    const review = issue("review", reviewer);
    const journal = join(cwd, ".agentic/evidence.jsonl");
    const before = read(journal);
    assert.match(submit(review, reviewer, "completed", ["--finding", "Fix output"], 1), /advisory:/);
    assert.equal(read(journal), before);
    submit(review, reviewer, "changes_requested", ["--finding", "Fix output", "--reason", "Output incomplete"], 1);
    const fix = issue("fix", owner);
    assert.equal(fix.workerPackage.handoff.fromRunId, review.runId);
    assert.ok(fix.workerPackage.handoff.findings.includes("Fix output"));
    writeFileSync(join(cwd, "report.txt"), "change complete\n");
    const candidate = commit(cwd, "Address finding", "report.txt", card);
    submit(fix, owner, "completed", ["--commit-id", candidate]);
    assert.equal(gate(1).passed, false);
    verify();
    const fresh = issue("review", reviewer);
    assert.notEqual(fresh.runId, review.runId);
    submit(fresh, reviewer, "completed", []);
    const subject = fresh.workerPackage.provenance;
    assert.equal(subject.headSha, candidate);
    const proof = read(journal).trim().split("\n").map(line => JSON.parse(line)).filter(e =>
      e.gateEligible && e.result === "pass" && e.subject.candidateId === subject.candidateId);
    const expected = {
      subject,
      review: proof.find(e => e.type === "review" && e.agent === reviewer && e.runId === fresh.runId)?.id,
      check: proof.find(e => e.checkId === "local" && e.agent === owner)?.id,
    };
    assert.ok(expected.review && expected.check);
    function inspectGate(g, state) {
      checkGate(g, expected, state);
      const stale = { ...g.review, freshness: "stale" };
      const shared = { ...g.review, evidenceId: expected.check };
      const noId = { ...g.subject };
      delete noId.candidateId;
      for (const drift of [
        { nextRole: undefined }, { nextRole: "review" }, { extra: true }, { comparisonKnown: false },
        { subject: noId }, { subject: { ...g.subject, candidateId: review.workerPackage.provenance.candidateId } },
        { review: stale }, { review: shared }, { evidenceIds: undefined }, { evidenceIds: [] },
        { evidenceIds: [expected.review] }, { evidenceIds: [expected.check] },
        { verification: [{ ...g.verification[0], freshness: "stale" }] },
      ]) assert.throws(() => checkGate({ ...g, ...drift }, expected, state));
    }
    inspectGate(gate(0), "review");
    cli(cwd, ["done", task, "--owner", owner]);
    const tip = commit(cwd, "Owner completion", card);
    assert.equal(git(cwd, "diff", "--name-only", candidate, tip), card);
    assert.equal(git(cwd, "status", "--porcelain"), "");
    git(root, "merge", "--ff-only", branch);
    assert.equal(git(root, "status", "--porcelain"), "");
    for (const sha of [candidate, tip]) git(root, "merge-base", "--is-ancestor", sha, target);
    assert.equal(git(root, "show", target + ":report.txt"), "change complete");
    inspectGate(json(root, ["task", "gate", task]), "done");
    assert.equal(transition(op, assigned, "close").launches, 1);
    assert.throws(() => transition(op, assigned, "launch"));
  });

  test(label + " serial claim holds missing hosted proof and cancellation cannot relaunch", async t => {
    const { root, scratch } = project(t);
    const { cli, json, profile } = await payload(scratch, legacy);
    const base = seed(root, cli, legacy, true);
    const branch = legacy ? "opencode/supervised-0001" : json(root, ["workspaces", "plan", "--task", task]).branch;
    const op = join(scratch, "serial.json");
    const assigned = { branch, profile, base, owner, task };
    writeFileSync(op, JSON.stringify({ assigned, phase: "prepared", launches: 0 }));
    git(root, "switch", "-qc", branch, base);
    cli(root, ["claim", task, "--owner", owner]);
    transition(op, assigned, "launch");
    writeFileSync(join(root, "report.txt"), "change\n");
    commit(root, "Serial candidate", card, "report.txt");
    cli(root, ["task", "verify", task, "--owner", owner, "--profile", "report"], 1);
    const held = json(root, ["task", "gate", task], 1);
    assert.equal(held.passed, false);
    assert.ok(held.verification.some(v => v.checkId === "local" && v.result === "pass"));
    assert.ok(held.verification.some(v => v.checkId === "hosted" && v.result === "missing"));
    transition(op, assigned, "pause");
    transition(op, assigned, "cancel");
    cli(root, ["cancel", task, "--owner", owner, "--reason", "Disposable canceled operation"]);
    assert.equal(transition(op, assigned, "close").launches, 1);
    assert.throws(() => transition(op, assigned, "resume"));
    assert.match(read(join(root, card)), /State: canceled/);
  });
}

test("0613-0466 offline installed ESM API matches JSON and preserves package paths", { timeout: 150000 }, async t => {
  const { root, scratch } = project(t);
  const packed = await packLocalPackage(process.cwd(), { workRoot: join(scratch, "pack") });
  const name = "agentic-project-kit";
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "api-fixture", private: true, type: "module",
    dependencies: { [name]: "file:" + packed.tarballPath } }));
  writeFileSync(join(root, "pnpm-workspace.yaml"), "packages: []\n");
  const install = mode => {
    const result = spawnSync("pnpm", ["install", mode, "--offline", "--ignore-scripts", "--store-dir", join(scratch, "store")], {
      cwd: root, encoding: "utf8", timeout: 60000,
      env: { ...env, HOME: scratch, COREPACK_HOME: process.env.COREPACK_HOME ?? join(homedir(), ".cache/node/corepack"),
        COREPACK_ENABLE_NETWORK: "0", COREPACK_ENABLE_PROJECT_SPEC: "0" },
    });
    assert.equal(result.status, 0, result.stderr + result.stdout);
  };
  install("--no-frozen-lockfile");
  const lock = read(join(root, "pnpm-lock.yaml"));
  install("--frozen-lockfile");
  assert.equal(read(join(root, "pnpm-lock.yaml")), lock);
  const installed = realpathSync(join(root, "node_modules", name));
  assert.ok(installed.startsWith(join(root, "node_modules") + sep));
  assert.equal(existsSync(join(installed, "src")), false);
  assertModuleSurface(packed.manifest, JSON.parse(read(join(installed, "package.json"))));
  const dist = await compareDistTrees(resolve("dist"), join(installed, "dist"));
  assert.ok(dist.files["api/v1.js"]);
  for (const alias of ["apkit", "apk", name]) {
    assert.equal(run(root, join(root, "node_modules/.bin", alias), ["--version"]).toString().trim(), name + " " + packed.version);
  }
  const entry = join(installed, "dist/cli/index.js");
  run(root, process.execPath, [entry, "task", "create", "--mode", "mvp", "--lane", "tests", "--title", "Change report",
    "--scope", "report", "--risk", "low", "--allowed", "report.txt", "--context", "report.txt", "--verification", "true"]);
  const probe = join(root, "client.mjs");
  writeFileSync(probe, `
    import assert from "node:assert/strict";
    import { fileURLToPath } from "node:url";
    import { createRequire } from "node:module";
    import { join } from "node:path";
    const installed = process.argv[2];
    const options = JSON.parse(process.argv[3]);
    // Dispatch would mutate a project, print usage or set a failing exit code.
    process.argv.splice(2, Infinity, "agent", "register", "--id", "unexpected", "--platform", "generic", "--model", "fixture");
    const api = await import("agentic-project-kit/dist/api/v1.js");
    const key = "agentic-project-kit";
    const resolve = createRequire(import.meta.url).resolve;
    assert.equal(fileURLToPath(import.meta.resolve(key + "/dist/api/v1.js")), join(installed, "dist/api/v1.js"));
    assert.equal(resolve(key), join(installed, "dist/cli/index.js"));
    assert.equal(resolve(key + "/"), resolve(key));
    assert.equal(resolve(key + "/package"), join(installed, "package.json"));
    assert.equal(resolve(key + "/package.json"), join(installed, "package.json"));
    for (const path of JSON.parse(process.env.DIST_PATHS)) {
      const full = join(installed, "dist", path);
      const specifier = key + "/dist/" + path;
      assert.equal(resolve(specifier), full);
      if (path.endsWith(".js")) assert.equal(resolve(specifier.slice(0, -3)), full);
      if (path.endsWith("/index.js")) {
        assert.equal(resolve(specifier.slice(0, -9)), full);
        assert.equal(resolve(specifier.slice(0, -8)), full);
      }
    }
    const legacy = await import("agentic-project-kit/dist/core/tasks/index.js");
    assert.equal(api.parseTaskMarkdown, legacy.parseTaskMarkdown);
    for (const method of ["claimTask", "writeTaskFile", "doneTask", "createTask", "verifyTask", "registerAgent", "runTasksCommand"]) {
      assert.equal(method in api, false);
    }
    const result = await api.inspectTasks(process.cwd(), options);
    assert.equal(result.protocol, api.TASK_INSPECT_PROTOCOL);
    if (result.complete) {
      const raw = (await import("node:fs")).readFileSync(result.tasks[0].path, "utf8");
      const parsed = api.parseTaskMarkdown(raw);
      assert.deepEqual(api.parseTaskMarkdown(api.renderTaskMarkdown(parsed)), parsed);
      assert.deepEqual(api.resolveTaskPolicy(parsed), result.tasks[0].policy);
      const overlap = api.findTaskPathContractOverlaps(["src/a"], ["src/**"])[0];
      assert.match(api.renderTaskPathContractOverlap(overlap), /overlap/);
    }
    console.log(JSON.stringify(result));
  `);
  const compare = async (options, argv, code) => {
    const before = await hashDirectory(root);
    const client = spawnSync(process.execPath, [probe, installed, JSON.stringify(options)], { cwd: root,
      env: { ...env, DIST_PATHS: JSON.stringify(Object.keys(dist.files)) }, encoding: "utf8", timeout: 30000 });
    assert.equal(client.status, 0, client.stderr);
    assert.equal(client.stderr, "");
    const output = run(root, process.execPath, [entry, "tasks", "inspect", ...argv, "--json"], code).toString();
    assert.deepEqual(JSON.parse(client.stdout), JSON.parse(output));
    assert.deepEqual(await hashDirectory(root), before);
  };
  await compare({ all: true, level: 3 }, ["--all", "--level", "3"], 0);
  await compare({ ids: ["0999"] }, ["--ids", "0999"], 1);
  await compare({ all: true, write: true }, ["--all", "--write"], 2);
  await compare({ all: true, include: ["unknown"] }, ["--all", "--include", "unknown"], 2);
  writeFileSync(join(root, card), "invalid");
  await compare({ all: true }, ["--all"], 1);
});
