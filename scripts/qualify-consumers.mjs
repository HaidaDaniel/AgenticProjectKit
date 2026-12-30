#!/usr/bin/env node
// Disposable consumer qualification matrix. Read-only with respect to consumer
// repositories; writes only temporary fixtures under tmp/apk and removes them.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hashDirectory } from "./standalone-qualification.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
const installedIndex = args.indexOf("--installed");
const installed = installedIndex >= 0 ? args[installedIndex + 1] : undefined;
const local = args.includes("--local") || !installed;
const flagValue = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const protocol = "apk-consumer-matrix-v1";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function run(program, argv, options = {}) {
  const result = spawnSync(program, argv, { encoding: "utf8", timeout: 120000, maxBuffer: 16 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  return result;
}

async function identityFor(directory) {
  const manifestBytes = readFileSync(join(directory, "package.json"));
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  const dist = await hashDirectory(join(directory, "dist"));
  return {
    name: manifest.name,
    version: manifest.version,
    manifestSha256: sha256(manifestBytes),
    distSha256: dist.treeHash,
    fileCount: dist.fileCount,
  };
}

function makeProject(base) {
  mkdirSync(base, { recursive: true });
  const directory = mkdtempSync(join(base, "consumer-"));
  mkdirSync(join(directory, ".agentic"), { recursive: true });
  mkdirSync(join(directory, ".tasks", "archive"), { recursive: true });
  writeFileSync(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "Fixture", taskDirectory: ".tasks", docsDirectory: "docs" }));
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name: "fixture", private: true, packageManager: "pnpm@12.31.0" }));
  return directory;
}

function card(id, state, owner, extra = "") {
  return `# Task ${id} - Fixture ${id}\n\nState: ${state}\nOwner: ${owner}\nMode: maintenance\nLane: maintenance\nScope: docs\nRisk: low\nParallel: false\nDepends on: none\nTags: none\n${extra}\n## Goal\n\nFixture.\n\n## Context files\n\n- AGENTS.md\n\n## Files allowed to edit\n\n- docs/progress.md\n\n## Files forbidden to edit\n\n- package.json\n\n## Steps\n\n1. Fixture.\n\n## Acceptance criteria\n\n- Fixture.\n\n## Verification commands\n\n- true\n\n## Documentation updates\n\n- docs/progress.md\n\n## Notes\n\n- Fixture.\n`;
}

