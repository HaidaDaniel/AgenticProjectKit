import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

import {
  ConfigValidationError,
  DEFAULT_COMMUNICATION_LANGUAGE,
  DEFAULT_CONFIG,
  normalizeCommunicationLanguage,
  parseAgenticConfig,
  parseAgenticConfigJson,
  readAgenticConfigFile,
  readLocalPreferences,
  resetLocalCommunicationLanguage,
  resolveCommunicationLanguage,
  resolveLocalPreferencesPath,
  serializeAgenticConfig,
  writeLocalCommunicationLanguage,
} from "./index.js";
import { detectCompatibility, inspectTaskContracts, TASK_INSPECTION_LIMITS } from "./compatibility.js";
import { detectResourceInventory } from "../resources/detect.js";
import {
  applyExecutionCalibration,
  buildCalibrationPackage,
  validateCalibrationRecommendation,
} from "../execution/calibrate.js";
import { parseTaskMarkdown, type ProjectTask } from "../tasks/index.js";
import { resolveTaskPolicy } from "../tasks/policy.js";
import { DEFAULT_AGENT_POLICY } from "../exporters/index.js";

async function withTempDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-calibrate-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
  }
}

const CALIBRATION_CONFIG = {
  schemaVersion: 2,
  resources: {
    models: [{ id: "local-model", roles: ["implement"] }],
    harnesses: [{ id: "opencode", workerProtocols: ["apk-worker-v1"] }],
    workers: [{
      id: "local-worker",
      modelId: "local-model",
      harnessId: "opencode",
      location: "local",
      billingMode: "free",
      costClass: "local-free",
      availability: "available",
      capacity: 1,
      capabilities: { roles: ["implement"], workerProtocols: ["apk-worker-v1"] },
    }],
  },
};

async function writeCalibrationRepo(directory: string, extra: Record<string, unknown> = {}): Promise<void> {
  await mkdir(join(directory, ".agentic"), { recursive: true });
  await writeFile(
    join(directory, ".agentic", "config.json"),
    JSON.stringify({ ...CALIBRATION_CONFIG, ...extra }),
    "utf8",
  );
}

test("parseAgenticConfig returns defaults for empty config", () => {
  const config = parseAgenticConfig({});

  assert.deepEqual(config, DEFAULT_CONFIG);
  assert.notStrictEqual(config, DEFAULT_CONFIG);
});

test("default agent style is normal and consistent across config and neutral policy", () => {
  assert.equal(DEFAULT_CONFIG.agentStyle, "normal");
  assert.equal(DEFAULT_AGENT_POLICY.defaultStyle, "normal");
  assert.equal(DEFAULT_CONFIG.agentStyle, DEFAULT_AGENT_POLICY.defaultStyle);
  assert.equal(parseAgenticConfig({}).agentStyle, "normal");
});

test("parseAgenticConfig accepts explicit overrides", () => {
  const config = parseAgenticConfig({
    projectName: "Docs First",
    defaultMode: "production",
    documentationProfile: "standard",
    agentStyle: "normal",
    taskDirectory: "work/tasks",
    docsDirectory: "knowledge",
  });

  assert.deepEqual(config, {
    projectName: "Docs First",
    defaultMode: "production",
    documentationProfile: "standard",
    agentStyle: "normal",
    taskDirectory: "work/tasks",
    docsDirectory: "knowledge",
  });
});

test("parseAgenticConfig reports useful validation errors", () => {
  assert.throws(
    () =>
      parseAgenticConfig({
        projectName: "",
        defaultMode: "legacy",
        documentationProfile: "brief",
        agentStyle: "robot",
        taskDirectory: "",
        docsDirectory: 123,
      }),
    (error: unknown) => {
      assert.ok(error instanceof ConfigValidationError);
      assert.deepEqual(error.issues, [
        "projectName must be a non-empty string.",
        "defaultMode must be one of: discovery, mvp, product, production, maintenance, audit, adopt.",
        "documentationProfile must be one of: minimal, standard, production.",
        "agentStyle must be one of: caveman, normal.",
        "taskDirectory must be a non-empty repository-relative directory.",
        "docsDirectory must be a non-empty repository-relative directory.",
      ]);
      return true;
    },
  );
});

