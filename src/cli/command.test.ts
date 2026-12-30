import fsPromises from "node:fs/promises";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format } from "node:util";
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";

import { createWorkerPackage, parseWorkerPackage } from "../core/work/contract.js";
import { resolveExecutionRoute, resolveAssurancePlan } from "../core/execution/index.js";
import { resolveTaskPolicy } from "../core/tasks/policy.js";
import { captureTaskEvidenceSubject, parseTaskMarkdown } from "../core/tasks/index.js";
import { appendTaskEvidence } from "../core/tasks/evidence.js";
import { dispatchPublicCommand, PUBLIC_COMMANDS } from "./command-registry.js";

interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

const TEST_ROOT = process.cwd();
let commandQueue: Promise<void> = Promise.resolve();

// Command handlers use process.cwd() and console. Serialize invocations within
// this isolated test-file process; never change environment or mock core services.
async function captureCommand(handler: () => Promise<number>, cwd: string): Promise<CommandResult> {
  const preceding = commandQueue;
  let release!: () => void;
  commandQueue = new Promise<void>((resolve) => { release = resolve; });
  await preceding;
  const previousCwd = process.cwd();
  const log = console.log;
  const error = console.error;
  const stdout: string[] = [];
  const stderr: string[] = [];
  try {
    process.chdir(cwd);
    console.log = (...values: unknown[]) => { stdout.push(`${format(...values)}\n`); };
    console.error = (...values: unknown[]) => { stderr.push(`${format(...values)}\n`); };
    const exitCode = await handler();
    assert.ok(Number.isInteger(exitCode) && exitCode >= 0, "Handler must return an explicit exit code");
    return { exitCode, stdout: stdout.join(""), stderr: stderr.join("") };
  } finally {
    console.log = log;
    console.error = error;
    try { process.chdir(previousCwd); } finally { release(); }
  }
}

async function runCommand(args: readonly string[], cwd = TEST_ROOT): Promise<CommandResult> {
  const [command, ...rest] = args;
  assert.ok(command, "Command-layer tests must specify a public command");
  return captureCommand(async () => {
    const result = await dispatchPublicCommand(command, rest);
    assert.notEqual(result, undefined, `Unknown command in command-layer test: ${command}`);
    return result!;
  }, cwd);
}

test("command harness captures streams and restores process state after a nonzero result", async () => {
  const cwd = process.cwd();
  const log = console.log;
  const error = console.error;
  await withTempDirectory(async (directory) => {
    const result = await captureCommand(async () => {
      assert.equal(process.cwd(), directory);
      console.log("%s %d", "слово", 7);
      console.error("expected refusal");
      return 3;
    }, directory);
    assert.deepEqual(result, { exitCode: 3, stdout: "слово 7\n", stderr: "expected refusal\n" });
    assert.equal(process.cwd(), cwd);
    assert.equal(console.log, log);
    assert.equal(console.error, error);
  });
});

test("command harness serializes overlapping invocations without mixing cwd or output", async () => {
  await withTempDirectory(async (directory) => {
    const first = join(directory, "first");
    const second = join(directory, "second");
    await mkdir(first);
    await mkdir(second);
    const order: string[] = [];
    const results = await Promise.all([
      captureCommand(async () => {
        order.push("first-start");
        console.log("first-start");
        await new Promise<void>((resolve) => setImmediate(resolve));
        assert.equal(process.cwd(), first);
        order.push("first-end");
        console.log("first-end");
        return 0;
      }, first),
      captureCommand(async () => {
        assert.equal(process.cwd(), second);
        order.push("second");
        console.log("second");
        return 0;
      }, second),
    ]);
    assert.deepEqual(order, ["first-start", "first-end", "second"]);
    assert.deepEqual(results.map((result) => result.stdout), ["first-start\nfirst-end\n", "second\n"]);
  });
});

test("command harness restores state and releases its queue after throws and invalid cwd", async () => {
  const cwd = process.cwd();
  const log = console.log;
  const error = console.error;
  await withTempDirectory(async (directory) => {
    await assert.rejects(captureCommand(async () => { throw new Error("unexpected handler crash"); }, directory), /unexpected handler crash/);
    await assert.rejects(captureCommand(async () => 0, join(directory, "missing")), /ENOENT/);
    await assert.rejects(captureCommand(async () => undefined as unknown as number, directory), /explicit exit code/);
    assert.equal(process.cwd(), cwd);
    assert.equal(console.log, log);
    assert.equal(console.error, error);
    assert.deepEqual(await captureCommand(async () => 0, directory), { exitCode: 0, stdout: "", stderr: "" });
  });
});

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

function executionWorker(
  id: string,
  roles: string[],
  overrides: { occupied?: number; availability?: "available" | "unavailable" | "unknown" } = {},
) {
  return {
    id,
    modelId: "model-a",
    harnessId: "harness-a",
    location: "local" as const,
    billingMode: "free" as const,
    costClass: "local-free" as const,
    availability: overrides.availability ?? ("available" as const),
    capacity: 1,
    occupied: overrides.occupied ?? 0,
    capabilities: { roles, tools: [], workspaceModes: [], workerProtocols: ["apk-worker-v1"] },
  };
}

const BASE_EXECUTION_POLICY = {
  automatedVerification: true,
  scope: false,
  independentReview: false,
  reviewLevel: "none" as const,
  evidenceRequired: false,
  evidenceCategories: [] as string[],
  assurance: "none" as const,
};

async function writeExecutionRepo(directory: string, extra: Record<string, unknown> = {}): Promise<void> {
  await mkdir(join(directory, ".agentic"), { recursive: true });
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
    schemaVersion: 2,
    executionProfile: "constrained",
    resources: {
      models: [{ id: "model-a", roles: ["implementation", "review"] }],
      harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"], sessionIsolation: true }],
      workers: [
        executionWorker("local-a", ["implementation", "review"]),
        executionWorker("local-b", ["implementation", "review"]),
      ],
    },
    ...extra,
  }), "utf8");
}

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

function explicitConfig(agentStyle: string | undefined, projectName: string): string {
  const record: Record<string, unknown> = {
    schemaVersion: 2,
    projectName,
    defaultMode: "mvp",
    documentationProfile: "minimal",
    taskDirectory: ".tasks",
    docsDirectory: "docs",
  };
  if (agentStyle !== undefined) {
    record.agentStyle = agentStyle;
  }
  return `${JSON.stringify(record, null, 2)}\n`;
}

test("command-handler help options are represented by the canonical reference registry", async () => {
  const helpPaths = new Set(PUBLIC_COMMANDS.flatMap((entry) => entry.variants.map((variant) => {
    const words = variant.usage.split(/\s+/);
    const path: string[] = [];
    for (const word of words) {
      if (word.startsWith("-") || word.startsWith("<") || word.startsWith("[") || word.startsWith("\"")) break;
      path.push(word);
    }
    return path.join(" ");
  })));

  for (const path of helpPaths) {
    const [command, ...subcommands] = path.split(" ");
    const help = await runCommand([command!, ...subcommands, "--help"]);
    assert.equal(help.exitCode, 0, `${path} --help failed: ${help.stdout}${help.stderr}`);

    const sourceUsage = help.stdout.split(/\r?\n/).filter((line) => {
      const usage = line.trim().replace(/^Usage:\s*/, "");
      return /^(?:apk|apkit)\s/.test(usage);
    });
    const documentedFlags = new Set(PUBLIC_COMMANDS
      .find((entry) => entry.command === command)?.variants
      .flatMap((variant) => [...variant.usage.matchAll(/--[a-z][a-z-]*/g)].map((match) => match[0])) ?? []);

    for (const line of sourceUsage) {
      for (const match of line.matchAll(/--[a-z][a-z-]*/g)) {
        assert.ok(documentedFlags.has(match[0]!), `${path} help exposes ${match[0]} without a registry entry`);
      }
    }
  }
});

test("execution resolver keeps profiles independent and handles tie, capacity, and deterministic lanes", () => {
  const worker = (id: string, costClass: "local-free" | "cheap" | "scarce-frontier", location: "local" | "remote" = "local", occupied = 0) => ({
    id,
    modelId: `${id}-model`,
    harnessId: `${id}-harness`,
    location,
    billingMode: costClass === "local-free" ? "free" as const : "metered" as const,
    costClass,
    availability: "available" as const,
    capacity: 1,
    occupied,
    capabilities: { roles: ["implementation"], tools: [], workspaceModes: [], workerProtocols: ["apk-worker-v1"] },
  });
  const registry = {
    models: [],
    harnesses: [],
    workers: [worker("local-a", "local-free"), worker("cheap-b", "cheap"), worker("cheap-a", "cheap"), worker("frontier-a", "scarce-frontier", "remote")],
  };
  const policy = { automatedVerification: true, scope: false, independentReview: false, reviewLevel: "none" as const, evidenceRequired: false, evidenceCategories: [] };

  for (const profile of ["local", "constrained", "balanced", "abundant"] as const) {
    assert.equal(resolveExecutionRoute({ profile, role: "implementation", policy, registry }).resourceId, "local-a");
  }
  assert.equal(resolveExecutionRoute({ profile: "balanced", role: "implementation", policy, registry, override: { preferCostClass: "cheap" } }).resourceId, "cheap-a");
  assert.equal(resolveExecutionRoute({ profile: "local", role: "implementation", policy, registry: { ...registry, workers: [worker("frontier-a", "scarce-frontier", "remote")] } }).kind, "needs-human");
  assert.equal(resolveExecutionRoute({ profile: "balanced", role: "implementation", policy, registry: { ...registry, workers: [worker("local-a", "local-free", "local", 1)] } }).kind, "wait");
  assert.equal(resolveExecutionRoute({ profile: "balanced", role: "verification", policy, registry }).kind, "deterministic");
  assert.equal(resolveExecutionRoute({ profile: "balanced", role: "review", policy, registry }).kind, "deterministic");
  const lightweightReview = { ...policy, independentReview: true, reviewLevel: "lightweight" as const };
  assert.equal(resolveExecutionRoute({
    profile: "constrained",
    role: "review",
    policy: lightweightReview,
    registry: { ...registry, workers: [worker("frontier-only", "scarce-frontier", "remote")] },
  }).kind, "needs-human");
  const diverseRegistry = {
    models: [{ id: "model-a", family: "family-a", roles: ["review"] }, { id: "model-b", family: "family-b", roles: ["review"] }],
    harnesses: [
      { id: "harness-a", sessionIsolation: true, tools: [], workspaceModes: [], subagentSupport: false, workerProtocols: ["apk-worker-v1"] },
      { id: "harness-b", sessionIsolation: true, tools: [], workspaceModes: [], subagentSupport: false, workerProtocols: ["apk-worker-v1"] },
    ],
    workers: [
      { ...worker("review-a", "cheap"), modelId: "model-a", harnessId: "harness-a", capabilities: { roles: ["review"], tools: [], workspaceModes: [], workerProtocols: ["apk-worker-v1"] } },
      { ...worker("review-b", "cheap"), modelId: "model-b", harnessId: "harness-b", capabilities: { roles: ["review"], tools: [], workspaceModes: [], workerProtocols: ["apk-worker-v1"] } },
    ],
  };
  const diverse = resolveExecutionRoute({
    profile: "balanced",
    role: "review",
    policy: { ...lightweightReview, assurance: "diverse", reviewBudget: { maxReviewPasses: 2, maxFrontierReviewPasses: 1, maxFrontierRuns: 1, paidEscalation: false } },
    registry: diverseRegistry,
  });
  assert.equal(diverse.kind, "worker");
  assert.deepEqual(diverse.assurance?.resourceIds, ["review-a", "review-b"]);
  assert.equal(resolveExecutionRoute({
    profile: "balanced",
    role: "review",
    policy: { ...lightweightReview, assurance: "independent", reviewBudget: { maxReviewPasses: 0, maxFrontierReviewPasses: 0, maxFrontierRuns: 0, paidEscalation: false } },
    registry: diverseRegistry,
  }).kind, "budget-exhausted");
});

test("ordinary medium task does not spend constrained scarce-frontier review capacity", () => {
  const task = parseTaskMarkdown(buildTaskMarkdown("0001", "Ordinary Medium", "todo").replace("Risk: low", "Risk: medium"));
  const policy = resolveTaskPolicy(task).requirements;
  assert.equal(policy.assurance, "self-check");
  assert.equal(policy.independentReview, false);

  const frontierReviewWorker = {
    id: "frontier-review",
    modelId: "frontier-model",
    harnessId: "frontier-harness",
    location: "remote" as const,
    billingMode: "metered" as const,
    costClass: "scarce-frontier" as const,
    availability: "available" as const,
    capacity: 1,
    occupied: 0,
    capabilities: { roles: ["review"], tools: [], workspaceModes: [], workerProtocols: ["apk-worker-v1"] },
  };
  const route = resolveExecutionRoute({
    profile: "constrained",
    role: "review",
    policy,
    registry: { models: [], harnesses: [], workers: [frontierReviewWorker] },
  });
  assert.equal(route.kind, "deterministic");
  assert.equal(route.resourceId, undefined);

  const assurance = resolveAssurancePlan({
    policy,
    registry: { models: [], harnesses: [], workers: [frontierReviewWorker] },
  });
  assert.equal(assurance.status, "ready");
  assert.deepEqual(assurance.resourceIds, []);
});

