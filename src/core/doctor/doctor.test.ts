import { withTaskMutationLock } from "../tasks/index.js";
import { checkUpgrade } from "./upgrade.js";
import { syncAgentExports } from "../sync/index.js";
import { initProject } from "../init/index.js";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { inspectLock } from "./pnpm.js";
import { runDoctor } from "./index.js";
import { APK_OPERATIONAL_IGNORE_ENTRIES, inspectApkGitignore, renderTrackedApkOperationalReport } from "../init/index.js";
import { inspectInstallationIdentity } from "./identity.js";
import { inspectApkInstallation } from "./installation.js";
import { detectCompatibility } from "../config/compatibility.js";

async function fixture(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "apk-doctor-"));
  try { await run(root); }
  finally { await rm(root, { recursive: true, force: true }); }
}

const tooling = { devDependencies: { "agentic-project-kit": "github:example/apk#v0.5.1", husky: "9.0.0" } };
const python = "[project]\nname='fixture'\n[build-system]\nrequires=['setuptools']\nbuild-backend='setuptools.build_meta'\n";

test("doctor distinguishes Python/Go applications from APK-only root tooling", async () => {
  for (const runtime of ["Python", "Go"]) {
    await fixture(async (root) => {
      await writeFile(join(root, "package.json"), JSON.stringify(tooling));
      await writeFile(join(root, runtime === "Python" ? "pyproject.toml" : "go.mod"), runtime === "Python" ? python : "module fixture\ngo 1.24\n");
      const result = await runDoctor(root);
      assert.ok(result.checks.some((check) => check.label === "application-stack" && check.message === runtime));
      assert.ok(!result.checks.some((check) => check.label.startsWith("script:")));
    });
  }
});

test("doctor preserves real Node and mixed application script gaps", async () => {
  for (const manifest of [{ main: "index.js" }, { bin: { app: "cli.js" } }, { exports: "./index.js" }, { dependencies: { express: "5.0.0" } }, { scripts: { dev: "vite" }, devDependencies: { vite: "7.0.0", typescript: "6.0.0" } }]) {
    await fixture(async (root) => {
      await writeFile(join(root, "package.json"), JSON.stringify({ ...tooling, ...manifest }));
      await writeFile(join(root, "pyproject.toml"), python);
      const result = await runDoctor(root);
      assert.equal(result.checks.filter((check) => check.label.startsWith("script:") && check.message === "missing").length, 4);
      assert.ok(result.checks.some((check) => check.label === "application-stack" && check.message === "Node.js, Python"));
    });
  }
});

test("doctor checks nested Node application scripts at their owning manifest", async () => {
  await fixture(async (root) => {
    await writeFile(join(root, "package.json"), JSON.stringify(tooling));
    await writeFile(join(root, "pyproject.toml"), python);
    await mkdir(join(root, "frontend"));
    await writeFile(join(root, "frontend/package.json"), JSON.stringify({ main: "index.js", scripts: { test: "node --test" } }));
    const result = await runDoctor(root);
    assert.ok(result.checks.some((check) => check.label === "script:frontend:test" && check.level === "pass"));
    assert.equal(result.checks.filter((check) => check.label.startsWith("script:frontend:") && check.level === "warn").length, 3);
    assert.ok(!result.checks.some((check) => check.label === "script:test"));
  });
});

test("doctor reports ambiguous or malformed inventory without inventing Node application evidence", async () => {
  for (const text of ["", "[project", "description = 'unfinished"]) {
    await fixture(async (root) => {
      await writeFile(join(root, "pyproject.toml"), text);
      await writeFile(join(root, "package.json"), "{}");
      const result = await runDoctor(root);
      assert.ok(result.checks.some((check) => check.label === "application-stack" && check.level === "warn"));
      assert.ok(!result.checks.some((check) => check.label.startsWith("script:")));
      await writeFile(join(root, "package.json"), "{malformed");
      const broken = await runDoctor(root);
      assert.ok(broken.checks.some((check) => check.label === "application-stack" && check.message.includes("unavailable")));
    });
  }
});

test("doctor honors explicit application ownership and does not execute project commands or create files", async () => {
  await fixture(async (root) => {
    await mkdir(join(root, ".agentic"));
    await writeFile(join(root, ".agentic/config.json"), JSON.stringify({ projectName: "Fixture", defaultMode: "mvp", taskDirectory: ".tasks", docsDirectory: "docs", runtimeManifestRole: "application" }));
    const command = "node -e \"require('fs').writeFileSync('SHOULD_NOT_EXIST','executed')\"";
    await writeFile(join(root, "package.json"), JSON.stringify({ ...tooling, scripts: { test: command, lint: command, typecheck: command, build: command } }));
    await writeFile(join(root, "pyproject.toml"), python);
    const files = (await readdir(root, { recursive: true })).sort();
    const before = await Promise.all(files.filter((file) => file.endsWith(".json") || file.endsWith(".toml")).map((file) => readFile(join(root, file), "utf8")));
    const result = await runDoctor(root);
    assert.equal(result.checks.filter((check) => check.label.startsWith("script:") && check.level === "pass").length, 4);
    assert.deepEqual((await readdir(root, { recursive: true })).sort(), files);
    assert.deepEqual(await Promise.all(files.filter((file) => file.endsWith(".json") || file.endsWith(".toml")).map((file) => readFile(join(root, file), "utf8"))), before);
  });
});

test("doctor retains missing script warnings for a standalone Node CLI", async () => {
  await fixture(async (root) => {
    await writeFile(join(root, "package.json"), JSON.stringify({ bin: "./cli.js" }));
    const result = await runDoctor(root);
    assert.ok(result.checks.some((check) => check.label === "application-stack" && check.message === "Node.js"));
    assert.equal(result.checks.filter((check) => check.label.startsWith("script:") && check.level === "warn").length, 4);
  });
});

const apkPin = "github:HaidaDaniel/AgenticProjectKit#v0.5.1";
const apkResolution = `https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/${"a".repeat(40)}`;
const integrity = "sha512-" + Buffer.alloc(64, 3).toString("base64");
const preface = `---
lockfileVersion: '9.0'
importers:
  .:
    configDependencies: {}
    packageManagerDependencies:
      pnpm:
        specifier: 12.29.0
        version: 12.29.0
packages:
  pnpm@12.29.0:
    resolution: {integrity: ${integrity}}
snapshots:
  pnpm@12.29.0: {}
---
`;

