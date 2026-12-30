import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";
import { promisify } from "node:util";

import { detectCompatibility } from "../config/compatibility.js";
import { listAgentExporters } from "../exporters/index.js";
import {
  renderContextSuggestion,
  suggestContext,
} from "../context-suggestions/index.js";
import { APK_OPERATIONAL_IGNORE_ENTRIES, inspectTrackedApkOperationalArtifacts } from "../init/index.js";
import { scanRepository } from "../scanners/index.js";
import { adoptRepository, planAdoption } from "./adopt.js";
import { syncAgentExports } from "../sync/index.js";
import type { ProjectTask } from "../tasks/index.js";

const execFileAsync = promisify(execFile);

async function withTempRepository(
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-adopt-"));

  try {
    await run(directory);
  } finally {
    await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
  }
}

async function createExistingRepository(directory: string): Promise<void> {
  await mkdir(join(directory, "src"), { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        dependencies: {
          react: "^19.0.0",
        },
        devDependencies: {
          typescript: "^6.0.0",
          vite: "^7.0.0",
        },
      },
      null,
      2,
    ),
    "utf8",
  );
  await writeFile(join(directory, "tsconfig.json"), "{}\n", "utf8");
  await writeFile(join(directory, "src/index.ts"), "console.log('app');\n", "utf8");
}

test("adoptRepository scans repository shape and creates kit files", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);

    const result = await adoptRepository(directory);

    assert.deepEqual(result.scan.detectedStack, [
      "Node.js",
      "React",
      "TypeScript",
      "Vite",
    ]);
    assert.ok(result.created.includes("docs/project-map.md"));
    assert.ok(result.created.includes("docs/adoption-report.md"));
    assert.ok(result.created.includes("docs/project.md"));
    assert.ok(result.created.includes("docs/scope.md"));
    assert.ok(result.created.includes("docs/architecture.md"));
    assert.ok(result.created.includes(".agentic/config.json"));
    assert.ok(result.created.includes(".tasks/0001-document-adopted-repository.md"));
    assert.ok(result.created.includes("AGENTS.md"));
    const taskGuide = await readFile(join(directory, "docs/task-system.md"), "utf8");
    const instructions = await readFile(join(directory, "AGENTS.md"), "utf8");
    for (const content of [instructions, taskGuide]) {
      assert.match(content, /workspaces plan --task/);
      assert.match(content, /Never claim a prepared task again/);
      assert.match(content, /docs\/handoff\/<topic>\.md/);
    }
    assert.match(taskGuide, /"branchPolicy": \{"mode":"warn"/);
    assert.equal(JSON.parse(await readFile(join(directory, ".agentic/config.json"), "utf8")).branchPolicy, undefined);
    assert.match(await readFile(join(directory, ".gitignore"), "utf8"), /^\.agentic\/verification-runs\.jsonl$/m);
    assert.match(taskGuide, /non-overlapping final verification set/);
    assert.match(taskGuide, /Documentation-only tasks/);
    assert.match(taskGuide, /stale, failed, missing, or insufficient/);
    assert.equal(
      await readFile(join(directory, "src/index.ts"), "utf8"),
      "console.log('app');\n",
    );
    assert.match(
      await readFile(join(directory, "docs/project-map.md"), "utf8"),
      /## Detected Stack\n\n- Node\.js\n- React\n- TypeScript\n- Vite/,
    );
    assert.match(
      await readFile(join(directory, "docs/project.md"), "utf8"),
      /Adopted repository:/,
    );
    assert.match(
      await readFile(join(directory, "docs/adoption-report.md"), "utf8"),
      new RegExp(`## Pre-adoption Gaps\\n\\n- Missing kit docs: 8\\n- Missing agent exports: ${listAgentExporters().length}`),
    );
    const taskSystem = await readFile(join(directory, "docs/task-system.md"), "utf8");
    assert.match(
      taskSystem,
      /pnpm exec apk agent register --id codex-a --platform codex --model gpt-5\.5/,
    );
    assert.doesNotMatch(taskSystem, /^apk agent register/m);
  });
});

test("adoption previews and applies the canonical scratch directory", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);

    const preview = await planAdoption(directory);
    assert.ok(preview.changes.some((change) => (
      change.action === "create" && change.kind === "directory" && change.path === "tmp/apk/"
    )));
    await assert.rejects(() => stat(join(directory, "tmp", "apk")));

    await adoptRepository(directory);
    assert.ok((await stat(join(directory, "tmp", "apk"))).isDirectory());
    const repeated = await planAdoption(directory);
    assert.equal(repeated.changes.some((change) => change.path === "tmp/apk/"), false);
  });
});