test("parseAgenticConfigJson parses and serializeAgenticConfig emits stable JSON", () => {
  const config = parseAgenticConfigJson(
    "{\"projectName\":\"Kit\",\"agentStyle\":\"normal\"}",
  );

  assert.deepEqual(config, {
    projectName: "Kit",
    defaultMode: "mvp",
    documentationProfile: "minimal",
    agentStyle: "normal",
    taskDirectory: ".tasks",
    docsDirectory: "docs",
  });

  assert.equal(
    serializeAgenticConfig(config),
    [
      "{",
      '  "projectName": "Kit",',
      '  "defaultMode": "mvp",',
      '  "documentationProfile": "minimal",',
      '  "agentStyle": "normal",',
      '  "taskDirectory": ".tasks",',
      '  "docsDirectory": "docs"',
      "}",
      "",
    ].join("\n"),
  );
});

test("config schema markers distinguish legacy and gated formats without rewriting legacy input", () => {
  assert.equal(parseAgenticConfig({ schemaVersion: 1 }).schemaVersion, 1);
  assert.equal(parseAgenticConfig({ schemaVersion: 2 }).schemaVersion, 2);
  assert.throws(
    () => parseAgenticConfig({ schemaVersion: 99 }),
    /schemaVersion must be one of: 1, 2/,
  );
});

test("config rejects unsafe repository-relative task and docs directories", () => {
  const invalid = [
    "../outside",
    "/tmp/outside",
    "C:\\outside",
    "C:/outside",
    "\\\\server\\share",
    "work/../../outside",
    "work/./tasks",
    "work//tasks",
    "./tasks",
    "~/tasks",
    "work\\tasks",
    "",
  ];
  for (const field of ["taskDirectory", "docsDirectory"] as const) {
    for (const value of invalid) {
      assert.throws(
        () => parseAgenticConfig({ [field]: value }),
        (error: unknown) => error instanceof ConfigValidationError && error.message.includes(field),
        `${field}=${JSON.stringify(value)}`,
      );
    }
  }
});

test("config accepts valid nested repository-relative directories without rewriting meaning", () => {
  for (const field of ["taskDirectory", "docsDirectory"] as const) {
    const config = parseAgenticConfig({ [field]: "work/tasks/" });
    assert.equal(config[field], "work/tasks");
  }
  const defaults = parseAgenticConfig({});
  assert.equal(defaults.taskDirectory, ".tasks");
  assert.equal(defaults.docsDirectory, "docs");
});

test("config accepts bounded task verification limits and rejects unsafe values", () => {
  const config = parseAgenticConfig({
    taskVerification: { commandTimeoutMs: 1_800_000, maxOutputBytes: 4 * 1024 * 1024 },
  });
  assert.deepEqual(config.taskVerification, { commandTimeoutMs: 1_800_000, maxOutputBytes: 4 * 1024 * 1024 });
  assert.equal(parseAgenticConfig({}).taskVerification, undefined);

  for (const commandTimeoutMs of [0, -1, 999, 86_400_001, 1.5, "600000"]) {
    assert.throws(
      () => parseAgenticConfig({ taskVerification: { commandTimeoutMs } }),
      /taskVerification.commandTimeoutMs must be an integer between/,
      String(commandTimeoutMs),
    );
  }
  for (const maxOutputBytes of [0, 1023, 64 * 1024 * 1024 + 1, 1.5, "2048"]) {
    assert.throws(
      () => parseAgenticConfig({ taskVerification: { maxOutputBytes } }),
      /taskVerification.maxOutputBytes must be an integer between/,
      String(maxOutputBytes),
    );
  }
  assert.throws(
    () => parseAgenticConfig({ taskVerification: "nope" }),
    /taskVerification must be an object/,
  );
});

test("parseAgenticConfig keeps execution profile separate from project mode", () => {
  const config = parseAgenticConfig({
    defaultMode: "production",
    executionProfile: "balanced",
    executionOverrides: {
      resourceId: "frontier-a",
      preferCostClass: "scarce-frontier",
      allowProfileBypass: true,
    },
  });

  assert.equal(config.defaultMode, "production");
  assert.equal(config.executionProfile, "balanced");
  assert.deepEqual(config.executionOverrides, {
    resourceId: "frontier-a",
    preferCostClass: "scarce-frontier",
    allowProfileBypass: true,
  });
});

