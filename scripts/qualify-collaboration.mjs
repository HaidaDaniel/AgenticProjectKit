// Supplement the standalone matrix with an installed consumer of the five
// collaboration commands. Run only against a previously verified package.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { devNull, homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { compareDistTrees, packLocalPackage } from "./standalone-qualification.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const args = process.argv.slice(2);
assert(args.length === 0 || (args.length === 2 && args[0] === "--installed" && args[1]),
  "Usage: node scripts/qualify-collaboration.mjs [--installed <package-directory>]");
const scratch = join(root, "tmp/apk");
mkdirSync(scratch, { recursive: true });
const work = mkdtempSync(join(scratch, "collaboration-"));
const project = join(work, "fixture");
const env = {
  PATH: process.env.PATH, HOME: work, TMPDIR: work, LANG: "C", TZ: "UTC",
  COREPACK_HOME: process.env.COREPACK_HOME ?? join(homedir(), ".cache/node/corepack"),
  COREPACK_ENABLE_PROJECT_SPEC: "0", COREPACK_ENABLE_NETWORK: "0",
  GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: "1",
  GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0",
};
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const render = value => JSON.stringify(value, null, 2) + "\n";
const observations = [];

function run(bin, argv, { cwd = project, expected = 0, input = "" } = {}) {
  const result = spawnSync(bin, argv, { cwd, env, input, encoding: "utf8", timeout: 60000 });
  if (result.error) throw result.error;
  assert.equal(result.status, expected, `${argv[0]} failed: ${result.stderr.slice(-400)}`);
  if (expected) assert.equal(result.stdout, "");
  return expected ? result.stderr : result.stdout;
}

async function installation() {
  if (args.length) return realpathSync(args[1]);
  const { tarballPath } = await packLocalPackage(root, { workRoot: work });
  const cwd = join(work, "consumer");
  mkdirSync(cwd);
  writeFileSync(join(cwd, "package.json"), render({
    name: "collaboration-check", private: true,
    devDependencies: { [manifest.name]: "file:" + relative(cwd, tarballPath) },
  }));
  run("pnpm", ["install", "--offline", "--ignore-scripts", "--no-frozen-lockfile",
    "--store-dir", join(work, "store")], { cwd });
  return realpathSync(join(cwd, "node_modules", manifest.name));
}