test("adoption preserves existing scratch files and never deletes them", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await mkdir(join(directory, "tmp", "apk"), { recursive: true });
    await writeFile(join(directory, "tmp", "apk", "user-note.md"), "keep me\n", "utf8");

    const preview = await planAdoption(directory);
    assert.equal(preview.changes.some((change) => change.path === "tmp/apk/"), false);
    await adoptRepository(directory);

    assert.equal(await readFile(join(directory, "tmp", "apk", "user-note.md"), "utf8"), "keep me\n");
  });
});

test("adoption refuses a symlinked scratch path without writing outside the repository", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    const outside = await mkdtemp(join(tmpdir(), "apk-adopt-scratch-outside-"));
    try {
      await mkdir(join(directory, "tmp"), { recursive: true });
      await symlink(outside, join(directory, "tmp", "apk"));

      const preview = await planAdoption(directory);
      assert.equal(preview.changes.some((change) => change.path === "tmp/apk/"), false);
      assert.ok(preview.diagnostics.some((diagnostic) => diagnostic.includes("symbolic link")));

      await adoptRepository(directory);
      await assert.rejects(() => stat(join(outside, "apk")));
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test("adoptRepository writes agent exports current for the canonical drift check", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);

    await adoptRepository(directory);

    const sync = await syncAgentExports(directory);
    assert.deepEqual(sync.stale, []);
    assert.deepEqual(sync.missing, []);
    assert.equal(sync.hasDrift, false);
  });
});

test("adoptRepository selects the next free task id when tasks already exist", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(
      join(directory, ".tasks/0001-existing.md"),
      "# Task 0001 - Existing\n\nStatus: todo\nOwner: none\nMode: maintenance\nRisk: low\nDepends on: none\n\n## Goal\n\nExisting task.\n",
      "utf8",
    );
    await writeFile(
      join(directory, ".tasks/0007-other.md"),
      "# Task 0007 - Other\n\nStatus: todo\nOwner: none\nMode: maintenance\nRisk: low\nDepends on: none\n\n## Goal\n\nOther task.\n",
      "utf8",
    );

    const result = await adoptRepository(directory);

    assert.ok(result.created.includes(".tasks/0008-document-adopted-repository.md"));
    assert.ok(!result.created.includes(".tasks/0001-document-adopted-repository.md"));
  });
});

test("adoptRepository avoids task ids used by archived tasks", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    await writeFile(
      join(directory, ".tasks", "archive", "0196-document-adopted-repository.md"),
      "# Task 0196 - Document Adopted Repository\n",
      "utf8",
    );

    const result = await adoptRepository(directory);

    assert.ok(result.created.includes(".tasks/0197-document-adopted-repository.md"));
    assert.ok(!result.created.includes(".tasks/0196-document-adopted-repository.md"));
  });
});

test("adoptRepository skips existing files instead of overwriting them", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await writeFile(join(directory, "AGENTS.md"), "custom instructions\n", "utf8");

    const result = await adoptRepository(directory);

    assert.ok(result.skipped.includes("AGENTS.md"));
    assert.equal(
      await readFile(join(directory, "AGENTS.md"), "utf8"),
      "custom instructions\n",
    );
    assert.ok(result.created.includes("docs/adoption-report.md"));
  });
});

test("adoptRepository defaults to normal style and preserves an existing caveman preference", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);

    await adoptRepository(directory);

    const config = JSON.parse(await readFile(join(directory, ".agentic/config.json"), "utf8"));
    assert.equal(config.agentStyle, "normal");
    const agents = await readFile(join(directory, "AGENTS.md"), "utf8");
    assert.match(agents, /Communicate in concise, readable sentences/);
    assert.doesNotMatch(agents, /persisted repository preference \(agentStyle: caveman\)/);
  });

  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), `${JSON.stringify({
      schemaVersion: 2,
      projectName: "legacy-caveman",
      defaultMode: "mvp",
      documentationProfile: "minimal",
      agentStyle: "caveman",
      taskDirectory: ".tasks",
      docsDirectory: "docs",
    }, null, 2)}\n`, "utf8");

    const result = await adoptRepository(directory);

    assert.ok(result.skipped.includes(".agentic/config.json"));
    const config = JSON.parse(await readFile(join(directory, ".agentic/config.json"), "utf8"));
    assert.equal(config.agentStyle, "caveman");
  });
});

