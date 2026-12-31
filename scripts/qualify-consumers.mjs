#!/usr/bin/env node
// Disposable consumer qualification matrix. Read-only with respect to consumer
// repositories; creates temporary fixtures under tmp/apk and removes them.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync,
  symlinkSync, writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hashDirectory } from "./standalone-qualification.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const protocol = "apk-consumer-matrix-v1";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const SRI = `sha512-${Buffer.alloc(64, 1).toString("base64")}`;
const TARGETS = {
  "0.6.6": { commit: "51019449393cf337a1e673926853df79176ae186", version: "0.6.6" },
  "0392": { commit: "773b69aee32ba1882299dcc8db797da3dbfa6eaa", version: "0.6.6" },
  "intermediate": { commit: "e6cac35d433667eb6796ec27c535ed7a1f14c1b6", version: "0.6.6" },
  "0.6.9": { commit: "d269bd06b674861f04fa33e8ba886b03fee93159", version: "0.6.9" },
  "0.5.0": { commit: "5a9e1a150a0715900942e60f47ae215b6fec07f8", version: "0.5.0" },
  "0.6.12": { commit: "fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8", version: "0.6.12" },
};

function run(program, argv, options = {}) {
  const result = spawnSync(program, argv, { encoding: "utf8", timeout: 120000, maxBuffer: 16 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  return result;
}

function parseJson(text) {
  try { return JSON.parse(text); } catch { return undefined; }
}

function cliRun(cli, cwd, args, timeout = 60000) {
  const result = run(process.execPath, [cli, ...args], { cwd, timeout });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "", json: parseJson(result.stdout ?? "") };
}

function git(cwd, ...args) {
  const result = run("git", args, { cwd });
  assert.equal(result.status, 0, `git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout.trim();
}

function card(id, state, owner, depends = "none", outcome = false) {
  return [
    `# Task ${id} - Fixture ${id}`, "", `State: ${state}`, `Owner: ${owner}`, "Mode: maintenance", "Lane: maintenance",
    "Scope: docs", "Risk: low", "Parallel: false", `Depends on: ${depends}`, "Tags: none", "",
    "## Goal", "", "Fixture.", "",
    ...(outcome ? ["## Outcome", "", "- rejected", ""] : []),
    "## Context files", "", "- README.md", "", "## Files allowed to edit", "", "- docs/progress.md", "",
    "## Files forbidden to edit", "", "- package.json", "", "## Steps", "", "1. Fixture.", "",
    "## Acceptance criteria", "", "- Fixture.", "", "## Verification commands", "", "- true", "",
    "## Documentation updates", "", "- docs/progress.md", "", "## Notes", "", "- Fixture.", "",
  ].join("\n");
}

function pinFor(spec, targetVersion) {
  if (spec.type === "legacy-0.5.0-reader") {
    return { source: "0.5.0", version: "0.5.0", locator: "0.5.0", github: false, commit: TARGETS["0.5.0"].commit };
  }
  if (spec.type === "0.6.9-installation") {
    const ref = TARGETS["0.6.9"];
    return { source: "github:HaidaDaniel/AgenticProjectKit#v0.6.9", version: ref.version, locator: `https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/${ref.commit}`, github: true, commit: ref.commit };
  }
  if (spec.type === "intermediate-same-banner") {
    const ref = TARGETS.intermediate;
    return {
      source: `github:HaidaDaniel/AgenticProjectKit#${ref.commit}`,
      version: ref.version,
      locator: `https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/${ref.commit}`,
      github: true,
      commit: ref.commit,
    };
  }
  if (spec.type === "0392-consumer") {
    const ref = TARGETS["0392"];
    return { source: `github:HaidaDaniel/AgenticProjectKit#${ref.commit}`, version: ref.version, locator: `https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/${ref.commit}`, github: true, commit: ref.commit };
  }
  const ref = TARGETS["0.6.6"];
  const pin = spec.source.includes("v0.6.6")
    ? "github:HaidaDaniel/AgenticProjectKit#v0.6.6"
    : `github:HaidaDaniel/AgenticProjectKit#${ref.commit}`;
  return { source: pin, version: ref.version, locator: `https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/${ref.commit}`, github: true, commit: ref.commit };
}

function lockText(pin, spec) {
  if (spec.failureMode === "lock-shape" || spec.type === "legacy-0.5.0-reader") {
    const legacyIntegrity = spec.integrity === "present"
      ? `\npackages:\n\n  'agentic-project-kit@${pin.locator}':\n    resolution: {integrity: ${SRI}}\n    version: ${pin.version}\n`
      : "";
    return `lockfileVersion: '6.0'\n\nimporters:\n\n  .:\n    devDependencies:\n      agentic-project-kit:\n        specifier: '${pin.source}'\n        version: '${pin.locator}'\n${legacyIntegrity}`;
  }
  const missing = spec.integrity === "missing";
  const resolution = pin.github
    ? missing
      ? `{gitHosted: true, tarball: ${pin.locator}}`
      : `{gitHosted: true, integrity: ${SRI}, tarball: ${pin.locator}}`
    : missing
      ? `{tarball: ${pin.locator}}`
      : `{integrity: ${SRI}}`;
  const quoted = spec.failureMode === "workspace-metadata-quotes"
    ? `\n  old-dep@1.0.0:\n    resolution: {integrity: ${SRI}}\n    deprecated: use 'new-dep' instead\n`
    : "";
  const project = [
    "lockfileVersion: '9.0'", "", "importers:", "", "  .:", "    devDependencies:",
    "      agentic-project-kit:", `        specifier: '${pin.source}'`, `        version: '${pin.locator}'`, "",
    "packages:", quoted,
    `  'agentic-project-kit@${pin.locator}':`, `    resolution: ${resolution}`, `    version: ${pin.version}`, "    hasBin: true", "",
    "snapshots:", "", `  'agentic-project-kit@${pin.locator}': {}`, "",
  ].join("\n");
  if (spec.pnpm !== "12") return project;
  const preface = [
    "lockfileVersion: '9.0'", "", "importers:", "", "  .:", "    configDependencies: {}",
    "    packageManagerDependencies:", "      pnpm:", "        specifier: 12.31.0", "        version: 12.31.0", "",
    "packages:", "", "  pnpm@12.31.0:", `    resolution: {integrity: ${SRI}}`, "",
    "snapshots:", "", "  pnpm@12.31.0: {}", "", "---", "",
  ].join("\n");
  return preface + project;
}

function writeTaskFixture(fixture, spec) {
  mkdirSync(join(fixture, ".tasks", "archive"), { recursive: true });
  const activeState = spec.failureMode === "owner-amendment" ? "doing" : "todo";
  const activeOwner = spec.failureMode === "owner-amendment" ? "fixture-owner" : "none";
  writeFileSync(join(fixture, ".tasks", "0001-active.md"), card("0001", activeState, activeOwner, "none", spec.type === "legacy-0.5.0-reader"));
  writeFileSync(join(fixture, ".tasks", "archive", "0002-archived.md"), card("0002", "done", "archive-owner", "none", false));
  if (spec.type === "legacy-0.5.0-reader") {
    writeFileSync(join(fixture, ".tasks", "0003-conditional.md"), card("0003", "todo", "none", "0001:qualified"));
  }
}

function createClosedHistoryEvidence(fixture) {
  const record = {
    id: "evidence-fixture-1", taskId: "0001", runId: "work-fixture", agent: "owner", gateEligible: false,
    type: "report", result: "pass", time: "2026-12-30T00:00:00.000Z",
    subject: {
      taskId: "0001", repository: "git", baselineId: `baseline:${"a".repeat(64)}`,
      candidateId: `candidate:${"b".repeat(64)}`, worktreeId: `worktree:${"c".repeat(64)}`,
      headSha: "d".repeat(40), runId: "work-fixture",
      excludedFiles: Array.from({ length: 129 }, (_, i) => `src/file-${i}.ts`),
    },
  };
  mkdirSync(join(fixture, ".agentic"), { recursive: true });
  writeFileSync(join(fixture, ".agentic", "evidence.jsonl"), `${JSON.stringify(record)}\n`);
}

export function scenarioSpecs() {
  const tag = (index, label, source, pnpm, integrity) => ({
    id: `scenario-${String(index).padStart(2, "0")}`, type: "tag-pinned-0.6.6", label, source, pnpm, integrity,
  });
  return [
    { ...tag(1, "Tag-pinned 0.6.6 installation 1", "github:HaidaDaniel/AgenticProjectKit#v0.6.6", "10", "present"), failureMode: "missing-ignores", missingIgnores: true },
    { ...tag(2, "Tag-pinned 0.6.6 installation 2", "github:HaidaDaniel/AgenticProjectKit#51019449393cf337a1e673926853df79176ae186", "10", "missing"), failureMode: "missing-integrity", lockedTasks: true },
    { ...tag(3, "Tag-pinned 0.6.6 installation 3", "v0.6.6 tag via pnpm 12 shape", "12", "present"), failureMode: "custom-exports", customExports: true },
    { ...tag(4, "Tag-pinned 0.6.6 installation 4", "v0.6.6 tag via pnpm 12 shape", "12", "missing"), failureMode: "lock-shape", lockedTasks: true },
    { id: "scenario-05", type: "0392-consumer", label: "0392 supervised consumer 1", source: "github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa", pnpm: "12", integrity: "present", failureMode: "lock-shape" },
    { id: "scenario-06", type: "0392-consumer", label: "0392 supervised consumer 2", source: "github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa", pnpm: "10", integrity: "missing", failureMode: "missing-integrity" },
    { id: "scenario-07", type: "0392-consumer", label: "0392 supervised consumer 3", source: "github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa", pnpm: "12", integrity: "present", failureMode: "locked-hook" },
    { id: "scenario-08", type: "0392-consumer", label: "0392 supervised consumer 4", source: "github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa", pnpm: "10", integrity: "present", failureMode: "owner-amendment", customExports: true },
    { id: "scenario-09", type: "0392-consumer", label: "0392 supervised consumer 5", source: "github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa", pnpm: "12", integrity: "present", failureMode: "closed-task-history" },
    { id: "scenario-10", type: "0392-consumer", label: "0392 supervised consumer 6", source: "github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa", pnpm: "10", integrity: "present", failureMode: "cross-branch-drift" },
    { id: "scenario-11", type: "intermediate-same-banner", label: "Distinct same-banner intermediate", source: "github:HaidaDaniel/AgenticProjectKit#e6cac35d433667eb6796ec27c535ed7a1f14c1b6", pnpm: "12", integrity: "present", failureMode: "same-banner-version-collision" },
    { id: "scenario-12", type: "0.6.9-installation", label: "0.6.9 installation with workspace metadata", source: "github:HaidaDaniel/AgenticProjectKit#v0.6.9", pnpm: "12", integrity: "present", failureMode: "workspace-metadata-quotes" },
    { id: "scenario-13", type: "legacy-0.5.0-reader", label: "Legacy 0.5.0 reader", source: "v0.5.0", pnpm: "10", integrity: "unknown", failureMode: "legacy-reader" },
  ];
}

function rootGitignore() {
  try { return readFileSync(join(root, ".gitignore"), "utf8"); } catch { return ".agentic/*\n!.agentic/config.json\n.tasks/.apk.lock\n"; }
}

function copyPackagePayload(sourceDirectory, destination) {
  mkdirSync(destination, { recursive: true });
  cpSync(join(sourceDirectory, "package.json"), join(destination, "package.json"));
  cpSync(join(sourceDirectory, "dist"), join(destination, "dist"), { recursive: true });
}

function setupScenarioFixture({ scratch, spec, index, packageDirectory, targetVersion, cliPath }) {
  const fixture = join(scratch, spec.id);
  mkdirSync(join(fixture, ".agentic"), { recursive: true });
  mkdirSync(join(fixture, ".tasks"), { recursive: true });
  const pin = pinFor(spec, targetVersion);
  mkdirSync(join(fixture, "docs"), { recursive: true });
  writeFileSync(join(fixture, "README.md"), "Fixture consumer project.\n");
  writeFileSync(join(fixture, "docs", "progress.md"), "# Progress\n");
  writeFileSync(join(fixture, "package.json"), `${JSON.stringify({
    name: `fixture-${spec.id}`, private: true, packageManager: `pnpm@${spec.pnpm === "12" ? "12.31.0" : "10.20.0"}`,
    devDependencies: { "agentic-project-kit": pin.source },
  }, null, 2)}\n`);
  writeFileSync(join(fixture, ".agentic", "config.json"), JSON.stringify({
    schemaVersion: 2, projectName: `Fixture ${index}`, taskDirectory: ".tasks", docsDirectory: "docs",
  }));
  writeTaskFixture(fixture, spec);
  writeFileSync(join(fixture, "pnpm-lock.yaml"), lockText(pin, spec));
  let ignore = rootGitignore();
  if (spec.missingIgnores) ignore = ignore.split("\n").filter((line) => !/evidence\.jsonl|\.tasks\/\.apk\.lock/.test(line)).join("\n");
  writeFileSync(join(fixture, ".gitignore"), ignore);
  if (spec.failureMode === "locked-hook") {
    mkdirSync(join(fixture, ".husky"), { recursive: true });
    writeFileSync(join(fixture, ".husky", "pre-commit"), "#!/bin/sh\npnpm lint\n");
  }
  if (spec.failureMode === "closed-task-history") createClosedHistoryEvidence(fixture);
  if (spec.failureMode === "same-banner-version-collision") {
    const expectedPackage = extractPackageDirectory(TARGETS["0392"].commit, scratch);
    const intermediatePackage = extractPackageDirectory(TARGETS.intermediate.commit, scratch);
    if (expectedPackage && intermediatePackage) {
      copyPackagePayload(expectedPackage, join(fixture, "catalog", "0392"));
      copyPackagePayload(intermediatePackage, join(fixture, "catalog", "intermediate"));
      copyPackagePayload(intermediatePackage, join(fixture, "node_modules", "agentic-project-kit"));
    }
  }
  // Generate the agent instruction exports with the tested package.
  const sync = cliRun(cliPath, fixture, ["sync", "--write"]);
  if (sync.status === 0 && spec.customExports) {
    for (const file of ["AGENTS.md", "CLAUDE.md"]) {
      const path = join(fixture, file);
      if (existsSync(path)) writeFileSync(path, `${readFileSync(path, "utf8")}\nCUSTOM_LOCAL_RULE_${file.replace(/\W/g, "_")}\n`);
    }
  }
  git(fixture, "init", "-q", "--initial-branch=main");
  git(fixture, "config", "user.name", "Fixture");
  git(fixture, "config", "user.email", "fixture@example.invalid");
  git(fixture, "add", ".");
  git(fixture, "add", "-f", ".agentic/config.json");
  git(fixture, "commit", "-qm", "fixture baseline");
  let mainSha = git(fixture, "rev-parse", "HEAD");
  let driftSha;
  if (spec.failureMode === "cross-branch-drift") {
    git(fixture, "checkout", "-qb", "drift");
    writeFileSync(join(fixture, ".tasks", "0001-active.md"), card("0001", "todo", "none").replace("Fixture.", "Drifted contract."));
    git(fixture, "add", ".tasks/0001-active.md");
    git(fixture, "commit", "-qm", "drifted task identity");
    driftSha = git(fixture, "rev-parse", "HEAD");
    git(fixture, "checkout", "-q", "main");
    writeFileSync(join(fixture, "README.md"), "Fixture consumer project after branch.\n");
    git(fixture, "add", "README.md");
    git(fixture, "commit", "-qm", "main branch advance");
    mainSha = git(fixture, "rev-parse", "HEAD");
  }
  if (spec.lockedTasks) {
    writeFileSync(join(fixture, ".tasks", ".apk.lock"), `${JSON.stringify({
      schema: 1, ownerId: "fixture-lock-owner", kind: "task-mutation", pid: 999999,
      hostname: hostname(), processStart: "2026-01-01T00:00:00.000Z",
      created: "2026-01-01T00:00:00.000Z", command: "fixture", taskId: "0001",
    })}\n`);
  }
  return { dir: fixture, pin, mainSha, driftSha, spec };
}

function snapshotFixture(dir) {
  const files = [
    "package.json", "pnpm-lock.yaml", ".gitignore", ".agentic/config.json", "AGENTS.md", "CLAUDE.md", "GEMINI.md",
    ".codex/instructions.md", ".opencode/AGENTS.md",
    ".cursor/rules/project-overview.mdc", ".cursor/rules/architecture.mdc",
    ".cursor/rules/task-workflow.mdc", ".cursor/rules/local-llm-safe.mdc",
  ];
  const hashes = {};
  for (const file of files) {
    const path = join(dir, file);
    if (existsSync(path)) hashes[file] = sha256(readFileSync(path));
  }
  for (const folder of [".tasks"]) {
    const base = join(dir, folder);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".md")) {
        const file = `${folder}/${entry.name}`;
        hashes[file] = sha256(readFileSync(join(base, entry.name)));
      }
    }
  }
  return hashes;
}

