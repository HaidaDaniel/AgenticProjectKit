import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./patch-preview.mjs", import.meta.url));
const cli = fileURLToPath(new URL("../dist/cli/index.js", import.meta.url));

test("manual patch inspection in a claimed APK task", async t => {
  mkdirSync("tmp/apk", { recursive: true });
  const root = mkdtempSync("tmp/apk/patch-preview-");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(process.cwd(), root);
  const env = { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_SYSTEM: join(cwd, ".git", "fixture-system"), LANG: "C" };
  const run = (command, args, input) => spawnSync(command, args, {
    cwd, env, input, encoding: "utf8", timeout: 30000,
  });
  const ok = result => {
    assert.equal(result.status, 0, String(result.error ?? result.stderr));
    return result.stdout;
  };
  const git = (...args) => ok(run("git", args));
  const apk = (...args) => ok(run(process.execPath, [cli, ...args]));
  const write = (path, text) => writeFileSync(join(cwd, path), text);
  const read = path => readFileSync(join(cwd, path), "utf8");
  const file = "src/unit.test.ts";
  const other = "src/other.test.ts";
  const original = "// fixture\nassert.equal(1, 1);\n// end\n";
  const task = ".tasks/0001-example.md";
  git("init", "-q");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  mkdirSync(join(cwd, "src"));
  write(file, original);
  write(other, original);
  write("src/excluded.test.ts", "EXCLUDED_NEVER_SEND");
  write("src/large.test.ts", "x".repeat(16385));
  write("src/binary.test.ts", Buffer.from([0xff, 0x80]));
  write("src/app.ts", "PRODUCTION_NEVER_SEND");
  write(".gitignore", ".agentic/\ntmp/\n");
  git("add", "--", file, other, "src/excluded.test.ts", "src/large.test.ts", "src/binary.test.ts", "src/app.ts", ".gitignore");
  git("commit", "-qm", "fixture");
  apk("task", "create", "--title", "Example", "--mode", "mvp", "--lane", "tests", "--scope", "tests",
    "--risk", "low", "--context", file, "--allowed",
    [file, other, "src/app.ts", "src/new.test.ts", "src/large.test.ts", "src/binary.test.ts"].join(","),
    "--verification", "echo PRIVATE_COMMAND > ran");
  git("add", "--", task);
  git("commit", "-qm", "task");
  apk("agent", "register", "--id", "owner", "--platform", "codex", "--model", "test");
  apk("claim", "0001", "--owner", "owner");
  const packet = (path = file, owner = "owner") => run(process.execPath, [script, "packet", "0001", owner, path]);
  const take = () => JSON.parse(ok(packet()));
  const inspect = (localId, data, path = file) => run(process.execPath,
    [script, "inspect", "0001", "owner", path, localId], typeof data === "string" ? data : JSON.stringify(data));
  const refuse = result => {
    assert.equal(result.status, 1, String(result.error ?? result.stdout));
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /PRIVATE_COMMAND|EXCLUDED_NEVER_SEND|PRODUCTION_NEVER_SEND|BAD_PAYLOAD/);
  };
  const snapshot = () => [read(file), read(task), read(".agentic/task-baselines.jsonl"),
    git("status", "--porcelain", "--untracked-files=all"), git("worktree", "list", "--porcelain"),
    git("ls-files", "--stage"), git("rev-parse", "HEAD")];
  const before = snapshot();
  const issued = take();
  const { attemptId } = issued;
  const inserted = "throw new Error('never execute');\n";
  const proposal = { attemptId, replacement: "// fixture\n" + inserted + "// end\n" };
  await t.test("one bounded source and an exact review range, with no writes or execution", () => {
    assert.equal(issued.source, original);
    assert.equal(issued.file, file);
    assert.doesNotMatch(JSON.stringify(issued), /NEVER_SEND|PRIVATE_COMMAND|\.agentic/);
    const report = JSON.parse(ok(inspect(attemptId, proposal)));
    assert.equal(report.status, "review-required");
    assert.deepEqual(report.change, { line: 2, remove: "assert.equal(1, 1);\n", insert: inserted });
    const append = JSON.parse(ok(inspect(attemptId, { attemptId, replacement: original + "last" })));
    assert.deepEqual(append.change, { line: 4, remove: "", insert: "last" });
    assert.deepEqual(snapshot(), before);
    for (const name of ["ran", ".agentic/evidence.jsonl", ".agentic/verification-runs.jsonl"]) {
      assert.throws(() => read(name), { code: "ENOENT" });
    }
  });
  await t.test("reject cross-attempt, expired, off-file and malformed proposals", () => {
    const next = take();
    assert.notEqual(attemptId, next.attemptId);
    refuse(inspect(next.attemptId, proposal));
    refuse(inspect(attemptId, proposal, other));
    const expired = attemptId.replace(/^\d+/, "1000000000000");
    const late = inspect(expired, { ...proposal, attemptId: expired });
    refuse(late);
    assert.match(late.stderr, /outside its review window/);
    const json = JSON.stringify(proposal);
    ok(inspect(attemptId, " \t" + json + "\r\n"));
    for (const bad of ["\v" + json, json + "\f", "\ufeff" + json, "\u00a0" + json,
      { ...proposal, file: other }, { attemptId, replacement: original },
      { attemptId, replacement: "a".repeat(16385) }, { attemptId, replacement: "\u0000BAD_PAYLOAD" },
      "{BAD_PAYLOAD", "x".repeat(42000), '{"attemptId":"BAD_PAYLOAD",' + JSON.stringify(proposal).slice(1)]) {
      refuse(inspect(attemptId, bad));
    }
  });
  await t.test("refuse wrong owners, excluded paths, untracked files, non-tests, links and invalid bytes", () => {
    refuse(packet(file, "other"));
    write("src/new.test.ts", "untracked");
    for (const path of ["src/excluded.test.ts", "src/app.ts", "src/new.test.ts", "src/large.test.ts",
      "src/binary.test.ts", "../unit.test.ts", ".agentic/sample.test.ts", join(cwd, file)]) refuse(packet(path));
    rmSync(join(cwd, "src/new.test.ts"));
    if (process.platform !== "win32") {
      chmodSync(join(cwd, file), 0o755);
      refuse(packet());
      chmodSync(join(cwd, file), 0o644);
    }
    rmSync(join(cwd, file));
    symlinkSync("other.test.ts", join(cwd, file));
    refuse(packet());
    refuse(inspect(attemptId, proposal));
    rmSync(join(cwd, file));
    write(file, original);
  });
  await t.test("refuse stale bytes, candidate, contract, claim and revision even for the same owner", () => {
    write(file, original + "// drift");
    refuse(inspect(attemptId, proposal));
    git("add", "--", file);
    write(file, original);
    refuse(packet());
    git("add", "--", file);
    write(other, original + "// drift");
    refuse(inspect(attemptId, proposal));
    write(other, original);
    const claimed = read(task);
    write(task, claimed.replace("## Goal", "## Goal\n\nChanged goal"));
    refuse(packet());
    write(task, claimed);
    ok(inspect(attemptId, proposal));
    apk("release", "0001", "--owner", "owner");
    refuse(inspect(attemptId, proposal));
    apk("agent", "register", "--id", "successor", "--platform", "codex", "--model", "test");
    apk("claim", "0001", "--owner", "successor");
    refuse(inspect(attemptId, proposal));
    refuse(packet());
    apk("release", "0001", "--owner", "successor");
    apk("claim", "0001", "--owner", "owner");
    refuse(inspect(attemptId, proposal));
    const fresh = take();
    git("add", "--", task);
    git("commit", "-qm", "claim");
    refuse(inspect(fresh.attemptId, { ...proposal, attemptId: fresh.attemptId }));
    assert.equal(take().source, original);
  });
});