function lockFixture(pin = apkPin, locator = apkResolution, version = "0.5.1"): string {
  return `lockfileVersion: '9.0'
importers:
  .:
    devDependencies:
      unrelated:
        specifier: ^1.0.0
        version: 1.1.1
      agentic-project-kit:
        specifier: ${pin}
        version: ${locator}
packages:
  unrelated@1.1.1:
    resolution: {integrity: ${integrity}}
  agentic-project-kit@${locator}:
    resolution: {gitHosted: true, integrity: ${integrity}, tarball: ${locator}}
    version: ${version}
    engines: {node: '>=22.22.1', pnpm: ^12.29.0}
    hasBin: true
snapshots:
  unrelated@1.1.1: {}
  agentic-project-kit@${locator}:
    dependencies:
      handlebars: 4.7.10
`;
}

const bundled = `    bundledDependencies:
      - '@scope/native'
      - helper
`;
const peers = `    transitivePeerDependencies:
      - supports-color
      - "@other/runtime"
`;

function workspaceLock(bundle = bundled, peer = peers): string {
  return lockFixture()
    .replace("packages:", `  web:
    dependencies:
      widget:
        specifier: 1.0.0
        version: 1.0.0
packages:
  '@scope/engine@1.1.0':
    cpu: [wasm32]
    os: [linux, darwin]
${bundle}    hasBin: true`)
    .replace("  unrelated@1.1.1: {}", `  widget@1.0.0(peer@2.0.0):
${peer}    dependencies:
      peer: 2.0.0`);
}

test("plain package deprecation notices allow interior quotes only as unrelated project metadata", () => {
  const inspect = (text: string) => inspectLock(text, apkPin, "devDependencies");
  const expected = inspect(workspaceLock());
  assert.equal(expected.status, "matched");
  const notice = "    deprecated: Use require('node:util').isDeepStrictEqual instead.\n";
  const withNotice = workspaceLock(notice + bundled);
  for (const text of [
    withNotice, (preface + withNotice).replaceAll("\n", "\r\n"),
    workspaceLock(bundled + notice), workspaceLock("    deprecated: Don't use this\n", ""),
    workspaceLock('    deprecated: Try "another" release\n'),
    workspaceLock("    deprecated: \"Don't use this\"\n"),
  ]) assert.deepEqual(inspect(text), expected);

  for (const text of [
    ...["Don't use: old", "Don't use:", "Don't # comment", "Don't [use]", "Don't {use}",
      "Don't \\escape", "Don't\tuse", "Don't\n      nested: true", "&a Don't", "*a Don't",
      "!tag Don't", "> Don't", "| Don't", "'Don't", '"Don\'t', "- Don't", "Don't " + "x".repeat(8192)]
      .map(value => workspaceLock("    deprecated: " + value + "\n")),
    workspaceLock(notice + notice.replace("deprecated:", "'deprecated':")),
    workspaceLock(bundled, notice), workspaceLock(notice.replace("deprecated:", "message:")),
    withNotice.replace("    version: 0.5.1", notice + "    version: 0.5.1"),
    withNotice.replace("  web:", "  web:\n" + notice),
    preface.replace("    resolution:", notice + "    resolution:") + withNotice,
    withNotice.replace("gitHosted: true, integrity: " + integrity, "gitHosted: true"),
    withNotice + "  agentic-project-kit@other: {}\n",
  ]) assert.equal(inspect(text).status, "unknown", text);
  assert.equal(inspect(withNotice.replace("specifier: " + apkPin, "specifier: 0.0.1")).status, "mismatch");
  assert.equal(inspect(withNotice.replace("tarball: " + apkResolution, "tarball: other")).status, "mismatch");
});

test("pnpm workspace metadata lists preserve complete APK lock evidence", async () => {
  await fixture(async root => {
    await pinnedFixture(root);
    for (const lock of [workspaceLock(bundled, ""), workspaceLock("", peers), workspaceLock(),
      (preface + workspaceLock()).replaceAll("\n", "\r\n"),
      workspaceLock().replace("      - helper", "      # package name\n\n      - helper"),
      workspaceLock() + `  another@2.0.0:\n${peers}`]) {
      await writeFile(join(root, "pnpm-lock.yaml"), lock);
      const report = await inspectInstallationIdentity(root);
      assert.equal(report.locked.status, "matched");
      assert.equal(report.locked.commit, "a".repeat(40));
      assert.equal(report.locked.integrity, integrity);
      assert.equal(report.result, "unknown"); // This fixture has no installed package.
      assert.equal(report.admission.status, "unknown");
    }
  });
});

test("pnpm workspace metadata lists never supply or hide identity fields", () => {
  const lock = workspaceLock();
  const inspect = (text: string) => inspectLock(text, apkPin, "devDependencies");
  const other = apkResolution.replace("a".repeat(40), "f".repeat(40));
  for (const invalid of [
    "    bundledDependencies:\n", bundled + bundled, bundled + peers,
    "    bundledDependencies:\n      # missing first name\n",
    ...["-: value", "helper: true", "- name: helper", "- *alias", "- &anchor item",
      "- null", "- false", "- 42", "- [x]", "- {name: test}", "- '@bad'", "- @invalid/unquoted",
      "- helper\n      - 'helper'", "- helper\n        nested: bad", "- helper\n      key: value",
      "- helper\n     - next", "- helper\n      -", "- \u00a0helper", "- " + "a".repeat(215)]
      .map(value => `    bundledDependencies:\n      ${value}\n`),
  ]) assert.equal(inspect(workspaceLock(invalid)).status, "unknown", invalid);

  for (const invalid of [
    lock.replace(peers, bundled), lock.replace(peers, peers + peers),
    lock.replace("bundledDependencies:", "dependencies:"),
    lock.replace("    devDependencies:", peers + "    devDependencies:"),
    lock.replace("    version: 0.5.1", bundled + "    version: 0.5.1"),
    lock.replace("    dependencies:\n      handlebars:", peers + "    dependencies:\n      handlebars:"),
    lock.replace("  web:", "  web:\n" + bundled),
    lock.replace("    cpu: [wasm32]", "    cpu: [wasm32]\n    bundledDependencies: {}"),
    lock.replace("      - helper", "      - helper\n      - agentic-project-kit: {}"),
    lock.replace("      - supports-color", "      - supports-color\n      resolution: {integrity: bad}"),
    lock.replace("      - helper", "      - helper\n      - " + "z".repeat(8192)),
    preface.replace("  pnpm@12.29.0: {}", "  pnpm@12.29.0:\n" + peers) + lock,
    lock.replace("snapshots:", "---\nsnapshots:"),
    lock + `  agentic-project-kit@${other}: {}\n`,
    lock + "importers: {}\n",
    lock.replace("gitHosted: true, integrity: " + integrity, "gitHosted: true"),
    lock.replace("gitHosted: true,", "integrity: bad,"),
    lock.replace("    hasBin: true", "    hasBin: true\n    'bundledDependencies': {}"),
  ]) {
    const result = inspect(invalid);
    assert.equal(result.status, "unknown", invalid);
    assert.equal(result.commit, undefined);
  }
  assert.equal(inspect(lock.replace("tarball: " + apkResolution, "tarball: " + other)).status, "mismatch");
  assert.equal(inspect(lock.replace("specifier: " + apkPin, "specifier: 0.0.1")).status, "mismatch");
});