test("adoption preview and explicit migration preserve legacy projects and are idempotent", async () => {
  await withTempRepository(async (directory) => {
    await cp(
      join(process.cwd(), "src/core/tasks/fixtures/v0.3.1"),
      directory,
      { recursive: true },
    );
    const configPath = join(directory, ".agentic/config.json");
    const taskPath = join(directory, ".tasks/0001-legacy-task.md");
    const agentsPath = join(directory, "AGENTS.md");
    const beforeConfig = await readFile(configPath, "utf8");
    const beforeTask = await readFile(taskPath, "utf8");
    const beforeAgents = await readFile(agentsPath, "utf8");

    const preview = await planAdoption(directory, { includeMigration: true });
    assert.equal(preview.compatibility.overall, "legacy");
    assert.equal(preview.compatibility.config.state, "legacy");
    assert.equal(preview.compatibility.tasks.contract, "legacy");
    assert.ok(preview.changes.some((change) => (
      change.action === "update" && change.path === ".agentic/config.json"
    )));
    assert.equal(await readFile(configPath, "utf8"), beforeConfig);
    assert.equal(await readFile(taskPath, "utf8"), beforeTask);
    assert.equal(await readFile(agentsPath, "utf8"), beforeAgents);

    const applied = await adoptRepository(directory, { applyMigration: true });
    assert.deepEqual(applied.updated, [".agentic/config.json"]);
    const migratedConfig = JSON.parse(await readFile(configPath, "utf8")) as Record<string, unknown>;
    assert.equal(migratedConfig.schemaVersion, 2);
    assert.equal(migratedConfig.customSetting, "preserve-me");
    assert.equal(await readFile(taskPath, "utf8"), beforeTask);
    assert.equal(await readFile(agentsPath, "utf8"), beforeAgents);

    const repeated = await adoptRepository(directory, { applyMigration: true });
    assert.deepEqual(repeated.updated, []);
    assert.deepEqual(repeated.created, []);
    assert.equal((await planAdoption(directory, { includeMigration: true })).changes.length, 0);
  });
});

test("adoption refuses to migrate an unsupported future config schema", async () => {
  await withTempRepository(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic/config.json"),
      JSON.stringify({ schemaVersion: 99, projectName: "Future" }, null, 2),
      "utf8",
    );

    await assert.rejects(
      () => planAdoption(directory, { includeMigration: true }),
      /Unsupported .*schemaVersion: 99/,
    );
    assert.equal(
      await readFile(join(directory, ".agentic/config.json"), "utf8"),
      JSON.stringify({ schemaVersion: 99, projectName: "Future" }, null, 2),
    );
  });
});

test("suggestContext ranks dependencies and related tests with reasons", async () => {
  await withTempRepository(async (directory) => {
    await mkdir(join(directory, "src"), { recursive: true });
    await mkdir(join(directory, "docs"), { recursive: true });
    await writeFile(join(directory, "src/feature.ts"), "import { dependency } from './dependency';\nexport const feature = dependency;\n", "utf8");
    await writeFile(join(directory, "src/dependency.ts"), "export const dependency = true;\n", "utf8");
    await writeFile(join(directory, "src/feature.test.ts"), "import { feature } from './feature';\ntest('feature', () => feature);\n", "utf8");
    await writeFile(join(directory, "src/forbidden.ts"), "export const secret = true;\n", "utf8");
    await writeFile(join(directory, "docs/unrelated.md"), "Unrelated notes.\n", "utf8");

    const task: ProjectTask = {
      id: "0090",
      title: "Feature change",
      state: "todo",
      owner: "none",
      mode: "product",
      lane: "implementation",
      scope: ["feature"],
      risk: "low",
      parallel: false,
      dependsOn: [],
      tags: ["feature"],
      goal: "Change feature behavior.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/**"],
      forbiddenFiles: ["src/forbidden.ts"],
      steps: ["Change feature."],
      acceptanceCriteria: ["Feature works."],
      verificationCommands: ["pnpm test"],
      documentationUpdates: [],
      notes: [],
    };
    const availableFiles = [
      "AGENTS.md",
      "src/feature.ts",
      "src/dependency.ts",
      "src/feature.test.ts",
      "src/forbidden.ts",
      "docs/unrelated.md",
    ];
    const options = {
      task,
      availableFiles,
      changedFiles: ["src/feature.ts"],
      limit: 6,
    };
    const result = await suggestContext(directory, "feature", options);
    const repeated = await suggestContext(directory, "feature", options);

    assert.deepEqual(result, repeated);
    assert.ok(result.suggestions.some((entry) => entry.path === "src/feature.ts"));
    assert.equal(result.suggestions.some((entry) => entry.path === "docs/unrelated.md"), false);
    assert.ok(result.suggestions.some((entry) => entry.path === "src/dependency.ts" && entry.reason.includes("changed file dependency")));
    assert.ok(result.suggestions.some((entry) => entry.path === "src/feature.test.ts" && entry.reason.includes("related test")));
    assert.ok(result.suggestions.every((entry) => entry.reason.length > 0));
    assert.equal(result.allowedFiles.includes("src/forbidden.ts"), false);
    assert.equal(result.suggestions.find((entry) => entry.path === "src/forbidden.ts")?.role, "context");
    assert.match(renderContextSuggestion(result), /src\/dependency\.ts .*changed file dependency/);
  });
});

