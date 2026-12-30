import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";

import { initProject } from "../init/index.js";
import { parseTaskMarkdown } from "../tasks/index.js";
import { renderLegacyAgentExportFile, writeAllAgentExports } from "../exporters/index.js";
import { registerAgent } from "../agents/index.js";
import {
  renderTaskMarkdown,
  type ProjectTask,
} from "../tasks/index.js";
import { packagedDistCheckCommand } from "../tasks/package-contract.js";
import { lintRepositoryContracts, renderTaskLintResult } from "./lint.js";

async function withTempDirectory(
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-lint-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
  }
}

const BASE_TASK: ProjectTask = {
  id: "0002",
  title: "Lint fixture",
  state: "todo",
  owner: "none",
  mode: "mvp",
  lane: "testing",
  scope: ["tasks"],
  risk: "low",
  parallel: false,
  dependsOn: [],
  tags: [],
  goal: "Exercise the task linter.",
  contextFiles: ["AGENTS.md"],
  allowedFiles: ["src/example.ts"],
  forbiddenFiles: ["package.json"],
  steps: ["Run deterministic checks."],
  acceptanceCriteria: ["The contract is valid."],
  verificationCommands: ["pnpm test"],
  documentationUpdates: ["docs/progress.md"],
  notes: ["Fixture."],
};

function task(id: string, overrides: Partial<ProjectTask> = {}): ProjectTask {
  return {
    ...BASE_TASK,
    id,
    title: `Lint fixture ${id}`,
    ...overrides,
  };
}

async function writeTask(directory: string, fileName: string, value: ProjectTask): Promise<void> {
  await writeFile(join(directory, ".tasks", fileName), renderTaskMarkdown(value), "utf8");
}

test("contract lint is clean for an initialized repository with current exports", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });

    const result = await lintRepositoryContracts(directory);

    assert.equal(result.hasErrors, false);
    assert.deepEqual(result.findings, []);
    assert.equal(result.sync.missing.length, 0);
    assert.equal(result.sync.stale.length, 0);
  });
});

test("contract lint does not fail a clean checkout without a local agent registry", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    await writeTask(directory, "0020-doing.md", task("0020", {
      state: "doing",
      owner: "opencode-ds-v41",
    }));

    const result = await lintRepositoryContracts(directory);
    const finding = result.findings.find((entry) => entry.code === "owner-unverified");

    assert.equal(result.hasErrors, false);
    assert.ok(finding);
    assert.equal(finding.level, "warning");
  });
});

test("contract lint reports graph path metadata and policy violations", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    await registerAgent(directory, { id: "known-agent", developer: "dev", platform: "opencode", model: "m" });

    await writeTask(directory, "0002-first.md", task("0002", {
      allowedFiles: ["docs/**"],
      forbiddenFiles: ["docs/private/**"],
      dependsOn: ["0002"],
    }));
    await writeTask(directory, "0002-second.md", task("0002", {
      allowedFiles: ["../outside"],
      forbiddenFiles: ["docs/**"],
      tags: ["no-verification"],
    }));
    await writeTask(directory, "0003-cycle.md", task("0003", { dependsOn: ["0004"] }));
    await writeTask(directory, "0004-cycle.md", task("0004", { dependsOn: ["0003"] }));
    await writeTask(directory, "0006-archived-prerequisite.md", task("0006", { dependsOn: ["0005"] }));
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    await writeFile(
      join(directory, ".tasks", "archive", "0005-archived.md"),
      renderTaskMarkdown(task("0005", { state: "done", owner: "archive-agent" })),
      "utf8",
    );
    await writeFile(join(directory, ".tasks", "0007-broken.md"), "# Task 0007 - Broken\n\nState: todo\n", "utf8");
    await writeTask(directory, "0008-owner.md", task("0008", { state: "doing", owner: "ghost-agent" }));
    await writeTask(directory, "0009-siblings.md", task("0009", {
      allowedFiles: ["docs/foo/**"],
      forbiddenFiles: ["docs/foobar/**"],
    }));

    const result = await lintRepositoryContracts(directory);
    const codes = new Set(result.findings.map((finding) => finding.code));

    assert.equal(result.hasErrors, true);
    assert.ok(codes.has("duplicate-task-id"));
    assert.ok(codes.has("self-dependency"));
    assert.ok(codes.has("dependency-cycle"));
    assert.ok(codes.has("task-malformed"));
    assert.ok(codes.has("path-pattern-invalid"));
    assert.ok(codes.has("path-contract-contradiction"));
    assert.ok(codes.has("owner-unregistered"));
    assert.ok(codes.has("policy-blocker"));
    assert.ok(!result.findings.some((finding) => (
      finding.code === "dependency-missing" && finding.taskId === "0006"
    )));
    assert.ok(!result.findings.some((finding) => (
      finding.code === "path-contract-contradiction" && finding.taskId === "0009"
    )));
  });
});