test("frontier review caps remain independent from total review headroom", () => {
  const frontierReview = {
    id: "frontier-review",
    modelId: "frontier-model",
    harnessId: "frontier-harness",
    location: "remote" as const,
    billingMode: "subscription" as const,
    costClass: "scarce-frontier" as const,
    availability: "available" as const,
    capacity: 1,
    occupied: 0,
    capabilities: { roles: ["review"], tools: [], workspaceModes: [], workerProtocols: ["apk-worker-v1"] },
  };
  const cheapReview = {
    ...frontierReview,
    id: "cheap-review",
    modelId: "cheap-model",
    harnessId: "cheap-harness",
    location: "local" as const,
    billingMode: "free" as const,
    costClass: "cheap" as const,
  };
  const policy = {
    automatedVerification: true,
    scope: true,
    independentReview: true,
    reviewLevel: "independent" as const,
    assurance: "independent" as const,
    evidenceRequired: false,
    evidenceCategories: [],
    reviewBudget: { maxReviewPasses: 8, maxFrontierReviewPasses: 1, maxFrontierRuns: 1, paidEscalation: false },
  };
  const frontierOnly = { models: [], harnesses: [], workers: [frontierReview] };
  const initial = resolveAssurancePlan({ policy, registry: frontierOnly, frontierUsage: { reviewPassesUsed: 0, runsUsed: 0 } });
  assert.equal(initial.status, "ready");
  assert.equal(initial.budget.maxReviewPasses, 8);
  assert.equal(initial.budget.maxFrontierReviewPasses, 1);

  for (const frontierUsage of [
    { reviewPassesUsed: 1, runsUsed: 0 },
    { reviewPassesUsed: 0, runsUsed: 1 },
  ]) {
    const exhausted = resolveExecutionRoute({
      profile: "balanced",
      role: "review",
      policy,
      registry: frontierOnly,
      frontierUsage,
    });
    assert.equal(exhausted.kind, "needs-human");
    assert.match(exhausted.explanation, /Frontier review budget exhausted/);
  }

  const localFallback = resolveExecutionRoute({
    profile: "balanced",
    role: "review",
    policy,
    registry: { models: [], harnesses: [], workers: [frontierReview, cheapReview] },
    frontierUsage: { reviewPassesUsed: 1, runsUsed: 1 },
  });
  assert.equal(localFallback.kind, "worker");
  assert.equal(localFallback.resourceId, "cheap-review");
  assert.equal(localFallback.assurance?.budget.maxReviewPasses, 8);
  assert.equal(localFallback.assurance?.budget.maxFrontierReviewPasses, 1);
  assert.equal(localFallback.assurance?.budget.maxFrontierRuns, 1);

  const blockedImplementation = resolveExecutionRoute({
    profile: "constrained",
    role: "implementation",
    complexity: "complex",
    policy,
    registry: frontierOnly,
    frontierUsage: { runsUsed: 1 },
  });
  assert.equal(blockedImplementation.kind, "needs-human");
  assert.match(
    blockedImplementation.candidates[0]?.reasons.join(" ") ?? "",
    /recorded frontier review\/run budget is exhausted/,
  );

  for (const override of [
    { resourceId: "frontier-review" },
    { resourceId: "frontier-review", allowProfileBypass: true },
  ]) {
    const blockedOverride = resolveExecutionRoute({
      profile: "balanced",
      role: "review",
      policy,
      registry: { models: [], harnesses: [], workers: [frontierReview, cheapReview] },
      frontierUsage: { reviewPassesUsed: 1, runsUsed: 1 },
      override,
    });
    assert.notEqual(blockedOverride.kind, "worker");
    assert.match(
      blockedOverride.candidates.find((candidate) => candidate.resourceId === "frontier-review")?.reasons.join(" ") ?? "",
      /recorded frontier review\/run budget is exhausted/,
    );
  }

  const blockedCalibration = resolveExecutionRoute({
    profile: "balanced",
    role: "review",
    policy,
    registry: { models: [], harnesses: [], workers: [frontierReview, cheapReview] },
    frontierUsage: { reviewPassesUsed: 1, runsUsed: 1 },
    calibrationRoute: "frontier-review",
  });
  assert.equal(blockedCalibration.resourceId, "cheap-review");
  assert.equal(blockedCalibration.routeSource, "resolver");
});

test("CLI resources detect keeps credential-like endpoints out of human and JSON output", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const configPath = join(directory, ".agentic", "config.json");
    const worker = {
      id: "worker-a",
      modelId: "model-a",
      harnessId: "harness-a",
      location: "local",
      billingMode: "free",
      costClass: "local-free",
      availability: "available",
      capacity: 1,
      capabilities: { roles: ["implementation"] },
    };
    const base = {
      schemaVersion: 2,
      resources: {
        models: [{ id: "model-a", roles: ["implementation"] }],
        harnesses: [{ id: "harness-a", workerProtocols: ["apk-worker-v1"] }],
      },
    };

    await writeFile(configPath, JSON.stringify({
      ...base,
      resources: {
        ...base.resources,
        workers: [{ ...worker, endpoint: "https://user:TOPSECRETPW@example.com/v1" }],
      },
    }), "utf8");
    const json = await runCommand(["resources", "detect", "--json"], directory);
    assert.equal(json.exitCode, 0, `${json.stdout}${json.stderr}`);
    assert.doesNotMatch(json.stdout, /TOPSECRETPW/);
    assert.doesNotMatch(json.stderr, /TOPSECRETPW/);

    const human = await runCommand(["resources", "detect"], directory);
    assert.equal(human.exitCode, 0, `${human.stdout}${human.stderr}`);
    assert.doesNotMatch(human.stdout, /TOPSECRETPW/);
    assert.doesNotMatch(human.stderr, /TOPSECRETPW/);

    await writeFile(configPath, JSON.stringify({
      ...base,
      resources: {
        ...base.resources,
        workers: [{ ...worker, endpoint: "https://example.com/v1?key=TOPSECRETPW" }],
      },
    }), "utf8");
    const rejected = await runCommand(["resources", "detect", "--json"], directory);
    assert.equal(rejected.exitCode, 1);
    assert.doesNotMatch(rejected.stdout, /TOPSECRETPW/);
    assert.doesNotMatch(rejected.stderr, /TOPSECRETPW/);
  });
});

test("CLI execution explain keeps --json valid with saved calibration", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-task.md"), buildTaskMarkdown("0001", "Task", "todo"), "utf8");
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({
      schemaVersion: 2,
      executionCalibration: {
        profile: "constrained",
        inventoryFingerprint: "deadbeef",
        generatedAt: "2026-01-01T00:00:00Z",
        planner: "codex",
        routes: { implementation: "worker-a" },
      },
    }), "utf8");

    const result = await runCommand(["execution", "explain", "0001", "--role", "implementation", "--json"], directory);
    assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
    const payload = JSON.parse(result.stdout) as { calibration?: { status?: string } };
    assert.equal(payload.calibration?.status, "stale");
  });
});

test("CLI execution explain uses a current calibration route with provenance", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    await writeFile(join(directory, ".tasks/0001-task.md"), buildTaskMarkdown("0001", "Task", "todo"), "utf8");

    const applied = await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "local-b" },
      planner: "codex",
    }), "--apply"], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);

    const result = await runCommand(["execution", "explain", "0001", "--role", "implementation", "--json"], directory);
    assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
    const payload = JSON.parse(result.stdout) as {
      resourceId?: string;
      routeSource?: string;
      profileSource?: string;
      calibration?: { status?: string; routeApplied?: boolean };
    };
    assert.equal(payload.resourceId, "local-b");
    assert.equal(payload.routeSource, "calibration");
    assert.equal(payload.profileSource, "calibration");
    assert.equal(payload.calibration?.status, "current");
    assert.equal(payload.calibration?.routeApplied, true);
  });
});

test("CLI execution explain ignores stale calibration and falls back to the resolver", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    await writeFile(join(directory, ".tasks/0001-task.md"), buildTaskMarkdown("0001", "Task", "todo"), "utf8");
    const applied = await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "local-b" },
      planner: "codex",
    }), "--apply"], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);

    const configPath = join(directory, ".agentic", "config.json");
    const config = JSON.parse(await readFile(configPath, "utf8")) as { resources: { workers: unknown[] } };
    config.resources.workers.push(executionWorker("local-c", ["implementation"]));
    await writeFile(configPath, JSON.stringify(config), "utf8");

    const result = await runCommand(["execution", "explain", "0001", "--role", "implementation", "--json"], directory);
    assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
    const payload = JSON.parse(result.stdout) as {
      resourceId?: string;
      routeSource?: string;
      calibration?: { status?: string; routeApplied?: boolean };
    };
    assert.equal(payload.resourceId, "local-a");
    assert.equal(payload.routeSource, "resolver");
    assert.equal(payload.calibration?.status, "stale");
    assert.equal(payload.calibration?.routeApplied, false);
  });
});

test("CLI execution explain lets a user override outrank current calibration", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory, { executionOverrides: { resourceId: "local-a" } });
    await writeFile(join(directory, ".tasks/0001-task.md"), buildTaskMarkdown("0001", "Task", "todo"), "utf8");
    const applied = await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "local-b" },
      planner: "codex",
    }), "--apply"], directory);
    assert.equal(applied.exitCode, 0, `${applied.stdout}${applied.stderr}`);

    const result = await runCommand(["execution", "explain", "0001", "--role", "implementation", "--json"], directory);
    assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
    const payload = JSON.parse(result.stdout) as { resourceId?: string; routeSource?: string; calibration?: { status?: string } };
    assert.equal(payload.resourceId, "local-a");
    assert.equal(payload.routeSource, "override");
    assert.equal(payload.calibration?.status, "current");
  });
});

test("CLI execution explain clamps calibration assurance to canonical policy", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    const taskPath = join(directory, ".tasks/0001-task.md");

    await writeFile(taskPath, buildTaskMarkdown("0001", "Task", "todo").replace("Risk: low", "Risk: medium"), "utf8");
    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { review: "local-a" },
      assuranceMinimum: "fresh-context",
      planner: "codex",
    }), "--apply"], directory);
    const medium = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "review", "--json"], directory)).stdout) as {
      kind?: string;
      assurance?: { required?: string; canonicalRequired?: string; calibrationPreference?: string };
    };
    assert.equal(medium.kind, "deterministic");
    assert.equal(medium.assurance, undefined);

    await writeFile(taskPath, buildTaskMarkdown("0001", "Task", "todo").replace("Risk: low", "Risk: high"), "utf8");
    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { review: "local-a" },
      assuranceMinimum: "none",
      planner: "codex",
    }), "--apply"], directory);
    const high = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "review", "--json"], directory)).stdout) as {
      assurance?: { required?: string; canonicalRequired?: string; calibrationPreference?: string };
    };
    assert.equal(high.assurance?.canonicalRequired, "fresh-context");
    assert.equal(high.assurance?.required, "fresh-context");
    assert.equal(high.assurance?.calibrationPreference, undefined);

    await writeFile(taskPath, buildTaskMarkdown("0001", "Task", "todo").replace("Risk: low", "Risk: critical"), "utf8");
    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { review: "local-a" },
      assuranceMinimum: "self-check",
      planner: "codex",
    }), "--apply"], directory);
    const critical = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "review", "--json"], directory)).stdout) as {
      assurance?: { required?: string; canonicalRequired?: string };
    };
    assert.equal(critical.assurance?.canonicalRequired, "independent");
    assert.equal(critical.assurance?.required, "independent");
  });
});

test("CLI execution explain honors current calibration wait and needs-human sentinels", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    await writeFile(join(directory, ".tasks/0001-task.md"), buildTaskMarkdown("0001", "Task", "todo"), "utf8");

    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "wait" },
      planner: "codex",
    }), "--apply"], directory);
    const wait = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "implementation", "--json"], directory)).stdout) as {
      kind?: string;
      queue?: string;
      routeSource?: string;
      calibration?: { status?: string; routeApplied?: boolean; routeRecommendation?: string };
    };
    assert.equal(wait.kind, "wait");
    assert.equal(wait.queue, "wait");
    assert.equal(wait.routeSource, "calibration");
    assert.equal(wait.calibration?.status, "current");
    assert.equal(wait.calibration?.routeApplied, true);
    assert.equal(wait.calibration?.routeRecommendation, "wait");

    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "needs-human" },
      planner: "codex",
    }), "--apply"], directory);
    const human = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "implementation", "--json"], directory)).stdout) as {
      kind?: string;
      queue?: string;
      routeSource?: string;
      resourceId?: string;
      calibration?: { routeApplied?: boolean };
    };
    assert.equal(human.kind, "needs-human");
    assert.equal(human.queue, "manual");
    assert.equal(human.routeSource, "calibration");
    assert.equal(human.resourceId, undefined);
    assert.equal(human.calibration?.routeApplied, true);

    // A deterministic lane (verification) is also pausable by current calibration.
    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { verification: "wait" },
      planner: "codex",
    }), "--apply"], directory);
    const verificationWait = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "verification", "--json"], directory)).stdout) as {
      kind?: string;
      queue?: string;
      routeSource?: string;
      calibration?: { routeApplied?: boolean };
    };
    assert.equal(verificationWait.kind, "wait");
    assert.equal(verificationWait.queue, "wait");
    assert.equal(verificationWait.routeSource, "calibration");
    assert.equal(verificationWait.calibration?.routeApplied, true);
  });
});

test("CLI execution explain ignores a stale sentinel and lets an override outrank wait", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    await writeFile(join(directory, ".tasks/0001-task.md"), buildTaskMarkdown("0001", "Task", "todo"), "utf8");
    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "wait" },
      planner: "codex",
    }), "--apply"], directory);

    const overridden = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "implementation", "--resource", "local-b", "--json"], directory)).stdout) as {
      kind?: string;
      resourceId?: string;
      routeSource?: string;
    };
    assert.equal(overridden.resourceId, "local-b");
    assert.equal(overridden.kind, "worker");
    assert.equal(overridden.routeSource, "override");

    const configPath = join(directory, ".agentic", "config.json");
    const config = JSON.parse(await readFile(configPath, "utf8")) as { resources: { workers: unknown[] } };
    config.resources.workers.push(executionWorker("local-c", ["implementation"]));
    await writeFile(configPath, JSON.stringify(config), "utf8");
    const stale = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "implementation", "--json"], directory)).stdout) as {
      kind?: string;
      resourceId?: string;
      routeSource?: string;
      calibration?: { status?: string; routeApplied?: boolean };
    };
    assert.equal(stale.calibration?.status, "stale");
    assert.equal(stale.calibration?.routeApplied, false);
    assert.equal(stale.kind, "worker");
    assert.equal(stale.resourceId, "local-a");
    assert.equal(stale.routeSource, "resolver");
  });
});

test("deterministic calibration sentinel never bypasses canonical semantic review", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    const taskPath = join(directory, ".tasks/0001-task.md");

    await writeFile(taskPath, buildTaskMarkdown("0001", "Task", "todo"), "utf8");
    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { verification: "deterministic" },
      planner: "codex",
    }), "--apply"], directory);
    const verification = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "verification", "--json"], directory)).stdout) as {
      kind?: string;
      routeSource?: string;
      calibration?: { routeApplied?: boolean };
    };
    assert.equal(verification.kind, "deterministic");
    assert.equal(verification.routeSource, "deterministic");
    assert.equal(verification.calibration?.routeApplied, true);

    await writeFile(taskPath, buildTaskMarkdown("0001", "Task", "todo").replace("Risk: low", "Risk: high"), "utf8");
    await runCommand(["execution", "calibrate", "--recommendation", JSON.stringify({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { review: "deterministic" },
      planner: "codex",
    }), "--apply"], directory);
    const review = JSON.parse((await runCommand(["execution", "explain", "0001", "--role", "review", "--json"], directory)).stdout) as {
      kind?: string;
      routeSource?: string;
      assurance?: { canonicalRequired?: string; required?: string };
      calibration?: { routeApplied?: boolean; reason?: string };
    };
    assert.notEqual(review.kind, "deterministic");
    assert.equal(review.assurance?.canonicalRequired, "fresh-context");
    assert.equal(review.assurance?.required, "fresh-context");
    assert.equal(review.calibration?.routeApplied, false);
    assert.match(review.calibration?.reason ?? "", /incompatible|authoritative/i);
  });
});

