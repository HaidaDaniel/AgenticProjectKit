import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

import {
  styleRulesFor,
DEFAULT_AGENT_POLICY,
  classifyLegacyAgentExports,
  cleanupLegacyAgentExports,
  listAgentExporters,
  parseAgentExportTarget,
  renderAgentExportFiles,
  renderLegacyAgentExportFile,
  writeAgentExportFiles,
  writeAgentExportTarget,
  writeAllAgentExports,
} from "../exporters/index.js";
import { resolveContainedDeleteBatch } from "../config/paths.js";
import {
  listMinimalDocTemplates,
  renderMinimalDoc,
  renderMinimalDocs,
} from "../docs/minimal.js";
import { renderTemplate, renderTemplateFile } from "./index.js";

function normalizeLineEndings(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

test("renderTemplate renders text from input data", () => {
  const output = renderTemplate("Hello {{name}}", {
    data: {
      name: "Agentic Project Kit",
    },
  });

  assert.equal(output, "Hello Agentic Project Kit");
});

test("renderTemplate supports simple lists", () => {
  const output = renderTemplate("{{#each items}}- {{this}}\n{{/each}}", {
    data: {
      items: ["docs", "tasks"],
    },
  });

  assert.equal(output, "- docs\n- tasks\n");
});

test("renderTemplate fails on missing data", () => {
  assert.throws(
    () => renderTemplate("Hello {{name}}"),
    /"name" not defined/,
  );
});

test("renderTemplateFile loads and renders a template fixture", async () => {
  const output = await renderTemplateFile(
    join(process.cwd(), "src/core/templates/fixtures/project-doc.md.hbs"),
    {
      data: {
        projectName: "Docs First",
        mode: "mvp",
        goals: ["ship small", "keep context in repo"],
      },
    },
  );

  assert.equal(
    normalizeLineEndings(output),
    [
      "# Docs First",
      "",
      "Mode: mvp",
      "",
      "- ship small",
      "- keep context in repo",
      "",
    ].join("\n"),
  );
});

test("minimal doc templates expose expected output files", () => {
  assert.deepEqual(
    listMinimalDocTemplates().map((template) => template.outputPath),
    ["docs/project.md", "docs/scope.md", "docs/architecture.md"],
  );
});

test("renderMinimalDoc renders a project doc from template data", async () => {
  const doc = await renderMinimalDoc("project", {
    projectName: "Agentic Project Kit",
    summary: "Repository-first project context.",
    goals: ["keep context durable", "work one task at a time"],
  });

  assert.equal(doc.outputPath, "docs/project.md");
  assert.equal(
    normalizeLineEndings(doc.content),
    [
      "# Agentic Project Kit",
      "",
      "Repository-first project context.",
      "",
      "## Goals",
      "",
      "- keep context durable",
      "- work one task at a time",
      "",
      "## Source of truth",
      "",
      "Project context lives in this repository.",
      "",
    ].join("\n"),
  );
});

test("renderMinimalDocs renders the minimal documentation set", async () => {
  const docs = await renderMinimalDocs({
    project: {
      projectName: "Kit",
      summary: "Repo-owned context.",
      goals: ["ship v0.1"],
    },
    scope: {
      versionLabel: "v0.1",
      included: ["CLI", "docs"],
      nonGoals: ["web UI"],
    },
    architecture: {
      summary: "Thin CLI, reusable core.",
      layers: ["CLI", "core", "templates"],
      rules: ["keep commands thin"],
    },
  });

  assert.deepEqual(
    docs.map((doc) => doc.id),
    ["project", "scope", "architecture"],
  );
  assert.match(normalizeLineEndings(docs[1].content), /Included:\n\n- CLI\n- docs/);
  assert.match(normalizeLineEndings(docs[2].content), /## Rules\n\n- keep commands thin/);
});

test("agent exporters expose only the canonical file and thin adapters", () => {
  assert.deepEqual(
    listAgentExporters().map((exporter) => exporter.outputPath),
    [
      "AGENTS.md",
      "CLAUDE.md",
      "GEMINI.md",
    ],
  );
});

test("default agent exports match generated instruction files", async () => {
  const exports = await renderAgentExportFiles();

  for (const file of exports) {
    const actual = await readFile(join(process.cwd(), file.outputPath), "utf8");
    assert.equal(normalizeLineEndings(actual), normalizeLineEndings(file.content));
  }
});

test("canonical AGENTS.md carries the repo-local task workflow and worker contract", async () => {
  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");

  assert.ok(agents);
  assert.match(agents.content, /## Git workflow/);
  for (const rule of DEFAULT_AGENT_POLICY.branchRules ?? []) assert.ok(agents.content.includes(rule));
  assert.match(agents.content, /--expect-plan <plan-id>/);
  assert.match(agents.content, /Never claim a prepared task again/);
  assert.match(agents.content, /pnpm exec apk agent register/);
  assert.match(agents.content, /pnpm exec apk claim/);
  assert.doesNotMatch(agents.content, /: apk agent register/);
  assert.doesNotMatch(agents.content, /: apk claim/);
  assert.match(agents.content, /apk-worker-v1/);
});

test("generated policy requires the canonical coordinator workspace contract", async () => {
  const rules = DEFAULT_AGENT_POLICY.taskRules.join("\n");
  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");
  assert.ok(agents);

  const forbiddenWorktreeGuidance = [
    /\b(?:sibling|independent)\b[^\n]{0,60}\b(worktrees?|clones?|cop(?:y|ies))\b/i,
    /\bseparate\b(?!-git-dir|\s+git\s+dir)[^\n]{0,60}\b(worktrees?|clones?|cop(?:y|ies))\b/i,
    /\bparallel\s+(?:git\s+)?(worktrees?|clones?|cop(?:y|ies))\b/i,
  ];
  const allowsApprovalOrNegative = /approval|do not|never|deprecated|historical/i;
  for (const content of [rules, agents.content]) {
    assert.match(content, /Before claiming another mutable task in the same checkout/);
    assert.match(content, /release the current doing\/review task first/);
    assert.match(content, /apk workspaces prepare --task <task-id> --owner <agent-id>/);
    assert.match(content, /canonical primary checkout's `\.apk-workspaces\/` base/);
    assert.match(content, /one mutable task per checkout/i);
    assert.match(content, /task scratch under that checkout's `tmp\/apk\/`/);
    assert.match(content, /explicit operator approval/);
    assert.match(content, /not OS-level sandboxing or filesystem isolation/);
    assert.doesNotMatch(content, /Use a separate Git worktree for true parallel mutable tasks/);
    for (const line of content.split("\n")) {
      if (allowsApprovalOrNegative.test(line)) continue;
      for (const pattern of forbiddenWorktreeGuidance) assert.doesNotMatch(line, pattern, line);
    }
  }
  for (const sample of [
    "Use a separate Git worktree.",
    "Use separate worktrees for parallel tasks.",
    "Using separate worktrees is recommended.",
    "Separate worktrees are recommended for parallel work.",
    "Create a sibling clone for parallel work.",
    "Use an independent clone for parallel work.",
    "Sets up an independent clone for parallel work.",
    "Create an independent worktree for parallel work.",
    "Spin up a separate worktree for parallel work.",
    "Make a separate Git worktree for this task.",
    "Parallel work requires a separate Git worktree.",
    "Use a parallel worktree.",
  ]) {
    assert.ok(forbiddenWorktreeGuidance.some((pattern) => pattern.test(sample)), sample);
  }
  assert.doesNotMatch(agents.content, /apk(?:it)? switch/);
});

test("live CLI guidance does not recommend arbitrary separate worktrees", async () => {
  const registry = await readFile(join(process.cwd(), "src", "cli", "command-registry.ts"), "utf8");
  const registryPatterns = [
    /\b(?:sibling|independent)\b[^\n]{0,60}\b(worktrees?|clones?|cop(?:y|ies))\b/i,
    /\bseparate\b(?!-git-dir|\s+git\s+dir)[^\n]{0,60}\b(worktrees?|clones?|cop(?:y|ies))\b/i,
    /\bparallel\s+(?:git\s+)?(worktrees?|clones?|cop(?:y|ies))\b/i,
  ];
  for (const line of registry.split("\n")) {
    if (/approval|do not|never|deprecated|historical/i.test(line)) continue;
    for (const pattern of registryPatterns) assert.doesNotMatch(line, pattern, line);
  }
  assert.match(registry, /workspaces prepare/);
});

test("canonical agent policy requires safe commit hygiene for successful tasks", async () => {
  const rules = DEFAULT_AGENT_POLICY.taskRules.join("\n");

  assert.match(rules, /must not leave task-owned changes uncommitted/);
  assert.match(rules, /Never run `git add -A` or `git add \.`/);
  assert.match(rules, /do not create an empty commit/);
  assert.match(rules, /Report the resulting commit SHA\(s\)/);
  assert.match(rules, /surface the blocker and do not report a clean successful handoff/);
  assert.match(rules, /Blocked, released unfinished, canceled, or failed tasks do not require a completion commit/);
  assert.match(rules, /APK never runs git commit, add, push, or rm itself/);
  assert.match(rules, /A task is not one commit/);
  assert.match(rules, /lifecycle-only bookkeeping change separately/);
  assert.match(rules, /Never amend, rebase, or squash the candidate commit/);
  assert.doesNotMatch(rules, /apk (done|task done)[^\n]*git commit/i);

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");

  assert.ok(agents);
  assert.match(agents.content, /must not leave task-owned changes uncommitted/);
  assert.match(agents.content, /Never run `git add -A` or `git add \.`/);
  assert.match(agents.content, /do not create an empty commit/);
  assert.match(agents.content, /Report the resulting commit SHA\(s\)/);
  assert.match(agents.content, /pre-existing dirty changes untouched/);
  assert.match(agents.content, /A task is not one commit/);
  assert.match(agents.content, /Never amend, rebase, or squash the candidate commit/);
});

test("Claude and Gemini adapters are thin AGENTS.md imports with no duplicated policy", async () => {
  const exports = await renderAgentExportFiles();
  const claude = exports.find((file) => file.outputPath === "CLAUDE.md");
  const gemini = exports.find((file) => file.outputPath === "GEMINI.md");

  assert.ok(claude);
  assert.ok(gemini);
  assert.match(claude.content, /^@AGENTS\.md$/m);
  assert.match(gemini.content, /^@\.\/AGENTS\.md$/m);
  for (const adapter of [claude, gemini]) {
    assert.doesNotMatch(adapter.content, /pnpm exec apk agent register/);
    assert.doesNotMatch(adapter.content, /apk-worker-v1/);
    assert.ok(adapter.content.length < 400);
  }
});

test("removed Codex, OpenCode and Cursor common-policy exports are not generated", async () => {
  const exports = await renderAgentExportFiles();
  const paths = exports.map((file) => file.outputPath);
  for (const removed of [
    ".codex/instructions.md",
    ".opencode/AGENTS.md",
    ".cursor/rules/project-overview.mdc",
    ".cursor/rules/architecture.mdc",
    ".cursor/rules/task-workflow.mdc",
    ".cursor/rules/local-llm-safe.mdc",
  ]) {
    assert.equal(paths.includes(removed), false, `${removed} must not be generated`);
  }
});

async function withTempDirectory(
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-export-"));

  try {
    await run(directory);
  } finally {
    await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
  }
}

test("writeAllAgentExports writes every supported output", async () => {
  await withTempDirectory(async (directory) => {
    const result = await writeAllAgentExports(directory);

    assert.deepEqual(result.written, [
      "AGENTS.md",
      "CLAUDE.md",
      "GEMINI.md",
    ]);
    assert.deepEqual(result.skipped, []);
    assert.match(
      await readFile(join(directory, "CLAUDE.md"), "utf8"),
      /@AGENTS\.md/,
    );
  });
});

test("writeAllAgentExports can skip existing files", async () => {
  await withTempDirectory(async (directory) => {
    await writeAllAgentExports(directory);

    const result = await writeAllAgentExports(directory, undefined, {
      force: false,
    });

    assert.deepEqual(result.written, []);
    assert.deepEqual(result.skipped, [
      "AGENTS.md",
      "CLAUDE.md",
      "GEMINI.md",
    ]);
  });
});

test("writeAgentExportFiles skips existing files by default", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "AGENTS.md"), "existing", "utf8");

    const result = await writeAgentExportFiles(directory, [
      {
        id: "agents",
        outputPath: "AGENTS.md",
        content: "new",
      },
    ]);

    assert.deepEqual(result.written, []);
    assert.deepEqual(result.skipped, ["AGENTS.md"]);
    assert.equal(await readFile(join(directory, "AGENTS.md"), "utf8"), "existing");
  });
});

