import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderTaskMarkdown } from "../tasks/index.js";
import { inspectTasks } from "../tasks/inspect.js";
import { buildTaskContextPack } from "./context.js";
import assert from "node:assert/strict";
import test from "node:test";

import type { ProjectTask } from "../tasks/index.js";
import {
  buildTaskPromptInput,
  buildTaskPromptInputFromRepository,
  parsePromptAgent,
  PromptAgentError,
  renderTaskPrompt,
} from "./prompt.js";
import {
  createWorkerPackage,
  parseWorkerPackage,
  parseWorkerResult,
  serializeWorkerPackage,
  serializeWorkerResult,
} from "../work/contract.js";

const TASK: ProjectTask = {
  id: "0014",
  title: "Add Prompt Command",
  state: "todo",
  owner: "none",
  mode: "mvp",
  lane: "implementation",
  scope: ["prompt"],
  risk: "medium",
  parallel: true,
  dependsOn: ["0006", "0007", "0008", "0012"],
  tags: ["prompt", "cli"],
  goal: "Implement apk prompt <agent> --task <task-id> so agents get concise task prompts.",
  contextFiles: [
    "AGENTS.md",
    "docs/context-system.md",
    "docs/task-system.md",
    "src/core/tasks/**",
  ],
  allowedFiles: [
    "src/cli/commands/prompt.ts",
    "src/cli/index.ts",
    "src/core/docs/**",
    "docs/progress.md",
  ],
  forbiddenFiles: ["future task files"],
  steps: ["Define prompt input.", "Implement command.", "Add tests."],
  acceptanceCriteria: [
    "Prompt output includes task goal, mode, allowed files, forbidden files, acceptance criteria, and verification commands.",
    "Prompt output includes exact context files.",
  ],
  verificationCommands: ["pnpm test", "pnpm lint"],
  documentationUpdates: ["Update docs/progress.md."],
  notes: ["Keep prompt output caveman-short by default."],
};

test("renderTaskPrompt includes task contract and selected context", () => {
  assert.equal(
    renderTaskPrompt(buildTaskPromptInput("codex", TASK, 2)),
    [
      "Agent: codex",
      "Task: 0014 - Add Prompt Command",
      "State: todo",
      "Owner: none",
      "Mode: mvp",
      "Lane: implementation",
      "Scope: prompt",
      "Risk: medium",
      "Parallel: true",
      "Tags: prompt,cli",
      "",
      "Goal:",
      "Implement apk prompt <agent> --task <task-id> so agents get concise task prompts.",
      "",
      "Context level: 2",
      "Context files:",
      "- AGENTS.md",
      "- docs/project.md",
      "- docs/scope.md",
      "- docs/architecture.md",
      "- .tasks/0014-add-prompt-command.md",
      "- docs/decisions.md",
      "- docs/context-system.md",
      "- docs/task-system.md",
      "",
      "Allowed files:",
      "- src/cli/commands/prompt.ts",
      "- src/cli/index.ts",
      "- src/core/docs/**",
      "- docs/progress.md",
      "",
      "Forbidden files:",
      "- future task files",
      "",
      "Acceptance criteria:",
      "- Prompt output includes task goal, mode, allowed files, forbidden files, acceptance criteria, and verification commands.",
      "- Prompt output includes exact context files.",
      "",
      "Verification commands:",
      "- pnpm test",
      "- pnpm lint",
      "",
      "Rules:",
      "- Prefer smallest useful vertical slice.",
      "- Avoid premature abstractions.",
      "- Read context files first.",
      "- Work only inside allowed files.",
      "- Do not touch forbidden files.",
      "- Run verification before done.",
      "- Use focused checks during edits, then canonical task verification once on the committed final candidate. Do not separately repeat its aggregate checks; changes, failures, or missing evidence require fresh verification.",
      "",
    ].join("\n"),
  );
});

