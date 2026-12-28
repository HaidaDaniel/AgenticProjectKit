// Explicit, networked qualification exercise, separate from offline doctor.
// Run at the source repository root. Use only these four immutable builds.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { hashDirectory, parseGateJsonProbe } from "./standalone-qualification.mjs";

const scratch = resolve("tmp/apk");
mkdirSync(scratch, { recursive: true });
const work = mkdtempSync(join(scratch, "installation-"));
const builds = [
  ["51019449393cf337a1e673926853df79176ae186", false],
  ["773b69aee32ba1882299dcc8db797da3dbfa6eaa", true],
  ["e6cac35d433667eb6796ec27c535ed7a1f14c1b6", true],
  ["de1c6cc239af8adb6b4e5e0f527ab945325b5954", true],
];
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const git = (...args) => execFileSync("git", args);
for (const [commit, supported] of builds) {
  const root = join(work, commit);
  const fixture = join(root, "fixture");
  mkdirSync(fixture, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: "1", CI: "true" };
  for (const kind of ["CACHE", "CONFIG", "DATA", "STATE"]) env[`XDG_${kind}_HOME`] = join(root, kind);
  const options = { env, cwd: fixture, encoding: "utf8", timeout: 120000 };
  const source = "github:HaidaDaniel/AgenticProjectKit#" + commit;
  writeFileSync(join(root, "package.json"), JSON.stringify({
    name: "local-probe", private: true, packageManager: "pnpm@12.29.0",
    devDependencies: { "agentic-project-kit": source },
  }));
  writeFileSync(join(root, "pnpm-workspace.yaml"), "packages:\n  - '.'\n");
  const pnpm = (...args) => execFileSync("pnpm", args, { ...options, cwd: root, stdio: "pipe" });
  const manager = pnpm("--version").trim();
  assert.equal(manager, "12.29.0");
  pnpm("install", "--no-frozen-lockfile", "--ignore-scripts");
  const directory = join(root, "node_modules/agentic-project-kit");
  const manifest = sha256(readFileSync(join(directory, "package.json")));
  const dist = await hashDirectory(join(directory, "dist"));
  assert.equal(manifest, sha256(git("show", commit + ":package.json")));
  const paths = git("ls-tree", "-r", "--name-only", commit + ":dist").toString().trim().split("\n");
  assert.deepEqual(Object.keys(dist.files).sort(), paths.sort());
  for (const path of paths) assert.equal(dist.files[path], sha256(git("show", commit + ":dist/" + path)));

  // Exercise only the fresh package-manager aliases after payload comparison.
  const bin = name => join(root, "node_modules/.bin", name);
  const versions = ["apk", "apkit", "agentic-project-kit"].map(name => execFileSync(bin(name), ["--version"], options).trim());
  assert.deepEqual(versions, Array(3).fill("agentic-project-kit 0.6.6"));
  execFileSync("git", ["init", "--quiet"], options);
  execFileSync(bin("apk"), ["init"], options);
  const result = spawnSync(bin("apk"), ["task", "gate", "0001", "--json"], options);
  assert.equal(result.status, 1);
  const probe = parseGateJsonProbe({ ...result, exitCode: result.status });
  assert.ok(probe.valid && probe.supported === supported);
  if (supported) {
    const output = JSON.parse(result.stdout);
    assert.equal(output.taskId, "0001");
    assert.equal(output.passed, false);
    assert.ok(output.blockers.length > 0);
  }
  console.log(JSON.stringify({
    commit, manager, node: process.version, versions, manifest, files: dist.fileCount, dist: dist.treeHash,
    gate: supported ? "apk-task-gate-v1 refused" : "unsupported", exit: result.status,
  }));
}