test("execution resolver applies wait, needs-human, and override precedence deterministically", () => {
  const registry = {
    models: [],
    harnesses: [],
    workers: [executionWorker("local-a", ["implementation"])],
  };
  const calibration = {
    status: "current" as const,
    planner: "codex",
    inventoryFingerprint: "fp",
    routeRecommendation: "wait",
    routeApplied: false,
    reason: "seed",
  };
  const waitRoute = resolveExecutionRoute({
    profile: "constrained",
    profileSource: "calibration",
    role: "implementation",
    policy: BASE_EXECUTION_POLICY,
    registry,
    calibrationRoute: "wait",
    calibration,
  });
  assert.equal(waitRoute.kind, "wait");
  assert.equal(waitRoute.queue, "wait");
  assert.equal(waitRoute.routeSource, "calibration");
  assert.equal(waitRoute.calibration?.routeApplied, true);

  const humanRoute = resolveExecutionRoute({
    profile: "constrained",
    profileSource: "calibration",
    role: "implementation",
    policy: BASE_EXECUTION_POLICY,
    registry,
    calibrationRoute: "needs-human",
    calibration: { ...calibration, routeRecommendation: "needs-human" },
  });
  assert.equal(humanRoute.kind, "needs-human");
  assert.equal(humanRoute.queue, "manual");
  assert.equal(humanRoute.routeSource, "calibration");
  assert.equal(humanRoute.calibration?.routeApplied, true);

  const overrideRoute = resolveExecutionRoute({
    profile: "constrained",
    profileSource: "calibration",
    role: "implementation",
    policy: BASE_EXECUTION_POLICY,
    registry,
    calibrationRoute: "wait",
    calibration,
    override: { resourceId: "local-a" },
  });
  assert.equal(overrideRoute.resourceId, "local-a");
  assert.equal(overrideRoute.routeSource, "override");
  assert.equal(overrideRoute.calibration?.routeApplied, false);
});

test("calibration wait/needs-human pause deterministic lanes while soft preferences do not defeat them", () => {
  const registry = {
    models: [],
    harnesses: [],
    workers: [executionWorker("local-a", ["implementation"])],
  };
  const calibration = {
    status: "current" as const,
    planner: "codex",
    inventoryFingerprint: "fp",
    routeApplied: false,
    reason: "seed",
  };

  const waitVerification = resolveExecutionRoute({
    profile: "constrained",
    profileSource: "calibration",
    role: "verification",
    policy: BASE_EXECUTION_POLICY,
    registry,
    calibrationRoute: "wait",
    calibration: { ...calibration, routeRecommendation: "wait" },
  });
  assert.equal(waitVerification.kind, "wait");
  assert.equal(waitVerification.queue, "wait");
  assert.equal(waitVerification.routeSource, "calibration");
  assert.equal(waitVerification.calibration?.routeApplied, true);

  const humanVerification = resolveExecutionRoute({
    profile: "constrained",
    profileSource: "calibration",
    role: "verification",
    policy: BASE_EXECUTION_POLICY,
    registry,
    calibrationRoute: "needs-human",
    calibration: { ...calibration, routeRecommendation: "needs-human" },
  });
  assert.equal(humanVerification.kind, "needs-human");
  assert.equal(humanVerification.queue, "manual");
  assert.equal(humanVerification.routeSource, "calibration");

  // A soft location/cost preference must not defeat the conservative pause.
  const softPreference = resolveExecutionRoute({
    profile: "constrained",
    profileSource: "calibration",
    role: "implementation",
    policy: BASE_EXECUTION_POLICY,
    registry,
    calibrationRoute: "wait",
    calibration: { ...calibration, routeRecommendation: "wait" },
    override: { preferCostClass: "cheap" },
  });
  assert.equal(softPreference.kind, "wait");
  assert.equal(softPreference.routeSource, "calibration");

  // A hard resource selection outranks the sentinel.
  const hardOverride = resolveExecutionRoute({
    profile: "constrained",
    profileSource: "calibration",
    role: "implementation",
    policy: BASE_EXECUTION_POLICY,
    registry,
    calibrationRoute: "wait",
    calibration: { ...calibration, routeRecommendation: "wait" },
    override: { resourceId: "local-a" },
  });
  assert.equal(hardOverride.resourceId, "local-a");
  assert.equal(hardOverride.routeSource, "override");
  assert.equal(hardOverride.kind, "worker");
});

test("execution resolver rejects an ineligible calibrated worker and clamps assurance", () => {
  const registry = {
    models: [],
    harnesses: [],
    workers: [
      executionWorker("local-a", ["implementation"]),
      executionWorker("local-b", ["implementation"], { occupied: 1 }),
    ],
  };
  const route = resolveExecutionRoute({
    profile: "constrained",
    profileSource: "calibration",
    role: "implementation",
    policy: BASE_EXECUTION_POLICY,
    registry,
    calibrationRoute: "local-b",
    calibration: {
      status: "current",
      planner: "codex",
      inventoryFingerprint: "fp",
      routeRecommendation: "local-b",
      routeApplied: false,
      reason: "seed",
    },
  });
  assert.equal(route.resourceId, "local-a");
  assert.equal(route.routeSource, "resolver");
  assert.equal(route.calibration?.routeApplied, false);

  assert.equal(resolveAssurancePlan({ policy: BASE_EXECUTION_POLICY, registry }).canonicalRequired, "none");
  const raised = resolveAssurancePlan({ policy: BASE_EXECUTION_POLICY, registry, assuranceFloor: "fresh-context" });
  assert.equal(raised.canonicalRequired, "none");
  assert.equal(raised.required, "fresh-context");
  const highPolicy = { ...BASE_EXECUTION_POLICY, assurance: "fresh-context" as const, independentReview: true };
  const notLowered = resolveAssurancePlan({ policy: highPolicy, registry, assuranceFloor: "none" });
  assert.equal(notLowered.required, "fresh-context");
  assert.equal(notLowered.calibrationPreference, undefined);
  const criticalPolicy = { ...BASE_EXECUTION_POLICY, assurance: "independent" as const, independentReview: true };
  const critical = resolveAssurancePlan({ policy: criticalPolicy, registry, assuranceFloor: "self-check" });
  assert.equal(critical.required, "independent");
});

test("CLI tasks --all shows every parsed task", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");
    await writeFile(join(tasksDir, "0002-done-task.md"), buildTaskMarkdown("0002", "Done Task", "done", "archive"), "utf8");

    const allResult = await runCommand(["tasks", "--all"], directory);
    assert.equal(allResult.exitCode, 0);
    assert.match(allResult.stdout, /0001/);
    assert.match(allResult.stdout, /0002/);
  });
});

test("CLI tasks --state done shows done tasks", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(join(tasksDir, "0001-todo-task.md"), buildTaskMarkdown("0001", "Todo Task", "todo"), "utf8");
    await writeFile(join(tasksDir, "0002-done-task.md"), buildTaskMarkdown("0002", "Done Task", "done", "archive"), "utf8");

    const stateResult = await runCommand(["tasks", "--state", "done"], directory);
    assert.equal(stateResult.exitCode, 0);
    assert.doesNotMatch(stateResult.stdout, /0001/);
    assert.match(stateResult.stdout, /0002/);
  });
});

test("CLI doctor advises on explicit caveman style without mutating config or failing", async () => {
  await withTempDirectory(async (directory) => {
    const agenticDir = join(directory, ".agentic");
    await mkdir(agenticDir, { recursive: true });
    const configPath = join(agenticDir, "config.json");
    const config = explicitConfig("caveman", "Caveman Project");
    await writeFile(configPath, config, "utf8");

    const result = await runCommand(["doctor"], directory);

    assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
    assert.match(result.stdout, /agent-style: agentStyle: caveman is explicitly set/);
    assert.match(result.stdout, /defaults omitted\/new agentStyle to normal/);
    assert.match(result.stdout, /preserves an explicit value intentionally/);
    assert.match(result.stdout, /Remove the setting or set agentStyle to normal/);
    assert.doesNotMatch(result.stdout, /legacy|deprecated|failed to migrate/i);
    assert.equal(await readFile(configPath, "utf8"), config);
  });
});

test("CLI doctor stays quiet for explicit normal and omitted agentStyle", async () => {
  for (const agentStyle of ["normal", undefined] as const) {
    await withTempDirectory(async (directory) => {
      const agenticDir = join(directory, ".agentic");
      await mkdir(agenticDir, { recursive: true });
      const configPath = join(agenticDir, "config.json");
      const config = explicitConfig(agentStyle, "Quiet Project");
      await writeFile(configPath, config, "utf8");

      const result = await runCommand(["doctor"], directory);

      assert.equal(result.exitCode, 0, `${result.stdout}${result.stderr}`);
      assert.doesNotMatch(result.stdout, /agent-style/);
      assert.equal(await readFile(configPath, "utf8"), config);
    });
  }
});

test("CLI task create rejects overlapping allowed and forbidden paths before writing", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");

    const result = await runCommand([
      "task", "create",
      "--title", "Scoped Internal App Change",
      "--mode", "product",
      "--lane", "implementation",
      "--scope", "tasks",
      "--risk", "medium",
      "--context", "AGENTS.md",
      "--allowed", "internal/app/asset/**",
      "--forbidden", "internal/app/**",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.match(`${result.stdout}${result.stderr}`, /positive allowedFiles already bounds edits/);
    assert.match(`${result.stdout}${result.stderr}`, /remove or narrow the broad forbidden parent/);
    await assert.rejects(
      () => readFile(join(directory, ".tasks", "0001-scoped-internal-app-change.md"), "utf8"),
      /ENOENT/,
    );
  });
});

test("CLI task create reports malformed structured verification", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");

    const result = await runCommand([
      "task", "create",
      "--title", "Bad Verification Task",
      "--mode", "mvp",
      "--lane", "release",
      "--scope", "cli",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "src/cli/index.ts",
      "--verification-json", JSON.stringify([{
        id: "broken",
        type: "manual",
        required: true,
        environment: "local",
        profile: "integration",
        command: "pnpm test",
      }]),
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/manual checks require instruction/) || result.stderr.match(/manual checks require instruction/),
      "Expected actionable structured verification error",
    );
  });
});

test("CLI task create supports explicit --goal", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await runCommand([
      "task", "create",
      "--title", "Goal Task",
      "--goal", "Use this detailed goal.",
      "--mode", "mvp",
      "--lane", "implementation",
      "--scope", "cli",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "src/cli/index.ts",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 0);
    assert.match(
      await readFile(join(directory, ".tasks", "0001-goal-task.md"), "utf8"),
      /Use this detailed goal\./,
    );
  });
});

test("CLI task create supports bugfix template defaults", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");

    const result = await runCommand([
      "task", "create",
      "--template", "bugfix",
      "--title", "Fix Parser",
      "--scope", "cli",
      "--allowed", "src/cli/index.ts",
    ], directory);

    assert.equal(result.exitCode, 0);
    const content = await readFile(join(directory, ".tasks", "0001-fix-parser.md"), "utf8");
    assert.match(content, /Lane: bugfix/);
    assert.match(content, /Risk: medium/);
    assert.match(content, /Tags: bugfix/);
    assert.match(content, /"command":"pnpm test"/);
  });
});

test("CLI task create template allows explicit overrides", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");

    const result = await runCommand([
      "task", "create",
      "--template", "docs",
      "--title", "Document CLI",
      "--mode", "maintenance",
      "--risk", "medium",
      "--tags", "docs,cli",
      "--scope", "docs",
      "--allowed", "README.md",
    ], directory);

    assert.equal(result.exitCode, 0);
    const content = await readFile(join(directory, ".tasks", "0001-document-cli.md"), "utf8");
    assert.match(content, /Mode: maintenance/);
    assert.match(content, /Risk: medium/);
    assert.match(content, /Tags: docs,cli/);
    assert.match(content, /"apkOperation":"lint"/);
    assert.doesNotMatch(content, /"command":"pnpm (?:test|lint)"/);
  });
});

test("CLI task create supports typed domain templates with correctness guardrails", async () => {
  const types = [
    "feature",
    "bugfix",
    "refactor",
    "docs",
    "audit",
    "test",
    "migration",
    "async-worker",
    "provider-integration",
    "deployment",
    "benchmark",
    "security",
    "release",
  ];
  const guardedTypes = new Set([
    "bugfix",
    "refactor",
    "migration",
    "async-worker",
    "provider-integration",
    "deployment",
    "benchmark",
    "security",
    "release",
  ]);

  for (const type of types) {
    await withTempDirectory(async (directory) => {
      await mkdir(join(directory, ".agentic"), { recursive: true });
      await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");

      const result = await runCommand([
        "task", "create",
        "--type", type,
        "--title", `Template ${type}`,
        "--scope", "tasks",
        "--allowed", "src/example.ts",
      ], directory);

      assert.equal(result.exitCode, 0, `${type}: ${result.stdout}${result.stderr}`);
      const content = await readFile(join(directory, ".tasks", `0001-template-${type}.md`), "utf8");
      assert.match(content, new RegExp(`^Type: ${type}$`, "m"));
      assert.match(content, /## Verification/);
      assert.doesNotMatch(content, /## Verification commands/);
      if (type === "benchmark") {
        assert.match(content, /"evidenceType":"benchmark"/);
        assert.match(content, /"command":"pnpm benchmark"/);
      }
      if (guardedTypes.has(type)) {
        assert.match(content, /## Correctness assumptions/);
        assert.match(content, /## Counterexample searches/);
      }
    });
  }
});

test("CLI task create accepts template aliases and overrides typed guardrails", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");

    const result = await runCommand([
      "task", "create",
      "--template", "provider",
      "--title", "Provider Adapter",
      "--scope", "integration",
      "--allowed", "src/provider.ts",
      "--assumptions", "The provider is called through a sandbox.",
    ], directory);

    assert.equal(result.exitCode, 0);
    const content = await readFile(join(directory, ".tasks", "0001-provider-adapter.md"), "utf8");
    assert.match(content, /^Type: provider-integration$/m);
    assert.match(content, /Tags: provider,integration/);
    assert.match(content, /The provider is called through a sandbox\./);
    assert.doesNotMatch(content, /The external provider can be slow/);
  });
});

test("CLI task create rejects unknown template", async () => {
  const result = await runCommand([
    "task", "create",
    "--template", "unknown",
    "--title", "Bad Template",
    "--scope", "cli",
    "--allowed", "src/cli/index.ts",
  ]);

  assert.equal(result.exitCode, 1);
  assert.ok(
    result.stdout.match(/--template must be one of/) || result.stderr.match(/--template must be one of/),
    "Expected unknown template error",
  );
});

test("CLI task create rejects flag values that are missing", async () => {
  await withTempDirectory(async (directory) => {
    const result = await runCommand([
      "task", "create",
      "--title", "--mode",
      "mvp",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/--title requires a value/) || result.stderr.match(/--title requires a value/),
      "Expected missing value error",
    );
  });
});

test("CLI task create rejects missing title", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await runCommand([
      "task", "create",
      "--mode", "mvp",
      "--lane", "implementation",
      "--scope", "cli",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "test.ts",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/--title is required/) || result.stderr.match(/--title is required/),
      "Expected missing title error",
    );
  });
});