test("writeAgentExportFiles refuses a symlinked ancestor without writing outside", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    const outside = join(directory, "outside");
    await mkdir(repo, { recursive: true });
    await mkdir(outside, { recursive: true });
    await symlink("../outside", join(repo, "nested"));

    await assert.rejects(
      writeAgentExportFiles(repo, [
        { id: "agents", outputPath: "nested/AGENTS.md", content: "PWNED" },
      ], { force: true }),
      /symbolic link/,
    );
    await assert.rejects(readFile(join(outside, "AGENTS.md")), /ENOENT/);
  });
});

test("writeAgentExportFiles refuses traversal and absolute output paths", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    const outside = join(directory, "outside.md");
    await mkdir(repo, { recursive: true });
    await writeFile(outside, "OUTSIDE-ORIGINAL\n", "utf8");

    await assert.rejects(
      writeAgentExportFiles(repo, [
        { id: "agents", outputPath: "../outside.md", content: "PWNED" },
      ], { force: true }),
      /dot segments/,
    );
    await assert.rejects(
      writeAgentExportFiles(repo, [
        { id: "agents", outputPath: outside, content: "PWNED" },
      ], { force: true }),
      /absolute path/,
    );
    assert.equal(await readFile(outside, "utf8"), "OUTSIDE-ORIGINAL\n");
  });
});