test("parseAgenticConfig normalizes an optional vendor-neutral resource registry", () => {
  const config = parseAgenticConfig({
    schemaVersion: 2,
    resources: {
      models: [
        { id: "local-model", family: "27b-q4", roles: ["implement"], contextLimit: 32768 },
      ],
      harnesses: [
        { id: "opencode", workerProtocols: ["apk-worker-v1"], workspaceModes: ["single-worktree"] },
      ],
      workers: [
        {
          id: "local-worker",
          modelId: "local-model",
          harnessId: "opencode",
          location: "local",
          billingMode: "free",
          costClass: "local-free",
          availability: "available",
          capacity: 1,
          capabilities: { roles: ["implement"], workerProtocols: ["apk-worker-v1"] },
        },
      ],
    },
  });

  assert.equal(config.schemaVersion, 2);
  assert.equal(config.resources?.workers[0]?.id, "local-worker");
  assert.equal(config.resources?.workers[0]?.occupied, 0);
  assert.equal(parseAgenticConfig({}).resources, undefined);
});

test("resource registry rejects duplicates, dangling references, invalid capacity, and secrets", () => {
  assert.throws(
    () => parseAgenticConfig({
      resources: {
        models: [{ id: "same", roles: [] }, { id: "same", roles: [] }],
        harnesses: [{ id: "harness", workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "worker",
          modelId: "missing",
          harnessId: "harness",
          capacity: 0,
          apiKey: "never-store-me",
        }],
      },
    }),
    /duplicate id|missing model|capacity|apiKey/,
  );
});

test("parseAgenticConfig accepts an explicit vendor-neutral quality policy", () => {
  const config = parseAgenticConfig({
    quality: {
      required: ["tests", "typecheck"],
      recommended: ["ci", "tests", "coverage"],
    },
  });

  assert.deepEqual(config.quality, {
    required: ["tests", "typecheck"],
    recommended: ["ci", "coverage"],
  });
});

test("parseAgenticConfig rejects unknown quality capability IDs", () => {
  assert.throws(
    () => parseAgenticConfig({ quality: { required: ["eslint"] } }),
    /unknown capability ID: eslint/,
  );
});

test("parseAgenticConfig accepts an optional generated execution calibration", () => {
  const config = parseAgenticConfig({
    executionCalibration: {
      profile: "balanced",
      inventoryFingerprint: "abc123",
      generatedAt: "2026-01-01T00:00:00Z",
      planner: "codex",
      routes: { implementation: "local-worker" },
    },
  });
  assert.equal(config.executionCalibration?.profile, "balanced");
  assert.equal(config.executionCalibration?.inventoryFingerprint, "abc123");
  assert.deepEqual(config.executionCalibration?.routes, { implementation: "local-worker" });
  assert.throws(
    () => parseAgenticConfig({
      executionCalibration: {
        profile: "nope",
        inventoryFingerprint: "abc",
        generatedAt: "x",
        planner: "p",
        routes: {},
      },
    }),
    /executionProfile must be one of/,
  );
  assert.throws(
    () => parseAgenticConfig({
      executionCalibration: {
        profile: "constrained",
        inventoryFingerprint: "abc",
        generatedAt: "x",
        planner: "p",
        routes: {},
        assuranceMinimum: "not-a-level",
      },
    }),
    /assuranceMinimum must be one of/,
  );
  assert.throws(
    () => parseAgenticConfig({
      executionCalibration: {
        profile: "constrained",
        inventoryFingerprint: "abc",
        generatedAt: "x",
        planner: "p",
        routes: {},
        budget: { maxReviewPasses: 0 },
      },
    }),
    /maxReviewPasses must be at least 1/,
  );
});

test("detectResourceInventory is deterministic, marker-aware, and secret-free", async () => {
  await withTempDirectory(async (directory) => {
    await writeCalibrationRepo(directory);
    await writeFile(join(directory, "CLAUDE.md"), "@AGENTS.md\n", "utf8");

    const first = await detectResourceInventory(directory);
    const second = await detectResourceInventory(directory);

    assert.equal(first.fingerprint, second.fingerprint);
    assert.ok(first.resources.some((resource) => (
      resource.id === "local-worker" && resource.kind === "worker" && resource.available === true
    )));
    assert.ok(first.resources.some((resource) => (
      resource.id === "claude" && resource.kind === "harness" && resource.availability === "detected"
    )));
    assert.doesNotMatch(JSON.stringify(first), /apiKey|secret|password|credential/i);
  });
});