test("installation identity accepts a bounded v9 project alone or after pnpm's manager preface", async () => {
  await fixture(async root => {
    const commit = "a".repeat(40);
    const pin = apkPin.replace("v0.5.1", commit);
    await writeFile(join(root, "package.json"), JSON.stringify({ devDependencies: { "agentic-project-kit": pin } }));
    const lock = lockFixture(pin);
    const emptySnapshot = lock.replace(":\n    dependencies:\n      handlebars: 4.7.10", ": {}");
    for (const text of [lock, emptySnapshot, "---\n" + lock, preface + lock, (preface + lock).replaceAll("\n", "\r\n")]) {
      await writeFile(join(root, "pnpm-lock.yaml"), text);
      const report = await inspectInstallationIdentity(root);
      assert.deepEqual(report.declared.source, { type: "github", commit });
      assert.equal(report.locked.status, "matched");
      assert.equal(report.locked.integrity, integrity);
      assert.equal(report.locked.commit, commit);
      assert.equal(report.installed.status, "absent");
      assert.equal(report.result, "unknown");
    }
    await writeFile(join(root, "pnpm-lock.yaml"), lock.replaceAll(commit, "b".repeat(40)).replace("#" + "b".repeat(40), "#" + commit));
    assert.equal((await inspectInstallationIdentity(root)).result, "mismatch");
  });
});

test("installation identity never trusts ambiguous or incomplete YAML, split documents or duplicate declarations", async () => {
  await fixture(async root => {
    await pinnedFixture(root);
    const lock = lockFixture();
    const alt = apkResolution.replace("a".repeat(40), "f".repeat(40));
    const sri = integrity.replace("AwM", "BQM");
    for (const text of [
      // JavaScript trim() treats U+00A0 and other non-YAML spaces as whitespace.
      lock.replace("agentic-project-kit:", "agentic-project-kit\u00a0:"),
      lock.replace("specifier: " + apkPin, "specifier: " + apkPin + "\u00a0"),
      lock.replace("tarball: ", "tarball: \u00a0"),
      lock.replace("tarball: ", "tarball: \u2007"),
      lock.replace("  .:", " \u000b.:"),
      lock.replace("  .:", " \ufeff.:"),
      lock.replace("      agentic-project-kit:", "      - dummy: value\n      agentic-project-kit:"),
      lock.replace("      agentic-project-kit:", "      -: value\n      agentic-project-kit:"),
      lock.replace("      agentic-project-kit:", "      dummy: - value\n      agentic-project-kit:"),
      lock.replace("    dependencies:\n      handlebars: 4.7.10", ""),
      lock.replace("      handlebars: 4.7.10", "      # empty block"),
      lock.replace("      handlebars: 4.7.10", "      handlebars: null"),
      lock.replace("      handlebars: 4.7.10", "      handlebars: {}"),
      lock.replace("      handlebars: 4.7.10", "      handlebars: ~"),
      lock.replace("      handlebars: 4.7.10", "      handlebars: [list]"),
      preface.replace("    resolution: {integrity: " + integrity + "}", "    resolution: {}") + lock,
      lock.replace("  unrelated@1.1.1: {}", "  unrelated@1.1.1:"),
      lock.replace("    engines: {node: '>=22.22.1', pnpm: ^12.29.0}", "    engines: ~"),
      lock.replace("    engines: {node: '>=22.22.1', pnpm: ^12.29.0}", "    engines: invalid"),
      preface.replace("  pnpm@12.29.0: {}", "  pnpm@12.29.0:") + lock,
      lock.split("packages:")[0], lock + "---\n" + lock, preface + preface + lock,
      preface.replace("    configDependencies: {}", "    devDependencies: {}") + lock,
      preface.replace("pnpm@12.29.0: {}", "pnpm@12.29.1: {}") + lock,
      lock.replace("packages:", "---\nlockfileVersion: '9.0'\npackages:"),
      lock.replace("  .:", "  .: {}\n  '.':"), lock.replace("  .:", "  .: &alias"),
      lock.replace("  .:", "  .:\n    <<: *root"), lock.replace("  .:", "  ../pkg:"),
      lock.replace("    devDependencies:", "    dependencies:\n      agentic-project-kit: {}\n    devDependencies:"),
      lock.replace("        specifier:", "        specifier: ^1.0\n        'specifier':"),
      lock.replace("        version: " + apkResolution, "        version: |\n          " + apkResolution),
      lock.replace("gitHosted: true,", "gitHosted: true, integrity: " + sri + ","),
      lock.replace("gitHosted: true,", "gitHosted: true, tarball: " + alt + ","),
      lock.replace("gitHosted: true,", "gitHosted: true, broken: false,"),
      lock.replace("gitHosted: true, integrity: " + integrity, "gitHosted: true, integrity: sha512-bad"),
      lock.replace("tarball: " + apkResolution, "tarball: " + alt),
      lock.replace("    version: 0.5.1", "    version: 0.5.1\n    integrity: " + sri),
      lock.replace("    version: 0.5.1", "    version: 0.5.2"),
      lock.replace("    version: 0.5.1", "    version: 0.5.1\n    version: 0.5.1"),
      lock.replace("  .:", "  ./: {}\n  .:"),
      lock.replace("    hasBin: true", "    hasBin: false"),
      lock.replace("snapshots:", "  alias@" + apkResolution + ": {}\nsnapshots:"),
      lock.replace("    dependencies:", "    integrity: " + sri + "\n    dependencies:"),
      lock.replace("    dependencies:", "    version: 0.5.2\n    dependencies:"),
      lock.replace("snapshots:", "  agentic-project-kit@" + alt + ": {}\nsnapshots:"),
      lock.replace("snapshots:", "  'agentic-project-kit@" + apkResolution + "': {}\nsnapshots:"),
      lock.replace("agentic-project-kit@" + apkResolution, "agentic-project-kit@" + alt),
      lock.replace("snapshots:", "snapshots:\n  agentic-project-kit@" + alt + ": {}"),
      lock + " ".repeat(1024 * 1024),
    ]) {
      await writeFile(join(root, "pnpm-lock.yaml"), text);
      const report = await inspectInstallationIdentity(root);
      assert.notEqual(report.locked.status, "matched", text.slice(0, 1700));
      assert.equal(report.locked.commit, undefined);
    }
    await writeFile(join(root, "pnpm-lock.yaml"), lock);
    for (const manifest of [
      '{"devDependencies":{"agentic-project-kit":"x","agentic-project-\\u006bit":"' + apkPin + '"}}',
      '{"devDependencies":{},"devDependencies":{"agentic-project-kit":"' + apkPin + '"}}',
      JSON.stringify({ devDependencies: { "agentic-project-kit": apkPin }, peerDependencies: { "agentic-project-kit": apkPin } }),
    ]) {
      await writeFile(join(root, "package.json"), manifest);
      assert.equal((await inspectInstallationIdentity(root)).declared.status, "unknown");
    }
  });
});