test("contract lint detects export drift without writing files", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    await writeFile(join(directory, "AGENTS.md"), "stale\n", "utf8");

    const result = await lintRepositoryContracts(directory);

    assert.equal(result.hasErrors, true);
    assert.ok(result.findings.some((finding) => finding.code === "generated-file-stale"));
    assert.equal(await readFile(join(directory, "AGENTS.md"), "utf8"), "stale\n");
  });
});

test("contract lint proves glob overlaps instead of using shared prefixes", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    await writeTask(directory, "0010-exact.md", task("0010", {
      allowedFiles: ["src/a.ts"],
      forbiddenFiles: ["src/a.ts"],
    }));
    await writeTask(directory, "0011-covered.md", task("0011", {
      allowedFiles: ["src/**"],
      forbiddenFiles: ["src/a.ts"],
    }));
    await writeTask(directory, "0012-prefix.md", task("0012", {
      allowedFiles: ["docs/foo/**"],
      forbiddenFiles: ["docs/foobar/**"],
    }));
    await writeTask(directory, "0013-suffix.md", task("0013", {
      allowedFiles: ["src/*/a.ts"],
      forbiddenFiles: ["src/*/b.ts"],
    }));
    await writeTask(directory, "0014-wildcard.md", task("0014", {
      allowedFiles: ["src/*/**"],
      forbiddenFiles: ["src/**/a.ts"],
    }));
    await writeTask(directory, "0015-nested-parent.md", task("0015", {
      allowedFiles: ["internal/app/asset/**"],
      forbiddenFiles: ["internal/app/**"],
    }));

    const result = await lintRepositoryContracts(directory);
    const contradictions = result.findings
      .filter((finding) => finding.code === "path-contract-contradiction")
      .map((finding) => finding.taskId);
    assert.deepEqual(contradictions, ["0010", "0011", "0014", "0015"]);
    const nestedFinding = result.findings.find((finding) => finding.code === "path-contract-contradiction" && finding.taskId === "0015");
    assert.ok(nestedFinding);
    assert.match(nestedFinding.message, /positive allowedFiles already bounds edits/);
    assert.match(nestedFinding.message, /remove or narrow the broad forbidden parent/);
    assert.equal(contradictions.includes("0012"), false);
    assert.equal(contradictions.includes("0013"), false);
  });
});

test("contract lint reports original interior and repeated dot patterns in both scope fields", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });

    const invalidPatterns = [
      { id: "0020", kind: "allowed", pattern: "src/./file.ts" },
      { id: "0021", kind: "allowed", pattern: "././src/file.ts" },
      { id: "0022", kind: "forbidden", pattern: "src/./file.ts" },
      { id: "0023", kind: "forbidden", pattern: "././src/file.ts" },
    ] as const;
    for (const entry of invalidPatterns) {
      await writeTask(directory, `${entry.id}-invalid-dot-pattern.md`, task(entry.id, {
        allowedFiles: entry.kind === "allowed" ? [entry.pattern] : ["docs/**"],
        forbiddenFiles: entry.kind === "forbidden" ? [entry.pattern] : [],
      }));
    }
    const commandSentinel = join(directory, "verification-command-ran");
    await writeTask(directory, "0024-single-prefix.md", task("0024", {
      allowedFiles: ["./src/file.ts"],
      forbiddenFiles: [],
      verificationCommands: [`touch ${commandSentinel}`],
    }));
    await writeTask(directory, "0025-canonical.md", task("0025", {
      allowedFiles: ["src/file.ts"],
      forbiddenFiles: [],
    }));

    const result = await lintRepositoryContracts(directory);
    const pathFindings = result.findings.filter((finding) => finding.code === "path-pattern-invalid");

    assert.equal(pathFindings.length, invalidPatterns.length);
    for (const entry of invalidPatterns) {
      const finding = pathFindings.find((candidate) => candidate.taskId === entry.id);
      assert.ok(finding, `missing invalid-pattern finding for task ${entry.id}`);
      assert.equal(finding.level, "error");
      assert.match(finding.message, new RegExp(`${entry.kind} pattern`));
      assert.ok(finding.message.includes(JSON.stringify(entry.pattern)));
      assert.match(finding.message, /canonical repository-relative pattern/);
    }
    assert.ok(!pathFindings.some((finding) => finding.taskId === "0024" || finding.taskId === "0025"));
    await assert.rejects(() => readFile(commandSentinel, "utf8"), { code: "ENOENT" });
  });
});