test("adoptRepository adds the canonical APK ignore block additively and idempotently", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    const custom = "# user rules\nnode_modules/\n";
    await writeFile(join(directory, ".gitignore"), custom, "utf8");

    const result = await adoptRepository(directory);
    assert.ok(result.created.includes(".gitignore") || result.updated.includes(".gitignore"));

    const gitignore = await readFile(join(directory, ".gitignore"), "utf8");
    assert.ok(gitignore.startsWith(custom));
    for (const entry of APK_OPERATIONAL_IGNORE_ENTRIES) {
      assert.ok(gitignore.split("\n").includes(entry), `missing ${entry}`);
    }
    assert.equal(gitignore.includes(".apk-worktrees/"), false);

    const repeated = await adoptRepository(directory);
    assert.equal(repeated.created.includes(".gitignore"), false);
    assert.equal(repeated.updated.includes(".gitignore"), false);
    assert.equal(await readFile(join(directory, ".gitignore"), "utf8"), gitignore);
  });
});

test("adoptRepository surfaces tracked APK operational state without deleting or untracking it", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".agentic", "runs"), { recursive: true });
    await writeFile(join(directory, ".agentic", "runs", "foo.jsonl"), "{}\n", "utf8");
    await git("add", ".agentic/runs/foo.jsonl");
    await git("commit", "--quiet", "-m", "track runtime state");

    const result = await adoptRepository(directory);
    assert.ok(result.diagnostics.some((diagnostic) => diagnostic.includes(".agentic/runs/foo.jsonl")));

    const { stdout } = await execFileAsync("git", ["ls-files", ".agentic/runs/foo.jsonl"], { cwd: directory });
    assert.equal(stdout.trim(), ".agentic/runs/foo.jsonl");
    assert.equal(await readFile(join(directory, ".agentic", "runs", "foo.jsonl"), "utf8"), "{}\n");
  });
});

const PYTHON_MARKERS = [
  "pyproject.toml",
  "requirements.txt",
  "requirements-dev.lock",
  "uv.lock",
  "setup.py",
  "setup.cfg",
] as const;

test("repository scanning detects Python from each canonical marker", async () => {
  for (const marker of PYTHON_MARKERS) {
    await withTempRepository(async (directory) => {
      await writeFile(join(directory, marker), "marker\n", "utf8");
      const scan = await scanRepository(directory);
      assert.ok(scan.detectedStack.includes("Python"), `${marker} -> ${scan.detectedStack.join(",")}`);
    });
  }
});

test("repository scanning detects Python and Go alongside Node and pnpm", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
    await writeFile(join(directory, "pyproject.toml"), "[project]\n", "utf8");
    await writeFile(join(directory, "go.mod"), "module example\n", "utf8");

    const scan = await scanRepository(directory);
    assert.deepEqual(scan.detectedStack, [
      "Go",
      "Node.js",
      "Python",
      "React",
      "TypeScript",
      "Vite",
      "pnpm",
    ]);
  });
});

test("repository scanning detects go.mod but never infers Go from .go files", async () => {
  await withTempRepository(async (directory) => {
    await mkdir(join(directory, "cmd"), { recursive: true });
    await writeFile(join(directory, "cmd/main.go"), "package main\n", "utf8");
    assert.deepEqual((await scanRepository(directory)).detectedStack, []);
  });

  await withTempRepository(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example\n", "utf8");
    assert.deepEqual((await scanRepository(directory)).detectedStack, ["Go"]);
  });
});

test("repository scanning keeps ordinary Node and minimal repositories unchanged", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
    assert.deepEqual((await scanRepository(directory)).detectedStack, [
      "Node.js",
      "React",
      "TypeScript",
      "Vite",
      "pnpm",
    ]);
  });

  await withTempRepository(async (directory) => {
    assert.deepEqual((await scanRepository(directory)).detectedStack, []);
  });
});