test("installation identity distinguishes an explicitly paired letter tag and registry metadata", async () => {
  await fixture(async root => {
    const pin = apkPin.replace("v0.5.1", "v0.6.6a");
    const writePin = (value: string) => writeFile(join(root, "package.json"), JSON.stringify({ devDependencies: { "agentic-project-kit": value } }));
    await writePin(pin);
    await writeFile(join(root, "pnpm-lock.yaml"), lockFixture(pin, apkResolution, "0.6.6+a"));
    const report = await inspectInstallationIdentity(root);
    assert.deepEqual(report.declared.source, { type: "github", tag: "v0.6.6a", version: "0.6.6+a" });
    assert.equal(report.locked.status, "matched");
    await writeFile(join(root, "pnpm-lock.yaml"), lockFixture(pin, apkResolution, "0.6.6+b"));
    assert.equal((await inspectInstallationIdentity(root)).locked.status, "mismatch");
    await writePin("0.5.1");
    const registry = lockFixture("0.5.1", "0.5.1").replace("gitHosted: true, ", "").replace(", tarball: 0.5.1", "");
    await writeFile(join(root, "pnpm-lock.yaml"), registry);
    assert.equal((await inspectInstallationIdentity(root)).locked.status, "matched");
  });
});

test("installation identity compares installed and launched bytes without invoking either payload", async () => {
  await fixture(async root => {
    await pinnedFixture(root);
    const directory = join(root, "node_modules/agentic-project-kit");
    const main = "dist/cli/index.js";
    const bin = { apk: main, apkit: main, "agentic-project-kit": main };
    const raw = JSON.stringify({ name: "agentic-project-kit", version: "0.5.1", main, bin }) + "\n";
    const script = "throw new Error('never execute');\n";
    const gate = 'export const TASK_GATE_JSON_PROTOCOL = "apk-task-gate-v1";\n';
    const launcher = join(directory, main);
    await mkdir(join(directory, "dist/cli"), { recursive: true });
    await mkdir(join(directory, "dist/core/tasks"), { recursive: true });
    await writeFile(join(directory, "package.json"), raw);
    await writeFile(launcher, script);
    await writeFile(join(directory, "dist/core/tasks/gate.js"), gate);
    const report = await inspectInstallationIdentity(root, launcher);
    assert.equal(report.result, "observed");
    assert.equal(report.admission.status, "unknown");
    assert.equal(report.installed.status, "observed");
    const sha = (value: string) => createHash("sha256").update(value).digest("hex");
    assert.equal(report.installed.manifestSha256, sha(raw));
    assert.equal(report.installed.distSha256, sha("cli/index.js\0" + sha(script) + "\ncore/tasks/gate.js\0" + sha(gate) + "\n"));
    assert.deepEqual(report.installed.protocolMarkers, ["apk-task-gate-v1"]);
    assert.ok(!JSON.stringify(report).includes(root));

    const old = join(root, "old");
    await cp(directory, old, { recursive: true });
    const external = join(old, main);
    assert.deepEqual((await inspectInstallationIdentity(root, external)).reasons, ["different-launcher-location"]);
    await writeFile(launcher, "changed");
    const changed = await inspectInstallationIdentity(root, external);
    assert.equal(changed.result, "mismatch");
    assert.ok(changed.reasons.includes("different-launcher-bytes"));
    await writeFile(join(directory, "package.json"), raw.replace("0.5.1", "0.5.0"));
    assert.ok((await inspectInstallationIdentity(root, launcher)).reasons.includes("installed-version-disagrees"));
    await writeFile(join(directory, "package.json"), raw.replace('"apk":', '"other":'));
    assert.equal((await inspectInstallationIdentity(root, launcher)).installed.status, "unknown");
    await writeFile(join(directory, "package.json"), raw);
    await symlink(launcher, join(directory, "dist/stale"));
    assert.equal((await inspectInstallationIdentity(root, launcher)).installed.status, "unknown");
    await rm(join(directory, "dist/stale"));
    await writeFile(launcher, Buffer.alloc(4 * 1024 * 1024 + 1));
    assert.equal((await inspectInstallationIdentity(root, launcher)).installed.status, "unknown");
    await rm(directory, { recursive: true });
    await symlink(old, directory);
    assert.equal((await inspectInstallationIdentity(root, external)).installed.status, "unknown");
  });
});

async function pinnedFixture(root: string): Promise<void> {
  await writeFile(join(root, "package.json"), JSON.stringify({ devDependencies: { "agentic-project-kit": apkPin } }));
  await writeFile(join(root, "pnpm-lock.yaml"), lockFixture());
}