test("contract lint rejects active packaged-source scope contradictions but leaves docs-only tasks clear", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist"],
      packageManager: "pnpm@10.28.1",
      scripts: { build: "tsc -p tsconfig.build.json" },
    }), "utf8");
    await registerAgent(directory, { id: "known-agent", developer: "dev", platform: "opencode", model: "m" });

    await writeTask(directory, "0020-source-contradiction.md", task("0020", {
      state: "doing",
      owner: "known-agent",
      allowedFiles: ["src/core/init/index.ts"],
      forbiddenFiles: ["dist/**"],
    }));
    await writeTask(directory, "0021-docs-only.md", task("0021", {
      state: "doing",
      owner: "known-agent",
      allowedFiles: ["docs/guide.md"],
      forbiddenFiles: [],
    }));
    await writeTask(directory, "0022-missing-build-script.md", task("0022", {
      state: "doing",
      owner: "known-agent",
      allowedFiles: ["src/core/init/index.ts", "dist/**"],
      forbiddenFiles: [],
      verification: [{
        id: "build-current",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: packagedDistCheckCommand("pnpm build"),
      }],
    }));

    const result = await lintRepositoryContracts(directory);
    const sourceFinding = result.findings.find((finding) => (
      finding.code === "packaged-dist-contract" && finding.taskId === "0020"
    ));
    assert.equal(result.hasErrors, true);
    assert.ok(sourceFinding);
    assert.equal(sourceFinding.level, "error");
    assert.match(sourceFinding.message, /Allow dist\/\*\*/);

    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist"],
      packageManager: "pnpm@10.28.1",
    }), "utf8");
    const missingBuildResult = await lintRepositoryContracts(directory);
    const missingBuildFinding = missingBuildResult.findings.find((finding) => (
      finding.code === "packaged-dist-contract" && finding.taskId === "0022"
    ));
    assert.ok(missingBuildFinding);
    assert.match(missingBuildFinding.message, /no usable scripts\.build/);
    assert.ok(!result.findings.some((finding) => (
      finding.code === "packaged-dist-contract" && finding.taskId === "0021"
    )));
  });
});

test("contract lint exposes advisory context-hygiene estimates and keeps repeats non-fatal", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    let expectedInstructions = 0;
    for (const file of ["AGENTS.md", "CLAUDE.md", "GEMINI.md"]) {
      expectedInstructions += Math.max(
        1,
        Math.ceil(Buffer.byteLength(await readFile(join(directory, file), "utf8"), "utf8") / 4),
      );
    }

    const clean = await lintRepositoryContracts(directory);
    const instructionEstimate = clean.contextHygiene.estimates.find(
      (estimate) => estimate.category === "canonical-instructions",
    );
    assert.ok(instructionEstimate);
    assert.equal(instructionEstimate.units, expectedInstructions);
    assert.ok(instructionEstimate.files.includes("AGENTS.md"));
    assert.ok(clean.contextHygiene.initialLoadUnits > 0);
    assert.ok(clean.contextHygiene.uniqueFiles > 0);
    assert.equal(clean.hasErrors, false);
    assert.match(renderTaskLintResult(clean, true), /"contextHygiene"/);
    assert.match(renderTaskLintResult(clean), /Context estimate \(advisory\)/);

    await writeTask(directory, "0021-a.md", task("0021", { contextFiles: ["AGENTS.md", "./AGENTS.md", "docs/planned-output.md"] }));
    await writeTask(directory, "0022-b.md", task("0022", { contextFiles: ["AGENTS.md"] }));

    const second = await lintRepositoryContracts(directory);
    assert.equal(second.hasErrors, false);
    assert.ok(second.findings.some(
      (finding) => finding.code === "context-reference-repeated" && finding.level === "info",
    ));
    assert.ok(second.findings.some(
      (finding) => finding.code === "context-reference-missing"
        && finding.path === "docs/planned-output.md"
        && finding.level === "info",
    ));
    assert.ok(second.contextHygiene.missing.includes("docs/planned-output.md"));
  });
});

test("contract lint flags exact repeated command lines as advisory info", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    await writeFile(join(directory, "AGENTS.md"), [
      "# AGENTS",
      "",
      "- `pnpm test`",
      "- `pnpm test`",
      "",
    ].join("\n"), "utf8");

    const result = await lintRepositoryContracts(directory);
    assert.ok(result.findings.some(
      (finding) => finding.code === "context-duplicate-command" && finding.level === "info",
    ));
    // Generated-file drift remains a hard error; the hygiene finding is not one.
    assert.equal(result.hasErrors, true);
    assert.ok(result.findings.some((finding) => finding.code === "generated-file-stale" && finding.level === "error"));
  });
});