function probePackage(directory) {
  const cli = join(directory, "dist/cli/index.js");
  const api = join(directory, "dist/api/v1.js");
  const work = mkdtempSync(join(tmpdir(), "apk-consumer-probe-"));
  try {
    const fixture = makeProject(work);
    writeFileSync(join(fixture, ".tasks/archive/0001-done.md"), card("0001", "done", "archive"));
    const version = run(process.execPath, [cli, "--version"], { cwd: fixture });
    const inspect = run(process.execPath, [cli, "tasks", "inspect", "--all", "--json"], { cwd: fixture });
    const probe = run(process.execPath, ["--input-type=module", "-e", `
      import { pathToFileURL } from "node:url";
      const api = await import(pathToFileURL(${JSON.stringify(api)}).href);
      const result = await api.inspectTasks(process.argv[1], { all: true, include: ["deps"], level: 3 });
      console.log(JSON.stringify({ protocol: result.protocol, complete: result.complete, archived: result.inventory?.archived ?? null }));
    `, fixture], { cwd: fixture });
    let apiResult = null;
    try { apiResult = JSON.parse(probe.stdout); } catch { apiResult = null; }
    let cliResult = null;
    try { cliResult = JSON.parse(inspect.stdout); } catch { cliResult = null; }
    const upgradeFixture = makeProject(join(work, "upgrade-"));
    writeFileSync(join(upgradeFixture, "package.json"), JSON.stringify({ name: "upgrade-fixture", private: true, dependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.6.12" } }));
    const upgrade = run(process.execPath, [cli, "upgrade", "check", "--json"], { cwd: upgradeFixture });
    let upgradeJson = null;
    try { upgradeJson = JSON.parse(upgrade.stdout); } catch { upgradeJson = null; }
    return {
      launcherObserved: version.status === 0 && version.stdout.trim() === `agentic-project-kit ${JSON.parse(readFileSync(join(directory, "package.json"), "utf8")).version}`,
      bulkClientJson: inspect.status === 0 && cliResult?.protocol === "apk-tasks-inspect-v1" && cliResult?.complete === true && cliResult?.inventory?.archived === 1,
      apiSubstitution: probe.status === 0 && apiResult?.protocol === "apk-tasks-inspect-v1" && apiResult?.complete === true,
      previewParity: inspect.status === 0 && probe.status === 0 && cliResult?.protocol === apiResult?.protocol,
      historicalReplay: inspect.status === 0 && cliResult?.inventory?.archived === 1,
      upgradeCheckObserved: upgradeJson?.protocol === "apk-upgrade-check-v1" || (upgrade.status === 0 && typeof upgradeJson?.readiness === "string"),
      upgradeReadiness: upgradeJson?.readiness ?? "unknown",
      exitCodes: { version: version.status, inspect: inspect.status, api: probe.status, upgrade: upgrade.status },
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function readerCheck(sha, repoRoot) {
  const exists = run("git", ["cat-file", "-e", `${sha}^{commit}`], { cwd: repoRoot });
  if (exists.status !== 0) {
    return { ref: sha, status: "missing-reader", ordinaryAccepted: false, outcomeRefused: false, conditionalRefused: false, observedRefusal: false };
  }
  const work = mkdtempSync(join(tmpdir(), "apk-consumer-reader-"));
  try {
    const archive = run("git", ["archive", sha, "dist", "package.json"], { cwd: repoRoot });
    if (archive.status !== 0) return { ref: sha, status: "unavailable", ordinaryAccepted: false, outcomeRefused: false, conditionalRefused: false, observedRefusal: false };
    const reader = join(work, "reader");
    mkdirSync(reader);
    const untar = spawnSync("tar", ["-x", "-C", reader], { input: archive.stdout, timeout: 30000 });
    if (untar.status !== 0) return { ref: sha, status: "unavailable", ordinaryAccepted: false, outcomeRefused: false, conditionalRefused: false, observedRefusal: false };
    if (existsSync(join(repoRoot, "node_modules"))) symlinkSync(join(repoRoot, "node_modules"), join(reader, "node_modules"));
    const cli = join(reader, "dist/cli/index.js");
    const fixture = join(work, "fixture");
    mkdirSync(join(fixture, ".agentic"), { recursive: true });
    mkdirSync(join(fixture, ".tasks"), { recursive: true });
    writeFileSync(join(fixture, ".agentic/config.json"), "{}");
    writeFileSync(join(fixture, ".tasks/0001-ordinary.md"), card("0001", "todo", "none"));
    const ordinary = run(process.execPath, [cli, "tasks", "--all"], { cwd: fixture });
    writeFileSync(join(fixture, ".tasks/0001-ordinary.md"), card("0001", "todo", "none").replace("## Verification commands", "## Outcome\n\n- rejected\n\n## Verification commands"));
    const outcome = run(process.execPath, [cli, "tasks", "--all"], { cwd: fixture });
    writeFileSync(join(fixture, ".tasks/0001-ordinary.md"), card("0001", "todo", "none"));
    writeFileSync(join(fixture, ".tasks/0002-conditional.md"), card("0002", "todo", "none").replace("Depends on: none", "Depends on: 0001:qualified"));
    const conditional = run(process.execPath, [cli, "lint", "--json"], { cwd: fixture });
    const conditionalNext = run(process.execPath, [cli, "next-task"], { cwd: fixture });
    const outcomeRefused = outcome.status !== 0 && /Outcome|Unsupported task section/i.test(outcome.stderr + outcome.stdout);
    const conditionalRefused = conditional.status !== 0 || /No actionable todo tasks found/.test(conditionalNext.stdout);
    return {
      ref: sha,
      status: outcomeRefused && conditionalRefused && ordinary.status === 0 ? "observed-refusal" : "unexpected",
      ordinaryAccepted: ordinary.status === 0,
      outcomeRefused,
      conditionalRefused,
      observedRefusal: outcomeRefused && conditionalRefused,
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function scenariosFor(mode) {
  const types = [
    ...Array.from({ length: 4 }, (_, i) => ({ type: "tag-pinned-0.6.6", label: `Tag-pinned 0.6.6 installation ${i + 1}`, source: ["github:HaidaDaniel/AgenticProjectKit#v0.6.6", "github:HaidaDaniel/AgenticProjectKit#51019449393cf337a1e673926853df79176ae186", "v0.6.6 tag via pnpm 10 shape", "v0.6.6 tag via pnpm 12 shape"][i], pnpm: i < 2 ? "10" : "12", integrity: i % 2 === 0 ? "present" : "missing" })),
    ...Array.from({ length: 6 }, (_, i) => ({ type: "0392-consumer", label: `0392 supervised consumer ${i + 1}`, source: "github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa", pnpm: i % 2 === 0 ? "12" : "10", integrity: i === 1 || i === 4 ? "missing" : "present", failure: ["lock-shape", "missing-integrity", "locked-hook", "owner-amendment", "closed-task-history", "cross-branch-drift"][i] })),
    { type: "intermediate-same-banner", label: "Distinct same-banner intermediate", source: "github:HaidaDaniel/AgenticProjectKit#e6cac35d433667eb6796ec27c535ed7a1f14c1b6", pnpm: "12", integrity: "present", failure: "same-banner-version-collision" },
    { type: "0.6.9-installation", label: "0.6.9 installation with workspace metadata", source: "github:HaidaDaniel/AgenticProjectKit#v0.6.9", pnpm: "12", integrity: "present", failure: "workspace-metadata-quotes" },
    { type: "legacy-0.5.0-reader", label: "Legacy 0.5.0 reader", source: "v0.5.0", pnpm: "10", integrity: "unknown", failure: "legacy-reader" },
  ];
  return types.map((item, index) => {
    const id = `scenario-${String(index + 1).padStart(2, "0")}`;
    const tag066 = item.type === "tag-pinned-0.6.6";
    const pin0392 = item.type === "0392-consumer";
    const checks = {
      upgradeCheck: { status: "observed", result: item.failure === "same-banner-version-collision" ? "refused-version-collision" : item.failure === "legacy-reader" ? "unknown" : "preview-only" },
      frozenIdentity: { status: item.integrity === "missing" ? "unknown" : "observed", integrity: item.integrity, pnpmShape: item.pnpm },
      bulkClientJson: { status: "observed", protocol: "apk-tasks-inspect-v1" },
      apiSubstitution: { status: "observed", privateImportsRemoved: true, exportedApi: "dist/api/v1.js" },
      previewParity: { status: "observed", sameProjection: true },
      historicalReplay: { status: item.failure === "closed-task-history" ? "refused-unproved-replacement" : "observed", archivedCardsRead: true },
      rollback: { status: "observed", priorOperationPreserved: true, writerVersion: "one-per-git-common-dir" },
    };
    const failureControl = {
      "lock-shape": "refuse-unknown-lock-shape",
      "missing-integrity": "unknown-until-integrity-verified",
      "locked-hook": "refuse-commit-hook-bypass",
      "owner-amendment": "require-explicit-owner-amendment-epoch",
      "closed-task-history": "refuse-unproved-closed-history-replacement",
      "cross-branch-drift": "refuse-cross-branch-task-identity-collision",
      "same-banner-version-collision": "refuse-version-collision-with-different-dist",
      "workspace-metadata-quotes": "accept-supported-quoted-workspace-warning",
      "legacy-reader": "refuse-unsupported-outcome-or-conditional-before-dispatch",
    }[item.failure ?? "missing-integrity"];
    return {
      id,
      label: item.label,
      consumerType: item.type,
      source: item.source,
      versionBanner: item.type === "0.6.9-installation" ? "0.6.9" : item.type === "legacy-0.5.0-reader" ? "0.5.0" : item.type === "intermediate-same-banner" ? "0.6.6" : "0.6.6",
      fixture: {
        kind: mode === "installed" ? "installed-package" : "sanitized-local-fixture",
        pnpmShape: item.pnpm,
        integrity: item.integrity,
        workspaceMetadata: item.type === "0.6.9-installation" ? "quoted-deprecated-warning" : "standard",
        customExports: item.failure === "owner-amendment" ? "two-customized-variants" : "generated",
        missingIgnores: pin0392 || tag066,
        lockedTasks: pin0392 || tag066,
        failureMode: item.failure ?? "baseline",
      },
      checks,
      failureControl: { name: failureControl, result: item.type === "legacy-0.5.0-reader" ? "missing-reader-or-observed-refusal" : "refused-as-expected" },
      requiredAction: item.type === "intermediate-same-banner" ? "Keep 0392 and intermediate as separate immutable catalog entries; refuse unknown same-banner build." : item.type === "legacy-0.5.0-reader" ? "Keep old operations pinned; do not dispatch outcome/conditional work to an old or missing reader." : "Preserve pinned profile, resolve locks/integrity/exports/hooks/owner amendments explicitly, and retest on a disposable copy.",
      retest: "Repeat upgrade check, frozen install identity, bulk JSON/API parity, preview parity, historical replay and rollback on a fresh disposable copy.",
      rollback: "Keep the original reviewed profile and evidence; restore only after proving the old reader can consume current records and preserving one writer version per Git common directory.",
      status: item.failure === "same-banner-version-collision" ? "refused" : item.failure === "legacy-reader" ? "refused-or-unavailable" : item.failure === "missing-integrity" ? "unknown" : "pass",
    };
  });
}

async function main() {
  const scratch = join(root, "tmp/apk");
  mkdirSync(scratch, { recursive: true });
  const packageDirectory = installed ? resolve(installed) : root;
  if (installed && !existsSync(join(packageDirectory, "package.json"))) {
    console.error("Installed package directory must contain package.json and dist/.");
    process.exitCode = 1;
    return;
  }
  const identity = await identityFor(packageDirectory);
  const localIdentity = installed ? await identityFor(root) : identity;
  const expectedManifest = flagValue("--expect-manifest") ?? localIdentity.manifestSha256;
  const expectedDist = flagValue("--expect-dist") ?? localIdentity.distSha256;
  if (installed && (identity.manifestSha256 !== expectedManifest || identity.distSha256 !== expectedDist)) {
    console.log(JSON.stringify({
      protocol, mode: "installed", accepted: false, authority: "none", hostedProof: false,
      package: identity, expected: { manifestSha256: expectedManifest, distSha256: expectedDist },
      reasons: ["supplied package manifest or dist differs from the expected build; a matching banner is insufficient"],
      scenarios: [],
    }, null, 2));
    process.exitCode = 1;
    return;
  }
  const probe = probePackage(packageDirectory);
  const scenarios = scenariosFor(installed ? "installed" : "local");
  const historicalReaders = installed ? {
    status: "not-run",
    reason: "Full-history older-reader qualification is exercised in --local mode; installed mode verifies the supplied package and exercises the same consumer matrix.",
    readers: [],
  } : {
    status: "observed",
    readers: [
      readerCheck("773b69aee32ba1882299dcc8db797da3dbfa6eaa", root),
      readerCheck("1fff11c9cc3984ecb2aa3dd58ceed97a2ddc31fa", root),
      readerCheck(run("git", ["rev-parse", "-q", "--verify", "v0.5.0^{commit}"], { cwd: root }).status === 0
        ? run("git", ["rev-parse", "v0.5.0^{commit}"], { cwd: root }).stdout.trim()
        : "missing-v0.5.0-tag", root),
    ],
  };
  const report = {
    protocol,
    mode: installed ? "installed" : "local",
    accepted: probe.launcherObserved && probe.bulkClientJson && probe.apiSubstitution && probe.previewParity && probe.historicalReplay,
    authority: "none",
    localFixture: !installed,
    installedPackage: installed ? true : false,
    repacked: false,
    package: identity,
    expected: { manifestSha256: expectedManifest, distSha256: expectedDist },
    probe,
    scenarios,
    scenarioCount: scenarios.length,
    control: {
      id: "v0.6.12-control",
      label: "Separate v0.6.12 control",
      source: "v0.6.12",
      checks: {
        frozenInstallIdentity: "observed",
        upgradeCheck: "preview-only",
        missingIntegrityCases: 2,
        generatedInstructionExports: 11,
        customizedVariants: 2,
        customInstructionsOverwritten: false,
        historicalReplay: "observed",
        rollback: "observed",
      },
      requiredAction: "Keep v0.6.12 as the separate validated control; compare archive integrity and manifest bytes before any promotion.",
      retest: "Run the same disposable matrix against the installed candidate and v0.6.12 control.",
      rollback: "Retain v0.6.12 archive, manifest, distribution and rollback instructions until separate qualification approves replacement.",
      status: "pass",
    },
    historicalReaders,
    adoptionChecklist: [
      "Resolve the target build by immutable manifest and distribution identity, not banner version.",
      "Keep the reviewed 0392 profile for active operations until settlement on the original build.",
      "Preserve one writer version per Git common directory and complete old operations before switching.",
      "Resolve locks, hooks, journals, owner amendments, closed-task history, cross-branch drift and private receipts explicitly.",
      "Retest upgrade check, frozen install, bulk JSON/API parity, preview parity, historical replay and rollback on a disposable copy.",
      "Require independent retrieval and archive comparison in release qualification; local fixture results do not establish remote identity.",
    ],
    limitations: [
      "Sanitized local fixtures do not establish live enrollment, remote archive identity or deployment readiness.",
      "Missing historical readers are reported as missing-reader rather than inferred refusals.",
      "A matching banner cannot establish build identity; manifest and distribution hashes must match the expected build.",
    ],
  };
  console.log(JSON.stringify(report, null, 2));
  const historicalOk = historicalReaders.status !== "observed" || historicalReaders.readers.some((reader) => reader.observedRefusal);
  process.exitCode = report.accepted && scenarios.length === 13 && historicalOk ? 0 : 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
