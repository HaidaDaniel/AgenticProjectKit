// R02/R03 development baseline. All mutations belong to disposable fixtures.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  accessSync, chmodSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const release = "51019449393cf337a1e673926853df79176ae186";
const repo = realpathSync(fileURLToPath(new URL("../../", import.meta.url)));
const sample = process.argv[2] === "--sample";
assert.ok(process.argv.length === (sample ? 3 : 2), "Usage: node scripts/benchmarks/workspace-removal.mjs [--sample]");
assert.ok(process.platform === "linux" && process.getuid() !== 0, "Requires unprivileged Linux permission checks");

let base = repo;
for (const part of ["tmp", "apk"]) {
  base = join(base, part);
  if (!lstatSync(base, { throwIfNoEntry: false })) mkdirSync(base);
  assert.ok(lstatSync(base).isDirectory(), "Scratch path must contain only real directories");
  assert.equal(realpathSync(base), base);
}
const scratch = mkdtempSync(join(base, "removal-"));
const env = {
  PATH: process.env.PATH, HOME: scratch, TMPDIR: scratch,
  LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1",
};
const options = { env, timeout: 60_000, maxBuffer: 16 * 1024 * 1024 };
const cli = join(scratch, "dist/cli/index.js");

function trial(index) {
  const cwd = join(scratch, "case-" + index);
  mkdirSync(cwd);
  const git = (...args) => execFileSync("git", args, { ...options, cwd, encoding: "utf8" }).trim();
  const ms = {};
  function apk(args, { metric, refusal, root = cwd } = {}) {
    const start = performance.now();
    const result = spawnSync(process.execPath, [cli, ...args], { ...options, cwd: root, encoding: "utf8" });
    if (metric) ms[metric] = Math.round(performance.now() - start);
    if (result.error) throw result.error;
    assert.equal(result.status, refusal ? 1 : 0, args.join(" ") + "\n" + result.stderr);
    if (refusal) assert.match(result.stderr, refusal);
    return result.stdout;
  }

  git("init", "-q");
  assert.equal(git("rev-parse", "--show-toplevel"), cwd);
  git("config", "user.email", "fixture@example.test");
  git("config", "user.name", "Fixture");
  mkdirSync(join(cwd, "src"));
  writeFileSync(join(cwd, "src/seed"), "tracked\n");
  writeFileSync(join(cwd, ".gitignore"), ".agentic/\n.apk-workspaces/\n");
  git("add", "--", "src/seed", ".gitignore");
  git("commit", "-qm", "fixture baseline");
  const register = (id, metric) => apk(["agent", "register", "--id", id, "--platform", "generic", "--model", "fixture"], { metric });
  register("owner");
  // Prepare transfers ownership. Finish in the child, then integrate its single card.
  function workspace(name, id) {
    const created = apk(["task", "create", "--title", "Fixture " + name, "--scope", "docs", "--type", "docs",
      "--risk", "low", "--allowed", "README.md", "--context", "README.md", "--verification", "true"]);
    const card = created.trim().match(/^Created: (\.tasks\/\d{4}-[a-z0-9-]+\.md)$/)?.[1];
    assert.ok(card, created);
    git("add", "--", card);
    git("commit", "-qm", "prepare " + name);
    const { workspace } = JSON.parse(apk(["workspaces", "prepare", "--task", id, "--owner", "owner", "--name", name, "--json"]));
    assert.equal(workspace.worktreePath, join(cwd, ".apk-workspaces", name));
    assert.equal(realpathSync(workspace.worktreePath), workspace.worktreePath);
    const child = workspace.worktreePath;
    apk(["cancel", id, "--owner", "owner", "--reason", "End synthetic fixture task"], { root: child });
    git("-C", child, "add", "--", card);
    git("-C", child, "commit", "-qm", "finish " + name);
    git("merge", "--ff-only", workspace.branch);
    return workspace;
  }
  const a = workspace("case-a", "0001");
  const b = workspace("case-b", "0002");
  const cleanup = (ws) => ["workspaces", "cleanup", ws.id, "--json"];
  for (const ws of [a, b]) {
    const preview = JSON.parse(apk(cleanup(ws)));
    assert.equal(preview.state, "active");
    assert.equal(preview.applied, false);
    assert.match(preview.reason, /^dry-run: Integrated into /);
  }

  const intent = join(cwd, ".git/apk-lifecycle-removal.json");
  const locked = join(a.worktreePath, "src");
  assert.equal(realpathSync(locked), locked);
  const bHead = git("-C", b.worktreePath, "rev-parse", "HEAD");
  assert.doesNotMatch(apk(["agent", "list"]), /\bbystander\b/);
  chmodSync(locked, 0o555);
  try {
    assert.throws(() => accessSync(locked, constants.W_OK), { code: "EACCES" });
    apk([...cleanup(a), "--apply"], {
      metric: "aFailure", refusal: /native worktree removal returned an error.*Only this checkout stays fenced/s,
    });
    const saved = readFileSync(intent, "utf8");
    const pending = JSON.parse(saved);
    assert.equal(pending.workspaceId, a.id);
    assert.equal(pending.phase, "preserved");
    assert.ok(pending.nativeStarted && pending.nativeAttempt && pending.receipt);
    apk([...cleanup(b), "--apply"], {
      metric: "bRefusal", refusal: /pending removal \(native-interrupted\).*Cleanups run one at a time/s,
    });
    assert.equal(readFileSync(intent, "utf8"), saved);
    register("bystander", "publish");
    assert.match(apk(["agent", "list"]), /\bbystander\b/);
    assert.equal(readFileSync(intent, "utf8"), saved);
    assert.equal(git("-C", b.worktreePath, "rev-parse", "HEAD"), bHead);
    assert.equal(git("-C", b.worktreePath, "status", "--porcelain"), "");
    assert.equal(readFileSync(join(b.worktreePath, "src/seed"), "utf8"), "tracked\n");
  } finally {
    chmodSync(locked, 0o755);
  }
  for (const [ws, metric] of [[a, "aRecovery"], [b, "bRetry"]]) {
    assert.equal(realpathSync(ws.worktreePath), ws.worktreePath);
    const result = JSON.parse(apk([...cleanup(ws), "--apply"], { metric }));
    assert.ok(result.applied && result.removed);
    assert.equal(result.workspace.id, ws.id);
    assert.equal(existsSync(intent), false);
    assert.equal(existsSync(ws.worktreePath), false);
  }
  assert.equal(git("worktree", "list", "--porcelain").split("\n").filter(line => line.startsWith("worktree ")).length, 1);
  return ms;
}