test("translator-like and ResLedger-like adoption output carries the corrected stack", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
    await writeFile(join(directory, "pyproject.toml"), "[project]\n", "utf8");
    await writeFile(join(directory, "requirements-dev.lock"), "flask==1\n", "utf8");

    const result = await adoptRepository(directory);
    assert.ok(result.scan.detectedStack.includes("Python"));
    assert.ok(result.scan.detectedStack.includes("Node.js"));
    assert.ok(result.scan.detectedStack.includes("pnpm"));
    assert.match(await readFile(join(directory, "docs/project-map.md"), "utf8"), /- Python/);
    assert.match(await readFile(join(directory, "docs/adoption-report.md"), "utf8"), /Stack: .*Python/);
  });

  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
    await writeFile(join(directory, "go.mod"), "module example\n", "utf8");

    const result = await adoptRepository(directory);
    assert.deepEqual(
      result.scan.detectedStack.filter((stack) => ["Go", "Node.js", "pnpm"].includes(stack)),
      ["Go", "Node.js", "pnpm"],
    );
    assert.match(await readFile(join(directory, "docs/project-map.md"), "utf8"), /- Go/);
  });
});

test("repository scanning separates APK tooling from Python and Go application runtimes", async () => {
  await withTempRepository(async (directory) => {
    await writeFile(join(directory, "pyproject.toml"), "[project]\nname='translator-agent'\n", "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      private: true,
      devDependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.4.7" },
    }), "utf8");
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");

    const scan = await scanRepository(directory);
    assert.deepEqual(scan.runtime.applicationRuntimes, ["Python"]);
    assert.deepEqual(scan.runtime.toolingStack, ["APK", "Node.js", "pnpm"]);
    assert.deepEqual(scan.runtime.ambiguousRuntimes, []);
    assert.ok(scan.runtime.components.some((component) => (
      component.path === "." && component.runtime === "Python" && component.role === "application"
    )));
    assert.ok(scan.runtime.components.some((component) => (
      component.path === "." && component.runtime === "Node.js" && component.role === "tooling"
    )));
  });

  await withTempRepository(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/resledger\n\ngo 1.22\n", "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      private: true,
      scripts: { test: "go test ./...", build: "go build ./...", dev: "go run ./cmd/app" },
      devDependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.4.7" },
    }), "utf8");
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");

    const scan = await scanRepository(directory);
    assert.deepEqual(scan.runtime.applicationRuntimes, ["Go"]);
    assert.deepEqual(scan.runtime.toolingStack, ["APK", "Node.js", "pnpm"]);
    assert.ok(!scan.runtime.applicationRuntimes.includes("Node.js"));
  });
});

test("repository scanning keeps a genuine nested Node component in a mixed application", async () => {
  await withTempRepository(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/resledger\n\ngo 1.22\n", "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      private: true,
      devDependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.4.7" },
    }), "utf8");
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
    await mkdir(join(directory, "frontend"), { recursive: true });
    await writeFile(join(directory, "frontend", "package.json"), JSON.stringify({
      private: true,
      dependencies: { react: "^19.0.0" },
      devDependencies: { vite: "^7.0.0" },
    }), "utf8");

    const result = await adoptRepository(directory);
    assert.deepEqual(result.scan.runtime.applicationRuntimes, ["Go", "Node.js"]);
    assert.deepEqual(result.scan.runtime.toolingStack, ["APK", "Node.js", "pnpm"]);
    assert.ok(result.scan.runtime.components.some((component) => (
      component.path === "frontend" && component.runtime === "Node.js" && component.role === "application"
    )));
    const projectMap = await readFile(join(directory, "docs/project-map.md"), "utf8");
    assert.match(projectMap, /## Application Runtime\n\n- Go\n- Node\.js/);
    assert.match(projectMap, /## Repository Tooling\n\n- APK\n- Node\.js\n- pnpm/);
    assert.match(projectMap, /frontend: Node\.js \(application/);
  });
});

test("runtime manifest override resolves an otherwise ambiguous package conservatively", async () => {
  await withTempRepository(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
      runtimeManifestRole: "tooling",
    }), "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      private: true,
      devDependencies: { typescript: "^6.0.0" },
    }), "utf8");

    const scan = await scanRepository(directory);
    assert.deepEqual(scan.runtime.applicationRuntimes, []);
    assert.deepEqual(scan.runtime.toolingStack, ["Node.js", "TypeScript"]);
    assert.deepEqual(scan.runtime.ambiguousRuntimes, []);
  });
});