test("renderTaskPrompt preserves structured verification requirements", () => {
  const prompt = renderTaskPrompt(buildTaskPromptInput("codex", {
    ...TASK,
    verification: [
      {
        id: "smoke",
        type: "manual",
        required: true,
        environment: "live",
        profile: "trusted",
        instruction: "Check the deployed smoke path.",
        artifact: "smoke-report.md",
        evidence: "release URL",
      },
      {
        id: "smoke-new-contract",
        type: "manual",
        required: true,
        environment: "live",
        profile: "trusted",
        instruction: "Check the new evidence contract.",
        evidenceRef: "release-observer-url",
        summary: "Explain the observed release result.",
      },
      {
        id: "apk-lint",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        apkOperation: "lint",
      },
    ],
    verificationCommands: [],
  }, 1));

  assert.match(prompt, /Verification requirements:/);
  assert.match(prompt, /smoke \[required\] type=manual; environment=live; profile=trusted/);
  assert.match(prompt, /instruction=Check the deployed smoke path\.; artifact=smoke-report\.md; evidence=release URL/);
  assert.match(prompt, /smoke-new-contract \[required\] type=manual; environment=live; profile=trusted; instruction=Check the new evidence contract\.; evidenceRef=release-observer-url; summary=Explain the observed release result\./);
  assert.match(prompt, /apk-lint \[required\] type=automated; environment=local; profile=deterministic; apkOperation=lint \(read-only, current APK process\)/);
  assert.match(prompt, /Verification commands:\n/);
});

test("worker package and result round trips preserve role and provenance without vendor coupling", () => {
  const workerPackage = createWorkerPackage(TASK, buildTaskPromptInput("codex", TASK, 2).context, {
    role: "review",
    runId: "work-review-1",
    resourceId: "codex-frontier-main",
    baselineId: "baseline-1",
    candidateId: "candidate-1",
    worktreeId: "worktree-1",
  });
  const parsedPackage = parseWorkerPackage(serializeWorkerPackage(workerPackage));

  assert.deepEqual(parsedPackage, workerPackage);
  assert.equal(parsedPackage.role, "review");
  assert.equal(parsedPackage.provenance.resourceId, "codex-frontier-main");
  assert.equal("vendor" in parsedPackage, false);
  const workerResult = {
    protocol: "apk-worker-v1" as const,
    taskId: TASK.id,
    role: "review" as const,
    runId: "work-review-1",
    status: "changes_requested" as const,
    commitIds: ["abc123"],
    diffId: "diff-1",
    evidence: [{ id: "evidence-1", type: "review", result: "changes_requested", reference: "review record" }],
    reviewFindings: ["Inspect the rollback path."],
    reason: "Fixes are required before completion.",
    provenance: { resourceId: "codex-frontier-main", baselineId: "baseline-1", candidateId: "candidate-1", worktreeId: "worktree-1" },
  };

  assert.deepEqual(parseWorkerResult(serializeWorkerResult(workerResult)), workerResult);
  assert.throws(
    () => parseWorkerResult({ ...workerResult, status: "failed", reason: undefined }),
    /reason is required/,
  );
  assert.throws(
    () => parseWorkerResult({ ...workerResult, runId: "../unsafe-run" }),
    /compact identifier/,
  );
});

test("0394 self-report parsing is bounded, versioned and limited to implement and fix", () => {
  const base = { protocol: "apk-worker-v1", taskId: TASK.id, role: "implement", runId: "work-1", status: "completed" } as const;
  const report = { protocol: "apk-self-report-v1", criteria: ["Met by source.ts."], risks: ["Untested on Windows."], scope: [] };
  const parse = (selfReport: unknown, role = "implement", extra = {}) => parseWorkerResult({ ...base, role, selfReport, ...extra });
  assert.deepEqual(parseWorkerResult(base), base);
  const { scope, ...kept } = report;
  assert.deepEqual(scope, []);
  for (const role of ["implement", "fix"]) {
    const parsed = parse(report, role);
    assert.deepEqual(parsed.selfReport, kept);
    assert.deepEqual(parseWorkerResult(serializeWorkerResult(parsed)), parsed);
  }
  assert.deepEqual(parse(report, "fix", { status: "failed", reason: "Broken." }).selfReport, kept);
  for (const role of ["review", "verify"]) assert.throws(() => parse(report, role), /selfReport is only accepted|unsupported review verdict/);
  assert.throws(() => parse(report, "review", { status: "changes_requested", reason: "No." }), /cannot express a review verdict/);
  const full = Array.from({ length: 16 }, () => "x".repeat(320));
  assert.equal(parse({ protocol: report.protocol, risks: full }).selfReport?.risks?.length, 16);
  for (const [value, error] of [
    [null, /must be an object/], [[], /must be an object/], ["fine", /must be an object/],
    [{ risks: ["x"] }, /protocol must be apk-self-report-v1/],
    [{ ...report, protocol: "apk-self-report-v2" }, /protocol must be/],
    [{ ...report, verdict: "pass" }, /supports only/],
    [{ protocol: report.protocol }, /at least one entry/],
    [{ protocol: report.protocol, risks: [] }, /at least one entry/],
    [{ protocol: report.protocol, risks: "x" }, /must be an array/],
    [{ protocol: report.protocol, risks: [{ text: "x" }] }, /non-empty string/],
    [{ protocol: report.protocol, risks: [" "] }, /non-empty string/],
    [{ protocol: report.protocol, risks: ["a\nb"] }, /single-line/],
    [{ protocol: report.protocol, risks: ["a\u001b[2Jb"] }, /control characters/],
    [{ protocol: report.protocol, risks: ["a\u2028b"] }, /control characters/],
    [{ protocol: report.protocol, risks: ["a\u202eb"] }, /control characters/],
    [{ protocol: report.protocol, risks: ["x".repeat(321)] }, /at most 320/],
    [{ protocol: report.protocol, risks: [...full, "x"] }, /at most 16 items/],
    [{ protocol: report.protocol, risks: full, doubts: full, checks: full, criteria: full }, /total at most 16000/],
  ] as const) assert.throws(() => parse(value), error);
});