test("CLI task create rejects invalid mode", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await runCommand([
      "task", "create",
      "--title", "Bad Mode",
      "--mode", "invalid",
      "--lane", "implementation",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "test.ts",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/--mode must be one of/) || result.stderr.match(/--mode must be one of/),
      "Expected invalid mode error",
    );
  });
});

test("CLI task create rejects missing dependency", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await runCommand([
      "task", "create",
      "--title", "Missing Dep",
      "--mode", "mvp",
      "--lane", "implementation",
      "--scope", "cli",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "test.ts",
      "--verification", "pnpm test",
      "--depends", "9999",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/Dependency validation failed/) || result.stderr.match(/Dependency validation failed/),
      "Expected dependency validation error",
    );
  });
});

test("CLI task create increments id after existing task", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0005-existing-task.md"),
      buildTaskMarkdown("0005", "Existing Task", "done", "archive"),
      "utf8",
    );
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await runCommand([
      "task", "create",
      "--title", "Next Task",
      "--mode", "product",
      "--lane", "tasks",
      "--scope", "cli",
      "--risk", "medium",
      "--context", "AGENTS.md",
      "--allowed", ".tasks/0006-next-task.md",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Created: \.tasks\/0006-next-task\.md/);
  });
});

test("CLI task create rejects duplicate file path", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    await runCommand([
      "task", "create",
      "--title", "Example Task",
      "--mode", "mvp",
      "--lane", "implementation",
      "--scope", "cli",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", ".tasks/0001-example-task.md",
      "--verification", "pnpm test",
    ], directory);

    const result = await runCommand([
      "task", "create",
      "--title", "Example Task",
      "--mode", "mvp",
      "--lane", "implementation",
      "--scope", "cli",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", ".tasks/0001-example-task.md",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/Task file already exists/) || result.stderr.match(/Task file already exists/),
      "Expected duplicate file error",
    );
  });
});

test("CLI task archive refuses non-terminal task", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-todo-task.md"),
      buildTaskMarkdown("0001", "Todo Task", "todo"),
      "utf8",
    );

    const result = await runCommand(["task", "archive", "0001"], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/only done or canceled tasks can be archived/) || result.stderr.match(/only done or canceled tasks can be archived/),
      "Expected non-done refusal error",
    );
  });
});

test("CLI task archive reports error for missing task id", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });

    const result = await runCommand(["task", "archive", "9999"], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/Task file not found/) || result.stderr.match(/Task file not found/),
      "Expected task not found error",
    );
  });
});

test("CLI tasks shows only active tasks after archive", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );
    await writeFile(
      join(tasksDir, "0002-todo-task.md"),
      buildTaskMarkdown("0002", "Todo Task", "todo"),
      "utf8",
    );

    await runCommand(["task", "archive", "0001"], directory);

    const result = await runCommand(["tasks"], directory);

    assert.equal(result.exitCode, 0);
    assert.doesNotMatch(result.stdout, /0001/);
    assert.match(result.stdout, /0002/);
  });
});

test("CLI task archive rejects unknown flags before moving task", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );

    const result = await runCommand(["task", "archive", "0001", "--unknown"], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/Unknown option: --unknown/) || result.stderr.match(/Unknown option: --unknown/),
      "Expected unknown option error",
    );
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "0001-done-task.md")),
      "Task should not be moved",
    );
  });
});

test("CLI task archive --all rejects unknown flags", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );

    const result = await runCommand(["task", "archive", "--all", "--unknown"], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/Unknown option: --unknown/) || result.stderr.match(/Unknown option: --unknown/),
      "Expected unknown option error",
    );
  });
});

test("CLI task archive --all rejects extra positional args", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );

    const result = await runCommand(["task", "archive", "--all", "0001"], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/no positional args/) || result.stderr.match(/no positional args/),
      "Expected positional args error",
    );
  });
});

test("CLI tasks --all includes archived task files", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0002-todo-task.md"),
      buildTaskMarkdown("0002", "Todo Task", "todo"),
      "utf8",
    );
    await mkdir(join(tasksDir, "archive"), { recursive: true });
    await writeFile(
      join(tasksDir, "archive", "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );

    const defaultResult = await runCommand(["tasks"], directory);
    assert.equal(defaultResult.exitCode, 0);
    assert.doesNotMatch(defaultResult.stdout, /0001/, "Default view should exclude archived tasks");
    assert.match(defaultResult.stdout, /0002/, "Default view should include active tasks");

    const allResult = await runCommand(["tasks", "--all"], directory);
    assert.equal(allResult.exitCode, 0);
    assert.match(allResult.stdout, /0001/, "--all should include archived tasks");
    assert.match(allResult.stdout, /0002/, "--all should include active tasks");
  });
});

test("CLI task create rejects missing --scope", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await runCommand([
      "task", "create",
      "--title", "No Scope Task",
      "--mode", "mvp",
      "--lane", "implementation",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--allowed", "test.ts",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/--scope must include/) || result.stderr.match(/--scope must include/),
      "Expected missing scope error",
    );
  });
});

test("CLI task create rejects missing --allowed", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await runCommand([
      "task", "create",
      "--title", "No Allowed Task",
      "--mode", "mvp",
      "--lane", "implementation",
      "--scope", "cli",
      "--risk", "low",
      "--context", "AGENTS.md",
      "--verification", "pnpm test",
    ], directory);

    assert.equal(result.exitCode, 1);
    assert.ok(
      result.stdout.match(/--allowed must include/) || result.stderr.match(/--allowed must include/),
      "Expected missing allowed error",
    );
  });
});

test("CLI task archive --all reports archive path collisions as skipped", async () => {
  await withTempDirectory(async (directory) => {
    const tasksDir = join(directory, ".tasks");
    await mkdir(tasksDir, { recursive: true });
    await writeFile(
      join(tasksDir, "0001-done-task.md"),
      buildTaskMarkdown("0001", "Done Task", "done", "archive"),
      "utf8",
    );
    await mkdir(join(tasksDir, "archive"), { recursive: true });
    await writeFile(
      join(tasksDir, "archive", "0001-done-task.md"),
      "existing",
      "utf8",
    );

    const result = await runCommand(["task", "archive", "--all"], directory);

    assert.equal(result.exitCode, 0);
    assert.ok(
      result.stdout.match(/Skipped: 0001[\s\S]*Archive path already exists/) || result.stderr.match(/Skipped: 0001[\s\S]*Archive path already exists/),
      "Expected archive collision skip reason",
    );
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "0001-done-task.md")),
      "Source task should not be moved",
    );
  });
});

test("CLI archive preview and apply expose ignored destinations and preserve source bytes", async () => {
  await withTempDirectory(async (directory) => {
    await runCommand(["init"], directory);
    execFileSync("git", ["init", "--quiet"], { cwd: directory });
    const source = join(directory, ".tasks/0009-done.md");
    const content = buildTaskMarkdown("0009", "Done", "done", "archive");
    await writeFile(source, content);
    await writeFile(join(directory, ".gitignore"), ".tasks/archive/\n");
    const preview = await runCommand(["task", "archive", "0009", "--preview"], directory);
    assert.match(preview.stdout + preview.stderr, /Archive destination.*ignored by/);
    const applied = await runCommand(["task", "archive", "0009", "--apply"], directory);
    assert.equal(applied.exitCode, 1);
    assert.match(applied.stdout + applied.stderr, /\.gitignore/);
    assert.equal(await readFile(source, "utf8"), content);
  });
});


test("adopt preview distinguishes schema markers from incompatible task contracts", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"));
    await mkdir(join(directory, ".agentic"));
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2 }));
    const valid = await readFile(join(TEST_ROOT, "src/core/tasks/fixtures/v0.3.1/.tasks/0001-legacy-task.md"), "utf8");
    const broken = valid.replace("Mode: maintenance", "Mode: bugfix");
    await writeFile(join(directory, ".tasks/0001.md"), broken);
    const result = await runCommand(["adopt", "--preview"], directory);
    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /Schema-marker migration: not required; task-contract repair: required/);
    assert.match(result.stdout, /incompatible=1/);
    assert.match(result.stderr, /schemaVersion migration does not repair task content/);
    assert.match(result.stderr, /candidate\/baseline-bound provenance/);
    assert.equal(await readFile(join(directory, ".tasks/0001.md"), "utf8"), broken);
  });
});


interface WorkersPayload {
  workers: Array<{ id: string; state: string; occupied: number; remainingSlots: number; currentTaskId?: string; currentRunId?: string; stateReason: string }>;
  diagnostics: string[];
}

async function recordWorkerFixture(directory: string, taskId: string, runId: string, options: {
  resourceId?: string; activated?: boolean; malformed?: boolean;
} = {}): Promise<void> {
  const path = join(directory, ".agentic/sessions/work", taskId, runId);
  await mkdir(path, { recursive: true });
  await writeFile(join(path, "metadata.json"), JSON.stringify({
    protocol: options.malformed ? "invalid" : "apk-worker-v1", taskId, runId,
    owner: "fixture", role: "implement", resourceId: options.resourceId ?? "local-a",
  }));
  if (options.activated !== false) await writeFile(join(path, "activation.json"), JSON.stringify({ protocol: "apk-worker-v1", taskId, runId }));
}

async function workerPayload(directory: string): Promise<WorkersPayload> {
  const result = await runCommand(["workers", "--json"], directory);
  assert.equal(result.exitCode, 0, result.stderr);
  const payload = JSON.parse(result.stdout) as WorkersPayload;
  assert.deepEqual(Object.keys(payload).sort(), ["diagnostics", "workers"]);
  return payload;
}

test("workers reads tasks once and never reads diagnostic journals or invokes Git, with or without registry", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    for (let i = 1; i <= 100; i++) {
      const id = String(i).padStart(4, "0");
      await writeFile(join(directory, `.tasks/${id}-task.md`), buildTaskMarkdown(id, "Fixture", i <= 32 ? "doing" : "todo", i <= 32 ? "fixture" : "none"));
    }
    // Deliberately invalid journals: workers must not depend on their contents.
    await writeFile(join(directory, ".agentic/evidence.jsonl"), "malformed journal");
    await writeFile(join(directory, ".agentic/runs.jsonl"), "malformed journal");
    await recordWorkerFixture(directory, "0001", "run-active");
    for (const registry of [true, false]) {
      if (!registry) await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2 }));
      const reads: string[] = [];
      const taskReads: string[] = [];
      let gitCalls = 0, sessionEnumerations = 0;
      const originalRead = fsPromises.readFile, originalOpen = fsPromises.open, originalDir = fsPromises.readdir, originalGit = childProcess.execFile;
      fsPromises.readFile = ((...args: Parameters<typeof originalRead>) => { reads.push(String(args[0])); return originalRead(...args); }) as typeof originalRead;
      fsPromises.open = ((...args: Parameters<typeof originalOpen>) => { taskReads.push(String(args[0])); return originalOpen(...args); }) as typeof originalOpen;
      fsPromises.readdir = ((...args: Parameters<typeof originalDir>) => {
        if (String(args[0]) === join(directory, ".agentic/sessions/work")) sessionEnumerations++;
        return originalDir(...args);
      }) as typeof originalDir;
      childProcess.execFile = ((...args: Parameters<typeof originalGit>) => { if (args[0] === "git") gitCalls++; return originalGit(...args); }) as typeof originalGit;
      syncBuiltinESMExports();
      try {
        const payload = await workerPayload(directory);
        assert.equal(payload.workers.length, registry ? 2 : 0);
        assert.equal(payload.workers[0]?.state, registry ? "busy" : undefined);
        assert.equal(payload.workers[1]?.state, registry ? "ready" : undefined);
        assert.equal(taskReads.length, registry ? 100 : 0);
        assert.equal(new Set(taskReads).size, taskReads.length);
        assert.equal(sessionEnumerations, registry ? 1 : 0);
        assert.equal(gitCalls, 0);
        assert.deepEqual(reads.filter((path) => /evidence|runs|task-baselines|agents\//.test(path)), []);
        assert.deepEqual(reads.filter((path) => path.endsWith(".md")), []);
      } finally {
        fsPromises.readFile = originalRead; fsPromises.open = originalOpen; fsPromises.readdir = originalDir; childProcess.execFile = originalGit;
        syncBuiltinESMExports();
      }
    }
  });
});

test("workers treats all duplicate task identities as ambiguous, including archive collisions and equal states", async () => {
  for (const [active, archived] of [["doing", "done"], ["done", "doing"], ["done", "done"]]) {
    await withTempDirectory(async (directory) => {
      await writeExecutionRepo(directory);
      await mkdir(join(directory, ".tasks/archive"));
      await writeFile(join(directory, ".tasks/0100-task.md"), buildTaskMarkdown("0100", "Active", active!, "fixture"));
      await writeFile(join(directory, ".tasks/archive/0100-old.md"), buildTaskMarkdown("0100", "Archive", archived!, "fixture"));
      await recordWorkerFixture(directory, "0100", "run-bound");
      const payload = await workerPayload(directory);
      assert.equal(payload.workers[0]?.state, "unknown");
      assert.equal(payload.workers[0]?.currentTaskId, undefined);
      assert.match(payload.diagnostics.join(" "), /duplicate task ID/);
      // Attention uses exactly the same binding semantics.
      const attention = await runCommand(["attention", "--json"], directory);
      assert.equal(attention.exitCode, 0, attention.stderr);
      assert.equal((JSON.parse(attention.stdout) as WorkersPayload).workers[0]?.state, "unknown");
    });
  }
});