test("a Node CLI with APK tooling remains an application runtime", async () => {
  await withTempRepository(async (directory) => {
    await writeFile(join(directory, "package.json"), JSON.stringify({
      private: true,
      bin: { "example-cli": "dist/cli.js" },
      devDependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.4.7" },
    }), "utf8");
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");

    const scan = await scanRepository(directory);
    assert.deepEqual(scan.runtime.applicationRuntimes, ["Node.js"]);
    assert.deepEqual(scan.runtime.toolingStack, ["APK", "Node.js", "pnpm"]);
    assert.deepEqual(scan.runtime.ambiguousRuntimes, []);
  });
});

test("tooling override cannot hide credible Node runtime evidence", async () => {
  await withTempRepository(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
      runtimeManifestRole: "tooling",
    }), "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      private: true,
      bin: { "example-cli": "dist/cli.js" },
      devDependencies: { "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#v0.4.7" },
    }), "utf8");

    const scan = await scanRepository(directory);
    assert.deepEqual(scan.runtime.applicationRuntimes, ["Node.js"]);
    assert.deepEqual(scan.runtime.ambiguousRuntimes, []);
    assert.equal(scan.runtime.components.find((component) => component.runtime === "Node.js")?.role, "mixed");
  });
});

test("runtime discovery reports components omitted by the depth bound", async () => {
  await withTempRepository(async (directory) => {
    const deepDirectory = join(directory, "one", "two", "three", "four");
    await mkdir(deepDirectory, { recursive: true });
    await writeFile(join(deepDirectory, "package.json"), JSON.stringify({
      dependencies: { react: "^19.0.0" },
    }), "utf8");

    const scan = await scanRepository(directory);
    assert.equal(scan.runtime.discoveryLimited, true);
    assert.deepEqual(scan.runtime.diagnostics, [
      "Runtime component discovery reached its bounded directory limit; unobserved components remain unknown.",
    ]);
    assert.deepEqual(scan.runtime.applicationRuntimes, []);
  });
});

test("adoption exposes invalid config diagnostics without migration", async () => {
  await withTempRepository(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({ defaultMode: "invalid" }), "utf8");

    const plan = await planAdoption(directory, { includeMigration: false });
    assert.ok(plan.diagnostics.some((diagnostic) => diagnostic.includes("Invalid .agentic/config.json")));
  });
});