test("0394 prompt offers the optional self-report only when requested", () => {
  const input = buildTaskPromptInput("codex", TASK, 2);
  assert.doesNotMatch(renderTaskPrompt(input), /self-report/i);
  assert.equal(renderTaskPrompt({ ...input, selfReport: false }), renderTaskPrompt(input));
  assert.match(renderTaskPrompt({ ...input, selfReport: true }), /apk-self-report-v1[\s\S]*replaces neither verification nor an independent review/);
});

test("renderTaskPrompt consumes a budgeted context pack", () => {
  const prompt = renderTaskPrompt(buildTaskPromptInput("codex", {
    ...TASK,
    contextFiles: ["AGENTS.md", "docs/context-system.md"],
  }, 1, {
    budget: 8,
    availableFiles: [
      "AGENTS.md",
      "docs/project.md",
      "docs/scope.md",
      "docs/architecture.md",
      ".tasks/0014-add-prompt-command.md",
      "docs/task-system.md",
      "src/cli/commands/prompt.ts",
    ],
    fileSizes: {
      "AGENTS.md": 1,
      "docs/project.md": 1,
      "docs/scope.md": 1,
      "docs/architecture.md": 1,
      ".tasks/0014-add-prompt-command.md": 1,
      "docs/context-system.md": 1,
      "docs/task-system.md": 1,
      "src/cli/commands/prompt.ts": 2,
    },
    changedFiles: ["src/cli/commands/prompt.ts"],
  }));

  assert.match(prompt, /Context budget: 8 units/);
  assert.match(prompt, /Context estimated units: 8/);
  assert.match(prompt, /Context files:\n- AGENTS\.md/);
  assert.doesNotMatch(prompt, /Context diagnostics:/);
});

test("renderTaskPrompt includes populated correctness requirements only", () => {
  const prompt = renderTaskPrompt(buildTaskPromptInput("codex", {
    ...TASK,
    correctnessAssumptions: ["Input is normalized before processing."],
    invariants: ["Processed items are never duplicated."],
    requiredEvidence: ["Idempotency report"],
    reviewQuestions: ["What happens after a partial retry?"],
    counterexampleSearches: ["Search for duplicate delivery."],
  }, 1));

  assert.match(prompt, /Correctness requirements:/);
  assert.match(prompt, /Assumptions:\n- Input is normalized before processing\./);
  assert.match(prompt, /Invariants:\n- Processed items are never duplicated\./);
  assert.match(prompt, /Counterexample searches:\n- Search for duplicate delivery\./);

  const emptyPrompt = renderTaskPrompt(buildTaskPromptInput("codex", {
    ...TASK,
    correctnessAssumptions: [],
    invariants: [],
    requiredEvidence: [],
    reviewQuestions: [],
    counterexampleSearches: [],
  }, 1));
  assert.doesNotMatch(emptyPrompt, /Correctness requirements:/);
});

test("buildTaskPromptInput uses task metadata and available docs for level 2 context", () => {
  const input = buildTaskPromptInput("codex", {
    ...TASK,
    lane: "audit",
    scope: ["context", "scanner"],
    tags: ["testing"],
  }, 2, {
    availableFiles: [
      "docs/engineering/scanner-system.md",
      "docs/engineering/testing-strategy.md",
      "docs/product/requirements.md",
    ],
  });

  assert.deepEqual(input.context.files, [
    "AGENTS.md",
    "docs/project.md",
    "docs/scope.md",
    "docs/architecture.md",
    ".tasks/0014-add-prompt-command.md",
    "docs/decisions.md",
    "docs/engineering/scanner-system.md",
    "docs/engineering/testing-strategy.md",
    "docs/context-system.md",
    "docs/task-system.md",
  ]);
});