test("contract lint reports a high-risk task without a declared evidence category", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    await writeTask(directory, "0002-high-risk.md", task("0002", {
      risk: "high",
      verificationCommands: [],
      verification: [{
        id: "check",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: "pnpm test",
      }],
    }));

    const result = await lintRepositoryContracts(directory);
    const finding = result.findings.find((entry) => (
      entry.taskId === "0002" && entry.code === "policy-blocker" && /evidence category/i.test(entry.message)
    ));
    assert.ok(finding, result.findings.map((entry) => `${entry.code}:${entry.message}`).join("; "));
    assert.equal(finding.level, "warning");
  });
});

test("contract lint flags generated legacy policy copies as advisory info without failing", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    await mkdir(join(directory, ".codex"), { recursive: true });
    await writeFile(
      join(directory, ".codex", "instructions.md"),
      await renderLegacyAgentExportFile("codex"),
      "utf8",
    );

    const result = await lintRepositoryContracts(directory);
    assert.ok(result.findings.some(
      (finding) => finding.code === "context-legacy-duplicate"
        && finding.path === ".codex/instructions.md"
        && finding.level === "info",
    ));
    assert.equal(result.hasErrors, false);
  });
});

test("lint reports ignored terminal destinations and tracked archives without modifying the index", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    const git = (...args: string[]) => execFileSync("git", args, { cwd: directory });
    git("init", "--quiet");
    await writeTask(directory, "0002-done.md", task("0002", { state: "done", owner: "fixture" }));
    await mkdir(join(directory, ".tasks/archive"));
    await writeTask(directory, "archive/0003-archived.md", task("0003", { state: "done", owner: "fixture" }));
    git("add", "--", ".tasks");
    await writeFile(join(directory, ".gitignore"), ".tasks/archive/\n");
    const index = await readFile(join(directory, ".git/index"));
    const result = await lintRepositoryContracts(directory);
    const ignored = result.findings.filter((finding) => finding.code === "archive-destination-ignored");
    assert.deepEqual(ignored.map((finding) => finding.taskId).sort(), ["0002", "0003"]);
    assert.ok(ignored.every((finding) => finding.message.includes(".gitignore") && finding.level === "warning"));
    assert.deepEqual(await readFile(join(directory, ".git/index")), index);
    assert.ok(await readFile(join(directory, ".tasks/0002-done.md")));
  });
});

test("lint distinguishes unavailable Git inspection from filesystem-only operation", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeTask(directory, "0002-done.md", task("0002", { state: "done", owner: "fixture" }));
    const noGit = await lintRepositoryContracts(directory);
    assert.ok(!noGit.findings.some((finding) => finding.area === "archive"));
    await writeFile(join(directory, ".git"), "gitdir: /nonexistent-apk-lint-fixture\n");
    const broken = await lintRepositoryContracts(directory);
    assert.ok(broken.findings.some((finding) => finding.code === "archive-git-inspection-failed"));
  });
});


test("contract lint shares bounded compatibility issues and manual migration guidance", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await mkdir(join(directory, ".tasks/archive"), { recursive: true });
    const valid = renderTaskMarkdown(task("0090"));
    await writeFile(join(directory, ".tasks/0090-invalid.md"), valid.replace("State: todo", "State: in_progress").replace("Mode: mvp", "Mode: validation"));
    await writeFile(join(directory, ".tasks/archive/0091-invalid.md"), valid.replace("Task 0090", "Task 0091").replace("Mode: mvp", "Mode: bugfix"));
    await mkdir(join(directory, ".tasks/unreadable.md"));
    const result = await lintRepositoryContracts(directory);
    assert.equal(result.taskInspection.coverage.incompatible, 2);
    assert.equal(result.taskInspection.coverage.unreadable, 1);
    assert.equal(result.taskInspection.coverage.complete, false);
    assert.equal(result.findings.filter((finding) => finding.code === "task-malformed").length, 2);
    assert.ok(result.findings.some((finding) => finding.code === "task-unreadable"));
    assert.ok(result.findings.some((finding) => finding.code === "task-manual-migration"));
    assert.match(renderTaskLintResult(result), /coverage=incomplete/);
    assert.match(renderTaskLintResult(result), /schemaVersion migration does not repair/);
    assert.equal(result.hasErrors, true);
  });
});