test("installation distinguishes pinned/locked metadata, local payload and version mismatch", async () => {
  await fixture(async (root) => {
    await pinnedFixture(root);
    let report = await inspectApkInstallation(root);
    assert.equal(report.declared, "pinned");
    assert.equal(report.locked, "matched");
    assert.equal(report.present, "absent");
    assert.ok(report.findings.some((finding) => finding.code === "pinned-declaration" && finding.message.includes("not an observed install")));
    await mkdir(join(root, "node_modules/agentic-project-kit/dist/cli"), { recursive: true });
    await writeFile(join(root, "node_modules/agentic-project-kit/dist/cli/index.js"), "throw new Error('must never execute');\n");
    await writeFile(join(root, "node_modules/agentic-project-kit/package.json"), JSON.stringify({ name: "agentic-project-kit", version: "0.5.0" }));
    report = await inspectApkInstallation(root);
    assert.equal(report.present, "present");
    assert.ok(report.findings.some((finding) => finding.code === "installed-version-mismatch"));
  });
});

test("installation keeps stale locks, mutable pins and unsupported lock syntax unresolved", async () => {
  const locks = [
    { text: lockFixture(apkPin.replace("0.5.1", "0.5.0")), status: "mismatch" },
    { text: lockFixture(apkPin, apkResolution.replace("HaidaDaniel/AgenticProjectKit", "someone/other")), status: "mismatch" },
    { text: lockFixture().replace("'9.0'", "'6.0'"), status: "unknown" },
    { text: `${lockFixture()}importers:\n  .:\n`, status: "unknown" },
    { text: lockFixture().replace("    devDependencies:", "    unsupported:"), status: "unknown" },
    { text: lockFixture().replace(`specifier: ${apkPin}`, "specifier: *alias"), status: "unknown" },
  ];
  for (const { text, status } of locks) {
    await fixture(async (root) => {
      await pinnedFixture(root);
      await writeFile(join(root, "pnpm-lock.yaml"), text);
      const report = await inspectApkInstallation(root);
      assert.equal(report.locked, status, text);
      assert.ok(!report.findings.some((finding) => finding.code === "pinned-declaration"));
    });
  }
  await fixture(async (root) => {
    await pinnedFixture(root);
    await rm(join(root, "pnpm-lock.yaml"));
    await writeFile(join(root, "package-lock.json"), "{}");
    assert.equal((await inspectApkInstallation(root)).locked, "unknown");
    await writeFile(join(root, "package.json"), JSON.stringify({ devDependencies: { "agentic-project-kit": "^0.5.1" } }));
    assert.equal((await inspectApkInstallation(root)).declared, "unfixed");
  });
});

test("upgrade acceptance separates pinned, legacy, and unpinned installations", async () => {
  await fixture(async (root) => {
    await pinnedFixture(root);
    const installation = await inspectApkInstallation(root);
    assert.equal(installation.declared, "pinned");
    assert.equal(installation.locked, "matched");
    assert.ok(installation.findings.some((finding) => finding.code === "pinned-declaration"));
  });

  await fixture(async (root) => {
    await cp(join(process.cwd(), "src/core/tasks/fixtures/v0.3.1"), root, { recursive: true });
    await pinnedFixture(root);
    const compatibility = await detectCompatibility(root);
    assert.equal(compatibility.overall, "legacy");
    assert.equal(compatibility.migrationRequired, true);
    const installation = await inspectApkInstallation(root);
    assert.equal(installation.declared, "pinned");
    assert.equal(installation.locked, "matched");
  });

  await fixture(async (root) => {
    await writeFile(
      join(root, "README.md"),
      "Install APK separately from github:HaidaDaniel/AgenticProjectKit#v0.5.2 before running apkit tasks.\n",
    );
    const installation = await inspectApkInstallation(root);
    assert.equal(installation.declared, "absent");
    assert.ok(installation.findings.some((finding) => finding.code === "external-prerequisite" && finding.message.includes("reference is present")));
    assert.ok(!installation.findings.some((finding) => finding.code === "pinned-declaration"));
  });
});

test("installation recognizes external prerequisites without treating PATH as installation evidence", async () => {
  await fixture(async (root) => {
    await writeFile(join(root, "README.md"), "After installing the kit, run apkit tasks.\n");
    let report = await inspectApkInstallation(root);
    assert.ok(report.findings.some((finding) => finding.code === "external-prerequisite" && finding.message.includes("no supported exact")));
    assert.ok(!report.findings.some((finding) => finding.code === "installation-undeclared"));
    await writeFile(join(root, "README.md"), "Install APK separately from github:HaidaDaniel/AgenticProjectKit#v0.5.1.\n");
    report = await inspectApkInstallation(root);
    assert.ok(report.findings.some((finding) => finding.code === "external-prerequisite" && finding.message.includes("reference is present")));
    await writeFile(join(root, "AGENTS.md"), "Run pnpm exec apk tasks.\n");
    report = await inspectApkInstallation(root);
    assert.ok(report.findings.some((finding) => finding.code === "local-invocation-unresolved"));
  });
});

test("installation separates missing literal launcher payloads from dynamic and external targets", async () => {
  await fixture(async (root) => {
    await mkdir(join(root, "scripts"));
    await writeFile(join(root, "AGENTS.md"), "Use pnpm exec apk tasks.\n");
    await writeFile(join(root, "scripts/apk.sh"), '#!/bin/sh\nexec node ".tools/AgenticProjectKit/dist/cli/index.js" "$@"\n');
    let report = await inspectApkInstallation(root);
    assert.ok(report.findings.some((finding) => finding.code === "launcher-payload-unavailable" && finding.paths.includes(".tools/AgenticProjectKit/dist/cli/index.js")));
    assert.ok(report.findings.some((finding) => finding.code === "launcher-disagreement"));
    await writeFile(join(root, "scripts/apk.sh"), '#!/bin/sh\nnode "$APK_HOME/dist/cli/index.js" "$@"\ntouch SHOULD_NOT_EXIST\n');
    report = await inspectApkInstallation(root);
    assert.ok(report.findings.some((finding) => finding.code === "launcher-dynamic"));
    await fixture(async (outside) => {
      await writeFile(join(outside, "cli.js"), "private contents must never be printed");
      await symlink(join(outside, "cli.js"), join(root, "external.js"));
      await writeFile(join(root, "scripts/apk.sh"), 'node external.js "$@"\n');
      report = await inspectApkInstallation(root);
      assert.ok(report.findings.some((finding) => finding.code === "launcher-payload-unavailable" && finding.message.includes("unknown")));
      assert.ok(!JSON.stringify(report).includes("private contents"));
    });
    assert.ok(!(await readdir(root)).includes("SHOULD_NOT_EXIST"));
  });
});

