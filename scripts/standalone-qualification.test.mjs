import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  QUALIFICATION_PROTOCOL,
  REQUIRED_ROWS,
  compareDistTrees,
  expectedVersionFromTag,
  packLocalPackage,
  parseQualificationArgs,
  redactText,
  runCommand,
  validateEvidenceReport,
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
  assert.equal(parseQualificationArgs(["--help"]).help, true);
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
    const run = spawnSync(process.execPath, [
      scriptPath,
      "--mode", "local",
      "--package-dir", root,
      "--prior-ref", "v0.6.6",
      "--output", evidencePath,
    ], {
      cwd: root,
      encoding: "utf8",
      timeout: 240000,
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
    assert.equal(report.install.dist.allShippedFilesMatch, true);
    assert.ok(report.install.dist.fileCount > 0);
    assert.equal(report.install.lockfile.frozenReinstallUnchanged, true);
    assert.deepEqual(Object.keys(report.install.aliases).sort(), ["agentic-project-kit", "apk", "apkit"]);
    const byKey = Object.fromEntries(report.rows.map((row) => [row.key, row]));
    assert.equal(byKey["upgrade-and-recovery"].evidence.priorStable.priorVersion, "0.6.6");
    assert.equal(byKey["upgrade-and-recovery"].evidence.preceding.status, "unavailable");
    assert.equal(byKey["upgrade-and-recovery"].evidence.rollbackRead.disposableCopyUnchanged, true);
    assert.equal(byKey["contracts"].evidence.oldTagLimits.priorVersion, "0.6.6");
    assert.equal(byKey["contracts"].evidence.gateJson.protocol, "apk-task-gate-v1");
    assert.equal(byKey["independent-review"].evidence.gate.nextRole, null);
    assert.equal(byKey["local-operation"].evidence.networkIsolation.enforced, true);
    const serialized = JSON.stringify(report);
    assert.doesNotMatch(serialized, /apk-standalone-qualification-/);
    assert.match(serialized, /<fixture>/);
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
      "--prior-package-dir", badPackage, "--allow-network-fallback", "--output", evidencePath,
    ], { cwd: root, encoding: "utf8", timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
    assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
    const report = JSON.parse(await readFile(evidencePath, "utf8"));
    assert.equal(report.outcome, "fail");
    assert.ok(report.rows.some((row) => row.status === "fail"));
    assert.ok(report.error);
    assert.ok(Array.isArray(report.limitations));
  });
});