test("contract lint honors declared external read-only evidence references", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    const external = "/tmp/external-benchmark-runs/local-qa-2026/run.json";

    await writeTask(directory, "0030-undeclared.md", task("0030", { contextFiles: ["AGENTS.md", external] }));
    const undeclared = await lintRepositoryContracts(directory);
    assert.ok(undeclared.findings.some(
      (finding) => finding.code === "context-reference-missing" && finding.path === external,
    ));

    await writeTask(directory, "0030-undeclared.md", task("0030", {
      contextFiles: ["AGENTS.md", external],
      externalEvidence: [external],
    }));
    const declared = await lintRepositoryContracts(directory);
    assert.ok(!declared.findings.some(
      (finding) => finding.code === "context-reference-missing" && finding.path === external,
    ));
    assert.ok(!declared.contextHygiene.missing.includes(external));
    assert.equal(declared.hasErrors, false);
  });
});

test("external evidence declarations reject multiline entries with an actionable error", async () => {
  const valid = renderTaskMarkdown(task("0031", {
    contextFiles: ["AGENTS.md"],
    externalEvidence: ["/tmp/external-benchmark-runs/local-qa/run.json"],
  }));
  assert.match(valid, /## External evidence/);

  const malformed = valid.replace(
    "- /tmp/external-benchmark-runs/local-qa/run.json",
    "- /tmp/external-benchmark-runs/local-qa/run.json\n  continued line",
  );
  assert.throws(
    () => parseTaskMarkdown(malformed),
    /External evidence|continuation|single-line/i,
  );
});


test("0613-0473 lint reports operational acceptance advisory only for ambiguous production contracts", async () => {
  await withTempDirectory(async (directory) => {
    await initProject(directory);
    await writeAllAgentExports(directory, undefined, { force: true });
    const local = (id: string) => ({ id, type: "automated" as const, required: true, environment: "local" as const, profile: "deterministic" as const, command: "true" });
    await writeTask(directory, "0010-production-live.md", task("0010", {
      mode: "production",
      verification: [local("lint"), local("test"), local("build")],
      verificationCommands: [],
      acceptanceCriteria: ["Live acceptance: the deployed service reports healthy after rollout."],
    }));
    await writeTask(directory, "0011-offline.md", task("0011", {
      mode: "production",
      verification: [local("lint"), local("test"), local("build")],
      verificationCommands: [],
      acceptanceCriteria: ["Offline cache fix works; no deployment or live acceptance is required."],
    }));
    await writeTask(directory, "0012-deployment-live.md", task("0012", {
      mode: "production",
      type: "deployment",
      tags: ["deployment"],
      risk: "low",
      verification: [
        local("deployment-tests"),
        { id: "deployment-smoke", type: "manual", required: true, environment: "live", profile: "trusted", instruction: "Observe the deployed service.", evidence: "deployment URL/status" },
      ],
      verificationCommands: [],
      acceptanceCriteria: ["The deployed service is healthy after rollout."],
    }));
    await writeTask(directory, "0013-ci-optional-live.md", task("0013", {
      mode: "production",
      verification: [
        local("lint"),
        { id: "ci-check", type: "automated", required: true, environment: "ci", profile: "report", command: "true" },
        { id: "live-optional", type: "manual", required: false, environment: "live", profile: "trusted", instruction: "Optional live smoke.", evidence: "live URL" },
      ],
      verificationCommands: [],
      acceptanceCriteria: ["Operational acceptance requires the deployed service to be ready."],
    }));
    const paths = ["0010-production-live.md", "0011-offline.md", "0012-deployment-live.md", "0013-ci-optional-live.md"]
      .map((file) => join(directory, ".tasks", file));
    const before = await Promise.all(paths.map((path) => readFile(path, "utf8")));
    const result = await lintRepositoryContracts(directory);
    assert.equal(result.hasErrors, false, result.findings.map((finding) => finding.message).join("; "));
    const advisory = result.findings.filter((finding) => finding.code === "operational-acceptance-advisory");
    assert.deepEqual(advisory.map((finding) => finding.taskId).sort(), ["0010", "0013"]);
    assert.ok(advisory.every((finding) => finding.level === "warning" && finding.area === "evidence"));
    assert.ok(advisory.some((finding) => /unclaimed todo task add a required live check/i.test(finding.message)));
    assert.ok(advisory.some((finding) => /task amendment preview and task epoch/i.test(finding.message)));
    assert.ok(advisory.some((finding) => /optional live check does not create a required live requirement/i.test(finding.message)));
    assert.ok(!advisory.some((finding) => finding.taskId === "0012"));
    assert.ok(!result.findings.some((finding) => finding.taskId === "0011" && finding.level === "error"));
    assert.deepEqual(await Promise.all(paths.map((path) => readFile(path, "utf8"))), before);
  });
});