test("buildTaskPromptInput excludes operational files from level 3 context", () => {
  const input = buildTaskPromptInput("codex", {
    ...TASK,
    contextFiles: [
      ...TASK.contextFiles,
      ".agentic/agents.jsonl",
      ".tasks/.apk.lock",
    ],
    allowedFiles: [
      ...TASK.allowedFiles,
      ".agentic/runs.jsonl",
    ],
  }, 3);

  assert.equal(input.context.files.includes(".agentic/agents.jsonl"), false);
  assert.equal(input.context.files.includes(".agentic/runs.jsonl"), false);
  assert.equal(input.context.files.includes(".tasks/.apk.lock"), false);
});

test("buildTaskPromptInput includes mode guidance", () => {
  const prompt = renderTaskPrompt(buildTaskPromptInput("codex", {
    ...TASK,
    mode: "production",
  }, 1));

  assert.match(prompt, /- Prefer safer changes and stronger verification\./);
  assert.match(prompt, /- Document operational risks\./);
});

test("parsePromptAgent accepts supported agents", () => {
  assert.equal(parsePromptAgent("agents"), "agents");
  assert.equal(parsePromptAgent("claude"), "claude");
  assert.equal(parsePromptAgent("codex"), "codex");
  assert.equal(parsePromptAgent("gemini"), "gemini");
  assert.equal(parsePromptAgent("opencode"), "opencode");
  assert.equal(parsePromptAgent("cursor"), "cursor");
});

test("parsePromptAgent rejects unsupported agents", () => {
  assert.throws(
    () => parsePromptAgent("legacy"),
    (error: unknown) => {
      assert.ok(error instanceof PromptAgentError);
      assert.equal(
        error.message,
        "Unsupported prompt agent: legacy. Expected one of: agents, claude, codex, gemini, opencode, cursor.",
      );
      return true;
    },
  );
});

test("renderTaskPrompt carries the resolved human communication language without changing artifacts", () => {
  const prompt = renderTaskPrompt({
    ...buildTaskPromptInput("codex", TASK, 1),
    communicationLanguage: "ru",
  });

  assert.match(prompt, /Human communication language:/);
  assert.match(prompt, /Write human-facing prose .* in "ru"/);
  assert.match(prompt, /never translate or localize them/);
  assert.match(prompt, /does not change tracked repository artifacts/);
  assert.match(prompt, /src\/cli\/commands\/prompt\.ts/);
});

test("renderTaskPrompt omits language guidance when no language is resolved", () => {
  const prompt = renderTaskPrompt(buildTaskPromptInput("codex", TASK, 1));
  assert.doesNotMatch(prompt, /Human communication language:/);
});

test("0613-0467 prompt follows the same budget and bulk inspection retains plain paths", async () => {
  const directory = await mkdtemp(join(tmpdir(), "apk-prompt-"));
  try {
    const taskFile = ".tasks/0014-prompt.md";
    const task = { ...TASK, contextFiles: ["AGENTS.md", "docs/decisions.md", "docs/decisions.md"] };
    await mkdir(join(directory, ".tasks"));
    await mkdir(join(directory, "docs"));
    await writeFile(join(directory, taskFile), renderTaskMarkdown(task));
    await writeFile(join(directory, "docs/decisions.md"), "π".repeat(22839) + "\n");
    await writeFile(join(directory, "unused.bin"), Buffer.alloc(131072, 255));
    const plain = await buildTaskContextPack(directory, task, 3, { taskFile });
    const bulk = await inspectTasks(directory, { all: true, include: ["context"] });
    assert.equal(bulk.complete, true);
    assert.deepEqual(bulk.tasks[0].context, plain);
    for (const budget of [10, 13000]) {
      const options = { taskFile, budget };
      const input = await buildTaskPromptInputFromRepository(directory, "codex", task, 3, options);
      assert.deepEqual(input.context, await buildTaskContextPack(directory, task, 3, { ...options, includeModeGuidance: true }));
      assert.deepEqual(input.context.entries?.filter(entry => entry.path === "docs/decisions.md").map(row => row.units), [11420]);
      assert.equal(!!input.context.diagnostics, budget === 10);
      assert.ok(!input.context.files.includes("unused.bin"));
    }
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});