test("validateCalibrationRecommendation rejects unknown, secret-shaped, and malformed input", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const worker = (id: string, overrides: Record<string, unknown> = {}) => ({
      id,
      modelId: "local-model",
      harnessId: "opencode",
      location: "local",
      billingMode: "free",
      costClass: "local-free",
      availability: "available",
      capacity: 1,
      occupied: 0,
      capabilities: { roles: ["implementation"], workerProtocols: ["apk-worker-v1"] },
      ...overrides,
    });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({
      schemaVersion: 2,
      resources: {
        models: [{ id: "local-model", roles: ["implementation"] }],
        harnesses: [{ id: "opencode", workerProtocols: ["apk-worker-v1"] }],
        workers: [
          worker("local-worker"),
          worker("busy-worker", { occupied: 1 }),
          worker("remote-worker", { location: "remote" }),
          worker("planner-worker", {
            costClass: "scarce-frontier",
            capabilities: { roles: ["planning"], workerProtocols: ["apk-worker-v1"] },
          }),
          worker("endpoint-worker", { endpoint: "https://user:password123@example.com/v1" }),
        ],
      },
    }), "utf8");
    const inventory = await detectResourceInventory(directory);
    const pkg = buildCalibrationPackage(inventory);
    assert.equal(pkg.protocol, "apk-calibration-v1");
    assert.equal(pkg.workerProtocol, "apk-worker-v1");
    assert.equal(pkg.recommendedPlanningWorker, "planner-worker");
    assert.ok(pkg.resources.some((resource) => resource.id === "local-worker"));

    const endpointWorker = inventory.resources.find((resource) => resource.id === "endpoint-worker");
    assert.ok(endpointWorker);
    assert.equal(endpointWorker?.endpoint, undefined);
    assert.doesNotMatch(JSON.stringify(inventory), /password123/);
    assert.doesNotMatch(JSON.stringify(pkg), /password123/);

    const good = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "local-worker", review: "needs-human" },
      planner: "codex",
    }, inventory);
    assert.equal(good.ok, true, good.issues.join("; "));
    assert.equal(good.recommendation?.routes.implementation, "local-worker");

    const unknown = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "ghost-worker" },
      planner: "codex",
    }, inventory);
    assert.equal(unknown.ok, false);
    assert.ok(unknown.issues.some((issue) => /unknown worker/.test(issue)));

    const secret = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "api-key-123" },
      planner: "codex",
    }, inventory);
    assert.equal(secret.ok, false);

    const badProfile = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "nope",
      routes: {},
      planner: "codex",
    }, inventory);
    assert.equal(badProfile.ok, false);

    const badProtocol = validateCalibrationRecommendation({
      protocol: "other",
      profile: "constrained",
      routes: {},
      planner: "codex",
    }, inventory);
    assert.equal(badProtocol.ok, false);

    const busy = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "busy-worker" },
      planner: "codex",
    }, inventory);
    assert.equal(busy.ok, false);
    assert.ok(busy.issues.some((issue) => /capacity\/availability/.test(issue)));

    const wrongCapability = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { review: "local-worker" },
      planner: "codex",
    }, inventory);
    assert.equal(wrongCapability.ok, false);
    assert.ok(wrongCapability.issues.some((issue) => /role capability/.test(issue)));

    const localToRemote = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "local",
      routes: { implementation: "remote-worker" },
      planner: "codex",
    }, inventory);
    assert.equal(localToRemote.ok, false);
    assert.ok(localToRemote.issues.some((issue) => /local profile to a remote worker/.test(issue)));

    // Calibration assurance is advisory; low/medium levels are accepted and the
    // canonical task policy remains the authority (see the dedicated test).
    for (const level of ["none", "self-check", "fresh-context", "independent", "diverse"] as const) {
      const advisory = validateCalibrationRecommendation({
        protocol: "apk-calibration-v1-result",
        profile: "constrained",
        routes: {},
        assuranceMinimum: level,
        planner: "codex",
      }, inventory);
      assert.equal(advisory.ok, true, `${level}: ${advisory.issues.join("; ")}`);
      assert.equal(advisory.recommendation?.assuranceMinimum, level);
    }

    const invalidLevel = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: {},
      assuranceMinimum: "ultra",
      planner: "codex",
    }, inventory);
    assert.equal(invalidLevel.ok, false);
    assert.ok(invalidLevel.issues.some((issue) => /assuranceMinimum must be one of/.test(issue)));

    const invalidBudget = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: {},
      budget: { maxReviewPasses: 0 },
      planner: "codex",
    }, inventory);
    assert.equal(invalidBudget.ok, false);
    assert.ok(invalidBudget.issues.some((issue) => /at least 1/.test(issue)));

    const withBudgetAndFloor = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: { implementation: "local-worker" },
      assuranceMinimum: "fresh-context",
      budget: { maxReviewPasses: 2, maxFrontierRuns: 1 },
      planner: "codex",
    }, inventory);
    assert.equal(withBudgetAndFloor.ok, true, withBudgetAndFloor.issues.join("; "));
  });
});

