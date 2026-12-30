import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  QUALIFICATION_PROTOCOL,
  REQUIRED_ROWS,
  assertModuleSurface,
  assertPreTagCheckout,
  prepareCurrentSource,
  classifyCheckoutStatus,
  collectInstalledProductionVersions,
  compareDistTrees,
  detectNetworkIsolation,
  expectedVersionFromTag,
  hasWorkUsage,
  materializeLocalRef,
  packLocalPackage,
  parseGateJsonProbe,
  parseLockedDirectDependencies,
  parseQualificationArgs,
  redactText,
  runCommand,
  selectUpgradeInstallEnvironment,
  validateEvidenceReport,
  validateLockfile,
} from "./standalone-qualification.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const scriptPath = join(root, "scripts", "standalone-qualification.mjs");

async function withTempDirectory(run) {
  const directory = await mkdtemp(join(tmpdir(), "apk-standalone-test-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
}

test("prior work help recognizes inline and multiline issuance usage only", () => {
  const usage = "apk work <task-id> --owner <agent-id> --target <agent>";
  assert.equal(hasWorkUsage("Usage: " + usage), true);
  for (const newline of ["\n", "\r\n"]) {
    assert.equal(hasWorkUsage(["Agentic Project Kit", "", "Usage:", "  " + usage, ""].join(newline)), true);
  }
  for (const text of [
    "", "Usage:", usage, "Not usage: " + usage, "Usage: apk workspace",
    "Usage:\n  apk work result <task-id>", "Usage: apk work <task-id>more",
    "Usage: apk status\nExample:\n  " + usage, "Usage:\n\n  " + usage,
  ]) assert.equal(hasWorkUsage(text), false, text);
});

test("qualification argument parsing requires explicit modes and safe refs", () => {
  const local = parseQualificationArgs(["--mode", "local", "--package-dir", ".", "--prior-ref", "v0.6.6"]);
  assert.equal(local.mode, "local");
  assert.equal(local.priorRef, "v0.6.6");
  assert.equal(local.packageDir, process.cwd());

  const sha = "a".repeat(40);
  const preTag = parseQualificationArgs(["--mode", "pre-tag-sha", "--ref", sha, "--package-dir", "."]);
  assert.equal(preTag.ref, sha);
  assert.equal(preTag.priorRef, "v0.6.6");

  const postTag = parseQualificationArgs(["--mode", "post-tag-ref", "--ref", "v0.6.6a", "--package-dir", "."]);
  assert.equal(postTag.ref, "v0.6.6a");
  assert.equal(postTag.precedingPackageDir, undefined);

  assert.throws(() => parseQualificationArgs([]), /--mode must be one of/);
  assert.throws(() => parseQualificationArgs(["--mode", "branch", "--package-dir", "."]), /--mode must be one of/);
  assert.throws(() => parseQualificationArgs(["--mode", "pre-tag-sha", "--ref", "a".repeat(39), "--package-dir", "."]), /40-character lowercase/);
  assert.throws(() => parseQualificationArgs(["--mode", "pre-tag-sha", "--ref", "A".repeat(40), "--package-dir", "."]), /40-character lowercase/);
  assert.throws(() => parseQualificationArgs(["--mode", "post-tag-ref", "--ref", "main", "--package-dir", "."]), /explicit release tag/);
  assert.throws(() => parseQualificationArgs(["--mode", "post-tag-ref", "--ref", "v0.6.6e", "--package-dir", "."]), /explicit release tag/);
  assert.throws(() => parseQualificationArgs(["--mode", "post-tag-ref", "--ref", `v0.6.6-${"b".repeat(40)}`, "--package-dir", "."]), /explicit release tag/);
  assert.throws(() => parseQualificationArgs(["--mode", "local", "--ref", "v0.6.6", "--package-dir", "."]), /--ref is only valid/);
  assert.throws(() => parseQualificationArgs(["--mode", "local", "--mode", "local", "--package-dir", "."]), /Duplicate option/);
  assert.throws(() => parseQualificationArgs(["--mode", "local", "--package-dir", ".", "--bogus"]), /Unknown option/);
  assert.throws(() => parseQualificationArgs(["--mode"]), /--mode requires a value/);
  const withUntracked = parseQualificationArgs([
    "--mode", "local", "--package-dir", ".",
    "--allow-untracked", "docs/adoption-report.md",
    "--allow-untracked", "docs/reviews/",
  ]);
  assert.deepEqual(withUntracked.allowUntracked, ["docs/adoption-report.md", "docs/reviews/"]);
  assert.throws(() => parseQualificationArgs(["--mode", "local", "--package-dir", ".", "--allow-untracked", "../escape"]), /contained relative path/);
  assert.throws(() => parseQualificationArgs(["--mode", "local", "--package-dir", ".", "--allow-untracked", "/absolute"]), /contained relative path/);
  assert.equal(parseQualificationArgs(["--help"]).help, true);
});

test("checkout status classification separates declared pre-existing untracked files from drift", () => {
  const clean = classifyCheckoutStatus("");
  assert.equal(clean.clean, true);
  const untracked = classifyCheckoutStatus("?? notes.txt\n?? docs/reviews/a.md\n");
  assert.equal(untracked.clean, false);
  assert.deepEqual(untracked.violations, ["untracked notes.txt", "untracked docs/reviews/a.md"]);
  const declared = classifyCheckoutStatus("?? notes.txt\n?? docs/reviews/a.md\n?? docs/reviews/new.md\n", ["notes.txt", "docs/reviews/"]);
  assert.equal(declared.clean, true);
  assert.deepEqual(declared.allowedUntracked, ["docs/reviews/", "notes.txt"]);
  const tracked = classifyCheckoutStatus(" M src/file.ts\n?? notes.txt\n", ["notes.txt"]);
  assert.equal(tracked.clean, false);
  assert.deepEqual(tracked.violations, ["tracked M src/file.ts"]);
  assert.notEqual(clean.statusSha256, untracked.statusSha256);
});

test("gate JSON probe accepts JSON-capable prior builds and documented refusals", () => {
  const capable = parseGateJsonProbe({ exitCode: 0, stdout: JSON.stringify({ protocol: "apk-task-gate-v1", passed: true }), stderr: "" });
  assert.equal(capable.valid, true);
  assert.equal(capable.supported, true);
  const blockedCapable = parseGateJsonProbe({ exitCode: 1, stdout: JSON.stringify({ protocol: "apk-task-gate-v1", passed: false }), stderr: "" });
  assert.equal(blockedCapable.valid, true);
  assert.equal(blockedCapable.supported, true);
  const old = parseGateJsonProbe({ exitCode: 1, stdout: "", stderr: "Unknown option: --json" });
  assert.equal(old.valid, true);
  assert.equal(old.supported, false);
  assert.equal(old.documentedRefusal, true);
  assert.equal(parseGateJsonProbe({ exitCode: 2, stdout: "", stderr: "boom" }).valid, false);
  assert.equal(parseGateJsonProbe({ exitCode: 0, stdout: "{not json", stderr: "" }).valid, false);
  assert.equal(parseGateJsonProbe({ exitCode: 1, stdout: "", stderr: "other failure" }).valid, false);
});

test("upgrade installation environment follows the current candidate install kind", () => {
  const environments = { offlineEnv: { offline: true }, networkEnv: { offline: false } };
  assert.equal(selectUpgradeInstallEnvironment({ kind: "local" }, environments).offline, true);
  assert.equal(selectUpgradeInstallEnvironment({ kind: "remote" }, environments).offline, false);
});

test("lock parsers bind locked direct dependencies and remote commit provenance", async () => {
  const lock = [
    "lockfileVersion: '9.0'",
    "",
    "importers:",
    "",
    "  .:",
    "    dependencies:",
    "      handlebars:",
    "        specifier: ^4.7.9",
    "        version: 4.7.9",
    "    devDependencies:",
    "      c8:",
    "        specifier: ^12.0.0",
    "        version: 12.0.0",
    "",
    "packages:",
    "",
  ].join("\n");
  assert.deepEqual(parseLockedDirectDependencies(lock), {
    handlebars: { specifier: "^4.7.9", version: "4.7.9" },
  });

  const commit = "b".repeat(40);
  const remoteLock = [
    "lockfileVersion: '9.0'",
    "importers:",
    "  .:",
    "    devDependencies:",
    "      agentic-project-kit:",
    "        specifier: github:HaidaDaniel/AgenticProjectKit#" + commit,
    "        version: https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/" + commit,
    "packages:",
    "  agentic-project-kit@https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/" + commit + ":",
    "    resolution: {integrity: sha512-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==, tarball: https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/" + commit + "}",
    "    version: 0.7.0+a",
    "snapshots:",
  ].join("\n");
  const prepared = { kind: "remote", expectedCommit: commit };
  const verified = await validateLockfile(remoteLock, prepared, `github:HaidaDaniel/AgenticProjectKit#${commit}`, "/unused");
  assert.equal(verified.expectedCommitBound, commit);
  await assert.rejects(() => validateLockfile(remoteLock, { kind: "remote", expectedCommit: "c".repeat(40) }, `github:HaidaDaniel/AgenticProjectKit#${commit}`, "/unused"), /exact expected commit/);
  await assert.rejects(() => validateLockfile(remoteLock, prepared, "github:HaidaDaniel/AgenticProjectKit#v0.7.0a", "/unused"), /exact specifier/);
});

test("installed qualification resolves real pnpm parents and excludes host dependencies", async () => {
  await withTempDirectory(async (directory) => {
    const modules = join(directory, "consumer", "node_modules");
    const store = join(modules, ".pnpm");
    const installed = join(modules, "agentic-project-kit");
    const writePackage = async (dir, name, version, dependencies = {}) => {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "package.json"), JSON.stringify({ name, version, dependencies }));
    };
    const apk = join(store, "apk", "node_modules", "agentic-project-kit");
    const direct = join(store, "direct", "node_modules", "direct");
    const child = join(store, "child", "node_modules", "child");
    await writePackage(apk, "agentic-project-kit", "0.6.8", { direct: "*" });
    await writePackage(direct, "direct", "1.0.0", { child: "*" });
    await writePackage(child, "child", "2.0.0");
    await symlink(apk, installed, "dir");
    await symlink(direct, join(store, "apk", "node_modules", "direct"), "dir");
    const childLink = join(store, "direct", "node_modules", "child");
    await symlink(child, childLink, "dir");
    const host = join(directory, "node_modules");
    await writePackage(join(host, "direct"), "direct", "9.9.9");
    await writePackage(join(host, "child"), "child", "9.9.9");
    const inspect = () => collectInstalledProductionVersions(join(directory, "consumer"));
    assert.deepEqual(await inspect(), {
      direct: { direct: "1.0.0" },
      all: { direct: "1.0.0", child: "2.0.0" },
    });
    await rm(childLink);
    await assert.rejects(inspect, /production dependency child/);
    await symlink(join(host, "child"), childLink, "dir");
    await assert.rejects(inspect, /production dependency child/);
    await rm(join(store, "apk", "node_modules", "direct"));
    await assert.rejects(inspect, /production dependency direct/);
  });
});