test("invalid config never drives compatibility inspection or adoption mutation", async () => {
  await withTempRepository(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-invalid-config-outside-"));
    try {
      await writeFile(join(outside, "escaped-task.md"), "# Task 0001 - Escaped\n", "utf8");
      await mkdir(join(directory, ".agentic"), { recursive: true });
      await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
        taskDirectory: `../${outside.split("/").at(-1)}`,
      }), "utf8");

      const compatibility = await detectCompatibility(directory);
      assert.equal(compatibility.config.state, "invalid");
      assert.equal(compatibility.tasks.total, 0);
      assert.equal(compatibility.tasks.directory, "(not inspected)");
      assert.ok(compatibility.diagnostics.some((diagnostic) => diagnostic.includes("not inspected")));

      const before = (await readdir(directory)).sort();
      await assert.rejects(() => adoptRepository(directory), /Refusing to adopt|Invalid .*config|taskDirectory/);
      assert.deepEqual((await readdir(directory)).sort(), before);
      assert.equal(await readFile(join(outside, "escaped-task.md"), "utf8"), "# Task 0001 - Escaped\n");
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test("adoption preview and doctor share read-only installation findings", async () => {
  await withTempRepository(async (directory) => {
    const { runDoctor } = await import("../doctor/index.js");
    const { renderInstallationFinding } = await import("../doctor/installation.js");
    await writeFile(join(directory, "README.md"), "Use pnpm exec apk tasks.\n");
    await mkdir(join(directory, "scripts"));
    await writeFile(join(directory, "scripts/apk.sh"), '#!/bin/sh\nnode .tools/AgenticProjectKit/dist/cli/index.js "$@"\n');
    const before = await readFile(join(directory, "scripts/apk.sh"), "utf8");
    const plan = await planAdoption(directory);
    const doctor = await runDoctor(directory);
    for (const finding of plan.installation.findings) {
      const message = renderInstallationFinding(finding);
      assert.ok(plan.diagnostics.includes(message));
      assert.ok(doctor.checks.some((check) => check.label === `installation:${finding.code}` && check.message === message));
    }
    assert.ok(plan.installation.findings.some((finding) => finding.code === "launcher-payload-unavailable"));
    assert.equal(await readFile(join(directory, "scripts/apk.sh"), "utf8"), before);
    await assert.rejects(() => readFile(join(directory, ".agentic/config.json")), /ENOENT/);
  });
});


test("adoption compatibility reports mixed repairs without changing task bytes or index", async () => {
  await withTempRepository(async (directory) => {
    await cp(join(process.cwd(), "src/core/tasks/fixtures/v0.3.1"), directory, { recursive: true });
    const original = await readFile(join(directory, ".tasks/0001-legacy-task.md"), "utf8");
    await mkdir(join(directory, ".tasks/archive"));
    const files = new Map([
      [".tasks/0090-invalid.md", original.replace("0001", "0090").replace("Status: todo", "State: in_progress").replace("Mode: maintenance", "Mode: validation")],
      [".tasks/0090a-invalid.md", original.replace("0001", "0090a").replace("Status: todo", "State: planned").replace("Mode: maintenance", "Mode: experiment/implementation")],
      [".tasks/archive/0065-invalid.md", original.replace("0001", "0065").replace("Mode: maintenance", "Mode: bugfix")],
      [".agentic/evidence.jsonl", "synthetic evidence, must not be rewritten\n"],
      [".agentic/task-baselines.jsonl", "synthetic baseline, must not be rewritten\n"],
    ]);
    for (const [path, bytes] of files) await writeFile(join(directory, path), bytes);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q");
    await git("add", "--", ".tasks", ".agentic/config.json");
    const index = (await git("ls-files", "--stage", "-z")).stdout;
    const preview = await planAdoption(directory, { includeMigration: true });
    const repeated = await planAdoption(directory, { includeMigration: true });
    assert.deepEqual(repeated, preview);
    assert.equal(preview.compatibility.tasks.inspection.coverage.incompatible, 3);
    assert.equal(preview.compatibility.tasks.inspection.coverage.parseable, 1);
    assert.equal(preview.compatibility.migrationRequired, true);
    assert.match(preview.diagnostics.join(" "), /Manual task migration/);
    assert.equal((await git("ls-files", "--stage", "-z")).stdout, index);
    const applied = await adoptRepository(directory, { applyMigration: true });
    assert.deepEqual(applied.updated, [".agentic/config.json"]);
    assert.equal((await git("ls-files", "--stage", "-z")).stdout, index);
    for (const [path, bytes] of files) assert.equal(await readFile(join(directory, path), "utf8"), bytes);
    assert.equal(await readFile(join(directory, ".tasks/0001-legacy-task.md"), "utf8"), original);
    const after = await planAdoption(directory, { includeMigration: true });
    assert.equal(after.compatibility.migrationRequired, false);
    assert.equal(after.compatibility.taskRepairRequired, true);
  });
});


test("adoption exposes the same indexed operational report without changing tracking", async () => {
  await withTempRepository(async (directory) => {
    await mkdir(join(directory, ".agentic/runs"), { recursive: true });
    await writeFile(join(directory, ".agentic/runs/sample.jsonl"), "sample");
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q"); await git("add", "--", ".agentic/runs/sample.jsonl");
    const index = (await git("ls-files", "--stage", "-z")).stdout;
    const preview = await planAdoption(directory);
    assert.deepEqual(preview.gitignore.trackedOperational, await inspectTrackedApkOperationalArtifacts(directory));
    assert.equal(preview.gitignore.trackedOperational.indexedBytes, 6);
    assert.match(preview.diagnostics.join(" "), /Untracking does not erase past history/);
    assert.equal((await git("ls-files", "--stage", "-z")).stdout, index);
    assert.equal(await readFile(join(directory, ".agentic/runs/sample.jsonl"), "utf8"), "sample");
  });
});

test("adoption honors custom task directories for task IDs links and idempotency", async () => {
  for (const taskDirectory of ["contracts", "work/tasks"]) {
    await withTempRepository(async (directory) => {
      await createExistingRepository(directory);
      await mkdir(join(directory, ".agentic"), { recursive: true });
      await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
        schemaVersion: 2,
        taskDirectory,
      }), "utf8");
      await mkdir(join(directory, taskDirectory, "archive"), { recursive: true });
      await writeFile(join(directory, taskDirectory, "archive", "0007-archived.md"), "# Task 0007 - Archived\n", "utf8");

      const preview = await planAdoption(directory);
      const expectedTask = `${taskDirectory}/0008-document-adopted-repository.md`;
      assert.ok(preview.changes.some((change) => change.path === expectedTask), taskDirectory);
      assert.equal(preview.changes.some((change) => change.path.startsWith(".tasks/")), false, taskDirectory);
      await assert.rejects(() => stat(join(directory, ".tasks")), { code: "ENOENT" });
      await assert.rejects(() => stat(join(directory, expectedTask)), { code: "ENOENT" });

      const applied = await adoptRepository(directory);
      assert.ok(applied.created.includes(expectedTask), taskDirectory);
      assert.ok((await stat(join(directory, expectedTask))).isFile());
      await assert.rejects(() => stat(join(directory, ".tasks")), { code: "ENOENT" });
      const repeated = await planAdoption(directory);
      assert.equal(repeated.changes.some((change) => change.path === expectedTask), false, taskDirectory);
    });
  }
});