try {
  const installed = await installation();
  assert.equal(basename(dirname(installed)), "node_modules");
  assert.equal(basename(installed), manifest.name);
  const { fileCount, treeHash } = await compareDistTrees(join(root, "dist"), join(installed, "dist"));
  mkdirSync(project);
  const git = (...argv) => run("git", argv).trim();
  const apk = (argv, options) => run(process.execPath, [join(installed, "dist/cli/index.js"), ...argv], options);
  function check(command, flags, input = "", refusal) {
    const expected = refusal ? 1 : 0;
    const output = apk(["collaboration", command, ...flags], { expected, input });
    if (refusal) assert.match(output, refusal);
    assert.doesNotMatch(output, /private-agent|private-title|ran\.txt|private-command/);
    observations.push({ command, exit: expected });
    return refusal ? undefined : JSON.parse(output);
  }
  assert.equal(apk(["--version"]).trim(), manifest.name + " " + manifest.version);
  git("init", "-q", "--initial-branch=sample", "--object-format=sha1");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  mkdirSync(join(project, ".agentic"));
  writeFileSync(join(project, ".agentic/config.json"), render({
    schemaVersion: 2, projectName: "Demo", defaultMode: "mvp", documentationProfile: "minimal",
    taskDirectory: ".tasks", docsDirectory: "docs",
  }));
  const card = JSON.parse(apk(["backlog", "add", "--title", "Sample idea", "--motivation", "offline probe", "--json"]));
  apk(["task", "create", "--title", "private-title", "--mode", "mvp", "--risk", "low", "--lane", "implementation",
    "--scope", "demo", "--context", ".agentic/config.json", "--steps", "Review edits", "--acceptance", "Check edits",
    "--allowed", "src/demo.ts", "--verification-json", JSON.stringify([{ id: "unit", type: "automated",
      required: true, environment: "local", profile: "deterministic", command: "echo private-command > ran.txt" }])]);
  git("add", "--", ".agentic/config.json", card.path, ".tasks/0001-private-title.md");
  git("commit", "-qm", "Initial fixture");
  const base = git("rev-parse", "HEAD");
  const identity = ["--repository", "sample/project", "--baseline", base];
  const ref = ["--ref", "refs/heads/sample", "--expect"];
  apk(["agent", "register", "--id", "private-agent", "--platform", "fixture", "--model", "fixture"]);
  apk(["claim", "0001", "--owner", "private-agent"]);
  const snapshot = check("snapshot", [...identity, "--tasks", "0001:team:src"]);
  assert.equal(snapshot.tasks[0].state, "doing");
  mkdirSync(join(project, "docs/collaboration"), { recursive: true });
  writeFileSync(join(project, "docs/collaboration/status.json"), render(snapshot));
  git("add", "--", "docs/collaboration/status.json");
  git("commit", "-qm", "Advisory snapshot");
  const tip = git("rev-parse", "HEAD");
  const state = () => [git("rev-parse", "HEAD"), git("status", "--porcelain"), git("diff", "HEAD")];
  const before = state();
  const result = check("knowledge", [...ref, tip, "--query", "offline probe"]);
  assert.equal(result.items[0].id, card.id);
  assert.equal(result.advisory, true);
  const validation = check("knowledge", [...ref, tip, "--validate"]);
  assert.equal(validation.protocol, "apk-knowledge-validation-v1");
  assert.equal(validation.state, "valid");
  assert.equal(validation.counts.scanned, 1);
  const aliasValidation = check("validate", [...ref, tip]);
  assert.equal(aliasValidation.state, "valid");
  check("knowledge", [...ref, base], "", /changed ref/);
  git("checkout", "-qb", "incompatible", tip);
  mkdirSync(join(project, "docs/proposals/project"), { recursive: true });
  writeFileSync(join(project, "docs/proposals/project/note.md"), "# Free-form private-note-body\n");
  git("add", "--", "docs/proposals/project/note.md");
  git("commit", "-qm", "incompatible nested collection");
  const incompatibleTip = git("rev-parse", "HEAD");
  git("checkout", "-q", "sample");
  const incompatible = spawnSync(process.execPath, [join(installed, "dist/cli/index.js"), "collaboration", "knowledge",
    "--ref", "refs/heads/incompatible", "--expect", incompatibleTip, "--validate"], { cwd: project, env, encoding: "utf8", timeout: 60000 });
  assert.equal(incompatible.status, 1);
  const incompatibleJson = JSON.parse(incompatible.stdout);
  assert.equal(incompatibleJson.state, "incompatible");
  assert.ok(incompatibleJson.diagnostics.some((entry) => entry.code === "nested-directory"));
  assert.doesNotMatch(incompatible.stdout + incompatible.stderr, /private-note-body/);
  observations.push({ command: "knowledge --validate", exit: 0 }, { command: "knowledge --validate incompatible", exit: 1 });
  const status = check("status", [...ref, tip, ...identity]);
  assert.deepEqual(status.snapshot, snapshot);
  assert.equal(status.authority, "none");
  assert.equal(status.baselineRelation, "same");
  const selection = ["--repository", "sample/project", "--baseline", tip];
  const draft = check("packet", [...selection, "--task", "0001", "--files", "src/demo.ts", "--checks", "unit"]);
  const expected = digest(draft.packet);
  assert.equal(draft.packetSha256, expected);
  const edits = [{ path: "src/demo.ts", text: "Proposed content\n" }];
  draft.result = { id: draft.packet.id, packetSha256: expected, contributor: "helper", edits, patchSha256: digest(edits) };
  const inspect = [...selection, "--expect", expected];
  const report = check("inspect", inspect, render(draft));
  assert.equal(report.patchSha256, digest(edits));
  assert.equal(report.authority, "none");
  assert.equal(report.replay, "unknown");
  edits[0].text = "Changed after hashing\n";
  check("inspect", inspect, render(draft), /Patch digest mismatch/);
  assert.deepEqual(state(), before);
  for (const path of ["src/demo.ts", "ran.txt"]) assert(!existsSync(join(project, path)));
  console.log(render({ version: manifest.version, source: args.length ? "installed" : "local-pack",
    fileCount, treeHash, observations, outcome: "pass" }));
} finally {
  rmSync(work, { recursive: true, force: true });
}