test("applyExecutionCalibration preserves user overrides and is idempotent", async () => {
  await withTempDirectory(async (directory) => {
    await writeCalibrationRepo(directory, {
      executionOverrides: { resourceId: "local-worker", allowProfileBypass: true },
      customTopLevel: "keep-me",
    });
    const inventory = await detectResourceInventory(directory);
    const recommendation = {
      protocol: "apk-calibration-v1-result" as const,
      profile: "constrained" as const,
      routes: { implementation: "local-worker" },
      planner: "codex",
    };

    const first = await applyExecutionCalibration(directory, recommendation, inventory);
    assert.equal(first.written, true);
    const reread = await readAgenticConfigFile(directory);
    assert.equal(reread.executionOverrides?.resourceId, "local-worker");
    assert.equal(reread.executionOverrides?.allowProfileBypass, true);
    assert.equal(reread.executionCalibration?.inventoryFingerprint, inventory.fingerprint);
    assert.equal(reread.resources?.workers[0]?.id, "local-worker");

    const rawConfig = JSON.parse(
      await readFile(join(directory, ".agentic", "config.json"), "utf8"),
    ) as Record<string, unknown>;
    assert.equal(rawConfig.customTopLevel, "keep-me");

    const second = await applyExecutionCalibration(directory, recommendation, inventory);
    assert.equal(second.written, false);
  });
});

function taskWithRisk(risk: string): ProjectTask {
  return parseTaskMarkdown([
    "# Task 0001 - Assurance",
    "",
    "State: todo",
    "Owner: none",
    "Mode: mvp",
    "Lane: implementation",
    "Scope: none",
    `Risk: ${risk}`,
    "Parallel: false",
    "Depends on: none",
    "Tags: none",
    "",
    "## Goal",
    "",
    "Assurance.",
    "",
    "## Context files",
    "",
    "- AGENTS.md",
    "",
    "## Files allowed to edit",
    "",
    "- src/a.ts",
    "",
    "## Files forbidden to edit",
    "",
    "- package.json",
    "",
    "## Steps",
    "",
    "1. Do it.",
    "",
    "## Acceptance criteria",
    "",
    "- Done.",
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
  ].join("\n"));
}

test("calibration assurance is advisory and never lowers canonical task policy", async () => {
  await withTempDirectory(async (directory) => {
    await writeCalibrationRepo(directory);
    const inventory = await detectResourceInventory(directory);
    const expected: Record<string, string> = {
      low: "none",
      medium: "self-check",
      high: "fresh-context",
      critical: "independent",
    };
    for (const [risk, assurance] of Object.entries(expected)) {
      assert.equal(resolveTaskPolicy(taskWithRisk(risk)).requirements.assurance, assurance, risk);
    }

    // A recommendation may freely suggest a low advisory floor...
    const advisory = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: {},
      assuranceMinimum: "none",
      planner: "codex",
    }, inventory);
    assert.equal(advisory.ok, true);
    // ...but the canonical high-risk policy is unaffected.
    assert.equal(resolveTaskPolicy(taskWithRisk("high")).requirements.assurance, "fresh-context");
    assert.equal(resolveTaskPolicy(taskWithRisk("critical")).requirements.assurance, "independent");

    // A recommendation may raise the advisory preference.
    const raised = validateCalibrationRecommendation({
      protocol: "apk-calibration-v1-result",
      profile: "constrained",
      routes: {},
      assuranceMinimum: "diverse",
      planner: "codex",
    }, inventory);
    assert.equal(raised.ok, true);
    assert.equal(raised.recommendation?.assuranceMinimum, "diverse");

    const pkg = buildCalibrationPackage(inventory);
    assert.ok(pkg.constraints.some((constraint) => /advisory preference/.test(constraint)));
    assert.ok(!pkg.constraints.some((constraint) => /Minimum calibration assurance/.test(constraint)));
  });
});