function customVariants(destination) {
  const variants = [];
  const config = { schemaVersion: 2, projectName: "Control Custom", taskDirectory: ".tasks", docsDirectory: "docs" };
  const generated = existsSync(join(destination, "AGENTS.md")) ? readFileSync(join(destination, "AGENTS.md"), "utf8") : "# AGENTS\n";
  for (const [name, file, marker] of [["agendum", "AGENTS.md", "CUSTOM_AGENT_RULE"], ["claude", "CLAUDE.md", "CUSTOM_CLAUDE_RULE"]]) {
    const dir = join(destination, `variant-${name}`);
    mkdirSync(join(dir, ".agentic"), { recursive: true });
    writeFileSync(join(dir, ".agentic", "config.json"), JSON.stringify(config));
    const content = `${generated}\n${marker}\n`;
    writeFileSync(join(dir, file), content);
    variants.push({ dir, file, content, marker });
  }
  return variants;
}

function writeControlProject(directory, { pin, missingIntegrity = false, archive = false }) {
  mkdirSync(join(directory, ".agentic"), { recursive: true });
  mkdirSync(join(directory, ".tasks", "archive"), { recursive: true });
  writeFileSync(join(directory, "README.md"), "Control fixture.\n");
  writeFileSync(join(directory, "package.json"), `${JSON.stringify({
    name: "control-fixture", private: true, packageManager: "pnpm@12.31.0",
    devDependencies: { "agentic-project-kit": pin.source },
  }, null, 2)}\n`);
  writeFileSync(join(directory, ".agentic", "config.json"), JSON.stringify({ schemaVersion: 2, projectName: "Control", taskDirectory: ".tasks", docsDirectory: "docs" }));
  const active = card("0001", "todo", "none");
  writeFileSync(join(directory, ".tasks", "0001-active.md"), active);
  if (archive) writeFileSync(join(directory, ".tasks", "archive", "0002-archived.md"), card("0002", "done", "archive-owner"));
  const lock = missingIntegrity
    ? lockText(pin, { pnpm: "12", integrity: "missing", failureMode: "control-missing-integrity" })
    : lockText(pin, { pnpm: "12", integrity: "present", failureMode: "control" });
  writeFileSync(join(directory, "pnpm-lock.yaml"), lock);
  writeFileSync(join(directory, ".gitignore"), rootGitignore());
  git(directory, "init", "-q", "--initial-branch=main");
  git(directory, "config", "user.name", "Control");
  git(directory, "config", "user.email", "control@example.invalid");
  git(directory, "add", ".");
  git(directory, "add", "-f", ".agentic/config.json");
  git(directory, "commit", "-qm", "control baseline");
}