test("workers preserves canonical occupancy and refreshes terminal, orphan, stale and multiple-session states", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    const path = join(directory, ".tasks/0001-task.md");
    await writeFile(path, buildTaskMarkdown("0001", "Unique", "doing", "fixture"));
    await recordWorkerFixture(directory, "0001", "run-first");
    let payload = await workerPayload(directory);
    assert.equal(payload.workers[0]?.state, "busy");
    assert.equal(payload.workers[0]?.occupied, 1);
    assert.equal(payload.workers[0]?.currentRunId, "run-first");
    await recordWorkerFixture(directory, "0001", "run-second");
    payload = await workerPayload(directory);
    assert.equal(payload.workers[0]?.occupied, 2);
    assert.equal(payload.workers[0]?.currentRunId, undefined);
    assert.match(payload.diagnostics.join(" "), /multiple active runs/);
    for (const state of ["done", "canceled"]) {
      await writeFile(path, buildTaskMarkdown("0001", "Unique", state, "fixture"));
      payload = await workerPayload(directory);
      assert.equal(payload.workers[0]?.state, "ready");
      assert.equal(payload.workers[0]?.occupied, 0);
    }
    await rm(path);
    assert.equal((await workerPayload(directory)).workers[0]?.state, "unknown");
    await writeFile(path, buildTaskMarkdown("0001", "Unique", "doing", "fixture"));
    await rm(join(directory, ".agentic/sessions"), { recursive: true });
    await recordWorkerFixture(directory, "0001", "run-stale", { activated: false });
    assert.equal((await workerPayload(directory)).workers[0]?.state, "unknown");
    await recordWorkerFixture(directory, "0001", "run-stale", { malformed: true });
    assert.equal((await workerPayload(directory)).workers[0]?.state, "unknown");
    await rm(join(directory, ".agentic/sessions"), { recursive: true });
    await recordWorkerFixture(directory, "0001", "run-unknown", { resourceId: "unconfigured" });
    assert.match((await workerPayload(directory)).diagnostics.join(" "), /unconfigured resource/);
    // Missing metadata cannot be attributed to any one worker.
    await rm(join(directory, ".agentic/sessions/work/0001/run-unknown/metadata.json"));
    assert.ok((await workerPayload(directory)).workers.every((worker) => worker.state === "unknown"));
  });
});

test("workers fails closed on invalid inventory, unreadable canonical store and invalid registry", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    const task = join(directory, ".tasks/0001-task.md");
    await writeFile(task, "invalid task");
    let payload = await workerPayload(directory);
    assert.ok(payload.workers.every((worker) => worker.state === "unknown"));
    assert.match(payload.diagnostics.join(" "), /inventory.*invalid|incompatible/);
    await rm(task);
    await mkdir(task); // A non-regular task is unreadable even under privileged test users.
    assert.ok((await workerPayload(directory)).workers.every((worker) => worker.state === "unknown"));
    await rm(task, { recursive: true });
    await mkdir(join(directory, ".agentic/sessions"));
    await writeFile(join(directory, ".agentic/sessions/work"), "not a directory");
    payload = await workerPayload(directory);
    assert.ok(payload.workers.every((worker) => worker.state === "unknown"));
    assert.match(payload.diagnostics.join(" "), /worker-session state unavailable/);
    await writeFile(join(directory, ".agentic/config.json"), '{"resources":{"workers":"invalid"}}');
    const result = await runCommand(["workers", "--json"], directory);
    assert.equal(result.exitCode, 1);
    assert.ok(result.stderr.length < 800);
    assert.equal(result.stdout, "");
  });
});


test("workers preserves declared availability, max occupancy and human rendering", async () => {
  for (const [availability, occupied, expected] of [
    ["available", 0, "ready"], ["available", 1, "busy"], ["unknown", 0, "unknown"], ["unavailable", 0, "unavailable"],
  ] as const) {
    await withTempDirectory(async (directory) => {
      await writeExecutionRepo(directory);
      const path = join(directory, ".agentic/config.json");
      const config = JSON.parse(await readFile(path, "utf8")) as { resources: { workers: unknown[] } };
      config.resources.workers = [executionWorker("local-a", ["implementation"], { availability, occupied })];
      await writeFile(path, JSON.stringify(config));
      const payload = await workerPayload(directory);
      assert.equal(payload.workers[0]?.state, expected);
      assert.equal(payload.workers[0]?.occupied, occupied);
      assert.equal(payload.workers[0]?.remainingSlots, 1 - occupied);
      const rendered = await runCommand(["workers"], directory);
      assert.equal(rendered.exitCode, 0);
      assert.match(rendered.stdout, new RegExp(`Workers: 1\\n-  local-a ${expected} ${occupied}/1`));
    });
  }
});


test("workers never treats a failed discovered session directory as empty", async () => {
  await withTempDirectory(async (directory) => {
    await writeExecutionRepo(directory);
    await writeFile(join(directory, ".tasks/0001-task.md"), buildTaskMarkdown("0001", "Active", "doing", "fixture"));
    assert.ok((await workerPayload(directory)).workers.every((worker) => worker.state === "ready"), "missing top-level store is supported");
    await recordWorkerFixture(directory, "0001", "run-active");
    assert.equal((await workerPayload(directory)).workers[0]?.state, "busy");
    for (const code of ["EACCES", "ENOENT", "ENOTDIR"]) {
      const original = fsPromises.readdir;
      fsPromises.readdir = ((...args: Parameters<typeof original>) => {
        if (String(args[0]) === join(directory, ".agentic/sessions/work/0001")) {
          return Promise.reject(Object.assign(new Error(`injected discovered directory failure: ${code}`), { code }));
        }
        return original(...args);
      }) as typeof original;
      syncBuiltinESMExports();
      try {
        const payload = await workerPayload(directory);
        assert.ok(payload.workers.every((worker) => worker.state === "unknown"), code);
        assert.match(payload.diagnostics.join(" "), new RegExp(code));
        assert.ok(payload.workers.every((worker) => worker.currentRunId === undefined));
      } finally {
        fsPromises.readdir = original;
        syncBuiltinESMExports();
      }
    }
    assert.equal((await workerPayload(directory)).workers[0]?.state, "busy");
  });
});


test("worker packages summarize long goals without losing the canonical goal or loosening parser bounds", async () => {
  for (const goal of ["x".repeat(319), "x".repeat(320), "x".repeat(321), "Цель 😀 ".repeat(100), "long goal\n".repeat(100)]) {
    await withTempDirectory(async (directory) => {
      await writeExecutionRepo(directory);
      const taskPath = join(directory, ".tasks/0001-task.md");
      const markdown = buildTaskMarkdown("0001", "Goal boundary", "todo").replace("A task.", goal.trim());
      await writeFile(taskPath, markdown);
      const task = parseTaskMarkdown(markdown);
      const pkg = createWorkerPackage(task, { taskId: task.id, level: 1, files: [".tasks/0001-task.md"] }, { role: "implement", runId: "goal-boundary" });
      assert.ok(pkg.task.goal.length <= 320);
      if (goal.length <= 320) assert.equal(pkg.task.goal, goal);
      else assert.match(pkg.task.goal, /full goal: task contract/);
      assert.equal(task.goal, goal.trim());
      assert.throws(() => parseWorkerPackage({ ...pkg, task: { ...pkg.task, goal: "x".repeat(321) } }), /at most 320/);
      const registered = await runCommand(["agent", "register", "--id", "goal-owner", "--platform", "fixture", "--model", "fixture"], directory);
      assert.equal(registered.exitCode, 0, registered.stderr);
      const issued = await runCommand(["work", "0001", "--owner", "goal-owner", "--target", "codex", "--role", "implement", "--level", "1", "--write-session", "--json"], directory);
      assert.equal(issued.exitCode, 0, issued.stderr);
      const payload = JSON.parse(issued.stdout) as { workerPackage: typeof pkg; session: { prompt: string } };
      assert.equal(payload.workerPackage.task.goal, pkg.task.goal);
      assert.ok(payload.workerPackage.context.files.includes(".tasks/0001-task.md"));
      assert.ok((await readFile(join(directory, payload.session.prompt), "utf8")).includes(goal.trim()));
      assert.equal(parseTaskMarkdown(await readFile(taskPath, "utf8")).goal, goal.trim());
    });
  }
});

test("status and attention refuse a project nested under a different Git root", async () => {
  await withTempDirectory(async (parent) => {
    fixtureGit(parent, "init", "-q");
    const directory = join(parent, "project");
    await writeExecutionRepo(directory);
    for (const args of [["status", "--detail"], ["attention", "--json"]]) {
      const result = await runCommand(args, directory);
      assert.equal(result.exitCode, 1);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /Git worktree root differs from the checkout selected by APK/);
    }
  });
});

test("status and attention recapture one journal change and refuse persistent churn", async (t) => {
  for (const args of [["status", "--detail"], ["attention", "--json"]]) {
    await withTempDirectory(async (parent) => {
      // Reproduce the stray Git marker seen under some temporary roots.
      await mkdir(join(parent, ".git"));
      const directory = join(parent, "project");
      await writeExecutionRepo(directory);
      initFixtureGit(directory);
      await fixtureCommit(directory, "snapshot fixture", {
        ".gitignore": ".agentic/\n",
        ".tasks/0001-snapshot.md": buildTaskMarkdown("0001", "Snapshot", "doing", "fixture"),
      });
      const journal = join(directory, ".agentic/evidence.jsonl");
      await writeFile(journal, "");
      const original = fsPromises.readFile;
      // Charge only the injected journal change against the retry budget.
      let nowMs = 0;
      let changeCostMs = 4_999;
      const clock = t.mock.method(performance, "now", () => nowMs);
      let reads = 0;
      let changes = 0;
      let persistent = false;
      fsPromises.readFile = (async (...readArgs: Parameters<typeof original>) => {
        const content = await original(...readArgs);
        if (String(readArgs[0]) === journal) {
          reads++;
          if (persistent || changes === 0) {
            await writeFile(journal, "\n".repeat(++changes));
            nowMs += changeCostMs;
          }
        }
        return content;
      }) as typeof original;
      syncBuiltinESMExports();
      try {
        const fresh = await runCommand(args, directory);
        assert.equal(fresh.exitCode, 0, fresh.stderr);
        assert.equal(reads, 2);
        assert.equal(changes, 1);
        persistent = true;
        for (const [elapsedMs, expectedReads] of [[4_999, 2], [5_000, 1]]) {
          changeCostMs = elapsedMs;
          reads = 0;
          const result = await runCommand(args, directory);
          assert.equal(reads, expectedReads, `${args[0]} journal reads at ${elapsedMs} ms`);
          assert.equal(result.exitCode, 1);
          assert.equal(result.stdout, "", "no partially consistent successful projection escapes");
          assert.match(result.stderr, /Diagnostic snapshot unavailable: inputs changed during capture/);
        }
      } finally {
        clock.mock.restore();
        fsPromises.readFile = original; syncBuiltinESMExports();
      }
      const next = await runCommand(args, directory);
      assert.equal(next.exitCode, 0, next.stderr);
      if (args[0] === "attention") {
        assert.deepEqual(Object.keys(JSON.parse(next.stdout)).sort(), ["diagnostics", "items", "workers"]);
      }
    });
  }
});

test("fix packages bound canonical handoff summaries and preserve complete source evidence", async (t) => {
  for (const producer of ["worker", "standalone"] as const) {
    for (const [name, summary, findings] of [
      ["short-spacing", "  short summary  ", ["  short finding  "]],
      ["finding-boundary", undefined, ["f".repeat(319), "g".repeat(320)]],
      ["319", "r".repeat(319), ["short"]],
      ["320", "r".repeat(320), ["short"]],
      ["321", "r".repeat(321), ["short"]],
      ["joined", Array.from({ length: 4 }, (_, i) => `${i}: ${"r".repeat(198)}`).join("; "), Array.from({ length: 4 }, (_, i) => `${i}: ${"r".repeat(198)}`)],
      ["unicode", "😀".repeat(400), ["уточнение 😀"]],
      ["fallback", "r".repeat(810), []],
      ["no-summary", undefined, ["short finding"]],
      ["no-text", undefined, []],
      ["32-findings", "summary", Array.from({ length: 32 }, (_, i) => `${i}: ${"r".repeat(315)}`)],
    ] as const) {
      await withTempDirectory(async (directory) => {
        await writeExecutionRepo(directory);
        const markdown = buildTaskMarkdown("0001", "Handoff boundary", "review", "handoff-owner");
        await writeFile(join(directory, ".tasks/0001-task.md"), markdown);
        const registered = await runCommand(["agent", "register", "--id", "handoff-owner", "--platform", "fixture", "--model", "fixture"], directory);
        assert.equal(registered.exitCode, 0, registered.stderr);
        const subject = await captureTaskEvidenceSubject(directory, parseTaskMarkdown(markdown), []);
        const source = await appendTaskEvidence(directory, {
          taskId: "0001", runId: "handoff-source", agent: "fixture-reviewer", gateEligible: false,
          subject, result: producer === "worker" ? "fail" : "changes_requested",
          type: producer === "worker" ? "report" : "review", summary, findings: [...findings],
          ...(producer === "worker"
            ? { workerProtocol: "apk-worker-v1", workerRole: "implement", workerStatus: "failed" }
            : { reviewer: "fixture-reviewer" }),
        });
        const journalPath = join(directory, ".agentic/evidence.jsonl");
        const original = await readFile(journalPath, "utf8");
        const issued = await runCommand(["work", "0001", "--owner", "handoff-owner", "--target", "codex", "--role", "fix", "--level", "1", "--write-session", "--json"], directory);
        assert.equal(issued.exitCode, 0, issued.stderr);
        const payload = JSON.parse(issued.stdout);
        const pkg = parseWorkerPackage(payload.workerPackage);
        const handoff = pkg.handoff!;
        assert.equal(handoff.fromRunId, source.runId);
        assert.equal(handoff.fromRole, producer === "worker" ? "implement" : "review");
        assert.equal(handoff.status, producer === "worker" ? "failed" : "changes_requested");
        assert.equal(pkg.role, "fix");
        assert.ok(handoff.findings.length <= 32);
        for (const value of [...handoff.findings, ...(handoff.reason ? [handoff.reason] : [])]) {
          assert.ok(value.length <= 320);
          assert.doesNotMatch(value, /[\r\n]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u);
        }
        if (summary && summary.length <= 320) assert.equal(handoff.reason, summary);
        if (summary && summary.length > 320) assert.match(handoff.reason!, /… \[full: \.agentic\/evidence\.jsonl; fromRunId\]$/);
        if (!summary) assert.equal(handoff.reason, undefined);
        if (findings.length > 0) assert.deepEqual(handoff.findings, findings);
        if (producer === "worker" && findings.length === 0 && summary) {
          assert.equal(handoff.findings[0], handoff.reason);
        }
        assert.equal(await readFile(journalPath, "utf8"), original);
        assert.ok((await readFile(join(directory, payload.session.package), "utf8")).includes("handoff-source"));
        assert.throws(() => parseWorkerPackage({ ...pkg, handoff: { ...handoff, reason: "x".repeat(321) } }), /at most 320/);
        assert.throws(() => parseWorkerPackage({ ...pkg, handoff: { ...handoff, findings: ["x".repeat(321)] } }), /at most 320/);
        assert.throws(() => parseWorkerPackage({ ...pkg, handoff: { ...handoff, findings: Array(33).fill("finding") } }), /at most 32/);
        assert.throws(() => parseWorkerPackage({ ...pkg, handoff: { ...handoff, reason: "line\nbreak" } }), /single-line/);
        t.diagnostic(JSON.stringify({ producer, scenario: name, sourceSummaryLength: summary?.length, reasonLength: handoff.reason?.length, findingLengths: handoff.findings.map((value) => value.length), fromRunId: handoff.fromRunId, canonicalUnchanged: true }));
      });
    }
  }
});

