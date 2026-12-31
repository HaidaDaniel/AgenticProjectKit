import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { runQualification, scenarioSpecs } from "./qualify-consumers.mjs";

const script = fileURLToPath(new URL("./qualify-consumers.mjs", import.meta.url));
const root = fileURLToPath(new URL("../", import.meta.url));

function run(args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8", timeout: 120000 });
  if (result.error) throw result.error;
  return result;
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