function extractPackageDirectory(ref, scratch) {
  const directory = join(scratch, `package-${ref.replace(/[^A-Za-z0-9.-]/g, "_")}`);
  if (!(existsSync(join(directory, "package.json")) && existsSync(join(directory, "dist", "cli", "index.js")))) {
    const archive = run("git", ["--no-replace-objects", "archive", "--format=tar", ref, "dist", "package.json"], { cwd: root });
    if (archive.status !== 0) return undefined;
    mkdirSync(directory, { recursive: true });
    const untar = spawnSync("tar", ["-x", "-C", directory], { input: archive.stdout, timeout: 30000 });
    if (untar.status !== 0) return undefined;
  }
  if (existsSync(join(root, "node_modules")) && !existsSync(join(directory, "node_modules"))) {
    symlinkSync(join(root, "node_modules"), join(directory, "node_modules"));
  }
  return directory;
}

function extractRefPackage(ref, scratch) {
  const directory = extractPackageDirectory(ref, scratch);
  return directory ? join(directory, "dist", "cli", "index.js") : undefined;
}

function createControl(options) {
  const { scratch, packageDirectory, cliPath } = options;
  const control = {
    id: "v0.6.12-control", label: "Separate v0.6.12 control", source: "v0.6.12",
    checks: {
      frozenInstallIdentity: "unavailable", upgradeCheck: "unavailable", missingIntegrityCases: 0,
      generatedInstructionExports: 0, customizedVariants: 0, customInstructionsOverwritten: null,
      historicalReplay: "unavailable", rollback: "unavailable",
    },
    requiredAction: "Keep v0.6.12 as the separate validated control; compare archive integrity and manifest bytes before any promotion.",
    retest: "Run the same disposable matrix against the installed candidate and v0.6.12 control.",
    rollback: "Retain v0.6.12 archive, manifest, distribution and rollback instructions until separate qualification approves replacement.",
    status: "unavailable",
  };
  const controlCli = extractRefPackage("v0.6.12", scratch);
  if (!controlCli) return control;
  const packageDir = resolve(controlCli, "..", "..", "..");
  const manifest = parseJson(readFileSync(join(packageDir, "package.json"), "utf8"));
  const distDir = join(packageDir, "dist");
  control.checks.frozenInstallIdentity = manifest?.name === "agentic-project-kit" && existsSync(distDir) ? "observed" : "unavailable";
  const pin = { source: "github:HaidaDaniel/AgenticProjectKit#v0.6.12", version: "0.6.12", locator: `https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/${TARGETS["0.6.12"].commit}`, github: true, commit: TARGETS["0.6.12"].commit };
  const base = join(scratch, "control-v0612");
  writeControlProject(base, { pin, archive: true });
  const sync = cliRun(controlCli, base, ["sync", "--write"]);
  const activeFiles = ["AGENTS.md", "CLAUDE.md", "GEMINI.md"].filter((file) => existsSync(join(base, file)));
  // Render and write the six obsolete legacy instruction exports with the v0.6.12 renderer.
  const legacy = run(process.execPath, ["--input-type=module", "-e", `
    import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
    import { dirname, join } from "node:path";
    const modulePath = process.argv[1];
    const directory = process.argv[2];
    const mod = await import(new URL("file://" + modulePath).href);
    const config = JSON.parse(readFileSync(join(directory, ".agentic/config.json"), "utf8"));
    const defaultStyle = config.agentStyle ?? "normal";
    const policy = { ...mod.DEFAULT_AGENT_POLICY, projectName: config.projectName ?? mod.DEFAULT_AGENT_POLICY.projectName, defaultStyle, styleRules: mod.styleRulesFor(defaultStyle) };
    const written = [];
    for (const exporter of mod.listLegacyAgentExporters()) {
      const content = await mod.renderLegacyAgentExportFile(exporter.id, policy);
      const target = join(directory, exporter.outputPath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
      written.push(exporter.outputPath);
    }
    console.log(JSON.stringify(written));
  `, join(packageDir, "dist", "core", "exporters", "index.js"), base], { cwd: root });
  const legacyFiles = parseJson(legacy.stdout ?? "") ?? [];
  const variants = customVariants(base);
  const variantBytesBefore = variants.map((variant) => sha256(readFileSync(join(variant.dir, variant.file))));
  for (const [index, variant] of variants.entries()) {
    const target = variant.file === "AGENTS.md" ? "agents" : "claude";
    cliRun(controlCli, variant.dir, ["export", target]);
  }
  const variantBytesAfter = variants.map((variant) => sha256(readFileSync(join(variant.dir, variant.file))));
  control.checks.customizedVariants = variants.filter((variant) => readFileSync(join(variant.dir, variant.file), "utf8").includes(variant.marker)).length;
  control.checks.customInstructionsOverwritten = variantBytesBefore.some((digest, index) => digest !== variantBytesAfter[index]);
  control.checks.generatedInstructionExports = activeFiles.length + legacyFiles.length + variants.length;
  // Two missing-integrity control records checked by the target upgrade check.
  let missingObserved = 0;
  for (const name of ["missing-1", "missing-2"]) {
    const dir = join(scratch, `control-${name}`);
    writeControlProject(dir, { pin, missingIntegrity: true });
    const checked = cliRun(cliPath, dir, ["upgrade", "check", "--json"]);
    const codes = checked.json?.findings?.map((finding) => finding.code) ?? [];
    if (codes.includes("missing-integrity")) missingObserved += 1;
  }
  control.checks.missingIntegrityCases = missingObserved;
  const controlUpgrade = cliRun(cliPath, base, ["upgrade", "check", "--json"]);
  const controlUpgradeCodes = Array.isArray(controlUpgrade.json?.findings)
    ? controlUpgrade.json.findings.map((finding) => finding.code)
    : [];
  control.checks.upgradeCheck = {
    status: controlUpgrade.status === 0 || controlUpgrade.json?.protocol === "apk-upgrade-check-v1" ? "observed" : "unavailable",
    exitCode: controlUpgrade.status,
    readiness: controlUpgrade.json?.readiness ?? "unknown",
    findings: controlUpgradeCodes.slice(0, 12),
  };
  const replay = cliRun(controlCli, base, ["tasks", "--all", "--json"]);
  const replayRows = Array.isArray(replay.json) ? replay.json : [];
  control.checks.historicalReplay = replay.status === 0 && replayRows.some((row) => row.id === "0002") ? "observed" : "unavailable";
  // Exercise rollback: snapshot control fixture bytes, run legacy cleanup, restore, compare.
  const beforeRollback = snapshotFixture(base);
  const backup = join(scratch, "control-backup");
  cpSync(base, backup, {
    recursive: true,
    filter: (source) => {
      const rel = relative(base, source);
      return rel !== ".git" && !rel.startsWith(".git/") && rel !== "node_modules" && !rel.startsWith("node_modules/");
    },
  });
  cliRun(controlCli, base, ["export", "--cleanup-legacy"]);
  const afterCleanup = snapshotFixture(base);
  const restore = run("cp", ["-a", `${backup}/.`, base]);
  const restored = snapshotFixture(base);
  control.checks.rollback = restore.status === 0 && JSON.stringify(beforeRollback) === JSON.stringify(restored) && JSON.stringify(afterCleanup) !== JSON.stringify(beforeRollback) ? "observed" : "unavailable";
  control.status = control.checks.frozenInstallIdentity === "observed"
    && control.checks.upgradeCheck.status === "observed"
    && control.checks.missingIntegrityCases === 2
    && control.checks.generatedInstructionExports === 11
    && control.checks.customizedVariants === 2
    && control.checks.customInstructionsOverwritten === false
    && control.checks.historicalReplay === "observed"
    && control.checks.rollback === "observed" ? "pass" : "failed";
  return control;
}

