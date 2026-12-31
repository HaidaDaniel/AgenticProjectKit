import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { runQualification, scenarioSpecs } from "./qualify-consumers.mjs";

const script = fileURLToPath(new URL("./qualify-consumers.mjs", import.meta.url));
const root = fileURLToPath(new URL("../", import.meta.url));
const SRI = `sha512-${Buffer.alloc(64, 1).toString("base64")}`;

function run(args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8", timeout: 120000 });
  if (result.error) throw result.error;
  return result;
}

function git(cwd, ...args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, `git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout.trim();
}

function addLockIntegrity(directory) {
  const path = join(directory, "pnpm-lock.yaml");
  const lock = readFileSync(path, "utf8");
  const updated = lock.replace(/resolution: \{(gitHosted: true, )?tarball: ([^}]+)\}/, (_match, gitHosted, tarball) =>
    `resolution: {${gitHosted ? "gitHosted: true, " : ""}integrity: ${SRI}, tarball: ${tarball}}`);
  assert.notEqual(updated, lock, "fixture lock should lack integrity before removal");
  writeFileSync(path, updated);
}

function rewriteLockAsAcceptedPnpm12(directory) {
  const path = join(directory, "pnpm-lock.yaml");
  const lock = readFileSync(path, "utf8");
  const specifier = /specifier: '([^']+)'/.exec(lock)?.[1];
  const locator = /^        version: '([^']+)'/m.exec(lock)?.[1];
  const version = /^    version: ([^\n]+)$/m.exec(lock)?.[1] ?? "0.6.6";
  assert.ok(specifier && locator, "legacy lock should carry a specifier and locator");
  const preface = [
    "lockfileVersion: '9.0'", "", "importers:", "", "  .:", "    configDependencies: {}",
    "    packageManagerDependencies:", "      pnpm:", "        specifier: 12.31.0", "        version: 12.31.0", "",
    "packages:", "", "  pnpm@12.31.0:", `    resolution: {integrity: ${SRI}}`, "",
    "snapshots:", "", "  pnpm@12.31.0: {}", "", "---", "",
  ].join("\n");
  const project = [
    "lockfileVersion: '9.0'", "", "importers:", "", "  .:", "    devDependencies:",
    "      agentic-project-kit:", `        specifier: '${specifier}'`, `        version: '${locator}'`, "",
    "packages:", `  'agentic-project-kit@${locator}':`,
    `    resolution: {gitHosted: true, integrity: ${SRI}, tarball: ${locator}}`,
    `    version: ${version}`, "    hasBin: true", "",
    "snapshots:", "", `  'agentic-project-kit@${locator}': {}`, "",
  ].join("\n");
  writeFileSync(path, preface + project);
}

function removeQuotedWorkspaceMetadata(directory) {
  const path = join(directory, "pnpm-lock.yaml");
  const lock = readFileSync(path, "utf8");
  const updated = lock.replace(/^  old-dep@1\.0\.0:\n(?:    [^\n]+\n)+/m, "");
  assert.notEqual(updated, lock, "fixture lock should carry quoted workspace metadata");
  writeFileSync(path, updated);
}

function removeDefiningCondition(fixtureRecord) {
  const { dir, spec } = fixtureRecord;
  switch (spec.failureMode) {
    case "missing-ignores":
      writeFileSync(join(dir, ".gitignore"), readFileSync(join(root, ".gitignore"), "utf8"));
      return;
    case "missing-integrity":
      addLockIntegrity(dir);
      return;
    case "custom-exports":
      for (const file of ["AGENTS.md", "CLAUDE.md"]) {
        const path = join(dir, file);
        if (!existsSync(path)) continue;
        writeFileSync(path, readFileSync(path, "utf8").split("\n").filter((line) => !line.includes("CUSTOM_LOCAL_RULE_")).join("\n"));
      }
      return;
    case "lock-shape":
      rewriteLockAsAcceptedPnpm12(dir);
      return;
    case "locked-hook":
      rmSync(join(dir, ".husky"), { recursive: true, force: true });
      return;
    case "owner-amendment": {
      const path = join(dir, ".tasks/0001-active.md");
      writeFileSync(path, readFileSync(path, "utf8").replace("State: doing", "State: todo").replace("Owner: fixture-owner", "Owner: none"));
      return;
    }
    case "closed-task-history": {
      const path = join(dir, ".agentic/evidence.jsonl");
      const rows = readFileSync(path, "utf8").trim().split("\n").map((line) => {
        const row = JSON.parse(line);
        if (row.subject) row.subject.excludedFiles = [];
        return JSON.stringify(row);
      });
      writeFileSync(path, `${rows.join("\n")}\n`);
      return;
    }
    case "cross-branch-drift":
      git(dir, "branch", "-f", "drift", fixtureRecord.mainSha);
      fixtureRecord.driftSha = fixtureRecord.mainSha;
      return;
    case "same-banner-version-collision": {
      const path = join(dir, "catalog/0392/package.json");
      const manifest = JSON.parse(readFileSync(path, "utf8"));
      manifest.version = "0.6.7";
      writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
      return;
    }
    case "workspace-metadata-quotes":
      removeQuotedWorkspaceMetadata(dir);
      return;
    case "legacy-reader": {
      const active = join(dir, ".tasks/0001-active.md");
      writeFileSync(active, readFileSync(active, "utf8").replace(/## Outcome\n\n- rejected\n\n/, ""));
      const conditional = join(dir, ".tasks/0003-conditional.md");
      if (existsSync(conditional)) {
        writeFileSync(conditional, readFileSync(conditional, "utf8").replace("Depends on: 0001:qualified", "Depends on: none"));
      }
      return;
    }
    default:
      throw new Error(`No condition removal for ${spec.failureMode}`);
  }
}

function removeLegacyReaderCondition(stage, { directory }) {
  if (stage === "outcome") {
    const path = join(directory, ".tasks/0001-ordinary.md");
    writeFileSync(path, readFileSync(path, "utf8").replace(/## Outcome\n\n- rejected\n\n/, ""));
  } else if (stage === "conditional") {
    rmSync(join(directory, ".tasks/0002-conditional.md"), { force: true });
  }
}

test("0613-0478 local consumer matrix records 13 scenarios and a separate v0.6.12 control", () => {
  const result = run(["--local"]);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.protocol, "apk-consumer-matrix-v1");
  assert.equal(report.mode, "local");
  assert.equal(report.accepted, true);
  assert.equal(report.authority, "none");
  assert.equal(report.localFixture, true);
  assert.equal(report.installedPackage, false);
  assert.equal(report.scenarioCount, 13);
  assert.equal(report.scenarios.length, 13);
  const counts = {};
  for (const scenario of report.scenarios) counts[scenario.consumerType] = (counts[scenario.consumerType] ?? 0) + 1;
  assert.deepEqual(counts, {
    "tag-pinned-0.6.6": 4,
    "0392-consumer": 6,
    "intermediate-same-banner": 1,
    "0.6.9-installation": 1,
    "legacy-0.5.0-reader": 1,
  });
  for (const scenario of report.scenarios) {
    assert.match(scenario.id, /^scenario-\d{2}$/);
    assert.ok(scenario.label && scenario.consumerType && scenario.fixture);
    assert.ok(scenario.checks.upgradeCheck && scenario.checks.frozenIdentity && scenario.checks.bulkClientJson);
    assert.ok(scenario.checks.apiSubstitution && scenario.checks.previewParity && scenario.checks.historicalReplay && scenario.checks.rollback);
    assert.ok(scenario.failureControl.name && scenario.failureControl.result);
    assert.ok(scenario.requiredAction && scenario.retest && scenario.rollback);
    assert.ok(["pass", "refused", "unknown", "refused-or-unavailable"].includes(scenario.status));
  }
  assert.equal(report.control.id, "v0.6.12-control");
  assert.equal(report.control.checks.missingIntegrityCases, 2);
  assert.equal(report.control.checks.generatedInstructionExports, 11);
  assert.equal(report.control.checks.customizedVariants, 2);
  assert.equal(report.control.checks.customInstructionsOverwritten, false);
  assert.ok(report.scenarios.every((scenario) => scenario.checks.rollback.status === "observed" && scenario.checks.rollback.priorReader.ref === "v0.6.12"));
  const scenario11 = report.scenarios.find((scenario) => scenario.id === "scenario-11");
  assert.equal(scenario11.checks.upgradeCheck.result, scenario11.checks.upgradeCheck.readiness);
  assert.equal(scenario11.checks.versionCollision.sameVersion, true);
  assert.equal(scenario11.checks.versionCollision.refused, true);
  assert.equal(scenario11.checks.versionCollision.exitCode, 1);
  const scenario01 = report.scenarios.find((scenario) => scenario.id === "scenario-01");
  assert.equal(scenario01.fixture.lockedTasks, false);
  assert.equal(scenario01.failureControl.name, "refuse-incomplete-ignore-rules");
  assert.equal(scenario01.failureControl.result, "incomplete-ignore-observed");
  assert.equal(report.probe.launcherObserved, true);
  assert.equal(report.probe.bulkClientJson, true);
  assert.equal(report.probe.apiSubstitution, true);
  assert.equal(report.probe.previewParity, true);
  assert.equal(report.probe.historicalReplay, true);
  const readers = report.historicalReaders.readers;
  assert.ok(readers.some((reader) => reader.ref === "773b69aee32ba1882299dcc8db797da3dbfa6eaa" && reader.status === "observed-refusal"));
  assert.ok(readers.some((reader) => reader.ref === "1fff11c9cc3984ecb2aa3dd58ceed97a2ddc31fa" && reader.status === "observed-refusal"));
  assert.ok(readers.every((reader) => reader.ordinaryAccepted === true && reader.outcomeRefused === true && reader.conditionalRefused === true));
  assert.ok(Array.isArray(report.adoptionChecklist) && report.adoptionChecklist.length >= 6);
  assert.doesNotMatch(result.stdout, new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("0613-0478 installed mode verifies the supplied package without repacking or local fallback and rejects same-banner drift", () => {
  const work = mkdtempSync(join(tmpdir(), "apk-installed-matrix-"));
  try {
    const good = join(work, "good");
    cpSync(join(root, "dist"), join(good, "dist"), { recursive: true });
    cpSync(join(root, "package.json"), join(good, "package.json"));
    symlinkSync(join(root, "node_modules"), join(good, "node_modules"));
    const accepted = run(["--installed", good]);
    assert.equal(accepted.status, 0, accepted.stderr + accepted.stdout);
    const report = JSON.parse(accepted.stdout);
    assert.equal(report.mode, "installed");
    assert.equal(report.accepted, true);
    assert.equal(report.installedPackage, true);
    assert.equal(report.localFixture, false);
    assert.equal(report.repacked, false);
    assert.equal(report.scenarioCount, 13);
    assert.equal(report.probe.launcherObserved, true);
    assert.equal(report.probe.apiSubstitution, true);
    assert.equal(report.historicalReaders.status, "not-run");
    assert.ok(report.scenarios.every((scenario) => scenario.fixture.kind === "installed-package"));
    assert.ok(report.scenarios.every((scenario) => scenario.checks.rollback.status === "not-run"
      && scenario.checks.rollback.priorReader.status === "not-run"
      && /Installed mode cannot run the pinned prior package/.test(scenario.checks.rollback.priorReader.reason)));

    const bad = join(work, "bad");
    cpSync(good, bad, { recursive: true });
    const changedFile = join(bad, "dist/core/tasks/outcomes.js");
    writeFileSync(changedFile, `${readFileSync(changedFile, "utf8")}\n// different build, same banner\n`);
    const rejected = run(["--installed", bad]);
    assert.equal(rejected.status, 1);
    const rejectedReport = JSON.parse(rejected.stdout);
    assert.equal(rejectedReport.accepted, false);
    assert.equal(rejectedReport.mode, "installed");
    assert.equal(rejectedReport.package.version, report.package.version);
    assert.notEqual(rejectedReport.package.distSha256, report.package.distSha256);
    assert.ok(rejectedReport.reasons.some((reason) => /matching banner is insufficient|differs from the expected build/.test(reason)));
    assert.equal(rejectedReport.scenarios.length, 0);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("0613-0490 local matrix executes fixtures and rejects one deliberately broken scenario fixture", () => {
  const broken = run(["--local", "--break-fixture", "scenario-01"]);
  assert.equal(broken.status, 1, broken.stderr + broken.stdout);
  const report = JSON.parse(broken.stdout);
  assert.equal(report.protocol, "apk-consumer-matrix-v1");
  assert.equal(report.accepted, false);
  assert.equal(report.scenarioCount, 13);
  const scenario = report.scenarios.find((entry) => entry.id === "scenario-01");
  assert.equal(scenario.status, "failed");
  assert.equal(scenario.required, true);
  assert.equal(scenario.failureControl.result, "not-observed");
  assert.equal(scenario.checks.bulkClientJson.complete, false);
  assert.equal(report.scenarios.filter((entry) => entry.id !== "scenario-01").every((entry) => entry.status !== "failed"), true);
  assert.equal(report.control.checks.missingIntegrityCases, 2);
  assert.equal(report.control.checks.generatedInstructionExports, 11);
  assert.equal(report.control.checks.customizedVariants, 2);
  assert.equal(report.control.checks.customInstructionsOverwritten, false);
  assert.equal(report.control.checks.rollback, "observed");
  assert.equal(report.control.checks.upgradeCheck.status, "observed");
  assert.equal(typeof report.control.checks.upgradeCheck.exitCode, "number");
  const readers = report.historicalReaders.readers;
  assert.ok(readers.every((reader) => reader.ordinaryLintAccepted === true && reader.conditionalEvidence === "0001:qualified"));
});


test("consumer qualification fixtures preserve defining failure observations for each scenario", async () => {
  for (const spec of scenarioSpecs()) {
    const valid = await runQualification({ argv: ["--local"], onlyScenario: spec.id });
    const broken = await runQualification({ argv: ["--local"], onlyScenario: spec.id, breakFixture: spec.id });
    const normal = valid.scenarios[0];
    const damaged = broken.scenarios[0];
    assert.notEqual(normal.status, "failed", `${spec.id} valid fixture`);
    assert.equal(damaged.status, "failed", `${spec.id} broken fixture`);
    assert.notEqual(damaged.failureControl.result, normal.failureControl.result, `${spec.id} failure observation changes`);
    assert.equal(valid.accepted, true, `${spec.id} valid acceptance`);
    assert.equal(broken.accepted, false, `${spec.id} broken acceptance`);
  }
});

test("installed mode keeps scenario-13 checks required when breaking the fixture", async () => {
  const work = mkdtempSync(join(tmpdir(), "apk-installed-break-"));
  try {
    const good = join(work, "good");
    cpSync(join(root, "dist"), join(good, "dist"), { recursive: true });
    cpSync(join(root, "package.json"), join(good, "package.json"));
    symlinkSync(join(root, "node_modules"), join(good, "node_modules"));
    const validReport = await runQualification({ argv: ["--installed", good], installed: good, onlyScenario: "scenario-13" });
    assert.equal(validReport.accepted, true);
    assert.equal(validReport.scenarios[0].required, true);
    assert.equal(validReport.scenarios[0].failureControl.result, "not-run");
    const brokenReport = await runQualification({ argv: ["--installed", good], installed: good, onlyScenario: "scenario-13", breakFixture: "scenario-13" });
    assert.equal(brokenReport.accepted, false);
    assert.equal(brokenReport.scenarios[0].required, true);
    assert.equal(brokenReport.scenarios[0].status, "failed");
    assert.equal(brokenReport.scenarios[0].failureControl.result, "not-observed");
    const cliPartial = run(["--installed", good, "--only-scenario", "scenario-13"]);
    assert.notEqual(cliPartial.status, 0, "partial selection must not be accepted through the CLI");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});


test("0613-0497 consumer matrix reports real package verdicts, real same-version refusal and prior-reader rollback", { timeout: 120_000 }, async () => {
  const scenario11 = await runQualification({ argv: ["--local"], onlyScenario: "scenario-11" });
  assert.equal(scenario11.accepted, true);
  const collision = scenario11.scenarios[0];
  assert.equal(collision.checks.upgradeCheck.result, "local-checks-passed");
  assert.equal(collision.checks.upgradeCheck.result, collision.checks.upgradeCheck.readiness);
  assert.equal(collision.checks.versionCollision.status, "observed");
  assert.equal(collision.checks.versionCollision.sameVersion, true);
  assert.equal(collision.checks.versionCollision.manifestEqual, true);
  assert.equal(collision.checks.versionCollision.differentDist, true);
  assert.equal(collision.checks.versionCollision.exitCode, 1);
  assert.equal(collision.checks.versionCollision.accepted, false);
  assert.equal(collision.checks.versionCollision.refused, true);
  assert.ok(collision.checks.versionCollision.reasons.some((reason) => /differs from the expected build|matching banner is insufficient/.test(reason)));
  assert.equal(collision.checks.rollback.status, "observed");
  assert.equal(collision.checks.rollback.priorReader.ref, "v0.6.12");
  assert.equal(collision.checks.rollback.priorReader.exitCode, 0);
  assert.equal(collision.checks.rollback.priorReader.targetTaskReadable, true);
  assert.equal(collision.checks.rollback.gap, null);

  const scenario01 = await runQualification({ argv: ["--local"], onlyScenario: "scenario-01" });
  const ignoreOnly = scenario01.scenarios[0];
  assert.equal(ignoreOnly.fixture.lockedTasks, false);
  assert.equal(ignoreOnly.failureControl.name, "refuse-incomplete-ignore-rules");
  assert.equal(ignoreOnly.failureControl.result, "incomplete-ignore-observed");
  assert.equal(ignoreOnly.checks.upgradeCheck.findings.includes("writer-lock"), false);
  assert.equal(ignoreOnly.checks.upgradeCheck.findings.includes("ignore-incompatible"), true);

  const scenario13 = await runQualification({ argv: ["--local"], onlyScenario: "scenario-13" });
  const legacy = scenario13.scenarios[0];
  assert.equal(legacy.checks.rollback.status, "observed");
  assert.equal(legacy.checks.rollback.priorReader.exitCode, 1);
  assert.equal(legacy.checks.rollback.priorReader.targetTaskReadable, false);
  assert.ok(legacy.checks.rollback.gap.includes("Unsupported task section heading"));
});

test("0613-0497 removing each scenario's defining condition fails that scenario and rejects the report", { timeout: 300_000 }, async () => {
  const touched = new Set();
  const report = await runQualification({
    argv: ["--local"],
    mutateFixture: async (fixture) => {
      touched.add(fixture.spec.failureMode);
      removeDefiningCondition(fixture);
    },
    mutateReaderFixture: removeLegacyReaderCondition,
  });
  assert.equal(report.accepted, false);
  assert.equal(report.scenarios.length, 13);
  assert.deepEqual(touched, new Set(scenarioSpecs().map((spec) => spec.failureMode)));
  const expectedNormalResults = {
    "missing-ignores": "incomplete-ignore-observed",
    "missing-integrity": "unknown-until-integrity-verified",
    "custom-exports": "customized-bytes-observed",
    "lock-shape": "refused-unknown-lock-shape",
    "locked-hook": "hook-refusal-observed",
    "owner-amendment": "owner-amendment-required",
    "closed-task-history": "closed-history-refused",
    "cross-branch-drift": "identity-collision-observed",
    "same-banner-version-collision": "version-collision-refused",
    "workspace-metadata-quotes": "workspace-metadata-lock-accepted",
    "legacy-reader": "observed-refusal",
  };
  for (const scenario of report.scenarios) {
    assert.equal(scenario.status, "failed", `${scenario.id}: ${scenario.failureControl.result}`);
    assert.notEqual(scenario.failureControl.result, expectedNormalResults[scenario.fixture.failureMode], scenario.id);
  }
});