test("writeAgentExportFiles leaves a skipped symlink untouched", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    const outside = join(directory, "outside.md");
    await mkdir(repo, { recursive: true });
    await writeFile(outside, "EXISTING-OUTSIDE\n", "utf8");
    await symlink("../outside.md", join(repo, "AGENTS.md"));

    const result = await writeAgentExportFiles(repo, [
      { id: "agents", outputPath: "AGENTS.md", content: "NEW" },
    ]);

    assert.deepEqual(result.written, []);
    assert.deepEqual(result.skipped, ["AGENTS.md"]);
    assert.equal(await readFile(outside, "utf8"), "EXISTING-OUTSIDE\n");
  });
});

test("writeAgentExportFiles refuses a dangling symlink selected for writing", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    await mkdir(repo, { recursive: true });
    await symlink("../outside-dangling.md", join(repo, "AGENTS.md"));

    await assert.rejects(
      writeAgentExportFiles(repo, [
        { id: "agents", outputPath: "AGENTS.md", content: "NEW" },
      ]),
      /symbolic link/,
    );
    await assert.rejects(readFile(join(directory, "outside-dangling.md")), /ENOENT/);
  });
});

test("writeAgentExportFiles preflights the whole batch before any write", async () => {
  await withTempDirectory(async (directory) => {
    const repo = join(directory, "repo");
    const outside = join(directory, "outside.md");
    await mkdir(repo, { recursive: true });
    await writeFile(outside, "OUTSIDE-ORIGINAL\n", "utf8");
    await symlink("../outside.md", join(repo, "B.md"));

    await assert.rejects(
      writeAgentExportFiles(repo, [
        { id: "agents", outputPath: "A.md", content: "NEW-A" },
        { id: "agents", outputPath: "B.md", content: "NEW-B" },
      ], { force: true }),
      /symbolic link/,
    );
    await assert.rejects(readFile(join(repo, "A.md")), /ENOENT/);
    assert.equal(await readFile(outside, "utf8"), "OUTSIDE-ORIGINAL\n");
  });
});