test("fix issuance preserves strict rejection of malformed canonical handoff sources", async () => {
  for (const invalid of [
    { summary: "line\nbreak" },
    { summary: "x".repeat(1001) },
    { findings: ["x".repeat(321)] },
    { findings: ["line\nbreak"] },
    { findings: Array(33).fill("finding") },
  ]) {
    await withTempDirectory(async (directory) => {
      await writeExecutionRepo(directory);
      const markdown = buildTaskMarkdown("0001", "Invalid handoff", "review", "handoff-owner");
      await writeFile(join(directory, ".tasks/0001-task.md"), markdown);
      await runCommand(["agent", "register", "--id", "handoff-owner", "--platform", "fixture", "--model", "fixture"], directory);
      const subject = await captureTaskEvidenceSubject(directory, parseTaskMarkdown(markdown), []);
      const record = {
        id: "invalid-source", taskId: "0001", runId: "handoff-source", agent: "fixture-reviewer", gateEligible: false,
        type: "review", result: "changes_requested", reviewer: "fixture-reviewer", time: new Date().toISOString(),
        subject: { ...subject, runId: "handoff-source" }, ...invalid,
      };
      const journalPath = join(directory, ".agentic/evidence.jsonl");
      const original = JSON.stringify(record) + "\n";
      await writeFile(journalPath, original);
      const issued = await runCommand(["work", "0001", "--owner", "handoff-owner", "--target", "codex", "--role", "fix", "--level", "1", "--write-session", "--json"], directory);
      assert.equal(issued.exitCode, 1);
      assert.match(issued.stderr, /Invalid task evidence/);
      assert.equal(await readFile(journalPath, "utf8"), original);
    });
  }
});

test("CLI backlog add list show validate stays outside task inventory", async () => {
  await withTempDirectory(async (directory) => {
    const add = await runCommand([
      "backlog", "add",
      "--title", "Add CI after MVP",
      "--status", "deferred",
      "--motivation", "A clean-checkout signal would help.",
      "--why-not-now", "No accepted MVP exists yet.",
      "--criteria", "MVP acceptance is recorded",
      "--outcome", "One small CI workflow",
      "--json",
    ], directory);
    assert.equal(add.exitCode, 0, add.stderr);
    const created = JSON.parse(add.stdout) as { slug: string; id: string; path: string };
    assert.equal(created.slug, "add-ci-after-mvp");
    assert.equal(created.path, ".tasks/backlog/add-ci-after-mvp.md");
    assert.match(created.id, /^[0-9a-f-]{36}$/);

    const list = await runCommand(["backlog", "list", "--json"], directory);
    assert.equal(list.exitCode, 0, list.stderr);
    const listed = JSON.parse(list.stdout) as { items: Array<{ slug: string; status: string }>; diagnostics: string[] };
    assert.deepEqual(listed.items.map((item) => [item.slug, item.status]), [["add-ci-after-mvp", "deferred"]]);
    assert.deepEqual(listed.diagnostics, []);

    const show = await runCommand(["backlog", "show", "add-ci-after-mvp", "--json"], directory);
    assert.equal(show.exitCode, 0, show.stderr);
    assert.equal((JSON.parse(show.stdout) as { id: string }).id, created.id);

    const validate = await runCommand(["backlog", "validate", "--json"], directory);
    assert.equal(validate.exitCode, 0, validate.stderr);
    assert.equal((JSON.parse(validate.stdout) as { diagnostics: string[] }).diagnostics.length, 0);

    const tasks = await runCommand(["tasks", "--all"], directory);
    assert.doesNotMatch(tasks.stdout, /add-ci-after-mvp/);
    const next = await runCommand(["next-task"], directory);
    assert.doesNotMatch(next.stdout, /add-ci-after-mvp/);
  });
});

test("CLI backlog promote previews and applies through the canonical task creator", async () => {
  await withTempDirectory(async (directory) => {
    const add = await runCommand([
      "backlog", "add",
      "--title", "Promote this idea",
      "--status", "deferred",
      "--criteria", "MVP acceptance is recorded",
      "--json",
    ], directory);
    assert.equal(add.exitCode, 0, add.stderr);
    const card = JSON.parse(add.stdout) as { slug: string };

    const fields = [
      "--scope", "backlog",
      "--context", "AGENTS.md",
      "--allowed", "src/**",
      "--verification", "true",
      "--lists-json", JSON.stringify({
        steps: ["Implement the promoted idea, safely"],
        acceptance: ["The promoted idea is implemented, tested, and documented"],
      }),
    ];
    const preview = await runCommand(["backlog", "promote", card.slug, "--preview", ...fields, "--json"], directory);
    assert.equal(preview.exitCode, 1);
    const previewData = JSON.parse(preview.stdout) as { valid: boolean; missingCriteria: string[]; criteriaFingerprint: string };
    assert.equal(previewData.valid, false);
    assert.deepEqual(previewData.missingCriteria, ["criterion-1"]);
    assert.match(previewData.criteriaFingerprint, /^[0-9a-f]{64}$/);
    assert.doesNotMatch((await runCommand(["tasks", "--all"], directory)).stdout, /Promote this idea/);

    const applied = await runCommand([
      "backlog", "promote", card.slug, "--apply", ...fields,
      "--confirm", "criterion-1", "--expect-criteria", previewData.criteriaFingerprint,
      "--reason", "Operator confirmed the MVP criterion.", "--json",
    ], directory);
    assert.equal(applied.exitCode, 0, applied.stderr);
    const result = JSON.parse(applied.stdout) as { outcome: string; task: { id: string; path: string } };
    assert.equal(result.outcome, "promoted");
    assert.match(result.task.path, /^\.tasks\/\d{4}-promote-this-idea\.md$/);
    assert.match((await runCommand(["tasks", "--all"], directory)).stdout, /Promote this idea/);

    const repeated = await runCommand([
      "backlog", "promote", card.slug, "--apply", ...fields,
      "--confirm", "criterion-1", "--expect-criteria", previewData.criteriaFingerprint,
      "--reason", "Operator confirmed the MVP criterion.", "--json",
    ], directory);
    assert.equal(repeated.exitCode, 0, repeated.stderr);
    assert.equal((JSON.parse(repeated.stdout) as { outcome: string }).outcome, "already-promoted");
  });
});

test("CLI task create accepts unambiguous JSON lists and rejects conflicting CSV", async () => {
  await withTempDirectory(async (directory) => {
    const created = await runCommand([
      "task", "create", "--template", "docs", "--title", "JSON list task",
      "--verification", "true",
      "--lists-json", JSON.stringify({
        scope: ["docs"],
        context: ["AGENTS.md"],
        allowed: ["docs/note.md"],
        steps: ["Step, with comma", "Unicode — да"],
        acceptance: ["Accept, with comma", "Unicode — так"],
      }),
    ], directory);
    assert.equal(created.exitCode, 0, created.stderr);
    const path = created.stdout.match(/Created: (.+)/)?.[1]?.trim();
    assert.ok(path);
    const task = parseTaskMarkdown(await readFile(join(directory, path), "utf8"));
    assert.deepEqual(task.steps, ["Step, with comma", "Unicode — да"]);
    assert.deepEqual(task.acceptanceCriteria, ["Accept, with comma", "Unicode — так"]);

    const conflict = await runCommand([
      "task", "create", "--template", "docs", "--title", "Conflict list task",
      "--verification", "true", "--steps", "one,two",
      "--lists-json", JSON.stringify({ scope: ["docs"], context: ["AGENTS.md"], allowed: ["docs/note.md"], steps: ["whole"] }),
    ], directory);
    assert.equal(conflict.exitCode, 1);
    assert.match(conflict.stderr, /Use either --steps or --lists-json\.steps/);
  });
});

// Merged-lineage recovery fixtures (task 0351). Every repository is a private
// temporary Git checkout; actor names are synthetic fixture inputs, never real
// operator approval.
const LIFECYCLE_GIT_ENV: NodeJS.ProcessEnv = (() => {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.toUpperCase().startsWith("GIT_")) delete env[key];
  return env;
})();

