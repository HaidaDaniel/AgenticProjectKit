import { execFile, spawn } from "node:child_process";
import { chmod, cp, lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { projectCapacity } from "../core/workspaces/capacity.js";
import test, { before, after } from "node:test";
import ts from "typescript";

import { readCliVersion } from "./version.js";
import { apkIdentityForPackage } from "../core/tasks/apk-verification.js";
import { DEFAULT_AGENT_POLICY, renderLegacyAgentExportFile } from "../core/exporters/index.js";
import { resolveWorkerRoleFromGate, startWork } from "../core/work/index.js";
import { createWorkerPackage, parseWorkerPackage, parseWorkerResult, serializeWorkerPackage, WORKER_AUTHORITY_CHARACTERS, WORKER_ROLES } from "../core/work/contract.js";
import { EXECUTION_ROLES } from "../core/execution/index.js";
import {
  assessWorkspaceRun,
  assessWorkspaceSafety,
  createWorkspace,
  listCommonGitWorktreeInventory,
  listWorkspaceStatuses,
  parseGitWorktreePorcelain,
  removeWorkspace,
  workspaceRecordPath,
  WORKSPACE_MARKER_FILE,
  WORKTREE_INVENTORY_PROTOCOL,
  type WorkspaceRecord,
} from "../core/workspaces/index.js";
import { acquireTaskReservation, forceReleaseTaskReservation, releaseTaskReservation } from "../core/workspaces/reservations.js";
import { appendTaskEvidence, captureTaskEvidenceSubject, parseTaskContractSnapshot, parseTaskMarkdown, projectTaskGateJson, taskContractHash, taskContractSnapshot, type TaskCompletionGateResult, type TaskEvidenceCandidateSubject } from "../core/tasks/index.js";
import { reviewFindingStrings } from "../core/tasks/evidence.js";
import {
  PUBLIC_COMMANDS,
  renderCliHelp,
  renderCliReferenceSection,
  validateCliReference,
} from "./command-registry.js";

const execFileAsync = promisify(execFile);
const CLI_PATH = join(process.cwd(), "src/cli/index.ts");
const TSX_LOADER = pathToFileURL(join(process.cwd(), "node_modules/tsx/dist/loader.mjs")).href;
let freshCliPath: string;
let freshCliDirectory: string | undefined;

before(async () => {
  // The full suite shares one compiler/output with its CLI subprocesses so
  // coverage never merges incompatible tsc and tsx function ranges.
  if (import.meta.url.endsWith("/cli.test.js")) {
    freshCliPath = fileURLToPath(new URL("./index.js", import.meta.url));
    return;
  }
  const cache = join(process.cwd(), "node_modules/.cache");
  await mkdir(cache, { recursive: true });
  freshCliDirectory = await mkdtemp(join(cache, "apk-cli-tests-"));
  const output = join(freshCliDirectory, "dist");
  await writeFile(join(freshCliDirectory, "package.json"), await readFile(join(process.cwd(), "package.json")));
  await execFileAsync(process.execPath, [
    join(process.cwd(), "node_modules/typescript/bin/tsc"),
    "-p", join(process.cwd(), "tsconfig.build.json"),
    "--outDir", output, "--sourceMap", "--inlineSources",
  ]);
  await cp(join(process.cwd(), "src/core/templates"), join(output, "core/templates"), {
    recursive: true,
    filter: async (path) => (await stat(path)).isDirectory() || path.endsWith(".hbs"),
  });
  freshCliPath = join(output, "cli/index.js");
});

after(async () => {
  if (freshCliDirectory) {
    await rm(freshCliDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
});

interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function runCli(
  args: readonly string[],
  cwd = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
  source = false,
): Promise<CliResult> {
  try {
    const entrypoint = source
      ? ["--import", TSX_LOADER, CLI_PATH]
      : ["--enable-source-maps", freshCliPath];
    const result = await execFileAsync(process.execPath, [...entrypoint, ...args], {
      cwd,
      // Parity smoke uses tsx's different source-map ranges. Instrumenting that
      // alternate build invents duplicate, uncalled handler functions when c8
      // merges it with tsc coverage. The fresh CLI integration build measures
      // those same source handlers through all the actual behavioral scenarios.
      env: source ? { ...env, NODE_V8_COVERAGE: undefined } : env,
    });

    return {
      exitCode: 0,
      stdout: result.stdout,
      stderr: result.stderr,
    };
  } catch (error: unknown) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      "stdout" in error &&
      "stderr" in error
    ) {
      return {
        exitCode: typeof error.code === "number" ? error.code : 1,
        stdout: String(error.stdout),
        stderr: String(error.stderr),
      };
    }

    throw error;
  }
}

async function withTempDirectory(
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-cli-"));

  try {
    await run(directory);
  } finally {
    await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
  }
}

test("CLI help lists implemented commands", async () => {
  const result = await runCli(["--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /^Command: apkit$/m);
  assert.match(result.stdout, /^Aliases: apk, agentic-project-kit$/m);
  assert.match(result.stdout, /apkit audit \[directory\]/);
  assert.match(result.stdout, /apkit analytics summary \[--month YYYY-MM\] \[--write\]/);
  assert.match(result.stdout, /apkit sync \[agent\] \[--write\]/);
  assert.match(result.stdout, /apkit status/);
  assert.match(result.stdout, /apkit doctor/);
  assert.match(result.stdout, /apkit quality detect \[directory\] \[--json\]/);
  assert.match(result.stdout, /apkit lint \[--json\]/);
  assert.match(result.stdout, /apkit perf exec --category <repo-tool\|test\|lint\|typecheck\|build\|git>/);
  assert.match(result.stdout, /apkit context <task-id> \[--level 1\|2\|3\] \[--budget <units>\]/);
  assert.match(result.stdout, /apkit prompt <agent> --task <task-id> \[--level 1\|2\|3\] \[--budget <units>\]/);
  assert.match(result.stdout, /apkit suggest-context/);
  assert.match(result.stdout, /apkit work <task-id>/);
  assert.match(result.stdout, /apkit resources \[--json\]/);
  assert.match(result.stdout, /apkit execution explain <task-id>/);
  assert.match(result.stdout, /apkit task deps <task-id>/);
  assert.match(result.stdout, /apkit tasks \[--all\] \[--state <state>\] \[--owner <agent-id>\]/);
  assert.doesNotMatch(result.stdout, /^\s+apk /m);
});

test("CLI help publishes worker v1 migration guidance while preserving invalid-usage errors", async () => {
  const mainHelp = await runCli(["--help"]);
  assert.equal(mainHelp.exitCode, 0);
  assert.match(mainHelp.stdout, /Worker v1 review migration \(after v0\.6\.6\): historical records remain readable\./);
  assert.match(mainHelp.stdout, /On a pass each optional finding or reason must be one line starting with 'advisory: '\./);
  assert.match(mainHelp.stdout, /null next role never marks a task done\./);

  const workHelp = await runCli(["work", "--help"]);
  assert.equal(workHelp.exitCode, 0);
  assert.match(workHelp.stdout, /apk work result <task-id>/);
  assert.match(workHelp.stdout, /Worker v1 migration \(after v0\.6\.6\):/);
  assert.match(workHelp.stdout, /Existing apk-worker-v1 packages, results, and historical evidence remain readable\./);
  assert.match(workHelp.stdout, /`advisory: `/);
  assert.match(workHelp.stdout, /duplicate or conflicting options are rejected without a verdict/);

  const reviewHelp = await runCli(["review", "--help"]);
  assert.equal(reviewHelp.exitCode, 0);
  assert.match(reviewHelp.stdout, /Usage: apk review <task-id> --reviewer <reviewer-id> --review-run/);
  assert.match(reviewHelp.stdout, /Review v1 migration \(after v0\.6\.6\):/);
  assert.match(reviewHelp.stdout, /pass its exact review run ID to --review-run/);
  assert.match(reviewHelp.stdout, /never relabel a blocker as advisory/);

  // Usage errors keep the original synopsis and do not append the help-only migration note.
  const invalidWork = await runCli(["work"]);
  assert.equal(invalidWork.exitCode, 1);
  assert.match(invalidWork.stderr, /Usage:\n  apk work <task-id>/);
  assert.doesNotMatch(invalidWork.stderr, /Worker v1 migration/);
  const invalidReview = await runCli(["review", "--reviewer", "codex-reviewer", "--prompt"]);
  assert.equal(invalidReview.exitCode, 1);
  assert.match(invalidReview.stderr, /Usage: apk review <task-id> --reviewer <reviewer-id> --prompt/);
  assert.doesNotMatch(invalidReview.stderr, /Review v1 migration/);
});

test("installed-style CLI records an opt-in performance session and wrapped tool", async () => {
  await withTempDirectory(async (directory) => {
    const started = await runCli(["perf", "start", "--label", "cli-smoke"], directory);
    assert.equal(started.exitCode, 0);
    const status = await runCli(["perf", "status"], directory);
    assert.equal(status.exitCode, 0);
    assert.match(status.stdout, /Performance session active/);
    const wrapped = await runCli([
      "perf", "exec", "--category", "test", "--", process.execPath, "-e", "process.exit(0)",
    ], directory);
    assert.equal(wrapped.exitCode, 0);
    const stopped = await runCli(["perf", "stop"], directory);
    assert.equal(stopped.exitCode, 0);
    const report = await runCli(["perf", "report", "--json"], directory);
    assert.equal(report.exitCode, 0);
    const parsed = JSON.parse(report.stdout) as { schemaVersion: number; invocationCount: number; wrappedToolCount: number };
    assert.equal(parsed.schemaVersion, 2);
    assert.ok(parsed.invocationCount >= 2);
    assert.ok(parsed.wrappedToolCount >= 1);
    const trace = await readFile(join(directory, ".agentic/perf/trace.jsonl"), "utf8");
    assert.doesNotMatch(trace, /process\.exit\(0\)/);
  });
});

test("CLI skills list, show, preview, apply, and protect customized project files", async () => {
  await withTempDirectory(async (directory) => {
    const list = await runCli(["skills", "list", "--json"], directory);
    assert.equal(list.exitCode, 0, `${list.stdout}${list.stderr}`);
    const listed = JSON.parse(list.stdout) as { skills: Array<{ id: string; source: string; destination: string }> };
    assert.ok(listed.skills.some((skill) => skill.id === "apk-task-author"));
    assert.ok(listed.skills.every((skill) => skill.source.endsWith("/SKILL.md.hbs")));

    const shown = await runCli(["skills", "show", "apk-task-author"], directory);
    assert.equal(shown.exitCode, 0, `${shown.stdout}${shown.stderr}`);
    assert.match(shown.stdout, /Source: core\/templates\/skills\/apk-task-author\/SKILL\.md\.hbs/);
    assert.match(shown.stdout, /^---\nname: apk-task-author\n/m);
    assert.doesNotMatch(shown.stdout, /\{\{|\}\}/);

    const destination = join(directory, ".agents/skills/apk-task-author/SKILL.md");
    const preview = await runCli(["skills", "materialize", "apk-task-author"], directory);
    assert.equal(preview.exitCode, 0, `${preview.stdout}${preview.stderr}`);
    assert.match(preview.stdout, /Status: create/);
    await assert.rejects(stat(destination), { code: "ENOENT" });

    const applied = await runCli(["skills", "materialize", "apk-task-author", "--apply"], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);
    assert.match(applied.stdout, /Wrote project-local skill/);

    const repeated = await runCli(["skills", "materialize", "apk-task-author", "--apply", "--json"], directory);
    assert.equal(repeated.exitCode, 0, `${repeated.stdout}${repeated.stderr}`);
    assert.equal(JSON.parse(repeated.stdout).status, "no-op");

    await writeFile(destination, "customized by project\n", "utf8");
    const conflict = await runCli(["skills", "materialize", "apk-task-author", "--apply"], directory);
    assert.equal(conflict.exitCode, 1);
    assert.match(conflict.stdout, /Status: customized-conflict/);
    assert.equal(await readFile(destination, "utf8"), "customized by project\n");

    const forced = await runCli(["skills", "materialize", "apk-task-author", "--apply", "--force", "--json"], directory);
    assert.equal(forced.exitCode, 0, `${forced.stdout}${forced.stderr}`);
    assert.equal(JSON.parse(forced.stdout).status, "update");
    assert.match(await readFile(destination, "utf8"), /^---\nname: apk-task-author\n/);
  });
});

test("committed CLI help and init output match their source surfaces", async () => {
  const compiledCli = join(process.cwd(), "dist/cli/index.js");
  const sourceHelp = await runCli(["--help"], process.cwd(), process.env, true);
  const compiledHelp = await execFileAsync(process.execPath, [compiledCli, "--help"]);
  assert.equal(compiledHelp.stdout, sourceHelp.stdout);

  await withTempDirectory(async (directory) => {
    const sourceProject = join(directory, "source-project");
    const compiledProject = join(directory, "compiled-project");
    const sourceInit = await runCli(["init", sourceProject], directory, process.env, true);
    assert.equal(sourceInit.exitCode, 0, `${sourceInit.stdout}${sourceInit.stderr}`);
    await execFileAsync(process.execPath, [compiledCli, "init", compiledProject], { cwd: directory });

    const sourceRequirements = await readFile(join(sourceProject, "docs/product/requirements.md"), "utf8");
    const compiledRequirements = await readFile(join(compiledProject, "docs/product/requirements.md"), "utf8");
    const sourceAsset = await readFile(join(process.cwd(), "src/core/templates/minimal-docs/product-requirements.md.hbs"), "utf8");
    const compiledAsset = await readFile(join(process.cwd(), "dist/core/templates/minimal-docs/product-requirements.md.hbs"), "utf8");

    assert.equal(compiledAsset, sourceAsset);
    assert.equal(compiledRequirements, sourceRequirements);
    assert.match(compiledRequirements, /^# Product Requirements/m);
    assert.doesNotMatch(compiledRequirements, /Agentic Project Kit/);
  });
});

test("CLI command registry keeps help and the public reference aligned", async () => {
  const help = await runCli(["--help"]);
  assert.equal(help.exitCode, 0);
  assert.equal(help.stdout, `${renderCliHelp()}\n`);

  const documentation = await readFile(join(process.cwd(), "docs/cli-commands.md"), "utf8");
  assert.deepEqual(validateCliReference(documentation), []);

  const firstCommand = PUBLIC_COMMANDS.flatMap((entry) => entry.variants)[0];
  assert.ok(firstCommand);
  const referenceLine = `- \`apkit ${firstCommand.usage}\` - ${firstCommand.description}`;
  assert.ok(documentation.includes(referenceLine));

  const missingReference = documentation.replace(`${referenceLine}\n`, "");
  assert.deepEqual(validateCliReference(missingReference), [
    "CLI command reference is missing or stale; update the generated command reference block from the CLI registry.",
  ]);

  const staleReference = documentation.replace(referenceLine, `${referenceLine} (stale)`);
  assert.deepEqual(validateCliReference(staleReference), [
    "CLI command reference is missing or stale; update the generated command reference block from the CLI registry.",
  ]);

  assert.ok(renderCliReferenceSection().includes(referenceLine));
});


test("package CLI aliases retain the same entrypoint", async () => {
  const packageJson = JSON.parse(await readFile(join(process.cwd(), "package.json"), "utf8")) as {
    bin: Record<string, string>;
  };

  assert.equal(packageJson.bin.apkit, "dist/cli/index.js");
  assert.equal(packageJson.bin.apk, packageJson.bin.apkit);
  assert.equal(packageJson.bin["agentic-project-kit"], packageJson.bin.apkit);
});

test("real CLI dispatch reaches every public command handler", async () => {
  for (const entry of PUBLIC_COMMANDS) {
    const result = await runCli([entry.command, "--help"]);
    assert.equal(result.exitCode, 0, `${entry.command}: ${result.stdout}${result.stderr}`);
    assert.match(result.stdout, /Usage:/);
    assert.equal(result.stderr, "");
  }
});

test("real CLI preserves empty help, short help, and unknown-command exit streams", async () => {
  for (const args of [[], ["-h"]]) {
    const result = await runCli(args);
    assert.equal(result.exitCode, 0);
    assert.equal(result.stdout, `${renderCliHelp()}\n`);
    assert.equal(result.stderr, "");
  }
  const unknown = await runCli(["not-a-public-command"]);
  assert.equal(unknown.exitCode, 1);
  assert.equal(unknown.stdout, "");
  assert.match(unknown.stderr, /Unknown command: not-a-public-command/);
  assert.match(unknown.stderr, /apkit --help/);
});

test("CLI execution explains stable profile routing and explicit override", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({
      executionProfile: "constrained",
      resources: {
        models: [{ id: "model-a", contextLimit: 32000, roles: ["implementation"] }],
        harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
        workers: [
          {
            id: "local-a", modelId: "model-a", harnessId: "harness-a", location: "local",
            billingMode: "free", costClass: "local-free", availability: "available", capacity: 1,
            capabilities: { roles: ["implementation"], contextLimit: 16000, workerProtocols: ["apk-worker-v1"] },
          },
          {
            id: "frontier-a", modelId: "model-a", harnessId: "harness-a", location: "remote",
            billingMode: "subscription", costClass: "scarce-frontier", availability: "available", capacity: 1,
            capabilities: { roles: ["implementation"], contextLimit: 32000, workerProtocols: ["apk-worker-v1"] },
          },
        ],
      },
    }), "utf8");
    await writeFile(join(directory, ".tasks/0001-task.md"), buildTaskMarkdown("0001", "Task", "todo").replace("Risk: low", "Risk: medium"), "utf8");

    const local = await runCli(["execution", "explain", "0001", "--role", "implementation", "--complexity", "simple", "--json"], directory);
    assert.equal(local.exitCode, 0, `${local.stdout}${local.stderr}`);
    assert.equal(JSON.parse(local.stdout).resourceId, "local-a");

    const override = await runCli(["execution", "explain", "0001", "--role", "implementation", "--resource", "frontier-a", "--json"], directory);
    assert.equal(override.exitCode, 0, `${override.stdout}${override.stderr}`);
    const payload = JSON.parse(override.stdout) as { resourceId?: string; override?: { resourceId?: string } };
    assert.equal(payload.resourceId, "frontier-a");
    assert.equal(payload.override?.resourceId, "frontier-a");
  });
});




test("CLI resources renders a stable read-only registry in human and JSON forms", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({
      schemaVersion: 2,
      resources: {
        models: [{ id: "model-a", roles: ["implement"] }],
        harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "worker-a",
          modelId: "model-a",
          harnessId: "harness-a",
          location: "local",
          billingMode: "free",
          costClass: "local-free",
          availability: "available",
          capacity: 1,
          capabilities: { roles: ["implement"] },
        }],
      },
    }), "utf8");

    const human = await runCli(["resources"], directory);
    assert.equal(human.exitCode, 0, `${human.stdout}${human.stderr}`);
    assert.match(human.stdout, /Resource registry \(read-only\)/);
    assert.match(human.stdout, /worker worker-a model=model-a harness=harness-a/);

    const machine = await runCli(["resources", "--json"], directory);
    assert.equal(machine.exitCode, 0, `${machine.stdout}${machine.stderr}`);
    const payload = JSON.parse(machine.stdout) as { workers: Array<{ id: string; occupied: number }> };
    assert.deepEqual(payload.workers.map((worker) => worker.id), ["worker-a"]);
    assert.equal(payload.workers[0]?.occupied, 0);
  });
});

test("CLI resources detect reports a deterministic read-only inventory", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({
      schemaVersion: 2,
      resources: {
        models: [{ id: "model-a", roles: ["implementation"] }],
        harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "worker-a",
          modelId: "model-a",
          harnessId: "harness-a",
          location: "local",
          billingMode: "free",
          costClass: "local-free",
          availability: "available",
          capacity: 1,
          capabilities: { roles: ["implementation"] },
        }],
      },
    }), "utf8");
    await writeFile(join(directory, "CLAUDE.md"), "@AGENTS.md\n", "utf8");

    const first = await runCli(["resources", "detect", "--json"], directory);
    assert.equal(first.exitCode, 0, `${first.stdout}${first.stderr}`);
    const inventory = JSON.parse(first.stdout) as { fingerprint: string; resources: Array<{ id: string; kind: string }> };
    assert.ok(inventory.resources.some((resource) => resource.id === "worker-a" && resource.kind === "worker"));
    assert.ok(inventory.resources.some((resource) => resource.id === "claude" && resource.kind === "harness"));
    assert.doesNotMatch(first.stdout, /apiKey|secret|password/i);

    const second = await runCli(["resources", "detect", "--json"], directory);
    const secondInventory = JSON.parse(second.stdout) as { fingerprint: string };
    assert.equal(inventory.fingerprint, secondInventory.fingerprint);
  });
});


test("CLI execution calibrate validates and applies a recommendation", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({
      schemaVersion: 2,
      executionOverrides: { resourceId: "worker-a", allowProfileBypass: true },
      resources: {
        models: [{ id: "model-a", roles: ["implementation"] }],
        harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "worker-a",
          modelId: "model-a",
          harnessId: "harness-a",
          location: "local",
          billingMode: "free",
          costClass: "local-free",
          availability: "available",
          capacity: 1,
          capabilities: { roles: ["implementation"] },
        }],
      },
    }), "utf8");

    const pkg = await runCli(["execution", "calibrate", "--json"], directory);
    assert.equal(pkg.exitCode, 0, `${pkg.stdout}${pkg.stderr}`);
    assert.match(pkg.stdout, /apk-calibration-v1/);

    const valid = JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "worker-a" },
      planner: "codex",
    });
    const applied = await runCli(["execution", "calibrate", "--recommendation", valid, "--apply"], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);
    const config = JSON.parse(await readFile(join(directory, ".agentic/config.json"), "utf8")) as {
      executionOverrides?: { resourceId?: string };
      executionCalibration?: { profile?: string };
    };
    assert.equal(config.executionOverrides?.resourceId, "worker-a");
    assert.equal(config.executionCalibration?.profile, "constrained");

    const idempotent = await runCli(["execution", "calibrate", "--recommendation", valid, "--apply"], directory);
    assert.match(idempotent.stdout, /unchanged/);

    const rejected = await runCli([
      "execution", "calibrate",
      "--recommendation",
      JSON.stringify({
        protocol: "apk-calibration-v1-result",
        profile: "constrained",
        routes: { implementation: "ghost" },
        planner: "codex",
      }),
    ], directory);
    assert.equal(rejected.exitCode, 1);
    assert.match(rejected.stdout, /unknown worker/);
  });
});















test("CLI attention and workers project semantic state without live process claims", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({
      schemaVersion: 2,
      resources: {
        models: [{ id: "model-a", roles: ["implementation"] }],
        harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
        workers: [
          {
            id: "worker-a",
            modelId: "model-a",
            harnessId: "harness-a",
            location: "local",
            billingMode: "free",
            costClass: "local-free",
            availability: "available",
            capacity: 1,
            occupied: 0,
            capabilities: { roles: ["implementation"] },
          },
          {
            id: "worker-b",
            modelId: "model-a",
            harnessId: "harness-a",
            location: "local",
            billingMode: "free",
            costClass: "standard",
            availability: "available",
            capacity: 2,
            occupied: 1,
            capabilities: { roles: ["implementation"] },
          },
          {
            id: "worker-c",
            modelId: "model-a",
            harnessId: "harness-a",
            location: "remote",
            billingMode: "free",
            costClass: "scarce-frontier",
            availability: "unavailable",
            capacity: 1,
            occupied: 0,
            capabilities: { roles: ["review"] },
          },
          {
            id: "worker-d",
            modelId: "model-a",
            harnessId: "harness-a",
            location: "local",
            billingMode: "free",
            costClass: "local-free",
            availability: "available",
            capacity: 1,
            occupied: 1,
            capabilities: { roles: ["implementation"] },
          },
        ],
      },
    }), "utf8");
    await writeFile(
      join(directory, ".tasks", "0001-task.md"),
      buildTaskMarkdown("0001", "Task", "doing", "codex-a"),
      "utf8",
    );

    const workers = await runCli(["workers", "--json"], directory);
    assert.equal(workers.exitCode, 0, `${workers.stdout}${workers.stderr}`);
    const workerPayload = JSON.parse(workers.stdout) as {
      workers: Array<{ id: string; state: string; capacity: number }>;
    };
    const stateById = Object.fromEntries(workerPayload.workers.map((worker) => [worker.id, worker.state]));
    assert.equal(stateById["worker-a"], "ready");
    assert.equal(stateById["worker-b"], "ready");
    assert.equal(stateById["worker-c"], "unavailable");
    assert.equal(stateById["worker-d"], "busy");
    assert.doesNotMatch(workers.stdout, /pid|process|terminal|ssh/i);

    const attention = await runCli(["attention", "--json"], directory);
    assert.equal(attention.exitCode, 0, `${attention.stdout}${attention.stderr}`);
    const attentionPayload = JSON.parse(attention.stdout) as {
      items: Array<{ taskId: string; priority: string; assurance: string; assuranceStatus: string; runs: number }>;
    };
    const item = attentionPayload.items.find((entry) => entry.taskId === "0001");
    assert.ok(item);
    assert.ok(["satisfied", "unavailable", "not-required"].includes(item.assuranceStatus));
    assert.equal(typeof item.runs, "number");

    const reread = await runCli(["attention", "--json"], directory);
    assert.equal(attention.stdout, reread.stdout);
  });
});

interface AttentionReviewScenario {
  name: string;
  reviews?: number;
  outcome?: "pass" | "changes_requested";
  stale?: boolean;
  noReview?: boolean;
  frontier?: boolean;
  missingVerification?: boolean;
  malformed?: boolean;
  unreadableSessions?: boolean;
  blocked?: boolean;
  decision?: "current-accept" | "stale-accept" | "grant" | "changes-required";
  needsHuman: boolean;
  assurance: string;
  escalation: boolean;
  action: RegExp;
}

const attentionReviewScenarios: AttentionReviewScenario[] = [
  { name: "missing review", needsHuman: false, assurance: "unavailable", escalation: true, action: /request independent review/ },
  { name: "blocked missing review", blocked: true, needsHuman: false, assurance: "unavailable", escalation: true, action: /resolve:|blockers/ },
  { name: "blocked exhausted review budget", blocked: true, reviews: 8, outcome: "changes_requested", needsHuman: true, assurance: "unavailable", escalation: false, action: /human escalation/ },
  { name: "blocked frontier budget at cap", blocked: true, reviews: 1, frontier: true, outcome: "changes_requested", needsHuman: true, assurance: "unavailable", escalation: false, action: /human escalation/ },
  { name: "stale review", reviews: 1, stale: true, needsHuman: false, assurance: "unavailable", escalation: true, action: /request independent review/ },
  { name: "changes requested", reviews: 1, outcome: "changes_requested", needsHuman: false, assurance: "unavailable", escalation: false, action: /run fixer/ },
  { name: "exhausted nonpassing review", reviews: 8, outcome: "changes_requested", needsHuman: true, assurance: "unavailable", escalation: false, action: /operator decision with apk task decision 0001/ },
  { name: "exhausted stale review", reviews: 8, stale: true, needsHuman: true, assurance: "unavailable", escalation: true, action: /operator decision/ },
  { name: "explicit frontier policy approval", reviews: 1, frontier: true, outcome: "changes_requested", needsHuman: true, assurance: "unavailable", escalation: false, action: /explicit operator policy change/ },
  { name: "review not required", noReview: true, missingVerification: true, needsHuman: false, assurance: "not-required", escalation: false, action: /run verification/ },
  { name: "passing review with verification blocker", reviews: 1, missingVerification: true, needsHuman: false, assurance: "satisfied", escalation: false, action: /run verification/ },
  { name: "unknown journal with operator keywords", malformed: true, needsHuman: false, assurance: "unavailable", escalation: true, action: /inspect task 0001 evidence.*retry attention/ },
  { name: "unknown session usage", unreadableSessions: true, needsHuman: false, assurance: "unavailable", escalation: true, action: /inspect task 0001 evidence.*retry attention/ },
  { name: "passing at total cap with another blocker", reviews: 8, missingVerification: true, needsHuman: false, assurance: "satisfied", escalation: false, action: /run verification/ },
  { name: "passing at frontier cap with another blocker", reviews: 1, frontier: true, missingVerification: true, needsHuman: false, assurance: "satisfied", escalation: false, action: /run verification/ },
  { name: "passing after total overrun", reviews: 9, needsHuman: true, assurance: "satisfied", escalation: false, action: /operator policy change/ },
  { name: "passing after frontier overrun", reviews: 2, frontier: true, needsHuman: true, assurance: "satisfied", escalation: false, action: /operator policy change/ },
  { name: "budget blocker omitted from bounded list", reviews: 8, stale: true, missingVerification: true, needsHuman: true, assurance: "unavailable", escalation: true, action: /operator decision/ },
  { name: "current acceptance with other blocker", reviews: 8, stale: true, decision: "current-accept", missingVerification: true, needsHuman: false, assurance: "unavailable", escalation: true, action: /run verification/ },
  { name: "stale acceptance cannot reopen budget", reviews: 8, stale: true, decision: "stale-accept", needsHuman: true, assurance: "unavailable", escalation: true, action: /operator decision/ },
  { name: "current grant reopens review budget", reviews: 8, stale: true, decision: "grant", needsHuman: false, assurance: "unavailable", escalation: true, action: /request independent review/ },
  { name: "operator requests changes", reviews: 1, decision: "changes-required", needsHuman: false, assurance: "satisfied", escalation: false, action: /run fixer/ },
];

for (const scenario of attentionReviewScenarios) {
  test(`CLI attention operator boundary: ${scenario.name}`, async (t) => {
    await withTempDirectory(async (directory) => {
      const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
      await git("init", "--quiet");
      await git("config", "user.name", "Fixture");
      await git("config", "user.email", "fixture@example.test");
      await mkdir(join(directory, ".tasks"));
      await writeFile(join(directory, ".gitignore"), ".agentic/\n");
      const checks = Array.from({ length: scenario.name.includes("bounded list") ? 12 : 1 }, (_, index) => ({
        id: `check-${index}`, type: "automated", required: true,
        environment: "local", profile: "report", command: "node --version", evidence: "synthetic report",
      }));
      const markdown = buildTaskMarkdown("0001", "Attention review fixture", "todo")
        .replace("Risk: low", "Risk: medium")
        .replace("Tags: none", scenario.noReview ? "Tags: none" : "Tags: worker")
        .replace("- .tasks/0001-task.md", "- example.txt")
        .replace("## Verification commands\n\n- pnpm test", `## Verification\n\n${checks.map((check) => `- \`${JSON.stringify(check)}\``).join("\n")}`);
      const taskPath = join(directory, ".tasks/0001-task.md");
      await writeFile(taskPath, markdown);
      await git("add", ".gitignore", ".tasks/0001-task.md");
      await git("commit", "--quiet", "-m", "synthetic fixture");
      for (const id of ["fixture-owner", "fixture-reviewer"]) {
        const registered = await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "fixture"], directory);
        assert.equal(registered.exitCode, 0, registered.stderr);
      }
      const claim = await runCli(["claim", "0001", "--owner", "fixture-owner"], directory);
      assert.equal(claim.exitCode, 0, claim.stderr);
      const verified = await runCli(["task", "verify", "0001", "--owner", "fixture-owner"], directory);
      assert.equal(verified.exitCode, 0, verified.stdout + verified.stderr);
      if (scenario.blocked) {
        const blocked = await runCli(["block", "0001", "--owner", "fixture-owner"], directory);
        assert.equal(blocked.exitCode, 0, blocked.stderr);
      }
      const journalPath = join(directory, ".agentic/evidence.jsonl");
      const initial = (await readFile(journalPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
      const subject = initial[0].subject;
      const records = scenario.missingVerification ? [] : [...initial];
      // These are synthetic records in disposable repositories, never repository evidence.
      for (let index = 0; index < (scenario.reviews ?? 0); index++) {
        const runId = `review-fixture-${index}`;
        records.push({
          id: `evidence-fixture-${index}`, taskId: "0001", runId, agent: "fixture-reviewer",
          gateEligible: true, type: "review", result: scenario.outcome ?? "pass",
          reviewer: "fixture-reviewer", findings: ["Synthetic review"],
          time: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
          subject: { ...subject, runId, ...(scenario.stale ? { candidateId: "candidate:other" } : {}) },
          ...(scenario.frontier ? { resourceId: "fixture-frontier", resourceCostClass: "scarce-frontier" } : {}),
        });
      }
      if (scenario.decision) {
        const runId = "decision-fixture";
        records.push({
          id: "evidence-decision-fixture", taskId: "0001", runId, agent: "fixture-owner",
          gateEligible: true, type: "human-decision", result: scenario.decision === "changes-required" ? "changes_requested" : "pass", actor: "fixture-operator",
          trustModel: "operator-asserted", time: "2026-02-01T00:00:00.000Z",
          decision: scenario.decision === "grant" ? "grant-review-passes" : scenario.decision === "changes-required" ? "changes-required" : "accept-current",
          ...(scenario.decision === "grant" ? { reviewBudgetGrant: 2 } : scenario.decision === "changes-required" ? {} : { resolvedBlocker: "review-budget-exhausted" }),
          subject: { ...subject, runId, ...(scenario.decision === "stale-accept" ? { candidateId: "candidate:other" } : {}) },
        });
      }
      await writeFile(journalPath, scenario.malformed ? "operator approval required; review budget exhausted\n" : records.map((record) => JSON.stringify(record)).join("\n") + "\n");
      if (scenario.unreadableSessions) {
        await mkdir(join(directory, ".agentic/sessions"), { recursive: true });
        await writeFile(join(directory, ".agentic/sessions/work"), "not a directory");
      }
      const attention = await runCli(["attention", "--json"], directory);
      assert.equal(attention.exitCode, 0, attention.stdout + attention.stderr);
      const item = JSON.parse(attention.stdout).items[0];
      t.diagnostic(JSON.stringify({ scenario: scenario.name, ...item }));
      assert.equal(item.needsHuman, scenario.needsHuman);
      assert.equal(item.assuranceStatus, scenario.assurance);
      assert.equal(item.reviewEscalation, scenario.escalation);
      assert.match(item.nextAction, scenario.action);
      if (scenario.name === "missing review") {
        assert.deepEqual(item.blockers, ["Missing independent review evidence."]);
        const gate = await runCli(["task", "gate", "0001"], directory);
        assert.equal(gate.exitCode, 1);
        assert.match(gate.stdout, /Missing independent review evidence/);
      }
      if (scenario.name.includes("bounded list")) {
        assert.equal(item.blockers.length, 8);
        assert.ok(item.blockers.every((blocker: string) => !/budget/.test(blocker)));
      }
      const status = await runCli(["status", "--detail"], directory);
      assert.equal(status.exitCode, 0, status.stderr);
      if (scenario.name === "blocked missing review") {
        assert.match(status.stdout, /Missing independent review evidence/);
        assert.match(status.stdout, /resolve: /);
      }
      if (scenario.blocked) {
        assert.match(status.stdout, /resolve: /);
        assert.match(item.nextAction, /^resolve: /);
        if (item.needsHuman) {
          assert.match(
            item.nextAction,
            /^resolve: .+; operator-only condition requires human escalation for \d+$/,
          );
        }
      }
    });
  });
}

interface SessionFixtureOptions {
  resourceId: string;
  role?: string;
  activated?: boolean;
  protocol?: string;
}

async function writeWorkerSession(
  directory: string,
  taskId: string,
  runId: string,
  options: SessionFixtureOptions,
): Promise<void> {
  const sessionDir = join(directory, ".agentic", "sessions", "work", taskId, runId);
  await mkdir(sessionDir, { recursive: true });
  await writeFile(join(sessionDir, "metadata.json"), `${JSON.stringify({
    protocol: options.protocol ?? "apk-worker-v1",
    taskId,
    runId,
    owner: "local-agent-0100",
    resourceId: options.resourceId,
    role: options.role ?? "implement",
    packageHash: "fixture",
  })}\n`, "utf8");
  if (options.activated !== false) {
    await writeFile(join(sessionDir, "activation.json"), `${JSON.stringify({
      protocol: "apk-worker-v1",
      taskId,
      runId,
      packageHash: "fixture",
      activatedAt: "2026-09-11T00:00:00.000Z",
    })}\n`, "utf8");
  }
}

test("CLI workers binds canonical sessions and fails closed on stale or orphaned runs", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const workers = [
      { id: "worker-a", costClass: "local-free", location: "local", availability: "available", capacity: 1, occupied: 0 },
      { id: "worker-b", costClass: "local-free", location: "local", availability: "available", capacity: 2, occupied: 0 },
      { id: "frontier", costClass: "scarce-frontier", location: "remote", availability: "available", capacity: 1, occupied: 1 },
      { id: "worker-d", costClass: "local-free", location: "local", availability: "available", capacity: 1, occupied: 0 },
      { id: "worker-e", costClass: "local-free", location: "local", availability: "available", capacity: 1, occupied: 0 },
      { id: "worker-f", costClass: "local-free", location: "local", availability: "available", capacity: 1, occupied: 0 },
      { id: "worker-g", costClass: "local-free", location: "local", availability: "available", capacity: 3, occupied: 0 },
      { id: "worker-u", costClass: "standard", location: "remote", availability: "unavailable", capacity: 1, occupied: 0 },
    ].map((worker) => ({
      ...worker,
      modelId: "model-a",
      harnessId: "harness-a",
      billingMode: "free",
      capabilities: { roles: ["implementation", "review"] },
    }));
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
      schemaVersion: 2,
      resources: {
        models: [{ id: "model-a", roles: ["implementation", "review"] }],
        harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
        workers,
      },
    }), "utf8");

    for (const [id, state, owner] of [
      ["0001", "doing", "codex-a"],
      ["0002", "done", "archive"],
      ["0003", "doing", "codex-a"],
      ["0004", "doing", "codex-a"],
      ["0005", "doing", "codex-a"],
    ] as const) {
      await writeFile(join(directory, ".tasks", `${id}-task.md`), buildTaskMarkdown(id, "Task", state, owner), "utf8");
    }

    await writeWorkerSession(directory, "0001", "run-a1", { resourceId: "worker-a" });
    await writeWorkerSession(directory, "0002", "run-b1", { resourceId: "worker-b" });
    await writeWorkerSession(directory, "0003", "run-d1", { resourceId: "worker-d", activated: false });
    await writeWorkerSession(directory, "9999", "run-e1", { resourceId: "worker-e" });
    await writeWorkerSession(directory, "0005", "run-f1", { resourceId: "worker-f", protocol: "not-apk-worker-v1" });
    await writeWorkerSession(directory, "0004", "run-g1", { resourceId: "worker-g" });
    await writeWorkerSession(directory, "0004", "run-ghost", { resourceId: "ghost" });

    const result = await runCli(["workers", "--json"], directory);
    assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
    const payload = JSON.parse(result.stdout) as {
      workers: Array<{
        id: string;
        state: string;
        capacity: number;
        occupied: number;
        declaredOccupied: number;
        remainingSlots: number;
        capabilities: string[];
        currentTaskId?: string;
        currentRunId?: string;
        stateReason: string;
      }>;
      diagnostics: string[];
    };
    const byId = Object.fromEntries(payload.workers.map((worker) => [worker.id, worker]));

    assert.equal(byId["worker-a"]?.state, "busy");
    assert.equal(byId["worker-a"]?.currentTaskId, "0001");
    assert.equal(byId["worker-a"]?.currentRunId, "run-a1");
    assert.equal(byId["worker-a"]?.remainingSlots, 0);
    assert.deepEqual(byId["worker-a"]?.capabilities, ["implementation", "review"]);

    assert.equal(byId["worker-b"]?.state, "ready", "a completed run must not permanently occupy a worker");
    assert.equal(byId["worker-b"]?.remainingSlots, 2);

    assert.equal(byId["frontier"]?.state, "busy");
    assert.equal(byId["worker-b"]?.state, "ready", "a local worker stays usable while a scarce frontier worker is occupied");

    assert.equal(byId["worker-d"]?.state, "unknown", "an unactivated session must not report ready");
    assert.equal(byId["worker-e"]?.state, "unknown", "an orphaned session must not report ready");
    assert.equal(byId["worker-f"]?.state, "unknown", "a malformed session identity must not report ready");
    assert.equal(byId["worker-g"]?.state, "busy");
    assert.equal(byId["worker-g"]?.remainingSlots, 2);
    assert.equal(byId["worker-u"]?.state, "unavailable");

    assert.ok(payload.diagnostics.some((diagnostic) => /stale\/orphaned/.test(diagnostic)));
    assert.ok(payload.diagnostics.some((diagnostic) => /unconfigured resource ghost/.test(diagnostic)));
    assert.doesNotMatch(result.stdout, /pid|process|terminal|ssh/i);

    const human = await runCli(["workers"], directory);
    assert.equal(human.exitCode, 0, `${human.stdout}${human.stderr}`);
    assert.match(human.stdout, /capabilities=implementation,review/);
    assert.match(human.stdout, /remaining=2/);
    assert.doesNotMatch(human.stdout, /pid|process|terminal|ssh/i);
  });
});

async function pathExistsForTest(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function initGitRepo(directory: string): Promise<void> {
  await execFileAsync("git", ["init", "-q"], { cwd: directory });
  await execFileAsync("git", ["config", "user.email", "test@example.com"], { cwd: directory });
  await execFileAsync("git", ["config", "user.name", "Test"], { cwd: directory });
  await writeFile(join(directory, ".gitignore"), ".apk-workspaces/\n.agentic/workspaces/\n", "utf8");
  await writeFile(join(directory, "README.md"), "init\n", "utf8");
  await execFileAsync("git", ["add", ".gitignore", "README.md"], { cwd: directory });
  await execFileAsync("git", ["commit", "-q", "-m", "init"], { cwd: directory });
}

async function writeTaskFile(directory: string, id: string, state: string, owner: string): Promise<void> {
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await writeFile(join(directory, ".tasks", `${id}-task.md`), buildTaskMarkdown(id, "Task", state, owner), "utf8");
}

async function writeWorkspaceRecord(directory: string, record: WorkspaceRecord): Promise<void> {
  await mkdir(join(directory, ".agentic", "workspaces"), { recursive: true });
  await writeFile(workspaceRecordPath(directory, record.id), `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

test("CLI workspaces creates lists idempotently and removes only an exact owned worktree", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");

    const created = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
    assert.equal(created.exitCode, 0, `${created.stdout}${created.stderr}`);
    const record = (JSON.parse(created.stdout) as { workspace: WorkspaceRecord }).workspace;
    assert.equal(record.taskId, "0001");
    assert.equal(record.baselineHeadSha, record.candidateRevision);
    assert.ok(record.worktreePath.includes(".apk-workspaces"));
    assert.ok(await pathExistsForTest(record.worktreePath));

    const first = await runCli(["workspaces", "list", "--json"], directory);
    const second = await runCli(["workspaces", "list", "--json"], directory);
    assert.equal(first.stdout, second.stdout);
    const entries = (JSON.parse(first.stdout) as { workspaces: Array<{ id: string; state: string }> }).workspaces;
    assert.equal(entries[0]?.state, "active");

    await writeTaskFile(directory, "0001", "done", "owner");
    const dry = await runCli(["workspaces", "cleanup", record.id], directory);
    assert.equal(dry.exitCode, 0, `${dry.stdout}${dry.stderr}`);
    assert.match(dry.stdout, /Applied: false/);
    assert.ok(await pathExistsForTest(record.worktreePath));

    const applied = await runCli(["workspaces", "cleanup", record.id, "--apply", "--target", "master"], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);
    assert.match(applied.stdout, /Removed: true/);
    assert.equal(await pathExistsForTest(record.worktreePath), false);

    // The default single-worktree workflow still runs.
    const status = await runCli(["status"], directory);
    assert.equal(status.exitCode, 0, `${status.stdout}${status.stderr}`);
  });
});

test("CLI workspaces create rejects unsafe names and foreign task owners", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");

    const escape = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--name", "../escape"], directory);
    assert.equal(escape.exitCode, 1);
    assert.match(escape.stderr, /safe path segment/i);

    const wrongOwner = await runCli(["workspaces", "create", "--task", "0001", "--owner", "someone-else"], directory);
    assert.equal(wrongOwner.exitCode, 1);
    assert.match(wrongOwner.stderr, /owned by owner, not someone-else/);
  });
});

test("workspace safety refuses root, path escape, foreign, dirty, unmerged, and active-run cases", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const record = created.record;

    await assert.rejects(
      () => createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" }),
      /already has managed workspace/i,
    );

    const rootRecord: WorkspaceRecord = { ...record, id: "ws-root", worktreePath: directory, worktreeId: "worktree:root", marker: "root" };
    assert.equal((await assessWorkspaceSafety(directory, rootRecord)).state, "unsafe");

    const escapeRecord: WorkspaceRecord = {
      ...record,
      id: "ws-escape",
      worktreePath: join(directory, "..", "outside-worktree"),
      worktreeId: "worktree:escape",
      marker: "escape",
    };
    await writeWorkspaceRecord(directory, escapeRecord);
    assert.equal((await assessWorkspaceSafety(directory, escapeRecord)).state, "unsafe");
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: "ws-escape", apply: true }),
      /Refusing to remove/,
    );

    const userWorktree = join(directory, ".apk-workspaces", "user-made");
    await execFileAsync("git", ["worktree", "add", "-b", "user-branch", userWorktree, "HEAD"], { cwd: directory });
    const foreignRecord: WorkspaceRecord = { ...record, id: "ws-foreign", worktreePath: userWorktree, worktreeId: "worktree:foreign", marker: "foreign" };
    await writeWorkspaceRecord(directory, foreignRecord);
    assert.equal((await assessWorkspaceSafety(directory, foreignRecord)).state, "foreign");
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: "ws-foreign", apply: true }),
      /Refusing to remove/,
    );
    assert.ok(await pathExistsForTest(userWorktree), "foreign/user worktree must be preserved");

    // Marker run/resource mismatch is refused (marker carries the binding).
    const runMismatch: WorkspaceRecord = { ...record, runId: "run-other" };
    const runMismatchAssessment = await assessWorkspaceSafety(directory, runMismatch);
    assert.equal(runMismatchAssessment.safeToCleanup, false);
    assert.match(runMismatchAssessment.reason, /marker|Ownership/i);
    const resourceMismatch: WorkspaceRecord = { ...record, resourceId: "worker-other" };
    assert.equal((await assessWorkspaceSafety(directory, resourceMismatch)).safeToCleanup, false);

    // Repository identity mismatch is refused.
    const repoMismatch: WorkspaceRecord = { ...record, repositoryId: "repository:deadbeef" };
    const repoMismatchAssessment = await assessWorkspaceSafety(directory, repoMismatch);
    assert.equal(repoMismatchAssessment.safeToCleanup, false);
    assert.match(repoMismatchAssessment.reason, /different repository identity/);

    // Branch mismatch is refused.
    const branchMismatch: WorkspaceRecord = { ...record, branch: "apk/workspace/other" };
    const branchMismatchAssessment = await assessWorkspaceSafety(directory, branchMismatch);
    assert.equal(branchMismatchAssessment.safeToCleanup, false);
    assert.match(branchMismatchAssessment.reason, /branch does not match/);

    // Dirty state blocks cleanup.
    await writeFile(join(record.worktreePath, "README.md"), "dirty\n", "utf8");
    const dirty = await assessWorkspaceSafety(directory, record);
    assert.equal(dirty.safeToCleanup, false);
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: record.id, apply: true }),
      /Refusing to remove/,
    );
    assert.ok(await pathExistsForTest(record.worktreePath), "dirty worktree must be preserved");
  });
});

test("workspace safety refuses an unmerged worktree", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const record = created.record;
    const mainBranch = (await execFileAsync("git", ["symbolic-ref", "--short", "HEAD"], { cwd: directory })).stdout.trim();

    await writeFile(join(record.worktreePath, "README.md"), "workspace-side\n", "utf8");
    await execFileAsync("git", ["commit", "-qam", "workspace"], { cwd: record.worktreePath });
    await writeFile(join(directory, "README.md"), "main-side\n", "utf8");
    await execFileAsync("git", ["commit", "-qam", "main"], { cwd: directory });

    try {
      await execFileAsync("git", ["merge", mainBranch], { cwd: record.worktreePath });
    } catch {
      // expected conflict
    }
    const status = (await execFileAsync("git", ["status", "--porcelain"], { cwd: record.worktreePath })).stdout;
    assert.match(status, /UU README\.md/);
    const assessed = await assessWorkspaceSafety(directory, record);
    assert.equal(assessed.safeToCleanup, false);
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: record.id, apply: true }),
      /Refusing to remove/,
    );
    assert.ok(await pathExistsForTest(record.worktreePath));
  });
});

test("workspace stale metadata reports recovery guidance and is removable only with apply", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const impostor: WorkspaceRecord = {
      ...created.record,
      id: "ws-impostor",
      worktreePath: join(directory, ".apk-workspaces", "ghost"),
      worktreeId: "worktree:ghost",
      marker: "ghost",
    };
    await writeWorkspaceRecord(directory, impostor);
    const blocked = (await listWorkspaceStatuses(directory)).find(({ id }) => id === impostor.id);
    assert.equal(blocked?.state, "missing");
    assert.equal(blocked?.safeToCleanup, false);
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: impostor.id, apply: true }),
      /branch reservation does not match/,
    );
    assert.ok(await pathExistsForTest(created.record.worktreePath));

    // A genuinely removed and unregistered worktree retains an exact
    // reservation binding; its APK receipt can be retired, not its branch.
    await execFileAsync("git", ["worktree", "remove", created.record.worktreePath], { cwd: directory });
    const entry = (await listWorkspaceStatuses(directory)).find(({ id }) => id === created.record.id);
    assert.equal(entry?.state, "missing");
    assert.equal(entry?.safeToCleanup, true);
    assert.match(entry?.nextAction ?? "", /cleanup/);

    const receipt = workspaceRecordPath(directory, created.record.id);
    const dry = await removeWorkspace({ rootDirectory: directory, id: created.record.id });
    assert.equal(dry.removed, false);
    assert.equal(await pathExistsForTest(receipt), true);

    const applied = await removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(applied.removed, true);
    assert.equal(await pathExistsForTest(receipt), false);

    // Malformed metadata is surfaced as ambiguous and refused.
    await writeFile(join(directory, ".agentic", "workspaces", "ws-bad.json"), "{ not json", "utf8");
    const withMalformed = await listWorkspaceStatuses(directory);
    const badEntry = withMalformed.find((workspace) => workspace.id === "ws-bad");
    assert.equal(badEntry?.state, "ambiguous");
    assert.equal(badEntry?.safeToCleanup, false);
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: "ws-bad", apply: true }),
      /unreadable|malformed/i,
    );
  });
});

async function initReservationFixture(directory: string): Promise<void> {
  await initGitRepo(directory);
  await writeTaskFile(directory, "0001", "todo", "none");
  await writeTaskFile(directory, "0002", "todo", "none");
  await execFileAsync("git", ["add", ".tasks"], { cwd: directory });
  await execFileAsync("git", ["commit", "-q", "-m", "tasks"], { cwd: directory });
  for (const id of ["owner-a", "owner-b", "owner-c"]) {
    await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "fixture"], directory);
  }
}

async function initAdoptionFixture(directory: string): Promise<void> {
  await initReservationFixture(directory);
  assert.equal((await runCli(["claim", "0001", "--owner", "owner-a"], directory)).exitCode, 0);
}

test("workspace adoption registers an exact in-base worktree only with verified operator proof", async () => {
  await withTempDirectory(async (directory) => {
    await initAdoptionFixture(directory);
    const target = join(directory, ".apk-workspaces", "ws-existing");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "adopted-branch", target, "HEAD"], { cwd: directory });

    const preview = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1", "--json",
    ], directory);
    assert.equal(preview.exitCode, 0, `${preview.stdout}${preview.stderr}`);
    const facts = JSON.parse(preview.stdout) as { expectedDigest: string; preview: { branch: string; head: string; path: string } };
    assert.equal(facts.preview.branch, "adopted-branch");
    assert.match(facts.expectedDigest, /^[a-f0-9]{64}$/);

    const wrongProof = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1",
      "--authorization", "0".repeat(64), "--apply", "--json",
    ], directory);
    assert.equal(wrongProof.exitCode, 1);
    assert.match(wrongProof.stderr, /does not match the observed adoption facts/);
    assert.equal(await pathExistsForTest(workspaceRecordPath(directory, "ws-existing")), false);

    const applied = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1",
      "--authorization", facts.expectedDigest, "--apply", "--json",
    ], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);
    const record = (JSON.parse(applied.stdout) as { workspace: WorkspaceRecord }).workspace;
    assert.equal(record.id, "ws-existing");
    assert.equal(record.taskId, "0001");
    assert.equal(record.owner, "owner-a");

    const cleanup = await runCli(["workspaces", "cleanup", "ws-existing"], directory);
    assert.equal(cleanup.exitCode, 1);
    assert.match(cleanup.stderr, /terminal lifecycle proof/);
  });
});

test("workspace adoption fails closed on detached locked changed and foreign registrations", async () => {
  for (const scenario of ["wrong-owner", "detached", "locked", "unregistered"]) {
    await withTempDirectory(async (directory) => {
      await initAdoptionFixture(directory);
      const target = join(directory, ".apk-workspaces", "ws-existing");
      if (scenario === "unregistered") {
        await mkdir(target, { recursive: true });
      } else {
        await execFileAsync("git", ["worktree", "add", "-q", "-b", "adopted-branch", target, "HEAD"], { cwd: directory });
      }
      if (scenario === "detached") {
        await execFileAsync("git", ["checkout", "-q", "--detach", "HEAD"], { cwd: target });
      }
      if (scenario === "locked") {
        await execFileAsync("git", ["worktree", "lock", target], { cwd: directory });
      }
      const owner = scenario === "wrong-owner" ? "owner-b" : "owner-a";
      const result = await runCli([
        "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", owner, "--actor", "operator-1", "--json",
      ], directory);
      assert.equal(result.exitCode, 1, `${scenario}: ${result.stdout}${result.stderr}`);
      assert.match(result.stderr, /ownership|owned by|detached|locked|registration|authorization|does not match/i);
      assert.equal(await pathExistsForTest(workspaceRecordPath(directory, "ws-existing")), false);
    });
  }
});

test("workspace adoption refuses a changed HEAD between preview and apply", async () => {
  await withTempDirectory(async (directory) => {
    await initAdoptionFixture(directory);
    const target = join(directory, ".apk-workspaces", "ws-existing");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "adopted-branch", target, "HEAD"], { cwd: directory });
    const preview = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1", "--json",
    ], directory);
    const digest = (JSON.parse(preview.stdout) as { expectedDigest: string }).expectedDigest;
    await writeFile(join(target, "new.txt"), "changed\n", "utf8");
    await execFileAsync("git", ["add", "new.txt"], { cwd: target });
    await execFileAsync("git", ["commit", "-q", "-m", "advance"], { cwd: target });

    const apply = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1",
      "--authorization", digest, "--apply", "--json",
    ], directory);
    assert.equal(apply.exitCode, 1);
    assert.match(apply.stderr, /does not match the observed adoption facts/);
    assert.equal(await pathExistsForTest(workspaceRecordPath(directory, "ws-existing")), false);
    assert.equal((await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: target })).stdout.trim() !== "", true);
  });
});

test("workspace adoption publishes nothing when reservation rebind fails and retries with the same proof", async () => {
  await withTempDirectory(async (directory) => {
    await initAdoptionFixture(directory);
    const target = join(directory, ".apk-workspaces", "ws-existing");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "adopted-branch", target, "HEAD"], { cwd: directory });
    const preview = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1", "--json",
    ], directory);
    const facts = JSON.parse(preview.stdout) as { expectedDigest: string; preview: { reservationCheckoutId: string } };
    await releaseTaskReservation(directory, "0001", "owner-a");
    await acquireTaskReservation(directory, "0001", "owner-a", {
      targetCheckoutId: facts.preview.reservationCheckoutId,
      workspaceId: "ws-conflicting",
    });
    const args = [
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1",
      "--authorization", facts.expectedDigest, "--apply", "--json",
    ];
    const failed = await runCli(args, directory);
    assert.equal(failed.exitCode, 1);
    assert.match(failed.stderr, /already reserved in the shared Git scope|workspace ws-conflicting conflicts with ws-existing/);
    assert.equal(await pathExistsForTest(workspaceRecordPath(directory, "ws-existing")), false);
    assert.equal(await pathExistsForTest(join(await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: target }).then((r) => r.stdout.trim()), WORKSPACE_MARKER_FILE)), false);

    await rm(join(directory, ".git", "apk-reservations", "0001.json"), { force: true });
    const retried = await runCli(args, directory);
    assert.equal(retried.exitCode, 0, `${retried.stdout}${retried.stderr}`);
    assert.equal(await pathExistsForTest(workspaceRecordPath(directory, "ws-existing")), true);
  });
});

test("workspace claim reserves a task across linked checkouts but not independent clones", async () => {
  await withTempDirectory(async (directory) => {
    await initReservationFixture(directory);
    const external = await mkdtemp(join(tmpdir(), "apk-reservation-external-"));
    try {
    const linked = join(external, "linked");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "linked-branch", linked, "HEAD"], { cwd: directory });
    for (const id of ["owner-a", "owner-b"]) {
      await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "fixture"], linked);
    }

    const first = await runCli(["claim", "0001", "--owner", "owner-a"], directory);
    assert.equal(first.exitCode, 0, `${first.stdout}${first.stderr}`);

    const duplicate = await runCli(["claim", "0001", "--owner", "owner-b"], linked);
    assert.equal(duplicate.exitCode, 1);
    assert.match(duplicate.stderr, /already reserved in the shared Git scope/);

    const sameOwnerOtherCheckout = await runCli(["claim", "0001", "--owner", "owner-a"], linked);
    assert.equal(sameOwnerOtherCheckout.exitCode, 1);
    assert.match(sameOwnerOtherCheckout.stderr, /already reserved in the shared Git scope/);

    const distinct = await runCli(["claim", "0002", "--owner", "owner-b"], linked);
    assert.equal(distinct.exitCode, 0, `${distinct.stdout}${distinct.stderr}`);

    const clone = join(external, "clone");
    await execFileAsync("git", ["clone", "-q", directory, clone]);
    await runCli(["agent", "register", "--id", "owner-c", "--platform", "codex", "--model", "fixture"], clone);
    const separate = await runCli(["claim", "0001", "--owner", "owner-c"], clone);
    assert.equal(separate.exitCode, 0, `${separate.stdout}${separate.stderr}`);
    } finally {
      await rm(external, { recursive: true, force: true });
    }
  });
});

test("workspace claim release frees the common reservation and concurrent claims elect one owner", async () => {
  await withTempDirectory(async (directory) => {
    await initReservationFixture(directory);
    const external = await mkdtemp(join(tmpdir(), "apk-reservation-race-"));
    try {
    const linked = join(external, "linked");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "linked-branch", linked, "HEAD"], { cwd: directory });
    for (const id of ["owner-a", "owner-b"]) {
      await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "fixture"], linked);
    }

    const [left, right] = await Promise.all([
      runCli(["claim", "0001", "--owner", "owner-a"], directory),
      runCli(["claim", "0001", "--owner", "owner-b"], linked),
    ]);
    const winners = [left, right].filter((result) => result.exitCode === 0);
    const losers = [left, right].filter((result) => result.exitCode === 1);
    assert.equal(winners.length, 1, "exactly one concurrent claim must win");
    assert.equal(losers.length, 1);
    assert.match(losers[0].stderr, /already reserved in the shared Git scope/);

    const owner = left.exitCode === 0 ? "owner-a" : "owner-b";
    const checkout = left.exitCode === 0 ? directory : linked;
    const released = await runCli(["release", "0001", "--owner", owner], checkout);
    assert.equal(released.exitCode, 0, `${released.stdout}${released.stderr}`);
    const other = owner === "owner-a" ? "owner-b" : "owner-a";
    const otherCheckout = owner === "owner-a" ? linked : directory;
    const reclaimed = await runCli(["claim", "0001", "--owner", other], otherCheckout);
    assert.equal(reclaimed.exitCode, 0, `${reclaimed.stdout}${reclaimed.stderr}`);
    } finally {
      await rm(external, { recursive: true, force: true });
    }
  });
});

test("workspace claim releases the shared reservation on terminal and blocked transitions", async () => {
  await withTempDirectory(async (directory) => {
    await initReservationFixture(directory);
    const external = await mkdtemp(join(tmpdir(), "apk-reservation-terminal-"));
    try {
      await execFileAsync("git", ["worktree", "add", "-q", "-b", "linked-branch", join(external, "linked"), "HEAD"], { cwd: directory });
      const linked = join(external, "linked");
      await runCli(["agent", "register", "--id", "owner-b", "--platform", "codex", "--model", "fixture"], linked);
      assert.equal((await runCli(["claim", "0001", "--owner", "owner-a"], directory)).exitCode, 0);
      assert.equal((await runCli(["block", "0001", "--owner", "owner-a", "--reason", "hold"], directory)).exitCode, 0);
      assert.equal((await runCli(["release", "0001", "--owner", "owner-b"], directory)).exitCode, 0);
      const reclaimed = await runCli(["claim", "0001", "--owner", "owner-b"], linked);
      assert.equal(reclaimed.exitCode, 0, `${reclaimed.stdout}${reclaimed.stderr}`);
    } finally {
      await rm(external, { recursive: true, force: true });
    }
  });
});

test("workspace branch reservation is released when creation fails before Git", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const failed = await runCli([
      "workspaces", "create", "--task", "0001", "--owner", "owner", "--branch", "apk/workspace/explicit", "--baseline", "missing-ref",
    ], directory);
    assert.equal(failed.exitCode, 1);
    const retry = await runCli([
      "workspaces", "create", "--task", "0001", "--owner", "owner", "--branch", "apk/workspace/explicit", "--baseline", "HEAD", "--json",
    ], directory);
    assert.equal(retry.exitCode, 0, `${retry.stdout}${retry.stderr}`);
    const record = (JSON.parse(retry.stdout) as { workspace: WorkspaceRecord }).workspace;
    assert.equal(record.branch, "apk/workspace/explicit");
  });
});

test("workspace run binding rejects a wrong canonical role or owner", async () => {
  for (const tamper of ["role", "owner"]) {
    await withTempDirectory(async (directory) => {
      await initGitRepo(directory);
      await writeTaskFile(directory, "0001", "doing", "owner");
      const runDir = join(directory, ".agentic", "sessions", "work", "0001", "run-1");
      await mkdir(runDir, { recursive: true });
      await writeFile(join(runDir, "metadata.json"), JSON.stringify({
        protocol: "apk-worker-v1",
        taskId: "0001",
        runId: "run-1",
        owner: tamper === "owner" ? "someone-else" : "owner",
        role: tamper === "role" ? "review" : "implement",
        resourceId: "worker-a",
      }), "utf8");
      await writeFile(join(runDir, "activation.json"), "{}", "utf8");

      await assert.rejects(
        () => createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-1" }),
        /Workspace run binding refused/,
      );
      assert.equal(await pathExistsForTest(join(directory, ".apk-workspaces")), false);
    });
  }
});

test("workspace CLI help, registry and reference agree with executable parsing", async () => {
  const help = await runCli(["workspaces", "--help"]);
  assert.equal(help.exitCode, 0);
  assert.match(help.stdout, /workspaces create --task <task-id>/);
  assert.match(help.stdout, /workspaces inventory \[--json\] \[--paths\]/);
  assert.doesNotMatch(help.stdout.split("\n").find((line) => line.includes("workspaces create")) ?? "", /--base(?!line)/);
  assert.match(help.stdout, /--baseline <ref>/);
  assert.match(help.stdout, /--name <dir>/);

  const registry = PUBLIC_COMMANDS.find((entry) => entry.command === "workspaces");
  assert.ok(registry);
  assert.ok(registry!.variants.some((variant) => variant.usage.includes("workspaces inventory")));
  assert.equal(registry!.variants.some((variant) => /--base(?!line)/.test(variant.usage)), false);
  const docs = await readFile(join(process.cwd(), "docs/cli-commands.md"), "utf8");
  assert.deepEqual(validateCliReference(docs), []);

  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const unsupported = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--base", ".."], directory);
    assert.equal(unsupported.exitCode, 1);
    assert.match(unsupported.stderr, /--base is not supported/);
    const positionals = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "extra"], directory);
    assert.equal(positionals.exitCode, 1);
    assert.match(positionals.stderr, /no positional arguments/);
    const listPositionals = await runCli(["workspaces", "list", "unexpected"], directory);
    assert.equal(listPositionals.exitCode, 1);
    assert.match(listPositionals.stderr, /no positional arguments/);
  });
});

test("workspace CLI create returns a usable checkout path without a false failure receipt", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const text = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--name", "named-checkout", "--baseline", "HEAD"], directory);
    assert.equal(text.exitCode, 0, `${text.stdout}${text.stderr}`);
    assert.match(text.stdout, /Workspace: /);
    assert.match(text.stdout, /Checkout: /);
    const checkoutLine = text.stdout.split("\n").find((line) => line.startsWith("Checkout: "));
    assert.ok(checkoutLine?.includes(".apk-workspaces/named-checkout"));
    assert.equal(await pathExistsForTest(checkoutLine!.slice("Checkout: ".length)), true);

    await writeTaskFile(directory, "0002", "doing", "owner");
    const failed = await runCli(["workspaces", "create", "--task", "0002", "--owner", "owner", "--baseline", "missing-ref"], directory);
    assert.equal(failed.exitCode, 1);
    assert.doesNotMatch(failed.stdout, /Workspace: |Checkout: /);
    assert.match(failed.stderr, /Unknown baseline revision/);
  });
});

test("workspace capacity counts live registrations, not stale records or recovery slots", () => {
  for (const [live, state] of [
    [27, "below-limit"], [28, "near-limit"], [31, "near-limit"], [32, "full"],
    [33, "recovery-only"], [127, "recovery-only"], [128, "recovery-only"], [129, "over-recovery-limit"],
  ] as const) {
    const registrations = [...Array.from({ length: live }, () => ({})), { bare: true }, { prunable: "missing" }];
    const result = projectCapacity(registrations, 5, 2, null);
    assert.equal(result.live, live);
    assert.equal(result.prunable, 1);
    assert.equal(result.state, state);
    assert.equal(result.remaining, Math.max(0, 32 - live));
    assert.equal(result.managedRecords, 5);
    assert.equal(result.provedManaged, 2);
    assert.doesNotMatch(result.next, /--apply/);
  }
  for (const registrations of [undefined, [], [{ bare: true }]]) {
    const result = projectCapacity(registrations, 0, 0, "unknown");
    assert.equal(result.state, "unknown");
    assert.equal(result.remaining, null);
  }
  const full = Array.from({ length: 32 }, () => ({}));
  assert.match(projectCapacity(full, 1, 0, null).next, /No proved/);
  assert.match(projectCapacity(full, 1, 1, "native-interrupted").next, /Other cleanups must wait/);
  assert.match(projectCapacity(full, 1, 1, "native-running").next, /Wait for/);
  assert.match(projectCapacity(full, 1, 1, "native-unverifiable").next, /Retain/);
});

test("workspace capacity retains an unreadable cleanup intent without echoing its contents", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const path = join(directory, ".git/apk-lifecycle-removal.json");
    await writeFile(path, "fixture-private-marker", { mode: 0o600 });
    const result = await listCommonGitWorktreeInventory(directory);
    assert.equal(result.capacity.live, 1);
    assert.equal(result.capacity.pendingCleanup, "unreadable");
    assert.match(result.capacity.next, /Retain/);
    assert.doesNotMatch(JSON.stringify(result.capacity), /fixture-private-marker|--apply/);
    assert.equal(await readFile(path, "utf8"), "fixture-private-marker");
  });
});

test("workspace inventory shows the same common-store registrations from primary and linked cwd", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });

    const fromPrimary = await runCli(["workspaces", "inventory", "--json", "--paths"], directory);
    assert.equal(fromPrimary.exitCode, 0, `${fromPrimary.stdout}${fromPrimary.stderr}`);
    const primary = JSON.parse(fromPrimary.stdout) as { protocol: string; primary: { commonDir: string; path: string }; entries: Array<{ worktreeId: string; state: string; path?: string; workspaceId?: string }> };
    assert.equal(primary.protocol, WORKTREE_INVENTORY_PROTOCOL);
    const managed = primary.entries.find((entry) => entry.workspaceId === created.record.id);
    assert.equal(managed?.state, "managed");
    assert.equal(managed?.path, created.record.worktreePath);

    const fromLinked = await runCli(["workspaces", "inventory", "--json"], created.record.worktreePath);
    assert.equal(fromLinked.exitCode, 0, `${fromLinked.stdout}${fromLinked.stderr}`);
    const linked = JSON.parse(fromLinked.stdout) as { primary: { commonDir: string; path: string }; entries: Array<{ worktreeId: string }> };
    const capacity = JSON.parse(fromPrimary.stdout).capacity;
    assert.equal(capacity.remaining, 30);
    assert.equal(capacity.provedManaged, 1);
    assert.deepEqual(JSON.parse(fromLinked.stdout).capacity, capacity);
    assert.equal(linked.primary.commonDir, primary.primary.commonDir);
    assert.equal(linked.primary.path, primary.primary.path);
    assert.deepEqual(
      linked.entries.map((entry) => entry.worktreeId).sort(),
      primary.entries.map((entry) => entry.worktreeId).sort(),
      "linked cwd must not nest a new base or change the registration set",
    );
  });
});

test("workspace inventory preserves locked, stale, detached and damaged distinctions", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const locked = join(directory, ".apk-workspaces", "locked");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "locked-branch", locked, "HEAD"], { cwd: directory });
    await execFileAsync("git", ["worktree", "lock", locked], { cwd: directory });

    const stale = join(directory, ".apk-workspaces", "stale");
    await execFileAsync("git", ["worktree", "add", "-q", "--detach", stale, "HEAD"], { cwd: directory });
    const staleAdmin = (await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: stale })).stdout.trim();
    await rm(stale, { recursive: true, force: true });
    const past = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000);
    await execFileAsync("touch", ["-d", past.toISOString(), staleAdmin]);

    const damaged = join(directory, ".apk-workspaces", "damaged");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "damaged-branch", damaged, "HEAD"], { cwd: directory });
    const damagedAdmin = (await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: damaged })).stdout.trim();
    await writeFile(join(damagedAdmin, "HEAD"), "ref: refs/heads/damaged-branch\n0000000000000000000000000000000000000000\n", "utf8");

    const inventory = await listCommonGitWorktreeInventory(directory, { includePaths: true });
    const byPath = new Map(inventory.entries.map((entry) => [entry.path, entry]));
    assert.equal(byPath.get(locked)?.state, "locked");
    assert.equal(byPath.get(stale)?.state, "stale");
    assert.equal(byPath.get(damaged)?.state, "damaged");
    for (const path of [locked, stale, damaged]) {
      assert.equal(byPath.get(path)?.ownership, "unknown", "uncertain state must report unknown ownership");
    }

  });
});

test("workspace inventory parses NUL paths and independent clones stay separate", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const newlinePath = join(directory, ".apk-workspaces", `line-one\nline-two`);
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "newline-branch", newlinePath, "HEAD"], { cwd: directory });
    const inventory = await listCommonGitWorktreeInventory(directory, { includePaths: true });
    assert.equal(inventory.nulPorcelain, true);
    assert.ok(inventory.entries.some((entry) => entry.path === newlinePath), "newline path must survive NUL parsing");

    const clone = join(directory, "clone");
    await execFileAsync("git", ["clone", "-q", directory, clone], { cwd: directory });
    const cloneInventory = await listCommonGitWorktreeInventory(clone);
    assert.notEqual(cloneInventory.primary.commonDir, inventory.primary.commonDir);
    assert.notEqual(cloneInventory.primary.repositoryId, inventory.primary.repositoryId);
    assert.ok(cloneInventory.entries.every((entry) => entry.ownership !== "proved" || entry.state === "primary"));
  });
});

test("workspace inventory keeps trailing whitespace in native paths and marks empty inventories", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const trailing = join(directory, ".apk-workspaces", "trail ");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "trailing-branch", trailing, "HEAD"], { cwd: directory });
    const inventory = await listCommonGitWorktreeInventory(directory, { includePaths: true });
    assert.ok(inventory.entries.some((entry) => entry.path === trailing), "trailing whitespace must survive NUL parsing");
    assert.equal(inventory.empty, false);

    const nonGit = await mkdtemp(join(tmpdir(), "apk-not-git-"));
    try {
      const failed = await listCommonGitWorktreeInventory(nonGit);
      assert.equal(failed.complete, false);
      assert.equal(failed.empty, true);
      assert.ok(failed.diagnostics.length > 0, "failed enumeration must not look like an empty healthy inventory");
    } finally {
      await rm(nonGit, { recursive: true, force: true });
    }
  });
});

test("workspace inventory reports an explicit degraded fallback for unsupported Git", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const shim = await mkdtemp(join(tmpdir(), "apk-git-shim-"));
    const realGit = (await execFileAsync("which", ["git"])).stdout.trim();
    try {
      await writeFile(join(shim, "git"), [
        "#!/usr/bin/env bash",
        `REAL_GIT="${realGit}"`,
        'for arg in "$@"; do',
        '  if [ "$arg" = "-z" ]; then exit 29; fi',
        "done",
        'exec "$REAL_GIT" "$@"',
      ].join("\n"), "utf8");
      await chmod(join(shim, "git"), 0o755);
      const result = await runCli(["workspaces", "inventory", "--json"], directory, {
        ...process.env,
        PATH: `${shim}:${process.env.PATH ?? ""}`,
      });
      assert.equal(result.exitCode, 1);
      const payload = JSON.parse(result.stdout) as { nulPorcelain: boolean; complete: boolean; diagnostics: string[] };
      assert.equal(JSON.parse(result.stdout).capacity.remaining, null);
      assert.equal(payload.nulPorcelain, false);
      assert.equal(payload.complete, false);
      assert.ok(payload.diagnostics.some((line) => /NUL-delimited|unsupported/i.test(line)));
    } finally {
      await rm(shim, { recursive: true, force: true });
    }
  });
});

test("workspace inventory is read-only and its line parser covers unsupported Git", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const before = await execFileAsync("git", ["worktree", "list", "--porcelain", "-z"], { cwd: directory });
    const first = await listCommonGitWorktreeInventory(directory);
    const second = await listCommonGitWorktreeInventory(directory, { includePaths: true });
    const after = await execFileAsync("git", ["worktree", "list", "--porcelain", "-z"], { cwd: directory });
    assert.equal(before.stdout, after.stdout, "inventory must not change native registration");
    assert.deepEqual(first.entries.map((entry) => entry.worktreeId), second.entries.map((entry) => entry.worktreeId));

    const parsed = parseGitWorktreePorcelain(
      "worktree /tmp/example\nHEAD abc\nbranch refs/heads/main\nlocked reason kept\n\nworktree /tmp/other\nHEAD def\ndetached\nprunable stale\n\n",
      false,
    );
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0]?.locked, "reason kept");
    assert.equal(parsed[1]?.detached, true);
    assert.equal(parsed[1]?.prunable, "stale");
  });
});

test("workspace cleanup holds when Git status hides untracked data and preserves it", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    await writeFile(join(created.record.worktreePath, "secret.txt"), "precious hidden data\n", "utf8");
    await execFileAsync("git", ["config", "status.showUntrackedFiles", "no"], { cwd: created.record.worktreePath });
    assert.equal((await execFileAsync("git", ["status", "--porcelain"], { cwd: created.record.worktreePath })).stdout, "");
    await writeTaskFile(directory, "0001", "done", "owner");

    const result = await runCli(["workspaces", "cleanup", created.record.id, "--apply", "--json"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /Complete Git status reports/);
    assert.ok(await pathExistsForTest(join(created.record.worktreePath, "secret.txt")), "hidden untracked file must survive");
    assert.ok(await pathExistsForTest(created.record.worktreePath), "checkout must survive");
  });
});

test("workspace cleanup holds for skip-worktree and assume-unchanged tracked content", async () => {
  for (const flag of ["skip-worktree", "assume-unchanged"]) {
    await withTempDirectory(async (directory) => {
      await initGitRepo(directory);
      await writeTaskFile(directory, "0001", "doing", "owner");
      const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
      await writeFile(join(created.record.worktreePath, "README.md"), `unique ${flag} content\n`, "utf8");
      await execFileAsync("git", ["update-index", `--${flag}`, "README.md"], { cwd: created.record.worktreePath });
      await writeTaskFile(directory, "0001", "done", "owner");

      const result = await runCli(["workspaces", "cleanup", created.record.id, "--apply", "--json"], directory);
      assert.equal(result.exitCode, 1, `${flag}: ${result.stdout}${result.stderr}`);
      assert.match(result.stderr, /index flag|uncommitted or unmerged/);
      assert.ok(await pathExistsForTest(created.record.worktreePath), `${flag}: checkout must survive`);
    });
  }
});

test("workspace cleanup holds for an ignored nested repository and preserves its unique commit", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeFile(join(directory, ".gitignore"), ".apk-workspaces/\n.agentic/workspaces/\ntmp/\n", "utf8");
    await execFileAsync("git", ["add", ".gitignore"], { cwd: directory });
    await execFileAsync("git", ["commit", "-q", "-m", "ignore tmp"], { cwd: directory });
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const nested = join(created.record.worktreePath, "tmp", "apk", "nested");
    await mkdir(nested, { recursive: true });
    await execFileAsync("git", ["init", "-q"], { cwd: nested });
    await execFileAsync("git", ["config", "user.email", "n@example.com"], { cwd: nested });
    await execFileAsync("git", ["config", "user.name", "N"], { cwd: nested });
    await writeFile(join(nested, "unique.txt"), "only copy\n", "utf8");
    await execFileAsync("git", ["add", "unique.txt"], { cwd: nested });
    await execFileAsync("git", ["commit", "-q", "-m", "unique"], { cwd: nested });
    const tip = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: nested })).stdout.trim();
    await writeTaskFile(directory, "0001", "done", "owner");

    const result = await runCli(["workspaces", "cleanup", created.record.id, "--apply", "--json"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /Complete Git status reports|Independent content inventory found/);
    assert.equal((await execFileAsync("git", ["cat-file", "-t", tip], { cwd: nested })).stdout.trim(), "commit");
  });
});

test("workspace cleanup holds rather than deleting unique lifecycle metadata", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const metadata = join(created.record.worktreePath, ".agentic", "task-baselines.jsonl");
    await mkdir(dirname(metadata), { recursive: true });
    await writeFile(metadata, "{\"taskId\":\"0001\"}\n", "utf8");
    await writeTaskFile(directory, "0001", "done", "owner");

    const result = await runCli(["workspaces", "cleanup", created.record.id, "--apply", "--json"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /Complete Git status reports|Independent content inventory found|uncommitted or unmerged changes|Cannot preserve baseline journals/);
    assert.ok(await pathExistsForTest(metadata), "unique lifecycle metadata must survive cleanup");
    assert.ok(await pathExistsForTest(created.record.worktreePath), "checkout must survive");
  });
});

test("workspace cleanup holds on an unintegrated branch tip and preserves the checkout", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    await writeFile(join(created.record.worktreePath, "branch-only.txt"), "unintegrated\n", "utf8");
    await execFileAsync("git", ["add", "branch-only.txt"], { cwd: created.record.worktreePath });
    await execFileAsync("git", ["commit", "-q", "-m", "branch-only"], { cwd: created.record.worktreePath });
    const tip = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: created.record.worktreePath })).stdout.trim();
    await writeTaskFile(directory, "0001", "done", "owner");

    const result = await runCli(["workspaces", "cleanup", created.record.id, "--apply", "--json"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /not reachable from|not settlement proof/);
    assert.ok(await pathExistsForTest(created.record.worktreePath));
    assert.equal((await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim() !== tip, true);
  });
});

test("workspace cleanup refuses an unavailable source without pruning either Git registration", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const unrelated = join(directory, ".apk-workspaces", "unrelated");
    await execFileAsync("git", ["worktree", "add", "-q", "--detach", unrelated, "HEAD"], { cwd: directory });
    const admin = (await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: unrelated })).stdout.trim();
    await rm(unrelated, { recursive: true, force: true });
    const past = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000);
    await execFileAsync("touch", ["-d", past.toISOString(), admin]);

    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    await writeTaskFile(directory, "0001", "done", "owner");
    const inventoryBefore = await execFileAsync("git", ["worktree", "list", "--porcelain", "-z"], { cwd: directory });
    const pointerBefore = await readFile(join(admin, "gitdir"));
    const result = await runCli(["workspaces", "cleanup", created.record.id, "--apply", "--json"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /complete lifecycle source coverage/i);
    assert.ok(await pathExistsForTest(created.record.worktreePath), "target worktree must survive");
    const inventoryAfter = await execFileAsync("git", ["worktree", "list", "--porcelain", "-z"], { cwd: directory });
    assert.equal(inventoryAfter.stdout, inventoryBefore.stdout, "both native registrations must survive");
    assert.deepEqual(await readFile(join(admin, "gitdir")), pointerBefore, "stale admin pointer must survive byte-for-byte");
  });
});

test("workspace cleanup preview is read-only and binds the requested id to the record", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await rm(join(directory, ".agentic", "workspaces"), { recursive: true, force: true });
    const missing = await runCli(["workspaces", "cleanup", "ws-does-not-exist"], directory);
    assert.equal(missing.exitCode, 1);
    assert.equal(await pathExistsForTest(join(directory, ".agentic", "workspaces")), false, "preview must not create the record directory");

    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const wrong = { ...created.record, id: "ws-embedded-other" };
    await mkdir(join(directory, ".agentic", "workspaces"), { recursive: true });
    await writeFile(workspaceRecordPath(directory, "ws-requested"), `${JSON.stringify(wrong, null, 2)}\n`, "utf8");
    const result = await runCli(["workspaces", "cleanup", "ws-requested", "--apply"], directory);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr, /does not match the verified record/);
    const list = await runCli(["workspaces", "list", "--json"], directory);
    assert.equal(list.exitCode, 0, list.stderr);
    const listed = (JSON.parse(list.stdout) as { workspaces: Array<{ id: string; safeToCleanup: boolean }> }).workspaces;
    assert.equal(listed.some(({ id }) => id === "ws-embedded-other"), false);
    assert.equal(listed.find(({ id }) => id === "ws-requested")?.safeToCleanup, false);
  });
});

test("workspace list and cleanup preview share eligibility across checkout states", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeFile(join(directory, ".gitignore"), ".apk-workspaces/\n.agentic/\ntmp/\n", "utf8");
    await execFileAsync("git", ["add", ".gitignore"], { cwd: directory });
    await execFileAsync("git", ["commit", "-qm", "ignore fixture data"], { cwd: directory });
    await writeTaskFile(directory, "0001", "doing", "owner");
    const { record } = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const check = async (safe: boolean, reason: RegExp) => {
      const list = await runCli(["workspaces", "list", "--json"], directory);
      assert.equal(list.exitCode, 0, list.stderr);
      const { workspaces } = JSON.parse(list.stdout) as {
        workspaces: Array<{ id: string; safeToCleanup: boolean; reason: string; nextAction: string }>;
      };
      const entry = workspaces.find(({ id }) => id === record.id);
      assert.ok(entry);
      assert.equal(entry.safeToCleanup, safe);
      assert.match(entry.reason, reason);
      if (!safe) assert.doesNotMatch(entry.nextAction, /--apply/);
      const preview = await runCli(["workspaces", "cleanup", record.id, "--json"], directory);
      assert.equal(preview.exitCode, safe ? 0 : 1, `${preview.stdout}${preview.stderr}`);
      if (safe) {
        assert.equal((JSON.parse(preview.stdout) as { reason: string }).reason, `dry-run: ${entry.reason}`);
      } else {
        assert.ok(preview.stderr.includes(entry.reason), preview.stderr);
      }
    };

    await check(false, /authoritative terminal lifecycle proof/);
    await writeTaskFile(directory, "0001", "done", "owner");
    await check(true, /only tracked content/);
    const ignored = join(record.worktreePath, "tmp");
    await mkdir(ignored);
    await writeFile(join(ignored, "unique.txt"), "not safe to discard");
    await check(false, /1 changed, untracked or (?:non-lifecycle )?ignored path/);
    await rm(ignored, { recursive: true });
    await execFileAsync("git", ["worktree", "lock", record.worktreePath], { cwd: directory });
    await check(false, /registration is locked/);
    await execFileAsync("git", ["worktree", "unlock", record.worktreePath], { cwd: directory });
    await mkdir(join(record.worktreePath, ".agentic"), { recursive: true });
    await writeFile(join(record.worktreePath, ".agentic", "verification-runs.jsonl"), "invalid\n");
    await check(false, /Cannot establish reservation or verification state/);
  });
});

test("workspace inventory marks lifecycle state unverified and holds unknown .agentic content", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
    assert.equal(created.exitCode, 0, created.stderr);
    const record = (JSON.parse(created.stdout) as { workspace: { id: string; worktreePath: string } }).workspace;

    // An exact APK-owned lifecycle directory is not user work, but inventory
    // does not run the preservation parser and must not call it safe.
    await mkdir(join(record.worktreePath, ".agentic", "runs"), { recursive: true });
    await writeFile(join(record.worktreePath, ".agentic", "runs", "agent.jsonl"), "{}\n", "utf8");
    await writeTaskFile(directory, "0001", "done", "owner");
    const listed = await runCli(["workspaces", "list", "--json"], directory);
    assert.equal(listed.exitCode, 0, listed.stderr);
    const entry = (JSON.parse(listed.stdout) as { workspaces: Array<{ id: string; safeToCleanup: boolean; reason: string }> })
      .workspaces.find((candidate) => candidate.id === record.id);
    assert.equal(entry?.safeToCleanup, false);
    assert.match(entry?.reason ?? "", /preservation is not verified|unverified/i);

    // Unknown content under .agentic is never exempted, even in preview.
    await writeFile(join(record.worktreePath, ".agentic", "runs", "secret.txt"), "user data\n", "utf8");
    const preview = await runCli(["workspaces", "cleanup", record.id, "--json"], directory);
    assert.equal(preview.exitCode, 1);
    assert.match(preview.stderr, /non-lifecycle ignored path|preservation/i);
    assert.ok(await pathExistsForTest(record.worktreePath));
  });
});

test("workspace cleanup holds on in-flight Git operation state", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const admin = (await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: created.record.worktreePath })).stdout.trim();
    await writeFile(join(admin, "index.lock"), "external writer\n", "utf8");
    await writeTaskFile(directory, "0001", "done", "owner");

    const result = await runCli(["workspaces", "cleanup", created.record.id, "--apply"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /in-flight Git operation/);
    assert.ok(await pathExistsForTest(created.record.worktreePath));
  });
});

async function installCreationHook(directory: string, body: readonly string[]): Promise<string> {
  const hookPath = join(directory, ".git", "hooks", "post-checkout");
  await writeFile(hookPath, `#!/usr/bin/env bash\nset -u\n${body.join("\n")}\n`, "utf8");
  await chmod(hookPath, 0o755);
  return hookPath;
}

async function gitOutput(directory: string, args: readonly string[]): Promise<string> {
  return (await execFileAsync("git", [...args], { cwd: directory })).stdout.trim();
}

test("workspace creation preserves data and the unique ref when receipt publication fails", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const tipFile = join(directory, "hook-tip.txt");
    await installCreationHook(directory, [
      `printf 'precious untracked\\n' > "$PWD/untracked.txt"`,
      `mkdir -p "$PWD/tmp/apk"`,
      `printf 'precious ignored\\n' > "$PWD/tmp/apk/ignored.txt"`,
      "git commit -q --allow-empty -m hook-advance",
      `git rev-parse HEAD > "${tipFile}"`,
      `rm -rf "${directory}/.agentic/workspaces"`,
      `printf 'not-a-dir' > "${directory}/.agentic/workspaces"`,
    ]);

    const result = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /Surviving creation state:/);
    assert.match(result.stderr, /path=present registration=present branch=present marker=present/);
    assert.doesNotMatch(result.stderr, /rolled back/i);

    const tip = (await readFile(tipFile, "utf8")).trim();
    const containing = await gitOutput(directory, ["for-each-ref", "--contains", tip, "--format=%(refname)"]);
    assert.match(containing, /refs\/heads\/apk\/workspace\//, "the unique commit must retain a ref");
    assert.match(await gitOutput(directory, ["worktree", "list", "--porcelain"]), /\.apk-workspaces/, "the checkout must survive");
    assert.equal(await gitOutput(directory, ["cat-file", "-t", tip]), "commit");
  });
});

test("workspace creation reconciles a failed add with a visible intent and refuses ambiguous retry", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await installCreationHook(directory, [
      `printf 'precious untracked\\n' > "$PWD/untracked.txt"`,
      `mkdir -p "$PWD/tmp/apk"`,
      `printf 'precious ignored\\n' > "$PWD/tmp/apk/ignored.txt"`,
      "git commit -q --allow-empty -m hook-advance",
      "exit 42",
    ]);

    const failed = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
    assert.equal(failed.exitCode, 1, `${failed.stdout}${failed.stderr}`);
    assert.match(failed.stderr, /git worktree add failed/);
    assert.match(failed.stderr, /path=present registration=present branch=present/);
    assert.match(await gitOutput(directory, ["worktree", "list", "--porcelain"]), /\.apk-workspaces/);

    const listed = await runCli(["workspaces", "list", "--json"], directory);
    const payload = JSON.parse(listed.stdout) as { workspaces: Array<{ state: string; safeToCleanup: boolean; reason: string }> };
    const pending = payload.workspaces.find((entry) => entry.reason.includes("creation intent"));
    assert.ok(pending, "pending intent must be visible in the read-only inventory");
    assert.equal(pending?.state, "ambiguous");
    assert.equal(pending?.safeToCleanup, false);

    const retry = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
    assert.equal(retry.exitCode, 1, `${retry.stdout}${retry.stderr}`);
    assert.match(retry.stderr, /Unresolved workspace creation intent/);
  });
});

test("workspace creation safely retries a dead intent when nothing materialized", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const baseline = await gitOutput(directory, ["rev-parse", "HEAD"]);
    const intentPath = join(directory, ".agentic", "workspaces", "intents", "ws-dead.json");
    await mkdir(dirname(intentPath), { recursive: true });
    await writeFile(intentPath, `${JSON.stringify({
      protocol: "apk-workspace-intent-v1",
      id: "ws-dead",
      taskId: "0001",
      owner: "owner",
      branch: "apk/workspace/ws-dead",
      baselineHeadSha: baseline,
      base: join(directory, ".apk-workspaces"),
      worktreePath: join(directory, ".apk-workspaces", "ws-dead"),
      repositoryId: "repository:deadbeef",
      worktreeId: "worktree:deadbeef",
      createdAt: new Date().toISOString(),
    }, null, 2)}\n`, "utf8");

    const created = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
    assert.equal(created.exitCode, 0, `${created.stdout}${created.stderr}`);
    assert.equal(await pathExistsForTest(intentPath), false, "the dead intent must be retired");
  });
});

test("workspace creation verifies exact Git administration links before taking ownership", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await installCreationHook(directory, [
      "ADMIN_DIR=$(git rev-parse --absolute-git-dir)",
      `printf '%s\\n' "${join(directory, "not-the-worktree")}" > "$ADMIN_DIR/gitdir"`,
    ]);

    const result = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /administration|gitdir|Cannot resolve/i);
    assert.ok((await readdir(join(directory, ".apk-workspaces"))).length > 0, "surviving checkout directory must be preserved");
    assert.match(
      await gitOutput(directory, ["for-each-ref", "--format=%(refname)", "refs/heads/apk/workspace/"]),
      /refs\/heads\/apk\/workspace\//,
      "surviving branch must be preserved",
    );
  });
});

test("workspace creation keeps a bounded diagnostic when a probe is unreadable", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await installCreationHook(directory, [
      `printf 'precious untracked\\n' > "$PWD/untracked.txt"`,
      "git commit -q --allow-empty -m hook-advance",
      `chmod 000 "${directory}/.apk-workspaces"`,
      "exit 42",
    ]);
    try {
      const result = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
      assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
      assert.match(result.stderr, /Surviving creation state:/);
      assert.match(result.stderr, /path=unreadable/);
      assert.match(result.stderr, /registration=present branch=present/);
    } finally {
      await chmod(join(directory, ".apk-workspaces"), 0o755);
    }
  });
});

test("workspace creation fails closed on a malformed intent and surfaces it read-only", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const intentPath = join(directory, ".agentic", "workspaces", "intents", "ws-broken.json");
    await mkdir(dirname(intentPath), { recursive: true });
    await writeFile(intentPath, "{ not json", "utf8");

    const result = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /Malformed workspace creation intent/);
    const listed = await runCli(["workspaces", "list", "--json"], directory);
    const payload = JSON.parse(listed.stdout) as { workspaces: Array<{ id: string; state: string; safeToCleanup: boolean }> };
    const entry = payload.workspaces.find((workspace) => workspace.id === "ws-broken");
    assert.equal(entry?.state, "ambiguous");
    assert.equal(entry?.safeToCleanup, false);
  });
});

test("workspace creation refuses a symlinked base without touching the target", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const outside = await mkdtemp(join(tmpdir(), "apk-outside-"));
    try {
      await symlink(outside, join(directory, ".apk-workspaces"), "dir");
      const result = await runCli(["workspaces", "create", "--task", "0001", "--owner", "owner", "--json"], directory);
      assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
      assert.match(result.stderr, /inside the repository|escapes the allowed area|symbolic link/i);
      assert.equal((await readdir(outside)).filter((name) => name.startsWith("ws-")).length, 0, "outside target must stay untouched");
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test("workspace creation refuses to reuse an existing branch and preserves its tip", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const existing = await gitOutput(directory, ["rev-parse", "HEAD"]);
    await execFileAsync("git", ["branch", "apk/workspace/reused"], { cwd: directory });

    const result = await runCli([
      "workspaces", "create", "--task", "0001", "--owner", "owner", "--branch", "apk/workspace/reused", "--json",
    ], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /git worktree add failed/);
    assert.match(result.stderr, /Surviving creation state:/);
    assert.equal(await gitOutput(directory, ["rev-parse", "refs/heads/apk/workspace/reused"]), existing, "existing branch tip must be unchanged");
  });
});

test("workspace creation failure before Git leaves no durable intent", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const result = await runCli([
      "workspaces", "create", "--task", "0001", "--owner", "owner", "--baseline", "does-not-exist", "--json",
    ], directory);
    assert.equal(result.exitCode, 1, `${result.stdout}${result.stderr}`);
    assert.match(result.stderr, /Unknown baseline revision/);
    const intentsDir = join(directory, ".agentic", "workspaces", "intents");
    const intents = await pathExistsForTest(intentsDir) ? await readdir(intentsDir) : [];
    assert.equal(intents.length, 0, "pre-add validation must not publish an intent");
  });
});

async function writeRunSession(
  directory: string,
  taskId: string,
  runId: string,
  activation: string,
  resourceId = "worker-a",
): Promise<void> {
  const runDir = join(directory, ".agentic", "sessions", "work", taskId, runId);
  await mkdir(runDir, { recursive: true });
  await writeFile(join(runDir, "metadata.json"), JSON.stringify({ protocol: "apk-worker-v1", taskId, runId, owner: "owner", role: "implement", resourceId }), "utf8");
  await writeFile(join(runDir, "activation.json"), activation, "utf8");
}

function activationJson(taskId: string, runId: string): string {
  return JSON.stringify({
    protocol: "apk-worker-v1",
    taskId,
    runId,
    packageHash: "x",
    activatedAt: "2026-01-01T00:00:00.000Z",
  });
}

function workspaceWorker(id: string): Record<string, unknown> {
  return {
    id,
    modelId: "model-a",
    harnessId: "harness-a",
    location: "local",
    billingMode: "free",
    costClass: "local-free",
    availability: "available",
    capacity: 1,
    occupied: 0,
    capabilities: { roles: ["implementation"], tools: [], workspaceModes: [], workerProtocols: ["apk-worker-v1"] },
  };
}

async function writeWorkspaceRepo(directory: string): Promise<void> {
  await mkdir(join(directory, ".agentic"), { recursive: true });
  await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
    schemaVersion: 2,
    resources: {
      models: [{ id: "model-a", roles: ["implementation"] }],
      harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
      workers: [workspaceWorker("worker-a"), workspaceWorker("worker-b")],
    },
  }), "utf8");
}

async function readWorkspaceMarkerForTest(worktreePath: string): Promise<Record<string, unknown>> {
  const gitDir = (await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: worktreePath })).stdout.trim();
  return JSON.parse(await readFile(join(gitDir, WORKSPACE_MARKER_FILE), "utf8")) as Record<string, unknown>;
}

test("workspace run lifecycle treats terminal runs as historical and open runs as active", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeRunSession(directory, "0001", "run-x", JSON.stringify({
      protocol: "apk-worker-v1", taskId: "0001", runId: "run-x", packageHash: "x", activatedAt: "2026-01-01T00:00:00.000Z",
    }));
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-x" });

    // Open task + activated session -> active, cleanup refused.
    assert.equal((await assessWorkspaceRun(directory, "0001", "run-x")).state, "active");
    const open = await assessWorkspaceSafety(directory, created.record);
    assert.equal(open.safeToCleanup, false);
    assert.match(open.reason, /open activated run/);
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }),
      /Refusing to remove/,
    );
    assert.ok(await pathExistsForTest(created.record.worktreePath));

    // Done task + same activation -> terminal, cleanup allowed.
    await writeTaskFile(directory, "0001", "done", "owner");
    assert.equal((await assessWorkspaceRun(directory, "0001", "run-x")).state, "terminal");
    const terminal = await assessWorkspaceSafety(directory, created.record);
    assert.equal(terminal.safeToCleanup, true);
    const removed = await removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(removed.removed, true);
    assert.equal(await pathExistsForTest(created.record.worktreePath), false);
  });
});

test("workspace run lifecycle fails closed on malformed or unreadable session state", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeRunSession(directory, "0001", "run-x", activationJson("0001", "run-x"));
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-x" });

    // Corrupt the canonical activation after creation: cleanup must fail closed.
    await writeRunSession(directory, "0001", "run-x", "{ not json");

    const malformed = await assessWorkspaceRun(directory, "0001", "run-x");
    assert.equal(malformed.state, "unknown");
    const safety = await assessWorkspaceSafety(directory, created.record);
    assert.equal(safety.safeToCleanup, false);
    assert.match(safety.reason, /Cannot prove the bound run is inactive/);
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }),
      /Refusing to remove/,
    );

    // A globally unreadable session directory must also fail closed.
    await rm(join(directory, ".agentic", "sessions", "work"), { recursive: true, force: true });
    await writeFile(join(directory, ".agentic", "sessions", "work"), "not a directory", "utf8");
    const unreadable = await assessWorkspaceRun(directory, "0001", "run-x");
    assert.equal(unreadable.state, "unknown");
    assert.match(unreadable.reason, /scan failed/i);
  });
});

test("workspace create proves the canonical task/run/resource binding before mutation", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeRunSession(directory, "0001", "run-x", activationJson("0001", "run-x"), "worker-a");

    const created = await createWorkspace({
      rootDirectory: directory,
      taskId: "0001",
      owner: "owner",
      runId: "run-x",
      resourceId: "worker-a",
    });
    assert.equal(created.record.runId, "run-x");
    assert.equal(created.record.resourceId, "worker-a");

    // A done task with the exact matching canonical binding allows cleanup.
    await writeTaskFile(directory, "0001", "done", "owner");
    const terminal = await assessWorkspaceSafety(directory, created.record);
    assert.equal(terminal.safeToCleanup, true);
    const removed = await removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(removed.removed, true);
  });

  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeRunSession(directory, "0001", "run-x", activationJson("0001", "run-x"), "worker-a");
    await assert.rejects(
      () => createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-x", resourceId: "worker-b" }),
      /binding refused|does not match/i,
    );
  });

  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await assert.rejects(
      () => createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-absent" }),
      /binding refused|no canonical worker-session/i,
    );
  });

  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeTaskFile(directory, "0002", "doing", "owner");
    await writeRunSession(directory, "0001", "run-x", activationJson("0001", "run-x"), "worker-a");
    await assert.rejects(
      () => createWorkspace({ rootDirectory: directory, taskId: "0002", owner: "owner", runId: "run-x" }),
      /binding refused|no canonical worker-session/i,
    );
  });

  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeRunSession(directory, "0001", "run-x", "{ not json", "worker-a");
    await assert.rejects(
      () => createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-x" }),
      /binding refused|malformed/i,
    );
  });

  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await mkdir(join(directory, ".agentic", "sessions"), { recursive: true });
    await writeFile(join(directory, ".agentic", "sessions", "work"), "not a directory", "utf8");
    await assert.rejects(
      () => createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-x" }),
      /binding refused|unavailable|scan failed/i,
    );
  });

  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await assert.rejects(
      () => createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", resourceId: "worker-a" }),
      /requires a canonical run id/i,
    );
  });
});

test("workspace create infers and persists the canonical resource when --resource is omitted", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeRunSession(directory, "0001", "run-x", activationJson("0001", "run-x"), "worker-a");

    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-x" });
    assert.equal(created.record.runId, "run-x");
    assert.equal(created.record.resourceId, "worker-a");

    const record = JSON.parse(await readFile(workspaceRecordPath(directory, created.record.id), "utf8")) as WorkspaceRecord;
    assert.equal(record.resourceId, "worker-a");
    const marker = await readWorkspaceMarkerForTest(created.record.worktreePath);
    assert.equal(marker.resourceId, "worker-a");
    const entry = (await listWorkspaceStatuses(directory)).find((workspace) => workspace.id === created.record.id);
    assert.equal(entry?.resourceId, "worker-a");

    // Cleanup re-validates the inferred binding and succeeds for a terminal task.
    await writeTaskFile(directory, "0001", "done", "owner");
    const removed = await removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(removed.removed, true);
  });
});

test("workspace create keeps a legacy resource-less session without inventing a resource", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const runDir = join(directory, ".agentic", "sessions", "work", "0001", "run-legacy");
    await mkdir(runDir, { recursive: true });
    await writeFile(join(runDir, "metadata.json"), JSON.stringify({
      protocol: "apk-worker-v1", taskId: "0001", runId: "run-legacy", owner: "owner", role: "implement",
    }), "utf8");
    await writeFile(join(runDir, "activation.json"), activationJson("0001", "run-legacy"), "utf8");

    const created = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner", runId: "run-legacy" });
    assert.equal(created.record.resourceId, undefined);
    const record = JSON.parse(await readFile(workspaceRecordPath(directory, created.record.id), "utf8")) as WorkspaceRecord;
    assert.equal(record.resourceId, undefined);
    const marker = await readWorkspaceMarkerForTest(created.record.worktreePath);
    assert.equal(marker.resourceId, undefined);
  });
});

test("workspace cleanup refuses when the canonical run resource diverges from the record", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeWorkspaceRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeRunSession(directory, "0001", "run-x", activationJson("0001", "run-x"), "worker-a");
    const created = await createWorkspace({
      rootDirectory: directory,
      taskId: "0001",
      owner: "owner",
      runId: "run-x",
      resourceId: "worker-a",
    });

    // The record and its Git marker still agree; only the canonical session's
    // resource binding changed. Cleanup must re-validate and refuse.
    await writeRunSession(directory, "0001", "run-x", activationJson("0001", "run-x"), "worker-b");
    const assessed = await assessWorkspaceSafety(directory, created.record);
    assert.equal(assessed.state, "unknown");
    assert.equal(assessed.safeToCleanup, false);
    assert.match(assessed.reason, /resource identity mismatch/i);
    await assert.rejects(
      () => removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }),
      /Refusing to remove/,
    );
    assert.ok(await pathExistsForTest(created.record.worktreePath));
  });
});

test("workspace records bind distinct candidates across revisions", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const task = parseTaskMarkdown(buildTaskMarkdown("0001", "Task", "doing", "owner"));

    const first = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const subjectA = await captureTaskEvidenceSubject(first.record.worktreePath, task, ["README.md"]);
    await writeTaskFile(directory, "0001", "done", "owner");
    await removeWorkspace({ rootDirectory: directory, id: first.record.id, apply: true });

    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeFile(join(directory, "README.md"), "second\n", "utf8");
    await execFileAsync("git", ["commit", "-qam", "second"], { cwd: directory });

    const second = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const subjectB = await captureTaskEvidenceSubject(second.record.worktreePath, task, ["README.md"]);

    assert.notEqual(subjectA.candidateId, subjectB.candidateId);
    assert.notEqual(first.record.worktreeId, second.record.worktreeId);
    assert.notEqual(first.record.candidateRevision, second.record.candidateRevision);
    await writeTaskFile(directory, "0001", "done", "owner");
    await removeWorkspace({ rootDirectory: directory, id: second.record.id, apply: true });
  });
});

test("workspace records preserve candidate content across revision-only changes", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const task = parseTaskMarkdown(buildTaskMarkdown("0001", "Task", "doing", "owner"));

    const first = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const subjectA = await captureTaskEvidenceSubject(first.record.worktreePath, task, ["README.md"]);
    await writeTaskFile(directory, "0001", "done", "owner");
    await removeWorkspace({ rootDirectory: directory, id: first.record.id, apply: true });

    await writeTaskFile(directory, "0001", "doing", "owner");
    await writeFile(join(directory, "revision-only.txt"), "outside the declared candidate files\n", "utf8");
    await execFileAsync("git", ["add", "revision-only.txt"], { cwd: directory });
    await execFileAsync("git", ["commit", "-qm", "advance revision without changing README"], { cwd: directory });

    const second = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    const subjectB = await captureTaskEvidenceSubject(second.record.worktreePath, task, ["README.md"]);

    assert.equal(subjectA.candidateId, subjectB.candidateId);
    assert.notEqual(first.record.worktreeId, second.record.worktreeId);
    assert.notEqual(first.record.candidateRevision, second.record.candidateRevision);
    await writeTaskFile(directory, "0001", "done", "owner");
    await removeWorkspace({ rootDirectory: directory, id: second.record.id, apply: true });
  });
});

test("CLI workers fails closed when canonical session state is unreadable", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
      schemaVersion: 2,
      resources: {
        models: [{ id: "model-a", roles: ["implementation"] }],
        harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "worker-a", modelId: "model-a", harnessId: "harness-a", location: "local",
          billingMode: "free", costClass: "local-free", availability: "available", capacity: 1, occupied: 0,
          capabilities: { roles: ["implementation"] },
        }],
      },
    }), "utf8");
    await mkdir(join(directory, ".agentic", "sessions"), { recursive: true });
    await writeFile(join(directory, ".agentic", "sessions", "work"), "not a directory", "utf8");

    const result = await runCli(["workers", "--json"], directory);
    assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
    const payload = JSON.parse(result.stdout) as {
      workers: Array<{ id: string; state: string; capacity: number }>;
      diagnostics: string[];
    };
    const worker = payload.workers.find((entry) => entry.id === "worker-a");
    assert.equal(worker?.state, "unknown");
    assert.equal(worker?.capacity, 1);
    assert.ok(payload.diagnostics.some((diagnostic) => /session state unavailable/i.test(diagnostic)));
    assert.doesNotMatch(result.stdout, /"state": "ready"/);

    const human = await runCli(["workers"], directory);
    assert.equal(human.exitCode, 0, `${human.stdout}${human.stderr}`);
    assert.match(human.stdout, /worker-a unknown/);
  });
});

test("CLI attention fails conservatively without a resource registry", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2 }), "utf8");
    await writeFile(
      join(directory, ".tasks", "0001-task.md"),
      buildTaskMarkdown("0001", "Task", "doing", "codex-a"),
      "utf8",
    );

    const attention = await runCli(["attention", "--json"], directory);
    assert.equal(attention.exitCode, 0, `${attention.stdout}${attention.stderr}`);
    const payload = JSON.parse(attention.stdout) as { diagnostics: string[]; workers: unknown[] };
    assert.equal(payload.workers.length, 0);
    assert.ok(payload.diagnostics.some((diagnostic) => /No declared resource registry/.test(diagnostic)));
  });
});

test("CLI attention sanitizes lock liveness diagnostics", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2 }), "utf8");
    await writeFile(
      join(directory, ".tasks", "0001-task.md"),
      buildTaskMarkdown("0001", "Task", "doing", "codex-a"),
      "utf8",
    );
    await writeFile(join(directory, ".tasks", ".apk.lock"), JSON.stringify({
      schema: 1,
      ownerId: "remote-owner",
      kind: "task-mutation",
      pid: 424242,
      hostname: "some-other-host",
      processStart: "2026-09-11T00:00:00.000Z",
      created: "2026-09-11T00:00:00.000Z",
      command: "apk claim",
      taskId: "0001",
    }), "utf8");

    const attention = await runCli(["attention", "--json"], directory);
    assert.equal(attention.exitCode, 0, `${attention.stdout}${attention.stderr}`);
    assert.doesNotMatch(attention.stdout, /424242|some-other-host|pid/i);
    const payload = JSON.parse(attention.stdout) as { diagnostics: string[] };
    assert.ok(payload.diagnostics.some((diagnostic) => /lock is present/.test(diagnostic)));
  });
});

test("CLI adopt previews legacy migration without writes and applies it idempotently", async () => {
  await withTempDirectory(async (directory) => {
    await cp(
      join(process.cwd(), "src/core/tasks/fixtures/v0.3.1"),
      directory,
      { recursive: true },
    );
    const configPath = join(directory, ".agentic/config.json");
    const agentsPath = join(directory, "AGENTS.md");
    const taskPath = join(directory, ".tasks/0001-legacy-task.md");
    const beforeConfig = await readFile(configPath, "utf8");
    const beforeAgents = await readFile(agentsPath, "utf8");
    const beforeTask = await readFile(taskPath, "utf8");

    for (const command of [["doctor"], ["lint", "--json"], ["status"]] as const) {
      const result = await runCli(command, directory);
      assert.ok(
        command[0] === "lint" ? [0, 1].includes(result.exitCode) : result.exitCode === 0,
        `${command.join(" ")}: ${result.stdout}${result.stderr}`,
      );
      if (command[0] === "lint") {
        assert.match(result.stdout, /generated-file-missing/);
      }
    }

    const preview = await runCli(["adopt", "--preview"], directory);
    assert.equal(preview.exitCode, 0, `${preview.stdout}${preview.stderr}`);
    assert.match(preview.stdout, /Compatibility: legacy/);
    assert.match(preview.stdout, /update \.agentic\/config\.json/);
    assert.match(preview.stdout, /No files were written/);
    assert.equal(await readFile(configPath, "utf8"), beforeConfig);
    assert.equal(await readFile(agentsPath, "utf8"), beforeAgents);
    assert.equal(await readFile(taskPath, "utf8"), beforeTask);

    const applied = await runCli(["adopt", "--apply"], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);
    assert.match(applied.stdout, /Updated 1 file/);
    assert.equal((JSON.parse(await readFile(configPath, "utf8")) as { schemaVersion: number }).schemaVersion, 2);
    assert.equal(await readFile(agentsPath, "utf8"), beforeAgents);
    assert.equal(await readFile(taskPath, "utf8"), beforeTask);

    const repeated = await runCli(["adopt", "--apply"], directory);
    assert.equal(repeated.exitCode, 0, `${repeated.stdout}${repeated.stderr}`);
    assert.match(repeated.stdout, /Updated 0 file/);
  });
});

test("CLI init surfaces tracked APK operational state as a warning", async () => {
  await withTempDirectory(async (directory) => {
    await execFileAsync("git", ["init", "-q"], { cwd: directory });
    await execFileAsync("git", ["config", "user.email", "codex@example.test"], { cwd: directory });
    await execFileAsync("git", ["config", "user.name", "Codex"], { cwd: directory });
    await mkdir(join(directory, ".agentic", "runs"), { recursive: true });
    await writeFile(join(directory, ".agentic", "runs", "foo.jsonl"), "{}\n", "utf8");
    await execFileAsync("git", ["add", ".agentic/runs/foo.jsonl"], { cwd: directory });
    await execFileAsync("git", ["commit", "-q", "-m", "track runtime state"], { cwd: directory });

    const init = await runCli(["init"], directory);
    assert.equal(init.exitCode, 0, `${init.stdout}${init.stderr}`);
    assert.match(init.stderr, /Tracked APK operational state/);
    assert.match(init.stderr, /\.agentic\/runs\/foo\.jsonl/);

    const tracked = await execFileAsync("git", ["ls-files", ".agentic/runs/foo.jsonl"], { cwd: directory });
    assert.equal(tracked.stdout.trim(), ".agentic/runs/foo.jsonl");
  });
});

function buildTaskMarkdown(id: string, title: string, state: string, owner = "none"): string {
  return [
    `# Task ${id} - ${title}`,
    "",
    `State: ${state}`,
    `Owner: ${owner}`,
    "Mode: mvp",
    "Lane: implementation",
    "Scope: none",
    "Risk: low",
    "Parallel: false",
    "Depends on: none",
    "Tags: none",
    "",
    "## Goal",
    "",
    "A task.",
    "",
    "## Context files",
    "",
    "- AGENTS.md",
    "",
    "## Files allowed to edit",
    "",
    `- .tasks/${id}-task.md`,
    "",
    "## Files forbidden to edit",
    "",
    "- package.json",
    "",
    "## Steps",
    "",
    "1. Do something.",
    "",
    "## Acceptance criteria",
    "",
    "- It works.",
    "",
    "## Verification commands",
    "",
    "- pnpm test",
    "",
    "## Documentation updates",
    "",
    "- docs/progress.md",
    "",
    "## Notes",
    "",
    "None.",
    "",
  ].join("\n");
}

test("CLI tasks hides done and canceled tasks by default", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");
    await writeFile(join(tasksDir, "0002-done-task.md"), buildTaskMarkdown("0002", "Done Task", "done", "archive"), "utf8");
    await writeFile(join(tasksDir, "0003-canceled-task.md"), buildTaskMarkdown("0003", "Canceled Task", "canceled"), "utf8");

    const defaultResult = await runCli(["tasks"], directory);
    assert.equal(defaultResult.exitCode, 0);
    assert.match(defaultResult.stdout, /0001/);
    assert.doesNotMatch(defaultResult.stdout, /0002/);
    assert.doesNotMatch(defaultResult.stdout, /0003/);
  });
});



test("CLI tasks rejects unknown options", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });

    const result = await runCli(["tasks", "--unknown"], directory);
    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/Unknown option: --unknown/) || result.stderr.match(/Unknown option: --unknown/),
      "Expected error about unknown option",
    );
  });
});

test("CLI tasks help shows active filtering info", async () => {
  const result = await runCli(["tasks", "--help"]);
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /--all/);
  assert.match(result.stdout, /active tasks/);
});

test("CLI status shows compact workflow state", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");

    const result = await runCli(["status"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Mode:/);
    assert.match(result.stdout, /Tasks:/);
    assert.match(result.stdout, /todo:1/);
    assert.match(result.stdout, /Next task: 0001 Todo Task/);
    assert.match(result.stdout, /Generated instructions:/);
    assert.match(result.stdout, /Latest run:/);
    assert.match(result.stdout, /Active tasks:/);
    assert.match(result.stdout, /0001 \[todo\]/);
    assert.match(result.stdout, /gate=blocked/);
    assert.match(result.stdout, /Warnings:/);
  });
});

async function writeStatusFixture(directory: string, states: string[]): Promise<void> {
  await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
  await Promise.all(states.map((state, index) => {
    const id = String(index + 1).padStart(4, "0");
    return writeFile(join(directory, ".tasks", `${id}-task.md`),
      buildTaskMarkdown(id, `Fixture ${id}`, state, state === "todo" ? "none" : "fixture-owner"));
  }));
}

for (const state of ["doing", "review", "blocked"]) {
  test(`CLI status selection prioritizes later ${state} over 32 todo tasks`, async () => {
    await withTempDirectory(async (directory) => {
      await writeStatusFixture(directory, [...Array<string>(32).fill("todo"), state]);
      const registered = await runCli(["agent", "register", "--id", "fixture-owner", "--platform", "codex", "--model", "test"], directory);
      assert.equal(registered.exitCode, 0);
      const compact = await runCli(["status"], directory);
      const detail = await runCli(["status", "--detail"], directory);
      const attention = await runCli(["attention", "--json"], directory);
      assert.equal(compact.exitCode, 0);
      assert.equal(detail.exitCode, 0);
      assert.equal(attention.exitCode, 0);
      assert.match(compact.stdout, new RegExp(`0033 \\[${state}\\]`));
      assert.match(detail.stdout, /Task 0033: Fixture 0033/);
      assert.equal((detail.stdout.match(/^Task \d+:/gm) ?? []).length, 32);
      assert.match(compact.stdout, /todo:32/);
      assert.match(compact.stdout, /Next task: 0001/);
      assert.match(compact.stdout, /omitted=1; omitted actionable=0/);
      assert.deepEqual(JSON.parse(attention.stdout).items.map((item: { taskId: string }) => item.taskId), ["0033"]);
      const listing = await runCli(["tasks", "--state", state], directory);
      assert.match(listing.stdout, /0033/);
      const next = await runCli(["next-task"], directory);
      assert.match(next.stdout, /0001/);
    });
  });
}

test("CLI status selection reports exact omitted actionable coverage and complete counts", async () => {
  await withTempDirectory(async (directory) => {
    await writeStatusFixture(directory, ["todo", ...Array<string>(12).fill("blocked"), ...Array<string>(12).fill("review"), ...Array<string>(12).fill("doing")]);
    await writeFile(join(directory, ".tasks", "archive", "0099-done.md"), buildTaskMarkdown("0099", "Archived", "done", "fixture-owner"));
    const first = await runCli(["status", "--detail"], directory);
    const second = await runCli(["status", "--detail"], directory);
    assert.equal(first.exitCode, 0);
    const ids = [...first.stdout.matchAll(/^Task (\d+):/gm)].map((match) => match[1]);
    assert.deepEqual(ids, [...Array.from({ length: 12 }, (_, i) => i + 26), ...Array.from({ length: 12 }, (_, i) => i + 14), ...Array.from({ length: 8 }, (_, i) => i + 2)].map((id) => String(id).padStart(4, "0")));
    assert.deepEqual([...second.stdout.matchAll(/^Task (\d+):/gm)].map((match) => match[1]), ids);
    assert.match(first.stdout, /todo:1, doing:12, review:12, done:1, blocked:12, canceled:0, archived:1/);
    assert.match(first.stdout, /detailed projection incomplete; omitted=5; omitted actionable=4/);
    const attention = await runCli(["attention", "--json"], directory);
    assert.equal(attention.exitCode, 0);
    const view = JSON.parse(attention.stdout);
    assert.deepEqual(view.items.map((item: { taskId: string }) => item.taskId).sort(), [...ids].sort());
    assert.match(view.diagnostics.join("\n"), /omitted actionable=4/);
  });
});

test("CLI status selection uses numeric ids then paths and handles empty or missing inventory", async () => {
  await withTempDirectory(async (directory) => {
    for (const create of [false, true]) {
      if (create) await writeStatusFixture(directory, []);
      for (const args of [["status"], ["status", "--detail"], ["attention", "--json"]]) {
        const result = await runCli(args, directory);
        assert.equal(result.exitCode, 0);
        assert.doesNotMatch(result.stdout, /truncated|incomplete/);
        if (args[0] === "status") assert.match(result.stdout, /Active tasks:\n- none/);
        else assert.deepEqual(JSON.parse(result.stdout).items, []);
      }
    }
    for (const [name, id, title] of [["z", "0002", "Second path"], ["a", "0002", "First path"], ["b", "0010", "Ten"], ["c", "0001", "One"]]) {
      await writeFile(join(directory, ".tasks", `${name}.md`), buildTaskMarkdown(id!, title!, "doing", "fixture-owner"));
    }
    const result = await runCli(["status", "--detail"], directory);
    assert.deepEqual([...result.stdout.matchAll(/^Task (.*): (.*)$/gm)].map((match) => match[2]), ["One", "First path", "Second path", "Ten"]);
  });
});

test("CLI status selection bounds unreadable task content and diagnostics", async () => {
  await withTempDirectory(async (directory) => {
    await writeStatusFixture(directory, ["doing"]);
    await writeFile(join(directory, ".tasks", "oversized.md"), "x".repeat(1024 * 1024 + 1));
    await mkdir(join(directory, ".tasks", "directory.md"));
    for (let index = 0; index < 12; index += 1) {
      await writeFile(join(directory, ".tasks", `broken-${index}.md`), "# Broken\n");
    }
    const status = await runCli(["status", "--detail"], directory);
    const attention = await runCli(["attention", "--json"], directory);
    assert.equal(status.exitCode, 0);
    assert.equal(attention.exitCode, 0);
    assert.match(status.stdout, /inventory incomplete \(14 read\/parse failures\)/);
    assert.equal((status.stdout.match(/task parse warning:/g) ?? []).length, 8);
    assert.match(status.stdout, /Task 0001:/);
    assert.match(status.stdout, /Gate: unavailable/);
    assert.equal(JSON.parse(attention.stdout).items[0].review.status, "unknown");
  });
});

test("CLI status selection keeps malformed tasks and evidence fail closed", async () => {
  await withTempDirectory(async (directory) => {
    await writeStatusFixture(directory, ["review"]);
    await writeFile(join(directory, ".tasks", "broken.md"), "# Broken\n");
    for (const args of [["status"], ["status", "--detail"], ["attention", "--json"]]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0);
      assert.match(result.stdout, /task parse warning/);
      assert.match(result.stdout, /0001/);
      assert.match(result.stdout, /unavailable|unknown/);
      assert.doesNotMatch(result.stdout, /gate=pass|Gate: pass/);
    }
    await rm(join(directory, ".tasks", "broken.md"));
    await mkdir(join(directory, ".agentic"), { recursive: true });
    for (const evidence of ["{broken json\n", "directory"]) {
      const path = join(directory, ".agentic", "evidence.jsonl");
      if (evidence === "directory") {
        await rm(path);
        await mkdir(path);
      } else await writeFile(path, evidence);
      const status = await runCli(["status", "--detail"], directory);
      const attention = await runCli(["attention", "--json"], directory);
      assert.equal(status.exitCode, 0);
      assert.equal(attention.exitCode, 0);
      assert.match(status.stdout, /Gate: unavailable/);
      assert.match(status.stdout, /Warnings:.*gate unavailable/);
      assert.equal(JSON.parse(attention.stdout).items[0].review.status, "unknown");
    }
  });
});

test("CLI status help shows usage", async () => {
  const result = await runCli(["status", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk status \[--detail\|--json\]/);
  assert.match(result.stdout, /bounded gate, evidence and provenance/);
});

test("CLI status shows ready and dependency-blocked next actions", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-done-task.md"), buildTaskMarkdown("0001", "Done Task", "done", "archive"), "utf8");
    await writeFile(
      join(tasksDir, "0002-ready-task.md"),
      buildTaskMarkdown("0002", "Ready Task", "todo").replace("Depends on: none", "Depends on: 0001"),
      "utf8",
    );
    await writeFile(
      join(tasksDir, "0003-blocked-task.md"),
      buildTaskMarkdown("0003", "Blocked Task", "todo").replace("Depends on: none", "Depends on: 0099"),
      "utf8",
    );

    const result = await runCli(["status"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /0002 \[todo\].*deps=ready.*next=claim with --owner <agent-id>/);
    assert.match(result.stdout, /0003 \[todo\].*deps=blocked\(0099\).*next=wait for dependencies: 0099/);
  });
});

test("CLI status detail matches gate blockers and includes pending live review", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    const task = buildTaskMarkdown("0001", "Live Task", "doing", "codex-owner")
      .replace("Risk: low", "Risk: medium")
      .replace(
        "## Verification commands\n\n- pnpm test",
        "## Verification\n\n- `{" +
          "\"id\":\"live-smoke\",\"type\":\"manual\",\"required\":true,\"environment\":\"live\",\"profile\":\"trusted\",\"instruction\":\"Check the live candidate.\",\"evidence\":\"release URL\"" +
          "}`",
      );
    await writeFile(join(tasksDir, "0001-live-task.md"), task, "utf8");

    const status = await runCli(["status", "--detail"], directory);
    const gate = await runCli(["task", "gate", "0001"], directory);

    assert.equal(status.exitCode, 0);
    assert.equal(gate.exitCode, 1);
    assert.match(status.stdout, /Task 0001: Live Task/);
    assert.match(status.stdout, /Policy: .*review=none/);
    assert.match(status.stdout, /Verification: required=1/);
    assert.match(status.stdout, /Review: not-required/);
    assert.match(status.stdout, /Provenance:/);
    assert.match(gate.stdout, /live-smoke/);
    assert.match(status.stdout, /live-smoke/);
  });
});

test("CLI status projects unavailable scope and low-risk review correctly", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(
      join(directory, ".tasks", "0001-local-task.md"),
      buildTaskMarkdown("0001", "Local Task", "doing", "codex-owner"),
      "utf8",
    );
    const status = await runCli(["status", "--detail"], directory);
    assert.equal(status.exitCode, 0);
    assert.match(status.stdout, /Scope: unavailable/);
    assert.match(status.stdout, /Review: not-required/);
  });
});

test("CLI status exposes stale verification and task-attributed changed counts", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const task = buildTaskMarkdown("0001", "Status Task", "todo")
      .replace("- .tasks/0001-task.md", "- src/**")
      .replace("- pnpm test", "- node -e \"process.exit(0)\"");
    await writeFile(join(directory, ".tasks", "0001-status-task.md"), task, "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);
    await runCli(["claim", "0001", "--owner", "codex-a"], directory);
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "change.ts"), "export const v = 1;\n", "utf8");
    const verification = await runCli(["task", "verify", "0001", "--owner", "codex-a"], directory);
    assert.equal(verification.exitCode, 0);
    await writeFile(join(directory, "src", "change.ts"), "export const v = 2;\n", "utf8");
    await writeFile(join(directory, "unrelated.txt"), "parallel task\n", "utf8");

    const status = await runCli(["status", "--detail"], directory);
    assert.equal(status.exitCode, 0);
    assert.match(status.stdout, /Verification: required=1; passed=0; failed=0; pending=0; missing=0; stale=1; unknown=0/);
    assert.match(status.stdout, /Provenance: .*changed-files=1/);
  });
});

test("CLI status reports broken task files as warnings", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-broken.md"), "# Broken\n", "utf8");

    const result = await runCli(["status"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /task parse warning/);
  });
});

test("CLI doctor --json is an offline installation identity projection without perf or project effects", async () => {
  await withTempDirectory(async directory => {
    assert.equal((await runCli(["perf", "start", "--label", "private-session"], directory)).exitCode, 0);
    assert.equal((await runCli(["perf", "status"], directory)).exitCode, 0);
    const trace = join(directory, ".agentic/perf/trace.jsonl");
    const before = await readFile(trace, "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      devDependencies: { "agentic-project-kit": "https://secret-token@github.com/private/project#v0.5.1" },
    }));
    await mkdir(join(directory, "node_modules/.bin"), { recursive: true });
    await mkdir(join(directory, "scripts"));
    for (const file of ["node_modules/.bin/apk", "scripts/apk.sh"]) {
      await writeFile(join(directory, file), "#!/bin/sh\ntouch SHOULD_NOT_EXIST\n", { mode: 0o755 });
    }
    const listing = (await readdir(directory, { recursive: true })).sort();
    const result = await runCli(["doctor", "--json"], directory);
    assert.equal(result.exitCode, 0);
    assert.equal(result.stderr, "");
    const report = JSON.parse(result.stdout);
    assert.equal(report.protocol, "apk-installation-v1");
    assert.equal(report.declared.status, "unfixed");
    assert.equal(report.installed.status, "absent");
    assert.equal(report.launcher.status, "observed");
    assert.match(report.launcher.distSha256, /^[\da-f]{64}$/);
    assert.equal(report.admission.status, "unknown");
    assert.doesNotMatch(result.stdout, /secret-token|private|SHOULD_NOT_EXIST/);
    assert.ok(!result.stdout.includes(directory) && !result.stdout.includes(freshCliPath));
    assert.equal((await runCli(["doctor", "--json", "--json"], directory)).exitCode, 1);
    assert.deepEqual((await readdir(directory, { recursive: true })).sort(), listing);
    assert.equal(await readFile(trace, "utf8"), before);
  });
});

test("CLI doctor help shows usage", async () => {
  const result = await runCli(["doctor", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk doctor/);
});

test("CLI doctor reports warnings without failing", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");

    const result = await runCli(["doctor"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Doctor:/);
    assert.match(result.stdout, /warn:/);
    assert.match(result.stdout, /Result: pass/);
  });
});




test("CLI quality detect exposes the shared capability result in JSON", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "package.json"), JSON.stringify({
      scripts: { test: "node --test", lint: "eslint ." },
    }), "utf8");
    await writeFile(join(directory, ".gitlab-ci.yml"), "test: {}\n", "utf8");

    const result = await runCli(["quality", "detect", "--json"], directory);

    assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
    const payload = JSON.parse(result.stdout) as {
      capabilities: Array<{ id: string; status: string; evidence: Array<{ source: string }> }>;
      policy: { status: string };
    };
    assert.equal(payload.policy.status, "pass");
    assert.deepEqual(payload.capabilities.map((capability) => capability.id), [
      "typecheck", "lint", "tests", "build", "coverage", "hooks", "ci",
    ]);
    assert.equal(payload.capabilities.find((capability) => capability.id === "lint")?.status, "detected");
    assert.equal(payload.capabilities.find((capability) => capability.id === "ci")?.status, "detected");
  });
});

test("CLI lock diagnostics preserve live owners and explicitly recover malformed locks", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    const lockPath = join(tasksDir, ".apk.lock");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(lockPath, JSON.stringify({
      schema: 1,
      ownerId: "parent-process",
      kind: "task-mutation",
      pid: process.pid,
      hostname: hostname(),
      processStart: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      created: "2026-01-01T00:00:01.000Z",
      command: "test holder",
      taskId: "0001",
    }), "utf8");

    const live = await runCli(["task", "lock", "status", "--kind", "task"], directory);
    assert.equal(live.exitCode, 0);
    assert.match(live.stdout, /task: live:.*pid=.*lock is old but cannot be stolen/);
    const refused = await runCli(["task", "lock", "recover", "--kind", "task", "--force"], directory);
    assert.equal(refused.exitCode, 1);
    assert.match(refused.stderr, /Refusing to recover a live lock/);
    assert.match((await runCli(["status"], directory)).stdout, /task lock: live:/);
    assert.match((await runCli(["doctor"], directory)).stdout, /task lock: live:/);

    await writeFile(lockPath, "broken", "utf8");
    const malformed = await runCli(["task", "lock", "status", "--kind", "task"], directory);
    assert.equal(malformed.exitCode, 1);
    assert.match(malformed.stdout, /malformed:.*lock recover.*--force/);
    const doctor = await runCli(["doctor"], directory);
    assert.equal(doctor.exitCode, 1);
    assert.match(doctor.stdout, /task lock: malformed:/);
    const recovered = await runCli(["task", "lock", "recover", "--kind", "task", "--force"], directory);
    assert.equal(recovered.exitCode, 0);
    assert.match(recovered.stdout, /recovered; absent:/);
  });
});

test("CLI lock recovery refuses symlinked task storage without deleting outside the repository", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-cli-lock-outside-"));
    try {
      const outsideLock = join(outside, ".apk.lock");
      await writeFile(outsideLock, "broken", "utf8");
      await symlink(outside, join(directory, ".tasks"));

      const status = await runCli(["task", "lock", "status", "--kind", "task"], directory);
      assert.equal(status.exitCode, 1);
      assert.match(status.stderr, /symbolic link/i);

      const recovered = await runCli(["task", "lock", "recover", "--kind", "task", "--force"], directory);
      assert.equal(recovered.exitCode, 1);
      assert.match(recovered.stderr, /symbolic link/i);
      assert.equal(await readFile(outsideLock, "utf8"), "broken");
    } finally {
      await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("CLI execution calibration refuses a symlinked .agentic directory without writing outside the repository", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-cli-calibration-outside-"));
    try {
      await symlink(outside, join(directory, ".agentic"));
      const recommendation = JSON.stringify({
        protocol: "apk-calibration-v1-result",
        profile: "local",
        routes: {},
        planner: "fixture-planner",
      });
      const result = await runCli(["execution", "calibrate", "--recommendation", recommendation, "--apply"], directory);
      assert.equal(result.exitCode, 1);
      assert.match(result.stderr, /symbolic link/i);
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("CLI proposals add list show validate and lifecycle transitions stay outside tasks", async () => {
  await withTempDirectory(async (directory) => {
    const added = await runCli([
      "proposal", "add", "--title", "Evidence bound proposal", "--kind", "research",
      "--summary", "A short research proposal.", "--observations", "One observation.",
      "--json",
    ], directory);
    assert.equal(added.exitCode, 0, added.stderr);
    const item = JSON.parse(added.stdout) as { id: string; slug: string; path: string; status: string };
    assert.equal(item.status, "proposed");
    assert.equal(item.path, `docs/proposals/${item.slug}.md`);
    assert.match(await readFile(join(directory, item.path), "utf8"), /# Evidence bound proposal/);
    await assert.rejects(() => stat(join(directory, ".tasks")), { code: "ENOENT" });
    await assert.rejects(() => stat(join(directory, ".git")), { code: "ENOENT" });

    const listed = await runCli(["proposal", "list", "--json"], directory);
    assert.equal(listed.exitCode, 0, listed.stderr);
    assert.equal((JSON.parse(listed.stdout) as { items: unknown[] }).items.length, 1);

    const shown = await runCli(["proposal", "show", item.id, "--json"], directory);
    assert.equal(shown.exitCode, 0, shown.stderr);
    const shownSnapshot = JSON.parse(shown.stdout) as { proposal: { id: string }; revision: string };
    assert.equal(shownSnapshot.proposal.id, item.id);
    assert.match(shownSnapshot.revision, /^[a-f0-9]{64}$/);

    const validated = await runCli(["proposal", "validate", "--json"], directory);
    assert.equal(validated.exitCode, 0, validated.stderr);

    const missingReason = await runCli(["proposal", "accept", item.slug, "--actor", "operator"], directory);
    assert.equal(missingReason.exitCode, 1);
    assert.match(missingReason.stderr, /--reason is required/);
    const missingReasonJson = await runCli(["proposal", "accept", item.slug, "--actor", "operator", "--json"], directory);
    assert.equal(missingReasonJson.exitCode, 1);
    assert.match((JSON.parse(missingReasonJson.stderr) as { error: { message: string } }).error.message, /--reason is required/);

    const accepted = await runCli([
      "proposal", "accept", item.slug, "--actor", "operator", "--reason", "Accept for planning.", "--json",
    ], directory);
    assert.equal(accepted.exitCode, 0, accepted.stderr);
    const acceptedSnapshot = JSON.parse(accepted.stdout) as { proposal: { status: string; decisions: unknown[] }; revision: string };
    assert.equal(acceptedSnapshot.proposal.status, "accepted");
    assert.equal(acceptedSnapshot.proposal.decisions.length, 1);

    const invalid = await runCli([
      "proposal", "reject", item.slug, "--actor", "operator", "--reason", "Reverse it.",
    ], directory);
    assert.equal(invalid.exitCode, 1);
    assert.match(invalid.stderr, /only a proposed proposal/);

    const second = await runCli(["proposal", "add", "--title", "Successor proposal", "--summary", "Successor.", "--json"], directory);
    assert.equal(second.exitCode, 0, second.stderr);
    const successor = JSON.parse(second.stdout) as { id: string; slug: string };
    const superseded = await runCli([
      "proposal", "supersede", item.slug, "--by", successor.id, "--actor", "operator", "--reason", "Replaced.", "--json",
    ], directory);
    assert.equal(superseded.exitCode, 0, superseded.stderr);
    const supersededSnapshot = JSON.parse(superseded.stdout) as { proposal: { status: string; supersededBy: string } };
    assert.equal(supersededSnapshot.proposal.status, "superseded");
    assert.equal(supersededSnapshot.proposal.supersededBy, successor.id);

    const stale = await runCli([
      "proposal", "accept", successor.slug, "--actor", "operator", "--reason", "Stale.", "--expect-revision", "0".repeat(64),
    ], directory);
    assert.equal(stale.exitCode, 1);
    assert.match(stale.stderr, /revision changed/);
  });
});

test("CLI proposal link requires a verifiable canonical or backlog reference", async () => {
  await withTempDirectory(async (directory) => {
    const added = await runCli(["proposal", "add", "--title", "Linkable proposal", "--summary", "Link.", "--json"], directory);
    assert.equal(added.exitCode, 0, added.stderr);
    const item = JSON.parse(added.stdout) as { id: string; slug: string };
    await mkdir(join(directory, "docs"), { recursive: true });
    await writeFile(join(directory, "docs", "architecture.md"), `# Architecture\n\nProposal-Id: ${item.id}\n`, "utf8");
    const before = await readFile(join(directory, "docs", "architecture.md"), "utf8");

    const linked = await runCli(["proposal", "link", item.slug, "--canonical", "docs/architecture.md", "--json"], directory);
    assert.equal(linked.exitCode, 0, linked.stderr);
    const snapshot = JSON.parse(linked.stdout) as { proposal: { canonical: string } };
    assert.equal(snapshot.proposal.canonical, "docs/architecture.md");
    assert.equal(await readFile(join(directory, "docs", "architecture.md"), "utf8"), before);

    await writeFile(join(directory, "docs", "other.md"), "# Other\n\nNo proposal reference.\n", "utf8");
    const refused = await runCli(["proposal", "link", item.slug, "--canonical", "docs/other.md"], directory);
    assert.equal(refused.exitCode, 1);
    assert.match(refused.stderr, /verifiable reference/);

    await mkdir(join(directory, ".tasks", "backlog"), { recursive: true });
    await writeFile(join(directory, ".tasks", "backlog", "card.md"), `# Card\n\nProposal-Id: ${item.id}\n`, "utf8");
    const backlog = await runCli(["proposal", "link", item.slug, "--backlog", "card", "--json"], directory);
    assert.equal(backlog.exitCode, 0, backlog.stderr);
    assert.equal((JSON.parse(backlog.stdout) as { proposal: { backlog: string } }).proposal.backlog, "card");
  });
});

test("CLI proposal commit refuses an unstaged rename that would duplicate identity", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory, encoding: "utf8" });
    await git("init", "--quiet");
    await git("config", "user.email", "fixture@example.test");
    await git("config", "user.name", "Fixture");
    await writeFile(join(directory, "README.md"), "baseline\n", "utf8");
    await git("add", "README.md");
    await git("commit", "--quiet", "-m", "baseline");
    const add = await runCli(["proposal", "add", "--title", "Rename CLI", "--summary", "Rename.", "--json"], directory);
    assert.equal(add.exitCode, 0, add.stderr);
    const item = JSON.parse(add.stdout) as { slug: string; path: string };
    const committed = await runCli(["proposal", "commit", item.slug], directory);
    assert.equal(committed.exitCode, 0, committed.stderr);
    await git("mv", item.path, "docs/proposals/renamed-cli.md");
    await git("reset", "--", "docs/proposals/renamed-cli.md", item.path);
    const refused = await runCli(["proposal", "commit", "renamed-cli"], directory);
    assert.equal(refused.exitCode, 1);
    assert.match(refused.stderr, /duplicate Proposal-Id|separate controlled git mv commit/);
  });
});

test("CLI concurrent proposal decisions serialize and only one succeeds", async () => {
  await withTempDirectory(async (directory) => {
    const added = await runCli(["proposal", "add", "--title", "Concurrent CLI proposal", "--summary", "Race.", "--json"], directory);
    assert.equal(added.exitCode, 0, added.stderr);
    const item = JSON.parse(added.stdout) as { slug: string };
    const [accepted, rejected] = await Promise.all([
      runCli(["proposal", "accept", item.slug, "--actor", "operator-a", "--reason", "Accept."], directory),
      runCli(["proposal", "reject", item.slug, "--actor", "operator-b", "--reason", "Reject."], directory),
    ]);
    assert.equal([accepted.exitCode, rejected.exitCode].filter((code) => code === 0).length, 1);
    const shown = JSON.parse((await runCli(["proposal", "show", item.slug, "--json"], directory)).stdout) as {
      proposal: { status: string; decisions: unknown[] };
    };
    assert.ok(shown.proposal.status === "accepted" || shown.proposal.status === "rejected");
    assert.equal(shown.proposal.decisions.length, 1);
  });
});

test("CLI proposal commit publishes one proposal without touching unrelated staged work", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory, encoding: "utf8" });
    await git("init", "--quiet");
    await git("config", "user.email", "fixture@example.test");
    await git("config", "user.name", "Fixture");
    await writeFile(join(directory, "README.md"), "baseline\n", "utf8");
    await git("add", "README.md");
    await git("commit", "--quiet", "-m", "baseline");
    await writeFile(join(directory, "app.ts"), "export const value = 1;\n", "utf8");
    await git("add", "app.ts");
    await git("commit", "--quiet", "-m", "app");
    await writeFile(join(directory, "app.ts"), "export const value = 2;\n", "utf8");
    await git("add", "app.ts");

    const add = await runCli(["proposal", "add", "--title", "CLI commit proposal", "--summary", "Commit.", "--json"], directory);
    assert.equal(add.exitCode, 0, add.stderr);
    const item = JSON.parse(add.stdout) as { slug: string; path: string };
    const commit = await runCli(["proposal", "commit", item.slug, "--json"], directory);
    assert.equal(commit.exitCode, 0, commit.stderr);
    const result = JSON.parse(commit.stdout) as { commitId: string; path: string };
    assert.equal(result.path, item.path);
    assert.equal((await git("show", "--pretty=format:", "--name-only", "HEAD")).stdout.trim(), item.path);
    assert.equal((await git("diff", "--cached", "--name-only")).stdout.trim(), "app.ts");
    assert.equal((await git("rev-parse", "HEAD")).stdout.trim(), result.commitId);
  });
});

test("CLI evidence lock recovery refuses a symlinked .agentic directory without deleting outside the repository", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-cli-evidence-lock-outside-"));
    try {
      const outsideLock = join(outside, "evidence.append.lock");
      await writeFile(outsideLock, "broken", "utf8");
      await symlink(outside, join(directory, ".agentic"));

      const recovered = await runCli(["task", "lock", "recover", "--kind", "evidence", "--force"], directory);
      assert.equal(recovered.exitCode, 1);
      assert.match(recovered.stderr, /symbolic link/i);
      assert.equal(await readFile(outsideLock, "utf8"), "broken");
    } finally {
      await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("CLI doctor fails on broken task files", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-broken.md"), "# Broken\n", "utf8");

    const result = await runCli(["doctor"], directory);

    assert.equal(result.exitCode, 1);
    assert.match(result.stdout, /tasks:/);
    assert.match(result.stdout, /Result: fail/);
  });
});

test("CLI suggest-context returns deterministic local candidates", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, "src", "auth"), { recursive: true });
    await mkdir(join(directory, "src", "auth", "__tests__"), { recursive: true });
    await writeFile(join(directory, "src", "auth", "middleware.ts"), "export {}\n", "utf8");
    await writeFile(join(directory, "src", "auth", "__tests__", "middleware.test.ts"), "test('x', () => {});\n", "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({}), "utf8");

    const result = await runCli(["suggest-context", "Add auth middleware", "--limit", "4"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Suggestions/);
    assert.match(result.stdout, /\[implementation; score=.*; /);
    assert.match(result.stdout, /Context files/);
    assert.match(result.stdout, /Files allowed to edit/);
    assert.match(result.stdout, /src\/auth\/middleware\.ts/);
    assert.doesNotMatch(result.stdout, /node_modules/);
  });
});

test("CLI suggest-context help shows usage", async () => {
  const result = await runCli(["suggest-context", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk suggest-context/);
});

test("CLI work claims todo task and prints prompt", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");
    await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);

    const result = await runCli(["work", "0001", "--owner", "codex-a", "--target", "codex", "--level", "2"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Agent: codex/);
    assert.match(result.stdout, /Claimed: yes/);
    assert.match(result.stdout, /Worker role: implement/);
    assert.match(result.stdout, /Run:/);
    assert.match(result.stdout, /pnpm exec apk task verify 0001 --owner codex-a/);
    assert.match(await readFile(join(directory, ".tasks", "0001-todo-task.md"), "utf8"), /State: doing/);
  });
});

test("CLI context and prompt accept budgeted packs and report overflow", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");

    const context = await runCli(["context", "0001", "--budget", "1000"], directory);
    assert.equal(context.exitCode, 0);
    assert.match(context.stdout, /Budget: 1000 units/);
    assert.match(context.stdout, /Estimated units:/);

    const prompt = await runCli(["prompt", "codex", "--task", "0001", "--budget", "1000"], directory);
    assert.equal(prompt.exitCode, 0);
    assert.match(prompt.stdout, /Context budget: 1000 units/);

    const overflow = await runCli(["context", "0001", "--budget", "1"], directory);
    assert.equal(overflow.exitCode, 1);
    assert.match(overflow.stdout, /Required context uses .* exceeding budget 1/);
  });
});

test("CLI agent prompt uses repo-local apk commands", async () => {
  const result = await runCli(["agent", "prompt", "--platform", "codex"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /pnpm exec apk agent register --id codex-a/);
  assert.match(result.stdout, /pnpm exec apk claim <task-id> --owner <agent-id>/);
  assert.match(result.stdout, /pnpm exec apk prompt codex --task <task-id> --level 2/);
  assert.doesNotMatch(result.stdout, /^apk agent register/m);
  assert.doesNotMatch(result.stdout, /apk prompt <platform>/);
});

test("CLI work refuses unregistered owner", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");

    const result = await runCli(["work", "0001", "--owner", "codex-a", "--target", "codex"], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/Agent is not registered/) || result.stderr.match(/Agent is not registered/),
      "Expected unregistered owner error",
    );
  });
});

test("CLI work can write a session prompt", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");
    await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);

    const result = await runCli(["work", "0001", "--owner", "codex-a", "--target", "codex", "--write-session"], directory);
    const sessionMatch = /Session: (.+prompt\.md)/.exec(result.stdout);

    assert.equal(result.exitCode, 0);
    assert.ok(sessionMatch, "Expected session path in output");
    assert.match(await readFile(join(directory, sessionMatch![1]), "utf8"), /Agent: codex/);
  });
});

test("F09 CLI work issues bounded worker summaries for multiline task goals", async () => {
  const suffix = "… [full goal: task contract]";
  const nearBoundary = "x".repeat(320 - suffix.length - 1);
  const cases = [
    { goal: "Keep a one-line goal.", summary: "Keep a one-line goal." },
    { goal: "Preserve the original work.\nVerify the result.", summary: "Preserve the original work. Verify the result." },
    { goal: "Preserve the original work.\r\nVerify the result.", summary: "Preserve the original work. Verify the result." },
    { goal: `${nearBoundary}😀\n${"follow-up ".repeat(10)}end`, summary: nearBoundary + suffix },
  ];
  for (const { goal, summary } of cases) {
    await withTempDirectory(async (directory) => {
      await mkdir(join(directory, ".tasks"), { recursive: true });
      const taskPath = join(directory, ".tasks", "0001-task.md");
      await writeFile(taskPath, buildTaskMarkdown("0001", "Worker goal", "todo").replace("A task.", goal));
      const registration = await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);
      assert.equal(registration.exitCode, 0, registration.stderr);

      const result = await runCli(["work", "0001", "--owner", "codex-a", "--target", "codex", "--write-session", "--json"], directory);
      assert.equal(result.exitCode, 0, result.stderr);
      const issued = JSON.parse(result.stdout);
      assert.equal(issued.workerPackage.task.goal, summary);
      assert.deepEqual(JSON.parse(await readFile(join(directory, issued.session.package), "utf8")), issued.workerPackage);
      const canonicalGoal = parseTaskMarkdown(await readFile(taskPath, "utf8")).goal;
      assert.equal(canonicalGoal, goal.replace(/\r\n/g, "\n"));
      assert.ok((await readFile(join(directory, issued.session.prompt), "utf8")).includes(canonicalGoal));
    });
  }
});

test("C5 CLI work carries complete acceptance criteria and verification entries", async () => {
  const boundary = "x".repeat(319);
  const cases = [
    { criterion: "It works.", command: "pnpm test" },
    { criterion: `Long criterion ${"y".repeat(2_000)} end.`, command: `pnpm test -- ${"z".repeat(1_000)}` },
    { criterion: "First line of the criterion\n  continued second line", command: "pnpm test" },
    { criterion: "First line of the criterion\r\n  continued second line", command: "pnpm test" },
    { criterion: `${boundary}😀 Grenzwert prüfen ✓`, command: `${boundary}😀` },
    { criterion: "界".repeat(88_000), command: "pnpm test" },
    { criterion: "Criterion with a \0 NUL", command: "pnpm test" },
  ];
  for (const { criterion, command } of cases) {
    await withTempDirectory(async (directory) => {
      await mkdir(join(directory, ".tasks"), { recursive: true });
      const taskPath = join(directory, ".tasks", "0001-task.md");
      await writeFile(taskPath, buildTaskMarkdown("0001", "Worker constraints", "todo")
        .replace("- It works.", `- ${criterion}`)
        .replace("- pnpm test", `- ${command}`));
      const registration = await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);
      assert.equal(registration.exitCode, 0, registration.stderr);

      const result = await runCli(["work", "0001", "--owner", "codex-a", "--target", "codex", "--write-session", "--json"], directory);
      assert.equal(result.exitCode, 0, result.stderr);
      const issued = JSON.parse(result.stdout);
      const canonical = parseTaskMarkdown(await readFile(taskPath, "utf8"));
      assert.deepEqual(issued.workerPackage.constraints.acceptanceCriteria, canonical.acceptanceCriteria);
      assert.deepEqual(issued.workerPackage.constraints.verification, canonical.verificationCommands);
      assert.deepEqual(issued.workerPackage.constraints.allowedFiles, canonical.allowedFiles);
      assert.deepEqual(issued.workerPackage.constraints.forbiddenFiles, canonical.forbiddenFiles);
      assert.ok(!issued.workerPackage.task.title.includes("\n"));
      assert.deepEqual(JSON.parse(await readFile(join(directory, issued.session.package), "utf8")), issued.workerPackage);
      assert.deepEqual(parseWorkerPackage(JSON.stringify(issued.workerPackage)), issued.workerPackage);
    });
  }
});

test("C5 CLI work carries structured verification entries and refuses an oversize contract before claiming", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const taskPath = join(directory, ".tasks", "0001-task.md");
    const command = `pnpm test -- ${"q".repeat(700)}\nsecond line`;
    const instruction = `Inspect the result ${"r".repeat(500)}`;
    const structured = [
      `- \`${JSON.stringify({ id: "unit", type: "automated", required: true, environment: "local", profile: "deterministic", command })}\``,
      `- \`${JSON.stringify({ id: "report", type: "manual", required: true, environment: "live", profile: "report", instruction, evidence: "docs/report.md" })}\``,
    ].join("\n");
    await writeFile(taskPath, buildTaskMarkdown("0001", "Structured verification", "todo")
      .replace("## Verification commands\n\n- pnpm test", `## Verification\n\n${structured}`));
    const registration = await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);
    assert.equal(registration.exitCode, 0, registration.stderr);
    const result = await runCli(["work", "0001", "--owner", "codex-a", "--target", "codex", "--write-session", "--json"], directory);
    assert.equal(result.exitCode, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).workerPackage.constraints.verification, [command, instruction]);
  });
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const taskPath = join(directory, ".tasks", "0001-task.md");
    await writeFile(taskPath, buildTaskMarkdown("0001", "Oversize contract", "todo").replace("- It works.", `- ${"o".repeat(WORKER_AUTHORITY_CHARACTERS)}`));
    const registration = await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);
    assert.equal(registration.exitCode, 0, registration.stderr);
    const result = await runCli(["work", "0001", "--owner", "codex-a", "--target", "codex", "--write-session", "--json"], directory);
    assert.notEqual(result.exitCode, 0);
    assert.match(result.stderr, /must total at most 100000 characters \(the task contract snapshot bound\)/);
    const after = parseTaskMarkdown(await readFile(taskPath, "utf8"));
    assert.equal(after.state, "todo");
    assert.equal(after.owner, "none");
  });
});

test("worker material round trip preserves typed checks, large lists and the full Unicode title", () => {
  const checks = [
    { id: "builtin", type: "automated", required: false, environment: "local", profile: "deterministic", apkOperation: "lint" },
    { id: "approval", type: "manual", required: true, environment: "live", profile: "report",
      instruction: "Check approval.\nRecord the result.", evidenceRef: "docs/approval.md" },
  ];
  const markdown = buildTaskMarkdown("0001", "🚀".repeat(180), "todo")
    .replace("- It works.", Array.from({ length: 1025 }, (_, i) => `- criterion ${i}`).join("\n"))
    .replace("## Verification commands\n\n- pnpm test", "## Verification\n\n" + checks.map(check => "- `" + JSON.stringify(check) + "`").join("\n"));
  const task = parseTaskMarkdown(markdown);
  task.notes = ["n".repeat(110_000)];
  const context = { taskId: task.id, level: 3 as const, files: Array.from({ length: 70 }, (_, i) => `docs/${i}/${"x".repeat(330)}`) };
  assert.throws(() => createWorkerPackage(task, context, {
    role: "review", runId: "review", resourceId: "frontier", resourceFamily: "a".repeat(161),
  }), /resourceFamily must be at most 160/);
  const pkg = parseWorkerPackage(serializeWorkerPackage(createWorkerPackage(task, context, { role: "implement", runId: "test" })));
  assert.equal(pkg.contractSnapshot, taskContractSnapshot(task));
  assert.ok(pkg.contractSnapshot);
  const material = parseTaskContractSnapshot(pkg.contractSnapshot);
  assert.deepEqual(material.verification, task.verification);
  assert.deepEqual(pkg.constraints.verification, ["lint", checks[1].instruction]);
  assert.deepEqual(material.allowedFiles, task.allowedFiles);
  assert.deepEqual(material.scope, task.scope);
  assert.equal(material.title, task.title);
  assert.equal(pkg.constraints.acceptanceCriteria.length, 1025);
  assert.deepEqual(pkg.context.files, context.files);
  assert.throws(() => parseWorkerPackage({ ...pkg, constraints: { ...pkg.constraints, verification: ["builtin"] } }), /projection conflicts/);
});

test("worker activation publishes complete bytes and retries keep the original claim", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"));
    const task = join(directory, ".tasks/0001-task.md");
    await writeFile(task, buildTaskMarkdown("0001", "Activation", "todo"));
    assert.equal((await runCli(["agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture"], directory)).exitCode, 0);
    const args = ["work", "0001", "--owner", "owner", "--target", "codex", "--role", "implement", "--json"];
    const hook = join(directory, "partial.cjs");
    await writeFile(hook, `
      const fs = require("node:fs/promises");
      const open = fs.open;
      fs.open = async (path, ...args) => {
        const fd = await open(path, ...args);
        if (String(path).includes("activation.json.")) {
          fd.writeFile = async () => {
            await fd.write('{"protocol":');
            throw new Error("interrupted activation bytes");
          };
        }
        return fd;
      };
      require("node:module").syncBuiltinESMExports();
    `);
    const first = await runCli(args, directory, { ...process.env, NODE_OPTIONS: '--require="' + hook + '"' });
    assert.equal(first.exitCode, 1);
    assert.match(first.stderr, /interrupted activation bytes.*--role implement/);
    const sessions = join(directory, ".agentic/sessions/work/0001");
    const [interrupted] = await readdir(sessions);
    assert.deepEqual((await readdir(join(sessions, interrupted))).sort(), ["metadata.json", "package.json"]);
    const claimed = await readFile(task, "utf8");
    assert.equal(parseTaskMarkdown(claimed).owner, "owner");
    const retry = await runCli(args, directory);
    assert.equal(retry.exitCode, 0, retry.stderr);
    const issued = JSON.parse(retry.stdout) as { runId: string };
    const repeat = await runCli(args, directory);
    assert.equal(repeat.exitCode, 1);
    assert.ok(repeat.stderr.includes(`Worker run ${issued.runId} is already active`), repeat.stderr);
    assert.equal(await readFile(task, "utf8"), claimed);
    assert.equal((await readdir(sessions)).length, 2);
    assert.equal(JSON.parse(await readFile(join(sessions, issued.runId, "activation.json"), "utf8")).runId, issued.runId);
  });
});

test("worker and dogfood deterministic refusals preserve todo and an existing claim", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"));
    const file = join(directory, ".tasks/0001-task.md");
    const markdown = buildTaskMarkdown("0001", "Issuance", "todo");
    await writeFile(file, markdown);
    assert.equal((await runCli(["agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture"], directory)).exitCode, 0);
    assert.equal((await runCli(["agent", "register", "--id", "none", "--platform", "generic", "--model", "fixture"], directory)).exitCode, 0);
    const work = ["work", "0001", "--owner", "owner", "--target", "codex", "--role", "implement"];
    const dogfood = ["task", "dogfood", "start", "0001", "--owner", "owner", "--tool", "fixture", "--scenario", "fixture"];
    const oversizedId = "t".repeat(161);
    const longTask = join(directory, ".tasks", `${oversizedId}-task.md`);
    await writeFile(longTask, buildTaskMarkdown(oversizedId, "Dogfood", "todo"));
    const refused = await runCli(dogfood.map((arg) => arg === "0001" ? oversizedId : arg), directory);
    assert.equal(refused.exitCode, 1);
    assert.match(refused.stderr, /evidence task id must be at most 160/);
    assert.equal(parseTaskMarkdown(await readFile(longTask, "utf8")).state, "todo");
    const commands = [
      [...work, "--resource", ""],
      work.map((arg) => arg === "owner" ? "none" : arg),
      dogfood.map((arg) => arg === "owner" ? "none" : arg),
      ["work", "0001", "--owner", "owner", "--target", "unsupported"],
      ["task", "dogfood", "start", "0001", "--owner", "owner", "--tool", "fixture", "--scenario", "s".repeat(241)],
    ];
    for (const command of commands) {
      const result = await runCli(command, directory);
      assert.equal(result.exitCode, 1);
      assert.match(result.stderr, /Unsupported prompt agent|scenario must be at most|other than none|Unknown worker resource/);
      assert.equal(await readFile(file, "utf8"), markdown);
      await assert.rejects(stat(join(directory, ".agentic/task-baselines.jsonl")), { code: "ENOENT" });
    }
    assert.equal((await runCli(["claim", "0001", "--owner", "owner"], directory)).exitCode, 0);
    const claimed = await readFile(file, "utf8");
    for (const command of commands) {
      assert.equal((await runCli(command, directory)).exitCode, 1);
      assert.equal(await readFile(file, "utf8"), claimed);
    }
    assert.equal((await runCli(work, directory)).exitCode, 0);
    assert.equal((await runCli(["release", "0001", "--owner", "owner"], directory)).exitCode, 0);
    const released = await readFile(file, "utf8");
    const journal = join(directory, ".agentic/task-baselines.jsonl");
    const baseline = await readFile(journal, "utf8");
    const repeat = await runCli(work, directory);
    assert.equal(repeat.exitCode, 1);
    assert.match(repeat.stderr, /already active/);
    assert.equal(await readFile(file, "utf8"), released);
    const changed = released.replace("A task.", "A different task.");
    await writeFile(file, changed);
    for (const command of [work, dogfood]) {
      const result = await runCli(command, directory);
      assert.equal(result.exitCode, 1);
      assert.match(result.stderr, /Task contract changed/);
      assert.equal(await readFile(file, "utf8"), changed);
      assert.equal(await readFile(journal, "utf8"), baseline);
    }
  });
});

test("C5 worker package validation keeps presentation bounds and bounds authority content", () => {
  const base = {
    protocol: "apk-worker-v1",
    task: { id: "0001", title: "Title", goal: "Goal" },
    role: "implement",
    context: { level: 2, files: ["AGENTS.md"] },
    constraints: { allowedFiles: ["src/**"], forbiddenFiles: [], acceptanceCriteria: ["It works."], verification: ["pnpm test"] },
    outputExpectations: { requiredFields: ["taskId"], evidence: ["evidence"], reviewFindings: false, reason: false },
    provenance: { runId: "work-1-abc123" },
  };
  const withConstraints = (constraints: Record<string, unknown>) => ({ ...base, constraints: { ...base.constraints, ...constraints } });
  assert.deepEqual(parseWorkerPackage(base).constraints, base.constraints);
  assert.equal(parseWorkerPackage(withConstraints({ acceptanceCriteria: ["a\nb"] })).constraints.acceptanceCriteria[0], "a\nb");
  const fitting = WORKER_AUTHORITY_CHARACTERS - "src/**pnpm test".length;
  assert.equal(parseWorkerPackage(withConstraints({ acceptanceCriteria: ["界".repeat(fitting)] })).constraints.acceptanceCriteria[0].length, fitting);
  assert.throws(() => parseWorkerPackage(withConstraints({ acceptanceCriteria: ["界".repeat(fitting + 1)] })), /must total at most 100000 characters/);
  assert.throws(() => parseWorkerPackage(withConstraints({ verification: [" "] })), /verification\[0\] must be a non-empty string/);
  assert.equal(parseWorkerPackage(withConstraints({ allowedFiles: ["src/\0x"] })).constraints.allowedFiles[0], "src/\0x");
  assert.throws(() => parseWorkerPackage(withConstraints({ acceptanceCriteria: "It works." })), /must be an array/);
  assert.throws(() => parseWorkerPackage(withConstraints({ acceptanceCriteria: Array.from({ length: 1025 }, () => "a") })), /at most 1024 items/);
  assert.throws(() => parseWorkerPackage({ ...base, task: { ...base.task, title: "a\nb" } }), /title must be single-line/);
  assert.throws(() => parseWorkerPackage({ ...base, task: { ...base.task, goal: "g".repeat(321) } }), /goal must be at most 320/);
  assert.throws(() => parseWorkerPackage({ ...base, outputExpectations: { ...base.outputExpectations, evidence: ["a\nb"] } }), /single-line/);
});

test("CLI work persists the exact issued worker package and metadata", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
      schemaVersion: 2,
      projectName: "resource-test",
      defaultMode: "product",
      documentationProfile: "standard",
      agentStyle: "caveman",
      taskDirectory: ".tasks",
      docsDirectory: "docs",
      resources: {
        models: [{ id: "model-a", roles: ["implement"] }],
        harnesses: [{
          id: "harness-a",
          tools: ["git"],
          workspaceModes: ["single-worktree"],
          sessionIsolation: false,
          subagentSupport: false,
          workerProtocols: ["apk-worker-v1"],
        }],
        workers: [{
          id: "worker-a",
          modelId: "model-a",
          harnessId: "harness-a",
          location: "local",
          billingMode: "free",
          costClass: "local-free",
          availability: "available",
          capacity: 1,
          occupied: 0,
          capabilities: {
            roles: ["implement"],
            tools: ["git"],
            workspaceModes: ["single-worktree"],
            workerProtocols: ["apk-worker-v1"],
          },
        }],
      },
    }, null, 2), "utf8");
    await writeFile(join(directory, ".tasks", "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);

    const issued = await runCli([
      "work", "0001", "--owner", "codex-a", "--target", "codex", "--resource", "worker-a", "--json",
    ], directory);
    assert.equal(issued.exitCode, 0, `${issued.stdout}${issued.stderr}`);
    const payload = JSON.parse(issued.stdout);
    assert.equal(payload.workerPackage.protocol, "apk-worker-v1");
    assert.equal(payload.workerPackage.role, "implement");
    assert.equal(payload.workerPackage.provenance.resourceId, "worker-a");
    const serializedPackage = JSON.parse(await readFile(join(directory, payload.session.package), "utf8"));
    const metadata = JSON.parse(await readFile(join(directory, payload.session.metadata), "utf8"));
    assert.deepEqual(serializedPackage, payload.workerPackage);
    assert.equal(metadata.taskId, "0001");
    assert.equal(metadata.runId, payload.runId);
    assert.equal(metadata.owner, "codex-a");
    assert.equal(metadata.target, "codex");
    assert.equal(metadata.resourceId, "worker-a");
    assert.equal(metadata.role, "implement");
    assert.equal(typeof metadata.packageHash, "string");
  });
});

test("CLI work blocks non-review scarce-frontier issuance after the task run cap", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
      schemaVersion: 2,
      taskDirectory: ".tasks",
      resources: {
        models: [{ id: "frontier-model", roles: ["implement"] }],
        harnesses: [{ id: "frontier-harness", workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "frontier-implementation",
          modelId: "frontier-model",
          harnessId: "frontier-harness",
          location: "remote",
          billingMode: "subscription",
          costClass: "scarce-frontier",
          availability: "available",
          capacity: 1,
          occupied: 0,
          capabilities: { roles: ["implement"], workerProtocols: ["apk-worker-v1"] },
        }],
      },
    }, null, 2), "utf8");
    await writeFile(join(directory, ".tasks", "0001-frontier-run-cap.md"), buildTaskMarkdown("0001", "Frontier Run Cap", "todo"), "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-owner", "--platform", "codex", "--model", "gpt-5"], directory);

    const first = await runCli([
      "work", "0001", "--owner", "codex-owner", "--target", "codex", "--role", "implement", "--resource", "frontier-implementation",
    ], directory);
    assert.equal(first.exitCode, 0, `${first.stdout}${first.stderr}`);

    const second = await runCli([
      "work", "0001", "--owner", "codex-owner", "--target", "codex", "--role", "implement", "--resource", "frontier-implementation",
    ], directory);
    assert.equal(second.exitCode, 1);
    assert.match(second.stderr + second.stdout, /Frontier run budget exhausted/);
  });
});

test("CLI work rejects another mutable task in the same worktree", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-first-task.md"), buildTaskMarkdown("0001", "First Task", "todo"), "utf8");
    await writeFile(join(directory, ".tasks", "0002-second-task.md"), buildTaskMarkdown("0002", "Second Task", "todo"), "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    for (const id of ["codex-a", "codex-b"]) {
      await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "gpt"], directory);
    }
    assert.equal((await runCli(["work", "0001", "--owner", "codex-a", "--target", "codex"], directory)).exitCode, 0);
    const second = await runCli(["work", "0002", "--owner", "codex-b", "--target", "codex"], directory);
    assert.equal(second.exitCode, 1);
    assert.match(second.stderr + second.stdout, /release the current task|apk workspaces prepare/i);
  });
});

test("CLI work keeps the mutable-task guard independent of session activation", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-first-task.md"), buildTaskMarkdown("0001", "First Task", "todo"), "utf8");
    await writeFile(join(directory, ".tasks", "0002-second-task.md"), buildTaskMarkdown("0002", "Second Task", "todo"), "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    for (const id of ["codex-a", "codex-b"]) {
      await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "gpt"], directory);
    }
    const first = await runCli([
      "work", "0001", "--owner", "codex-a", "--target", "codex", "--json",
    ], directory);
    assert.equal(first.exitCode, 0, `${first.stdout}${first.stderr}`);
    const firstPayload = JSON.parse(first.stdout) as { session: { activation: string } };
    await rm(join(directory, firstPayload.session.activation), { force: true });

    const second = await runCli(["work", "0002", "--owner", "codex-b", "--target", "codex"], directory);
    assert.equal(second.exitCode, 1);
    assert.match(second.stderr + second.stdout, /release the current task|apk workspaces prepare/i);
  });
});

test("v1 review completion needs unambiguous advisory notes and consistent evidence", () => {
  const result = { protocol: "apk-worker-v1", role: "review", status: "completed", taskId: "0244", runId: "work-test" };
  for (const extra of [
    { findings: [{ severity: "blocking" }] },
    { reviewOutcome: "changes_requested" },
    { blockingFindings: ["lost slot"] },
    { reason: "advisory: ok\u2028blocking: defect" },
    { reviewFindings: ["advisory: ok\u2029blocking: defect"] },
    { reviewFindings: ["advisory: ok\u0085blocking: defect"] },
    { evidence: [{ type: "review", result: "fail", id: "check" }] },
    { reviewFindings: ["advisory: missing test\nblocking: broken"] },
  ]) {
    assert.throws(() => parseWorkerResult({ ...result, ...extra }), /advisory:|unsupported review verdict|must be single-line/);
  }
  for (const valid of [
    result,
    { ...result, reason: "advisory: clean", reviewFindings: ["advisory: note"] },
    { ...result, role: "implement", reason: "ordinary explanation" },
  ]) {
    assert.deepEqual(parseWorkerResult(valid), valid);
  }
});

test("CLI work coordinates implementation, review, fixer, and gate roles", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
      schemaVersion: 2,
      resources: {
        models: [{ id: "review-model", family: "pinned-family", roles: ["review"] }],
        harnesses: [{ id: "review-harness", workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "frontier-review",
          modelId: "review-model",
          harnessId: "review-harness",
          location: "remote",
          billingMode: "subscription",
          costClass: "scarce-frontier",
          availability: "available",
          capacity: 1,
          capabilities: { roles: ["review"], workerProtocols: ["apk-worker-v1"] },
        }],
      },
    }), "utf8");
    const task = buildTaskMarkdown("0001", "Worker Cycle", "todo")
      .replace("Risk: low", "Risk: medium")
      .replace("Tags: none", "Tags: worker")
      .replace("- .tasks/0001-task.md", "- src/fix.ts")
      .replace("- pnpm test", "- node -e \"process.exit(0)\"")
      .replace(
        '## Verification commands\n\n- node -e "process.exit(0)"',
        '## Verification\n\n- `{"id":"worker-check","type":"automated","required":true,"environment":"local","profile":"report","command":"node -e \\"process.exit(0)\\"","evidence":"worker result"}`',
      );
    await writeFile(join(tasksDir, "0001-worker-cycle.md"), task, "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    for (const id of ["codex-owner", "codex-reviewer", "opencode-fixer"]) {
      const registered = await runCli([
        "agent", "register", "--id", id, "--platform", "codex", "--model", "gpt-5",
      ], directory);
      assert.equal(registered.exitCode, 0);
    }

    const workRun = await runCli([
      "work", "0001", "--owner", "codex-owner", "--target", "codex",
    ], directory);
    assert.equal(workRun.exitCode, 0);
    const implementationRunId = workRun.stdout.match(/Run: (work-[^\n]+)/)?.[1];
    assert.ok(implementationRunId);
    assert.match(workRun.stdout, /Next role: verify/);

    const mismatchedRole = await runCli([
      "work", "result", "0001", "--owner", "codex-owner", "--run-id", implementationRunId,
      "--role", "verify", "--status", "completed",
    ], directory);
    assert.equal(mismatchedRole.exitCode, 1);
    assert.match(mismatchedRole.stderr + mismatchedRole.stdout, /does not match issued role/);
    const unknownRun = await runCli([
      "work", "result", "0001", "--owner", "codex-owner", "--run-id", "work-unknown",
      "--role", "implement", "--status", "completed",
    ], directory);
    assert.equal(unknownRun.exitCode, 1);
    assert.match(unknownRun.stderr + unknownRun.stdout, /Issued worker run not found/);
    const wrongOwner = await runCli([
      "work", "result", "0001", "--owner", "codex-reviewer", "--run-id", implementationRunId,
      "--role", "implement", "--status", "completed",
    ], directory);
    assert.equal(wrongOwner.exitCode, 1);
    assert.match(wrongOwner.stderr + wrongOwner.stdout, /belongs to codex-owner/);

    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "fix.ts"), "export const rollbackHandled = false;\n", "utf8");
    const implementationResult = await runCli([
      "work", "result", "0001", "--owner", "codex-owner", "--run-id", implementationRunId,
      "--role", "implement", "--status", "completed", "--json",
    ], directory);
    assert.equal(implementationResult.exitCode, 0);
    const implementationPayload = JSON.parse(implementationResult.stdout);
    assert.equal(implementationPayload.nextRole, "verify");
    assert.equal(implementationPayload.evidence.gateEligible, false);
    assert.equal(implementationPayload.nextPackage, undefined);

    const evidenceLines = (await readFile(join(directory, ".agentic", "evidence.jsonl"), "utf8"))
      .trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as {
        runId: string;
        subject: { candidateId: string };
      });
    const implementationEvidence = evidenceLines.find((record) => record.runId === implementationRunId);
    assert.ok(implementationEvidence);
    const issuedImplementation = JSON.parse(
      await readFile(join(directory, ".agentic", "sessions", "work", "0001", implementationRunId, "package.json"), "utf8"),
    ) as { provenance: { candidateId: string } };
    assert.notEqual(implementationEvidence.subject.candidateId, issuedImplementation.provenance.candidateId);
    const provenanceResult = await runCli(["task", "provenance", "0001", "--json"], directory);
    assert.equal(provenanceResult.exitCode, 0);
    const provenancePayload = JSON.parse(provenanceResult.stdout) as {
      workerRuns: Array<{
        runId: string;
        issuedSubject: { candidateId: string };
        outputSubject?: { candidateId: string };
        status: string;
      }>;
    };
    const implementationWorkerRun = provenancePayload.workerRuns.find((run) => run.runId === implementationRunId);
    assert.ok(implementationWorkerRun);
    assert.equal(implementationWorkerRun.issuedSubject.candidateId, issuedImplementation.provenance.candidateId);
    assert.equal(implementationWorkerRun.outputSubject?.candidateId, implementationEvidence.subject.candidateId);
    assert.equal(implementationWorkerRun.status, "completed");

    const blockedBeforeCanonicalVerification = await runCli(["task", "gate", "0001"], directory);
    assert.equal(blockedBeforeCanonicalVerification.exitCode, 1);
    assert.match(blockedBeforeCanonicalVerification.stdout, /missing verification evidence/);

    const verifyWork = await runCli([
      "work", "0001", "--owner", "codex-owner", "--target", "codex", "--role", "verify",
    ], directory);
    const verifyRunId = verifyWork.stdout.match(/Run: (work-[^\n]+)/)?.[1];
    assert.ok(verifyRunId);
    const verifyResult = await runCli([
      "work", "result", "0001", "--owner", "codex-owner", "--run-id", verifyRunId,
      "--role", "verify", "--status", "completed",
    ], directory);
    assert.equal(verifyResult.exitCode, 0);
    assert.match(verifyResult.stdout, /Next role: verify/);
    assert.match(verifyResult.stdout, /canonical verification/);

    const canonicalVerification = await runCli(["task", "verify", "0001", "--owner", "codex-owner"], directory);
    assert.equal(canonicalVerification.exitCode, 0);

    const reviewPreparationDirectory = join(directory, ".agentic", "reviews", "0001");
    await assert.rejects(
      () => startWork({
        rootDirectory: directory,
        taskId: "0001",
        owner: "codex-reviewer",
        target: "opencode",
        level: "auto",
        role: "review",
        afterReviewPreparation: async () => {
          throw new Error("injected failure after review preparation");
        },
      }),
      /injected failure after review preparation/,
    );
    assert.deepEqual((await readdir(reviewPreparationDirectory)).filter((entry) => entry.endsWith(".json")), []);

    let standaloneReplacementPath: string | undefined;
    await assert.rejects(
      () => startWork({
        rootDirectory: directory,
        taskId: "0001",
        owner: "codex-reviewer",
        target: "opencode",
        level: "auto",
        role: "review",
        afterReviewPreparation: async (preparation) => {
          standaloneReplacementPath = join(reviewPreparationDirectory, `${preparation.reviewRunId}.json`);
          const replacement = JSON.parse(await readFile(standaloneReplacementPath, "utf8")) as Record<string, unknown>;
          replacement.origin = "standalone";
          delete replacement.workerRunId;
          await rm(standaloneReplacementPath);
          await writeFile(standaloneReplacementPath, `${JSON.stringify(replacement)}\n`, "utf8");
          throw new Error("injected standalone replacement");
        },
      }),
      /injected standalone replacement/,
    );
    assert.ok(standaloneReplacementPath);
    assert.match(await readFile(standaloneReplacementPath, "utf8"), /"origin":"standalone"/);

    let successorReplacementPath: string | undefined;
    await assert.rejects(
      () => startWork({
        rootDirectory: directory,
        taskId: "0001",
        owner: "codex-reviewer",
        target: "opencode",
        level: "auto",
        role: "review",
        afterReviewPreparation: async (preparation) => {
          successorReplacementPath = join(reviewPreparationDirectory, `${preparation.reviewRunId}.json`);
          const replacement = JSON.parse(await readFile(successorReplacementPath, "utf8")) as Record<string, unknown>;
          replacement.preparedAt = "2099-01-01T00:00:00.000Z";
          await rm(successorReplacementPath);
          await writeFile(successorReplacementPath, `${JSON.stringify(replacement)}\n`, "utf8");
          throw new Error("injected successor replacement");
        },
      }),
      /injected successor replacement/,
    );
    assert.ok(successorReplacementPath);
    assert.match(await readFile(successorReplacementPath, "utf8"), /2099-01-01T00:00:00.000Z/);

    const issuedRunDirectory = join(directory, ".agentic", "sessions", "work", "0001");
    const beforeTransition = await readdir(issuedRunDirectory);
    const reviewOptions = {
      rootDirectory: directory,
      taskId: "0001",
      owner: "codex-reviewer",
      target: "opencode",
      level: "auto",
      role: "review",
    } as const;
    const taskLock = join(tasksDir, ".apk.lock");
    await writeFile(taskLock, "stale\n", "utf8");
    await assert.rejects(startWork(reviewOptions), /Task lock exists/);
    await rm(taskLock);
    assert.deepEqual(await readdir(issuedRunDirectory), beforeTransition);

    // Inject the transition refusal after staging has released its own task
    // lock. Exercise the exact issued run even when older sessions exist.
    let failedTransitionRunId: string | undefined;
    await assert.rejects(startWork({
      ...reviewOptions,
      afterReviewPreparation: async (preparation) => {
        failedTransitionRunId = preparation.reviewRunId;
      },
      beforeReviewActivation: async () => {
        await writeFile(taskLock, "stale\n", "utf8");
      },
    }), /Task lock exists/);
    await rm(taskLock);
    assert.ok(failedTransitionRunId);
    assert.deepEqual((await readdir(issuedRunDirectory)).filter((id) => !beforeTransition.includes(id)), [failedTransitionRunId]);
    const inactiveTransitionResult = await runCli([
      "work", "result", "0001", "--owner", "codex-reviewer", "--run-id", failedTransitionRunId,
      "--role", "review", "--status", "completed",
    ], directory);
    assert.equal(inactiveTransitionResult.exitCode, 1);
    assert.match(inactiveTransitionResult.stderr + inactiveTransitionResult.stdout, /not activated/);
    const standaloneTransitionResult = await runCli([
      "review", "0001", "--reviewer", "codex-reviewer", "--review-run", failedTransitionRunId,
      "--result", "pass",
    ], directory);
    assert.equal(standaloneTransitionResult.exitCode, 1);
    assert.match(standaloneTransitionResult.stderr + standaloneTransitionResult.stdout, /Prepared review run not found/);
    const inactiveProvenance = await runCli(["task", "provenance", "0001", "--json"], directory);
    assert.equal(inactiveProvenance.exitCode, 0);
    const inactiveWorkerRun = (JSON.parse(inactiveProvenance.stdout) as {
      workerRuns: Array<{ runId: string; activated: boolean; status: string }>;
    }).workerRuns.find((run) => run.runId === failedTransitionRunId);
    assert.ok(inactiveWorkerRun);
    assert.equal(inactiveWorkerRun.activated, false);
    assert.equal(inactiveWorkerRun.status, "unactivated");
    const blockedAfterInactiveReview = await runCli(["task", "gate", "0001"], directory);
    assert.equal(blockedAfterInactiveReview.exitCode, 1);
    assert.match(blockedAfterInactiveReview.stdout, /Missing independent review evidence/);

    await assert.rejects(
      () => startWork({
        rootDirectory: directory,
        taskId: "0001",
        owner: "codex-reviewer",
        target: "opencode",
        level: "auto",
        role: "review",
        beforeReviewActivation: async () => {
          await writeFile(join(directory, "src", "fix.ts"), "export const rollbackHandled = \"race\";\n", "utf8");
        },
      }),
      /candidate changed during issuance/,
    );
    const racedRunId = (await readdir(issuedRunDirectory)).filter((entry) => entry.startsWith("work-")).sort().at(-1);
    assert.ok(racedRunId);
    const inactiveRaceResult = await runCli([
      "work", "result", "0001", "--owner", "codex-reviewer", "--run-id", racedRunId,
      "--role", "review", "--status", "completed",
    ], directory);
    assert.equal(inactiveRaceResult.exitCode, 1);
    assert.match(inactiveRaceResult.stderr + inactiveRaceResult.stdout, /not activated/);
    const standaloneRaceResult = await runCli([
      "review", "0001", "--reviewer", "codex-reviewer", "--review-run", racedRunId,
      "--result", "pass",
    ], directory);
    assert.equal(standaloneRaceResult.exitCode, 1);
    assert.match(standaloneRaceResult.stderr + standaloneRaceResult.stdout, /Prepared review run not found/);
    assert.equal((await runCli(["task", "verify", "0001", "--owner", "codex-owner"], directory)).exitCode, 0);

    let activatedRaceRunId: string | undefined;
    await assert.rejects(
      () => startWork({
        rootDirectory: directory,
        taskId: "0001",
        owner: "codex-reviewer",
        target: "opencode",
        level: "auto",
        role: "review",
        beforeReviewActivation: async () => {
          activatedRaceRunId = (await readdir(issuedRunDirectory))
            .filter((entry) => entry.startsWith("work-"))
            .sort()
            .at(-1);
          assert.ok(activatedRaceRunId);
          const metadata = JSON.parse(await readFile(
            join(issuedRunDirectory, activatedRaceRunId, "metadata.json"),
            "utf8",
          )) as { packageHash: string };
          await writeFile(join(issuedRunDirectory, activatedRaceRunId, "activation.json"), `${JSON.stringify({
            protocol: "apk-worker-v1",
            taskId: "0001",
            runId: activatedRaceRunId,
            packageHash: metadata.packageHash,
            activatedAt: new Date().toISOString(),
          })}\n`, "utf8");
        },
      }),
      /already activated/,
    );
    assert.ok(activatedRaceRunId);
    assert.match(
      await readFile(join(reviewPreparationDirectory, `${activatedRaceRunId}.json`), "utf8"),
      /"origin":"worker"/,
    );

    const selfReviewWork = await runCli([
      "work", "0001", "--owner", "codex-owner", "--target", "codex",
    ], directory);
    assert.equal(selfReviewWork.exitCode, 1);
    assert.match(selfReviewWork.stderr + selfReviewWork.stdout, /Independent review requires a reviewer/);

    const reviewWork = await runCli([
      "work", "0001", "--owner", "codex-reviewer", "--target", "opencode", "--role", "review",
    ], directory);
    assert.match((await readFile(join(tasksDir, "0001-worker-cycle.md"), "utf8")), /State: review/);
    // The injected activation won. A retry must point to that immutable run.
    assert.equal(reviewWork.exitCode, 1);
    assert.ok(reviewWork.stderr.includes(`Worker run ${activatedRaceRunId} is already active`), reviewWork.stderr);
    const reviewRunId = activatedRaceRunId;
    // Orchestrator 0244: an actionable orphan-slot finding was stored as pass.
    const journal = join(directory, ".agentic", "evidence.jsonl");
    const beforeReject = await readFile(journal, "utf8");
    const jsonPass = JSON.stringify({
      taskId: "0001", runId: reviewRunId, protocol: "apk-worker-v1", role: "review", status: "completed",
    });
    for (const flags of [
      ["--result-json", jsonPass, "--finding", "blocking: slot lost"],
      ["--result-json", jsonPass, "--result-json", "{}"],
      ["--run-id", reviewRunId, "--role", "review", "--status", "completed", "--reason", "advisory: ok", "--reason", "slot lost"],
    ]) {
      const rejected = await runCli(["work", "result", "0001", "--owner", "codex-reviewer", ...flags], directory);
      assert.equal(rejected.exitCode, 1);
      assert.match(rejected.stderr + rejected.stdout, /Duplicate result option|cannot be combined/);
    }
    for (const flags of [["--result", "changes_requested"], ["--finding"], ["--reason", "slot lost"]]) {
      const rejected = await runCli([
        "review", "0001", "--reviewer", "codex-reviewer", "--review-run", reviewRunId, "--result", "pass", ...flags,
      ], directory);
      assert.equal(rejected.exitCode, 1);
      assert.match(rejected.stderr + rejected.stdout, /Duplicate review option|requires a value|Unknown review option/);
    }
    assert.equal(await readFile(journal, "utf8"), beforeReject);
    for (const flags of [
      ["--finding", "Live orphan is reported FREE. Preserve occupancy."],
      ["--reason", "Live orphan is reported FREE. Preserve occupancy."],
      ["--finding", "advisory: note", "--finding", "blocking: slot lost"],
      ["--finding", "advisory: note", "--reason", "blocking: slot lost"],
    ]) {
      const ambiguous = await runCli([
        "work", "result", "0001", "--owner", "codex-reviewer", "--run-id", reviewRunId,
        "--role", "review", "--status", "completed", ...flags,
      ], directory);
      assert.equal(ambiguous.exitCode, 1);
      assert.match(ambiguous.stderr + ambiguous.stdout, /advisory:/);
      assert.equal(await readFile(journal, "utf8"), beforeReject);
    }
    const failedReview = await runCli([
      "work", "result", "0001", "--owner", "codex-reviewer", "--run-id", reviewRunId,
      "--role", "review", "--status", "changes_requested", "--finding", "Handle rollback path.",
      "--reason", "Review found an actionable rollback gap.", "--json",
    ], directory);
    assert.equal(failedReview.exitCode, 1);
    const failedReviewPayload = JSON.parse(failedReview.stdout);
    assert.equal(failedReviewPayload.nextRole, "fix");
    assert.equal(failedReviewPayload.nextPackage, undefined);
    assert.match(failedReviewPayload.nextAction, /--owner <fixer>.*--role fix/);
    const afterChangesRequested = await runCli(["status", "--detail"], directory);
    assert.equal(afterChangesRequested.exitCode, 0);
    assert.match(afterChangesRequested.stdout, /Next: run fixer for 0001/);

    const fixerWork = await runCli([
      "work", "0001", "--owner", "opencode-fixer", "--target", "opencode", "--role", "fix",
    ], directory);
    assert.equal(fixerWork.exitCode, 0, `${fixerWork.stdout}${fixerWork.stderr}`);
    assert.match(fixerWork.stdout, /Worker role: fix/);
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "fix.ts"), "export const rollbackHandled = true;\n", "utf8");
    const fixerRunId = fixerWork.stdout.match(/Run: (work-[^\n]+)/)?.[1];
    assert.ok(fixerRunId, `${fixerWork.stdout}${fixerWork.stderr}`);
    const fixerResult = await runCli([
      "work", "result", "0001", "--owner", "opencode-fixer", "--run-id", fixerRunId,
      "--role", "fix", "--status", "completed",
    ], directory);
    assert.equal(fixerResult.exitCode, 0, `${fixerResult.stdout}${fixerResult.stderr}`);
    assert.match(fixerResult.stdout, /Next role: verify/);

    const verification = await runCli(["task", "verify", "0001", "--owner", "codex-owner"], directory);
    assert.equal(verification.exitCode, 0);
    const finalReviewWork = await runCli([
      "work", "0001", "--owner", "codex-reviewer", "--target", "opencode", "--resource", "frontier-review",
    ], directory);
    const finalReviewRunId = finalReviewWork.stdout.match(/Run: (work-[^\n]+)/)?.[1];
    assert.ok(finalReviewRunId);
    const invalidPass = await runCli([
      "review", "0001", "--reviewer", "codex-reviewer", "--review-run", finalReviewRunId,
      "--result", "pass", "--finding", "blocking: occupancy lost",
    ], directory);
    assert.match(invalidPass.stderr + invalidPass.stdout, /advisory:/);
    const finalReview = await runCli([
      "review", "0001", "--reviewer", "codex-reviewer", "--review-run", finalReviewRunId,
      "--result", "pass", "--finding", "advisory: expand examples later",
    ], directory);
    assert.equal(finalReview.exitCode, 0);
    const finalReviewEvidence = (await readFile(join(directory, ".agentic", "evidence.jsonl"), "utf8"))
      .trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as {
        runId: string;
        resourceId?: string;
        resourceCostClass?: string;
        resourceFamily?: string;
      }).find((record) => record.runId === finalReviewRunId);
    assert.equal(finalReviewEvidence?.resourceId, "frontier-review");
    assert.equal(finalReviewEvidence?.resourceCostClass, "scarce-frontier");
    assert.equal(finalReviewEvidence?.resourceFamily, "pinned-family");
    const gate = await runCli(["task", "gate", "0001"], directory);
    assert.equal(gate.exitCode, 0, `${gate.stdout}${gate.stderr}`);
    assert.match(gate.stdout, /Gate: pass/);
    const done = await runCli(["done", "0001", "--owner", "codex-owner"], directory);
    assert.equal(done.exitCode, 0);
    assert.match((await runCli(["task", "evidence", "0001"], directory)).stdout, /changes_requested/);
  });
});

test("CLI work explains the lifecycle transition for standalone review findings", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const task = buildTaskMarkdown("0001", "Standalone Findings", "todo")
      .replace("Risk: low", "Risk: medium")
      .replace("Tags: none", "Tags: large");
    const taskPath = join(directory, ".tasks", "0001-standalone-findings.md");
    await writeFile(taskPath, task, "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    for (const id of ["codex-owner", "codex-reviewer", "codex-fixer"]) {
      await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "gpt-5"], directory);
    }
    assert.equal((await runCli(["claim", "0001", "--owner", "codex-owner"], directory)).exitCode, 0);
    const prompt = await runCli(["review", "0001", "--reviewer", "codex-reviewer", "--prompt"], directory);
    assert.equal(prompt.exitCode, 0, `${prompt.stdout}${prompt.stderr}`);
    const reviewRunId = prompt.stdout.match(/Review run: (review-[^\n]+)/)?.[1];
    assert.ok(reviewRunId);
    const review = await runCli([
      "review", "0001", "--reviewer", "codex-reviewer", "--review-run", reviewRunId,
      "--result", "changes_requested", "--finding", "Fix the boundary.",
    ], directory);
    assert.equal(review.exitCode, 1);
    assert.match(await readFile(taskPath, "utf8"), /State: doing/);

    const work = await runCli(["work", "0001", "--owner", "codex-fixer", "--target", "codex"], directory);
    assert.equal(work.exitCode, 1);
    assert.match(
      work.stderr + work.stdout,
      /pnpm exec apk review 0001 --owner codex-owner; then retry the fixer worker run/,
    );
    assert.match(await readFile(taskPath, "utf8"), /State: doing/);
  });
});

test("CLI fix handoff selects current candidate evidence and clears it on a newer pass", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({ schemaVersion: 2 }), "utf8");
    const markdown = buildTaskMarkdown("0001", "Current Handoff", "review", "codex-owner");
    await writeFile(join(directory, ".tasks", "0001-current-handoff.md"), markdown, "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    for (const id of ["codex-owner", "codex-implementer", "codex-reviewer", "codex-fixer"]) {
      assert.equal((await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "gpt-5"], directory)).exitCode, 0);
    }
    const subject = await captureTaskEvidenceSubject(directory, parseTaskMarkdown(markdown), []);
    await appendTaskEvidence(directory, {
      taskId: "0001",
      runId: "work-stale-failure",
      agent: "codex-implementer",
      gateEligible: false,
      type: "report",
      result: "fail",
      time: "2026-12-22T10:00:00.000Z",
      subject: { ...subject, candidateId: "candidate:stale" },
      workerProtocol: "apk-worker-v1",
      workerRole: "implement",
      workerStatus: "failed",
      findings: ["Stale worker finding must not reach fix."],
      summary: "Stale worker failure.",
    });
    const summary = `Current standalone rejection ${"r".repeat(360)}`;
    await appendTaskEvidence(directory, {
      taskId: "0001",
      runId: "review-current-rejection",
      agent: "codex-reviewer",
      gateEligible: true,
      type: "review",
      result: "changes_requested",
      time: "2026-12-22T10:01:00.000Z",
      subject,
      reviewer: "codex-reviewer",
      findings: ["Fix the current standalone boundary."],
      summary,
    });

    const firstFix = await runCli([
      "work", "0001", "--owner", "codex-fixer", "--target", "opencode", "--role", "fix", "--json",
    ], directory);
    assert.equal(firstFix.exitCode, 0, `${firstFix.stdout}${firstFix.stderr}`);
    const firstPayload = JSON.parse(firstFix.stdout) as {
      runId: string;
      workerPackage: { handoff?: { fromRunId: string; fromRole: string; status: string; findings: string[]; reason?: string } };
    };
    const handoff = firstPayload.workerPackage.handoff;
    assert.ok(handoff);
    assert.equal(handoff.fromRunId, "review-current-rejection");
    assert.equal(handoff.fromRole, "review");
    assert.equal(handoff.status, "changes_requested");
    assert.deepEqual(handoff.findings, ["Fix the current standalone boundary."]);
    assert.equal(handoff.reason?.length, 320);
    assert.match(handoff.reason!, /… \[full: \.agentic\/evidence\.jsonl; fromRunId\]$/);
    assert.doesNotMatch(JSON.stringify(handoff), /Stale worker/);

    const fixResult = await runCli([
      "work", "result", "0001", "--owner", "codex-fixer", "--run-id", firstPayload.runId,
      "--role", "fix", "--status", "completed",
    ], directory);
    assert.equal(fixResult.exitCode, 0, `${fixResult.stdout}${fixResult.stderr}`);

    await appendTaskEvidence(directory, {
      taskId: "0001",
      runId: "review-current-pass",
      agent: "codex-reviewer",
      gateEligible: true,
      type: "review",
      result: "pass",
      time: "2026-12-22T10:02:00.000Z",
      subject,
      reviewer: "codex-reviewer",
      findings: ["advisory: later pass"],
      summary: "Independent review passed.",
    });
    const secondFix = await runCli([
      "work", "0001", "--owner", "codex-fixer", "--target", "opencode", "--role", "fix", "--json",
    ], directory);
    assert.equal(secondFix.exitCode, 0, `${secondFix.stdout}${secondFix.stderr}`);
    const secondPackage = (JSON.parse(secondFix.stdout) as { workerPackage: { handoff?: unknown } }).workerPackage;
    assert.equal(secondPackage.handoff, undefined);
  });
});

test("CLI fix handoff holds on missing provenance and ambiguous ordering", async () => {
  for (const scenario of ["ambiguous", "missing-reviewer", "missing-worker-protocol", "missing-candidate"] as const) {
    await withTempDirectory(async (directory) => {
      const git = async (...args: string[]) => {
        await execFileAsync("git", args, { cwd: directory });
      };
      await git("init", "--quiet");
      await git("config", "user.email", "codex@example.test");
      await git("config", "user.name", "Codex");
      await mkdir(join(directory, ".tasks"), { recursive: true });
      await mkdir(join(directory, ".agentic"), { recursive: true });
      await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({ schemaVersion: 2 }), "utf8");
      const markdown = buildTaskMarkdown("0001", "Invalid Handoff", "review", "codex-owner");
      await writeFile(join(directory, ".tasks", "0001-invalid-handoff.md"), markdown, "utf8");
      await git("add", ".");
      await git("commit", "--quiet", "-m", "initial");
      for (const id of ["codex-owner", "codex-reviewer", "codex-implementer", "codex-fixer"]) {
        assert.equal((await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "gpt-5"], directory)).exitCode, 0);
      }
      const subject = await captureTaskEvidenceSubject(directory, parseTaskMarkdown(markdown), []);
      if (scenario === "ambiguous") {
        for (const [runId, result] of [["review-tie-a", "changes_requested"], ["review-tie-b", "pass"]] as const) {
          await appendTaskEvidence(directory, {
            taskId: "0001",
            runId,
            agent: "codex-reviewer",
            gateEligible: true,
            type: "review",
            result,
            time: "2026-12-22T10:00:00.000Z",
            subject,
            reviewer: "codex-reviewer",
            ...(result === "pass" ? { findings: ["advisory: clean"] } : { findings: ["Fix it."] }),
          });
        }
      } else if (scenario === "missing-reviewer") {
        await appendTaskEvidence(directory, {
          taskId: "0001",
          runId: "review-missing-reviewer",
          agent: "codex-reviewer",
          gateEligible: true,
          type: "review",
          result: "changes_requested",
          time: "2026-12-22T10:00:00.000Z",
          subject,
          findings: ["Fix it."],
        });
      } else if (scenario === "missing-worker-protocol") {
        await appendTaskEvidence(directory, {
          taskId: "0001",
          runId: "work-missing-protocol",
          agent: "codex-implementer",
          gateEligible: false,
          type: "report",
          result: "fail",
          time: "2026-12-22T10:00:00.000Z",
          subject,
          workerRole: "implement",
          workerStatus: "failed",
          findings: ["Fix it."],
        });
      } else {
        await appendTaskEvidence(directory, {
          taskId: "0001",
          runId: "review-missing-candidate",
          agent: "codex-reviewer",
          gateEligible: true,
          type: "review",
          result: "changes_requested",
          time: "2026-12-22T10:00:00.000Z",
          subject: { ...subject, candidateId: "candidate:unknown" },
          reviewer: "codex-reviewer",
          findings: ["Fix it."],
        });
      }
      const issued = await runCli([
        "work", "0001", "--owner", "codex-fixer", "--target", "opencode", "--role", "fix", "--json",
      ], directory);
      assert.equal(issued.exitCode, 1, `${scenario}: ${issued.stdout}${issued.stderr}`);
      const expected = scenario === "ambiguous"
        ? /ambiguous ordering/
        : scenario === "missing-reviewer"
          ? /missing reviewer provenance/
          : scenario === "missing-worker-protocol"
            ? /missing apk-worker-v1 protocol provenance/
            : /missing complete candidate provenance/;
      assert.match(issued.stderr + issued.stdout, expected);
    });
  }
});

test("CLI work rejects issued-run collisions without deleting the original session", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-collision.md"), buildTaskMarkdown("0001", "Collision", "todo"), "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-owner", "--platform", "codex", "--model", "gpt-5"], directory);

    const originalNow = Date.now;
    const originalRandom = Math.random;
    Date.now = () => 1700000000000;
    Math.random = () => 0.123456;
    try {
      const first = await startWork({
        rootDirectory: directory,
        taskId: "0001",
        owner: "codex-owner",
        target: "codex",
        level: "auto",
        role: "implement",
      });
      const packagePath = join(directory, first.packagePath);
      const metadataPath = join(directory, first.metadataPath);
      const originalPackage = await readFile(packagePath, "utf8");
      const originalMetadata = await readFile(metadataPath, "utf8");
      await assert.rejects(
        () => startWork({
          rootDirectory: directory,
          taskId: "0001",
          owner: "codex-owner",
          target: "codex",
          level: "auto",
          role: "implement",
        }),
        /already exists|collision/i,
      );
      assert.equal(await readFile(packagePath, "utf8"), originalPackage);
      assert.equal(await readFile(metadataPath, "utf8"), originalMetadata);
    } finally {
      Date.now = originalNow;
      Math.random = originalRandom;
    }
  });
});

test("CLI concurrent worker results append one terminal result", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-concurrent.md"), buildTaskMarkdown("0001", "Concurrent", "todo"), "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-owner", "--platform", "codex", "--model", "gpt-5"], directory);

    const issued = await runCli(["work", "0001", "--owner", "codex-owner", "--target", "codex", "--json"], directory);
    assert.equal(issued.exitCode, 0, `${issued.stdout}${issued.stderr}`);
    const runId = (JSON.parse(issued.stdout) as { runId: string }).runId;
    const results = await Promise.all([
      runCli([
        "work", "result", "0001", "--owner", "codex-owner", "--run-id", runId,
        "--role", "implement", "--status", "completed",
      ], directory),
      runCli([
        "work", "result", "0001", "--owner", "codex-owner", "--run-id", runId,
        "--role", "implement", "--status", "failed", "--reason", "Concurrent failure.",
      ], directory),
    ]);

    assert.equal(results.filter((result) => /already recorded for run/.test(result.stderr + result.stdout)).length, 1, JSON.stringify(results));
    const records = (await readFile(join(directory, ".agentic", "evidence.jsonl"), "utf8"))
      .trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as { runId: string });
    assert.equal(records.filter((record) => record.runId === runId).length, 1);
  });
});

test("CLI work never accepts an incomplete issued session", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-incomplete.md"), buildTaskMarkdown("0001", "Incomplete", "doing", "codex-owner"), "utf8");
    await runCli(["agent", "register", "--id", "codex-owner", "--platform", "codex", "--model", "gpt-5"], directory);
    const incomplete = join(directory, ".agentic", "sessions", "work", "0001", "work-incomplete");
    await mkdir(incomplete, { recursive: true });
    await writeFile(join(incomplete, "package.json"), "{}\n", "utf8");

    const result = await runCli([
      "work", "result", "0001", "--owner", "codex-owner", "--run-id", "work-incomplete",
      "--role", "implement", "--status", "completed",
    ], directory);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr + result.stdout, /Issued worker run not found|metadata is malformed|not activated|incomplete/i);
  });
});

test("CLI worker results reject unsafe run ids before filesystem access", async () => {
  await withTempDirectory(async (directory) => {
    const result = await runCli([
      "work", "result", "0001", "--owner", "codex-owner", "--run-id", "../../unsafe",
      "--role", "implement", "--status", "completed",
    ], directory);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr + result.stdout, /compact identifier/);
  });
});

test("CLI review worker rejects an issued candidate after the implementation changes", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const task = buildTaskMarkdown("0001", "Review Binding", "todo")
      .replace("Risk: low", "Risk: medium")
      .replace("Tags: none", "Tags: worker")
      .replace("- .tasks/0001-task.md", "- src/fix.ts")
      .replace("- pnpm test", "- node -e \"process.exit(0)\"")
      .replace(
        '## Verification commands\n\n- node -e "process.exit(0)"',
        '## Verification\n\n- `{"id":"worker-check","type":"automated","required":true,"environment":"local","profile":"report","command":"node -e \\"process.exit(0)\\"","evidence":"worker result"}`',
      );
    await writeFile(join(directory, ".tasks", "0001-review-binding.md"), task, "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    for (const id of ["codex-owner", "codex-reviewer"]) {
      await runCli(["agent", "register", "--id", id, "--platform", "codex", "--model", "gpt-5"], directory);
    }

    const implementation = await runCli(["work", "0001", "--owner", "codex-owner", "--target", "codex"], directory);
    const implementationRunId = implementation.stdout.match(/Run: (work-[^\n]+)/)?.[1];
    assert.ok(implementationRunId);
    const implementationResult = await runCli([
      "work", "result", "0001", "--owner", "codex-owner", "--run-id", implementationRunId,
      "--role", "implement", "--status", "completed",
    ], directory);
    assert.equal(implementationResult.exitCode, 0);
    assert.equal((await runCli(["task", "verify", "0001", "--owner", "codex-owner"], directory)).exitCode, 0);

    const reviewPackage = await runCli([
      "work", "0001", "--owner", "codex-reviewer", "--target", "opencode", "--role", "review", "--write-session", "--json",
    ], directory);
    assert.equal(reviewPackage.exitCode, 0, `${reviewPackage.stdout}${reviewPackage.stderr}`);
    const reviewPayload = JSON.parse(reviewPackage.stdout);
    const reviewRunId = reviewPayload.runId as string;
    assert.match(reviewRunId, /^work-/);
    assert.equal(reviewPayload.workerPackage.review.reviewRunId, reviewRunId);
    assert.equal(reviewPayload.workerPackage.review.taskId, "0001");
    assert.equal(reviewPayload.workerPackage.review.reviewer, "codex-reviewer");
    assert.equal(reviewPayload.nextRole, "pending review result");
    assert.match(reviewPayload.next[0], /work result 0001/);
    assert.match(reviewPayload.next[1], /After PASS:.*task gate 0001/);
    assert.match(reviewPayload.next[2], /After changes_requested\/fail:.*--role fix/);
    const pendingProvenance = await runCli(["task", "provenance", "0001", "--json"], directory);
    assert.equal(pendingProvenance.exitCode, 0);
    const pendingWorkerRun = (JSON.parse(pendingProvenance.stdout) as {
      workerRuns: Array<{ runId: string; activated: boolean; status: string }>;
    }).workerRuns.find((run) => run.runId === reviewRunId);
    assert.ok(pendingWorkerRun);
    assert.equal(pendingWorkerRun.activated, true);
    assert.equal(pendingWorkerRun.status, "pending");
    assert.match(await readFile(join(directory, reviewPayload.session.prompt), "utf8"), /Review instructions:/);
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "fix.ts"), "export const changedAfterReviewIssue = true;\n", "utf8");
    assert.equal((await runCli(["task", "verify", "0001", "--owner", "codex-owner"], directory)).exitCode, 0);

    const staleResult = await runCli([
      "work", "result", "0001", "--owner", "codex-reviewer", "--run-id", reviewRunId,
      "--role", "review", "--status", "completed", "--json",
    ], directory);
    assert.equal(staleResult.exitCode, 1);
    assert.match(staleResult.stderr + staleResult.stdout, /stale\/mixed-revision|does not match the issued worker review subject/);
    const gate = await runCli(["task", "gate", "0001"], directory);
    assert.equal(gate.exitCode, 1);
    assert.match(gate.stdout, /Missing independent review evidence/);
    assert.doesNotMatch(gate.stdout, /current independent review passed/);
  });
});

test("CLI dogfood starts a reproducible session and records pass or fail", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");
    await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);

    const start = await runCli([
      "task", "dogfood", "start", "0001",
      "--owner", "codex-a",
      "--tool", "codex",
      "--scenario", "Read the task and report whether the workflow is understandable.",
      "--session", "cli-pass",
      "--started-at", "2026-09-09T10:00:00Z",
    ], directory);
    assert.equal(start.exitCode, 0);
    assert.match(start.stdout, /Protocol: dogfood-v1/);
    assert.match(start.stdout, /Session: cli-pass/);
    const promptMatch = /Prompt: (.+prompt\.md)/.exec(start.stdout);
    assert.ok(promptMatch);
    assert.match(await readFile(join(directory, promptMatch![1]), "utf8"), /Scenario:/);

    const pass = await runCli([
      "task", "dogfood", "result", "0001",
      "--owner", "codex-a",
      "--session", "cli-pass",
      "--outcome", "pass",
      "--ended-at", "2026-09-09T10:00:05Z",
      "--metrics-json", JSON.stringify({ actionCount: 2, contextUnits: 10 }),
    ], directory);
    assert.equal(pass.exitCode, 0, `${pass.stdout}${pass.stderr}`);
    assert.match(pass.stdout, /Outcome: pass/);

    const failStart = await runCli([
      "task", "dogfood", "start", "0001",
      "--owner", "codex-a",
      "--tool", "codex",
      "--scenario", "Repeat the workflow and capture a failure.",
      "--session", "cli-fail",
      "--started-at", "2026-09-09T10:01:00Z",
    ], directory);
    assert.equal(failStart.exitCode, 0);

    const fail = await runCli([
      "task", "dogfood", "result", "0001",
      "--owner", "codex-a",
      "--session", "cli-fail",
      "--outcome", "fail",
      "--ended-at", "2026-09-09T10:01:03Z",
      "--failures", "The handoff was unclear",
      "--issues", "Improve the prompt",
    ], directory);
    assert.equal(fail.exitCode, 1);
    assert.match(fail.stdout, /Outcome: fail/);

    const evidence = await runCli(["task", "evidence", "0001"], directory);
    assert.equal(evidence.exitCode, 0);
    assert.match(evidence.stdout, /dogfood/);
    assert.match(evidence.stdout, /Failures: The handoff was unclear/);
  });
});

test("CLI audit writes reports in a temp repository", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, "src"), { recursive: true });

    const result = await runCli(["audit"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Audit: warnings/);
    assert.match(await readFile(join(directory, "docs/audit-report.md"), "utf8"), /# Audit Report/);
    assert.match(await readFile(join(directory, "docs/project-map.md"), "utf8"), /# Project Map/);
  });
});

test("CLI lint is read-only, supports JSON, and returns drift failures", async () => {
  await withTempDirectory(async (directory) => {
    const init = await runCli(["init"], directory);
    assert.equal(init.exitCode, 0);
    const sync = await runCli(["sync", "--write"], directory);
    assert.equal(sync.exitCode, 0);

    const clean = await runCli(["lint", "--json"], directory);
    assert.equal(clean.exitCode, 0, `${clean.stdout}${clean.stderr}`);
    const parsed = JSON.parse(clean.stdout) as {
      hasErrors: boolean;
      taskCount: number;
      findings: unknown[];
    };
    assert.equal(parsed.hasErrors, false);
    assert.equal(parsed.taskCount, 1);
    assert.deepEqual(parsed.findings, []);

    await writeFile(join(directory, "AGENTS.md"), "stale\n", "utf8");
    const drift = await runCli(["lint"], directory);
    assert.equal(drift.exitCode, 1);
    assert.match(drift.stdout, /generated-file-stale/);
    assert.equal(await readFile(join(directory, "AGENTS.md"), "utf8"), "stale\n");
    assert.equal(
      await readFile(join(directory, "docs", "audit-report.md"), "utf8").catch(() => undefined),
      undefined,
    );
  });
});

test("CLI migrates legacy logs to sharded files", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic/agents.jsonl"),
      `${JSON.stringify({
        id: "codex-a",
        platform: "codex",
        model: "gpt-5.5",
        label: "codex-a",
        created: "2026-05-08T12:00:00Z",
      })}\n`,
      "utf8",
    );
    await writeFile(
      join(directory, ".agentic/runs.jsonl"),
      `${JSON.stringify({
        time: "2026-05-08T12:01:00Z",
        event: "claim",
        task: "0001",
        agent: "codex-a",
        platform: "codex",
        model: "gpt-5.5",
        state: "doing",
        outcome: "ok",
      })}\n`,
      "utf8",
    );

    const result = await runCli(["agent", "migrate-logs", "--remove-legacy"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Agents written: 1/);
    assert.match(
      await readFile(join(directory, ".agentic/agents/codex-a.json"), "utf8"),
      /"developer": "unknown"/,
    );
    assert.match(
      await readFile(join(directory, ".agentic/runs/2026-05-08_unknown_codex-a.jsonl"), "utf8"),
      /"developer":"unknown"/,
    );
  });
});

test("CLI writes analytics summary in a temp repository", async () => {
  await withTempDirectory(async (directory) => {
    const register = await runCli([
      "agent",
      "register",
      "--id",
      "codex-a",
      "--developer",
      "alice",
      "--platform",
      "codex",
      "--model",
      "gpt-5.5",
    ], directory);
    const summary = await runCli(["analytics", "summary", "--month", "2027-05", "--write"], directory);

    assert.equal(register.exitCode, 0);
    assert.equal(summary.exitCode, 0);
    assert.match(summary.stdout, /Wrote docs\/analytics\/agent-summary-2027-05\.md/);
    assert.match(
      await readFile(join(directory, "docs/analytics/agent-summary-2027-05.md"), "utf8"),
      /# Agent Analytics Summary 2027-05/,
    );
  });
});

test("V16: CLI peer cases remain top-level across the sync boundary", async () => {
  const source = await readFile(join(process.cwd(), "src/cli/cli.test.ts"), "utf8");
  const sourceFile = ts.createSourceFile(
    "src/cli/cli.test.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const topLevelTestNames = new Set(sourceFile.statements.flatMap((statement) => {
    if (
      !ts.isExpressionStatement(statement)
      || !ts.isCallExpression(statement.expression)
      || !ts.isIdentifier(statement.expression.expression)
      || statement.expression.expression.text !== "test"
    ) {
      return [];
    }

    const [name] = statement.expression.arguments;
    return name && ts.isStringLiteral(name) ? [name.text] : [];
  }));
  const peerCases = [
    "CLI task deps shows prerequisites and dependents",
    "CLI task deps returns exit code 1 for unknown task",
    "CLI task deps --help shows usage",
    "CLI task verify --help shows usage",
    "CLI task rejects unknown subcommand",
    "CLI task deps shows no prerequisites for independent task",
  ];

  for (const name of peerCases) {
    assert.ok(topLevelTestNames.has(name), `${name} must remain a top-level test declaration`);
  }
});

test("CLI sync checks and writes generated files in a temp repository", async () => {
  await withTempDirectory(async (directory) => {
    const check = await runCli(["sync", "claude"], directory);
    const write = await runCli(["sync", "claude", "--write"], directory);
    const recheck = await runCli(["sync", "claude"], directory);

    assert.equal(check.exitCode, 1);
    assert.match(check.stdout, /Generated files are out of sync/);
    assert.equal(write.exitCode, 0);
    assert.match(write.stdout, /Generated files were updated/);
    assert.equal(recheck.exitCode, 0);
    assert.match(recheck.stdout, /Generated files are in sync/);
    assert.match(await readFile(join(directory, "CLAUDE.md"), "utf8"), /@AGENTS\.md/);
    assert.match(await readFile(join(directory, "AGENTS.md"), "utf8"), /automatically launch a separate read-only reviewer/);
  });
});

test("CLI task deps shows prerequisites and dependents", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-base-task.md"), buildTaskMarkdown("0001", "Base Task", "done", "archive"), "utf8");
    await writeFile(
      join(tasksDir, "0002-target-task.md"),
      buildTaskMarkdown("0002", "Target Task", "todo").replace("Depends on: none", "Depends on: 0001"),
      "utf8",
    );
    await writeFile(
      join(tasksDir, "0003-child-task.md"),
      buildTaskMarkdown("0003", "Child Task", "todo").replace("Depends on: none", "Depends on: 0002"),
      "utf8",
    );

    const result = await runCli(["task", "deps", "0002"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Task: 0002/);
    assert.match(result.stdout, /Title: Target Task/);
    assert.match(result.stdout, /Prerequisites:/);
    assert.match(result.stdout, /0001/);
    assert.match(result.stdout, /Dependents:/);
    assert.match(result.stdout, /0003/);
  });
});

test("CLI task deps returns exit code 1 for unknown task", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });

    const result = await runCli(["task", "deps", "9999"], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/Task file not found/) || result.stderr.match(/Task file not found/),
      "Expected task not found error",
    );
  });
});

test("CLI task deps --help shows usage", async () => {
  const result = await runCli(["task", "deps", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk task deps <task-id>/);
});

test("CLI task verify --help shows usage", async () => {
  const result = await runCli(["task", "verify", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk task verify <task-id>/);
  assert.match(result.stdout, /--check-files-only/);
  assert.match(result.stdout, /--profile <profile\|all>/);
  assert.match(result.stdout, /per-check evidence/);
});

test("CLI SIGINT aborts the active verification process group", { skip: process.platform === "win32", timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), "{}\n", "utf8");
    const pidFile = join(directory, "descendant.pid");
    await writeFile(join(directory, "signal.cjs"), `
      const { spawn } = require("node:child_process");
      const { writeFileSync } = require("node:fs");
      const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
      writeFileSync("descendant.pid", String(child.pid));
      setInterval(() => {}, 1000);
    `);
    const taskMarkdown = buildTaskMarkdown("0007", "Signal Task", "todo")
      .replace("- pnpm test", "- node signal.cjs");
    await writeFile(join(directory, ".tasks", "0007-signal-task.md"), taskMarkdown, "utf8");
    await execFileAsync("git", ["init", "--quiet"], { cwd: directory });
    await execFileAsync("git", ["config", "user.email", "codex@example.test"], { cwd: directory });
    await execFileAsync("git", ["config", "user.name", "Codex"], { cwd: directory });
    await execFileAsync("git", ["add", "."], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "initial"], { cwd: directory });

    const child = spawn(process.execPath, [
      "--enable-source-maps",
      freshCliPath,
      "task", "verify", "0007",
      "--command-timeout-ms", "60000",
    ], { cwd: directory, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr?.on("data", (chunk) => { stderr += String(chunk); });

    const waitFor = async (predicate: () => Promise<boolean>, timeoutMs: number): Promise<boolean> => {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        if (await predicate()) return true;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return false;
    };
    // Startup is not what this test proves; a loaded coverage run can take
    // well over 10 s to reach the command, so allow for that before SIGINT.
    const pidReady = await waitFor(async () => {
      try {
        await readFile(pidFile);
        return true;
      } catch {
        return false;
      }
    }, 30_000);
    assert.equal(pidReady, true, `verification descendant never started: ${stderr}`);

    const descendantPid = Number((await readFile(pidFile, "utf8")).trim());
    const isAlive = (): boolean => {
      try {
        process.kill(descendantPid, 0);
        return true;
      } catch {
        return false;
      }
    };
    child.kill("SIGINT");
    const exited = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve(false);
      }, 15_000);
      timer.unref?.();
      child.once("exit", () => {
        clearTimeout(timer);
        resolve(true);
      });
    });
    const descendantDied = await waitFor(async () => !isAlive(), 5_000);
    if (isAlive()) process.kill(descendantPid, "SIGKILL");
    assert.equal(exited, true, "CLI did not exit after SIGINT");
    assert.equal(descendantDied, true, "SIGINT left the detached verification descendant alive");
  });
});

test("CLI task rejects unknown subcommand", async () => {
  const result = await runCli(["task", "unknown"]);

  assert.equal(result.exitCode, 1);
  assert.ok(
    result.stdout.match(/Unknown task subcommand/) || result.stderr.match(/Unknown task subcommand/),
    "Expected unknown subcommand error",
  );
});

test("CLI task deps shows no prerequisites for independent task", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-standalone-task.md"), buildTaskMarkdown("0001", "Standalone Task", "todo"), "utf8");

    const result = await runCli(["task", "deps", "0001"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Prerequisites: none/);
    assert.match(result.stdout, /Dependents: none/);
  });
});

test("CLI task create --help shows usage", async () => {
  const result = await runCli(["task", "create", "--help"]);
  const taskHelp = await runCli(["task", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.equal(taskHelp.exitCode, 0);
    assert.match(taskHelp.stdout, /apk task evidence <task-id>/);
    assert.match(taskHelp.stdout, /apk task lock status/);
    assert.match(taskHelp.stdout, /apk task lock recover/);
  assert.match(taskHelp.stdout, /apk task policy <task-id>/);
  assert.match(taskHelp.stdout, /apk task gate <task-id>/);
  assert.match(taskHelp.stdout, /apk task provenance <task-id>/);
  assert.match(taskHelp.stdout, /apk task dogfood start <task-id>/);
  assert.match(taskHelp.stdout, /apk task dogfood result <task-id>/);
  assert.match(result.stdout, /--title/);
  assert.match(result.stdout, /--goal/);
  assert.match(result.stdout, /--mode/);
  assert.match(result.stdout, /--risk/);
  assert.match(result.stdout, /--verification/);
});

test("CLI task provenance renders bounded human and JSON traces without Git commits", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-provenance-task.md"), buildTaskMarkdown("0001", "Provenance Task", "todo"), "utf8");

    const human = await runCli(["task", "provenance", "0001"], directory);
    const machine = await runCli(["task", "provenance", "0001", "--json"], directory);

    assert.equal(human.exitCode, 0);
    assert.match(human.stdout, /Task: 0001/);
    assert.match(human.stdout, /Baseline: none/);
    assert.match(human.stdout, /Diagnostics:/);
    assert.equal(machine.exitCode, 0);
    const provenance = JSON.parse(machine.stdout) as { taskId: string; commits: unknown[]; diagnostics: string[] };
    assert.equal(provenance.taskId, "0001");
    assert.deepEqual(provenance.commits, []);
    assert.ok(provenance.diagnostics.some((diagnostic) => diagnostic.includes("baseline HEAD")));
  });
});

test("CLI task policy renders effective requirements without mutation", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-policy-task.md"), buildTaskMarkdown("0001", "Policy Task", "todo"), "utf8");

    const result = await runCli(["task", "policy", "0001"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Task: 0001/);
    assert.match(result.stdout, /automated verification: required/);
    assert.match(result.stdout, /Legacy compatible: yes/);
    assert.match(result.stdout, /Blockers|Reasons:/);
    assert.match(await readFile(join(tasksDir, "0001-policy-task.md"), "utf8"), /State: todo/);
  });
});

test("CLI task policy --help shows usage", async () => {
  const result = await runCli(["task", "policy", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk task policy <task-id>/);
  assert.match(result.stdout, /without changing task state/);
});

test("CLI task gate previews blockers without mutating the task", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    const taskPath = join(tasksDir, "0001-gated-task.md");
    await writeFile(taskPath, buildTaskMarkdown("0001", "Gated Task", "doing", "codex-owner"), "utf8");

    const result = await runCli(["task", "gate", "0001"], directory);

    assert.equal(result.exitCode, 1);
    assert.match(result.stdout, /Gate: blocked/);
    assert.match(result.stdout, /missing verification evidence/);
    assert.match(await readFile(taskPath, "utf8"), /State: doing/);
  });
});

test("CLI task gate --help shows usage", async () => {
  const result = await runCli(["task", "gate", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk task gate <task-id>/);
  assert.match(result.stdout, /read-only/);
  assert.match(result.stdout, /--json/);
  assert.match(result.stdout, /apk-task-gate-v1/);
});

test("CLI task gate --json emits versioned facts without changing text defaults, exit codes, or state", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    const taskPath = join(tasksDir, "0001-gated-task.md");
    await writeFile(taskPath, buildTaskMarkdown("0001", "Gated Task", "doing", "codex-owner"), "utf8");
    const original = await readFile(taskPath, "utf8");

    const text = await runCli(["task", "gate", "0001"], directory);
    const json = await runCli(["task", "gate", "0001", "--json"], directory);
    assert.equal(text.exitCode, 1);
    assert.equal(json.exitCode, 1);
    assert.match(text.stdout, /Gate: blocked/);
    assert.doesNotMatch(text.stdout, /apk-task-gate-v1|"passed"/);
    const payload = JSON.parse(json.stdout) as {
      protocol: string;
      taskId: string;
      state: string;
      passed: boolean;
      subject: { taskId: string; candidateId: string; baselineId: string; worktreeId: string };
      policy: { requirements: { assurance: string } };
      verification: Array<{ checkId: string; result: string }>;
      review: { freshness: string };
      reviewVerdict: string | null;
      blockers: string[];
      evidenceIds: string[];
      nextRole: string | null;
    };
    assert.equal(payload.protocol, "apk-task-gate-v1");
    assert.equal(payload.taskId, "0001");
    assert.equal(payload.state, "doing");
    assert.equal(payload.passed, false);
    assert.equal(payload.subject.taskId, "0001");
    assert.match(payload.subject.candidateId, /^candidate:/);
    assert.match(payload.subject.baselineId, /^unclaimed:/);
    assert.match(payload.subject.worktreeId, /^worktree:/);
    assert.equal(payload.policy.requirements.assurance, "none");
    assert.equal(payload.verification[0]?.checkId, "check-1");
    assert.equal(payload.verification[0]?.result, "missing");
    assert.equal(payload.review.freshness, "missing");
    assert.equal(payload.reviewVerdict, null);
    assert.ok(payload.blockers.some((blocker) => blocker.includes("missing verification evidence")));
    assert.deepEqual(payload.evidenceIds, []);
    assert.equal(payload.nextRole, "verify");
    assert.equal(await readFile(taskPath, "utf8"), original);
  });

  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const check = JSON.stringify({
      id: "smoke",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: 'node -e "process.exit(0)"',
    });
    const markdown = buildTaskMarkdown("0001", "Passing Gate", "todo")
      .replace("## Verification commands\n\n- pnpm test", `## Verification\n\n- \`${check}\``);
    const taskPath = join(directory, ".tasks", "0001-passing-gate.md");
    await writeFile(taskPath, markdown, "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    assert.equal((await runCli([
      "agent", "register", "--id", "codex-owner", "--platform", "codex", "--model", "gpt-5",
    ], directory)).exitCode, 0);
    assert.equal((await runCli(["claim", "0001", "--owner", "codex-owner"], directory)).exitCode, 0);
    const verified = await runCli(["task", "verify", "0001", "--owner", "codex-owner"], directory);
    assert.equal(verified.exitCode, 0, `${verified.stdout}${verified.stderr}`);

    const text = await runCli(["task", "gate", "0001"], directory);
    const json = await runCli(["task", "gate", "0001", "--json"], directory);
    assert.equal(text.exitCode, 0, text.stdout);
    assert.equal(json.exitCode, 0, json.stdout);
    assert.match(text.stdout, /Gate: pass/);
    const payload = JSON.parse(json.stdout) as {
      protocol: string;
      state: string;
      passed: boolean;
      verification: Array<{ checkId: string; result: string; freshness: string; evidenceId?: string }>;
      evidenceIds: string[];
      nextRole: string | null;
    };
    assert.equal(payload.protocol, "apk-task-gate-v1");
    assert.equal(payload.state, "doing");
    assert.equal(payload.passed, true);
    assert.equal(payload.verification[0]?.checkId, "smoke");
    assert.equal(payload.verification[0]?.result, "pass");
    assert.equal(payload.verification[0]?.freshness, "current");
    assert.ok(payload.verification[0]?.evidenceId);
    assert.ok(payload.evidenceIds.includes(payload.verification[0]!.evidenceId!));
    assert.equal(payload.nextRole, null);
    assert.match(await readFile(taskPath, "utf8"), /State: doing/);
  });
});

test("CLI task gate --json reports stale review evidence and routes to review", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "fixture@example.test");
    await git("config", "user.name", "Fixture");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".gitignore"), ".agentic/\n", "utf8");
    const check = JSON.stringify({
      id: "worker-check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "report",
      command: "node --version",
      evidence: "synthetic report",
    });
    const markdown = buildTaskMarkdown("0001", "Stale Review", "todo")
      .replace("Risk: low", "Risk: medium")
      .replace("Tags: none", "Tags: worker")
      .replace("- .tasks/0001-task.md", "- example.txt")
      .replace("## Verification commands\n\n- pnpm test", `## Verification\n\n- \`${check}\``);
    await writeFile(join(directory, ".tasks", "0001-stale-review.md"), markdown, "utf8");
    await git("add", ".gitignore", ".tasks/0001-stale-review.md");
    await git("commit", "--quiet", "-m", "initial");
    for (const id of ["fixture-owner", "fixture-reviewer"]) {
      assert.equal((await runCli([
        "agent", "register", "--id", id, "--platform", "codex", "--model", "fixture",
      ], directory)).exitCode, 0);
    }
    assert.equal((await runCli(["claim", "0001", "--owner", "fixture-owner"], directory)).exitCode, 0);
    const verified = await runCli(["task", "verify", "0001", "--owner", "fixture-owner"], directory);
    assert.equal(verified.exitCode, 0, verified.stdout + verified.stderr);
    const records = (await readFile(join(directory, ".agentic/evidence.jsonl"), "utf8"))
      .trim().split("\n").map((line) => JSON.parse(line) as { subject: Record<string, unknown> });
    await appendTaskEvidence(directory, {
      taskId: "0001",
      runId: "review-stale",
      agent: "fixture-reviewer",
      gateEligible: true,
      type: "review",
      result: "pass",
      time: "2026-02-01T00:00:00.000Z",
      subject: { ...records[0]!.subject, candidateId: "candidate:other" } as unknown as TaskEvidenceCandidateSubject,
      reviewer: "fixture-reviewer",
      findings: ["advisory: stale pass"],
    });
    const gate = await runCli(["task", "gate", "0001", "--json"], directory);
    assert.equal(gate.exitCode, 1);
    const payload = JSON.parse(gate.stdout) as {
      passed: boolean;
      review: { freshness: string; outcome?: string };
      reviewVerdict: string | null;
      blockers: string[];
      nextRole: string | null;
    };
    assert.equal(payload.passed, false);
    assert.equal(payload.review.freshness, "stale");
    assert.equal(payload.review.outcome, "pass");
    assert.equal(payload.reviewVerdict, "pass");
    assert.ok(payload.blockers.some((blocker) => blocker.includes("another candidate revision")));
    assert.equal(payload.nextRole, "review");
  });
});

test("gate JSON projection and next role cover five assurance levels and stale evidence", () => {
  const evidenceId = "evidence-1797950000000-abcdef";
  const baseGate = (
    assurance: "none" | "self-check" | "fresh-context" | "independent" | "diverse",
    independentReview: boolean,
    overrides: Partial<TaskCompletionGateResult> = {},
  ): TaskCompletionGateResult => ({
    taskId: "0001",
    passed: true,
    subject: {
      taskId: "0001",
      repository: "git",
      headSha: "a".repeat(40),
      baselineId: "baseline:" + "b".repeat(64),
      candidateId: "candidate:" + "c".repeat(64),
      worktreeId: "worktree:" + "d".repeat(64),
    },
    changedFiles: ["src/file.ts"],
    outOfScopeFiles: [],
    forbiddenTouchedFiles: [],
    policy: {
      taskId: "0001",
      risk: "medium",
      classifications: [],
      requirements: {
        automatedVerification: true,
        scope: true,
        independentReview,
        reviewLevel: independentReview ? "independent" : "none",
        evidenceRequired: false,
        evidenceCategories: [],
        assurance,
        assuranceTriggers: [],
      },
      declaredEvidenceCategories: [],
      blockers: [],
      diagnostics: [],
      reasons: [],
      legacyCompatible: false,
    },
    dependencies: [],
    verification: [{
      checkId: "check-1",
      required: true,
      result: "pass",
      freshness: "current",
      evidenceId,
      reason: "current verification evidence passed",
    }],
    review: independentReview
      ? { freshness: "missing", reason: "missing independent review evidence" }
      : { freshness: "missing", reason: "independent review is not required" },
    evidenceIds: [evidenceId],
    blockers: [],
    diagnostics: [],
    comparisonKnown: true,
    resourceUsageAtEval: { passesUsed: 0, frontierPasses: 0, frontierRuns: 0 },
    ...overrides,
  });

  for (const [assurance, independentReview] of [
    ["none", false],
    ["self-check", false],
    ["fresh-context", true],
    ["independent", true],
    ["diverse", true],
  ] as const) {
    const gate = baseGate(assurance, independentReview);
    const next = resolveWorkerRoleFromGate({ state: "doing", owner: "owner" }, gate);
    assert.equal(next, independentReview ? "review" : undefined, assurance);
    const projected = projectTaskGateJson(gate, "doing", next ?? null);
    assert.equal(projected.protocol, "apk-task-gate-v1");
    assert.equal(projected.policy.requirements.assurance, assurance);
    assert.equal(projected.reviewVerdict, null);
    assert.equal(projected.nextRole, independentReview ? "review" : null);
  }

  const passedReview = {
    freshness: "current" as const,
    outcome: "pass" as const,
    reviewer: "reviewer",
    evidenceId,
    reason: "current independent review passed",
  };
  for (const assurance of ["fresh-context", "independent", "diverse"] as const) {
    const gate = baseGate(assurance, true, { review: passedReview });
    assert.equal(resolveWorkerRoleFromGate({ state: "doing", owner: "owner" }, gate), undefined);
    assert.equal(projectTaskGateJson(gate, "doing", null).reviewVerdict, "pass");
  }

  const staleReview = baseGate("fresh-context", true, {
    review: { freshness: "stale", outcome: "pass", reviewer: "reviewer", evidenceId, reason: "review evidence stale" },
  });
  assert.equal(resolveWorkerRoleFromGate({ state: "doing", owner: "owner" }, staleReview), "review");
  assert.equal(projectTaskGateJson(staleReview, "doing", "review").reviewVerdict, "pass");

  const staleVerification = baseGate("none", false, {
    verification: [{
      checkId: "check-1",
      required: true,
      result: "pass",
      freshness: "stale",
      evidenceId,
      reason: "verification evidence stale",
    }],
  });
  assert.equal(resolveWorkerRoleFromGate({ state: "doing", owner: "owner" }, staleVerification), "verify");

  const diverseBlocked = baseGate("diverse", true, {
    passed: false,
    review: passedReview,
    blockers: ["Diverse assurance requires current passing review evidence from two model/resource families."],
  });
  assert.equal(resolveWorkerRoleFromGate({ state: "doing", owner: "owner" }, diverseBlocked), undefined);
  const projectedBlocked = projectTaskGateJson(diverseBlocked, "doing", null);
  assert.equal(projectedBlocked.passed, false);
  assert.equal(projectedBlocked.nextRole, null);
  assert.ok(projectedBlocked.blockers.length > 0);
});

test("CLI task epoch accepts flag values without treating them as task ids", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "todo", "none");
    await execFileAsync("git", ["add", ".tasks/0001-task.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "task contract"], { cwd: directory });
    const registered = await runCli([
      "agent", "register", "--id", "epoch-owner", "--platform", "codex", "--model", "gpt-5",
    ], directory);
    assert.equal(registered.exitCode, 0, `${registered.stdout}${registered.stderr}`);
    const claimed = await runCli(["claim", "0001", "--owner", "epoch-owner"], directory);
    assert.equal(claimed.exitCode, 0, `${claimed.stdout}${claimed.stderr}`);

    const epoch = await runCli([
      "task", "epoch", "0001", "--owner", "epoch-owner", "--reason", "refresh stale verification anchor",
    ], directory);
    assert.equal(epoch.exitCode, 0, `${epoch.stdout}${epoch.stderr}`);
    assert.match(epoch.stdout, /Epoch: epoch:/);
    assert.match(epoch.stdout, /Carried paths: 0/);
  });
});

test("workspace prepare refuses a task present only in a replacement baseline tree", async () => {
  await withTempDirectory(async (directory) => {
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (key.toUpperCase().startsWith("GIT_")) delete env[key];
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory, env });
    await git("init", "--quiet");
    await git("config", "user.email", "fixture@example.test");
    await git("config", "user.name", "Fixture");
    await writeFile(join(directory, "README.md"), "fixture\n", "utf8");
    await git("add", "README.md");
    await git("commit", "--quiet", "-m", "baseline without task");
    const baseline = (await git("rev-parse", "HEAD")).stdout.trim();
    const originalTree = (await git("rev-parse", "HEAD^{tree}")).stdout.trim();
    await mkdir(join(directory, ".tasks"));
    await writeFile(join(directory, ".tasks/0001-task.md"), buildTaskMarkdown("0001", "Workspace fixture", "todo"), "utf8");
    await git("add", ".tasks/0001-task.md");
    await git("commit", "--quiet", "-m", "add later task contract");
    const replacementTree = (await git("rev-parse", "HEAD^{tree}")).stdout.trim();
    await git("replace", originalTree, replacementTree);
    const registration = await runCli(["agent", "register", "--id", "fixture-owner", "--platform", "codex", "--model", "fixture"], directory, env);
    assert.equal(registration.exitCode, 0, registration.stderr);
    const prepare = await runCli(["workspaces", "prepare", "--task", "0001", "--owner", "fixture-owner", "--baseline", baseline, "--json"], directory, env);
    assert.equal(prepare.exitCode, 1);
    assert.match(prepare.stderr, /contract is not present at/);
    assert.equal((await git("worktree", "list", "--porcelain")).stdout.match(/^worktree /gm)?.length, 1);
  });
});

for (const [scenario, title] of [
  ["unproven", "CLI refuses merged epochs safely and surfaces dependency scope blockers"],
  ["proven", "CLI recovers a blocked integration on a proven merged epoch"],
  ["competing", "CLI refuses a merged epoch with a competing linked-checkout claim"],
  ["competing-completion", "CLI refuses a merged epoch with a competing completed-task claim"],
] as const) test(title, async () => {
  await withTempDirectory(async (directory) => {
    const unprovenBranch = scenario === "unproven";
    const fixtureEnv = { ...process.env };
    const hasCompetingCheckout = scenario === "competing" || scenario === "competing-completion";
    for (const key of Object.keys(fixtureEnv)) {
      if (key.toUpperCase().startsWith("GIT_")) delete fixtureEnv[key];
    }
    fixtureEnv.GIT_CONFIG_NOSYSTEM = "1";
    fixtureEnv.GIT_CONFIG_GLOBAL = join(directory, "empty-gitconfig");
    fixtureEnv.GIT_TEMPLATE_DIR = join(directory, "empty-template");
    await writeFile(fixtureEnv.GIT_CONFIG_GLOBAL, "", "utf8");
    await mkdir(fixtureEnv.GIT_TEMPLATE_DIR);
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory, env: fixtureEnv });
    const cli = async (args: string[], cwd = directory) => runCli(args, cwd, fixtureEnv);
    await git("init", "-q");
    await git("config", "user.email", "fixture@example.test");
    await git("config", "user.name", "Fixture");
    await writeFile(join(directory, ".gitignore"), ".apk-workspaces/\n.agentic/\nempty-gitconfig\nempty-template/\n", "utf8");
    await writeFile(join(directory, "README.md"), "fixture\n", "utf8");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    for (const [id, allowed, dependencies] of [
      ["0001", "src/a.txt", "none"],
      ["0002", "src/b.txt", "none"],
      ["0003", "src/**", "0001,0002"],
      ...(hasCompetingCheckout ? [["0004", "src/a.txt", "none"]] : []),
    ]) {
      const contents = buildTaskMarkdown(id, `Fixture ${id}`, "todo")
        .replace("Depends on: none", `Depends on: ${dependencies}`)
        .replace(`- .tasks/${id}-task.md`, `- ${allowed}`)
        .replace("- pnpm test", "- node -e \"process.exit(0)\"");
      await writeFile(join(directory, ".tasks", `${id}-task.md`), contents, "utf8");
    }
    await git("add", ".gitignore", "README.md", ".tasks");
    await git("commit", "-q", "-m", "fixture contracts");
    const baseSha = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("branch", "fixture-sibling");
    for (const owner of ["fixture-a", "fixture-b", "fixture-integration", "fixture-independent", "fixture-competing"]) {
      const registered = await cli(["agent", "register", "--id", owner, "--platform", "codex", "--model", "fixture"]);
      assert.equal(registered.exitCode, 0, registered.stderr);
    }
    const workspaces: Array<{ id: string; owner: string; checkout: string; branch: string; candidate?: string }> = [];
    for (const [id, owner] of [["0001", "fixture-a"], ["0002", "fixture-b"]]) {
      const result = await cli(["workspaces", "prepare", "--task", id, "--owner", owner, "--json"]);
      assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
      const prepared = JSON.parse(result.stdout) as { checkoutPath: string; workspace: { branch: string } };
      workspaces.push({ id, owner, checkout: prepared.checkoutPath, branch: prepared.workspace.branch });
    }
    let competingCheckout: string | undefined;
    if (hasCompetingCheckout) {
      const result = await cli(["workspaces", "prepare", "--task", "0004", "--owner", "fixture-competing", "--json"]);
      assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
      competingCheckout = (JSON.parse(result.stdout) as { checkoutPath: string }).checkoutPath;
    }
    const claim = await cli(["claim", "0003", "--owner", "fixture-integration"]);
    assert.equal(claim.exitCode, 0, `${claim.stdout}${claim.stderr}`);
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src/integration.txt"), "integration\n", "utf8");
    await git("add", ".tasks/0003-task.md", "src/integration.txt");
    await git("commit", "-q", "-m", "integration anchor");
    const anchorSha = (await git("rev-parse", "HEAD")).stdout.trim();
    const anchorBranch = (await git("branch", "--show-current")).stdout.trim();
    const epoch = await cli(["task", "epoch", "0003", "--owner", "fixture-integration", "--reason", "fixture anchor"]);
    assert.equal(epoch.exitCode, 0, `${epoch.stdout}${epoch.stderr}`);
    await git("checkout", "-q", "fixture-sibling");
    if (unprovenBranch) {
      await mkdir(join(directory, "src"), { recursive: true });
      await writeFile(join(directory, "src/sibling.txt"), "sibling\n", "utf8");
      await git("add", "src/sibling.txt");
    }
    await git("commit", "-q", "--allow-empty", "-m", "sibling history");
    const siblingSha = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("merge", "-q", "--no-ff", anchorBranch, "-m", "merge epoch anchor");
    const joinParents = (await git("rev-list", "--parents", "-n", "1", "HEAD")).stdout.trim().split(" ");
    assert.equal(joinParents[2], anchorSha, "the epoch anchor is the second merge parent");
    const mergeShas = [joinParents[0]!];

    for (const [index, workspace] of workspaces.entries()) {
      const name = index === 0 ? "a" : "b";
      const workspaceGit = async (...args: string[]) => execFileAsync("git", args, { cwd: workspace.checkout, env: fixtureEnv });
      await mkdir(join(workspace.checkout, "src"), { recursive: true });
      await writeFile(join(workspace.checkout, "src", `${name}.txt`), `${name}\n`, "utf8");
      let dependencyDigest: string | undefined;
      const dependencyReason = "fixture dependency amendment";
      if (unprovenBranch && index === 1) {
        const taskPath = join(workspace.checkout, ".tasks", `${workspace.id}-task.md`);
        const task = await readFile(taskPath, "utf8");
        await writeFile(taskPath, task.replace("- src/b.txt", "- src/b.txt\n- docs/dependency-b.md"), "utf8");
        const preview = await cli(["task", "amendment", "preview", workspace.id, "--actor", "fixture-human", "--reason", dependencyReason], workspace.checkout);
        assert.equal(preview.exitCode, 0, `${preview.stdout}${preview.stderr}`);
        dependencyDigest = /^Exact operator approval digest: ([a-f0-9]{64})$/m.exec(preview.stdout)?.[1];
        assert.ok(dependencyDigest);
      }
      await workspaceGit("add", `src/${name}.txt`, ...(dependencyDigest ? [`.tasks/${workspace.id}-task.md`] : []));
      await workspaceGit("commit", "-q", "-m", `dependency ${name} candidate`);
      workspace.candidate = (await workspaceGit("rev-parse", "HEAD")).stdout.trim();
      if (dependencyDigest) {
        // The final epoch is anchored at the committed candidate and carries
        // the implementation, as in the 0208 completion record.
        const amended = await cli(["task", "epoch", workspace.id, "--owner", workspace.owner, "--reason", dependencyReason, "--actor", "fixture-human", "--approval-digest", dependencyDigest], workspace.checkout);
        assert.equal(amended.exitCode, 0, `${amended.stdout}${amended.stderr}`);
        assert.match(amended.stdout, /Carried paths: 1/);
        assert.equal((await workspaceGit("rev-parse", "HEAD")).stdout.trim(), workspace.candidate);
      }
      const verification = await cli(["task", "verify", workspace.id, "--owner", workspace.owner], workspace.checkout);
      assert.equal(verification.exitCode, 0, `${verification.stdout}${verification.stderr}`);
      if (index === 0 && competingCheckout) {
        await execFileAsync("git", ["merge", "--ff-only", workspace.candidate!], { cwd: competingCheckout, env: fixtureEnv });
        if (scenario === "competing-completion") {
          await execFileAsync("git", ["commit", "-q", "--allow-empty", "-m", "descendant completion anchor"], { cwd: competingCheckout, env: fixtureEnv });
        }
        const competing = await cli(["task", "verify", "0004", "--owner", "fixture-competing"], competingCheckout);
        assert.equal(competing.exitCode, 0, `${competing.stdout}${competing.stderr}`);
        if (scenario === "competing-completion") {
          const competingDone = await cli(["done", "0004", "--owner", "fixture-competing"], competingCheckout);
          assert.equal(competingDone.exitCode, 0, `${competingDone.stdout}${competingDone.stderr}`);
          await execFileAsync("git", ["add", ".tasks/0004-task.md"], { cwd: competingCheckout, env: fixtureEnv });
          await execFileAsync("git", ["commit", "-q", "-m", "record competing task completion"], { cwd: competingCheckout, env: fixtureEnv });
        }
      }
      const done = await cli(["done", workspace.id, "--owner", workspace.owner], workspace.checkout);
      assert.equal(done.exitCode, 0, `${done.stdout}${done.stderr}`);
      if (dependencyDigest) {
        const baselineRecords = (await readFile(join(workspace.checkout, ".agentic/task-baselines.jsonl"), "utf8"))
          .trim().split("\n").map((line) => JSON.parse(line) as {
            phase?: string; baselineId: string; headSha?: string; carriedForwardFiles?: Array<{ path: string }>;
          });
        const epochRecord = baselineRecords.find((record) => record.phase === "epoch");
        assert.ok(epochRecord);
        assert.equal(epochRecord.headSha, workspace.candidate);
        assert.deepEqual(epochRecord.carriedForwardFiles?.map(({ path }) => path), ["src/b.txt"]);
        const evidence = (await readFile(join(workspace.checkout, ".agentic/evidence.jsonl"), "utf8"))
          .trim().split("\n").map((line) => JSON.parse(line) as {
            type: string; result: string; subject: { headSha?: string; baselineId: string };
          });
        const completion = evidence.find((record) => record.type === "completion" && record.result === "pass");
        assert.ok(completion);
        assert.equal(completion.subject.headSha, workspace.candidate);
        assert.equal(completion.subject.baselineId, epochRecord.baselineId);
      }
      await workspaceGit("add", `.tasks/${workspace.id}-task.md`);
      await workspaceGit("commit", "-q", "-m", `dependency ${name} completion`);
    }
    for (const workspace of workspaces) {
      await git("merge", "-q", "--no-ff", workspace.branch, "-m", `merge ${workspace.id}`);
      mergeShas.push((await git("rev-parse", "HEAD")).stdout.trim());
    }

    if (!unprovenBranch) {
      const run = async (args: string[]) => {
        const result = await cli(args);
        assert.equal(result.exitCode, 0, `${args.join(" ")}\n${result.stdout}${result.stderr}`);
        return result.stdout;
      };
      const owner = ["--owner", "fixture-integration"];
      const taskPath = join(directory, ".tasks/0003-task.md");
      const contract = await readFile(taskPath, "utf8");
      await writeFile(taskPath, contract.replace("- src/**", "- src/**\n- docs/integration.md"), "utf8");
      await git("add", taskPath);
      await git("commit", "-q", "-m", "prepare integration contract amendment");
      await run(["block", "0003", ...owner, "--reason", "fixture blocked integration"]);
      await git("add", taskPath);
      await git("commit", "-q", "-m", "record the blocked integration");
      await run(["release", "0003", ...owner]);
      await run(["claim", "0003", ...owner]);
      const actor = ["--actor", "fixture-human"];
      const reason = ["--reason", "review the merged implementation"];
      const preview = await run(["task", "amendment", "preview", "0003", ...actor, ...reason]);
      const digest = /^Exact operator approval digest: ([a-f0-9]{64})$/m.exec(preview)?.[1];
      assert.ok(digest);
      const epochArguments = ["task", "epoch", "0003", ...owner, ...actor, ...reason, "--approval-digest", digest];
      if (hasCompetingCheckout) {
        const journal = join(directory, ".agentic/task-baselines.jsonl");
        const before = await readFile(journal, "utf8");
        const refused = await cli(epochArguments);
        assert.equal(refused.exitCode, 1);
        assert.match(refused.stderr, scenario === "competing-completion"
          ? /Completed task 0004 also claims source commit .*ownership is ambiguous/
          : /compatible with active task 0004.*ambiguous/);
        assert.equal(await readFile(journal, "utf8"), before);
        return;
      }
      await run(epochArguments);
      const verify = await run(["task", "verify", "0003", ...owner]);
      assert.match(verify, /Result: pass/);
      const reviewer = ["--reviewer", "fixture-independent"];
      const prompt = await run(["review", "0003", ...reviewer, "--prompt"]);
      const reviewRun = /^Review run: (review-[^\n]+)/m.exec(prompt)?.[1];
      assert.ok(reviewRun);
      await run(["review", "0003", ...reviewer, "--review-run", reviewRun, "--result", "pass"]);
      assert.match(await run(["task", "gate", "0003"]), /Gate: pass/);
      await run(["done", "0003", ...owner]);
      return;
    }

    const scope = await cli(["task", "verify", "0003", "--owner", "fixture-integration", "--check-files-only"]);
    assert.equal(scope.exitCode, 1);
    // ADR-0152 keeps observations for diagnosis. An unproven side branch
    // prevents even an observed terminal commit from excluding its card.
    const observation = /observed commit [a-f0-9]{12} task=0002 kind=completion-bookkeeping files=\.tasks\/0002-task\.md/;
    assert.match(scope.stdout, /Out of allowed files:\s*\n\s*- \.tasks\/0001-task\.md\s*\n\s*- \.tasks\/0002-task\.md/);
    assert.match(scope.stdout, observation);
    assert.match(scope.stdout, /includes unproven branch commit .*\(src\/sibling\.txt\)/);
    const gate = await cli(["task", "gate", "0003"]);
    assert.equal(gate.exitCode, 1);
    assert.match(gate.stdout, observation);
    assert.match(gate.stdout, /Scope violation: \.tasks\/0001-task\.md/);
    assert.match(gate.stdout, /Scope violation: \.tasks\/0002-task\.md/);
    const gateJson = await cli(["task", "gate", "0003", "--json"]);
    assert.equal(gateJson.exitCode, 1);
    const refused = JSON.parse(gateJson.stdout) as TaskCompletionGateResult;
    assert.equal(refused.passed, false);
    assert.equal(refused.comparisonKnown, false);
    assert.deepEqual(refused.outOfScopeFiles, [".tasks/0001-task.md", ".tasks/0002-task.md"]);
    assert.deepEqual(refused.attribution?.excludedFiles, []);
    assert.equal(refused.subject.excludedFiles, undefined);
    assert.equal(refused.subject.excludedCommitShas, undefined);

    // The actor and digest are synthetic fixture inputs, never real approval.
    const integrationTaskPath = join(directory, ".tasks/0003-task.md");
    const integrationTask = await readFile(integrationTaskPath, "utf8");
    await writeFile(integrationTaskPath, integrationTask.replace("- src/**", "- src/**\n- docs/integration.md"), "utf8");
    const amendmentReason = "fixture approved amendment";
    const preview = await cli(["task", "amendment", "preview", "0003", "--actor", "fixture-human", "--reason", amendmentReason]);
    assert.equal(preview.exitCode, 0, `${preview.stdout}${preview.stderr}`);
    const digest = /^Exact operator approval digest: ([a-f0-9]{64})$/m.exec(preview.stdout)?.[1];
    assert.ok(digest);
    const amendmentArgs = ["--actor", "fixture-human", "--approval-digest", digest];
    const baselinePath = join(directory, ".agentic/task-baselines.jsonl");
    const beforeFailedEpoch = await readFile(baselinePath, "utf8");
    const mergedEpoch = await cli(["task", "epoch", "0003", "--owner", "fixture-integration", "--reason", amendmentReason, ...amendmentArgs]);
    assert.equal(mergedEpoch.exitCode, 1);
    assert.equal(await readFile(baselinePath, "utf8"), beforeFailedEpoch);
    assert.match(mergedEpoch.stderr, /Merge [a-f0-9]{12} remains unproven/i);
    assert.match(mergedEpoch.stderr, /inspection found \d+ commits, 3 merges/i);
    const reportedSha = /Merge ([a-f0-9]{12}) remains unproven/i.exec(mergedEpoch.stderr)?.[1];
    assert.ok(reportedSha);
    assert.ok(mergeShas.some((sha) => sha.startsWith(reportedSha)));
    const siblingParents = (await git("rev-list", "--parents", "-n", "1", siblingSha)).stdout.trim().split(" ");
    assert.equal(siblingParents.length, 2, "the sibling commit has exactly one parent");
    await assert.rejects(() => git("merge-base", "--is-ancestor", anchorSha, siblingSha), (error: unknown) => (
      typeof error === "object" && error !== null && "code" in error && error.code === 1
    ));
    await git("merge-base", "--is-ancestor", anchorSha, "HEAD");
    const blocked = await cli(["block", "0003", "--owner", "fixture-integration", "--reason", "fixture recovery"]);
    assert.equal(blocked.exitCode, 0, `${blocked.stdout}${blocked.stderr}`);
    const recover = await cli(["task", "recover", "0003", "--json"]);
    assert.equal(recover.exitCode, 1);
    assert.match(recover.stdout, /no claim to recover/i);
    const reconcileArgs = ["task", "reconcile", "0003", "--base", baseSha, "--head", workspaces[0]!.candidate!, "--actor", "fixture-human", "--reason", "link completed dependency candidate", "--operator-confirm", "--apply", "--json"];
    const reconciliation = await cli(reconcileArgs);
    assert.equal(reconciliation.exitCode, 0, `${reconciliation.stdout}${reconciliation.stderr}`);
    const repeatedReconciliation = await cli(reconcileArgs);
    assert.equal(repeatedReconciliation.exitCode, 0, `${repeatedReconciliation.stdout}${repeatedReconciliation.stderr}`);
    const reconciliationLines = (await readFile(join(directory, ".agentic/task-reconciliations.jsonl"), "utf8"))
      .trim().split("\n");
    assert.equal(reconciliationLines.length, 1, "reapplying the same historical link is idempotent");
    const release = await cli(["release", "0003", "--owner", "fixture-integration"]);
    assert.equal(release.exitCode, 0, `${release.stdout}${release.stderr}`);
    const reclaim = await cli(["claim", "0003", "--owner", "fixture-integration"]);
    assert.equal(reclaim.exitCode, 0, `${reclaim.stdout}${reclaim.stderr}`);
    const retry = await cli(["task", "epoch", "0003", "--owner", "fixture-integration", "--reason", amendmentReason, ...amendmentArgs]);
    assert.equal(retry.exitCode, 1);
    assert.match(retry.stderr, /Merge [a-f0-9]{12} remains unproven/i);
  });
});

test("CLI task decision --help exposes the operator decision surface", async () => {
  const result = await runCli(["task", "decision", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk task decision <task-id> --actor <human-id>/);
  assert.match(result.stdout, /accept-attribution/);
  assert.match(result.stdout, /operator-asserted/);
});

test("CLI task decision records a candidate-bound operator decision and reject self-authorization", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-decision-task.md"), buildTaskMarkdown("0001", "Decision Task", "todo", "none").replace("Risk: low", "Risk: high").replace(/- pnpm test/, "- pnpm test\n- type: manual\n  id: escalation-report\n  required: true\n  environment: local\n  profile: report\n  instruction: Summarize the escalation outcome.\n  evidence: report artifact"), "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-owner", "--platform", "codex", "--model", "gpt-5"], directory);
    await runCli(["agent", "register", "--id", "codex-recorder", "--platform", "codex", "--model", "gpt-5"], directory);
    await runCli(["claim", "0001", "--owner", "codex-owner"], directory);

    const selfAuth = await runCli([
      "task", "decision", "0001",
      "--actor", "codex-recorder",
      "--result", "accept-current",
      "--reason", "agent self-authorization attempt",
      "--owner", "codex-recorder",
    ], directory);
    assert.equal(selfAuth.exitCode, 1);
    assert.match(selfAuth.stderr, /cannot authorize itself/);

    const missingActor = await runCli([
      "task", "decision", "0001",
      "--result", "accept-current",
      "--reason", "operator accepts current candidate",
      "--owner", "codex-recorder",
    ], directory);
    assert.equal(missingActor.exitCode, 1);
    assert.match(missingActor.stderr, /--actor/);

    const recorded = await runCli([
      "task", "decision", "0001",
      "--actor", "repo-operator",
      "--result", "accept-current",
      "--reason", "Operator accepts the candidate after escalation.",
      "--owner", "codex-recorder",
    ], directory);
    assert.equal(recorded.exitCode, 0);
    assert.match(recorded.stdout, /Decision: accept-current/);
    assert.match(recorded.stdout, /Actor: repo-operator/);
    assert.match(recorded.stdout, /Trust model: operator-asserted/);
    assert.match(recorded.stdout, /Resolved blocker: review-budget-exhausted/);

    const gate = await runCli(["task", "gate", "0001"], directory);
    assert.ok(gate.stdout.includes("Human decision: accept-current; actor=repo-operator"));
    assert.ok(gate.stdout.includes("resolves=review-budget-exhausted"));
  });
});

test("CLI review supports a separate reviewer prompt and review evidence", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-review-task.md"), buildTaskMarkdown("0001", "Review Task", "todo"), "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    for (const [id, developer] of [["codex-owner", "alice"], ["codex-reviewer", "bob"]]) {
      const registered = await runCli([
        "agent", "register", "--id", id, "--developer", developer,
        "--platform", "codex", "--model", "gpt-5",
      ], directory);
      assert.equal(registered.exitCode, 0);
    }
    const claimed = await runCli(["claim", "0001", "--owner", "codex-owner"], directory);
    assert.equal(claimed.exitCode, 0);
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "changed.ts"), "export const changed = true;\n", "utf8");

    const prompt = await runCli(["review", "0001", "--reviewer", "codex-reviewer", "--prompt"], directory);
    assert.equal(prompt.exitCode, 0);
    assert.match(prompt.stdout, /Evaluated HEAD:/);
    assert.match(prompt.stdout, /do not continue implementation work/);
    assert.match(prompt.stdout, /Green tests alone are not correctness proof/);
    const reviewRunId = prompt.stdout.match(/Review run: ([^\n]+)/)?.[1];
    assert.ok(reviewRunId);

    const review = await runCli([
      "review", "0001", "--reviewer", "codex-reviewer", "--review-run", reviewRunId!, "--result", "changes_requested",
      "--finding", "Inspect the failure path.", "--implementation-run", "verify-a",
    ], directory);
    assert.equal(review.exitCode, 1);
    assert.match(review.stdout, /Reviewer: codex-reviewer/);
    assert.match(review.stdout, /Outcome: changes_requested/);
    assert.match(review.stdout, /Inspect the failure path\./);

    const selfReview = await runCli([
      "review", "0001", "--reviewer", "codex-owner", "--review-run", reviewRunId!, "--result", "pass",
    ], directory);
    assert.equal(selfReview.exitCode, 1);
    assert.ok(selfReview.stdout.match(/cannot certify the same task/) || selfReview.stderr.match(/cannot certify the same task/));
  });
});

test("0613-0458 ambiguous create arguments leave the card and next ID untouched", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"));
    await writeFile(join(directory, ".agentic/config.json"), "{}");
    const create = ["task", "create", "--title", "Example", "--type", "docs", "--scope", "docs", "--allowed", "README.md"];
    const parent = await runCli(create.map((arg) => arg === "Example" ? "Parent" : arg), directory);
    assert.equal(parent.exitCode, 0, parent.stderr);
    const tasks = join(directory, ".tasks");
    const first = await readFile(join(tasks, "0001-parent.md"), "utf8");
    const check = JSON.stringify([{ id: "one", type: "automated", required: true,
      environment: "local", profile: "deterministic", command: "echo ok" }]);
    const reject = async (args: string[], error: RegExp) => {
      const result = await runCli([...create, ...args], directory);
      assert.equal(result.exitCode, 1, JSON.stringify(args));
      assert.match(result.stderr, error);
      assert.deepEqual((await readdir(tasks)).filter((name) => name.endsWith(".md")), ["0001-parent.md"]);
    };
    for (const flag of ["--title", "--type", "--scope", "--allowed"]) {
      await reject([flag, "other"], new RegExp("Repeated option " + flag));
    }
    for (const [flag, value] of [
      ["--steps", "prepare"], ["--acceptance", "works"], ["--goal", "goal"], ["--depends", "0001"],
      ["--forbidden", "a.md"], ["--context", "AGENTS.md"], ["--mode", "mvp"], ["--risk", "low"],
      ["--verification", "echo ok"], ["--lists-json", "{}"], ["--verification-json", check],
      ["--template", "docs"], ["--lane", "docs"], ["--notes", "note"], ["--tags", "test"],
      ["--assumptions", "first"], ["--invariants", "one"], ["--review-questions", "why"],
      ["--counterexample-searches", "try"], ["--required-evidence", "report"], ["--docs", "a.md"],
    ]) {
      await reject([flag, value, flag, "other"], new RegExp("Repeated option " + flag));
    }
    await reject(Array.from({ length: 6 }, (_, i) => ["--acceptance", "item " + i]).flat(), /Repeated option --acceptance/);
    await reject(["--parallel", "false"], /Unexpected positional/);
    await reject(["--steps", "--parallel"], /--steps requires a value/);
    await reject(["--unknown"], /Unknown option/);
    for (const reverse of [false, true]) {
      const combine = (a: string[], b: string[]) => reverse ? [...b, ...a] : [...a, ...b];
      for (const csv of ["echo ok", ""]) {
        await reject(combine(["--verification", csv], ["--verification-json", check]), /--verification or --verification-json/);
        await reject(combine(["--steps", csv], ["--lists-json", '{"steps":["a"]}']), /--steps or --lists-json.steps/);
      }
    }
    assert.equal(await readFile(join(tasks, "0001-parent.md"), "utf8"), first);
    const ok = await runCli([...create, "--template", "docs", "--parallel", "--depends", "0001",
      "--steps", "edit,review", "--verification", "echo one,echo two"], directory);
    assert.equal(ok.exitCode, 0, ok.stderr);
    const task = parseTaskMarkdown(await readFile(join(tasks, "0002-example.md"), "utf8"));
    assert.deepEqual(task.steps, ["edit", "review"]);
    assert.deepEqual(task.dependsOn, ["0001"]);
    assert.equal(task.parallel, true);
    assert.deepEqual(task.verification?.map((c) => c.command), ["echo one", "echo two"]);
  });
});

test("0613-0458 one list object and ordered structured checks work with a template alias", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"));
    await writeFile(join(directory, ".agentic/config.json"), "{}");
    const lists = { scope: ["docs"], allowed: ["a.md", "b.md"], forbidden: ["c.md", "d.md"],
      steps: ["Read, then edit", "Check"], acceptance: ["First", "Second"] };
    const checks = ["a", "b"].map((id) => ({ id, command: "echo " + id, type: "automated",
      required: true, environment: "local", profile: "deterministic" }));
    const r = await runCli(["task", "create", "--title", "Lists", "--template", "docs", "--context", "AGENTS.md",
      "--lists-json", JSON.stringify(lists), "--verification-json", JSON.stringify(checks)], directory);
    assert.equal(r.exitCode, 0, r.stderr);
    const task = parseTaskMarkdown(await readFile(join(directory, ".tasks/0001-lists.md"), "utf8"));
    assert.deepEqual(task.allowedFiles, lists.allowed);
    assert.deepEqual(task.forbiddenFiles, lists.forbidden);
    assert.deepEqual(task.steps, lists.steps);
    assert.deepEqual(task.acceptanceCriteria, lists.acceptance);
    assert.deepEqual(task.verification?.map((c) => c.id), ["a", "b"]);
  });
});

test("CLI task create writes a valid task file", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await runCli([
      "task", "create",
      "--title", "Smoke Test Task",
      "--mode", "mvp",
      "--lane", "implementation",
      "--scope", "cli,docs",
      "--risk", "low",
      "--context", "AGENTS.md,docs/task-system.md",
      "--allowed", ".tasks/0001-smoke-test-task.md",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Created: \.tasks\/0001-smoke-test-task\.md/);

    const content = await readFile(
      join(directory, ".tasks", "0001-smoke-test-task.md"),
      "utf8",
    );
    assert.match(content, /# Task 0001 - Smoke Test Task/);
    assert.match(content, /State: todo/);
    assert.match(content, /Owner: none/);
    assert.match(content, /Scope: cli,docs/);
    assert.match(content, /Risk: low/);
  });
});

test("CLI verification command limits prevent creation, execution and resume of unsafe checks", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"));
    await writeFile(join(directory, ".agentic/config.json"), "{}");
    const create = ["task", "create", "--title", "Boundary", "--type", "docs", "--mode", "mvp", "--scope", "docs", "--risk", "low",
      "--allowed", "README.md", "--context", "README.md"];
    const sideEffect = "echo ran >> ran.log";
    const check = (id: string, command: string) => ({
      id, command, type: "automated", required: true, environment: "local", profile: "deterministic",
    });
    const valid = (sideEffect + " #").padEnd(238, "x") + "🚀";
    const checks = [check("before", sideEffect), check("length", valid), check("after", sideEffect)];
    const file = join(directory, ".tasks/0001-boundary.md");
    for (const [flag, input, id, length] of [
      ["--verification", "x".repeat(293), "check-1", 293],
      ["--verification-json", JSON.stringify([check("unicode", valid + "x")]), "unicode", 241],
      ["--verification-json", JSON.stringify([check("cr", "true\rfalse")]), "cr", 10],
      ["--verification-json", JSON.stringify([check("lf", "true\nfalse")]), "lf", 10],
    ] as const) {
      const result = await runCli([...create, flag, input], directory);
      assert.equal(result.exitCode, 1, result.stdout);
      assert.match(result.stderr, new RegExp(`0001.*${id}.*${length} UTF-16.*single-line.*240.*script`));
      await assert.rejects(stat(file), { code: "ENOENT" });
    }
    const created = await runCli([...create, "--verification-json", JSON.stringify(checks)], directory);
    assert.equal(created.exitCode, 0, created.stderr);
    const source = await readFile(file, "utf8");
    assert.equal(parseTaskMarkdown(source).verification?.[1]?.command, valid);
    const structured = source.replace(valid, valid + "x");
    const legacy = source.replace(/## Verification\n[\s\S]*?## Documentation updates/,
      `## Verification commands\n\n- ${sideEffect}\n- ${valid}x\n- ${sideEffect}\n\n## Documentation updates`);
    for (const [text, id] of [[structured, "length"], [legacy, "check-2"]] as const) {
      await writeFile(file, text);
      const lint = await runCli(["lint", "--json"], directory);
      assert.equal(lint.exitCode, 1);
      const finding = JSON.parse(lint.stdout).findings.find((f: {code: string}) => f.code === "verification-command-invalid");
      assert.equal(finding.taskId, "0001");
      assert.match(finding.message, new RegExp(`${id}.*241 UTF-16`));
      for (const flags of [[], ["--resume"]]) {
        const verify = await runCli(["task", "verify", "0001", ...flags], directory);
        assert.equal(verify.exitCode, 1);
        assert.match(verify.stderr, new RegExp(`0001.*${id}.*241 UTF-16`));
        assert.doesNotMatch(verify.stderr, /echo ran/);
      }
      assert.equal(await readFile(file, "utf8"), text);
      for (const path of ["ran.log", ".agentic/evidence.jsonl", ".agentic/verification-runs.jsonl"]) {
        await assert.rejects(stat(join(directory, path)), { code: "ENOENT" });
      }
    }
  });
});

test("CLI task create writes structured verification from JSON", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");

    const verification = JSON.stringify([{
      id: "release-smoke",
      type: "manual",
      required: true,
      environment: "live",
      profile: "trusted",
      instruction: "Check the deployed release.",
      evidenceRef: "release URL",
      summary: "Confirm the exact candidate and readiness.",
    }]);
    const result = await runCli([
      "task", "create",
      "--title", "Structured Verification Task",
      "--mode", "mvp",
      "--lane", "release",
      "--scope", "release",
      "--risk", "medium",
      "--context", "AGENTS.md",
      "--allowed", "docs/release.md",
      "--verification-json", verification,
      "--assumptions", "Release metadata is complete",
      "--invariants", "Every release has one immutable identifier",
      "--required-evidence", "release URL",
      "--review-questions", "Can rollback happen halfway through deploy?",
      "--counterexample-searches", "Search partial deployment paths",
    ], directory);

    assert.equal(result.exitCode, 0);
    const content = await readFile(join(directory, ".tasks", "0001-structured-verification-task.md"), "utf8");
    assert.match(content, /## Verification/);
    assert.match(content, /"environment":"live"/);
    assert.match(content, /"instruction":"Check the deployed release\."/);
    assert.match(content, /"evidenceRef":"release URL"/);
    assert.match(content, /"summary":"Confirm the exact candidate and readiness\."/);
    assert.match(content, /## Correctness assumptions/);
    assert.match(content, /## Counterexample searches/);
    assert.doesNotMatch(content, /## Verification commands/);
  });
});


test("CLI task create adds the committed-dist contract only for packaged-source scope", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist", "README.md"],
      packageManager: "pnpm@10.28.1",
      scripts: { build: "tsc -p tsconfig.build.json" },
    }), "utf8");

    const sourceTask = await runCli([
      "task", "create",
      "--type", "feature",
      "--title", "Packaged Source Change",
      "--mode", "maintenance",
      "--lane", "quality",
      "--scope", "source",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "src/features/example.ts",
      "--verification", "pnpm test",
    ], directory);
    assert.equal(sourceTask.exitCode, 0, `${sourceTask.stdout}${sourceTask.stderr}`);
    const sourceContract = await readFile(join(directory, ".tasks", "0001-packaged-source-change.md"), "utf8");
    assert.match(sourceContract, /- dist\/\*\*/);
    function assertBuildCurrent(contract: string, build: string): void {
      const checks = parseTaskMarkdown(contract).verification?.filter((check) => check.id === "build-current");
      assert.equal(checks?.length, 1);
      assert.equal(checks?.[0]?.required, true);
      assert.equal(checks?.[0]?.command,
        `rm -rf dist && ${build} && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z "$dist_status"`);
    }
    assertBuildCurrent(sourceContract, "pnpm build");

    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist", "README.md"],
      packageManager: "npm@10.0.0",
      scripts: { build: "tsc -p tsconfig.build.json" },
    }), "utf8");
    const npmSourceTask = await runCli([
      "task", "create",
      "--type", "feature",
      "--title", "Npm Packaged Source Change",
      "--mode", "maintenance",
      "--lane", "quality",
      "--scope", "source",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "src/features/example.ts",
      "--verification", "npm test",
    ], directory);
    assert.equal(npmSourceTask.exitCode, 0, `${npmSourceTask.stdout}${npmSourceTask.stderr}`);
    const npmContract = await readFile(join(directory, ".tasks", "0002-npm-packaged-source-change.md"), "utf8");
    assertBuildCurrent(npmContract, "npm run build");

    const docsTask = await runCli([
      "task", "create",
      "--type", "docs",
      "--title", "Documentation Only",
      "--mode", "maintenance",
      "--lane", "docs",
      "--scope", "docs",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "docs/guide.md",
      "--verification", "pnpm test",
    ], directory);
    assert.equal(docsTask.exitCode, 0, `${docsTask.stdout}${docsTask.stderr}`);
    const docsContract = await readFile(join(directory, ".tasks", "0003-documentation-only.md"), "utf8");
    assert.doesNotMatch(docsContract, /dist\/\*\*/);
    assert.doesNotMatch(docsContract, /build-current/);

    const forbiddenSourceTask = await runCli([
      "task", "create",
      "--type", "feature",
      "--title", "Contradictory Source Task",
      "--mode", "maintenance",
      "--lane", "quality",
      "--scope", "source",
      "--context", "AGENTS.md",
      "--allowed", "src/features/example.ts",
      "--forbidden", "dist/core/tasks/**",
      "--verification", "pnpm test",
    ], directory);
    assert.equal(forbiddenSourceTask.exitCode, 1);
    assert.match(forbiddenSourceTask.stderr, /cannot forbid dist output/);
    await assert.rejects(readFile(join(directory, ".tasks", "0004-contradictory-source-task.md"), "utf8"));
  });
});

test("CLI task evidence lists records for one task", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "evidence.jsonl"),
      `${JSON.stringify({
        id: "evidence-a",
        taskId: "0001",
        runId: "run-a",
        agent: "codex-a",
        type: "automated-test",
        result: "pass",
        time: "2026-09-09T10:00:00Z",
        subject: {
          taskId: "0001",
          runId: "run-a",
          repository: "none",
          baselineId: "base-a",
          candidateId: "candidate-a",
          worktreeId: "worktree-a",
        },
        checkId: "unit-tests",
        profile: "deterministic",
        command: "pnpm test",
      })}\n`,
      "utf8",
    );

    const result = await runCli(["task", "evidence", "0001"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Task: 0001/);
    assert.match(result.stdout, /Evidence: 1/);
    assert.match(result.stdout, /pass automated-test agent=codex-a check=unit-tests profile=deterministic/);
  });
});

test("CLI task timeline reads existing journals without execution, settlement or exposing private text", async () => {
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    const cli = (...args: string[]) => runCli(args, directory);
    const task = ".tasks/0001-example.md";
    const create = await cli("task", "create", "--title", "Example", "--mode", "mvp", "--lane", "tests",
      "--scope", "docs", "--risk", "low", "--allowed", "README.md", "--context", "README.md", "--verification", "echo PRIVATE_COMMAND");
    assert.equal(create.exitCode, 0, create.stderr);
    const wideTask = ".tasks/10000-example.md";
    const markdown = await readFile(join(directory, task), "utf8");
    await writeFile(join(directory, wideTask), markdown.replace("# Task 0001 -", "# Task 10000 -"));
    await execFileAsync("git", ["add", "--", task, wideTask], { cwd: directory });
    await execFileAsync("git", ["commit", "-qm", "task"], { cwd: directory });
    const wide = await cli("task", "timeline", "10000", "--json");
    assert.equal(wide.exitCode, 0, wide.stderr);
    assert.equal(JSON.parse(wide.stdout).taskId, "10000");
    const missing = await cli("task", "timeline", "0001", "--json");
    assert.equal(missing.exitCode, 0, missing.stderr);
    assert.equal(JSON.parse(missing.stdout).verification.observedWallMs, null);
    const owner = "private-owner";
    for (const args of [["agent", "register", "--id", owner, "--platform", "codex", "--model", "test"],
      ["claim", "0001", "--owner", owner], ["task", "verify", "0001", "--owner", owner]]) {
      const result = await cli(...args);
      assert.equal(result.exitCode, 0, result.stdout + result.stderr);
    }
    const journal = ".agentic/verification-runs.jsonl";
    const snapshot = () => Promise.all([task, journal, ".agentic/evidence.jsonl", ".agentic/task-baselines.jsonl"]
      .map(path => readFile(join(directory, path), "utf8")));
    const before = await snapshot();
    const result = await cli("task", "timeline", "0001", "--json");
    assert.equal(result.exitCode, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.protocol, "apk-task-timeline-v1");
    assert.equal(report.verification.attempts, 1);
    assert.equal(report.verification.outcomes.pass, 1);
    assert.equal(typeof report.verification.observedWallMs, "number");
    const text = await cli("task", "timeline", "0001");
    assert.equal(text.exitCode, 0, text.stderr);
    assert.match(text.stdout, /automated-test/);
    assert.doesNotMatch(text.stdout + result.stdout, /PRIVATE_COMMAND|private-owner|\.agentic|README.md/);
    for (const flags of [["--json", "--json"], ["--apply"], ["0002"]]) {
      assert.equal((await cli("task", "timeline", "0001", ...flags)).exitCode, 1);
    }
    assert.deepEqual(await snapshot(), before);
    const duplicate = before[1] + before[1].split("\n")[0] + "\n";
    await writeFile(join(directory, journal), duplicate);
    const ambiguous = await cli("task", "timeline", "0001");
    assert.equal(ambiguous.exitCode, 1);
    assert.match(ambiguous.stderr, /Task timeline unavailable/);
    assert.doesNotMatch(ambiguous.stdout + ambiguous.stderr, /private-owner|passed/);
    assert.equal(await readFile(join(directory, journal), "utf8"), duplicate);
    await writeFile(join(directory, journal), "PRIVATE_BROKEN_INPUT\n");
    const broken = await cli("task", "timeline", "0001", "--json");
    assert.equal(broken.exitCode, 1);
    assert.doesNotMatch(broken.stdout + broken.stderr, /PRIVATE_BROKEN_INPUT/);
    assert.equal(await readFile(join(directory, journal), "utf8"), "PRIVATE_BROKEN_INPUT\n");
  });
});

test("CLI guarded verification compares the exact plan before starting a run", async () => {
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const task = ".tasks/0001-guard-plan.md";
    const create = await runCli(["task", "create", "--title", "Guard plan", "--mode", "mvp", "--lane", "tests",
      "--scope", "docs", "--risk", "low", "--allowed", "README.md", "--context", "README.md", "--verification", "echo unit"], directory);
    assert.equal(create.exitCode, 0, create.stderr);
    await git("add", "--", task);
    await git("commit", "-qm", "task");
    for (const args of [["agent", "register", "--id", "owner", "--platform", "codex", "--model", "test"],
      ["claim", "0001", "--owner", "owner"]]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr);
    }
    const base = ["task", "verify", "0001", "--owner", "owner", "--resume"];
    const plan = async () => {
      const json = await runCli([...base, "--plan", "--json"], directory);
      assert.equal(json.exitCode, 0, json.stderr);
      assert.doesNotMatch(json.stdout + json.stderr, /PRIVATE_SETTING|echo unit/);
      return JSON.parse(json.stdout);
    };
    const first = await plan();
    assert.match(first.planId, /^plan:[0-9a-f]{64}$/);
    for (const extra of [["--check-files-only"], ["--record"], ["--plan"], ["--expect-plan", first.planId]]) {
      const failure = await runCli([...base, "--expect-plan", first.planId, ...extra], directory);
      assert.equal(failure.exitCode, 1);
      assert.match(failure.stderr, /Cannot combine|Duplicate option/);
    }
    await git("config", "fixture.setting", "PRIVATE_SETTING");
    const rejected = await runCli([...base, "--expect-plan", first.planId], directory);
    assert.equal(rejected.exitCode, 1);
    assert.match(rejected.stderr, /plan changed/);
    assert.doesNotMatch(rejected.stderr, /PRIVATE_SETTING|echo unit/);
    await assert.rejects(stat(join(directory, ".agentic/verification-runs.jsonl")), { code: "ENOENT" });
    const current = await plan();
    const verified = await runCli([...base, "--expect-plan", current.planId], directory);
    assert.equal(verified.exitCode, 0, verified.stderr + verified.stdout);
    assert.equal((await plan()).summary.reusable, 1);
  });
});

test("0613-0461 the exact output choice binds guarded verification and safe resume runs no command", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const ok = async (...args: string[]) => {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
      return result.stdout;
    };
    await ok("init", ".");
    await ok("task", "create", "--title", "Logged", "--mode", "mvp", "--lane", "verification", "--scope", "docs",
      "--risk", "low", "--allowed", "README.md", "--context", "README.md", "--verification", "echo ran >> .git/launch && echo result");
    await git("add", "--", ".gitignore", ".tasks/0002-logged.md");
    await git("commit", "-qm", "task");
    await ok("agent", "register", "--id", "owner", "--platform", "codex", "--model", "test");
    await ok("claim", "0002", "--owner", "owner");
    await writeFile(join(directory, "README.md"), "one file\n");
    await git("add", "--", "README.md", ".tasks/0002-logged.md");
    await git("commit", "-qm", "candidate");
    const before = (await git("status", "--porcelain")).stdout;
    const base = ["task", "verify", "0002", "--owner", "owner"];
    const log = ".agentic/verify/private-result.log";
    const logged = [...base, "--output-log", log];
    const preview = await ok(...logged, "--plan", "--json");
    assert.doesNotMatch(preview, /private-result|echo ran/);
    const plan = JSON.parse(preview);
    assert.equal(plan.summary.run, 1);
    for (const extra of [[], ["--output-log", log + ".other"]]) {
      const stale = await runCli([...base, ...extra, "--expect-plan", plan.planId], directory);
      assert.equal(stale.exitCode, 1);
      assert.match(stale.stderr, /plan changed/);
    }
    for (const path of [log, ".git/launch", ".agentic/verification-runs.jsonl"]) {
      await assert.rejects(stat(join(directory, path)), { code: "ENOENT" });
    }
    await ok(...logged, "--expect-plan", plan.planId);
    assert.match(await readFile(join(directory, log), "utf8"), /result/);
    const resume = JSON.parse(await ok(...logged, "--resume", "--plan", "--json"));
    assert.equal(resume.summary.reusable, 1);
    await ok(...logged, "--resume", "--expect-plan", resume.planId);
    assert.equal(await readFile(join(directory, ".git/launch"), "utf8"), "ran\n");
    assert.equal((await git("status", "--porcelain")).stdout, before);
    assert.equal(JSON.parse(await ok("task", "gate", "0002", "--json")).passed, true);
  });
});

test("CLI verification plan never starts checks or records evidence, even with conflicting flags", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const create = await runCli(["task", "create", "--title", "Read only plan", "--mode", "mvp", "--lane", "verification", "--scope", "docs",
      "--risk", "low", "--allowed", "README.md", "--context", "README.md", "--verification", "echo ran > effect.log"], directory);
    assert.equal(create.exitCode, 0, create.stderr);
    const file = ".tasks/0001-read-only-plan.md";
    await execFileAsync("git", ["add", "--", file], { cwd: directory });
    await execFileAsync("git", ["commit", "-qm", "task"], { cwd: directory });
    for (const args of [["agent", "register", "--id", "owner", "--platform", "codex", "--model", "test"],
      ["claim", "0001", "--owner", "owner"]]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr);
    }
    const before = await readFile(join(directory, file), "utf8");
    const args = ["task", "verify", "0001", "--owner", "owner", "--plan"];
    const json = await runCli([...args, "--resume", "--json"], directory);
    assert.equal(json.exitCode, 0, json.stderr);
    const plan = JSON.parse(json.stdout);
    assert.equal(plan.protocol, "apk-verification-plan-v1");
    assert.equal(plan.checks[0].action, "run");
    assert.doesNotMatch(json.stdout, /effect.log/);
    const text = await runCli(args, directory);
    assert.equal(text.exitCode, 0, text.stderr);
    assert.match(text.stdout, /No checks started/);
    for (const extra of [["--record"], ["--check-files-only"], ["--output-log", "anything"], ["--owner", "other"]]) {
      const failed = await runCli([...args, ...extra], directory);
      assert.equal(failed.exitCode, 1);
      assert.match(failed.stderr, /Cannot combine|Duplicate option|Unsafe --output-log/);
    }
    assert.equal(await readFile(join(directory, file), "utf8"), before);
    for (const path of ["effect.log", ".agentic/evidence.jsonl", ".agentic/verification-runs.jsonl"]) {
      await assert.rejects(stat(join(directory, path)), { code: "ENOENT" });
    }
    const journal = join(directory, ".agentic/verification-runs.jsonl");
    const invalid = "REVIEW_PRIVATE_DATA\n";
    await writeFile(journal, invalid);
    for (const extra of [[], ["--resume", "--json"]]) {
      const failed = await runCli([...args, ...extra], directory);
      assert.equal(failed.exitCode, 1);
      assert.match(failed.stderr, /Cannot plan verification/);
      assert.doesNotMatch(failed.stdout + failed.stderr, /REVIEW_PRIVATE_DATA|effect.log/);
    }
    assert.equal(await readFile(journal, "utf8"), invalid);
    await assert.rejects(stat(join(directory, "effect.log")), { code: "ENOENT" });
  });
});

test("CLI task verify --record stores operator manual evidence and unblocks the gate", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    const verification = JSON.stringify([
      {
        id: "unit",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: 'node -e "process.exit(0)"',
      },
      {
        id: "live-smoke",
        type: "manual",
        required: true,
        environment: "live",
        profile: "trusted",
        instruction: "Check the hosted run.",
        evidence: "CI run URL/status/SHA",
      },
    ]);
    const created = await runCli([
      "task", "create",
      "--title", "Record Manual Evidence Smoke",
      "--mode", "mvp",
      "--lane", "verification",
      "--scope", "cli",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", ".tasks/0001-record-manual-evidence-smoke.md",
      "--verification-json", verification,
    ], directory);
    assert.equal(created.exitCode, 0, created.stderr);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);
    await runCli(["claim", "0001", "--owner", "codex-a"], directory);

    const automatedOnly = await runCli(["task", "verify", "0001", "--owner", "codex-a"], directory);
    assert.equal(automatedOnly.exitCode, 1);
    assert.match(automatedOnly.stdout, /unavailable live-smoke/);

    const rejected = await runCli([
      "task", "verify", "0001", "--record", "--owner", "codex-a",
      "--check", "unit", "--result", "pass", "--evidence", "reference",
    ], directory);
    assert.equal(rejected.exitCode, 1);
    assert.match(rejected.stderr, /automated/);

    const recorded = await runCli([
      "task", "verify", "0001", "--record", "--owner", "codex-a",
      "--check", "live-smoke", "--result", "pass",
      "--evidence", "https://ci.example.test/runs/7 status=success",
    ], directory);
    assert.equal(recorded.exitCode, 0, recorded.stderr);
    assert.match(recorded.stdout, /Result: pass/);

    const gate = await runCli(["task", "gate", "0001"], directory);
    assert.equal(gate.exitCode, 0, gate.stdout);
    assert.match(gate.stdout, /Gate: pass/);
  });
});

test("CLI manual artifact recording keeps artifact and observer evidence references distinct", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    const verification = JSON.stringify([
      {
        id: "unit",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: 'node -e "process.exit(0)"',
        artifact: "reports/unit-result.xml",
      },
      {
        id: "manual-artifact",
        type: "manual",
        required: true,
        environment: "local",
        profile: "trusted",
        instruction: "Inspect the generated manual verification artifact.",
        artifact: "reports/manual-result.json",
      },
    ]);
    const created = await runCli([
      "task", "create",
      "--type", "bugfix",
      "--title", "Manual Artifact Evidence",
      "--mode", "product",
      "--lane", "verification",
      "--scope", "verification",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", ".tasks/0001-manual-artifact-evidence.md",
      "--verification-json", verification,
    ], directory);
    assert.equal(created.exitCode, 0, created.stderr);
    const policy = await runCli(["task", "policy", "0001"], directory);
    assert.equal(policy.exitCode, 0, policy.stderr);
    assert.match(policy.stdout, /Declared evidence: artifact,manual/);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);
    await runCli(["claim", "0001", "--owner", "codex-a"], directory);

    const help = await runCli(["task", "verify", "--help"], directory);
    assert.match(help.stdout, /declared artifact reference/);
    const unavailable = await runCli(["task", "verify", "0001", "--owner", "codex-a"], directory);
    assert.equal(unavailable.exitCode, 1);
    assert.match(unavailable.stdout, /unavailable manual-artifact/);
    assert.match(unavailable.stdout, /pass unit \(required\) artifact=reports\/unit-result\.xml/);
    assert.match(unavailable.stdout, /artifact=reports\/manual-result\.json/);

    const missingReference = await runCli([
      "task", "verify", "0001", "--record", "--owner", "codex-a",
      "--check", "manual-artifact", "--result", "pass", "--evidence", "",
    ], directory);
    assert.equal(missingReference.exitCode, 1);
    assert.match(missingReference.stderr, /non-empty externally-observed evidence reference/);

    const overlongReference = await runCli([
      "task", "verify", "0001", "--record", "--owner", "codex-a",
      "--check", "manual-artifact", "--result", "pass", "--evidence", "x".repeat(241),
    ], directory);
    assert.equal(overlongReference.exitCode, 1);
    assert.match(overlongReference.stderr, /short locator\/reference.*--summary.*Notes/);

    const multilineReference = await runCli([
      "task", "verify", "0001", "--record", "--owner", "codex-a",
      "--check", "manual-artifact", "--result", "pass", "--evidence", "reference\nstatus",
    ], directory);
    assert.equal(multilineReference.exitCode, 1);
    assert.match(multilineReference.stderr, /single-line short locator\/reference.*--summary.*Notes/);

    const overlongSummary = await runCli([
      "task", "verify", "0001", "--record", "--owner", "codex-a",
      "--check", "manual-artifact", "--result", "pass",
      "--evidence", "reference", "--summary", "x".repeat(1001),
    ], directory);
    assert.equal(overlongSummary.exitCode, 1);
    assert.match(overlongSummary.stderr, /--summary must be at most 1000 characters.*Notes/);

    const recorded = await runCli([
      "task", "verify", "0001", "--record", "--owner", "codex-a",
      "--check", "manual-artifact", "--result", "pass",
      "--evidence", "https://observer.example/runs/manual-1",
    ], directory);
    assert.equal(recorded.exitCode, 0, recorded.stderr);
    assert.match(recorded.stdout, /Artifact reference: reports\/manual-result\.json/);
    assert.match(recorded.stdout, /Evidence reference: https:\/\/observer\.example\/runs\/manual-1/);

    const evidence = await runCli(["task", "evidence", "0001"], directory);
    assert.equal(evidence.exitCode, 0, evidence.stderr);
    assert.match(evidence.stdout, /Artifact reference: reports\/unit-result\.xml/);
    assert.match(evidence.stdout, /Artifact reference: reports\/manual-result\.json/);
    assert.match(evidence.stdout, /Evidence reference: https:\/\/observer\.example\/runs\/manual-1/);
    const gate = await runCli(["task", "gate", "0001"], directory);
    assert.equal(gate.exitCode, 0, gate.stdout);
    assert.match(gate.stdout, /unit: pass \(current\) artifact=reports\/unit-result\.xml/);
    assert.match(gate.stdout, /artifact=reports\/manual-result\.json/);
  });
});

test("0532 CLI recovery is restricted to an explicit owner, file-only mode and one run", async () => {
  await withTempDirectory(async directory => {
    const verify = ["task", "verify", "0007"];
    const recovery = ["--recover-reboot", "verify-123-abcdef"];
    const owner = ["--owner", "agent-a"];
    const files = "--check-files-only";
    for (const args of [
      [...recovery, ...owner], [...recovery, files], [...recovery, ...owner, files, "--resume"],
      [...recovery, ...owner, files, "--plan"], [...recovery, ...owner, files, "--record"],
      [...recovery, ...owner, files, ...recovery], [...owner, files, "--recover-reboot", "bad"],
    ]) {
      const result = await runCli([...verify, ...args], directory);
      assert.equal(result.exitCode, 1);
      assert.match(result.stderr, /recover-reboot|Cannot combine/);
    }
    assert.match((await runCli([...verify, "--help"], directory)).stdout, /--recover-reboot/);
    await assert.rejects(readFile(join(directory, ".agentic/verification-runs.jsonl")), /ENOENT/);
  });
});

test("CLI task verify rejects record-only flags without --record", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(
      join(directory, ".tasks", "0001-task.md"),
      buildTaskMarkdown("0001", "Task", "todo"),
      "utf8",
    );
    const result = await runCli([
      "task", "verify", "0001", "--check", "unit", "--result", "pass",
    ], directory);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr, /Unknown option: --check/);
  });
});






test("CLI records externally observed benchmark evidence through the declared check", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    const created = await runCli([
      "task", "create",
      "--type", "benchmark",
      "--title", "CLI Benchmark Evidence",
      "--scope", "benchmark",
      "--allowed", ".tasks/0001-cli-benchmark-evidence.md",
      "--verification-json", JSON.stringify([{
        id: "benchmark-run",
        type: "automated",
        required: true,
        environment: "local",
        profile: "report",
        command: "pnpm benchmark",
        evidenceType: "benchmark",
      }]),
    ], directory);
    assert.equal(created.exitCode, 0, created.stderr);
    const policy = await runCli(["task", "policy", "0001"], directory);
    assert.equal(policy.exitCode, 0, policy.stderr);
    assert.match(policy.stdout, /Declared evidence: benchmark/);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await runCli(["agent", "register", "--id", "codex-a", "--platform", "codex", "--model", "gpt"], directory);
    await runCli(["claim", "0001", "--owner", "codex-a"], directory);

    const recorded = await runCli([
      "task", "verify", "0001", "--record", "--owner", "codex-a",
      "--check", "benchmark-run", "--result", "pass",
      "--evidence", "https://benchmark.example/runs/42 status=success",
    ], directory);
    assert.equal(recorded.exitCode, 0, recorded.stderr);
    assert.match(recorded.stdout, /Type: benchmark/);
    assert.match(recorded.stdout, /Gate-eligible: yes/);

    const evidence = await runCli(["task", "evidence", "0001"], directory);
    assert.equal(evidence.exitCode, 0, evidence.stderr);
    assert.match(evidence.stdout, /pass benchmark agent=codex-a check=benchmark-run/);
  });
});




test("CLI agent register rejects flag values that are missing", async () => {
  await withTempDirectory(async (directory) => {
    const result = await runCli([
      "agent", "register",
      "--id", "--platform", "codex",
      "--model", "gpt",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/--id requires a value/) || result.stderr.match(/--id requires a value/),
      "Expected missing value error",
    );
  });
});

test("CLI analytics summary rejects missing month value", async () => {
  const result = await runCli(["analytics", "summary", "--month", "--write"]);

  assert.equal(result.exitCode, 1);
  assert.ok(
    result.stdout.match(/--month requires a value/) || result.stderr.match(/--month requires a value/),
    "Expected missing value error",
  );
});






test("CLI task archive moves a done task to archive", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );

    const result = await runCli(["task", "archive", "0001"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Archived: 0001 -> .tasks\/archive\/0001-done-task\.md/);
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "archive", "0001-done-task.md")),
    );
    assert.rejects(
      () => readFile(join(directory, ".tasks", "0001-done-task.md")),
      /ENOENT/,
    );
  });
});


test("CLI task archive supports canceled tasks and preview mode", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-canceled-task.md"),
      buildTaskMarkdown("0001", "Canceled Task", "canceled"),
      "utf8",
    );

    const preview = await runCli(["task", "archive", "0001", "--preview"], directory);
    assert.equal(preview.exitCode, 0);
    assert.match(preview.stdout, /Archive preview \(no files moved\)/);
    assert.match(preview.stdout, /0001 \[canceled\].*\.tasks\/archive\/0001-canceled-task\.md/);
    assert.doesNotReject(() => readFile(join(tasksDir, "0001-canceled-task.md")));

    const applied = await runCli(["task", "archive", "0001", "--apply"], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);
    assert.match(applied.stdout, /Archived: 0001/);
  });
});

test("CLI task archive --all moves all done tasks", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-done-one.md"),
      buildTaskMarkdown("0001", "Done One", "done", "archive"),
      "utf8",
    );
    await writeFile(
      join(tasksDir, "0002-done-two.md"),
      buildTaskMarkdown("0002", "Done Two", "done", "archive"),
      "utf8",
    );
    await writeFile(
      join(tasksDir, "0003-todo-task.md"),
      buildTaskMarkdown("0003", "Todo Task", "todo"),
      "utf8",
    );

    const result = await runCli(["task", "archive", "--all"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Archived: 0001/);
    assert.match(result.stdout, /Archived: 0002/);
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "0003-todo-task.md")),
    );
  });
});

test("CLI task archive --help shows usage", async () => {
  const result = await runCli(["task", "archive", "--help"]);

  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /apk task archive \[<task-id>\]/);
  assert.match(result.stdout, /archive/);
});



// Regression tests for task 0046 review findings







test("CLI task deps works for archived task without stack trace", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(join(tasksDir, "archive"), { recursive: true });
    await writeFile(
      join(tasksDir, "archive", "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );

    const result = await runCli(["task", "deps", "0001"], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Task: 0001/, "Should show archived task deps");
    assert.doesNotMatch(result.stderr, /Error:/, "Should not have stack trace in stderr");
    assert.doesNotMatch(result.stdout, /at\s+\S+:\d+:\d+/, "Should not have stack trace in stdout");
  });
});


const CANONICAL_CLI_DOCS = ["docs/task-system.md", "docs/cli-commands.md", "README.md"] as const;

interface RoleExample {
  command: "execution" | "work";
  roles: string[];
}

function roleExamples(line: string): RoleExample | undefined {
  const isExecution = /(?:apkit|apk) execution explain\b/.test(line);
  const isWork = /(?:apkit|apk) work\b/.test(line);
  if (!isExecution && !isWork) return undefined;
  const match = /--role\s+<?([A-Za-z|-]+)>?/.exec(line);
  if (!match) return undefined;
  const roles = match[1]
    .split("|")
    .map((role) => role.replace(/[<>`]/g, "").trim())
    .filter((role) => role.length > 0);
  if (roles.length === 1 && roles[0] === "role") return undefined;
  return { command: isExecution ? "execution" : "work", roles };
}

test("canonical CLI examples stay aligned with review and role parser contracts", async () => {
  let reviewExamples = 0;
  let reviewRunMentions = 0;
  let executionExamples = 0;
  let workExamples = 0;

  for (const relativePath of CANONICAL_CLI_DOCS) {
    const text = await readFile(join(process.cwd(), relativePath), "utf8");

    for (const line of text.split("\n")) {
      if (/apk review\b/.test(line) && /--result\b/.test(line)) {
        reviewExamples += 1;
        assert.match(line, /--review-run\b/, `${relativePath}: review-recording example must include --review-run: ${line}`);
      }
      if (/apk review\b/.test(line) && /reviewRunId/.test(line)) {
        reviewRunMentions += 1;
      }

      const example = roleExamples(line);
      if (!example) continue;
      if (example.command === "execution") {
        executionExamples += 1;
        for (const role of example.roles) {
          assert.ok(
            (EXECUTION_ROLES as readonly string[]).includes(role),
            `${relativePath}: invalid execution explain role ${role}`,
          );
        }
      } else {
        workExamples += 1;
        for (const role of example.roles) {
          assert.ok(
            (WORKER_ROLES as readonly string[]).includes(role),
            `${relativePath}: invalid CLI work role ${role}`,
          );
        }
      }
    }
  }

  assert.ok(reviewExamples > 0, "expected at least one canonical review-recording example");
  assert.ok(reviewRunMentions > 0, "expected canonical docs to explain the reviewRunId");
  assert.ok(executionExamples > 0, "expected canonical execution explain role examples");
  assert.ok(workExamples > 0, "expected canonical CLI work role examples");
  assert.ok(!(EXECUTION_ROLES as readonly string[]).includes("implement"));
  assert.ok(!(WORKER_ROLES as readonly string[]).includes("implementation"));
});

test("CLI export renders a persisted caveman preference config-aware", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), `${JSON.stringify({
      schemaVersion: 2,
      projectName: "style-cli",
      defaultMode: "mvp",
      documentationProfile: "minimal",
      agentStyle: "caveman",
      taskDirectory: ".tasks",
      docsDirectory: "docs",
    }, null, 2)}\n`, "utf8");

    const result = await runCli(["export", "agents", "--force"], directory);
    assert.equal(result.exitCode, 0);

    const agents = await readFile(join(directory, "AGENTS.md"), "utf8");
    assert.match(agents, /persisted repository preference \(agentStyle: caveman\)/);
    assert.doesNotMatch(agents, /Communicate in concise, readable sentences/);
  });
});

test("CLI language inspect, set, and reset use developer-local storage", async () => {
  await withTempDirectory(async (directory) => {
    const env = { ...process.env, APK_LOCAL_CONFIG_HOME: join(directory, "local-config") };

    const initial = await runCli(["language"], directory, env);
    assert.equal(initial.exitCode, 0, initial.stderr);
    assert.match(initial.stdout, /Communication language: en/);
    assert.match(initial.stdout, /Source: default \(English fallback\)/);

    const set = await runCli(["language", "set", "ru"], directory, env);
    assert.equal(set.exitCode, 0, set.stderr);
    assert.match(set.stdout, /Communication language set: ru/);

    const shown = await runCli(["language"], directory, env);
    assert.match(shown.stdout, /Communication language: ru/);
    assert.match(shown.stdout, /Source: local preference/);

    const overridden = await runCli(["language"], directory, {
      ...env,
      APK_COMMUNICATION_LANGUAGE: "uk",
    });
    assert.match(overridden.stdout, /Communication language: uk/);
    assert.match(overridden.stdout, /Source: explicit session override/);

    const persistedAfterOverride = await runCli(["language"], directory, env);
    assert.match(persistedAfterOverride.stdout, /Communication language: ru/);

    const invalid = await runCli(["language", "set", "not a tag"], directory, env);
    assert.equal(invalid.exitCode, 1);

    const reset = await runCli(["language", "reset"], directory, env);
    assert.equal(reset.exitCode, 0, reset.stderr);
    assert.match(reset.stdout, /reset to the English default/);

    const final = await runCli(["language"], directory, env);
    assert.match(final.stdout, /Communication language: en/);
  });
});

test("CLI language never dirties a clean project checkout or project config", async () => {
  await withTempDirectory(async (localDirectory) => {
    await withTempDirectory(async (directory) => {
      await execFileAsync("git", ["init", "-q"], { cwd: directory });
      const agenticDir = join(directory, ".agentic");
      await mkdir(agenticDir, { recursive: true });
      const configPath = join(agenticDir, "config.json");
      const config = `${JSON.stringify({
        schemaVersion: 2,
        projectName: "Downstream",
        defaultMode: "mvp",
        documentationProfile: "minimal",
        agentStyle: "normal",
        taskDirectory: ".tasks",
        docsDirectory: "docs",
      }, null, 2)}\n`;
      await writeFile(configPath, config, "utf8");
      await execFileAsync("git", ["add", "."], { cwd: directory });
      await execFileAsync(
        "git",
        ["-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "-qm", "init"],
        { cwd: directory },
      );

      const env = { ...process.env, APK_LOCAL_CONFIG_HOME: join(localDirectory, "config") };
      const set = await runCli(["language", "set", "ru"], directory, env);
      assert.equal(set.exitCode, 0, set.stderr);

      const status = await execFileAsync("git", ["status", "--porcelain"], { cwd: directory });
      assert.equal(status.stdout.trim(), "");
      assert.equal(await readFile(configPath, "utf8"), config);
    });
  });
});

test("CLI prompt carries the resolved developer-local communication language", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), `${JSON.stringify({
      schemaVersion: 2,
      projectName: "Language Prompt",
      defaultMode: "mvp",
      documentationProfile: "minimal",
      agentStyle: "normal",
      taskDirectory: ".tasks",
      docsDirectory: "docs",
    }, null, 2)}\n`, "utf8");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-task.md"), buildTaskMarkdown("0001", "Task", "todo"), "utf8");
    await writeFile(join(directory, "AGENTS.md"), "# Agents\n", "utf8");
    await mkdir(join(directory, "docs"), { recursive: true });
    await writeFile(join(directory, "docs", "project.md"), "# Project\n", "utf8");
    await writeFile(join(directory, "docs", "scope.md"), "# Scope\n", "utf8");
    await writeFile(join(directory, "docs", "architecture.md"), "# Architecture\n", "utf8");

    const env = { ...process.env, APK_LOCAL_CONFIG_HOME: join(directory, "local-config") };
    await runCli(["language", "set", "ru"], directory, env);

    const prompt = await runCli(["prompt", "codex", "--task", "0001", "--level", "1"], directory, env);
    assert.equal(prompt.exitCode, 0, `${prompt.stdout}${prompt.stderr}`);
    assert.match(prompt.stdout, /Human communication language:/);
    assert.match(prompt.stdout, /in "ru"/);

    const override = await runCli(
      ["prompt", "codex", "--task", "0001", "--level", "1", "--language", "uk"],
      directory,
      env,
    );
    assert.equal(override.exitCode, 0, `${override.stdout}${override.stderr}`);
    assert.match(override.stdout, /in "uk"/);
  });
});


test("CLI version matches its own package from source and packaged entrypoints outside Git", async () => {
  const manifest = JSON.parse(await readFile(join(process.cwd(), "package.json"), "utf8")) as { name: string; version: string };
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "package.json"), JSON.stringify({ name: "downstream-host", version: "999.0.0" }));
    await mkdir(join(directory, ".agentic"));
    await writeFile(join(directory, ".agentic/config.json"), "malformed project config must not be read");
    await mkdir(join(directory, ".tasks"));
    await writeFile(join(directory, ".tasks/invalid.md"), "invalid task must not be read");
    const beforeFiles = await readdir(directory, { recursive: true });
    for (const source of [false, true]) {
      const result = await runCli(["--version"], directory, process.env, source);
      assert.equal(result.exitCode, 0, result.stderr);
      assert.equal(result.stdout, `${manifest.name} ${manifest.version}\n`);
      assert.equal(result.stderr, "");
    }
    assert.deepEqual(await readdir(directory, { recursive: true }), beforeFiles);
    for (const args of [["--version", "extra"], ["--version", "--help"]]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 1);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /standalone/);
    }
    assert.equal((await runCli(["--help", "--version"], directory)).exitCode, 0, "existing help precedence remains unchanged");
  });
});

test("all version aliases work through a relocated minimal package without diagnostic modules", async () => {
  await withTempDirectory(async (directory) => {
    const root = join(directory, "node_modules/agentic-project-kit");
    const cli = join(root, "dist/cli");
    await mkdir(cli, { recursive: true });
    // Deliberately omit command registry and every core module: --version must
    // finish before loading project diagnostics or performance machinery.
    await cp(freshCliPath, join(cli, "index.js"));
    await cp(join(dirname(freshCliPath), "version.js"), join(cli, "version.js"));
    await chmod(join(cli, "index.js"), 0o755);
    const manifest = { name: "agentic-project-kit", type: "module", version: "7.8.9-rc.2+fixture" };
    await writeFile(join(root, "package.json"), JSON.stringify(manifest));
    await writeFile(join(directory, "package.json"), JSON.stringify({ name: "host", type: "module", version: "999.0.0" }));
    const bin = join(directory, "node_modules/.bin");
    await mkdir(bin);
    for (const alias of ["apk", "apkit", "agentic-project-kit"]) {
      const executable = join(bin, alias);
      await symlink(join(cli, "index.js"), executable);
      const result = await execFileAsync(process.execPath, [executable, "--version"], { cwd: directory });
      assert.equal(result.stdout, `agentic-project-kit ${manifest.version}\n`);
      assert.equal(result.stderr, "");
    }
    // The next call sees fresh metadata instead of a global cached value.
    await writeFile(join(root, "package.json"), JSON.stringify({ ...manifest, version: "7.8.10" }));
    assert.equal((await execFileAsync(process.execPath, [join(bin, "apk"), "--version"], { cwd: directory })).stdout, "agentic-project-kit 7.8.10\n");
    await rm(join(root, "package.json"));
    await assert.rejects(execFileAsync(process.execPath, [join(bin, "apk"), "--version"], { cwd: directory }), (error: unknown) => {
      assert.ok(error && typeof error === "object" && "stderr" in error);
      assert.match(String(error.stderr), /manifest is missing within the CLI package boundary/);
      return true;
    });
  });
});

test("version manifest lookup is bounded and rejects invalid metadata without a host fallback", async () => {
  await withTempDirectory(async (directory) => {
    const root = join(directory, "installed-package");
    const cli = join(root, "dist/cli");
    await mkdir(cli, { recursive: true });
    const moduleUrl = pathToFileURL(join(cli, "version.js")).href;
    const manifestPath = join(root, "package.json");
    // Even an ancestor claiming APK identity lies outside the package boundary.
    await writeFile(join(directory, "package.json"), JSON.stringify({ name: "agentic-project-kit", version: "999.0.0" }));
    await assert.rejects(readCliVersion(moduleUrl), /missing within the CLI package boundary/);
    for (const content of ["{invalid", "null", "[]", '{}', JSON.stringify({ name: "host", version: "1.2.3" })]) {
      await writeFile(manifestPath, content);
      await assert.rejects(readCliVersion(moduleUrl), /manifest/);
    }
    for (const version of [undefined, null, 123, "", "1.2", "01.2.3", "1.2.3-01", "1.2.3-", "1.2.3+", "1.2.3\n", "x".repeat(129)]) {
      await writeFile(manifestPath, JSON.stringify({ name: "agentic-project-kit", version }));
      await assert.rejects(readCliVersion(moduleUrl), /valid SemVer/);
    }
    for (const version of ["0.0.0", "1.2.3-alpha.1", "1.2.3+001", "1.2.3-0a+metadata"]) {
      await writeFile(manifestPath, JSON.stringify({ name: "agentic-project-kit", version }));
      assert.equal(await readCliVersion(moduleUrl), `agentic-project-kit ${version}`);
    }
    await writeFile(manifestPath, "x".repeat(64 * 1024 + 1));
    await assert.rejects(readCliVersion(moduleUrl), /64 KiB/);
    await writeFile(manifestPath, Buffer.from([0xff]));
    await assert.rejects(readCliVersion(moduleUrl), /encoded data|encoding/i);
    await rm(manifestPath);
    await mkdir(manifestPath);
    await assert.rejects(readCliVersion(moduleUrl), /regular file/);
    await rm(manifestPath, { recursive: true });
    if (process.getuid?.() !== 0) {
      await writeFile(manifestPath, "{}", { mode: 0o000 });
      try { await assert.rejects(readCliVersion(moduleUrl), /unreadable/); }
      finally { await chmod(manifestPath, 0o600); }
    }
  });
});

test("CLI sync and export refuse symlinked outputs and leave outside markers unchanged", async () => {
  await withTempDirectory(async (directory) => {
    const syncRepo = join(directory, "sync-repo");
    const syncOutside = join(directory, "sync-outside.md");
    await mkdir(syncRepo, { recursive: true });
    await writeFile(syncOutside, "OUTSIDE-ORIGINAL\n", "utf8");
    await symlink("../sync-outside.md", join(syncRepo, "AGENTS.md"));

    const syncResult = await runCli(["sync", "--write"], syncRepo);
    assert.equal(syncResult.exitCode, 1);
    assert.match(syncResult.stderr, /symbolic link/);
    assert.equal(await readFile(syncOutside, "utf8"), "OUTSIDE-ORIGINAL\n");

    const exportRepo = join(directory, "export-repo");
    const exportOutside = join(directory, "export-outside.md");
    await mkdir(exportRepo, { recursive: true });
    await writeFile(exportOutside, "OUTSIDE-ORIGINAL\n", "utf8");
    await symlink("../export-outside.md", join(exportRepo, "AGENTS.md"));

    const exportResult = await runCli(["export", "agents", "--force"], exportRepo);
    assert.equal(exportResult.exitCode, 1);
    assert.match(exportResult.stderr, /symbolic link/);
    assert.equal(await readFile(exportOutside, "utf8"), "OUTSIDE-ORIGINAL\n");
  });
});

test("CLI export leaves a skipped symlink untouched and reports the normal skip", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    const outside = join(directory, "outside.md");
    await mkdir(repo, { recursive: true });
    await writeFile(outside, "EXISTING-OUTSIDE\n", "utf8");
    await symlink("../outside.md", join(repo, "AGENTS.md"));

    const result = await runCli(["export", "agents"], repo);
    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Skipped 1 existing file/);
    assert.equal(await readFile(outside, "utf8"), "EXISTING-OUTSIDE\n");
  });
});

test("CLI export --cleanup-legacy refuses a symlinked ancestor and preserves the outside marker", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    const outside = join(directory, "outside");
    await mkdir(repo, { recursive: true });
    await mkdir(outside, { recursive: true });
    const generated = await renderLegacyAgentExportFile("codex", DEFAULT_AGENT_POLICY);
    const marker = join(outside, "instructions.md");
    await writeFile(marker, generated, "utf8");
    await symlink("../outside", join(repo, ".codex"), "dir");

    const result = await runCli(["export", "--cleanup-legacy"], repo);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr, /symbolic link/);
    assert.equal(await readFile(marker, "utf8"), generated);
  });
});

test("CLI export --report-legacy is read-only for a symlinked ancestor", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    const outside = join(directory, "outside");
    await mkdir(repo, { recursive: true });
    await mkdir(outside, { recursive: true });
    const generated = await renderLegacyAgentExportFile("codex", DEFAULT_AGENT_POLICY);
    const marker = join(outside, "instructions.md");
    await writeFile(marker, generated, "utf8");
    await symlink("../outside", join(repo, ".codex"), "dir");

    const result = await runCli(["export", "--report-legacy"], repo);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr, /symbolic link/);
    assert.equal(await readFile(marker, "utf8"), generated);
  });
});

test("CLI sync refuses a dangling symlink selected for writing", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    await mkdir(repo, { recursive: true });
    await symlink("../outside-dangling.md", join(repo, "AGENTS.md"));

    const result = await runCli(["sync", "--write"], repo);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr, /symbolic link/);
    await assert.rejects(readFile(join(directory, "outside-dangling.md")), /ENOENT/);
  });
});

test("CLI tasks --json emits a parseable machine-readable projection", async () => {
  await withTempDirectory(async (directory) => {
    const result = await runCli(["tasks", "--json"], directory);
    assert.equal(result.exitCode, 0, result.stderr);
    const tasks = JSON.parse(result.stdout);
    assert.ok(Array.isArray(tasks));
    for (const task of tasks) {
      assert.equal(typeof task.id, "string");
      assert.equal(typeof task.state, "string");
      assert.equal(typeof task.path, "string");
    }
  });
});

test("CLI status --json emits a parseable summary", async () => {
  await withTempDirectory(async (directory) => {
    const result = await runCli(["status", "--json"], directory);
    assert.equal(result.exitCode, 0, result.stderr);
    const summary = JSON.parse(result.stdout);
    assert.ok(summary.taskCounts);
    assert.ok("mode" in summary);
  });
});

test("CLI help alias matches --help without altering unknown-command handling", async () => {
  const help = await runCli(["--help"]);
  const alias = await runCli(["help"]);
  assert.equal(alias.exitCode, 0, alias.stderr);
  assert.equal(alias.stdout, help.stdout);
  const unknown = await runCli(["definitely-not-a-command"]);
  assert.equal(unknown.exitCode, 1);
  assert.match(unknown.stderr, /Unknown command/);
});

test("workspace creation releases a self-created branch reservation on intent failure", async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    await mkdir(join(directory, ".agentic", "workspaces", "intents"), { recursive: true });
    await writeFile(join(directory, ".agentic", "workspaces", "intents", "bad.json"), "{not json\n");
    await assert.rejects(
      () => createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" }),
      /Malformed workspace creation intent/,
    );
    const reservations = await readdir(join(directory, ".git", "apk-reservations")).catch(() => [] as string[]);
    assert.equal(reservations.some((name) => name.startsWith("branch-")), false);
  });
});

test("adoption rebinds a target-bound claim reservation without branch metadata", async () => {
  await withTempDirectory(async (directory) => {
    await initAdoptionFixture(directory);
    const target = join(directory, ".apk-workspaces", "ws-existing");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "adopted-branch", target, "HEAD"], { cwd: directory });
    const preview = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1", "--json",
    ], directory);
    assert.equal(preview.exitCode, 0, `${preview.stdout}${preview.stderr}`);
    const facts = JSON.parse(preview.stdout) as { expectedDigest: string; preview: { reservationCheckoutId: string } };
    await releaseTaskReservation(directory, "0001", "owner-a");
    await acquireTaskReservation(directory, "0001", "owner-a", {
      targetCheckoutId: facts.preview.reservationCheckoutId,
    });
    const applied = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1",
      "--authorization", facts.expectedDigest, "--apply", "--json",
    ], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);
  });
});

test("adoption restores the prior reservation when publication fails after rebind", async () => {
  await withTempDirectory(async (directory) => {
    await initAdoptionFixture(directory);
    const target = join(directory, ".apk-workspaces", "ws-existing");
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "adopted-branch", target, "HEAD"], { cwd: directory });
    const originalReservation = JSON.parse(await readFile(join(directory, ".git", "apk-reservations", "0001.json"), "utf8"));
    const preview = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1", "--json",
    ], directory);
    const facts = JSON.parse(preview.stdout) as { expectedDigest: string };
    const gitDir = (await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: target })).stdout.trim();
    await mkdir(join(gitDir, WORKSPACE_MARKER_FILE), { recursive: true });
    const applied = await runCli([
      "workspaces", "adopt", "ws-existing", "--task", "0001", "--owner", "owner-a", "--actor", "operator-1",
      "--authorization", facts.expectedDigest, "--apply", "--json",
    ], directory);
    assert.equal(applied.exitCode, 1);
    const restored = JSON.parse(await readFile(join(directory, ".git", "apk-reservations", "0001.json"), "utf8"));
    assert.equal(restored.owner, originalReservation.owner);
    assert.equal(restored.checkoutId, originalReservation.checkoutId);
    assert.equal(await pathExistsForTest(workspaceRecordPath(directory, "ws-existing")), false);
  });
});

test("force release refuses a concurrently changed branch/workspace reservation", async () => {
  await withTempDirectory(async (directory) => {
    await initReservationFixture(directory);
    await acquireTaskReservation(directory, "0001", "owner-a", { branch: "main", workspaceId: "ws-1" });
    await assert.rejects(
      () => forceReleaseTaskReservation(directory, "0001", "owner-a", { branch: "other", workspaceId: "ws-1" }),
      /branch\/workspace changed/,
    );
    const remaining = JSON.parse(await readFile(join(directory, ".git", "apk-reservations", "0001.json"), "utf8"));
    assert.equal(remaining.branch, "main");
    assert.equal(remaining.workspaceId, "ws-1");
  });
});

test("CLI workspaces plan produces a pure, versioned preview and consumes the pinned decision once", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const run = (...args: string[]) => runCli(["workspaces", ...args], directory);
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "todo", "none");
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const configPath = join(directory, ".agentic/config.json");
    await writeFile(configPath, JSON.stringify({ branchPolicy: { mode: "enforce" } }));
    await git("add", ".agentic/config.json", ".tasks/0001-task.md");
    await git("commit", "-qm", "Contract");
    await git("branch", "-m", "stage");
    await git("remote", "add", "origin", "file:///never-fetch");
    assert.equal((await runCli(["agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture"], directory)).exitCode, 0);
    assert.equal((await runCli(["perf", "start", "--label", "read-only"], directory)).exitCode, 0);
    assert.equal((await runCli(["perf", "status"], directory)).exitCode, 0);
    const trace = join(directory, ".agentic/perf/trace.jsonl");
    const observe = async () => ({
      files: (await readdir(directory, { recursive: true })).sort(),
      index: await readFile(join(directory, ".git/index")),
      task: await readFile(join(directory, ".tasks/0001-task.md")),
      perf: await readFile(trace, "utf8"),
      refs: (await git("show-ref")).stdout,
    });
    const before = await observe();
    const result = await run("plan", "--task", "0001", "--json");
    assert.equal(result.exitCode, 0, result.stdout + result.stderr);
    const plan = JSON.parse(result.stdout);
    assert.equal(plan.protocol, "apk-branch-plan-v1");
    assert.equal(plan.branch, "task/0001-task");
    assert.equal(plan.target, "stage");
    assert.match(plan.planId, /^[a-f0-9]{64}$/);
    assert.equal((await run("plan", "--task", "0001", "--json")).stdout, result.stdout);
    assert.match((await run("plan", "--task", "0001")).stdout, /Base: refs\/heads\/stage/);
    assert.equal((await run("plan", "--task", "0001", "--task", "0002", "--json")).exitCode, 1);
    assert.deepEqual(await observe(), before);
    const request = ["prepare", "--owner", "owner", "--task", "0001", "--branch", plan.branch, "--baseline", plan.baselineHeadSha, "--json"];
    assert.equal((await run(...request, "--expect-plan", "stale")).exitCode, 1);
    assert.equal(await pathExistsForTest(join(directory, ".git/apk-reservations/0001.json")), false);
    const prepared = await run(...request, "--expect-plan", plan.planId);
    assert.equal(prepared.exitCode, 0, prepared.stderr);
    const receipt = JSON.parse(prepared.stdout);
    assert.equal(receipt.workspace.branch, plan.branch);
    assert.equal(receipt.workspace.baselineHeadSha, plan.baselineHeadSha);
    assert.equal(receipt.workspace.branchSelection.planId, plan.planId);
    assert.equal(receipt.claimed, true);
    assert.equal(receipt.workspace.worktreePath, receipt.checkoutPath);
    const retry = JSON.parse((await run(...request, "--expect-plan", plan.planId)).stdout);
    assert.equal(retry.checkoutPath, receipt.checkoutPath);
  });
});

test("0613-0462 upgrade check bypasses tracing and invokes no inspected alias or lint hook", async () => {
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    assert.equal((await runCli(["init", "."], directory)).exitCode, 0);
    assert.equal((await runCli(["perf", "start", "--label", "reader"], directory)).exitCode, 0);
    assert.equal((await runCli(["perf", "status"], directory)).exitCode, 0);
    await mkdir(join(directory, "node_modules/.bin"), { recursive: true });
    await mkdir(join(directory, ".husky"));
    for (const file of ["node_modules/.bin/apk", "node_modules/.bin/pnpm", ".husky/pre-commit"]) {
      await writeFile(join(directory, file), "#!/bin/sh\ntouch SHOULD_NOT_EXIST\npnpm exec apk lint\nexit 1\n", { mode: 0o755 });
    }
    const files = async () => {
      const rows = [];
      for (const file of (await readdir(directory, { recursive: true })).sort()) {
        const path = join(directory, file);
        if ((await stat(path)).isFile()) rows.push([file, await readFile(path)]);
      }
      return rows;
    };
    const before = await files();
    const result = await runCli(["upgrade", "check", "--json"], directory, {
      ...process.env, PATH: join(directory, "node_modules/.bin") + ":" + process.env.PATH,
    });
    assert.equal(result.exitCode, 2, result.stderr);
    assert.equal(result.stderr, "");
    const report = JSON.parse(result.stdout);
    assert.equal(report.protocol, "apk-upgrade-check-v1");
    assert.equal(report.readiness, "blocked");
    assert.equal(report.identity.launcher.status, "observed");
    assert.ok(report.findings.some((f: { code: string }) => f.code === "lint-hook"));
    assert.ok(report.findings.some((f: { code: string }) => f.code === "rollback-missing"));
    assert.equal((await runCli(["upgrade", "check", "--json", "--write"], directory)).exitCode, 1);
    assert.deepEqual(await files(), before);
  });
});

test("0613-0464 cleanup exposes external-card limits and rejects a stale proof before sealing", async () => {
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "doing", "owner");
    const { record } = await createWorkspace({ rootDirectory: directory, taskId: "0001", owner: "owner" });
    await writeTaskFile(directory, "0001", "done", "owner");
    assert.equal((await runCli(["perf", "start", "--label", "read-only"], directory)).exitCode, 0);
    assert.equal((await runCli(["perf", "status"], directory)).exitCode, 0);
    const trace = join(directory, ".agentic/perf/trace.jsonl");
    const before = await readFile(trace);
    const args = ["workspaces", "cleanup", record.id, "--json"];
    const preview = await runCli(args, directory);
    assert.equal(preview.exitCode, 0, preview.stderr);
    const result = JSON.parse(preview.stdout);
    assert.equal(result.proof.mode, "external-card");
    assert.equal(result.proof.candidate, undefined);
    assert.equal(result.proof.lifecycleTip, record.baselineHeadSha);
    assert.match(result.proof.digest, /^[a-f0-9]{64}$/);
    const invalid = await runCli([...args, "--apply", "--expect-proof", "0".repeat(64)], directory);
    assert.equal(invalid.exitCode, 1);
    assert.match(invalid.stderr, /preview changed/);
    assert.equal((await runCli(args, directory)).stdout, preview.stdout);
    await writeTaskFile(directory, "0001", "canceled", "owner");
    const stale = await runCli([...args, "--apply", "--expect-proof", result.proof.digest], directory);
    assert.equal(stale.exitCode, 1);
    assert.match(stale.stderr, /preview changed/);
    assert.ok(await pathExistsForTest(record.worktreePath));
    assert.deepEqual(await readFile(trace), before);
  });
});

test("0613-0464 cleanup capacity separates warnings, ordinary admission and bounded recovery", () => {
  for (const [count, state] of [[27, "below-limit"], [28, "near-limit"], [32, "full"], [33, "recovery-only"],
    [128, "recovery-only"], [129, "over-recovery-limit"]] as const) {
    const entries = [...Array.from({ length: count }, () => ({})), { bare: true }, { prunable: "gone" }];
    const report = projectCapacity(entries, 1, 1, null);
    assert.equal(report.state, state);
    assert.equal(report.live, count);
    assert.equal(report.remaining, Math.max(0, 32 - count));
    assert.equal(report.recoveryLimit, 128);
    assert.equal(report.operatingLimit, 32);
    assert.match(projectCapacity(entries, 1, 1, "native-unverifiable").next, /Retain/);
  }
});

test("0613-0465 tasks inspect emits one JSON snapshot with stable order and no perf or Git writes", async () => {
  await withTempDirectory(async root => {
    await initGitRepo(root);
    for (let n = 1; n <= 164; n++) {
      const id = String(n).padStart(4, "0");
      await writeTaskFile(root, id, n === 3 ? "done" : "todo", n === 3 ? "agent" : "none");
    }
    assert.equal((await runCli(["perf", "start", "--label", "bulk"], root)).exitCode, 0);
    assert.equal((await runCli(["perf", "status"], root)).exitCode, 0);
    const snapshot = async () => {
      const entries = [];
      for (const name of (await readdir(root, { recursive: true })).sort()) {
        const path = join(root, name);
        const info = await lstat(path, { bigint: true });
        if (info.isFile()) entries.push([name, info.ino, info.mtimeNs, await readFile(path)]);
      }
      return entries;
    };
    const before = await snapshot();
    const args = ["tasks", "inspect", "--json"];
    const all = await runCli([...args, "--all", "--include", "deps,policy,context", "--level", "3"], root);
    assert.equal(all.exitCode, 0, all.stderr);
    const parsed = JSON.parse(all.stdout);
    assert.equal(parsed.protocol, "apk-tasks-inspect-v1");
    assert.equal(parsed.complete, true);
    assert.equal(parsed.tasks.length, 164);
    assert.equal(parsed.tasks[163].context.level, 3);
    const subset = await runCli([...args, "--ids", "0164,0003,0001", "--open", "--include", "policy"], root);
    assert.deepEqual(JSON.parse(subset.stdout).tasks.map((row: { id: string }) => row.id), ["0001", "0164"]);
    for (const invalid of [[], ["--ids", "0001,0001"], ["--ids", "0001", "--all"], ["--all", "--all"],
      ["--all", "--level", "4"], ["--all", "--include", "policy,unsupported"], ["--all", "--claim"]]) {
      const failure = await runCli([...args, ...invalid], root);
      assert.equal(failure.exitCode, 2);
      assert.equal(JSON.parse(failure.stdout).diagnostics[0].code, "invalid-options");
    }
    const missing = await runCli([...args, "--ids", "0001,9999"], root);
    assert.equal(missing.exitCode, 1);
    assert.deepEqual(JSON.parse(missing.stdout).tasks, []);
    assert.deepEqual(JSON.parse(missing.stdout).diagnostics, [{ code: "missing-id", id: "9999" }]);
    assert.deepEqual(await snapshot(), before);
  });
});

test("0613-0484 upgrade check help matches command help without running an inspection", async () => {
  await withTempDirectory(async root => {
    assert.equal((await runCli(["perf", "start", "--label", "usage"], root)).exitCode, 0);
    assert.equal((await runCli(["perf", "status"], root)).exitCode, 0);
    const trace = join(root, ".agentic/perf/trace.jsonl");
    const before = await readFile(trace);
    await writeFile(join(root, ".agentic/config.json"), "invalid project");
    const usage = "Usage: apk upgrade check --json\n";
    for (const flag of ["-h", "--help"]) {
      for (const args of [[flag], ["check", flag]]) {
        assert.deepEqual(await runCli(["upgrade", ...args], root), { exitCode: 0, stdout: usage, stderr: "" });
      }
    }
    for (const args of [["unknown", "--help"], ["check", "-h", "--json"], ["check", "--help", "--help"], ["check"]]) {
      assert.deepEqual(await runCli(["upgrade", ...args], root), { exitCode: 1, stdout: "", stderr: usage });
    }
    assert.deepEqual(await readFile(trace), before);
  });
});

test("0613-0468 CLI and public preview match issuance without publishing a claim, perf or session on preview", async () => {
  const api = await import("../api/v1.js");
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    await mkdir(join(directory, ".tasks"));
    await mkdir(join(directory, "docs"));
    const card = join(directory, ".tasks/0001-task.md");
    const original = buildTaskMarkdown("0001", "Inputs", "todo").replace("- .tasks/0001-task.md", "- new.js");
    await writeFile(card, original);
    const decisions = join(directory, "docs/decisions.md");
    await writeFile(decisions, "a".repeat(45679));
    const run = (...args: string[]) => runCli(["work", ...args], directory);
    const options = { rootDirectory: directory, taskId: "0001", owner: "owner", target: "codex",
      level: 3, role: "implement", budget: 12000 } as const;
    const args = ["0001", "--owner", "owner", "--target", "codex", "--role", "implement", "--level", "3", "--json"];
    assert.equal((await runCli(["agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture"], directory)).exitCode, 0);
    const config = join(directory, ".agentic/config.json");
    await writeFile(config, "{}");
    assert.equal((await runCli(["perf", "start", "--label", "preview"], directory)).exitCode, 0);
    assert.equal((await runCli(["perf", "status"], directory)).exitCode, 0);
    const observe = async () => ({
      inventory: (await readdir(directory, { recursive: true })).sort(),
      trace: await readFile(join(directory, ".agentic/perf/trace.jsonl"), "utf8"),
      index: await readFile(join(directory, ".git/index")),
      card: await readFile(card, "utf8"),
    });
    const before = await observe();
    const small = await run("preview", ...args, "--budget", "1000");
    assert.equal(small.exitCode, 1);
    const overflow = JSON.parse(small.stdout);
    assert.equal(overflow.diagnostics[0].code, "required-over-budget");
    assert.equal(overflow.entries.find((e: { path: string }) => e.path === "docs/decisions.md").units, 11420);
    const denied = await run(...args, "--budget", "1000");
    assert.equal(denied.exitCode, 1);
    assert.match(denied.stderr, /Required context.*docs\/decisions.md \(11420\)/);
    const preview = await api.previewWork(options);
    assert.equal(preview.protocol, api.WORK_PREVIEW_PROTOCOL);
    assert.deepEqual(preview.outputs, ["new.js"]);
    assert.ok(!preview.files.includes("new.js"));
    assert.ok(!("runId" in preview));
    const flags = [...args, "--budget", "12000"];
    assert.deepEqual(JSON.parse((await run("preview", ...flags)).stdout), preview);
    for (const bad of [["--write-session"], ["--budget", "1"], ["--owner", "owner"], ["--expect-input", preview.inputId]]) {
      assert.equal((await run("preview", ...flags, ...bad)).exitCode, 1);
    }
    for (const invalid of ["-1", "1.1", "0", "1e3", "1000001"]) {
      assert.equal((await run(...args, "--budget", invalid)).exitCode, 1);
    }
    const issue = () => run(...flags, "--expect-input", preview.inputId);
    for (const [path, changed] of [[config, "{}\n"], [card, original + "\n"], [decisions, "b".repeat(45679)]]) {
      const initial = await readFile(path);
      await writeFile(path, changed);
      const result = await issue();
      assert.equal(result.exitCode, 1);
      assert.match(result.stderr, /inputs changed/i);
      await writeFile(path, initial);
    }
    assert.deepEqual(await observe(), before);
    const issued = await issue();
    assert.equal(issued.exitCode, 0, issued.stderr);
    const result = JSON.parse(issued.stdout);
    assert.deepEqual(result.preview, preview);
    const actual = parseWorkerPackage(await readFile(join(directory, result.session.package), "utf8"));
    assert.deepEqual(actual.context.files, preview.files);
    assert.equal(actual.context.estimatedUnits, preview.estimatedUnits);
    assert.equal(actual.context.budget, preview.budget);
    assert.equal(preview.entries.find(entry => entry.path === ".tasks/0001-task.md")?.units,
      Math.ceil((await stat(card)).size / 4));
    assert.equal((await run("result", "0001", "--owner", "owner", "--role", "implement",
      "--run-id", result.runId, "--status", "completed", "--json")).exitCode, 0);
    const verify = await api.previewWork({ ...options, role: "verify" });
    const implement = await api.previewWork(options);
    assert.notEqual(implement.inputId, verify.inputId);
    assert.notEqual(implement.inputId, preview.inputId);
    const stale = await run(...flags, "--expect-input", verify.inputId);
    assert.equal(stale.exitCode, 1);
    assert.match(stale.stderr, /inputs changed/i);
    await writeFile(join(directory, "README.md"), "advance\n");
    await gitOutput(directory, ["commit", "-qm", "advance", "--", "README.md"]);
    assert.notEqual((await api.previewWork(options)).inputId, implement.inputId);
  });
});

test("0613-0468 rechecks under the task lock before reservation and before issuing an owned session", async () => {
  for (const owned of [false, true]) {
    await withTempDirectory(async directory => {
      await initGitRepo(directory);
      await writeTaskFile(directory, "0001", "todo", "none");
      const card = join(directory, ".tasks/0001-task.md");
      const file = join(directory, "AGENTS.md");
      await writeFile(file, "before");
      assert.equal((await runCli(["agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture"], directory)).exitCode, 0);
      if (owned) assert.equal((await runCli(["claim", "0001", "--owner", "owner"], directory)).exitCode, 0);
      const input = await readFile(card, "utf8");
      const baseline = join(directory, ".agentic/task-baselines.jsonl");
      const reservation = join(directory, ".git/apk-reservations/0001.json");
      const original = owned ? [await readFile(baseline), await readFile(reservation)] : [];
      const hook = join(directory, "race.cjs");
      await writeFile(hook, `
        const fs = require("node:fs/promises");
        const link = fs.link;
        fs.link = async (from, to) => {
          await link(from, to);
          if (String(to).endsWith("/.tasks/.apk.lock")) {
            await fs.writeFile("AGENTS.md", ${owned ? '"edited"' : '"x".repeat(50000)'});
          }
        };
        require("node:module").syncBuiltinESMExports();
      `);
      const flags = ["0001", "--owner", "owner", "--target", "codex", "--role", "implement", "--level", "3", "--budget", "3000", "--json"];
      const result = await runCli(["work", ...flags], directory, { ...process.env, NODE_OPTIONS: '--require="' + hook + '"' });
      assert.equal(result.exitCode, 1);
      assert.match(result.stderr, owned ? /inputs changed/i : /Required context/);
      assert.equal((await stat(file)).size, owned ? 6 : 50000);
      assert.equal(await readFile(card, "utf8"), input);
      assert.equal(await pathExistsForTest(join(directory, ".agentic/sessions/work/0001")), false);
      assert.equal(await pathExistsForTest(join(directory, ".agentic/evidence.jsonl")), false);
      if (owned) assert.deepEqual([await readFile(baseline), await readFile(reservation)], original);
      else for (const path of [reservation, baseline]) assert.equal(await pathExistsForTest(path), false);
    });
  }
});

test("0613-0468 review preview predicts the transition and binds the fixer to the current handoff", async () => {
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    await mkdir(join(directory, ".tasks"));
    const card = join(directory, ".tasks/0001-task.md");
    await writeFile(card, buildTaskMarkdown("0001", "Review", "todo")
      .replace("Risk: low", "Risk: medium").replace("Tags: none", "Tags: worker")
      .replace("- .tasks/0001-task.md", "- change.txt")
      .replace("## Verification commands\n\n- pnpm test",
        '## Verification\n\n- `{"id":"report","type":"automated","required":true,"environment":"local","profile":"report","command":"true"}`'));
    const run = async (...args: string[]) => {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
      return result.stdout;
    };
    await gitOutput(directory, ["add", "--", ".tasks/0001-task.md"]);
    await gitOutput(directory, ["commit", "-qm", "task"]);
    for (const id of ["owner", "other"]) await run("agent", "register", "--id", id, "--platform", "generic", "--model", "test");
    await run("claim", "0001", "--owner", "owner");
    await writeFile(join(directory, "change.txt"), "verified\n");
    await gitOutput(directory, ["add", "--", "change.txt"]);
    await gitOutput(directory, ["commit", "-qm", "change"]);
    await run("task", "verify", "0001", "--owner", "owner");
    const issue = async (role: string, owner: string) => {
      const flags = ["0001", "--role", role, "--owner", owner, "--target", "codex", "--budget", "10000", "--json"];
      const view = JSON.parse(await run("work", "preview", ...flags));
      const result = JSON.parse(await run("work", ...flags, "--expect-input", view.inputId));
      assert.deepEqual(result.preview, view);
      assert.deepEqual(result.workerPackage.context.files, view.files);
      assert.equal(view.entries.find((entry: { path: string }) => entry.path === ".tasks/0001-task.md").units,
        Math.ceil((await stat(card)).size / 4));
      return result;
    };
    const review = await issue("review", "other");
    assert.equal(parseTaskMarkdown(await readFile(card, "utf8")).state, "review");
    assert.ok(review.preview.files.includes("change.txt"));
    const findings = await runCli(["work", "result", "0001", "--role", "review", "--owner", "other",
      "--run-id", review.runId, "--status", "changes_requested", "--reason", "repair the fixture"], directory);
    assert.equal(findings.exitCode, 1);
    assert.match(findings.stdout, /Next role: fix/);
    const fix = await issue("fix", "owner");
    assert.equal(fix.workerPackage.handoff.fromRunId, review.runId);
  });
});

test("0613-0468 resuming a released task retains the attribution baseline and binds a new claim", async () => {
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "todo", "none");
    const run = async (...args: string[]) => {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
      return result.stdout;
    };
    await run("agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture");
    const args = ["0001", "--owner", "owner", "--target", "codex", "--level", "3", "--budget", "1000", "--json"];
    const fresh = JSON.parse(await run("work", "preview", ...args));
    await run("claim", "0001", "--owner", "owner");
    await run("release", "0001", "--owner", "owner");
    const current = JSON.parse(await run("work", "preview", ...args));
    assert.notEqual(fresh.inputId, current.inputId);
    const stale = await runCli(["work", ...args, "--expect-input", fresh.inputId], directory);
    assert.equal(stale.exitCode, 1);
    assert.equal(await pathExistsForTest(join(directory, ".git/apk-reservations/0001.json")), false);
    const issued = JSON.parse(await run("work", ...args, "--expect-input", current.inputId));
    const records = (await readFile(join(directory, ".agentic/task-baselines.jsonl"), "utf8"))
      .trim().split("\n").map(line => JSON.parse(line));
    assert.deepEqual(records.map(record => record.phase), ["claim", "release", "claim"]);
    assert.notEqual(records[0].baselineId, records[2].baselineId);
    assert.equal(issued.workerPackage.provenance.baselineId, records[0].baselineId);
    assert.deepEqual(issued.preview, current);
  });
});

test("0613-0468 preview enforces worker-v1 path limits before a claim even when all bytes fit", async () => {
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    await writeTaskFile(directory, "0001", "todo", "none");
    assert.equal((await runCli(["agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture"], directory)).exitCode, 0);
    for (let n = 0; n < 1000; n++) await writeFile(join(directory, "x".repeat(205) + n), "x");
    const flags = ["0001", "--owner", "owner", "--target", "codex", "--level", "3", "--budget", "2000", "--json"];
    for (const prefix of [["work", "preview"], ["work"]]) {
      const result = await runCli([...prefix, ...flags], directory);
      assert.equal(result.exitCode, 1);
      assert.match(result.stderr, /exceeds the path budget/);
      assert.equal(await pathExistsForTest(join(directory, ".git/apk-reservations/0001.json")), false);
      assert.equal(await pathExistsForTest(join(directory, ".agentic/task-baselines.jsonl")), false);
    }
  });
});

test("0613-0469 CLI reports streaming progress and refuses incomplete scans", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(
      join(directory, ".tasks", "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );
    await mkdir(join(directory, "src"), { recursive: true });
    for (let index = 0; index < 1023; index += 1) await writeFile(join(directory, "src", `f${index}.txt`), "x");
    const result = await runCli(["task", "archive", "0001"], directory);
    assert.equal(result.exitCode, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /Archived: 0001/);
    assert.match(result.stderr, /Archive scan: 1024 files, \d+ bytes, \d+ repeated inputs\./);
    await assert.doesNotReject(() => readFile(join(directory, ".tasks/archive/0001-done-task.md")));
  });

  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(
      join(directory, ".tasks", "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );
    await mkdir(join(directory, "src"), { recursive: true });
    await symlink("outside-target", join(directory, "src", "link"));
    const preview = await runCli(["task", "archive", "0001", "--preview"], directory);
    assert.equal(preview.exitCode, 0, preview.stderr);
    assert.match(preview.stdout, /Literal references: incomplete/);
    assert.match(preview.stdout, /Archive reference scan incomplete/);
    assert.match(preview.stdout, /symbolic link src\/link/);
    assert.ok(await readFile(join(directory, ".tasks/0001-done-task.md")));
    const applied = await runCli(["task", "archive", "0001", "--apply"], directory);
    assert.equal(applied.exitCode, 1);
    assert.match(applied.stderr, /cannot be archived safely|Archive reference scan incomplete/);
    assert.ok(await readFile(join(directory, ".tasks/0001-done-task.md")));
    await assert.rejects(() => stat(join(directory, ".tasks/archive/0001-done-task.md")), /ENOENT/);
  });
});


test("0613-0471 CLI creates and records an explicit rejected outcome and refuses mismatched results", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const created = await runCli([
      "task", "create", "--title", "Outcome Study", "--mode", "mvp", "--lane", "research",
      "--scope", "docs", "--risk", "low", "--context", "README.md", "--allowed", "README.md",
      "--outcome", "rejected", "--verification", "true",
    ], directory);
    assert.equal(created.exitCode, 0, created.stderr + created.stdout);
    const taskPath = ".tasks/0001-outcome-study.md";
    const card = await readFile(join(directory, taskPath), "utf8");
    assert.match(card, /## Outcome\n\n- rejected\n/);
    await git("add", "--", ".gitignore", taskPath);
    await git("commit", "-qm", "task");
    for (const args of [
      ["agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture"],
      ["claim", "0001", "--owner", "owner"],
    ]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
    }
    await writeFile(join(directory, "README.md"), "candidate\n");
    await git("add", "README.md");
    await git("commit", "-qm", "candidate");
    const verified = await runCli(["task", "verify", "0001", "--owner", "owner"], directory);
    assert.equal(verified.exitCode, 0, verified.stderr + verified.stdout);
    const records = (await readFile(join(directory, ".agentic/evidence.jsonl"), "utf8"))
      .trim().split("\n").map((line) => JSON.parse(line) as { id: string; type: string; result: string });
    const passing = records.find((record) => record.type === "automated-test" && record.result === "pass");
    assert.ok(passing);
    const wrong = await runCli([
      "task", "outcome", "0001", "--owner", "owner", "--result", "qualified", "--evidence", passing.id,
    ], directory);
    assert.equal(wrong.exitCode, 1);
    assert.match(wrong.stderr, /declares outcome rejected/);
    const recorded = await runCli([
      "task", "outcome", "0001", "--owner", "owner", "--result", "rejected", "--evidence", passing.id,
    ], directory);
    assert.equal(recorded.exitCode, 0, recorded.stderr + recorded.stdout);
    assert.match(recorded.stdout, /Recorded outcome: rejected for task 0001/);
    const evidence = await runCli(["task", "evidence", "0001"], directory);
    assert.equal(evidence.exitCode, 0, evidence.stderr);
    assert.match(evidence.stdout, /pass outcome/);
    assert.match(evidence.stdout, /Outcome: rejected; accepted-evidence=/);
    const gate = await runCli(["task", "gate", "0001", "--json"], directory);
    assert.equal(gate.exitCode, 0, gate.stderr + gate.stdout);
    const parsedGate = JSON.parse(gate.stdout) as { passed: boolean; evidenceIds: string[] };
    assert.equal(parsedGate.passed, true);
    const done = await runCli(["done", "0001", "--owner", "owner"], directory);
    assert.equal(done.exitCode, 0, done.stderr + done.stdout);
    const invalidCreate = await runCli([
      "task", "create", "--title", "Bad", "--mode", "mvp", "--lane", "research", "--scope", "docs", "--risk", "low", "--allowed", "README.md",
      "--context", "README.md", "--outcome", "maybe", "--verification", "true",
    ], directory);
    assert.equal(invalidCreate.exitCode, 1);
    assert.match(invalidCreate.stderr, /--outcome must be one of/);
  });
});


test("0613-0472 CLI and API expose conditional edges and block rejected parents at admission", { timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const ok = async (...args: string[]) => {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
      return result.stdout;
    };
    await ok("agent", "register", "--id", "owner", "--platform", "generic", "--model", "fixture");
    const createStudy = async (title: string, outcome: string) => {
      const created = await runCli([
        "task", "create", "--title", title, "--mode", "mvp", "--lane", "research",
        "--scope", "docs", "--risk", "low", "--context", "README.md", "--allowed", "README.md",
        "--outcome", outcome, "--verification", "true",
      ], directory);
      assert.equal(created.exitCode, 0, created.stderr + created.stdout);
      const id = /Created: \.tasks\/(\d{4,})/.exec(created.stdout)?.[1];
      assert.ok(id);
      await git("add", "--", ".tasks");
      await git("commit", "-qm", `task ${id}`);
      await ok("claim", id, "--owner", "owner");
      await writeFile(join(directory, "README.md"), `candidate ${id}\n`);
      await git("add", "README.md");
      await git("commit", "-qm", `candidate ${id}`);
      await ok("task", "verify", id, "--owner", "owner");
      const records = (await readFile(join(directory, ".agentic/evidence.jsonl"), "utf8"))
        .trim().split("\n").map((line) => JSON.parse(line) as { id: string; taskId: string; type: string; result: string });
      const passing = records.find((record) => record.taskId === id && record.type === "automated-test" && record.result === "pass");
      assert.ok(passing);
      await ok("task", "outcome", id, "--owner", "owner", "--result", outcome, "--evidence", passing.id);
      await ok("done", id, "--owner", "owner");
      await git("add", "--", ".tasks");
      await git("commit", "-qm", `done ${id}`);
      return id;
    };
    const rejected = await createStudy("Rejected Study", "rejected");
    const qualified = await createStudy("Qualified Study", "qualified");
    const createIntegration = async (title: string, depends: string) => {
      const created = await runCli([
        "task", "create", "--title", title, "--mode", "mvp", "--lane", "implementation",
        "--scope", "docs", "--risk", "low", "--context", "README.md", "--allowed", "README.md",
        "--outcome", "qualified", "--verification", "true", "--depends", depends,
      ], directory);
      assert.equal(created.exitCode, 0, created.stderr + created.stdout);
      const id = /Created: \.tasks\/(\d{4,})/.exec(created.stdout)?.[1];
      assert.ok(id);
      return id;
    };
    const blocked = await createIntegration("Blocked Integration", `${rejected}:qualified`);
    const allowed = await createIntegration("Allowed Integration", `${qualified}:qualified`);
    await git("add", "--", ".tasks");
    await git("commit", "-qm", "integration tasks");
    const blockedDeps = await runCli(["task", "deps", blocked], directory);
    assert.equal(blockedDeps.exitCode, 0, blockedDeps.stderr);
    assert.match(blockedDeps.stdout, /requires=qualified observed=rejected blocked/);
    assert.match(blockedDeps.stdout, /Admission blockers:/);
    const allowedDeps = await runCli(["task", "deps", allowed], directory);
    assert.equal(allowedDeps.exitCode, 0, allowedDeps.stderr);
    assert.match(allowedDeps.stdout, /requires=qualified observed=qualified/);
    assert.doesNotMatch(allowedDeps.stdout, /Admission blockers:/);
    const next = await runCli(["next-task"], directory);
    assert.equal(next.exitCode, 0, next.stderr);
    assert.match(next.stdout, new RegExp(`Task: ${allowed}`));
    assert.doesNotMatch(next.stdout, new RegExp(`Task: ${blocked}`));
    const inspected = await runCli(["tasks", "inspect", "--ids", `${blocked},${allowed}`, "--include", "deps", "--json"], directory);
    assert.equal(inspected.exitCode, 0, inspected.stderr);
    const snapshot = JSON.parse(inspected.stdout) as { tasks: Array<{ id: string; deps?: { prerequisites: Array<{ id: string; requiredOutcome?: string }> } }> };
    assert.equal(snapshot.tasks.find((task) => task.id === blocked)?.deps?.prerequisites[0]?.requiredOutcome, "qualified");
    assert.equal(snapshot.tasks.find((task) => task.id === allowed)?.deps?.prerequisites[0]?.requiredOutcome, "qualified");
    const refused = await runCli(["claim", blocked, "--owner", "owner"], directory);
    assert.equal(refused.exitCode, 1);
    assert.match(refused.stderr, /requires outcome qualified, observed rejected/);
    assert.equal((await runCli(["claim", allowed, "--owner", "owner"], directory)).exitCode, 0);
    const badUnknown = await runCli([
      "task", "create", "--title", "Bad Unknown", "--mode", "mvp", "--lane", "research",
      "--scope", "docs", "--risk", "low", "--context", "README.md", "--allowed", "README.md",
      "--verification", "true", "--depends", `${rejected}:maybe`,
    ], directory);
    assert.equal(badUnknown.exitCode, 1);
    assert.match(badUnknown.stderr, /unknown outcome requirement/);
    const badDuplicate = await runCli([
      "task", "create", "--title", "Bad Duplicate", "--mode", "mvp", "--lane", "research",
      "--scope", "docs", "--risk", "low", "--context", "README.md", "--allowed", "README.md",
      "--verification", "true", "--depends", `${rejected}:qualified,${rejected}:rejected`,
    ], directory);
    assert.equal(badDuplicate.exitCode, 1);
    assert.match(badDuplicate.stderr, /duplicate or incompatible outcome requirement/);
    const blockedCard = `.tasks/${blocked}-blocked-integration.md`;
    const original = await readFile(join(directory, blockedCard), "utf8");
    await writeFile(join(directory, blockedCard), original.replace(`Depends on: ${rejected}:qualified`, `Depends on: ${rejected}:qualified,${rejected}:rejected`));
    const lint = await runCli(["lint", "--json"], directory);
    assert.equal(lint.exitCode, 1);
    assert.match(lint.stdout, /duplicate or incompatible outcome requirement/);
    await writeFile(join(directory, blockedCard), original);
  });
});


test("0613-0474 CLI tasks compare reports pinned branch evidence read-only and fails stale input", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd: directory }); };
    const sha = async (ref = "HEAD") => (await execFileAsync("git", ["rev-parse", ref], { cwd: directory })).stdout.trim();
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ projectName: "CLI Compare" }));
    await writeFile(join(directory, "package.json"), JSON.stringify({ name: "consumer", dependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.6.12" } }));
    const card = (id: string, state: string, owner: string) => [
      `# Task ${id} - Study`, "", `State: ${state}`, `Owner: ${owner}`, "Mode: maintenance", "Lane: maintenance",
      "Scope: docs", "Risk: low", "Parallel: false", "Depends on: none", "Tags: none", "", "## Goal", "", "Study.", "",
      "## Context files", "", "- AGENTS.md", "", "## Files allowed to edit", "", "- docs/progress.md", "",
      "## Files forbidden to edit", "", "- package.json", "", "## Steps", "", "1. Study.", "",
      "## Acceptance criteria", "", "- Honest result.", "", "## Verification commands", "", "- true", "",
      "## Documentation updates", "", "- docs/progress.md", "", "## Notes", "", "- none", "",
    ].join("\n");
    await writeFile(join(directory, ".tasks/0001-study.md"), card("0001", "todo", "none"));
    await git("add", ".");
    await git("commit", "--quiet", "-m", "base");
    const baseSha = await sha();
    await git("branch", "stale");
    await git("checkout", "--quiet", "-b", "done");
    await writeFile(join(directory, ".tasks/0001-study.md"), card("0001", "done", "owner"));
    await git("add", ".");
    await git("commit", "--quiet", "-m", "done");
    const doneSha = await sha();
    await git("checkout", "--quiet", "-b", "other-pin", baseSha);
    await writeFile(join(directory, "package.json"), JSON.stringify({ name: "consumer", dependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.6.11" } }));
    await git("add", "package.json");
    await git("commit", "--quiet", "-m", "pin");
    const pinSha = await sha();
    await git("checkout", "--quiet", "stale");
    const headBefore = await sha();
    const refsBefore = (await execFileAsync("git", ["for-each-ref", "--format=%(refname) %(objectname)"], { cwd: directory })).stdout;
    const args = [
      "tasks", "compare",
      "--ref", "refs/heads/stale", "--expect", baseSha,
      "--ref", "refs/heads/done", "--expect", doneSha,
      "--json",
    ];
    const compared = await runCli(args, directory);
    assert.equal(compared.exitCode, 0, compared.stderr + compared.stdout);
    const json = JSON.parse(compared.stdout) as {
      protocol: string; complete: boolean; tasks: Array<{ taskId: string; classification: string; fieldsDiffering: string[] }>;
      sources: Array<{ ref: string; commit: string; taskCount: number }>;
    };
    assert.equal(json.protocol, "apk-task-branch-compare-v1");
    assert.equal(json.complete, true);
    assert.equal(json.sources.length, 2);
    const task = json.tasks.find((entry) => entry.taskId === "0001");
    assert.equal(task?.classification, "ancestry-lag");
    assert.deepEqual(task?.fieldsDiffering, ["state"]);
    const human = await runCli([
      "tasks", "compare",
      "--ref", `refs/heads/stale=${baseSha}`,
      "--ref", "refs/heads/done", "--expect", doneSha,
    ], directory);
    assert.equal(human.exitCode, 0, human.stderr + human.stdout);
    assert.match(human.stdout, /Task branch comparison: complete/);
    assert.match(human.stdout, /Minimal evidence to inspect before assigning work:/);
    assert.match(human.stdout, new RegExp(doneSha));
    const pins = await runCli([
      "tasks", "compare",
      "--ref", "refs/heads/done", "--expect", doneSha,
      "--ref", "refs/heads/other-pin", "--expect", pinSha,
      "--json",
    ], directory);
    assert.equal(pins.exitCode, 0, pins.stderr + pins.stdout);
    const pinJson = JSON.parse(pins.stdout) as { pinMismatch: boolean; hasActionableCollisions: boolean };
    assert.equal(pinJson.pinMismatch, true);
    assert.equal(pinJson.hasActionableCollisions, true);
    const stale = await runCli([
      "tasks", "compare",
      "--ref", "refs/heads/stale", "--expect", "0".repeat(40),
      "--ref", "refs/heads/done", "--expect", doneSha,
    ], directory);
    assert.equal(stale.exitCode, 1);
    assert.match(stale.stderr, /changed ref|Missing|expected/i);
    const usage = await runCli(["tasks", "compare", "--ref", "refs/heads/stale", "--expect", baseSha], directory);
    assert.equal(usage.exitCode, 1);
    assert.match(usage.stderr, /Usage: apk tasks compare/);
    assert.equal(await sha(), headBefore);
    assert.equal((await execFileAsync("git", ["for-each-ref", "--format=%(refname) %(objectname)"], { cwd: directory })).stdout, refsBefore);
    assert.equal((await execFileAsync("git", ["status", "--porcelain"], { cwd: directory })).stdout, "");
  });
});


test("0613-0475 CLI exports redacted receipt to stdout and checks digest, revision and build identity read-only", { timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const baseSha = (await git("rev-parse", "HEAD")).stdout.trim();
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const card = [
      "# Task 0001 - Receipt CLI", "", "State: todo", "Owner: none", "Mode: maintenance", "Lane: maintenance",
      "Scope: docs", "Risk: low", "Parallel: false", "Depends on: none", "Tags: none", "",
      "## Goal", "", "SECRET_GOAL_TOKEN", "", "## Context files", "", "- README.md", "",
      "## Files allowed to edit", "", "- README.md", "", "## Files forbidden to edit", "", "- package.json", "",
      "## Steps", "", "1. Change README.", "", "## Acceptance criteria", "", "- It works.", "",
      "## Verification commands", "", "- true", "", "## Documentation updates", "", "- docs/progress.md", "",
      "## Notes", "", "- SECRET_NOTE_TOKEN", "",
    ].join("\n");
    await writeFile(join(directory, ".tasks/0001-receipt.md"), card);
    await git("add", "--", ".gitignore", ".tasks/0001-receipt.md");
    await git("commit", "-qm", "task");
    for (const args of [
      ["agent", "register", "--id", "secret-owner", "--platform", "generic", "--model", "fixture"],
      ["claim", "0001", "--owner", "secret-owner"],
    ]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
    }
    await writeFile(join(directory, "README.md"), "candidate\n");
    await git("add", "README.md");
    await git("commit", "-qm", "candidate");
    const candidateSha = (await git("rev-parse", "HEAD")).stdout.trim();
    const verified = await runCli(["task", "verify", "0001", "--owner", "secret-owner"], directory);
    assert.equal(verified.exitCode, 0, verified.stderr + verified.stdout);
    const historicalEvidencePath = join(directory, ".agentic/evidence.jsonl");
    const historicalEvidence = (await readFile(historicalEvidencePath, "utf8")).split("\n").map((line) => {
      if (!line.trim()) return line;
      const record = JSON.parse(line) as Record<string, unknown>;
      delete record.resolvedApkIdentity;
      return JSON.stringify(record);
    }).join("\n");
    await writeFile(historicalEvidencePath, historicalEvidence, "utf8");
    const done = await runCli(["done", "0001", "--owner", "secret-owner"], directory);
    assert.equal(done.exitCode, 0, done.stderr + done.stdout);
    await git("add", "--", ".tasks/0001-receipt.md");
    await git("commit", "-qm", "done card");
    const head = (await git("rev-parse", "HEAD")).stdout.trim();
    const evidencePath = join(directory, ".agentic/evidence.jsonl");
    const evidenceBefore = await readFile(evidencePath, "utf8");
    const refsBefore = (await git("for-each-ref", "--format=%(refname) %(objectname)")).stdout;
    const exported = await runCli(["task", "receipt", "0001"], directory);
    assert.equal(exported.exitCode, 0, exported.stderr + exported.stdout);
    assert.equal(exported.stderr, "");
    const receipt = JSON.parse(exported.stdout) as {
      protocol: string; status: string; candidate: { reviewedSha: string }; build: { status: string };
      gate: { status: string }; digest: string; lifecycleTip: { sha: string };
    };
    assert.equal(receipt.protocol, "apk-task-completion-receipt-v1");
    assert.equal(receipt.status, "observed");
    assert.equal(receipt.candidate.reviewedSha, candidateSha);
    assert.equal(receipt.build.status, "unavailable");
    assert.equal(receipt.gate.status, "pass");
    assert.equal(receipt.lifecycleTip.sha, head);
    assert.doesNotMatch(exported.stdout, /SECRET_GOAL_TOKEN|SECRET_NOTE_TOKEN|secret-owner|README\.md/);
    const receiptPath = join(directory, "tmp-receipt.json");
    await writeFile(receiptPath, exported.stdout);
    const checked = await runCli([
      "task", "receipt", "check", "tmp-receipt.json", "--rev", head, "--identity", "fixture-build@1", "--json",
    ], directory);
    assert.equal(checked.exitCode, 1, checked.stderr + checked.stdout);
    const checkedJson = JSON.parse(checked.stdout) as {
      valid: boolean; verified: boolean; digest: string; contract: { matches: boolean };
      identity: { receiptStatus: string }; candidate: { relation: string }; issues: string[];
    };
    assert.equal(checkedJson.valid, true);
    assert.equal(checkedJson.verified, false);
    assert.equal(checkedJson.digest, "ok");
    assert.equal(checkedJson.contract.matches, true);
    assert.equal(checkedJson.identity.receiptStatus, "unavailable");
    assert.equal(checkedJson.candidate.relation, "ancestor");
    assert.ok(checkedJson.issues.some((issue) => /build identity/i.test(issue)));
    const tampered = JSON.parse(exported.stdout) as { gate: { blockers: number } };
    tampered.gate.blockers += 2;
    await writeFile(receiptPath, JSON.stringify(tampered));
    const changed = await runCli([
      "task", "receipt", "check", "tmp-receipt.json", "--rev", head, "--identity", "fixture-build@1", "--json",
    ], directory);
    assert.equal(changed.exitCode, 1);
    const changedJson = JSON.parse(changed.stdout) as { valid: boolean; digest: string; issues: string[] };
    assert.equal(changedJson.valid, false);
    assert.equal(changedJson.digest, "changed");
    assert.ok(changedJson.issues.some((issue) => /digest changed/i.test(issue)));
    const missing = await runCli([
      "task", "receipt", "check", "tmp-receipt.json", "--rev", baseSha, "--identity", "fixture-build@1", "--json",
    ], directory);
    assert.equal(missing.exitCode, 1);
    const missingJson = JSON.parse(missing.stdout) as { valid: boolean; issues: string[] };
    assert.equal(missingJson.valid, false, "tampered receipt remains invalid");
    await writeFile(receiptPath, exported.stdout);
    const missingClean = await runCli([
      "task", "receipt", "check", "tmp-receipt.json", "--rev", baseSha, "--identity", "fixture-build@1", "--json",
    ], directory);
    assert.equal(missingClean.exitCode, 1);
    const missingJson2 = JSON.parse(missingClean.stdout) as { valid: boolean; issues: string[] };
    assert.equal(missingJson2.valid, true);
    assert.ok(missingJson2.issues.some((issue) => /missing|contract/i.test(issue)));
    assert.equal(await readFile(evidencePath, "utf8"), evidenceBefore);
    assert.equal((await git("for-each-ref", "--format=%(refname) %(objectname)")).stdout, refsBefore);
    await rm(receiptPath);
  });
});


test("0613-0476 CLI knowledge validation reports empty valid incompatible and stale refusals read-only", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const base = (await git("rev-parse", "HEAD")).stdout.trim();
    const branch = (await git("branch", "--show-current")).stdout.trim();
    await git("branch", "valid-empty", base);
    const backlog = await runCli(["backlog", "add", "--title", "Valid idea", "--json"], directory);
    assert.equal(backlog.exitCode, 0, backlog.stderr + backlog.stdout);
    const proposal = await runCli(["proposal", "add", "--title", "Valid proposal", "--summary", "Curated summary.", "--json"], directory);
    assert.equal(proposal.exitCode, 0, proposal.stderr + proposal.stdout);
    await git("add", "-A");
    await git("commit", "-qm", "valid collection");
    const validSha = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("branch", "valid", validSha);
    const empty = await runCli(["collaboration", "knowledge", "--ref", "refs/heads/valid-empty", "--expect", base, "--validate"], directory);
    assert.equal(empty.exitCode, 0, empty.stderr + empty.stdout);
    assert.equal((JSON.parse(empty.stdout) as { state: string }).state, "empty");
    const valid = await runCli(["collaboration", "knowledge", "--ref", "refs/heads/valid", "--expect", validSha, "--validate"], directory);
    assert.equal(valid.exitCode, 0, valid.stderr + valid.stdout);
    const validJson = JSON.parse(valid.stdout) as { protocol: string; state: string; counts: { scanned: number }; diagnostics: unknown[] };
    assert.equal(validJson.protocol, "apk-knowledge-validation-v1");
    assert.equal(validJson.state, "valid");
    assert.equal(validJson.counts.scanned, 2);
    assert.deepEqual(validJson.diagnostics, []);
    await git("checkout", "-qb", "bad");
    await mkdir(join(directory, "docs/proposals/project"), { recursive: true });
    await writeFile(join(directory, "docs/proposals/project/card.md"), "# Nested project\n\nUNTRUSTED_BODY_MARKER\n");
    await git("add", "-A");
    await git("commit", "-qm", "bad nested collection");
    const badSha = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("checkout", "-q", branch);
    const beforeHead = (await git("rev-parse", "HEAD")).stdout.trim();
    const beforeRefs = (await git("for-each-ref", "--format=%(refname) %(objectname)")).stdout;
    const beforeStatus = (await git("status", "--porcelain")).stdout;
    const bad = await runCli(["collaboration", "knowledge", "--ref", "refs/heads/bad", "--expect", badSha, "--validate"], directory);
    assert.equal(bad.exitCode, 1);
    const badJson = JSON.parse(bad.stdout) as { state: string; diagnostics: Array<{ code: string }> };
    assert.equal(badJson.state, "incompatible");
    assert.ok(badJson.diagnostics.some((diagnostic) => diagnostic.code === "nested-directory"));
    assert.equal(bad.stdout.includes("UNTRUSTED_BODY_MARKER"), false);
    const alias = await runCli(["collaboration", "validate", "--ref", "refs/heads/bad", "--expect", badSha], directory);
    assert.equal(alias.exitCode, 1);
    assert.equal((JSON.parse(alias.stdout) as { state: string }).state, "incompatible");
    const stale = await runCli(["collaboration", "knowledge", "--ref", "refs/heads/valid", "--expect", base, "--validate"], directory);
    assert.equal(stale.exitCode, 1);
    assert.match(stale.stderr, /changed ref|Missing|expected/i);
    assert.equal((await git("rev-parse", "HEAD")).stdout.trim(), beforeHead);
    assert.equal((await git("for-each-ref", "--format=%(refname) %(objectname)")).stdout, beforeRefs);
    assert.equal((await git("status", "--porcelain")).stdout, beforeStatus);
  });
});

test("0613-0487 CLI tasks compare reads default custom archived differing invalid and missing task directories", { timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd: directory }); };
    const sha = async (ref = "HEAD") => (await execFileAsync("git", ["rev-parse", ref], { cwd: directory })).stdout.trim();
    const card = (id: string, state: string, owner: string) => [
      `# Task ${id} - Study`, "", `State: ${state}`, `Owner: ${owner}`, "Mode: maintenance", "Lane: maintenance",
      "Scope: docs", "Risk: low", "Parallel: false", "Depends on: none", "Tags: none", "", "## Goal", "", "Study.", "",
      "## Context files", "", "- README.md", "", "## Files allowed to edit", "", "- README.md", "",
      "## Files forbidden to edit", "", "- package.json", "", "## Steps", "", "1. Study.", "",
      "## Acceptance criteria", "", "- Honest result.", "", "## Verification commands", "", "- true", "",
      "## Documentation updates", "", "- docs/progress.md", "", "## Notes", "", "- none", "",
    ].join("\n");
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, "work/tasks/archive/2026"), { recursive: true });
    await writeFile(join(directory, "README.md"), "compare\n");
    await writeFile(join(directory, "package.json"), JSON.stringify({ name: "consumer", dependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.6.12" } }));
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "CLI Compare Directories" }));
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks/0001-study.md"), card("0001", "todo", "none"));
    await git("add", ".");
    await git("commit", "--quiet", "-m", "base");
    const baseSha = await sha();
    await git("branch", "default-ref");

    await git("checkout", "--quiet", "-b", "default-done", baseSha);
    await writeFile(join(directory, ".tasks/0001-study.md"), card("0001", "done", "agent-a"));
    await git("add", ".tasks/0001-study.md");
    await git("commit", "--quiet", "-m", "default done");
    const defaultDoneSha = await sha();

    await git("checkout", "--quiet", "-b", "custom", baseSha);
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "CLI Compare Directories", taskDirectory: "work/tasks" }));
    await writeFile(join(directory, "work/tasks/0002-custom.md"), card("0002", "todo", "none"));
    await writeFile(join(directory, "work/tasks/archive/2026/0003-archived.md"), card("0003", "done", "agent-a"));
    await git("add", ".");
    await git("commit", "--quiet", "-m", "custom tasks");
    const customSha = await sha();
    await git("branch", "custom-copy", customSha);

    await git("checkout", "--quiet", "-b", "invalid-config", baseSha);
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, taskDirectory: "../escape" }));
    await git("add", ".agentic/config.json");
    await git("commit", "--quiet", "-m", "invalid config");
    const invalidSha = await sha();

    await git("checkout", "--quiet", "-b", "missing-config", baseSha);
    await git("rm", "--quiet", ".agentic/config.json");
    await git("commit", "--quiet", "-m", "missing config");
    const missingSha = await sha();
    await git("checkout", "--quiet", "default-ref");

    const defaultCompare = await runCli([
      "tasks", "compare", "--ref", "refs/heads/default-ref", "--expect", baseSha,
      "--ref", "refs/heads/default-done", "--expect", defaultDoneSha, "--json",
    ], directory);
    assert.equal(defaultCompare.exitCode, 0, defaultCompare.stderr + defaultCompare.stdout);
    const defaultJson = JSON.parse(defaultCompare.stdout) as {
      complete: boolean; taskDirectoryMismatch: boolean;
      sources: Array<{ ref: string; taskCount: number; project: { taskDirectory: string | null } }>;
      tasks: Array<{ taskId: string; classification: string }>;
    };
    assert.equal(defaultJson.complete, true);
    assert.equal(defaultJson.taskDirectoryMismatch, false);
    assert.equal(defaultJson.sources[0]?.project.taskDirectory, ".tasks");
    assert.equal(defaultJson.sources[0]?.taskCount, 1);
    assert.equal(defaultJson.tasks.find((task) => task.taskId === "0001")?.classification, "ancestry-lag");

    const custom = await runCli([
      "tasks", "compare", "--ref", "refs/heads/custom", "--expect", customSha,
      "--ref", "refs/heads/custom-copy", "--expect", customSha, "--json",
    ], directory);
    assert.equal(custom.exitCode, 0, custom.stderr + custom.stdout);
    const customJson = JSON.parse(custom.stdout) as {
      complete: boolean; taskDirectoryMismatch: boolean;
      sources: Array<{ ref: string; taskCount: number; archivedTaskCount: number; project: { taskDirectory: string | null }; tasks: Array<{ taskId: string; path: string; archived: boolean }> }>;
    };
    assert.equal(customJson.complete, true);
    assert.equal(customJson.taskDirectoryMismatch, false);
    const customSource = customJson.sources.find((source) => source.ref === "refs/heads/custom");
    assert.equal(customSource?.project.taskDirectory, "work/tasks");
    assert.equal(customSource?.taskCount, 2);
    assert.equal(customSource?.archivedTaskCount, 1);
    assert.ok(customSource?.tasks.some((task) => task.taskId === "0003" && task.archived && task.path === "work/tasks/archive/2026/0003-archived.md"));

    const differing = await runCli([
      "tasks", "compare", "--ref", "refs/heads/default-ref", "--expect", baseSha,
      "--ref", "refs/heads/custom", "--expect", customSha, "--json",
    ], directory);
    assert.equal(differing.exitCode, 0, differing.stderr + differing.stdout);
    const differingJson = JSON.parse(differing.stdout) as {
      complete: boolean; taskDirectoryMismatch: boolean; hasActionableCollisions: boolean; warnings: string[];
      sources: Array<{ ref: string; taskCount: number }>;
    };
    assert.equal(differingJson.complete, true);
    assert.equal(differingJson.taskDirectoryMismatch, true);
    assert.equal(differingJson.hasActionableCollisions, true);
    assert.ok(differingJson.warnings.some((warning) => /Task directory differs/.test(warning) && warning.includes("work/tasks")));
    assert.equal(differingJson.sources.find((source) => source.ref === "refs/heads/custom")?.taskCount, 2);

    const invalid = await runCli([
      "tasks", "compare", "--ref", "refs/heads/default-ref", "--expect", baseSha,
      "--ref", "refs/heads/invalid-config", "--expect", invalidSha, "--json",
    ], directory);
    assert.equal(invalid.exitCode, 1, invalid.stderr + invalid.stdout);
    const invalidJson = JSON.parse(invalid.stdout) as { complete: boolean; diagnostics: string[] };
    assert.equal(invalidJson.complete, false);
    assert.ok(invalidJson.diagnostics.some((diagnostic) => /invalid/i.test(diagnostic) && /unresolved/i.test(diagnostic)));

    const missing = await runCli([
      "tasks", "compare", "--ref", "refs/heads/default-ref", "--expect", baseSha,
      "--ref", "refs/heads/missing-config", "--expect", missingSha, "--json",
    ], directory);
    assert.equal(missing.exitCode, 0, missing.stderr + missing.stdout);
    const missingJson = JSON.parse(missing.stdout) as {
      complete: boolean; diagnostics: string[];
      sources: Array<{ ref: string; project: { status: string; taskDirectory: string | null }; taskCount: number }>;
    };
    assert.equal(missingJson.complete, true);
    assert.ok(missingJson.diagnostics.some((diagnostic) => /missing/i.test(diagnostic) && /default taskDirectory \.tasks/.test(diagnostic)));
    assert.equal(missingJson.sources.find((source) => source.ref === "refs/heads/missing-config")?.project.status, "missing");
    assert.equal(missingJson.sources.find((source) => source.ref === "refs/heads/missing-config")?.taskCount, 1);
  });
});

test("0613-0487 CLI task receipt check reads configured task directories for active archived missing and invalid revisions", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd: directory }); };
    const sha = async (ref = "HEAD") => (await execFileAsync("git", ["rev-parse", ref], { cwd: directory })).stdout.trim();
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, "work/tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, ".gitignore"), ".agentic/\nwork/tasks/.apk.lock\n");
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "CLI Custom Receipt", taskDirectory: "work/tasks" }));
    const card = [
      "# Task 0001 - Custom Receipt", "", "State: todo", "Owner: none", "Mode: maintenance", "Lane: maintenance",
      "Scope: docs", "Risk: low", "Parallel: false", "Depends on: none", "Tags: none", "",
      "## Goal", "", "Custom directory receipt.", "", "## Context files", "", "- README.md", "",
      "## Files allowed to edit", "", "- src/**", "", "## Files forbidden to edit", "", "- package.json", "",
      "## Steps", "", "1. Change source.", "", "## Acceptance criteria", "", "- It works.", "",
      "## Verification", "", '- {"id":"apk-status","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"status"}', "",
      "## Documentation updates", "", "- docs/progress.md", "", "## Notes", "", "- none", "",
    ].join("\n");
    await writeFile(join(directory, "README.md"), "receipt\n");
    await writeFile(join(directory, "work/tasks/0001-receipt.md"), card);
    await git("add", ".gitignore", "README.md", "work/tasks/0001-receipt.md");
    await git("add", "-f", ".agentic/config.json");
    await git("commit", "--quiet", "-m", "initial");
    for (const args of [
      ["agent", "register", "--id", "owner-a", "--platform", "opencode", "--model", "fixture"],
      ["claim", "0001", "--owner", "owner-a"],
    ]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
    }
    await writeFile(join(directory, "src/change.ts"), "export const change = true;\n");
    await git("add", "src/change.ts");
    await git("commit", "--quiet", "-m", "candidate");
    const candidateSha = await sha();
    const verified = await runCli(["task", "verify", "0001", "--owner", "owner-a"], directory);
    assert.equal(verified.exitCode, 0, verified.stderr + verified.stdout);
    const done = await runCli(["done", "0001", "--owner", "owner-a"], directory);
    assert.equal(done.exitCode, 0, done.stderr + done.stdout);
    await git("add", "work/tasks/0001-receipt.md");
    await git("commit", "--quiet", "-m", "done lifecycle");
    const tip = await sha();
    const exported = await runCli(["task", "receipt", "0001"], directory);
    assert.equal(exported.exitCode, 0, exported.stderr + exported.stdout);
    const receipt = JSON.parse(exported.stdout) as { status: string; build: { identity: string | null }; candidate: { reviewedSha: string } };
    assert.equal(receipt.status, "observed");
    assert.equal(receipt.candidate.reviewedSha, candidateSha);
    assert.ok(receipt.build.identity);
    const identity = receipt.build.identity!;
    const receiptPath = join(directory, "tmp-custom-receipt.json");
    await writeFile(receiptPath, exported.stdout);
    const checked = await runCli([
      "task", "receipt", "check", "tmp-custom-receipt.json", "--rev", tip, "--identity", identity, "--json",
    ], directory);
    assert.equal(checked.exitCode, 0, checked.stderr + checked.stdout);
    const checkedJson = JSON.parse(checked.stdout) as {
      verified: boolean; contract: { matches: boolean }; candidate: { reviewedSha: string; relation: string }; warnings: string[];
    };
    assert.equal(checkedJson.verified, true);
    assert.equal(checkedJson.contract.matches, true);
    assert.equal(checkedJson.candidate.reviewedSha, candidateSha);
    assert.equal(checkedJson.candidate.relation, "ancestor");
    assert.deepEqual(checkedJson.warnings, []);

    await mkdir(join(directory, "work/tasks/archive/2026"), { recursive: true });
    await git("mv", "work/tasks/0001-receipt.md", "work/tasks/archive/2026/0001-receipt.md");
    await git("commit", "--quiet", "-m", "archive card");
    const archived = await sha();
    const checkedArchive = await runCli([
      "task", "receipt", "check", "tmp-custom-receipt.json", "--rev", archived, "--identity", identity, "--json",
    ], directory);
    assert.equal(checkedArchive.exitCode, 0, checkedArchive.stderr + checkedArchive.stdout);
    const archivedJson = JSON.parse(checkedArchive.stdout) as { verified: boolean; contract: { matches: boolean } };
    assert.equal(archivedJson.verified, true);
    assert.equal(archivedJson.contract.matches, true);

    await git("rm", "--quiet", ".agentic/config.json");
    await git("commit", "--quiet", "-m", "missing config");
    const missingConfig = await sha();
    const checkedMissing = await runCli([
      "task", "receipt", "check", "tmp-custom-receipt.json", "--rev", missingConfig, "--identity", identity, "--json",
    ], directory);
    assert.equal(checkedMissing.exitCode, 1, checkedMissing.stderr + checkedMissing.stdout);
    const missingJson = JSON.parse(checkedMissing.stdout) as { verified: boolean; warnings: string[]; issues: string[] };
    assert.equal(missingJson.verified, false);
    assert.ok(missingJson.warnings.some((warning) => /missing/i.test(warning) && /default taskDirectory \.tasks/.test(warning)));
    assert.ok(missingJson.issues.some((issue) => /task card is missing/i.test(issue)));

    await git("checkout", "--quiet", "-b", "invalid-config", archived);
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, taskDirectory: "../escape" }));
    await git("add", "-f", ".agentic/config.json");
    await git("commit", "--quiet", "-m", "invalid config");
    const invalid = await sha();
    const checkedInvalid = await runCli([
      "task", "receipt", "check", "tmp-custom-receipt.json", "--rev", invalid, "--identity", identity, "--json",
    ], directory);
    assert.equal(checkedInvalid.exitCode, 1, checkedInvalid.stderr + checkedInvalid.stdout);
    const invalidJson = JSON.parse(checkedInvalid.stdout) as { verified: boolean; issues: string[] };
    assert.equal(invalidJson.verified, false);
    assert.ok(invalidJson.issues.some((issue) => /invalid/i.test(issue) && /unresolved/i.test(issue)));
    await rm(receiptPath);
  });
});

test("0613-0488 CLI shell-only verification reaches verified receipt and resolves HEAD and abbreviated revisions", { timeout: 180_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd: directory }); };
    const sha = async (ref = "HEAD") => (await execFileAsync("git", ["rev-parse", ref], { cwd: directory })).stdout.trim();
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, ".gitignore"), ".agentic/\n.tasks/.apk.lock\n");
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "CLI Shell Receipt", taskDirectory: ".tasks" }));
    await writeFile(join(directory, "README.md"), "receipt\n");
    const card = [
      "# Task 0001 - Shell Receipt", "", "State: todo", "Owner: none", "Mode: maintenance", "Lane: maintenance",
      "Scope: docs", "Risk: high", "Parallel: false", "Depends on: none", "Tags: none", "",
      "## Goal", "", "Shell-only receipt.", "", "## Context files", "", "- README.md", "",
      "## Files allowed to edit", "", "- src/**", "", "## Files forbidden to edit", "", "- package.json", "",
      "## Steps", "", "1. Change source.", "", "## Acceptance criteria", "", "- It works.", "",
      "## Verification", "", '- {"id":"shell-check","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"true","evidenceRef":"docs/progress.md"}', "",
      "## Documentation updates", "", "- docs/progress.md", "", "## Notes", "", "- none", "",
    ].join("\n");
    await writeFile(join(directory, ".tasks/0001-shell.md"), card);
    await git("add", ".gitignore", "README.md", ".tasks/0001-shell.md");
    await git("add", "-f", ".agentic/config.json");
    await git("commit", "--quiet", "-m", "initial");
    for (const args of [
      ["agent", "register", "--id", "owner-a", "--platform", "opencode", "--model", "fixture"],
      ["agent", "register", "--id", "reviewer-a", "--platform", "opencode", "--model", "fixture"],
      ["claim", "0001", "--owner", "owner-a"],
    ]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
    }
    await writeFile(join(directory, "src/shell.ts"), "export const shell = true;\n");
    await git("add", "src/shell.ts");
    await git("commit", "--quiet", "-m", "candidate");
    const candidateSha = await sha();
    const expectedIdentity = await apkIdentityForPackage(resolve(dirname(freshCliPath), "../.."));
    const verified = await runCli(["task", "verify", "0001", "--owner", "owner-a", "--profile", "all"], directory);
    assert.equal(verified.exitCode, 0, verified.stderr + verified.stdout);
    const evidenceLines = (await readFile(join(directory, ".agentic/evidence.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as { taskId: string; checkId?: string; resolvedApkIdentity?: string });
    const checkEvidence = evidenceLines.find((record) => record.taskId === "0001" && record.checkId === "shell-check");
    assert.equal(checkEvidence?.resolvedApkIdentity, expectedIdentity);
    const reviewPrompt = await runCli(["review", "0001", "--reviewer", "reviewer-a", "--prompt"], directory);
    assert.equal(reviewPrompt.exitCode, 0, reviewPrompt.stderr + reviewPrompt.stdout);
    const reviewRunId = /Review run: (review-\S+)/.exec(reviewPrompt.stdout)?.[1];
    assert.ok(reviewRunId, reviewPrompt.stdout);
    const review = await runCli(["review", "0001", "--reviewer", "reviewer-a", "--review-run", reviewRunId!, "--result", "pass"], directory);
    assert.equal(review.exitCode, 0, review.stderr + review.stdout);
    const done = await runCli(["done", "0001", "--owner", "owner-a"], directory);
    assert.equal(done.exitCode, 0, done.stderr + done.stdout);
    await git("add", ".tasks/0001-shell.md");
    await git("commit", "--quiet", "-m", "done lifecycle");
    const tip = await sha();
    const exported = await runCli(["task", "receipt", "0001"], directory);
    assert.equal(exported.exitCode, 0, exported.stderr + exported.stdout);
    const receipt = JSON.parse(exported.stdout) as {
      status: string; candidate: { reviewedSha: string }; build: { status: string; identity: string | null };
    };
    assert.equal(receipt.status, "observed");
    assert.equal(receipt.candidate.reviewedSha, candidateSha);
    assert.equal(receipt.build.status, "observed");
    assert.equal(receipt.build.identity, expectedIdentity);
    const receiptPath = join(directory, "tmp-shell-receipt.json");
    await writeFile(receiptPath, exported.stdout);
    for (const rev of [tip, "HEAD", tip.slice(0, 7)]) {
      const checked = await runCli([
        "task", "receipt", "check", "tmp-shell-receipt.json", "--rev", rev, "--identity", expectedIdentity, "--json",
      ], directory);
      assert.equal(checked.exitCode, 0, `${rev}: ${checked.stderr}${checked.stdout}`);
      const checkedJson = JSON.parse(checked.stdout) as { verified: boolean; identity: { matches: boolean }; contract: { matches: boolean } };
      assert.equal(checkedJson.verified, true, rev);
      assert.equal(checkedJson.identity.matches, true, rev);
      assert.equal(checkedJson.contract.matches, true, rev);
    }
    const wrong = await runCli([
      "task", "receipt", "check", "tmp-shell-receipt.json", "--rev", "HEAD", "--identity", "other-build@9", "--json",
    ], directory);
    assert.equal(wrong.exitCode, 1, wrong.stderr + wrong.stdout);
    const wrongJson = JSON.parse(wrong.stdout) as { verified: boolean; identity: { matches: boolean } };
    assert.equal(wrongJson.verified, false);
    assert.equal(wrongJson.identity.matches, false);
    const unsupported = await runCli([
      "task", "receipt", "check", "tmp-shell-receipt.json", "--rev", "HEAD~1", "--identity", expectedIdentity, "--json",
    ], directory);
    assert.equal(unsupported.exitCode, 1, unsupported.stderr + unsupported.stdout);
    const unsupportedJson = JSON.parse(unsupported.stdout) as { verified: boolean; issues: string[] };
    assert.equal(unsupportedJson.verified, false);
    assert.ok(unsupportedJson.issues.some((issue) => /accepted|HEAD|abbreviated|local branch/i.test(issue)));
    const missingPrefix = await runCli([
      "task", "receipt", "check", "tmp-shell-receipt.json", "--rev", "deadbeef", "--identity", expectedIdentity, "--json",
    ], directory);
    assert.equal(missingPrefix.exitCode, 1, missingPrefix.stderr + missingPrefix.stdout);
    const missingPrefixJson = JSON.parse(missingPrefix.stdout) as { verified: boolean; issues: string[] };
    assert.equal(missingPrefixJson.verified, false);
    assert.ok(missingPrefixJson.issues.some((issue) => /missing or unsupported/i.test(issue)));
    assert.equal(missingPrefixJson.issues.some((issue) => /ambiguous/i.test(issue)), false);
    await rm(receiptPath);
  });
});


test("0613-0494 CLI keeps legacy dependency text readable on archived terminal cards and refuses active annotations", { timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd: directory }); };
    const task = (id: string, state: string, owner: string, depends: string) => `# Task ${id} - Legacy ${id}

State: ${state}
Owner: ${owner}
Mode: maintenance
Lane: maintenance
Scope: docs
Risk: low
Parallel: false
Depends on: ${depends}
Tags: none

## Goal

Read legacy dependency text.

## Context files

- README.md

## Files allowed to edit

- docs/progress.md

## Files forbidden to edit

- package.json

## Steps

1. Read.

## Acceptance criteria

- Works.

## Verification commands

- true

## Documentation updates

- docs/progress.md

## Notes

- Legacy.
`;
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    const legacyCard = task("0001", "done", "owner-a", "0001 (see notes)");
    const extCard = task("0002", "done", "owner-a", "ext:9");
    const activeCard = task("0003", "todo", "none", "none");
    await writeFile(join(directory, ".tasks", "archive", "0001-legacy.md"), legacyCard);
    await writeFile(join(directory, ".tasks", "archive", "0002-ext.md"), extCard);
    await writeFile(join(directory, ".tasks", "0003-active.md"), activeCard);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "legacy dependency cards");
    assert.equal(taskContractHash(parseTaskMarkdown(legacyCard)), "778a48f1dcec92930a66ca122995082a38f236141b4a7806dfcba98879f62824");
    assert.equal(taskContractHash(parseTaskMarkdown(extCard)), "10bc4a9c6e67abbad36d9f1f7e4b93a17863b3ef0a9ba3e6067f65b43d950568");
    assert.equal(taskContractHash(parseTaskMarkdown(activeCard)), "0e0f5b93d6c9f53957d08e7c2418c3d7300a4068ca143453aa819504caab20cf");
    const all = await runCli(["tasks", "--all", "--json"], directory);
    assert.equal(all.exitCode, 0, all.stderr + all.stdout);
    const rows = JSON.parse(all.stdout) as Array<{ id: string }>;
    assert.deepEqual(rows.map((row) => row.id).sort(), ["0001", "0002", "0003"]);
    const next = await runCli(["next-task"], directory);
    assert.equal(next.exitCode, 0, next.stderr + next.stdout);
    assert.match(next.stdout, /Task: 0003/);
    const registered = await runCli(["agent", "register", "--id", "owner-a", "--platform", "opencode", "--model", "fixture"], directory);
    assert.equal(registered.exitCode, 0, registered.stderr + registered.stdout);
    await writeFile(join(directory, ".tasks", "0003-active.md"), task("0003", "todo", "none", "0001:maybe"));
    const brokenAll = await runCli(["tasks", "--all"], directory);
    assert.equal(brokenAll.exitCode, 1);
    assert.match(brokenAll.stderr + brokenAll.stdout, /Invalid task file|outcome/i);
    const claimed = await runCli(["claim", "0003", "--owner", "owner-a"], directory);
    assert.equal(claimed.exitCode, 1);
    assert.match(claimed.stderr + claimed.stdout, /Invalid task file|outcome/i);
  });
});


test("0613-0499 CLI keeps other cards usable beside legacy dependency text and never selects the affected card", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initGitRepo(directory);
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd: directory }); };
    const card = (id: string, state: string, owner: string, depends: string) =>
      `# Task ${id} - Legacy ${id}\n\nState: ${state}\nOwner: ${owner}\nMode: maintenance\nLane: maintenance\nScope: docs\nRisk: low\nParallel: false\nDepends on: ${depends}\nTags: none\n\n## Goal\n\nRead legacy text.\n\n## Context files\n\n- README.md\n\n## Files allowed to edit\n\n- docs/${id}.md\n\n## Files forbidden to edit\n\n- package.json\n\n## Steps\n\n1. Read.\n\n## Acceptance criteria\n\n- Works.\n\n## Verification commands\n\n- true\n\n## Documentation updates\n\n- docs/${id}.md\n\n## Notes\n\n- Legacy.\n`;
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    await writeFile(join(directory, ".tasks/archive/0001-jira.md"), card("0001", "done", "owner-a", "jira:ABC-12"));
    await writeFile(join(directory, ".tasks/0002-canceled.md"), card("0002", "canceled", "none", "0001:maybe"));
    await writeFile(join(directory, ".tasks/archive/0007-duplicate.md"), card("0007", "done", "owner-a", "0001:qualified,0001"));
    await writeFile(join(directory, ".tasks/archive/0008-conflict.md"), card("0008", "canceled", "none", "0001:rejected,0001:qualified"));
    const active = [["0003", "0001 (see notes)"], ["0004", "ext:9"], ["0005", "a:b:c"]] as const;
    for (const [id, depends] of active) await writeFile(join(directory, `.tasks/${id}-active.md`), card(id, "todo", "none", depends));
    await writeFile(join(directory, ".tasks/0006-plain.md"), card("0006", "todo", "none", "0001"));
    await git("add", ".");
    await git("commit", "--quiet", "-m", "legacy cards");

    const all = await runCli(["tasks", "--all", "--json"], directory);
    assert.equal(all.exitCode, 0, all.stderr);
    assert.deepEqual((JSON.parse(all.stdout) as Array<{ id: string }>).map((row) => row.id).sort(), ["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0008"]);
    const next = await runCli(["next-task"], directory);
    assert.equal(next.exitCode, 0, next.stderr);
    assert.match(next.stdout, /Task: 0006/);

    const lint = JSON.parse((await runCli(["lint", "--json"], directory)).stdout) as { findings: Array<{ code: string; message: string }> };
    const missing = lint.findings.filter((finding) => finding.code === "dependency-missing").map((finding) => finding.message).join("\n");
    for (const [id, depends] of active) assert.ok(missing.includes(`Task ${id} depends on ${depends},`), missing);
    await runCli(["agent", "register", "--id", "owner-a", "--platform", "opencode", "--model", "fixture"], directory);
    const claimed = await runCli(["claim", "0006", "--owner", "owner-a"], directory);
    assert.equal(claimed.exitCode, 0, claimed.stderr);
    // No free card is left except the ones whose dependencies do not exist.
    const none = await runCli(["next-task"], directory);
    assert.doesNotMatch(none.stdout, /Task: 000[345]/);
  });
});

test("0613-0495 CLI tasks compare reports missing task directories as incomplete on both sides", { timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd: directory }); };
    const sha = async (ref = "HEAD") => (await execFileAsync("git", ["rev-parse", ref], { cwd: directory })).stdout.trim();
    const card = `# Task 0001 - Directory card

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: docs
Risk: low
Parallel: false
Depends on: none
Tags: none

## Goal

Fixture.

## Context files

- README.md

## Files allowed to edit

- docs/progress.md

## Files forbidden to edit

- package.json

## Steps

1. Fixture.

## Acceptance criteria

- Fixture.

## Verification commands

- true

## Documentation updates

- docs/progress.md

## Notes

- Fixture.
`;
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, "README.md"), "fixture\n");
    await writeFile(join(directory, "package.json"), JSON.stringify({ name: "consumer", dependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.6.12" } }));
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, taskDirectory: "work/tasks" }));
    await git("add", ".");
    await git("commit", "--quiet", "-m", "base");
    const baseSha = await sha();
    await git("checkout", "--quiet", "-b", "empty", baseSha);
    await mkdir(join(directory, "work/tasks"), { recursive: true });
    await writeFile(join(directory, "work/tasks/notes.txt"), "notes\n");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "empty dir");
    const emptySha = await sha();
    await git("branch", "empty-copy", emptySha);
    await git("checkout", "--quiet", "-b", "missing", baseSha);
    await writeFile(join(directory, "README.md"), "missing\n");
    await git("add", "README.md");
    await git("commit", "--quiet", "-m", "missing");
    const missingSha = await sha();
    await git("checkout", "--quiet", "-b", "mismatch", baseSha);
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, taskDirectory: "nonexist" }));
    await mkdir(join(directory, "work/tasks"), { recursive: true });
    await writeFile(join(directory, "work/tasks/0001-card.md"), card);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "mismatch");
    const mismatchSha = await sha();
    await git("checkout", "--quiet", "-b", "default-missing", baseSha);
    await git("rm", "--quiet", ".agentic/config.json");
    await git("commit", "--quiet", "-m", "default missing");
    const defaultMissingSha = await sha();
    await git("checkout", "--quiet", "-b", "default-exists", baseSha);
    await git("rm", "--quiet", ".agentic/config.json");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks/0001-card.md"), card);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "default exists");
    const defaultExistsSha = await sha();
    await git("branch", "default-copy", defaultExistsSha);

    const empty = await runCli([
      "tasks", "compare", "--ref", "refs/heads/empty", "--expect", emptySha,
      "--ref", "refs/heads/empty-copy", "--expect", emptySha, "--json",
    ], directory);
    assert.equal(empty.exitCode, 0, empty.stderr + empty.stdout);
    const emptyJson = JSON.parse(empty.stdout) as { complete: boolean; sources: Array<{ taskCount: number }> };
    assert.equal(emptyJson.complete, true);
    assert.equal(emptyJson.sources[0]?.taskCount, 0);

    for (const [left, leftSha, right, rightSha, expectedRef, expectedDir] of [
      ["refs/heads/missing", missingSha, "refs/heads/empty", emptySha, "refs/heads/missing", "work/tasks"],
      ["refs/heads/empty", emptySha, "refs/heads/missing", missingSha, "refs/heads/missing", "work/tasks"],
      ["refs/heads/mismatch", mismatchSha, "refs/heads/empty", emptySha, "refs/heads/mismatch", "nonexist"],
      ["refs/heads/default-missing", defaultMissingSha, "refs/heads/default-exists", defaultExistsSha, "refs/heads/default-missing", ".tasks"],
    ] as const) {
      const result = await runCli([
        "tasks", "compare", "--ref", left, "--expect", leftSha, "--ref", right, "--expect", rightSha, "--json",
      ], directory);
      assert.equal(result.exitCode, 1, `${left} vs ${right}: ${result.stderr}${result.stdout}`);
      const json = JSON.parse(result.stdout) as { complete: boolean; diagnostics: string[] };
      assert.equal(json.complete, false);
      assert.ok(json.diagnostics.some((line) => line.includes(expectedRef) && line.includes(expectedDir)), `${left} vs ${right}: ${json.diagnostics.join("; ")}`);
    }

    const defaultCompare = await runCli([
      "tasks", "compare", "--ref", "refs/heads/default-exists", "--expect", defaultExistsSha,
      "--ref", "refs/heads/default-copy", "--expect", defaultExistsSha, "--json",
    ], directory);
    assert.equal(defaultCompare.exitCode, 0, defaultCompare.stderr + defaultCompare.stdout);
    const defaultJson = JSON.parse(defaultCompare.stdout) as { complete: boolean; sources: Array<{ taskCount: number }> };
    assert.equal(defaultJson.complete, true);
    assert.equal(defaultJson.sources[0]?.taskCount, 1);
  });
});

test("0613-0496 CLI binds receipt identity to build content and resolves annotated tags", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd: directory }); };
    const sha = async (ref = "HEAD") => (await execFileAsync("git", ["rev-parse", ref], { cwd: directory })).stdout.trim();
    const sourceModule = await readFile(join(process.cwd(), "dist/core/tasks/apk-verification.js"), "utf8");
    const identities: string[] = [];
    for (const [name, marker] of [["build-a", "alpha"], ["build-b", "beta"]] as const) {
      const packageRoot = join(directory, name);
      await mkdir(join(packageRoot, "dist/core/tasks"), { recursive: true });
      await writeFile(join(packageRoot, "package.json"), JSON.stringify({ name: "agentic-project-kit", version: "0.6.13" }));
      await writeFile(join(packageRoot, "dist/core/tasks/apk-verification.js"), sourceModule);
      await writeFile(join(packageRoot, "dist/build-marker.txt"), `${marker}\n`);
      identities.push(await apkIdentityForPackage(packageRoot));
    }
    assert.notEqual(identities[0], identities[1]);

    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, ".gitignore"), ".agentic/\n.tasks/.apk.lock\n");
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "CLI Identity Receipt", taskDirectory: ".tasks" }));
    const card = [
      "# Task 0001 - Identity Receipt", "", "State: todo", "Owner: none", "Mode: maintenance", "Lane: maintenance",
      "Scope: docs", "Risk: low", "Parallel: false", "Depends on: none", "Tags: none", "",
      "## Goal", "", "Identity receipt.", "", "## Context files", "", "- README.md", "",
      "## Files allowed to edit", "", "- src/**", "", "## Files forbidden to edit", "", "- package.json", "",
      "## Steps", "", "1. Change source.", "", "## Acceptance criteria", "", "- It works.", "",
      "## Verification", "", '- {"id":"shell-check","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"true"}', "",
      "## Documentation updates", "", "- docs/progress.md", "", "## Notes", "", "- none", "",
    ].join("\n");
    await writeFile(join(directory, "README.md"), "receipt\n");
    await writeFile(join(directory, ".tasks/0001-identity.md"), card);
    await git("add", ".gitignore", "README.md", ".tasks/0001-identity.md");
    await git("add", "-f", ".agentic/config.json");
    await git("commit", "--quiet", "-m", "initial");
    for (const args of [
      ["agent", "register", "--id", "owner-a", "--platform", "opencode", "--model", "fixture"],
      ["claim", "0001", "--owner", "owner-a"],
    ]) {
      const result = await runCli(args, directory);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
    }
    await writeFile(join(directory, "src/identity.ts"), "export const identity = true;\n");
    await git("add", "src/identity.ts");
    await git("commit", "--quiet", "-m", "candidate");
    const verified = await runCli(["task", "verify", "0001", "--owner", "owner-a", "--profile", "all"], directory);
    assert.equal(verified.exitCode, 0, verified.stderr + verified.stdout);
    const candidate = await sha();
    const open = await runCli(["task", "receipt", "0001", "--candidate", candidate], directory);
    assert.equal(open.exitCode, 0, open.stderr);
    const pending = JSON.parse(open.stdout);
    assert.equal(pending.status, "unverified");
    assert.equal(pending.gate.status, "pass");
    const openPath = join(directory, "tmp-open-receipt.json");
    await writeFile(openPath, open.stdout);
    const premature = await runCli(["task", "receipt", "check", openPath, "--rev", "HEAD", "--identity", pending.build.identity, "--json"], directory);
    assert.equal(premature.exitCode, 1, premature.stdout);
    assert.match(JSON.parse(premature.stdout).issues.join(" "), /completion is not observed/);
    await rm(openPath);
    const done = await runCli(["done", "0001", "--owner", "owner-a"], directory);
    assert.equal(done.exitCode, 0, done.stderr + done.stdout);
    await git("add", ".tasks/0001-identity.md");
    await git("commit", "--quiet", "-m", "done lifecycle");
    const tip = await sha();
    const exported = await runCli(["task", "receipt", "0001"], directory);
    assert.equal(exported.exitCode, 0, exported.stderr + exported.stdout);
    const receipt = JSON.parse(exported.stdout) as { status: string; build: { status: string; identity: string | null } };
    assert.equal(receipt.status, "observed");
    assert.equal(receipt.build.status, "observed");
    const manifest = JSON.parse(await readFile(join(process.cwd(), "package.json"), "utf8")) as { version: string };
    const prefix = `agentic-project-kit@${manifest.version}:content-`;
    assert.ok((receipt.build.identity ?? "").startsWith(prefix));
    assert.match((receipt.build.identity ?? "").slice(prefix.length), /^[a-f0-9]{32}$/);
    assert.ok((receipt.build.identity ?? "").length <= 120);
    const identity = receipt.build.identity!;
    const receiptPath = join(directory, "tmp-identity-receipt.json");
    await writeFile(receiptPath, exported.stdout);
    const checked = await runCli(["task", "receipt", "check", "tmp-identity-receipt.json", "--rev", tip, "--identity", identity, "--json"], directory);
    assert.equal(checked.exitCode, 0, checked.stderr + checked.stdout);
    const wrongIdentity = identity.replace(/content-[a-f0-9]+$/, `content-${"0".repeat(32)}`);
    const wrong = await runCli(["task", "receipt", "check", "tmp-identity-receipt.json", "--rev", tip, "--identity", wrongIdentity, "--json"], directory);
    assert.equal(wrong.exitCode, 1, wrong.stderr + wrong.stdout);

    await git("tag", "-a", "v-annotated", "-m", "annotated release", tip);
    const tagged = await runCli(["task", "receipt", "check", "tmp-identity-receipt.json", "--rev", "v-annotated", "--identity", identity, "--json"], directory);
    assert.equal(tagged.exitCode, 0, tagged.stderr + tagged.stdout);
    const taggedJson = JSON.parse(tagged.stdout) as { verified: boolean; revision: { resolvedSha: string } };
    assert.equal(taggedJson.verified, true);
    assert.equal(taggedJson.revision.resolvedSha, tip);
    const branchTag = await runCli(["task", "receipt", "check", "tmp-identity-receipt.json", "--rev", tip, "--branch", "v-annotated", "--identity", identity, "--json"], directory);
    assert.equal(branchTag.exitCode, 0, branchTag.stderr + branchTag.stdout);
    const branchJson = JSON.parse(branchTag.stdout) as { verified: boolean; revision: { resolvedSha: string } };
    assert.equal(branchJson.verified, true);
    assert.equal(branchJson.revision.resolvedSha, tip);

    for (const rev of [candidate, "missing-ref"]) {
      const mismatch = await runCli(["task", "receipt", "check", receiptPath, "--rev", rev, "--branch", "v-annotated", "--identity", identity, "--json"], directory);
      assert.equal(mismatch.exitCode, 1, mismatch.stdout);
      assert.equal(JSON.parse(mismatch.stdout).revision.resolvedSha, rev === candidate ? candidate : null);
    }
    for (const args of [
      ["0001", "--candidate", ""],
      ["check", receiptPath, "--rev", tip, "--branch", "", "--identity", identity],
      ["check", receiptPath, receiptPath, "--rev", tip, "--identity", identity],
    ]) {
      const invalid = await runCli(["task", "receipt", ...args], directory);
      assert.equal(invalid.exitCode, 1, invalid.stdout);
      assert.match(invalid.stderr, /requires a value|only one receipt file/);
    }
    const aliases = await runCli(["task", "receipt", "check", receiptPath, "--rev", tip, "--revision", candidate, "--identity", identity], directory);
    assert.equal(aliases.exitCode, 1);
    assert.match(aliases.stderr, /only one revision/);

    await writeFile(join(directory, "blob.txt"), "blob\n");
    const blobSha = (await execFileAsync("git", ["hash-object", "-w", "blob.txt"], { cwd: directory })).stdout.trim();
    await git("tag", "-a", "v-blob", "-m", "blob tag", blobSha);
    const nonCommit = await runCli(["task", "receipt", "check", "tmp-identity-receipt.json", "--rev", "v-blob", "--identity", identity, "--json"], directory);
    assert.equal(nonCommit.exitCode, 1, nonCommit.stderr + nonCommit.stdout);
    const nonCommitJson = JSON.parse(nonCommit.stdout) as { verified: boolean; revision: { resolvedSha: string | null }; issues: string[] };
    assert.equal(nonCommitJson.verified, false);
    assert.equal(nonCommitJson.revision.resolvedSha, null);
    assert.ok(nonCommitJson.issues.some((issue) => /missing or unsupported/i.test(issue)));

    const legacyIdentity = `${identity.slice(0, identity.indexOf(":content-"))}:current-process`;
    const evidencePath = join(directory, ".agentic/evidence.jsonl");
    const legacyEvidence = (await readFile(evidencePath, "utf8")).split("\n").map((line) => {
      if (!line.trim()) return line;
      const record = JSON.parse(line) as Record<string, unknown>;
      if (record.taskId === "0001" && typeof record.resolvedApkIdentity === "string") record.resolvedApkIdentity = legacyIdentity;
      return JSON.stringify(record);
    }).join("\n");
    await writeFile(evidencePath, legacyEvidence, "utf8");
    const legacyExported = await runCli(["task", "receipt", "0001"], directory);
    assert.equal(legacyExported.exitCode, 0, legacyExported.stderr + legacyExported.stdout);
    const legacyReceipt = JSON.parse(legacyExported.stdout) as { build: { status: string; identity: string | null } };
    assert.equal(legacyReceipt.build.status, "unverified");
    assert.equal(legacyReceipt.build.identity, null);
    await writeFile(receiptPath, legacyExported.stdout);
    const legacyChecked = await runCli(["task", "receipt", "check", "tmp-identity-receipt.json", "--rev", tip, "--identity", legacyIdentity, "--json"], directory);
    assert.equal(legacyChecked.exitCode, 1, legacyChecked.stderr + legacyChecked.stdout);
    const legacyJson = JSON.parse(legacyChecked.stdout) as { verified: boolean; issues: string[] };
    assert.equal(legacyJson.verified, false);
    assert.ok(legacyJson.issues.some((issue) => /version-only|unavailable|unverified/i.test(issue)));
    await rm(receiptPath);
  });
});

test("0519 optional worker objection survives restart and routes repair to verification then review", { timeout: 90000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const cli = (...args: string[]) => runCli(args, directory);
    const json = async (...args: string[]) => JSON.parse((await cli(...args, "--json")).stdout);
    await git("init", "-q");
    await git("config", "user.email", "test@example.invalid");
    await git("config", "user.name", "Fixture");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const card = join(directory, ".tasks/0001-review.md");
    await writeFile(card, buildTaskMarkdown("0001", "Optional", "todo")
      .replace("Risk: low", "Risk: medium").replace("- .tasks/0001-task.md", "- file.txt").replace("- pnpm test", "- true"));
    await git("add", ".tasks/0001-review.md");
    await git("commit", "-qm", "init");
    for (const id of ["writer", "reviewer"]) {
      assert.equal((await cli("agent", "register", "--id", id, "--platform", "codex", "--model", "fixture")).exitCode, 0);
    }
    assert.equal((await cli("claim", "0001", "--owner", "writer")).exitCode, 0);
    await writeFile(join(directory, "file.txt"), "broken");
    const verify = () => cli("task", "verify", "0001", "--owner", "writer", "--profile", "all");
    const gate = () => json("task", "gate", "0001");
    assert.equal((await verify()).exitCode, 0);
    assert.equal((await gate()).passed, true);
    const review = await json("work", "0001", "--owner", "reviewer", "--role", "review", "--target", "codex");
    assert.equal((await gate()).passed, true); // Issuance or a lost reply alone supplies no verdict.
    const result = await json("work", "result", "0001", "--owner", "reviewer", "--run-id", review.runId,
      "--role", "review", "--status", "changes_requested", "--reason", "Fix file.", "--finding", "Fix file.");
    assert.equal(result.nextRole, "fix");
    const blocked = await gate();
    assert.equal(blocked.reviewVerdict, "changes_requested");
    assert.equal(blocked.nextRole, "fix");
    assert.equal(blocked.passed, false);
    assert.equal((await cli("done", "0001", "--owner", "writer")).exitCode, 1);
    assert.match(await readFile(card, "utf8"), /State: review/);
    const fix = await json("work", "0001", "--owner", "writer", "--target", "codex");
    assert.equal(fix.workerPackage.handoff.fromRunId, review.runId);
    await writeFile(join(directory, "file.txt"), "fixed");
    const fixed = await json("work", "result", "0001", "--owner", "writer", "--run-id", fix.runId,
      "--role", "fix", "--status", "completed");
    assert.equal(fixed.nextRole, "verify");
    assert.equal((await verify()).exitCode, 0);
    assert.equal((await gate()).nextRole, "review");
    assert.equal((await cli("done", "0001", "--owner", "writer")).exitCode, 1);
  });
});

test("0520 explicit independent review from inspection through worker repair and receipt", { timeout: 120000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const cli = (...args: string[]) => runCli(args, directory);
    const json = async (...args: string[]) => JSON.parse((await cli(...args, "--json")).stdout);
    const id = "0001";
    await git("init", "-q");
    await git("config", "user.email", "test@example.invalid");
    await git("config", "user.name", "Fixture");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, projectName: "Explicit" }));
    await writeFile(join(directory, ".gitignore"), ".agentic/*\n!.agentic/config.json\n.tasks/.apk.lock\n");
    const task = (taskId: string, tags: string) => buildTaskMarkdown(taskId, "Review", "todo")
      .replace("Risk: low", "Risk: medium").replace("Tags: none", "Tags: " + tags)
      .replace(`- .tasks/${taskId}-task.md`, "- sample.txt").replace("- pnpm test", "- true");
    await writeFile(join(directory, ".tasks/0001-review.md"), task(id, "INTERACTIVE,review-independent"));
    await writeFile(join(directory, ".tasks/0002-control.md"), task("0002", "INTERACTIVE"));
    await git("add", ".gitignore", ".agentic/config.json", ".tasks");
    await git("commit", "-qm", "fixture");
    const view = await json("tasks", "inspect", "--all", "--include", "policy");
    assert.ok(view.complete);
    const [tagged, control] = view.tasks;
    assert.equal(control.policy.requirements.assurance, "self-check");
    assert.equal(control.policy.requirements.independentReview, false);
    assert.equal(tagged.policy.risk, "medium");
    assert.equal(tagged.policy.requirements.independentReview, true);
    assert.equal(tagged.policy.requirements.reviewLevel, "independent");
    assert.equal(tagged.policy.requirements.assurance, "independent");
    for (const actor of ["writer", "inspector"]) {
      assert.equal((await cli("agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture")).exitCode, 0);
    }
    const gate = () => json("task", "gate", id);
    const work = (actor: string) => json("work", id, "--owner", actor, "--target", "codex");
    const done = () => cli("done", id, "--owner", "writer");
    const commit = async (content: string) => {
      await writeFile(join(directory, "sample.txt"), content);
      await git("add", "sample.txt");
      await git("commit", "-qm", content);
      assert.equal((await cli("task", "verify", id, "--owner", "writer", "--profile", "all")).exitCode, 0);
    };
    const verdict = async (status: string) => {
      const pkg = await work("inspector");
      assert.equal(pkg.workerPackage.role, "review");
      return json("work", "result", id, "--run-id", pkg.runId, "--owner", "inspector", "--role", "review",
        "--status", status, ...(status === "completed" ? [] : ["--reason", "Fix sample.", "--finding", "Fix sample."]));
    };
    assert.equal((await cli("claim", id, "--owner", "writer")).exitCode, 0);
    assert.equal((await gate()).nextRole, "verify");
    await commit("first");
    const pending = await gate();
    assert.deepEqual(pending.policy, tagged.policy);
    assert.ok(pending.policy.requirements.assuranceTriggers.some((trigger: { id: string; raisesTo: string }) =>
      trigger.id === "review-independent" && trigger.raisesTo === "independent"));
    assert.equal(pending.nextRole, "review");
    assert.equal((await done()).exitCode, 1);
    assert.equal((await cli("work", id, "--owner", "writer", "--role", "review", "--target", "codex")).exitCode, 1);
    assert.equal((await verdict("completed")).evidence.assuranceLevel, "independent");
    assert.equal((await gate()).passed, true);
    await commit("changed");
    assert.equal((await gate()).nextRole, "review");
    assert.equal((await done()).exitCode, 1);
    const rejection = await verdict("changes_requested");
    assert.equal(rejection.nextRole, "fix");
    assert.equal((await gate()).nextRole, "fix");
    const fix = await work("writer");
    assert.equal(fix.workerPackage.handoff.fromRunId, rejection.result.runId);
    await commit("repair");
    const fixed = await json("work", "result", id, "--run-id", fix.runId, "--owner", "writer", "--role", "fix", "--status", "completed");
    assert.equal(fixed.nextRole, "review");
    await verdict("completed");
    assert.equal((await done()).exitCode, 0);
    await git("add", ".tasks/0001-review.md");
    await git("commit", "-qm", "lifecycle");
    assert.equal((await gate()).passed, true);
    const receipt = JSON.parse((await cli("task", "receipt", id)).stdout);
    assert.equal(receipt.status, "observed");
    assert.equal(receipt.review.level, "independent");
    assert.equal(receipt.review.status, "pass");
  });
});

test("0537 capacity cleanup requires a specific target and excludes single-workspace operations", async () => {
  await withTempDirectory(async directory => {
    await initGitRepo(directory);
    const args = ["workspaces", "cleanup", "--at-capacity"];
    for (const rest of [[], ["ws-one"], ["--rollback"], ["--apply", "--apply"], ["--expect-proof", "a".repeat(64)]]) {
      const result = await runCli([...args, ...(rest.length ? ["--target", "master"] : []), ...rest], directory);
      assert.equal(result.exitCode, 1);
    }
    const target = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    const result = await runCli([...args, "--target", target, "--local-reboot", "--json"], directory);
    assert.equal(result.exitCode, 0, result.stderr);
    const data = JSON.parse(result.stdout);
    assert.equal(data.apply, false);
    assert.equal(data.before, 1);
    assert.equal(data.after, 1);
    assert.deepEqual(data.steps, []);
  });
});

for (const epoch of [false, true]) {
  test(`0535 moved objection routes to review through CLI, epoch=${epoch}`, { timeout: 180000 }, async () => {
    await withTempDirectory(async directory => {
      await initGitRepo(directory);
      let cwd = directory;
      const id = "0001";
      const card = ".tasks/0001-review.md";
      const git = async (...args: string[]) => (await execFileAsync("git", args, { cwd })).stdout.trim();
      const cli = async (...args: string[]) => {
        const result = await runCli(args, cwd);
        assert.equal(result.exitCode, 0, result.stderr || result.stdout);
        return result.stdout;
      };
      const json = async (...args: string[]) => JSON.parse(await cli(...args, "--json"));
      const verify = () => cli("task", "verify", id, "--owner", "writer", "--profile", "all");
      const verdict = async (status: string) => {
        const pkg = await json("work", id, "--owner", "inspector", "--role", "review", "--target", "codex");
        const result = await runCli(["work", "result", id, "--owner", "inspector", "--run-id", pkg.runId, "--role", "review",
          "--status", status, "--reason", status === "completed" ? "advisory: Checked sample." : "Repair sample.", ...(status === "changes_requested" ? ["--finding", "Fix sample."] : []), "--json"], cwd);
        assert.equal(result.exitCode, status === "completed" ? 0 : 1, result.stderr);
        return JSON.parse(result.stdout);
      };
      await mkdir(join(directory, ".tasks"));
      await writeFile(join(directory, card), buildTaskMarkdown(id, "Review", epoch ? "blocked" : "todo")
        .replace("Risk: low", "Risk: medium").replace("- .tasks/0001-task.md", "- sample.txt").replace("- pnpm test", "- true"));
      await git("add", card);
      await git("commit", "-qm", "initial");
      for (const actor of ["writer", "inspector", "editor"]) {
        await cli("agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture");
      }
      const claim = () => cli("claim", id, "--owner", "writer");
      if (epoch) {
        await cli("release", id, "--owner", "writer");
        await git("add", card);
        await git("commit", "-qm", "open initially blocked task");
      }
      const base = await git("rev-parse", "HEAD");
      if (epoch) {
        await cli("block", id, "--owner", "writer", "--reason", "Pause before first claim");
        await cli("release", id, "--owner", "inspector");
      }
      await claim();
      if (!epoch) {
        await cli("release", id, "--owner", "writer");
        await cli("block", id, "--owner", "writer", "--reason", "independent review fail (test issue)");
        await cli("release", id, "--owner", "writer");
        await claim();
      }
      await writeFile(join(cwd, "sample.txt"), "original");
      await git("add", "sample.txt");
      await git("commit", "-qm", "candidate");
      const candidate = await git("rev-parse", "HEAD");
      await verify();
      assert.equal((await json("task", "gate", id)).passed, true);
      await cli("review", id, "--owner", "writer", "--reason", "independent review fail (timeout)");
      assert.equal((await verdict("changes_requested")).nextRole, "fix");
      if (epoch) await cli("block", id, "--owner", "writer", "--reason", "Pause before repair");
      await cli("release", id, "--owner", "writer");
      if (epoch) {
        const moved = join(directory, ".apk-workspaces", "moved");
        await git("worktree", "add", "-qb", "moved", moved, base);
        cwd = moved;
        await claim();
        await git("add", card);
        await git("commit", "-qm", "claim");
        await git("cherry-pick", candidate);
        await cli("task", "epoch", id, "--owner", "writer", "--reason", "Exercise moved candidate");
      } else {
        const prepared = await json("workspaces", "prepare", "--task", id, "--owner", "editor");
        assert.equal(prepared.claimed, true);
        cwd = prepared.checkoutPath;
        await git("add", card);
        await git("commit", "-qm", "claim");
        const recovered = await json("task", "recover", id, "--from-owner", "editor", "--to-owner", "writer",
          "--actor", "operator-fixture", "--reason", "Transfer the destination before the resolving pass", "--apply");
        assert.equal(recovered.applied, true);
        await git("add", card);
        await git("commit", "-qm", "transferred claim");
      }
      // Exercise the nonempty unclaimed fallback without disturbing the source.
      const destination = join(cwd, ".agentic/task-baselines.jsonl");
      const baseline = await readFile(destination);
      await rm(destination);
      await writeFile(join(cwd, "sample.txt"), "pending repair");
      await verify();
      const unclaimed = JSON.parse((await runCli(["task", "gate", id, "--json"], cwd)).stdout);
      assert.equal(unclaimed.passed, false);
      assert.match(unclaimed.blockers.join(" "), /cannot prove linked review history/i);
      assert.equal((await runCli(["done", id, "--owner", "writer"], cwd)).exitCode, 1);
      await writeFile(destination, baseline);
      await writeFile(join(cwd, "sample.txt"), "original");
      await verify();
      const blocked = JSON.parse((await runCli(["task", "gate", id, "--json"], cwd)).stdout);
      assert.equal(blocked.passed, false);
      assert.equal(blocked.nextRole, "review");
      assert.equal(blocked.reviewVerdict, "changes_requested");
      assert.match(blocked.blockers.join(" "), /objection/i);
      assert.equal((await runCli(["done", id, "--owner", "writer"], cwd)).exitCode, 1);
      assert.doesNotMatch(await readFile(join(cwd, ".agentic/evidence.jsonl"), "utf8"), /"type":"completion"/);
      // The independent result audit survives even if both source journals disappear.
      const lost = [".agentic/evidence.jsonl", ".agentic/task-baselines.jsonl"].map(file => join(directory, file));
      const saved = await Promise.all(lost.map(file => readFile(file)));
      const runs = join(directory, ".agentic/runs");
      const paths = (await readdir(runs)).filter(file => file.endsWith("_inspector.jsonl"));
      const shards = await Promise.all(paths.map(file => readFile(join(runs, file), "utf8")));
      const resultShard = shards.findIndex(text => text.includes("independent review changes_requested"));
      assert.ok(resultShard >= 0);
      const auditPath = join(runs, paths[resultShard]);
      const events = shards[resultShard].trim().split("\n").map(line => JSON.parse(line));
      await writeFile(auditPath, events.filter(event => event.event !== "review").map(event => JSON.stringify(event)).join("\n") + "\n");
      for (const key of ["reviewer", "gateEligible", "type"]) {
        const damaged = saved[0].toString().trim().split("\n").map(line => {
          const row = JSON.parse(line);
          if (row.type === "review") {
            if (key === "type") row.type = "report";
            else delete row[key];
          }
          return JSON.stringify(row);
        });
        await writeFile(lost[0], damaged.join("\n") + "\n");
        const invalid = JSON.parse((await runCli(["task", "gate", id, "--json"], cwd)).stdout);
        assert.equal(invalid.passed, false);
        assert.match(invalid.blockers.join(" "), /linked review history is incomplete/i);
        assert.equal((await runCli(["done", id, "--owner", "writer"], cwd)).exitCode, 1);
      }
      for (const file of lost) await rm(file);
      for (const damage of [
        { runId: undefined }, { event: undefined }, { event: "unknown" }, { outcome: "error" }, { task: undefined },
        { task: undefined, agent: undefined }, { runId: undefined, reason: undefined },
        { event: undefined, reason: undefined }, { task: undefined, runId: undefined },
      ]) {
        await writeFile(auditPath, events.map(event =>
          JSON.stringify(event.event === "review" ? { ...event, ...damage } : event)).join("\n") + "\n");
        const partial = JSON.parse((await runCli(["task", "gate", id, "--json"], cwd)).stdout);
        assert.equal(partial.passed, false);
        assert.match(partial.blockers.join(" "), /linked review history is incomplete/i);
        assert.equal((await runCli(["done", id, "--owner", "writer"], cwd)).exitCode, 1);
      }
      await writeFile(auditPath, shards[resultShard]);
      const incomplete = JSON.parse((await runCli(["task", "gate", id, "--json"], cwd)).stdout);
      assert.equal(incomplete.passed, false);
      assert.match(incomplete.blockers.join(" "), /linked review history is incomplete/i);
      assert.equal((await runCli(["done", id, "--owner", "writer"], cwd)).exitCode, 1);
      assert.doesNotMatch(await readFile(join(cwd, ".agentic/evidence.jsonl"), "utf8"), /"type":"completion"/);
      for (const [i, file] of lost.entries()) await writeFile(file, saved[i]);
      if (epoch) {
        await writeFile(join(cwd, "sample.txt"), "fixed");
        await git("add", "sample.txt");
        await git("commit", "-qm", "fixed");
        // Losing the initial blocked snapshot cannot be excused by a
        // release at a later commit where the same task was already todo.
        const records = saved[1].toString().trim().split("\n");
        assert.equal(JSON.parse(records[0]).phase, "release");
        records[0] = JSON.stringify({ ...JSON.parse(records[0]), headSha: base });
        await writeFile(lost[1], records.join("\n") + "\n");
        const invalid = await runCli(["task", "verify", id, "--owner", "writer", "--profile", "all"], cwd);
        assert.equal(invalid.exitCode, 1);
        assert.match(invalid.stdout + invalid.stderr, /ambiguous lifecycle/i);
        await writeFile(lost[1], saved[1]);
        await verify();
      }
      const pass = await verdict("completed");
      await cli("done", id, "--owner", "writer");
      await git("add", card);
      await git("commit", "-qm", "lifecycle");
      const replay = await json("task", "gate", id);
      assert.equal(replay.review.evidenceId, pass.evidence.id);
      assert.ok(replay.evidenceIds.includes(pass.evidence.id));
      const receipt = JSON.parse(await cli("task", "receipt", id));
      assert.equal(receipt.review.status, "pass");
      assert.equal(receipt.review.reviewedSha, pass.evidence.subject.headSha);
      assert.equal(receipt.status, "observed");
    });
  });
}

for (const objected of [false, true]) {
  test(`0535 preserved source snapshots retain a single history, objection=${objected}`, { timeout: 180000 }, async () => {
    await withTempDirectory(async primary => {
      await initGitRepo(primary);
      let cwd = primary;
      const id = "0001";
      const card = ".tasks/0001-preserve.md";
      const git = async (...args: string[]) => (await execFileAsync("git", args, { cwd })).stdout.trim();
      const cli = async (...args: string[]) => {
        const result = await runCli(args, cwd);
        assert.equal(result.exitCode, 0, result.stderr || result.stdout);
        return result.stdout;
      };
      const json = async (...args: string[]) => JSON.parse(await cli(...args, "--json"));
      const verify = (owner: string) => cli("task", "verify", id, "--owner", owner, "--profile", "all");
      const commit = async (file: string) => {
        await git("add", file);
        await git("commit", "-qm", file);
        return git("rev-parse", "HEAD");
      };
      await mkdir(join(primary, ".tasks"));
      await writeFile(join(primary, card), buildTaskMarkdown(id, "Preserve", "todo")
        .replace("Risk: low", "Risk: medium").replace("- .tasks/0001-task.md", "- sample.txt").replace("- pnpm test", "- true"));
      await commit(card);
      for (const actor of ["writer", "inspector", "editor"]) {
        await cli("agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture");
      }
      const prepared = await json("workspaces", "prepare", "--task", id, "--owner", "writer");
      assert.equal(prepared.claimed, true);
      cwd = prepared.checkoutPath;
      await writeFile(join(cwd, "sample.txt"), "original");
      const original = await commit("sample.txt");
      await verify("writer");
      if (objected) {
        const pkg = await json("work", id, "--owner", "inspector", "--role", "review", "--target", "codex");
        const result = await runCli(["work", "result", id, "--owner", "inspector", "--run-id", pkg.runId,
          "--role", "review", "--status", "failed", "--reason", "Repair sample.", "--json"], cwd);
        assert.equal(JSON.parse(result.stdout).evidence.result, "fail");
      }
      const preserve = async () => {
        cwd = primary;
        const result = await json("workspaces", "preserve", prepared.workspace.id, "--apply");
        assert.equal(result.applied, true);
        cwd = prepared.checkoutPath;
      };
      await preserve(); // A prefix ending at the claim.
      await cli("release", id, "--owner", "writer");
      if (objected) await preserve(); // An exact copy of the released source.
      cwd = primary;
      await cli("claim", id, "--owner", "inspector");
      await commit(card);
      await git("cherry-pick", original);
      await cli("task", "epoch", id, "--owner", "inspector", "--reason", "Check preserved sources.");
      await verify("inspector");
      if (objected) {
        const blocked = JSON.parse((await runCli(["task", "gate", id, "--json"], cwd)).stdout);
        assert.equal(blocked.reviewVerdict, "fail");
        assert.equal(blocked.passed, false);
        assert.equal((await runCli(["done", id, "--owner", "inspector"], cwd)).exitCode, 1);
        await writeFile(join(cwd, "sample.txt"), "repaired");
        await commit("sample.txt");
        await verify("inspector");
        const pkg = await json("work", id, "--owner", "editor", "--role", "review", "--target", "codex");
        const pass = await json("work", "result", id, "--owner", "editor", "--run-id", pkg.runId,
          "--role", "review", "--status", "completed", "--reason", "advisory: Checked repair.");
        assert.equal(pass.evidence.result, "pass");
        assert.equal((await json("task", "gate", id)).review.evidenceId, pass.evidence.id);
      } else {
        await cli("review", id, "--owner", "inspector");
      }
      await cli("done", id, "--owner", "inspector");
      await commit(card);
      assert.equal((await json("task", "gate", id)).passed, true);
      const receipt = JSON.parse(await cli("task", "receipt", id));
      assert.equal(receipt.status, "observed");
      assert.equal(receipt.review.status, objected ? "pass" : "not-required");
    });
  });
}

// A disposable consumer of public replies. This deliberately narrow profile
// admits Git, one required check and one independent review, without resources.
// The field lists are independent of the producer's types and serializers.
function adapterKeys(value: unknown, required: string, optional = "") {
  assert.ok(value && typeof value === "object" && !Array.isArray(value), "expected object");
  const keys = required.split(" ");
  const allowed = new Set([...keys, ...optional.split(" ").filter(Boolean)]);
  for (const key of keys) assert.ok(Object.hasOwn(value, key), `missing field ${key}`);
  for (const key of Object.keys(value)) assert.ok(allowed.has(key), `unsupported field ${key}`);
}

function adapterJson(text: string) {
  assert.ok(Buffer.byteLength(text) <= 1024 * 1024, "reply exceeds adapter limit");
  return JSON.parse(text);
}

const adapterIdentity = ["repository", "headSha", "baselineId", "candidateId", "worktreeId"] as const;
function adapterSubject(actual: Record<string, unknown>, expected?: Record<string, unknown>, unclaimed = false) {
  assert.equal(actual.repository, "git");
  for (const key of adapterIdentity) {
    const value = actual[key];
    assert.ok(typeof value === "string" && value.length > 0, key);
    if (unclaimed && key === "baselineId") assert.equal(value, `unclaimed:${actual.headSha}`);
    else if (key !== "repository") assert.match(value, key === "headSha"
      ? /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/ : new RegExp(`^${key.slice(0, -2)}:[a-f0-9]{64}$`));
    if (expected) assert.equal(value, expected[key], `stale ${key}`);
  }
}

// Select the policy locally, before trusting the producer's description.
function adapterPolicy(policy: {
  taskId: string; blockers: unknown[]; classifications: string[];
  requirements: {
    assurance: string; reviewLevel: string; independentReview: boolean;
    assuranceTriggers: { id: string; raisesTo: string }[];
  };
}, id: string, profile: "current" | "0392") {
  assert.equal(policy.taskId, id);
  assert.deepEqual(policy.blockers, []);
  const current = profile === "current";
  const tag = current ? "review-independent" : "invariant";
  assert.deepEqual(policy.classifications, ["INTERACTIVE", tag]);
  const requirements = policy.requirements;
  assert.equal(requirements.independentReview, true);
  assert.equal(requirements.reviewLevel, current ? "independent" : "lightweight");
  assert.equal(requirements.assurance, current ? "independent" : "fresh-context");
  assert.ok(requirements.assuranceTriggers.some(trigger =>
    trigger.id === (current ? tag : "invariant-change") && trigger.raisesTo === requirements.assurance));
}

function adapterGate(reply: CliResult, id: string, expected?: Record<string, unknown>, profile: "current" | "0392" = "current") {
  const g = adapterJson(reply.stdout);
  adapterKeys(g, "protocol taskId state passed subject changedFiles outOfScopeFiles forbiddenTouchedFiles policy dependencies "
    + "verification review evidenceIds blockers diagnostics comparisonKnown evidenceRequiredAtDone resourceUsageAtEval nextRole reviewVerdict",
  "attribution");
  assert.equal(g.protocol, "apk-task-gate-v1");
  assert.equal(g.taskId, id);
  assert.equal(typeof g.passed, "boolean");
  assert.equal(reply.exitCode, g.passed ? 0 : 1);
  assert.ok([null, "implement", "verify", "review", "fix"].includes(g.nextRole));
  assert.ok([null, "pass", "fail", "changes_requested"].includes(g.reviewVerdict));
  assert.ok(Array.isArray(g.blockers) && Array.isArray(g.evidenceIds) && Array.isArray(g.verification));
  assert.equal(g.blockers.length === 0, g.passed);
  adapterKeys(g.subject, "taskId " + adapterIdentity.join(" ") + (g.state === "done" ? " runId" : ""));
  assert.equal(g.subject.taskId, id);
  const held = g.state === "blocked" && !g.passed;
  adapterSubject(g.subject, expected, held || (g.state === "todo" && !g.passed));
  if (!held) adapterPolicy(g.policy, id, profile);
  if (g.passed) {
    assert.equal(g.nextRole, null);
    assert.ok(["review", "done"].includes(g.state));
    if (g.state === "review") {
      assert.equal(g.attribution?.lineageStatus, "clean");
      assert.equal(g.attribution.baselineId, g.subject.baselineId);
      assert.deepEqual(g.attribution.attributedFiles, g.changedFiles);
    } else {
      assert.match(g.subject.runId, /^completion-.+/);
    }
    assert.deepEqual(g.dependencies, []);
    assert.equal(g.review.reviewer, "inspector");
    assert.equal(g.comparisonKnown, true);
    assert.deepEqual(g.forbiddenTouchedFiles, []);
    assert.deepEqual(g.outOfScopeFiles, []);
    adapterKeys(g.review, "freshness reason budget evidenceId reviewer outcome");
    assert.equal(g.reviewVerdict, "pass");
    assert.equal(g.review.outcome, "pass");
    assert.equal(g.review.freshness, "current");
    assert.equal(g.verification.length, 1);
    const [check] = g.verification;
    adapterKeys(check, "checkId required result freshness evidenceId reason");
    assert.equal(check.required, true);
    assert.equal(check.result, "pass");
    assert.equal(check.freshness, "current");
    assert.deepEqual(g.evidenceIds, [check.evidenceId, g.review.evidenceId]);
    assert.notEqual(check.evidenceId, g.review.evidenceId);
    for (const key of g.evidenceIds) assert.match(key, /^evidence-.+/);
  }
  return g;
}

function adapterPackage(text: string, id: string, role: string, runId: string) {
  const pkg = adapterJson(text);
  adapterKeys(pkg, "protocol contractSnapshot task role context constraints outputExpectations provenance"
    + (role === "review" ? " review" : role === "fix" ? " handoff" : ""));
  assert.equal(pkg.protocol, "apk-worker-v1");
  assert.equal(pkg.role, role);
  assert.equal(pkg.task.id, id);
  adapterKeys(pkg.task, "id title goal");
  adapterKeys(pkg.context, "level files");
  adapterKeys(pkg.constraints, "allowedFiles forbiddenFiles acceptanceCriteria verification");
  adapterKeys(pkg.outputExpectations, "requiredFields evidence reviewFindings reason");
  for (const text of [pkg.contractSnapshot, pkg.task.title, pkg.task.goal]) {
    assert.ok(typeof text === "string" && text.trim());
  }
  assert.ok([1, 2, 3].includes(pkg.context.level));
  assert.equal(pkg.outputExpectations.reviewFindings, role === "review");
  assert.equal(pkg.outputExpectations.reason, true);
  for (const list of [pkg.context.files, ...Object.values(pkg.constraints), pkg.outputExpectations.evidence]) {
    assert.ok(Array.isArray(list) && list.every(item => typeof item === "string" && item.trim()));
  }
  assert.deepEqual(pkg.outputExpectations.requiredFields, ["taskId", "role", "runId", "status"], "incompatible required result fields");
  adapterKeys(pkg.provenance, "runId " + adapterIdentity.join(" "));
  assert.match(runId, /^work-.+/);
  assert.equal(pkg.provenance.runId, runId);
  adapterSubject(pkg.provenance);
  if (role === "review") {
    adapterKeys(pkg.review, "reviewRunId taskId reviewer changedFiles " + adapterIdentity.join(" "));
    assert.equal(pkg.review.reviewRunId, runId);
    assert.equal(pkg.review.taskId, id);
    assert.equal(pkg.review.reviewer, "inspector");
    assert.deepEqual(pkg.review.changedFiles, pkg.constraints.allowedFiles);
    adapterSubject(pkg.review, pkg.provenance);
  }
  if (role === "fix") {
    adapterKeys(pkg.handoff, "fromRunId fromRole status findings", "reason");
    assert.equal(pkg.handoff.fromRole, "review");
    assert.equal(pkg.handoff.status, "changes_requested");
    assert.match(pkg.handoff.fromRunId, /^work-.+/);
    assert.ok(Array.isArray(pkg.handoff.findings) && pkg.handoff.findings.length > 0);
    for (const finding of pkg.handoff.findings) adapterNote(finding);
    if (Object.hasOwn(pkg.handoff, "reason")) adapterNote(pkg.handoff.reason);
  }
  return pkg;
}

function adapterNote(note: unknown, advisoryOnly = false) {
  assert.ok(typeof note === "string" && note.trim() && note.length <= 320);
  assert.doesNotMatch(note, /[\r\n\u0085\u2028\u2029]/u);
  if (advisoryOnly) assert.match(note.trim(), /^advisory: +\S/u);
}

function adapterResult(text: string, id: string, role: string, runId: string) {
  const result = adapterJson(text);
  adapterKeys(result, "protocol taskId role runId status", "reviewFindings reason commitIds");
  assert.equal(result.protocol, "apk-worker-v1");
  assert.equal(result.taskId, id);
  assert.equal(result.role, role);
  assert.equal(result.runId, runId);
  assert.ok(["completed", "changes_requested", "failed"].includes(result.status));
  const advisoryOnly = role === "review" && result.status === "completed";
  if (result.status !== "completed" || Object.hasOwn(result, "reason")) adapterNote(result.reason, advisoryOnly);
  if (Object.hasOwn(result, "reviewFindings")) {
    assert.ok(Array.isArray(result.reviewFindings) && result.reviewFindings.length <= 32);
    for (const note of result.reviewFindings) adapterNote(note, advisoryOnly);
  }
  if (Object.hasOwn(result, "commitIds")) {
    assert.ok(Array.isArray(result.commitIds) && result.commitIds.length <= 64);
    for (const sha of result.commitIds) assert.match(sha, /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  }
  return result;
}

test("0394 optional self-report stays informational through the public CLI", { timeout: 120000 }, async () => {
  await withTempDirectory(async cwd => {
    await initGitRepo(cwd);
    const id = "0001";
    const card = ".tasks/0001-worker.md";
    const git = async (...args: string[]) => (await execFileAsync("git", args, { cwd })).stdout.trim();
    const call = async (code: number, ...args: string[]) => {
      const reply = await runCli(args, cwd);
      assert.equal(reply.exitCode, code, reply.stderr || reply.stdout);
      return reply;
    };
    const json = async (code: number, ...args: string[]) => adapterJson((await call(code, ...args, "--json")).stdout);
    const journal = () => readFile(join(cwd, ".agentic/evidence.jsonl"), "utf8");
    await mkdir(join(cwd, ".tasks"));
    await writeFile(join(cwd, card), buildTaskMarkdown(id, "Worker", "todo")
      .replace("Risk: low", "Risk: medium").replace("Tags: none", "Tags: INTERACTIVE,review-independent")
      .replace("- .tasks/0001-task.md", "- output.txt").replace("- pnpm test", "- grep -qx hello output.txt"));
    await git("add", card);
    await git("commit", "-qm", "card");
    for (const actor of ["writer", "inspector"]) {
      await call(0, "agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture");
    }
    const issue = async (role: string, actor = "writer", reviewed = true) => {
      const issued = await json(0, "work", id, "--role", role, "--owner", actor, "--target", "codex");
      // The 0521 reader models a fix issued from a review, its only consumer path.
      if (role !== "fix" || reviewed) adapterPackage(JSON.stringify(issued.workerPackage), id, role, issued.runId);
      assert.doesNotMatch(JSON.stringify(issued), /self-?report/i);
      return issued.runId as string;
    };
    const submit = (role: string, runId: string, extra: object, actor = "writer") => ["work", "result", id, "--owner", actor,
      "--result-json", JSON.stringify({ protocol: "apk-worker-v1", taskId: id, role, runId, status: "completed", ...extra })];
    const selfReport = { protocol: "apk-self-report-v1", criteria: ["Claims every criterion is met."],
      checks: ["Claims the tests pass."], doubts: ["Second line may be wrong."] };
    const saved = (runId: string) => join(cwd, ".agentic/sessions/work", id, runId, "self-report.json");

    const handoff = async (runId: string) => JSON.parse(
      await readFile(join(cwd, ".agentic/sessions/work", id, runId, "package.json"), "utf8")).handoff;

    // A failed run hands over its reason only. Its own claims never become findings.
    const attempt = await issue("implement");
    const failed = await json(1, ...submit("implement", attempt, { status: "failed", reason: "Blocked by setup.", selfReport }));
    assert.deepEqual(failed.result.selfReport, selfReport);
    await call(0, "review", id, "--owner", "writer");
    const first = await issue("fix", "writer", false);
    assert.deepEqual(await handoff(first), { fromRunId: attempt, fromRole: "implement", status: "failed",
      findings: ["Blocked by setup."], reason: "Blocked by setup." });
    const initial = await journal();
    await writeFile(join(cwd, "output.txt"), "hello\n");
    await git("add", "output.txt");
    await git("commit", "-qm", "output");
    for (const bad of [{ ...selfReport, verdict: "pass" }, { ...selfReport, risks: ["x".repeat(321)] }, "pass"]) {
      assert.match((await call(1, ...submit("fix", first, { selfReport: bad }))).stderr, /selfReport/);
    }
    assert.equal(await journal(), initial);
    await assert.rejects(readFile(saved(first)), /ENOENT/);
    // The same run accepts a corrected result after a rejected block.
    const shown = (await call(0, ...submit("fix", first, { selfReport }))).stdout;
    assert.match(shown, /Self-report \(author claims, not verified, no review credit\):/);
    assert.match(shown, /doubts:\n {4}- Second line may be wrong\./);
    const file = JSON.parse(await readFile(saved(first), "utf8"));
    const row = JSON.parse((await journal()).trim().split("\n").at(-1)!);
    assert.equal(file.evidenceId, row.id);
    assert.equal(file.verified, false);
    assert.deepEqual(file.subject, row.subject);
    assert.deepEqual(file.doubts, selfReport.doubts);
    assert.equal(row.gateEligible, false);
    assert.doesNotMatch(await journal(), /self-?report|Claims|Second line/i);
    await call(1, ...submit("fix", first, { selfReport }));

    // A report claiming success cannot replace checks or the reviewer.
    const claimed = adapterGate(await runCli(["task", "gate", id, "--json"], cwd), id);
    assert.equal(claimed.passed, false);
    assert.equal(claimed.nextRole, "verify");
    assert.equal(claimed.reviewVerdict, null);
    await call(1, "done", id, "--owner", "writer");
    await call(0, "task", "verify", id, "--owner", "writer", "--profile", "all");
    assert.equal(adapterGate(await runCli(["task", "gate", id, "--json"], cwd), id).nextRole, "review");
    await call(1, "done", id, "--owner", "writer");
    await call(1, "work", id, "--role", "review", "--owner", "writer", "--target", "codex");
    const review = await issue("review", "inspector");
    const before = await journal();
    assert.match((await call(1, ...submit("review", review, { selfReport }, "inspector"))).stderr, /unsupported review verdict/);
    assert.equal(await journal(), before);
    await call(1, ...submit("review", review, { status: "changes_requested", reason: "Check again." }, "inspector"));

    // The next fixer gets the objection, and an occupied report path
    // cannot spoil its accepted result.
    const plain = await issue("fix");
    assert.deepEqual((await handoff(plain)).findings, ["Check again."]);
    await writeFile(join(cwd, "output.txt"), "hello\nhello\n");
    await git("add", "output.txt");
    await git("commit", "-qm", "again");
    await mkdir(saved(plain));
    const unsaved = (await call(0, ...submit("fix", plain, { selfReport }))).stdout;
    assert.match(unsaved, /Not saved\. The worker result above is recorded; do not submit it again\./);
    assert.equal((await journal()).split("\n").filter(line => line.includes(plain)).length, 1);
  });
});

test("0395 typed findings keep a repeated blocker linked across candidates", { timeout: 180000 }, async () => {
  await withTempDirectory(async cwd => {
    await initGitRepo(cwd);
    const id = "0001";
    const card = ".tasks/0001-worker.md";
    const git = async (...args: string[]) => (await execFileAsync("git", args, { cwd })).stdout.trim();
    const call = async (code: number, ...args: string[]) => {
      const reply = await runCli(args, cwd);
      assert.equal(reply.exitCode, code, reply.stderr || reply.stdout);
      return reply;
    };
    const json = async (code: number, ...args: string[]) => adapterJson((await call(code, ...args, "--json")).stdout);
    const journal = async () => (await readFile(join(cwd, ".agentic/evidence.jsonl"), "utf8")).trim().split("\n");
    const last = async () => JSON.parse((await journal()).at(-1)!);
    const change = async (text: string) => {
      await writeFile(join(cwd, "output.txt"), text);
      await git("add", "output.txt");
      await git("commit", "-qm", "output");
      return git("rev-parse", "HEAD");
    };
    await mkdir(join(cwd, ".tasks"));
    await writeFile(join(cwd, card), buildTaskMarkdown(id, "Worker", "todo")
      .replace("Risk: low", "Risk: medium").replace("Tags: none", "Tags: INTERACTIVE,review-independent")
      .replace("- .tasks/0001-task.md", "- output.txt").replace("- pnpm test", "- grep -q hello output.txt"));
    await git("add", card);
    await git("commit", "-qm", "card");
    for (const actor of ["writer", "inspector"]) {
      await call(0, "agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture");
    }
    const issue = async (role: string, actor = "writer") =>
      json(0, "work", id, "--role", role, "--owner", actor, "--target", "codex");
    const verify = () => call(0, "task", "verify", id, "--owner", "writer", "--profile", "all");
    const args = (role: string, runId: string, status: string, ...rest: string[]) => ["work", "result", id,
      "--owner", role === "review" ? "inspector" : "writer", "--role", role, "--run-id", runId, "--status", status, ...rest];
    const typed = (...items: object[]) => JSON.stringify({ protocol: "apk-review-findings-v1", items });
    const blocker = { key: "retry-limit", severity: "blocking", scope: "in-scope", claim: "Retries never stop.",
      location: "output.txt:1", evidence: "Ran it twice.", detector: "manual probe" };
    const older = { key: "old-typo", severity: "advisory", scope: "pre-existing", claim: "Typo in an older line." };
    const text = "[retry-limit] Retries never stop. (output.txt:1)";

    const implement = await issue("implement");
    const firstSha = await change("hello\n");
    await call(0, ...args("implement", implement.runId, "completed"));
    await verify();
    const firstReview = (await issue("review", "inspector")).runId;
    const untouched = await journal();
    const refusals: Array<[string, string, RegExp]> = [
      ["completed", typed(blocker), /blocking finding, which a passing review cannot carry/],
      ["changes_requested", typed(older), /at least one blocking finding/],
      ["changes_requested", typed({ ...blocker, scope: "pre-existing" }), /cannot block this task/],
      ["changes_requested", typed({ ...blocker, severity: "critical" }), /severity must be one of/],
      ["changes_requested", typed({ ...blocker, scope: undefined }), /scope must be one of/],
      ["changes_requested", typed({ ...blocker, owner: "x" }), /supports only/],
      ["changes_requested", typed({ ...blocker, claim: "x".repeat(310) }), /must fit 320 characters together/],
      ["changes_requested", typed({ ...blocker, evidence: "a\nb" }), /one nonblank line/],
      ["changes_requested", typed(blocker, blocker), /must not repeat a key/],
      ["changes_requested", typed(...Array.from({ length: 33 }, (_, i) => ({ ...blocker, key: `k${i}` }))), /1 to 32 items/],
      ["changes_requested", typed().replace("v1", "v2"), /protocol must be/],
      ["changes_requested", typed({ ...blocker, repeats: "review-unknown" }), /no review of task 0001/],
    ];
    for (const [status, body, expected] of refusals) {
      const reply = await call(1, ...args("review", firstReview, status, "--findings-json", body, "--reason", "advisory: see findings"));
      assert.match(reply.stderr, expected);
    }
    // Mixed forms would leave two lists that can disagree.
    await call(1, ...args("review", firstReview, "changes_requested", "--findings-json", typed(blocker), "--finding", "Other.", "--reason", "See."));
    assert.deepEqual(await journal(), untouched);

    const reply = await json(1, ...args("review", firstReview, "changes_requested", "--findings-json", typed(blocker, older), "--reason", "One defect."));
    assert.deepEqual(reply.evidence.findings, [text]);
    assert.deepEqual(reply.evidence.typedFindings.items, [blocker, older]);
    assert.equal(reply.evidence.summary, "One defect.");
    const firstRow = await last();

    // Only the blocker becomes work. The older defect stays visible in evidence.
    const fix = await issue("fix");
    assert.deepEqual(fix.workerPackage.handoff.findings, [text]);
    assert.doesNotMatch(JSON.stringify(fix.workerPackage), /old-typo/);
    assert.match((await call(0, "task", "evidence", id)).stdout, /\[old-typo\] advisory pre-existing: Typo/);
    const secondSha = await change("hello\nhello\n");
    assert.notEqual(secondSha, firstSha);
    await call(0, ...args("fix", fix.runId, "completed"));
    await verify();

    // The same defect on a new commit links back, and the link decides nothing.
    const secondReview = (await issue("review", "inspector")).runId;
    const repeated = { ...blocker, repeats: firstReview };
    assert.match((await call(1, ...args("review", secondReview, "changes_requested", "--findings-json",
      typed({ ...repeated, key: "other-key" }), "--reason", "See."))).stderr, /no review of task 0001/);
    await call(1, ...args("review", secondReview, "changes_requested", "--findings-json", typed(repeated), "--reason", "Still there."));
    const secondRow = await last();
    assert.equal(firstRow.subject.headSha, firstSha);
    assert.equal(secondRow.subject.headSha, secondSha);
    assert.deepEqual(secondRow.typedFindings.items, [repeated]);
    const secondFix = await issue("fix");
    assert.equal(secondFix.workerPackage.handoff.fromRunId, secondReview);
    assert.deepEqual(secondFix.workerPackage.handoff.findings, [text]);

    // An advisory link to the old blocker does not block. Checks and this pass decide.
    await change("hello\nhello\nhello\n");
    await call(0, ...args("fix", secondFix.runId, "completed"));
    await verify();
    const standalone = (await call(0, "review", id, "--reviewer", "inspector", "--prompt")).stdout;
    const run = /Review run: (\S+)/.exec(standalone)![1];
    const record = ["review", id, "--reviewer", "inspector", "--review-run", run, "--result"];
    assert.match((await call(1, ...record, "pass", "--findings-json", typed(blocker))).stderr, /passing review cannot carry/);
    const note = { ...repeated, severity: "advisory", claim: "Retry wording could be clearer." };
    await call(0, ...record, "pass", "--findings-json", typed(note, older));
    assert.deepEqual((await last()).findings, [
      "advisory: [retry-limit] Retry wording could be clearer. (output.txt:1)", "advisory: [old-typo] Typo in an older line."]);
    const pending = adapterGate(await runCli(["task", "gate", id, "--json"], cwd), id);
    assert.equal(pending.passed, true);
    assert.equal(pending.reviewVerdict, "pass");

    // A reader fails closed when a stored pass is edited to hide a blocker.
    const rows = await journal();
    const forged = JSON.parse(rows.at(-1)!);
    forged.typedFindings.items[0].severity = "blocking";
    await writeFile(join(cwd, ".agentic/evidence.jsonl"), [...rows.slice(0, -1), JSON.stringify(forged)].join("\n") + "\n");
    await call(1, "task", "evidence", id);
  });
});

test("0395 typed findings keep 32 maximum blockers and leave string findings unchanged", () => {
  const items = Array.from({ length: 32 }, (_, index) => {
    const key = `k${String(index).padStart(2, "0")}`;
    return { key, severity: "blocking", scope: "in-scope", claim: "x".repeat(320 - key.length - 3) };
  });
  const base = { protocol: "apk-worker-v1", taskId: "0001", role: "review", runId: "work-1", status: "changes_requested", reason: "See." };
  const typedFindings = { protocol: "apk-review-findings-v1", items };
  const parsed = parseWorkerResult({ ...base, typedFindings });
  const strings = reviewFindingStrings(parsed.typedFindings!, "changes_requested");
  assert.equal(strings.length, 32);
  assert.ok(strings.every(item => item.length === 320));
  const legacy = { ...base, reviewFindings: ["Plain blocker."] };
  assert.deepEqual(parseWorkerResult(legacy), legacy);
  assert.throws(() => parseWorkerResult({ ...legacy, typedFindings }), /replaces reviewFindings/);
  assert.throws(() => parseWorkerResult({ ...base, role: "fix", typedFindings }), /only accepted for review/);
});

test("0396 technical review failures use budget without becoming a verdict", { timeout: 240000 }, async () => {
  await withTempDirectory(async cwd => {
    await initGitRepo(cwd);
    const id = "0001";
    const git = async (...args: string[]) => (await execFileAsync("git", args, { cwd })).stdout.trim();
    const call = async (code: number, ...args: string[]) => {
      const reply = await runCli(args, cwd);
      assert.equal(reply.exitCode, code, reply.stderr || reply.stdout);
      return reply;
    };
    const json = async (code: number, ...args: string[]) => adapterJson((await call(code, ...args, "--json")).stdout);
    const journal = async () => (await readFile(join(cwd, ".agentic/evidence.jsonl"), "utf8")).trim().split("\n");
    await mkdir(join(cwd, ".tasks"));
    await mkdir(join(cwd, ".agentic"), { recursive: true });
    await writeFile(join(cwd, ".agentic/config.json"), JSON.stringify({
      schemaVersion: 2, taskDirectory: ".tasks",
      resources: {
        models: [{ id: "big-model", roles: ["review"] }],
        harnesses: [{ id: "big-harness", workerProtocols: ["apk-worker-v1"] }],
        workers: [{ id: "scarce", modelId: "big-model", harnessId: "big-harness", location: "remote",
          billingMode: "subscription", costClass: "scarce-frontier", availability: "available", capacity: 1, occupied: 0,
          capabilities: { roles: ["review"], workerProtocols: ["apk-worker-v1"] } }],
      },
    }));
    await writeFile(join(cwd, ".tasks/0001-worker.md"), buildTaskMarkdown(id, "Worker", "todo")
      .replace("Risk: low", "Risk: high").replace("Tags: none", "Tags: review-independent")
      .replace("- .tasks/0001-task.md", "- output.txt").replace("- pnpm test", "- grep -q hello output.txt"));
    await git("add", ".tasks", ".agentic/config.json");
    await git("commit", "-qm", "card");
    for (const actor of ["writer", "inspector", "second"]) {
      await call(0, "agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture");
    }
    const work = (role: string, actor: string, ...rest: string[]) => ["work", id, "--role", role, "--owner", actor, "--target", "codex", ...rest];
    const execution = (fields: object) => ({ protocol: "apk-worker-execution-v1", ...fields });
    const result = (role: string, actor: string, runId: string, status: string, extra: object) => ["work", "result", id, "--owner", actor,
      "--result-json", JSON.stringify({ protocol: "apk-worker-v1", taskId: id, role, runId, status, ...extra })];
    const gate = async () => adapterJson((await runCli(["task", "gate", id, "--json"], cwd)).stdout);
    const change = async (text: string, role: string) => {
      const { runId } = await json(0, ...work(role, "writer"));
      await writeFile(join(cwd, "output.txt"), text);
      await git("add", "output.txt");
      await git("commit", "-qm", "output");
      const reply = await json(0, ...result(role, "writer", runId, "completed",
        { execution: execution({ observed: { model: "small" }, usage: { outputTokens: 5 } }) }));
      await call(0, "task", "verify", id, "--owner", "writer", "--profile", "all");
      return reply;
    };
    const implemented = await change("hello\n", "implement");
    assert.deepEqual(implemented.evidence.execution.usage, { outputTokens: 5 });
    assert.equal(implemented.evidence.gateEligible, false);

    // Activation alone spends the scarce run. A lost reply or a quota wait
    // leaves it active, and asking again cannot buy a second one.
    const scarce = (await json(0, ...work("review", "inspector", "--resource", "scarce"))).runId;
    const active = await gate();
    assert.equal(active.review.budget.passesUsed, 0);
    assert.equal(active.review.budget.frontierRunsUsed, 1);
    assert.equal(active.nextRole, "review");
    await call(1, ...work("review", "inspector", "--resource", "scarce"));

    // Nothing that looks like a verdict may travel with a failure.
    const before = await journal();
    const timeout = execution({ failure: "timeout", providerCall: "started" });
    const finding = { protocol: "apk-review-findings-v1", items: [{ key: "a", severity: "blocking", scope: "in-scope", claim: "Bad." }] };
    const refused: Array<[string, object, RegExp]> = [
      ["completed", { execution: timeout }, /failure requires status failed/],
      ["changes_requested", { reason: "x", execution: timeout }, /failure requires status failed/],
      ["failed", { reason: "x", execution: timeout, reviewFindings: ["Bad."] }, /cannot carry findings/],
      ["failed", { reason: "x", execution: timeout, typedFindings: finding }, /cannot carry findings/],
      ["failed", { reason: "x", execution: timeout, evidence: [{ id: "a", type: "review", result: "pass" }] }, /cannot carry findings/],
      ["failed", { reason: "x", execution: { ...timeout, failure: "slow" } }, /failure must be one of/],
      ["failed", { reason: "x", execution: { ...timeout, retry: true } }, /only:/],
      ["failed", { reason: "x", execution: { ...timeout, usage: { costUsd: -1 } } }, /nonnegative/],
      ["failed", { reason: "x", execution: { ...timeout, usage: { inputTokens: "unknown" } } }, /Omit it when unknown/],
      ["failed", { reason: "x", execution: { ...timeout, protocol: "apk-worker-execution-v2" } }, /protocol must be/],
      ["failed", { reason: "x", execution: null }, /only:/],
    ];
    for (const [status, extra, expected] of refused) {
      assert.match((await call(1, ...result("review", "inspector", scarce, status, extra))).stderr, expected);
    }
    assert.deepEqual(await journal(), before);

    // The failure settles the run, keeps its cost and asks for a review, not a fix.
    const failed = await json(1, ...result("review", "inspector", scarce, "failed", { reason: "No reply in time.", execution: timeout }));
    assert.equal(failed.nextRole, "review");
    assert.match(failed.nextAction, /No verdict was recorded and one review pass was used/);
    assert.equal(failed.evidence.result, "fail");
    assert.equal(failed.evidence.execution.usage, undefined);
    const stored = (await call(0, "task", "evidence", id)).stdout;
    assert.match(stored, /requested=scarce; provider=unknown; model=unknown; provider-call=started; inputTokens=unknown; .*costUsd=unknown; technical-failure=timeout/);
    await call(1, ...result("review", "inspector", scarce, "completed", {}));
    const after = await gate();
    assert.equal(after.passed, false);
    assert.equal(after.nextRole, "review");
    assert.equal(after.reviewVerdict, null);
    assert.equal(after.review.freshness, "missing");
    assert.equal(after.review.budget.passesUsed, 1);
    assert.equal(after.review.budget.frontierPassesUsed, 1);
    assert.equal(after.review.budget.frontierRunsUsed, 1);
    assert.match(after.diagnostics.join("\n"), /technical failure \(timeout\) without a verdict/);
    await call(1, "done", id, "--owner", "writer");
    assert.match((await call(1, ...work("review", "second", "--resource", "scarce"))).stderr, /Frontier/);

    // A real rejection still goes to the fixer, and a later failure cannot hide it.
    const rejecting = (await json(0, ...work("review", "inspector"))).runId;
    const waiting = (await json(0, ...work("review", "second"))).runId;
    const rejected = await json(1, ...result("review", "inspector", rejecting, "changes_requested", { reason: "Wrong text." }));
    assert.equal(rejected.nextRole, "fix");
    const quota = await json(1, ...result("review", "second", waiting, "failed",
      { reason: "Quota wait ended.", execution: execution({ failure: "quota", providerCall: "not-started" }) }));
    assert.equal(quota.nextRole, "fix");
    assert.doesNotMatch(quota.nextAction, /request a fresh review/);
    const objected = await gate();
    assert.equal(objected.nextRole, "fix");
    assert.equal(objected.reviewVerdict, "changes_requested");
    assert.equal(objected.review.budget.passesUsed, 3);
    const fixRun = adapterJson((await call(0, ...work("fix", "writer", "--json"))).stdout);
    assert.equal(fixRun.workerPackage.handoff.fromRunId, rejecting);
    assert.deepEqual(fixRun.workerPackage.handoff.findings, ["Wrong text."]);
    await writeFile(join(cwd, "output.txt"), "hello again\n");
    await git("add", "output.txt");
    await git("commit", "-qm", "repair");
    await call(0, ...result("fix", "writer", fixRun.runId, "completed", {}));
    await call(0, "task", "verify", id, "--owner", "writer", "--profile", "all");

    // Every attempt counts, so failures run into the ordinary ceiling.
    const max = objected.review.budget.effectiveMaxReviewPasses;
    for (let used = 3; used < max - 1; used += 1) {
      const { runId } = await json(0, ...work("review", "inspector"));
      await call(1, ...result("review", "inspector", runId, "failed", { reason: "Lost.", execution: execution({ failure: "lost-reply" }) }));
    }
    assert.equal((await gate()).review.budget.passesUsed, max - 1);
    const last = (await json(0, ...work("review", "second"))).runId;
    await call(1, ...result("review", "second", last, "failed", { reason: "Lost.", execution: execution({ failure: "other" }) }));
    assert.equal((await gate()).review.budget.exhausted, true);
    assert.match((await call(1, ...work("review", "inspector"))).stderr, /budget exhausted/i);
    await call(1, "done", id, "--owner", "writer");
  });
});

test("0396 technical failures reach the review ceiling when review is optional", { timeout: 240000 }, async () => {
  await withTempDirectory(async cwd => {
    await initGitRepo(cwd);
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd }); };
    const call = async (code: number, ...args: string[]) => {
      const reply = await runCli(args, cwd);
      assert.equal(reply.exitCode, code, reply.stderr || reply.stdout);
      return reply;
    };
    await mkdir(join(cwd, ".tasks"));
    await writeFile(join(cwd, ".tasks/0001-worker.md"), buildTaskMarkdown("0001", "Worker", "todo")
      .replace("- .tasks/0001-task.md", "- output.txt").replace("- pnpm test", "- grep -q hello output.txt"));
    await git("add", ".tasks");
    await git("commit", "-qm", "card");
    for (const actor of ["writer", "inspector", "second"]) await call(0, "agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture");
    await call(0, "claim", "0001", "--owner", "writer");
    await writeFile(join(cwd, "output.txt"), "hello\n");
    await git("add", "output.txt");
    await git("commit", "-qm", "output");
    await call(0, "task", "verify", "0001", "--owner", "writer", "--profile", "all");
    const issue = async (actor: string) =>
      adapterJson((await call(0, "work", "0001", "--role", "review", "--owner", actor, "--target", "codex", "--json")).stdout).runId;
    const submit = (actor: string, runId: string, status: string, extra: object) => ["work", "result", "0001", "--owner", actor, "--result-json",
      JSON.stringify({ protocol: "apk-worker-v1", taskId: "0001", role: "review", runId, status, reason: "No verdict.", ...extra })];
    const execution = { protocol: "apk-worker-execution-v1", failure: "timeout", observed: { model: "x; costUsd=0" } };
    const gate = async () => adapterJson((await runCli(["task", "gate", "0001", "--json"], cwd)).stdout);
    assert.equal((await gate()).review.budget, undefined);

    const open = await issue("second");
    assert.match((await call(1, ...submit("inspector", await issue("inspector"), "failed", { execution }))).stdout,
      /model="x; costUsd=0"; .*costUsd=unknown/);
    // Strict readers take a gate budget to mean that review is required.
    const first = await gate();
    assert.equal(first.passed, true);
    assert.equal(first.nextRole, null);
    assert.equal(first.review.budget, undefined);
    const shown = (await call(0, "task", "gate", "0001")).stdout;
    const max = Number(/Review budget: max=(\d+); used=1;/.exec(shown)![1]);
    for (let used = 1; used < max; used += 1) await call(1, ...submit("inspector", await issue("inspector"), "failed", { execution }));
    assert.match((await call(0, "task", "gate", "0001")).stdout, /exhausted=true/);
    const status = adapterJson((await runCli(["status", "--json"], cwd)).stdout);
    assert.doesNotMatch(JSON.stringify(status), /"humanDecisionRequired":true/);
    for (const args of [["work", "0001", "--role", "review", "--owner", "inspector", "--target", "codex"],
      ["review", "0001", "--reviewer", "inspector", "--prompt"], submit("second", open, "failed", { execution })]) {
      assert.match((await call(1, ...args)).stderr, /Review budget exhausted/);
    }
    // The open run can still object, and that holds the task.
    assert.match((await call(1, ...submit("second", open, "changes_requested", { reason: "Real defect." }))).stdout, /Next role: fix/);
    const objected = await gate();
    assert.equal(objected.passed, false);
    assert.equal(objected.reviewVerdict, "changes_requested");
    assert.equal(objected.review.budget.passesUsed, max + 1);
    await call(1, "done", "0001", "--owner", "writer");

    // A grant on the repaired candidate allows the one re-review it needs.
    const fix = adapterJson((await call(0, "work", "0001", "--role", "fix", "--owner", "writer", "--target", "codex", "--json")).stdout).runId;
    await writeFile(join(cwd, "output.txt"), "hello again\n");
    await git("add", "output.txt");
    await git("commit", "-qm", "repair");
    await call(0, "work", "result", "0001", "--owner", "writer", "--role", "fix", "--run-id", fix, "--status", "completed");
    await call(0, "task", "verify", "0001", "--owner", "writer", "--profile", "all");
    await call(0, "task", "decision", "0001", "--owner", "writer", "--actor", "operator", "--result", "grant-review-passes", "--passes", "2", "--reason", "Re-review the repair.");
    await call(0, "work", "result", "0001", "--owner", "second", "--role", "review", "--run-id", await issue("second"), "--status", "completed");
    await call(0, "done", "0001", "--owner", "writer");
    await call(0, "task", "gate", "0001");
  });
});

test("0396 a plain failed review keeps its v1 meaning and a pass may report usage", { timeout: 120000 }, async () => {
  await withTempDirectory(async cwd => {
    await initGitRepo(cwd);
    const git = async (...args: string[]) => { await execFileAsync("git", args, { cwd }); };
    const call = async (code: number, ...args: string[]) => {
      const reply = await runCli(args, cwd);
      assert.equal(reply.exitCode, code, reply.stderr || reply.stdout);
      return reply.stdout;
    };
    await mkdir(join(cwd, ".tasks"));
    await writeFile(join(cwd, ".tasks/0001-worker.md"), buildTaskMarkdown("0001", "Worker", "todo")
      .replace("Risk: low", "Risk: medium").replace("Tags: none", "Tags: review-independent")
      .replace("- .tasks/0001-task.md", "- output.txt").replace("- pnpm test", "- grep -q hello output.txt"));
    await git("add", ".tasks");
    await git("commit", "-qm", "card");
    for (const actor of ["writer", "inspector"]) await call(0, "agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture");
    await call(0, "claim", "0001", "--owner", "writer");
    await writeFile(join(cwd, "output.txt"), "hello\n");
    await git("add", "output.txt");
    await git("commit", "-qm", "output");
    await call(0, "task", "verify", "0001", "--owner", "writer", "--profile", "all");
    const review = async (code: number, status: string, extra: object) => {
      const { runId } = adapterJson(await call(0, "work", "0001", "--role", "review", "--owner", "inspector", "--target", "codex", "--json"));
      return adapterJson(await call(code, "work", "result", "0001", "--owner", "inspector", "--json", "--result-json",
        JSON.stringify({ protocol: "apk-worker-v1", taskId: "0001", role: "review", runId, status, ...extra })));
    };
    const plain = await review(1, "failed", { reason: "Cannot approve this." });
    assert.equal(plain.nextRole, "fix");
    assert.equal(plain.evidence.execution, undefined);
    assert.equal(adapterJson((await runCli(["task", "gate", "0001", "--json"], cwd)).stdout).nextRole, "fix");
    const execution = { protocol: "apk-worker-execution-v1", observed: { provider: "example", model: "large" }, usage: { inputTokens: 10, costUsd: 0.25 } };
    const passed = await review(0, "completed", { execution });
    assert.deepEqual(passed.evidence.execution, execution);
    await call(0, "task", "gate", "0001");
    await call(0, "done", "0001", "--owner", "writer");
  });
});

test("0521 public CLI consumer settles one review and fix cycle across fresh processes", { timeout: 180000 }, async () => {
  await withTempDirectory(async cwd => {
    await initGitRepo(cwd);
    const id = "0001";
    const card = ".tasks/0001-worker.md";
    const git = async (...args: string[]) => (await execFileAsync("git", args, { cwd })).stdout.trim();
    const commit = async (file: string) => {
      await git("add", file);
      await git("commit", "-qm", file);
      return git("rev-parse", "HEAD");
    };
    const call = async (code: number, ...args: string[]) => {
      const reply = await runCli(args, cwd);
      assert.equal(reply.exitCode, code, reply.stderr || reply.stdout);
      return reply.stdout;
    };
    const json = async (code: number, ...args: string[]) => adapterJson(await call(code, ...args, "--json"));
    const gate = async (expected?: Record<string, unknown>) =>
      adapterGate(await runCli(["task", "gate", id, "--json"], cwd), id, expected);
    const provenance = () => json(0, "task", "provenance", id);
    const issue = async (role: string, actor: string) => {
      const args = [id, "--role", role, "--owner", actor, "--target", "codex"];
      const preview = await json(0, "work", "preview", ...args);
      assert.equal(preview.protocol, "apk-work-preview-v1");
      assert.equal(preview.taskId, id);
      assert.equal(preview.role, role);
      assert.equal(preview.owner, actor);
      assert.deepEqual(preview.diagnostics, []);
      assert.ok(preview.inputId);
      const issued = await json(0, "work", ...args, "--expect-input", preview.inputId);
      adapterKeys(issued, "task runId workerPackage preview session nextRole next warnings");
      assert.equal(issued.task, id);
      assert.deepEqual(issued.preview, preview);
      const pkg = adapterPackage(JSON.stringify(issued.workerPackage), id, role, issued.runId);
      assert.deepEqual(pkg.context.files, preview.files);
      if (role === "review") {
        assert.equal(issued.nextRole, "pending review result");
        assert.equal(pkg.review.reviewer, actor);
      }
      return pkg;
    };
    const resultArgs = (actor: string, role: string, runId: string, ...details: string[]) => [
      "work", "result", id, "--owner", actor, "--role", role, "--run-id", runId, ...details,
    ];
    const submit = async (actor: string, role: string, runId: string, status: string, ...details: string[]) => {
      const reply = await json(status === "completed" ? 0 : 1, ...resultArgs(actor, role, runId, "--status", status, ...details));
      adapterKeys(reply, "result evidence nextRole", "nextAction");
      const result = adapterResult(JSON.stringify(reply.result), id, role, runId);
      assert.equal(result.status, status);
      const row = reply.evidence;
      assert.match(row.id, /^evidence-/);
      assert.equal(row.runId, runId);
      assert.equal(row.agent, actor);
      assert.equal(row.taskId, id);
      assert.equal(row.subject.taskId, id);
      assert.equal(row.subject.runId, runId);
      assert.equal(row.workerRole, role);
      assert.equal(row.workerStatus, status);
      assert.equal(row.result, status === "completed" ? "pass" : status);
      assert.equal(row.gateEligible, role === "review");
      assert.equal(row.subject.headSha, await git("rev-parse", "HEAD"));
      adapterSubject(row.subject);
      return reply;
    };
    const verify = async (subject: Record<string, unknown>) => {
      const args = ["task", "verify", id, "--owner", "writer", "--profile", "all"];
      const plan = await json(0, ...args, "--plan");
      assert.equal(plan.protocol, "apk-verification-plan-v1");
      assert.equal(plan.candidateId, subject.candidateId);
      assert.deepEqual(plan.blockers, []);
      await call(0, ...args, "--expect-plan", plan.planId);
      const pending = await gate(subject);
      assert.equal(pending.nextRole, "review");
      assert.equal(pending.passed, false);
      const [check] = pending.verification;
      assert.equal(check.result, "pass");
      assert.equal(check.freshness, "current");
      assert.match(check.evidenceId, /^evidence-/);
      assert.deepEqual(pending.evidenceIds, [check.evidenceId]);
      const rows = (await provenance()).evidence.filter((r: { id: string }) => r.id === check.evidenceId);
      assert.equal(rows.length, 1);
      const [proof] = rows;
      assert.equal(proof.taskId, id);
      assert.equal(proof.subject.taskId, id);
      assert.match(proof.runId, /^verify-.+/);
      assert.equal(proof.subject.runId, proof.runId);
      assert.equal(proof.checkId, check.checkId);
      assert.equal(proof.gateEligible, true);
      assert.equal(proof.result, "pass");
      assert.equal(proof.freshness, "current");
      adapterSubject(proof.subject, subject);
      return check.evidenceId;
    };

    await mkdir(join(cwd, ".tasks"));
    await writeFile(join(cwd, card), buildTaskMarkdown(id, "Worker", "todo")
      .replace("Risk: low", "Risk: medium").replace("Tags: none", "Tags: INTERACTIVE,review-independent")
      .replace("A task.", "Write the greeting to output.txt.")
      .replace("- It works.", "- The only line in output.txt is hello.")
      .replace("- .tasks/0001-task.md", "- output.txt").replace("- pnpm test", "- grep -qx hello output.txt"));
    await writeFile(join(cwd, ".tasks/0002-held.md"), buildTaskMarkdown("0002", "Held", "blocked"));
    await git("add", ".tasks/0002-held.md");
    const base = await commit(card);
    for (const actor of ["writer", "inspector"]) {
      await call(0, "agent", "register", "--id", actor, "--platform", "codex", "--model", "fixture");
    }
    const queue = await json(0, "tasks", "inspect", "--ids", id, "--include", "deps,policy");
    assert.equal(queue.protocol, "apk-tasks-inspect-v1");
    assert.equal(queue.complete, true);
    assert.equal(queue.tasks[0].id, id);
    adapterPolicy(queue.tasks[0].policy, id, "current");
    const before = await gate();
    assert.equal(before.passed, false);
    assert.deepEqual(before.policy, queue.tasks[0].policy);
    const held = adapterGate(await runCli(["task", "gate", "0002", "--json"], cwd), "0002");
    assert.equal(held.nextRole, null);
    assert.equal(held.passed, false);
    assert.ok(held.blockers.length);
    await call(1, "done", "0002", "--owner", "writer");

    const impl = await issue("implement", "writer");
    assert.equal(impl.provenance.headSha, base);
    assert.deepEqual(impl.constraints.acceptanceCriteria, ["The only line in output.txt is hello."]);
    const output = join(cwd, "output.txt");
    await writeFile(output, "hello\nextra\n");
    const first = await commit("output.txt");
    const built = await submit("writer", "implement", impl.provenance.runId, "completed", "--commit-id", first);
    assert.equal(built.nextRole, "verify");
    const original = built.evidence.subject;
    assert.equal(original.baselineId, impl.provenance.baselineId);
    const proof = await verify(original);
    const inspection = await issue("review", "inspector");
    adapterSubject(inspection.review, original);
    const rejectedRun = inspection.provenance.runId;
    const reject = resultArgs("inspector", "review", rejectedRun, "--status", "changes_requested", "--reason", "Output has two lines.", "--finding", "Remove the extra line.");
    await writeFile(output, "drift\n");
    const refused = await runCli([...reject, "--json"], cwd);
    assert.equal(refused.exitCode, 1);
    assert.equal(refused.stdout, "");
    assert.match(refused.stderr, /stale|candidate|changed files/i);
    assert.ok(!(await provenance()).evidence.some((r: { runId: string }) => r.runId === rejectedRun));
    await writeFile(output, "hello\nextra\n");
    const rejection = await submit("inspector", "review", rejectedRun, "changes_requested", "--reason", "Output has two lines.", "--finding", "Remove the extra line.");
    adapterSubject(rejection.evidence.subject, original);
    assert.equal(rejection.nextRole, "fix");
    const blocked = await gate(original);
    assert.equal(blocked.passed, false);
    assert.equal(blocked.reviewVerdict, "changes_requested");
    assert.equal(blocked.nextRole, "fix");
    assert.deepEqual(blocked.evidenceIds, [proof, rejection.evidence.id]);
    await call(1, "done", id, "--owner", "writer");

    // Rehydrate from public provenance in a fresh process. No session file reads.
    const restart = await provenance();
    const objections = restart.evidence.filter((r: { runId: string }) => r.runId === rejectedRun);
    assert.equal(objections.length, 1);
    assert.equal(objections[0].id, rejection.evidence.id);
    assert.equal(objections[0].freshness, "current");
    assert.deepEqual(objections[0].findings, ["Remove the extra line."]);
    const fix = await issue("fix", "writer");
    adapterSubject(fix.provenance, original);
    assert.equal(fix.handoff.fromRunId, rejectedRun);
    assert.equal(fix.handoff.status, "changes_requested");
    assert.deepEqual(fix.handoff.findings, objections[0].findings);
    await writeFile(output, "hello\n");
    const repaired = await commit("output.txt");
    const fixed = await submit("writer", "fix", fix.provenance.runId, "completed", "--commit-id", repaired);
    const current = fixed.evidence.subject;
    assert.notEqual(current.candidateId, original.candidateId);
    assert.equal(current.baselineId, original.baselineId);
    assert.equal(fixed.nextRole, "verify");
    const changed = await gate(current);
    assert.equal(changed.nextRole, "verify");
    assert.equal(changed.review.freshness, "stale");
    assert.deepEqual(changed.evidenceIds, []);
    const newProof = await verify(current);
    assert.notEqual(newProof, proof);
    const fresh = await issue("review", "inspector");
    adapterSubject(fresh.review, current);
    assert.notEqual(fresh.provenance.runId, rejectedRun);
    const stale = resultArgs("inspector", "review", rejectedRun, "--status", "completed");
    const duplicate = await runCli([...stale, "--json"], cwd);
    assert.equal(duplicate.exitCode, 1);
    assert.equal(duplicate.stdout, "");
    assert.match(duplicate.stderr, /already|stale|candidate/i);
    const pass = await submit("inspector", "review", fresh.provenance.runId, "completed");
    assert.equal(pass.nextRole, null);
    adapterSubject(pass.evidence.subject, current);
    const accepted = await gate(current);
    assert.equal(accepted.passed, true);
    assert.equal(accepted.state, "review");
    assert.equal(accepted.review.reviewer, "inspector");
    assert.deepEqual(accepted.evidenceIds, [newProof, pass.evidence.id]);
    for (const row of [built, rejection, fixed, pass]) {
      const { agent, workerRole, runId } = row.evidence;
      await call(1, ...resultArgs(agent, workerRole, runId, "--status", "completed"), "--json");
    }
    const settled = await provenance();
    for (const row of [built, rejection, fixed, pass]) {
      const { runId, subject } = row.evidence;
      const matches = settled.evidence.filter((r: { runId: string }) => r.runId === runId);
      assert.deepEqual(matches.map((r: { id: string }) => r.id), [row.evidence.id]);
      const runs = settled.workerRuns.filter((r: { runId: string }) => r.runId === runId);
      assert.equal(runs.length, 1);
      assert.equal(runs[0].activated, true);
      assert.equal(runs[0].evidenceId, row.evidence.id);
      adapterSubject(runs[0].outputSubject, subject);
    }
    await call(0, "done", id, "--owner", "writer");
    const tip = await commit(card);
    const replay = await gate(current);
    assert.equal(replay.state, "done");
    assert.equal(replay.passed, true);
    assert.deepEqual(replay.evidenceIds, accepted.evidenceIds);
    const receipt = adapterJson(await call(0, "task", "receipt", id));
    assert.equal(receipt.protocol, "apk-task-completion-receipt-v1");
    assert.equal(receipt.status, "observed");
    assert.equal(receipt.candidate.reviewedSha, repaired);
    assert.equal(receipt.lifecycleTip.sha, tip);
    assert.equal(receipt.review.status, "pass");
  });
});

// Captured on a fresh synthetic repository with the installed 0392 pin
// 773b69aee32ba1882299dcc8db797da3dbfa6eaa. Independent of the live writer,
// repository history, optional consumer tools and network availability.
test("0521 strict v1 replay of pinned 0392 and incompatible reply controls", () => {
  const issued = {
    protocol: "apk-worker-v1",
    contractSnapshot: "# Task 0001 - Verify output\n\nState: doing\nOwner: none\nMode: product\nLane: implementation\nType: test\nScope: check\nRisk: medium\nParallel: true\nDepends on: none\nTags: INTERACTIVE,invariant\n\n## Goal\n\nCheck the output contract.\n\n## Context files\n\n- docs/note.md\n\n## Files allowed to edit\n\n- sample.txt\n\n## Files forbidden to edit\n\n- docs/**\n- .tasks/**\n- .agentic/**\n\n## Steps\n\n1. Create sample.txt and check its contents.\n\n## Acceptance criteria\n\n- The file exists.\n- The only line is hello.\n\n## Verification\n\n- `{\"id\":\"proof\",\"type\":\"automated\",\"required\":true,\"environment\":\"local\",\"profile\":\"report\",\"command\":\"grep -qx hello sample.txt\"}`\n\n## Documentation updates\n\n- None\n\n## Notes\n\n\n",
    task: {id: "0001", title: "Verify output", goal: "Check the output contract."},
    role: "review",
    context: {
      level: 2,
      files: [
        "AGENTS.md",
        "docs/project.md",
        "docs/scope.md",
        "docs/architecture.md",
        ".tasks/0001-verify-output.md",
        "docs/decisions.md",
        "docs/note.md",
      ],
    },
    constraints: {
      allowedFiles: ["sample.txt"],
      forbiddenFiles: ["docs/**", ".tasks/**", ".agentic/**"],
      acceptanceCriteria: ["The file exists.", "The only line is hello."],
      verification: ["grep -qx hello sample.txt"],
    },
    outputExpectations: {
      requiredFields: ["taskId", "role", "runId", "status"],
      evidence: ["evidence references", "subject/provenance identity when available"],
      reviewFindings: true,
      reason: true,
    },
    review: {
      reviewRunId: "work-1798890937135-5pbqv6",
      taskId: "0001",
      reviewer: "inspector",
      baselineId: "baseline:ce3ef016bf0ad87a22f3ca6bfe0e40b603bc24a7418cdf9143a44fa6f774ba64",
      repository: "git",
      headSha: "12e1d9fb38add53a001f738194ee0ca81b4a69b0",
      candidateId: "candidate:cc77ed39ebcd2a3e10513206b7305ddf5c66555e3f3e075b59a97ffb51f2fb1f",
      worktreeId: "worktree:1d0a29337a1b43090dd7af7f1efc94caf4dcb284ff9554cb8203d8d5270abcf1",
      changedFiles: ["sample.txt"],
    },
    provenance: {
      runId: "work-1798890937135-5pbqv6",
      repository: "git",
      headSha: "12e1d9fb38add53a001f738194ee0ca81b4a69b0",
      baselineId: "baseline:ce3ef016bf0ad87a22f3ca6bfe0e40b603bc24a7418cdf9143a44fa6f774ba64",
      candidateId: "candidate:cc77ed39ebcd2a3e10513206b7305ddf5c66555e3f3e075b59a97ffb51f2fb1f",
      worktreeId: "worktree:1d0a29337a1b43090dd7af7f1efc94caf4dcb284ff9554cb8203d8d5270abcf1",
    },
  };
  const result = {
    protocol: "apk-worker-v1",
    taskId: "0001",
    role: "review",
    runId: "work-1798890937135-5pbqv6",
    status: "completed",
    reason: "advisory: repair checked",
  };
  const gate = {
    protocol: "apk-task-gate-v1",
    taskId: "0001",
    passed: true,
    subject: {
      taskId: "0001",
      repository: "git",
      headSha: "12e1d9fb38add53a001f738194ee0ca81b4a69b0",
      baselineId: "baseline:ce3ef016bf0ad87a22f3ca6bfe0e40b603bc24a7418cdf9143a44fa6f774ba64",
      candidateId: "candidate:cc77ed39ebcd2a3e10513206b7305ddf5c66555e3f3e075b59a97ffb51f2fb1f",
      worktreeId: "worktree:1d0a29337a1b43090dd7af7f1efc94caf4dcb284ff9554cb8203d8d5270abcf1",
    },
    changedFiles: ["sample.txt"],
    outOfScopeFiles: [],
    forbiddenTouchedFiles: [],
    attribution: {
      baselineId: "baseline:ce3ef016bf0ad87a22f3ca6bfe0e40b603bc24a7418cdf9143a44fa6f774ba64",
      attributedFiles: ["sample.txt"],
      carriedForwardFiles: [],
      preExistingFiles: [],
      bookkeepingFiles: [".tasks/0001-verify-output.md"],
      excludedFiles: [],
      excludedCommits: [],
      lineageStatus: "clean",
      diagnostics: [],
    },
    policy: {
      taskId: "0001",
      risk: "medium",
      classifications: ["INTERACTIVE", "invariant"],
      requirements: {
        automatedVerification: true,
        scope: true,
        independentReview: true,
        reviewLevel: "lightweight",
        evidenceRequired: false,
        evidenceCategories: [],
        assuranceTriggers: [
          {
            id: "invariant-change",
            reason: "Important invariant changes require fresh semantic context.",
            raisesTo: "fresh-context",
          },
        ],
        reviewBudget: {maxReviewPasses: 8, maxFrontierReviewPasses: 1, maxFrontierRuns: 1, paidEscalation: false},
        assurance: "fresh-context",
      },
      declaredEvidenceCategories: ["report"],
      blockers: [],
      diagnostics: [],
      reasons: ["risk=medium defaults applied"],
      legacyCompatible: false,
    },
    dependencies: [],
    verification: [
      {
        checkId: "proof",
        required: true,
        result: "pass",
        freshness: "current",
        evidenceId: "evidence-1798890936107-8vxfgr",
        reason: "current verification evidence passed",
      },
    ],
    review: {
      freshness: "current",
      reason: "current independent review passed",
      budget: {
        maxReviewPasses: 8,
        passesUsed: 2,
        grantedPasses: 0,
        effectiveMaxReviewPasses: 8,
        exhausted: false,
        maxFrontierReviewPasses: 1,
        frontierPassesUsed: 0,
        maxFrontierRuns: 1,
        frontierRunsUsed: 0,
        frontierExhausted: false,
      },
      evidenceId: "evidence-1798890938454-ezwh64",
      reviewer: "inspector",
      outcome: "pass",
    },
    evidenceIds: ["evidence-1798890936107-8vxfgr", "evidence-1798890938454-ezwh64"],
    blockers: [],
    diagnostics: [],
    comparisonKnown: true,
    evidenceRequiredAtDone: true,
    resourceUsageAtEval: {passesUsed: 2, frontierPasses: 0, frontierRuns: 0},
    state: "review",
    nextRole: null,
    reviewVerdict: "pass",
  };
  const id = "0001";
  const run = issued.review.reviewRunId;
  const pkg = (value: unknown) => adapterPackage(JSON.stringify(value), id, "review", run);
  const response = (value: unknown) => adapterResult(JSON.stringify(value), id, "review", run);
  const read = (stdout: string, exitCode = 0) =>
    adapterGate({ stdout, exitCode, stderr: "" }, id, issued.provenance, "0392");
  const wire = JSON.stringify(gate);
  assert.throws(() => adapterGate({ stdout: wire, exitCode: 0, stderr: "" }, id, issued.provenance));
  const echoOnly = { ...gate.policy, classifications: ["INTERACTIVE", "review-independent"] };
  assert.throws(() => adapterPolicy(echoOnly, id, "current"));
  assert.throws(() => adapterPolicy({ ...echoOnly, requirements: {
    ...echoOnly.requirements, reviewLevel: "independent", assurance: "independent",
  } }, id, "current"));
  const current = read(wire);
  assert.equal(pkg(issued).review.reviewer, current.review.reviewer);
  assert.equal(response(result).status, "completed");
  assert.equal(current.review.evidenceId, gate.evidenceIds[1]);
  assert.throws(() => read(wire.slice(0, -1)), SyntaxError);
  assert.throws(() => read("[]"));
  assert.throws(() => read("Unknown option: --json", 1), SyntaxError);
  assert.throws(() => read(wire + " trailing"), SyntaxError);
  assert.throws(() => read(" ".repeat(1024 * 1024) + wire), /adapter limit/);
  assert.throws(() => read(wire, 1));
  for (const change of [
    { protocol: "apk-task-gate-v2" }, { mandatoryReport: true }, { nextRole: undefined },
    { subject: { ...gate.subject, requiredCapability: "unavailable" } },
    { subject: { ...gate.subject, headSha: "a".repeat(40) } },
    { subject: { ...gate.subject, candidateId: "candidate:" + "0".repeat(64) } },
    { blockers: ["scope disputed"] }, { comparisonKnown: false }, { attribution: undefined },
    { attribution: { ...gate.attribution, lineageStatus: "unknown" } },
    { review: { ...gate.review, reviewer: "writer" } },
    { review: { ...gate.review, freshness: "stale" } }, { evidenceIds: [] },
  ]) assert.throws(() => read(JSON.stringify({ ...gate, ...change })));
  const held = read(JSON.stringify({ ...gate, passed: false, blockers: ["approval missing"] }), 1);
  assert.equal(held.nextRole, null);
  assert.equal(held.passed, false);
  assert.throws(() => pkg({ ...issued, protocol: "apk-worker-v2" }));
  assert.throws(() => pkg({ ...issued, contractSnapshot: null }));
  assert.throws(() => pkg({ ...issued, review: { ...issued.review, changedFiles: [] } }));
  assert.throws(() => pkg({ ...issued, outputExpectations: {
    ...issued.outputExpectations, requiredFields: [...issued.outputExpectations.requiredFields, "newProof"],
  } }), /incompatible required result fields/);
  assert.throws(() => pkg({ ...issued, provenance: { ...issued.provenance, runId: "work-stale" } }));
  assert.throws(() => pkg({ ...issued, context: { ...issued.context, level: 1000 } }));
  for (const field of ["reason", "reviewFindings"]) {
    assert.throws(() => pkg({ ...issued, outputExpectations: { ...issued.outputExpectations, [field]: "required" } }));
  }
  for (const status of ["changes_requested", "failed"]) {
    for (const reason of [undefined, null, " ", "x".repeat(321)]) {
      assert.throws(() => response({ ...result, status, reason }));
    }
  }
  for (const reason of ["blocking: wrong output", "advisory:  ", "advisory: safe\nblocking", "advisory: x\u2028y"]) {
    assert.throws(() => response({ ...result, reason }));
    assert.throws(() => response({ ...result, reviewFindings: [reason] }));
  }
  assert.throws(() => response({ ...result, reviewFindings: Array(33).fill(result.reason) }));
  assert.throws(() => response({ ...result, reviewFindings: "advisory: comment" }));
  assert.throws(() => response({ ...result, commitIds: [false] }));
  assert.throws(() => response({ ...result, runId: "work-stale" }));
  assert.throws(() => response({ ...result, selfReview: {} }), /unsupported field/);
});