try {
  const archive = execFileSync("git", ["--no-replace-objects", "archive", "--format=tar", release,
    "dist", "package.json", "pnpm-lock.yaml"], { ...options, cwd: repo });
  execFileSync("tar", ["-xf", "-"], { ...options, cwd: scratch, input: archive });
  // Use the release lock and cached packages. Do not join the enclosing workspace.
  const store = join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "pnpm/store");
  const corepack = process.env.COREPACK_HOME || join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "node/corepack");
  const install = {
    ...options, cwd: scratch, encoding: "utf8",
    env: {
      ...env, COREPACK_HOME: corepack, COREPACK_ENABLE_NETWORK: "0",
      npm_config_userconfig: join(scratch, "empty-user.npmrc"),
      npm_config_globalconfig: join(scratch, "empty-global.npmrc"),
    },
  };
  const pnpm = execFileSync("pnpm", ["--version"], install).trim();
  assert.equal(pnpm, "10.28.1", "Use the cached release package manager via Corepack");
  execFileSync("pnpm", ["install", "--ignore-workspace", "--offline", "--ignore-scripts",
    "--prod", "--frozen-lockfile", "--store-dir", store, "--modules-dir", "node_modules",
    "--virtual-store-dir", "node_modules/.pnpm", "--package-import-method", "copy"], install);
  const handlebars = JSON.parse(readFileSync(join(scratch, "node_modules/handlebars/package.json"), "utf8")).version;
  assert.equal(handlebars, "4.7.9");
  const git = execFileSync("git", ["--version"], { ...options, encoding: "utf8" }).trim();
  console.log(JSON.stringify({ release, git, node: process.version, pnpm, handlebars, trials: sample ? 5 : 1 }));
  const rows = [];
  for (let i = 1; i <= (sample ? 5 : 1); ++i) {
    const ms = trial(i);
    rows.push(ms);
    console.log(JSON.stringify({ trial: i, ms }));
  }
  if (sample) {
    const distribution = {};
    for (const metric of Object.keys(rows[0])) {
      const sorted = rows.map(row => row[metric]).sort((a, b) => a - b);
      distribution[metric] = { median: sorted[2], p95: sorted[4] };
    }
    console.log(JSON.stringify({ distribution }));
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