function fixtureGit(directory: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "commit.gpgsign=false", ...args], {
    cwd: directory, env: LIFECYCLE_GIT_ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

async function fixtureCommit(directory: string, message: string, files: Record<string, string>): Promise<string> {
  for (const [path, contents] of Object.entries(files)) {
    await mkdir(join(directory, path, ".."), { recursive: true });
    await writeFile(join(directory, path), contents, "utf8");
  }
  fixtureGit(directory, "add", "--", ...Object.keys(files));
  fixtureGit(directory, "commit", "-q", "-m", message);
  return fixtureGit(directory, "rev-parse", "HEAD");
}

function lifecycleTaskMarkdown(id: string, allowed: string[], state = "todo", owner = "none"): string {
  return buildTaskMarkdown(id, `Lifecycle ${id}`, state, owner)
    .replace(`- .tasks/${id}-task.md`, allowed.map((path) => `- ${path}`).join("\n"))
    .replace("- pnpm test", "- node -e \"process.exit(0)\"");
}

function initFixtureGit(directory: string): void {
  fixtureGit(directory, "init", "-q");
  fixtureGit(directory, "config", "user.email", "fixture@example.test");
  fixtureGit(directory, "config", "user.name", "Fixture");
}

async function createLifecycleRepo(
  directory: string,
  tasks: Record<string, string[]>,
  agents: readonly string[],
): Promise<string> {
  initFixtureGit(directory);
  const files: Record<string, string> = { ".gitignore": ".agentic/\n.apk-workspaces/\n", "README.md": "fixture\n" };
  for (const [id, allowed] of Object.entries(tasks)) files[`.tasks/${id}-task.md`] = lifecycleTaskMarkdown(id, allowed);
  const base = await fixtureCommit(directory, "fixture contracts", files);
  for (const agent of agents) {
    const registered = await runCommand(["agent", "register", "--id", agent, "--platform", "codex", "--model", "fixture"], directory);
    assert.equal(registered.exitCode, 0, registered.stderr);
  }
  return base;
}

async function readOptional(path: string): Promise<string | undefined> {
  return readFile(path, "utf8").catch(() => undefined);
}

async function claimFixture(directory: string, taskId: string, owner: string): Promise<void> {
  const claimed = await runCommand(["claim", taskId, "--owner", owner], directory);
  assert.equal(claimed.exitCode, 0, `${claimed.stdout}${claimed.stderr}`);
}

const RECOVERIES = ".agentic/task-recoveries.jsonl";

test("recovery: inspection is read-only and apply refuses missing actor, wrong source owner, and unregistered targets", async () => {
  await withTempDirectory(async (directory) => {
    await createLifecycleRepo(directory, { "0001": ["src/a.txt"] }, ["agent-a", "agent-b"]);
    await claimFixture(directory, "0001", "agent-a");
    const taskPath = join(directory, ".tasks/0001-task.md");
    const taskBefore = await readFile(taskPath, "utf8");

    const inspected = await runCommand(["task", "recover", "0001", "--json"], directory);
    assert.equal(inspected.exitCode, 0, inspected.stderr);
    const inspection = JSON.parse(inspected.stdout) as {
      state: string; owner: string; recoverable: boolean; agentRegistered: boolean;
      reservation?: { owner: string }; reservationOwnerMatches: boolean; blockers: string[];
    };
    assert.equal(inspection.state, "doing");
    assert.equal(inspection.owner, "agent-a");
    assert.equal(inspection.agentRegistered, true);
    assert.equal(inspection.reservation?.owner, "agent-a");
    assert.equal(inspection.reservationOwnerMatches, true);
    assert.equal(inspection.recoverable, true);
    const human = await runCommand(["task", "recover", "0001"], directory);
    assert.equal(human.exitCode, 0);
    assert.match(human.stdout, /Recoverable: yes \(explicit apply still required\)/);

    const refusals: Array<[string[], RegExp]> = [
      [["--apply"], /--actor and --reason are required/],
      [["--apply", "--actor", "fixture-operator"], /--actor and --reason are required/],
      [["--apply", "--actor", "fixture-operator", "--reason", "stale", "--from-owner", "agent-z"], /owned by agent-a, not agent-z/],
      [["--apply", "--actor", "fixture-operator", "--reason", "stale", "--to-owner", "ghost-agent"], /ghost-agent is not a registered agent/],
      [["--apply", "--actor", "fixture-operator", "--reason", "stale", "--to-owner", "none"], /must name a registered agent/],
      [["--apply", "--force"], /Unknown option: --force/],
      [["--apply", "--actor"], /--actor requires a value/],
    ];
    for (const [args, expected] of refusals) {
      const refused = await runCommand(["task", "recover", "0001", ...args], directory);
      assert.equal(refused.exitCode, 1, args.join(" "));
      assert.match(refused.stderr, expected);
    }
    assert.equal(await readFile(taskPath, "utf8"), taskBefore);
    assert.equal(await readOptional(join(directory, RECOVERIES)), undefined);
    const after = JSON.parse((await runCommand(["task", "recover", "0001", "--json"], directory)).stdout) as { owner: string; reservation?: { owner: string } };
    assert.equal(after.owner, "agent-a");
    assert.equal(after.reservation?.owner, "agent-a");
  });
});

interface RecoveryApplyJson {
  applied: boolean;
  alreadyApplied: boolean;
  record: { status: string; fromOwner: string; toOwner: string | null; previousState: string; nextState: string } | null;
  inspection: { state: string; owner: string; reservation?: { owner: string } };
}

test("recovery: transfer to a registered owner rebinds the reservation and an identical re-apply is idempotent", async () => {
  await withTempDirectory(async (directory) => {
    await createLifecycleRepo(directory, { "0001": ["src/a.txt"] }, ["agent-a", "agent-b"]);
    await claimFixture(directory, "0001", "agent-a");
    const args = ["task", "recover", "0001", "--apply", "--actor", "fixture-operator", "--reason", "agent-a session is gone",
      "--from-owner", "agent-a", "--to-owner", "agent-b", "--json"];

    const applied = await runCommand(args, directory);
    assert.equal(applied.exitCode, 0, applied.stderr);
    const result = JSON.parse(applied.stdout) as RecoveryApplyJson;
    assert.equal(result.applied, true);
    assert.equal(result.alreadyApplied, false);
    assert.deepEqual(
      [result.record?.status, result.record?.fromOwner, result.record?.toOwner, result.record?.previousState, result.record?.nextState],
      ["committed", "agent-a", "agent-b", "doing", "doing"],
    );
    assert.equal(result.inspection.owner, "agent-b");
    assert.equal(result.inspection.reservation?.owner, "agent-b");
    const task = parseTaskMarkdown(await readFile(join(directory, ".tasks/0001-task.md"), "utf8"));
    assert.deepEqual([task.state, task.owner], ["doing", "agent-b"]);
    const journal = await readFile(join(directory, RECOVERIES), "utf8");
    assert.deepEqual(journal.trim().split("\n").map((line) => (JSON.parse(line) as { status: string }).status), ["intent", "committed"]);

    const repeated = await runCommand(args.filter((arg) => arg !== "--json"), directory);
    assert.equal(repeated.exitCode, 0, repeated.stderr);
    assert.match(repeated.stdout, /Status: already applied \(idempotent\)/);
    assert.match(repeated.stdout, /To owner: agent-b/);
    assert.equal(await readFile(join(directory, RECOVERIES), "utf8"), journal);

    // The new owner now holds the claim; a stale recovery naming the old source fails closed.
    const stale = await runCommand(["task", "recover", "0001", "--apply", "--actor", "fixture-operator", "--reason", "different reason",
      "--from-owner", "agent-a"], directory);
    assert.equal(stale.exitCode, 1);
    assert.match(stale.stderr, /owned by agent-b, not agent-a/);
    assert.equal(await readFile(join(directory, RECOVERIES), "utf8"), journal);
  });
});

test("recovery: a foreign interrupted intent blocks a different recovery until it is settled", async () => {
  await withTempDirectory(async (directory) => {
    await createLifecycleRepo(directory, { "0001": ["src/a.txt"] }, ["agent-a"]);
    await claimFixture(directory, "0001", "agent-a");
    const foreign = {
      protocol: "apk-task-recovery-v1", id: "recovery-tx:foreign:intent", transactionId: "recovery-tx:foreign", status: "intent",
      taskId: "0001", actor: "other-operator", reason: "earlier interrupted attempt", fromOwner: "agent-a", toOwner: null,
      previousState: "doing", nextState: "todo", time: new Date(Date.now() - 60_000).toISOString(),
    };
    await writeFile(join(directory, RECOVERIES), `${JSON.stringify(foreign)}\n`, "utf8");
    const taskPath = join(directory, ".tasks/0001-task.md");
    const taskBefore = await readFile(taskPath, "utf8");

    const inspected = await runCommand(["task", "recover", "0001"], directory);
    assert.match(inspected.stdout, /Interrupted recovery intents: recovery-tx:foreign/);
    const releaseArgs = ["task", "recover", "0001", "--apply", "--actor", "fixture-operator", "--reason", "release stale claim", "--json"];
    const refused = await runCommand(releaseArgs, directory);
    assert.equal(refused.exitCode, 1);
    assert.match(refused.stderr, /interrupted recovery intent recovery-tx:foreign/);
    assert.equal(await readFile(taskPath, "utf8"), taskBefore);
    assert.equal(await readFile(join(directory, RECOVERIES), "utf8"), `${JSON.stringify(foreign)}\n`);

    const abandoned = { ...foreign, id: "recovery-tx:foreign:abandoned", status: "abandoned", time: new Date().toISOString() };
    await writeFile(join(directory, RECOVERIES), `${JSON.stringify(foreign)}\n${JSON.stringify(abandoned)}\n`, "utf8");
    const released = await runCommand(releaseArgs, directory);
    assert.equal(released.exitCode, 0, released.stderr);
    const result = JSON.parse(released.stdout) as RecoveryApplyJson;
    assert.equal(result.applied, true);
    assert.equal(result.record?.toOwner, null);
    assert.equal(result.inspection.reservation, undefined);
    const task = parseTaskMarkdown(await readFile(taskPath, "utf8"));
    assert.deepEqual([task.state, task.owner], ["todo", "none"]);
  });
});

test("recovery: an unreadable recovery journal fails closed for inspection and apply", async () => {
  await withTempDirectory(async (directory) => {
    await createLifecycleRepo(directory, { "0001": ["src/a.txt"] }, ["agent-a"]);
    await claimFixture(directory, "0001", "agent-a");
    await writeFile(join(directory, RECOVERIES), "{\"protocol\":\"apk-task-recovery-v1\",\"id\":\"x\"}\n", "utf8");
    const taskPath = join(directory, ".tasks/0001-task.md");
    const taskBefore = await readFile(taskPath, "utf8");

    const inspected = await runCommand(["task", "recover", "0001", "--json"], directory);
    assert.equal(inspected.exitCode, 1);
    const inspection = JSON.parse(inspected.stdout) as { recoverable: boolean; blockers: string[] };
    assert.equal(inspection.recoverable, false);
    assert.ok(inspection.blockers.some((blocker) => /fails closed/.test(blocker)), inspection.blockers.join("\n"));

    const applied = await runCommand(["task", "recover", "0001", "--apply", "--actor", "fixture-operator", "--reason", "stale"], directory);
    assert.equal(applied.exitCode, 1);
    assert.match(applied.stderr, /fails closed/);
    assert.equal(await readFile(taskPath, "utf8"), taskBefore);
    assert.equal(await readFile(join(directory, RECOVERIES), "utf8"), "{\"protocol\":\"apk-task-recovery-v1\",\"id\":\"x\"}\n");
  });
});

test("recovery: terminal reservations are released without changing lifecycle state and never re-assigned", async () => {
  await withTempDirectory(async (directory) => {
    await createLifecycleRepo(directory, { "0001": ["src/a.txt"], "0002": ["src/b.txt"] }, ["agent-a"]);
    await claimFixture(directory, "0001", "agent-a");
    const taskPath = join(directory, ".tasks/0001-task.md");
    // Simulate an interrupted completion: the task file reached done but the shared reservation survived.
    await writeFile(taskPath, lifecycleTaskMarkdown("0001", ["src/a.txt"], "done", "agent-a"), "utf8");
    const taskBefore = await readFile(taskPath, "utf8");

    const inspection = JSON.parse((await runCommand(["task", "recover", "0001", "--json"], directory)).stdout) as {
      state: string; recoverable: boolean; reservation?: { owner: string }; diagnostics: string[];
    };
    assert.equal(inspection.state, "done");
    assert.equal(inspection.reservation?.owner, "agent-a");
    assert.equal(inspection.recoverable, true);

    const base = ["task", "recover", "0001", "--apply", "--actor", "fixture-operator", "--reason", "terminal orphan"];
    const reassigned = await runCommand([...base, "--to-owner", "agent-a"], directory);
    assert.equal(reassigned.exitCode, 1);
    assert.match(reassigned.stderr, /--to-owner is not valid for a terminal orphan reservation/);
    const wrongSource = await runCommand([...base, "--from-owner", "agent-z"], directory);
    assert.equal(wrongSource.exitCode, 1);
    assert.match(wrongSource.stderr, /held by agent-a, not agent-z/);
    assert.equal(await readOptional(join(directory, RECOVERIES)), undefined);

    const released = await runCommand([...base, "--json"], directory);
    assert.equal(released.exitCode, 0, released.stderr);
    const result = JSON.parse(released.stdout) as RecoveryApplyJson;
    assert.equal(result.applied, true);
    assert.deepEqual([result.record?.previousState, result.record?.nextState, result.record?.toOwner], ["done", "done", null]);
    assert.equal(result.inspection.reservation, undefined);
    assert.equal(await readFile(taskPath, "utf8"), taskBefore);
    const journal = await readFile(join(directory, RECOVERIES), "utf8");

    const repeated = await runCommand([...base, "--json"], directory);
    assert.equal(repeated.exitCode, 0, repeated.stderr);
    assert.equal((JSON.parse(repeated.stdout) as RecoveryApplyJson).alreadyApplied, true);
    assert.equal(await readFile(join(directory, RECOVERIES), "utf8"), journal);

    // A canceled task that never held a reservation has nothing to recover.
    await writeFile(join(directory, ".tasks/0002-task.md"), lifecycleTaskMarkdown("0002", ["src/b.txt"], "canceled"), "utf8");
    const nothing = await runCommand(["task", "recover", "0002", "--apply", "--actor", "fixture-operator", "--reason", "terminal orphan"], directory);
    assert.equal(nothing.exitCode, 1);
    assert.match(nothing.stderr, /no terminal reservation to recover/);
    assert.equal(await readFile(join(directory, RECOVERIES), "utf8"), journal);
  });
});

interface ReconcileJson {
  binding: string;
  commits: string[];
  files: string[];
  applied: boolean;
  alreadyApplied: boolean;
  blockers: string[];
  rangeDigest: string;
  id: string;
}

const RECONCILIATIONS = ".agentic/task-reconciliations.jsonl";

function reconcileArgs(taskId: string, base: string, head: string, ...extra: string[]): string[] {
  return ["task", "reconcile", taskId, "--base", base, "--head", head, "--actor", "fixture-operator",
    "--reason", "link already-integrated work", ...extra];
}

test("reconciliation: refuses empty, reversed, merge, forbidden, and unconfirmed ranges without writing a record", async () => {
  await withTempDirectory(async (directory) => {
    const base = await createLifecycleRepo(directory, { "0001": ["src/**"] }, ["agent-a"]);
    const implementation = await fixtureCommit(directory, "implementation", { "src/a.txt": "a\n" });
    const blockersFor = async (baseRef: string, headRef: string, ...extra: string[]): Promise<string[]> => {
      const result = await runCommand(reconcileArgs("0001", baseRef, headRef, "--json", ...extra), directory);
      assert.equal(result.exitCode, 1, result.stdout);
      return (JSON.parse(result.stdout) as ReconcileJson).blockers;
    };
    assert.ok((await blockersFor(base, implementation)).some((blocker) => blocker.includes("--operator-confirm")));
    assert.ok((await blockersFor(base, base, "--operator-confirm")).some((blocker) => /same commit/.test(blocker)));
    assert.ok((await blockersFor(implementation, base, "--operator-confirm")).some((blocker) => /not an ancestor/.test(blocker)));

    const forbidden = await fixtureCommit(directory, "forbidden", { "package.json": "{}\n" });
    assert.ok((await blockersFor(base, forbidden, "--operator-confirm")).some((blocker) => /forbidden path: package\.json/.test(blocker)));

    fixtureGit(directory, "checkout", "-q", "-b", "side");
    await fixtureCommit(directory, "side work", { "src/side.txt": "side\n" });
    fixtureGit(directory, "checkout", "-q", "-");
    fixtureGit(directory, "merge", "-q", "--no-ff", "side", "-m", "merge side");
    const merge = fixtureGit(directory, "rev-parse", "HEAD");
    assert.ok((await blockersFor(forbidden, merge, "--operator-confirm")).some((blocker) => /merge commit/.test(blocker)));

    await claimFixture(directory, "0001", "agent-a");
    assert.ok((await blockersFor(base, implementation, "--operator-confirm")).some((blocker) => /release the active claim/.test(blocker)));

    const unconfirmedApply = await runCommand(reconcileArgs("0001", base, implementation, "--apply"), directory);
    assert.equal(unconfirmedApply.exitCode, 1);
    assert.match(unconfirmedApply.stderr, /Historical reconciliation failed/);
    const missingActor = await runCommand(["task", "reconcile", "0001", "--base", base, "--head", implementation, "--reason", "r"], directory);
    assert.equal(missingActor.exitCode, 1);
    assert.match(missingActor.stderr, /--base, --head, --actor, and --reason are required/);
    const unknownRef = await runCommand(reconcileArgs("0001", base, "no-such-ref", "--operator-confirm"), directory);
    assert.equal(unknownRef.exitCode, 1);
    assert.match(unknownRef.stderr, /does not resolve to a commit/);
    assert.equal(await readOptional(join(directory, RECONCILIATIONS)), undefined);
  });
});

test("reconciliation: confirmed apply is idempotent and refuses a silent replacement range", async () => {
  await withTempDirectory(async (directory) => {
    const base = await createLifecycleRepo(directory, { "0001": ["src/**"] }, ["agent-a"]);
    const first = await fixtureCommit(directory, "first", { "src/a.txt": "a\n" });
    const second = await fixtureCommit(directory, "second", { "src/b.txt": "b\n" });

    const preview = await runCommand(reconcileArgs("0001", base, second, "--operator-confirm"), directory);
    assert.equal(preview.exitCode, 0, preview.stdout);
    assert.match(preview.stdout, /Binding: operator-asserted/);
    assert.match(preview.stdout, /Status: preview only/);
    assert.equal(await readOptional(join(directory, RECONCILIATIONS)), undefined);

    const applyArgs = reconcileArgs("0001", base, second, "--operator-confirm", "--apply", "--json");
    const applied = await runCommand(applyArgs, directory);
    assert.equal(applied.exitCode, 0, applied.stderr);
    const record = JSON.parse(applied.stdout) as ReconcileJson;
    // The first apply is proven by the single journal line below; the JSON
    // applied/alreadyApplied flags do not distinguish it from a re-apply.
    assert.deepEqual(record.blockers, []);
    assert.equal(record.binding, "operator-asserted");
    assert.deepEqual(record.commits, [first, second]);
    assert.deepEqual(record.files, ["src/a.txt", "src/b.txt"]);
    const journal = await readFile(join(directory, RECONCILIATIONS), "utf8");
    assert.equal(journal.trim().split("\n").length, 1);

    const repeated = JSON.parse((await runCommand(applyArgs, directory)).stdout) as ReconcileJson;
    assert.deepEqual([repeated.alreadyApplied, repeated.id, repeated.rangeDigest], [true, record.id, record.rangeDigest]);
    assert.equal(await readFile(join(directory, RECONCILIATIONS), "utf8"), journal);

    const replacement = await runCommand(reconcileArgs("0001", base, first, "--operator-confirm", "--apply"), directory);
    assert.equal(replacement.exitCode, 1);
    assert.match(replacement.stderr, /already has a different historical reconciliation/);
    assert.equal(await readFile(join(directory, RECONCILIATIONS), "utf8"), journal);
  });
});

test("reconciliation: the gate re-derives the Git range and fails closed on edited or detached records", async () => {
  await withTempDirectory(async (directory) => {
    const base = await createLifecycleRepo(directory, { "0001": ["src/**"] }, ["agent-a"]);
    const head = await fixtureCommit(directory, "implementation", { "src/a.txt": "a\n", "src/b.txt": "b\n" });
    const applied = await runCommand(reconcileArgs("0001", base, head, "--operator-confirm", "--apply"), directory);
    assert.equal(applied.exitCode, 0, applied.stderr);
    const journalPath = join(directory, RECONCILIATIONS);
    const original = JSON.parse(await readFile(journalPath, "utf8")) as Record<string, unknown> & {
      taskId: string; baseSha: string; headSha: string; commits: Array<{ sha: string; parents: string[]; files: string[] }>;
    };
    const gateBlockers = async (): Promise<string> => {
      const gate = await runCommand(["task", "gate", "0001"], directory);
      assert.equal(gate.exitCode, 1);
      assert.match(gate.stdout, /Gate: blocked/);
      return /\nBlockers:\n([\s\S]*?)(?:\nDiagnostics:|$)/.exec(gate.stdout)?.[1] ?? "";
    };
    const genuine = await gateBlockers();
    assert.match(genuine, /missing verification evidence/);
    assert.doesNotMatch(genuine, /reconciliation/i);

    // An internally consistent forgery that narrows the recorded paths still
    // fails because the gate re-reads the range from Git.
    const commits = original.commits.map((commit) => ({ ...commit, files: ["src/a.txt"] }));
    const rangeDigest = createHash("sha256").update(JSON.stringify({
      protocol: "apk-task-reconciliation-v1", taskId: original.taskId, baseSha: original.baseSha, headSha: original.headSha,
      commits: commits.map((commit) => ({ sha: commit.sha, files: commit.files })), files: ["src/a.txt"],
    })).digest("hex");
    await writeFile(journalPath, `${JSON.stringify({ ...original, commits, files: ["src/a.txt"], rangeDigest })}\n`, "utf8");
    assert.match(await gateBlockers(), /does not match the actual Git range/);

    // A record whose digest no longer matches its own content is unreadable.
    await writeFile(journalPath, `${JSON.stringify({ ...original, files: ["src/a.txt"] })}\n`, "utf8");
    assert.match(await gateBlockers(), /Historical reconciliation metadata is unreadable/);

    // Restoring the genuine record but detaching its head from HEAD fails closed.
    await writeFile(journalPath, `${JSON.stringify(original)}\n`, "utf8");
    fixtureGit(directory, "reset", "-q", "--hard", base);
    assert.match(await gateBlockers(), /not an ancestor of current HEAD/);
  });
});

test("amendment: preview requires an independent actor and reason, is read-only, and binds epoch approval to its digest", async () => {
  await withTempDirectory(async (directory) => {
    await createLifecycleRepo(directory, { "0001": ["src/a.txt"] }, ["agent-a"]);
    await claimFixture(directory, "0001", "agent-a");
    const taskPath = join(directory, ".tasks/0001-task.md");
    const baselinesPath = join(directory, ".agentic/task-baselines.jsonl");
    const preview = (...args: string[]) => runCommand(["task", "amendment", "preview", "0001", ...args], directory);

    const unchanged = await preview("--actor", "fixture-operator", "--reason", "widen scope");
    assert.equal(unchanged.exitCode, 1);
    assert.match(unchanged.stderr, /no material change/);

    await writeFile(taskPath, (await readFile(taskPath, "utf8")).replace("- src/a.txt", "- src/a.txt\n- src/c.txt"), "utf8");
    const taskBefore = await readFile(taskPath, "utf8");
    const baselinesBefore = await readFile(baselinesPath, "utf8");
    const refusals: Array<[string[], RegExp]> = [
      [["--actor", "fixture-operator"], /apk task amendment preview <task-id> --actor/],
      [["--reason", "widen scope"], /apk task amendment preview <task-id> --actor/],
      [["--actor", "agent-a", "--reason", "widen scope"], /actor must differ from the recording task owner/],
      [["--actor", "fixture-operator", "--actor", "other", "--reason", "widen scope"], /Duplicate amendment preview option: --actor/],
      [["--actor", "fixture-operator", "--reason", "widen scope", "--apply"], /Unexpected amendment preview argument: --apply/],
      [["--actor", "--reason", "widen scope"], /--actor requires a value/],
    ];
    for (const [args, expected] of refusals) {
      const refused = await preview(...args);
      assert.equal(refused.exitCode, 1, args.join(" "));
      assert.match(refused.stderr, expected);
    }

    const digestOf = (stdout: string) => /^Exact operator approval digest: ([a-f0-9]{64})$/m.exec(stdout)?.[1];
    const first = await preview("--actor", "fixture-operator", "--reason", "widen scope");
    assert.equal(first.exitCode, 0, first.stderr);
    assert.match(first.stdout, /^\+ .*src\/c\.txt/m);
    const digest = digestOf(first.stdout);
    assert.ok(digest);
    assert.equal(digestOf((await preview("--actor", "fixture-operator", "--reason", "widen scope")).stdout), digest);
    const otherReason = digestOf((await preview("--actor", "fixture-operator", "--reason", "a different reason")).stdout);
    assert.ok(otherReason);
    assert.notEqual(otherReason, digest);
    assert.equal(await readFile(taskPath, "utf8"), taskBefore);
    assert.equal(await readFile(baselinesPath, "utf8"), baselinesBefore);

    const epoch = (...args: string[]) => runCommand(["task", "epoch", "0001", "--owner", "agent-a", "--reason", "widen scope", ...args], directory);
    const actorOnly = await epoch("--actor", "fixture-operator");
    assert.equal(actorOnly.exitCode, 1);
    assert.match(actorOnly.stderr, /requires both --actor and --approval-digest/);
    const malformed = await epoch("--actor", "fixture-operator", "--approval-digest", digest.toUpperCase());
    assert.equal(malformed.exitCode, 1);
    assert.match(malformed.stderr, /64-character lowercase SHA-256/);
    const unapproved = await epoch();
    assert.equal(unapproved.exitCode, 1);
    assert.match(unapproved.stderr, /fails closed without an exact operator-authorized amendment/);
    const mismatched = await epoch("--actor", "fixture-operator", "--approval-digest", otherReason);
    assert.equal(mismatched.exitCode, 1);
    assert.match(mismatched.stderr, /Exact task-contract amendment approval is required/);
    assert.equal(await readFile(baselinesPath, "utf8"), baselinesBefore);

    const approved = await epoch("--actor", "fixture-operator", "--approval-digest", digest);
    assert.equal(approved.exitCode, 0, approved.stderr);
    assert.match(approved.stdout, new RegExp(`Approval digest: ${digest}`));
    assert.notEqual(await readFile(baselinesPath, "utf8"), baselinesBefore);
  });
});

const EVIDENCE = ".agentic/evidence.jsonl";

function attributionArgs(commits: string | undefined, actor = "fixture-operator", result = "accept-attribution"): string[] {
  return ["task", "decision", "0001", "--actor", actor, "--result", result, "--reason", "operator approved the intervening hotfix",
    "--owner", "agent-recorder", ...(commits === undefined ? [] : ["--commits", commits])];
}

test("attribution: accept-attribution refuses self-authorization, partial SHAs, foreign commits, and split path ownership", async () => {
  await withTempDirectory(async (directory) => {
    const base = await createLifecycleRepo(directory, { "0001": ["src/a.txt"] }, ["agent-a", "agent-recorder"]);
    await claimFixture(directory, "0001", "agent-a");
    fixtureGit(directory, "add", ".tasks/0001-task.md");
    fixtureGit(directory, "commit", "-q", "-m", "record claim");
    const first = await fixtureCommit(directory, "hotfix one", { "hotfix.md": "one\n" });
    const second = await fixtureCommit(directory, "hotfix two", { "hotfix.md": "two\n" });
    const evidencePath = join(directory, EVIDENCE);
    const evidenceBefore = await readOptional(evidencePath);

    const refusals: Array<[string[], RegExp]> = [
      [attributionArgs(`${first},${second}`, "agent-recorder"), /cannot authorize itself/],
      [attributionArgs(undefined), /--commits must name at least one/],
      [attributionArgs(first, "fixture-operator", "accept-current"), /--commits is only valid for accept-attribution/],
      [attributionArgs(`${first.slice(0, 12)},${second}`), /full 40-character commit SHAs/],
      [attributionArgs(`${base},${first},${second}`), /outside the task's bounded baseline-to-HEAD history/],
      [attributionArgs(first), /cannot divide ownership of hotfix\.md/],
      [["task", "decision", "0001", "--actor", "fixture-operator", "--result", "accept-attribution", "--commits", first, "--owner", "agent-recorder"], /--reason is required/],
    ];
    for (const [args, expected] of refusals) {
      const refused = await runCommand(args, directory);
      assert.equal(refused.exitCode, 1, args.join(" "));
      assert.match(refused.stderr, expected);
    }
    assert.equal(await readOptional(evidencePath), evidenceBefore);
    assert.match((await runCommand(["task", "gate", "0001"], directory)).stdout, /Scope violation: hotfix\.md/);

    const approved = await runCommand(attributionArgs(`${first},${second}`), directory);
    assert.equal(approved.exitCode, 0, approved.stderr);
    const decisions = (await readFile(evidencePath, "utf8")).trim().split("\n")
      .map((line) => JSON.parse(line) as { type: string; decision?: string; actor?: string; gateEligible: boolean; acceptedCommits?: string[] })
      .filter((record) => record.type === "human-decision");
    assert.equal(decisions.length, 1);
    assert.deepEqual(
      [decisions[0]!.decision, decisions[0]!.actor, decisions[0]!.gateEligible, decisions[0]!.acceptedCommits],
      ["accept-attribution", "fixture-operator", true, [first, second]],
    );
    assert.doesNotMatch((await runCommand(["task", "gate", "0001"], directory)).stdout, /Scope violation: hotfix\.md/);
  });
});

test("attribution: accept-attribution refuses merge commits and side-branch history", async () => {
  await withTempDirectory(async (directory) => {
    await createLifecycleRepo(directory, { "0001": ["src/a.txt"] }, ["agent-a", "agent-recorder"]);
    await claimFixture(directory, "0001", "agent-a");
    fixtureGit(directory, "add", ".tasks/0001-task.md");
    fixtureGit(directory, "commit", "-q", "-m", "record claim");
    fixtureGit(directory, "checkout", "-q", "-b", "side");
    const side = await fixtureCommit(directory, "side hotfix", { "side.md": "side\n" });
    fixtureGit(directory, "checkout", "-q", "-");
    const main = await fixtureCommit(directory, "main hotfix", { "main.md": "main\n" });
    fixtureGit(directory, "merge", "-q", "--no-ff", "side", "-m", "merge side hotfix");
    const merge = fixtureGit(directory, "rev-parse", "HEAD");
    const evidenceBefore = await readOptional(join(directory, EVIDENCE));

    for (const [commits, expected] of [
      [`${main},${side}`, /side-branch commits fail closed/],
      [`${main},${side},${merge}`, /cannot name merge commits/],
      [main, /cannot bypass merge history/],
    ] as const) {
      const refused = await runCommand(attributionArgs(commits), directory);
      assert.equal(refused.exitCode, 1, commits);
      assert.match(refused.stderr, expected);
    }
    assert.equal(await readOptional(join(directory, EVIDENCE)), evidenceBefore);
  });
});

test("0613-0466 read-only API matches inspection, contract round trips and CLI refusals", async () => {
  const api = await import("../api/v1.js");
  await withTempDirectory(async directory => {
    await mkdir(join(directory, ".tasks"));
    const card = join(directory, ".tasks/0001-fixture.md");
    const text = buildTaskMarkdown("0001", "Fixture", "todo");
    await writeFile(card, text);
    const parsed = api.parseTaskMarkdown(text);
    assert.deepEqual(api.parseTaskMarkdown(api.renderTaskMarkdown(parsed)), parsed);
    const overlaps = api.findTaskPathContractOverlaps(["src/core/file.ts"], ["src/**"]);
    assert.match(api.renderTaskPathContractOverlap(overlaps[0]), /overlap/);
    const compare = async (options: Parameters<typeof api.inspectTasks>[1], args: string[], exit: number) => {
      const result = await api.inspectTasks(directory, options);
      const command = await runCommand(["tasks", "inspect", ...args, "--json"], directory);
      assert.equal(command.exitCode, exit);
      assert.deepEqual(JSON.parse(command.stdout), JSON.parse(JSON.stringify(result)));
      return result;
    };
    const view = await compare({ all: true }, ["--all"], 0);
    assert.equal(view.protocol, api.TASK_INSPECT_PROTOCOL);
    assert.deepEqual(view.tasks[0].policy, api.resolveTaskPolicy(parsed));
    await compare({ ids: ["0002"] }, ["--ids", "0002"], 1);
    await compare({ all: true, include: ["unsupported" as "deps"] }, ["--all", "--include", "unsupported"], 2);
    await compare({ all: true, claim: true } as Parameters<typeof api.inspectTasks>[1], ["--all", "--claim"], 2);
    assert.equal(await readFile(card, "utf8"), text);
    await writeFile(card, "malformed");
    assert.throws(() => api.parseTaskMarkdown("malformed"));
    await compare({ all: true }, ["--all"], 1);
    assert.deepEqual(await fsPromises.readdir(directory), [".tasks"]);
  });
});