test("writeAgentExportTarget writes the canonical file plus the selected adapter", async () => {
  await withTempDirectory(async (directory) => {
    const result = await writeAgentExportTarget(directory, "claude");

    assert.deepEqual(result.written, [
      "AGENTS.md",
      "CLAUDE.md",
    ]);
    assert.match(
      await readFile(join(directory, "CLAUDE.md"), "utf8"),
      /@AGENTS\.md/,
    );
  });
});

test("legacy exporter aliases resolve to the canonical AGENTS.md", async () => {
  await withTempDirectory(async (directory) => {
    for (const target of ["codex", "opencode", "cursor"] as const) {
      const result = await writeAgentExportTarget(directory, target, undefined, { force: true });
      assert.deepEqual(result.written, ["AGENTS.md"], `${target} should map to AGENTS.md`);
    }
  });
});

test("classifyLegacyAgentExports distinguishes generated from customized files", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".codex"), { recursive: true });
    await mkdir(join(directory, ".opencode"), { recursive: true });
    const generated = await renderLegacyAgentExportFile("codex", DEFAULT_AGENT_POLICY);
    await writeFile(join(directory, ".codex/instructions.md"), generated, "utf8");
    await writeFile(join(directory, ".opencode/AGENTS.md"), "customized by a human\n", "utf8");

    const findings = await classifyLegacyAgentExports(directory);
    const codex = findings.find((finding) => finding.outputPath === ".codex/instructions.md");
    const opencode = findings.find((finding) => finding.outputPath === ".opencode/AGENTS.md");

    assert.equal(codex?.status, "generated");
    assert.equal(opencode?.status, "customized");
  });
});

test("cleanupLegacyAgentExports is a no-write preview by default and preserves customized files on apply", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".codex"), { recursive: true });
    await mkdir(join(directory, ".opencode"), { recursive: true });
    const generated = await renderLegacyAgentExportFile("codex", DEFAULT_AGENT_POLICY);
    await writeFile(join(directory, ".codex/instructions.md"), generated, "utf8");
    await writeFile(join(directory, ".opencode/AGENTS.md"), "customized\n", "utf8");

    const preview = await cleanupLegacyAgentExports(directory);
    assert.equal(preview.applied, false);
    assert.deepEqual(preview.removed, []);
    assert.equal(await readFile(join(directory, ".codex/instructions.md"), "utf8"), generated);

    const applied = await cleanupLegacyAgentExports(directory, { apply: true });
    assert.deepEqual(applied.removed, [".codex/instructions.md"]);
    assert.deepEqual(applied.preserved, [".opencode/AGENTS.md"]);
    await assert.rejects(readFile(join(directory, ".codex/instructions.md"), "utf8"));
    assert.equal(await readFile(join(directory, ".opencode/AGENTS.md"), "utf8"), "customized\n");
  });
});