test("adoption rejects a symlinked configured task directory before writing", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    const outside = await mkdtemp(join(tmpdir(), "apk-adopt-taskdir-outside-"));
    try {
      await mkdir(join(directory, ".agentic"), { recursive: true });
      await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({ schemaVersion: 2, taskDirectory: "contracts" }), "utf8");
      await symlink(outside, join(directory, "contracts"));
      await assert.rejects(() => adoptRepository(directory), /symbolic link|escapes the repository/);
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});


test("adoption honors a configured docs directory instead of hardcoded docs", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), `${JSON.stringify({
      schemaVersion: 2,
      projectName: "custom-docs",
      defaultMode: "adopt",
      documentationProfile: "minimal",
      agentStyle: "normal",
      taskDirectory: ".tasks",
      docsDirectory: "handbook",
    }, null, 2)}\n`, "utf8");

    const result = await adoptRepository(directory);

    assert.ok(result.created.includes("handbook/project-map.md"));
    assert.ok(result.created.includes("handbook/adoption-report.md"));
    assert.ok(result.created.includes("handbook/project.md"));
    assert.ok(result.created.includes("handbook/task-system.md"));
    assert.equal(result.created.includes("docs/project-map.md"), false);
    await assert.rejects(() => stat(join(directory, "docs", "project-map.md")));
    const task = await readFile(join(directory, ".tasks", "0001-document-adopted-repository.md"), "utf8");
    assert.match(task, /handbook\/project-map\.md/);
    assert.match(task, /handbook\/progress\.md/);
  });
});

test("adoption refuses a symlinked configured docs directory without writing outside the repository", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), `${JSON.stringify({
      schemaVersion: 2,
      projectName: "symlinked-docs",
      defaultMode: "adopt",
      documentationProfile: "minimal",
      agentStyle: "normal",
      taskDirectory: ".tasks",
      docsDirectory: "docs",
    }, null, 2)}\n`, "utf8");
    const outside = await mkdtemp(join(tmpdir(), "apk-adopt-docs-outside-"));
    try {
      await symlink(outside, join(directory, "docs"));

      await assert.rejects(() => adoptRepository(directory), /symbolic link/i);
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});


test("adoption refuses a symlinked destination ancestor without writing outside the repository", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    const outside = await mkdtemp(join(tmpdir(), "apk-adopt-agentic-outside-"));
    try {
      await symlink(outside, join(directory, ".agentic"));

      await assert.rejects(() => adoptRepository(directory), /symbolic link/i);
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("0613-0460 adoption distinguishes local wildcard coverage, tracked logs and configuration", async () => {
  await withTempRepository(async (directory) => {
    await createExistingRepository(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q");
    const rules = "# host rules\r\n*.log\r\n!keep.log\r\n";
    const file = join(directory, ".gitignore");
    await writeFile(file, rules);
    const log = ".agentic/verify/result.log";
    await mkdir(join(directory, ".agentic/verify"), { recursive: true });
    await writeFile(join(directory, log), "private-marker");
    await git("add", "-f", "--", log);
    const index = (await git("ls-files", "--stage", "-z")).stdout;
    const preview = await planAdoption(directory);
    assert.equal(await readFile(file, "utf8"), rules);
    assert.deepEqual(preview.gitignore.trackedOperationalPaths, [log]);
    assert.ok(preview.gitignore.added.includes(".agentic/verify/*"));
    assert.match(preview.diagnostics.join(" "), /alternate rule.*\*\.log/);
    assert.match(preview.diagnostics.join(" "), /apk-probe is not ignored/);
    assert.doesNotMatch(JSON.stringify(preview.gitignore), /private-marker/);
    await adoptRepository(directory);
    const updated = await readFile(file, "utf8");
    assert.ok(updated.startsWith(rules));
    assert.equal((await planAdoption(directory)).gitignore.action, "unchanged");
    assert.equal((await git("ls-files", "--stage", "-z")).stdout, index);
    assert.equal(await readFile(join(directory, log), "utf8"), "private-marker");
    await writeFile(file, updated + ".agentic/\n");
    const hidden = await planAdoption(directory);
    assert.match(hidden.diagnostics.join(" "), /config\.json must stay trackable/);
    assert.deepEqual(hidden.gitignore.trackedOperationalPaths, [log]);
  });
});