test("applyExecutionCalibration refreshes generatedAt only on effective change", async () => {
  await withTempDirectory(async (directory) => {
    await writeCalibrationRepo(directory);
    const inventory = await detectResourceInventory(directory);
    const recommendation = {
      protocol: "apk-calibration-v1-result" as const,
      profile: "constrained" as const,
      routes: { implementation: "local-worker" },
      planner: "codex",
    };

    const first = await applyExecutionCalibration(directory, recommendation, inventory);
    assert.equal(first.written, true);
    const firstStamp = first.calibration.generatedAt;

    const second = await applyExecutionCalibration(directory, recommendation, inventory);
    assert.equal(second.written, false);
    assert.equal(second.calibration.generatedAt, firstStamp);

    await new Promise((resolve) => setTimeout(resolve, 5));
    const changed = await applyExecutionCalibration(
      directory,
      { ...recommendation, planner: "other-planner" },
      inventory,
    );
    assert.equal(changed.written, true);
    assert.equal(changed.calibration.planner, "other-planner");
    assert.notEqual(changed.calibration.generatedAt, firstStamp);
  });
});

test("applyExecutionCalibration fails closed when the raw config cannot be reread", async () => {
  await withTempDirectory(async (directory) => {
    await writeCalibrationRepo(directory);
    const inventory = await detectResourceInventory(directory);
    const recommendation = {
      protocol: "apk-calibration-v1-result" as const,
      profile: "constrained" as const,
      routes: { implementation: "local-worker" },
      planner: "codex",
    };
    const configPath = join(directory, ".agentic", "config.json");
    await writeFile(configPath, "{ this is not json", "utf8");

    await assert.rejects(
      () => applyExecutionCalibration(directory, recommendation, inventory),
      /not valid JSON/,
    );
    assert.equal(await readFile(configPath, "utf8"), "{ this is not json");
  });
});

test("credential-like endpoints are rejected or omitted and never echoed", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const configPath = join(directory, ".agentic", "config.json");
    const baseWorker = {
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
        workers: [{ ...baseWorker, endpoint: "https://user:TOPSECRETPW@example.com/v1" }],
      },
    }), "utf8");
    const inventory = await detectResourceInventory(directory);
    assert.equal(inventory.resources.find((resource) => resource.id === "worker-a")?.endpoint, undefined);
    assert.doesNotMatch(JSON.stringify(inventory), /TOPSECRETPW/);
    assert.doesNotMatch(JSON.stringify(buildCalibrationPackage(inventory)), /TOPSECRETPW/);

    await writeFile(configPath, JSON.stringify({
      ...base,
      resources: {
        ...base.resources,
        workers: [{ ...baseWorker, endpoint: "https://example.com/v1?key=TOPSECRETPW" }],
      },
    }), "utf8");
    let message = "";
    try {
      await detectResourceInventory(directory);
      assert.fail("expected secret endpoint to be rejected");
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert.match(message, /must not contain secret material/);
    assert.doesNotMatch(message, /TOPSECRETPW/);
  });
});

test("local communication language path discovery is deterministic per platform", () => {
  const home = join(tmpdir(), "apk-home");

  assert.equal(
    resolveLocalPreferencesPath({ platform: "linux", home, env: {} }),
    join(home, ".config", "agentic-project-kit", "preferences.json"),
  );
  assert.equal(
    resolveLocalPreferencesPath({ platform: "linux", home, env: { XDG_CONFIG_HOME: "/xdg" } }),
    join("/xdg", "agentic-project-kit", "preferences.json"),
  );
  assert.equal(
    resolveLocalPreferencesPath({ platform: "darwin", home, env: {} }),
    join(home, "Library", "Application Support", "agentic-project-kit", "preferences.json"),
  );
  assert.equal(
    resolveLocalPreferencesPath({
      platform: "win32",
      home,
      env: { APPDATA: "C:/Users/dev/AppData/Roaming" },
    }),
    join("C:/Users/dev/AppData/Roaming", "agentic-project-kit", "preferences.json"),
  );
  assert.equal(
    resolveLocalPreferencesPath({ platform: "win32", home, env: {} }),
    join(home, "AppData", "Roaming", "agentic-project-kit", "preferences.json"),
  );
  assert.equal(
    resolveLocalPreferencesPath({
      platform: "linux",
      home,
      env: { APK_LOCAL_CONFIG_HOME: "/override" },
    }),
    join("/override", "agentic-project-kit", "preferences.json"),
  );
});