async function observeScenario(fixtureRecord, options) {
  const { dir: directory, spec, pin, mainSha, driftSha } = fixtureRecord;
  const { mode, cliPath, apiPath, packageDirectory, targetVersion, historicalReader, priorCliPath } = options;
  const upgrade = cliRun(cliPath, directory, ["upgrade", "check", "--json"]);
  const upgradeJson = upgrade.json;
  const findings = Array.isArray(upgradeJson?.findings) ? upgradeJson.findings : [];
  const codes = findings.map((finding) => finding.code);
  const manifest = parseJson(readFileSync(join(directory, "package.json"), "utf8"));
  const lockPath = join(directory, "pnpm-lock.yaml");
  const lockPresent = existsSync(lockPath);
  const lock = lockPresent ? readFileSync(lockPath, "utf8") : "";
  const integrity = !lockPresent
    ? "unknown"
    : upgradeJson?.identity?.locked?.reason === "missing-integrity"
      ? "missing"
      : /resolution:[^\n]*integrity:/.test(lock)
        ? "present"
        : "unknown";
  const pnpmShape = /^pnpm@(\d+)\./.exec(String(manifest?.packageManager ?? ""))?.[1] ?? "unknown";
  const lockAccepted = upgradeJson?.identity?.locked?.status === "matched";
  const workspaceMetadata = lock.includes("deprecated:") && lock.includes("'") ? "quoted-deprecated-warning" : "standard";
  const missingIgnores = codes.includes("ignore-incompatible");
  const lockedTasks = codes.includes("writer-lock");

  const inspectCli = cliRun(cliPath, directory, ["tasks", "inspect", "--all", "--include", "deps", "--level", "3", "--json"]);
  const inspectJson = inspectCli.json;
  const selectCli = cliRun(cliPath, directory, ["tasks", "--all", "--json"]);
  const selectRows = Array.isArray(selectCli.json) ? selectCli.json : [];
  const archivedRead = selectCli.status === 0 && selectRows.some((row) => row.id === "0002" && row.state === "done" && String(row.path ?? "").includes("archive"));

  const api = run(process.execPath, ["--input-type=module", "-e", `
    const api = await import(new URL("file://" + process.argv[1]).href);
    const result = await api.inspectTasks(process.cwd(), { all: true, include: ["deps"], level: 3 });
    console.log(JSON.stringify({ result, exports: Object.keys(api).sort() }));
  `, apiPath], { cwd: directory });
  const apiEnvelope = parseJson(api.stdout ?? "");
  const apiResult = apiEnvelope?.result;
  const apiExports = Array.isArray(apiEnvelope?.exports) ? apiEnvelope.exports : [];
  const previewParity = Boolean(inspectJson && apiResult && JSON.stringify(inspectJson) === JSON.stringify(apiResult));
  const exportFiles = ["AGENTS.md", "CLAUDE.md", "GEMINI.md", ".codex/instructions.md", ".opencode/AGENTS.md",
    ".cursor/rules/project-overview.mdc", ".cursor/rules/architecture.mdc", ".cursor/rules/task-workflow.mdc", ".cursor/rules/local-llm-safe.mdc"];
  const exportBefore = Object.fromEntries(exportFiles.filter((file) => existsSync(join(directory, file))).map((file) => [file, sha256(readFileSync(join(directory, file)))]));
  const customizedExportFiles = Object.keys(exportBefore).filter((file) => readFileSync(join(directory, file), "utf8").includes("CUSTOM_LOCAL_RULE"));
  const exportRun = cliRun(cliPath, directory, ["export"]);
  const exportAfter = Object.fromEntries(Object.keys(exportBefore).map((file) => [file, existsSync(join(directory, file)) ? sha256(readFileSync(join(directory, file))) : null]));
  const exportBytesPreserved = exportRun.status === 0
    && Object.keys(exportBefore).every((file) => exportBefore[file] === exportAfter[file])
    && customizedExportFiles.every((file) => readFileSync(join(directory, file), "utf8").includes("CUSTOM_LOCAL_RULE"));
  const customExports = customizedExportFiles.length > 0 ? "customized" : "generated";

  const taskFilesBefore = existsSync(join(directory, ".tasks")) ? readdirSync(join(directory, ".tasks")) : [];
  const create = cliRun(cliPath, directory, [
    "task", "create", "--title", "Rollback Probe", "--mode", "maintenance", "--lane", "maintenance",
    "--scope", "docs", "--risk", "low", "--context", "README.md", "--allowed", "docs/**", "--verification", "true",
  ]);
  const taskFilesAfter = existsSync(join(directory, ".tasks")) ? readdirSync(join(directory, ".tasks")) : [];
  const added = taskFilesAfter.filter((name) => !taskFilesBefore.includes(name) && name.endsWith(".md"));
  const targetWriteObserved = create.status === 0 && added.length > 0;
  const createdTaskIds = added.map((name) => /^(\d+)-/.exec(name)?.[1]).filter(Boolean);
  let rollback;
  if (mode === "installed") {
    rollback = {
      status: "not-run",
      targetWrite: targetWriteObserved ? "observed" : "failed",
      writerVersion: targetWriteObserved ? `single-writer:${targetVersion}` : "conflict",
      gap: "Installed mode cannot run the pinned prior package from local Git history.",
      priorReader: {
        status: "not-run",
        ref: "v0.6.12",
        commit: TARGETS["0.6.12"].commit,
        reason: "Installed mode cannot run the pinned prior package from local Git history.",
      },
    };
  } else {
    let priorReader = {
      status: "unavailable",
      ref: "v0.6.12",
      commit: TARGETS["0.6.12"].commit,
      exitCode: null,
      readableTaskIds: [],
      readableTaskCount: 0,
      targetTaskReadable: false,
      diagnostic: "Target write or pinned prior package was unavailable.",
    };
    if (targetWriteObserved && priorCliPath) {
      const prior = cliRun(priorCliPath, directory, ["tasks", "--all", "--json"]);
      const rows = Array.isArray(prior.json) ? prior.json : [];
      const readableTaskIds = rows.map((row) => row && typeof row.id === "string" ? row.id : null).filter(Boolean);
      const targetTaskReadable = createdTaskIds.some((id) => readableTaskIds.includes(id));
      const diagnostic = prior.status === 0
        ? targetTaskReadable ? null : "Prior reader completed but did not list the task written by the target."
        : (prior.stderr || prior.stdout).trim().split(/\r?\n/).slice(-3).join(" ").slice(0, 400) || "Prior reader failed.";
      priorReader = {
        status: "observed",
        ref: "v0.6.12",
        commit: TARGETS["0.6.12"].commit,
        exitCode: prior.status,
        readableTaskIds,
        readableTaskCount: rows.length,
        targetTaskReadable,
        diagnostic,
      };
    }
    rollback = {
      status: targetWriteObserved && priorCliPath && priorReader.status === "observed" ? "observed" : "unavailable",
      targetWrite: targetWriteObserved ? "observed" : "failed",
      writerVersion: targetWriteObserved ? `single-writer:${targetVersion}` : "conflict",
      gap: priorReader.status === "observed" && !priorReader.targetTaskReadable ? priorReader.diagnostic : null,
      priorReader,
    };
  }

  let crossBranchCollision = false;
  if (spec.failureMode === "cross-branch-drift" && driftSha) {
    const compared = cliRun(cliPath, directory, [
      "tasks", "compare", "--ref", "refs/heads/main", "--expect", mainSha, "--ref", "refs/heads/drift", "--expect", driftSha, "--json",
    ]);
    crossBranchCollision = compared.status === 0 && compared.json?.hasActionableCollisions === true;
  }
  let versionCollision = null;
  if (spec.failureMode === "same-banner-version-collision") {
    const expectedDir = join(directory, "catalog", "0392");
    const candidateDir = join(directory, "catalog", "intermediate");
    const packagesAvailable = ["package.json", "dist"].every((name) => existsSync(join(expectedDir, name)) && existsSync(join(candidateDir, name)));
    if (!packagesAvailable) {
      versionCollision = {
        status: "unavailable", check: "installed-package expected manifest and dist comparison",
        expectedRef: TARGETS["0392"].commit, candidateRef: TARGETS.intermediate.commit,
        expected: null, candidate: null, sameVersion: false, manifestEqual: false, differentDist: false,
        exitCode: null, accepted: null, refused: false, reasons: [],
        gap: "Real 773b69a and e6cac35 package snapshots are unavailable from local Git history.",
      };
    } else {
      const expectedIdentity = await identityFor(expectedDir);
      const candidateIdentity = await identityFor(candidateDir);
      const collision = run(process.execPath, [
        fileURLToPath(import.meta.url), "--installed", candidateDir,
        "--expect-manifest", expectedIdentity.manifestSha256, "--expect-dist", expectedIdentity.distSha256,
      ], { cwd: root, timeout: 120000 });
      const collisionJson = parseJson(collision.stdout ?? "");
      const parsed = collisionJson?.protocol === "apk-consumer-matrix-v1" && typeof collisionJson?.accepted === "boolean";
      const expectationRefusal = collision.status !== 0
        && collisionJson?.accepted === false
        && Array.isArray(collisionJson?.reasons)
        && collisionJson.reasons.some((reason) => /differs from the expected build|matching banner is insufficient/.test(String(reason)))
        && collisionJson?.package?.manifestSha256 === candidateIdentity.manifestSha256
        && collisionJson?.package?.distSha256 === candidateIdentity.distSha256
        && collisionJson?.expected?.manifestSha256 === expectedIdentity.manifestSha256
        && collisionJson?.expected?.distSha256 === expectedIdentity.distSha256;
      const sameVersion = expectedIdentity.version === candidateIdentity.version;
      const differentDist = expectedIdentity.distSha256 !== candidateIdentity.distSha256;
      versionCollision = {
        status: parsed ? "observed" : "unavailable",
        check: "installed-package expected manifest and dist comparison",
        expectedRef: TARGETS["0392"].commit,
        candidateRef: TARGETS.intermediate.commit,
        expected: { version: expectedIdentity.version, manifestSha256: expectedIdentity.manifestSha256, distSha256: expectedIdentity.distSha256 },
        candidate: { version: candidateIdentity.version, manifestSha256: candidateIdentity.manifestSha256, distSha256: candidateIdentity.distSha256 },
        sameVersion,
        manifestEqual: expectedIdentity.manifestSha256 === candidateIdentity.manifestSha256,
        differentDist,
        exitCode: collision.status,
        accepted: typeof collisionJson?.accepted === "boolean" ? collisionJson.accepted : null,
        refused: parsed && expectationRefusal,
        reasons: Array.isArray(collisionJson?.reasons) ? collisionJson.reasons.slice(0, 4).map(String) : [],
        gap: parsed && expectationRefusal ? null : "Executed expected manifest and dist comparison did not refuse the different build.",
      };
    }
  }
  const sameVersionCollision = versionCollision?.status === "observed"
    && versionCollision.sameVersion && versionCollision.differentDist && versionCollision.refused;
  const conditionalEdgeRefused = spec.failureMode === "legacy-reader"
    ? historicalReader?.conditionalRefused === true && historicalReader?.ordinaryLintAccepted === true
    : false;
  const failureObserved = {
    "missing-ignores": codes.includes("ignore-incompatible"),
    "missing-integrity": codes.includes("missing-integrity"),
    "lock-shape": codes.some((code) => code.startsWith("lock-")) && !lockAccepted,
    "locked-hook": codes.includes("lint-hook") || codes.includes("hook-present"),
    "owner-amendment": codes.includes("active-owner"),
    "closed-task-history": codes.includes("prior-reader-unsupported"),
    "cross-branch-drift": crossBranchCollision,
    "same-banner-version-collision": sameVersionCollision,
    "workspace-metadata-quotes": workspaceMetadata === "quoted-deprecated-warning" && lockAccepted,
    "legacy-reader": conditionalEdgeRefused,
    "custom-exports": customizedExportFiles.length > 0 && exportBytesPreserved,
  }[spec.failureMode] ?? false;
  const failureNames = {
    "missing-ignores": "refuse-incomplete-ignore-rules",
    "missing-integrity": "unknown-until-integrity-verified",
    "lock-shape": "refuse-unknown-lock-shape",
    "locked-hook": "refuse-commit-hook-bypass",
    "owner-amendment": "require-explicit-owner-amendment-epoch",
    "closed-task-history": "refuse-unproved-closed-history-replacement",
    "cross-branch-drift": "refuse-cross-branch-task-identity-collision",
    "same-banner-version-collision": "refuse-version-collision-with-different-dist",
    "workspace-metadata-quotes": "accept-supported-quoted-workspace-warning",
    "legacy-reader": "refuse-unsupported-outcome-or-conditional-before-dispatch",
    "custom-exports": "preserve-customized-exports-byte-for-byte",
  };
  const failureResults = {
    "missing-ignores": failureObserved ? "incomplete-ignore-observed" : "not-observed",
    "missing-integrity": failureObserved ? "unknown-until-integrity-verified" : "integrity-present",
    "lock-shape": failureObserved ? "refused-unknown-lock-shape" : "lock-shape-accepted",
    "locked-hook": failureObserved ? "hook-refusal-observed" : "hook-not-observed",
    "owner-amendment": failureObserved ? "owner-amendment-required" : "owner-amendment-not-observed",
    "closed-task-history": failureObserved ? "closed-history-refused" : "closed-history-not-observed",
    "cross-branch-drift": failureObserved ? "identity-collision-observed" : "no-collision-observed",
    "same-banner-version-collision": versionCollision?.status !== "observed"
      ? "collision-check-unavailable"
      : sameVersionCollision
        ? "version-collision-refused"
        : versionCollision.refused
          ? "collision-refusal-without-same-version"
          : "collision-not-observed",
    "workspace-metadata-quotes": failureObserved ? "workspace-metadata-lock-accepted" : "workspace-lock-not-accepted",
    "legacy-reader": !historicalReader ? "not-run" : failureObserved ? "observed-refusal" : "refusal-not-observed",
    "custom-exports": failureObserved ? "customized-bytes-observed" : "customization-not-observed",
  };
  let failureResult = failureResults[spec.failureMode] ?? "not-observed";

  const checks = {
    upgradeCheck: {
      status: upgrade.status === 0 || upgradeJson?.protocol ? "observed" : "unavailable",
      exitCode: upgrade.status,
      readiness: upgradeJson?.readiness ?? "unknown",
      findings: codes.slice(0, 12),
      result: upgradeJson?.readiness ?? "unknown",
    },
    frozenIdentity: {
      status: lockPresent && lockAccepted ? "observed" : "unknown",
      integrity,
      pnpmShape,
      lockSha256: lockPresent ? sha256(Buffer.from(lock, "utf8")) : null,
      installedStatus: upgradeJson?.identity?.installed?.status ?? "unknown",
    },
    bulkClientJson: {
      status: inspectCli.status === 0 && inspectJson?.complete === true ? "observed" : "unavailable",
      protocol: inspectJson?.protocol ?? null,
      complete: inspectJson?.complete === true,
      exitCode: inspectCli.status,
      tasks: Array.isArray(inspectJson?.tasks) ? inspectJson.tasks.length : null,
      archived: inspectJson?.inventory?.archived ?? null,
    },
    apiSubstitution: {
      status: api.status === 0 && apiResult?.complete === true ? "observed" : "unavailable",
      privateImportsRemoved: apiExports.includes("inspectTasks") && !apiExports.includes("claimTask") && !apiExports.includes("writeTaskFile"),
      exportedApi: relative(packageDirectory, apiPath).replace(/\\/g, "/"),
      exitCode: api.status,
    },
    previewParity: {
      status: previewParity ? "observed" : "unavailable",
      sameProjection: previewParity,
    },
    exports: {
      status: exportBytesPreserved ? "observed" : "failed",
      exitCode: exportRun.status,
      customizedFiles: customizedExportFiles.length,
      bytesPreserved: exportBytesPreserved,
    },
    historicalReplay: {
      status: codes.includes("prior-reader-unsupported") ? "refused-unproved-replacement" : selectCli.status === 0 && archivedRead ? "observed" : "unavailable",
      archivedCardsRead: archivedRead,
      exitCode: selectCli.status,
    },
    rollback,
    ...(versionCollision ? { versionCollision } : {}),
  };
  const rollbackOk = mode === "installed"
    ? checks.rollback.status === "not-run" && checks.rollback.targetWrite === "observed"
    : checks.rollback.status === "observed" && checks.rollback.targetWrite === "observed";
  const requiredOk = checks.upgradeCheck.status === "observed"
    && checks.bulkClientJson.complete === true
    && checks.apiSubstitution.status === "observed"
    && checks.previewParity.sameProjection === true
    && checks.exports.bytesPreserved === true
    && checks.historicalReplay.archivedCardsRead === true
    && rollbackOk;
  let status;
  const expectedFailureResults = {
    "missing-ignores": "incomplete-ignore-observed",
    "missing-integrity": "unknown-until-integrity-verified",
    "lock-shape": "refused-unknown-lock-shape",
    "locked-hook": "hook-refusal-observed",
    "owner-amendment": "owner-amendment-required",
    "closed-task-history": "closed-history-refused",
    "cross-branch-drift": "identity-collision-observed",
    "same-banner-version-collision": "version-collision-refused",
    "workspace-metadata-quotes": "workspace-metadata-lock-accepted",
    "legacy-reader": historicalReader ? "observed-refusal" : "not-run",
    "custom-exports": "customized-bytes-observed",
  };
  if (!requiredOk) failureResult = "not-observed";
  const failureMatches = failureResult === expectedFailureResults[spec.failureMode];
  if (!requiredOk || !failureMatches) status = "failed";
  else if (spec.failureMode === "same-banner-version-collision") status = "refused";
  else if (spec.failureMode === "legacy-reader") status = "refused-or-unavailable";
  else if (checks.frozenIdentity.integrity === "missing" || checks.frozenIdentity.integrity === "unknown") status = "unknown";
  else status = "pass";

  return {
    id: spec.id,
    label: spec.label,
    consumerType: spec.type,
    source: pin.source,
    versionBanner: pin.version,
    fixture: {
      kind: options.mode === "installed" ? "installed-package" : "sanitized-local-fixture",
      pnpmShape,
      integrity,
      workspaceMetadata,
      customExports,
      missingIgnores,
      lockedTasks,
      failureMode: spec.failureMode,
    },
    checks,
    failureControl: { name: failureNames[spec.failureMode] ?? "unknown-control", result: failureResult },
    requiredAction: spec.failureMode === "same-banner-version-collision"
      ? "Keep 0392 and intermediate as separate immutable catalog entries; use the expected manifest and dist comparison to refuse unknown same-banner builds."
      : spec.failureMode === "legacy-reader"
        ? "Keep old operations pinned; do not dispatch outcome/conditional work to an old or missing reader."
        : "Preserve pinned profile, resolve locks/integrity/exports/hooks/owner amendments explicitly, and retest on a disposable copy.",
    retest: "Repeat upgrade check, frozen install identity, bulk JSON/API parity, preview parity, historical replay and rollback on a fresh disposable copy.",
    rollback: "Keep the original reviewed profile and evidence; restore only after proving the old reader can consume current records and preserving one writer version per Git common directory.",
    required: true,
    status,
  };
}