test("legacy cleanup refuses a symlinked ancestor and preserves the outside marker", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-legacy-outside-"));
    try {
      const generated = await renderLegacyAgentExportFile("codex", DEFAULT_AGENT_POLICY);
      const marker = join(outside, "instructions.md");
      await writeFile(marker, generated, "utf8");
      await symlink(outside, join(directory, ".codex"), "dir");

      await assert.rejects(classifyLegacyAgentExports(directory), /symbolic link/i);
      await assert.rejects(cleanupLegacyAgentExports(directory, { apply: true }), /symbolic link/i);
      assert.equal(await readFile(marker, "utf8"), generated);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test("legacy cleanup refuses a symlink final component and a dangling link", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-legacy-outside-"));
    try {
      const generated = await renderLegacyAgentExportFile("codex", DEFAULT_AGENT_POLICY);
      const marker = join(outside, "instructions.md");
      await writeFile(marker, generated, "utf8");
      await mkdir(join(directory, ".codex"), { recursive: true });
      await symlink(marker, join(directory, ".codex/instructions.md"));

      await assert.rejects(cleanupLegacyAgentExports(directory, { apply: true }), /symbolic link/i);
      assert.equal(await readFile(marker, "utf8"), generated);
      await rm(join(directory, ".codex/instructions.md"), { force: true });
      await symlink(join(outside, "missing-target.md"), join(directory, ".codex/instructions.md"));
      await assert.rejects(cleanupLegacyAgentExports(directory, { apply: true }), /symbolic link/i);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test("contained delete batch refuses traversal before any removal", async () => {
  await withTempDirectory(async (directory) => {
    await assert.rejects(
      resolveContainedDeleteBatch(directory, ["../outside/instructions.md"]),
      /dot segments|escapes the repository root/,
    );
  });
});

test("legacy cleanup aborts the whole batch before deleting a valid first target", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-legacy-outside-"));
    try {
      const generatedCodex = await renderLegacyAgentExportFile("codex", DEFAULT_AGENT_POLICY);
      const generatedOpencode = await renderLegacyAgentExportFile("opencode", DEFAULT_AGENT_POLICY);
      const valid = join(directory, ".codex/instructions.md");
      await mkdir(join(directory, ".codex"), { recursive: true });
      await writeFile(valid, generatedCodex, "utf8");
      const marker = join(outside, "AGENTS.md");
      await writeFile(marker, generatedOpencode, "utf8");
      await mkdir(join(directory, ".opencode"), { recursive: true });
      await symlink(marker, join(directory, ".opencode/AGENTS.md"));

      await assert.rejects(cleanupLegacyAgentExports(directory, { apply: true }), /symbolic link/i);
      assert.equal(await readFile(valid, "utf8"), generatedCodex);
      assert.equal(await readFile(marker, "utf8"), generatedOpencode);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test("parseAgentExportTarget rejects unsupported targets", () => {
  assert.throws(
    () => parseAgentExportTarget("legacy"),
    /Unsupported agent export target: legacy/,
  );
});

test("canonical style rules default to concise normal prose and gate caveman behind explicit opt-in", () => {
  const rules = styleRulesFor("normal").join("\n");
  assert.match(rules, /concise, readable sentences/);
  assert.match(rules, /explicit named human request|persisted agentStyle configuration/);
  assert.match(rules, /not that authorization|not.*authorization/);
  assert.match(rules, /generic request to be brief or save tokens is not that authorization/);
  assert.doesNotMatch(rules, /Use `caveman` when supported/);

  const cavemanRules = styleRulesFor("caveman").join("\n");
  assert.match(cavemanRules, /persisted repository preference/);
  assert.match(cavemanRules, /never sufficient on their own/);
  assert.match(cavemanRules, /installed skill are never sufficient on their own/);
  assert.match(cavemanRules, /availability and installation are separate/);
  assert.match(cavemanRules, /material reason, limitation, and uncertainty/);
  assert.doesNotMatch(cavemanRules, /guaranteed|65-75%|universal token savings across coding tasks/);

  assert.equal(DEFAULT_AGENT_POLICY.defaultStyle, "normal");
  assert.deepEqual(DEFAULT_AGENT_POLICY.styleRules, styleRulesFor("normal"));
});

test("apk-task-grill ships as a portable manual-only instruction asset", async () => {
  const content = normalizeLineEndings(
    await readFile(
      join(process.cwd(), "src/core/templates/skills/apk-task-grill/SKILL.md.hbs"),
      "utf8",
    ),
  );

  assert.match(content, /^---\nname: apk-task-grill\n/);
  assert.match(content, /explicit human request/i);
  assert.match(content, /Never activate automatically/i);
  assert.match(content, /apk context <task-id>/);
  assert.match(content, /apk task deps <task-id>/);
  assert.match(content, /apk suggest-context/);
  assert.match(content, /Require explicit human approval/i);
  assert.match(content, /No runtime or product code changes/i);
  assert.match(content, /Stop before implementation/i);
  assert.match(content, /documentation ownership/i);
  assert.doesNotMatch(content, /\{\{/);
});

test("task grill stays out of always-active common policy", async () => {
  const policyText = [
    ...DEFAULT_AGENT_POLICY.coreRules,
    ...DEFAULT_AGENT_POLICY.taskRules,
    ...DEFAULT_AGENT_POLICY.styleRules,
  ].join("\n");
  assert.doesNotMatch(policyText, /task-grill|grilling/i);

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");

  assert.ok(agents);
  assert.doesNotMatch(agents.content, /apk-task-grill/);
});

test("apk-milestone-semantic-audit ships as a portable manual-only instruction asset", async () => {
  const content = normalizeLineEndings(
    await readFile(
      join(process.cwd(), "src/core/templates/skills/apk-milestone-semantic-audit/SKILL.md.hbs"),
      "utf8",
    ),
  );

  assert.match(content, /^---\nname: apk-milestone-semantic-audit\n/);
  assert.match(content, /explicit human request/i);
  assert.match(content, /Never activate automatically/i);
  assert.match(content, /completed tasks/i);
  assert.match(content, /mid-milestone/i);
  assert.match(content, /apk context <task-id>/);
  assert.match(content, /apk task deps <task-id>/);
  assert.match(content, /apk suggest-context/);
  assert.match(content, /Require explicit human approval/i);
  assert.match(content, /Never\s+rewrite or mutate historical/i);
  assert.match(content, /never fix product\/runtime code/i);
  assert.match(content, /coverage and omissions/i);
  assert.match(content, /Task grill clarifies one task/i);
  assert.doesNotMatch(content, /\{\{/);

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");

  assert.ok(agents);
  assert.doesNotMatch(agents.content, /apk-milestone-semantic-audit/);
});

test("apk-task-split ships as a portable manual-only instruction asset", async () => {
  const content = normalizeLineEndings(
    await readFile(
      join(process.cwd(), "src/core/templates/skills/apk-task-split/SKILL.md.hbs"),
      "utf8",
    ),
  );

  assert.match(content, /^---\nname: apk-task-split\n/);
  assert.match(content, /explicit human request/i);
  assert.match(content, /Never activate automatically/i);
  assert.match(content, /tracer-bullet vertical slices/i);
  assert.match(content, /observable outcome/i);
  assert.match(content, /apk context <task-id>/);
  assert.match(content, /apk task deps <task-id>/);
  assert.match(content, /apk suggest-context/);
  assert.match(content, /Require explicit human\s+approval/i);
  assert.match(content, /dependency DAG/i);
  assert.match(content, /do not automatically cancel, reopen, or claim the parent/i);
  assert.match(content, /No new CLI/);
  assert.doesNotMatch(content, /\{\{/);

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");

  assert.ok(agents);
  assert.doesNotMatch(agents.content, /apk-task-split/);
});

test("exported policy and authoring assets keep verification proportional to host behavior", async () => {
  const agents = (await renderAgentExportFiles()).find((file) => file.outputPath === "AGENTS.md");
  assert.ok(agents);
  assert.match(agents.content, /canonical task verification once/);
  assert.match(agents.content, /Avoid overlapping aggregate commands/);
  assert.match(agents.content, /Do not automatically rerun the full suite/);
  assert.match(agents.content, /missing, stale, failed, or untrusted evidence/);
  for (const name of ["apk-task-author", "apk-task-split"]) {
    const asset = await readFile(join(process.cwd(), "src/core/templates/skills", name, "SKILL.md.hbs"), "utf8");
    assert.match(asset, /host repository/);
    assert.match(asset, /overlapping/);
    assert.match(asset, /Documentation(?:-only| tasks)/);
  }
});

test("planning guidance makes CI stage-appropriate and preserves explicit requirements", async () => {
  const agents = (await renderAgentExportFiles()).find((file) => file.outputPath === "AGENTS.md");
  assert.ok(agents);
  assert.match(agents.content, /Match CI to project stage/);
  assert.match(agents.content, /quality\.required/);
  assert.match(agents.content, /approved CI contracts/);

  for (const name of ["apk-project-grill", "apk-task-author", "apk-task-split", "apk-task-grill"]) {
    const content = normalizeLineEndings(
      await readFile(join(process.cwd(), "src/core/templates/skills", name, "SKILL.md.hbs"), "utf8"),
    );
    assert.match(content, /MVP/i, name);
    assert.match(content, /production/i, name);
    assert.match(content, /quality\.required/, name);
    assert.match(content, /quality\.recommended/, name);
    assert.match(content, /convention|common practice|best practice/i, name);
    assert.doesNotMatch(content, /\{\{/, name);
  }
});

test("planning skills separate backlog ideas from executable tasks", async () => {
  const agents = (await renderAgentExportFiles()).find((file) => file.outputPath === "AGENTS.md");
  assert.ok(agents);
  assert.match(agents.content, /Use the backlog for durable future ideas/);
  assert.match(agents.content, /never auto-promote/);

  const expectations: Record<string, RegExp[]> = {
    "apk-task-author": [
      /backlog card/i,
      /explicitly permits|explicit permission/i,
      /are not tasks|not a task/i,
      /never an automatic promotion/i,
      /ordinary implementation, verification, review, or status/i,
    ],
    "apk-task-split": [
      /backlog card/i,
      /promotion is a separate explicit operation/i,
      /future idea/i,
      /ordinary implementation or review work/i,
    ],
    "apk-project-grill": [
      /backlog card/i,
      /do not create backlog items automatically/i,
      /not ready to execute/i,
    ],
    "apk-task-grill": [
      /blocked task is still an executable task, not a backlog item/i,
      /explicit human approval/i,
    ],
  };
  for (const [name, patterns] of Object.entries(expectations)) {
    const content = normalizeLineEndings(
      await readFile(join(process.cwd(), "src/core/templates/skills", name, "SKILL.md.hbs"), "utf8"),
    );
    for (const pattern of patterns) assert.match(content, pattern, name);
    assert.doesNotMatch(content, /\{\{/, name);
  }
});

test("apk-task-author ships a portable planning-only task authoring asset", async () => {
  const content = normalizeLineEndings(
    await readFile(
      join(process.cwd(), "src/core/templates/skills/apk-task-author/SKILL.md.hbs"),
      "utf8",
    ),
  );

  assert.match(content, /^---\nname: apk-task-author\n/);
  assert.match(content, /plain-language|natural-language/i);
  assert.match(content, /harness-neutral/i);
  assert.match(content, /Hermes Agent/i);
  assert.match(content, /Never activate automatically/i);
  assert.match(content, /pnpm exec apkit status --detail/);
  assert.match(content, /pnpm exec apkit tasks --all/);
  assert.match(content, /pnpm exec apkit suggest-context/);
  assert.match(content, /exact duplicates|material overlap/i);
  assert.match(content, /one coherent observable outcome/);
  assert.match(content, /one question at a time/);
  assert.match(content, /material choice cannot be resolved/i);
  assert.match(content, /apk-task-split/);
  assert.match(content, /giant contract/i);
  assert.match(content, /at most one task contract/i);
  assert.match(content, /unresolved names to `--depends`/i);
  assert.match(content, /complete preview/i);
  assert.match(content, /No task file may be written before that\s+approval/);
  assert.match(content, /pnpm exec apkit task create/);
  assert.match(content, /Never allocate an ID\s+yourself/);
  assert.match(content, /pnpm exec apkit lint --json/);
  assert.match(content, /pnpm exec apkit task deps <new-task-id>/);
  assert.match(content, /If\s+validation fails, stop and report/i);
  assert.match(content, /Do not\s+edit the created contract directly/i);
  assert.match(content, /Stop after reporting/);
  assert.match(content, /Do not claim or start the task/);
  assert.match(content, /Completed task history and evidence are immutable/);
  assert.doesNotMatch(content, /\{\{/);

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");

  assert.ok(agents);
  assert.doesNotMatch(agents.content, /apk-task-author/);
});

test("apk-prototype ships as a portable manual-only instruction asset", async () => {
  const content = normalizeLineEndings(
    await readFile(
      join(process.cwd(), "src/core/templates/skills/apk-prototype/SKILL.md.hbs"),
      "utf8",
    ),
  );

  assert.match(content, /^---\nname: apk-prototype\n/);
  assert.match(content, /explicit human request/i);
  assert.match(content, /Never activate automatically/i);
  assert.match(content, /throwaway experiment/i);
  assert.match(content, /stop conditions/i);
  assert.match(content, /temporary-path boundaries/i);
  assert.match(content, /No root dependency/i);
  assert.match(content, /Never promote prototype code to production/i);
  assert.match(content, /explicit human approval/i);
  assert.match(content, /Cleanup touches only proven experiment-owned artifacts/i);
  assert.match(content, /No auto-task creation/i);
  assert.doesNotMatch(content, /\{\{/);

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");

  assert.ok(agents);
  assert.doesNotMatch(agents.content, /apk-prototype/);
});

test("apk-project-grill ships as a portable manual-only project/milestone/subsystem asset", async () => {
  const content = normalizeLineEndings(
    await readFile(
      join(process.cwd(), "src/core/templates/skills/apk-project-grill/SKILL.md.hbs"),
      "utf8",
    ),
  );

  assert.match(content, /^---\nname: apk-project-grill\n/);
  assert.match(content, /explicit human request/i);
  assert.match(content, /Never activate automatically/i);
  assert.match(content, /no task may require it/i);

  assert.match(content, /whole project/i);
  assert.match(content, /milestone/i);
  assert.match(content, /bounded subsystem/i);

  assert.match(content, /Initial project grill/i);
  assert.match(content, /Checkpoint \/ re-grill/i);
  assert.match(content, /\*\*not\*\* treat any difference from the original plan as an error/i);
  assert.match(content, /intentional evolution/i);
  assert.match(content, /validated learning/i);
  assert.match(content, /accidental drift/i);
  assert.match(content, /stale assumption/i);
  assert.match(content, /acceptable tradeoff/i);

  assert.match(content, /apk status/);
  assert.match(content, /apk task deps/);
  assert.match(content, /apk context/);
  assert.match(content, /apk suggest-context/);
  assert.match(content, /selection interface/i);
  assert.match(content, /Do not dump the whole repository/i);

  assert.match(content, /one\*\* question|Ask the human \*\*one\*\* question/i);
  assert.match(content, /investigate|re-prioritize/i);
  assert.match(content, /evidence\*\* \(repository fact\)/i);
  assert.match(content, /inference/i);
  assert.match(content, /hypothesis/i);
  assert.match(content, /human preference/i);

  assert.match(content, /No writes before explicit human approval/i);
  assert.match(content, /Silence is not\s+approval/i);
  assert.match(content, /model-generated answer is not approval/i);
  assert.match(content, /Require explicit human approval/i);
  assert.match(content, /canonical owner|canonical ownership/i);
  assert.match(content, /never rewrite completed task history/i);
  assert.match(content, /corrective task/i);

  assert.match(content, /modify production source code/i);
  assert.match(content, /add an LLM router/i);
  assert.match(content, /vector database/i);
  assert.match(content, /mandatory lifecycle state/i);
  assert.match(content, /apk-task-grill/);
  assert.match(content, /apk-milestone-semantic-audit/);
  assert.doesNotMatch(content, /\{\{/);

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");

  assert.ok(agents);
  assert.doesNotMatch(agents.content, /apk-project-grill/);
});

test("both grill skills preserve established fact, ambiguity, and consequence under terse styles", async () => {
  const project = normalizeLineEndings(
    await readFile(
      join(process.cwd(), "src/core/templates/skills/apk-project-grill/SKILL.md.hbs"),
      "utf8",
    ),
  );
  const task = normalizeLineEndings(
    await readFile(
      join(process.cwd(), "src/core/templates/skills/apk-task-grill/SKILL.md.hbs"),
      "utf8",
    ),
  );

  for (const [name, content] of [
    ["apk-project-grill", project],
    ["apk-task-grill", task],
  ] as const) {
    assert.match(
      content,
      /repository evidence already establishes|repository already establishes/i,
      `${name} must require stating established repository facts`,
    );
    assert.match(
      content,
      /material ambiguity|remains? (ambiguous|unresolved)|remaining (material )?ambiguity/i,
      `${name} must require stating the remaining ambiguity`,
    );
    assert.match(
      content,
      /why the answer changes|answer changes the|changes the (decision|contract)/i,
      `${name} must require stating why the answer matters downstream`,
    );
    assert.match(
      content,
      /terse and specialty styles|terse\/caveman|`caveman`/i,
      `${name} must name terse/caveman presentation explicitly`,
    );
    assert.match(
      content,
      /must not suppress|cannot suppress|must not delete/i,
      `${name} must forbid suppressing the required decision context`,
    );
    assert.match(
      content,
      /two to five concise sentences/i,
      `${name} must give compact-length guidance instead of a rigid count`,
    );
  }

  assert.match(project, /Ask the human \*\*one\*\* question/i);
  assert.match(task, /one high-value question at a time/i);
});

test("grill decision-context preservation stays skill-local and optional", async () => {
  const policyText = [
    ...DEFAULT_AGENT_POLICY.coreRules,
    ...DEFAULT_AGENT_POLICY.taskRules,
    ...DEFAULT_AGENT_POLICY.styleRules,
  ].join("\n");
  assert.doesNotMatch(policyText, /decision context|established facts, remaining/i);

  for (const skill of ["apk-project-grill", "apk-task-grill"]) {
    const content = normalizeLineEndings(
      await readFile(
        join(process.cwd(), `src/core/templates/skills/${skill}/SKILL.md.hbs`),
        "utf8",
      ),
    );
    assert.match(content, /explicit human request/i);
    assert.match(content, /Never activate automatically/i);
    assert.doesNotMatch(content, /\{\{/);
  }

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");
  assert.ok(agents);
  assert.doesNotMatch(agents.content, /apk-project-grill|apk-task-grill/);

  const normalRules = styleRulesFor("normal").join("\n");
  const cavemanRules = styleRulesFor("caveman").join("\n");
  assert.equal(DEFAULT_AGENT_POLICY.defaultStyle, "normal");
  assert.doesNotMatch(normalRules, /grill/i);
  assert.doesNotMatch(cavemanRules, /grill/i);
});

test("grill skills expose the resolved local language without becoming developer-specific", async () => {
  for (const skill of ["apk-project-grill", "apk-task-grill"]) {
    const content = normalizeLineEndings(
      await readFile(join(process.cwd(), `src/core/templates/skills/${skill}/SKILL.md.hbs`), "utf8"),
    );

    assert.match(content, /apk language show/);
    assert.match(content, /developer-local human communication language/i);
    assert.match(content, /canonical\s+English/i);
    assert.doesNotMatch(content, /\{\{/);
    assert.doesNotMatch(content, /Communication language: (ru|uk)\b/);
  }

  const exports = await renderAgentExportFiles();
  const agents = exports.find((file) => file.outputPath === "AGENTS.md");
  assert.ok(agents);
  assert.doesNotMatch(agents.content, /apk language|agentic-project-kit\/preferences/i);
});

test("planning guidance distinguishes proposals backlog cards and executable tasks", async () => {
  const agents = (await renderAgentExportFiles()).find((file) => file.outputPath === "AGENTS.md");
  assert.ok(agents);
  assert.match(agents.content, /Use document proposals for optional engineering ideas/);
  assert.match(agents.content, /never auto-accept a proposal/);

  const expectations: Record<string, RegExp[]> = {
    "apk-task-author": [
      /document proposal/i,
      /apk proposal add/i,
      /not a backlog card or an executable task/i,
      /do not convert an accepted proposal into a task automatically/i,
      /never scan every proposal/i,
    ],
    "apk-task-split": [
      /document proposal/i,
      /accepted proposal is not an implementation task/i,
      /not the whole proposal inventory/i,
    ],
    "apk-project-grill": [
      /document proposals/i,
      /accepted proposal is not an implemented feature/i,
    ],
    "apk-task-grill": [
      /document proposal/i,
      /accepted proposal is still not implementation/i,
    ],
    "apk-prototype": [
      /document proposal/i,
      /not production verification/i,
    ],
  };
  for (const [name, patterns] of Object.entries(expectations)) {
    const content = normalizeLineEndings(
      await readFile(join(process.cwd(), "src/core/templates/skills", name, "SKILL.md.hbs"), "utf8"),
    );
    for (const pattern of patterns) assert.match(content, pattern, name);
    assert.doesNotMatch(content, /\{\{/, name);
  }
});