test("local package packing rejects an installed dependency that differs from its lockfile", async () => {
  await withTempDirectory(async (directory) => {
    const packageDir = join(directory, "package");
    await mkdir(join(packageDir, "dist"), { recursive: true });
    await mkdir(join(packageDir, "node_modules", "handlebars"), { recursive: true });
    await writeFile(join(packageDir, "dist", "index.js"), "export {};\n");
    await writeFile(join(packageDir, "package.json"), JSON.stringify({
      name: "agentic-project-kit",
      version: "9.9.9",
      files: ["dist"],
      dependencies: { handlebars: "^4.7.9" },
    }));
    await writeFile(join(packageDir, "node_modules", "handlebars", "package.json"), JSON.stringify({ name: "handlebars", version: "4.7.10" }));
    await writeFile(join(packageDir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\nimporters:\n\n  .:\n    dependencies:\n      handlebars:\n        specifier: ^4.7.9\n        version: 4.7.9\npackages:\n");
    await assert.rejects(
      () => packLocalPackage(packageDir, { workRoot: join(directory, "work"), artifactName: "bad-lock" }),
      /dependency mismatch for handlebars: lockfile pins 4\.7\.9 but installed copy is 4\.7\.10/,
    );
  });
});

test("pre-tag checkout inspection requires exact HEAD and rejects undeclared untracked or tracked drift", async () => {
  await withTempDirectory(async (directory) => {
    const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8" }).trim();
    git("init", "--quiet");
    git("config", "user.email", "fixture@example.test");
    git("config", "user.name", "Fixture");
    await writeFile(join(directory, "file.txt"), "v1\n");
    git("add", "file.txt");
    git("commit", "--quiet", "-m", "initial");
    const head = git("rev-parse", "HEAD");
    const context = {
      gitBin: "git",
      gitEnv: process.env,
      baseEnv: process.env,
      options: { allowUntracked: [] },
      currentRow: null,
      redactor: (value) => value,
    };
    const clean = await assertPreTagCheckout(context, directory, head);
    assert.equal(clean.clean, true);
    assert.equal(clean.headSha, head);
    await assert.rejects(() => assertPreTagCheckout(context, directory, "f".repeat(40)), /exact candidate checkout/);

    await writeFile(join(directory, "notes.txt"), "untracked\n");
    await assert.rejects(() => assertPreTagCheckout(context, directory, head), /must be clean.*untracked notes\.txt/);
    context.options.allowUntracked = ["notes.txt"];
    const allowed = await assertPreTagCheckout(context, directory, head);
    assert.deepEqual(allowed.allowedUntracked, ["notes.txt"]);

    await writeFile(join(directory, "file.txt"), "modified\n");
    await assert.rejects(() => assertPreTagCheckout(context, directory, head), /must be clean.*tracked/);
  });
});

test("prior snapshot preserves the resolved workspace blob or its absence before frozen install", async t => {
  const scratch = join(root, "tmp/apk");
  await mkdir(scratch, { recursive: true });
  const directory = await mkdtemp(join(scratch, "prior-workspace-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const repo = join(directory, "source");
  await mkdir(repo);
  const env = { PATH: process.env.PATH, HOME: directory, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args) => execFileSync("git", args, { cwd: repo, env, encoding: "utf8" }).trim();
  git("init", "--quiet");
  git("config", "user.email", "fixture@example.test");
  git("config", "user.name", "Fixture");
  const context = { gitBin: "git", gitEnv: env, baseEnv: env, workRoot: directory, redactor: value => value };
  const snapshot = ref => materializeLocalRef(context, repo, ref, join(directory, ref), { observations: [] });
  const commit = (ref, ...paths) => {
    git("add", "--", ...paths);
    git("commit", "-qm", ref);
    git("tag", "-a", ref, "-m", ref);
  };
  await mkdir(join(repo, "dist"));
  await writeFile(join(repo, "dist/index.js"), "");
  await writeFile(join(repo, "package.json"), "{}");
  await writeFile(join(repo, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  await writeFile(join(repo, ".gitattributes"), "");
  commit("legacy", "package.json", "dist", "pnpm-lock.yaml", ".gitattributes");
  const name = "pnpm-workspace.yaml";
  const path = join(repo, name);
  const overrides = "packages: ['.']\noverrides:\n  example: 1.0.0\n";
  await writeFile(path, overrides);
  commit("configured", name);
  await writeFile(path, "overrides: {}\n");
  const configured = await snapshot("configured");
  assert.equal(configured.tagObject, git("rev-parse", "refs/tags/configured"));
  assert.equal(await readFile(join(configured.dir, name), "utf8"), overrides);
  const legacy = await snapshot("legacy");
  await assert.rejects(access(join(legacy.dir, name)), { code: "ENOENT" });

  await rm(path);
  await symlink("pnpm-lock.yaml", path);
  commit("linked", name);
  await assert.rejects(snapshot("linked"), /pnpm-workspace\.yaml.*regular/);
  await rm(path);
  await mkdir(path);
  await writeFile(join(path, "other"), "");
  commit("tree", name);
  await assert.rejects(snapshot("tree"), /pnpm-workspace\.yaml.*regular/);
  await rm(path, { recursive: true });
  await writeFile(path, overrides);
  await writeFile(join(repo, ".gitattributes"), name + " export-ignore\n");
  commit("omitted", name, ".gitattributes");
  await assert.rejects(snapshot("omitted"), /pnpm-workspace\.yaml/);
  await writeFile(path, overrides + "# $Format:%H$\n");
  await writeFile(join(repo, ".gitattributes"), name + " export-subst\n");
  commit("substituted", name, ".gitattributes");
  await assert.rejects(snapshot("substituted"), /differs from the resolved Git blob/);
});

test("post-tag source requires a clean checkout at the annotated tag's exact commit", async t => {
  const scratch = join(root, "tmp/apk");
  await mkdir(scratch, { recursive: true });
  assert.equal(await realpath(scratch), scratch);
  const directory = await mkdtemp(join(scratch, "tag-checkout-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, HOME: directory, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args) => execFileSync("git", args, { cwd: directory, env, encoding: "utf8" }).trim();
  git("init", "--quiet");
  assert.equal(git("rev-parse", "--show-toplevel"), directory);
  assert.equal(git("remote"), "");
  git("config", "user.email", "fixture@example.test");
  git("config", "user.name", "Fixture");
  const file = join(directory, "README.md");
  const manifest = { name: "agentic-project-kit", repository: "https://github.com/example/fixture.git" };
  const context = {
    gitBin: "git", gitEnv: env, baseEnv: env, redactor: value => value, currentRow: { observations: [] },
    options: { mode: "post-tag-ref", packageDir: directory, ref: "v0.0.1", allowUntracked: [] },
  };
  const prepare = () => prepareCurrentSource(context);
  for (const [ref, version] of [["v0.0.1", "0.0.1"], ["v0.6.6a", "0.6.6+a"]]) {
    context.options.ref = ref;
    await writeFile(file, "release\n");
    await writeFile(join(directory, "package.json"), JSON.stringify({ ...manifest, version }));
    git("add", "README.md", "package.json");
    git("commit", "-qm", "Fixture candidate");
    const head = git("rev-parse", "HEAD");
    if (ref === "v0.0.1") {
      // Git revision shorthand can expand a missing tag to this different name.
      git("tag", "-a", "refs/tags/" + ref, "-m", "Nested name");
      await assert.rejects(prepare, /show-ref/);
    }
    git("tag", "-a", ref, "-m", "Disposable fixture");
    const object = git("rev-parse", "refs/tags/" + ref);
    const ready = await prepare();
    assert.equal(ready.expectedVersion, version);
    assert.equal(ready.expectedCommit, head);
    assert.equal(ready.tagObject, object);
    assert.equal(ready.sourceRevision.headSha, head);
    assert.equal(ready.sourceRevision.annotatedTagObject, object);
    assert.equal(ready.sourceRevision.clean, true);
    assert.equal(ready.sourceRevision.statusSha256, classifyCheckoutStatus("").statusSha256);
    assert.deepEqual(ready.sourceRevision.allowedUntracked, []);
    assert.ok(context.currentRow.observations.some(row => row.id === "post-tag-head" && row.stdoutSummary === head));
    assert.ok(context.currentRow.observations.some(row => row.id === "post-tag-status" && row.exitCode === 0));
    await writeFile(file, "dirty\n");
    await assert.rejects(prepare, /must be clean.*tracked/);
    git("add", "README.md");
    await assert.rejects(prepare, /must be clean.*tracked/);
    await writeFile(file, "release\n");
    git("add", "README.md");
    const note = join(directory, "stray.txt");
    await writeFile(note, "untracked\n");
    await assert.rejects(prepare, /must be clean.*untracked stray\.txt/);
    context.options.allowUntracked = ["stray.txt"];
    await assert.rejects(prepare, /must be clean.*untracked stray\.txt/);
    context.options.allowUntracked = [];
    await rm(note);
    git("commit", "--allow-empty", "-qm", "Unrelated lifecycle with identical package");
    assert.equal(git("rev-parse", "HEAD^{tree}"), git("rev-parse", head + "^{tree}"));
    await assert.rejects(prepare, /exact candidate checkout/);
    if (ref === "v0.6.6a") {
      git("tag", "-a", "replacement", "-m", "Later commit");
      git("replace", object, git("rev-parse", "refs/tags/replacement"));
      assert.equal(git("rev-parse", object + "^{commit}"), git("rev-parse", "HEAD"));
      await assert.rejects(prepare, /exact candidate checkout/);
    }
  }
  git("tag", "v0.0.2");
  context.options.ref = "v0.0.2";
  await assert.rejects(prepare, /annotated tag/);
});

test("network isolation detection falls back cleanly when no compiler is available", async () => {
  await withTempDirectory(async (directory) => {
    const emptyBin = join(directory, "empty-bin");
    await mkdir(emptyBin);
    const previousCC = process.env.CC;
    delete process.env.CC;
    try {
      const isolation = await detectNetworkIsolation({
        workRoot: join(directory, "work"),
        baseEnv: { PATH: emptyBin },
        nodeBin: process.execPath,
      });
      assert.equal(isolation.method, "offline-env-proxy-only");
      assert.equal(isolation.enforced, false);
      assert.match(isolation.detail, /Could not build the temporary network-block shim/);
    } finally {
      if (previousCC === undefined) delete process.env.CC;
      else process.env.CC = previousCC;
    }
  });
});

test("tag versions map to exact literal package versions for a through d", () => {
  assert.equal(expectedVersionFromTag("v0.6.6"), "0.6.6");
  assert.equal(expectedVersionFromTag("v0.6.6a"), "0.6.6+a");
  assert.equal(expectedVersionFromTag("v0.6.6b"), "0.6.6+b");
  assert.equal(expectedVersionFromTag("v0.6.6c"), "0.6.6+c");
  assert.equal(expectedVersionFromTag("v0.6.6d"), "0.6.6+d");
  for (const invalid of ["0.6.6a", "v0.6.6e", "v0.6", "v0.6.6-alpha", "v0.6.6..v0.6.7"]) {
    assert.throws(() => expectedVersionFromTag(invalid), /explicit release tag/);
  }
});

test("qualification evidence redacts fixture roots and secret-shaped values", () => {
  const text = "run at /tmp/fixture-123/home with ghp_secret123 Authorization: Bearer abc.def and https://user:pass@example.test/repo";
  const redacted = redactText(text, ["/tmp/fixture-123", "/tmp/fixture-123/home"]);
  assert.doesNotMatch(redacted, /fixture-123/);
  assert.doesNotMatch(redacted, /ghp_secret123/);
  assert.doesNotMatch(redacted, /abc\.def/);
  assert.doesNotMatch(redacted, /user:pass/);
  assert.match(redacted, /\[REDACTED_TOKEN\]/);
  assert.match(redacted, /<fixture>/);
});

test("dist comparison accepts exact trees and rejects stale or missing files", async () => {
  await withTempDirectory(async (directory) => {
    const expected = join(directory, "expected");
    const installed = join(directory, "installed");
    await mkdir(expected);
    await mkdir(installed);
    await writeFile(join(expected, "cli.js"), "export const version = 1;\n");
    await writeFile(join(installed, "cli.js"), "export const version = 1;\n");
    const equal = await compareDistTrees(expected, installed);
    assert.equal(equal.fileCount, 1);
    assert.equal(equal.treeHash, equal.installedTreeHash);

    await writeFile(join(installed, "cli.js"), "export const version = 2;\n");
    await assert.rejects(() => compareDistTrees(expected, installed), /Stale or mismatched installed dist: mismatch cli\.js/);

    await rm(join(installed, "cli.js"));
    await writeFile(join(installed, "extra.js"), "export const extra = true;\n");
    await assert.rejects(() => compareDistTrees(expected, installed), /missing cli\.js, unexpected extra\.js/);
  });
});

test("local package packing produces an offline-installable tarball with exact dist", async () => {
  await withTempDirectory(async (directory) => {
    const packageDir = join(directory, "package");
    const workRoot = join(directory, "work");
    await mkdir(join(packageDir, "dist", "cli"), { recursive: true });
    await writeFile(join(packageDir, "README.md"), "# Fake APK\n");
    await writeFile(join(packageDir, "dist", "cli", "index.js"), "#!/usr/bin/env node\nconsole.log('agentic-project-kit 9.9.9');\n");
    await writeFile(join(packageDir, "package.json"), `${JSON.stringify({
      name: "agentic-project-kit",
      version: "9.9.9",
      type: "module",
      bin: {
        apkit: "dist/cli/index.js",
        apk: "dist/cli/index.js",
        "agentic-project-kit": "dist/cli/index.js",
      },
      files: ["dist", "README.md"],
      engines: { node: ">=22.22.1" },
      dependencies: {},
    }, null, 2)}\n`);
    const packed = await packLocalPackage(packageDir, { workRoot, artifactName: "fake" });
    assert.equal(packed.version, "9.9.9");
    assert.match(packed.tarballPath, /agentic-project-kit-9\.9\.9\.tgz$/);
    assert.match(packed.tarballIntegrity, /^sha512-/);
    const listing = execFileSync("tar", ["-tzf", packed.tarballPath], { encoding: "utf8" });
    assert.match(listing, /^package\/dist\/cli\/index\.js$/m);
    assert.doesNotMatch(listing, /package\/src\//);
  });
});

test("command runner reports failures without swallowing exit codes or output hashes", async () => {
  const result = await runCommand({
    command: process.execPath,
    args: ["-e", "console.log('out'); console.error('err'); process.exit(7)"],
    cwd: process.cwd(),
    env: process.env,
  });
  assert.equal(result.exitCode, 7);
  assert.equal(result.stdout.trim(), "out");
  assert.equal(result.stderr.trim(), "err");
  assert.match(result.stdoutSha256, /^[a-f0-9]{64}$/);
  assert.match(result.stderrSha256, /^[a-f0-9]{64}$/);
});

function validReport() {
  const evidenceByRow = {
    "install-and-provenance": {
      mode: "local-replay", packageSpecifier: "file:../pkg.tgz", manifest: { version: "9.9.9" },
      lockfile: { integrity: "sha512-test" }, freshStore: { createdFresh: true }, frozenReinstall: { exitCode: 0 },
      dist: { fileCount: 1 }, aliases: { apkit: { exitCode: 0 } }, toolchain: { node: "26.15.0" },
      sourceRevision: { repository: "git", headSha: "a".repeat(40), clean: true },
    },
    "bootstrap": {
      init: { exitCode: 0 }, adoptPreview: { repositoryUnchanged: true }, adoptApply: { exitCode: 0 },
      sync: { checkExitCode: 0 }, lint: { exitCode: 0 }, doctor: { exitCode: 0 }, status: { exitCode: 0 },
      selfAdoption: { sourceLockDistributionUnchanged: true },
    },
    "local-operation": {
      human: { done: true }, worker: { done: true }, runtimeDependencies: { noCoordinatorOrDaemonRequired: true },
      networkIsolation: { enforced: true },
    },
    "independent-review": {
      ambiguousRefusal: { exitCode: 1 }, changesRequested: { exitCode: 1 }, fixHandoff: { fromRole: "review" },
      newVerification: { recorded: true }, freshPass: { exitCode: 0 }, advisory: { preserved: true },
      gate: { passed: true }, done: { state: "done" },
    },
    "contracts": {
      help: { workGuidance: true }, gateText: { blocked: "Gate: blocked" }, gateJson: { protocol: "apk-task-gate-v1" },
      workerV1: { protocol: "apk-worker-v1" }, omissionMarker: { fullGoalRetainedInSnapshot: true },
      blockedRoles: { wrongRoleExitCode: 1 }, refusals: { journalUnchanged: true },
      bidirectional: { oldPackageCurrentResult: { accepted: true } }, oldTagLimits: { textGateReadable: true },
    },
    "upgrade-and-recovery": {
      priorStable: { priorVersion: "0.6.6" }, preceding: { status: "unavailable" },
      readExisting: { noBulkConversion: true }, currentWrite: { done: true },
      rollbackRead: { disposableCopyUnchanged: true }, mixedWriterPolicy: { oneWriterVersionPerCommonDirectory: true },
    },
  };
  return {
    protocol: QUALIFICATION_PROTOCOL,
    outcome: "pass",
    toolchain: { node: "26.15.0", pnpm: "12.29.0", git: "git version 2.43.0" },
    limitations: ["fixture limitation"],
    rows: REQUIRED_ROWS.map((key) => ({
      key,
      status: "pass",
      observations: [{
        id: `${key}-check`,
        command: "apkit --version",
        cwd: "<fixture>",
        exitCode: 0,
        expectedExit: 0,
        stdoutSha256: "a".repeat(64),
        stderrSha256: "b".repeat(64),
      }],
      evidence: evidenceByRow[key],
    })),
  };
}

test("evidence validation rejects missing observations, fields, rows and unredacted paths", () => {
  assert.deepEqual(validateEvidenceReport(validReport()), []);

  const missingRow = validReport();
  missingRow.rows = missingRow.rows.filter((row) => row.key !== "contracts");
  assert.ok(validateEvidenceReport(missingRow).some((issue) => /missing required row contracts/.test(issue)));

  const missingObservation = validReport();
  missingObservation.rows[0].observations = [];
  assert.ok(validateEvidenceReport(missingObservation).some((issue) => /install-and-provenance has no command observations/.test(issue)));

  const missingEvidence = validReport();
  delete missingEvidence.rows[1].evidence.selfAdoption;
  assert.ok(validateEvidenceReport(missingEvidence).some((issue) => /bootstrap evidence is missing selfAdoption/.test(issue)));

  const missingLimits = validReport();
  missingLimits.limitations = [];
  assert.ok(validateEvidenceReport(missingLimits).some((issue) => /limitations must be recorded/.test(issue)));

  const leakedPath = validReport();
  leakedPath.rows[2].observations[0].command = "/tmp/apk-standalone-secret/node_modules/.bin/apkit status";
  assert.ok(validateEvidenceReport(leakedPath).some((issue) => /unredacted absolute path/.test(issue)));

  const wrongOutcome = validReport();
  wrongOutcome.outcome = "fail";
  assert.ok(validateEvidenceReport(wrongOutcome).some((issue) => /outcome must be pass/.test(issue)));
});

test("standalone policy requires the harness alongside release:check and documents modes/limits", async () => {
  const policy = await readFile(join(root, "docs/releases/intermediate.md"), "utf8");
  assert.match(policy, /alongside `pnpm release:check`/);
  assert.match(policy, /mode local/);
  assert.match(policy, /mode pre-tag-sha/);
  assert.match(policy, /mode post-tag-ref/);
  assert.match(policy, /LD_PRELOAD/);
  assert.match(policy, /C compiler/);
  assert.match(policy, /preceding-ref/);
  assert.match(policy, /apk-standalone-qualification-v1/);
});

const hasCompiler = (() => {
  for (const compiler of ["cc", "gcc"]) {
    const probe = spawnSync(compiler, ["--version"], { encoding: "utf8" });
    if (probe.status === 0) return true;
  }
  return false;
})();

test("harness end-to-end passes the complete local matrix on the current package and prior stable", { skip: !hasCompiler ? "requires cc/gcc for enforced network isolation" : false }, async () => {
  await withTempDirectory(async (directory) => {
    const evidencePath = join(directory, "standalone-evidence.json");
    const preexistingUntracked = execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], { cwd: root, encoding: "utf8" })
      .split(/\r?\n/)
      .filter((line) => line.startsWith("?? "))
      .map((line) => line.slice(3));
    const allowUntrackedArgs = preexistingUntracked.flatMap((path) => ["--allow-untracked", path]);
    const run = spawnSync(process.execPath, [
      scriptPath,
      "--mode", "local",
      "--package-dir", root,
      "--prior-ref", "v0.6.6",
      "--preceding-ref", "v0.6.6",
      "--output", evidencePath,
      ...allowUntrackedArgs,
    ], {
      cwd: root,
      encoding: "utf8",
      timeout: 300000,
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
    const report = JSON.parse(await readFile(evidencePath, "utf8"));
    assert.equal(report.protocol, QUALIFICATION_PROTOCOL);
    assert.equal(report.outcome, "pass");
    assert.deepEqual(validateEvidenceReport(report), []);
    assert.equal(report.publicationPerformed, false);
    assert.equal(report.releaseCheckRequirement, "Run alongside pnpm release:check; neither check replaces the other.");
    assert.equal(report.toolchain.networkIsolation.enforced, true);
    assert.equal(report.install.sourceKind, "local");
    const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
    assert.equal(report.install.sourceRevision.headSha, head);
    assert.equal(report.install.sourceRevision.clean, true);
    assert.equal(report.install.manifest.directDependencyVersions.handlebars, "4.7.10");
    assert.equal(report.install.manifest.exactDependencyVersions.handlebars, "4.7.10");
    assert.equal(report.install.dist.allShippedFilesMatch, true);
    assert.ok(report.install.dist.fileCount > 0);
    assert.equal(report.install.lockfile.frozenReinstallUnchanged, true);
    assert.deepEqual(Object.keys(report.install.aliases).sort(), ["agentic-project-kit", "apk", "apkit"]);
    const byKey = Object.fromEntries(report.rows.map((row) => [row.key, row]));
    const upgrade = byKey["upgrade-and-recovery"].evidence;
    assert.equal(upgrade.priorStable.priorVersion, "0.6.6");
    assert.equal(upgrade.priorStable.priorCommit, "51019449393cf337a1e673926853df79176ae186");
    assert.equal(upgrade.priorStable.priorDependencyPreparation, "frozen-production-install-of-snapshot-lockfile");
    assert.equal(upgrade.priorStable.priorDirectDependencyVersions.handlebars, "4.7.9");
    assert.equal(upgrade.priorStable.priorExactDependencyVersions.handlebars, "4.7.9");
    assert.equal(upgrade.priorStable.readExisting.identities.owner, "upgrade-stable-old");
    assert.equal(upgrade.preceding.priorVersion, "0.6.6");
    assert.equal(upgrade.preceding.priorDirectDependencyVersions.handlebars, "4.7.9");
    assert.equal(upgrade.rollbackRead.identitiesReadable, true);
    assert.equal(upgrade.rollbackRead.disposableCopyUnchanged, true);
    assert.equal(byKey["contracts"].evidence.oldTagLimits.priorVersion, "0.6.6");
    assert.equal(byKey["contracts"].evidence.oldTagLimits.helpReadable, true);
    const priorHelp = byKey["contracts"].observations.find(({ id }) => id === "contracts-prior-work-help");
    assert.equal(priorHelp.exitCode, 0);
    assert.match(priorHelp.stdoutSummary, /Usage:\r?\n +apk work <task-id>/);
    assert.equal(byKey["contracts"].evidence.gateJson.protocol, "apk-task-gate-v1");
    assert.equal(byKey["independent-review"].evidence.gate.nextRole, null);
    assert.equal(byKey["local-operation"].evidence.networkIsolation.enforced, true);
    const serialized = JSON.stringify(report);
    assert.doesNotMatch(serialized, /apk-standalone-qualification-[a-zA-Z0-9]{6}/);
    assert.match(serialized, /<fixture>/);
  });
});

test("harness rejects stale committed-vs-working-tree dist before installation", async () => {
  await withTempDirectory(async (directory) => {
    const packageDir = join(directory, "stale-package");
    const git = (...args) => execFileSync("git", args, { cwd: packageDir, encoding: "utf8" }).trim();
    await mkdir(join(packageDir, "dist"), { recursive: true });
    await writeFile(join(packageDir, "package.json"), `${JSON.stringify({
      name: "agentic-project-kit",
      version: "0.0.1",
      bin: { apk: "dist/cli/index.js", apkit: "dist/cli/index.js", "agentic-project-kit": "dist/cli/index.js" },
      files: ["dist"],
      dependencies: {},
    })}\n`);
    await writeFile(join(packageDir, "dist", "index.js"), "export const version = 1;\n");
    git("init", "--quiet");
    git("config", "user.email", "fixture@example.test");
    git("config", "user.name", "Fixture");
    git("add", ".");
    git("commit", "--quiet", "-m", "initial");
    await writeFile(join(packageDir, "dist", "index.js"), "export const version = 2;\n");
    const evidencePath = join(directory, "stale.json");
    const run = spawnSync(process.execPath, [
      scriptPath, "--mode", "local", "--package-dir", packageDir,
      "--prior-ref", "v0.6.6", "--allow-network-fallback", "--output", evidencePath,
    ], { cwd: root, encoding: "utf8", timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
    assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
    const report = JSON.parse(await readFile(evidencePath, "utf8"));
    assert.equal(report.outcome, "fail");
    assert.match(report.error, /Stale dist/);
  });
});

test("fail-closed qualification reports command failures without claiming pass", async () => {
  await withTempDirectory(async (directory) => {
    const badPackage = join(directory, "package");
    await mkdir(join(badPackage, "dist"), { recursive: true });
    await writeFile(join(badPackage, "package.json"), `${JSON.stringify({
      name: "agentic-project-kit",
      version: "0.0.1",
      bin: { apk: "dist/cli/index.js", apkit: "dist/cli/index.js", "agentic-project-kit": "dist/cli/index.js" },
      files: ["dist"],
      dependencies: {},
    })}\n`);
    await writeFile(join(badPackage, "dist", "cli.js"), "not a CLI\n");
    const evidencePath = join(directory, "failed.json");
    // The installed alias probe must fail on this deliberately broken package.
    const run = spawnSync(process.execPath, [
      scriptPath, "--mode", "local", "--package-dir", badPackage, "--prior-ref", "v0.6.6",
      "--prior-package-dir", badPackage, "--allow-network-fallback", "--keep-fixtures", "--output", evidencePath,
    ], { cwd: root, encoding: "utf8", timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
    assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
    const retained = /Qualification fixtures retained at (.+)/.exec(run.stderr)?.[1]?.trim();
    assert.ok(retained, run.stderr);
    await access(retained, fsConstants.F_OK);
    await rm(retained, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    const report = JSON.parse(await readFile(evidencePath, "utf8"));
    assert.equal(report.outcome, "fail");
    assert.ok(report.rows.some((row) => row.status === "fail"));
    assert.ok(report.error);
    assert.ok(Array.isArray(report.limitations));
  });
});

test("redacted fixture paths do not hide a separate absolute argument or leaked report field", async () => {
  await withTempDirectory(async (directory) => {
    const report = validReport();
    const observation = report.rows[0].observations[0];
    const command = redactText("node " + directory + "/tmp/apk/tool", [directory]);
    assert.equal(command, "node <fixture>/tmp/apk/tool");
    observation.command = command;
    report.rows[1].evidence.detail = "<path-1>/project/tmp/apk/tool";
    assert.deepEqual(validateEvidenceReport(report), []);
    for (const value of [directory, tmpdir(), "/tmp", "/home", "/etc", "/dev/shm/apk-probe/file", "/home/operator/key", "C:\\Users\\operator\\file", "--arg=/tmp/private"]) {
      observation.command = command + " " + value;
      const issues = validateEvidenceReport(report);
      assert.ok(issues.some(issue => issue.includes("observation 0 contains an unredacted absolute path")));
      assert.ok(issues.includes("evidence report contains an unredacted absolute path"));
      observation.command = command;
      report.rows[1].evidence.detail = value;
      assert.ok(validateEvidenceReport(report).includes("evidence report contains an unredacted absolute path"));
    }
    observation.stdoutSummary = "  - canonical-instructions: 1791 units / 3 file(s)… [truncated]";
    observation.command = command + " https://example.org/pkg/tool";
    report.rows[1].evidence.detail = "<fixture>/tmp/apk/tool";
    assert.deepEqual(validateEvidenceReport(report), []);
    for (const delimiter of ["\n", "\r\n", "\t"]) {
      for (const leak of ["ghp_fakevalue", "Bearer fake.value"]) {
        observation.stdoutSummary = "line" + delimiter + leak;
        assert.ok(validateEvidenceReport(report).some(issue => issue.includes("sensitive value")));
        observation.stdoutSummary = redactText(observation.stdoutSummary);
        assert.deepEqual(validateEvidenceReport(report), []);
      }
    }
    for (const leak of ["ghp_fakevalue", "Bearer fake.value", "https://user:pass@example.org"]) {
      report.rows[1].evidence.detail = leak;
      assert.ok(validateEvidenceReport(report).some(issue => issue.includes("sensitive value")));
    }
  });
});

test("0613-0466 module identity preserves legacy absence and rejects redirected or reordered public exports", () => {
  const legacy = { type: "module", main: "dist/cli/index.js", files: ["dist", "README.md"] };
  const current = { ...legacy, exports: { "./dist/api/v1.js": "./dist/api/v1.js", "./*": "./*" } };
  assert.doesNotThrow(() => assertModuleSurface(legacy, structuredClone(legacy)));
  assert.doesNotThrow(() => assertModuleSurface(current, structuredClone(current)));
  assert.throws(() => assertModuleSurface(legacy, current), /exports/);
  assert.throws(() => assertModuleSurface(current, legacy), /exports/);
  for (const [name, value] of Object.entries({
    type: "commonjs", main: "other.js", files: ["dist", "src"], exports: { "./dist/api/v1.js": "./dist/cli/index.js" },
  })) assert.throws(() => assertModuleSurface(current, { ...current, [name]: value }), new RegExp(name));
  const conditions = { require: "./first.js", default: "./second.js" };
  assert.throws(() => assertModuleSurface({ exports: { ".": conditions } },
    { exports: { ".": { default: conditions.default, require: conditions.require } } }), /exports/);
});