test("installation bounded reads and doctor remain non-mutating with actionable missing declaration", async () => {
  await fixture(async (root) => {
    await writeFile(join(root, "README.md"), "Use pnpm exec apkit tasks.\n");
    await writeFile(join(root, "pyproject.toml"), python);
    const before = (await readdir(root)).sort();
    const report = await inspectApkInstallation(root);
    const doctor = await runDoctor(root);
    assert.ok(report.findings.some((finding) => finding.code === "installation-undeclared"));
    assert.ok(doctor.checks.some((check) => check.label === "installation:installation-undeclared"));
    assert.deepEqual((await readdir(root)).sort(), before);
    await writeFile(join(root, "README.md"), "x".repeat(64 * 1024 + 1));
    assert.ok((await inspectApkInstallation(root)).findings.some((finding) => finding.code === "instructions-unknown"));
    await writeFile(join(root, "package.json"), "{bad json");
    assert.equal((await inspectApkInstallation(root)).declared, "unknown");
  });
});


test("doctor reports shared indexed operational categories as advisory warnings", async () => {
  await fixture(async (root) => {
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
    git("init", "-q");
    await mkdir(join(root, ".agentic/runs"), { recursive: true });
    await mkdir(join(root, "docs"));
    await writeFile(join(root, ".agentic/runs/sample.jsonl"), "abc");
    await writeFile(join(root, "docs/project-map.md"), "map");
    git("add", "--", ".agentic/runs/sample.jsonl", "docs/project-map.md");
    const index = git("ls-files", "--stage", "-z");
    const doctor = await runDoctor(root);
    const check = doctor.checks.find((item) => item.label === "tracked-operational-artifacts")!;
    assert.equal(check.level, "warn");
    assert.match(check.message, /count=2; indexed bytes=6/);
    assert.match(check.message, /runs: count=1/);
    assert.match(check.message, /generated-docs: count=1/);
    assert.match(check.message, /back up needed local evidence/);
    const snapshot = await inspectApkGitignore(root);
    const reportLines = renderTrackedApkOperationalReport(snapshot.trackedOperational);
    assert.equal(check.message, reportLines.join("\n  "));
    assert.equal(
      doctor.checks.find((item) => item.label === "verification-paths")?.message,
      snapshot.diagnostics.slice(reportLines.length).join(" "),
    );
    assert.equal(git("ls-files", "--stage", "-z"), index);
    assert.equal(await readFile(join(root, ".agentic/runs/sample.jsonl"), "utf8"), "abc");
  });
});

const canonicalIgnore = `${APK_OPERATIONAL_IGNORE_ENTRIES.join("\n")}\n`;

function oracleProbePath(entry: string): string {
  if (entry.startsWith("!")) return entry.substring(1);
  const withoutRoot = entry.replace(/^\//, "");
  if (withoutRoot.endsWith("/*")) return `${withoutRoot.slice(0, -2)}/probe-file`;
  if (withoutRoot.endsWith("/")) return `${withoutRoot}probe-file`;
  return withoutRoot;
}

function gitIgnoreOracle(root: string, entry: string): { ignored: boolean; reinclude: boolean } {
  const probe = oracleProbePath(entry);
  try {
    const output = execFileSync("git", ["check-ignore", "-v", "--no-index", probe], {
      cwd: root,
      encoding: "utf8",
    });
    const pattern = (output.trim().split(/\s+/)[0] ?? "").split(":").slice(2).join(":");
    return { ignored: !pattern.startsWith("!"), reinclude: pattern.startsWith("!") };
  } catch (error: unknown) {
    if (error && typeof error === "object" && "status" in error && error.status === 1) {
      return { ignored: false, reinclude: false };
    }
    throw error;
  }
}

async function ignoreCheck(root: string) {
  const result = await runDoctor(root);
  const check = result.checks.find((item) => item.label === "ignore-entries");
  assert.ok(check, "doctor must emit an ignore-entries check");
  return check;
}

async function withGitEnv<T>(run: () => Promise<T>): Promise<T> {
  const saved = {
    GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
    GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM,
  };
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  try {
    return await run();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("doctor reports canonical ignore entries present as pass without probing", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      await writeFile(join(root, ".gitignore"), canonicalIgnore);
      const check = await ignoreCheck(root);
      assert.equal(check.level, "pass");
      assert.match(check.message, /canonical operational ignore entries present/);
      assert.doesNotMatch(check.message, /effectively|unavailable/);
    });
  });
});

test("doctor warns for a partially missing ignore entry and names the safe fix path", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      await writeFile(join(root, ".gitignore"), canonicalIgnore.replace("/tmp/apk/\n", ""));
      const check = await ignoreCheck(root);
      assert.equal(check.level, "warn");
      assert.match(check.message, /\/tmp\/apk\//);
      assert.match(check.message, /apk init or apk adopt/);
    });
  });
});

test("doctor warns for a missing .gitignore and probes effective ignore", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      const check = await ignoreCheck(root);
      assert.equal(check.level, "warn");
      assert.match(check.message, /\.tasks\/\.apk\.lock/);
      assert.match(check.message, /docs\/audit-report\.md/);
    });
  });
});

test("doctor treats a broad root ignore pattern as proven effective ignore", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      await writeFile(join(root, ".gitignore"), "*\n!.agentic/\n!.agentic/agents/\n!.agentic/agents/.gitkeep\n!.agentic/runs/\n!.agentic/runs/.gitkeep\n");
      const check = await ignoreCheck(root);
      assert.equal(check.level, "pass");
      assert.match(check.message, /absent as literal strings/);
      assert.match(check.message, /\.gitignore:1:\*/);
    });
  });
});

test("doctor accepts equivalent rules from .git/info/exclude including re-include rules", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      await mkdir(join(root, ".git/info"), { recursive: true });
      await writeFile(join(root, ".gitignore"), "\n");
      await writeFile(join(root, ".git/info/exclude"), canonicalIgnore);
      const check = await ignoreCheck(root);
      assert.equal(check.level, "pass");
      assert.match(check.message, /re-included via \.git\/info\/exclude:\d+:!\.agentic\/agents\/\.gitkeep/);
      assert.match(check.message, /ignored via \.git\/info\/exclude:\d+:\/tmp\/apk\//);
    });
  });
});