test("parseAgenticConfig accepts one bounded runtime manifest ownership override", () => {
  assert.equal(parseAgenticConfig({ runtimeManifestRole: "tooling" }).runtimeManifestRole, "tooling");
  assert.equal(parseAgenticConfig({ runtimeManifestRole: "application" }).runtimeManifestRole, "application");
  assert.equal(parseAgenticConfig({ runtimeManifestRole: "mixed" }).runtimeManifestRole, "mixed");
  assert.throws(
    () => parseAgenticConfig({ runtimeManifestRole: "unknown" }),
    /runtimeManifestRole must be one of: application, tooling, mixed/,
  );
});

test("communication language tags normalize and reject invalid values", () => {
  assert.equal(DEFAULT_COMMUNICATION_LANGUAGE, "en");
  assert.equal(normalizeCommunicationLanguage("RU"), "ru");
  assert.equal(normalizeCommunicationLanguage(" uk "), "uk");
  assert.equal(normalizeCommunicationLanguage("zh-CN"), "zh-cn");
  assert.equal(normalizeCommunicationLanguage(""), undefined);
  assert.equal(normalizeCommunicationLanguage("not a tag"), undefined);
  assert.equal(normalizeCommunicationLanguage(42), undefined);
});

test("local communication language default, persistence, explicit override, and reset", async () => {
  await withTempDirectory(async (directory) => {
    const path = join(directory, "preferences.json");

    assert.deepEqual(
      await resolveCommunicationLanguage({ path }),
      { language: "en", source: "default" },
    );

    await writeLocalCommunicationLanguage("ru", path);
    assert.deepEqual(await readLocalPreferences(path), { communicationLanguage: "ru" });
    assert.deepEqual(
      await resolveCommunicationLanguage({ path }),
      { language: "ru", source: "local" },
    );

    assert.deepEqual(
      await resolveCommunicationLanguage({ explicit: "uk", path }),
      { language: "uk", source: "explicit" },
    );
    assert.deepEqual(await readLocalPreferences(path), { communicationLanguage: "ru" });

    assert.equal(await resetLocalCommunicationLanguage(path), true);
    assert.deepEqual(await readLocalPreferences(path), {});
    assert.deepEqual(
      await resolveCommunicationLanguage({ path }),
      { language: "en", source: "default" },
    );
    assert.equal(await resetLocalCommunicationLanguage(path), false);

    await writeFile(path, "{not json", "utf8");
    assert.deepEqual(await readLocalPreferences(path), {});
  });
});

test("two developer-local preferences coexist against one project checkout with no project writes", async () => {
  await withTempDirectory(async (directory) => {
    const project = join(directory, "project");
    await mkdir(project, { recursive: true });

    const developerA = join(directory, "dev-a", "preferences.json");
    const developerB = join(directory, "dev-b", "preferences.json");
    await writeLocalCommunicationLanguage("ru", developerA);
    await writeLocalCommunicationLanguage("uk", developerB);

    assert.equal((await resolveCommunicationLanguage({ path: developerA })).language, "ru");
    assert.equal((await resolveCommunicationLanguage({ path: developerB })).language, "uk");
    assert.deepEqual(await readdir(project), []);
  });
});


test("task compatibility inspects every mixed legacy contract without alias guesses", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"));
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ schemaVersion: 2, taskDirectory: "contracts" }));
    await mkdir(join(directory, "contracts/archive"), { recursive: true });
    const valid = await readFile("src/core/tasks/fixtures/v0.3.1/.tasks/0001-legacy-task.md", "utf8");
    const files = new Map([
      ["valid.md", valid],
      ["a.md", valid.replace("Status: todo", "State: in_progress").replace("Mode: maintenance", "Mode: validation")],
      ["b.md", valid.replace("Status: todo", "State: planned").replace("Mode: maintenance", "Mode: experiment/implementation")],
      ["archive/c.md", valid.replace("Status: todo", "State: in_progress").replace("Mode: maintenance", "Mode: bugfix").replace("## Goal", "## Objective")],
      ["heading.md", valid.replace("# Task 0001 -", "# Work 0001:")],
    ]);
    for (const [path, content] of files) await writeFile(join(directory, "contracts", path), content);
    const report = await detectCompatibility(directory);
    assert.equal(report.migrationRequired, false);
    assert.equal(report.taskRepairRequired, true);
    assert.equal(report.tasks.legacy, 5);
    assert.equal(report.tasks.inspection.coverage.parseable, 1);
    assert.equal(report.tasks.inspection.coverage.incompatible, 4);
    assert.equal(report.tasks.inspection.coverage.complete, true);
    const entry = report.tasks.inspection.entries.find((item) => item.path === "contracts/a.md")!;
    assert.equal(entry.rawState, "in_progress");
    assert.equal(entry.rawMode, "validation");
    assert.match(entry.issues.join("; "), /State/);
    assert.match(entry.issues.join("; "), /Mode/);
    assert.equal(report.tasks.inspection.entries.find((item) => item.path.endsWith("archive/c.md"))?.archived, true);
    assert.match(report.manualMigration.join(" "), /schemaVersion migration does not repair/);
    assert.deepEqual(await detectCompatibility(directory), report);
    for (const [path, content] of files) assert.equal(await readFile(join(directory, "contracts", path), "utf8"), content);
  });
});

