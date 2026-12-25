import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { removeStaleWorkspaces, workspacePrefix } from "./test-workspaces.mjs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

test("stale cleanup needs both an old workspace and a missing owner", async (t) => {
  const cache = await mkdtemp(resolve(tmpdir(), "apk-cache-"));
  t.after(() => rm(cache, { recursive: true, force: true }));
  const old = workspacePrefix + "abcdef";
  const fresh = workspacePrefix + "123456";
  const legacy = "apk-source-tests-abcdef";
  for (const name of [old, fresh, legacy]) {
    await mkdir(resolve(cache, name));
    if (name !== fresh) await utimes(resolve(cache, name), 1, 1);
  }
  await removeStaleWorkspaces(cache);
  await removeStaleWorkspaces(cache, () => { throw Object.assign(new Error(), { code: "EPERM" }); });
  assert.equal((await readdir(cache)).length, 3);
  await removeStaleWorkspaces(cache, () => { throw Object.assign(new Error(), { code: "ESRCH" }); });
  assert.deepEqual((await readdir(cache)).sort(), [fresh, legacy].sort());
});

// Every tracked source test that is intentionally kept out of the canonical
// runner must be listed here with a reason. The list is empty today: any new
// src/**/*.test.ts is expected to run in the canonical release gate.
const EXPLICIT_EXCLUSIONS = new Map();

export function trackedSourceTests(cwd = root) {
  const tracked = execFileSync("git", ["ls-files", "--", "src"], {
    cwd,
    encoding: "utf8",
  })
    .split("\n")
    .filter((path) => /^src\/.*\.test\.ts$/.test(path));
  return tracked.sort();
}

export function selectedSourceTests(script) {
  return [...script.matchAll(/\bsrc\/[A-Za-z0-9._/-]+\.test\.ts\b/g)].map((match) => match[0]);
}

export function unselectedSourceTests(tracked, script, exclusions = EXPLICIT_EXCLUSIONS) {
  const selected = new Set(selectedSourceTests(script));
  return tracked.filter((path) => !selected.has(path) && !exclusions.has(path));
}

test("every tracked source test is executed by the canonical source runner", async () => {
  const { scripts } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const tracked = trackedSourceTests();
  const script = scripts["test:source"];
  assert.ok(script, "package.json must define test:source");

  const selected = selectedSourceTests(script);
  const duplicate = selected.find((path, index) => selected.indexOf(path) !== index);
  assert.equal(duplicate, undefined, `test:source selects ${duplicate} more than once`);
  for (const path of selected) {
    assert.ok(tracked.includes(path), `test:source selects an untracked or missing test: ${path}`);
  }
  assert.deepEqual(
    unselectedSourceTests(tracked, script),
    [],
    "every tracked src/**/*.test.ts must run in the canonical gate or be explicitly excluded with a reason",
  );
  for (const [path, reason] of EXPLICIT_EXCLUSIONS) {
    assert.ok(tracked.includes(path), `explicit exclusion ${path} must still be a tracked test`);
    assert.ok(reason && reason.trim().length > 0, `explicit exclusion ${path} needs a reason`);
  }
});

test("release-gate safety suites cannot silently disappear", async () => {
  const { scripts } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  for (const path of [
    "src/core/config/mutation-boundary.test.ts",
    "src/core/security/verdict-oracle.test.ts",
    "src/core/audit/lint.test.ts",
    "src/core/perf/index.test.ts",
    "src/core/templates/renderer.test.ts",
    "src/core/sync/sync.test.ts",
  ]) {
    assert.ok(
      selectedSourceTests(scripts["test:source"]).includes(path),
      `${path} must execute in test:source`,
    );
  }
});

test("the discovery guard detects a newly added but unselected suite", () => {
  const tracked = ["src/core/existing.test.ts", "src/core/new.test.ts"];
  const script = "node scripts/test-source.mjs src/core/existing.test.ts";
  assert.deepEqual(unselectedSourceTests(tracked, script), ["src/core/new.test.ts"]);
  assert.deepEqual(
    unselectedSourceTests(tracked, script, new Map([["src/core/new.test.ts", "documented reason"]])),
    [],
  );
});

test("test:docs runs the discovery guard itself", async () => {
  const { scripts } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(scripts["test:docs"], /check-test-discovery\.test\.mjs/);
});