function readerCheck(sha, repoRoot, mutateReaderFixture) {
  const exists = run("git", ["cat-file", "-e", `${sha}^{commit}`], { cwd: repoRoot });
  if (exists.status !== 0) {
    return { ref: sha, status: "missing-reader", ordinaryAccepted: false, ordinaryLintAccepted: false, outcomeRefused: false, conditionalRefused: false, observedRefusal: false };
  }
  const work = mkdtempSync(join(tmpdir(), "apk-consumer-reader-"));
  try {
    const archive = run("git", ["--no-replace-objects", "archive", sha, "dist", "package.json"], { cwd: repoRoot });
    if (archive.status !== 0) return { ref: sha, status: "unavailable", ordinaryAccepted: false, ordinaryLintAccepted: false, outcomeRefused: false, conditionalRefused: false, observedRefusal: false };
    const reader = join(work, "reader");
    mkdirSync(reader);
    const untar = spawnSync("tar", ["-x", "-C", reader], { input: archive.stdout, timeout: 30000 });
    if (untar.status !== 0) return { ref: sha, status: "unavailable", ordinaryAccepted: false, ordinaryLintAccepted: false, outcomeRefused: false, conditionalRefused: false, observedRefusal: false };
    if (existsSync(join(repoRoot, "node_modules"))) symlinkSync(join(repoRoot, "node_modules"), join(reader, "node_modules"));
    const cli = join(reader, "dist", "cli", "index.js");
    const fixture = join(work, "fixture");
    mkdirSync(join(fixture, ".agentic"), { recursive: true });
    mkdirSync(join(fixture, ".tasks"), { recursive: true });
    writeFileSync(join(fixture, ".agentic/config.json"), "{}");
    writeFileSync(join(fixture, ".tasks/0001-ordinary.md"), card("0001", "todo", "none"));
    const sync = cliRun(cli, fixture, ["sync", "--write"]);
    if (sync.status !== 0) return { ref: sha, status: "unavailable", ordinaryAccepted: false, ordinaryLintAccepted: false, outcomeRefused: false, conditionalRefused: false, observedRefusal: false };
    const ordinary = cliRun(cli, fixture, ["tasks", "--all"]);
    const ordinaryLint = cliRun(cli, fixture, ["lint", "--json"]);
    const ordinaryLintAccepted = ordinaryLint.status === 0 && ordinaryLint.json?.hasErrors === false;
    writeFileSync(join(fixture, ".tasks/0001-ordinary.md"), card("0001", "todo", "none", "none", true));
    mutateReaderFixture?.("outcome", { directory: fixture, cli });
    const outcome = cliRun(cli, fixture, ["tasks", "--all"]);
    writeFileSync(join(fixture, ".tasks/0001-ordinary.md"), card("0001", "todo", "none"));
    writeFileSync(join(fixture, ".tasks/0002-conditional.md"), card("0002", "todo", "none", "0001:qualified"));
    mutateReaderFixture?.("conditional", { directory: fixture, cli });
    const conditional = cliRun(cli, fixture, ["lint", "--json"]);
    const conditionalNext = cliRun(cli, fixture, ["next-task"]);
    const conditionalFindings = JSON.stringify(conditional.json?.findings ?? []);
    const outcomeRefused = outcome.status !== 0 && /Outcome|Unsupported task section/i.test(`${outcome.stderr}${outcome.stdout}`);
    const conditionalRefused = ordinaryLintAccepted
      && conditional.status !== 0
      && conditionalFindings.includes("0001:qualified")
      && !conditionalNext.stdout.includes("Task: 0002");
    return {
      ref: sha,
      status: ordinary.status === 0 && ordinaryLintAccepted && outcomeRefused && conditionalRefused ? "observed-refusal" : "unexpected",
      ordinaryAccepted: ordinary.status === 0,
      ordinaryLintAccepted,
      outcomeRefused,
      conditionalRefused,
      observedRefusal: outcomeRefused && conditionalRefused,
      conditionalEvidence: conditionalFindings.includes("0001:qualified") ? "0001:qualified" : null,
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function identityFor(directory) {
  const manifestBytes = readFileSync(join(directory, "package.json"));
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  const dist = await hashDirectory(join(directory, "dist"));
  return {
    name: manifest.name, version: manifest.version,
    manifestSha256: sha256(manifestBytes), distSha256: dist.treeHash, fileCount: dist.fileCount,
  };
}

function probePackage(directory, cli, api) {
  const work = mkdtempSync(join(tmpdir(), "apk-consumer-probe-"));
  try {
    const fixture = join(work, "fixture");
    mkdirSync(join(fixture, ".agentic"), { recursive: true });
    mkdirSync(join(fixture, ".tasks", "archive"), { recursive: true });
    writeFileSync(join(fixture, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "Fixture", taskDirectory: ".tasks", docsDirectory: "docs" }));
    writeFileSync(join(fixture, "README.md"), "Probe.\n");
    writeFileSync(join(fixture, "package.json"), JSON.stringify({ name: "fixture", private: true, packageManager: "pnpm@12.31.0" }));
    writeFileSync(join(fixture, ".tasks/archive/0001-done.md"), card("0001", "done", "archive"));
    const version = cliRun(cli, fixture, ["--version"]);
    const inspect = cliRun(cli, fixture, ["tasks", "inspect", "--all", "--json"]);
    const probe = run(process.execPath, ["--input-type=module", "-e", `
      const api = await import(new URL("file://" + process.argv[1]).href);
      const result = await api.inspectTasks(process.argv[2], { all: true, include: ["deps"], level: 3 });
      console.log(JSON.stringify({ protocol: result.protocol, complete: result.complete, archived: result.inventory?.archived ?? null }));
    `, api, fixture], { cwd: fixture });
    const apiResult = parseJson(probe.stdout ?? "");
    const cliResult = inspect.json;
    const upgradeFixture = join(work, "upgrade");
    mkdirSync(join(upgradeFixture, ".agentic"), { recursive: true });
    mkdirSync(join(upgradeFixture, ".tasks", "archive"), { recursive: true });
    writeFileSync(join(upgradeFixture, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "Upgrade", taskDirectory: ".tasks", docsDirectory: "docs" }));
    writeFileSync(join(upgradeFixture, "README.md"), "Upgrade.\n");
    writeFileSync(join(upgradeFixture, "package.json"), JSON.stringify({ name: "upgrade-fixture", private: true, packageManager: "pnpm@12.31.0", dependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.6.12" } }));
    const upgrade = cliRun(cli, upgradeFixture, ["upgrade", "check", "--json"]);
    const manifest = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
    return {
      launcherObserved: version.status === 0 && version.stdout.trim() === `agentic-project-kit ${manifest.version}`,
      bulkClientJson: inspect.status === 0 && cliResult?.protocol === "apk-tasks-inspect-v1" && cliResult?.complete === true && cliResult?.inventory?.archived === 1,
      apiSubstitution: probe.status === 0 && apiResult?.protocol === "apk-tasks-inspect-v1" && apiResult?.complete === true,
      previewParity: inspect.status === 0 && probe.status === 0 && cliResult?.protocol === apiResult?.protocol,
      historicalReplay: inspect.status === 0 && cliResult?.inventory?.archived === 1,
      upgradeCheckObserved: upgrade.json?.protocol === "apk-upgrade-check-v1" || (upgrade.status === 0 && typeof upgrade.json?.readiness === "string"),
      upgradeReadiness: upgrade.json?.readiness ?? "unknown",
      exitCodes: { version: version.status, inspect: inspect.status, api: probe.status, upgrade: upgrade.status },
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export async function runQualification(options = {}) {
  const args = options.argv ?? process.argv.slice(2);
  if (args.includes("--only-scenario") && options.onlyScenario === undefined) {
    throw new Error("--only-scenario is not supported through the CLI; it is an internal test seam and cannot produce an accepted partial qualification.");
  }
  const installedIndex = args.indexOf("--installed");
  const installed = options.installed ?? (installedIndex >= 0 ? args[installedIndex + 1] : undefined);
  const mode = installed ? "installed" : "local";
  const flagValue = (name) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
  const breakFixture = options.breakFixture ?? flagValue("--break-fixture") ?? process.env.APK_QUALIFY_BREAK_FIXTURE;
  const onlyScenario = options.onlyScenario;
  const mutateFixture = options.mutateFixture;
  const mutateReaderFixture = options.mutateReaderFixture;
  const scratchBase = join(root, "tmp/apk/qualify-consumers");
  mkdirSync(scratchBase, { recursive: true });
  const scratch = mkdtempSync(join(scratchBase, "run-"));
  try {
    const packageDirectory = installed ? resolve(installed) : root;
    if (installed && !existsSync(join(packageDirectory, "package.json"))) {
      return {
        protocol, mode: "installed", accepted: false, authority: "none", hostedProof: false,
        package: null, expected: null, reasons: ["supplied package directory must contain package.json and dist/"], scenarios: [],
      };
    }
    const identity = await identityFor(packageDirectory);
    const localIdentity = installed ? await identityFor(root) : identity;
    const expectedManifest = flagValue("--expect-manifest") ?? localIdentity.manifestSha256;
    const expectedDist = flagValue("--expect-dist") ?? localIdentity.distSha256;
    if (installed && (identity.manifestSha256 !== expectedManifest || identity.distSha256 !== expectedDist)) {
      return {
        protocol, mode: "installed", accepted: false, authority: "none", hostedProof: false,
        package: identity, expected: { manifestSha256: expectedManifest, distSha256: expectedDist },
        reasons: ["supplied package manifest or dist differs from the expected build; a matching banner is insufficient"],
        scenarios: [],
      };
    }
    const cliPath = join(packageDirectory, "dist", "cli", "index.js");
    const apiPath = join(packageDirectory, "dist", "api", "v1.js");
    const probe = probePackage(packageDirectory, cliPath, apiPath);
    const allSpecs = scenarioSpecs();
    const specs = onlyScenario ? allSpecs.filter((spec) => spec.id === onlyScenario) : allSpecs;
    if (onlyScenario && specs.length === 0) throw new Error(`Unknown scenario: ${onlyScenario}`);
    const needsLocalReaders = mode !== "installed" && specs.some((spec) => spec.failureMode === "legacy-reader");
    const localReaders = needsLocalReaders ? [
      readerCheck("773b69aee32ba1882299dcc8db797da3dbfa6eaa", root, mutateReaderFixture),
      readerCheck("1fff11c9cc3984ecb2aa3dd58ceed97a2ddc31fa", root, mutateReaderFixture),
      readerCheck(run("git", ["rev-parse", "-q", "--verify", "v0.5.0^{commit}"], { cwd: root }).status === 0
        ? run("git", ["rev-parse", "v0.5.0^{commit}"], { cwd: root }).stdout.trim()
        : "missing-v0.5.0-tag", root, mutateReaderFixture),
    ] : [];
    const historicalReaders = mode === "installed" ? {
      status: "not-run",
      reason: "Full-history older-reader qualification is exercised in --local mode; installed mode verifies the supplied package and exercises the same consumer matrix.",
      readers: [],
    } : needsLocalReaders ? {
      status: localReaders.every((reader) => reader.status === "observed-refusal") ? "observed" : "incomplete",
      readers: localReaders,
    } : {
      status: "not-run",
      reason: "No legacy-reader scenario selected.",
      readers: [],
    };
    const legacyReader = historicalReaders.readers.find((reader) => reader.ref === "5a9e1a150a0715900942e60f47ae215b6fec07f8") ?? historicalReaders.readers[historicalReaders.readers.length - 1];
    const priorCliPath = mode === "installed" ? undefined : extractRefPackage("v0.6.12", scratch);
    const scenarios = [];
    for (const [index, spec] of specs.entries()) {
      const fixture = setupScenarioFixture({ scratch, spec, index: index + 1, packageDirectory, targetVersion: identity.version, cliPath });
      if (mutateFixture) await mutateFixture(fixture, spec);
      if (breakFixture === spec.id) {
        writeFileSync(join(fixture.dir, ".agentic", "config.json"), "{ broken fixture");
      }
      scenarios.push(await observeScenario(fixture, {
        mode, cliPath, apiPath, packageDirectory, targetVersion: identity.version, priorCliPath,
        historicalReader: spec.failureMode === "legacy-reader" ? legacyReader : undefined,
      }));
    }
    const control = onlyScenario ? null : createControl({ scratch, packageDirectory, cliPath });
    const scenarioExpected = (scenario) => scenario.status !== "failed"
      && scenario.failureControl.result !== "unexpected"
      && scenario.failureControl.result !== "not-observed"
      && (scenario.failureControl.result !== "not-run" || (mode === "installed" && scenario.consumerType === "legacy-0.5.0-reader"));
    const scenariosAccepted = (onlyScenario ? scenarios.length === 1 : scenarios.length === allSpecs.length)
      && scenarios.every(scenarioExpected);
    const readersAccepted = mode === "installed"
      ? historicalReaders.status === "not-run"
      : needsLocalReaders ? historicalReaders.status === "observed" : true;
    const accepted = probe.launcherObserved && probe.bulkClientJson && probe.apiSubstitution && probe.previewParity && probe.historicalReplay
      && scenariosAccepted
      && readersAccepted
      && (control === null || control.status === "pass");
    const report = {
      protocol, mode, accepted, authority: "none", localFixture: !installed, installedPackage: Boolean(installed),
      repacked: false, package: identity, expected: { manifestSha256: expectedManifest, distSha256: expectedDist },
      probe, scenarios, scenarioCount: scenarios.length, control,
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
        "Installed mode records the pinned prior-package rollback read as not-run because it does not extract old packages from local Git history.",
      ],
    };
    return report;
  } finally {
    if (process.env.APK_KEEP_QUALIFY_SCRATCH !== "1") rmSync(scratch, { recursive: true, force: true });
  }
}

async function main() {
  try {
    const report = await runQualification();
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.accepted ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