test("task compatibility discloses unreadable, oversized, omitted and bounded issues", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"));
    await mkdir(join(directory, ".tasks/directory.md"));
    await writeFile(join(directory, ".tasks/invalid-utf8.md"), Buffer.from([0xff, 0xfe]));
    await symlink("missing-target", join(directory, ".tasks/link.md"));
    await writeFile(join(directory, ".tasks/oversized.md"), "x".repeat(TASK_INSPECTION_LIMITS.bytesPerFile + 1));
    await writeFile(join(directory, ".tasks/sections.md"), "# Broken\n" + Array.from({ length: 50 }, (_, index) => `## Unknown ${index}\n`).join(""));
    const result = await inspectTaskContracts(directory, ".tasks");
    assert.equal(result.inspection.coverage.unreadable, 3);
    assert.equal(result.inspection.coverage.notInspected, 1);
    assert.equal(result.inspection.coverage.complete, false);
    const sections = result.inspection.entries.find((entry) => entry.path.endsWith("sections.md"))!;
    assert.equal(sections.issues.length, TASK_INSPECTION_LIMITS.issuesPerFile);
    assert.ok(sections.omittedIssues > 0);
    await rm(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, ".tasks"));
    await Promise.all(Array.from({ length: TASK_INSPECTION_LIMITS.files + 2 }, (_, index) =>
      writeFile(join(directory, ".tasks", `${String(index).padStart(5, "0")}.md`), "# Broken\n")));
    const bounded = (await inspectTaskContracts(directory, ".tasks")).inspection;
    assert.equal(bounded.coverage.inspected, TASK_INSPECTION_LIMITS.files);
    assert.equal(bounded.coverage.notInspected, 2);
    assert.equal(bounded.coverage.complete, false);
    assert.equal(bounded.coverage.enumerationComplete, true);
    await Promise.all(Array.from({ length: TASK_INSPECTION_LIMITS.directoryEntries }, (_, index) =>
      writeFile(join(directory, ".tasks", `${index}.txt`), "")));
    const enumeration = (await inspectTaskContracts(directory, ".tasks")).inspection;
    assert.equal(enumeration.coverage.enumerationComplete, false);
    assert.equal(enumeration.coverage.complete, false);
    assert.match(enumeration.diagnostics.join(" "), /additional paths\/count unknown/);
    await rm(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks"), "not a directory");
    const unavailable = (await inspectTaskContracts(directory, ".tasks")).inspection;
    assert.equal(unavailable.coverage.enumerationComplete, false);
    assert.match(unavailable.diagnostics.join(" "), /directory unavailable/);
  });
});

test("branchPolicy defaults, scoped coordination and unambiguous local roles", () => {
  assert.equal(parseAgenticConfig({}).branchPolicy, undefined);
  assert.equal(parseAgenticConfig({ branchPolicy: { mode: "off" } }).branchPolicy?.integration, "stage");
  const policy = { mode: "warn", stable: "master", integration: "integration/dev", prefixes: { task: "feat" }, coordination: ["contracts"] };
  const config = parseAgenticConfig({ branchPolicy: policy });
  assert.equal(config.branchPolicy?.prefixes.task, "feat");
  assert.deepEqual(parseAgenticConfigJson(serializeAgenticConfig(config)), config);
  for (const invalid of [
    null, {}, { mode: "force" }, { ...policy, override: true }, { ...policy, coordination: ["claim"] },
    { ...policy, prefixes: { feature: "feat" } }, { ...policy, integration: "MASTER" },
    ...["bad name", "HEAD", "refs/heads/stage", "feat/x", "integration", "../bad", "a.lock", "a//b", null].map((stable) => ({ ...policy, stable })),
  ]) assert.throws(() => parseAgenticConfig({ branchPolicy: invalid }), /branchPolicy/);
});