test("doctor accepts a nested .gitignore as an equivalent effective rule", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      await writeFile(join(root, ".gitignore"), "\n");
      await mkdir(join(root, ".agentic"), { recursive: true });
      await writeFile(join(root, ".agentic/.gitignore"), "evidence.jsonl\n");
      const check = await ignoreCheck(root);
      assert.equal(check.level, "warn");
      const unproven = check.message.split(" Proven:")[0];
      assert.doesNotMatch(unproven, /\.agentic\/evidence\.jsonl/);
      assert.match(unproven, /\.agentic\/agents\/sample|\.tasks\/\.apk\.lock/);
      assert.match(check.message, /Proven:.*\.agentic\/\.gitignore:1:evidence\.jsonl/);
    });
  });
});

test("doctor never reports a leak when re-include negation is proven", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      const rootIgnore = canonicalIgnore
        .replace("!.agentic/agents/.gitkeep\n", "")
        .replace("!.agentic/runs/.gitkeep\n", "");
      await writeFile(join(root, ".gitignore"), rootIgnore);
      await mkdir(join(root, ".agentic"), { recursive: true });
      await writeFile(join(root, ".agentic/.gitignore"), "!.gitkeep\n");
      const check = await ignoreCheck(root);
      assert.equal(check.level, "pass");
      assert.match(check.message, /re-included via \.agentic\/\.gitignore:1:!\.gitkeep/);
    });
  });
});

test("doctor does not prove a missing entry from another entry's probe", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      await writeFile(join(root, ".gitignore"), canonicalIgnore.replace(".agentic/perf/*\n", ""));
      const check = await ignoreCheck(root);

      assert.equal(check.level, "warn");
      assert.match(check.message, /\.agentic\/perf\/\*/);
      assert.doesNotMatch(check.message, /\.agentic\/perf\/\*: ignored via/);
    });
  });
});

test("doctor ignore verdicts match an independently constructed Git oracle", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      const present = APK_OPERATIONAL_IGNORE_ENTRIES.filter(
        (entry) => entry !== ".agentic/perf/*" && entry !== "/tmp/apk/",
      );
      await writeFile(join(root, ".gitignore"), `${present.join("\n")}\n`);
      const check = await ignoreCheck(root);
      const expectedUnproven = APK_OPERATIONAL_IGNORE_ENTRIES.filter((entry) => {
        const oracle = gitIgnoreOracle(root, entry);
        return entry.startsWith("!") ? !oracle.reinclude : !oracle.ignored;
      });

      assert.equal(check.level, "warn");
      for (const entry of expectedUnproven) {
        assert.ok(check.message.includes(entry), `warn must name ${entry}`);
      }
      assert.match(check.message, /\.agentic\/perf\/\*/);
    });
  });
});

test("doctor rejects a re-include pattern that matches a different path", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      await writeFile(
        join(root, ".gitignore"),
        canonicalIgnore.replace("!.agentic/agents/.gitkeep\n", "!.agentic/runs/.gitkeep-extra\n"),
      );
      const check = await ignoreCheck(root);

      assert.equal(check.level, "warn");
      assert.match(check.message, /!\.agentic\/agents\/\.gitkeep/);
      assert.doesNotMatch(check.message, /!\.agentic\/agents\/\.gitkeep: re-included/);
    });
  });
});

test("doctor warns when git check-ignore exits 128 instead of claiming effective ignore", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
      const fakeBin = await mkdtemp(join(tmpdir(), "apk-doctor-git-"));
      try {
        execFileSync("git", ["init", "-q"], { cwd: root });
        await writeFile(join(root, ".gitignore"), "\n");
        await writeFile(join(fakeBin, "git"), `#!/bin/sh\ncase "$*" in *check-ignore*) exit 128;; esac\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
        const savedPath = process.env.PATH;
        process.env.PATH = `${fakeBin}:${savedPath ?? ""}`;
        try {
          const check = await ignoreCheck(root);
          assert.equal(check.level, "warn");
          assert.match(check.message, /exited 128/);
          assert.doesNotMatch(check.message, /effectively ignored|ignored via/);
        } finally {
          process.env.PATH = savedPath;
        }
      } finally {
        await rm(fakeBin, { recursive: true, force: true });
      }
    });
  });
});

test("doctor warns when git is absent and never reports pass for ignore entries", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      const savedPath = process.env.PATH;
      process.env.PATH = "";
      try {
        const check = await ignoreCheck(root);
        assert.equal(check.level, "warn");
        assert.match(check.message, /git is not available/);
      } finally {
        process.env.PATH = savedPath;
      }
    });
  });
});

test("doctor ignore inspection is byte-for-byte read-only", async () => {
  await withGitEnv(async () => {
    await fixture(async (root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      await writeFile(join(root, ".gitignore"), canonicalIgnore.replace("/tmp/apk/\n", ""));
      await writeFile(join(root, "README.md"), "unchanged\n");
      const before = await readdir(root);
      const ignoreBefore = await readFile(join(root, ".gitignore"), "utf8");
      const readmeBefore = await readFile(join(root, "README.md"), "utf8");
      await runDoctor(root);
      assert.deepEqual(await readdir(root), before);
      assert.equal(await readFile(join(root, ".gitignore"), "utf8"), ignoreBefore);
      assert.equal(await readFile(join(root, "README.md"), "utf8"), readmeBefore);
    });
  });
});

async function upgradeFixture(root: string) {
  execFileSync("git", ["init", "-q"], { cwd: root });
  await initProject(root);
  await syncAgentExports(root, { write: true });
  await pinnedFixture(root);
  await writeFile(join(root, "package.json"), JSON.stringify({
    packageManager: "pnpm@12.31.0", devDependencies: { "agentic-project-kit": apkPin },
  }));
  const main = "dist/cli/index.js";
  const bin = { apk: main, apkit: main, "agentic-project-kit": main };
  for (const [folder, version] of [["target", "0.6.13"], ["node_modules/agentic-project-kit", "0.5.1"]]) {
    await mkdir(join(root, folder, "dist/cli"), { recursive: true });
    await writeFile(join(root, folder, "package.json"), JSON.stringify({ name: "agentic-project-kit", version, main, bin }));
    await writeFile(join(root, folder, main), "throw new Error('inert fixture');\n");
  }
  return join(root, "target", main);
}

test("0613-0462 target distinguishes local readiness, missing archive proof, byte conflicts and unsupported metadata", async () => {
  await fixture(async root => {
    const cli = await upgradeFixture(root);
    const clean = await checkUpgrade(root, cli);
    assert.equal(clean.readiness, "local-checks-passed", JSON.stringify(clean.findings));
    assert.equal(clean.rollback.replay, "unverified");
    assert.equal(clean.supervised.target, "ineligible-without-reviewed-profile");
    assert.equal(clean.identity.launcher.status, "observed");
    await cp(join(root, "node_modules/agentic-project-kit/package.json"), join(root, "target/package.json"));
    await writeFile(cli, "throw new Error('other');\n");
    assert.ok((await checkUpgrade(root, cli)).findings.some(f => f.code === "same-version-conflict"));
    await writeFile(join(root, "pnpm-lock.yaml"), lockFixture().replace(`gitHosted: true, integrity: ${integrity}, `, "gitHosted: true, "));
    const unknown = await checkUpgrade(root, cli);
    assert.equal(unknown.identity.locked.status, "unknown");
    assert.equal(unknown.identity.locked.reason, "missing-integrity");
    assert.ok(unknown.findings.some(f => f.code === "missing-integrity"));
    assert.equal(unknown.rollback.metadata, "missing");
    await writeFile(join(root, "pnpm-lock.yaml"), lockFixture().replace("'9.0'", "'6.0'"));
    assert.equal((await checkUpgrade(root, cli)).identity.locked.reason, "unsupported-documents");
    await rm(join(root, "node_modules"), { recursive: true });
    assert.ok((await checkUpgrade(root, cli)).findings.some(f => f.code === "installation-absent"));
  });
});

test("0613-0462 exact UTF-16 limits retain terminal history and identify the blocked task and check", async () => {
  await fixture(async root => {
    const cli = await upgradeFixture(root);
    const file = join(root, ".tasks/0001-start.md");
    const original = await readFile(file, "utf8");
    for (const [state, units, invalid] of [
      ["todo", 240, false], ["todo", 241, true], ["blocked", 466, true], ["done", 466, false], ["canceled", 466, false],
    ] as const) {
      const text = original.replace("State: todo", "State: " + state)
        .replace("Owner: none", state === "done" ? "Owner: prior" : "Owner: none")
        .replace('echo "No verification yet"', "echo 🚀" + "x".repeat(units - 7));
      await writeFile(file, text);
      const result = await checkUpgrade(root, cli);
      const issue = result.findings.find(f => f.code === "verification-command-invalid");
      assert.equal(!!issue, invalid, JSON.stringify(result.findings));
      assert.equal(result.blockers, invalid ? 1 : 0);
      if (invalid) {
        assert.deepEqual([issue?.taskId, issue?.checkId, issue?.units], ["0001", "check-1", units]);
        assert.match(issue!.action, /tracked script.*operator-approved amendment/);
      }
      assert.equal(await readFile(file, "utf8"), text);
    }
  });
});

test("0613-0462 preserve custom instructions, inspect overrides, incompatible writers and prior reader limits", async () => {
  await fixture(async root => {
    const cli = await upgradeFixture(root);
    const old = await readFile(join(root, ".gitignore"), "utf8");
    await writeFile(join(root, ".gitignore"), old + "!.agentic/verify/apk-probe.log\n");
    await writeFile(join(root, "AGENTS.md"), "custom rules");
    await rm(join(root, "GEMINI.md"));
    await writeFile(join(root, ".git/apk-lifecycle-writer"), "future\n");
    const subject = {
      taskId: "0001", runId: "fixture", repository: "none", baselineId: "base", candidateId: "candidate", worktreeId: "fixture",
      excludedFiles: Array.from({ length: 129 }, (_, i) => "path-" + i),
    };
    const journal = JSON.stringify({ id: "fixture", taskId: "0001", runId: "fixture", agent: "fixture",
      time: "2026-01-01T00:00:00Z", type: "report", result: "pending", subject }) + "\n";
    await writeFile(join(root, ".agentic/evidence.jsonl"), journal);
    const result = await checkUpgrade(root, cli);
    assert.equal(result.rollback.priorReader, "unsupported", JSON.stringify(result.findings));
    for (const code of ["writer-incompatible", "prior-reader-unsupported", "ignore-incompatible", "export-stale", "export-missing"]) {
      assert.ok(result.findings.some(f => f.code === code), code);
    }
    assert.deepEqual(result.exports?.missing, ["GEMINI.md"]);
    assert.deepEqual(result.exports?.stale, ["AGENTS.md"]);
    assert.equal(await readFile(join(root, "AGENTS.md"), "utf8"), "custom rules");
    assert.equal(await readFile(join(root, ".agentic/evidence.jsonl"), "utf8"), journal);
  });
});

test("0613-0462 inspect the configured task mutation lock in the worktree, index and effective ignores", async () => {
  for (const taskDirectory of [".tasks", "tickets"]) {
    await fixture(async root => {
      const cli = await upgradeFixture(root);
      const config = join(root, ".agentic/config.json");
      const lock = taskDirectory + "/.apk.lock";
      if (taskDirectory !== ".tasks") {
        await cp(join(root, ".tasks"), join(root, taskDirectory), { recursive: true });
        await rm(join(root, ".tasks"), { recursive: true });
        await writeFile(config, JSON.stringify({ ...JSON.parse(await readFile(config, "utf8")), taskDirectory }));
        const ignore = join(root, ".gitignore");
        assert.ok((await checkUpgrade(root, cli)).findings.some(f => f.code === "ignore-incompatible" && f.path === lock));
        await writeFile(ignore, (await readFile(ignore, "utf8")).replace(".tasks/.apk.lock", lock));
      }
      assert.equal((await checkUpgrade(root, cli)).blockers, 0);
      await withTaskMutationLock(root, taskDirectory, "fixture", "0001", async () => {
        const result = await checkUpgrade(root, cli);
        assert.equal(result.readiness, "blocked");
        assert.ok(result.findings.some(f => f.code === "writer-lock" && f.path === lock));
      });
      await writeFile(join(root, lock), "fixture");
      execFileSync("git", ["add", "-f", "--", lock], { cwd: root });
      await rm(join(root, lock));
      const indexed = await checkUpgrade(root, cli);
      assert.ok(indexed.findings.some(f => f.code === "operational-index"));
      assert.ok(!indexed.findings.some(f => f.code === "writer-lock"));
    });
  }
});
