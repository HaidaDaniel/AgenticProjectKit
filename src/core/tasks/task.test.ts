import { historicalCompletionFormats } from "./completion-format.js";
import { withDiagnosticSnapshot, type TaskDiagnosticSnapshot } from "./diagnostics.js";
import { writeAnalyticsSummary } from "../analytics/index.js";
import { readStatusSnapshot, summarizeStatus } from "../status/index.js";
import { buildAttentionView } from "../status/attention.js";
import type { ConfigReader } from "../config/file.js";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fsPromises, { appendFile, chmod, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, symlink, unlink, utimes, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { assertLifecycleSourceInventory, listLifecycleSources, readLifecycleDirectoryFiles, readLifecycleTextFiles } from "../repository/lifecycle-sources.js";
import { captureLifecycleSource, PRESERVED_LIFECYCLE_DIRECTORY, publishLifecycleSnapshot, serializePreservedLifecycle } from "../repository/lifecycle-preservation.js";
import { LIFECYCLE_REMOVAL_INTENT, publishLifecycleRemovalIntent, readLifecycleRemovalIntent } from "../repository/lifecycle-removal.js";
import { withLifecyclePublication } from "../repository/lifecycle-publication.js";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";
import { promisify } from "node:util";

import { DEFAULT_CONFIG, writeAgenticConfigFile } from "../config/index.js";
import { APK_OPERATIONAL_IGNORE_ENTRIES, initProject } from "../init/index.js";
import { startPerfSession } from "../perf/index.js";
import { withWorkerReviewLifecycleLock } from "../work/session.js";
import {
  registerAgent,
  listAgents,
  migrateAgentLogs,
  normalizeReasonText,
  readRunLog,
  readAuthoritativeRunLog,
  REASON_DISPLAY_LIMIT,
  REASON_STORAGE_LIMIT,
  summarizeReasonText,
} from "../agents/index.js";
import {
  renderTaskContext,
  selectTaskContext,
} from "../docs/context.js";
import {
  allTaskFiles,
  appendTaskEvidence,
  assessTaskReviews,
  archiveAllTasks,
  archiveTask,
  buildTaskDeps,
  buildTaskProvenance,
  buildTaskFileName,
  captureTaskBaseline,
  captureTaskEvidenceSubject,
  captureTaskScope,
  captureTaskCompletionCandidate,
  createTask,
  compareTaskEvidenceFreshness,
  diverseAssuranceContributingReviews,
  evaluateTaskCompletionGate,
  findTaskDependents,
  findTaskFile,
  getTaskVerification,
  inspectTaskPredecessorDag,
  listArchivedTaskFiles,
  listTaskFiles,
  listTaskReviews,
  listTaskHumanDecisions,
  recordTaskHumanDecision,
  type TaskHumanDecisionResult,
  loadTaskFile,
  nextTaskId,
  normalizeVerificationCommands,
  PACKAGED_DIST_CHECK_COMMAND,
  PACKAGED_DIST_CHECK_ID,
  packagedDistCheckCommand,
  isPackagedInputPath,
  mayIncludePackagedSource,
  packagedDistTaskContractBlockers,
  repositoryShipsCommittedDist,
  repositoryPackagedDistContract,
  taskPathPatternMayMatchDistOutput,
  parseTaskMarkdown,
  prepareTaskReview,
  recordTaskReview,
  renderTaskReviewPrompt,
  renderTaskReviewResult,
  renderTaskCompletionGate,
  renderTaskMarkdown,
  renderNextTask,
  renderTaskDeps,
  renderTaskEvidence,
  renderTaskPolicy,
  renderTaskProvenance,
  previewArchiveTask,
  previewArchiveTasks,
  readTaskEvidence,
  readTaskEvidenceWithSources,
  readTaskBaseline,
  listTaskChangedFilesSinceBaseline,
  readTaskBaselineDiagnostics,
  readTaskBaselineHistory,
  previewTaskContractAmendment,
  taskContractHash,
  taskContractSnapshot,
  listGitChangedFiles,
  renderTasksTable,
  resolveTaskPolicy,
  selectNextTask,
  TaskFormatError,
  TaskEvidenceFormatError,
  TASK_DECISION_TRUST_MODEL,
  TASK_EVIDENCE_PATH,
  TASK_EVIDENCE_LOCK_PATH,
  TASK_BASELINES_PATH,
  inspectLocalLock,
  recoverLocalLock,
  validForeignCompletionEvidence,
  validateTaskDependencies,
  verificationCommandIssue,
  planTaskVerification,
  verifyTask,
  verifyTaskFileScope,
  recordManualVerification,
  renderRecordManualVerificationResult,
  withLocalMutationLock,
  renderTaskVerifyResult,
  resolveMergePathAttribution,
  recordDogfoodResult,
  renderDogfoodPrompt,
  renderDogfoodResult,
  startDogfoodSession,
  writeTaskFile,
  proveTaskCompletionOwner,
  type TaskClaimBaseline,
  type ProjectTaskFile,
  type ProjectTask,
  type TaskEvidenceRecord,
  type LocalLockMetadata,
} from "./index.js";
import { createVerificationGuardianJournal, inspectVerificationGuardians, parseVerificationGuardianJournal, recordVerificationGuardian, VERIFICATION_PROCESS_RECEIPTS } from "./verification-processes.js";
import { PROCESS_START, type ProcessLiveness } from "./lock.js";
import { isGateEligibleEvidence } from "./gate.js";
import {
  appendVerificationRunRecord,
  readVerificationRunRecords,
  settleInterruptedVerificationRuns,
  startVerificationRun,
  TaskVerificationRunConflictError,
  VERIFICATION_RUNS_LOCK_PATH,
  VERIFICATION_RUNS_PATH,
} from "./verification-runs.js";
import {
  applyHistoricalReconciliation,
  previewHistoricalReconciliation,
  readTaskReconciliation,
  TASK_RECONCILIATIONS_PATH,
} from "./reconciliation.js";
import {
  classifyDuplicateTaskCompletions,
  inspectTaskClaim,
  readTaskRecoveries,
  recoverTaskClaim,
  TASK_RECOVERIES_PATH,
} from "./claim-recovery.js";
import { withCommonTaskLock } from "./common-lock.js";
import { acquireTaskReservation, branchReservationId, forceReleaseTaskReservation, readTaskReservation, rebindTaskReservation } from "../workspaces/reservations.js";
import { createWorkspace, listCommonGitWorktreeInventory, listWorkspaceStatuses, prepareWorkspace, preserveWorkspaceLifecycle, readAllWorkspaceRecords, removeWorkspace, workspaceRecordPath } from "../workspaces/index.js";
import { adoptWorkspace } from "../workspaces/adoption.js";
import {
  claimTask,
  blockTask,
  cancelTask,
  createStaleTaskLock,
  doneTask,
  releaseTask,
  reviewTask,
  startTaskEpoch,
} from "./workflow.js";
import { getTaskTemplate, resolveTaskTemplateType } from "../templates/task-templates.js";
import { syncAgentExports } from "../sync/index.js";
import { runTaskApkOperation, type TaskApkOperation } from "./apk-verification.js";
import { inspectArchiveGitSafety } from "./archive-git-safety.js";

const execFileAsync = promisify(execFile);

const TASK: ProjectTask = {
  id: "0007",
  title: "Add Task System",
  state: "todo",
  owner: "none",
  mode: "mvp",
  lane: "implementation",
  scope: ["tasks"],
  risk: "medium",
  parallel: true,
  dependsOn: ["0001", "0002"],
  tags: ["tasks", "parser"],
  goal: "Implement task file parsing and generation support.",
  contextFiles: ["AGENTS.md", "docs/task-system.md"],
  allowedFiles: ["src/core/tasks/**", "docs/progress.md"],
  forbiddenFiles: ["future task files"],
  steps: [
    "Define task parsing.",
    "Define task generation helpers.",
    "Add tests for format validation.",
  ],
  acceptanceCriteria: [
    "Task files can be parsed and generated consistently.",
    "The task format matches the documented contract.",
  ],
  verificationCommands: ["pnpm test"],
  documentationUpdates: ["Update docs/progress.md."],
  notes: ["Prefer explicit fields over inferred task metadata."],
};

// Track sibling checkouts per fixture, including those a test never receives
// because setup throws. Most fixtures only create the primary directory.
const fixturePaths = new Map<string, string[]>();

async function withTempDirectory(
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-task-"));
  const paths = [directory];
  fixturePaths.set(directory, paths);

  try {
    await run(directory);
  } finally {
    fixturePaths.delete(directory);
    await Promise.all(paths.map((path) => rm(path, {
      force: true,
      recursive: true,
      maxRetries: 5,
      retryDelay: 20,
    })));
  }
}

async function fastImportFixture(directory: string, records: string[]): Promise<void> {
  const child = spawn("git", ["fast-import", "--quiet"], { cwd: directory, stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => { stderr += chunk; });
  const finished = new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`git fast-import failed: ${stderr}`)));
  });
  child.stdin.end(`${records.join("\n")}\ndone\n`);
  await finished;
}

async function setupClaimedVerificationTask(
  directory: string,
  verification: NonNullable<ProjectTask["verification"]>,
  overrides: Partial<ProjectTask> = {},
): Promise<void> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await writeTaskFile(join(directory, ".tasks", "0007-integrity.md"), {
    ...TASK,
    state: "todo",
    owner: "none",
    risk: "low",
    dependsOn: [],
    allowedFiles: ["src/core/tasks/**"],
    forbiddenFiles: [],
    verificationCommands: [],
    verification,
    ...overrides,
  });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "codex", model: "gpt-5" });
  await registerAgent(directory, { id: "agent-b", developer: "bob", platform: "codex", model: "gpt-5" });
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
}

function testLockMetadata(overrides: Partial<LocalLockMetadata> = {}): LocalLockMetadata {
  return {
    schema: 1,
    ownerId: "owner-a",
    kind: "task-mutation",
    pid: 100,
    hostname: "test-host",
    processStart: "2026-01-01T00:00:00.000Z",
    created: "2026-01-01T00:00:01.000Z",
    ...overrides,
  };
}

test("renderTaskMarkdown emits the compact task shape", () => {
  assert.equal(
    renderTaskMarkdown(TASK),
    [
      "# Task 0007 - Add Task System",
      "",
      "State: todo",
      "Owner: none",
      "Mode: mvp",
      "Lane: implementation",
      "Scope: tasks",
      "Risk: medium",
      "Parallel: true",
      "Depends on: 0001,0002",
      "Tags: tasks,parser",
      "",
      "## Goal",
      "",
      "Implement task file parsing and generation support.",
      "",
      "## Context files",
      "",
      "- AGENTS.md",
      "- docs/task-system.md",
      "",
      "## Files allowed to edit",
      "",
      "- src/core/tasks/**",
      "- docs/progress.md",
      "",
      "## Files forbidden to edit",
      "",
      "- future task files",
      "",
      "## Steps",
      "",
      "1. Define task parsing.",
      "2. Define task generation helpers.",
      "3. Add tests for format validation.",
      "",
      "## Acceptance criteria",
      "",
      "- Task files can be parsed and generated consistently.",
      "- The task format matches the documented contract.",
      "",
      "## Verification commands",
      "",
      "- pnpm test",
      "",
      "## Documentation updates",
      "",
      "- Update docs/progress.md.",
      "",
      "## Notes",
      "",
      "- Prefer explicit fields over inferred task metadata.",
      "",
    ].join("\n"),
  );
});

test("parseTaskMarkdown reads rendered compact task files", () => {
  assert.deepEqual(parseTaskMarkdown(renderTaskMarkdown(TASK)), TASK);
  assert.deepEqual(getTaskVerification(TASK), normalizeVerificationCommands(["pnpm test"]));
});

test("numbered list sections survive parse and render round trip", () => {
  const rendered = renderTaskMarkdown({
    ...TASK,
    acceptanceCriteria: ["First criterion.", "Second criterion."],
  });
  const numbered = rendered
    .replace("- First criterion.\n", "1. First criterion.\n")
    .replace("- Second criterion.\n", "2. Second criterion.\n");

  const parsed = parseTaskMarkdown(numbered);
  assert.deepEqual(parsed.acceptanceCriteria, ["First criterion.", "Second criterion."]);

  const reparsed = parseTaskMarkdown(renderTaskMarkdown(parsed));
  assert.deepEqual(reparsed.acceptanceCriteria, ["First criterion.", "Second criterion."]);

  const bulletWithNumberedText = renderTaskMarkdown({
    ...TASK,
    acceptanceCriteria: ["1. literal text", "10. answer"],
  });
  assert.deepEqual(
    parseTaskMarkdown(bulletWithNumberedText).acceptanceCriteria,
    ["1. literal text", "10. answer"],
  );
});

test("prose list continuations round trip paragraphs, nested markers, and fenced code", () => {
  const task: ProjectTask = {
    ...TASK,
    acceptanceCriteria: [
      "First paragraph.\nIndented continuation with `inline code`, JSON {\"ok\":true}, and https://example.test.\n\nSecond paragraph.",
      "Parent item.\n- Nested item.\n  - Deeper nested item.\n```ts\nconst value = 1;\n```",
    ],
    correctnessAssumptions: ["The parser owns task Markdown.\nMutation paths preserve continuation text."],
    invariants: ["Steps remain separate.\nNested prose markers stay in their parent item."],
    requiredEvidence: ["Round-trip output.\n\nClaim-style mutation output."],
    reviewQuestions: ["Can a continuation disappear?\nWhat about a fenced block?"],
    counterexampleSearches: ["Search nested bullets.\n  - Search code-like content too."],
    documentationUpdates: ["Document the supported subset.\nInclude blank-line rules."],
    notes: ["Preserve this note.\nIts second line is part of the same item."],
  };

  const rendered = renderTaskMarkdown(task);
  assert.match(rendered, /- First paragraph\.\n  Indented continuation/);
  assert.match(rendered, /\n\n  Second paragraph\./);
  const parsed = parseTaskMarkdown(rendered);
  assert.deepEqual(parsed, task);
  assert.equal(renderTaskMarkdown(parsed), rendered);
});

test("prose list parsing keeps indented numbered and bullet peers separate", () => {
  const task: ProjectTask = {
    ...TASK,
    acceptanceCriteria: ["First item.\nContinuation.", "Second item."],
  };
  const markdown = renderTaskMarkdown(task).replace(
    "- First item.\n  Continuation.\n- Second item.",
    "  1. First item.\n    Continuation.\n\n\n  - Second item.",
  );

  assert.deepEqual(parseTaskMarkdown(markdown), task);
  assert.deepEqual(parseTaskMarkdown(markdown.replace("    Continuation.", "  \tContinuation.")), task);

  const prose = renderTaskMarkdown({ ...TASK, acceptanceCriteria: ["Item.\nContinuation."] });
  assert.throws(
    () => parseTaskMarkdown(prose.replace("- Item.\n  Continuation.", "- Item.\nContinuation.")),
    /unsupported continuation indentation/,
  );
  assert.throws(
    () => parseTaskMarkdown(prose.replace("- Item.\n  Continuation.", "- Item.\n\n\n  Continuation.")),
    /more than one blank line before a continuation/,
  );
});

test("path and verification lists reject continuation text", () => {
  const source = renderTaskMarkdown(TASK);
  const cases = [
    ["Context files", "- AGENTS.md"],
    ["Files allowed to edit", "- src/core/tasks/**"],
    ["Files forbidden to edit", "- future task files"],
  ] as const;

  for (const [section, item] of cases) {
    const malformed = source.replace(
      `## ${section}\n\n${item}`,
      `## ${section}\n\n${item}\n  continuation text`,
    );
    assert.notEqual(malformed, source, `${section} fixture must be changed`);
    assert.throws(
      () => parseTaskMarkdown(malformed),
      new RegExp(`Section "${section}".*single physical list line`),
    );
  }

  const structured = renderTaskMarkdown({
    ...TASK,
    verification: [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pnpm test",
    }],
  });
  const structuredLine = structured.match(/^(- `\{"id":"check".*`)$/m)?.[0];
  assert.ok(structuredLine);
  const multilineVerification = structured.replace(structuredLine, `${structuredLine}\n  continued JSON`);
  assert.throws(
    () => parseTaskMarkdown(multilineVerification),
    /Section "Verification".*single physical list line/,
  );

  assert.throws(
    () => renderTaskMarkdown({ ...TASK, allowedFiles: ["src/core/tasks/**\nsecond path"] }),
    /Files allowed to edit.*one physical list line/,
  );
});

test("legacy verification commands preserve indented command continuations", () => {
  const markdown = renderTaskMarkdown(TASK).replace(
    "## Verification commands\n\n- pnpm test",
    "## Verification commands\n\n- pnpm test\n  --runInBand",
  );
  const parsed = parseTaskMarkdown(markdown);

  assert.deepEqual(parsed.verificationCommands, ["pnpm test\n--runInBand"]);
  assert.deepEqual(parseTaskMarkdown(renderTaskMarkdown(parsed)), parsed);
  assert.match(verificationCommandIssue(parsed) ?? "", /check-1.*single-line/);
});

test("Steps keep their existing physical-line parser semantics", () => {
  const markdown = renderTaskMarkdown({ ...TASK, steps: ["First step.", "Second step."] })
    .replace("1. First step.\n2. Second step.", "1. First step.\n    continuation-like step\n2. Second step.");

  assert.deepEqual(parseTaskMarkdown(markdown).steps, [
    "First step.",
    "continuation-like step",
    "Second step.",
  ]);
});

test("plain legacy prose in a list section is preserved as one item", () => {
  const markdown = renderTaskMarkdown(TASK).replace(
    "## Notes\n\n- Prefer explicit fields over inferred task metadata.",
    "## Notes\n\nNone.",
  );
  const parsed = parseTaskMarkdown(markdown);

  assert.deepEqual(parsed.notes, ["None."]);
  assert.match(renderTaskMarkdown(parsed), /## Notes\n\n- None\./);
});

test("unsupported task section headings fail parsing and mutation without changing task bytes", async () => {
  const heading = "## implementation detail\n\nThis contract text must not be discarded.";
  const source = `${renderTaskMarkdown(TASK)}\n${heading}\n`;
  assert.throws(() => parseTaskMarkdown(source), /Unsupported task section heading/);

  const tabSeparatedHeading = renderTaskMarkdown(TASK).replace(
    "## Goal\n\n",
    "##\timplementation detail\n\n- This text precedes the first supported section.\n\n## Goal\n\n",
  );
  assert.throws(() => parseTaskMarkdown(tabSeparatedHeading), /Unsupported task section heading/);

  const repeatedSection = renderTaskMarkdown(TASK).replace(
    "## Notes\n\n",
    "## Goal\n\nThis duplicate section must not replace the original Goal.\n\n## Notes\n\n",
  );
  assert.throws(() => parseTaskMarkdown(repeatedSection), /Duplicate task section heading/);

  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const original = await readFile(taskPath, "utf8");
    const malformed = `${original}\n${heading}\n`;
    await writeFile(taskPath, malformed, "utf8");

    await assert.rejects(
      () => claimTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
      }),
      /Unsupported task section heading/,
    );
    assert.equal(await readFile(taskPath, "utf8"), malformed);

    const tabMalformed = original.replace(
      "## Goal\n\n",
      "##\timplementation detail\n\n- This text precedes the first supported section.\n\n## Goal\n\n",
    );
    await writeFile(taskPath, tabMalformed, "utf8");
    await assert.rejects(
      () => claimTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
      }),
      /Unsupported task section heading/,
    );
    assert.equal(await readFile(taskPath, "utf8"), tabMalformed);
  });
});

test("structured verification survives canonical task round trip", () => {
  const task: ProjectTask = {
    ...TASK,
    verification: [
      {
        id: "unit-tests",
        type: "automated",
        required: true,
        environment: "ci",
        profile: "deterministic",
        command: "pnpm test",
        artifact: "reports/test.xml",
      },
      {
        id: "live-check",
        type: "manual",
        required: false,
        environment: "live",
        profile: "trusted",
        instruction: "Confirm the production smoke check.",
        evidenceRef: "link or incident id",
        summary: "Confirm the exact candidate and capture the incident if the smoke check fails.",
      },
    ],
    verificationCommands: ["pnpm test"],
  };

  const rendered = renderTaskMarkdown(task);
  assert.match(rendered, /## Verification/);
  assert.doesNotMatch(rendered, /## Verification commands/);
  assert.deepEqual(parseTaskMarkdown(rendered), task);
});

test("legacy evidence aliases round trip and incompatible aliases fail clearly", () => {
  const legacy: ProjectTask = {
    ...TASK,
    verification: [{
      id: "legacy-evidence",
      type: "manual",
      required: true,
      environment: "live",
      profile: "trusted",
      instruction: "Inspect the release.",
      evidence: "legacy locator",
    }],
    verificationCommands: [],
  };
  assert.deepEqual(parseTaskMarkdown(renderTaskMarkdown(legacy)), legacy);

  assert.throws(
    () => parseTaskMarkdown(renderTaskMarkdown({
      ...legacy,
      verification: [{ ...legacy.verification![0], evidenceRef: "new locator" }],
    })),
    /evidence and evidenceRef are incompatible aliases.*summary or Notes/,
  );
});

test("optional correctness contract survives canonical round trip without legacy noise", () => {
  const task: ProjectTask = {
    ...TASK,
    correctnessAssumptions: ["Inputs are normalized."],
    invariants: ["No item is processed twice."],
    requiredEvidence: ["Idempotency report"],
    reviewQuestions: ["What if delivery is duplicated?"],
    counterexampleSearches: ["Search retry and timeout paths."],
  };
  const rendered = renderTaskMarkdown(task);
  assert.match(rendered, /## Correctness assumptions/);
  assert.match(rendered, /## Counterexample searches/);
  assert.deepEqual(parseTaskMarkdown(rendered), task);

  const legacy = renderTaskMarkdown(TASK);
  assert.doesNotMatch(legacy, /## Correctness assumptions/);
  assert.doesNotMatch(legacy, /## Review questions/);
});

test("typed task metadata survives round trip and maps to policy tags", () => {
  const task: ProjectTask = {
    ...TASK,
    type: "async-worker",
    tags: [],
  };

  assert.match(renderTaskMarkdown(task), /Type: async-worker/);
  assert.deepEqual(parseTaskMarkdown(renderTaskMarkdown(task)), task);

  const policy = resolveTaskPolicy(task);
  assert.deepEqual(policy.classifications, ["async", "worker"]);
  assert.equal(policy.requirements.independentReview, true);
  assert.deepEqual(policy.requirements.evidenceCategories, ["report"]);
});

test("bugfix template defaults enforce repro-first sequencing and honest limits", () => {
  const template = getTaskTemplate("bugfix");
  const steps = template.steps.join("\n");

  assert.match(steps, /Capture a failing signal first/);
  assert.ok(
    steps.indexOf("Capture a failing signal") < steps.lastIndexOf("Implement the smallest safe fix"),
    "failing-signal attempt must precede the fix",
  );
  assert.match(steps, /Minimize the reproducer/);
  assert.match(steps, /competing hypotheses/i);
  assert.match(steps, /bounded instrumentation/);
  assert.match(steps, /regression protection/);
  assert.match(template.acceptanceCriteria.join("\n"), /reproduction limits/);
  assert.match(template.correctnessAssumptions?.join("\n") ?? "", /do not establish root cause/);
  assert.match(template.invariants?.join("\n") ?? "", /No forced red test/);
  assert.match(template.requiredEvidence?.join("\n") ?? "", /best-effort observation/);
  assert.match(template.reviewQuestions?.join("\n") ?? "", /hypotheses distinguished from proven root cause/);
  assert.match(template.notes.join("\n"), /not a forced completion gate/);
  assert.equal(template.risk, "medium");
  assert.equal(resolveTaskTemplateType("bugfix"), "bugfix");
});

test("audit template uses the stable builtin for read-only APK lint and keeps audit explicit", () => {
  const checks = getTaskTemplate("audit").verification;
  const apkLint = checks.find((check) => check.id === "apk-lint");
  const audit = checks.find((check) => check.id === "audit");

  assert.equal(apkLint?.apkOperation, "lint");
  assert.equal(apkLint?.command, undefined);
  assert.equal(audit?.command, "node dist/cli/index.js audit");
  assert.equal(audit?.apkOperation, undefined);
});

test("domain templates combine regression execution and required report without duplicate suites", () => {
  for (const type of ["migration", "async-worker", "provider-integration", "security"] as const) {
    const template = getTaskTemplate(type);
    assert.equal(template.verification.length, 1, type);
    const check = template.verification[0];
    assert.equal(check.type, "automated");
    assert.equal(check.required, true);
    assert.equal(check.profile, "report");
    assert.ok(check.artifact);
    assert.match(template.notes.join("\n"), /execute the relevant tests and produce the declared artifact/);
    const task = { ...TASK, type, risk: template.risk, tags: template.tags, verification: template.verification, verificationCommands: [] };
    assert.ok(resolveTaskPolicy(task).requirements.evidenceCategories.includes("report"));
    assert.deepEqual(parseTaskMarkdown(renderTaskMarkdown(task)).verification, template.verification);
  }
});

test("docs templates avoid application suites while retaining runnable contract checks", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "README.md"), "# Documentation\n");
    const template = getTaskTemplate("docs");
    assert.deepEqual(template.verification.map((check) => check.apkOperation), ["lint"]);
    assert.ok(template.verification.every((check) => check.required && !check.command));
    const created = await createTask(directory, ".tasks", {
      ...TASK, dependsOn: [], contextFiles: ["README.md"], forbiddenFiles: [], verificationCommands: [],
      title: "Clarify Python documentation",
      scope: ["docs"], allowedFiles: ["README.md"], verification: template.verification,
      mode: template.mode, risk: template.risk, type: "docs",
    });
    const { task } = await loadTaskFile(join(directory, created.path));
    assert.equal(getTaskVerification(task)[0]?.apkOperation, "lint");
    assert.deepEqual(task.verificationCommands, []);
    assert.deepEqual(resolveTaskPolicy(task).blockers, []);
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await writeFile(join(directory, ".gitignore"), ".agentic/\n");
    const synced = await syncAgentExports(directory, { write: true });
    await git("init", "--quiet");
    await git("add", created.path, "README.md", ".gitignore", ...synced.written);
    await git("-c", "user.name=APK", "-c", "user.email=apk@example.test", "commit", "--quiet", "-m", "Docs fixture");
    await registerAgent(directory, { id: "docs-owner", platform: "codex", model: "test" });
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: task.id, owner: "docs-owner" };
    await claimTask(options);
    await writeFile(join(directory, "README.md"), "# Documentation\n\nClarified docs.\n");
    await git("add", "README.md");
    await git("-c", "user.name=APK", "-c", "user.email=apk@example.test", "commit", "--quiet", "-m", "Clarify docs");
    const missing = await evaluateTaskCompletionGate(options);
    assert.equal(missing.passed, false);
    assert.ok(missing.verification.some((check) => check.result === "missing"));
    const verified = await verifyTask({
      ...options,
      runCommand: async () => { throw new Error("Docs verification must not run application shell tests"); },
    });
    assert.equal(verified.passed, true, JSON.stringify({ diagnostics: verified.diagnostics, checks: verified.checkResults }));
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.passed, true, gate.blockers.join("; "));
    await doneTask(options);
    assert.equal((await loadTaskFile(join(directory, created.path))).task.state, "done");
    assert.match(template.notes.join("\n"), /host repository's documentation\/link\/example checks/);
    assert.match(getTaskTemplate("migration").notes.join("\n"), /non-overlapping final set/);
  });
});

test("automated policy recognizes required builtins but rejects optional and unknown operations", () => {
  const template = getTaskTemplate("docs");
  const task = { ...TASK, risk: template.risk, tags: template.tags, type: template.type, verification: template.verification, verificationCommands: [] };
  assert.deepEqual(resolveTaskPolicy(task).blockers, []);
  for (const check of [
    { ...template.verification[0], required: false },
    { ...template.verification[0], apkOperation: "audit" as TaskApkOperation },
    { ...template.verification[0], apkOperation: undefined },
  ]) {
    assert.ok(resolveTaskPolicy({ ...task, verification: [check] }).blockers.includes("Declare at least one required automated verification check."));
  }
});

test("release template defaults order pre-tag evidence before the immutable tag and separate post-tag evidence", () => {
  const template = getTaskTemplate("release");
  const steps = template.steps.join("\n");
  const acceptance = template.acceptanceCriteria.join("\n");
  const invariants = template.invariants?.join("\n") ?? "";

  assert.match(steps, /PRE-TAG criterion/i);
  assert.match(steps, /exact-SHA hosted CI/i);
  assert.match(steps, /exact candidate SHA\/tree/i);
  assert.ok(
    steps.search(/PRE-TAG criterion/i) < steps.search(/Create the annotated tag/i),
    "pre-tag criteria must be observed before tag creation",
  );
  assert.ok(
    steps.search(/exact-SHA hosted CI/i) < steps.search(/Create the annotated tag/i),
    "exact-SHA hosted CI must be observed before tag creation",
  );
  assert.match(steps, /POST-TAG checks separately/i);
  assert.match(steps, /never backfilled into the release-note file committed inside the tag/i);
  assert.match(acceptance, /all existing tags remain untouched/i);
  assert.match(acceptance, /exact-SHA hosted CI/i);
  assert.match(acceptance, /never moved or rewritten/i);
  assert.match(acceptance, /only pre-tag-knowable facts/i);
  assert.match(invariants, /temporally distinct and never conflated/i);
  assert.match(template.correctnessAssumptions?.join("\n") ?? "", /cannot contain its own commit SHA/i);
  assert.match(template.reviewQuestions?.join("\n") ?? "", /actually run against the exact candidate SHA before tag publication/i);
  assert.match(template.counterexampleSearches?.join("\n") ?? "", /claimed pre-tag/i);
  assert.equal(template.tags.includes("release"), true);
  const releaseSmoke = template.verification.find((check) => check.id === "release-smoke");
  assert.equal(releaseSmoke?.evidenceRef, "release URL, CI run, tag object, or release id");
  assert.equal(releaseSmoke?.evidence, undefined);
});

test("task policy applies deterministic risk defaults", () => {
  const low = resolveTaskPolicy({
    ...TASK,
    risk: "low",
    tags: ["docs"],
  });
  assert.equal(low.requirements.automatedVerification, true);
  assert.equal(low.requirements.scope, false);
  assert.equal(low.requirements.independentReview, false);
  assert.equal(low.requirements.reviewLevel, "none");
  assert.equal(low.requirements.assurance, "none");
  assert.deepEqual(low.blockers, []);

  const medium = resolveTaskPolicy(TASK);
  assert.equal(medium.requirements.automatedVerification, true);
  assert.equal(medium.requirements.scope, true);
  assert.equal(medium.requirements.independentReview, false);
  assert.equal(medium.requirements.reviewLevel, "none");
  assert.equal(medium.requirements.assurance, "self-check");
  assert.equal(medium.requirements.evidenceRequired, false);
  assert.deepEqual(medium.blockers, []);
});

test("committed-dist task contract classifies packaged source and copied assets deterministically", async () => {
  assert.equal(isPackagedInputPath("src/cli/index.ts"), true);
  assert.equal(isPackagedInputPath("src/core/templates/minimal-docs/product-requirements.md.hbs"), true);
  assert.equal(isPackagedInputPath("src/core/tasks/unpackaged-template.hbs"), false);
  assert.equal(isPackagedInputPath("src/cli/cli.test.ts"), false);
  assert.equal(isPackagedInputPath("docs/task-system.md"), false);
  assert.equal(mayIncludePackagedSource("src/core/tasks/*.ts"), true);
  assert.equal(mayIncludePackagedSource("src/**/*.test.ts"), false);
  assert.equal(mayIncludePackagedSource("src/core/templates/**/*.hbs"), true);
  assert.equal(mayIncludePackagedSource("src/**/*.hbs"), true);
  assert.equal(mayIncludePackagedSource("src/core/**/*.hbs"), true);
  assert.equal(mayIncludePackagedSource("src/core/tasks/**/*.hbs"), false);
  assert.equal(mayIncludePackagedSource("docs/**"), false);
  assert.equal(taskPathPatternMayMatchDistOutput("dist/core/tasks/**"), true);
  assert.equal(taskPathPatternMayMatchDistOutput("d*/**"), true);
  assert.equal(taskPathPatternMayMatchDistOutput("docs/**"), false);
  assert.equal(taskPathPatternMayMatchDistOutput("dist"), false);

  await withTempDirectory(async (directory) => {
    assert.equal(await repositoryShipsCommittedDist(directory), false);
    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist"],
      packageManager: "pnpm@10.28.1",
      scripts: { build: "tsc" },
    }), "utf8");
    assert.equal(await repositoryShipsCommittedDist(directory), true);
    assert.deepEqual(await repositoryPackagedDistContract(directory), {
      shipsCommittedDist: true,
      buildScriptAvailable: true,
      buildCommand: "pnpm build",
      checkCommand: PACKAGED_DIST_CHECK_COMMAND,
    });

    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist"],
      packageManager: "npm@10.0.0",
      scripts: { build: "tsc" },
    }), "utf8");
    const npmContract = await repositoryPackagedDistContract(directory);
    assert.equal(npmContract.shipsCommittedDist, true);
    assert.equal(npmContract.checkCommand, packagedDistCheckCommand("npm run build"));

    await writeFile(join(directory, "package.json"), JSON.stringify({ files: ["dist"] }), "utf8");
    const missingBuild = await repositoryPackagedDistContract(directory);
    assert.equal(missingBuild.shipsCommittedDist, true);
    assert.equal(missingBuild.buildScriptAvailable, false);

    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist"],
      scripts: { build: "tsc" },
    }), "utf8");
    const missingManager = await repositoryPackagedDistContract(directory);
    assert.equal(missingManager.shipsCommittedDist, true);
    assert.equal(missingManager.checkCommand, undefined);

    await writeFile(join(directory, "package-lock.json"), "{}\n", "utf8");
    const lockfileManager = await repositoryPackagedDistContract(directory);
    assert.equal(lockfileManager.checkCommand, packagedDistCheckCommand("npm run build"));
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
    const ambiguousManager = await repositoryPackagedDistContract(directory);
    assert.equal(ambiguousManager.shipsCommittedDist, true);
    assert.equal(ambiguousManager.checkCommand, undefined);
  });

  const sourceTask: ProjectTask = {
    ...TASK,
    state: "doing",
    allowedFiles: ["src/core/init/index.ts", "dist/**"],
    verificationCommands: [],
    verification: [{
      id: PACKAGED_DIST_CHECK_ID,
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: PACKAGED_DIST_CHECK_COMMAND,
    }],
  };
  assert.deepEqual(packagedDistTaskContractBlockers(sourceTask), []);

  const docsTask = { ...sourceTask, allowedFiles: ["docs/task-system.md"], verification: [] };
  assert.deepEqual(packagedDistTaskContractBlockers(docsTask), []);

  const contradictory = {
    ...sourceTask,
    allowedFiles: ["src/core/init/index.ts"],
    forbiddenFiles: ["dist/core/tasks/**"],
    verification: [{
      id: "tests",
      type: "automated" as const,
      required: true,
      environment: "local" as const,
      profile: "deterministic" as const,
      command: "pnpm test",
    }],
  };
  assert.equal(packagedDistTaskContractBlockers(contradictory).length, 2);
});

test("package payload detection covers broad files globs, published entrypoints, and invalid metadata", async () => {
  await withTempDirectory(async (directory) => {
    const manifest = {
      packageManager: "npm@10.0.0",
      scripts: { build: "tsc" },
    };
    await writeFile(join(directory, "package.json"), JSON.stringify({ ...manifest, files: ["*"] }), "utf8");
    const broadGlob = await repositoryPackagedDistContract(directory);
    assert.equal(broadGlob.shipsCommittedDist, true);
    assert.equal(broadGlob.checkCommand, packagedDistCheckCommand("npm run build"));

    await writeFile(join(directory, "package.json"), JSON.stringify({
      ...manifest,
      files: ["README.md"],
      main: "./dist/cli/index.js",
    }), "utf8");
    assert.equal((await repositoryPackagedDistContract(directory)).shipsCommittedDist, true);

    await writeFile(join(directory, "package.json"), JSON.stringify({
      ...manifest,
      files: ["README.md"],
      bin: { apk: "dist/cli/index.js" },
    }), "utf8");
    assert.equal((await repositoryPackagedDistContract(directory)).shipsCommittedDist, true);

    await writeFile(join(directory, "package.json"), JSON.stringify({
      ...manifest,
      files: ["README.md"],
      directories: { bin: "dist/cli" },
    }), "utf8");
    assert.equal((await repositoryPackagedDistContract(directory)).shipsCommittedDist, true);

    await mkdir(join(directory, "dist"));
    await writeFile(join(directory, "package.json"), JSON.stringify(manifest), "utf8");
    assert.equal((await repositoryPackagedDistContract(directory)).shipsCommittedDist, true);

    await writeFile(join(directory, "package.json"), JSON.stringify({ ...manifest, files: ["README.md"] }), "utf8");
    assert.equal((await repositoryPackagedDistContract(directory)).shipsCommittedDist, false);

    await writeFile(join(directory, "package.json"), "{ invalid json", "utf8");
    const malformed = await repositoryPackagedDistContract(directory);
    assert.equal(malformed.shipsCommittedDist, true);
    assert.equal(malformed.buildScriptAvailable, false);
  });
});

test("review fields are a coherent projection of canonical assurance", () => {
  const low = resolveTaskPolicy({ ...TASK, risk: "low", tags: ["docs"] });
  assert.equal(low.requirements.assurance, "none");
  assert.equal(low.requirements.independentReview, false);
  assert.equal(low.requirements.reviewLevel, "none");

  const medium = resolveTaskPolicy({ ...TASK, risk: "medium", tags: ["docs"] });
  assert.equal(medium.requirements.assurance, "self-check");
  assert.equal(medium.requirements.independentReview, false);
  assert.equal(medium.requirements.reviewLevel, "none");
  assert.deepEqual(medium.requirements.reviewBudget, {
    maxReviewPasses: 8,
    maxFrontierReviewPasses: 1,
    maxFrontierRuns: 1,
    paidEscalation: false,
  });

  const high = resolveTaskPolicy({ ...TASK, risk: "high", tags: ["docs"] });
  assert.equal(high.requirements.assurance, "fresh-context");
  assert.equal(high.requirements.independentReview, true);
  assert.equal(high.requirements.reviewLevel, "lightweight");

  const critical = resolveTaskPolicy({ ...TASK, risk: "critical", tags: ["docs"] });
  assert.equal(critical.requirements.assurance, "independent");
  assert.equal(critical.requirements.independentReview, true);
  assert.equal(critical.requirements.reviewLevel, "independent");
});

test("escalation triggers raise canonical assurance and the review projection", () => {
  const medium = (tags: string[]) => resolveTaskPolicy({ ...TASK, risk: "medium", tags });

  const security = medium(["security"]);
  assert.equal(security.requirements.assurance, "independent");
  assert.equal(security.requirements.independentReview, true);
  assert.equal(security.requirements.reviewLevel, "independent");

  const migration = medium(["migration"]);
  assert.equal(migration.requirements.assurance, "fresh-context");
  assert.equal(migration.requirements.independentReview, true);
  assert.equal(migration.requirements.reviewLevel, "lightweight");

  const asyncTag = medium(["async"]);
  assert.equal(asyncTag.requirements.assurance, "fresh-context");
  assert.equal(asyncTag.requirements.independentReview, true);

  const workerType = resolveTaskPolicy({ ...TASK, risk: "medium", tags: [], type: "async-worker" });
  assert.equal(workerType.requirements.assurance, "fresh-context");
  assert.equal(workerType.requirements.independentReview, true);

  const integration = medium(["integration"]);
  assert.equal(integration.requirements.assurance, "independent");
  assert.equal(integration.requirements.independentReview, true);
});

test("task policy raises assurance for every safety-verdict category without task-specific rules", () => {
  const medium = (tags: string[]) => resolveTaskPolicy({ ...TASK, risk: "medium", tags });
  const categories = [
    ["diagnostics", "containment"],
    ["provenance"],
    ["authorization"],
    ["diagnostics", "gitignore"],
    ["security-verdict"],
    ["safety-diagnostic"],
    ["security-diagnostic"],
    ["diagnostics", "gate"],
    ["diagnostics", "verdict"],
    ["diagnostics", "safety"],
  ];

  for (const tags of categories) {
    const policy = medium(tags);
    assert.equal(policy.requirements.assurance, "independent", tags.join(","));
    assert.equal(policy.requirements.independentReview, true, tags.join(","));
    assert.equal(policy.requirements.reviewLevel, "independent", tags.join(","));
    assert.ok(
      policy.requirements.assuranceTriggers?.some((trigger) => trigger.id === "safety-verdict" || trigger.id === "security-auth"),
      `policy must explain the safety assurance trigger for ${tags.join(",")}`,
    );
  }

  const ordinaryDocs = medium(["docs"]);
  assert.equal(ordinaryDocs.requirements.assurance, "self-check");
  assert.equal(ordinaryDocs.requirements.independentReview, false);
});

test("task policy requires declared high-risk evidence and explains tags", () => {
  const high = resolveTaskPolicy({
    ...TASK,
    risk: "high",
    tags: ["security"],
  });
  assert.equal(high.requirements.evidenceRequired, true);
  assert.ok(high.blockers.some((blocker) => blocker.includes("evidence category")));
  assert.equal(high.requirements.independentReview, true);
  assert.equal(high.requirements.reviewLevel, "independent");
  assert.equal(high.requirements.assurance, "independent");

  const release = resolveTaskPolicy({
    ...TASK,
    risk: "low",
    tags: ["release"],
    verification: [
      {
        id: "release-report",
        type: "automated",
        required: true,
        environment: "local",
        profile: "report",
        command: "pnpm test",
        artifact: "reports/release.json",
      },
      {
        id: "live-smoke",
        type: "manual",
        required: true,
        environment: "live",
        profile: "trusted",
        instruction: "Check the deployed release.",
        evidence: "release URL",
      },
    ],
  });
  assert.deepEqual(release.requirements.evidenceCategories, ["live", "report"]);
  assert.deepEqual(release.declaredEvidenceCategories, ["artifact", "evidence", "live", "report"]);
  assert.deepEqual(release.blockers, []);
  assert.equal(release.requirements.assurance, "independent");
  assert.match(renderTaskPolicy(release), /independent review: independent/);
});

test("benchmark templates explicitly declare a satisfiable benchmark evidence category", () => {
  const template = getTaskTemplate("benchmark");
  const benchmark = {
    ...TASK,
    type: "benchmark",
    risk: "high" as const,
    tags: [],
    verification: template.verification,
    verificationCommands: [],
  };
  const policy = resolveTaskPolicy(benchmark);

  assert.deepEqual(policy.requirements.evidenceCategories, ["benchmark"]);
  assert.deepEqual(policy.declaredEvidenceCategories, ["benchmark"]);
  assert.deepEqual(policy.blockers, []);
  assert.ok(policy.reasons.some((reason) => reason.includes("benchmark-run") && reason.includes("benchmark evidence")));
  assert.match(renderTaskPolicy(policy), /Declared evidence: benchmark/);
  assert.match(renderTaskPolicy(policy), /benchmark-run explicitly declares benchmark evidence/);
  assert.equal(parseTaskMarkdown(renderTaskMarkdown(benchmark)).verification?.[0].evidenceType, "benchmark");
});

test("ordinary benchmark task verification preserves the v0.4.6 unsatisfiable-category reproducer", () => {
  const policy = resolveTaskPolicy({
    ...TASK,
    type: "benchmark",
    risk: "low",
    tags: [],
    verificationCommands: [],
    verification: [{
      id: "ordinary-tests",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pnpm test",
    }],
  });

  assert.deepEqual(policy.requirements.evidenceCategories, ["benchmark"]);
  assert.deepEqual(policy.declaredEvidenceCategories, []);
  assert.ok(policy.blockers.some((blocker) => blocker === "Evidence category benchmark is required but not declared."));
});

test("benchmark evidence declarations reject unsupported types and non-automated environments", () => {
  for (const check of [
    { id: "bad-type", type: "automated", required: true, environment: "local", profile: "report", command: "pnpm test", evidenceType: "report" },
    { id: "manual", type: "manual", required: true, environment: "local", profile: "report", instruction: "Measure it.", evidenceType: "benchmark" },
    { id: "ci", type: "automated", required: true, environment: "ci", profile: "report", command: "pnpm benchmark", evidenceType: "benchmark" },
  ]) {
    assert.throws(
      () => parseTaskMarkdown(renderTaskMarkdown({ ...TASK, verification: [check as NonNullable<ProjectTask["verification"]>[number]], verificationCommands: [] })),
      TaskFormatError,
    );
  }
});

test("read-only APK operation checks round-trip and reject shell coupling", () => {
  const task = {
    ...TASK,
    verification: [{
      id: "apk-lint",
      type: "automated" as const,
      required: true,
      environment: "local" as const,
      profile: "deterministic" as const,
      apkOperation: "lint" as const,
    }],
    verificationCommands: [],
  };

  const parsed = parseTaskMarkdown(renderTaskMarkdown(task));
  assert.deepEqual(parsed.verification, task.verification);
  assert.throws(
    () => parseTaskMarkdown(renderTaskMarkdown({
      ...TASK,
      verification: [{ ...task.verification[0], command: "pnpm exec apk lint --json" }],
      verificationCommands: [],
    })),
    /command and apkOperation are mutually exclusive/,
  );
  assert.throws(
    () => parseTaskMarkdown(renderTaskMarkdown({
      ...TASK,
      verification: [{ ...task.verification[0], apkOperation: "audit" as "lint" }],
      verificationCommands: [],
    })),
    /apkOperation must be one of/,
  );
});

test("builtin APK verification runs without shell commands and records resolved identity", async () => {
  await withTempDirectory(async (directory) => {
    const task = {
      ...TASK,
      verification: [{
        id: "apk-status",
        type: "automated" as const,
        required: true,
        environment: "local" as const,
        profile: "deterministic" as const,
        apkOperation: "status" as const,
      }],
      verificationCommands: [],
    };
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), task);

    let receivedOperation: string | undefined;
    let shellCalled = false;
    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      runCommand: async () => {
        shellCalled = true;
        return 1;
      },
      runApkOperation: async (_rootDirectory, operation) => {
        receivedOperation = operation;
        return { exitCode: 0, resolvedApkIdentity: "apk-current-process" };
      },
    });

    assert.equal(result.passed, true);
    assert.equal(receivedOperation, "status");
    assert.equal(shellCalled, false);
    assert.deepEqual(result.commandsRun, [{
      command: "builtin:apk/status",
      exitCode: 0,
      apkOperation: "status",
      resolvedApkIdentity: "apk-current-process",
    }]);
    assert.equal(result.checkResults[0]?.resolvedApkIdentity, "apk-current-process");
    const evidence = await readTaskEvidence(directory, "0007");
    assert.equal(evidence[0]?.apkOperation, "status");
    assert.equal(evidence[0]?.resolvedApkIdentity, "apk-current-process");
  });
});

async function expectedApkIdentity(): Promise<string> {
  // The compiled test runner copies the package manifest beside dist/.
  const manifest = new URL("../../../package.json", import.meta.url);
  const { name, version } = JSON.parse(await readFile(manifest, "utf8")) as { name: string; version: string };
  assert.equal(name, "agentic-project-kit");
  assert.match(version, /^\d+\.\d+\.\d+(?:\+[a-d])?$/);
  return `${name}@${version}:current-process`;
}

test("default APK operation resolver is path-independent and read-only", async () => {
  await withTempDirectory(async (directory) => {
    const spacedDirectory = join(directory, "repository with spaces");
    await mkdir(spacedDirectory, { recursive: true });
    const before = await readdir(spacedDirectory);
    const result = await runTaskApkOperation(spacedDirectory, "status");
    const after = await readdir(spacedDirectory);

    assert.equal(result.exitCode, 0);
    assert.equal(result.resolvedApkIdentity, await expectedApkIdentity());
    assert.deepEqual(after, before);
  });
});

test("builtin APK operations ignore unavailable launchers, shims, and spaced roots", async () => {
  await withTempDirectory(async (directory) => {
    const spacedRoot = join(directory, "repository with spaces");
    const shimDirectory = join(directory, "Windows launcher shim with spaces");
    await mkdir(spacedRoot, { recursive: true });
    await mkdir(shimDirectory, { recursive: true });
    await writeFile(join(shimDirectory, "apkit.cmd"), "@echo off\r\necho unexpected > shim-used\r\n", "utf8");
    await writeFile(join(shimDirectory, "apkit.ps1"), "Set-Content shim-used unexpected\n", "utf8");
    const expectedIdentity = await expectedApkIdentity();
    const originalPath = process.env.PATH;
    process.env.PATH = shimDirectory;

    try {
      for (const operation of ["lint", "doctor", "sync-check", "status"] as const) {
        const result = await runTaskApkOperation(spacedRoot, operation);
        assert.equal(result.resolvedApkIdentity, expectedIdentity);
        assert.equal(typeof result.exitCode, "number");
      }
    } finally {
      if (originalPath === undefined) {
        delete process.env.PATH;
      } else {
        process.env.PATH = originalPath;
      }
    }

    assert.deepEqual(await readdir(spacedRoot), []);
    assert.deepEqual((await readdir(directory)).sort(), ["Windows launcher shim with spaces", "repository with spaces"]);
  });
});

test("builtin APK operation dispatch rejects unsupported runtime values", async () => {
  await withTempDirectory(async (directory) => {
    await assert.rejects(
      () => runTaskApkOperation(directory, "audit" as TaskApkOperation),
      /Unsupported APK task operation: audit/,
    );
  });
});

test("legacy verification commands remain shell-backed after builtin support", async () => {
  await withTempDirectory(async (directory) => {
    const legacy = {
      ...TASK,
      verificationCommands: ["pnpm exec apk lint --json"],
      verification: undefined,
    };
    const parsed = parseTaskMarkdown(renderTaskMarkdown(legacy));
    assert.deepEqual(parsed.verificationCommands, legacy.verificationCommands);
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), parsed);

    const commands: string[] = [];
    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      runCommand: async (command) => {
        commands.push(command);
        return 0;
      },
    });

    assert.equal(result.passed, true);
    assert.deepEqual(commands, ["pnpm exec apk lint --json"]);
  });
});

test("optional checks never cancel tag evidence requirements", () => {
  const deployment = resolveTaskPolicy({
    ...TASK,
    risk: "low",
    tags: ["deployment"],
    verification: [
      {
        id: "unit",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: "pnpm test",
      },
      {
        id: "live-smoke",
        type: "manual",
        required: false,
        environment: "live",
        profile: "trusted",
        instruction: "Check the deployment when available.",
      },
    ],
  });
  assert.equal(deployment.requirements.evidenceRequired, true);
  assert.deepEqual(deployment.requirements.evidenceCategories, ["live"]);
  assert.deepEqual(deployment.declaredEvidenceCategories, []);
  assert.deepEqual(deployment.blockers, [
    "Declare at least one evidence category in verification checks.",
    "Evidence category live is required but not declared.",
  ]);

  const release = resolveTaskPolicy({
    ...TASK,
    risk: "high",
    tags: ["release"],
    verification: [
      {
        id: "release-report",
        type: "automated",
        required: true,
        environment: "ci",
        profile: "report",
        command: "pnpm release:check",
        artifact: "coverage/coverage-summary.json",
        evidence: "clean-checkout command output",
      },
      {
        id: "workflow-review",
        type: "manual",
        required: false,
        environment: "live",
        profile: "trusted",
        instruction: "Record the hosted workflow when available.",
        evidence: "workflow URL/status/SHA",
      },
    ],
  });
  assert.equal(release.requirements.evidenceRequired, true);
  assert.deepEqual(release.requirements.evidenceCategories, ["live", "report"]);
  assert.deepEqual(release.declaredEvidenceCategories, ["artifact", "ci", "evidence", "report"]);
  assert.deepEqual(release.blockers, ["Evidence category live is required but not declared."]);
});

test("optional-only checks create no evidence requirement of their own", () => {
  const policy = resolveTaskPolicy({
    ...TASK,
    risk: "low",
    tags: ["ci"],
    verification: [
      {
        id: "unit",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: "pnpm test",
      },
      {
        id: "live-smoke",
        type: "manual",
        required: false,
        environment: "live",
        profile: "trusted",
        instruction: "Check the live system when available.",
        evidence: "live URL/status",
      },
    ],
  });
  assert.equal(policy.requirements.evidenceRequired, false);
  assert.deepEqual(policy.requirements.evidenceCategories, []);
  assert.deepEqual(policy.declaredEvidenceCategories, []);
  assert.deepEqual(policy.blockers, []);
});

test("task policy raises assurance for critical and stable escalation triggers", () => {
  const critical = resolveTaskPolicy({
    ...TASK,
    risk: "critical",
    tags: ["security", "migration", "broad-scope", "weak-tests", "invariant", "uncertain", "scope-expansion", "deterministic-failure"],
  });

  assert.equal(critical.requirements.assurance, "independent");
  assert.deepEqual(critical.requirements.assuranceTriggers?.map((trigger) => trigger.id), [
    "security-auth",
    "schema-migration",
    "large-semantic-diff",
    "weak-tests",
    "invariant-change",
    "worker-reviewer-uncertainty",
    "unexpected-scope",
    "repeated-deterministic-failures",
    "critical-risk",
  ]);
  assert.deepEqual(critical.requirements.reviewBudget, {
    maxReviewPasses: 10,
    maxFrontierReviewPasses: 2,
    maxFrontierRuns: 2,
    paidEscalation: true,
  });
});

test("task policy diagnoses tag conflicts and preserves legacy compatibility", () => {
  const conflict = resolveTaskPolicy({
    ...TASK,
    risk: "medium",
    tags: ["no-verification", "no-review", "local-only", "release"],
  }, {
    tagRules: [
      { tag: "release", independentReview: false },
      { tag: "release", independentReview: true },
    ],
  });
  assert.ok(conflict.blockers.some((blocker) => blocker.includes("no-verification")));
  assert.ok(conflict.blockers.some((blocker) => blocker.includes("no-review")));
  assert.ok(conflict.blockers.some((blocker) => blocker.includes("local-only")));
  assert.ok(conflict.blockers.some((blocker) => blocker.includes("conflicting policy rules")));
  assert.ok(conflict.diagnostics.length >= 3);

  const legacy = resolveTaskPolicy(TASK);
  assert.equal(legacy.legacyCompatible, true);
  assert.deepEqual(legacy.declaredEvidenceCategories, []);
});

test("structured verification reports actionable metadata errors", () => {
  assert.throws(
    () => parseTaskMarkdown(renderTaskMarkdown({
      ...TASK,
      verification: [{
        id: "bad",
        type: "manual",
        required: true,
        environment: "local",
        profile: "integration",
        command: "pnpm test",
        instruction: "Run it manually.",
      }],
      verificationCommands: [],
    })),
    (error: unknown) => {
      assert.ok(error instanceof TaskFormatError);
      assert.ok(error.issues.some((issue) => issue.includes("must define command or instruction, not both")));
      return true;
    },
  );
});

test("task evidence appends, reads, filters, and compares subject freshness", async () => {
  await withTempDirectory(async (directory) => {
    assert.deepEqual(await readTaskEvidence(directory), []);
    const subject = {
      taskId: "0007",
      repository: "git" as const,
      headSha: "abc123",
      baselineId: "base-a",
      candidateId: "candidate-a",
      worktreeId: "worktree-a",
    };
    await appendTaskEvidence(directory, {
      id: "evidence-a",
      taskId: "0007",
      runId: "run-a",
      agent: "codex-a",
      type: "automated-test",
      result: "pass",
      time: "2026-09-09T10:00:00Z",
      subject,
      checkId: "unit-tests",
      profile: "deterministic",
      command: "pnpm test",
      artifact: "reports/test.xml",
    });
    await appendTaskEvidence(directory, {
      id: "evidence-b",
      taskId: "0007",
      runId: "run-b",
      agent: "codex-a",
      type: "manual",
      result: "fail",
      time: "2026-09-09T10:01:00Z",
      subject: { ...subject, candidateId: "candidate-b", worktreeId: "worktree-b" },
      summary: "Smoke check failed.",
    });

    const all = await readTaskEvidence(directory);
    assert.equal(all.length, 2);
    assert.equal((await readTaskEvidence(directory, "0007")).length, 2);
    assert.equal(all.filter((record) => record.result === "fail").length, 1);
    assert.equal(compareTaskEvidenceFreshness(all[0], subject).freshness, "current");
    assert.equal(
      compareTaskEvidenceFreshness(all[0], { ...subject, candidateId: "candidate-b" }).freshness,
      "stale",
    );
    assert.equal(
      compareTaskEvidenceFreshness(all[0], { ...subject, headSha: "def456" }).freshness,
      "current",
    );
    assert.equal(
      compareTaskEvidenceFreshness(all[0], { ...subject, headSha: undefined }).freshness,
      "unknown",
    );
  });
});

test("task evidence reports corrupted append-only records", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, TASK_EVIDENCE_PATH), "{broken\n", "utf8");

    await assert.rejects(
      () => readTaskEvidence(directory),
      (error: unknown) => {
        assert.ok(error instanceof TaskEvidenceFormatError);
        assert.match(error.message, /Evidence line 1 must be valid JSON/);
        return true;
      },
    );
  });
});

test("task evidence serializes concurrent appenders without corrupting JSONL", async () => {
  await withTempDirectory(async (directory) => {
    const subject = {
      taskId: "0007",
      repository: "none" as const,
      baselineId: "base-none",
      candidateId: "candidate-none",
      worktreeId: "worktree-none",
    };
    await Promise.all(Array.from({ length: 64 }, (_, index) => appendTaskEvidence(directory, {
      id: `evidence-concurrent-${index}`,
      taskId: "0007",
      runId: `run-concurrent-${index}`,
      agent: `agent-${index}`,
      type: "automated-test",
      result: "pass",
      subject,
      gateEligible: false,
    })));
    const records = await readTaskEvidence(directory, "0007");
    assert.equal(records.length, 64);
    assert.equal(new Set(records.map((record) => record.id)).size, 64);
  });
});

test("V18: lock reads retry bounded transient Windows contention", async () => {
  const metadata: LocalLockMetadata = {
    schema: 1,
    ownerId: "owner-transient-read",
    kind: "evidence-append-recovery",
    pid: 100,
    hostname: "test-host",
    processStart: "2026-01-01T00:00:00.000Z",
    created: "2026-01-01T00:00:00.000Z",
  };
  let reads = 0;
  const runtime = {
    hostname: "test-host",
    pid: 100,
    processStart: metadata.processStart,
    now: () => Date.parse("2026-01-01T00:00:01.000Z"),
    processLiveness: () => "alive" as const,
    readLockFile: async () => {
      reads += 1;
      if (reads < 3) throw Object.assign(new Error("transient lock contention"), { code: "EPERM" });
      return `${JSON.stringify(metadata)}\n`;
    },
  };

  const inspection = await inspectLocalLock("virtual-lock", runtime);
  assert.equal(inspection.state, "live");
  assert.equal(reads, 3);

  let persistentReads = 0;
  await assert.rejects(
    () => inspectLocalLock("virtual-lock", {
      ...runtime,
      readLockFile: async () => {
        persistentReads += 1;
        throw Object.assign(new Error("persistent lock contention"), { code: "EBUSY" });
      },
    }),
    (error: unknown) => {
      assert.equal((error as NodeJS.ErrnoException).code, "EBUSY");
      return true;
    },
  );
  assert.equal(persistentReads, 4);
});

test("local lock inspection keeps live, reused-PID, foreign-host, and malformed owners fail-closed", async () => {
  await withTempDirectory(async (directory) => {
    const lockPath = join(directory, ".tasks", ".apk.lock");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const runtime = {
      hostname: "test-host",
      pid: 100,
      processStart: "2026-01-01T00:00:00.000Z",
      now: () => Date.parse("2026-01-01T01:00:00.000Z"),
      processLiveness: () => "alive" as const,
    };

    await writeFile(lockPath, JSON.stringify(testLockMetadata()), "utf8");
    const live = await inspectLocalLock(lockPath, runtime);
    assert.equal(live.state, "live");
    assert.equal(live.old, true);
    await assert.rejects(
      () => withLocalMutationLock({ path: lockPath, kind: "task-mutation", runtime }, async () => undefined),
      /live.*old but cannot be stolen/,
    );

    await writeFile(lockPath, JSON.stringify(testLockMetadata({ processStart: "2025-12-31T23:59:00.000Z" })), "utf8");
    assert.equal((await inspectLocalLock(lockPath, runtime)).state, "uncertain");
    await writeFile(lockPath, JSON.stringify(testLockMetadata({ hostname: "other-host" })), "utf8");
    assert.equal((await inspectLocalLock(lockPath, runtime)).state, "uncertain");
    await writeFile(lockPath, "broken", "utf8");
    assert.equal((await inspectLocalLock(lockPath, runtime)).state, "malformed");
  });
});

test("local lock compares process-start identity for another live PID", async () => {
  await withTempDirectory(async (directory) => {
    const lockPath = join(directory, ".tasks", ".apk.lock");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(lockPath, JSON.stringify(testLockMetadata({ pid: 200 })), "utf8");
    const reusedPidRuntime = {
      hostname: "test-host",
      pid: 100,
      processStart: "2026-01-01T00:00:00.000Z",
      processLiveness: () => "alive" as const,
      processStartIdentity: () => "2026-01-01T00:10:00.000Z",
    };

    const inspection = await inspectLocalLock(lockPath, reusedPidRuntime);
    assert.equal(inspection.state, "uncertain");
    assert.match(inspection.reason, /process-start identity differs/);
    assert.equal((await recoverLocalLock({
      path: lockPath,
      kind: "task-mutation",
      runtime: reusedPidRuntime,
      force: true,
    })).recovered, true);
  });
});

test("local lock recovers dead owners once and serializes competing contenders", async () => {
  await withTempDirectory(async (directory) => {
    const lockPath = join(directory, ".tasks", ".apk.lock");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(lockPath, JSON.stringify(testLockMetadata({ pid: 200 })), "utf8");
    const runtime = {
      hostname: "test-host",
      pid: 100,
      processStart: "2026-01-01T00:00:00.000Z",
      processLiveness: (pid: number) => pid === 200 ? "dead" as const : "alive" as const,
    };
    let active = 0;
    let maxActive = 0;
    const contender = () => withLocalMutationLock({
      path: lockPath,
      kind: "task-mutation",
      timeoutMs: 1_000,
      runtime,
    }, async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active -= 1;
    });

    await Promise.all([contender(), contender()]);
    assert.equal(maxActive, 1);
    assert.equal((await inspectLocalLock(lockPath, runtime)).state, "absent");
  });
});

test("local lock also recovers a recovery owner that crashed", async () => {
  await withTempDirectory(async (directory) => {
    const lockPath = join(directory, ".tasks", ".apk.lock");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(`${lockPath}.recovery`, JSON.stringify(testLockMetadata({
      ownerId: "dead-recoverer",
      kind: "task-mutation-recovery",
      pid: 200,
    })), "utf8");
    const runtime = {
      hostname: "test-host",
      pid: 100,
      processStart: "2026-01-01T00:00:00.000Z",
      processLiveness: (pid: number) => pid === 200 ? "dead" as const : "alive" as const,
    };

    await withLocalMutationLock({ path: lockPath, kind: "task-mutation", runtime }, async () => undefined);
    assert.equal((await inspectLocalLock(lockPath, runtime)).state, "absent");
    assert.equal((await inspectLocalLock(`${lockPath}.recovery`, runtime)).state, "absent");
  });
});

test("local lock cleanup cannot delete a replacement owner", async () => {
  await withTempDirectory(async (directory) => {
    const lockPath = join(directory, ".agentic", "evidence.append.lock");
    const successor = testLockMetadata({ ownerId: "successor", kind: "evidence-append" });
    let replaceDuringCleanup = true;
    const runtime = {
      hostname: "test-host",
      pid: 100,
      processStart: "2026-01-01T00:00:00.000Z",
      beforeOwnedRemoval: async (path: string) => {
        if (path !== lockPath || !replaceDuringCleanup) return;
        replaceDuringCleanup = false;
        await rm(lockPath, { force: true });
        await writeFile(lockPath, JSON.stringify(successor), "utf8");
      },
    };
    await withLocalMutationLock({ path: lockPath, kind: "evidence-append", runtime }, async () => undefined);

    assert.equal(JSON.parse(await readFile(lockPath, "utf8")).ownerId, "successor");
  });
});

test("local lock publication never exposes partial metadata to competing contenders", async () => {
  await withTempDirectory(async (directory) => {
    const lockPath = join(directory, ".tasks", ".apk.lock");
    let waitingPublishers = 0;
    let releasePublishers!: () => void;
    let reportReady!: () => void;
    const ready = new Promise<void>((resolve) => { reportReady = resolve; });
    const release = new Promise<void>((resolve) => { releasePublishers = resolve; });
    const runtime = {
      hostname: "test-host",
      pid: 100,
      processStart: "2026-01-01T00:00:00.000Z",
      processLiveness: () => "alive" as const,
      beforePublish: async (path: string) => {
        if (path !== lockPath || waitingPublishers >= 2) return;
        waitingPublishers += 1;
        if (waitingPublishers === 2) reportReady();
        await release;
      },
    };
    let active = 0;
    let maxActive = 0;
    const contender = () => withLocalMutationLock({
      path: lockPath,
      kind: "task-mutation",
      timeoutMs: 1_000,
      runtime,
    }, async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active -= 1;
    });
    const contenders = [contender(), contender()];

    await ready;
    assert.equal((await inspectLocalLock(lockPath, runtime)).state, "absent");
    releasePublishers();
    await Promise.all(contenders);
    assert.equal(maxActive, 1);
  });
});

test("explicit lock recovery requires force for malformed ownership and still refuses live owners", async () => {
  await withTempDirectory(async (directory) => {
    const lockPath = join(directory, ".tasks", ".apk.lock");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const runtime = {
      hostname: "test-host",
      pid: 100,
      processStart: "2026-01-01T00:00:00.000Z",
      processLiveness: () => "alive" as const,
    };
    await writeFile(lockPath, "broken", "utf8");
    await assert.rejects(
      () => recoverLocalLock({ path: lockPath, kind: "task-mutation", runtime }),
      /rerun with --force/,
    );
    assert.equal((await recoverLocalLock({ path: lockPath, kind: "task-mutation", runtime, force: true })).recovered, true);
    await writeFile(lockPath, JSON.stringify(testLockMetadata()), "utf8");
    await assert.rejects(
      () => recoverLocalLock({ path: lockPath, kind: "task-mutation", runtime, force: true }),
      /Refusing to recover a live lock/,
    );
  });
});

test("evidence append rejects malformed lock metadata without deleting it", async () => {
  await withTempDirectory(async (directory) => {
    const lockPath = join(directory, TASK_EVIDENCE_LOCK_PATH);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(lockPath, "broken", "utf8");
    await assert.rejects(
      () => appendTaskEvidence(directory, {
        taskId: "0007",
        runId: "run-malformed-lock",
        agent: "agent-a",
        type: "automated-test",
        result: "pass",
        subject: {
          taskId: "0007",
          repository: "none",
          baselineId: "base-none",
          candidateId: "candidate-none",
          worktreeId: "worktree-none",
        },
        gateEligible: false,
      }),
      /malformed.*lock recover.*--force/,
    );
    assert.equal(await readFile(lockPath, "utf8"), "broken");
  });
});

test("dogfood session writes refuse symlinked final session files", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-dogfood-final-outside-"));
    try {
      const git = async (...args: string[]) => {
        await execFileAsync("git", args, { cwd: directory });
      };
      await git("init", "--quiet");
      await git("config", "user.email", "codex@example.test");
      await git("config", "user.name", "Codex");
      await mkdir(join(directory, ".tasks"), { recursive: true });
      const taskPath = join(directory, ".tasks", "0007-dogfood-final-task.md");
      await writeTaskFile(taskPath, {
        ...TASK,
        state: "doing",
        owner: "agent-dogfood-final",
        dependsOn: [],
        allowedFiles: ["src/core/tasks/**"],
        forbiddenFiles: [],
      });
      await git("add", ".");
      await git("commit", "--quiet", "-m", "initial");
      const agent = await registerAgent(directory, {
        id: "agent-dogfood-final",
        developer: "alice",
        platform: "generic-harness",
        model: "vendor-neutral",
      });
      const sessionDirectory = join(directory, ".agentic", "sessions", "dogfood", "0007", "dogfood-final");
      await mkdir(sessionDirectory, { recursive: true });
      const externalPrompt = join(outside, "prompt.md");
      await writeFile(externalPrompt, "external prompt\n", "utf8");
      await symlink(externalPrompt, join(sessionDirectory, "prompt.md"));
      await assert.rejects(
        () => startDogfoodSession({
          rootDirectory: directory,
          taskDirectory: ".tasks",
          taskId: "0007",
          owner: agent.id,
          tool: "generic-harness",
          scenario: "Exercise a symlinked final prompt.",
          sessionId: "dogfood-final",
        }),
        /symbolic link/i,
      );
      assert.equal(await readFile(externalPrompt, "utf8"), "external prompt\n");

      await rm(join(sessionDirectory, "prompt.md"));
      const externalMetadata = join(outside, "missing-session.json");
      await symlink(join(outside, "missing-session.json"), join(sessionDirectory, "session.json"));
      await assert.rejects(
        () => startDogfoodSession({
          rootDirectory: directory,
          taskDirectory: ".tasks",
          taskId: "0007",
          owner: agent.id,
          tool: "generic-harness",
          scenario: "Exercise a dangling final metadata link.",
          sessionId: "dogfood-final",
        }),
        /symbolic link/i,
      );
      try {
        await stat(externalMetadata);
        assert.fail("external dogfood metadata must not be created");
      } catch (error: unknown) {
        assert.equal((error as NodeJS.ErrnoException).code, "ENOENT");
      }
    } finally {
      await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("review sessions perf state and init refuse symlinked runtime components", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-agentic-extra-outside-"));
    try {
      const git = async (...args: string[]) => {
        await execFileAsync("git", args, { cwd: directory });
      };
      await git("init", "--quiet");
      await git("config", "user.email", "codex@example.test");
      await git("config", "user.name", "Codex");
      await mkdir(join(directory, ".tasks"), { recursive: true });
      await writeTaskFile(join(directory, ".tasks", "0007-review-task.md"), {
        ...TASK,
        state: "todo",
        owner: "none",
        dependsOn: [],
        allowedFiles: ["src/**"],
        forbiddenFiles: [],
      });
      await git("add", ".");
      await git("commit", "--quiet", "-m", "initial");
      await registerAgent(directory, { id: "review-owner", developer: "alice", platform: "codex", model: "gpt-5" });
      await registerAgent(directory, { id: "review-checker", developer: "bob", platform: "codex", model: "gpt-5" });
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "review-owner" });
      await symlink(outside, join(directory, ".agentic", "reviews"));
      await assert.rejects(
        () => prepareTaskReview({
          rootDirectory: directory,
          taskDirectory: ".tasks",
          taskId: "0007",
          reviewer: "review-checker",
        }),
        /symbolic link/i,
      );
      assert.deepEqual(await readdir(outside), []);

      await rm(join(directory, ".agentic", "reviews"));
      await symlink(outside, join(directory, ".agentic", "perf"));
      await assert.rejects(() => startPerfSession(directory, "contained perf"), /symbolic link/i);
      assert.deepEqual(await readdir(outside), []);

      await rm(join(directory, ".agentic", "perf"));
      await rm(join(directory, ".agentic"), { recursive: true, force: true });
      await symlink(outside, join(directory, ".agentic"));
      await assert.rejects(() => initProject(directory), /symbolic link/i);
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("agentic runtime mutations refuse a symlinked .agentic directory without external writes", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-agentic-outside-"));
    try {
      await symlink(outside, join(directory, ".agentic"));
      const evidence = {
        taskId: "0001",
        runId: "run-symlink",
        agent: "agent-a",
        type: "automated-test" as const,
        result: "pass" as const,
        subject: {
          taskId: "0001",
          repository: "none" as const,
          baselineId: "base-none",
          candidateId: "candidate-none",
          worktreeId: "worktree-none",
        },
      };
      await assert.rejects(() => appendTaskEvidence(directory, evidence), /symbolic link/i);
      await assert.rejects(
        () => captureTaskBaseline(directory, "0001", "agent-a", ".tasks/0001-symlink.md", "claim"),
        /symbolic link/i,
      );
      await assert.rejects(
        () => registerAgent(directory, { id: "agent-a", platform: "opencode", model: "fixture" }),
        /symbolic link/i,
      );
      await assert.rejects(() => writeAgenticConfigFile(directory, DEFAULT_CONFIG), /symbolic link/i);
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("worker review lifecycle locks stay inside a contained .agentic directory", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-agentic-worker-lock-outside-"));
    try {
      await symlink(outside, join(directory, ".agentic"));
      await assert.rejects(
        () => withWorkerReviewLifecycleLock(directory, "0001", "run-1", async () => "unexpected"),
        /symbolic link/i,
      );
      assert.deepEqual(await readdir(outside), []);

      await rm(join(directory, ".agentic"));
      const result = await withWorkerReviewLifecycleLock(directory, "0001", "run-1", async () => "locked");
      assert.equal(result, "locked");
      assert.deepEqual((await readdir(join(directory, ".agentic", "sessions", "work", ".review-locks"))).filter((name) => name.endsWith(".lock")), []);
    } finally {
      await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("agentic runtime mutations refuse dangling roots and symlinked final files", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-agentic-final-outside-"));
    try {
      await symlink(join(outside, "missing"), join(directory, ".agentic"));
      await assert.rejects(
        () => appendTaskEvidence(directory, {
          taskId: "0001",
          runId: "run-dangling",
          agent: "agent-a",
          type: "automated-test",
          result: "pass",
          subject: {
            taskId: "0001",
            repository: "none",
            baselineId: "base-none",
            candidateId: "candidate-none",
            worktreeId: "worktree-none",
          },
        }),
        /symbolic link/i,
      );
      assert.deepEqual(await readdir(outside), []);

      await rm(join(directory, ".agentic"));
      await mkdir(join(directory, ".agentic"), { recursive: true });
      const externalEvidence = join(outside, "evidence.jsonl");
      await writeFile(externalEvidence, "external evidence\n", "utf8");
      await symlink(externalEvidence, join(directory, ".agentic", "evidence.jsonl"));
      await assert.rejects(
        () => appendTaskEvidence(directory, {
          taskId: "0001",
          runId: "run-final-symlink",
          agent: "agent-a",
          type: "automated-test",
          result: "pass",
          subject: {
            taskId: "0001",
            repository: "none",
            baselineId: "base-none",
            candidateId: "candidate-none",
            worktreeId: "worktree-none",
          },
        }),
        /symbolic link/i,
      );
      assert.equal(await readFile(externalEvidence, "utf8"), "external evidence\n");

      const externalBaseline = join(outside, "task-baselines.jsonl");
      await writeFile(externalBaseline, "external baseline\n", "utf8");
      await symlink(externalBaseline, join(directory, ".agentic", "task-baselines.jsonl"));
      await assert.rejects(
        () => captureTaskBaseline(directory, "0001", "agent-a", ".tasks/0001-final-symlink.md", "claim"),
        /symbolic link/i,
      );
      assert.equal(await readFile(externalBaseline, "utf8"), "external baseline\n");
    } finally {
      await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("dogfood sessions write bounded vendor-neutral evidence and preserve failures", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const taskPath = join(directory, ".tasks", "0007-dogfood-task.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    const agent = await registerAgent(directory, {
      id: "codex-dogfood",
      developer: "alice",
      platform: "generic-harness",
      model: "vendor-neutral",
    });

    const started = await startDogfoodSession({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: agent.id,
      tool: "generic-harness",
      scenario: "Read the task prompt and report whether the workflow is understandable.",
      sessionId: "dogfood-success",
      startedAt: "2026-09-09T10:00:00Z",
    });
    assert.match(started.prompt, /Protocol: dogfood-v1/);
    assert.match(started.prompt, /generic-harness/);
    assert.match(renderDogfoodPrompt({
      sessionId: started.sessionId,
      task: { ...TASK, dependsOn: [], state: "doing", owner: agent.id },
      agent,
      tool: started.tool,
      scenario: started.scenario,
    }), /Session: dogfood-success/);
    assert.match(await readFile(join(directory, started.promptPath), "utf8"), /Session rules:/);

    const passed = await recordDogfoodResult({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: agent.id,
      sessionId: started.sessionId,
      outcome: "pass",
      endedAt: "2026-09-09T10:00:05Z",
      retries: 1,
      observations: ["Prompt was concise."],
      metrics: {
        actionCount: 3,
        toolCallCount: 2,
        contextUnits: 120,
        durationMs: 5000,
        latencyMs: 300,
      },
    });
    assert.equal(passed.evidence.type, "dogfood");
    assert.equal(passed.evidence.result, "pass");
    assert.equal(passed.evidence.tool, "generic-harness");
    assert.equal(passed.evidence.retries, 1);
    assert.equal(passed.evidence.metrics?.durationMs, 5000);
    assert.match(renderDogfoodResult(passed), /Outcome: pass/);
    assert.equal((await readTaskEvidence(directory, "0007")).length, 1);
    assert.ok((await readRunLog(directory)).some((event) => event.runId === "dogfood-success"));

    await assert.rejects(
      () => startDogfoodSession({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: agent.id,
        tool: "generic-harness",
        scenario: "Do not overwrite the completed session.",
        sessionId: "dogfood-success",
      }),
      /already exists/,
    );
    await assert.rejects(
      () => recordDogfoodResult({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: agent.id,
        sessionId: "..\\escape",
        outcome: "pass",
        endedAt: "2026-09-09T10:00:06Z",
      }),
      /compact id/,
    );

    await assert.rejects(
      () => recordDogfoodResult({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: agent.id,
        sessionId: started.sessionId,
        outcome: "fail",
      }),
      /already has a result/,
    );

    const failedSession = await startDogfoodSession({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: agent.id,
      tool: "other-harness",
      scenario: "Try the same workflow with a second tool.",
      sessionId: "dogfood-failure",
      startedAt: "2026-09-09T10:01:00Z",
    });
    const failed = await recordDogfoodResult({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: agent.id,
      sessionId: failedSession.sessionId,
      outcome: "fail",
      endedAt: "2026-09-09T10:01:03Z",
      failures: ["The result format was unclear."],
      issues: ["Clarify the session handoff."],
    });
    assert.equal(failed.evidence.result, "fail");
    assert.deepEqual(failed.evidence.failures, ["The result format was unclear."]);
    assert.equal((await readTaskEvidence(directory, "0007")).filter((record) => record.type === "dogfood").length, 2);

    await assert.rejects(
      () => recordDogfoodResult({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: agent.id,
        sessionId: failedSession.sessionId,
        outcome: "pass",
      }),
      /already has a result/,
    );
    assert.equal((await readTaskEvidence(directory, "0007")).find((record) => record.runId === "dogfood-failure")?.result, "fail");
  });
});

test("independent review uses a separate reviewer run and revision-bound evidence", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
    const taskPath = join(directory, ".tasks", "0007-reviewable-task.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      state: "todo",
      owner: "none",
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, {
      id: "codex-owner",
      developer: "alice",
      platform: "codex",
      model: "gpt-5",
    });
    await registerAgent(directory, {
      id: "codex-reviewer",
      developer: "bob",
      platform: "codex",
      model: "gpt-5",
    });
    await claimTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
    });

    const changedFile = join(directory, "src", "core", "tasks", "changed.ts");
    await writeFile(changedFile, "export const version = 1;\n", "utf8");
    const first = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: "verify-a",
      changedFiles: ["src/core/tasks/changed.ts"],
    });
    assert.match(first.runId, /^review-/);
    assert.equal(first.evidence.agent, "codex-reviewer");
    assert.equal(first.evidence.implementationRunId, "verify-a");
    assert.notEqual(first.runId, first.evidence.implementationRunId);
    assert.match(first.prompt, /do not continue implementation work/);
    assert.match(first.prompt, /Green tests alone are not correctness proof/);
    assert.match(first.prompt, /Baseline-to-current diff:/);
    assert.match(renderTaskReviewPrompt({
      task: {
        ...TASK,
        reviewQuestions: ["Which retry assumption can fail?"],
        counterexampleSearches: ["Search duplicate delivery."],
      },
      reviewer: "codex-reviewer",
      subject: first.subject,
      changedFiles: first.changedFiles,
    }), /Correctness requirements:/);
    assert.match(renderTaskReviewPrompt({
      task: {
        ...TASK,
        invariants: ["No duplicate processing."],
      },
      reviewer: "codex-reviewer",
      subject: first.subject,
      changedFiles: first.changedFiles,
    }), /No duplicate processing\./);
    assert.match(renderTaskReviewResult(first), /Outcome: pass/);

    await writeFile(changedFile, "export const version = 2;\n", "utf8");
    const baseline = await readTaskBaseline(directory, "0007");
    assert.ok(baseline);
    const currentTask = (await loadTaskFile(taskPath)).task;
    const currentSubject = {
      ...(await captureTaskEvidenceSubject(directory, currentTask, ["src/core/tasks/changed.ts"])),
      baselineId: baseline.baselineId,
    };
    const assessmentsBefore = assessTaskReviews([first.evidence], currentSubject);
    assert.equal(assessmentsBefore[0].freshness, "stale");

    const second = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "changes_requested",
      findings: ["Check the version transition boundary."],
      implementationRunId: "verify-b",
      changedFiles: ["src/core/tasks/changed.ts"],
    });
    assert.equal(second.outcome, "changes_requested");
    assert.deepEqual(second.findings, ["Check the version transition boundary."]);
    assert.equal(assessTaskReviews([second.evidence], second.subject)[0].freshness, "current");
    assert.equal((await listTaskReviews(directory, "0007")).length, 2);
    assert.equal((await readTaskEvidence(directory, "0007")).filter((record) => record.type === "review").length, 2);
    assert.match(renderTaskReviewPrompt({
      task: currentTask,
      reviewer: "codex-reviewer",
      subject: second.subject,
      changedFiles: second.changedFiles,
    }), /Acceptance criteria:/);

    await assert.rejects(
      () => recordTaskReview({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        reviewer: "codex-owner",
        outcome: "pass",
        changedFiles: ["src/core/tasks/changed.ts"],
      }),
      /cannot certify the same task/,
    );
  });
});

test("prepared review rejects a mixed revision and keeps the reviewed subject immutable", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-reviewable-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      tags: [...TASK.tags, "large"],
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
    await registerAgent(directory, { id: "codex-reviewer", developer: "bob", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });

    const changedFile = join(directory, "src", "candidate.ts");
    await writeFile(changedFile, "export const version = 1;\n", "utf8");
    const preparedA = await prepareTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
    });
    assert.match(preparedA.prompt, new RegExp(`Review run: ${preparedA.reviewRunId}`));
    assert.match(preparedA.prompt, new RegExp(`Candidate: ${preparedA.subject.candidateId}`));
    assert.match(await readFile(join(directory, ".agentic", "reviews", "0007", `${preparedA.reviewRunId}.json`), "utf8"), /review-v1/);

    await writeFile(changedFile, "export const version = 2;\n", "utf8");
    await assert.rejects(
      () => recordTaskReview({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        reviewer: "codex-reviewer",
        reviewRunId: preparedA.reviewRunId,
        outcome: "pass",
      }),
      /stale\/mixed-revision/,
    );
    assert.equal((await readTaskEvidence(directory, "0007")).filter((record) => record.type === "review").length, 0);
    const blocked = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.ok(blocked.blockers.some((blocker) => blocker.includes("Missing independent review")));

    const preparedB = await prepareTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
    });
    const pass = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      reviewRunId: preparedB.reviewRunId,
      outcome: "pass",
    });
    assert.equal(pass.evidence.subject.candidateId, preparedB.subject.candidateId);
    assert.equal((await listTaskReviews(directory, "0007")).length, 1);
  });
});

test("concurrent prepared review results append exactly one terminal outcome", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-reviewable-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
    await registerAgent(directory, { id: "codex-reviewer", developer: "bob", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });

    const prepared = await prepareTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
    });
    const common = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      reviewRunId: prepared.reviewRunId,
    } as const;
    const outcomes = await Promise.allSettled([
      recordTaskReview({ ...common, outcome: "pass" }),
      recordTaskReview({ ...common, outcome: "changes_requested", findings: ["Concurrent finding."] }),
    ]);

    assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1);
    const rejected = outcomes.find((result): result is PromiseRejectedResult => result.status === "rejected");
    assert.ok(rejected);
    assert.match(String(rejected.reason), /Review run already has a result/);
    assert.equal((await readTaskEvidence(directory, "0007")).filter((record) => (
      record.type === "review" && record.runId === prepared.reviewRunId
    )).length, 1);
  });
});

test("review history preserves changes_requested then pass across prepared candidates", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-reviewable-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
    await registerAgent(directory, { id: "codex-reviewer", developer: "bob", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });

    const changedFile = join(directory, "src", "candidate.ts");
    await writeFile(changedFile, "export const version = 1;\n", "utf8");
    const preparedA = await prepareTaskReview({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", reviewer: "codex-reviewer" });
    const requested = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      reviewRunId: preparedA.reviewRunId,
      outcome: "changes_requested",
      findings: ["Check the transition."],
    });
    await writeFile(changedFile, "export const version = 2;\n", "utf8");
    const preparedB = await prepareTaskReview({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", reviewer: "codex-reviewer" });
    const passed = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      reviewRunId: preparedB.reviewRunId,
      outcome: "pass",
    });
    assert.deepEqual((await listTaskReviews(directory, "0007")).map((record) => record.result), ["changes_requested", "pass"]);
    assert.notEqual(requested.evidence.subject.candidateId, passed.evidence.subject.candidateId);
  });
});

test("parseTaskMarkdown reports useful compact validation errors", () => {
  assert.throws(
    () =>
      parseTaskMarkdown(
        [
          "# Broken",
          "",
          "State: waiting",
          "Owner:",
          "Mode: legacy",
          "Lane:",
          "Scope: none",
          "Risk: risky",
          "Parallel: maybe",
          "Depends on:",
          "Tags: none",
          "",
          "## Goal",
          "",
          "",
        ].join("\n"),
      ),
    (error: unknown) => {
      assert.ok(error instanceof TaskFormatError);
      assert.ok(error.issues.includes('Heading must match "# Task <id> - <title>".'));
      assert.ok(error.issues.includes("State must be one of: todo, doing, review, done, blocked, canceled."));
      assert.ok(error.issues.includes("Owner must not be empty."));
      assert.ok(error.issues.includes("Parallel must be true or false."));
      return true;
    },
  );
});

test("selectTaskContext returns level 1 base files plus current task", () => {
  assert.deepEqual(selectTaskContext(TASK, 1), {
    taskId: "0007",
    level: 1,
    files: [
      "AGENTS.md",
      "docs/project.md",
      "docs/scope.md",
      "docs/architecture.md",
      ".tasks/0007-add-task-system.md",
    ],
  });
});

test("selectTaskContext returns deterministic level 2 docs", () => {
  assert.deepEqual(selectTaskContext(TASK, 2).files, [
    "AGENTS.md",
    "docs/project.md",
    "docs/scope.md",
    "docs/architecture.md",
    ".tasks/0007-add-task-system.md",
    "docs/decisions.md",
    "docs/task-system.md",
  ]);
});

test("selectTaskContext can use the actual task file path", () => {
  assert.deepEqual(
    selectTaskContext(TASK, 1, {
      taskFile: ".tasks/0007-custom-name.md",
    }).files,
    [
      "AGENTS.md",
      "docs/project.md",
      "docs/scope.md",
      "docs/architecture.md",
      ".tasks/0007-custom-name.md",
    ],
  );
});

test("renderTaskContext prints explicit file list", () => {
  assert.equal(
    renderTaskContext(selectTaskContext(TASK, 1)),
    [
      "Task: 0007",
      "Context level: 1",
      "",
      "Files:",
      "- AGENTS.md",
      "- docs/project.md",
      "- docs/scope.md",
      "- docs/architecture.md",
      "- .tasks/0007-add-task-system.md",
      "",
    ].join("\n"),
  );
});

test("budgeted task context keeps required files and ranks relevant signals", () => {
  const task = {
    ...TASK,
    title: "Context Pack",
    contextFiles: ["AGENTS.md", "docs/context-system.md"],
    allowedFiles: ["src/feature.ts"],
  };
  const availableFiles = [
    "AGENTS.md",
    "docs/project.md",
    "docs/scope.md",
    "docs/architecture.md",
    ".tasks/0007-context-pack.md",
    "docs/decisions.md",
    "docs/context-system.md",
    "src/feature.ts",
    "src/feature.test.ts",
    "docs/history.md",
    ".agentic/runs/2026-09-09-codex.jsonl",
  ];
  const fileSizes = Object.fromEntries(availableFiles.map((file) => [file, 2]));
  const selection = selectTaskContext(task, 2, {
    budget: 17,
    availableFiles,
    fileSizes,
    changedFiles: ["src/feature.test.ts"],
    dependencyFiles: ["src/feature.ts"],
    recentFiles: ["docs/history.md"],
  });

  assert.equal(selection.estimatedUnits, 16);
  assert.ok(selection.entries?.every((entry) => entry.tier === "required" || entry.path === "src/feature.ts"));
  assert.ok(selection.entries?.some((entry) => entry.path === "src/feature.ts" && entry.tier === "relevant"));
  assert.equal(selection.files.includes("src/feature.test.ts"), false);
  assert.equal(selection.files.includes("docs/history.md"), false);
  assert.equal(selection.files.some((file) => file.includes(".agentic/runs/")), false);
  assert.equal(selection.diagnostics, undefined);
});

test("budgeted task context reports required overflow without dropping contracts", () => {
  const selection = selectTaskContext(TASK, 1, {
    budget: 5,
    fileSizes: {
      "AGENTS.md": 10,
      "docs/project.md": 10,
      "docs/scope.md": 10,
      "docs/architecture.md": 10,
      ".tasks/0007-add-task-system.md": 10,
      "docs/task-system.md": 10,
    },
  });

  assert.ok((selection.estimatedUnits ?? 0) > 5);
  assert.equal(selection.diagnostics?.[0]?.code, "required-over-budget");
  assert.ok(selection.files.includes("AGENTS.md"));
  assert.ok(selection.files.includes(".tasks/0007-add-task-system.md"));
  assert.ok(selection.files.includes("docs/task-system.md"));
});

test("selectNextTask returns lowest-numbered todo task with done dependencies", () => {
  const files: ProjectTaskFile[] = [
    {
      path: ".tasks/0001-done.md",
      task: {
        ...TASK,
        id: "0001",
        title: "Done",
        state: "done",
        owner: "archive",
      },
    },
    {
      path: ".tasks/0009-next.md",
      task: {
        ...TASK,
        id: "0009",
        title: "Next",
        dependsOn: ["0001"],
      },
    },
    {
      path: ".tasks/0010-blocked-by-dep.md",
      task: {
        ...TASK,
        id: "0010",
        title: "Blocked By Dependency",
        dependsOn: ["0002"],
      },
    },
  ];

  const selection = selectNextTask(files);

  assert.equal(selection?.task.id, "0009");
  assert.equal(selection?.contextCommand, "pnpm exec apk context 0009 --level 2");
});

test("selectNextTask ignores busy and terminal states", () => {
  assert.equal(
    selectNextTask([
      { path: "doing.md", task: { ...TASK, state: "doing", owner: "codex-a" } },
      { path: "review.md", task: { ...TASK, state: "review", owner: "codex-a" } },
      { path: "blocked.md", task: { ...TASK, state: "blocked" } },
      { path: "done.md", task: { ...TASK, state: "done", owner: "archive" } },
      { path: "canceled.md", task: { ...TASK, state: "canceled" } },
    ]),
    undefined,
  );
});

test("renderNextTask prints candidate details", () => {
  assert.equal(
    renderNextTask({
      path: ".tasks/0012-add-next-task-command.md",
      contextCommand: "pnpm exec apk context 0012 --level 2",
      task: {
        ...TASK,
        id: "0012",
        title: "Add Next Task Command",
        risk: "medium",
      },
    }),
    [
      "Task: 0012",
      "Title: Add Next Task Command",
      "State: todo",
      "Owner: none",
      "Mode: mvp",
      "Lane: implementation",
      "Risk: medium",
      "Path: .tasks/0012-add-next-task-command.md",
      "Context: pnpm exec apk context 0012 --level 2",
      "",
    ].join("\n"),
  );
});

test("renderTasksTable prints compact rows", () => {
  assert.match(renderTasksTable([{ path: "task.md", task: TASK }]), /0007\s+todo\s+none\s+implementation\s+medium\s+yes\s+Add Task System/);
});

test("verifyTaskFileScope accepts allowed exact and glob paths", () => {
  const result = verifyTaskFileScope(TASK, [
    "src/core/tasks/index.ts",
    "docs/progress.md",
  ]);

  assert.deepEqual(result.outOfScopeFiles, []);
  assert.deepEqual(result.forbiddenTouchedFiles, []);
});

test("verifyTaskFileScope keeps one leading dot prefix compatible and rejects malformed dot segments", () => {
  for (const pattern of [
    "src/./file.ts",
    "././src/file.ts",
    "./././src/file.ts",
    "src\\.\\file.ts",
    ".\\.\\src\\file.ts",
  ]) {
    const result = verifyTaskFileScope({ ...TASK, allowedFiles: [pattern], forbiddenFiles: [] }, ["src/file.ts"]);
    assert.deepEqual(result.outOfScopeFiles, ["src/file.ts"], pattern);
  }

  for (const pattern of ["./src/file.ts", "src/file.ts", "src\\file.ts"]) {
    const result = verifyTaskFileScope({ ...TASK, allowedFiles: [pattern], forbiddenFiles: [] }, ["src/file.ts"]);
    assert.deepEqual(result.outOfScopeFiles, [], pattern);
    assert.deepEqual(result.forbiddenTouchedFiles, [], pattern);
  }

  for (const [pattern, path] of [["src/*.ts", "src/file.ts"], ["src/**", "src/nested/file.ts"]]) {
    const result = verifyTaskFileScope({ ...TASK, allowedFiles: [pattern], forbiddenFiles: [] }, [path]);
    assert.deepEqual(result.outOfScopeFiles, [], pattern);
  }
});

test("verifyTaskFileScope reports out-of-allowed files", () => {
  const result = verifyTaskFileScope(TASK, [
    "README.md",
  ]);

  assert.deepEqual(result.outOfScopeFiles, ["README.md"]);
  assert.deepEqual(result.forbiddenTouchedFiles, []);
});

test("verifyTaskFileScope reports forbidden files even when allowed", () => {
  const task: ProjectTask = {
    ...TASK,
    allowedFiles: ["package.json"],
    forbiddenFiles: ["package.json"],
  };

  const result = verifyTaskFileScope(task, ["package.json"]);

  assert.deepEqual(result.outOfScopeFiles, []);
  assert.deepEqual(result.forbiddenTouchedFiles, ["package.json"]);
});

test("claim baseline attributes later git changes without blaming pre-existing dirty files", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "docs", "foo"), { recursive: true });
    await mkdir(join(directory, "secrets"), { recursive: true });
    await writeFile(join(directory, "docs", "foo", "preexisting.md"), "before\n", "utf8");
    await writeFile(join(directory, "docs", "foo", "delete-me.md"), "delete\n", "utf8");
    await writeFile(join(directory, "secrets", "config.txt"), "clean\n", "utf8");
    const task: ProjectTask = {
      ...TASK,
      allowedFiles: ["docs/foo/**", "secrets/**"],
      forbiddenFiles: ["secrets/**"],
      verificationCommands: ["pnpm test"],
    };
    const taskPath = join(directory, ".tasks", "0007-add-task-system.md");
    await writeTaskFile(taskPath, task);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    // These edits exist before claim and must not be attributed unless changed again.
    await writeFile(join(directory, "docs", "foo", "preexisting.md"), "before-claim\n", "utf8");
    await writeFile(join(directory, "secrets", "config.txt"), "preexisting-secret\n", "utf8");

    await registerAgent(directory, {
      id: "codex-a",
      developer: "alice",
      platform: "codex",
      model: "gpt-5",
    });
    await claimTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
    });

    await writeFile(join(directory, "docs", "foo", "new.md"), "new\n", "utf8");
    await writeFile(join(directory, "docs", "foobar.md"), "wrong directory\n", "utf8");
    await writeFile(join(directory, "secrets", "config.txt"), "changed-after-claim\n", "utf8");
    await rm(join(directory, "docs", "foo", "delete-me.md"));
    await git("add", "docs/foo/new.md");
    await git("commit", "--quiet", "-m", "post-claim change");

    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      checkFilesOnly: true,
    });

    assert.equal(result.passed, false);
    assert.deepEqual(result.attribution?.preExistingFiles, ["docs/foo/preexisting.md"]);
    assert.ok(result.attribution?.bookkeepingFiles.some((file) => file.endsWith(".tasks/0007-add-task-system.md")));
    assert.ok(result.attribution?.attributedFiles.includes("docs/foo/new.md"));
    assert.ok(result.attribution?.attributedFiles.includes("docs/foo/delete-me.md"));
    assert.ok(result.attribution?.attributedFiles.includes("docs/foobar.md"));
    assert.ok(result.attribution?.attributedFiles.includes("secrets/config.txt"));
    assert.deepEqual(result.outOfScopeFiles, ["docs/foobar.md"]);
    assert.deepEqual(result.forbiddenTouchedFiles, ["secrets/config.txt"]);
  });
});

test("NUL-delimited Git path discovery preserves whitespace and newline filenames", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const claimedBaseline = await readTaskBaseline(directory, "0007");
    assert.ok(claimedBaseline);

    const paths = ["src/core/tasks/trailing-space.ts ", "src/core/tasks/line\nbreak.ts"];
    for (const path of paths) {
      await writeFile(join(directory, path), "unusual path\n", "utf8");
      await execFileAsync("git", ["add", "--", path], { cwd: directory });
    }
    await execFileAsync("git", ["commit", "--quiet", "-m", "unusual paths"], { cwd: directory });

    const currentBaseline = await readTaskBaseline(directory, "0007");
    assert.ok(currentBaseline);
    const changedFiles = await listTaskChangedFilesSinceBaseline(directory, currentBaseline);
    assert.ok(paths.every((path) => changedFiles.includes(path)));
    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));
    const snapshot = await captureTaskScope({ rootDirectory: directory, task, baseline: currentBaseline });
    assert.equal(snapshot.comparisonKnown, true);
    assert.ok(paths.every((path) => snapshot.attribution?.attributedFiles.includes(path)));
    assert.deepEqual(snapshot.outOfScopeFiles, ["src/core/tasks/line\nbreak.ts"]);
  });
});

test("Git paths with literal backslashes fail scope closed instead of aliasing slash paths", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const path = "src/core/tasks/alias\\outside.ts";
    await writeFile(join(directory, path), "literal backslash path\n", "utf8");
    await execFileAsync("git", ["add", "--", path], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "literal backslash path"], { cwd: directory });

    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.ok(result.diagnostics.some((diagnostic) => /backslash.*cannot be attributed safely/i.test(diagnostic)));
  });
});

test("scope and candidate capture fail closed when HEAD moves after lineage resolution", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const staleBaseline = await readTaskBaseline(directory, "0007");
    assert.ok(staleBaseline?.lineageHeadSha);
    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));

    await writeFile(join(directory, "src", "core", "tasks", "after-lineage.ts"), "in-scope anonymous commit\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/after-lineage.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "anonymous in-scope change"], { cwd: directory });

    const snapshot = await captureTaskScope({ rootDirectory: directory, task, baseline: staleBaseline });
    assert.equal(snapshot.comparisonKnown, false);
    assert.ok(snapshot.diagnostics.some((diagnostic) => /HEAD changed.*after lineage evaluation/i.test(diagnostic)));
    await assert.rejects(
      captureTaskEvidenceSubject(directory, task, snapshot.changedFiles, staleBaseline),
      /HEAD changed.*after lineage evaluation/i,
    );
  });
});

test("verification cannot pass when an anonymous commit arrives during a check", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => {
        await writeFile(join(directory, "src", "core", "tasks", "during-check.ts"), "anonymous commit\n", "utf8");
        await execFileAsync("git", ["add", "src/core/tasks/during-check.ts"], { cwd: directory });
        await execFileAsync("git", ["commit", "--quiet", "-m", "anonymous commit during verification"], { cwd: directory });
        return 0;
      },
    });

    assert.equal(result.passed, false);
    assert.ok(result.diagnostics.some((diagnostic) => /HEAD changed.*after lineage evaluation/i.test(diagnostic)));
    const evidence = await readTaskEvidence(directory, "0007");
    assert.equal(evidence.at(-1)?.result, "fail");
    assert.equal(evidence.at(-1)?.gateEligible, false);
  });
});

async function setupReclaimRepo(directory: string): Promise<void> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
  await mkdir(join(directory, "secrets"), { recursive: true });
  await mkdir(join(directory, "docs", "task-b"), { recursive: true });
  await writeFile(join(directory, "secrets", "config.txt"), "clean\n", "utf8");
  await writeTaskFile(join(directory, ".tasks", "0007-scoped-task.md"), {
    ...TASK,
    risk: "low",
    dependsOn: [],
    allowedFiles: ["src/core/tasks/**"],
    forbiddenFiles: ["secrets/**"],
    verificationCommands: [],
    verification: [
      { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
    ],
  });
  await writeTaskFile(join(directory, ".tasks", "0008-bounded-task.md"), {
    ...TASK,
    id: "0008",
    title: "Bounded Task B",
    risk: "low",
    dependsOn: [],
    allowedFiles: ["docs/task-b/**", "tooling/**"],
    forbiddenFiles: [],
    verificationCommands: [],
    verification: [
      { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
    ],
  });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "opencode", model: "m1" });
  await registerAgent(directory, { id: "agent-b", developer: "bob", platform: "opencode", model: "m1" });
}

async function releaseIfMutable(directory: string, taskId: string, owner: string): Promise<void> {
  const taskPath = (await allTaskFiles(directory, ".tasks"))
    .find(({ task }) => task.id === taskId)?.path;
  if (!taskPath) return;
  const { task } = await loadTaskFile(taskPath);
  if (task.state === "doing" || task.state === "review") {
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId, owner });
  }
}

async function completeBoundedTaskB(
  directory: string,
  options: {
    path?: string;
    contents?: string;
    author?: string;
    owner?: string;
    afterDone?: (candidateSha: string) => Promise<void>;
    dirtyBeforeVerification?: string;
  } = {},
): Promise<{ candidateSha: string; bookkeepingSha: string; file: string }> {
  const file = options.path ?? "docs/task-b/change.md";
  const owner = options.owner ?? "agent-b";
  await releaseIfMutable(directory, "0007", "agent-a");
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
  const parent = file.split("/").slice(0, -1).join("/");
  await mkdir(join(directory, parent), { recursive: true });
  await writeFile(join(directory, file), options.contents ?? "task B change\n", "utf8");
  await execFileAsync("git", ["add", file], { cwd: directory });
  await execFileAsync("git", [
    ...(options.author ? ["-c", `user.name=${options.author}`, "-c", "user.email=external@example.test"] : []),
    "commit", "--quiet", "-m", "ordinary commit text",
  ], { cwd: directory });
  const candidateSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
  if (options.dirtyBeforeVerification) await writeFile(join(directory, file), options.dirtyBeforeVerification, "utf8");
  const verification = await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0008",
    owner,
    runCommand: async () => 0,
  });
  assert.equal(verification.passed, true, verification.diagnostics.join("; "));
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
  if (options.dirtyBeforeVerification) {
    await execFileAsync("git", ["restore", "--", file], { cwd: directory });
  }
  await options.afterDone?.(candidateSha);
  await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
  await execFileAsync("git", ["commit", "--quiet", "-m", "completion bookkeeping"], { cwd: directory });
  const bookkeepingSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
  return { candidateSha, bookkeepingSha, file };
}

async function completeTaskBChain(
  directory: string,
  options: {
    commitCount?: number;
    includeTaskFileInFirstCommit?: boolean;
    taskFileCommitIndex?: number;
    taskFileCommitIndexes?: readonly number[];
    addCompletionNote?: boolean;
    beforeCommit?: (directory: string, index: number) => Promise<void>;
  } = {},
): Promise<{ firstSha: string; candidateSha: string; bookkeepingSha: string; chainShas: string[]; files: string[] }> {
  const commitCount = options.commitCount ?? 1;
  const owner = "agent-b";
  await releaseIfMutable(directory, "0007", "agent-a");
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
  const files: string[] = [];
  const chainShas: string[] = [];
  for (let index = 0; index < commitCount; index += 1) {
    const file = `docs/task-b/change-${index + 1}.md`;
    files.push(file);
    await options.beforeCommit?.(directory, index);
    await writeFile(join(directory, file), `task B change ${index + 1}\n`, "utf8");
    await execFileAsync("git", ["add", file], { cwd: directory });
    if (
      (options.includeTaskFileInFirstCommit && index === 0)
      || options.taskFileCommitIndex === index
      || options.taskFileCommitIndexes?.includes(index)
    ) {
      await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
    }
    await execFileAsync("git", ["commit", "--quiet", "-m", "ordinary commit text"], { cwd: directory });
    chainShas.push((await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim());
  }
  const firstSha = chainShas[0]!;
  const candidateSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
  const verification = await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0008",
    owner,
    runCommand: async () => 0,
  });
  assert.equal(verification.passed, true, verification.diagnostics.join("; "));
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
  if (options.addCompletionNote) {
    const taskPath = join(directory, ".tasks", "0008-bounded-task.md");
    const taskMarkdown = await readFile(taskPath, "utf8");
    await writeFile(taskPath, taskMarkdown.replace("\n## Notes\n", "\n## Notes\n- Completion evidence note.\n"), "utf8");
  }
  await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
  await execFileAsync("git", ["commit", "--quiet", "-m", "completion bookkeeping"], { cwd: directory });
  const bookkeepingSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
  return { firstSha, candidateSha, bookkeepingSha, chainShas, files };
}

async function setupReclaimRepoWithUntrackedTaskB(directory: string): Promise<void> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
  await mkdir(join(directory, "secrets"), { recursive: true });
  await mkdir(join(directory, "docs", "task-b"), { recursive: true });
  await writeFile(join(directory, "secrets", "config.txt"), "clean\n", "utf8");
  await writeTaskFile(join(directory, ".tasks", "0007-scoped-task.md"), {
    ...TASK,
    risk: "low",
    dependsOn: [],
    allowedFiles: ["src/core/tasks/**"],
    forbiddenFiles: ["secrets/**"],
    verificationCommands: [],
    verification: [
      { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
    ],
  });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await writeTaskFile(join(directory, ".tasks", "0008-bounded-task.md"), {
    ...TASK,
    id: "0008",
    title: "Bounded Task B",
    risk: "low",
    dependsOn: [],
    allowedFiles: ["docs/task-b/**", "tooling/**"],
    forbiddenFiles: [],
    verificationCommands: [],
    verification: [
      { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
    ],
  });
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "opencode", model: "m1" });
  await registerAgent(directory, { id: "agent-b", developer: "bob", platform: "opencode", model: "m1" });
}

async function completeTypeOnlyTaskB(directory: string, file: string): Promise<void> {
  const owner = "agent-b";
  await releaseIfMutable(directory, "0007", "agent-a");
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
  await rm(join(directory, file));
  await symlink("target", join(directory, file));
  await execFileAsync("git", ["add", file], { cwd: directory });
  await execFileAsync("git", ["commit", "--quiet", "-m", "type-only candidate"], { cwd: directory });
  const verification = await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0008",
    owner,
    runCommand: async () => 0,
  });
  assert.equal(verification.passed, true, verification.diagnostics.join("; "));
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
  await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
  await execFileAsync("git", ["commit", "--quiet", "-m", "type-only completion bookkeeping"], { cwd: directory });
}

test("claim re-render preserves multiline prose contract text", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const { task } = await loadTaskFile(taskPath);
    const multilineTask: ProjectTask = {
      ...task,
      acceptanceCriteria: ["First paragraph.\nSecond paragraph.\n\nThird paragraph."],
      requiredEvidence: ["A claim-style rewrite.\n- Nested evidence note."],
      notes: ["Keep this entire contract item.\n  Keep its indentation too."],
    };
    await writeTaskFile(taskPath, multilineTask);

    const claimed = await claimTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
    });
    const persisted = (await loadTaskFile(taskPath)).task;

    assert.equal(claimed.state, "doing");
    assert.deepEqual(claimed.acceptanceCriteria, multilineTask.acceptanceCriteria);
    assert.deepEqual(claimed.requiredEvidence, multilineTask.requiredEvidence);
    assert.deepEqual(claimed.notes, multilineTask.notes);
    assert.deepEqual(persisted.acceptanceCriteria, multilineTask.acceptanceCriteria);
    assert.deepEqual(persisted.requiredEvidence, multilineTask.requiredEvidence);
    assert.deepEqual(persisted.notes, multilineTask.notes);
  });
});

test("claim rejects multiline path and verification entries without changing task bytes", async () => {
  const cases = [
    ["Context files", "continued-context", /Section "Context files".*single physical list line/],
    ["Files allowed to edit", "continued-allowed-path", /Section "Files allowed to edit".*single physical list line/],
    ["Files forbidden to edit", "continued-forbidden-path", /Section "Files forbidden to edit".*single physical list line/],
    ["Verification", "continued-verification", /Section "Verification".*single physical list line/],
  ] as const;

  for (const [section, continuation, error] of cases) {
    await withTempDirectory(async (directory) => {
      await setupReclaimRepo(directory);
      const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
      const original = await readFile(taskPath, "utf8");
      const sectionStart = original.indexOf(`## ${section}\n\n`);
      assert.notEqual(sectionStart, -1, `${section} section should exist`);
      const itemStart = sectionStart + `## ${section}\n\n`.length;
      const itemEnd = original.indexOf("\n", itemStart);
      const malformed = `${original.slice(0, itemEnd)}\n  ${continuation}${original.slice(itemEnd)}`;
      await writeFile(taskPath, malformed, "utf8");

      await assert.rejects(
        () => claimTask({
          rootDirectory: directory,
          taskDirectory: ".tasks",
          taskId: "0007",
          owner: "agent-a",
        }),
        error,
      );
      assert.equal(await readFile(taskPath, "utf8"), malformed);
    });
  }
});

function verifyScopedTask(directory: string, owner = "agent-a") {
  return verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    owner,
    checkFilesOnly: true,
  });
}

test("release and reclaim cannot launder a task-created dirty out-of-scope file", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await mkdir(join(directory, "src", "bootstrap"), { recursive: true });
    await writeFile(join(directory, "src", "bootstrap", "setup.ts"), "bootstrap\n", "utf8");

    const first = await verifyScopedTask(directory);
    assert.equal(first.passed, false);
    assert.deepEqual(first.outOfScopeFiles, ["src/bootstrap/setup.ts"]);

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const second = await verifyScopedTask(directory);
    assert.equal(second.passed, false);
    assert.deepEqual(second.outOfScopeFiles, ["src/bootstrap/setup.ts"]);
    assert.deepEqual(second.attribution?.preExistingFiles, []);
    assert.ok(second.attribution?.attributedFiles.includes("src/bootstrap/setup.ts"));
  });
});

test("release and reclaim cannot launder a committed out-of-scope change", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await mkdir(join(directory, "src", "bootstrap"), { recursive: true });
    await writeFile(join(directory, "src", "bootstrap", "setup.ts"), "bootstrap\n", "utf8");
    await execFileAsync("git", ["add", "src/bootstrap/setup.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "out-of-scope"], { cwd: directory });

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.deepEqual(result.outOfScopeFiles, ["src/bootstrap/setup.ts"]);
  });
});

test("release and reclaim keeps files that were dirty before the first claim pre-existing", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await writeFile(join(directory, "secrets", "config.txt"), "preexisting\n", "utf8");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, true);
    assert.deepEqual(result.attribution?.preExistingFiles, ["secrets/config.txt"]);
    assert.deepEqual(result.attribution?.attributedFiles, []);
  });
});

test("release and reclaim treats another task's lifecycle file as bookkeeping", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskBPath = join(directory, ".tasks", "0008-bounded-task.md");
    const taskB = await readFile(taskBPath, "utf8");
    await writeFile(taskBPath, taskB.replace("State: todo", "State: blocked"), "utf8");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "clean", baseline?.lineageDiagnostic);
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.ok(result.outOfScopeFiles.includes(".tasks/0008-bounded-task.md"));
  });
});

test("different-owner reclaim preserves the authoritative baseline and attribution", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const authoritative = await readTaskBaseline(directory, "0007");
    await writeFile(join(directory, "src", "core", "tasks", "new.ts"), "new\n", "utf8");
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-b" });

    const afterReclaim = await readTaskBaseline(directory, "0007");
    assert.equal(afterReclaim?.baselineId, authoritative?.baselineId);

    const result = await verifyScopedTask(directory, "agent-b");
    assert.equal(result.passed, true);
    assert.ok(result.attribution?.attributedFiles.includes("src/core/tasks/new.ts"));
  });
});

test("block then release then claim does not reset attribution", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await writeFile(join(directory, "src", "core", "tasks", "new.ts"), "new\n", "utf8");
    await blockTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const result = await verifyScopedTask(directory);
    assert.ok(result.attribution?.attributedFiles.includes("src/core/tasks/new.ts"));
  });
});

test("intervening unrelated commits after release fail scope closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    await writeFile(join(directory, "src", "core", "tasks", "unrelated.ts"), "unrelated\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/unrelated.ts"], { cwd: directory });
    await execFileAsync("git", [
      "-c", "user.name=Different Author", "-c", "user.email=other@example.test",
      "commit", "--quiet", "-m", "Task 0008 completion bookkeeping",
    ], { cwd: directory });
    const anonymousSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.deepEqual(baseline?.provenOtherTaskCommits ?? [], []);
    assert.ok(baseline?.lineageDiagnostic?.includes(anonymousSha.slice(0, 12)));

    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.ok(result.diagnostics.some((diagnostic) => /advanced|intervening|ambiguous/i.test(diagnostic)));
  });
});

test("proven task candidate and terminal bookkeeping commits are excluded after release", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const commits = await completeBoundedTaskB(directory, { author: "Different Author" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed");
    assert.deepEqual(baseline?.provenOtherTaskCommits?.map(({ sha, taskId, kind }) => ({ sha, taskId, kind })), [
      { sha: commits.candidateSha, taskId: "0008", kind: "task-candidate" },
      { sha: commits.bookkeepingSha, taskId: "0008", kind: "completion-bookkeeping" },
    ]);

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, true);
    assert.deepEqual(verified.changedFiles, []);
    assert.deepEqual(verified.attribution?.excludedFiles, [".tasks/0008-bounded-task.md", commits.file]);

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    assert.deepEqual(gate.attribution, verified.attribution);
    assert.deepEqual(provenance.scopeAttribution, verified.attribution);
    assert.equal(gate.subject.baselineId, verified.subject.baselineId);
    assert.equal(gate.subject.candidateId, verified.subject.candidateId);
    assert.equal(gate.subject.worktreeId, verified.subject.worktreeId);
    assert.equal(provenance.currentSubject.baselineId, verified.subject.baselineId);
    assert.equal(provenance.currentSubject.candidateId, verified.subject.candidateId);
    assert.equal(provenance.currentSubject.worktreeId, verified.subject.worktreeId);
    assert.match(renderTaskVerifyResult(verified), new RegExp(commits.candidateSha.slice(0, 12)));
    assert.match(renderTaskProvenance(provenance), new RegExp(commits.bookkeepingSha.slice(0, 12)));
    assert.match(renderTaskCompletionGate(gate), new RegExp(commits.candidateSha.slice(0, 12)));
  });
});

test("candidate evidence survives lifecycle-only commits but stales on plan and task-contract changes", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskPath = join(directory, ".tasks", "0008-bounded-task.md");
    const taskState = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, {
      ...taskState.task,
      allowedFiles: [...taskState.task.allowedFiles, "docs/progress.md"],
    });
    await execFileAsync("git", ["add", taskPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "allow progress bookkeeping"], { cwd: directory });

    const committed = await completeBoundedTaskB(directory);
    await writeFile(join(directory, "docs", "progress.md"), "Task completion recorded.\n", "utf8");
    await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md", "docs/progress.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "completion progress bookkeeping"], { cwd: directory });
    const lifecycleHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();

    const afterLifecycle = await buildTaskProvenance(directory, ".tasks", "0008");
    const verification = afterLifecycle.evidence.find((record) => record.type === "automated-test");
    assert.ok(verification);
    assert.equal(verification.subject.headSha, committed.candidateSha);
    assert.equal(afterLifecycle.currentSubject.headSha, lifecycleHead);
    assert.equal(afterLifecycle.currentSubject.candidateId, verification.subject.candidateId);
    assert.equal(afterLifecycle.evidence.find((record) => record.id === verification.id)?.freshness, "current");

    await writeFile(join(directory, "docs", "task-b", "experiment-plan.json"), "{\"budget\":1}\n", "utf8");
    await execFileAsync("git", ["add", "docs/task-b/experiment-plan.json"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "change frozen experiment plan"], { cwd: directory });
    const afterPlanChange = await buildTaskProvenance(directory, ".tasks", "0008");
    assert.equal(afterPlanChange.evidence.find((record) => record.id === verification.id)?.freshness, "stale");

    const currentTask = (await loadTaskFile(taskPath)).task;
    await writeTaskFile(taskPath, {
      ...currentTask,
      acceptanceCriteria: [...currentTask.acceptanceCriteria, "A changed task contract requires new evidence."],
    });
    await execFileAsync("git", ["add", taskPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "change task contract"], { cwd: directory });
    const afterContractChange = await buildTaskProvenance(directory, ".tasks", "0008");
    assert.equal(afterContractChange.evidence.find((record) => record.id === verification.id)?.freshness, "stale");
  });
});

test("candidate freshness detects symlink target changes when linked contents match", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskPath = join(directory, ".tasks", "0008-bounded-task.md");
    const { task } = await loadTaskFile(taskPath);
    await writeFile(join(directory, "docs", "task-b", "target-a.txt"), "same bytes\n", "utf8");
    await writeFile(join(directory, "docs", "task-b", "target-b.txt"), "same bytes\n", "utf8");
    const linkPath = join(directory, "docs", "task-b", "current.txt");
    await symlink("target-a.txt", linkPath);

    const before = await captureTaskEvidenceSubject(directory, task, ["docs/task-b/current.txt"]);
    await rm(linkPath);
    await symlink("target-b.txt", linkPath);
    const after = await captureTaskEvidenceSubject(directory, task, ["docs/task-b/current.txt"]);

    assert.notEqual(before.candidateId, after.candidateId);
    assert.equal(
      compareTaskEvidenceFreshness(
        { taskId: task.id, subject: before } as Parameters<typeof compareTaskEvidenceFreshness>[0],
        after,
      ).freshness,
      "stale",
    );

    await rm(linkPath);
    await symlink(Buffer.from([0xff, 0x74, 0x61, 0x72, 0x67, 0x65, 0x74]), linkPath);
    const invalidUtf8Before = await captureTaskEvidenceSubject(directory, task, ["docs/task-b/current.txt"]);
    await rm(linkPath);
    await symlink(Buffer.from([0xfe, 0x74, 0x61, 0x72, 0x67, 0x65, 0x74]), linkPath);
    const invalidUtf8After = await captureTaskEvidenceSubject(directory, task, ["docs/task-b/current.txt"]);
    assert.notEqual(invalidUtf8Before.candidateId, invalidUtf8After.candidateId);
  });
});

test("candidate freshness includes committed revisions in scoped submodules", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await withTempDirectory(async (sourceDirectory) => {
      const sourceGit = async (...args: string[]) => {
        await execFileAsync("git", args, { cwd: sourceDirectory });
      };
      await sourceGit("init", "--quiet");
      await sourceGit("config", "user.email", "submodule@example.test");
      await sourceGit("config", "user.name", "Submodule Test");
      await mkdir(join(sourceDirectory, "src"), { recursive: true });
      const nestedSource = join(sourceDirectory, "src", "index.ts");
      await writeFile(nestedSource, "export const value = 1;\n", "utf8");
      await sourceGit("add", "src/index.ts");
      await sourceGit("commit", "--quiet", "-m", "initial submodule source");

      await execFileAsync("git", ["-c", "protocol.file.allow=always", "submodule", "add", sourceDirectory, "src/submodule"], { cwd: directory });
      await execFileAsync("git", ["add", "src/submodule", ".gitmodules"], { cwd: directory });
      await execFileAsync("git", ["commit", "--quiet", "-m", "add scoped submodule"], { cwd: directory });
      const submoduleDirectory = join(directory, "src", "submodule");
      const submoduleGit = async (...args: string[]) => {
        await execFileAsync("git", args, { cwd: submoduleDirectory });
      };
      const originalSubmoduleHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: submoduleDirectory })).stdout.trim();
      await submoduleGit("config", "user.email", "submodule@example.test");
      await submoduleGit("config", "user.name", "Submodule Test");
      const { task } = await loadTaskFile(join(directory, ".tasks", "0008-bounded-task.md"));

      const before = await captureTaskEvidenceSubject(directory, task, ["src/submodule"]);
      await writeFile(join(submoduleDirectory, "src", "index.ts"), "export const value = 2;\n", "utf8");
      await submoduleGit("add", "src/index.ts");
      await submoduleGit("commit", "--quiet", "-m", "change submodule source");
      await execFileAsync("git", ["add", "src/submodule"], { cwd: directory });

      const after = await captureTaskEvidenceSubject(directory, task, ["src/submodule"]);
      assert.notEqual(after.candidateId, before.candidateId);
      assert.equal(after.headSha, before.headSha);

      const stagedSubmoduleHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: submoduleDirectory })).stdout.trim();
      await execFileAsync("git", ["config", "submodule.src/submodule.ignore", "all"], { cwd: directory });
      await submoduleGit("checkout", "--quiet", "--detach", originalSubmoduleHead);
      await assert.rejects(() => captureTaskEvidenceSubject(directory, task, ["src/submodule"]), /Staged Git submodule revision differs/i);
      await submoduleGit("checkout", "--quiet", "--detach", stagedSubmoduleHead);

      await writeFile(join(submoduleDirectory, "src", "index.ts"), "export const value = 3;\n", "utf8");
      await assert.rejects(() => captureTaskEvidenceSubject(directory, task, ["src/submodule"]));
    });
  });
});

test("ignored submodule changes are visible before and after staging", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await withTempDirectory(async (sourceDirectory) => {
      const sourceGit = async (...args: string[]) => execFileAsync("git", args, { cwd: sourceDirectory });
      await sourceGit("init", "--quiet");
      await sourceGit("config", "user.email", "fixture@example.test");
      await sourceGit("config", "user.name", "Fixture");
      await writeFile(join(sourceDirectory, "content.txt"), "baseline\n", "utf8");
      await sourceGit("add", "content.txt");
      await sourceGit("commit", "--quiet", "-m", "submodule baseline");
      await execFileAsync("git", ["-c", "protocol.file.allow=always", "submodule", "add", sourceDirectory, "src/submodule"], { cwd: directory });
      await execFileAsync("git", ["add", ".gitmodules", "src/submodule"], { cwd: directory });
      await execFileAsync("git", ["commit", "--quiet", "-m", "submodule fixture"], { cwd: directory });
      await execFileAsync("git", ["config", "submodule.src/submodule.ignore", "all"], { cwd: directory });
      const submodule = join(directory, "src/submodule");
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
      await writeFile(join(submodule, "content.txt"), "dirty content\n", "utf8");
      await assert.rejects(
        verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b", checkFilesOnly: true }),
        /submodule worktree has uncommitted changes/,
      );
      await execFileAsync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-am", "new gitlink"], { cwd: submodule });
      const baseline = await readTaskBaseline(directory, "0008");
      assert.ok(baseline);
      assert.ok((await listTaskChangedFilesSinceBaseline(directory, baseline)).includes("src/submodule"));
      const taskPath = join(directory, ".tasks", "0008-bounded-task.md");
      const task = (await loadTaskFile(taskPath)).task;
      const scope = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline });
      assert.ok(scope.outOfScopeFiles.includes("src/submodule"));
      await execFileAsync("git", ["add", "src/submodule"], { cwd: directory });
      assert.ok((await listTaskChangedFilesSinceBaseline(directory, baseline)).includes("src/submodule"));
    });
  });
});

test("scope refuses a dirty nested submodule despite configured ignore values", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await withTempDirectory(async (sources) => {
      const git = (cwd: string, ...args: string[]) => execFileAsync("git", args, { cwd });
      const parent = join(sources, "parent");
      const child = join(sources, "child");
      for (const source of [parent, child]) {
        await mkdir(source);
        await git(source, "init", "--quiet");
        await git(source, "config", "user.email", "fixture@example.test");
        await git(source, "config", "user.name", "Fixture");
        await writeFile(join(source, "content.txt"), "baseline\n", "utf8");
        await git(source, "add", "content.txt");
        await git(source, "commit", "--quiet", "-m", "source baseline");
      }
      await git(parent, "-c", "protocol.file.allow=always", "submodule", "add", child, "child");
      await git(parent, "config", "-f", ".gitmodules", "submodule.child.ignore", "all");
      await git(parent, "add", ".gitmodules", "child");
      await git(parent, "commit", "--quiet", "-m", "add child");
      await git(directory, "-c", "protocol.file.allow=always", "submodule", "add", parent, "src/parent");
      await git(directory, "config", "-f", ".gitmodules", "submodule.src/parent.ignore", "all");
      await git(directory, "add", ".gitmodules", "src/parent");
      await git(directory, "commit", "--quiet", "-m", "add parent");
      await git(directory, "-c", "protocol.file.allow=always", "submodule", "update", "--init", "--recursive");
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
      await writeFile(join(directory, "src", "parent", "child", "content.txt"), "dirty nested worktree\n", "utf8");
      assert.ok((await listGitChangedFiles(directory)).includes("src/parent"));
      await assert.rejects(
        verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b", checkFilesOnly: true }),
        /submodule worktree has uncommitted changes/,
      );
      const nested = join(directory, "src", "parent", "child");
      await git(nested, "checkout", "--", "content.txt");
      await git(nested, "config", "core.checkStat", "minimal");
      await git(nested, "config", "core.trustctime", "false");
      await assert.rejects(listGitChangedFiles(directory), /configuration weakens index stat checks/);
    });
  });
});

test("candidate evidence fails closed when Git index and worktree diverge", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskPath = join(directory, ".tasks", "0008-bounded-task.md");
    const { task } = await loadTaskFile(taskPath);
    const candidatePath = join(directory, "docs", "task-b", "candidate.txt");
    await writeFile(candidatePath, "verified candidate\n", "utf8");
    await execFileAsync("git", ["add", "docs/task-b/candidate.txt"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "candidate baseline"], { cwd: directory });

    await writeFile(candidatePath, "staged candidate\n", "utf8");
    await execFileAsync("git", ["add", "docs/task-b/candidate.txt"], { cwd: directory });
    await writeFile(candidatePath, "worktree candidate\n", "utf8");

    await assert.rejects(
      () => captureTaskEvidenceSubject(directory, task, ["docs/task-b/candidate.txt"]),
      /Staged scoped files differ between Git index and worktree/,
    );
  });
});

test("candidate evidence rejects a restored source after a staged rename", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const oldPath = "docs/task-b/old-name.txt";
    const newPath = "docs/task-b/new-name.txt";
    await writeFile(join(directory, oldPath), "original\n", "utf8");
    await execFileAsync("git", ["add", oldPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "rename baseline"], { cwd: directory });
    const task = (await loadTaskFile(join(directory, ".tasks", "0008-bounded-task.md"))).task;
    await execFileAsync("git", ["mv", oldPath, newPath], { cwd: directory });
    await writeFile(join(directory, oldPath), "original\n", "utf8");
    await assert.rejects(
      () => captureTaskEvidenceSubject(directory, task, [oldPath, newPath]),
      /Staged deletion has a worktree path/i,
    );
  });
});

test("staged candidate checks fail closed on EOL conversion and never run custom clean filters", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await writeFile(join(directory, ".gitattributes"), "docs/task-b/*.txt text eol=lf\n", "utf8");
    await execFileAsync("git", ["add", ".gitattributes"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "EOL attributes"], { cwd: directory });
    const file = "docs/task-b/eol.txt";
    await writeFile(join(directory, file), "first\r\nsecond\r\n", "utf8");
    await execFileAsync("git", ["add", file], { cwd: directory });
    const task = (await loadTaskFile(join(directory, ".tasks", "0008-bounded-task.md"))).task;
    await assert.rejects(() => captureTaskEvidenceSubject(directory, task, [file]), /Staged scoped files differ/i);
    await execFileAsync("git", ["commit", "--quiet", "-m", "commit EOL candidate"], { cwd: directory });
    const subject = await captureTaskEvidenceSubject(directory, task, [file]);
    assert.match(subject.candidateId, /^candidate:/);
  });

  for (const driver of ["fixture", "unset", "unspecified"]) await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await writeFile(join(directory, ".gitattributes"), `docs/task-b/*.txt filter=${driver}\n`, "utf8");
    await execFileAsync("git", ["config", `filter.${driver}.clean`, "node -e \"process.stdin.on('data',c=>process.stdout.write(c.toString().toUpperCase()))\""], { cwd: directory });
    await execFileAsync("git", ["add", ".gitattributes"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "filter attributes"], { cwd: directory });
    const file = "docs/task-b/filter.txt";
    await writeFile(join(directory, file), "lowercase\n", "utf8");
    await execFileAsync("git", ["add", file], { cwd: directory });
    await execFileAsync("git", ["config", `filter.${driver}.clean`, "node -e \"require('fs').writeFileSync('filter-marker','ran');process.exit(1)\""], { cwd: directory });
    const task = (await loadTaskFile(join(directory, ".tasks", "0008-bounded-task.md"))).task;
    await assert.rejects(() => captureTaskEvidenceSubject(directory, task, [file]), /Staged scoped files differ/i);
    await assert.rejects(readFile(join(directory, "filter-marker")), { code: "ENOENT" });
  });
});

test("candidate capture rejects staged worktree changes after index comparison", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const file = "docs/task-b/race.txt";
    const absolute = join(directory, file);
    await writeFile(absolute, "staged bytes\n", "utf8");
    await execFileAsync("git", ["add", file], { cwd: directory });
    const task = (await loadTaskFile(join(directory, ".tasks", "0008-bounded-task.md"))).task;
    const originalRead = fsPromises.readFile;
    let fileReads = 0;
    fsPromises.readFile = (async (...args: Parameters<typeof readFile>) => {
      const result = await originalRead(...args);
      if (String(args[0]) === absolute && ++fileReads === 2) await writeFile(absolute, "changed after comparison\n", "utf8");
      return result;
    }) as typeof readFile;
    syncBuiltinESMExports();
    try {
      await assert.rejects(() => captureTaskEvidenceSubject(directory, task, [file]), /changed during candidate capture/i);
      assert.ok(fileReads >= 2);
    } finally {
      fsPromises.readFile = originalRead;
      syncBuiltinESMExports();
    }
  });
});

test("completion candidate discovers staged-only content drift against the claim baseline", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const relativePath = "docs/task-b/staged-only-content.txt";
    const candidatePath = join(directory, relativePath);
    await writeFile(candidatePath, "baseline bytes\n", "utf8");
    await execFileAsync("git", ["add", relativePath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "seed staged-only content candidate"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });

    await writeFile(candidatePath, "staged bytes\n", "utf8");
    await execFileAsync("git", ["add", relativePath], { cwd: directory });
    await writeFile(candidatePath, "baseline bytes\n", "utf8");

    const candidate = await captureTaskCompletionCandidate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
    });
    assert.ok(candidate.changedFiles.includes(relativePath));
    assert.equal(candidate.comparisonKnown, false);
    assert.ok(candidate.diagnostics.some((diagnostic) => /Staged scoped files differ between Git index and worktree/.test(diagnostic)));
    assert.equal(candidate.subject.candidateId, "candidate:unknown");
  });
});

test("completion candidate discovers staged-only mode drift with core.filemode disabled", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const relativePath = "docs/task-b/staged-only-mode.txt";
    const candidatePath = join(directory, relativePath);
    await writeFile(candidatePath, "same bytes\n", "utf8");
    await execFileAsync("git", ["add", relativePath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "seed staged-only mode candidate"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await execFileAsync("git", ["config", "core.filemode", "false"], { cwd: directory });

    await execFileAsync("git", ["update-index", "--chmod=+x", "--", relativePath], { cwd: directory });
    await chmod(candidatePath, 0o644);

    const candidate = await captureTaskCompletionCandidate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
    });
    assert.ok(candidate.changedFiles.includes(relativePath));
    assert.equal(candidate.comparisonKnown, false);
    assert.ok(candidate.diagnostics.some((diagnostic) => /Staged (?:scoped files differ between Git index and worktree|Git mode differs from the worktree entry)/.test(diagnostic)));
    assert.equal(candidate.subject.candidateId, "candidate:unknown");
  });
});

test("candidate evidence fails closed when staged task contract differs from worktree contract", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskPath = join(directory, ".tasks", "0008-bounded-task.md");
    const { task } = await loadTaskFile(taskPath);
    const changedTask = {
      ...task,
      acceptanceCriteria: [...task.acceptanceCriteria, "Staged contract drift is rejected."],
    };
    await writeTaskFile(taskPath, changedTask);
    await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
    await writeTaskFile(taskPath, task);

    await assert.rejects(
      () => captureTaskEvidenceSubject(directory, task, [".tasks/0008-bounded-task.md"]),
      /Staged task contract differs from the worktree task contract/,
    );
  });
});

test("candidate evidence detects staged executable-bit drift when core.filemode is disabled", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskPath = join(directory, ".tasks", "0008-bounded-task.md");
    const { task } = await loadTaskFile(taskPath);
    const relativePath = "docs/task-b/candidate-mode.txt";
    const candidatePath = join(directory, relativePath);
    await writeFile(candidatePath, "same bytes\n", "utf8");
    await execFileAsync("git", ["add", relativePath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "seed mode candidate"], { cwd: directory });
    await execFileAsync("git", ["config", "core.filemode", "false"], { cwd: directory });

    await execFileAsync("git", ["update-index", "--chmod=+x", "--", relativePath], { cwd: directory });
    await chmod(candidatePath, 0o644);

    await assert.rejects(
      () => captureTaskEvidenceSubject(directory, task, [relativePath]),
      /Staged Git mode differs from the worktree entry/,
    );
  });
});

test("candidate path discovery detects unstaged executable-bit changes when core.filemode is disabled", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const relativePath = "docs/task-b/candidate-unstaged-mode.txt";
    const candidatePath = join(directory, relativePath);
    await writeFile(candidatePath, "same bytes\n", "utf8");
    await execFileAsync("git", ["add", relativePath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "seed unstaged mode candidate"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    const baseline = await readTaskBaseline(directory, "0008");
    assert.ok(baseline);
    const { task } = await loadTaskFile(join(directory, ".tasks", "0008-bounded-task.md"));

    await execFileAsync("git", ["config", "core.filemode", "false"], { cwd: directory });
    const beforePaths = await listTaskChangedFilesSinceBaseline(directory, baseline);
    const before = await captureTaskEvidenceSubject(directory, task, beforePaths, baseline);
    await chmod(candidatePath, 0o755);

    const changedPaths = await listTaskChangedFilesSinceBaseline(directory, baseline);
    assert.ok(changedPaths.includes(relativePath));
    const after = await captureTaskEvidenceSubject(directory, task, changedPaths, baseline);
    assert.notEqual(after.candidateId, before.candidateId);
  });
});

test("a task baseline at another candidate HEAD can attribute its later bookkeeping commit", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const commits = await completeBoundedTaskB(directory, {
      afterDone: async (candidateSha) => {
        const head = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
        assert.equal(head, candidateSha);
        await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
      },
    });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed");
    assert.deepEqual(baseline?.provenOtherTaskCommits?.map(({ sha, taskId, kind }) => ({ sha, taskId, kind })), [
      { sha: commits.bookkeepingSha, taskId: "0008", kind: "completion-bookkeeping" },
    ]);
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, true);
    assert.deepEqual(result.changedFiles, []);
    assert.deepEqual(result.attribution?.excludedFiles, [".tasks/0008-bounded-task.md"]);
  });
});

for (const commitCount of [1, 2]) {
  for (const archiveCase of ["identical", "changed-at-move", "changed-and-restored", "copy-without-removal"]) {
    test(`archived ${commitCount === 1 ? "direct" : "chain"} proof: ${archiveCase}`, async () => {
      await withTempDirectory(async (directory) => {
        await setupReclaimRepo(directory);
        await writeFile(join(directory, ".gitignore"), ".agentic/\n", "utf8");
        const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
        await git("add", ".gitignore");
        await git("commit", "--quiet", "-m", "ignore operational state");
        await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
        const commits = commitCount === 1
          ? await completeBoundedTaskB(directory)
          : await completeTaskBChain(directory, { commitCount });
        await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
        assert.ok((await readTaskBaseline(directory, "0007"))?.provenOtherTaskCommits?.some(({ sha }) => sha === commits.candidateSha));
        const original = ".tasks/0008-bounded-task.md";
        const archived = ".tasks/archive/0008-bounded-task.md";
        const contents = await readFile(join(directory, original), "utf8");
        if (archiveCase === "copy-without-removal") {
          await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
          await writeFile(join(directory, archived), contents, "utf8");
          // Keep one current task ID while modeling an invalid copy: replace
          // the source with a different task, rather than a proper deletion.
          const source = (await loadTaskFile(join(directory, original))).task;
          await writeTaskFile(join(directory, original), { ...source, id: "0009", title: "Replacement" });
        } else {
          await archiveTask(directory, ".tasks", "0008");
        }
        if (archiveCase === "changed-at-move") {
          await writeFile(join(directory, archived), contents.replace("Bounded Task B", "Changed Contract"), "utf8");
        }
        await git("add", original, archived);
        await git("commit", "--quiet", "-m", "archive task");
        if (archiveCase === "changed-and-restored") {
          await writeFile(join(directory, archived), contents.replace("Bounded Task B", "Temporary Contract"), "utf8");
          await git("add", archived);
          await git("commit", "--quiet", "-m", "mutate archive");
          await writeFile(join(directory, archived), contents, "utf8");
          await git("add", archived);
          await git("commit", "--quiet", "-m", "restore archive");
        }
        const baseline = await readTaskBaseline(directory, "0007");
        const proven = baseline?.provenOtherTaskCommits ?? [];
        assert.equal(proven.some(({ sha }) => sha === commits.candidateSha), archiveCase === "identical");
        assert.equal(proven.some(({ sha }) => sha === commits.bookkeepingSha), archiveCase === "identical");
        if (archiveCase === "identical" && "chainShas" in commits) {
          assert.ok(commits.chainShas.every((sha) => proven.some((commit) => commit.sha === sha)));
        }
        // Archival itself needs its own task attribution; the move cannot be
        // swallowed into the archived task's completion proof.
        const archiveSha = (await git("rev-parse", "HEAD")).stdout.trim();
        assert.ok(!proven.some(({ sha }) => sha === archiveSha));
      });
    });
  }
}

test("completed multi-commit task chain is excluded from a stale baseline scope", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const commits = await completeTaskBChain(directory, { commitCount: 2 });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed");
    assert.deepEqual(baseline?.provenOtherTaskCommits?.map(({ sha, taskId, kind }) => ({ sha, taskId, kind })), [
      { sha: commits.firstSha, taskId: "0008", kind: "task-candidate" },
      { sha: commits.candidateSha, taskId: "0008", kind: "task-candidate" },
      { sha: commits.bookkeepingSha, taskId: "0008", kind: "completion-bookkeeping" },
    ]);

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, true, verified.diagnostics.join("; "));
    assert.deepEqual(verified.changedFiles, []);
    assert.deepEqual(
      verified.attribution?.excludedFiles?.sort(),
      [...commits.files, ".tasks/0008-bounded-task.md"].sort(),
    );
  });
});

test("completed task with a first-commit task file is excluded from a stale baseline scope", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepoWithUntrackedTaskB(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const commits = await completeTaskBChain(directory, { commitCount: 1, includeTaskFileInFirstCommit: true });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed");
    assert.deepEqual(baseline?.provenOtherTaskCommits?.map(({ sha, taskId, kind }) => ({ sha, taskId, kind })), [
      { sha: commits.candidateSha, taskId: "0008", kind: "task-candidate" },
      { sha: commits.bookkeepingSha, taskId: "0008", kind: "completion-bookkeeping" },
    ]);

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, true, verified.diagnostics.join("; "));
    assert.deepEqual(verified.changedFiles, []);
    assert.deepEqual(
      verified.attribution?.excludedFiles?.sort(),
      [...commits.files, ".tasks/0008-bounded-task.md"].sort(),
    );
  });
});

test("completed first-commit task chain accepts terminal completion notes", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepoWithUntrackedTaskB(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const commits = await completeTaskBChain(directory, {
      commitCount: 1,
      includeTaskFileInFirstCommit: true,
      addCompletionNote: true,
    });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed", baseline?.lineageDiagnostic);
    assert.deepEqual(baseline?.provenOtherTaskCommits?.map(({ sha, taskId, kind }) => ({ sha, taskId, kind })), [
      { sha: commits.candidateSha, taskId: "0008", kind: "task-candidate" },
      { sha: commits.bookkeepingSha, taskId: "0008", kind: "completion-bookkeeping" },
    ]);

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, true, verified.diagnostics.join("; "));
    assert.deepEqual(verified.changedFiles, []);
  });
});

test("multi-commit and first-commit task chains are excluded together from a stale baseline scope", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      return execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
    await mkdir(join(directory, "secrets"), { recursive: true });
    await mkdir(join(directory, "docs", "task-b"), { recursive: true });
    await mkdir(join(directory, "extra"), { recursive: true });
    await writeFile(join(directory, "secrets", "config.txt"), "clean\n", "utf8");
    await writeTaskFile(join(directory, ".tasks", "0007-scoped-task.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: ["secrets/**"],
      verificationCommands: [],
      verification: [
        { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
      ],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await writeTaskFile(join(directory, ".tasks", "0008-bounded-task.md"), {
      ...TASK,
      id: "0008",
      title: "Bounded Task B",
      risk: "low",
      dependsOn: [],
      allowedFiles: ["docs/task-b/**", "tooling/**"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [
        { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
      ],
    });
    await writeTaskFile(join(directory, ".tasks", "0009-bounded-task-c.md"), {
      ...TASK,
      id: "0009",
      title: "Bounded Task C",
      risk: "low",
      dependsOn: [],
      allowedFiles: ["extra/**"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [
        { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
      ],
    });
    await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "opencode", model: "m1" });
    await registerAgent(directory, { id: "agent-b", developer: "bob", platform: "opencode", model: "m1" });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const chain = await completeTaskBChain(directory, { commitCount: 4, includeTaskFileInFirstCommit: true });

    const owner = "agent-b";
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0009", owner });
    await writeFile(join(directory, "extra", "change.md"), "task C change\n", "utf8");
    await git("add", "extra/change.md", ".tasks/0009-bounded-task-c.md");
    await git("commit", "--quiet", "-m", "ordinary commit text");
    const candidateC = (await git("rev-parse", "HEAD")).stdout.trim();
    const verificationC = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0009",
      owner,
      runCommand: async () => 0,
    });
    assert.equal(verificationC.passed, true, verificationC.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0009", owner });
    await git("add", ".tasks/0009-bounded-task-c.md");
    await git("commit", "--quiet", "-m", "completion bookkeeping");
    const bookkeepingC = (await git("rev-parse", "HEAD")).stdout.trim();

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed", baseline?.lineageDiagnostic);
    assert.deepEqual(
      baseline?.provenOtherTaskCommits?.map(({ sha, taskId, kind }) => ({ sha, taskId, kind })),
      [
        ...chain.chainShas.map((sha) => ({ sha, taskId: "0008", kind: "task-candidate" })),
        { sha: chain.bookkeepingSha, taskId: "0008", kind: "completion-bookkeeping" },
        { sha: candidateC, taskId: "0009", kind: "task-candidate" },
        { sha: bookkeepingC, taskId: "0009", kind: "completion-bookkeeping" },
      ],
    );

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, true, verified.diagnostics.join("; "));
    assert.deepEqual(verified.changedFiles, []);
    assert.ok(verified.attribution?.excludedFiles?.includes(".tasks/0008-bounded-task.md"));
    assert.ok(verified.attribution?.excludedFiles?.includes(".tasks/0009-bounded-task-c.md"));
    assert.ok(verified.attribution?.excludedFiles?.includes("extra/change.md"));
  });
});

test("chain commit that temporarily touched an out-of-scope path is not proven", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const owner = "agent-b";
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
    await writeFile(join(directory, "docs", "task-b", "change-1.md"), "task B change 1\n", "utf8");
    await writeFile(join(directory, "src", "core", "tasks", "borrowed.ts"), "borrowed\n", "utf8");
    await execFileAsync("git", ["add", "docs/task-b/change-1.md", "src/core/tasks/borrowed.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "ordinary commit text"], { cwd: directory });
    await writeFile(join(directory, "docs", "task-b", "change-2.md"), "task B change 2\n", "utf8");
    await execFileAsync("git", ["rm", "--quiet", "src/core/tasks/borrowed.ts"], { cwd: directory });
    await execFileAsync("git", ["add", "docs/task-b/change-2.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "ordinary commit text"], { cwd: directory });
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner,
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
    await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "completion bookkeeping"], { cwd: directory });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening", baseline?.lineageDiagnostic);
    assert.deepEqual(baseline?.provenOtherTaskCommits ?? [], []);

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, false);
    assert.ok(verified.outOfScopeFiles.includes("docs/task-b/change-1.md"));
    assert.ok(verified.outOfScopeFiles.includes("docs/task-b/change-2.md"));
  });
});

test("chain with a non-lifecycle task-file edit is not proven", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const owner = "agent-b";
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
    await writeFile(join(directory, "docs", "task-b", "change-1.md"), "task B change 1\n", "utf8");
    await execFileAsync("git", ["add", "docs/task-b/change-1.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "ordinary commit text"], { cwd: directory });
    const taskPath = join(directory, ".tasks", "0008-bounded-task.md");
    const rewritten = (await readFile(taskPath, "utf8")).replace("Bounded Task B", "Renamed Task B");
    await writeFile(taskPath, rewritten, "utf8");
    await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "rename task contract"], { cwd: directory });
    const amendment = await previewTaskContractAmendment({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      actor: "operator-1",
      reason: "Approve the intervening task-title contract rename.",
    });
    await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner,
      reason: "Approve the intervening task-title contract rename.",
      contractAmendment: { actor: amendment.actor, approvalDigest: amendment.approvalDigest },
    });
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner,
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner });
    await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "completion bookkeeping"], { cwd: directory });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening", baseline?.lineageDiagnostic);
    assert.deepEqual(baseline?.provenOtherTaskCommits ?? [], []);

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, false);
    assert.ok(verified.outOfScopeFiles.includes("docs/task-b/change-1.md"));
  });
});

test("a task file introduced only after the first chain commit is not proven", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepoWithUntrackedTaskB(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await completeTaskBChain(directory, { commitCount: 2, taskFileCommitIndex: 1 });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.ok(!(baseline?.provenOtherTaskCommits ?? []).some((commit) => commit.taskId === "0008"));
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.ok(result.outOfScopeFiles.includes("docs/task-b/change-1.md"));
  });
});

test("a material contract mutation restored before completion does not prove the chain", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskBPath = join(directory, ".tasks", "0008-bounded-task.md");
    const original = (await loadTaskFile(taskBPath)).task;
    await completeTaskBChain(directory, {
      commitCount: 3,
      taskFileCommitIndexes: [1, 2],
      beforeCommit: async (_root, index) => {
        if (index === 1) {
          await writeTaskFile(taskBPath, {
            ...(await loadTaskFile(taskBPath)).task,
            allowedFiles: [...original.allowedFiles, "temporary/**"],
          });
        }
        if (index === 2) {
          const current = (await loadTaskFile(taskBPath)).task;
          await writeTaskFile(taskBPath, {
            ...current,
            allowedFiles: original.allowedFiles,
          });
        }
      },
    });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.ok(!(baseline?.provenOtherTaskCommits ?? []).some((commit) => commit.taskId === "0008"));
    assert.equal((await verifyScopedTask(directory)).passed, false);
  });
});

test("reclaim fails closed when a released task contract widens", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, allowedFiles: [...task.allowedFiles, "**"] });
    await execFileAsync("git", ["add", ".tasks/0007-scoped-task.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "released task contract change"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /task contract|task-file|changed/i);
    await assert.rejects(
      verifyScopedTask(directory),
      /Task contract changed since the authoritative/,
    );
  });
});

test("claim rejects another mutable task and succeeds after canonical release", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await assert.rejects(
      () => claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" }),
      /release.*current task|apk workspaces prepare/i,
    );
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const claimed = await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    assert.equal(claimed.state, "doing");
  });
});

test("an active task with an overlapping scope makes a later task chain ambiguous", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskBPath = join(directory, ".tasks", "0008-bounded-task.md");
    const taskB = (await loadTaskFile(taskBPath)).task;
    await writeTaskFile(taskBPath, {
      ...taskB,
      allowedFiles: [...taskB.allowedFiles, "src/core/tasks/**"],
    });
    await execFileAsync("git", ["add", taskBPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "prepare overlapping task scope"], { cwd: directory });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const sharedPath = join(directory, "src", "core", "tasks", "shared.ts");
    await writeFile(sharedPath, "task A\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/shared.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "intervening shared work"], { cwd: directory });
    const activeTaskCommit = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();

    const taskBWorktree = `${directory}-task-b`;
    await execFileAsync("git", ["worktree", "add", "--quiet", "--detach", taskBWorktree, "HEAD~1"], { cwd: directory });
    try {
      await registerAgent(taskBWorktree, { id: "agent-b", developer: "bob", platform: "opencode", model: "m1" });
      await claimTask({ rootDirectory: taskBWorktree, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
      await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: taskBWorktree });
      await execFileAsync("git", ["commit", "--quiet", "-m", "task B claim bookkeeping"], { cwd: taskBWorktree });
      await execFileAsync("git", ["cherry-pick", activeTaskCommit], { cwd: taskBWorktree });
      await mkdir(join(taskBWorktree, "docs", "task-b"), { recursive: true });
      await writeFile(join(taskBWorktree, "docs", "task-b", "change.md"), "task B change\n", "utf8");
      await execFileAsync("git", ["add", "docs/task-b/change.md"], { cwd: taskBWorktree });
      await execFileAsync("git", ["commit", "--quiet", "-m", "bounded task B work"], { cwd: taskBWorktree });
      const verification = await verifyTask({
        rootDirectory: taskBWorktree,
        taskDirectory: ".tasks",
        taskId: "0008",
        owner: "agent-b",
        runCommand: async () => 0,
      });
      assert.equal(verification.passed, true, verification.diagnostics.join("; "));
      await doneTask({ rootDirectory: taskBWorktree, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
      await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: taskBWorktree });
      await execFileAsync("git", ["commit", "--quiet", "-m", "task B completion bookkeeping"], { cwd: taskBWorktree });
      const taskBHead = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: taskBWorktree })).stdout.trim();
      await execFileAsync("git", ["merge", "--quiet", "--no-ff", "--no-edit", taskBHead], { cwd: directory });

      for (const relativePath of [TASK_BASELINES_PATH, TASK_EVIDENCE_PATH]) {
        const source = await readFile(join(taskBWorktree, relativePath), "utf8");
        await appendFile(join(directory, relativePath), source, "utf8");
      }
      const taskBRunEvents = await readRunLog(taskBWorktree);
      await appendFile(join(directory, ".agentic", "runs.jsonl"), `${taskBRunEvents.map((event) => JSON.stringify(event)).join("\n")}\n`, "utf8");

      const baselineB = await readTaskBaseline(directory, "0008");
      assert.equal(baselineB?.lineageStatus, "intervening");
      assert.ok(!(baselineB?.provenOtherTaskCommits ?? []).some((commit) => commit.sha === activeTaskCommit));
      assert.match(baselineB?.lineageDiagnostic ?? "", /active task 0007|ambiguous|scope fails closed/i);
    } finally {
      await execFileAsync("git", ["worktree", "remove", "--force", taskBWorktree], { cwd: directory });
    }
  });
});

test("completed task B cannot swallow an authoritative active task A commit", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskBPath = join(directory, ".tasks", "0008-bounded-task.md");
    const taskB = (await loadTaskFile(taskBPath)).task;
    await writeTaskFile(taskBPath, {
      ...taskB,
      allowedFiles: [...taskB.allowedFiles, "src/core/tasks/**", ".tasks/0007-scoped-task.md"],
    });
    await execFileAsync("git", ["add", taskBPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "prepare overlapping task scope"], { cwd: directory });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskBBaseline = await captureTaskBaseline(
      directory,
      "0008",
      "agent-b",
      ".tasks/0008-bounded-task.md",
      "claim",
    );
    const sharedPath = join(directory, "src", "core", "tasks", "shared.ts");
    await writeFile(sharedPath, "task A\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/shared.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "legacy task A work"], { cwd: directory });
    const taskACommit = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const taskBState = await loadTaskFile(taskBPath);
    await writeTaskFile(taskBPath, {
      ...taskBState.task,
      state: "doing",
      owner: "agent-b",
    });
    await writeFile(join(directory, "docs", "task-b", "change.md"), "task B change\n", "utf8");
    await execFileAsync("git", ["add", taskBPath, "docs/task-b/change.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "task B work"], { cwd: directory });
    const taskBCandidate = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();

    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "agent-b",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await execFileAsync("git", ["add", taskBPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "completion bookkeeping"], { cwd: directory });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baselineA = await readTaskBaseline(directory, "0007");
    assert.equal(baselineA?.lineageStatus, "intervening");
    assert.ok(!(baselineA?.provenOtherTaskCommits ?? []).some((commit) => (
      commit.taskId === "0008"
      && (commit.sha === taskACommit || commit.sha === taskBCandidate)
    )));
    assert.ok(
      (baselineA?.lineageDiagnostic ?? "").match(/active task 0007|ambiguous|scope fails closed/i),
      baselineA?.lineageDiagnostic,
    );
    assert.ok(taskBBaseline.baselineId.length > 0);
  });
});

for (const commitCount of [1, 2]) {
  test(`ambiguous legacy lifecycle rejects a ${commitCount === 1 ? "direct candidate" : "chain"} foreign proof`, async () => {
    await withTempDirectory(async (directory) => {
      await setupReclaimRepo(directory);
      const taskBPath = join(directory, ".tasks", "0008-bounded-task.md");
      const taskB = (await loadTaskFile(taskBPath)).task;
      await writeTaskFile(taskBPath, {
        ...taskB,
        allowedFiles: [...taskB.allowedFiles, "src/core/tasks/**"],
      });
      await execFileAsync("git", ["add", taskBPath], { cwd: directory });
      await execFileAsync("git", ["commit", "--quiet", "-m", "prepare shared scope"], { cwd: directory });
      const baselineSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
      const sharedFile = "src/core/tasks/shared.ts";
      const commits = commitCount === 1
        ? await completeBoundedTaskB(directory, { path: sharedFile })
        : await completeTaskBChain(directory, {
          commitCount,
          beforeCommit: async (_root, index) => {
            if (index === 0) {
              await writeFile(join(directory, sharedFile), "shared work\n", "utf8");
              await execFileAsync("git", ["add", sharedFile], { cwd: directory });
            }
          },
        });
      if (commitCount === 1) {
        const parent = (await execFileAsync("git", ["rev-parse", `${commits.candidateSha}^`], { cwd: directory })).stdout.trim();
        assert.equal(parent, baselineSha, "fixture must exercise the direct-child proof");
      }
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
      const valid = await readTaskBaseline(directory, "0007");
      assert.ok(valid?.provenOtherTaskCommits?.some(({ sha }) => sha === commits.candidateSha));

      // Model legacy interrupted evidence: the release exists but its Git
      // boundary is missing. This is fixture corruption, not a valid workflow.
      const records = (await readFile(join(directory, TASK_BASELINES_PATH), "utf8"))
        .trim().split("\n").map((line) => JSON.parse(line) as TaskClaimBaseline);
      const release = records.find((record) => record.taskId === "0007" && record.phase === "release");
      assert.ok(release);
      release.repository = "none";
      delete release.headSha;
      await writeFile(join(directory, TASK_BASELINES_PATH), `${records.map((record) => JSON.stringify(record)).join("\n")}\n`, "utf8");

      const baselineA = await readTaskBaseline(directory, "0007");
      assert.ok(!(baselineA?.provenOtherTaskCommits ?? []).some(({ sha }) => sha === commits.candidateSha));
      assert.equal(baselineA?.lineageStatus, "intervening");
      assert.match(baselineA?.lineageDiagnostic ?? "", /active task 0007.*ambiguous lifecycle.*ownership fails closed/i);
      const baselineB = await readTaskBaseline(directory, "0008");
      assert.ok(!(baselineB?.provenOtherTaskCommits ?? []).some(({ sha }) => sha === commits.candidateSha));
      assert.match(baselineB?.lineageDiagnostic ?? "", /active task 0007.*ambiguous lifecycle/i);
      const verification = await verifyScopedTask(directory);
      assert.equal(verification.passed, false);
      assert.ok(verification.changedFiles.includes(sharedFile));
      assert.ok(!verification.attribution?.excludedFiles.includes(sharedFile));
    });
  });
}

test("a released task is not a competing owner for a foreign commit after reclaim", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskBPath = join(directory, ".tasks", "0008-bounded-task.md");
    const taskB = (await loadTaskFile(taskBPath)).task;
    await writeTaskFile(taskBPath, {
      ...taskB,
      allowedFiles: [...taskB.allowedFiles, "src/core/tasks/**"],
    });
    const taskCPath = join(directory, ".tasks", "0009-stale-task.md");
    await writeTaskFile(taskCPath, {
      ...TASK,
      id: "0009",
      title: "Stale Task C",
      allowedFiles: ["docs/task-c/**", ".tasks/0007-scoped-task.md"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [
        { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
      ],
    });
    await execFileAsync("git", ["add", taskBPath, taskCPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "prepare overlapping stale baseline"], { cwd: directory });

    await captureTaskBaseline(directory, "0009", "agent-c", ".tasks/0009-stale-task.md", "claim");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });

    await writeFile(join(directory, "src", "core", "tasks", "shared.ts"), "task B\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/shared.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "task B shared work"], { cwd: directory });
    const taskBCandidate = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "agent-b",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await execFileAsync("git", ["add", taskBPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "task B completion bookkeeping"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baselineC = await readTaskBaseline(directory, "0009");
    assert.equal(baselineC?.lineageStatus, "attributed", baselineC?.lineageDiagnostic);
    assert.ok(baselineC?.provenOtherTaskCommits?.some((commit) => (
      commit.sha === taskBCandidate && commit.taskId === "0008"
    )));
    assert.doesNotMatch(baselineC?.lineageDiagnostic ?? "", /active task 0007.*ambiguous/i);
  });
});

test("overlapping completed task chains fail closed as ambiguous", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskCPath = join(directory, ".tasks", "0009-bounded-task-c.md");
    await writeTaskFile(taskCPath, {
      ...TASK,
      id: "0009",
      title: "Bounded Task C",
      risk: "low",
      dependsOn: [],
      allowedFiles: ["docs/task-b/**", "extra/**", ".tasks/0008-bounded-task.md"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [
        { id: "check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "true" },
      ],
    });
    await execFileAsync("git", ["add", ".tasks/0009-bounded-task-c.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "add task c contract"], { cwd: directory });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await completeTaskBChain(directory, { commitCount: 2 });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0009", owner: "agent-b" });
    await mkdir(join(directory, "extra"), { recursive: true });
    await writeFile(join(directory, "extra", "change.md"), "task C change\n", "utf8");
    await execFileAsync("git", ["add", "extra/change.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "ordinary commit text"], { cwd: directory });
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0009",
      owner: "agent-b",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0009", owner: "agent-b" });
    await execFileAsync("git", ["add", ".tasks/0009-bounded-task-c.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "completion bookkeeping"], { cwd: directory });
    const bookkeepingC = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    const proven = baseline?.provenOtherTaskCommits ?? [];
    assert.ok(proven.some((entry) => entry.taskId === "0009" && entry.kind === "task-candidate"));
    assert.ok(proven.some((entry) => entry.sha === bookkeepingC && entry.taskId === "0009" && entry.kind === "completion-bookkeeping"));
    assert.ok(proven.some((entry) => entry.taskId === "0008"), "sequentially completed task B has a bounded candidate proof");

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, true, verified.diagnostics.join("; "));
    assert.deepEqual(verified.changedFiles, []);
  });
});

test("a dirty file introduced during release keeps reclaim lineage ambiguous", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await completeBoundedTaskB(directory);
    await writeFile(join(directory, "src", "core", "tasks", "released-dirty.ts"), "changed while released\n", "utf8");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /released-dirty\.ts.*changed while the task was released/i);
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.equal(result.attribution?.lineageStatus, "intervening");
  });
});

test("operator-approved attribution permits review after released lineage ambiguity", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const commits = await completeBoundedTaskB(directory);
    await writeFile(join(directory, "src", "core", "tasks", "released-dirty.ts"), "changed while released\n", "utf8");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    const decision = await recordTaskHumanDecision({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      recorder: "agent-a",
      actor: "repo-operator",
      decision: "accept-attribution",
      acceptedCommits: [commits.candidateSha, commits.bookkeepingSha],
      reason: "Urgent hotfix execution.",
    });
    assert.equal(decision.gateEligible, true);

    const prepared = await prepareTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "agent-b",
    });
    const review = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "agent-b",
      reviewRunId: prepared.reviewRunId,
      outcome: "pass",
    });
    assert.equal(review.outcome, "pass");
  });
});

test("active task keeps its own earlier commit and excludes a later proven task candidate", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await writeFile(join(directory, "secrets", "config.txt"), "pre-existing dirty\n", "utf8");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await writeFile(join(directory, "src", "core", "tasks", "owned.ts"), "owned by A\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/owned.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "candidate work"], { cwd: directory });
    await completeBoundedTaskB(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, true);
    assert.deepEqual(result.outOfScopeFiles, []);
    assert.deepEqual(result.attribution?.attributedFiles, ["src/core/tasks/owned.ts"]);
    assert.deepEqual(result.attribution?.preExistingFiles, ["secrets/config.txt"]);
    assert.ok(result.attribution?.excludedFiles.includes("docs/task-b/change.md"));
  });
});

test("dirty changes to an excluded file after lineage resolution fail scope closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const commits = await completeBoundedTaskB(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed");

    await writeFile(join(directory, commits.file), "edited after lineage resolution\n", "utf8");
    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));
    const snapshot = await captureTaskScope({ rootDirectory: directory, task, baseline });
    assert.equal(snapshot.comparisonKnown, false);
    assert.ok(snapshot.diagnostics.some((diagnostic) => /working-tree file .*overlaps an excluded task commit/i.test(diagnostic)));
  });
});

test("another task cannot launder active task dirty work by adopting it as pre-existing", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await writeFile(join(directory, "docs", "task-b", "change.md"), "created by active task A\n", "utf8");
    await completeBoundedTaskB(directory, { contents: "committed by task B\n" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /docs\/task-b\/change\.md.*(already dirty at that task's baseline|changed while the task was released)/i);
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.equal(result.attribution?.lineageStatus, "intervening");
  });
});

test("a proven unrelated commit cannot hide task A's committed scope violation", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await writeFile(join(directory, "secrets", "config.txt"), "A changed forbidden file\n", "utf8");
    await execFileAsync("git", ["add", "secrets/config.txt"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "out of scope"], { cwd: directory });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const commits = await completeBoundedTaskB(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.deepEqual(result.outOfScopeFiles, ["secrets/config.txt"]);
    assert.ok(result.attribution?.excludedFiles.includes(commits.file));
  });
});

test("a tooling change is excluded only when its commit has bounded task provenance", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const toolingCommit = await completeBoundedTaskB(directory, { path: "tooling/apk-core.ts" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, true);
    assert.ok(result.attribution?.excludedCommits.some((commit) => commit.sha === toolingCommit.candidateSha));
    assert.ok(result.attribution?.excludedFiles.includes(toolingCommit.file));
  });
});

test("same-file overlap between task A history and a proven task B commit fails closed", async () => {
  for (const owner of ["agent-a", "agent-b"]) {
    await withTempDirectory(async (directory) => {
      await setupReclaimRepo(directory);
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
      await writeFile(join(directory, "docs", "task-b", "change.md"), "A touched this first\n", "utf8");
      await execFileAsync("git", ["add", "docs/task-b/change.md"], { cwd: directory });
      await execFileAsync("git", ["commit", "--quiet", "-m", "A commit"], { cwd: directory });
      await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
      await completeBoundedTaskB(directory, { contents: "B changed the same file\n", owner });
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

      const baseline = await readTaskBaseline(directory, "0007");
      assert.equal(baseline?.lineageStatus, "intervening");
      assert.match(baseline?.lineageDiagnostic ?? "", /overlap.*docs\/task-b\/change\.md/i);
      const result = await verifyScopedTask(directory);
      assert.equal(result.passed, false);
      assert.equal(result.attribution?.lineageStatus, "intervening");
    });
  }
});

test("merge history between release and reclaim has a bounded fail-closed diagnostic", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "side"], { cwd: directory });
    await writeFile(join(directory, "src", "core", "tasks", "side.ts"), "side\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/side.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "side"], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
    await writeFile(join(directory, "src", "core", "tasks", "main.ts"), "main\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/main.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "main"], { cwd: directory });
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", "side", "-m", "merge"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /merge|unproven|proven.*fails closed/i);
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.equal(result.attribution?.lineageStatus, "intervening");
  });
});

test("a clean merge of independently proven task history is attributed without blocking scope", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "proven-side"], { cwd: directory });
    const completed = await completeBoundedTaskB(directory);
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", "proven-side", "-m", "merge proven task"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed");
    assert.deepEqual(baseline?.provenOtherTaskCommits?.map(({ sha, taskId, kind }) => ({ sha, taskId, kind })), [
      { sha: completed.candidateSha, taskId: "0008", kind: "task-candidate" },
      { sha: completed.bookkeepingSha, taskId: "0008", kind: "completion-bookkeeping" },
    ]);
    assert.equal(baseline?.mergeCommits?.length, 1);
    assert.equal(baseline?.mergeCommits?.[0]?.parents.length, 2);
    assert.ok(baseline?.mergeCommits?.[0]?.files.includes(completed.file));

    const verified = await verifyScopedTask(directory);
    assert.equal(verified.passed, true, verified.diagnostics.join("; "));
    assert.deepEqual(verified.changedFiles, []);
    assert.deepEqual(verified.attribution?.mergeCommits, baseline?.mergeCommits);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    assert.deepEqual(gate.attribution?.mergeCommits, baseline?.mergeCommits);
    assert.deepEqual(provenance.scopeAttribution?.mergeCommits, baseline?.mergeCommits);
    assert.match(renderTaskVerifyResult(verified), /merge .*parents=.*inherited-from=/i);
    assert.match(renderTaskCompletionGate(gate), /merge .*parents=.*inherited-from=/i);
    assert.match(renderTaskProvenance(provenance), /merge .*parents=.*inherited-from=/i);
  });
});

test("merge tree batches preserve literal paths, file-to-directory changes and fail closed on a broken listing", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const shape = "docs/task-b/shape";
    await writeFile(join(directory, shape), "original");
    await git("add", "--", shape);
    await git("commit", "-qm", "file before directory");
    const main = (await git("branch", "--show-current")).stdout.trim();
    const claim = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    await claimTask(claim);
    await releaseTask(claim);
    await git("switch", "-qc", "incoming");
    // Cross the command length budget without hitting the attribution limit.
    const names = ["shape/child", "a*b", "a[b]", "a\tb", "空 白", "ab",
      ...Array.from({ length: 60 }, (_, i) => `${i}-${"x".repeat(120)}`)];
    const paths = names.map(name => "docs/task-b/" + name);
    const side = await completeTaskBChain(directory, {
      commitCount: 1, includeTaskFileInFirstCommit: true,
      async beforeCommit() {
        await unlink(join(directory, shape));
        await mkdir(join(directory, shape));
        for (const path of paths) await writeFile(join(directory, path), path);
        await git("add", "--", "docs/task-b");
      },
    });
    await git("switch", "-q", main);
    await git("merge", "--no-ff", "-qm", "verified changes", "incoming");
    await claimTask(claim);
    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed", baseline?.lineageDiagnostic);
    assert.deepEqual(baseline?.mergeCommits?.[0].inheritedFrom, [side.bookkeepingSha]);
    assert.deepEqual(baseline?.mergeCommits?.[0].files,
      [...paths, shape, ...side.files, ".tasks/0008-bounded-task.md"].sort());

    const bin = join(directory, ".git/bin");
    await mkdir(bin);
    const wrapper = join(bin, "git");
    const originalPath = process.env.PATH;
    try {
      process.env.PATH = `${bin}:${originalPath}`;
      for (const fault of ["printf 'truncated'", "exit 1"]) {
        await writeFile(wrapper, `#!/bin/sh
case "$*" in
  *" ls-tree -z "*" :(literal)"*" :(literal)"*) ${fault}; exit 0 ;;
esac
PATH="\${PATH#*:}" exec git "$@"
`, { mode: 0o755 });
        const broken = await readTaskBaseline(directory, "0007");
        assert.equal(broken?.lineageStatus, "intervening");
        assert.match(broken?.lineageDiagnostic ?? "", /unresolved merge-resolution paths/);
      }
    } finally {
      process.env.PATH = originalPath;
    }
  });
});

for (const scenario of ["attributes an independently completed task", "rejects reverted unproven work", "rejects discarding proven dependency content"]) test(`second-parent scope ${scenario}`, async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const root = (await git("branch", "--show-current")).stdout.trim();
    await git("branch", "completed-side");
    const anchorPath = "src/core/tasks/anchor.ts";
    await writeFile(join(directory, anchorPath), "export {};\n", "utf8");
    await git("add", anchorPath);
    await git("commit", "--quiet", "-m", "canonical integration anchor");
    const anchor = (await git("rev-parse", "HEAD")).stdout.trim();
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await git("add", ".tasks/0007-scoped-task.md");
    await git("commit", "--quiet", "-m", "integration task claim");
    await git("checkout", "--quiet", "completed-side");
    const completed = await completeBoundedTaskB(directory);
    if (scenario === "rejects reverted unproven work") {
      const unknownPath = "src/core/tasks/unproven.ts";
      await mkdir(join(directory, "src/core/tasks"), { recursive: true });
      await writeFile(join(directory, unknownPath), "export {};\n", "utf8");
      await git("add", unknownPath);
      await git("commit", "--quiet", "-m", "unproven work within integration scope");
      await git("revert", "--quiet", "--no-edit", "HEAD");
    }
    if (scenario === "rejects discarding proven dependency content") {
      await git("merge", "--quiet", "--no-commit", "--no-ff", root);
      await git("rm", completed.file);
      await git("commit", "--quiet", "-m", "discard dependency runtime but retain its task record");
    } else {
      await git("merge", "--quiet", "--no-ff", root, "-m", "merge integration anchor as second parent");
    }
    const secondParent = (await git("rev-parse", "HEAD^2")).stdout.trim();
    assert.ok(secondParent);
    await git("merge-base", "--is-ancestor", anchor, secondParent);
    const baseline = await readTaskBaseline(directory, "0007");
    const verification = await verifyScopedTask(directory);
    if (scenario === "rejects reverted unproven work") {
      assert.equal(baseline?.lineageStatus, "intervening");
      assert.match(baseline?.lineageDiagnostic ?? "", /unproven branch commit.*unproven\.ts/);
      assert.equal(verification.passed, false);
    } else if (scenario === "rejects discarding proven dependency content") {
      assert.equal(baseline?.lineageStatus, "intervening");
      assert.match(baseline?.lineageDiagnostic ?? "", /unresolved merge-resolution paths.*docs\/task-b\/change\.md/);
      assert.equal(verification.passed, false);
      const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
      assert.equal(gate.passed, false);
    } else {
      assert.equal(baseline?.lineageStatus, "attributed", baseline?.lineageDiagnostic);
      assert.deepEqual(baseline?.provenOtherTaskCommits?.map(({ sha }) => sha), [completed.candidateSha, completed.bookkeepingSha]);
      assert.equal(verification.passed, true, verification.diagnostics.join("; "));
      assert.ok(verification.attribution?.excludedFiles.includes(".tasks/0008-bounded-task.md"));
    }
  });
});

test("a clean merge uses the bounded task range instead of repository-wide ancestry", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    for (let index = 0; index < 140; index += 1) {
      await writeFile(join(directory, "pre-baseline-history.txt"), `${index}\n`, "utf8");
      await execFileAsync("git", ["add", "pre-baseline-history.txt"], { cwd: directory });
      await execFileAsync("git", ["commit", "--quiet", "-m", `pre-baseline history ${index}`], { cwd: directory });
    }
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "proven-side"], { cwd: directory });
    const completed = await completeBoundedTaskB(directory);
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", "proven-side", "-m", "merge proven task after long history"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed", baseline?.lineageDiagnostic);
    assert.ok(baseline?.mergeCommits?.some((merge) => merge.files.includes(completed.file)));
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, true, result.diagnostics.join("; "));
  });
});

test("a merge cannot hide a reverted first-parent forbidden change", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "proven-side"], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await writeFile(join(directory, "secrets", "hidden-merge-leak.txt"), "secret\n", "utf8");
    await execFileAsync("git", ["add", "secrets/hidden-merge-leak.txt"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "forbidden first-parent change"], { cwd: directory });
    await execFileAsync("git", ["revert", "--quiet", "--no-edit", "HEAD"], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", "proven-side"], { cwd: directory });
    await completeBoundedTaskB(directory);
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", "proven-side", "-m", "merge proven task"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /anchor-side.*hidden-merge-leak\.txt/i);
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.equal(result.attribution?.lineageStatus, "intervening");
  });
});

test("a conflict-resolved merge path remains ambiguous and fails scope closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "conflict-side"], { cwd: directory });
    await writeFile(join(directory, "src", "core", "tasks", "conflict.ts"), "side\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/conflict.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "conflict side"], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
    await writeFile(join(directory, "src", "core", "tasks", "conflict.ts"), "main\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/conflict.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "conflict main"], { cwd: directory });
    await assert.rejects(
      () => execFileAsync("git", ["merge", "--no-ff", "conflict-side", "-m", "conflict merge"], { cwd: directory }),
    );
    await writeFile(join(directory, "src", "core", "tasks", "conflict.ts"), "resolved\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/conflict.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "conflict merge"], { cwd: directory });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /merge-resolution.*conflict\.ts|conflict\.ts.*merge-resolution/i);
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.equal(result.attribution?.lineageStatus, "intervening");
  });
});

test("DAG enumeration stops at the bounded commit cap", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    for (let index = 0; index < 129; index += 1) {
      await execFileAsync("git", ["commit", "--quiet", "--allow-empty", "-m", `bounded history ${index}`], { cwd: directory });
    }

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /128-commit attribution limit/i);
  });
});

test("criss-cross merge bases fail closed with a merge diagnostic", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "criss-a"], { cwd: directory });
    await writeFile(join(directory, "src/core/tasks/criss-a.ts"), "a\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/criss-a.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "criss a1"], { cwd: directory });
    const a1 = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", "-b", "criss-b"], { cwd: directory });
    await mkdir(join(directory, "src/core/tasks"), { recursive: true });
    await writeFile(join(directory, "src/core/tasks/criss-b.ts"), "b\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/criss-b.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "criss b1"], { cwd: directory });
    const b1 = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", a1, "-m", "criss b2"], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", "criss-a"], { cwd: directory });
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", b1, "-m", "criss a2"], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", "criss-b"], { cwd: directory });
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", "criss-a", "-m", "criss final"], { cwd: directory });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /criss-cross|merge bases|merge-resolution/i);
  });
});

test("file-type-only changes on both merge parents fail closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const file = "docs/task-b/mode.txt";
    await writeFile(join(directory, file), "target", "utf8");
    await execFileAsync("git", ["add", file], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "seed mode fixture"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "mode-side"], { cwd: directory });
    await completeTypeOnlyTaskB(directory, file);
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await rm(join(directory, file));
    await symlink("target", join(directory, file));
    await execFileAsync("git", ["add", file], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "active type change"], { cwd: directory });
    try {
      await execFileAsync("git", ["merge", "--quiet", "--no-ff", "mode-side", "-m", "mode merge"], { cwd: directory });
    } catch {
      await rm(join(directory, file), { force: true });
      await symlink("target", join(directory, file));
      await execFileAsync("git", ["add", file], { cwd: directory });
      await execFileAsync("git", ["commit", "--quiet", "-m", "type merge"], { cwd: directory });
    }
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /merge-resolution.*mode\.txt|mode\.txt.*merge-resolution/i);
  });
});

test("an unreadable merge parent entry fails closed even when the result matches the other parent", () => {
  assert.deepEqual(
    resolveMergePathAttribution(
      "entry:100644 blob result",
      "missing",
      ["unreadable", "entry:100644 blob result"],
      ["parent-a", "parent-b"],
    ),
    { mergeResolution: true, inheritedFrom: [] },
  );
});

test("legacy multiple-claim baseline history selects the earliest authoritative baseline", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await mkdir(join(directory, "src", "bootstrap"), { recursive: true });
    await writeFile(join(directory, "src", "bootstrap", "setup.ts"), "bootstrap\n", "utf8");
    // Simulate an old APK version that captured a fresh baseline on reclaim while
    // leaving the out-of-scope file dirty.
    await captureTaskBaseline(directory, "0007", "agent-a", ".tasks/0007-scoped-task.md", "claim");

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "clean");
    const result = await verifyScopedTask(directory);
    assert.equal(result.passed, false);
    assert.deepEqual(result.outOfScopeFiles, ["src/bootstrap/setup.ts"]);
    assert.deepEqual(result.attribution?.preExistingFiles, []);
  });
});

// Synthetic equivalents of the six historical two-clock records: four tasks,
// one three-epoch chain, empty carries, and mixed-case carried paths. No real
// operator identity, repository SHA, or historical evidence is copied here.
function historicalEpochFixture(taskCases: ReadonlyArray<readonly [string, readonly number[]]> = [
  ["0001", [12]], ["0002", [13, 13, 13]], ["0003", [12]], ["0004", [11]],
]): TaskClaimBaseline[] {
  const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const records: TaskClaimBaseline[] = [];
  for (const [taskId, offsets] of taskCases) {
    let predecessor: TaskClaimBaseline = {
      baselineId: `baseline:claim-${taskId}`, taskId, owner: "legacy-owner",
      time: "2026-01-02T03:04:00.000Z", repository: "git", headSha: "1".repeat(40),
      taskFile: `.tasks/${taskId}-legacy.md`, dirtyFiles: {}, bookkeepingPaths: [], diagnostics: [],
      phase: "claim", taskContractHash: "a".repeat(64),
    };
    records.push(predecessor);
    for (const [index, offset] of offsets.entries()) {
      const identityTime = new Date(Date.parse("2026-01-02T03:05:00.000Z") + index * 1000).toISOString();
      const time = new Date(Date.parse(identityTime) + offset).toISOString();
      const carriedForwardFiles = taskId === "0001" || index > 0
        ? [{ path: "README.md", sha256: "b".repeat(64) }, { path: "docs/guide.md", sha256: "c".repeat(64) }]
        : [];
      const dirtyFiles = Object.fromEntries(carriedForwardFiles.map(({ path, sha256 }) => [path, sha256]));
      const epoch: TaskClaimBaseline = {
        ...predecessor, time, dirtyFiles, phase: "epoch",
        baselineId: `baseline:${digest({ taskId, owner: predecessor.owner, time, headSha: predecessor.headSha, changedFiles: Object.keys(dirtyFiles).sort(), phase: "epoch" })}`,
        predecessorBaselineId: predecessor.baselineId,
        ...(predecessor.epochId ? { predecessorEpochId: predecessor.epochId } : {}),
        epochReason: "Refresh the historical task anchor.", carriedForwardFiles,
        carriedForwardCandidateId: `candidate:carried:${digest({ taskId, predecessorBaselineId: predecessor.baselineId, carriedForwardFiles })}`,
        epochId: `epoch:${digest({ taskId, predecessorBaselineId: predecessor.baselineId, predecessorEpochId: predecessor.epochId, owner: predecessor.owner, reason: "Refresh the historical task anchor.", time: identityTime, headSha: predecessor.headSha, carriedForwardFiles })}`,
      };
      records.push(epoch);
      predecessor = epoch;
    }
  }
  return records;
}

test("historical two-clock epochs preserve all six identities and stored path order without writes", async () => {
  await withTempDirectory(async (directory) => {
    const records = historicalEpochFixture();
    const journalPath = join(directory, TASK_BASELINES_PATH);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const journal = records.map((record) => JSON.stringify(record)).join("\n") + "\n";
    await writeFile(journalPath, journal, "utf8");
    const history = await readTaskBaselineHistory(directory);
    assert.deepEqual(history, records);
    assert.equal(history.filter((record) => record.phase === "epoch").length, 6);
    assert.equal(await readFile(journalPath, "utf8"), journal);
  });
});

test("historical two-clock epochs reject identity, carry, timestamp, and format tampering", async () => {
  await withTempDirectory(async (directory) => {
    const [claim, epoch] = historicalEpochFixture();
    assert.ok(claim && epoch?.carriedForwardFiles);
    const journalPath = join(directory, TASK_BASELINES_PATH);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const cases: Array<[string, (record: TaskClaimBaseline) => void]> = [
      ["damaged ID", (record) => { record.epochId = `epoch:${"0".repeat(64)}`; }],
      ["changed carried hash", (record) => { record.carriedForwardFiles![0]!.sha256 = "d".repeat(64); }],
      ["erased carry", (record) => { record.carriedForwardFiles = []; }],
      ["forged carry", (record) => { record.carriedForwardFiles!.push({ path: "secrets/foreign.txt", sha256: "e".repeat(64) }); }],
      ["reordered carry", (record) => { record.carriedForwardFiles!.reverse(); }],
      ["noncanonical carry", (record) => { record.carriedForwardFiles![0]!.path = "./README.md"; }],
      ["duplicate carry", (record) => { record.carriedForwardFiles!.push({ ...record.carriedForwardFiles![0]! }); }],
      ["changed contract hash", (record) => { record.taskContractHash = "f".repeat(64); }],
      ["changed stored time", (record) => { record.time = "2026-01-02T03:05:00.013Z"; }],
      ["noncanonical time", (record) => { record.time = "2026-01-02T03:05:00.012+00:00"; }],
      ["changed dirty path set", (record) => { record.dirtyFiles = {}; }],
      ["aliased dirty path", (record) => { record.dirtyFiles["./README.md"] = record.dirtyFiles["README.md"]!; delete record.dirtyFiles["README.md"]; }],
      ["outside bounded time recovery", (record) => { record.time = "2026-01-02T03:05:02.000Z"; }],
      ["future identity time", (record) => { record.time = "2026-01-02T03:04:59.999Z"; }],
    ];
    for (const [label, mutate] of cases) {
      const tampered = structuredClone(epoch);
      mutate(tampered);
      const journal = [claim, tampered].map((record) => JSON.stringify(record)).join("\n") + "\n";
      await writeFile(journalPath, journal, "utf8");
      await assert.rejects(() => readTaskBaselineHistory(directory), { name: "TaskBaselineFormatError" }, label);
      assert.equal(await readFile(journalPath, "utf8"), journal, label);
    }
  });
});

test("historical two-clock epochs bound clock recovery and total digest work", async () => {
  await withTempDirectory(async (directory) => {
    const journalPath = join(directory, TASK_BASELINES_PATH);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const save = async (records: TaskClaimBaseline[]) => writeFile(journalPath, records.map((record) => JSON.stringify(record)).join("\n") + "\n", "utf8");
    await save(historicalEpochFixture([["0001", [0, 1000]]]));
    assert.equal((await readTaskBaselineHistory(directory)).length, 3);
    for (const offset of [-1, 1001]) {
      await save(historicalEpochFixture([["0001", [offset]]]));
      await assert.rejects(() => readTaskBaselineHistory(directory), /epoch ID does not match/i);
    }
    const oversized = historicalEpochFixture([["0001", [12]]]);
    oversized.at(-1)!.diagnostics = ["界".repeat(34_000)];
    await save(oversized);
    await assert.rejects(() => readTaskBaselineHistory(directory), /epoch ID does not match/i);
    await save(historicalEpochFixture(Array.from({ length: 11 }, (_, index) => [String(index + 1).padStart(4, "0"), [1000]] as const)));
    await assert.rejects(() => readTaskBaselineHistory(directory), /bounded hash-attempt budget/i);
  });
});

test("recovered historical epochs keep forbidden paths blocked and old evidence stale", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const verification = await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", runCommand: async () => 0 });
    assert.equal(verification.passed, true);
    await writeFile(join(directory, "secrets", "carried.txt"), "must stay forbidden\n", "utf8");
    const epoch = await startTaskEpoch({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: "Synthetic historical carry." });
    const journalPath = join(directory, TASK_BASELINES_PATH);
    const records = (await readFile(journalPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as TaskClaimBaseline);
    // Reproduce the old writer only inside this disposable synthetic repository.
    for (const record of records) delete record.taskContractSnapshot;
    const legacy = records.at(-1)!;
    legacy.time = new Date(Date.parse(epoch.time) + 12).toISOString();
    legacy.baselineId = `baseline:${createHash("sha256").update(JSON.stringify({ taskId: legacy.taskId, owner: legacy.owner, time: legacy.time, headSha: legacy.headSha, changedFiles: Object.keys(legacy.dirtyFiles).sort(), phase: "epoch" })).digest("hex")}`;
    await writeFile(journalPath, records.map((record) => JSON.stringify(record)).join("\n") + "\n", "utf8");
    const journal = await readFile(journalPath, "utf8");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Forbidden file touched: secrets/carried.txt")));
    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    assert.equal(provenance.evidence.find((record) => record.runId === verification.runId)?.freshness, "stale");
    assert.equal(await readFile(journalPath, "utf8"), journal);
    const next = await startTaskEpoch({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: "Continue from a recovered legacy epoch." });
    assert.equal(next.predecessorEpochId, epoch.epochId);
    assert.ok(next.taskContractSnapshot);
    assert.ok(next.carriedForwardFiles?.some(({ path }) => path === "secrets/carried.txt"));
  });
});

test("new verification epochs round-trip mixed-case paths and one exact timestamp", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    for (const path of ["Upper.ts", "lower.ts"]) {
      await writeFile(join(directory, "src/core/tasks", path), "owned\n", "utf8");
    }
    const epoch = await startTaskEpoch({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: "Round-trip mixed-case carried paths." });
    assert.deepEqual((await readTaskBaselineHistory(directory, "0007")).at(-1), epoch);
    assert.equal((await buildTaskProvenance(directory, ".tasks", "0007")).epochs.at(-1)?.epochId, epoch.epochId);
    const journalPath = join(directory, TASK_BASELINES_PATH);
    const journal = await readFile(journalPath, "utf8");
    const records = journal.trim().split("\n").map((line) => JSON.parse(line) as TaskClaimBaseline);
    records.at(-1)!.time = new Date(Date.parse(epoch.time) + 12).toISOString();
    await writeFile(journalPath, records.map((record) => JSON.stringify(record)).join("\n") + "\n", "utf8");
    await assert.rejects(() => readTaskBaselineHistory(directory, "0007"), /epoch ID does not match/i);
  });
});

test("verification epoch recovers a stale baseline and carries the full discoverable path set", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const task = (await loadTaskFile(taskPath)).task;
    await writeFile(join(directory, "src", "core", "tasks", "owned.ts"), "owned\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/owned.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "owned candidate"], { cwd: directory });
    for (let index = 0; index < 130; index += 1) {
      const path = join(directory, "src", "core", "tasks", `history-${index}.ts`);
      await writeFile(path, `${index}\n`, "utf8");
      await execFileAsync("git", ["add", `src/core/tasks/history-${index}.ts`], { cwd: directory });
      await execFileAsync("git", ["commit", "--quiet", "-m", `history ${index}`], { cwd: directory });
    }

    const stale = await readTaskBaseline(directory, "0007");
    assert.equal(stale?.lineageStatus, "intervening");
    const epoch = await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: "recover the bounded stale baseline after verified repository history growth",
    });
    assert.equal(epoch.phase, "epoch");
    assert.ok(epoch.epochId);
    assert.equal(epoch.predecessorBaselineId, stale?.baselineId);
    assert.ok(epoch.carriedForwardFiles?.some(({ path }) => path === "src/core/tasks/owned.ts"));
    assert.ok((epoch.carriedForwardFiles?.length ?? 0) >= 131);

    const current = await readTaskBaseline(directory, "0007");
    assert.equal(current?.epochId, epoch.epochId);
    assert.equal(current?.lineageStatus, "clean");
    const scope = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline: current });
    assert.equal(scope.comparisonKnown, true);
    assert.equal(scope.outOfScopeFiles.length, 0);
    assert.equal(scope.forbiddenTouchedFiles.length, 0);
    assert.ok(scope.attribution?.carriedForwardFiles.includes("src/core/tasks/owned.ts"));
  });
});

test("epoch snapshot validation rejects a newly dirty path before append", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const before = await readTaskBaseline(directory, "0007");
    const beforeHeadSha = before?.headSha;
    assert.ok(beforeHeadSha);
    const beforeHistory = await readTaskBaselineHistory(directory, "0007");
    await writeFile(join(directory, "secrets", "appeared-after-discovery.txt"), "forbidden\n", "utf8");

    await assert.rejects(
      () => captureTaskBaseline(
        directory,
        "0007",
        "agent-a",
        ".tasks/0007-scoped-task.md",
        "claim",
        undefined,
        {
          headSha: beforeHeadSha,
          changedFiles: Object.keys(before.dirtyFiles).sort(),
          dirtyFiles: before.dirtyFiles,
        },
      ),
      /working-tree paths changed/i,
    );
    assert.equal((await readTaskBaselineHistory(directory, "0007")).length, beforeHistory.length);
    assert.ok((await listGitChangedFiles(directory)).includes("secrets/appeared-after-discovery.txt"));
  });
});

test("verification epoch preserves a carried forbidden path as a blocker", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const task = (await loadTaskFile(taskPath)).task;
    await writeFile(join(directory, "secrets", "leak.txt"), "must remain visible\n", "utf8");
    await execFileAsync("git", ["add", "secrets/leak.txt"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "forbidden candidate"], { cwd: directory });
    for (let index = 0; index < 129; index += 1) {
      const path = join(directory, "src", "core", "tasks", `history-${index}.ts`);
      await writeFile(path, `${index}\n`, "utf8");
      await execFileAsync("git", ["add", `src/core/tasks/history-${index}.ts`], { cwd: directory });
      await execFileAsync("git", ["commit", "--quiet", "-m", `history ${index}`], { cwd: directory });
    }

    const epoch = await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: "recover stale baseline while preserving every discoverable path",
    });
    const current = await readTaskBaseline(directory, "0007");
    const scope = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline: current });
    assert.equal(current?.epochId, epoch.epochId);
    assert.equal(scope.comparisonKnown, true);
    assert.ok(scope.outOfScopeFiles.includes("secrets/leak.txt"));
    assert.ok(scope.forbiddenTouchedFiles.includes("secrets/leak.txt"));
    assert.ok(scope.attribution?.carriedForwardFiles.includes("secrets/leak.txt"));
  });
});

test("staged content differing from a pre-existing dirty worktree remains in scope across an epoch", async () => {
  for (const flag of [undefined, "--assume-unchanged", "--skip-worktree", "--force-remove", "stat-cache"]) await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const file = "secrets/config.txt";
    const prior = flag === "stat-cache" ? "AAAAAAAAAA\n" : "pre-existing dirty content\n";
    const staged = flag === "stat-cache" ? "BBBBBBBBBB\n" : "new staged content\n";
    await writeFile(join(directory, file), prior, "utf8");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    if (flag === "stat-cache") {
      await execFileAsync("git", ["config", "core.checkStat", "minimal"], { cwd: directory });
      await execFileAsync("git", ["config", "core.trustctime", "false"], { cwd: directory });
    }
    await writeFile(join(directory, file), staged, "utf8");
    if (flag === "stat-cache") await utimes(join(directory, file), 1577836800, 1577836800);
    await execFileAsync("git", ["add", file], { cwd: directory });
    if (flag && flag !== "stat-cache") await execFileAsync("git", ["update-index", flag, file], { cwd: directory });
    await writeFile(join(directory, file), prior, "utf8");
    if (flag === "stat-cache") await utimes(join(directory, file), 1577836800, 1577836800);
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const task = (await loadTaskFile(taskPath)).task;

    const baseline = await readTaskBaseline(directory, "0007");
    await assert.rejects(
      () => captureTaskEvidenceSubject(directory, task, [], baseline, { taskPath }),
      /excluded as pre-existing without an index baseline; attribution fails closed/i,
    );
    await assert.rejects(
      () => captureTaskEvidenceSubject(directory, task, [file], baseline, { taskPath }),
      /Staged (?:scoped files differ|path|Git mode|content|deletion)/i,
    );
    const before = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline });
    assert.ok(before.forbiddenTouchedFiles.includes(file));
    const epoch = await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: "retain staged differences in the fixture",
    });
    assert.ok(epoch.carriedForwardFiles?.some(({ path }) => path === file));
    const after = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline: await readTaskBaseline(directory, "0007") });
    assert.ok(after.forbiddenTouchedFiles.includes(file));
    const verification = await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", runCommand: async () => 0 });
    assert.equal(verification.passed, false);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
  });
});

test("a staged divergence already present at claim is conservatively attributed", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const file = "secrets/config.txt";
    await writeFile(join(directory, file), "pre-existing staged content\n", "utf8");
    await execFileAsync("git", ["add", file], { cwd: directory });
    await writeFile(join(directory, file), "pre-existing worktree content\n", "utf8");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const task = (await loadTaskFile(taskPath)).task;
    const scope = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline: await readTaskBaseline(directory, "0007") });
    assert.ok(scope.forbiddenTouchedFiles.includes(file));
  });
});

test("a pre-existing staged file with matching worktree is conservatively attributed", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const file = "secrets/config.txt";
    await writeFile(join(directory, file), "pre-existing staged content\n", "utf8");
    await execFileAsync("git", ["add", file], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const task = (await loadTaskFile(taskPath)).task;
    const scope = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline: await readTaskBaseline(directory, "0007") });
    assert.ok(scope.forbiddenTouchedFiles.includes(file));
  });
});

test("epoch snapshot validation rejects index content or flag changes on the same paths", async () => {
  for (const change of ["content", "flag"]) await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const file = "secrets/config.txt";
    await writeFile(join(directory, file), "staged before claim\n", "utf8");
    await execFileAsync("git", ["add", file], { cwd: directory });
    await writeFile(join(directory, file), "worktree before claim\n", "utf8");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseline = await readTaskBaseline(directory, "0007");
    assert.ok(baseline?.headSha);
    const paths = Object.keys(baseline.dirtyFiles).sort();
    const pathspecs = paths.map((path) => `:(literal)${path}`);
    const entriesOutput = (await execFileAsync("git", ["ls-files", "--stage", "-z", "--", ...pathspecs], { cwd: directory })).stdout;
    const indexEntries = entriesOutput.split("\0").filter(Boolean).map((entry) => {
      const match = /^(\d{6}) ([0-9a-f]+) ([0-3])\t([\s\S]+)$/.exec(entry);
      assert.ok(match);
      return { mode: match[1]!, objectSha: match[2]!, stage: Number(match[3]), path: match[4]! };
    });
    const flagsOutput = (await execFileAsync("git", ["ls-files", "-v", "-z", "--", ...pathspecs], { cwd: directory })).stdout;
    const indexFlags = flagsOutput.split("\0").filter(Boolean);
    const before = await readTaskBaselineHistory(directory, "0007");
    if (change === "content") {
      await writeFile(join(directory, file), "restaged content\n", "utf8");
      await execFileAsync("git", ["add", file], { cwd: directory });
      await writeFile(join(directory, file), "worktree before claim\n", "utf8");
    } else {
      await execFileAsync("git", ["update-index", "--assume-unchanged", file], { cwd: directory });
    }
    await assert.rejects(
      () => captureTaskBaseline(directory, "0007", "agent-a", ".tasks/0007-scoped-task.md", "claim", undefined, {
        headSha: baseline.headSha!, changedFiles: paths, dirtyFiles: baseline.dirtyFiles, indexEntries, indexFlags,
      }),
      /index.*changed/i,
    );
    assert.equal((await readTaskBaselineHistory(directory, "0007")).length, before.length);
  });
});

test("epoch snapshots batch long Git pathspecs while preserving every changed path", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const paths = Array.from({ length: 140 }, (_, index) => (
      `src/core/tasks/${String(index).padStart(3, "0")}-${"long-name-".repeat(9)}.ts`
    ));
    for (const file of paths) await writeFile(join(directory, file), "baseline\n", "utf8");
    await execFileAsync("git", ["add", ...paths], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "batch fixture"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    for (const file of paths) await writeFile(join(directory, file), "candidate\n", "utf8");
    const epoch = await startTaskEpoch({
      rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: "retain batched fixture paths",
    });
    assert.deepEqual(epoch.carriedForwardFiles?.map(({ path }) => path), paths);
    await execFileAsync("git", ["add", ...paths], { cwd: directory });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const task = (await loadTaskFile(taskPath)).task;
    const subject = await captureTaskEvidenceSubject(directory, task, paths, await readTaskBaseline(directory, "0007"), { taskPath });
    assert.match(subject.candidateId, /^candidate:/);
  });
});

test("verification epoch carries paths that history later deletes", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const task = (await loadTaskFile(taskPath)).task;
    const restoredPath = "src/core/tasks/restored.ts";
    await writeFile(join(directory, restoredPath), "temporary candidate\n", "utf8");
    await execFileAsync("git", ["add", restoredPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "temporary candidate"], { cwd: directory });
    await rm(join(directory, restoredPath));
    await execFileAsync("git", ["add", "--all", restoredPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "restore tree"], { cwd: directory });

    const epoch = await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: "retain historical paths even when the endpoint tree no longer contains them",
    });
    assert.ok(epoch.carriedForwardFiles?.some(({ path, sha256 }) => path === restoredPath && sha256 === "missing"));
    const current = await readTaskBaseline(directory, "0007");
    const scope = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline: current });
    assert.ok(scope.attribution?.carriedForwardFiles.includes(restoredPath));
  });
});

test("verification epoch rejects merge ancestry instead of resetting scope", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const branch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "epoch-side"], { cwd: directory });
    await writeFile(join(directory, "src/core/tasks/side.ts"), "side\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/side.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "side history"], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", branch], { cwd: directory });
    await mkdir(join(directory, "src/core/tasks"), { recursive: true });
    await writeFile(join(directory, "src/core/tasks/main.ts"), "main\n", "utf8");
    await execFileAsync("git", ["add", "src/core/tasks/main.ts"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "main history"], { cwd: directory });
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", "epoch-side", "-m", "merge history"], { cwd: directory });

    await assert.rejects(
      () => startTaskEpoch({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
        reason: "do not recover through unsupported merge ancestry",
      }),
      /merge|unsupported|ancestor/i,
    );
    const current = await readTaskBaseline(directory, "0007");
    assert.equal(current?.phase, "claim");
  });
});

for (const [withHandoff, dirtyCompletion] of [[false, false], [true, false], [false, true], [true, true]]) test(
  `merged epoch ${dirtyCompletion ? "rejects a dependency completed with dirty source" : "revalidates dependency proof and retains source history"}${withHandoff ? " across an owner handoff" : ""}`, async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await writeFile(join(directory, ".gitignore"), ".agentic/\n", "utf8");
    await git("add", ".gitignore");
    await git("commit", "--quiet", "-m", "ignore operational task state");
    const taskDirectory = ".tasks";
    const taskPath = join(directory, taskDirectory, "0007-scoped-task.md");
    const task = (await loadTaskFile(taskPath)).task;
    await writeTaskFile(taskPath, { ...task, dependsOn: ["0008"] });
    await git("add", taskPath);
    await git("commit", "--quiet", "-m", "declare dependency");
    const primary = (await git("branch", "--show-current")).stdout.trim();
    const owner = { rootDirectory: directory, taskDirectory, taskId: "0007", owner: "agent-a" };
    await claimTask(owner);
    await releaseTask(owner);
    await git("checkout", "--quiet", "-b", "merged-dependency");
    const dependencyFile = "docs/task-b/change.md";
    const dependencyTaskFile = ".tasks/0008-bounded-task.md";
    if (withHandoff) {
      const dependency = { rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b" };
      await claimTask(dependency);
      await startTaskEpoch({ ...dependency, reason: "anchor dependency contract" });
      await writeFile(join(directory, dependencyFile), "source carried across the handoff\n", "utf8");
      await git("add", dependencyFile);
      await git("commit", "--quiet", "-m", "dependency source under previous owner");
      await releaseTask(dependency);
      const dependencyTask = (await loadTaskFile(join(directory, dependencyTaskFile))).task;
      await writeTaskFile(join(directory, dependencyTaskFile), {
        ...dependencyTask, allowedFiles: [...dependencyTask.allowedFiles, "docs/dependency-evidence.md"],
      });
      await git("add", dependencyTaskFile);
      await git("commit", "--quiet", "-m", "record contracted dependency handoff");
      const newOwner = "fixture-successor-owner";
      await registerAgent(directory, { id: newOwner, developer: "fixture-new-owner", platform: "codex", model: "fixture" });
      const successor = { ...dependency, owner: newOwner };
      await claimTask(successor);
      const preview = await previewTaskContractAmendment({ ...successor, actor: "fixture-operator", reason: "approve dependency contract handoff" });
      await startTaskEpoch({ ...successor, reason: preview.reason, contractAmendment: { actor: preview.actor, approvalDigest: preview.approvalDigest } });
      if (dirtyCompletion) await writeFile(join(directory, dependencyFile), "verified only in a dirty worktree\n", "utf8");
      assert.ok((await verifyTask({ ...successor, runCommand: async () => 0 })).passed);
      await doneTask(successor);
      if (dirtyCompletion) await git("restore", "--", dependencyFile);
      await git("add", dependencyTaskFile);
      await git("commit", "--quiet", "-m", "record terminal dependency task state");
    } else {
      await completeBoundedTaskB(directory, { ...(dirtyCompletion ? { dirtyBeforeVerification: "verified only in a dirty worktree\n" } : {}) });
    }
    await git("checkout", "--quiet", primary);
    await git("merge", "--quiet", "--no-ff", "merged-dependency", "-m", "integrate completed dependency");
    await claimTask(owner);
    const currentTask = (await loadTaskFile(taskPath)).task;
    const requiredPaths = withHandoff ? [dependencyTaskFile, dependencyFile] : [dependencyFile];
    await writeTaskFile(taskPath, { ...currentTask, allowedFiles: [...currentTask.allowedFiles, ...requiredPaths] });
    if (withHandoff) {
      await git("add", taskPath);
      await git("commit", "--quiet", "-m", "prepare the integration amendment");
      await blockTask({ ...owner, reason: "recover the blocked integration" });
      await git("add", taskPath);
      await git("commit", "--quiet", "-m", "record blocked integration state");
      await releaseTask(owner);
      await claimTask(owner);
    }
    const reason = "review integrated dependency source";
    const actor = "fixture-operator";
    const preview = await previewTaskContractAmendment({ ...owner, reason, actor });
    const epochOptions = { ...owner, reason, contractAmendment: { actor, approvalDigest: preview.approvalDigest } };
    if (dirtyCompletion) {
      const before = await readTaskBaselineHistory(directory, owner.taskId);
      await assert.rejects(() => startTaskEpoch(epochOptions), /unproven branch commit/);
      assert.deepEqual(await readTaskBaselineHistory(directory, owner.taskId), before);
      return;
    }
    const epoch = await startTaskEpoch(epochOptions);
    assert.match(epoch.mergedPredecessorDigest ?? "", /^[a-f0-9]{64}$/);
    assert.deepEqual(epoch.carriedForwardFiles?.map(({ path }) => path), requiredPaths);
    const retry = await startTaskEpoch({ ...owner, reason, contractAmendment: { actor, approvalDigest: preview.approvalDigest } });
    assert.equal(retry.baselineId, epoch.baselineId);
    await git("add", taskPath);
    await git("commit", "--quiet", "-m", "publish approved contract at a later candidate");
    const verification = await verifyTask({ ...owner, runCommand: async () => 0 });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    const reviewer = "fixture-reviewer";
    await registerAgent(directory, { id: reviewer, developer: "fixture-review-identity", platform: "codex", model: "fixture" });
    const review = await prepareTaskReview({ ...owner, reviewer });
    await recordTaskReview({ ...owner, reviewer, reviewRunId: review.reviewRunId, outcome: "pass" });
    assert.ok((await evaluateTaskCompletionGate(owner)).passed);

    const evidence = join(directory, ".agentic/evidence.jsonl");
    const original = await readFile(evidence, "utf8");
    await writeFile(evidence, original.split("\n").filter((line) => {
      if (line.length === 0) return true;
      const record = JSON.parse(line) as { taskId: string; type: string };
      return record.taskId !== "0008" || record.type !== "completion";
    }).join("\n"), "utf8");
    const rejected = await evaluateTaskCompletionGate(owner);
    assert.equal(rejected.passed, false);
    assert.match((await readTaskBaseline(directory, "0007"))?.lineageDiagnostic ?? "", /epoch predecessor.*unproven/i);
    await assert.rejects(() => startTaskEpoch({ ...owner, reason: "try to supersede a failed proof" }), /unproven/i);
    if (!withHandoff) {
      await writeFile(evidence, original, "utf8");
      await archiveTask(directory, taskDirectory, "0008");
      await git("add", "--", dependencyTaskFile, ".tasks/archive/0008-bounded-task.md");
      await git("commit", "--quiet", "-m", "archive dependency after the epoch target");
      const replay = await readTaskBaseline(directory, "0007");
      assert.equal(replay?.mergedPredecessorDigest, epoch.mergedPredecessorDigest);
      assert.doesNotMatch(replay?.lineageDiagnostic ?? "", /epoch predecessor.*unproven/i);
    }
  });
});

for (const approved of [true, false]) test(`merged epoch ${approved ? "accepts a mirrored approved contract" : "rejects a different branch contract"}`, async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const taskDirectory = ".tasks";
    const relativeTaskPath = `${taskDirectory}/0007-scoped-task.md`;
    const taskPath = join(directory, relativeTaskPath);
    const owner = { rootDirectory: directory, taskDirectory, taskId: "0007", owner: "agent-a" };
    const anchorBranch = (await git("branch", "--show-current")).stdout.trim();
    const actor = "fixture-operator";
    const commonBase = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("checkout", "--quiet", "-b", "mirror");
    const reconciledPath = "src/core/tasks/reconciled.ts";
    await writeFile(join(directory, reconciledPath), "export {};\n", "utf8");
    await git("add", reconciledPath);
    await git("commit", "--quiet", "-m", "write implementation before switching branches");
    const historicalHead = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("checkout", "--quiet", anchorBranch);
    await applyHistoricalReconciliation({
      ...owner, baseRef: commonBase, headRef: historicalHead, actor, reason: "fixture operator links exact source commit", operatorConfirm: true,
    });
    await claimTask(owner);
    const reason = "approve a narrow contract change";
    const initial = (await loadTaskFile(taskPath)).task;
    const editContract = async (allowed: string) => {
      const current = (await loadTaskFile(taskPath)).task;
      await writeTaskFile(taskPath, { ...current, allowedFiles: [...initial.allowedFiles, allowed] });
      await git("add", relativeTaskPath);
      await git("commit", "--quiet", "-m", "record contract snapshot");
    };
    const allowed = "docs/approved.md";
    await editContract(allowed);
    const preview = await previewTaskContractAmendment({ ...owner, actor, reason });
    await startTaskEpoch({ ...owner, reason, contractAmendment: { actor, approvalDigest: preview.approvalDigest } });
    await git("checkout", "--quiet", "mirror");
    await editContract(approved ? allowed : "docs/unapproved.md");
    // Retain the reconciled source and select the exact task file from the
    // epoch parent, including when the alternate contract differs.
    await git("restore", `--source=${anchorBranch}`, "--staged", "--worktree", relativeTaskPath);
    const original = (await git("write-tree")).stdout.trim();
    const merged = (await git("commit-tree", original, "-p", "HEAD", "-p", anchorBranch, "-m", "retain epoch contract")).stdout.trim();
    await git("checkout", "--quiet", "--detach", merged);
    if (approved) {
      const epoch = await startTaskEpoch({ ...owner, reason: "recover merged approved contract" });
      assert.ok(epoch.mergedPredecessorDigest);
      assert.deepEqual(epoch.carriedForwardFiles?.map(({ path }) => path), [reconciledPath]);
      const scope = await verifyScopedTask(directory);
      assert.equal(scope.passed, true, scope.diagnostics.join("; "));
    } else {
      await assert.rejects(() => startTaskEpoch({ ...owner, reason: "refuse different contract" }), /unresolved merge-resolution paths/);
      assert.equal((await readTaskBaselineHistory(directory, "0007")).filter(({ phase }) => phase === "epoch").length, 1);
    }
  });
});

test("read-only predecessor DAG inspection accounts for second-parent and nested merges", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const shared = "docs/task-b/shared.txt";
    await writeFile(join(directory, shared), "base\n", "utf8");
    await git("add", shared);
    await git("commit", "--quiet", "-m", "merge base");
    const main = (await git("branch", "--show-current")).stdout.trim();
    await git("branch", "anchor-side");
    await git("branch", "nested-side");
    const revertedPath = "src/core/tasks/reverted.ts";
    await writeFile(join(directory, revertedPath), "temporary main change\n", "utf8");
    await git("add", revertedPath);
    await git("commit", "--quiet", "-m", "introduce a transient path");
    const transientCommit = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("revert", "--no-edit", transientCommit);
    await mkdir(join(directory, "src/core/tasks"), { recursive: true });
    await writeFile(join(directory, shared), "main\n", "utf8");
    const modePath = "src/core/tasks/mode.ts";
    await writeFile(join(directory, modePath), "mode\n", "utf8");
    await chmod(join(directory, modePath), 0o755);
    await git("add", shared, modePath);
    await git("update-index", "--chmod=+x", modePath);
    await git("commit", "--quiet", "-m", "main work");
    const mainCommit = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("checkout", "--quiet", "anchor-side");
    await writeFile(join(directory, shared), "side\n", "utf8");
    await git("add", shared);
    await git("commit", "--quiet", "-m", "anchor work");
    const anchor = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("checkout", "--quiet", main);
    await assert.rejects(() => git("merge", "--no-ff", "anchor-side", "-m", "conflicting merge"));
    await writeFile(join(directory, shared), "new merge resolution\n", "utf8");
    await git("add", shared);
    await git("commit", "--quiet", "-m", "resolve merge");
    const merge = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("checkout", "--quiet", "nested-side");
    const nestedPath = "docs/task-b/nested.txt";
    await writeFile(join(directory, nestedPath), "nested\n", "utf8");
    await writeFile(join(directory, shared), "nested branch version\n", "utf8");
    await git("add", nestedPath, shared);
    await git("commit", "--quiet", "-m", "nested work");
    const nested = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("checkout", "--quiet", main);
    await assert.rejects(() => git("merge", "--no-ff", "nested-side", "-m", "nested merge"));
    await writeFile(join(directory, shared), "new merge resolution\n", "utf8");
    await git("add", shared);
    await git("commit", "--quiet", "-m", "select first-parent version");
    const target = (await git("rev-parse", "HEAD")).stdout.trim();

    const inspected = await inspectTaskPredecessorDag(directory, anchor, target);
    assert.equal(inspected.ownership, "unproven");
    assert.equal(new Set(inspected.nodes.map(({ sha }) => sha)).size, inspected.nodes.length);
    assert.ok(inspected.nodes.some(({ sha }) => sha === mainCommit));
    assert.ok(inspected.nodes.some(({ sha }) => sha === nested));
    const joinNode = inspected.nodes.find(({ sha }) => sha === merge);
    assert.equal(joinNode?.parents[1], anchor);
    assert.ok(joinNode?.mergeBase);
    assert.deepEqual(joinNode?.novelMergePaths, [shared]);
    assert.deepEqual(joinNode?.bothParentNetChangedPaths, [shared]);
    assert.ok(!joinNode?.parentNetChangesFromBase?.some(({ changes }) => changes.some(({ path }) => path === revertedPath)));
    const transientEdges = inspected.nodes.flatMap(({ edges }) => edges)
      .flatMap(({ changes }) => changes).filter(({ path }) => path === revertedPath);
    assert.deepEqual(transientEdges.map(({ status }) => status).sort(), ["A", "D"]);
    assert.ok(joinNode?.edges.every(({ changes }) => changes.some(({ path }) => path === shared)));
    const mainNode = inspected.nodes.find(({ sha }) => sha === mainCommit);
    assert.ok(mainNode?.edges.flatMap(({ changes }) => changes).some(({ path, afterMode }) => path === modePath && afterMode === "100755"));
    assert.ok(inspected.nodes.some(({ sha }) => sha === target));
    const nestedMerge = inspected.nodes.find(({ sha }) => sha === target);
    assert.ok(nestedMerge?.bothParentNetChangedPaths.includes(shared));
    assert.ok(!nestedMerge?.novelMergePaths.includes(shared));

    await git("commit", "--quiet", "--allow-empty", "-m", "advance live HEAD");
    assert.deepEqual(await inspectTaskPredecessorDag(directory, anchor, target), inspected);
    const later = (await git("rev-parse", "HEAD")).stdout.trim();
    await git("replace", target, later);
    assert.deepEqual(await inspectTaskPredecessorDag(directory, anchor, target), inspected);
    await assert.rejects(() => inspectTaskPredecessorDag(directory, target, anchor), /not a proven ancestor/i);
    await assert.rejects(() => inspectTaskPredecessorDag(directory, "0".repeat(40), target));
  });
});

test("read-only predecessor DAG inspection rejects grafted history", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const head = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await mkdir(join(directory, ".git", "info"), { recursive: true });
    await writeFile(join(directory, ".git", "info", "grafts"), `${head}\n`, "utf8");
    await assert.rejects(() => inspectTaskPredecessorDag(directory, head, head), /graft/i);
  });
});

test("read-only predecessor DAG inspection rejects shallow history", async () => {
  await withTempDirectory(async (source) => {
    await setupReclaimRepo(source);
    await execFileAsync("git", ["commit", "--quiet", "--allow-empty", "-m", "extra history"], { cwd: source });
    await withTempDirectory(async (parent) => {
      const clone = join(parent, "shallow");
      await execFileAsync("git", ["clone", "--quiet", "--depth=1", pathToFileURL(source).href, clone], { cwd: parent });
      const head = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: clone })).stdout.trim();
      await assert.rejects(() => inspectTaskPredecessorDag(clone, head, head), /shallow/i);
    });
  });
});

test("read-only predecessor DAG inspection bounds total ancestry", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const base = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const records: string[] = [];
    for (let index = 0; index < 4097; index += 1) {
      const message = `fixture-${index}`;
      records.push([
        "commit refs/heads/longhistory",
        `mark :${index + 1}`,
        "committer Fixture <fixture@example.test> 1700000000 +0000",
        `data ${Buffer.byteLength(message)}`,
        message,
        `from ${index === 0 ? base : `:${index}`}`,
        "",
      ].join("\n"));
    }
    await fastImportFixture(directory, records);
    const target = (await execFileAsync("git", ["rev-parse", "refs/heads/longhistory"], { cwd: directory })).stdout.trim();
    await assert.rejects(() => inspectTaskPredecessorDag(directory, base, target), /bounded total ancestry limit/i);
  });
});

test("read-only predecessor DAG inspection bounds merge-heavy histories", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const base = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const records = [
      ["commit refs/heads/fixture-side", "mark :1", "committer Fixture <fixture@example.test> 1700000000 +0000", "data 4", "side", `from ${base}`, ""].join("\n"),
    ];
    for (let index = 0; index < 129; index += 1) {
      const message = `merge-${index}`;
      records.push([
        "commit refs/heads/mergeheavy", `mark :${index + 2}`,
        "committer Fixture <fixture@example.test> 1700000000 +0000",
        `data ${Buffer.byteLength(message)}`, message,
        `from ${index === 0 ? base : `:${index + 1}`}`, "merge :1", "",
      ].join("\n"));
    }
    await fastImportFixture(directory, records);
    const target = (await execFileAsync("git", ["rev-parse", "refs/heads/mergeheavy"], { cwd: directory })).stdout.trim();
    await assert.rejects(() => inspectTaskPredecessorDag(directory, base, target), /bounded merge count/i);
  });
});

test("read-only predecessor DAG inspection rejects missing changed blobs", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const base = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const child = spawn("git", ["mktree", "--missing"], { cwd: directory, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => { stdout += chunk; });
    child.stderr.on("data", (chunk: string) => { stderr += chunk; });
    const finished = new Promise<void>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`git mktree failed: ${stderr}`)));
    });
    child.stdin.end(`100644 blob ${"1".repeat(base.length)}\tmissing.txt\n`);
    await finished;
    const target = (await execFileAsync("git", ["commit-tree", stdout.trim(), "-p", base, "-m", "missing blob fixture"], { cwd: directory })).stdout.trim();
    await assert.rejects(() => inspectTaskPredecessorDag(directory, base, target), /missing or invalid endpoint tree or changed object/i);
  });
});

test("verification epoch rejects a non-ancestor anchor without appending an epoch", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const original = await readTaskBaseline(directory, "0007");
    const history = await readTaskBaselineHistory(directory, "0007");
    await execFileAsync("git", ["checkout", "--quiet", "--orphan", "unrelated-history"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "unrelated root"], { cwd: directory });

    await assert.rejects(
      () => startTaskEpoch({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
        reason: "reject unrelated fixture history",
      }),
      /predecessor HEAD to be an ancestor/i,
    );
    assert.equal((await readTaskBaselineHistory(directory, "0007")).length, history.length);
    assert.equal((await readTaskBaseline(directory, "0007"))?.baselineId, original?.baselineId);
  });
});

test("epoch carries canonical committed changes even when Git has a replacement ref", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const file = "secrets/config.txt";
    const parent = (await git("rev-parse", "HEAD")).stdout.trim();
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await writeFile(join(directory, file), "canonical changed content\n", "utf8");
    await git("add", file);
    await git("commit", "-qm", "change forbidden fixture file");
    const head = (await git("rev-parse", "HEAD")).stdout.trim();
    const tree = (await git("rev-parse", `${parent}^{tree}`)).stdout.trim();
    const replacement = (await git("commit-tree", tree, "-p", parent, "-m", "replacement fixture")).stdout.trim();
    await git("replace", head, replacement);
    await git("restore", "--source=HEAD", "--staged", "--worktree", "--", file);
    const epoch = await startTaskEpoch({
      rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a",
      reason: "retain canonical fixture changes",
    });
    assert.ok(epoch.carriedForwardFiles?.some(({ path }) => path === file));
    const verification = await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", checkFilesOnly: true });
    assert.equal(verification.passed, false);
  });
});

test("ownership journal reading refuses symbolic-link run shards", async (context) => {
  if (process.platform === "win32") return context.skip("creating fixture symlinks may require Windows privileges");
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    assert.ok((await readAuthoritativeRunLog(directory)).some(({ event }) => event === "register"));
    const runs = join(directory, ".agentic", "runs");
    await mkdir(runs, { recursive: true });
    await writeFile(join(directory, "fixture.txt"), "{}\n", "utf8");
    await symlink(join(directory, "fixture.txt"), join(runs, "untrusted.jsonl"));
    await assert.rejects(readAuthoritativeRunLog(directory), /Incomplete lifecycle journal discovery.*symbolic link/i);
  });
});

test("ownership proof refuses a conflicting agent used by a done event", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await withTempDirectory(async (linked) => {
      await execFileAsync("git", ["worktree", "add", "--quiet", "--detach", linked], { cwd: directory });
      await registerAgent(linked, { id: "agent-b", developer: "bob", platform: "opencode", model: "another-model" });
      assert.ok((await readAuthoritativeRunLog(directory)).some(({ event }) => event === "register"));
      await completeBoundedTaskB(directory);
      await assert.rejects(readAuthoritativeRunLog(directory), /Conflicting agent records for completed task owner agent-b/);
    });
  });
});

test("lifecycle authority refuses a caller-selected alternate index", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const previous = process.env.GIT_INDEX_FILE;
    process.env.GIT_INDEX_FILE = join(directory, "alternate-index");
    try {
      await assert.rejects(listGitChangedFiles(directory), /GIT_INDEX_FILE overrides the checkout/);
    } finally {
      if (previous === undefined) delete process.env.GIT_INDEX_FILE;
      else process.env.GIT_INDEX_FILE = previous;
    }
  });
});

test("task scope discovers untracked files using the caller's effective Git config", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await withTempDirectory(async (configDirectory) => {
      const xdgGit = join(configDirectory, "git");
      await mkdir(xdgGit);
      const excludes = join(xdgGit, "custom-excludes");
      await writeFile(excludes, "restricted.txt\n", "utf8");
      await execFileAsync("git", ["config", "--file", join(xdgGit, "config"), "core.excludesFile", excludes], { cwd: directory });
      const emptyConfig = join(configDirectory, "empty-config");
      await writeFile(emptyConfig, "", "utf8");
      const previousConfig = process.env.GIT_CONFIG_GLOBAL;
      const previousXdg = process.env.XDG_CONFIG_HOME;
      process.env.GIT_CONFIG_GLOBAL = emptyConfig;
      process.env.XDG_CONFIG_HOME = configDirectory;
      try {
        await writeFile(join(directory, "restricted.txt"), "outside scope\n", "utf8");
        const result = await execFileAsync("git", ["ls-files", "--others", "--exclude-standard"], { cwd: directory });
        assert.match(result.stdout, /restricted\.txt/);
        assert.ok((await listGitChangedFiles(directory)).includes("restricted.txt"));
      } finally {
        if (previousConfig === undefined) delete process.env.GIT_CONFIG_GLOBAL;
        else process.env.GIT_CONFIG_GLOBAL = previousConfig;
        if (previousXdg === undefined) delete process.env.XDG_CONFIG_HOME;
        else process.env.XDG_CONFIG_HOME = previousXdg;
      }
    });
  });
});

test("lifecycle discovery refuses a shard or current journal removed after it is observed", async () => {
  await withTempDirectory(async (directory) => {
    const runtime = join(directory, ".agentic");
    await mkdir(join(runtime, "runs"), { recursive: true });
    const source = { root: directory, current: true, label: "test" };
    const discovery = { sources: [source], complete: true, diagnostics: [] };
    const shard = join(runtime, "runs", "proof.jsonl");
    const evidence = join(runtime, "evidence.jsonl");
    await writeFile(shard, "{}\n", "utf8");
    await writeFile(evidence, "{}\n", "utf8");
    const original = fsPromises.lstat;
    let evidenceObservations = 0;
    fsPromises.lstat = (async (...args: Parameters<typeof original>) => {
      if (String(args[0]) === shard || (String(args[0]) === evidence && ++evidenceObservations === 2)) {
        await rm(String(args[0]));
      }
      return original(...args);
    }) as typeof original;
    syncBuiltinESMExports();
    try {
      const shards = await readLifecycleDirectoryFiles(directory, ".agentic/runs", ".jsonl", discovery);
      assert.equal(shards.complete, false);
      assert.match(shards.diagnostics.join(" "), /shard.*disappeared/);
      await assert.rejects(readLifecycleTextFiles(directory, ".agentic/evidence.jsonl", undefined, discovery), /disappeared/);
    } finally {
      fsPromises.lstat = original;
      syncBuiltinESMExports();
    }
  });
});

test("closing lifecycle witness rejects a linked journal change without a worktree inventory change", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const linked = join(directory, "linked");
    await execFileAsync("git", ["worktree", "add", "--quiet", "--detach", linked], { cwd: directory });
    await mkdir(join(linked, ".agentic"));
    const journal = join(linked, ".agentic", "evidence.jsonl");
    await writeFile(journal, "{}\n", "utf8");
    const discovery = await listLifecycleSources(directory, true);
    const read = await readLifecycleTextFiles(directory, ".agentic/evidence.jsonl", undefined, discovery);
    assert.equal(read.complete, true);
    assert.ok(read.files.some(({ source }) => !source.current));
    await appendFile(journal, "{}\n", "utf8");
    await assert.rejects(assertLifecycleSourceInventory(directory, discovery), /journal inputs changed/);
  });
});

test("lifecycle discovery refuses an independent repository at a stale worktree registration", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const linked = join(directory, "registered");
    await execFileAsync("git", ["worktree", "add", "--quiet", "--detach", linked], { cwd: directory });
    await rename(linked, join(directory, "moved"));
    await mkdir(join(linked, ".agentic"), { recursive: true });
    await execFileAsync("git", ["init", "--quiet"], { cwd: linked });
    await writeFile(join(linked, ".agentic/evidence.jsonl"), "{}\n", "utf8");
    const discovery = await listLifecycleSources(directory, true);
    assert.equal(discovery.complete, false);
    assert.deepEqual(discovery.sources.map(({ current }) => current), [true]);
    assert.match(discovery.diagnostics.join(" "), /registration does not prove checkout ownership/);
  });
});

test("claim refuses malformed Git metadata before creating a filesystem-only baseline", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await rename(join(directory, ".git"), join(directory, ".broken-git"));
    await writeFile(join(directory, ".git"), "gitdir: missing-administration-directory\n", "utf8");
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    // Git 2.43 reports "not a git repository"; newer Git reports that the
    // gitfile does not point to a valid repository. Both are refusals.
    await assert.rejects(claimTask(options), /not a git repository|does not point to a valid repository/i);
    assert.equal((await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"))).task.state, "todo");
    assert.equal((await readTaskBaselineHistory(directory, "0007")).length, 0);
  });
});

test("verification epoch makes predecessor evidence stale and exposes epoch provenance", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    const epoch = await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: "refresh the verification subject after the old baseline became stale",
    });
    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    const prior = provenance.evidence.find((record) => record.runId === verification.runId);
    assert.equal(prior?.freshness, "stale");
    assert.equal(provenance.epochs.length, 1);
    assert.equal(provenance.epochs[0]?.epochId, epoch.epochId);
    assert.equal(provenance.epochs[0]?.current, true);
    assert.match(renderTaskProvenance(provenance), /Verification epochs:/);
  });
});

test("epoch publication has one durable record across a failed rename or interrupted response", async () => {
  for (const afterRename of [false, true]) {
    await withTempDirectory(async (directory) => {
      await setupReclaimRepo(directory);
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
      const options = {
        rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007",
        owner: "agent-a", reason: "retry the identical publication",
      };
      const originalRename = fsPromises.rename;
      fsPromises.rename = async (from, to) => {
        if (String(to) !== join(directory, TASK_BASELINES_PATH)) return originalRename(from, to);
        if (afterRename) await originalRename(from, to);
        throw new Error("interrupted epoch publication");
      };
      syncBuiltinESMExports();
      try {
        await assert.rejects(startTaskEpoch(options), /interrupted epoch publication/);
      } finally {
        fsPromises.rename = originalRename;
        syncBuiltinESMExports();
      }
      const after = (await readTaskBaselineHistory(directory, "0007")).filter(({ phase }) => phase === "epoch");
      assert.equal(after.length, afterRename ? 1 : 0);
      const first = await startTaskEpoch(options);
      const retried = await startTaskEpoch(options);
      assert.equal(retried.epochId, first.epochId);
      if (afterRename) assert.equal(first.epochId, after[0]?.epochId);
      assert.equal((await readTaskBaselineHistory(directory, "0007")).filter(({ phase }) => phase === "epoch").length, 1);
    });
  }
});

test("epoch staging failures do not publish and competing retries share one epoch", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const options = {
      rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007",
      owner: "agent-a", reason: "publish once after staging failures",
    };
    const journal = join(directory, TASK_BASELINES_PATH);
    const before = await readFile(journal, "utf8");
    for (const seam of ["open", "write", "sync"]) {
      const originalOpen = fsPromises.open;
      fsPromises.open = (async (...args: Parameters<typeof originalOpen>) => {
        const temporary = String(args[0]).includes(".apk-epoch-");
        if (temporary && seam === "open") throw new Error("epoch staging fixture fault");
        const handle = await originalOpen(...args);
        if (temporary && seam === "write") {
          handle.writeFile = async () => {
            await handle.write("partial record");
            throw new Error("epoch staging fixture fault");
          };
        }
        if (temporary && seam === "sync") handle.sync = async () => { throw new Error("epoch staging fixture fault"); };
        return handle;
      }) as typeof originalOpen;
      syncBuiltinESMExports();
      try {
        await assert.rejects(startTaskEpoch(options), /epoch staging fixture fault/);
      } finally {
        fsPromises.open = originalOpen;
        syncBuiltinESMExports();
      }
      assert.equal(await readFile(journal, "utf8"), before);
    }
    const attempts = await Promise.allSettled([startTaskEpoch(options), startTaskEpoch(options)]);
    assert.ok(attempts.some(({ status }) => status === "fulfilled"));
    const epoch = await startTaskEpoch(options);
    for (const attempt of attempts) {
      if (attempt.status === "fulfilled") assert.equal(attempt.value.epochId, epoch.epochId);
      else assert.match(String(attempt.reason), /lock/i);
    }
    assert.equal((await readTaskBaselineHistory(directory, "0007")).filter(({ phase }) => phase === "epoch").length, 1);
  });
});

test("epoch replacement serializes claims in another task directory sharing the baseline journal", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await mkdir(join(directory, ".other"));
    const secondContract = join(directory, ".other", "0008-bounded-task.md");
    await rename(join(directory, ".tasks", "0008-bounded-task.md"), secondContract);
    await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md", ".other/0008-bounded-task.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "separate task directory"], { cwd: directory });
    const first = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    const second = { rootDirectory: directory, taskDirectory: ".other", taskId: "0008", owner: "agent-b" };
    await claimTask(first);
    const originalRename = fsPromises.rename;
    fsPromises.rename = async (from, to) => {
      if (String(to) === join(directory, TASK_BASELINES_PATH)) {
        await assert.rejects(claimTask(second), /task-baselines\.append\.lock/);
        assert.equal((await loadTaskFile(secondContract)).task.state, "todo");
        assert.equal((await readTaskBaselineHistory(directory, "0008")).length, 0);
      }
      return originalRename(from, to);
    };
    syncBuiltinESMExports();
    try {
      await startTaskEpoch({ ...first, reason: "publish without losing a concurrent claim" });
    } finally {
      fsPromises.rename = originalRename;
      syncBuiltinESMExports();
    }
    await claimTask(second);
    assert.equal((await readTaskBaselineHistory(directory, "0008")).length, 1);
    assert.equal((await readTaskBaselineHistory(directory, "0007")).filter(({ phase }) => phase === "epoch").length, 1);
  });
});

test("epoch refuses a staged contract that contradicts the approved worktree contract", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    await claimTask(options);
    const path = ".tasks/0007-scoped-task.md";
    const { task } = await loadTaskFile(join(directory, path));
    await writeTaskFile(join(directory, path), { ...task, allowedFiles: [...task.allowedFiles, "secrets/**"] });
    await execFileAsync("git", ["add", path], { cwd: directory });
    await writeTaskFile(join(directory, path), task);
    await assert.rejects(startTaskEpoch({ ...options, reason: "refuse a contradictory staged contract" }), /Staged task contract differs/);
    assert.equal((await readTaskBaselineHistory(directory, "0007")).filter(({ phase }) => phase === "epoch").length, 0);
  });
});

test("epoch holds Git ref and index locks at the journal publication boundary", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await claimTask(options);
    const head = (await git("rev-parse", "HEAD")).stdout.trim();
    const tree = (await git("rev-parse", "HEAD^{tree}")).stdout.trim();
    const other = (await git("commit-tree", tree, "-p", head, "-m", "concurrent revision")).stdout.trim();
    const originalRename = fsPromises.rename;
    fsPromises.rename = async (from, to) => {
      if (String(to) === join(directory, TASK_BASELINES_PATH)) {
        await assert.rejects(git("update-ref", "HEAD", other, head), /cannot lock ref|HEAD\.lock/i);
        await assert.rejects(git("add", "secrets/config.txt"), /index\.lock/i);
      }
      return originalRename(from, to);
    };
    syncBuiltinESMExports();
    try {
      const epoch = await startTaskEpoch({ ...options, reason: "fence Git writers during publication" });
      assert.equal(epoch.headSha, head);
    } finally {
      fsPromises.rename = originalRename;
      syncBuiltinESMExports();
    }
    await git("add", "secrets/config.txt");
    await git("update-ref", "HEAD", other, head);
  });
});

test("epoch retries after process termination immediately before or after journal rename", { skip: process.platform === "win32" }, async () => {
  for (const afterRename of [false, true]) {
    await withTempDirectory(async (directory) => {
      await setupReclaimRepo(directory);
      const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: "retry after process termination" };
      await claimTask(options);
      const sourceMode = import.meta.url.endsWith(".ts");
      const workflowModule = new URL(sourceMode ? "./workflow.ts" : "./workflow.js", import.meta.url);
      // Compiled runs must not load tsx: it re-transforms the compiled modules
      // and records self-referencing source maps that c8 then merges over the
      // real maps, silently dropping those files from coverage.
      const loader = sourceMode ? ["--import", "tsx"] : [];
      const program = `
        import fs from "node:fs/promises";
        import { syncBuiltinESMExports } from "node:module";
        const { startTaskEpoch } = await import(${JSON.stringify(workflowModule.href)});
        const journal = ${JSON.stringify(join(directory, TASK_BASELINES_PATH))};
        const original = fs.rename;
        fs.rename = async (from, to) => {
          if (String(to) !== journal) return original(from, to);
          if (${afterRename}) await original(from, to);
          process.kill(process.pid, "SIGKILL");
        };
        syncBuiltinESMExports();
        await startTaskEpoch(${JSON.stringify(options)});
      `;
      await assert.rejects(
        execFileAsync(process.execPath, [...loader, "--input-type=module", "-e", program], { timeout: 15_000 }),
        (error: unknown) => (error as { signal?: string }).signal === "SIGKILL",
      );
      const observed = (await readTaskBaselineHistory(directory, "0007")).filter(({ phase }) => phase === "epoch");
      assert.equal(observed.length, afterRename ? 1 : 0);
      const epoch = await startTaskEpoch(options);
      if (afterRename) assert.equal(epoch.epochId, observed[0]?.epochId);
      assert.equal((await readTaskBaselineHistory(directory, "0007")).filter(({ phase }) => phase === "epoch").length, 1);
    });
  }
});

test("task-contract amendment preview binds exact operator, reason, and snapshots without writing history", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseline = await readTaskBaseline(directory, "0007");
    assert.ok(baseline?.taskContractSnapshot);
    assert.equal(baseline.taskContractHash, taskContractHash((await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"))).task));
    const journalPath = join(directory, TASK_BASELINES_PATH);
    const journalBefore = await readFile(journalPath, "utf8");
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, allowedFiles: [...task.allowedFiles, "docs/task-b/**"] });

    await assert.rejects(
      () => previewTaskContractAmendment({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "agent-a",
        reason: "agent cannot authorize its own change",
      }),
      /differ from the recording task owner/i,
    );
    await assert.rejects(
      () => previewTaskContractAmendment({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-1",
        reason: "reject an unverified predecessor snapshot",
        priorSnapshot: "not a task contract",
      }),
      /not valid task Markdown/i,
    );
    const preview = await previewTaskContractAmendment({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-1",
      reason: "correct the reviewed task contract",
    });
    assert.equal(preview.fromContractHash, baseline.taskContractHash);
    assert.notEqual(preview.toContractHash, preview.fromContractHash);
    assert.equal(preview.fromSnapshot, baseline.taskContractSnapshot);
    assert.equal(await readFile(journalPath, "utf8"), journalBefore);
    const differentReasonPreview = await previewTaskContractAmendment({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-1",
      reason: "a different authorization reason",
    });
    assert.notEqual(differentReasonPreview.approvalDigest, preview.approvalDigest);
    await assert.rejects(
      () => startTaskEpoch({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
        reason: preview.reason,
      }),
      /operator-authorized amendment/i,
    );
    await assert.rejects(
      () => startTaskEpoch({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
        reason: "a different authorization reason",
        contractAmendment: { actor: "operator-1", approvalDigest: preview.approvalDigest },
      }),
      /exact task-contract amendment approval/i,
    );
    assert.equal(await readFile(journalPath, "utf8"), journalBefore);
  });
});

test("legacy contract amendment recovers a Git snapshot and verifies its stored hash", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const originalTask = (await loadTaskFile(taskPath)).task;
    const originalSnapshot = taskContractSnapshot(originalTask);
    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.taskContractHash, taskContractHash(originalTask));

    const journalPath = join(directory, TASK_BASELINES_PATH);
    const rows = (await readFile(journalPath, "utf8")).trim().split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const claim = rows.find((row) => row.phase === "claim");
    assert.ok(claim);
    delete claim.taskContractSnapshot;
    await writeFile(journalPath, `${JSON.stringify(claim)}\n`, "utf8");

    await writeTaskFile(taskPath, {
      ...originalTask,
      allowedFiles: [...originalTask.allowedFiles, "docs/task-b/**"],
    });
    const preview = await previewTaskContractAmendment({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-1",
      reason: "correct a legacy task contract using its claim Git anchor",
    });
    assert.equal(preview.fromSnapshot, originalSnapshot);
    assert.equal(preview.fromContractHash, baseline?.taskContractHash);

    const epoch = await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: preview.reason,
      contractAmendment: { actor: preview.actor, approvalDigest: preview.approvalDigest },
    });
    assert.equal(epoch.contractAmendment?.fromSnapshot, originalSnapshot);
  });

  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const journalPath = join(directory, TASK_BASELINES_PATH);
    const rows = (await readFile(journalPath, "utf8")).trim().split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const claim = rows.find((row) => row.phase === "claim");
    assert.ok(claim);
    delete claim.taskContractSnapshot;
    claim.taskContractHash = "0".repeat(64);
    await writeFile(journalPath, `${JSON.stringify(claim)}\n`, "utf8");

    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, allowedFiles: [...task.allowedFiles, "docs/task-b/**"] });
    await assert.rejects(
      () => previewTaskContractAmendment({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-1",
        reason: "reject a mismatched Git claim snapshot",
      }),
      /Git task contract does not match the contract hash stored in the predecessor baseline/i,
    );
  });
});

test("authorized contract amendment appends an epoch, preserves claim history, stales old evidence, and retains forbidden paths", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    const journalPath = join(directory, TASK_BASELINES_PATH);
    const originalClaimLine = (await readFile(journalPath, "utf8")).trim().split("\n")[0]!;

    await writeFile(join(directory, "secrets", "amendment-carry.txt"), "still forbidden\n", "utf8");
    await execFileAsync("git", ["add", "secrets/amendment-carry.txt"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "out-of-scope candidate"], { cwd: directory });
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, allowedFiles: [...task.allowedFiles, "docs/task-b/**"] });
    const preview = await previewTaskContractAmendment({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-1",
      reason: "amend only the reviewed documentation scope",
    });
    await assert.rejects(
      () => startTaskEpoch({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
        reason: "a different authorization reason",
        contractAmendment: { actor: "operator-1", approvalDigest: preview.approvalDigest },
      }),
      /exact task-contract amendment approval/i,
      "changing the approved reason after preview must fail",
    );
    const epoch = await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: preview.reason,
      contractAmendment: { actor: preview.actor, approvalDigest: preview.approvalDigest },
    });
    assert.equal(epoch.phase, "epoch");
    assert.equal(epoch.contractAmendment?.approvalDigest, preview.approvalDigest);
    assert.equal(epoch.contractAmendment?.actor, preview.actor);
    assert.equal(epoch.contractAmendment?.reason, preview.reason);
    assert.equal(epoch.contractAmendment?.fromSnapshot, preview.fromSnapshot);
    assert.equal(epoch.contractAmendment?.toSnapshot, preview.toSnapshot);

    const journal = await readFile(journalPath, "utf8");
    const rows = journal.trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
    assert.equal(rows.length, 2);
    assert.equal(JSON.stringify(rows[0]), originalClaimLine);
    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    assert.equal(provenance.evidence.find((record) => record.runId === verification.runId)?.freshness, "stale");
    const currentTask = (await loadTaskFile(taskPath)).task;
    const scope = await captureTaskScope({ rootDirectory: directory, task: currentTask, taskPath, baseline: await readTaskBaseline(directory, "0007") });
    assert.ok(scope.forbiddenTouchedFiles.includes("secrets/amendment-carry.txt"));

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const afterReclaim = (await readTaskBaselineHistory(directory, "0007"));
    assert.equal(afterReclaim.length, 4);
    assert.equal((await readFile(journalPath, "utf8")).trim().split("\n")[0], originalClaimLine);

    const epochLine = JSON.stringify(rows[1]);
    const claimLine = JSON.stringify(rows[0]);
    const carriedPaths = (rows[1]?.carriedForwardFiles as Array<{ path: string }> | undefined)?.map(({ path }) => path) ?? [];
    assert.ok(carriedPaths.includes("secrets/amendment-carry.txt"));
    const erasedCarry = { ...rows[1], carriedForwardFiles: [] };
    await writeFile(journalPath, `${claimLine}\n${JSON.stringify(erasedCarry)}\n`, "utf8");
    await assert.rejects(() => readTaskBaselineHistory(directory, "0007"), /epoch ID does not match/i);
    const tampered = { ...rows[1] };
    delete tampered.contractAmendment;
    await writeFile(journalPath, `${claimLine}\n${JSON.stringify(tampered)}\n`, "utf8");
    await assert.rejects(() => readTaskBaselineHistory(directory, "0007"), /without an exact amendment record/i);
    await writeFile(journalPath, `${epochLine}\n${claimLine}\n`, "utf8");
    await assert.rejects(() => readTaskBaselineHistory(directory, "0007"), /does not follow its recorded predecessor/i);
    await writeFile(journalPath, `${claimLine}\n${epochLine}\n${epochLine}\n`, "utf8");
    await assert.rejects(() => readTaskBaselineHistory(directory, "0007"), /duplicate contract amendment record/i);
  });
});

test("verification epoch history rejects duplicate, replayed, and forked ordinary epochs", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const startEpoch = (reason: string) => startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason,
    });
    await startEpoch("first ordinary verification epoch");
    await startEpoch("second ordinary verification epoch");

    const journalPath = join(directory, TASK_BASELINES_PATH);
    const originalLines = (await readFile(journalPath, "utf8")).trim().split("\n");
    const rows = originalLines.map((line) => JSON.parse(line) as Record<string, unknown>);
    assert.equal(rows.length, 3);
    const [claim, firstEpoch, secondEpoch] = rows as [
      Record<string, unknown>,
      Record<string, unknown>,
      Record<string, unknown>,
    ];

    await writeFile(journalPath, `${originalLines.join("\n")}\n${JSON.stringify(secondEpoch)}\n`, "utf8");
    await assert.rejects(
      () => readTaskBaselineHistory(directory, "0007"),
      /duplicate verification epoch record/i,
    );

    const forkedEpoch: Record<string, unknown> = {
      ...secondEpoch,
      predecessorBaselineId: claim.baselineId,
    };
    delete forkedEpoch.predecessorEpochId;
    await writeFile(journalPath, [claim, firstEpoch, forkedEpoch].map((row) => JSON.stringify(row)).join("\n") + "\n", "utf8");
    await assert.rejects(
      () => readTaskBaselineHistory(directory, "0007"),
      /does not extend the latest verification epoch chain/i,
    );

    const wrongEpochLink: Record<string, unknown> = {
      ...secondEpoch,
      predecessorEpochId: "epoch:unrelated",
    };
    await writeFile(journalPath, [claim, firstEpoch, wrongEpochLink].map((row) => JSON.stringify(row)).join("\n") + "\n", "utf8");
    await assert.rejects(
      () => readTaskBaselineHistory(directory, "0007"),
      /does not extend the latest verification epoch chain/i,
    );

    await writeFile(journalPath, `${originalLines.join("\n")}\n`, "utf8");
    assert.equal((await readTaskBaselineHistory(directory, "0007")).length, 3);
  });
});

test("epoch baselines prove completed candidates for later task attribution", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: "anchor task A before a later completed task candidate",
    });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "agent-b",
      reason: "anchor task B before its candidate commit",
    });
    await writeFile(join(directory, "docs", "task-b", "epoch-change.md"), "epoch candidate\n", "utf8");
    await execFileAsync("git", ["add", "docs/task-b/epoch-change.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "epoch candidate"], { cwd: directory });
    const candidateSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "agent-b",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "epoch completion bookkeeping"], { cwd: directory });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baselineA = await readTaskBaseline(directory, "0007");
    assert.equal(baselineA?.lineageStatus, "attributed");
    assert.ok(baselineA?.provenOtherTaskCommits?.some((commit) => commit.sha === candidateSha));
    const result = await verifyScopedTask(directory, "agent-a");
    assert.equal(result.passed, true, result.diagnostics.join("; "));
    assert.ok(result.attribution?.excludedFiles.includes("docs/task-b/epoch-change.md"));
  });
});

for (const modeChanged of [false, true]) test(`completion at an epoch anchor ${modeChanged ? "cannot hide a mode change" : "proves only terminal bookkeeping"}`, async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const taskDirectory = ".tasks";
    const dependencyFile = ".tasks/0008-bounded-task.md";
    await claimTask({ rootDirectory: directory, taskDirectory, taskId: "0007", owner: "agent-a" });
    const candidateFile = "src/core/tasks/integration.ts";
    await writeFile(join(directory, candidateFile), "export {};\n", "utf8");
    await git("add", candidateFile);
    await git("commit", "--quiet", "-m", "integration commit");
    const candidate = (await git("rev-parse", "HEAD")).stdout.trim();
    await releaseTask({ rootDirectory: directory, taskDirectory, taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b" });
    const epoch = await startTaskEpoch({
      rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b", reason: "verify at the current anchor",
    });
    assert.equal(epoch.headSha, candidate);
    const result = await verifyTask({
      rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b", runCommand: async () => 0,
    });
    assert.equal(result.passed, true, result.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b" });
    await git("add", dependencyFile);
    if (modeChanged) await git("update-index", "--chmod=+x", dependencyFile);
    await git("commit", "--quiet", "-m", "terminal task state");
    const terminal = (await git("rev-parse", "HEAD")).stdout.trim();
    await claimTask({ rootDirectory: directory, taskDirectory, taskId: "0007", owner: "agent-a" });

    const scope = await verifyScopedTask(directory, "agent-a");
    assert.equal(scope.passed, !modeChanged, scope.diagnostics.join("; "));
    assert.deepEqual(scope.attribution?.excludedCommits.map(({ sha, kind }) => ({ sha, kind })),
      modeChanged ? [] : [{ sha: terminal, kind: "completion-bookkeeping" }]);
    assert.ok(scope.attribution?.attributedFiles.includes(candidateFile));
  });
});

for (const [scenario, readerDepends, predecessorHead] of [
  ["without a declared dependency", false, "kept"],
  ["with a declared dependency", true, "kept"],
  ["with a predecessor lacking a Git HEAD", false, "removed"],
] as const) test(`dirty epoch-anchor completion ${scenario} never attributes its source interval`, async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const taskDirectory = ".tasks";
    if (readerDepends) {
      const readerPath = join(directory, taskDirectory, "0007-scoped-task.md");
      await writeTaskFile(readerPath, { ...(await loadTaskFile(readerPath)).task, dependsOn: ["0008"] });
      await git("add", readerPath);
      await git("commit", "--quiet", "-m", "reader depends on task B");
    }
    await claimTask({ rootDirectory: directory, taskDirectory, taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory, taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b" });
    await writeFile(join(directory, "docs", "task-b", "impl.md"), "task B implementation\n", "utf8");
    await git("add", "docs/task-b/impl.md");
    await git("commit", "--quiet", "-m", "task B implementation before its epoch");
    const implementation = (await git("rev-parse", "HEAD")).stdout.trim();
    const epoch = await startTaskEpoch({
      rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b", reason: "dirty epoch at the task B candidate",
    });
    assert.equal(epoch.headSha, implementation);
    const verification = await verifyTask({
      rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b", runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory, taskId: "0008", owner: "agent-b" });
    await git("add", ".tasks/0008-bounded-task.md");
    await git("commit", "--quiet", "-m", "task B terminal state");
    const terminal = (await git("rev-parse", "HEAD")).stdout.trim();
    if (predecessorHead === "removed") {
      const journal = join(directory, TASK_BASELINES_PATH);
      const records = (await readFile(journal, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
      const predecessor = records.find((record) => record.baselineId === epoch.predecessorBaselineId);
      assert.ok(predecessor);
      predecessor.repository = "none";
      delete predecessor.headSha;
      await writeFile(journal, `${records.map((record) => JSON.stringify(record)).join("\n")}\n`, "utf8");
    }
    await claimTask({ rootDirectory: directory, taskDirectory, taskId: "0007", owner: "agent-a" });

    const scope = await verifyScopedTask(directory, "agent-a");
    assert.equal(scope.passed, false);
    assert.deepEqual(scope.attribution?.excludedCommits.map(({ sha, kind }) => ({ sha, kind })),
      readerDepends ? [{ sha: terminal, kind: "completion-bookkeeping" }] : []);
    assert.deepEqual(scope.attribution?.excludedFiles, [], "diagnostic rows from failed lineage cannot authorize exclusions");
    assert.ok(scope.attribution?.attributedFiles.includes("docs/task-b/impl.md"));
    assert.ok(scope.diagnostics.some((diagnostic) => diagnostic.includes(implementation.slice(0, 12))), scope.diagnostics.join("; "));
  });
});

test("a carried path overlapping a proven task commit remains ambiguous", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    const taskBPath = join(directory, ".tasks", "0008-bounded-task.md");
    const taskB = (await loadTaskFile(taskBPath)).task;
    await writeTaskFile(taskBPath, {
      ...taskB,
      allowedFiles: [...taskB.allowedFiles, "src/core/tasks/**"],
    });
    await execFileAsync("git", ["add", taskBPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "expand task B scope"], { cwd: directory });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const sharedPath = "src/core/tasks/shared.ts";
    await writeFile(join(directory, sharedPath), "A\n", "utf8");
    await execFileAsync("git", ["add", sharedPath], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "task A candidate"], { cwd: directory });
    await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: "carry the existing task A candidate before parallel attribution",
    });

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "agent-b",
      reason: "anchor task B before its shared-path candidate",
    });
    await writeFile(join(directory, sharedPath), "B\n", "utf8");
    await execFileAsync("git", ["add", sharedPath], { cwd: directory });
    const candidate = await execFileAsync("git", ["commit", "--quiet", "-m", "task B shared path"], { cwd: directory });
    const candidateSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "agent-b",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await execFileAsync("git", ["add", ".tasks/0008-bounded-task.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "task B completion bookkeeping"], { cwd: directory });
    assert.equal(candidate.stdout, "");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baselineA = await readTaskBaseline(directory, "0007");
    assert.equal(baselineA?.lineageStatus, "attributed");
    assert.ok(baselineA?.provenOtherTaskCommits?.some((commit) => commit.sha === candidateSha));
    const result = await verifyScopedTask(directory, "agent-a");
    assert.equal(result.passed, false);
    assert.equal(result.attribution?.excludedFiles.includes(sharedPath), false);
    assert.ok(result.attribution?.diagnostics.some((diagnostic) => /carried-forward path.*ambiguous/i.test(diagnostic)));
  });
});

test("a released task without reclaim stays clean and does not fail closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "clean");
  });
});

test("verifyTask supports file-only checks and renders next step", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), TASK);

    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      checkFilesOnly: true,
      changedFiles: ["src/core/tasks/index.ts"],
    });

    assert.equal(result.passed, true);
    assert.equal(result.commandsSkipped, true);
    assert.match(renderTaskVerifyResult(result), /Result: pass/);
    assert.match(renderTaskVerifyResult(result), /Next: move task to review or done/);
  });
});

test("verifyTask records failed check and continues eligible checks", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), {
      ...TASK,
      verificationCommands: ["pass", "fail", "skip"],
    });

    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      runCommand: async (command) => command === "fail" ? 7 : 0,
    });

    assert.equal(result.passed, false);
    assert.deepEqual(result.commandsRun, [
      { command: "pass", exitCode: 0 },
      { command: "fail", exitCode: 7 },
      { command: "skip", exitCode: 0 },
    ]);
    assert.deepEqual(result.checkResults.map((check) => check.status), ["pass", "fail", "pass"]);
    assert.equal(result.evidenceWritten, 3);
    assert.equal((await readTaskEvidence(directory, "0007")).length, 3);
  });
});

test("verifyTask preserves process failure categories and marks projected exit codes", async () => {
  await withTempDirectory(async (directory) => {
    const task = {
      ...TASK,
      risk: "low" as const,
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [{
        id: "process-result",
        type: "automated" as const,
        required: true,
        environment: "local" as const,
        profile: "deterministic" as const,
        command: "controlled-runner",
      }],
    };
    await writeTaskFile(join(directory, ".tasks", "0007-process-outcome.md"), task);
    const cases: Array<{
      name: string;
      error: Error;
      kind: "timeout" | "signal" | "spawn-failure" | "unknown";
      reason: RegExp;
      timeoutUnconfirmed?: boolean;
    }> = [
      {
        name: "timeout",
        error: Object.assign(new Error("runner reported command timeout"), {
          code: "ETIMEDOUT", timedOut: true, timeoutMs: 600_000, signal: "SIGTERM", killed: true,
        }),
        kind: "timeout",
        reason: /command timed out after 600000 ms \(terminated with SIGTERM\)/,
      },
      {
        name: "signal",
        error: Object.assign(new Error("runner reported signal termination"), {
          code: null, signal: "SIGTERM", killed: false,
        }),
        kind: "signal",
        reason: /command was terminated by SIGTERM/,
      },
      {
        name: "killed signal without timeout metadata",
        error: Object.assign(new Error("Command failed after runner killed the child"), {
          code: null, signal: "SIGTERM", killed: true,
        }),
        kind: "signal",
        timeoutUnconfirmed: true,
        reason: /runner did not identify the cause as a timeout/,
      },
      {
        name: "spawn failure",
        error: Object.assign(new Error("spawn missing-tool ENOENT"), {
          code: "ENOENT", path: "missing-tool", syscall: "spawn missing-tool",
        }),
        kind: "spawn-failure",
        reason: /command failed to start \(ENOENT\): missing-tool/,
      },
      {
        name: "ambiguous timeout-like message",
        error: Object.assign(new Error("Command timed out"), { code: null, killed: true }),
        kind: "unknown",
        reason: /unknown process outcome: Command timed out/,
      },
      {
        name: "contradictory timeout flag and code",
        error: Object.assign(new Error("contradictory timeout metadata"), {
          code: "ETIMEDOUT", timedOut: false,
        }),
        kind: "unknown",
        reason: /unknown process outcome: contradictory timeout metadata/,
      },
      {
        name: "invalid signal name",
        error: Object.assign(new Error("invalid signal metadata"), {
          code: null, signal: "SIG_NOT_REAL",
        }),
        kind: "unknown",
        reason: /unknown process outcome: invalid signal metadata/,
      },
      {
        name: "contradictory exit and signal fields",
        error: Object.assign(new Error("contradictory runner fields"), {
          code: 7, signal: "SIGTERM", killed: true,
        }),
        kind: "unknown",
        reason: /unknown process outcome: contradictory runner fields/,
      },
      {
        name: "unknown runner error",
        error: new Error("runner failed without process metadata"),
        kind: "unknown",
        reason: /unknown process outcome: runner failed without process metadata/,
      },
    ];
    for (const item of cases) {
      const result = await verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        changedFiles: ["src/core/tasks/index.ts"],
        runCommand: async () => { throw item.error; },
      });
      const command = result.commandsRun[0];
      const check = result.checkResults[0];
      assert.equal(result.passed, false, item.name);
      assert.equal(command?.exitCode, 1, item.name);
      assert.equal(command?.exitCodeObserved, false, item.name);
      assert.equal(command?.processOutcome?.kind, item.kind, item.name);
      assert.equal(check?.processOutcome?.kind, item.kind, item.name);
      assert.equal(check?.exitCodeObserved, false, item.name);
      assert.match(check?.reason ?? "", item.reason, item.name);
      const rendered = renderTaskVerifyResult(result);
      assert.match(rendered, item.reason, item.name);
      assert.match(rendered, /compatibility exit code 1; not observed/, item.name);
      if (item.timeoutUnconfirmed) {
        assert.equal(check?.processOutcome?.kind === "signal" && check.processOutcome.timeoutUnconfirmed, true);
      }
    }
    const evidence = await readTaskEvidence(directory, "0007");
    assert.match(evidence.at(-1)?.summary ?? "", /unknown process outcome: runner failed without process metadata/);
  });
});

test("verifyTask preserves numeric callback results and reports observed default process exits", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-numeric-result.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: ["numeric"],
    });
    const numeric = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      runCommand: async () => 7,
    });
    assert.equal(numeric.commandsRun[0]?.exitCode, 7);
    assert.equal(numeric.commandsRun[0]?.exitCodeObserved, undefined);
    assert.equal(numeric.commandsRun[0]?.processOutcome, undefined);
    assert.equal(numeric.checkResults[0]?.reason, "command exited with code 7");

    const numericSuccess = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      runCommand: async () => 0,
    });
    assert.equal(numericSuccess.passed, true);
    assert.deepEqual(numericSuccess.commandsRun[0], { command: "numeric", exitCode: 0 });

    await writeTaskFile(join(directory, ".tasks", "0007-numeric-result.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [{
        id: "default-exit",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: "exit 7",
      }],
    });
    const defaultRun = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
    });
    assert.equal(defaultRun.commandsRun[0]?.exitCode, 7);
    assert.equal(defaultRun.commandsRun[0]?.exitCodeObserved, true);
    assert.equal(defaultRun.commandsRun[0]?.processOutcome?.kind, "exit");
    assert.equal(defaultRun.checkResults[0]?.reason, "command exited with code 7");
  });
});

test("verification command runner distinguishes timeout, cancellation, signals, and verbose success", async () => {
  await withTempDirectory(async (directory) => {
    const writeFixture = (command: string) => writeTaskFile(join(directory, ".tasks", "0007-runner.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: [command],
    });

    await writeFixture(`node -e "setTimeout(()=>{}, 5000)"`);
    const timeout = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 200,
    });
    assert.equal(timeout.passed, false);
    assert.equal(timeout.commandsRun[0]?.processOutcome?.kind, "timeout");
    assert.equal(timeout.commandsRun[0]?.exitCodeObserved, false);
    assert.match(timeout.checkResults[0]?.reason ?? "", /command timed out after 200 ms/);
    assert.equal(typeof timeout.commandsRun[0]?.durationMs, "number");

    await writeFixture(`node -e "process.on('SIGTERM',()=>{}); setTimeout(()=>{}, 5000)"`);
    const trapped = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 150,
    });
    assert.equal(trapped.commandsRun[0]?.processOutcome?.kind, "timeout");
    assert.ok((trapped.commandsRun[0]?.durationMs ?? 10_000) < 4_000);

    await writeFixture(`node -e "process.stdout.write('x'.repeat(3*1024*1024))"`);
    const noisy = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 5_000,
    });
    assert.equal(noisy.passed, true, noisy.checkResults[0]?.reason);
    assert.equal(noisy.commandsRun[0]?.exitCode, 0);
    assert.equal(noisy.commandsRun[0]?.processOutcome, undefined);
    assert.equal(noisy.commandsRun[0]?.outputTruncated, true);
    assert.equal(noisy.commandsRun[0]?.outputLimitBytes, 2 * 1024 * 1024);
    assert.ok(noisy.diagnostics.some((diagnostic) => /capture limit; output was drained and truncated/.test(diagnostic)));

    await writeFixture(`kill -TERM $$`);
    const signalled = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 5_000,
    });
    assert.equal(signalled.commandsRun[0]?.processOutcome?.kind, "signal");
    assert.equal(signalled.commandsRun[0]?.processOutcome?.kind === "signal" && signalled.commandsRun[0].processOutcome.signal, "SIGTERM");

    await writeFixture(`definitely-missing-command-xyz`);
    const missing = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 5_000,
    });
    assert.equal(missing.commandsRun[0]?.processOutcome?.kind, "exit");
    assert.equal(missing.commandsRun[0]?.exitCode, 127);
    assert.equal(missing.commandsRun[0]?.exitCodeObserved, true);
  });
});

test("verification escalates timeout and cancellation to kill SIGTERM-ignoring descendants", async () => {
  await withTempDirectory(async (directory) => {
    const processIsAlive = (pid: number): boolean => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    const waitForDeath = async (pid: number): Promise<boolean> => {
      for (let attempt = 0; attempt < 60; attempt += 1) {
        if (process.platform === "linux" ? !(await linuxVerificationProcessRunning(pid)) : !processIsAlive(pid)) return true;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return false;
    };
    const writeDescendantFixture = async (pidFile: string) => {
      const script = [
        "const {spawn}=require('node:child_process');",
        "const fs=require('node:fs');",
        "const child=spawn(process.execPath,['-e','process.on(\"SIGTERM\",()=>{});setInterval(()=>{},1000)'],{stdio:'ignore'});",
        "fs.writeFileSync(process.argv[2],String(child.pid));",
        "process.on('SIGTERM',()=>{});",
        "setInterval(()=>{},1000);",
      ].join("");
      await writeFile(join(directory, "descendant.cjs"), script, "utf8");
      await writeTaskFile(join(directory, ".tasks", "0007-runner.md"), {
        ...TASK,
        risk: "low",
        dependsOn: [],
        allowedFiles: ["src/core/tasks/**"],
        forbiddenFiles: [],
        verificationCommands: [`node descendant.cjs ${pidFile}`],
      });
    };

    const timeoutPidFile = join(directory, "timeout-descendant.pid");
    await writeDescendantFixture(timeoutPidFile);
    const timeout = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 1_000,
    });
    assert.equal(timeout.commandsRun[0]?.processOutcome?.kind, "timeout");
    const timeoutPid = Number(await readFile(timeoutPidFile, "utf8"));
    const timeoutDead = await waitForDeath(timeoutPid);
    if (!timeoutDead) process.kill(timeoutPid, "SIGKILL");
    assert.equal(timeoutDead, true, "timeout left a SIGTERM-ignoring descendant alive");

    const cancelPidFile = join(directory, "cancel-descendant.pid");
    await writeDescendantFixture(cancelPidFile);
    const controller = new AbortController();
    const pending = verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 5_000,
      signal: controller.signal,
    });
    // Wait for durable admission evidence before cancelling; a fixed delay can
    // race the bounded receipt write on a loaded host and would prove only that
    // pre-admission cancellation launches nothing.
    assert.equal(await waitForFile(cancelPidFile, 10_000), true);
    controller.abort();
    const cancelled = await pending;
    assert.equal(cancelled.commandsRun[0]?.processOutcome?.kind, "cancelled");
    const cancelPid = Number(await readFile(cancelPidFile, "utf8"));
    const cancelDead = await waitForDeath(cancelPid);
    if (!cancelDead) process.kill(cancelPid, "SIGKILL");
    assert.equal(cancelDead, true, "cancellation left a SIGTERM-ignoring descendant alive");
  });
});

test("verification command runner supports cancellation and explicit bounded output logs", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-runner.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: [`node -e "setTimeout(()=>{}, 5000)"`],
    });
    const controller = new AbortController();
    const pending = verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 5_000,
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 100);
    const cancelled = await pending;
    assert.equal(cancelled.commandsRun[0]?.processOutcome?.kind, "cancelled");
    assert.match(cancelled.checkResults[0]?.reason ?? "", /command was cancelled/);

    await writeTaskFile(join(directory, ".tasks", "0007-runner.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: [`node -e "process.stdout.write('hello-log')"`],
    });
    const logged = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      commandTimeoutMs: 5_000,
      outputLogPath: ".agentic/verify/command.log",
    });
    assert.equal(logged.passed, true);
    assert.match(await readFile(join(directory, ".agentic", "verify", "command.log"), "utf8"), /hello-log/);
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        changedFiles: ["src/core/tasks/index.ts"],
        commandTimeoutMs: 5_000,
        outputLogPath: ".agentic/evidence.jsonl",
      }),
      /outputLogPath must be a repository-relative path under \.agentic\/verify\//,
    );
  });
});

test("verification rejects invalid command timeout and output limits", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-runner.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        changedFiles: ["src/core/tasks/index.ts"],
        commandTimeoutMs: 0,
      }),
      /commandTimeoutMs must be a positive finite integer/,
    );
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        changedFiles: ["src/core/tasks/index.ts"],
        maxOutputBytes: 1,
      }),
      /maxOutputBytes must be an integer between/,
    );
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        changedFiles: ["src/core/tasks/index.ts"],
        commandTimeoutMs: 1.5,
      }),
      /commandTimeoutMs must be a positive finite integer/,
    );
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        changedFiles: ["src/core/tasks/index.ts"],
        maxOutputBytes: 2048.5,
      }),
      /maxOutputBytes must be an integer between/,
    );
  });
});

test("verification output logs refuse hardlink aliases", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic", "verify"), { recursive: true });
    const targetPath = join(directory, "original-target.txt");
    await writeFile(targetPath, "original-evidence\n", "utf8");
    await fsPromises.link(targetPath, join(directory, ".agentic", "verify", "alias.log"));
    await writeTaskFile(join(directory, ".tasks", "0007-runner.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: [`node -e "process.stdout.write('should-not-run')"`],
    });
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        changedFiles: ["src/core/tasks/index.ts"],
        commandTimeoutMs: 5_000,
        outputLogPath: ".agentic/verify/alias.log",
      }),
      /regular single-link file under \.agentic\/verify\//,
    );
    assert.equal(await readFile(targetPath, "utf8"), "original-evidence\n");
  });
});

test("verification and gate reject a post-claim material contract change without an amendment epoch", async () => {
  await withTempDirectory(async (directory) => {
    const verification = [{
      id: "check",
      type: "automated" as const,
      required: true,
      environment: "local" as const,
      profile: "deterministic" as const,
      command: "pass",
    }];
    await setupClaimedVerificationTask(directory, verification);
    const taskPath = join(directory, ".tasks", "0007-integrity.md");
    const weakened = (await readFile(taskPath, "utf8")).replace(
      "- src/core/tasks/**",
      "- src/**",
    );
    await writeFile(taskPath, weakened, "utf8");

    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
        runCommand: async () => 0,
      }),
      /Task contract changed since the authoritative/,
    );
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => /Task contract changed since the authoritative/.test(blocker)));
  });
});

test("non-owner automated verification is diagnostic-only", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }]);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-b",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    assert.ok(verification.diagnostics.some((diagnostic) => /cannot emit gate-eligible automated verification evidence/.test(diagnostic)));
    const evidence = await readTaskEvidence(directory, "0007");
    assert.equal(evidence.at(-1)?.gateEligible, false);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
  });
});

test("verification command preflight leaves a pinned task, prior evidence and run journal intact", async () => {
  await withTempDirectory(async (directory) => {
    const checks = normalizeVerificationCommands(["first", "x".repeat(293), "last"]);
    await setupClaimedVerificationTask(directory, checks);
    const taskPath = join(directory, ".tasks", "0007-integrity.md");
    const original = await readFile(taskPath);
    const baseline = await readTaskBaseline(directory, "0007");
    await appendTaskEvidence(directory, {
      taskId: "0007", runId: "earlier", agent: "agent-a", type: "automated-test", result: "fail",
      checkId: "check-1", command: "first",
      subject: { taskId: "0007", repository: "git", headSha: "abc", baselineId: "a", candidateId: "b", worktreeId: "c" },
    });
    const prior = await readFile(join(directory, TASK_EVIDENCE_PATH));
    const calls: string[] = [];
    for (const resume of [false, true]) {
      await assert.rejects(verifyTask({
        rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", resume,
        runCommand: async (command) => { calls.push(command); return 0; },
      }), /0007.*check-2.*293 UTF-16.*amendment.*prior runs/);
    }
    assert.deepEqual(calls, []);
    assert.deepEqual(await readFile(taskPath), original);
    assert.deepEqual(await readTaskBaseline(directory, "0007"), baseline);
    assert.deepEqual(await readFile(join(directory, TASK_EVIDENCE_PATH)), prior);
    await assert.rejects(stat(join(directory, ".agentic/verification-runs.jsonl")), { code: "ENOENT" });
  });
});

test("verification command at 240 UTF-16 units retains exact evidence on failure, pass and resume", async () => {
  await withTempDirectory(async (directory) => {
    const command = "a".repeat(238) + "🚀";
    await setupClaimedVerificationTask(directory, normalizeVerificationCommands([command]));
    const calls: string[] = [];
    const verify = (exit: number) => verifyTask({
      rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", resume: true,
      runCommand: async (text) => { calls.push(text); return exit; },
    });
    assert.equal((await verify(1)).passed, false);
    assert.equal((await verify(0)).passed, true);
    assert.equal((await verify(1)).passed, true);
    assert.deepEqual(calls, [command, command]);
    const evidence = await readTaskEvidence(directory, "0007");
    assert.deepEqual(evidence.map((row) => [row.command, row.result]), [[command, "fail"], [command, "pass"]]);
  });
});

test("verification plan separates hosted and manual observations from local actions", async () => {
  await withTempDirectory(async directory => {
    await setupClaimedVerificationTask(directory, [
      { id: "unit", type: "automated", required: true, environment: "local", profile: "deterministic", command: "echo sample" },
      { id: "hosted", type: "automated", required: true, environment: "ci", profile: "trusted", command: "echo diagnostic" },
      { id: "observe", type: "manual", required: true, environment: "live", profile: "trusted", instruction: "private observation" },
      { id: "optional", type: "manual", required: false, environment: "live", profile: "trusted", instruction: "optional" },
    ]);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    const plan = () => planTaskVerification({ ...options, resume: true });
    const before = await planTaskVerification({ ...options, profile: "deterministic" });
    assert.deepEqual(before.summary.missingExcluded, ["hosted", "observe"]);
    assert.deepEqual(before.summary.missingExternal, ["hosted", "observe"]);
    assert.equal(before.summary.run, 1);
    await verifyTask({ ...options, runCommand: async () => 0 });
    const local = await plan();
    assert.equal(local.summary.reusable, 1);
    assert.deepEqual(local.summary.missingExternal, ["hosted", "observe"]);
    assert.equal(local.checks[1].external, "ci");
    assert.equal(local.checks[1].action, "run");
    assert.equal(local.checks[1].observation, "missing");
    const record = (checkId: string, result: "pass" | "fail") =>
      recordManualVerification({ ...options, checkId, result, evidence: "fixture-observation" });
    const ci = await record("hosted", "pass");
    await record("observe", "pass");
    const seen = await plan();
    assert.notEqual(local.planId, seen.planId);
    assert.deepEqual(seen.summary.missingExternal, []);
    assert.equal(seen.checks[1].observationId, ci.record.id);
    assert.equal(seen.checks[1].action, "run", "hosted evidence is never reusable locally");
    assert.equal(seen.checks[2].action, "external");
    assert.doesNotMatch(JSON.stringify(seen), /fixture-observation|echo diagnostic|private observation/);
    await record("hosted", "fail");
    const failed = await plan();
    assert.deepEqual(failed.summary.missingExternal, ["hosted"]);
    assert.equal(failed.checks[1].observation, "fail");
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.verification.find(c => c.checkId === "hosted")?.evidenceId, failed.checks[1].observationId);
    await mkdir(join(directory, "src/core/tasks"), { recursive: true });
    await writeFile(join(directory, "src/core/tasks/edit.ts"), "export {};");
    const changed = await plan();
    assert.deepEqual(changed.summary.missingExternal, ["hosted", "observe"]);
    assert.equal(changed.checks[2].observation, "stale");
  });
});

test("guarded verification refuses drift before running checks or settling prior attempts", async () => {
  await withTempDirectory(async directory => {
    await setupClaimedVerificationTask(directory, [
      { id: "unit", type: "automated", required: true, environment: "local", profile: "deterministic", command: "echo PRIVATE_CMD" },
    ]);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", resume: true };
    const plan = () => planTaskVerification(options);
    let calls = 0;
    const run = (expectedPlanId: string) => verifyTask({ ...options, expectedPlanId, runCommand: async () => { calls++; return 0; } });
    const initial = await plan();
    assert.match(initial.planId, /^plan:[0-9a-f]{64}$/);
    assert.equal(initial.planId, (await plan()).planId);
    assert.equal(initial.checkout.upstream, "missing");
    assert.equal(initial.checkout.branch, "attached");
    await assert.rejects(verifyTask({ ...options, expectedPlanId: initial.planId, resume: false }), /plan changed/);
    await assert.rejects(verifyTask({ ...options, expectedPlanId: initial.planId, profile: "trusted" }), /plan changed/);
    await assert.rejects(verifyTask({ ...options, expectedPlanId: initial.planId, owner: "agent-b" }), /registered owner/);
    await git("config", "fixture.example", "PRIVATE_CONFIG");
    await assert.rejects(run(initial.planId), /plan changed/);
    const configured = await plan();
    await git("branch", "PRIVATE_TRACKING", "HEAD");
    await git("branch", "--set-upstream-to=PRIVATE_TRACKING");
    await assert.rejects(run(configured.planId), /plan changed/);
    const tracked = await plan();
    assert.equal(tracked.checkout.upstream, "same-head");
    assert.doesNotMatch(JSON.stringify(tracked), /PRIVATE_|\.git|\.tasks/);
    await git("checkout", "--detach", "-q");
    await assert.rejects(run(tracked.planId), /plan changed/);
    const detached = await plan();
    assert.equal(detached.checkout.branch, "detached");
    await mkdir(join(directory, "src/core/tasks"), { recursive: true });
    await writeFile(join(directory, "src/core/tasks/source.ts"), "export {};");
    await assert.rejects(run(detached.planId), /plan changed/);
    assert.equal(calls, 0);
    assert.deepEqual(await readTaskEvidence(directory), []);
    await assert.rejects(readFile(join(directory, ".agentic/verification-runs.jsonl")), { code: "ENOENT" });
    const current = await plan();
    assert.equal((await run(current.planId)).passed, true);
    assert.equal(calls, 1);
    await assert.rejects(run(current.planId), /plan changed/);
    const next = await plan();
    assert.equal(next.summary.reusable, 1);
    assert.equal((await run(next.planId)).passed, true);
    assert.equal(calls, 1);
    await appendVerificationRunRecord(directory, {
      event: "started", taskId: "0007", runId: "prior-unsettled", owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" }, checkout: { repository: "none" },
    });
    const held = await plan();
    assert.deepEqual(held.blockers, ["unsettled-verification"]);
    const journal = join(directory, ".agentic/verification-runs.jsonl");
    const before = await readFile(journal, "utf8");
    await assert.rejects(run(held.planId), /blocked/);
    assert.equal(await readFile(journal, "utf8"), before);
  });
});

test("verification plan leaves the original index intact after a tracked file is restored", async () => {
  await withTempDirectory(async directory => {
    await setupClaimedVerificationTask(directory, [{
      id: "unit", type: "automated", required: true, environment: "local", profile: "deterministic", command: "echo unit",
    }]);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("config", "diff.autoRefreshIndex", "true");
    const file = join(directory, "src/core/tasks/example.txt");
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, "candidate\n");
    await git("add", "--", "src/core/tasks/example.txt", ".tasks/0007-integrity.md");
    await git("commit", "-qm", "candidate");
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", resume: true };
    await verifyTask({ ...options, runCommand: async () => 0 });
    const first = await planTaskVerification(options);
    assert.equal(first.checks[0].action, "reuse");
    await writeFile(file, "discarded edit\n");
    await writeFile(file, "candidate\n");
    await utimes(file, 123456, 123456);
    const index = join(directory, ".git/index");
    const observe = () => Promise.all([
      readFile(index), stat(index, { bigint: true }).then(s => [s.ino, s.ctimeNs]),
      readFile(join(directory, ".agentic/verification-runs.jsonl")), readFile(join(directory, ".agentic/evidence.jsonl")),
    ]);
    const before = await observe();
    assert.deepEqual(await planTaskVerification(options), first);
    assert.deepEqual(await observe(), before);
    await writeFile(file, "real edit\n");
    const changed = await planTaskVerification(options);
    assert.equal(changed.checks[0].action, "run");
    assert.notEqual(changed.planId, first.planId);
    await assert.rejects(verifyTask({ ...options, expectedPlanId: first.planId }), /plan changed/);
    assert.deepEqual(await observe(), before);
  });
});

test("diagnostic worktree paths match ordinary Git scope without refreshing stat-only changes", async () => {
  await withTempDirectory(async directory => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const write = (name: string, data: string) => writeFile(join(directory, name), data);
    await git("init", "-q");
    await git("config", "user.name", "Fixture");
    await git("config", "user.email", "fixture@example.test");
    await git("config", "diff.autoRefreshIndex", "true");
    const special = process.platform === "win32" ? "with space" : "with\ttab\nand newline";
    const files = ["binary", "clean", "restored", "removed", "staged", "mode", "stable-binary", special];
    for (const file of files) await write(file, file.includes("binary") ? "one\0x" : "base");
    await git("add", "--", ...files);
    await git("commit", "-qm", "baseline");
    const headSha = (await git("rev-parse", "HEAD")).stdout.trim();
    const baseline = { repository: "git", headSha } as TaskClaimBaseline;
    await write("restored", "committed");
    await git("add", "--", "restored");
    await git("commit", "-qm", "second");
    await write("restored", "base");
    await write("staged", "uncommitted");
    await write("new", "");
    await git("add", "--", "staged", "new");
    await write("staged", "base");
    await write("binary", "one\0y");
    await write("untracked", "untracked");
    await write(special, "changed");
    await rm(join(directory, "removed"));
    if (process.platform !== "win32") await chmod(join(directory, "mode"), 0o755);
    for (const file of ["clean", "stable-binary"]) await utimes(join(directory, file), 123456, 123456);
    const index = join(directory, ".git/index");
    const before = await readFile(index);
    const [scope, local] = await withDiagnosticSnapshot(directory, ".tasks", async snapshot => [
      await listTaskChangedFilesSinceBaseline(directory, baseline, snapshot),
      await listGitChangedFiles(directory, snapshot),
    ]);
    assert.deepEqual(await readFile(index), before);
    assert.deepEqual(scope, await listTaskChangedFilesSinceBaseline(directory, baseline));
    assert.deepEqual(local, await listGitChangedFiles(directory));
    assert.ok(!scope.includes("restored") && local.includes("restored"));
    for (const paths of [scope, local]) {
      for (const file of ["binary", "removed", "staged", "new", "untracked", special]) assert.ok(paths.includes(file), file);
      if (process.platform !== "win32") assert.ok(paths.includes("mode"));
      assert.ok(!paths.includes("clean") && !paths.includes("stable-binary"));
    }
  });
});

test("diagnostic worktree comparison distinguishes a restored link from a new target", {
  skip: process.platform === "win32",
}, async () => {
  await withTempDirectory(async directory => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q");
    const link = join(directory, "pointer");
    await symlink("first", link);
    await git("add", "--", "pointer");
    await git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "link");
    const read = () => withDiagnosticSnapshot(directory, ".tasks", snapshot => listGitChangedFiles(directory, snapshot));
    const before = await readFile(join(directory, ".git/index"));
    await unlink(link);
    await symlink("other", link);
    assert.deepEqual(await read(), ["pointer"]);
    await unlink(link);
    await symlink("first", link);
    assert.deepEqual(await read(), []);
    assert.deepEqual(await readFile(join(directory, ".git/index")), before);
  });
});

test("diagnostic worktree reads a tracked link stored as a regular file with core.symlinks=false", async () => {
  await withTempDirectory(async directory => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q");
    await git("config", "core.symlinks", "false");
    const file = join(directory, "pointer");
    await writeFile(file, "target");
    await git("add", "--", "pointer");
    const blob = (await git("rev-parse", ":pointer")).stdout.trim();
    await git("update-index", "--cacheinfo", "120000," + blob + ",pointer");
    await git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "link");
    const read = () => withDiagnosticSnapshot(directory, ".tasks", snapshot => listGitChangedFiles(directory, snapshot));
    const before = await readFile(join(directory, ".git/index"));
    await utimes(file, 123456, 123456);
    assert.deepEqual(await read(), []);
    await writeFile(file, "changed");
    assert.deepEqual(await read(), ["pointer"]);
    assert.deepEqual(await readFile(join(directory, ".git/index")), before);
  });
});

test("diagnostic worktree uses Git encoding rules even when edited bytes equal the old blob", async () => {
  await withTempDirectory(async directory => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q");
    const file = join(directory, "message");
    await writeFile(join(directory, ".gitattributes"), "message working-tree-encoding=ISO-8859-1\n");
    await writeFile(file, Buffer.from([0xe9]));
    await git("add", "--", "message", ".gitattributes");
    await git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "encoded");
    const read = () => withDiagnosticSnapshot(directory, ".tasks", snapshot => listGitChangedFiles(directory, snapshot));
    const before = await readFile(join(directory, ".git/index"));
    await writeFile(file, Buffer.from([0xc3, 0xa9]));
    assert.deepEqual(await read(), ["message"]);
    await writeFile(file, Buffer.from([0xe9]));
    await utimes(file, 123456, 123456);
    assert.deepEqual(await read(), []);
    assert.deepEqual(await readFile(join(directory, ".git/index")), before);
  });
});

test("diagnostic worktree compares text=auto with the index and the requested baseline", async () => {
  await withTempDirectory(async directory => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q");
    await git("config", "core.autocrlf", "false");
    await git("config", "user.name", "Fixture");
    await git("config", "user.email", "fixture@example.test");
    const file = join(directory, "legacy");
    const attrs = join(directory, ".gitattributes");
    await writeFile(attrs, "legacy -text\n");
    await writeFile(file, "line\n");
    await git("add", "--", ".gitattributes", "legacy");
    await git("commit", "-qm", "LF baseline");
    const headSha = (await git("rev-parse", "HEAD")).stdout.trim();
    const baseline = { repository: "git", headSha } as TaskClaimBaseline;
    await writeFile(file, "line\r\n");
    await git("add", "--", "legacy");
    await git("commit", "-qm", "CRLF content");
    await writeFile(attrs, "legacy text=auto\n");
    await git("add", "--", ".gitattributes");
    await git("commit", "-qm", "enable auto conversion after the CRLF commit");
    const index = join(directory, ".git/index");
    const before = await readFile(index);
    for (const [text, local, fromBaseline] of [
      ["line\r\n", [], [".gitattributes", "legacy"]],
      ["line\n", ["legacy"], [".gitattributes"]],
      ["changed\r\n", ["legacy"], [".gitattributes", "legacy"]],
    ] as const) {
      await writeFile(file, text);
      await utimes(file, 123456, 123456);
      await withDiagnosticSnapshot(directory, ".tasks", async snapshot => {
        assert.deepEqual(await listGitChangedFiles(directory, snapshot), local);
        assert.deepEqual(await listTaskChangedFilesSinceBaseline(directory, baseline, snapshot), fromBaseline);
      });
      assert.deepEqual(await readFile(index), before);
    }
  });
});

test("diagnostic worktree accepts an empty filter value and preserves binary changes", async () => {
  await withTempDirectory(async directory => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q");
    await writeFile(join(directory, ".gitattributes"), "plain filter=\nbytes -diff\n");
    const files = ["plain", "bytes"];
    for (const name of files) await writeFile(join(directory, name), "same");
    await git("add", "--", ".gitattributes", ...files);
    await git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "filters");
    const before = await readFile(join(directory, ".git/index"));
    const read = () => withDiagnosticSnapshot(directory, ".tasks", snapshot => listGitChangedFiles(directory, snapshot));
    for (const name of files) await utimes(join(directory, name), 123456, 123456);
    assert.deepEqual(await read(), []);
    for (const name of files) await writeFile(join(directory, name), "edit");
    assert.deepEqual(await read(), ["bytes", "plain"]);
    await writeFile(join(directory, "plain"), "same");
    await utimes(join(directory, "plain"), 123456, 123456);
    await git("config", "filter..clean", "node -e \"process.stdin.on('data', d => process.stdout.write(d.toString().toUpperCase()))\"");
    assert.deepEqual(await read(), ["bytes", "plain"]);
    assert.deepEqual(await readFile(join(directory, ".git/index")), before);
  });
});

test("diagnostic worktree distinguishes literal Git filter names from missing filter attributes", async () => {
  await withTempDirectory(async directory => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "-q");
    const files = ["explicit", "literal", "natural", "other", "reset"];
    await writeFile(join(directory, ".gitattributes"),
      "explicit filter=unset\nliteral filter=unspecified\nother filter=unused\nreset !filter\n");
    for (const path of files) await writeFile(join(directory, path), "same");
    await git("add", "--", ".gitattributes", ...files);
    await git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "filter names");
    const before = await readFile(join(directory, ".git/index"));
    const read = () => withDiagnosticSnapshot(directory, ".tasks", snapshot => listGitChangedFiles(directory, snapshot));
    for (const path of files) await utimes(join(directory, path), 123456, 123456);
    assert.deepEqual(await read(), []);
    for (const path of files) await writeFile(join(directory, path), "changed");
    assert.deepEqual(await read(), files);
    for (const path of files) {
      await writeFile(join(directory, path), "same");
      await utimes(join(directory, path), 123456, 123456);
    }
    for (const name of ["unset", "unspecified"]) {
      await git("config", "filter." + name + ".clean", "node -e \"process.stdin.on('data', d => process.stdout.write(d.toString().toUpperCase()))\"");
    }
    // Ordinary unfiltered paths remain clean even with a driver named 'unspecified'.
    assert.deepEqual(await read(), ["explicit", "literal"]);
    assert.deepEqual(await readFile(join(directory, ".git/index")), before);
  });
});

test("diagnostic worktree ignores stat-only changes on unusual Git names without splitting records", {
  skip: process.platform === "win32",
}, async () => {
  await withTempDirectory(async directory => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const files = ["~name", "final space ", "new\nline", "--option"];
    await git("init", "-q");
    for (const file of files) await writeFile(join(directory, file), "same");
    await git("add", "--", ...files);
    await git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "unusual names");
    const read = () => withDiagnosticSnapshot(directory, ".tasks", snapshot => listGitChangedFiles(directory, snapshot));
    const before = await readFile(join(directory, ".git/index"));
    for (const file of files) await utimes(join(directory, file), 123456, 123456);
    assert.deepEqual(await read(), []);
    for (const file of files) await writeFile(join(directory, file), "changed");
    assert.deepEqual(await read(), files.sort());
    assert.deepEqual(await readFile(join(directory, ".git/index")), before);
  });
});

test("verification plan refuses duplicate starts before reporting reuse, execution or settlement", async () => {
  for (const outcome of ["pass", "interrupted", "unsettled"]) {
    await withTempDirectory(async directory => {
      await setupClaimedVerificationTask(directory, [{
        id: "unit", type: "automated", required: true, environment: "local", profile: "deterministic", command: "echo private-text",
      }]);
      const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", resume: true };
      let calls = 0;
      const runCommand = async () => { calls++; return 0; };
      await verifyTask({ ...options, runCommand });
      const clean = await planTaskVerification(options);
      assert.equal(clean.checks[0].action, "reuse");
      const journal = join(directory, ".agentic", "verification-runs.jsonl");
      const evidence = join(directory, ".agentic", "evidence.jsonl");
      const records = (await readFile(journal, "utf8")).trim().split("\n");
      assert.equal(records.length, 2);
      const [start, terminal] = records;
      const runId = "private-previous-attempt";
      const previous = JSON.stringify({ ...JSON.parse(start), runId });
      const interrupted = JSON.stringify({ ...JSON.parse(terminal), runId, outcome, settledByRunId: JSON.parse(start).runId });
      const rows = outcome === "pass" ? [start, start, terminal]
        : outcome === "interrupted" ? [previous, previous, start, interrupted, terminal]
        : [start, terminal, previous, previous];
      const ambiguous = rows.join("\n") + "\n";
      await writeFile(journal, ambiguous);
      const before = await readFile(evidence, "utf8");
      const refusal = /^Error: Ambiguous verification starts\. Check the local run journal\.$/;
      await assert.rejects(planTaskVerification(options), refusal);
      await assert.rejects(planTaskVerification({ ...options, resume: false }), refusal);
      await assert.rejects(verifyTask({ ...options, expectedPlanId: clean.planId, runCommand }), refusal);
      assert.equal(calls, 1);
      assert.equal(await readFile(journal, "utf8"), ambiguous);
      assert.equal(await readFile(evidence, "utf8"), before);
    });
  }
});

test("verification plan shares resume freshness and leaves evidence and interrupted runs alone", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [
      { id: "unit", type: "automated", required: true, environment: "local", profile: "deterministic", command: "echo private-text" },
      { id: "deploy", type: "manual", required: true, environment: "live", profile: "trusted", instruction: "Observe" },
    ]);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    const preview = () => planTaskVerification({ ...options, resume: true });
    const journals = () => Promise.all(["evidence.jsonl", "verification-runs.jsonl"].map(path =>
      readFile(join(directory, ".agentic", path), "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return null;
      })));
    const initial = await journals();
    await assert.rejects(planTaskVerification({ ...options, owner: "agent-b" }), /registered owner/);
    const plan = await preview();
    assert.deepEqual(plan.checks.map(c => c.action), ["run", "external"]);
    assert.doesNotMatch(JSON.stringify(plan), /private-text|Observe/);
    assert.deepEqual(await journals(), initial);

    await verifyTask({ ...options, runCommand: async () => 0 });
    const written = await journals();
    const reused = await preview();
    assert.deepEqual(reused.checks.map(c => c.action), ["reuse", "external"]);
    assert.ok("evidenceId" in reused.checks[0] && reused.checks[0].evidenceId);
    const forced = await planTaskVerification({ ...options, profile: "deterministic" });
    assert.deepEqual(forced.checks.map(c => c.action), ["run", "skip"]);
    assert.deepEqual(await journals(), written);
    await verifyTask({ ...options, runCommand: async () => 1 });
    assert.equal((await preview()).checks[0].action, "run", "new failure supersedes pass");
    await verifyTask({ ...options, runCommand: async () => 0 });
    assert.equal((await preview()).checks[0].action, "reuse");
    await mkdir(join(directory, "src/core/tasks"), { recursive: true });
    await writeFile(join(directory, "src/core/tasks/change.ts"), "export {};");
    assert.equal((await preview()).checks[0].action, "run", "changed candidate invalidates reuse");
    await writeFile(join(directory, "outside.txt"), "out of scope");
    assert.ok((await preview()).blockers.includes("unresolved-file-scope"));
    await rm(join(directory, "outside.txt"));
    await appendVerificationRunRecord(directory, {
      event: "started", taskId: "0007", runId: "vrun-before-plan", owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" }, checkout: { repository: "none" },
    });
    const interrupted = await journals();
    const held = await preview();
    assert.deepEqual(held.blockers, ["unsettled-verification"]);
    assert.equal(held.checks[0].action, "blocked");
    assert.deepEqual(await journals(), interrupted);
  });
});

test("resume reuses current candidate passes and invalidates after candidate changes", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }]);
    let calls = 0;
    const first = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => {
        calls += 1;
        return 0;
      },
    });
    assert.equal(first.passed, true);
    assert.equal(calls, 1);
    const evidenceAfterFirst = (await readTaskEvidence(directory, "0007")).length;

    const resumed = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      resume: true,
      runCommand: async () => {
        calls += 1;
        return 1;
      },
    });
    assert.equal(resumed.passed, true);
    assert.equal(calls, 1, "resume must not execute an already-passing current check");
    assert.equal(resumed.commandsRun.length, 0);
    assert.equal(resumed.checkResults[0]?.reusedFromEvidenceId !== undefined, true);
    assert.equal((await readTaskEvidence(directory, "0007")).length, evidenceAfterFirst);

    await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
    await writeFile(join(directory, "src", "core", "tasks", "changed.ts"), "export const changed = true;\n", "utf8");
    const changed = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      resume: true,
      runCommand: async () => {
        calls += 1;
        return 0;
      },
    });
    assert.equal(changed.passed, true);
    assert.equal(calls, 2, "a changed candidate must not reuse stale evidence");
    assert.equal(changed.checkResults[0]?.reusedFromEvidenceId, undefined);
  });
});

test("resume does not reuse an older pass when a newer current failure exists", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }]);
    assert.equal((await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 0,
    })).passed, true);
    assert.equal((await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 1,
    })).passed, false);

    let calls = 0;
    const resumed = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      resume: true,
      runCommand: async () => {
        calls += 1;
        return 0;
      },
    });
    assert.equal(calls, 1, "a newer current failure must force a rerun");
    assert.equal(resumed.checkResults[0]?.reusedFromEvidenceId, undefined);
    assert.equal(resumed.commandsRun.length, 1);
  });
});

test("resume is not used for a non-owner diagnostic run", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }]);
    assert.equal((await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 0,
    })).passed, true);
    let calls = 0;
    const resumed = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-b",
      resume: true,
      runCommand: async () => {
        calls += 1;
        return 0;
      },
    });
    assert.equal(calls, 1, "non-owner resume must rerun instead of reusing owner evidence");
    assert.equal(resumed.checkResults[0]?.reusedFromEvidenceId, undefined);
    assert.equal((await readTaskEvidence(directory, "0007")).at(-1)?.gateEligible, false);
  });
});

test("ownerless resume does not reuse owner evidence", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }]);
    assert.equal((await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 0,
    })).passed, true);
    let calls = 0;
    const resumed = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      resume: true,
      runCommand: async () => {
        calls += 1;
        return 0;
      },
    });
    assert.equal(calls, 1, "ownerless resume must rerun instead of reusing owner evidence");
    assert.equal(resumed.checkResults[0]?.reusedFromEvidenceId, undefined);
    assert.equal((await readTaskEvidence(directory, "0007")).at(-1)?.gateEligible, false);
  });
});

test("partial profile verification does not shadow an existing current pass", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "unit",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }, {
      id: "integration",
      type: "automated",
      required: true,
      environment: "local",
      profile: "integration",
      command: "pass",
    }]);
    const full = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 0,
    });
    assert.equal(full.passed, true);
    const fullGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(fullGate.passed, true, fullGate.blockers.join("; "));

    const partial = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      profile: "deterministic",
      runCommand: async () => 0,
    });
    assert.equal(partial.passed, false, "a partial run cannot claim unselected required checks passed");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, gate.blockers.join("; "));
    assert.equal(gate.verification.find((check) => check.checkId === "integration")?.result, "pass");
  });
});

test("ownerless task verification is diagnostic-only and cannot satisfy the gate", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }]);
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-b",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    assert.ok(verification.diagnostics.some((diagnostic) => /has no owner; automated verification evidence is diagnostic-only/.test(diagnostic)));
    assert.equal((await readTaskEvidence(directory, "0007")).at(-1)?.gateEligible, false);

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => /missing verification evidence/.test(blocker)));
  });
});

test("a reclaimed task cannot consume another owner's verification evidence", async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }]);
    assert.equal((await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 0,
    })).passed, true);

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-b" });

    const staleOwnerGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(staleOwnerGate.passed, false);
    assert.ok(staleOwnerGate.blockers.some((blocker) => /missing verification evidence/.test(blocker)));

    assert.equal((await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-b",
      runCommand: async () => 0,
    })).passed, true);
    const freshOwnerGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(freshOwnerGate.passed, true, freshOwnerGate.blockers.join("; "));
  });
});

test("output log revalidation refuses a mid-run parent symlink swap", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, ".agentic", "verify"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, ".agentic", "runs.jsonl"), "protected-lifecycle-data\n", "utf8");
    await writeFile(join(directory, "src", "owned.ts"), "export const owned = true;\n", "utf8");
    await writeTaskFile(join(directory, ".tasks", "0007-output-log.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [
        {
          id: "swap",
          type: "automated",
          required: true,
          environment: "local",
          profile: "deterministic",
          command: `rm -rf .agentic/verify && ln -s "$(pwd)/.agentic" .agentic/verify`,
        },
        {
          id: "log",
          type: "automated",
          required: true,
          environment: "local",
          profile: "deterministic",
          command: `node -e "process.stdout.write('should-not-overwrite')"`,
        },
      ],
    });
    await execFileAsync("git", ["init", "--quiet"], { cwd: directory });
    await execFileAsync("git", ["config", "user.email", "codex@example.test"], { cwd: directory });
    await execFileAsync("git", ["config", "user.name", "Codex"], { cwd: directory });
    await execFileAsync("git", ["add", "."], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "initial"], { cwd: directory });

    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        changedFiles: ["src/owned.ts"],
        outputLogPath: ".agentic/verify/runs.jsonl",
      }),
      /symbolic link|outputLogPath|Refusing/i,
    );
    assert.equal(await readFile(join(directory, ".agentic", "runs.jsonl"), "utf8"), "protected-lifecycle-data\n");
  });
});

test("task directory input rejects absolute and traversal paths before lookup", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-integrity.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: join(directory, ".tasks"),
        taskId: "0007",
        changedFiles: [],
      }),
      /Invalid taskDirectory .*absolute path/,
    );
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: "../tasks",
        taskId: "0007",
        changedFiles: [],
      }),
      /Invalid taskDirectory .*dot segments/,
    );
  });
});

test("verification keeps the ten-minute timeout and lint does not execute task commands", async () => {
  const source = await readFile(join(process.cwd(), "src/core/tasks/index.ts"), "utf8");
  assert.match(source, /const DEFAULT_TASK_COMMAND_TIMEOUT_MS = 10 \* 60 \* 1000;/);

  await withTempDirectory(async (directory) => {
    const sentinel = join(directory, "verification-command-ran");
    await writeTaskFile(join(directory, ".tasks", "0007-static-lint.md"), {
      ...TASK,
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: [`touch ${sentinel}`],
    });
    await runTaskApkOperation(directory, "lint");
    await assert.rejects(readFile(sentinel), { code: "ENOENT" });
  });
});

test("verifyTask selects profiles and keeps manual/live requirements unresolved", async () => {
  await withTempDirectory(async (directory) => {
    const task: ProjectTask = {
      ...TASK,
      verification: [
        {
          id: "unit",
          type: "automated",
          required: true,
          environment: "ci",
          profile: "deterministic",
          command: "unit",
        },
        {
          id: "integration",
          type: "automated",
          required: true,
          environment: "local",
          profile: "integration",
          command: "integration",
        },
        {
          id: "production-smoke",
          type: "manual",
          required: true,
          environment: "live",
          profile: "trusted",
          instruction: "Check production smoke path.",
        },
        {
          id: "report",
          type: "automated",
          required: false,
          environment: "local",
          profile: "report",
          command: "report",
          evidence: "report URL",
        },
      ],
      verificationCommands: ["unit", "integration", "report"],
    };
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), task);
    const executed: string[] = [];
    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      runCommand: async (command) => {
        executed.push(command);
        return command === "report" ? 9 : 0;
      },
    });

    assert.deepEqual(executed, ["unit", "integration", "report"]);
    assert.deepEqual(result.checkResults.map((check) => [check.id, check.status]), [
      ["unit", "pass"],
      ["integration", "pass"],
      ["production-smoke", "unavailable"],
      ["report", "fail"],
    ]);
    assert.equal(result.passed, false);
    assert.equal((await readTaskEvidence(directory, "0007")).length, 4);
  });
});

test("recordManualVerification records a candidate-bound manual pass the gate accepts", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      verification: [
        {
          id: "unit",
          type: "automated",
          required: true,
          environment: "local",
          profile: "deterministic",
          command: "pass",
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
      ],
      verificationCommands: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    const before = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(before.passed, false);
    assert.ok(before.blockers.some((blocker) => blocker.includes("live-smoke")));

    const recorded = await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "live-smoke",
      result: "pass",
      evidence: "https://ci.example.test/runs/42 status=success sha=abc",
    });
    assert.equal(recorded.gateEligible, true);
    assert.equal(recorded.type, "live");
    assert.equal(recorded.checkId, "live-smoke");
    assert.match(renderRecordManualVerificationResult(recorded), /Result: pass/);

    const after = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(after.passed, true, after.blockers.join("; "));
    assert.equal(after.subject.candidateId, recorded.subject.candidateId);
  });
});

test("recorded live evidence satisfies a required manual/live check and its live category", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      tags: ["deployment"],
      dependsOn: [],
      verification: [
        {
          id: "release-report",
          type: "automated",
          required: true,
          environment: "ci",
          profile: "report",
          command: "pass",
          artifact: "reports/release.json",
          evidence: "release report",
        },
        {
          id: "clean-checkout-ci",
          type: "manual",
          required: true,
          environment: "live",
          profile: "trusted",
          instruction: "Record the hosted run.",
          evidence: "CI run URL/status/SHA",
        },
      ],
      verificationCommands: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    const before = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(before.passed, false);
    assert.ok(before.blockers.some((blocker) => blocker.includes("clean-checkout-ci")));
    assert.ok(before.blockers.some((blocker) => blocker.includes("live evidence")));
    assert.equal(before.blockers.some((blocker) => blocker.includes("manual evidence")), false);

    const recorded = await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "clean-checkout-ci",
      result: "pass",
      evidence: "https://ci.example.test/runs/9 status=success sha=def",
    });
    assert.equal(recorded.type, "live");
    assert.equal(recorded.gateEligible, true);

    const pendingCi = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(pendingCi.passed, false);
    assert.ok(pendingCi.blockers.some((blocker) => blocker.includes("release-report")));
    await recordManualVerification({
      rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a",
      checkId: "release-report", result: "pass",
      evidence: "https://ci.example.test/runs/release-report status=success sha=def",
    });

    const after = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(after.passed, true, after.blockers.join("; "));
  });
});

test("recordManualVerification rejects automated checks, missing evidence, foreign owners, and unregistered owners", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      verification: [
        {
          id: "unit",
          type: "automated",
          required: true,
          environment: "local",
          profile: "deterministic",
          command: "pass",
        },
        {
          id: "live-smoke",
          type: "manual",
          required: true,
          environment: "live",
          profile: "trusted",
          instruction: "Check the hosted run.",
        },
      ],
      verificationCommands: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    await assert.rejects(
      recordManualVerification({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-a",
        checkId: "unit",
        result: "pass",
        evidence: "reference",
      }),
      /automated/,
    );
    await assert.rejects(
      recordManualVerification({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-a",
        checkId: "live-smoke",
        result: "pass",
        evidence: "   ",
      }),
      /evidence reference/,
    );
    await assert.rejects(
      recordManualVerification({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-a",
        checkId: "live-smoke",
        result: "pass",
        evidence: "x".repeat(241),
      }),
      /short locator\/reference.*--summary.*Notes/,
    );
    await assert.rejects(
      recordManualVerification({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-a",
        checkId: "live-smoke",
        result: "pass",
        evidence: "reference\nstatus",
      }),
      /single-line short locator\/reference.*--summary.*Notes/,
    );
    await assert.rejects(
      recordManualVerification({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-a",
        checkId: "live-smoke",
        result: "pass",
        evidence: "reference",
        summary: "x".repeat(1001),
      }),
      /--summary must be at most 1000 characters.*Notes/,
    );
    await assert.rejects(
      recordManualVerification({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-a",
        checkId: "live-smoke",
        result: "pass",
        evidence: "reference",
        summary: "first line\nsecond line",
      }),
      /--summary must be single-line.*Notes/,
    );
    await assert.rejects(
      recordManualVerification({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "ghost",
        checkId: "live-smoke",
        result: "pass",
        evidence: "reference",
      }),
      /Agent is not registered/,
    );
    await registerAgent(directory, { id: "codex-b", developer: "bob", platform: "codex", model: "gpt-5" });
    await assert.rejects(
      recordManualVerification({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-b",
        checkId: "live-smoke",
        result: "pass",
        evidence: "reference",
      }),
      /only the task owner/,
    );
  });
});

async function setupHostedCiRepo(
  directory: string,
  verification: ProjectTask["verification"] = [
    { id: "hosted-ci", type: "automated", required: true, environment: "ci", profile: "deterministic", command: "pass" },
  ],
): Promise<void> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
  await writeTaskFile(join(directory, ".tasks", "0007-hosted-task.md"), {
    ...TASK,
    state: "todo",
    owner: "none",
    risk: "low",
    dependsOn: [],
    tags: [],
    allowedFiles: ["src/core/tasks/**"],
    forbiddenFiles: [],
    verificationCommands: [],
    verification,
  });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });
}

test("completion gate rejects stale packaged output and accepts the rebuilt candidate", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src", "cli"), { recursive: true });
    await mkdir(join(directory, "dist", "cli"), { recursive: true });
    await mkdir(join(directory, "src", "core", "templates", "minimal-docs"), { recursive: true });
    await mkdir(join(directory, "dist", "core", "templates", "minimal-docs"), { recursive: true });
    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist"],
      packageManager: "pnpm@10.28.1",
      scripts: { build: "node build.mjs" },
    }), "utf8");
    await writeFile(join(directory, "build.mjs"), [
      "import { copyFile, mkdir } from 'node:fs/promises';",
      "await mkdir('dist/cli', { recursive: true });",
      "await copyFile('src/cli/index.ts', 'dist/cli/index.js');",
      "await mkdir('dist/core/templates/minimal-docs', { recursive: true });",
      "await copyFile('src/core/templates/minimal-docs/product-requirements.md.hbs', 'dist/core/templates/minimal-docs/product-requirements.md.hbs');",
      "",
    ].join("\n"), "utf8");
    await writeFile(join(directory, "src", "cli", "index.ts"), "export const value = 'source-v1';\n", "utf8");
    await writeFile(join(directory, "dist", "cli", "index.js"), "export const value = 'source-v1';\n", "utf8");
    await writeFile(join(directory, "src", "core", "templates", "minimal-docs", "product-requirements.md.hbs"), "starter-v1\n", "utf8");
    await writeFile(join(directory, "dist", "core", "templates", "minimal-docs", "product-requirements.md.hbs"), "starter-v1\n", "utf8");
    await writeTaskFile(join(directory, ".tasks", "0007-packaged-source.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      tags: [],
      allowedFiles: ["src/cli/index.ts", "dist/**"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [{
        id: PACKAGED_DIST_CHECK_ID,
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: PACKAGED_DIST_CHECK_COMMAND,
      }],
    });
    await writeTaskFile(join(directory, ".tasks", "0008-packaged-template-asset.md"), {
      ...TASK,
      id: "0008",
      title: "Package template asset",
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      tags: [],
      allowedFiles: ["src/core/templates/minimal-docs/product-requirements.md.hbs", "dist/**"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [{
        id: PACKAGED_DIST_CHECK_ID,
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: PACKAGED_DIST_CHECK_COMMAND,
      }],
    });
    await writeTaskFile(join(directory, ".tasks", "0009-build-script-removal.md"), {
      ...TASK,
      id: "0009",
      title: "Remove build script while changing package source",
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      tags: [],
      allowedFiles: ["package.json", "src/cli/index.ts", "dist/**"],
      forbiddenFiles: [],
      verificationCommands: [],
      verification: [{
        id: PACKAGED_DIST_CHECK_ID,
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: PACKAGED_DIST_CHECK_COMMAND,
      }],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await registerAgent(directory, { id: "codex-b", developer: "bob", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    await writeFile(join(directory, "src", "cli", "index.ts"), "export const value = 'source-v2';\n", "utf8");
    const stale = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
    });
    assert.equal(stale.checkResults[0]?.id, PACKAGED_DIST_CHECK_ID);
    assert.equal(stale.checkResults[0]?.status, "fail");
    assert.equal(await readFile(join(directory, "dist", "cli", "index.js"), "utf8"), "export const value = 'source-v2';\n");
    const uncommittedSourceOutput = await execFileAsync("git", ["status", "--porcelain", "--untracked-files=all", "--", "dist"], { cwd: directory });
    assert.match(uncommittedSourceOutput.stdout, /dist\/cli\/index\.js/);
    const staleGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(staleGate.passed, false);
    assert.ok(
      staleGate.blockers.some((blocker) => blocker.includes(PACKAGED_DIST_CHECK_ID)),
      staleGate.blockers.join("; "),
    );

    await git("add", "src/cli/index.ts", "dist/cli/index.js");
    await git("commit", "--quiet", "-m", "commit rebuilt TypeScript output");
    const rebuilt = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
    });
    assert.equal(rebuilt.passed, true);
    const rebuiltGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(rebuiltGate.passed, true, rebuiltGate.blockers.join("; "));

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "codex-b" });
    await writeFile(join(directory, "src", "core", "templates", "minimal-docs", "product-requirements.md.hbs"), "starter-v2\n", "utf8");
    const staleAsset = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "codex-b",
    });
    assert.equal(staleAsset.checkResults[0]?.status, "fail");
    assert.equal(await readFile(join(directory, "dist", "core", "templates", "minimal-docs", "product-requirements.md.hbs"), "utf8"), "starter-v2\n");
    const uncommittedAssetOutput = await execFileAsync("git", ["status", "--porcelain", "--untracked-files=all", "--", "dist"], { cwd: directory });
    assert.match(uncommittedAssetOutput.stdout, /product-requirements\.md\.hbs/);
    const staleAssetGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008" });
    assert.equal(staleAssetGate.passed, false);

    await git("add", "src/core/templates/minimal-docs/product-requirements.md.hbs", "dist/core/templates/minimal-docs/product-requirements.md.hbs");
    await git("commit", "--quiet", "-m", "commit rebuilt template output");
    const currentAsset = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "codex-b",
    });
    assert.equal(currentAsset.passed, true);
    const currentAssetGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008" });
    assert.equal(currentAssetGate.passed, true, currentAssetGate.blockers.join("; "));

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "codex-b" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0009", owner: "codex-a" });
    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["*"],
      main: "dist/cli/index.js",
      packageManager: "pnpm@10.28.1",
    }), "utf8");
    await writeFile(join(directory, "src", "cli", "index.ts"), "export const value = 'source-v3';\n", "utf8");
    assert.equal(await repositoryShipsCommittedDist(directory), true);
    const missingBuildScript = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0009",
      owner: "codex-a",
    });
    assert.equal(missingBuildScript.passed, false);
    assert.equal(missingBuildScript.checkResults[0]?.status, "fail");
    const missingBuildGate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0009",
    });
    assert.equal(missingBuildGate.passed, false);
    assert.ok(missingBuildGate.blockers.some((blocker) => blocker.includes("no usable scripts.build")));
  });
});

test("build-current rejects no-op builds and ignored dist output", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, "src"), { recursive: true });
    await mkdir(join(directory, "dist"), { recursive: true });
    await writeFile(join(directory, "package.json"), JSON.stringify({
      files: ["dist"],
      packageManager: "pnpm@10.28.1",
      scripts: { build: "node build.mjs" },
    }), "utf8");
    await writeFile(join(directory, ".gitignore"), "dist/ignored-output.txt\n", "utf8");
    await writeFile(join(directory, "src", "index.ts"), "export const value = 1;\n", "utf8");
    await writeFile(join(directory, "dist", "index.js"), "export const value = 1;\n", "utf8");
    await writeFile(join(directory, "build.mjs"), "// Deliberately successful no-op build.\n", "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial stale-output fixture");

    await assert.rejects(() => execFileAsync("sh", ["-c", packagedDistCheckCommand("pnpm build")], { cwd: directory }));
    await assert.rejects(execFileAsync("sh", ["-c", `git() { return 73; }; ${packagedDistCheckCommand("true")}`], { cwd: directory }),
      (error: NodeJS.ErrnoException) => String(error.code) === "73", "empty stdout must not mask a failed Git invocation");
    const noOpStatus = await execFileAsync("git", ["status", "--porcelain", "--untracked-files=all", "--ignored=matching", "--", "dist"], { cwd: directory });
    assert.match(noOpStatus.stdout, /D dist\/index\.js/);

    await writeFile(join(directory, "build.mjs"), [
      "import { copyFile, mkdir, writeFile } from 'node:fs/promises';",
      "await mkdir('dist', { recursive: true });",
      "await copyFile('src/index.ts', 'dist/index.js');",
      "await writeFile('dist/ignored-output.txt', 'ignored\\n');",
      "",
    ].join("\n"), "utf8");
    await assert.rejects(() => execFileAsync("sh", ["-c", packagedDistCheckCommand("pnpm build")], { cwd: directory }));
    const ignoredStatus = await execFileAsync("git", ["status", "--porcelain", "--untracked-files=all", "--ignored=matching", "--", "dist"], { cwd: directory });
    assert.match(ignoredStatus.stdout, /!! dist\/ignored-output\.txt/);
  });
});

async function setupBenchmarkRepo(
  directory: string,
  verification: NonNullable<ProjectTask["verification"]> = [{
    id: "benchmark-run",
    type: "automated",
    required: true,
    environment: "local",
    profile: "report",
    command: "benchmark",
    evidenceType: "benchmark",
  }],
  type = "benchmark",
  tags = ["benchmark"],
  risk: ProjectTask["risk"] = "low",
): Promise<void> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src", "benchmark"), { recursive: true });
  await writeFile(join(directory, "src", "benchmark", "fixture.ts"), "export const fixture = 1;\n", "utf8");
  await writeTaskFile(join(directory, ".tasks", "0007-benchmark-task.md"), {
    ...TASK,
    type,
    state: "todo",
    owner: "none",
    mode: "product",
    lane: "benchmark",
    risk,
    dependsOn: [],
    tags,
    allowedFiles: ["src/benchmark/**"],
    forbiddenFiles: [],
    verificationCommands: [],
    verification,
  });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });
}

async function setupManualArtifactRepo(directory: string, tags: string[] = []): Promise<void> {
  await setupBenchmarkRepo(directory, [
    { id: "unit", type: "automated", required: true, environment: "local", profile: "deterministic", command: "unit" },
    {
      id: "manual-artifact",
      type: "manual",
      required: true,
      environment: "local",
      profile: "trusted",
      instruction: "Inspect the generated manual verification artifact.",
      artifact: "reports/manual-result.json",
      evidenceRef: "Observer report reference",
      summary: "Confirm the generated artifact matches the candidate and explain any discrepancy.",
    },
  ], "bugfix", tags, "high");
}

test("external manual artifact recording preserves separate candidate-bound references", async () => {
  await withTempDirectory(async (directory) => {
    await setupManualArtifactRepo(directory);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    assert.equal(verification.checkResults.find((check) => check.id === "manual-artifact")?.status, "unavailable");
    assert.match(renderTaskVerifyResult(verification), /unavailable manual-artifact \(required\) artifact=reports\/manual-result\.json/);
    const localRecords = await readTaskEvidence(directory, "0007");
    assert.equal(localRecords.find((record) => record.checkId === "manual-artifact")?.artifact, "reports/manual-result.json");
    assert.equal(localRecords.find((record) => record.checkId === "manual-artifact")?.evidence, "Observer report reference");
    assert.equal(localRecords.find((record) => record.checkId === "manual-artifact")?.summary, "Confirm the generated artifact matches the candidate and explain any discrepancy.");

    await assert.rejects(() => recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "manual-artifact",
      result: "pass",
      evidence: "",
    }), /non-empty externally-observed evidence reference/);

    const recorded = await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "manual-artifact",
      result: "pass",
      evidence: "https://observer.example/runs/manual-7",
    });
    assert.equal(recorded.type, "manual");
    assert.equal(recorded.record.artifact, "reports/manual-result.json");
    assert.equal(recorded.record.evidence, "https://observer.example/runs/manual-7");
    assert.equal(recorded.record.summary, "Confirm the generated artifact matches the candidate and explain any discrepancy.");
    assert.match(renderRecordManualVerificationResult(recorded), /Artifact reference: reports\/manual-result\.json/);
    assert.match(renderRecordManualVerificationResult(recorded), /Evidence reference: https:\/\/observer\.example\/runs\/manual-7/);
    await registerAgent(directory, { id: "codex-reviewer", developer: "bob", platform: "codex", model: "gpt-5" });
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
    });

    const records = await readTaskEvidence(directory, "0007");
    const evidenceOutput = renderTaskEvidence(records, "0007");
    assert.match(evidenceOutput, /Artifact reference: reports\/manual-result\.json/);
    assert.match(evidenceOutput, /Evidence reference: https:\/\/observer\.example\/runs\/manual-7/);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, gate.blockers.join("; "));
    assert.deepEqual(gate.policy.declaredEvidenceCategories, ["artifact", "evidence", "manual"]);
    assert.match(renderTaskPolicy(gate.policy), /manual-artifact declares artifact reference reports\/manual-result\.json/);
    assert.match(renderTaskCompletionGate(gate), /artifact=reports\/manual-result\.json/);
  });
});

test("manual artifact fail and unavailable local placeholders do not satisfy check or category", async () => {
  await withTempDirectory(async (directory) => {
    await setupManualArtifactRepo(directory);
    await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    const unavailableGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(unavailableGate.passed, false);
    assert.equal(unavailableGate.verification.find((check) => check.checkId === "manual-artifact")?.result, "unavailable");
    assert.ok(unavailableGate.blockers.includes("Missing current artifact evidence."));

    const recorded = await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "manual-artifact",
      result: "fail",
      evidence: "https://observer.example/runs/manual-fail",
    });
    assert.equal(recorded.record.artifact, "reports/manual-result.json");
    const failedGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(failedGate.passed, false);
    assert.equal(failedGate.verification.find((check) => check.checkId === "manual-artifact")?.result, "fail");
    assert.ok(failedGate.blockers.includes("Missing current artifact evidence."));
  });
});

test("manual artifact references remain stale or candidate-mismatched history", async () => {
  await withTempDirectory(async (directory) => {
    await setupManualArtifactRepo(directory);
    await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "manual-artifact",
      result: "pass",
      evidence: "https://observer.example/runs/manual-old",
    });
    await writeFile(join(directory, "src", "benchmark", "fixture.ts"), "export const fixture = 2;\n", "utf8");
    const staleGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(staleGate.passed, false);
    assert.ok(staleGate.blockers.includes("Evidence category artifact belongs to another candidate revision."));

    const current = await captureTaskCompletionCandidate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "different-manual-artifact-candidate",
      agent: "codex-a",
      gateEligible: true,
      type: "manual",
      result: "pass",
      subject: { ...current.subject, candidateId: "candidate:different" },
      checkId: "manual-artifact",
      profile: "trusted",
      artifact: "reports/manual-result.json",
      evidence: "https://observer.example/runs/manual-different-candidate",
    });
    const differentCandidateGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(differentCandidateGate.passed, false);
    assert.ok(differentCandidateGate.blockers.includes("Evidence category artifact belongs to another candidate revision."));
  });
});

test("a different artifact reference cannot satisfy the declared check or artifact category", async () => {
  await withTempDirectory(async (directory) => {
    await setupManualArtifactRepo(directory);
    const candidate = await captureTaskCompletionCandidate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "wrong-artifact-reference",
      agent: "codex-a",
      gateEligible: true,
      type: "manual",
      result: "pass",
      subject: candidate.subject,
      checkId: "manual-artifact",
      profile: "trusted",
      artifact: "reports/other-result.json",
      evidence: "https://observer.example/runs/wrong-artifact",
    });
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.equal(gate.verification.find((check) => check.checkId === "manual-artifact")?.result, "missing");
    assert.ok(gate.blockers.includes("Missing current artifact evidence."));
  });
});

test("artifact metadata and incidental text cannot satisfy unrelated evidence categories", async () => {
  await withTempDirectory(async (directory) => {
    await setupManualArtifactRepo(directory, ["benchmark", "provider", "deployment"]);
    const candidate = await captureTaskCompletionCandidate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "artifact-only-reference",
      agent: "codex-a",
      gateEligible: true,
      type: "automated-test",
      result: "pass",
      subject: candidate.subject,
      checkId: "unrelated-check",
      profile: "deterministic",
      artifact: "reports/manual-result.json",
      summary: "benchmark report live manual evidence",
    });
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    for (const category of ["benchmark", "report", "live", "manual", "evidence"]) {
      assert.ok(gate.blockers.includes(`Missing current ${category} evidence.`), category);
    }
  });
});

test("malformed, multiline, and overlong artifact/evidence references are rejected", () => {
  const exactBoundaryTask = parseTaskMarkdown(renderTaskMarkdown({
    ...TASK,
    verification: [{
      id: "boundary-check",
      type: "manual",
      required: true,
      environment: "live",
      profile: "trusted",
      instruction: "Inspect the release.",
      evidenceRef: "x".repeat(240),
      summary: "x".repeat(1000),
    }],
    verificationCommands: [],
  }));
  assert.equal(exactBoundaryTask.verification?.[0]?.evidenceRef?.length, 240);
  assert.equal(exactBoundaryTask.verification?.[0]?.summary?.length, 1000);

  for (const field of ["artifact", "evidence", "evidenceRef"] as const) {
    for (const reference of ["", "x".repeat(241), "reports/manual\nresult.json"]) {
      assert.throws(() => parseTaskMarkdown(renderTaskMarkdown({
        ...TASK,
        verification: [{
          id: "manual-artifact",
          type: "manual",
          required: true,
          environment: "local",
          profile: "trusted",
          instruction: "Inspect the artifact.",
          [field]: reference,
        }],
        verificationCommands: [],
      })), TaskFormatError, `${field} reference ${JSON.stringify(reference)}`);
    }
  }
  assert.throws(() => parseTaskMarkdown(renderTaskMarkdown({
    ...TASK,
    verification: [{
      id: "long-summary",
      type: "manual",
      required: true,
      environment: "live",
      profile: "trusted",
      instruction: "Inspect the release.",
      evidenceRef: "release-url",
      summary: "x".repeat(1001),
    }],
    verificationCommands: [],
  })), /summary must be at most 1000 characters/);
  assert.throws(() => parseTaskMarkdown(renderTaskMarkdown({
    ...TASK,
    verification: [{
      id: "multiline-summary",
      type: "manual",
      required: true,
      environment: "live",
      profile: "trusted",
      instruction: "Inspect the release.",
      evidenceRef: "release-url",
      summary: "first line\nsecond line",
    }],
    verificationCommands: [],
  })), /summary must be single-line/);
});

test("explicit benchmark execution writes typed current evidence and satisfies the gate", async () => {
  await withTempDirectory(async (directory) => {
    await setupBenchmarkRepo(directory);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    const evidence = await readTaskEvidence(directory, "0007");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });

    assert.equal(verification.passed, true);
    assert.equal(verification.checkResults[0].evidenceType, "benchmark");
    assert.match(renderTaskVerifyResult(verification), /evidence=benchmark/);
    assert.equal(evidence[0].type, "benchmark");
    assert.equal(evidence[0].result, "pass");
    assert.equal(evidence[0].gateEligible, true);
    assert.equal(gate.passed, true, gate.blockers.join("; "));
    assert.equal(gate.verification[0].evidenceType, "benchmark");
    assert.match(renderTaskCompletionGate(gate), /evidenceType=benchmark/);
    assert.deepEqual(gate.policy.declaredEvidenceCategories, ["benchmark"]);
  });
});

test("external benchmark recording uses the declared check and current candidate", async () => {
  await withTempDirectory(async (directory) => {
    await setupBenchmarkRepo(directory);
    const recorded = await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "benchmark-run",
      result: "pass",
      evidence: "https://benchmark.example/runs/42 status=success",
    });
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });

    assert.equal(recorded.type, "benchmark");
    assert.equal(recorded.gateEligible, true);
    assert.equal(recorded.subject.candidateId, gate.subject.candidateId);
    assert.equal(recorded.subject.repository, "git");
    assert.ok(recorded.subject.headSha);
    assert.notEqual(recorded.subject.baselineId, "unknown");
    assert.ok(recorded.subject.worktreeId);
    assert.match(renderRecordManualVerificationResult(recorded), /Type: benchmark/);
    assert.equal(gate.passed, true, gate.blockers.join("; "));
  });
});

test("benchmark fail, unavailable, pending, and not-run results never satisfy the gate", async () => {
  for (const result of ["fail", "unavailable", "pending", "not-run"] as const) {
    await withTempDirectory(async (directory) => {
      await setupBenchmarkRepo(directory);
      const candidate = await captureTaskCompletionCandidate({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
      });
      await appendTaskEvidence(directory, {
        taskId: "0007",
        runId: `benchmark-${result}`,
        agent: "codex-a",
        gateEligible: true,
        type: "benchmark",
        result,
        subject: candidate.subject,
        checkId: "benchmark-run",
        profile: "report",
        evidence: "https://benchmark.example/runs/result",
      });
      const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });

      assert.equal(gate.passed, false, result);
      assert.equal(gate.verification[0].result, result, result);
      assert.ok(gate.blockers.some((blocker) => blocker.includes("benchmark")), result);
    });
  }
});

test("benchmark evidence is stale after the candidate changes and cannot pass", async () => {
  await withTempDirectory(async (directory) => {
    await setupBenchmarkRepo(directory);
    await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "benchmark-run",
      result: "pass",
      evidence: "https://benchmark.example/runs/old status=success",
    });
    await writeFile(join(directory, "src", "benchmark", "fixture.ts"), "export const fixture = 2;\n", "utf8");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });

    assert.equal(gate.passed, false);
    assert.equal(gate.verification[0].result, "missing");
    assert.ok(gate.blockers.some((blocker) => blocker.includes("another candidate revision")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("another candidate revision") && blocker.includes("benchmark")));
  });
});

test("benchmark evidence type rejects report/manual/live/artifact and text masquerading", async () => {
  await withTempDirectory(async (directory) => {
    await setupBenchmarkRepo(directory);
    const candidate = await captureTaskCompletionCandidate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    for (const [index, type] of (["automated-test", "ci", "report", "manual", "live", "dogfood"] as const).entries()) {
      await appendTaskEvidence(directory, {
        taskId: "0007",
        runId: `masquerade-${type}`,
        agent: "codex-a",
        gateEligible: true,
        type,
        result: "pass",
        subject: candidate.subject,
        checkId: "benchmark-run",
        profile: "report",
        ...(index === 1 ? { artifact: "reports/benchmark.json" } : {}),
        summary: "benchmark passed",
        evidence: "benchmark output",
        ...(type === "dogfood" ? {
          scenario: "compare fixture",
          tool: "benchmark-runner",
          taskGoal: "measure planner latency",
          startedAt: "2026-09-25T00:00:00.000Z",
          endedAt: "2026-09-25T00:00:01.000Z",
        } : {}),
      });
    }
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });

    assert.equal(gate.passed, false);
    assert.equal(gate.verification[0].result, "missing");
    assert.ok(gate.blockers.some((blocker) => blocker.includes("missing verification evidence for check benchmark-run")));
    assert.ok(gate.blockers.some((blocker) => blocker === "Missing current benchmark evidence."));
  });
});

test("benchmark candidate mutation during execution converts the result to a non-pass", async () => {
  await withTempDirectory(async (directory) => {
    await setupBenchmarkRepo(directory);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => {
        await writeFile(join(directory, "src", "benchmark", "fixture.ts"), "export const fixture = 3;\n", "utf8");
        return 0;
      },
    });
    const evidence = await readTaskEvidence(directory, "0007");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });

    assert.equal(verification.passed, false);
    assert.equal(verification.checkResults[0].status, "fail");
    assert.match(verification.checkResults[0].reason ?? "", /mixed-revision/);
    assert.equal(evidence[0].type, "benchmark");
    assert.equal(evidence[0].result, "fail");
    assert.equal(evidence[0].gateEligible, false);
    assert.equal(gate.passed, false);
  });
});

test("ordinary benchmark-like command text remains automated-test evidence", async () => {
  await withTempDirectory(async (directory) => {
    await setupBenchmarkRepo(directory, [{
      id: "unit",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pnpm benchmark",
    }], "bugfix", []);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    const evidence = await readTaskEvidence(directory, "0007");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });

    assert.equal(verification.passed, true);
    assert.equal(verification.checkResults[0].evidenceType, undefined);
    assert.equal(evidence[0].type, "automated-test");
    assert.equal(gate.passed, true, gate.blockers.join("; "));
  });
});

for (const profile of ["deterministic", "integration", "trusted", "report"] as const) {
  for (const type of ["automated", "manual"] as const) {
    test(`CI classification cannot be bypassed by ${type}/${profile}`, async () => {
      await withTempDirectory(async (directory) => {
        await setupHostedCiRepo(directory, [{
          id: "hosted-ci", type, profile, required: true, environment: "ci",
          ...(type === "automated" ? { command: "pass" } : { instruction: "Observe hosted CI." }),
          artifact: "reports/hosted.json",
          evidence: "hosted run URL/status/SHA",
        }, { id: "local-unit", type: "automated", required: true, environment: "local", profile: "deterministic", command: "local-pass" }]);
        const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" };
        const local = await verifyTask({ ...options, runCommand: async () => 0 });
        assert.equal(local.checkResults[0].status, type === "automated" ? "pass" : "unavailable");
        const localRecords = (await readTaskEvidence(directory, "0007")).filter((record) => record.checkId === "hosted-ci");
        assert.ok(localRecords.every((record) => record.gateEligible === false), "local CI observations are diagnostic only");
        let gate = await evaluateTaskCompletionGate(options);
        assert.equal(gate.passed, false);
        assert.ok(gate.policy.declaredEvidenceCategories.includes("ci"));
        if (profile === "report") assert.ok(gate.policy.declaredEvidenceCategories.includes("report"));

        const recorded = await recordManualVerification({
          ...options, checkId: "hosted-ci", result: "pass",
          evidence: "https://ci.example.test/runs/matrix status=success sha=candidate",
        });
        assert.equal(recorded.type, "ci");
        assert.equal(recorded.record.profile, profile);
        assert.equal(recorded.record.artifact, "reports/hosted.json");
        gate = await evaluateTaskCompletionGate(options);
        assert.equal(gate.passed, true, gate.blockers.join("; "));

        // A later failed local command or unavailable manual check cannot shadow hosted proof.
        await verifyTask({ ...options, runCommand: async (command) => command === "local-pass" ? 0 : 1 });
        gate = await evaluateTaskCompletionGate(options);
        assert.equal(gate.passed, true, gate.blockers.join("; "));
        assert.equal(gate.verification[0].evidenceId, recorded.record.id);
        await recordManualVerification({
          ...options, checkId: "hosted-ci", result: "fail",
          evidence: "https://ci.example.test/runs/matrix status=failure sha=candidate",
        });
        assert.equal((await evaluateTaskCompletionGate(options)).passed, false);
      });
    });
  }
}

test("CI per-check matching rejects historical lower types and unrelated hosted passes", async () => {
  await withTempDirectory(async (directory) => {
    await setupHostedCiRepo(directory, [{
      id: "hosted-ci", type: "automated", required: true, environment: "ci", profile: "report", command: "pass",
    }]);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" };
    const diagnostic = await verifyTask({ ...options, runCommand: async () => 0 });
    for (const type of ["report", "manual", "automated-test"] as const) {
      await appendTaskEvidence(directory, {
        taskId: "0007", agent: "codex-a", gateEligible: true, runId: "historical-local-" + type,
        type, result: "pass", subject: diagnostic.subject, checkId: "hosted-ci", profile: "report",
      });
    }
    await appendTaskEvidence(directory, {
      taskId: "0007", agent: "codex-a", gateEligible: true, runId: "unrelated-hosted",
      type: "ci", result: "pass", subject: diagnostic.subject, checkId: "another-ci", profile: "report",
    });
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.passed, false, "a category pass cannot substitute for this check's hosted result");
    assert.equal(gate.verification[0].result, "missing");
  });
});

test("hosted report evidence coherently satisfies report and artifact categories", async () => {
  await withTempDirectory(async (directory) => {
    await setupHostedCiRepo(directory, [{
      id: "hosted-ci", type: "manual", required: true, environment: "ci", profile: "report",
      instruction: "Observe hosted CI.", artifact: "reports/release.json",
    }]);
    const taskPath = join(directory, ".tasks", "0007-hosted-task.md");
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, tags: ["security"] });
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" };
    const recorded = await recordManualVerification({
      ...options, checkId: "hosted-ci", result: "pass",
      evidence: "https://ci.example.test/runs/report status=success sha=candidate",
    });
    const gate = await evaluateTaskCompletionGate(options);
    assert.deepEqual(gate.policy.declaredEvidenceCategories, ["artifact", "ci", "report"]);
    assert.equal(gate.verification[0].result, "pass");
    assert.ok(gate.evidenceIds.includes(recorded.record.id));
    assert.ok(!gate.blockers.some((blocker) => /Missing current (report|ci|artifact) evidence/.test(blocker)));
  });
});

test("required environment ci checks declare the ci evidence category", () => {
  const policy = resolveTaskPolicy({
    ...TASK,
    risk: "high",
    tags: [],
    verification: [
      { id: "hosted-ci", type: "automated", required: true, environment: "ci", profile: "deterministic", command: "pass" },
    ],
  });
  assert.ok(policy.declaredEvidenceCategories.includes("ci"));
});

test("local verify of an environment ci check records diagnostic-only evidence", async () => {
  await withTempDirectory(async (directory) => {
    await setupHostedCiRepo(directory);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    assert.equal(verification.checkResults.find((check) => check.id === "hosted-ci")?.status, "pass");

    const records = (await readTaskEvidence(directory, "0007")).filter((record) => record.checkId === "hosted-ci");
    assert.ok(records.length > 0);
    assert.ok(records.every((record) => record.type !== "ci"));
    assert.ok(records.every((record) => record.gateEligible !== true));

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("hosted-ci")));
  });
});

test("explicit candidate-bound hosted ci evidence satisfies the gate requirement", async () => {
  await withTempDirectory(async (directory) => {
    await setupHostedCiRepo(directory);
    await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });

    const recorded = await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "hosted-ci",
      result: "pass",
      evidence: "https://ci.example.test/runs/1 status=success sha=abc",
    });
    assert.equal(recorded.type, "ci");
    assert.equal(recorded.gateEligible, true);

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, gate.blockers.join("; "));
  });
});

test("a later local verify does not shadow a current hosted ci pass", async () => {
  await withTempDirectory(async (directory) => {
    await setupHostedCiRepo(directory);
    await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "hosted-ci",
      result: "pass",
      evidence: "https://ci.example.test/runs/2 status=success sha=abc",
    });
    await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, gate.blockers.join("; "));
    assert.equal(gate.verification.find((check) => check.checkId === "hosted-ci")?.result, "pass");
  });
});

test("a candidate change makes a prior hosted ci pass stale and blocks the gate", async () => {
  await withTempDirectory(async (directory) => {
    await setupHostedCiRepo(directory);
    await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "hosted-ci",
      result: "pass",
      evidence: "https://ci.example.test/runs/3 status=success sha=old",
    });
    await writeFile(join(directory, "src", "core", "tasks", "change.ts"), "change\n", "utf8");

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => /hosted-ci/.test(blocker) && /another candidate revision|stale/.test(blocker)));
  });
});

test("a hosted ci failure blocks the gate", async () => {
  await withTempDirectory(async (directory) => {
    await setupHostedCiRepo(directory);
    await recordManualVerification({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkId: "hosted-ci",
      result: "fail",
      evidence: "https://ci.example.test/runs/4 status=failure sha=abc",
    });

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("hosted-ci") && blocker.includes("fail")));
  });
});

test("verifyTask profile selection leaves required unselected checks not-run", async () => {
  await withTempDirectory(async (directory) => {
    const task: ProjectTask = {
      ...TASK,
      verification: [
        {
          id: "unit",
          type: "automated",
          required: true,
          environment: "ci",
          profile: "deterministic",
          command: "unit",
        },
        {
          id: "integration",
          type: "automated",
          required: true,
          environment: "local",
          profile: "integration",
          command: "integration",
        },
      ],
      verificationCommands: ["unit", "integration"],
    };
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), task);
    const executed: string[] = [];
    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      profile: "deterministic",
      changedFiles: ["src/core/tasks/index.ts"],
      runCommand: async (command) => {
        executed.push(command);
        return 0;
      },
    });

    assert.deepEqual(executed, ["unit"]);
    assert.deepEqual(result.checkResults.map((check) => check.status), ["pass", "not-run"]);
    assert.equal(result.passed, false);
  });
});

test("verifyTask rejects a pass when candidate changes during execution", async () => {
  await withTempDirectory(async (directory) => {
    const task: ProjectTask = {
      ...TASK,
      verification: [{
        id: "mutating-check",
        type: "automated",
        required: true,
        environment: "local",
        profile: "deterministic",
        command: "mutate",
      }],
      verificationCommands: ["mutate"],
    };
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), task);
    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/core/tasks/index.ts"],
      runCommand: async () => {
        await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
        await writeFile(join(directory, "src", "core", "tasks", "index.ts"), "changed\n", "utf8");
        return 0;
      },
    });

    assert.equal(result.passed, false);
    assert.equal(result.checkResults[0].status, "fail");
    assert.match(result.checkResults[0].reason ?? "", /mixed-revision/);
    assert.equal((await readTaskEvidence(directory, "0007"))[0].result, "fail");
  });
});

test("verifyTask recaptures new files and reports mixed revision scope", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      verification: [{ id: "mutating-check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "mutate" }],
      verificationCommands: ["mutate"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });
    await writeFile(join(directory, "src", "a.ts"), "export const a = true;\n", "utf8");

    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => {
        await writeFile(join(directory, "src", "new.ts"), "export const newFile = true;\n", "utf8");
        return 0;
      },
    });
    assert.equal(result.passed, false);
    assert.deepEqual(result.changedFiles, ["src/a.ts", "src/new.ts"]);
    assert.equal(result.checkResults[0].status, "fail");
    assert.match(result.checkResults[0].reason ?? "", /mixed-revision/);
    assert.equal((await readTaskEvidence(directory, "0007"))[0].result, "fail");
  });
});

test("verifyTask surfaces forbidden files created during a check", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: ["secret.txt"],
      verification: [{ id: "mutating-check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "mutate" }],
      verificationCommands: ["mutate"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });
    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => {
        await writeFile(join(directory, "secret.txt"), "not allowed\n", "utf8");
        await writeFile(join(directory, "outside.txt"), "out of scope\n", "utf8");
        return 0;
      },
    });
    assert.equal(result.passed, false);
    assert.deepEqual(result.forbiddenTouchedFiles, ["secret.txt"]);
    assert.deepEqual(result.outOfScopeFiles, ["outside.txt", "secret.txt"]);
  });
});

test("verifyTask recaptures deletion during a check", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      verification: [{ id: "mutating-check", type: "automated", required: true, environment: "local", profile: "deterministic", command: "mutate" }],
      verificationCommands: ["mutate"],
    });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "delete.ts"), "export const oldValue = true;\n", "utf8");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });
    await writeFile(join(directory, "src", "delete.ts"), "export const oldValue = false;\n", "utf8");
    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => {
        await rm(join(directory, "src", "delete.ts"));
        return 0;
      },
    });
    assert.equal(result.passed, false);
    assert.equal(result.checkResults[0].status, "fail");
    assert.match(result.checkResults[0].reason ?? "", /mixed-revision/);
  });
});

test("verifyTask records run log event when owner is supplied", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-add-task-system.md"), TASK);
    await registerAgent(directory, {
      id: "codex-a",
      developer: "alice",
      platform: "codex",
      model: "gpt-5.5",
    });

    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      checkFilesOnly: true,
      changedFiles: ["src/core/tasks/index.ts"],
    });
    const events = await readRunLog(directory);

    assert.equal(result.nextStep, "pnpm exec apk review 0007 --owner codex-a");
    assert.ok(events.some((event) => (
      event.event === "verify" &&
      event.task === "0007" &&
      event.agent === "codex-a" &&
      event.outcome === "ok"
    )));
  });
});

test("anonymous verification remains diagnostic and cannot satisfy the completion gate", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    const anonymous = await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", runCommand: async () => 0 });
    assert.equal(anonymous.passed, true);
    assert.equal((await readTaskEvidence(directory, "0007"))[0].gateEligible, false);
    const fakeCandidate = await captureTaskCompletionCandidate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    await appendTaskEvidence(directory, {
      id: "fake-trusted-flag",
      taskId: "0007",
      runId: "fake-trusted-flag-run",
      agent: "fake-agent",
      gateEligible: true,
      type: "automated-test",
      result: "pass",
      subject: fakeCandidate.subject,
      checkId: "check-1",
      profile: "deterministic",
    });
    const blocked = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(blocked.passed, false);
    assert.ok(blocked.blockers.some((blocker) => blocker.includes("missing verification evidence")));

    const trusted = await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a", runCommand: async () => 0 });
    assert.equal(trusted.passed, true);
    const ready = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(ready.passed, true);
  });
});

test("completion gate does not require optional-only evidence categories", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      tags: ["ci"],
      verification: [
        {
          id: "unit",
          type: "automated",
          required: true,
          environment: "local",
          profile: "deterministic",
          command: "pass",
        },
        {
          id: "live-smoke",
          type: "manual",
          required: false,
          environment: "live",
          profile: "trusted",
          instruction: "Check the live system when available.",
          evidence: "live URL/status",
        },
      ],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    assert.equal(verification.checkResults.find((result) => result.id === "live-smoke")?.status, "unavailable");

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true);
    assert.equal(gate.blockers.some((blocker) => /live|manual|live-smoke/.test(blocker)), false);
  });
});

test("completion gate keeps tag evidence requirements over optional checks", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      tags: ["deployment"],
      verification: [
        {
          id: "unit",
          type: "automated",
          required: true,
          environment: "local",
          profile: "deterministic",
          command: "pass",
        },
        {
          id: "live-smoke",
          type: "manual",
          required: false,
          environment: "live",
          profile: "trusted",
          instruction: "Check the deployment when available.",
          evidence: "deployment URL/status",
        },
      ],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    assert.equal(verification.checkResults.find((result) => result.id === "live-smoke")?.status, "unavailable");

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.includes("Evidence category live is required but not declared."));
    assert.ok(gate.blockers.includes("Missing current live evidence."));
  });
});

test("completion gate does not block on optional workflow review for non-release tags", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "high",
      dependsOn: [],
      tags: ["ci", "quality", "clean-checkout"],
      verification: [
        {
          id: "coverage",
          type: "automated",
          required: true,
          environment: "local",
          profile: "deterministic",
          command: "pass",
          artifact: "coverage/coverage-summary.json",
        },
        {
          id: "release-check",
          type: "automated",
          required: true,
          environment: "ci",
          profile: "report",
          command: "pass",
          evidence: "clean-checkout command output",
        },
        {
          id: "workflow-review",
          type: "manual",
          required: false,
          environment: "live",
          profile: "trusted",
          instruction: "Record the hosted workflow when available.",
          evidence: "workflow URL/status/SHA",
        },
      ],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    assert.equal(verification.checkResults.find((result) => result.id === "workflow-review")?.status, "unavailable");

    await recordManualVerification({
      rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a",
      checkId: "release-check", result: "pass",
      evidence: "https://ci.example.test/runs/release-check status=success sha=candidate",
    });

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.equal(gate.blockers.some((blocker) => /live|manual|workflow-review/.test(blocker)), false);
    assert.deepEqual(gate.blockers, ["Missing independent review evidence."]);
  });
});

test("baseline Git failures block gate-eligible verification while empty diffs remain valid", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    const baselinePath = join(directory, ".agentic", "task-baselines.jsonl");
    const baseline = await readTaskBaseline(directory, "0007");
    assert.ok(baseline);
    await writeFile(baselinePath, `${JSON.stringify({ ...baseline, headSha: "not-a-real-commit" })}\n`, "utf8");
    const failed = await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a", runCommand: async () => 0 });
    assert.equal(failed.passed, false);
    assert.ok(failed.diagnostics.some((diagnostic) => diagnostic.includes("Git comparison failed")));
    assert.notEqual((await readTaskEvidence(directory, "0007"))[0].result, "pass");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Git comparison")));
  });
});

test("completion gate reports dependencies, scope, evidence, and review blockers", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      risk: "medium",
      tags: [...TASK.tags, "large"],
      dependsOn: ["9999"],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: ["pnpm test"],
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["README.md"],
    });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Dependency 9999 is missing")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Scope violation: README.md")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("missing verification evidence")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Missing independent review")));
    assert.match(renderTaskCompletionGate(gate), /Gate: blocked/);
  });
});

test("ordinary medium task completes without a separate review record", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-medium-task.md"), {
      ...TASK,
      risk: "medium",
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await writeFile(join(directory, "src", "core", "tasks", "changed.ts"), "export const version = 1;\n", "utf8");
    await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner", runCommand: async () => 0 });

    const policy = resolveTaskPolicy(await loadTaskFile(join(directory, ".tasks", "0007-medium-task.md")).then((loaded) => loaded.task));
    assert.equal(policy.requirements.assurance, "self-check");
    assert.equal(policy.requirements.independentReview, false);

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, gate.blockers.join("; "));
    assert.equal(gate.review.freshness, "missing");
    assert.equal(gate.review.reason, "independent review is not required");

    const done = await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    assert.equal(done.state, "done");
  });
});

test("non-Git verification stays unknown without explicit inputs and supports explicit inputs", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-non-git.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      risk: "low",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });

    const ambiguous = await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a", runCommand: async () => 0 });
    assert.equal(ambiguous.passed, false);
    assert.equal((await readTaskEvidence(directory, "0007"))[0].gateEligible, false);
    const blocked = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(blocked.comparisonKnown, false);
    assert.equal(blocked.passed, false);

    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "explicit.ts"), "export const explicit = true;\n", "utf8");
    const explicit = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      changedFiles: ["src/explicit.ts"],
      runCommand: async () => 0,
    });
    assert.equal(explicit.passed, true);
    assert.equal((await readTaskEvidence(directory, "0007"))[1].gateEligible, true);
    const ready = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      changedFiles: ["src/explicit.ts"],
    });
    assert.equal(ready.passed, true);
  });
});

test("evidence append lock is bookkeeping during candidate inspection", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-lock-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      dependsOn: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-a", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-a" });
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, TASK_EVIDENCE_LOCK_PATH), "pid\n", "utf8");

    const candidate = await captureTaskCompletionCandidate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(candidate.changedFiles.includes(TASK_EVIDENCE_LOCK_PATH), false);
    assert.equal(candidate.scope.attribution?.bookkeepingFiles.includes(TASK_EVIDENCE_LOCK_PATH), true);
  });
});

test("completion gate accepts current evidence, rejects stale candidates, and records provenance", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-task.md"), {
      ...TASK,
      risk: "medium",
      state: "todo",
      owner: "none",
      tags: [...TASK.tags, "large"],
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, {
      id: "codex-owner",
      developer: "alice",
      platform: "codex",
      model: "gpt-5",
    });
    await registerAgent(directory, {
      id: "codex-reviewer",
      developer: "bob",
      platform: "codex",
      model: "gpt-5",
    });
    await claimTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
    });

    const changedFile = join(directory, "src", "core", "tasks", "changed.ts");
    await writeFile(changedFile, "export const version = 1;\n", "utf8");
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);

    const beforeReview = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(beforeReview.passed, false);
    assert.ok(beforeReview.blockers.some((blocker) => blocker.includes("Missing independent review")));

    const review = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verification.runId,
    });
    const ready = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(ready.passed, true);
    const verificationEvidence = (await readTaskEvidence(directory, "0007"))
      .find((record) => record.runId === verification.runId && record.checkId === "check-1");
    assert.ok(verificationEvidence);
    assert.ok(ready.evidenceIds.includes(verificationEvidence!.id));
    assert.ok(ready.evidenceIds.includes(review.evidence.id));

    await writeFile(changedFile, "export const version = 2;\n", "utf8");
    const stale = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(stale.passed, false);
    assert.ok(stale.blockers.some((blocker) => blocker.includes("verification evidence belongs to another candidate revision")));
    assert.ok(stale.blockers.some((blocker) => blocker.includes("review evidence belongs to another candidate revision")));

    await assert.rejects(
      () => doneTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-owner",
      }),
      /Gate: blocked/,
    );
    assert.equal((await loadTaskFile(join(directory, ".tasks", "0007-gated-task.md"))).task.state, "doing");

    const freshVerification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    const freshReview = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: freshVerification.runId,
    });
    const done = await doneTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
    });
    assert.equal(done.state, "done");
    assert.ok(freshReview.evidence.id !== review.evidence.id);
    const completion = (await readTaskEvidence(directory, "0007")).find((record) => record.type === "completion");
    assert.ok(completion);
    assert.equal(completion?.result, "pass");
    const freshVerificationEvidence = (await readTaskEvidence(directory, "0007"))
      .find((record) => record.runId === freshVerification.runId && record.checkId === "check-1");
    assert.ok(freshVerificationEvidence);
    assert.ok(completion?.evidenceSet?.includes(freshVerificationEvidence!.id));
    assert.ok(completion?.evidenceSet?.includes(freshReview.evidence.id));
  });
});

async function setupDoneTaskRepository(directory: string): Promise<void> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src"), { recursive: true });
  await writeTaskFile(join(directory, ".tasks", "0007-gated-done-task.md"), {
    ...TASK,
    state: "todo",
    owner: "none",
    tags: [...TASK.tags, "large"],
    dependsOn: [],
    allowedFiles: ["src/**"],
    forbiddenFiles: [],
    verificationCommands: ["pass"],
  });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
  await registerAgent(directory, { id: "codex-reviewer", developer: "bob", platform: "generic-harness", model: "vendor-neutral" });
}

// Everything doneTask needs (claim -> committed implementation -> verification
// -> passing review), stopped immediately before the doneTask call itself.
async function prepareCommittedDoneTask(directory: string): Promise<string> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
  await git("add", ".tasks/0007-gated-done-task.md");
  await git("commit", "--quiet", "-m", "claim 0007");
  await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
  await git("add", "src/impl.ts");
  await git("commit", "--quiet", "-m", "implement 0007");
  const implementSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
  const verification = await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    owner: "codex-owner",
    runCommand: async () => 0,
  });
  await recordTaskReview({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    reviewer: "codex-reviewer",
    outcome: "pass",
    implementationRunId: verification.runId,
  });
  return implementSha;
}

async function completeCommittedDoneTask(directory: string): Promise<string> {
  const implementSha = await prepareCommittedDoneTask(directory);
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
  return implementSha;
}

test("done task gate re-proves historical completion after later task commits", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    const implementSha = await completeCommittedDoneTask(directory);
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await writeTaskFile(join(directory, ".tasks", "0008-later-task.md"), {
      ...TASK,
      id: "0008",
      title: "Later Task",
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await git("add", ".tasks/0008-later-task.md");
    await git("commit", "--quiet", "-m", "add later task");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "codex-owner" });
    await writeFile(join(directory, "src", "later.ts"), "export const later = true;\n", "utf8");
    await git("add", "src/later.ts");
    await git("commit", "--quiet", "-m", "later task change");

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.deepEqual(gate.changedFiles, ["src/impl.ts"]);
    assert.equal(gate.subject.headSha, implementSha);
  });
});

test("done task gate fails closed for legacy completions without a record", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-legacy-done-task.md"), {
      ...TASK,
      state: "done",
      owner: "codex-owner",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.equal(gate.comparisonKnown, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("no completion record")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("legacy or unknown completion")));
    assert.equal((await buildTaskProvenance(directory, ".tasks", gate.taskId)).completionFormat, "legacy/unknown");
  });
});

test("preserved lifecycle receipts re-prove a done task after its workspace journals are removed", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    const implementSha = await completeCommittedDoneTask(directory);

    // Simulate a lifecycle store that belongs to a linked workspace: move the
    // authoritative evidence and baseline journals out of the primary checkout
    // and publish an immutable receipt bound to that disposable workspace.
    const workspace = join(directory, "preserved-workspace");
    await mkdir(join(workspace, ".agentic"), { recursive: true });
    for (const name of ["evidence.jsonl", "task-baselines.jsonl"]) {
      await rename(join(directory, ".agentic", name), join(workspace, ".agentic", name));
    }
    const source = {
      repositoryId: `repository:${createHash("sha256").update(directory).digest("hex")}`,
      workspaceId: "ws-preserved-fixture",
      worktreeId: `worktree:${"b".repeat(64)}`,
      taskId: "0007",
      branch: "preserved-fixture",
      registrationHead: implementSha,
    };
    const snapshot = await captureLifecycleSource(workspace, source);
    const published = await publishLifecycleSnapshot(join(directory, ".git"), serializePreservedLifecycle(snapshot));
    assert.equal(published.reused, false);
    await rm(workspace, { recursive: true, force: true });

    const discovery = await listLifecycleSources(directory);
    assert.equal(discovery.complete, true, discovery.diagnostics.join("; "));
    assert.ok(discovery.sources.some((entry) => entry.preserved !== undefined), "preserved receipt must be admitted as a source");

    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.equal(gate.subject.headSha, implementSha);

    // Repeated publication is idempotent and must not create a second receipt.
    const again = await publishLifecycleSnapshot(join(directory, ".git"), serializePreservedLifecycle(snapshot));
    assert.equal(again.reused, true);
    assert.equal((await readdir(join(directory, ".git", PRESERVED_LIFECYCLE_DIRECTORY)))
      .filter((name) => name.endsWith(".json")).length, 1);
  });
});

test("a preserved receipt that conflicts with a live record fails closed instead of winning by age", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const sourceEvidence = (await readFile(join(directory, ".agentic", "evidence.jsonl"), "utf8"))
      .split("\n").filter((line) => line.trim() !== "")[0]!;
    const tampered = { ...JSON.parse(sourceEvidence), summary: "tampered preserved copy" };
    const workspace = join(directory, "conflicting-workspace");
    await mkdir(join(workspace, ".agentic"), { recursive: true });
    await writeFile(join(workspace, ".agentic", "evidence.jsonl"), `${JSON.stringify(tampered)}\n`, "utf8");
    const source = {
      repositoryId: `repository:${createHash("sha256").update(directory).digest("hex")}`,
      workspaceId: "ws-conflicting-fixture",
      worktreeId: `worktree:${"f".repeat(64)}`,
      taskId: "0007",
      branch: "conflicting-fixture",
      registrationHead: "0123456789abcdef0123456789abcdef01234567",
    };
    await publishLifecycleSnapshot(
      join(directory, ".git"),
      serializePreservedLifecycle(await captureLifecycleSource(workspace, source)),
    );
    await rm(workspace, { recursive: true, force: true });

    await assert.rejects(
      () => readTaskEvidenceWithSources(directory, "0007"),
      /conflict/i,
    );
    await assert.rejects(
      () => evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" }),
      /conflict/i,
    );
  });
});

test("a malformed preserved receipt fails historical completion closed instead of being ignored", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const archiveDirectory = join(directory, ".git", PRESERVED_LIFECYCLE_DIRECTORY);
    await mkdir(archiveDirectory, { recursive: true, mode: 0o700 });
    await writeFile(join(archiveDirectory, `${"c".repeat(64)}.json`), "{\"protocol\":\"apk-lifecycle-preservation-v1\"}\n", { mode: 0o600 });

    const discovery = await listLifecycleSources(directory);
    assert.equal(discovery.complete, false);
    assert.ok(discovery.diagnostics.some((line) => /preserved lifecycle receipt/i.test(line)));
  });
});

test("end-to-end completed workspace survives preservation and removal with a provable historical gate", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const git = async (cwd: string, ...args: string[]) => execFileAsync("git", args, { cwd });
    await git(directory, "init", "--quiet");
    await git(directory, "config", "user.email", "apk@example.test");
    await git(directory, "config", "user.name", "APK");
    await writeFile(join(directory, ".gitignore"), ".agentic/\n");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "seed.ts"), "export const seed = true;\n");
    await writeTaskFile(join(directory, ".tasks", "0007-e2e.md"), {
      ...TASK,
      id: "0007",
      title: "End-to-end preserved evidence",
      risk: "medium",
      dependsOn: [],
      allowedFiles: ["src/**", ".tasks/0007-*", "docs/progress.md"],
      verificationCommands: ["pass"],
    });
    await git(directory, "add", "-A");
    await git(directory, "commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "owner-a", developer: "alice", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "reviewer-a", developer: "bob", platform: "generic", model: "fixture" });

    const prepared = await prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "e2e" });
    const workspace = prepared.checkoutPath;
    await writeFile(join(workspace, "src", "impl.ts"), "export const impl = true;\n", "utf8");
    await git(workspace, "add", "-A");
    await git(workspace, "commit", "--quiet", "-m", "implement 0007");
    const verification = await verifyTask({
      rootDirectory: workspace, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a",
      runCommand: async () => 0,
    });
    await recordTaskReview({
      rootDirectory: workspace, taskDirectory: ".tasks", taskId: "0007",
      reviewer: "reviewer-a", outcome: "pass", implementationRunId: verification.runId,
    });
    await doneTask({ rootDirectory: workspace, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    await git(workspace, "add", "-A");
    await git(workspace, "commit", "--quiet", "-m", "done 0007");
    await git(directory, "merge", "--ff-only", prepared.record.branch);

    const removed = await removeWorkspace({ rootDirectory: directory, id: prepared.record.id, apply: true });
    assert.equal(removed.removed, true);
    const receipts = (await readdir(join(directory, ".git", PRESERVED_LIFECYCLE_DIRECTORY)))
      .filter((name) => name.endsWith(".json"));
    assert.equal(receipts.length, 1);

    const discovery = await listLifecycleSources(directory);
    assert.equal(discovery.complete, true, discovery.diagnostics.join("; "));
    assert.ok(discovery.sources.some((source) => source.preserved !== undefined));
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

test("workspace cleanup publishes preserved lifecycle before removing the worktree", async () => {
  await withTempDirectory(async (directory) => {
    const { created } = await setupCanonicalCleanupFixture(directory);
    // Real APK workspaces ignore their runtime journals; this fixture predates
    // the generated ignore rules, so exclude them locally instead of making
    // the worktree dirty for cleanup.
    await appendFile(join(directory, ".git", "info", "exclude"), ".agentic/\n", "utf8");
    await registerAgent(created.record.worktreePath, { id: "workspace-agent", developer: "alice", platform: "generic", model: "fixture" });
    const removed = await removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(removed.removed, true);
    const receipts = (await readdir(join(directory, ".git", PRESERVED_LIFECYCLE_DIRECTORY)))
      .filter((name) => name.endsWith(".json"));
    assert.equal(receipts.length, 1);
    const discovery = await listLifecycleSources(directory);
    assert.equal(discovery.complete, true, discovery.diagnostics.join("; "));
    assert.ok(discovery.sources.some((entry) => entry.preserved !== undefined));
  });
});

test("workspace preservation previews, publishes exact bytes, and is idempotent", async () => {
  await withTempDirectory(async (directory) => {
    const { created } = await setupCanonicalCleanupFixture(directory);
    await registerAgent(created.record.worktreePath, { id: "workspace-agent", developer: "alice", platform: "generic", model: "fixture" });
    const archiveDirectory = join(directory, ".git", PRESERVED_LIFECYCLE_DIRECTORY);

    const preview = await preserveWorkspaceLifecycle({ rootDirectory: directory, id: created.record.id });
    assert.equal(preview.applied, false);
    assert.ok(preview.files.length > 0);
    await assert.rejects(readdir(archiveDirectory), /ENOENT/);

    const applied = await preserveWorkspaceLifecycle({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(applied.applied, true);
    assert.equal(applied.cleanupAuthorized, false);
    assert.ok(applied.path);
    assert.equal(applied.path!.endsWith(`${applied.digest}.json`), true);
    const receipt = await stat(applied.path!);
    assert.equal(receipt.mode & 0o777, 0o600);
    const directoryStat = await stat(archiveDirectory);
    assert.equal(directoryStat.mode & 0o777, 0o700);

    const replay = await preserveWorkspaceLifecycle({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(replay.reused, true);
    assert.equal((await readdir(archiveDirectory)).filter((name) => name.endsWith(".json")).length, 1);
  });
});

test("workspace preservation refuses unsettled verification and hardlinked receipts", async () => {
  await withTempDirectory(async (directory) => {
    const { created } = await setupCanonicalCleanupFixture(directory);
    const workspace = created.record.worktreePath;
    await appendVerificationRunRecord(workspace, {
      event: "started",
      taskId: "0007",
      runId: "verify-preserve-unsettled",
      owner: "owner-a",
      process: { pid: process.pid, processStart: new Date().toISOString() },
    });
    await assert.rejects(
      () => preserveWorkspaceLifecycle({ rootDirectory: directory, id: created.record.id, apply: true }),
      /unsettled verification run/,
    );
    const records = await readVerificationRunRecords(workspace, "0007");
    await appendVerificationRunRecord(workspace, {
      event: "terminal",
      taskId: "0007",
      runId: "verify-preserve-unsettled",
      owner: "owner-a",
      process: records[0]!.process,
      outcome: "fail",
      endTime: new Date().toISOString(),
      reason: "fixture settled",
    });
    const applied = await preserveWorkspaceLifecycle({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(applied.applied, true);
    const alias = `${applied.path}.alias`;
    await fsPromises.link(applied.path!, alias);
    const discovery = await listLifecycleSources(directory);
    assert.equal(discovery.complete, false);
    assert.ok(discovery.diagnostics.some((line) => /single-link|identity|receipt/i.test(line)));
  });
});

test("a legacy done dependency does not block a dependent task's own gate", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0001-legacy-done.md"), {
      ...TASK, id: "0001", title: "Legacy done", state: "done", owner: "codex-owner",
      dependsOn: [], allowedFiles: ["src/**"], verificationCommands: ["pass"],
    });
    await writeTaskFile(join(directory, ".tasks", "0002-dependent.md"), {
      ...TASK, id: "0002", title: "Dependent", state: "todo", owner: "none",
      dependsOn: ["0001"], allowedFiles: ["src/**"], verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0002", owner: "codex-owner" });
    await writeFile(join(directory, "src", "dependent.ts"), "export const dependent = true;\n", "utf8");
    await git("add", "src/dependent.ts");
    await git("commit", "--quiet", "-m", "implement 0002");
    const verification = await verifyTask({
      rootDirectory: directory, taskDirectory: ".tasks", taskId: "0002", owner: "codex-owner",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0002" });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    const legacy = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0001" });
    assert.equal(legacy.passed, false);
    assert.ok(legacy.blockers.some((blocker) => blocker.includes("no completion record")));
  });
});

test("done task gate fails closed for duplicated completion records", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const journalPath = join(directory, TASK_EVIDENCE_PATH);
    const lines = (await readFile(journalPath, "utf8")).split("\n").filter((line) => line.trim().length > 0);
    const completionLine = lines.find((line) => (JSON.parse(line) as { type?: string }).type === "completion");
    assert.ok(completionLine);
    await appendFile(journalPath, `${completionLine}\n`, "utf8");

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("2 gate-eligible completion records")));
  });
});

test("done task gate re-proves historical completion for symlink candidates", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await setupDoneTaskRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await git("add", ".tasks/0007-gated-done-task.md");
    await git("commit", "--quiet", "-m", "claim 0007");
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
    await git("add", "src/impl.ts");
    await git("commit", "--quiet", "-m", "implement 0007");
    await symlink("impl.ts", join(directory, "src", "link.ts"));
    await git("add", "src/link.ts");
    await git("commit", "--quiet", "-m", "add symlink candidate");
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verification.runId,
    });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.deepEqual(gate.changedFiles, ["src/impl.ts", "src/link.ts"]);
  });
});

test("done task gate re-proves historical completion for nested repository candidates", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await setupDoneTaskRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await git("add", ".tasks/0007-gated-done-task.md");
    await git("commit", "--quiet", "-m", "claim 0007");
    const nestedDirectory = join(directory, "src", "nested");
    await mkdir(nestedDirectory, { recursive: true });
    const nestedGit = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: nestedDirectory });
    };
    await nestedGit("init", "--quiet");
    await nestedGit("config", "user.email", "nested@example.test");
    await nestedGit("config", "user.name", "Nested");
    await writeFile(join(nestedDirectory, "content.txt"), "nested baseline\n", "utf8");
    await nestedGit("add", "content.txt");
    await nestedGit("commit", "--quiet", "-m", "nested baseline");
    const nestedSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: nestedDirectory })).stdout.trim();
    await git("update-index", "--add", "--cacheinfo", `160000,${nestedSha},src/nested`);
    await git("commit", "--quiet", "-m", "add nested repository candidate");
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verification.runId,
    });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.deepEqual(gate.changedFiles, ["src/nested"]);
  });
});

test("done task gate historical replay fails closed when worktree line endings diverge from committed blobs", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await setupDoneTaskRepository(directory);
    // Characterization of the documented resolution: replay hashes canonical
    // committed blobs while live capture hashes worktree bytes, so configured
    // line-ending conversion fails closed instead of re-proving falsely.
    await git("config", "core.autocrlf", "true");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await git("add", ".tasks/0007-gated-done-task.md");
    await git("commit", "--quiet", "-m", "claim 0007");
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\r\n", "utf8");
    await git("add", "src/impl.ts");
    await git("commit", "--quiet", "-m", "implement 0007");
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verification.runId,
    });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false, renderTaskCompletionGate(gate));
    assert.equal(gate.comparisonKnown, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Baseline-aware Git comparison could not be established")));
  });
});

async function prepareAttributionDoneTask(directory: string): Promise<{ hotfixSha: string; decision: TaskHumanDecisionResult }> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await setupDoneTaskRepository(directory);
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
  await git("add", ".tasks/0007-gated-done-task.md");
  await git("commit", "--quiet", "-m", "claim 0007");
  await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
  await git("add", "src/impl.ts");
  await git("commit", "--quiet", "-m", "implement 0007");
  await writeFile(join(directory, "urgent-hotfix.md"), "urgent out-of-scope hotfix\n", "utf8");
  await git("add", "urgent-hotfix.md");
  await git("commit", "--quiet", "-m", "urgent out-of-scope hotfix");
  const hotfixSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
  const decision = await recordTaskHumanDecision({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    recorder: "codex-reviewer",
    actor: "repository-operator",
    decision: "accept-attribution",
    acceptedCommits: [hotfixSha],
    reason: "Operator accepts the out-of-scope hotfix as an intervening commit.",
  });
  const verification = await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    owner: "codex-owner",
    runCommand: async () => 0,
  });
  await recordTaskReview({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    reviewer: "codex-reviewer",
    outcome: "pass",
    implementationRunId: verification.runId,
  });
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
  return { hotfixSha, decision };
}

test("done task gate historical re-proof ignores attribution decisions appended after completion", async () => {
  await withTempDirectory(async (directory) => {
    const { hotfixSha, decision } = await prepareAttributionDoneTask(directory);
    const records = await readTaskEvidence(directory, "0007");
    const completion = records.find((record) => record.type === "completion");
    assert.ok(completion);
    const appended = await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "post-completion-attribution",
      agent: "codex-reviewer",
      gateEligible: true,
      type: "human-decision",
      result: "pass",
      subject: completion.subject,
      decision: "accept-attribution",
      actor: "post-completion-operator",
      trustModel: "operator-asserted",
      resolvedBlocker: "scope-attribution",
      acceptedCommits: [hotfixSha],
      summary: "Attribution approval appended after completion; historical re-proof must ignore it.",
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.ok(gate.evidenceIds.includes(decision.evidence.id));
    assert.ok(!gate.evidenceIds.includes(appended.id));
  });
});

test("done task gate historical re-proof validates attribution against the pinned completion head", async () => {
  await withTempDirectory(async (directory) => {
    await prepareAttributionDoneTask(directory);
    await writeFile(join(directory, "urgent-hotfix.md"), "post-completion split edit\n", "utf8");
    await execFileAsync("git", ["add", "urgent-hotfix.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "post-completion split edit of approved path"], { cwd: directory });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

async function tamperCompletionRecord(directory: string, mutate: (record: Record<string, unknown>) => void): Promise<void> {
  const journalPath = join(directory, TASK_EVIDENCE_PATH);
  const lines = (await readFile(journalPath, "utf8")).split("\n").filter((line) => line.trim().length > 0);
  let rewritten = 0;
  await writeFile(journalPath, `${lines.map((line) => {
    const record = JSON.parse(line) as Record<string, unknown>;
    if (record.type === "completion") {
      rewritten += 1;
      mutate(record);
    }
    return JSON.stringify(record);
  }).join("\n")}\n`, "utf8");
  assert.equal(rewritten, 1, "exactly one completion record must be tampered");
}

async function completionRecord(directory: string, taskId: string): Promise<TaskEvidenceRecord> {
  const completion = (await readTaskEvidence(directory, taskId)).find((record) => record.type === "completion");
  assert.ok(completion, `task ${taskId} must have a completion record`);
  return completion;
}

test("done task persists a completion-time policy snapshot", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);

    const completion = await completionRecord(directory, "0007");
    // 0375 pins the ownership trail in the completion-time snapshot.
    const { ownershipTrailDigest, ...policySnapshot } = completion.completionTimeSnapshot ?? {};
    assert.match(ownershipTrailDigest ?? "", /^[a-f0-9]{64}$/);
    assert.deepEqual(policySnapshot, {
      agentIds: ["codex-owner", "codex-reviewer"],
      dependencyIds: [],
      decisionIds: [],
      reconciliationId: null,
      reviewUsage: { passesUsed: 1, frontierPasses: 0, frontierRuns: 0 },
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.deepEqual(gate.resourceUsageAtEval, { passesUsed: 1, frontierPasses: 0, frontierRuns: 0 });
  });
});

test("F08 historical Gate refuses a completion whose pinned ownership trail no longer matches", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const before = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(before.passed, true, renderTaskCompletionGate(before));
    const pinned = (await completionRecord(directory, "0007")).completionTimeSnapshot?.ownershipTrailDigest;
    assert.match(pinned ?? "", /^[a-f0-9]{64}$/);
    const journal = join(directory, TASK_EVIDENCE_PATH);
    const original = await readFile(journal, "utf8");
    assert.equal(original.split(pinned!).length, 2, "the pinned digest occurs exactly once");
    await writeFile(journal, original.replace(pinned!, "0".repeat(64)));
    const after = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(after.passed, false);
    assert.match(renderTaskCompletionGate(after), /completion ownership cannot be proven: ownership history disagrees with the completion snapshot/);
  });
});

function ownershipRecord(baselineId: string, phase: "claim" | "epoch", time: string): TaskClaimBaseline {
  return {
    baselineId, taskId: "0042", taskFile: ".tasks/0042-proof.md", owner: "proof-owner", phase,
    time, repository: "git", headSha: "a".repeat(40), ...(phase === "epoch" ? { epochId: `epoch:${baselineId}` } : {}),
  } as unknown as TaskClaimBaseline;
}

test("F08 ownership proof refuses a wrong pinned digest and disagreeing chains", async () => {
  await withTempDirectory(async (directory) => {
    await execFileAsync("git", ["init", "--quiet"], { cwd: directory });
    const claim = ownershipRecord("baseline:claim", "claim", "2026-01-01T00:00:01.000Z");
    const epochA = ownershipRecord("baseline:epoch-a", "epoch", "2026-01-01T00:00:02.000Z");
    const epochB = ownershipRecord("baseline:epoch-b", "epoch", "2026-01-01T00:00:02.000Z");
    const bound = ownershipRecord("baseline:bound", "epoch", "2026-01-01T00:00:03.000Z");
    const prove = (chains: TaskClaimBaseline[][], pinnedDigest?: string) => proveTaskCompletionOwner({
      rootDirectory: directory, taskId: "0042", taskFile: ".tasks/0042-proof.md", baselineId: "baseline:bound",
      owner: "proof-owner", time: "2026-01-01T00:00:04.000Z", chains, ...(pinnedDigest ? { pinnedDigest } : {}),
    });
    // Controls: each chain alone, and identical copies, are provable.
    const digest = await prove([[claim, epochA, bound]]);
    assert.match(digest, /^[a-f0-9]{64}$/);
    assert.match(await prove([[claim, epochB, bound]]), /^[a-f0-9]{64}$/);
    assert.equal(await prove([[claim, epochA, bound], [claim, epochA, bound]], digest), digest);
    await assert.rejects(prove([[claim, epochA, bound]], "f".repeat(64)), /ownership history disagrees with the completion snapshot/);
    await assert.rejects(prove([[claim, epochA, bound], [claim, epochB, bound]]), /ownership history is missing or ambiguous/);
  });
});

test("done task snapshot accepts a registry larger than the historical agent-id bound", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    for (let index = 0; index < 255; index += 1) {
      await registerAgent(directory, { id: `extra-agent-${index}`, developer: "dev", platform: "generic-harness", model: "vendor-neutral" });
    }
    await completeCommittedDoneTask(directory);

    const completion = await completionRecord(directory, "0007");
    assert.equal(completion.completionTimeSnapshot?.agentIds.length, 257);
    assert.ok(completion.completionTimeSnapshot?.agentIds.includes("codex-owner"));

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

test("done task gate keeps the completion-time frontier budget against later frontier spend", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const completion = await completionRecord(directory, "0007");

    // Later scarce-frontier review activity against the same task. The record
    // API would refuse it after done; a journal append models the later spend.
    for (const [index, resourceId] of ["res-frontier-1", "res-frontier-2"].entries()) {
      await appendTaskEvidence(directory, {
        taskId: "0007",
        runId: `late-frontier-${index}`,
        agent: "codex-reviewer",
        gateEligible: true,
        type: "review",
        result: "pass",
        subject: completion.subject,
        reviewer: "codex-reviewer",
        resourceId,
        resourceCostClass: "scarce-frontier",
        summary: "Post-completion frontier review spend.",
      });
    }

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.equal(gate.review.budget?.frontierPassesUsed, 0);
    assert.equal(gate.review.budget?.passesUsed, 1);
  });
});

test("done task gate keeps completion-time decisions against a later changes-required record", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const completion = await completionRecord(directory, "0007");

    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "late-decision-1",
      agent: "codex-reviewer",
      gateEligible: true,
      type: "human-decision",
      result: "changes_requested",
      subject: completion.subject,
      decision: "changes-required",
      actor: "operator-1",
      trustModel: TASK_DECISION_TRUST_MODEL,
      summary: "Post-completion decision demanding reopening.",
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.ok(gate.diagnostics.some((diagnostic) => diagnostic.includes("recorded after the completion-time snapshot")));
  });
});

test("done task gate keeps done-time reconciliation state against a later reconciliation", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-gated-done-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      tags: [...TASK.tags, "large"],
      dependsOn: [],
      allowedFiles: ["src/**", ".tasks/0007-*"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    const initialSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
    await registerAgent(directory, { id: "codex-reviewer", developer: "bob", platform: "generic-harness", model: "vendor-neutral" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
    await git("add", "src/impl.ts");
    await git("commit", "--quiet", "-m", "implement 0007");
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verification.runId,
    });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await git("add", ".tasks/0007-gated-done-task.md");
    await git("commit", "--quiet", "-m", "completion bookkeeping");
    await writeFile(join(directory, "src", "late.ts"), "export const late = true;\n", "utf8");
    await git("add", "src/late.ts");
    await git("commit", "--quiet", "-m", "late change after completion");

    await applyHistoricalReconciliation({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      baseRef: initialSha,
      headRef: "HEAD",
      actor: "operator-1",
      reason: "Retrospective reconciliation of the historical range after completion.",
      operatorConfirm: true,
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.ok(gate.diagnostics.some((diagnostic) => diagnostic.includes("beyond the completion-time snapshot")));
  });
});

test("done task gate keeps the snapshot dependency set against a later dependency state edit", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    await mkdir(join(directory, "docs", "task-b"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-base-task.md"), {
      ...TASK,
      id: "0007",
      title: "Base Task",
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await writeTaskFile(join(directory, ".tasks", "0008-dependent-task.md"), {
      ...TASK,
      id: "0008",
      title: "Dependent Task",
      state: "todo",
      owner: "none",
      dependsOn: ["0007"],
      allowedFiles: ["docs/task-b/**"],
      forbiddenFiles: [],
      verificationCommands: ["pass"],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
    await git("add", "src/impl.ts");
    await git("commit", "--quiet", "-m", "implement 0007");
    await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner", runCommand: async () => 0 });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "codex-owner" });
    await writeFile(join(directory, "docs", "task-b", "change.md"), "task B change\n", "utf8");
    await git("add", "docs/task-b/change.md");
    await git("commit", "--quiet", "-m", "implement 0008");
    await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "codex-owner", runCommand: async () => 0 });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "codex-owner" });

    const control = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
    });
    assert.equal(control.passed, true, renderTaskCompletionGate(control));

    // Later activity reverts the dependency's task-file state (manual edit).
    const taskText = await readFile(join(directory, ".tasks", "0007-base-task.md"), "utf8");
    const updated = taskText.replace(/^State: .*$/m, "State: doing");
    assert.notEqual(updated, taskText, "task state line must be found in 0007-base-task.md");
    await writeFile(join(directory, ".tasks", "0007-base-task.md"), updated, "utf8");

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

test("done task gate keeps completion-time agent eligibility against later registry changes", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);

    // Simulate later deregistration by removing the registry shards.
    await rm(join(directory, ".agentic", "agents", "codex-owner.json"), { force: true });
    await rm(join(directory, ".agentic", "agents", "codex-reviewer.json"), { force: true });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

test("done task gate fails closed for a legacy completion without a snapshot", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await tamperCompletionRecord(directory, (record) => {
      delete record.completionTimeSnapshot;
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(
      gate.blockers.some((blocker) => /legacy|unknown|snapshot/i.test(blocker)),
      `expected a legacy/unknown snapshot blocker, got: ${JSON.stringify(gate.blockers)}`,
    );
  });
});

test("done task gate fails closed for a snapshot missing its recording agent", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await tamperCompletionRecord(directory, (record) => {
      const snapshot = record.completionTimeSnapshot as { agentIds: string[] };
      snapshot.agentIds = snapshot.agentIds.filter((id) => id !== record.agent);
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(
      gate.blockers.some((blocker) => /snapshot is inconsistent|does not include its recording agent/i.test(blocker)),
      `expected a snapshot consistency blocker, got: ${JSON.stringify(gate.blockers)}`,
    );
  });
});

test("done task gate fails closed for a snapshot dependency-set mismatch", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await tamperCompletionRecord(directory, (record) => {
      const snapshot = record.completionTimeSnapshot as { dependencyIds: string[] };
      snapshot.dependencyIds = ["9999"];
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(
      gate.blockers.some((blocker) => /do not match the task's declared dependencies/i.test(blocker)),
      `expected a dependency-set blocker, got: ${JSON.stringify(gate.blockers)}`,
    );
  });
});

test("done task gate fails closed for a dangling snapshot reconciliation id", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await tamperCompletionRecord(directory, (record) => {
      const snapshot = record.completionTimeSnapshot as { reconciliationId: string | null };
      snapshot.reconciliationId = "recon-does-not-exist";
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(
      gate.blockers.some((blocker) => /0 matching journal record/i.test(blocker)),
      `expected a dangling-reconciliation blocker, got: ${JSON.stringify(gate.blockers)}`,
    );
  });
});

test("done task gate fails closed for a malformed snapshot via whole-file parsing", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await tamperCompletionRecord(directory, (record) => {
      const snapshot = record.completionTimeSnapshot as { reviewUsage: unknown };
      snapshot.reviewUsage = null;
    });

    await assert.rejects(
      () => evaluateTaskCompletionGate({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
      }),
      /Invalid task evidence|task evidence/i,
    );
  });
});

test("done task gate fails closed when completion ownership is inconsistent", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const journalPath = join(directory, TASK_EVIDENCE_PATH);
    const lines = (await readFile(journalPath, "utf8")).split("\n").filter((line) => line.trim().length > 0);
    await writeFile(journalPath, `${lines.map((line) => {
      const record = JSON.parse(line) as Record<string, unknown>;
      if (record.type === "completion") record.agent = "codex-reviewer";
      return JSON.stringify(record);
    }).join("\n")}\n`, "utf8");

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("recorded by agent codex-reviewer")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("owned by codex-owner")));
  });
});

test("done task gate fails closed when pinned history is rewritten", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await execFileAsync("git", ["commit", "--amend", "--quiet", "--no-edit"], { cwd: directory });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("is not an ancestor of current HEAD")));
    assert.ok(gate.diagnostics.some((diagnostic) => diagnostic.includes("rewritten or rebased")));
  });
});

test("done task gate fails closed when the committed tree does not match the completion candidate", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verification.runId,
    });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.equal(gate.comparisonKnown, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Baseline-aware Git comparison could not be established")));
  });
});

async function rewriteTaskEvidenceRecord(
  directory: string,
  taskId: string,
  type: string,
  mutate: (record: Record<string, unknown>) => void,
): Promise<void> {
  const journalPath = join(directory, TASK_EVIDENCE_PATH);
  const lines = (await readFile(journalPath, "utf8")).split("\n").filter((line) => line.trim().length > 0);
  let rewritten = 0;
  await writeFile(journalPath, `${lines.map((line) => {
    const record = JSON.parse(line) as Record<string, unknown>;
    if (record.type === type && record.taskId === taskId) {
      rewritten += 1;
      mutate(record);
    }
    return JSON.stringify(record);
  }).join("\n")}\n`, "utf8");
  assert.equal(rewritten, 1);
}

test("done task gate fails closed when the completion evidence set is emptied", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await rewriteTaskEvidenceRecord(directory, "0007", "completion", (record) => {
      record.evidenceSet = [];
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("tampered or inconsistent")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("missing verification evidence")));
  });
});

test("foreign attribution requires every selected review and the pinned agent registry", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-gated-done-task.md"));
    const records = await readTaskEvidence(directory, task.id);
    const completion = records.find(row => row.type === "completion")!;
    const review = records.find(row => row.type === "review")!;
    const check = records.find(row => row.checkId)!;
    assert.ok(completion.evidenceSet);
    assert.ok(completion.evidenceSet.includes(review.id));
    assert.equal(validForeignCompletionEvidence(task, completion, records), true);
    assert.equal(validForeignCompletionEvidence(task, {
      ...completion, evidenceSet: completion.evidenceSet.filter(id => id !== review.id),
    }, records), false);
    assert.equal(validForeignCompletionEvidence(task, {
      ...completion, completionTimeSnapshot: { ...completion.completionTimeSnapshot!, agentIds: [task.owner] },
    }, records), false);
    assert.equal(validForeignCompletionEvidence(task, completion,
      records.map(row => row === check ? { ...row, gateEligible: false } : row)), false);
    assert.equal(validForeignCompletionEvidence(task, completion, [...records, check]), false);
  });
});

test("done task gate fails closed for a legacy completion with an empty evidence set", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await rewriteTaskEvidenceRecord(directory, "0007", "completion", (record) => {
      delete record.evidenceRequiredAtDone;
      record.evidenceSet = [];
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("legacy/unknown")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("missing verification evidence")));
  });
});

test("done task gate ignores evidence journal records outside the persisted evidence set", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const records = await readTaskEvidence(directory, "0007");
    const completion = records.find((record) => record.type === "completion");
    assert.ok(completion?.evidenceSet?.length);
    const byId = new Map(records.map((record) => [record.id, record] as const));
    const evidenceId = (completion.evidenceSet ?? []).find((id) => {
      const record = byId.get(id);
      return record !== undefined && record.type !== "review" && record.type !== "completion";
    });
    assert.ok(evidenceId);
    await rewriteTaskEvidenceRecord(directory, "0007", "completion", (record) => {
      record.evidenceSet = (record.evidenceSet as string[]).filter((id) => id !== evidenceId);
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("missing verification evidence")));
  });
});

test("done task gate re-proves historical completion after accept-current on an exhausted review budget", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await registerAgent(directory, { id: "codex-recorder", developer: "carol", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await git("add", ".tasks/0007-gated-done-task.md");
    await git("commit", "--quiet", "-m", "claim 0007");
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
    await git("add", "src/impl.ts");
    await git("commit", "--quiet", "-m", "implement 0007");
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    for (let index = 1; index <= 8; index += 1) {
      await recordTaskReview({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        reviewer: "codex-reviewer",
        outcome: "changes_requested",
        findings: [`Finding ${index}.`],
        implementationRunId: verification.runId,
      });
    }
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    const blocked = await evaluateTaskCompletionGate(options);
    assert.equal(blocked.passed, false);
    assert.ok(blocked.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
    await recordTaskHumanDecision({
      ...options,
      recorder: "codex-recorder",
      actor: "repo-operator",
      decision: "accept-current",
      reason: "Operator accepts the reviewed candidate after exhausted review budget.",
    });
    const accepted = await evaluateTaskCompletionGate(options);
    assert.equal(accepted.passed, true);
    await doneTask({ ...options, owner: "codex-owner" });
    const historical = await evaluateTaskCompletionGate(options);
    assert.equal(historical.passed, true);
    assert.ok(historical.review.decision);
    assert.equal(historical.review.decision?.decision, "accept-current");
    assert.match(historical.review.reason, /resolved by human decision/);
  });
});

test("diverse-assurance contributing reviews retain every current passing family-bound review", async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    await claimTask({ ...options, owner: "codex-owner" });
    await git("add", ".tasks/0007-gated-done-task.md");
    await git("commit", "--quiet", "-m", "claim 0007");
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = 1;\n", "utf8");
    await git("add", "src/impl.ts");
    await git("commit", "--quiet", "-m", "implement 0007 revision 1");
    // Stale contribution: recorded against the first candidate, then
    // superseded by a second committed revision.
    await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "pass", resourceFamily: "family-stale" });
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = 2;\n", "utf8");
    await git("add", "src/impl.ts");
    await git("commit", "--quiet", "-m", "implement 0007 revision 2");
    const familyA = await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "pass", resourceFamily: "family-a" });
    const familyB = await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "pass", resourceFamily: "family-b" });
    await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "pass" });
    await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "changes_requested", findings: ["Needs work."], resourceFamily: "family-failed" });
    const gate = await evaluateTaskCompletionGate(options);
    const records = await listTaskReviews(directory, "0007");
    const contributing = diverseAssuranceContributingReviews(records, gate.subject);
    assert.deepEqual(contributing.map((record) => record.id), [familyA.evidence.id, familyB.evidence.id]);
  });
});

async function setupInterleavedDoneTaskRepository(directory: string): Promise<void> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src"), { recursive: true });
  await mkdir(join(directory, "docs", "task-b"), { recursive: true });
  await writeTaskFile(join(directory, ".tasks", "0007-gated-done-task.md"), {
    ...TASK,
    state: "todo",
    owner: "none",
    tags: [...TASK.tags, "large"],
    dependsOn: [],
    allowedFiles: ["src/**"],
    forbiddenFiles: [],
    verificationCommands: ["pass"],
  });
  await writeTaskFile(join(directory, ".tasks", "0008-bounded-task.md"), {
    ...TASK,
    id: "0008",
    title: "Bounded Task B",
    state: "todo",
    owner: "none",
    dependsOn: [],
    allowedFiles: ["docs/task-b/**"],
    forbiddenFiles: [],
    verificationCommands: ["pass"],
  });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
  await registerAgent(directory, { id: "codex-reviewer", developer: "bob", platform: "generic-harness", model: "vendor-neutral" });
}

async function completeInterleavedDoneTask(directory: string): Promise<{
  otherCandidateSha: string;
  otherBookkeepingSha: string;
}> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  const headSha = async () => (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();

  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
  await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });

  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "codex-reviewer" });
  await writeFile(join(directory, "docs", "task-b", "change.md"), "task B change\n", "utf8");
  await git("add", "docs/task-b/change.md");
  await git("commit", "--quiet", "-m", "task B candidate");
  const otherCandidateSha = await headSha();
  await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0008",
    owner: "codex-reviewer",
    runCommand: async () => 0,
  });
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "codex-reviewer" });
  await git("add", ".tasks/0008-bounded-task.md");
  await git("commit", "--quiet", "-m", "task B completion bookkeeping");
  const otherBookkeepingSha = await headSha();

  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
  const baseline = await readTaskBaseline(directory, "0007");
  assert.equal(baseline?.lineageStatus, "attributed", baseline?.lineageDiagnostic);
  assert.ok(baseline?.provenOtherTaskCommits?.some(({ sha }) => sha === otherCandidateSha));

  await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
  await git("add", "src/impl.ts");
  await git("commit", "--quiet", "-m", "implement 0007");
  const verification = await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    owner: "codex-owner",
    runCommand: async () => 0,
  });
  await recordTaskReview({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    reviewer: "codex-reviewer",
    outcome: "pass",
    implementationRunId: verification.runId,
  });
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
  return { otherCandidateSha, otherBookkeepingSha };
}

test("done task gate re-proves a completion with interleaved proven other-task commits", async () => {
  await withTempDirectory(async (directory) => {
    await setupInterleavedDoneTaskRepository(directory);
    const { otherCandidateSha, otherBookkeepingSha } = await completeInterleavedDoneTask(directory);

    const completion = (await readTaskEvidence(directory, "0007")).find((record) => record.type === "completion");
    assert.ok(completion);
    assert.ok(completion.evidenceSet && completion.evidenceSet.length > 0);
    assert.equal(completion.evidenceRequiredAtDone, true);
    assert.deepEqual(completion.subject.excludedFiles, [".tasks/0008-bounded-task.md", "docs/task-b/change.md"]);
    assert.ok(completion.subject.excludedCommitShas?.includes(otherCandidateSha));
    assert.ok(completion.subject.excludedCommitShas?.includes(otherBookkeepingSha));

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    assert.deepEqual(gate.changedFiles, ["src/impl.ts"]);
    // Reproduce the pre-0427 journal shape with the original full lists.
    await rewriteTaskEvidenceRecord(directory, "0007", "completion", record => {
      delete record.exclusionDigest;
    });
    const legacy = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(legacy.passed, true, renderTaskCompletionGate(legacy));
  });
});

test("done task gate fails closed when persisted exclusion replay is tampered", async () => {
  await withTempDirectory(async (directory) => {
    await setupInterleavedDoneTaskRepository(directory);
    await completeInterleavedDoneTask(directory);
    await rewriteTaskEvidenceRecord(directory, "0007", "completion", (record) => {
      (record.subject as Record<string, unknown>).excludedFiles = [];
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.equal(gate.comparisonKnown, false);
    assert.ok(gate.diagnostics.some((diagnostic) => diagnostic.includes("did not reproduce the recorded candidate")));
    assert.ok(gate.blockers.length > 0);
  });
});

test("done task gate labels a legacy completion missing exclusion replay metadata", async () => {
  await withTempDirectory(async (directory) => {
    await setupInterleavedDoneTaskRepository(directory);
    await completeInterleavedDoneTask(directory);
    await rewriteTaskEvidenceRecord(directory, "0007", "completion", (record) => {
      const subject = record.subject as Record<string, unknown>;
      delete subject.excludedFiles;
      delete subject.excludedCommitShas;
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, false);
    assert.ok(gate.diagnostics.some((diagnostic) => diagnostic.includes("does not persist exclusion replay metadata")));
  });
});

test("task provenance reconstructs stale and superseded runs plus final evidence set", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
    const taskPath = join(directory, ".tasks", "0007-provenance-task.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      state: "todo",
      owner: "none",
      tags: [...TASK.tags, "large"],
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, {
      id: "codex-owner",
      developer: "alice",
      platform: "codex",
      model: "gpt-5",
    });
    await registerAgent(directory, {
      id: "codex-reviewer",
      developer: "bob",
      platform: "generic-harness",
      model: "vendor-neutral",
    });
    await claimTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
    });

    const changedPath = join(directory, "src", "core", "tasks", "provenance.ts");
    await writeFile(changedPath, "export const revision = 1;\n", "utf8");
    const verificationA = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    const reviewA = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verificationA.runId,
      changedFiles: ["src/core/tasks/provenance.ts"],
    });

    await writeFile(changedPath, "export const revision = 2;\n", "utf8");
    const verificationB = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    const reviewB = await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verificationB.runId,
      changedFiles: ["src/core/tasks/provenance.ts"],
    });
    assert.equal(reviewB.subject.candidateId, verificationB.subject.candidateId);
    const currentTask = (await loadTaskFile(taskPath)).task;
    const currentSubject = await captureTaskEvidenceSubject(
      directory,
      currentTask,
      ["src/core/tasks/provenance.ts"],
    );
    assert.equal(currentSubject.candidateId, reviewB.subject.candidateId);
    await reviewTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
    });
    const reviewStateTask = (await loadTaskFile(taskPath)).task;
    const reviewStateSubject = await captureTaskEvidenceSubject(
      directory,
      reviewStateTask,
      ["src/core/tasks/provenance.ts"],
    );
    assert.equal(reviewStateSubject.candidateId, reviewB.subject.candidateId);
    await doneTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
    });

    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    const firstVerification = provenance.evidence.find((record) => record.runId === verificationA.runId);
    const latestVerification = provenance.evidence.find((record) => record.runId === verificationB.runId);
    const firstReview = provenance.evidence.find((record) => record.id === reviewA.evidence.id);
    const latestReview = provenance.evidence.find((record) => record.id === reviewB.evidence.id);
    assert.equal(provenance.commits.length, 0);
    assert.ok(provenance.diffFiles.some((file) => file.path === "src/core/tasks/provenance.ts"));
    assert.equal(firstVerification?.freshness, "stale");
    assert.ok(firstVerification?.supersededBy.includes(latestVerification!.id));
    assert.equal(firstReview?.freshness, "stale");
    assert.ok(firstReview?.supersededBy.includes(latestReview!.id));
    assert.equal(latestVerification?.freshness, "current");
    assert.equal(latestReview?.freshness, "current");
    assert.equal(provenance.completion?.result, "pass");
    assert.ok(provenance.completion?.evidenceSet.includes(latestVerification!.id));
    assert.ok(provenance.completion?.evidenceSet.includes(latestReview!.id));
    assert.equal(latestVerification?.freshnessAtDecision, "current");
    assert.equal(latestReview?.freshnessAtDecision, "current");
    assert.match(renderTaskProvenance(provenance), /superseded-by=/);
    assert.match(renderTaskProvenance(provenance), /Completion: .*evidence-set=/);
  });
});

test("task provenance separates task-attributed files from repository-wide activity", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "0007-provenance-task.md"), {
      ...TASK,
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
    });
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");
    await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "src", "task.ts"), "export const task = true;\n", "utf8");
    await git("add", "src/task.ts");
    await git("commit", "--quiet", "-m", "task change");
    await writeFile(join(directory, "unrelated.txt"), "other agent\n", "utf8");
    await git("add", "unrelated.txt");
    await git("commit", "--quiet", "-m", "unrelated change");

    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    assert.deepEqual(provenance.taskAttributedFiles, ["src/task.ts"]);
    assert.equal(provenance.repositoryActivity.commits.length, 2);
    assert.ok(provenance.repositoryActivity.commits.some((commit) => commit.subject === "unrelated change"));
    const rendered = renderTaskProvenance(provenance);
    assert.match(rendered, /Task-attributed changed files:/);
    assert.match(rendered, /Repository activity since task baseline:/);
  });
});

test("task transitions require registered owner and log events", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    const tasksDirectory = join(directory, ".tasks");
    const taskPath = join(tasksDirectory, "0007-add-task-system.md");
    const transitionTask = {
      ...TASK,
      risk: "low" as const,
      dependsOn: [],
    };
    await writeTaskFile(taskPath, transitionTask);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    await assert.rejects(
      () => claimTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-a",
      }),
      /Agent is not registered/,
    );

    await registerAgent(directory, {
      id: "codex-a",
      developer: "alice",
      platform: "codex",
      model: "gpt-5.5",
      created: "2026-05-04T12:00:00Z",
    });

    const claimed = await claimTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
    });
    assert.equal(claimed.state, "doing");
    assert.equal(claimed.owner, "codex-a");

    const review = await reviewTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
    });
    assert.equal(review.state, "review");

    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
      changedFiles: [],
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);

    const done = await doneTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
    });
    assert.equal(done.state, "done");

    assert.deepEqual((await readRunLog(directory)).map((event) => event.event), [
      "register",
      "claim",
      "review",
      "verify",
      "done",
    ]);
    assert.deepEqual(await readdir(join(directory, ".agentic", "agents")), ["codex-a.json"]);
    assert.match((await readdir(join(directory, ".agentic", "runs")))[0], /^\d{4}-\d{2}-\d{2}_alice_codex-a\.jsonl$/);
  });
});

test("agent registry reads sharded and legacy agents", async () => {
  await withTempDirectory(async (directory) => {
    await registerAgent(directory, {
      id: "codex-a",
      developer: "alice",
      platform: "codex",
      model: "gpt-5.5",
      created: "2026-05-04T12:00:00Z",
    });
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "agents.jsonl"),
      `${JSON.stringify({
        id: "cursor-a",
        platform: "cursor",
        model: "claude-4",
        label: "cursor-a",
        created: "2026-05-04T13:00:00Z",
      })}\n`,
      "utf8",
    );

    const agents = await listAgents(directory);

    assert.deepEqual(agents.map((agent) => [agent.id, agent.developer]), [
      ["codex-a", "alice"],
      ["cursor-a", "unknown"],
    ]);
  });
});

test("migrateAgentLogs converts legacy files to sharded layout", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "agents.jsonl"),
      `${JSON.stringify({
        id: "codex-a",
        platform: "codex",
        model: "gpt-5.5",
        label: "codex-a",
        created: "2026-05-04T12:00:00Z",
      })}\n`,
      "utf8",
    );
    await writeFile(
      join(directory, ".agentic", "runs.jsonl"),
      `${JSON.stringify({
        time: "2026-05-04T12:01:00Z",
        event: "claim",
        task: "0007",
        agent: "codex-a",
        platform: "codex",
        model: "gpt-5.5",
        state: "doing",
        outcome: "ok",
      })}\n`,
      "utf8",
    );

    const result = await migrateAgentLogs(directory, { removeLegacy: true });

    assert.deepEqual(result.agentsWritten, ["codex-a"]);
    assert.equal(result.runEventsWritten, 1);
    assert.match(
      await readFile(join(directory, ".agentic", "agents", "codex-a.json"), "utf8"),
      /"developer": "unknown"/,
    );
    assert.match(
      await readFile(join(directory, ".agentic", "runs", "2026-05-04_unknown_codex-a.jsonl"), "utf8"),
      /"developer":"unknown"/,
    );
    await assert.rejects(
      () => readFile(join(directory, ".agentic", "agents.jsonl"), "utf8"),
      /ENOENT/,
    );
    const shard = join(directory, ".agentic", "runs", "2026-05-04_unknown_codex-a.jsonl");
    const copied = await readFile(shard, "utf8");
    // Recreate the journal left by a stop after the run shard was published
    // and before legacy retirement. Retrying must not duplicate the record.
    const legacy = join(directory, ".agentic", "runs.jsonl");
    await writeFile(legacy, copied);
    const retried = await migrateAgentLogs(directory, { removeLegacy: true });
    assert.equal(retried.runEventsSkipped, 1);
    assert.equal(await readFile(shard, "utf8"), copied);
    await assert.rejects(stat(legacy), { code: "ENOENT" });
  });
});

test("legacy migration observes the writer protocol before copying or removing journals", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    const common = await gitCommonDirectory(directory);
    await writeFile(join(common, "apk-lifecycle-writer"), "unknown-protocol\n");
    const journal = join(directory, ".agentic", "agents.jsonl");
    const original = '{"id":"legacy","platform":"codex","model":"fixture"}\n';
    await mkdir(dirname(journal), { recursive: true });
    await writeFile(journal, original);

    await assert.rejects(migrateAgentLogs(directory, { removeLegacy: true }), /Unsupported lifecycle writer protocol/);
    assert.equal(await readFile(journal, "utf8"), original);
    await assert.rejects(stat(join(dirname(journal), "agents", "legacy.json")), { code: "ENOENT" });
  });
});

test("task transitions reject owner mismatch and stale locks", async () => {
  await withTempDirectory(async (directory) => {
    const taskPath = join(directory, ".tasks", "0007-add-task-system.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      state: "doing",
      owner: "codex-a",
    });
    await registerAgent(directory, {
      id: "codex-a",
      developer: "alice",
      platform: "codex",
      model: "gpt-5.5",
    });
    await registerAgent(directory, {
      id: "cursor-a",
      developer: "bob",
      platform: "cursor",
      model: "claude-4",
    });

    await assert.rejects(
      () => releaseTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "cursor-a",
      }),
      /owned by codex-a/,
    );

    await createStaleTaskLock(directory, ".tasks");
    await assert.rejects(
      () => releaseTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "codex-a",
      }),
      /Task lock exists/,
    );
  });
});

test("releaseTask can reopen ownerless blocked tasks with a registered owner", async () => {
  await withTempDirectory(async (directory) => {
    const taskPath = join(directory, ".tasks", "0007-add-task-system.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      state: "blocked",
      owner: "none",
    });
    await registerAgent(directory, {
      id: "codex-a",
      developer: "alice",
      platform: "codex",
      model: "gpt-5.5",
    });

    const released = await releaseTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-a",
    });

    assert.equal(released.state, "todo");
    assert.equal(released.owner, "none");
  });
});

test("validateTaskDependencies reports missing dependency ids", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", dependsOn: ["0002"] } },
    { path: "0003.md", task: { ...TASK, id: "0003", dependsOn: [] } },
  ];

  const issues = validateTaskDependencies(files);

  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "missing");
  assert.equal(issues[0].taskId, "0001");
  assert.match(issues[0].message, /0001.*0002/);
});

test("validateTaskDependencies reports direct cycles", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", dependsOn: ["0002"] } },
    { path: "0002.md", task: { ...TASK, id: "0002", dependsOn: ["0001"] } },
  ];

  const issues = validateTaskDependencies(files);

  assert.ok(issues.some((i) => i.kind === "cycle"));
  assert.ok(issues.some((i) => i.message.includes("0001") && i.message.includes("0002")));
});

test("validateTaskDependencies reports multi-task cycles", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", dependsOn: ["0003"] } },
    { path: "0002.md", task: { ...TASK, id: "0002", dependsOn: ["0001"] } },
    { path: "0003.md", task: { ...TASK, id: "0003", dependsOn: ["0002"] } },
  ];

  const issues = validateTaskDependencies(files);

  assert.ok(issues.some((i) => i.kind === "cycle"));
});

test("validateTaskDependencies accepts valid cross-number dependencies", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", dependsOn: [] } },
    { path: "0002.md", task: { ...TASK, id: "0002", dependsOn: ["0001"] } },
    { path: "0003.md", task: { ...TASK, id: "0003", dependsOn: ["0001", "0002"] } },
  ];

  const issues = validateTaskDependencies(files);

  assert.equal(issues.length, 0);
});

test("validateTaskDependencies returns no issues for tasks with no dependencies", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", dependsOn: [] } },
    { path: "0002.md", task: { ...TASK, id: "0002", dependsOn: [] } },
  ];

  const issues = validateTaskDependencies(files);

  assert.equal(issues.length, 0);
});

test("findTaskDependents returns tasks that depend on a given task", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", title: "Base", dependsOn: [], state: "done", owner: "archive" } },
    { path: "0002.md", task: { ...TASK, id: "0002", title: "Child A", dependsOn: ["0001"] } },
    { path: "0003.md", task: { ...TASK, id: "0003", title: "Child B", dependsOn: ["0001"] } },
    { path: "0004.md", task: { ...TASK, id: "0004", title: "Independent", dependsOn: [] } },
  ];

  const dependents = findTaskDependents(files, "0001");

  assert.equal(dependents.length, 2);
  assert.equal(dependents[0].id, "0002");
  assert.equal(dependents[1].id, "0003");
});

test("findTaskDependents returns empty array for task with no dependents", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", title: "Base", dependsOn: [], state: "done", owner: "archive" } },
    { path: "0002.md", task: { ...TASK, id: "0002", title: "Child", dependsOn: ["0001"] } },
  ];

  const dependents = findTaskDependents(files, "0002");

  assert.equal(dependents.length, 0);
});

test("buildTaskDeps returns prerequisites, dependents, and issues", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", title: "Base", dependsOn: [], state: "done", owner: "archive" } },
    { path: "0002.md", task: { ...TASK, id: "0002", title: "Missing", dependsOn: [] } },
    { path: "0003.md", task: { ...TASK, id: "0003", title: "Target", dependsOn: ["0001", "0099"] } },
    { path: "0004.md", task: { ...TASK, id: "0004", title: "Child", dependsOn: ["0003"] } },
  ];

  const result = buildTaskDeps(files, "0003", ".tasks/0003-target.md");

  assert.ok(result);
  assert.equal(result!.id, "0003");
  assert.equal(result!.prerequisites.length, 2);
  assert.equal(result!.prerequisites[0].id, "0001");
  assert.equal(result!.prerequisites[1].id, "0099");
  assert.equal(result!.dependents.length, 1);
  assert.equal(result!.dependents[0].id, "0004");
  assert.equal(result!.missingDeps.length, 1);
  assert.equal(result!.missingDeps[0], "0099");
});

test("buildTaskDeps returns undefined for unknown task id", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", title: "Base", dependsOn: [], state: "done", owner: "archive" } },
  ];

  const result = buildTaskDeps(files, "0099", ".tasks/0099-unknown.md");

  assert.equal(result, undefined);
});

test("buildTaskDeps returns cycle issues", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001", title: "A", dependsOn: ["0002"] } },
    { path: "0002.md", task: { ...TASK, id: "0002", title: "B", dependsOn: ["0001"] } },
  ];

  const result = buildTaskDeps(files, "0001", ".tasks/0001-a.md");

  assert.ok(result);
  assert.ok(result!.cycleIssues.length > 0);
});

test("renderTaskDeps shows prerequisites and dependents", () => {
  const result = {
    id: "0003",
    title: "Target",
    state: "todo" as const,
    path: ".tasks/0003-target.md",
    prerequisites: [
      { id: "0001", title: "Base", state: "done" as const, archived: false },
      { id: "0002", title: "Prereq", state: "doing" as const, archived: false },
    ],
    dependents: [
      { id: "0004", title: "Child", state: "todo" as const, archived: false },
    ],
    missingDeps: [],
    cycleIssues: [],
  };

  const output = renderTaskDeps(result);

  assert.match(output, /Task: 0003/);
  assert.match(output, /Title: Target/);
  assert.match(output, /State: todo/);
  assert.match(output, /Prerequisites:/);
  assert.match(output, /- 0001 \[done\] Base/);
  assert.match(output, /- 0002 \[doing\] Prereq/);
  assert.match(output, /Dependents:/);
  assert.match(output, /- 0004 \[todo\] Child/);
});

test("renderTaskDeps shows missing dependencies", () => {
  const result = {
    id: "0003",
    title: "Target",
    state: "todo" as const,
    path: ".tasks/0003-target.md",
    prerequisites: [],
    dependents: [],
    missingDeps: ["0099"],
    cycleIssues: [],
  };

  const output = renderTaskDeps(result);

  assert.match(output, /Prerequisites: none/);
  assert.match(output, /Dependents: none/);
  assert.match(output, /Missing dependencies:/);
  assert.match(output, /- 0099/);
});

test("renderTaskDeps shows cycle issues", () => {
  const result = {
    id: "0001",
    title: "A",
    state: "todo" as const,
    path: ".tasks/0001-a.md",
    prerequisites: [],
    dependents: [],
    missingDeps: [],
    cycleIssues: ["Dependency cycle detected: 0001 -> 0002 -> 0001."],
  };

  const output = renderTaskDeps(result);

  assert.match(output, /Cycle issues:/);
  assert.match(output, /0001 -> 0002 -> 0001/);
});

test("nextTaskId returns the next numeric id from existing tasks", () => {
  const files: ProjectTaskFile[] = [
    { path: "0001.md", task: { ...TASK, id: "0001" } },
    { path: "0003.md", task: { ...TASK, id: "0003" } },
    { path: "0004.md", task: { ...TASK, id: "0004" } },
  ];

  assert.equal(nextTaskId(files), "0005");
});

test("nextTaskId returns 0001 for empty task list", () => {
  assert.equal(nextTaskId([]), "0001");
});

test("buildTaskFileName generates kebab-case slug from title", () => {
  assert.equal(buildTaskFileName("0046", "Add Feature X"), "0046-add-feature-x.md");
  assert.equal(buildTaskFileName("0001", "It's a task!"), "0001-it-s-a-task.md");
});

test("createTask writes a valid task file with auto-generated id", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    const result = await createTask(directory, ".tasks", {
      title: "Example Task",
      mode: "mvp",
      lane: "implementation",
      scope: ["cli", "docs"],
      risk: "low",
      parallel: false,
      dependsOn: [],
      tags: ["example"],
      goal: "Demonstrate task creation.",
      contextFiles: ["AGENTS.md", "docs/task-system.md"],
      allowedFiles: [".tasks/0001-example-task.md"],
      forbiddenFiles: ["package.json"],
      steps: ["Create the task.", "Verify it works."],
      acceptanceCriteria: ["Task file is valid."],
      verificationCommands: ["pnpm test"],
      documentationUpdates: ["docs/progress.md"],
      notes: ["First created task."],
    });

    assert.equal(result.id, "0001");
    assert.equal(result.path, ".tasks/0001-example-task.md");
    assert.equal(result.task.state, "todo");
    assert.equal(result.task.owner, "none");
    assert.equal(result.task.dependsOn.length, 0);

    const content = await readFile(join(directory, ".tasks", "0001-example-task.md"), "utf8");
    assert.match(content, /# Task 0001 - Example Task/);
    assert.match(content, /State: todo/);
    assert.match(content, /Owner: none/);

    const reparse = parseTaskMarkdown(content);
    assert.equal(reparse.id, "0001");
    assert.equal(reparse.title, "Example Task");
    assert.deepEqual(await readdir(join(directory, ".tasks")), ["0001-example-task.md"]);
  });
});

test("createTask still accepts ready high-risk and ordinary low-risk contracts", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");
    const base = {
      mode: "maintenance" as const,
      lane: "verification",
      scope: ["verification"],
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "Exercise authoring preflight.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/example.ts"],
      forbiddenFiles: ["package.json"],
      steps: ["Do work."],
      acceptanceCriteria: ["Work is done."],
      documentationUpdates: ["docs/progress.md"],
      notes: [],
    };
    const ready = await createTask(directory, ".tasks", {
      ...base,
      title: "Ready high risk",
      risk: "high",
      verificationCommands: [],
      verification: [{
        id: "check",
        type: "automated",
        required: true,
        environment: "local",
        profile: "report",
        command: "pnpm test",
        artifact: "test-report:pnpm-test",
      }],
    });
    assert.equal(ready.task.risk, "high");
    const low = await createTask(directory, ".tasks", {
      ...base,
      title: "Ordinary low risk",
      risk: "low",
      verificationCommands: ["pnpm test"],
    });
    assert.equal(low.task.risk, "low");
  });
});

test("createTask rejects a high-risk task without a declared evidence category", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");
    await assert.rejects(
      createTask(directory, ".tasks", {
        title: "High risk without evidence",
        mode: "maintenance",
        lane: "verification",
        scope: ["verification"],
        risk: "high",
        parallel: false,
        dependsOn: [],
        tags: [],
        goal: "Exercise authoring preflight.",
        contextFiles: ["AGENTS.md"],
        allowedFiles: ["src/example.ts"],
        forbiddenFiles: ["package.json"],
        steps: ["Do work."],
        acceptanceCriteria: ["Work is done."],
        verificationCommands: ["pnpm test"],
        documentationUpdates: ["docs/progress.md"],
        notes: [],
      }),
      /not authoring-ready: Declare at least one evidence category.*do not weaken the completion policy/,
    );
    await assert.rejects(readFile(join(directory, ".tasks", "0001-high-risk-without-evidence.md")), { code: "ENOENT" });
  });
});

test("claim records a preflight diagnostic for a legacy high-risk task without evidence categories", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0007-legacy-high.md"), {
      ...TASK,
      risk: "high",
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/core/tasks/**"],
      forbiddenFiles: [],
      verificationCommands: ["pnpm test"],
    });
    await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "codex", model: "gpt-5" });
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(" ")); };
    let claimed;
    try {
      claimed = await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    } finally {
      console.warn = originalWarn;
    }
    assert.equal(claimed.state, "doing");
    assert.ok(warnings.some((warning) => /Claim preflight: Declare at least one evidence category/.test(warning)));
    const baseline = await readTaskBaseline(directory, "0007");
    assert.ok(baseline?.diagnostics.some((diagnostic) => /Claim preflight: Declare at least one evidence category/.test(diagnostic)));
  });
});

test("createTask rejects missing dependency id", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    await assert.rejects(
      () => createTask(directory, ".tasks", {
        title: "Depends on Missing",
        mode: "mvp",
        lane: "implementation",
        scope: [],
        risk: "low",
        parallel: false,
        dependsOn: ["9999"],
        tags: [],
        goal: "Test missing dep.",
        contextFiles: ["AGENTS.md"],
        allowedFiles: [],
        forbiddenFiles: [],
        steps: [],
        acceptanceCriteria: ["Fails validation."],
        verificationCommands: ["pnpm test"],
        documentationUpdates: [],
        notes: [],
      }),
      /Dependency validation failed/,
    );

    assert.rejects(
      () => readFile(join(directory, ".tasks", "0001-depends-on-missing.md"), "utf8"),
      /ENOENT/,
    );
  });
});

test("createTask avoids overwriting existing task file", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    await createTask(directory, ".tasks", {
      title: "Example Task",
      mode: "mvp",
      lane: "implementation",
      scope: [],
      risk: "low",
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "First creation.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: [],
      forbiddenFiles: [],
      steps: [],
      acceptanceCriteria: ["Works."],
      verificationCommands: ["pnpm test"],
      documentationUpdates: [],
      notes: [],
    });
    const originalContent = await readFile(join(directory, ".tasks", "0001-example-task.md"), "utf8");

    await assert.rejects(
      () => createTask(directory, ".tasks", {
        title: "Example Task",
        mode: "mvp",
        lane: "implementation",
        scope: [],
        risk: "low",
        parallel: false,
        dependsOn: [],
        tags: [],
        goal: "Second creation.",
        contextFiles: ["AGENTS.md"],
        allowedFiles: [],
        forbiddenFiles: [],
        steps: [],
        acceptanceCriteria: ["Works."],
        verificationCommands: ["pnpm test"],
        documentationUpdates: [],
        notes: [],
      }),
      /Task file already exists/,
    );
    assert.equal(await readFile(join(directory, ".tasks", "0001-example-task.md"), "utf8"), originalContent);
    assert.deepEqual(await readdir(join(directory, ".tasks")), ["0001-example-task.md"]);
  });
});

test("createTask validates rendered task before writing", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(
      join(directory, ".agentic", "config.json"),
      JSON.stringify({}),
      "utf8",
    );

    await assert.rejects(
      () => createTask(directory, ".tasks", {
        title: "Bad Task",
        mode: "mvp",
        lane: "implementation",
        scope: [],
        risk: "low",
        parallel: false,
        dependsOn: [],
        tags: [],
        goal: "",
        contextFiles: [],
        allowedFiles: [],
        forbiddenFiles: [],
        steps: [],
        acceptanceCriteria: [],
        verificationCommands: [],
        documentationUpdates: [],
        notes: [],
      }),
      /Rendered task validation failed/,
    );

    assert.rejects(
      () => readFile(join(directory, ".tasks", "0001-bad-task.md"), "utf8"),
      /ENOENT/,
    );
  });
});

test("createTask rejects an allowed child inside a forbidden parent before writing", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");

    await assert.rejects(
      () => createTask(directory, ".tasks", {
        title: "Scoped Internal App Change",
        mode: "product",
        lane: "implementation",
        scope: ["tasks"],
        risk: "medium",
        parallel: false,
        dependsOn: [],
        tags: [],
        goal: "Create a narrowly scoped task contract.",
        contextFiles: ["AGENTS.md"],
        allowedFiles: ["internal/app/asset/**"],
        forbiddenFiles: ["internal/app/**"],
        steps: ["Implement the change."],
        acceptanceCriteria: ["The narrow allowlist is preserved."],
        verificationCommands: ["pnpm test"],
        documentationUpdates: [],
        notes: [],
      }),
      /Path contract validation failed before writing task.*positive allowedFiles already bounds edits.*remove or narrow the broad forbidden parent/s,
    );
    await assert.rejects(
      () => readFile(join(directory, ".tasks", "0001-scoped-internal-app-change.md"), "utf8"),
      /ENOENT/,
    );
  });
});

test("createTask rejects interior and repeated leading dot segments before writing", async () => {
  const invalidPatterns = [
    { kind: "allowed", pattern: "src/./file.ts" },
    { kind: "allowed", pattern: "././src/file.ts" },
    { kind: "forbidden", pattern: "src/./file.ts" },
    { kind: "forbidden", pattern: "././src/file.ts" },
  ] as const;

  for (const [index, entry] of invalidPatterns.entries()) {
    await withTempDirectory(async (directory) => {
      await mkdir(join(directory, ".agentic"), { recursive: true });
      await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");
      const title = `Invalid Dot Scope ${index}`;
      const taskFile = join(directory, ".tasks", buildTaskFileName("0001", title));

      await assert.rejects(
        () => createTask(directory, ".tasks", {
          title,
          mode: "mvp",
          lane: "implementation",
          scope: ["tasks"],
          risk: "low",
          parallel: false,
          dependsOn: [],
          tags: [],
          goal: "Reject malformed path patterns without rewriting them.",
          contextFiles: ["AGENTS.md"],
          allowedFiles: entry.kind === "allowed" ? [entry.pattern] : ["docs/**"],
          forbiddenFiles: entry.kind === "forbidden" ? [entry.pattern] : [],
          steps: ["Run task creation preflight."],
          acceptanceCriteria: ["No task file is written for a malformed pattern."],
          verificationCommands: ["pnpm test"],
          documentationUpdates: [],
          notes: [],
        }),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.match(error.message, /Path contract validation failed before writing task/);
          assert.ok(error.message.includes(`${entry.kind} pattern ${JSON.stringify(entry.pattern)}`));
          return true;
        },
      );

      await assert.rejects(() => readFile(taskFile, "utf8"), { code: "ENOENT" });
    });
  }

  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({}), "utf8");
    const commandSentinel = join(directory, "verification-command-ran");
    await createTask(directory, ".tasks", {
      title: "Valid Scope Does Not Execute Checks",
      mode: "mvp",
      lane: "implementation",
      scope: ["tasks"],
      risk: "low",
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "Task creation validates metadata without running declared commands.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/file.ts"],
      forbiddenFiles: [],
      steps: ["Create the task contract."],
      acceptanceCriteria: ["The verification command has not run."],
      verificationCommands: [`touch ${commandSentinel}`],
      documentationUpdates: [],
      notes: [],
    });
    await assert.rejects(() => readFile(commandSentinel, "utf8"), { code: "ENOENT" });
  });
});

test("createTask refuses to allocate ids while task lock exists", async () => {
  await withTempDirectory(async (directory) => {
    await createStaleTaskLock(directory, ".tasks");

    await assert.rejects(
      () => createTask(directory, ".tasks", {
        title: "Locked Task",
        mode: "mvp",
        lane: "implementation",
        scope: ["cli"],
        risk: "low",
        parallel: false,
        dependsOn: [],
        tags: [],
        goal: "Should not write while locked.",
        contextFiles: ["AGENTS.md"],
        allowedFiles: ["src/cli/index.ts"],
        forbiddenFiles: [],
        steps: [],
        acceptanceCriteria: ["Fails cleanly."],
        verificationCommands: ["pnpm test"],
        documentationUpdates: [],
        notes: [],
      }),
      /Task lock exists/,
    );

    assert.rejects(
      () => readFile(join(directory, ".tasks", "0001-locked-task.md"), "utf8"),
      /ENOENT/,
    );
  });
});

test("archiveTask moves a done task to archive directory", async () => {
  await withTempDirectory(async (directory) => {
    const taskPath = join(directory, ".tasks", "0001-done-task.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      id: "0001",
      title: "Done Task",
      state: "done",
      owner: "archive",
    });

    const result = await archiveTask(directory, ".tasks", "0001");

    assert.equal(result.taskId, "0001");
    assert.equal(result.archivePath, ".tasks/archive/0001-done-task.md");
    assert.rejects(
      () => readFile(taskPath),
      /ENOENT/,
    );
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "archive", "0001-done-task.md")),
    );
  });
});

test("archiveTask uses the shared task mutation lock", async () => {
  await withTempDirectory(async (directory) => {
    const taskPath = join(directory, ".tasks", "0001-done-task.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      id: "0001",
      title: "Done Task",
      state: "done",
      owner: "archive",
    });
    await createStaleTaskLock(directory, ".tasks");

    await assert.rejects(
      () => archiveTask(directory, ".tasks", "0001"),
      /Task lock exists:.*malformed/,
    );
    assert.doesNotReject(() => readFile(taskPath));
  });
});

test("archiveTask refuses to archive non-terminal tasks", async () => {
  await withTempDirectory(async (directory) => {
    const states: Array<"todo" | "blocked"> = [
      "todo", "blocked",
    ];

    for (const state of states) {
      await writeTaskFile(
        join(directory, ".tasks", `0010-${state}-task.md`),
        { ...TASK, id: "0010", title: `${state} Task`, state },
      );

      await assert.rejects(
        () => archiveTask(directory, ".tasks", "0010"),
        /only done or canceled tasks can be archived/,
      );

      await rm(join(directory, ".tasks", `0010-${state}-task.md`), { force: true });
    }
  });
});

test("archiveTask supports canceled tasks and preserves bytes with ID dependents", async () => {
  await withTempDirectory(async (directory) => {
    const canceledPath = join(directory, ".tasks", "0010-canceled-task.md");
    await writeTaskFile(canceledPath, {
      ...TASK,
      id: "0010",
      title: "Canceled Task",
      state: "canceled",
      owner: "archive",
      contextFiles: [".tasks/0010-canceled-task.md"],
    });
    await writeTaskFile(join(directory, ".tasks", "0011-dependent-task.md"), {
      ...TASK,
      id: "0011",
      title: "Dependent Task",
      dependsOn: ["0010"],
    });
    const before = await readFile(canceledPath);
    const preview = await previewArchiveTask(directory, ".tasks", "0010");

    assert.equal(preview.state, "canceled");
    assert.equal(preview.canArchive, true);
    assert.deepEqual(preview.dependents.map((dependent) => dependent.id), ["0011"]);
    const result = await archiveTask(directory, ".tasks", "0010");

    assert.equal(result.archivePath, ".tasks/archive/0010-canceled-task.md");
    assert.deepEqual(await readFile(join(directory, result.archivePath)), before);
    const archived = await listArchivedTaskFiles(directory);
    assert.equal(archived.find((file) => file.task.id === "0010")?.task.state, "canceled");
    assert.equal(validateTaskDependencies(await listTaskFiles(directory), archived).length, 0);
  });
});

test("archive preview blocks live literal task-path references before mutation", async () => {
  await withTempDirectory(async (directory) => {
    const taskPath = join(directory, ".tasks", "0001-done-task.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      id: "0001",
      title: "Done Task",
      state: "done",
      owner: "archive",
    });
    await writeTaskFile(join(directory, ".tasks", "0002-active-task.md"), {
      ...TASK,
      id: "0002",
      title: "Active Task",
      contextFiles: [".tasks/0001-done-task.md"],
    });
    const before = await readFile(taskPath, "utf8");

    const preview = await previewArchiveTasks(directory, ".tasks", ["0001"]);
    assert.equal(preview.plans[0]?.canArchive, false);
    assert.match(preview.plans[0]?.blockers.join("\n") ?? "", /0002-active-task\.md/);
    await assert.rejects(
      () => archiveTask(directory, ".tasks", "0001"),
      /cannot be archived safely.*literal reference/s,
    );
    assert.equal(await readFile(taskPath, "utf8"), before);
    assert.deepEqual((await readdir(join(directory, ".tasks"))).sort(), ["0001-done-task.md", "0002-active-task.md"]);
  });
});

test("archive preview scans no-Git source, immutable history, and binary references", async () => {
  await withTempDirectory(async (directory) => {
    const taskPath = join(directory, ".tasks", "0001-done-task.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      id: "0001",
      title: "Done Task",
      state: "done",
      owner: "archive",
    });
    await mkdir(join(directory, "src"), { recursive: true });
    await mkdir(join(directory, "docs", "releases"), { recursive: true });
    const literal = ".tasks/0001-done-task.md";
    await writeFile(join(directory, "src", "fixture.ts"), `const taskPath = ${JSON.stringify(literal)};\n`, "utf8");
    await writeFile(join(directory, "docs", "releases", "history.md"), `Historical note: ${literal}\n`, "utf8");
    await writeFile(
      join(directory, "src", "fixture.bin"),
      Buffer.concat([Buffer.from([0xff, 0x00]), Buffer.from(`${literal}\n`)]),
    );

    const preview = await previewArchiveTask(directory, ".tasks", "0001");
    assert.equal(preview.canArchive, false);
    assert.ok(preview.references.some((reference) => reference.path === "src/fixture.ts" && reference.kind === "tracked-text"));
    assert.ok(preview.references.some((reference) => reference.path === "docs/releases/history.md" && reference.kind === "immutable-history"));
    assert.ok(preview.references.some((reference) => reference.path === "src/fixture.bin" && reference.kind === "tracked-text"));
    assert.match(preview.blockers.join("\n"), /src\/fixture\.bin/);
  });
});

test("archive --all blocks candidate-to-candidate literal references", async () => {
  await withTempDirectory(async (directory) => {
    const firstPath = join(directory, ".tasks", "0001-done-first.md");
    const secondPath = join(directory, ".tasks", "0002-done-second.md");
    await writeTaskFile(firstPath, {
      ...TASK,
      id: "0001",
      title: "Done First",
      state: "done",
      owner: "archive",
      contextFiles: [".tasks/0002-done-second.md"],
    });
    await writeTaskFile(secondPath, {
      ...TASK,
      id: "0002",
      title: "Done Second",
      state: "done",
      owner: "archive",
    });

    const preview = await previewArchiveTasks(directory, ".tasks");
    assert.equal(preview.plans.find((plan) => plan.taskId === "0001")?.canArchive, true);
    const secondPlan = preview.plans.find((plan) => plan.taskId === "0002");
    assert.equal(secondPlan?.canArchive, false);
    assert.match(secondPlan?.blockers.join("\n") ?? "", /0001-done-first\.md/);

    const result = await archiveAllTasks(directory, ".tasks");
    assert.deepEqual(result.archived.map((entry) => entry.taskId), ["0001"]);
    assert.deepEqual(result.skipped.map((entry) => entry.taskId), ["0002"]);
  });
});

test("archive --all moves multiple terminal tasks in a Git checkout", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(join(directory, ".tasks", "0001-done-first.md"), {
      ...TASK,
      id: "0001",
      title: "Done First",
      state: "done",
      owner: "archive",
    });
    await writeTaskFile(join(directory, ".tasks", "0002-canceled-second.md"), {
      ...TASK,
      id: "0002",
      title: "Canceled Second",
      state: "canceled",
      owner: "archive",
    });
    await execFileAsync("git", ["init", "-q"], { cwd: directory });
    await execFileAsync("git", ["add", "."], { cwd: directory });
    await execFileAsync("git", [
      "-c", "user.name=APK Test",
      "-c", "user.email=apk-test@example.invalid",
      "commit", "-qm", "fixture",
    ], { cwd: directory });

    const result = await archiveAllTasks(directory, ".tasks");
    assert.deepEqual(result.archived.map((entry) => entry.taskId), ["0001", "0002"]);
    assert.equal(result.skipped.length, 0);
    assert.doesNotReject(() => readFile(join(directory, ".tasks", "archive", "0001-done-first.md")));
    assert.doesNotReject(() => readFile(join(directory, ".tasks", "archive", "0002-canceled-second.md")));
  });
});

test("archiveTask refuses to archive task that does not exist", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });

    await assert.rejects(
      () => archiveTask(directory, ".tasks", "9999"),
      /Task file not found/,
    );
  });
});

test("archiveAllTasks moves all done tasks to archive", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(
      join(directory, ".tasks", "0001-done-one.md"),
      { ...TASK, id: "0001", title: "Done One", state: "done", owner: "archive" },
    );
    await writeTaskFile(
      join(directory, ".tasks", "0002-done-two.md"),
      { ...TASK, id: "0002", title: "Done Two", state: "done", owner: "archive" },
    );
    await writeTaskFile(
      join(directory, ".tasks", "0003-todo-task.md"),
      { ...TASK, id: "0003", title: "Todo Task", state: "todo" },
    );

    const result = await archiveAllTasks(directory, ".tasks");

    assert.equal(result.archived.length, 2);
    assert.ok(result.archived.some((a) => a.taskId === "0001"));
    assert.ok(result.archived.some((a) => a.taskId === "0002"));
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "0003-todo-task.md")),
    );
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "archive", "0001-done-one.md")),
    );
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "archive", "0002-done-two.md")),
    );
  });
});

test("archiveAllTasks skips unsafe literal references without partial guessing", async () => {
  await withTempDirectory(async (directory) => {
    const unsafePath = join(directory, ".tasks", "0001-done-unsafe.md");
    const safePath = join(directory, ".tasks", "0002-canceled-safe.md");
    await writeTaskFile(unsafePath, {
      ...TASK,
      id: "0001",
      title: "Unsafe Done",
      state: "done",
      owner: "archive",
    });
    await writeTaskFile(safePath, {
      ...TASK,
      id: "0002",
      title: "Safe Canceled",
      state: "canceled",
      owner: "archive",
    });
    await writeTaskFile(join(directory, ".tasks", "0003-active-task.md"), {
      ...TASK,
      id: "0003",
      title: "Active Task",
      contextFiles: [".tasks/0001-done-unsafe.md"],
    });

    const result = await archiveAllTasks(directory, ".tasks");

    assert.deepEqual(result.archived.map((entry) => entry.taskId), ["0002"]);
    assert.deepEqual(result.skipped.map((entry) => entry.taskId), ["0001"]);
    assert.match(result.skipped[0]?.blockers.join("\n") ?? "", /0003-active-task\.md/);
    assert.doesNotReject(() => readFile(unsafePath));
    assert.doesNotReject(() => readFile(join(directory, ".tasks", "archive", "0002-canceled-safe.md")));
  });
});

test("archive preview and apply skip archive path collisions consistently", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(
      join(directory, ".tasks", "0001-done-task.md"),
      { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    );
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    await writeFile(
      join(directory, ".tasks", "archive", "0001-done-task.md"),
      "existing",
      "utf8",
    );

    const preview = await previewArchiveTask(directory, ".tasks", "0001");
    assert.equal(preview.canArchive, false);
    assert.match(preview.blockers.join("\n"), /Archive path already exists/);
    const result = await archiveAllTasks(directory, ".tasks");
    assert.deepEqual(result.archived, []);
    assert.deepEqual(result.skipped.map((entry) => entry.taskId), ["0001"]);
    assert.doesNotReject(
      () => readFile(join(directory, ".tasks", "0001-done-task.md")),
    );
  });
});

test("archive preview reports malformed unrelated archive files as a blocker", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(
      join(directory, ".tasks", "0001-done-task.md"),
      { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    );
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    await writeFile(join(directory, ".tasks", "archive", "9999-malformed.md"), "not a task", "utf8");

    const preview = await previewArchiveTask(directory, ".tasks", "0001");
    assert.equal(preview.canArchive, false);
    assert.match(preview.blockers.join("\n"), /cannot parse existing archive files/);
    assert.doesNotReject(() => readFile(join(directory, ".tasks", "0001-done-task.md")));
  });
});

test("selectNextTask considers archived done tasks as completed dependencies", async () => {
  await withTempDirectory(async (_directory) => {
    const archivedTask: ProjectTaskFile = {
      path: ".tasks/archive/0001-done-task.md",
      task: { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    };

    const activeTasks: ProjectTaskFile[] = [
      {
        path: ".tasks/0002-waiting-task.md",
        task: { ...TASK, id: "0002", title: "Waiting Task", dependsOn: ["0001"] },
      },
    ];

    const selection = selectNextTask(activeTasks, [archivedTask]);

    assert.equal(selection?.task.id, "0002");
  });
});

test("selectNextTask keeps todo task blocked when archived dep is missing", () => {
  const activeTasks: ProjectTaskFile[] = [
    {
      path: ".tasks/0002-waiting-task.md",
      task: { ...TASK, id: "0002", title: "Waiting Task", dependsOn: ["0001"] },
    },
  ];

  const selection = selectNextTask(activeTasks, []);

  assert.equal(selection, undefined);
});

test("validateTaskDependencies accepts archived done tasks as valid dependencies", () => {
  const archivedFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/archive/0001-done-task.md",
      task: { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    },
  ];

  const activeFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/0002-waiting-task.md",
      task: { ...TASK, id: "0002", title: "Waiting Task", dependsOn: ["0001"] },
    },
  ];

  const issues = validateTaskDependencies(activeFiles, archivedFiles);

  assert.equal(issues.length, 0);
});

test("listArchivedTaskFiles reads task files from archive directory", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(
      join(directory, ".tasks", "archive", "0001-done-task.md"),
      { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    );
    await writeTaskFile(
      join(directory, ".tasks", "archive", "0002-done-task.md"),
      { ...TASK, id: "0002", title: "Done Task Two", state: "done", owner: "archive" },
    );
    await writeTaskFile(
      join(directory, ".tasks", "0003-todo-task.md"),
      { ...TASK, id: "0003", title: "Todo Task", state: "todo" },
    );

    const archived = await listArchivedTaskFiles(directory);
    const active = await listTaskFiles(directory);

    assert.equal(archived.length, 2);
    assert.equal(active.length, 1);
    assert.equal(archived[0].task.id, "0001");
    assert.equal(archived[1].task.id, "0002");
  });
});

test("allTaskFiles combines active and archived tasks", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(
      join(directory, ".tasks", "archive", "0001-done-task.md"),
      { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    );
    await writeTaskFile(
      join(directory, ".tasks", "0003-todo-task.md"),
      { ...TASK, id: "0003", title: "Todo Task", state: "todo" },
    );

    const all = await allTaskFiles(directory);

    assert.equal(all.length, 2);
    assert.equal(all[0].task.id, "0001");
    assert.equal(all[1].task.id, "0003");
  });
});

test("findTaskFile resolves archived task files", async () => {
  await withTempDirectory(async (directory) => {
    await writeTaskFile(
      join(directory, ".tasks", "archive", "0001-done-task.md"),
      { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    );

    const path = await findTaskFile(directory, "0001");

    assert.match(path, /archive/);
  });
});

test("buildTaskDeps shows archived prerequisites", () => {
  const activeFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/0002-target-task.md",
      task: { ...TASK, id: "0002", title: "Target Task", dependsOn: ["0001"] },
    },
  ];

  const archivedFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/archive/0001-done-task.md",
      task: { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    },
  ];

  const result = buildTaskDeps(activeFiles, "0002", ".tasks/0002-target-task.md", archivedFiles);

  assert.ok(result);
  assert.equal(result!.prerequisites.length, 1);
  assert.equal(result!.prerequisites[0].id, "0001");
  assert.equal(result!.prerequisites[0].archived, true);
  assert.equal(result!.prerequisites[0].state, "done");
});

test("findTaskDependents includes archived dependents", () => {
  const activeFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/archive/0001-done-task.md",
      task: { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive", dependsOn: [] },
    },
  ];

  const archivedFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/archive/0000-done-dep.md",
      task: { ...TASK, id: "0000", title: "Done Dep", state: "done", owner: "archive", dependsOn: [] },
    },
  ];

  const dependents = findTaskDependents(activeFiles, "0001", archivedFiles);

  assert.equal(dependents.length, 0);
});

test("renderTaskDeps shows archived tag for archived prerequisites", () => {
  const result = {
    id: "0003",
    title: "Target",
    state: "todo" as const,
    path: ".tasks/0003-target.md",
    prerequisites: [
      { id: "0001", title: "Archived Base", state: "done" as const, archived: true },
      { id: "0002", title: "Active Prereq", state: "doing" as const, archived: false },
    ],
    dependents: [
      { id: "0004", title: "Archived Child", state: "done" as const, archived: true },
    ],
    missingDeps: [],
    cycleIssues: [],
  };

  const output = renderTaskDeps(result);

  assert.match(output, /- 0001 \[done\] \(archived\) Archived Base/);
  assert.match(output, /- 0002 \[doing\] Active Prereq/);
  assert.match(output, /- 0004 \[done\] \(archived\) Archived Child/);
});

test("nextTaskId includes archived tasks in id sequence", () => {
  const activeFiles: ProjectTaskFile[] = [];
  const archivedFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/archive/0005-done-task.md",
      task: { ...TASK, id: "0005", title: "Done Task", state: "done", owner: "archive" },
    },
  ];

  assert.equal(nextTaskId(activeFiles, archivedFiles), "0006");
});

// Regression tests for task 0046 review findings

test("buildTaskDeps resolves archived target task", () => {
  const activeFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/0002-active-task.md",
      task: { ...TASK, id: "0002", title: "Active Task", dependsOn: ["0001"] },
    },
  ];

  const archivedFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/archive/0001-done-task.md",
      task: { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive", dependsOn: [] },
    },
  ];

  const result = buildTaskDeps(activeFiles, "0001", ".tasks/archive/0001-done-task.md", archivedFiles);

  assert.ok(result, "buildTaskDeps should resolve archived target task");
  assert.equal(result!.id, "0001");
  assert.equal(result!.title, "Done Task");
  assert.equal(result!.state, "done");
  assert.equal(result!.dependents.length, 1);
  assert.equal(result!.dependents[0].id, "0002");
});

test("buildTaskDeps shows archived prerequisites for archived target", () => {
  const activeFiles: ProjectTaskFile[] = [];

  const archivedFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/archive/0001-base-task.md",
      task: { ...TASK, id: "0001", title: "Base Task", state: "done", owner: "archive", dependsOn: [] },
    },
    {
      path: ".tasks/archive/0002-target-task.md",
      task: { ...TASK, id: "0002", title: "Target Task", state: "done", owner: "archive", dependsOn: ["0001"] },
    },
  ];

  const result = buildTaskDeps(activeFiles, "0002", ".tasks/archive/0002-target-task.md", archivedFiles);

  assert.ok(result);
  assert.equal(result!.prerequisites.length, 1);
  assert.equal(result!.prerequisites[0].id, "0001");
  assert.equal(result!.prerequisites[0].archived, true);
});

test("validateTaskDependencies accepts active task depending on archived done task", () => {
  const archivedFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/archive/0001-done-task.md",
      task: { ...TASK, id: "0001", title: "Done Task", state: "done", owner: "archive" },
    },
  ];

  const activeFiles: ProjectTaskFile[] = [
    {
      path: ".tasks/0002-waiting-task.md",
      task: { ...TASK, id: "0002", title: "Waiting Task", dependsOn: ["0001"] },
    },
  ];

  const issues = validateTaskDependencies(activeFiles, archivedFiles);

  assert.equal(issues.length, 0, "Should have no issues for active task depending on archived done task");
});

test("bounded lifecycle reason normalization separates storage from display", () => {
  const short = "short reason";
  assert.equal(normalizeReasonText(short), short);
  assert.equal(summarizeReasonText(short), short);

  const exactly160 = "a".repeat(160);
  assert.equal(normalizeReasonText(exactly160).length, 160);
  assert.equal(summarizeReasonText(exactly160), exactly160);

  const d161 = "b".repeat(161);
  assert.equal(normalizeReasonText(d161).length, 161);
  const summary = summarizeReasonText(d161);
  assert.equal(summary.length, 160);
  assert.ok(summary.endsWith("…"), "compact summary must indicate truncation");

  const nearMax = "c".repeat(REASON_STORAGE_LIMIT - 1);
  assert.equal(normalizeReasonText(nearMax).length, REASON_STORAGE_LIMIT - 1);

  const overMax = "d".repeat(REASON_STORAGE_LIMIT + 500);
  assert.equal(normalizeReasonText(overMax).length, REASON_STORAGE_LIMIT);

  const multiline = "line one\n\n  line two\t line three  ";
  assert.equal(normalizeReasonText(multiline), "line one line two line three");

  const emoji = "🙂".repeat(4);
  assert.equal(normalizeReasonText(emoji, 5), "🙂🙂");
  assert.equal(Buffer.from(normalizeReasonText(emoji, 5), "utf8").toString("utf8"), "🙂🙂");
});

test("block stores the full bounded transition reason in task notes", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const reason = "R".repeat(400);
    await blockTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason });

    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));
    assert.equal(task.state, "blocked");
    assert.equal(task.notes.at(-1), `block: ${reason}`);
    assert.ok(task.notes.at(-1)!.length > 160);
    assert.equal(task.notes[0], TASK.notes[0]);

    const huge = "H".repeat(REASON_STORAGE_LIMIT + 1000);
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await blockTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: huge });
    const bounded = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));
    const stored = bounded.task.notes.at(-1)!;
    assert.equal(stored, `block: ${"H".repeat(REASON_STORAGE_LIMIT)}`);
  });
});

test("cancel stores the full bounded transition reason in task notes", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const reason = "cancel ".repeat(60).trim();
    await cancelTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason });

    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));
    assert.equal(task.state, "canceled");
    assert.equal(task.notes.at(-1), `cancel: ${reason}`);
    assert.ok(task.notes.at(-1)!.length > 160);
  });
});

test("release and block keep bounded full reasons in the runtime run log", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const releaseReason = "release " + "x".repeat(400);
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: releaseReason });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const blockReason = "block " + "y".repeat(400);
    await blockTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: blockReason });

    const runs = (await readRunLog(directory)).filter((event) => event.task === "0007");
    const release = runs.find((event) => event.event === "release");
    const block = runs.find((event) => event.event === "block");
    assert.equal(release?.reason, releaseReason);
    assert.equal(block?.reason, blockReason);
    assert.ok((release?.reason ?? "").length > 160);
    assert.ok((block?.reason ?? "").length > 160);

    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const huge = "Z".repeat(REASON_STORAGE_LIMIT + 1000);
    await blockTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: huge });
    const boundedRuns = (await readRunLog(directory)).filter((event) => event.task === "0007" && event.event === "block");
    assert.equal(boundedRuns.at(-1)?.reason, "Z".repeat(REASON_STORAGE_LIMIT));
  });
});

test("legacy short lifecycle reasons remain unchanged and readable", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await blockTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: "waiting on dependency" });
    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));
    assert.equal(task.notes.at(-1), "block: waiting on dependency");
    assert.ok(REASON_DISPLAY_LIMIT < REASON_STORAGE_LIMIT);
  });
});

interface DecisionHarness {
  directory: string;
  changedFile: string;
}

interface DecisionRepoOptions {
  risk?: ProjectTask["risk"];
  resources?: {
    models: unknown[];
    harnesses: unknown[];
    workers: unknown[];
  };
  frontierRuns?: number;
}

async function setupDecisionRepo(
  directory: string,
  options: DecisionRepoOptions = {},
): Promise<DecisionHarness> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
  if (options.resources || options.frontierRuns) {
    await mkdir(join(directory, ".agentic"), { recursive: true });
  }
  if (options.resources) {
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({ resources: options.resources }), "utf8");
  }
  for (let index = 1; index <= (options.frontierRuns ?? 0); index += 1) {
    const runDirectory = join(directory, ".agentic", "sessions", "work", "0007", `frontier-run-${index}`);
    await mkdir(runDirectory, { recursive: true });
    await writeFile(join(runDirectory, "metadata.json"), JSON.stringify({
      protocol: "apk-worker-v1",
      taskId: "0007",
      runId: `frontier-run-${index}`,
      owner: "codex-reviewer",
      resourceId: "frontier-review",
      role: "review",
      packageHash: "fixture",
    }), "utf8");
    await writeFile(join(runDirectory, "activation.json"), JSON.stringify({
      protocol: "apk-worker-v1",
      taskId: "0007",
      runId: `frontier-run-${index}`,
      packageHash: "fixture",
      activatedAt: "2026-10-05T00:00:00.000Z",
    }), "utf8");
  }
  await writeTaskFile(join(directory, ".tasks", "0007-decision-task.md"), {
    ...TASK,
    state: "todo",
    owner: "none",
    risk: options.risk ?? "medium",
    tags: [...TASK.tags, "large"],
    dependsOn: [],
    allowedFiles: [
      "src/core/tasks/**",
      ...(options.resources ? [".agentic/config.json"] : []),
      ...(options.frontierRuns ? [".agentic/sessions/**"] : []),
    ],
    forbiddenFiles: [],
    verificationCommands: ["pass"],
  });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "codex-owner", developer: "alice", platform: "codex", model: "gpt-5" });
  await registerAgent(directory, { id: "codex-reviewer", developer: "bob", platform: "codex", model: "gpt-5" });
  await registerAgent(directory, { id: "codex-recorder", developer: "carol", platform: "codex", model: "gpt-5" });
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
  const changedFile = join(directory, "src", "core", "tasks", "changed.ts");
  await writeFile(changedFile, "export const version = 1;\n", "utf8");
  return { directory, changedFile };
}

for (const [risk, maximum] of [["medium", 8], ["critical", 10]] as const) {
  test(`a current passing review on the final ${risk} budget pass is accepted`, async () => {
    await withTempDirectory(async (directory) => {
      await setupDecisionRepo(directory, { risk });
      const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
      const verification = await verifyTask({ ...options, owner: "codex-owner", runCommand: async () => 0 });
      for (let index = 1; index < maximum; index += 1) {
        await recordTaskReview({
          ...options,
          reviewer: "codex-reviewer",
          outcome: "changes_requested",
          findings: [`Finding ${index}.`],
          implementationRunId: verification.runId,
        });
      }
      await recordTaskReview({
        ...options,
        reviewer: "codex-reviewer",
        outcome: "pass",
        implementationRunId: verification.runId,
      });
      const gate = await evaluateTaskCompletionGate(options);
      assert.equal(gate.passed, true);
      assert.equal(gate.review.budget?.maxReviewPasses, maximum);
      assert.equal(gate.review.budget?.passesUsed, maximum);
      assert.equal(gate.review.budget?.exhausted, true);
      assert.equal(gate.review.outcome, "pass");
      assert.ok(!gate.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
      await assert.rejects(
        () => recordTaskReview({
          ...options,
          reviewer: "codex-reviewer",
          outcome: "pass",
          implementationRunId: verification.runId,
        }),
        /Review budget exhausted/,
      );
    });
  });
}

test("the gate blocks a current pass recorded after the total review budget overrun", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    const verification = await verifyTask({ ...options, owner: "codex-owner", runCommand: async () => 0 });
    const candidate = await captureTaskCompletionCandidate(options);
    for (let index = 1; index <= 9; index += 1) {
      await appendTaskEvidence(directory, {
        taskId: "0007",
        runId: `overrun-review-${index}`,
        agent: "codex-reviewer",
        gateEligible: true,
        type: "review",
        result: index === 9 ? "pass" : "changes_requested",
        subject: candidate.subject,
        reviewer: "codex-reviewer",
        implementationRunId: verification.runId,
        summary: index === 9 ? "Independent review passed." : `Finding ${index}.`,
      });
    }
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.review.budget?.passesUsed, 9);
    assert.equal(gate.review.outcome, "pass");
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Review budget overrun")));
  });
});

test("the gate counts task-bound frontier review passes and activated runs", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory, {
      resources: {
        models: [{ id: "frontier-model", roles: ["review"] }],
        harnesses: [{ id: "frontier-harness", sessionIsolation: true, workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "frontier-review",
          modelId: "frontier-model",
          harnessId: "frontier-harness",
          location: "remote",
          billingMode: "subscription",
          costClass: "scarce-frontier",
          availability: "available",
          capacity: 1,
          capabilities: { roles: ["review"], workerProtocols: ["apk-worker-v1"] },
        }],
      },
      frontierRuns: 1,
    });
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    const verification = await verifyTask({ ...options, owner: "codex-owner", runCommand: async () => 0 });
    await recordTaskReview({
      ...options,
      reviewer: "codex-reviewer",
      outcome: "changes_requested",
      implementationRunId: verification.runId,
      resourceId: "frontier-review",
    });
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.review.budget?.maxReviewPasses, 8);
    assert.equal(gate.review.budget?.passesUsed, 1);
    assert.equal(gate.review.budget?.frontierPassesUsed, 1);
    assert.equal(gate.review.budget?.maxFrontierReviewPasses, 1);
    assert.equal(gate.review.budget?.frontierRunsUsed, 1);
    assert.equal(gate.review.budget?.maxFrontierRuns, 1);
    assert.equal(gate.review.budget?.frontierExhausted, true);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Frontier review budget exhausted")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Frontier run budget exhausted")));
  });
});

test("malformed activated frontier metadata is counted conservatively", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory, {
      resources: {
        models: [{ id: "frontier-model", roles: ["review"] }],
        harnesses: [{ id: "frontier-harness", sessionIsolation: true, workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "frontier-review",
          modelId: "frontier-model",
          harnessId: "frontier-harness",
          location: "remote",
          billingMode: "subscription",
          costClass: "scarce-frontier",
          availability: "available",
          capacity: 1,
          capabilities: { roles: ["review"], workerProtocols: ["apk-worker-v1"] },
        }],
      },
      frontierRuns: 1,
    });
    const metadataPath = join(directory, ".agentic", "sessions", "work", "0007", "frontier-run-1", "metadata.json");
    const metadata = JSON.parse(await readFile(metadataPath, "utf8")) as Record<string, unknown>;
    delete metadata.resourceId;
    await writeFile(metadataPath, `${JSON.stringify(metadata)}\n`, "utf8");

    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.review.budget?.frontierRunsUsed, 1);
    assert.equal(gate.review.budget?.frontierExhausted, true);
  });
});

test("frontier review history keeps its recorded cost when the registry changes", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory, {
      resources: {
        models: [{ id: "frontier-model", roles: ["review"] }],
        harnesses: [{ id: "frontier-harness", sessionIsolation: true, workerProtocols: ["apk-worker-v1"] }],
        workers: [{
          id: "frontier-review",
          modelId: "frontier-model",
          harnessId: "frontier-harness",
          location: "remote",
          billingMode: "subscription",
          costClass: "scarce-frontier",
          availability: "available",
          capacity: 1,
          capabilities: { roles: ["review"], workerProtocols: ["apk-worker-v1"] },
        }],
      },
    });
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    const verification = await verifyTask({ ...options, owner: "codex-owner", runCommand: async () => 0 });
    await recordTaskReview({
      ...options,
      reviewer: "codex-reviewer",
      outcome: "changes_requested",
      implementationRunId: verification.runId,
      resourceId: "frontier-review",
    });
    const configPath = join(directory, ".agentic", "config.json");
    const config = JSON.parse(await readFile(configPath, "utf8")) as { resources: { workers: Array<{ costClass: string }> } };
    config.resources.workers[0].costClass = "cheap";
    await writeFile(configPath, `${JSON.stringify(config)}\n`, "utf8");
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.review.budget?.frontierPassesUsed, 1);
  });
});

// Operator assertions below are isolated test fixtures, never repository authorization.
for (const staleDecision of ["grant-review-passes", "accept-current", "changes-required"] as const) {
  test(`current operator grant wins over stale ${staleDecision} history`, async () => {
    await withTempDirectory(async (directory) => {
      const repo = await setupDecisionRepo(directory);
      const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
      const oldVerification = await verifyTask({ ...options, owner: "codex-owner", runCommand: async () => 0 });
      for (let index = 0; index < 2; index += 1) {
        await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "changes_requested", implementationRunId: oldVerification.runId });
      }
      const historical = await recordTaskHumanDecision({
        ...options, recorder: "codex-recorder", actor: "fixture-operator", decision: staleDecision,
        reason: "Fixture assertion for the earlier candidate.",
        ...(staleDecision === "grant-review-passes" ? { reviewBudgetGrant: 2 } : {}),
      });
      await writeFile(repo.changedFile, "export const version = 2;\n", "utf8");
      await verifyTask({ ...options, owner: "codex-owner", runCommand: async () => 0 });
      const current = await recordTaskHumanDecision({
        ...options, recorder: "codex-recorder", actor: "fixture-operator", decision: "grant-review-passes",
        reason: "Fixture assertion granting one pass to this candidate.", reviewBudgetGrant: 1,
      });
      const gate = await evaluateTaskCompletionGate(options);
      assert.equal(gate.review.decision?.evidenceId, current.evidence.id);
      assert.equal(gate.review.decision?.freshness, "current");
      assert.equal(gate.review.budget?.grantedPasses, 1);
      assert.equal(gate.review.budget?.effectiveMaxReviewPasses, 9);
      assert.equal(gate.review.budget?.passesUsed, 2, "stale review history remains counted and is not reset for the new candidate");
      assert.equal(gate.review.budget?.exhausted, false);
      assert.equal(gate.passed, false, "a grant cannot replace current independent review");
      assert.ok(!gate.blockers.some((blocker) => /Human decision changes-required/.test(blocker)));
      const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
      assert.equal(provenance.evidence.find((record) => record.id === current.evidence.id)?.freshness, "current");
      assert.equal(provenance.evidence.find((record) => record.id === historical.evidence.id)?.freshness, "stale");
      assert.equal((await listTaskHumanDecisions(directory, "0007")).length, 2);
    });
  });
}

for (const equalTimes of [false, true]) {
  test(`current operator decisions use deterministic ${equalTimes ? "ID tie-breaking" : "chronological ordering"}`, async () => {
    await withTempDirectory(async (directory) => {
      await setupDecisionRepo(directory);
      const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
      const { subject } = await captureTaskCompletionCandidate(options);
      // Append newest first to prove file order cannot select the older decision.
      for (const [id, time, decision] of [
        ["decision-z", "2026-10-03T10:00:02.000Z", "changes-required"],
        ["decision-a", equalTimes ? "2026-10-03T10:00:02.000Z" : "2026-10-03T10:00:01.000Z", "grant-review-passes"],
      ] as const) {
        await appendTaskEvidence(directory, {
          id, time, taskId: "0007", runId: id, agent: "codex-recorder", gateEligible: true,
          type: "human-decision", result: decision === "changes-required" ? "changes_requested" : "pass", subject, decision, actor: "fixture-operator",
          trustModel: "operator-asserted", ...(decision === "grant-review-passes" ? { reviewBudgetGrant: 1 } : {}),
        });
      }
      const gate = await evaluateTaskCompletionGate(options);
      assert.equal(gate.review.decision?.evidenceId, "decision-z");
      assert.equal(gate.review.decision?.decision, "changes-required");
      assert.equal(gate.review.budget?.grantedPasses, 1);
      assert.ok(gate.blockers.some((blocker) => blocker.includes("Human decision changes-required")));
    });
  });
}

test("invalid operator acceptance cannot supersede a bounded current grant", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    const grant = await recordTaskHumanDecision({
      ...options, recorder: "codex-recorder", actor: "fixture-operator", decision: "grant-review-passes",
      reason: "Fixture grants two passes.", reviewBudgetGrant: 2,
    });
    await assert.rejects(appendTaskEvidence(directory, {
      taskId: "0007", runId: "legacy-acceptance", agent: "codex-recorder", gateEligible: true,
      type: "human-decision", result: "pass", subject: grant.evidence.subject,
      time: "2099-01-01T00:00:00.000Z", decision: "accept-current", actor: "fixture-operator",
      trustModel: "operator-asserted",
    }), /Evidence.resolvedBlocker must be review-budget-exhausted/);
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.review.decision?.decision, "grant-review-passes");
    assert.equal(gate.review.budget?.grantedPasses, 2);
    assert.equal(gate.passed, false);
    assert.doesNotMatch(gate.review.reason, /resolved by human decision/);
  });
});

test("current structured acceptance supersedes grants while preserving hard blockers", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    const verification = await verifyTask({ ...options, owner: "codex-owner", runCommand: async () => 1 });
    for (let index = 0; index < 2; index += 1) {
      await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "changes_requested", implementationRunId: verification.runId });
    }
    await recordTaskHumanDecision({
      ...options, recorder: "codex-recorder", actor: "fixture-operator", decision: "grant-review-passes",
      reason: "Fixture grants two passes.", reviewBudgetGrant: 2,
    });
    const accepted = await recordTaskHumanDecision({
      ...options, recorder: "codex-recorder", actor: "fixture-operator", decision: "accept-current",
      reason: "Fixture accepts the exhausted review condition only.",
    });
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.review.decision?.evidenceId, accepted.evidence.id);
    assert.equal(gate.review.budget?.grantedPasses, 0);
    assert.equal(gate.review.budget?.effectiveMaxReviewPasses, 8);
    assert.equal(gate.review.budget?.passesUsed, 2);
    assert.equal(gate.passed, false);
    assert.match(gate.review.reason, /resolved by human decision/);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Required verification check check-1 is fail")));
    assert.ok(!gate.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
  });
});

test("stale changes-required stays visible without blocking a current independent pass", async () => {
  await withTempDirectory(async (directory) => {
    const repo = await setupDecisionRepo(directory);
    const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
    await recordTaskHumanDecision({
      ...options, recorder: "codex-recorder", actor: "fixture-operator", decision: "changes-required",
      reason: "Fixture requested changes to the old candidate.",
    });
    await writeFile(repo.changedFile, "export const version = 2;\n", "utf8");
    const verification = await verifyTask({ ...options, owner: "codex-owner", runCommand: async () => 0 });
    await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "pass", implementationRunId: verification.runId });
    const gate = await evaluateTaskCompletionGate(options);
    assert.equal(gate.review.decision?.decision, "changes-required");
    assert.equal(gate.review.decision?.freshness, "stale");
    assert.equal(gate.passed, true);
    assert.doesNotMatch(gate.review.reason, /resolved by human decision/);
  });
});

test("accept-current resolves only review-budget exhaustion for the bound candidate", async () => {
  await withTempDirectory(async (directory) => {
    const repo = await setupDecisionRepo(directory);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true);
    for (let index = 1; index <= 8; index += 1) {
      await recordTaskReview({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        reviewer: "codex-reviewer",
        outcome: "changes_requested",
        findings: [`Finding ${index}.`],
        implementationRunId: verification.runId,
      });
    }
    const blocked = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(blocked.passed, false);
    assert.ok(blocked.review.budget?.exhausted);
    assert.ok(blocked.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
    assert.equal(blocked.review.decision, undefined);

    const decision = await recordTaskHumanDecision({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      recorder: "codex-recorder",
      actor: "repo-operator",
      decision: "accept-current",
      reason: "Operator accepts the reviewed candidate after exhausted review budget.",
    });
    assert.equal(decision.evidence.decision, "accept-current");
    assert.equal(decision.evidence.actor, "repo-operator");
    assert.equal(decision.evidence.trustModel, "operator-asserted");
    assert.equal(decision.evidence.resolvedBlocker, "review-budget-exhausted");
    assert.ok(decision.gateEligible);

    const resolved = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(resolved.passed, true);
    assert.ok(resolved.review.decision);
    assert.equal(resolved.review.decision?.decision, "accept-current");
    assert.equal(resolved.review.decision?.actor, "repo-operator");
    assert.equal(resolved.review.decision?.freshness, "current");
    assert.match(resolved.review.reason, /resolved by human decision/);
    assert.ok((await listTaskHumanDecisions(directory, "0007")).length === 1);

    // Candidate mutation makes the decision stale and non-resolving.
    await writeFile(repo.changedFile, "export const version = 2;\n", "utf8");
    const staleDecisionGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(staleDecisionGate.passed, false);
    assert.ok(staleDecisionGate.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
    assert.equal(staleDecisionGate.review.decision?.freshness, "stale");
    assert.match(staleDecisionGate.review.decision?.reason ?? "", /subject differs|belongs/);
  });
});

test("accept-current cannot bypass failed deterministic verification", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const failing = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 1,
    });
    assert.equal(failing.passed, false);
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "changes_requested",
      findings: ["Boundary not covered."],
      implementationRunId: failing.runId,
    });
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "changes_requested",
      findings: ["Boundary still not covered."],
      implementationRunId: failing.runId,
    });
    await recordTaskHumanDecision({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      recorder: "codex-recorder",
      actor: "repo-operator",
      decision: "accept-current",
      reason: "Operator attempted acceptance.",
    });
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Required verification check check-1 is fail")));
    assert.ok(!gate.passed);
    assert.ok(gate.blockers.every((blocker) => !blocker.includes("Review budget exhausted")));
  });
});

test("accept-current on a scope-violated candidate records no gate-eligible resolution", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    for (let index = 1; index <= 8; index += 1) {
      await recordTaskReview({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        reviewer: "codex-reviewer",
        outcome: "changes_requested",
        findings: [`Finding ${index}.`],
        implementationRunId: verification.runId,
      });
    }
    const before = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.ok(before.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
    await writeFile(join(directory, "out-of-scope.md"), "outside\n", "utf8");
    const decision = await recordTaskHumanDecision({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      recorder: "codex-recorder",
      actor: "repo-operator",
      decision: "accept-current",
      reason: "Operator accepts despite the violation.",
    });
    assert.equal(decision.gateEligible, false);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
    assert.ok(gate.blockers.some((blocker) => blocker.startsWith("Scope violation:")));
    assert.equal(gate.review.decision, undefined);
  });
});

test("accept-attribution runs checks for explicitly approved intervening commits", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const outsidePath = join(directory, "urgent-hotfix.md");
    await writeFile(outsidePath, "urgent work\n", "utf8");
    await execFileAsync("git", ["add", "urgent-hotfix.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "urgent hotfix"], { cwd: directory });
    const acceptedCommit = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();

    const before = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(before.passed, false);
    assert.ok(before.blockers.some((blocker) => blocker.startsWith("Scope violation:")));

    const decision = await recordTaskHumanDecision({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      recorder: "codex-recorder",
      actor: "fixture-operator",
      decision: "accept-attribution",
      acceptedCommits: [acceptedCommit],
      reason: "Urgent hotfix was explicitly approved as an intervening commit.",
    });
    assert.equal(decision.gateEligible, true);
    assert.deepEqual(decision.evidence.acceptedCommits, [acceptedCommit]);

    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    assert.equal(verification.passed, true, verification.diagnostics.join("; "));
    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "pass",
      implementationRunId: verification.runId,
    });
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, gate.blockers.join("; "));
    assert.ok(gate.evidenceIds.includes(decision.evidence.id));
    assert.equal(gate.comparisonKnown, true);

    await writeFile(join(directory, "new-unapproved.md"), "unapproved\n", "utf8");
    const stale = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(stale.passed, false);
    assert.ok(stale.blockers.some((blocker) => blocker.startsWith("Scope violation:")));
    assert.ok(!stale.evidenceIds.includes(decision.evidence.id));
  });
});

test("accept-attribution does not let an approved path hide a later unapproved commit", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    await writeFile(join(directory, "foo.md"), "approved version\n", "utf8");
    await execFileAsync("git", ["add", "foo.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "first foo change"], { cwd: directory });
    const approved = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await writeFile(join(directory, "foo.md"), "later unapproved version\n", "utf8");
    await execFileAsync("git", ["add", "foo.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "second foo change"], { cwd: directory });

    await assert.rejects(
      () => recordTaskHumanDecision({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        recorder: "codex-recorder",
        actor: "fixture-operator",
        decision: "accept-attribution",
        acceptedCommits: [approved],
        reason: "Only the named first commit was approved.",
      }),
      /Unapproved commit|divide ownership|does not cover disputed paths/i,
    );
  });
});

test("accept-attribution retains a transient forbidden create and delete as blockers", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    await writeFile(join(directory, "approved.md"), "approved\n", "utf8");
    await execFileAsync("git", ["add", "approved.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "approved unrelated change"], { cwd: directory });
    const approved = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await writeFile(join(directory, "forbidden.txt"), "secret\n", "utf8");
    await execFileAsync("git", ["add", "forbidden.txt"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "transient forbidden create"], { cwd: directory });
    await rm(join(directory, "forbidden.txt"));
    await execFileAsync("git", ["add", "--all", "forbidden.txt"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "transient forbidden delete"], { cwd: directory });

    await assert.rejects(
      () => recordTaskHumanDecision({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        recorder: "codex-recorder",
        actor: "fixture-operator",
        decision: "accept-attribution",
        acceptedCommits: [approved],
        reason: "A reverted forbidden history remains unresolved.",
      }),
      /Unapproved commit.*forbidden\.txt/i,
    );
  });
});

test("accept-attribution rejects a partial commit list and self-authorization", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    await writeFile(join(directory, "urgent-hotfix-1.md"), "one\n", "utf8");
    await execFileAsync("git", ["add", "urgent-hotfix-1.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "urgent one"], { cwd: directory });
    const firstCommit = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await writeFile(join(directory, "urgent-hotfix-2.md"), "two\n", "utf8");
    await execFileAsync("git", ["add", "urgent-hotfix-2.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "urgent two"], { cwd: directory });

    await assert.rejects(
      () => recordTaskHumanDecision({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        recorder: "codex-recorder",
        actor: "fixture-operator",
        decision: "accept-attribution",
        acceptedCommits: [firstCommit],
        reason: "The incomplete approval must fail closed.",
      }),
      /does not cover disputed paths/,
    );
    await assert.rejects(
      () => recordTaskHumanDecision({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        recorder: "codex-owner",
        actor: "codex-owner",
        decision: "accept-attribution",
        acceptedCommits: [firstCommit],
        reason: "The implementation owner cannot self-authorize.",
      }),
      /distinct from the recording agent/,
    );
  });
});

test("accept-attribution rejects side-branch commits and forged self-authored evidence", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const baseBranch = (await execFileAsync("git", ["branch", "--show-current"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["checkout", "--quiet", "-b", "urgent-side"], { cwd: directory });
    await writeFile(join(directory, "urgent-side.md"), "side branch\n", "utf8");
    await execFileAsync("git", ["add", "urgent-side.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "urgent side"], { cwd: directory });
    await execFileAsync("git", ["checkout", "--quiet", baseBranch], { cwd: directory });
    await writeFile(join(directory, "urgent-side.md"), "side branch\n", "utf8");
    await execFileAsync("git", ["add", "urgent-side.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "main work"], { cwd: directory });
    const mainCommit = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    await execFileAsync("git", ["merge", "--quiet", "--no-ff", "urgent-side", "-m", "merge urgent side"], { cwd: directory });

    await assert.rejects(
      () => recordTaskHumanDecision({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        recorder: "codex-recorder",
        actor: "fixture-operator",
        decision: "accept-attribution",
        acceptedCommits: [mainCommit],
        reason: "Overlapping side-branch and merge attribution must fail closed.",
      }),
      /merge history|side-branch/i,
    );
  });

  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const outsidePath = join(directory, "urgent-forged.md");
    await writeFile(outsidePath, "forged\n", "utf8");
    await execFileAsync("git", ["add", "urgent-forged.md"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "urgent forged"], { cwd: directory });
    const acceptedCommit = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const taskPath = await findTaskFile(directory, "0007", ".tasks");
    const { task } = await loadTaskFile(taskPath);
    const baseline = await readTaskBaseline(directory, "0007");
    const snapshot = await captureTaskScope({ rootDirectory: directory, task, taskPath, baseline });
    const captured = await captureTaskEvidenceSubject(
      directory,
      task,
      snapshot.changedFiles,
      baseline,
      { allowUnresolvedLineage: true },
    );
    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "forged-attribution-decision",
      agent: "codex-recorder",
      gateEligible: true,
      type: "human-decision",
      result: "pass",
      subject: { ...captured, baselineId: baseline?.baselineId ?? captured.baselineId },
      decision: "accept-attribution",
      actor: "codex-recorder",
      resolvedBlocker: "scope-attribution",
      acceptedCommits: [acceptedCommit],
      trustModel: "operator-asserted",
      summary: "Forged self-authored attribution must not resolve the gate.",
    });
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.startsWith("Scope violation:")));
  });
});

test("grant-review-passes extends the budget once and exhausts again after one more pass", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    for (let index = 1; index <= 8; index += 1) {
      await recordTaskReview({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        reviewer: "codex-reviewer",
        outcome: "changes_requested",
        findings: [`Finding ${index}.`],
        implementationRunId: verification.runId,
      });
    }
    const exhausted = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.ok(exhausted.review.budget?.exhausted);

    await recordTaskHumanDecision({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      recorder: "codex-recorder",
      actor: "repo-operator",
      decision: "grant-review-passes",
      reason: "Operator grants one more review pass.",
      reviewBudgetGrant: 1,
    });
    const granted = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(granted.review.budget?.exhausted, false);
    assert.equal(granted.review.budget?.grantedPasses, 1);
    assert.equal(granted.review.budget?.effectiveMaxReviewPasses, 9);
    assert.ok(granted.blockers.some((blocker) => blocker.includes("Independent review is changes_requested")));
    assert.ok(granted.blockers.every((blocker) => !blocker.includes("Review budget exhausted")));

    await recordTaskReview({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      reviewer: "codex-reviewer",
      outcome: "changes_requested",
      implementationRunId: verification.runId,
    });
    const consumed = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(consumed.review.budget?.exhausted, true);
    assert.equal(consumed.review.budget?.grantedPasses, 1);
    assert.ok(consumed.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
  });
});

test("changes-required decisions never satisfy the gate", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "codex-owner",
      runCommand: async () => 0,
    });
    for (let index = 1; index <= 8; index += 1) {
      await recordTaskReview({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        reviewer: "codex-reviewer",
        outcome: "changes_requested",
        findings: [`Finding ${index}.`],
        implementationRunId: verification.runId,
      });
    }
    await recordTaskHumanDecision({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      recorder: "codex-recorder",
      actor: "repo-operator",
      decision: "changes-required",
      reason: "Operator requires the boundary fix first.",
    });
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, false);
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Independent review is changes_requested")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Human decision changes-required")));
    assert.ok(gate.blockers.some((blocker) => blocker.includes("Review budget exhausted")));
    assert.equal(gate.review.decision?.decision, "changes-required");
  });
});

test("human decision recording enforces the operator trust boundary and cancel routes to cancellation", async () => {
  await withTempDirectory(async (directory) => {
    await setupDecisionRepo(directory);
    const decisionOptions = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      recorder: "codex-recorder",
      actor: "codex-recorder",
      decision: "accept-current" as const,
      reason: "Agent self-authorizing attempt.",
    };
    await assert.rejects(
      () => recordTaskHumanDecision(decisionOptions),
      /cannot authorize itself/,
    );
    await assert.rejects(
      () => recordTaskHumanDecision({
        ...decisionOptions,
        actor: "repo-operator",
        reason: "",
      }),
      /non-empty decision reason/,
    );
    await assert.rejects(
      () => recordTaskHumanDecision({
        ...decisionOptions,
        actor: "repo-operator",
        reason: "no explicit operator decision exists",
        reviewBudgetGrant: 1,
      }),
      /only valid for grant-review-passes/,
    );

    // Agenda gate never synthesizes a decision when the operator has not communicated one.
    const noDecision = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(noDecision.review.decision, undefined);
    assert.ok((await listTaskHumanDecisions(directory, "0007")).length === 0);
  });
});

test("review prompt presents spec and engineering axes with a conservative overall rule", () => {
  const prompt = renderTaskReviewPrompt({
    task: TASK,
    reviewer: "codex-reviewer",
    subject: {
      taskId: TASK.id,
      repository: "git",
      baselineId: "baseline:test",
      candidateId: "candidate:test",
      worktreeId: "worktree:test",
    },
    changedFiles: ["src/core/tasks/changed.ts"],
  });

  assert.match(prompt, /Spec correctness:/);
  assert.match(prompt, /Engineering quality:/);
  assert.match(prompt, /label each finding with the axis/);
  assert.match(prompt, /Disclose coverage explicitly/i);
  assert.match(prompt, /Report one Overall outcome, and keep it conservative/i);
  assert.match(prompt, /if either axis requires changes or fails, the Overall outcome cannot be pass/i);
  assert.match(prompt, /a matter of taste is not an invented blocker/i);
  assert.match(prompt, /Submit one Overall outcome: pass, changes_requested, or fail\./);
  assert.match(prompt, /do not continue implementation work/);
  assert.match(prompt, /Green tests alone are not correctness proof/);
  assert.match(prompt, /candidate-bound, registered, gate-eligible verification evidence/);
  assert.match(prompt, /Stale, failed, missing, or untrusted evidence cannot be reused/);
  assert.match(prompt, /Do not automatically rerun the full suite/);
  assert.match(prompt, /fresh review context; do not inherit the implementation conversation/);
});

async function archiveGitFixture(directory: string, taskDirectory = ".tasks"): Promise<string> {
  await execFileAsync("git", ["init", "--quiet"], { cwd: directory });
  await execFileAsync("git", ["config", "user.name", "Archive fixture"], { cwd: directory });
  await execFileAsync("git", ["config", "user.email", "archive@example.invalid"], { cwd: directory });
  const source = `${taskDirectory}/0001-done.md`;
  await writeTaskFile(join(directory, source), { ...TASK, id: "0001", state: "done", owner: "fixture", dependsOn: [] });
  await execFileAsync("git", ["add", "--", source], { cwd: directory });
  await execFileAsync("git", ["commit", "-qm", "terminal fixture"], { cwd: directory });
  return source;
}

test("archive Git safety honors effective repository, info, global and nested ignores without index writes", async () => {
  for (const kind of ["repository", "info", "global", "nested", "ineffective-negation"]) {
    await withTempDirectory(async (directory) => {
      const source = await archiveGitFixture(directory);
      const bytes = await readFile(join(directory, source));
      const rule = kind === "nested" ? "archive/\n" : ".tasks/archive/\n";
      const ignoreFile = kind === "info" ? ".git/info/exclude" : kind === "global" ? ".git/global-ignore" : kind === "nested" ? ".tasks/.gitignore" : ".gitignore";
      await writeFile(join(directory, ignoreFile), rule + (kind === "ineffective-negation" ? "!.tasks/archive/0001-done.md\n" : ""));
      if (kind === "global") await execFileAsync("git", ["config", "core.excludesFile", join(directory, ignoreFile)], { cwd: directory });
      const index = await readFile(join(directory, ".git/index"));
      const plan = await previewArchiveTask(directory, ".tasks", "0001");
      assert.equal(plan.canArchive, false, kind);
      assert.match(plan.blockers.join("\n"), /Archive destination.*ignored by/);
      assert.ok(plan.blockers.join("\n").includes(ignoreFile), kind);
      await assert.rejects(() => archiveTask(directory, ".tasks", "0001"), /ignored by/);
      assert.deepEqual(await readFile(join(directory, source)), bytes);
      assert.deepEqual(await readFile(join(directory, ".git/index")), index);
      assert.deepEqual((await archiveAllTasks(directory, ".tasks")).archived, []);
    });
  }
});

test("archive Git safety permits valid negation and preserves a custom Unicode archive in a fresh clone", async () => {
  await withTempDirectory(async (directory) => {
    const taskDirectory = "tasks space-雪";
    const source = await archiveGitFixture(directory, taskDirectory);
    const bytes = await readFile(join(directory, source));
    await writeFile(join(directory, ".gitignore"), `${taskDirectory}/archive/*\n!${taskDirectory}/archive/0001-done.md\n`);
    assert.equal((await previewArchiveTask(directory, taskDirectory, "0001")).canArchive, true);
    const result = await archiveTask(directory, taskDirectory, "0001");
    await execFileAsync("git", ["add", "--", taskDirectory, ".gitignore"], { cwd: directory });
    await execFileAsync("git", ["commit", "-qm", "archive"], { cwd: directory });
    await withTempDirectory(async (clone) => {
      await execFileAsync("git", ["clone", "--quiet", "--", directory, clone]);
      assert.deepEqual(await readFile(join(clone, result.archivePath)), bytes);
      await assert.rejects(() => readFile(join(clone, source)), /ENOENT/);
    });
  });
});

test("archive --all deterministically skips ignored destinations and rechecks changed ignore rules", async () => {
  await withTempDirectory(async (directory) => {
    const source = await archiveGitFixture(directory);
    await writeTaskFile(join(directory, ".tasks/0002-safe.md"), { ...TASK, id: "0002", state: "canceled", dependsOn: [] });
    assert.equal((await previewArchiveTask(directory, ".tasks", "0001")).canArchive, true);
    await writeFile(join(directory, ".gitignore"), ".tasks/archive/0001-*\n");
    await assert.rejects(() => archiveTask(directory, ".tasks", "0001"), /ignored by/);
    const result = await archiveAllTasks(directory, ".tasks");
    assert.deepEqual(result.archived.map((entry) => entry.taskId), ["0002"]);
    assert.deepEqual(result.skipped.map((entry) => entry.taskId), ["0001"]);
    assert.ok(await readFile(join(directory, source)));
  });
});

test("archive Git inspection distinguishes non-Git, failed inspection, NUL paths and unavailable Git", async () => {
  await withTempDirectory(async (directory) => {
    const destination = ".tasks/archive/0001-done.md";
    assert.equal((await inspectArchiveGitSafety(directory, [destination])).get(destination)?.status, "non-git");
    await writeFile(join(directory, ".git"), "gitdir: /nonexistent-apk-archive-fixture\n");
    assert.equal((await inspectArchiveGitSafety(directory, [destination])).get(destination)?.status, "unknown");
    assert.equal((await inspectArchiveGitSafety(directory, ["bad\0path"])).get("bad\0path")?.status, "unknown");
    const originalPath = process.env.PATH;
    try {
      process.env.PATH = directory;
      assert.equal((await inspectArchiveGitSafety(directory, [destination])).get(destination)?.status, "unknown");
    } finally {
      process.env.PATH = originalPath;
    }
  });
});

test("archive Git inspection handles linked worktrees and NUL-delimited newline paths", async () => {
  await withTempDirectory(async (directory) => {
    await archiveGitFixture(directory);
    const linked = join(directory, "linked");
    await execFileAsync("git", ["worktree", "add", "--quiet", "--detach", linked], { cwd: directory });
    await writeFile(join(directory, ".git/info/exclude"), ".tasks/archive/\n");
    const path = ".tasks/archive/newline\n雪.md";
    assert.equal((await inspectArchiveGitSafety(linked, [path])).get(path)?.status, "ignored");
  });
});

test("archive rolls back earlier moves when effective ignores change immediately before a later move", async () => {
  await withTempDirectory(async (directory) => {
    const source = await archiveGitFixture(directory);
    await writeTaskFile(join(directory, ".tasks/0002-second.md"), { ...TASK, id: "0002", state: "done", owner: "fixture", dependsOn: [] });
    const bin = join(directory, ".git/bin");
    await mkdir(bin);
    const realGit = (await execFileAsync("which", ["git"])).stdout.trim();
    const wrapper = join(bin, "git");
    await writeFile(wrapper, `#!${process.execPath}\nconst {readFileSync,writeFileSync}=require('node:fs');
const {spawnSync}=require('node:child_process');
const counter=${JSON.stringify(join(directory, ".git/check-count"))};
if(process.argv[2]==='check-ignore') {
  let n=0;try{n=Number(readFileSync(counter,'utf8'));}catch{}
  writeFileSync(counter,String(++n));
  if(n===6) writeFileSync(${JSON.stringify(join(directory, ".gitignore"))},'.tasks/archive/\\n');
}
const result=spawnSync(${JSON.stringify(realGit)},process.argv.slice(2),{stdio:'inherit'});process.exit(result.status??1);\n`);
    await chmod(wrapper, 0o755);
    const index = await readFile(join(directory, ".git/index"));
    const originalPath = process.env.PATH;
    try {
      process.env.PATH = `${bin}:${originalPath}`;
      await assert.rejects(() => archiveAllTasks(directory, ".tasks"), /ignored by/);
    } finally { process.env.PATH = originalPath; }
    assert.ok(await readFile(join(directory, source)));
    assert.ok(await readFile(join(directory, ".tasks/0002-second.md")));
    assert.deepEqual(await readdir(join(directory, ".tasks/archive")), []);
    assert.deepEqual(await readFile(join(directory, ".git/index")), index);
  });
});

test("archive Git safety fails closed for unreadable global excludes and a damaged Git marker", async () => {
  await withTempDirectory(async (directory) => {
    const destination = ".tasks/archive/0001-done.md";
    await archiveGitFixture(directory);
    const excludes = join(directory, ".git/unreadable-ignore");
    await writeFile(excludes, ".tasks/archive/\n");
    await execFileAsync("git", ["config", "core.excludesFile", excludes], { cwd: directory });
    await chmod(excludes, 0);
    try {
      if (process.getuid?.() !== 0) {
        assert.equal((await inspectArchiveGitSafety(directory, [destination])).get(destination)?.status, "unknown");
        await assert.rejects(() => archiveTask(directory, ".tasks", "0001"), /Cannot establish archive Git safety/);
      }
    } finally { await chmod(excludes, 0o600); }
    await rm(join(directory, ".git"), { recursive: true });
    await mkdir(join(directory, ".git"));
    assert.equal((await inspectArchiveGitSafety(directory, [destination])).get(destination)?.status, "unknown");
  });
});


async function setupExternalAttributionRepo(directory: string, kind: "report" | "artifact" | "benchmark" | "live" | "ci" = "report") {
  const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
  await git("init", "--quiet");
  await git("config", "user.email", "fixture@example.test");
  await git("config", "user.name", "Attribution Fixture");
  await mkdir(join(directory, ".tasks"));
  await mkdir(join(directory, "src"));
  await writeFile(join(directory, ".gitignore"), ".agentic/\n");
  await writeTaskFile(join(directory, ".tasks/0007-external.md"), {
    ...TASK, state: "todo", owner: "none", risk: "low", tags: [], dependsOn: [],
    allowedFiles: ["src/**"], forbiddenFiles: ["secrets/**"], verificationCommands: [],
    verification: [
      { id: "automated", type: "automated", required: true, environment: "local", profile: "deterministic", command: "node --version" },
      { id: "observed", type: "manual", required: true, environment: kind === "live" || kind === "ci" ? kind : "local", profile: "report",
        ...(kind === "benchmark" ? {} : { instruction: "Observe the fixture." }),
        ...(kind === "artifact" ? { artifact: "fixture-report.json" } : {}),
        ...(kind === "benchmark" ? { type: "automated" as const, evidenceType: "benchmark" as const, command: "node --version" } : {}),
      },
    ],
  });
  await git("add", ".tasks/0007-external.md", ".gitignore");
  await git("commit", "--quiet", "-m", "initial fixture");
  await registerAgent(directory, { id: "owner", developer: "fixture", platform: "fixture", model: "fixture" });
  await registerAgent(directory, { id: "recorder", developer: "operator-fixture", platform: "fixture", model: "fixture" });
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner" });
  const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" };
  const record = () => recordManualVerification({ ...options, owner: "owner", checkId: "observed", result: "pass", evidence: "fixture://observed" });
  const foreign = async (path = "foreign.md") => {
    await writeFile(join(directory, path), "foreign committed work\n");
    await git("add", path); await git("commit", "--quiet", "-m", "foreign fixture work");
    return (await git("rev-parse", "HEAD")).stdout.trim();
  };
  const approve = (acceptedCommits: string[]) => recordTaskHumanDecision({ ...options, recorder: "recorder", actor: "fixture-operator", decision: "accept-attribution", acceptedCommits, reason: "Explicit temporary-fixture approval only." });
  return { options, record, foreign, approve, git };
}

test("external verification honors the same current attribution as automated verification", async () => {
  for (const kind of ["report", "artifact", "benchmark", "live", "ci"] as const) {
    await withTempDirectory(async (directory) => {
      const fixture = await setupExternalAttributionRepo(directory, kind);
      assert.equal((await fixture.record()).gateEligible, true, "clean scope remains supported without approval");
      const accepted = await fixture.foreign();
      assert.equal((await fixture.record()).gateEligible, false, "no approval cannot excuse disputed scope");
      const decision = await fixture.approve([accepted]);
      assert.equal(decision.gateEligible, true);
      const automated = await verifyTask({ ...fixture.options, owner: "owner", runCommand: async () => 0 });
      assert.equal(automated.checkResults.find((check) => check.id === "automated")?.status, "pass");
      const external = await fixture.record();
      assert.equal(external.gateEligible, true, kind);
      const gate = await evaluateTaskCompletionGate(fixture.options);
      assert.equal(gate.passed, true, gate.blockers.join("; "));
      assert.ok(gate.evidenceIds.includes(decision.evidence.id));
      await writeFile(join(directory, "foreign.md"), "unapproved dirty overlap\n");
      assert.equal((await fixture.record()).gateEligible, false, "approval cannot cover new dirty edits");
      await fixture.git("restore", "foreign.md");
      await writeFile(join(directory, "src/new.txt"), "new candidate\n");
      await fixture.git("add", "src/new.txt"); await fixture.git("commit", "--quiet", "-m", "new candidate");
      assert.equal((await fixture.record()).gateEligible, false, "old approval is stale even for an allowed later commit");
    });
  }
});

test("external verification rejects forged partial and self-authored attribution records", async () => {
  for (const forged of ["partial", "self"]) {
    await withTempDirectory(async (directory) => {
      const fixture = await setupExternalAttributionRepo(directory);
      const first = await fixture.foreign();
      const second = await fixture.foreign("second-foreign.md");
      const candidate = await captureTaskCompletionCandidate(fixture.options);
      await appendTaskEvidence(directory, {
        taskId: "0007", runId: `forged-${forged}`, agent: "recorder", gateEligible: true,
        type: "human-decision", result: "pass", subject: candidate.subject,
        decision: "accept-attribution", actor: forged === "self" ? "recorder" : "fixture-operator",
        trustModel: "operator-asserted", resolvedBlocker: "scope-attribution",
        acceptedCommits: forged === "partial" ? [first] : [first, second],
        summary: "Deliberately invalid test-fixture evidence.",
      });
      assert.equal((await fixture.record()).gateEligible, false, forged);
    });
  }
});

test("external verification recaptures the candidate after validating operator attribution", async () => {
  await withTempDirectory(async (directory) => {
    const fixture = await setupExternalAttributionRepo(directory);
    await fixture.approve([await fixture.foreign()]);
    const originalOpen = fsPromises.open;
    let mutated = false;
    // Use the real journal read as a deterministic barrier after initial candidate
    // capture. Keep the validator and filesystem results real; no timing sleeps.
    fsPromises.open = (async (...args: Parameters<typeof originalOpen>) => {
      const atApproval = new Error().stack?.includes("currentTaskAttributionApproval");
      const handle = await originalOpen(...args);
      if (atApproval && String(args[0]) === join(directory, ".agentic/evidence.jsonl")) {
        const read = handle.read.bind(handle);
        handle.read = (async (...input: Parameters<typeof read>) => {
          const result = await read(...input);
          if (!mutated) {
            mutated = true;
            await writeFile(join(directory, "src/race.txt"), "concurrent allowed change\n");
            await fixture.git("add", "src/race.txt");
            await fixture.git("commit", "--quiet", "-m", "concurrent fixture change");
          }
          return result;
        }) as typeof handle.read;
      }
      return handle;
    }) as typeof originalOpen;
    syncBuiltinESMExports();
    try {
      const result = await fixture.record().catch((error: unknown) => {
        assert.match(error instanceof Error ? error.message : String(error), /Git HEAD changed.*scope fails closed/);
        return undefined;
      });
      assert.equal(mutated, true, "the mutation barrier must actually run");
      if (result) assert.equal(result.gateEligible, false, "a different candidate cannot inherit approval");
    } finally {
      fsPromises.open = originalOpen;
      syncBuiltinESMExports();
    }
  });
});

test("external verification reloads contract and ownership during approved recapture", async () => {
  for (const kind of ["report", "artifact", "benchmark", "live", "ci"] as const) {
    for (const mutation of ["goal", "owner", "state", "allowed-file"]) {
      await withTempDirectory(async (directory) => {
        const fixture = await setupExternalAttributionRepo(directory, kind);
        await fixture.approve([await fixture.foreign()]);
        const originalOpen = fsPromises.open;
        let mutated = false;
        fsPromises.open = (async (...args: Parameters<typeof originalOpen>) => {
          const atApproval = new Error().stack?.includes("currentTaskAttributionApproval");
          const handle = await originalOpen(...args);
          if (!mutated && atApproval && String(args[0]) === join(directory, ".agentic/evidence.jsonl")) {
            mutated = true;
            if (mutation === "allowed-file") {
              await writeFile(join(directory, "src/race.txt"), "concurrent dirty change\n");
            } else {
              const taskPath = join(directory, ".tasks/0007-external.md");
              const markdown = await readFile(taskPath, "utf8");
              const changed = mutation === "goal"
                ? markdown.replace(TASK.goal, "Concurrent contract change.")
                : mutation === "owner"
                  ? markdown.replace("Owner: owner", "Owner: recorder")
                  : markdown.replace("State: doing", "State: blocked");
              assert.notEqual(changed, markdown, "the task mutation must change the fixture");
              await writeFile(taskPath, changed);
            }
          }
          return handle;
        }) as typeof originalOpen;
        syncBuiltinESMExports();
        try {
          const result = await fixture.record();
          assert.equal(mutated, true);
          assert.equal(result.gateEligible, false, `${kind}: ${mutation}`);
        } finally {
          fsPromises.open = originalOpen;
          syncBuiltinESMExports();
        }
      });
    }
  }
});

async function setupDiagnosticRepo(directory: string, count = 6) {
  const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
  await mkdir(directory, { recursive: true });
  await git("init", "--quiet");
  await git("config", "user.email", "snapshot@example.test");
  await git("config", "user.name", "Snapshot Fixture");
  await mkdir(join(directory, ".tasks"));
  await mkdir(join(directory, ".agentic"));
  await mkdir(join(directory, "src"));
  await writeFile(join(directory, ".gitignore"), ".agentic/\n");
  await writeFile(join(directory, ".agentic/config.json"), '{"schemaVersion":2}');
  await writeFile(join(directory, "src/owned.txt"), "initial\n");
  for (let i = 1; i <= count; i++) {
    const id = String(i).padStart(4, "0");
    await writeTaskFile(join(directory, `.tasks/${id}-snapshot.md`), {
      ...TASK, id, state: "todo", owner: "none", risk: "low", tags: [], dependsOn: [],
      allowedFiles: ["src/**"], forbiddenFiles: [], verificationCommands: ["node --version"], verification: undefined,
    });
  }
  await git("add", ".tasks", ".gitignore", "src/owned.txt");
  await git("commit", "--quiet", "-m", "snapshot fixture");
  await registerAgent(directory, { id: "snapshot-owner", platform: "fixture", model: "fixture" });
  const options = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0001", owner: "snapshot-owner" };
  await claimTask(options);
  assert.equal((await verifyTask({ ...options, runCommand: async () => 0 })).passed, true);
  return { options, git };
}

test("status treats an absent optional task archive as complete when recapturing publication churn", async () => {
  await withTempDirectory(async (directory) => {
    await setupDiagnosticRepo(directory, 1);
    await assert.rejects(stat(join(directory, ".tasks/archive")), { code: "ENOENT" });
    let calls = 0;
    await readStatusSnapshot(directory, ".tasks", async (snapshot) => {
      await allTaskFiles(directory, ".tasks", snapshot);
      const view = await summarizeStatus(directory, snapshot);
      if (++calls === 1) {
        const lock = join(directory, ".git/apk-lifecycle-publication.lock");
        await writeFile(lock, "");
        await unlink(lock);
      }
      return view;
    });
    assert.equal(calls, 2);
  });
});

test("status recapture discards stale bytes and never repeats mixed or incomplete authority failures", async () => {
  await withTempDirectory(async (directory) => {
    await setupDiagnosticRepo(directory, 1);
    const journal = join(directory, TASK_EVIDENCE_PATH);
    let calls = 0;
    const length = await readStatusSnapshot(directory, ".tasks", async (snapshot) => {
      const bytes = await snapshot.readBytes(directory, journal);
      if (++calls === 1) await appendFile(journal, "\n");
      return bytes.length;
    });
    assert.equal(calls, 2);
    assert.equal(length, (await readFile(journal)).length);

    calls = 0;
    await assert.rejects(readStatusSnapshot(directory, ".tasks", async (snapshot) => {
      calls++;
      await snapshot.lifecycleSources(directory);
      await appendFile(journal, "\n");
      await appendFile(join(directory, ".agentic/config.json"), "\n");
    }), /inputs changed during capture/);
    assert.equal(calls, 1);

    calls = 0;
    await assert.rejects(readStatusSnapshot(directory, ".tasks", async (snapshot) => {
      calls++;
      await snapshot.lifecycleSources(directory);
      await writeFile(join(directory, ".git/apk-lifecycle-removal.json"), "{");
    }), /source inventory is incomplete/);
    assert.equal(calls, 1);
  });
});

test("status and attention report incomplete authority and never discard known damage on lock churn", async () => {
  for (const bad of [".git/apk-lifecycle-removal.json", ".git/apk-lifecycle-preservation/invalid.json", ".agentic/evidence.jsonl"]) {
    await withTempDirectory(async (directory) => {
      await setupDiagnosticRepo(directory, 1);
      const path = join(directory, bad);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, "{", { mode: 0o600 });
      const warning = bad.startsWith(".git") ? /Lifecycle source discovery is incomplete/ : /gate unavailable/;
      assert.match((await summarizeStatus(directory)).warnings.join(" "), warning);
      assert.match((await buildAttentionView(directory, ".tasks")).diagnostics.join(" "), warning);
      let calls = 0;
      await assert.rejects(readStatusSnapshot(directory, ".tasks", async (snapshot) => {
        calls++;
        const summary = await summarizeStatus(directory, snapshot);
        await unlink(path);
        const lock = join(directory, ".tasks/.apk.lock");
        await writeFile(lock, "");
        await unlink(lock);
        return summary;
      }), /Diagnostic snapshot unavailable/);
      assert.equal(calls, 1, bad);
    });
  }
});

for (const [source, reason] of [
  [TASK_EVIDENCE_PATH, /evidence.*incomplete/i],
  [TASK_RECOVERIES_PATH, /recovery history is incomplete/i],
] as const) {
  test(`Live Gate and fresh diagnostic captures block incomplete linked ${source} without intervening commits`, async () => {
    await withTempDirectory(async (directory) => {
      const primary = join(directory, "primary"), linked = join(directory, "linked");
      const { options, git } = await setupDiagnosticRepo(primary, 1);
      await git("worktree", "add", "--detach", linked, "HEAD");
      await writeFile(join(primary, "src/owned.txt"), "verified change\n");
      assert.equal((await verifyTask({ ...options, runCommand: async () => 0 })).passed, true);
      assert.equal((await evaluateTaskCompletionGate(options)).passed, true);
      const journal = join(linked, source);
      await mkdir(dirname(journal), { recursive: true });
      let calls = 0;
      const view = await readStatusSnapshot(primary, ".tasks", async (snapshot) => {
        const summary = await summarizeStatus(primary, snapshot);
        if (++calls === 1) {
          assert.equal(summary.activeTasks[0].gate.status, "pass");
          await mkdir(journal);
        }
        return summary;
      });
      assert.equal(calls, 2);
      assert.equal(view.activeTasks[0].gate.status, "blocked");
      const gate = await evaluateTaskCompletionGate(options);
      assert.equal(gate.passed, false);
      assert.match(gate.blockers.join(" "), reason);
      const attention = await buildAttentionView(primary, ".tasks");
      assert.match(attention.items[0].blockers.join(" "), reason);
      assert.doesNotMatch(attention.items[0].nextAction, /mark done/i);
      await assert.rejects(doneTask(options), reason);
      await rm(journal, { recursive: true });
      assert.equal((await evaluateTaskCompletionGate(options)).passed, true);
      if (source === TASK_RECOVERIES_PATH) return;
      const baseline = join(linked, TASK_BASELINES_PATH);
      await mkdir(baseline);
      assert.equal((await evaluateTaskCompletionGate(options)).passed, false);
      await rm(baseline, { recursive: true });
      assert.equal((await evaluateTaskCompletionGate(options)).passed, true);
    });
  });
}

test("diagnostic snapshots share inventory journals registry and candidate without changing gate or provenance", async () => {
  await withTempDirectory(async (directory) => {
    const fixture = await setupDiagnosticRepo(directory);
    const template = (await readTaskEvidence(directory, "0001"))[0];
    await appendFile(join(directory, TASK_EVIDENCE_PATH), Array.from({ length: 1000 }, (_, index) => JSON.stringify({
      ...template, id: `unrelated-${index}`, taskId: "0099", subject: { ...template.subject, taskId: "0099" },
    })).join("\n") + "\n");
    const expectedGate = await evaluateTaskCompletionGate(fixture.options);
    const expectedProvenance = await buildTaskProvenance(directory, ".tasks", "0001");
    assert.equal(expectedGate.passed, true);
    await withDiagnosticSnapshot(directory, ".tasks", async (snapshot) => {
      const gate = await evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot });
      assert.deepEqual(gate, expectedGate);
      assert.deepEqual(await buildTaskProvenance(directory, ".tasks", "0001", snapshot), expectedProvenance);
      const records = await readTaskEvidence(directory, undefined, snapshot);
      assert.equal(records.length, 1001);
      assert.strictEqual(await readTaskEvidence(directory, undefined, snapshot), records);
      assert.ok(Object.isFrozen(records) && Object.isFrozen(records[0].subject));
      assert.deepEqual(await readTaskEvidence(directory, "0002", snapshot), []);
      const other = await evaluateTaskCompletionGate({ ...fixture.options, taskId: "0002", diagnosticSnapshot: snapshot });
      assert.equal(other.passed, false, "another task cannot consume task 0001 evidence");
      assert.equal(other.verification[0].result, "missing");
    });
    for (const project of [() => summarizeStatus(directory), () => buildAttentionView(directory, ".tasks")]) {
      const counts = new Map<string, number>();
      const originalRead = fsPromises.readFile, originalOpen = fsPromises.open;
      const observe = (path: unknown) => { const key = String(path); counts.set(key, (counts.get(key) ?? 0) + 1); };
      fsPromises.readFile = ((...args: Parameters<typeof readFile>) => { observe(args[0]); return originalRead(...args); }) as typeof readFile;
      fsPromises.open = ((...args: Parameters<typeof originalOpen>) => { observe(args[0]); return originalOpen(...args); }) as typeof originalOpen;
      syncBuiltinESMExports();
      try {
        await project();
        const taskReads = [...counts].filter(([path]) => path.includes("/.tasks/") && path.endsWith(".md"));
        assert.equal(taskReads.length, 6);
        assert.ok(taskReads.every(([, count]) => count === 1), JSON.stringify(taskReads));
        for (const path of [TASK_EVIDENCE_PATH, TASK_BASELINES_PATH, ".agentic/agents.jsonl", ".agentic/runs.jsonl"]) {
          assert.equal(counts.get(join(directory, path)), 1, path);
        }
        const shards = [...counts].filter(([path]) => /\/.agentic\/(agents|runs)\//.test(path));
        assert.ok(shards.length >= 2);
        assert.ok(shards.every(([, count]) => count === 1), JSON.stringify(shards));
      } finally {
        fsPromises.readFile = originalRead; fsPromises.open = originalOpen; syncBuiltinESMExports();
      }
    }
  });
});

test("diagnostic snapshots observe new evidence candidate and task content on the next invocation", async () => {
  await withTempDirectory(async (directory) => {
    const fixture = await setupDiagnosticRepo(directory, 1);
    const gate = () => withDiagnosticSnapshot(directory, ".tasks", (diagnosticSnapshot) => evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot }));
    const first = await gate();
    assert.equal(first.passed, true);
    const record = (await readTaskEvidence(directory, "0001"))[0];
    await appendTaskEvidence(directory, {
      taskId: "0001", runId: "new-failure", agent: "snapshot-owner", gateEligible: true,
      type: record.type, result: "fail", subject: first.subject, checkId: record.checkId, profile: record.profile,
      command: record.command,
    });
    const failed = await gate();
    assert.equal(failed.passed, false);
    assert.equal(failed.verification[0].result, "fail");
    await writeFile(join(directory, "src/owned.txt"), "next candidate\n");
    await fixture.git("add", "src/owned.txt"); await fixture.git("commit", "--quiet", "-m", "next candidate");
    const next = await gate();
    assert.notEqual(next.subject.headSha, first.subject.headSha);
    assert.notEqual(next.subject.candidateId, first.subject.candidateId);
    assert.equal(next.verification[0].freshness, "stale");
    const taskPath = join(directory, ".tasks/0001-snapshot.md");
    await writeFile(taskPath, (await readFile(taskPath, "utf8")).replace(TASK.goal, "New contract goal."));
    await withDiagnosticSnapshot(directory, ".tasks", async (snapshot) => {
      assert.equal((await loadTaskFile(taskPath, snapshot)).task.goal, "New contract goal.");
    });
    await rm(join(directory, TASK_EVIDENCE_PATH));
    await withDiagnosticSnapshot(directory, ".tasks", async (snapshot) => {
      assert.deepEqual(await readTaskEvidence(directory, undefined, snapshot), []);
      assert.equal((await evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot })).passed, false);
    });
    await writeFile(join(directory, TASK_EVIDENCE_PATH), "malformed journal\n");
    await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", (snapshot) => readTaskEvidence(directory, undefined, snapshot)), /Evidence line 1 must be valid JSON/);
    await writeFile(taskPath, "malformed task\n");
    const summary = await summarizeStatus(directory);
    assert.equal(summary.coverage?.inventoryComplete, false);
    assert.ok(summary.warnings.some((warning) => /inventory incomplete/.test(warning)));
  });
});

test("diagnostic snapshots reject concurrent journal registry task Git and already-dirty changes", async () => {
  for (const mutation of ["evidence", "baseline", "registry", "task", "git", "dirty", "index"]) {
    await withTempDirectory(async (directory) => {
      const fixture = await setupDiagnosticRepo(directory, 1);
      if (mutation === "dirty" || mutation === "index") await writeFile(join(directory, "src/owned.txt"), "dirty before\n");
      await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", async (snapshot) => {
        await readTaskEvidence(directory, undefined, snapshot);
        if (mutation === "evidence") await appendFile(join(directory, TASK_EVIDENCE_PATH), "\n");
        if (mutation === "baseline") await appendFile(join(directory, TASK_BASELINES_PATH), "\n");
        if (mutation === "registry") {
          const path = join(directory, ".agentic/agents/snapshot-owner.json");
          const record = JSON.parse(await readFile(path, "utf8")) as { model: string };
          record.model = "changed-during-capture"; await writeFile(path, JSON.stringify(record));
        }
        if (mutation === "task") {
          const path = join(directory, ".tasks/0001-snapshot.md");
          await writeFile(path, (await readFile(path, "utf8")).replace(TASK.goal, "Concurrent contract."));
        }
        if (mutation === "git") {
          await writeFile(join(directory, "src/owned.txt"), "concurrent commit\n");
          await fixture.git("add", "src/owned.txt"); await fixture.git("commit", "--quiet", "-m", "concurrent commit");
        }
        if (mutation === "dirty") await writeFile(join(directory, "src/owned.txt"), "dirty after\n");
        if (mutation === "index") await fixture.git("add", "src/owned.txt");
        return evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot });
      }), /Diagnostic snapshot unavailable: inputs changed during capture/, mutation);
    });
  }
});

test("diagnostic snapshots isolate linked worktrees and cannot be reused after their invocation", async () => {
  await withTempDirectory(async (directory) => {
    const primary = join(directory, "primary"), other = join(directory, "other");
    const fixture = await setupDiagnosticRepo(primary, 1);
    await fixture.git("worktree", "add", "--detach", other, "HEAD");
    await writeFile(join(other, "src/owned.txt"), "other worktree commit\n");
    await execFileAsync("git", ["add", "src/owned.txt"], { cwd: other });
    await execFileAsync("git", ["commit", "--quiet", "-m", "other worktree"], { cwd: other });
    let retained: TaskDiagnosticSnapshot | undefined;
    const first = await withDiagnosticSnapshot(primary, ".tasks", async (snapshot) => {
      retained = snapshot;
      await assert.rejects(captureTaskCompletionCandidate({ ...fixture.options, rootDirectory: other, diagnosticSnapshot: snapshot }), /repository or task-directory identity differs/);
      const path = join(primary, ".tasks/0001-snapshot.md");
      const bytes = await snapshot.readBytes(primary, path); bytes.fill(0);
      assert.notEqual((await snapshot.readBytes(primary, path))[0], 0, "stored bytes are not mutable through a returned Buffer");
      return captureTaskCompletionCandidate({ ...fixture.options, diagnosticSnapshot: snapshot });
    });
    assert.throws(() => retained!.memo(primary, "later", async () => 1), /invocation has already ended/);
    const second = await withDiagnosticSnapshot(other, ".tasks", (snapshot) => captureTaskCompletionCandidate({ ...fixture.options, rootDirectory: other, diagnosticSnapshot: snapshot }));
    assert.notEqual(second.subject.headSha, first.subject.headSha);
    assert.notEqual(second.subject.baselineId, first.subject.baselineId);
  });
});

test("diagnostic snapshots preserve unreadable evidence refusal and missing task inventory", async () => {
  await withTempDirectory(async (directory) => {
    const fixture = await setupDiagnosticRepo(directory, 1);
    const journal = join(directory, TASK_EVIDENCE_PATH);
    const original = fsPromises.readFile;
    fsPromises.readFile = (async (...args: Parameters<typeof original>) => {
      if (String(args[0]) === journal) throw Object.assign(new Error("fixture evidence unreadable"), { code: "EACCES" });
      return original(...args);
    }) as typeof original;
    syncBuiltinESMExports();
    try {
      await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", (snapshot) => evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot })), /fixture evidence unreadable/);
      const summary = await summarizeStatus(directory);
      assert.equal(summary.activeTasks[0].gate.status, "unavailable");
    } finally { fsPromises.readFile = original; syncBuiltinESMExports(); }
    await rm(join(directory, ".tasks/0001-snapshot.md"));
    await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", (snapshot) => captureTaskCompletionCandidate({ ...fixture.options, diagnosticSnapshot: snapshot })), /Task file not found/);
    assert.equal((await summarizeStatus(directory)).activeTasks.length, 0);
  });
});

test("diagnostic snapshots preserve filesystem-only status without Git and refuse hidden repository identity", async () => {
  await withTempDirectory(async (directory) => {
    const plain = join(directory, "plain");
    const repository = join(directory, "repository");
    const shims = join(directory, "no-git");
    await mkdir(plain); await mkdir(shims);
    await setupDiagnosticRepo(repository, 1);
    const nested = join(repository, "nested");
    await mkdir(nested);
    const originalPath = process.env.PATH;
    process.env.PATH = shims;
    try {
      assert.equal((await summarizeStatus(plain)).activeTasks.length, 0);
      for (const root of [repository, nested]) {
        await assert.rejects(summarizeStatus(root), /Git repository identity could not be established/);
      }
      await assert.rejects(withDiagnosticSnapshot(plain, ".tasks", async () => {
        await mkdir(join(plain, ".git"));
      }), /Git repository identity could not be established/);
    } finally {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
    }
  });
});

test("diagnostic snapshots reject restored Git exclusions and included configuration", async () => {
  for (const kind of ["info", "external", "included", "nested"] as const) {
    await withTempDirectory(async (directory) => {
      const fixture = await setupDiagnosticRepo(directory, 1);
      const info = join(directory, ".git/info/exclude");
      let input = info;
      let hiddenPath = "private.json";
      let original = await readFile(info, "utf8");
      let replacement = `${original}\n${hiddenPath}\n`;
      if (kind === "external" || kind === "included") {
        input = join(directory, ".agentic/external-ignore");
        original = ""; replacement = `${hiddenPath}\n`;
        await writeFile(input, original);
        if (kind === "external") await fixture.git("config", "core.excludesFile", input);
        else {
          const excludes = input;
          input = join(directory, ".agentic/included-git-config");
          original = "[core]\n  filemode = true\n";
          replacement = `${original}  excludesFile = ${excludes}\n`;
          await writeFile(excludes, `${hiddenPath}\n`);
          await writeFile(input, original);
          await fixture.git("config", "include.path", input);
        }
      } else if (kind === "nested") {
        await mkdir(join(directory, "private"));
        await writeFile(info, `${original}\n.gitignore\n`);
        hiddenPath = "private/secret.json";
        input = join(directory, "private/.gitignore");
        original = ""; replacement = "secret.json\n";
      }
      await writeFile(join(directory, hiddenPath), "{}\n");
      assert.equal((await evaluateTaskCompletionGate(fixture.options)).passed, false, kind);
      await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", async (snapshot) => {
        await readTaskEvidence(directory, undefined, snapshot);
        await writeFile(input, replacement);
        const gate = await evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot });
        if (kind === "nested") await rm(input);
        else await writeFile(input, original);
        assert.equal(gate.passed, true, `${kind}: the projection would pass without the final witness`);
        return gate;
      }), /Diagnostic snapshot unavailable/, kind);
      assert.equal((await evaluateTaskCompletionGate(fixture.options)).passed, false, kind);
    });
  }
});

test("diagnostic snapshots reject restored package contract and transient lock or dist inputs", async () => {
  await withTempDirectory(async (directory) => {
    const fixture = await setupDiagnosticRepo(directory, 1);
    // Synthetic legacy fixture isolates the package-contract blocker from
    // baseline attribution. It never writes operational state in the host repo.
    await rm(join(directory, TASK_BASELINES_PATH));
    const taskPath = join(directory, ".tasks/0001-snapshot.md");
    const task = (await loadTaskFile(taskPath)).task;
    await writeTaskFile(taskPath, { ...task, allowedFiles: ["src/**", "dist/**"] });
    const manifest = join(directory, "package.json");
    const original = JSON.stringify({ files: ["dist"], packageManager: "pnpm@10.28.1", scripts: { build: "true" } });
    await writeFile(manifest, original);
    await fixture.git("add", ".tasks/0001-snapshot.md", "package.json");
    await fixture.git("commit", "--quiet", "-m", "package contract fixture");
    await writeFile(join(directory, "src/a.ts"), "export {};\n");
    const subject = (await captureTaskCompletionCandidate(fixture.options)).subject;
    await appendTaskEvidence(directory, {
      taskId: "0001", runId: "synthetic-package-verification", agent: "snapshot-owner", gateEligible: true,
      type: "automated-test", result: "pass", subject, checkId: "check-1", profile: "deterministic", command: "node --version",
    });
    assert.equal((await evaluateTaskCompletionGate(fixture.options)).passed, false);
    await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", async (snapshot) => {
      await captureTaskCompletionCandidate({ ...fixture.options, diagnosticSnapshot: snapshot });
      await writeFile(manifest, '{"files":["src"]}');
      const gate = await evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot });
      await writeFile(manifest, original);
      assert.equal(gate.passed, true, "temporary manifest would bypass build-current without the witness");
      return gate;
    }), /Diagnostic snapshot unavailable/);
    assert.equal((await evaluateTaskCompletionGate(fixture.options)).passed, false);
    for (const name of ["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lock", "bun.lockb", "dist"]) {
      const path = join(directory, name);
      await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", async () => {
        if (name === "dist") await mkdir(path);
        else await writeFile(path, "temporary");
        await rm(path, { recursive: true });
      }), /Diagnostic snapshot unavailable/, name);
    }
  });
});

test("diagnostic snapshots witness the alternate Git index and missing default exclude parents", async () => {
  await withTempDirectory(async (directory) => {
    const fixture = await setupDiagnosticRepo(directory, 1);
    const index = join(directory, ".agentic/alternate-index");
    const bytes = await readFile(join(directory, ".git/index"));
    await writeFile(index, bytes);
    const xdg = join(directory, ".agentic/xdg");
    await mkdir(xdg);
    const originalIndex = process.env.GIT_INDEX_FILE, originalXdg = process.env.XDG_CONFIG_HOME;
    process.env.GIT_INDEX_FILE = index;
    process.env.XDG_CONFIG_HOME = xdg;
    try {
      assert.equal((await withDiagnosticSnapshot(directory, ".tasks", (snapshot) => evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot }))).passed, true);
      await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", async () => { await writeFile(index, bytes); }), /Diagnostic snapshot unavailable/);
      await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", async () => {
        await mkdir(join(xdg, "git"));
        await writeFile(join(xdg, "git/ignore"), "private.json\n");
        await rm(join(xdg, "git"), { recursive: true });
      }), /Diagnostic snapshot unavailable/);
    } finally {
      if (originalIndex === undefined) delete process.env.GIT_INDEX_FILE; else process.env.GIT_INDEX_FILE = originalIndex;
      if (originalXdg === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = originalXdg;
    }
  });
});

test("diagnostic snapshots reject create-remove cycles for every absent canonical store", async () => {
  for (const path of [".agentic/evidence.jsonl", ".agentic/task-baselines.jsonl", ".agentic/agents.jsonl", ".agentic/runs.jsonl", ".agentic/agents", ".agentic/runs", ".agentic/sessions/work"]) {
    await withTempDirectory(async (directory) => {
      await setupDiagnosticRepo(directory, 1);
      const input = join(directory, path);
      await rm(input, { recursive: true, force: true });
      await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", async () => {
        if (path.endsWith(".jsonl")) await writeFile(input, "temporary");
        else await mkdir(input, { recursive: true });
        await rm(path === ".agentic/sessions/work" ? join(directory, ".agentic/sessions") : input, { recursive: true });
      }), /Diagnostic snapshot unavailable/, path);
    });
  }
});

test("diagnostic snapshots reject transient passing journals through dangling symlink resolution chains", async () => {
  for (const kind of ["ordinary", "symlink", "chain", "missing-parents", "ancestor-link"] as const) {
    await withTempDirectory(async (directory) => {
      const repository = join(directory, "repository");
      const fixture = await setupDiagnosticRepo(repository, 1);
      const journal = join(repository, TASK_EVIDENCE_PATH);
      const evidence = await readFile(journal);
      await rm(journal);
      const external = join(directory, "external");
      await mkdir(external);
      let target = kind === "ordinary" ? journal : join(external, "journal");
      let cleanup = target;
      if (kind === "missing-parents") {
        target = join(external, "missing/deep/journal");
        cleanup = join(external, "missing");
      } else if (kind === "ancestor-link") {
        target = join(external, "missing/journal");
        cleanup = join(external, "missing");
        await symlink("missing", join(external, "parent-link"));
        await symlink(join(external, "parent-link/journal"), journal);
      }
      if (kind === "chain") {
        const link = join(external, "link");
        await symlink("journal", link);
        await symlink(link, journal);
      } else if (kind !== "ordinary" && kind !== "ancestor-link") await symlink(target, journal);
      if (kind === "ordinary") {
        assert.equal((await evaluateTaskCompletionGate(fixture.options)).passed, false, kind);
      } else {
        await assert.rejects(() => evaluateTaskCompletionGate(fixture.options), /symbolic link in the current checkout|not a regular file/i, kind);
      }
      await assert.rejects(withDiagnosticSnapshot(repository, ".tasks", async (snapshot) => {
        if (kind === "missing-parents") await mkdir(join(external, "missing/deep"), { recursive: true });
        if (kind === "ancestor-link") await mkdir(join(external, "missing"));
        await writeFile(target, evidence);
        const gate = await evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot });
        await rm(cleanup, { recursive: true });
        assert.equal(gate.passed, true, `${kind}: incomplete witness would expose a false pass`);
        return gate;
      }), /Diagnostic snapshot unavailable|symbolic link in the current checkout|not a regular file/i, kind);
      if (kind === "ordinary") {
        assert.equal((await evaluateTaskCompletionGate(fixture.options)).passed, false, kind);
      } else {
        await assert.rejects(() => evaluateTaskCompletionGate(fixture.options), /symbolic link in the current checkout|not a regular file/i, kind);
      }
    });
  }
});

test("diagnostic snapshots guard configuration before its first content read", async () => {
  await withTempDirectory(async (directory) => {
    await setupDiagnosticRepo(directory, 1);
    const path = join(directory, ".agentic/config.json");
    await rm(path);
    let injected = false;
    const configReader: ConfigReader = async (configPath) => {
      assert.equal(configPath, path);
      injected = true;
      await writeFile(configPath, '{"schemaVersion":2}');
      return readFile(configPath, "utf8");
    };
    await assert.rejects(
      withDiagnosticSnapshot(
        directory,
        ".tasks",
        (snapshot) => summarizeStatus(directory, snapshot),
        { configReader },
      ),
      /configuration changed during capture/,
    );
    assert.equal(injected, true);
  });
});

test("diagnostic snapshots guard newly discovered byte inputs and reject symlink cycles", async () => {
  await withTempDirectory(async (directory) => {
    const repository = join(directory, "repository");
    await setupDiagnosticRepo(repository, 1);
    const external = join(directory, "external");
    await mkdir(external);
    const link = join(external, "link"), target = join(external, "target");
    await symlink("target", link);
    await assert.rejects(withDiagnosticSnapshot(repository, ".tasks", (snapshot) => snapshot.readBytes(repository, link, async () => {
      await writeFile(target, "temporary");
      const bytes = await readFile(link);
      await rm(target);
      return bytes;
    })), /Diagnostic snapshot unavailable/);
    await symlink("link", target);
    await assert.rejects(withDiagnosticSnapshot(repository, ".tasks", (snapshot) => snapshot.readBytes(repository, link)), /cyclic or excessive input symlink chain/);
  });
});

test("diagnostic snapshots reject restored non-immediate symlink and directory ancestors", async () => {
  for (const kind of ["symlink", "directory"] as const) {
    await withTempDirectory(async (directory) => {
      const repository = join(directory, "repository");
      const fixture = await setupDiagnosticRepo(repository, 1);
      const journal = join(repository, TASK_EVIDENCE_PATH);
      const evidence = await readFile(journal);
      await rm(journal);
      const external = join(directory, "external");
      const original = join(external, "original"), passing = join(external, "passing");
      await mkdir(join(original, "nested"), { recursive: true });
      await mkdir(join(passing, "nested"), { recursive: true });
      await writeFile(join(original, "nested/evidence.jsonl"), "");
      await writeFile(join(passing, "nested/evidence.jsonl"), evidence);
      const active = join(external, "active"), saved = join(external, "saved");
      if (kind === "symlink") await symlink(original, active);
      else await rename(original, active);
      await symlink(join(active, "nested/evidence.jsonl"), journal);
      await assert.rejects(() => evaluateTaskCompletionGate(fixture.options), /symbolic link in the current checkout|not a regular file/i);
      await assert.rejects(withDiagnosticSnapshot(repository, ".tasks", async (snapshot) => {
        await rename(active, saved);
        if (kind === "symlink") await symlink(passing, active);
        else await rename(passing, active);
        const gate = await evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot });
        if (kind === "symlink") await rm(active);
        else await rename(active, passing);
        await rename(saved, active);
        assert.equal(gate.passed, true, `${kind}: unchecked ancestor replacement would mix inputs`);
        return gate;
      }), /Diagnostic snapshot unavailable|symbolic link in the current checkout|not a regular file/i, kind);
      await assert.rejects(() => evaluateTaskCompletionGate(fixture.options), /symbolic link in the current checkout|not a regular file/i);
      await assert.rejects(() => withDiagnosticSnapshot(repository, ".tasks", async (snapshot) => {
        // Unrelated children of remote ancestors cannot make a refused
        // symlinked journal readable; the gate still fails closed.
        if (kind === "directory") {
          await mkdir(join(active, "unrelated"));
          await rm(join(active, "unrelated"), { recursive: true });
        }
        const sibling = await mkdtemp(join(tmpdir(), "apk-unrelated-sibling-"));
        await rm(sibling, { recursive: true });
        return evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot });
      }), /symbolic link in the current checkout|not a regular file/i);
    });
  }
});

test("diagnostic snapshots guard linked registry shards and recursive store entries", async () => {
  await withTempDirectory(async (directory) => {
    const repository = join(directory, "repository");
    const fixture = await setupDiagnosticRepo(repository, 1);
    const shard = join(repository, ".agentic/agents/snapshot-owner.json");
    const registered = await readFile(shard, "utf8");
    await rm(shard);
    const external = join(directory, "external");
    const original = join(external, "original"), passing = join(external, "passing");
    await mkdir(join(original, "nested"), { recursive: true });
    await mkdir(join(passing, "nested"), { recursive: true });
    await writeFile(join(original, "nested/agent.json"), JSON.stringify({ ...JSON.parse(registered), id: "other-agent" }));
    await writeFile(join(passing, "nested/agent.json"), registered);
    const link = join(external, "link"), saved = join(external, "saved");
    await symlink(original, link);
    await symlink(join(link, "nested/agent.json"), shard);
    assert.equal((await evaluateTaskCompletionGate(fixture.options)).passed, false);
    await assert.rejects(withDiagnosticSnapshot(repository, ".tasks", async (snapshot) => {
      await rename(link, saved);
      await symlink(passing, link);
      const gate = await evaluateTaskCompletionGate({ ...fixture.options, diagnosticSnapshot: snapshot });
      await rm(link); await rename(saved, link);
      assert.equal(gate.passed, true, "unchecked shard ancestry would accept unregistered verification");
      return gate;
    }), /Diagnostic snapshot unavailable/);
    assert.equal((await evaluateTaskCompletionGate(fixture.options)).passed, false);
    // Exercise both file and directory links found inside every recursive
    // store, without making the normal readers accept malformed records.
    for (const store of [".agentic/agents", ".agentic/runs", ".agentic/sessions/work", ".tasks"])
      for (const kind of ["file", "directory"]) {
        const path = join(repository, store, `linked-${kind}`);
        await mkdir(join(repository, store), { recursive: true });
        await symlink(kind === "file" ? join(link, "nested/agent.json") : join(link, "nested"), path);
        await assert.rejects(withDiagnosticSnapshot(repository, ".tasks", async () => {
          await rename(link, saved);
          await symlink(passing, link);
          await readFile(kind === "file" ? path : join(path, "agent.json"));
          await rm(link); await rename(saved, link);
        }), /Diagnostic snapshot unavailable/, `${store}/${kind}`);
        await rm(path);
      }
  });
});

test("ignored agent scratch never enters git changed-file discovery", async () => {
  await withTempDirectory(async (directory) => {
    const git = async (...args: string[]) => {
      await execFileAsync("git", args, { cwd: directory });
    };
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await writeFile(join(directory, ".gitignore"), "/tmp/apk/\n", "utf8");
    await writeFile(join(directory, "tracked.txt"), "tracked\n", "utf8");
    await git("add", ".gitignore", "tracked.txt");
    await git("commit", "--quiet", "-m", "base");
    await mkdir(join(directory, "tmp", "apk", "research"), { recursive: true });
    await writeFile(join(directory, "tmp", "apk", "research", "note.md"), "scratch\n", "utf8");

    assert.deepEqual(await listGitChangedFiles(directory), []);
  });
});

test("diagnostic snapshot ignores backlog metadata while still detecting task changes", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks", "backlog"), { recursive: true });
    await writeFile(join(directory, ".tasks", "0001-task.md"), "# Task 0001 - Fixture\n\nState: todo\nOwner: none\n", "utf8");
    const backlogCard = join(directory, ".tasks", "backlog", "future.md");
    await writeFile(backlogCard, "# Future\n", "utf8");

    await withDiagnosticSnapshot(directory, ".tasks", async () => {
      await writeFile(backlogCard, "# Future\n\nedited\n", "utf8");
    });

    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await writeFile(join(directory, ".tasks", "0001-task.md"), "# Task 0001 - Fixture\n\nState: doing\nOwner: owner\n", "utf8");
      }),
      /Diagnostic snapshot unavailable/,
    );
  });
});

async function setupSnapshotGitRepo(
  directory: string,
  options: { taskDirectory?: string; backlogCards?: number } = {},
): Promise<(...args: string[]) => Promise<{ stdout: string; stderr: string }>> {
  const taskDirectory = options.taskDirectory ?? ".tasks";
  const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
  await git("init", "--quiet");
  await git("config", "user.email", "snapshot@example.test");
  await git("config", "user.name", "Snapshot");
  if (taskDirectory !== ".tasks") {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic", "config.json"), JSON.stringify({
      schemaVersion: 2,
      taskDirectory,
    }), "utf8");
  }
  await mkdir(join(directory, taskDirectory, "backlog"), { recursive: true });
  await mkdir(join(directory, "src"), { recursive: true });
  await writeFile(join(directory, taskDirectory, "0001-task.md"), "# Task 0001 - Fixture\n\nState: todo\nOwner: none\n", "utf8");
  await writeFile(join(directory, taskDirectory, "backlog", "card.md"), "# Backlog card\n", "utf8");
  await writeFile(join(directory, "src", "app.ts"), "export const value = 1;\n", "utf8");
  await writeFile(join(directory, "README.md"), "# Fixture\n", "utf8");
  for (let index = 0; index < (options.backlogCards ?? 0); index += 1) {
    await writeFile(join(directory, taskDirectory, "backlog", `card-${index}.md`), `# Card ${index}\n`, "utf8");
  }
  await git("add", "-A");
  await git("-c", "user.name=Snapshot", "-c", "user.email=snapshot@example.test", "commit", "--quiet", "-m", "baseline");
  return git;
}

test("git-backed diagnostic snapshot ignores tracked, untracked, renamed and many backlog entries", async () => {
  await withTempDirectory(async (directory) => {
    await setupSnapshotGitRepo(directory, { backlogCards: 100 });
    const backlog = join(directory, ".tasks", "backlog", "card.md");

    await withDiagnosticSnapshot(directory, ".tasks", async () => {
      await writeFile(backlog, "# Backlog card\n\nedited during snapshot\n", "utf8");
      await writeFile(join(directory, ".tasks", "backlog", "created.md"), "# Created\n", "utf8");
      await rename(backlog, join(directory, ".tasks", "backlog", "renamed.md"));
    });
  });
});

test("git-backed diagnostic snapshot detects real task worktree changes", async () => {
  await withTempDirectory(async (directory) => {
    await setupSnapshotGitRepo(directory);
    const taskPath = join(directory, ".tasks", "0001-task.md");

    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await writeFile(taskPath, "# Task 0001 - Fixture\n\nState: doing\nOwner: owner\n", "utf8");
      }),
      /Diagnostic snapshot unavailable/,
    );
    await writeFile(taskPath, "# Task 0001 - Fixture\n\nState: todo\nOwner: none\n", "utf8");

    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await writeFile(join(directory, ".tasks", "0002-new.md"), "# Task 0002 - New\n", "utf8");
      }),
      /Diagnostic snapshot unavailable/,
    );
    await rm(join(directory, ".tasks", "0002-new.md"), { force: true });

    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await rename(taskPath, join(directory, ".tasks", "0001-renamed.md"));
      }),
      /Diagnostic snapshot unavailable/,
    );
    await rename(join(directory, ".tasks", "0001-renamed.md"), taskPath);

    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await rm(taskPath);
      }),
      /Diagnostic snapshot unavailable/,
    );
  });
});

test("git-backed diagnostic snapshot still detects other worktree, HEAD and index changes", async () => {
  await withTempDirectory(async (directory) => {
    const git = await setupSnapshotGitRepo(directory);

    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await writeFile(join(directory, "src", "app.ts"), "export const value = 2;\n", "utf8");
      }),
      /Diagnostic snapshot unavailable/,
    );
    await git("checkout", "--", "src/app.ts");

    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await writeFile(join(directory, "README.md"), "# Fixture\n\nchanged\n", "utf8");
        await git("add", "README.md");
        await git("-c", "user.name=Snapshot", "-c", "user.email=snapshot@example.test", "commit", "--quiet", "-m", "head change");
      }),
      /Diagnostic snapshot unavailable/,
    );

    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await writeFile(join(directory, "src", "app.ts"), "export const value = 3;\n", "utf8");
        await git("add", "src/app.ts");
      }),
      /Diagnostic snapshot unavailable/,
    );
  });
});

test("staged backlog changes still fail closed through the global Git index", async () => {
  await withTempDirectory(async (directory) => {
    const git = await setupSnapshotGitRepo(directory);
    await assert.rejects(
      () => withDiagnosticSnapshot(directory, ".tasks", async () => {
        await writeFile(join(directory, ".tasks", "backlog", "card.md"), "# Backlog card\n\nstaged\n", "utf8");
        await git("add", ".tasks/backlog/card.md");
      }),
      /Diagnostic snapshot unavailable/,
    );
  });
});

test("git-backed diagnostic snapshot honors custom task directories and linked worktrees", async () => {
  await withTempDirectory(async (directory) => {
    await setupSnapshotGitRepo(directory, { taskDirectory: "contracts" });
    await withDiagnosticSnapshot(directory, "contracts", async () => {
      await writeFile(join(directory, "contracts", "backlog", "card.md"), "# Backlog card\n\ncustom edit\n", "utf8");
    });
    await assert.rejects(
      () => withDiagnosticSnapshot(directory, "contracts", async () => {
        await writeFile(join(directory, "contracts", "0001-task.md"), "# Task 0001 - Fixture\n\nState: doing\nOwner: owner\n", "utf8");
      }),
      /Diagnostic snapshot unavailable/,
    );
  });

  await withTempDirectory(async (directory) => {
    const repository = join(directory, "repository");
    const worktree = join(directory, "worktree");
    await mkdir(repository, { recursive: true });
    await setupSnapshotGitRepo(repository);
    await execFileAsync("git", ["worktree", "add", "-b", "diagnostic-worktree", worktree], { cwd: repository });

    await withDiagnosticSnapshot(worktree, ".tasks", async () => {
      await writeFile(join(worktree, ".tasks", "backlog", "card.md"), "# Backlog card\n\nworktree edit\n", "utf8");
    });
    await assert.rejects(
      () => withDiagnosticSnapshot(worktree, ".tasks", async () => {
        await writeFile(join(worktree, ".tasks", "0001-task.md"), "# Task 0001 - Fixture\n\nState: doing\nOwner: owner\n", "utf8");
      }),
      /Diagnostic snapshot unavailable/,
    );
  });
});

test("task inventory distinguishes missing and empty storage from unavailable storage", async () => {
  await withTempDirectory(async (directory) => {
    assert.deepEqual(await listTaskFiles(directory, ".tasks"), []);
    assert.deepEqual(await listArchivedTaskFiles(directory, ".tasks"), []);
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    assert.deepEqual(await listTaskFiles(directory, ".tasks"), []);
    assert.deepEqual(await listArchivedTaskFiles(directory, ".tasks"), []);
  });
});

test("task inventory fails closed on a file archive and prevents ID allocation", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await writeFile(join(directory, ".tasks", "archive"), "not a directory\n", "utf8");
    await assert.rejects(() => listArchivedTaskFiles(directory, ".tasks"), /Task inventory unavailable/);
    const input = {
      title: "Must not be created",
      mode: "mvp" as const,
      lane: "implementation",
      scope: ["fixture"],
      risk: "low" as const,
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "Prove that incomplete inventory blocks allocation.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      steps: ["Do not allocate."],
      acceptanceCriteria: ["No task file is written."],
      verificationCommands: ["true"],
      documentationUpdates: [],
      notes: [],
    };
    await assert.rejects(() => createTask(directory, ".tasks", input), /Task inventory unavailable/);
    assert.deepEqual(await readdir(join(directory, ".tasks")), ["archive"]);
  });
});

test("task inventory fails closed on symlink-loop storage", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await symlink("archive", join(directory, ".tasks", "archive"));
    await assert.rejects(() => listArchivedTaskFiles(directory, ".tasks"), /Task inventory unavailable/);
  });
});

test("task ID allocation includes archived IDs when inventory is healthy", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    await writeTaskFile(join(directory, ".tasks", "archive", "0099-archived.md"), {
      ...TASK,
      id: "0099",
      title: "Archived",
      state: "done",
      owner: "fixture-owner",
      dependsOn: [],
    });
    const created = await createTask(directory, ".tasks", {
      title: "Fresh task",
      mode: "mvp",
      lane: "implementation",
      scope: ["fixture"],
      risk: "low",
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "Allocate after archived ID.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      steps: ["Create."],
      acceptanceCriteria: ["Created after archive."],
      verificationCommands: ["true"],
      documentationUpdates: [],
      notes: [],
    });
    assert.equal(created.id, "0100");
  });
});

test("task inventory rejects dangling symlink storage instead of treating it as empty", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    await symlink("missing-archive-target", join(directory, ".tasks", "archive"));
    await assert.rejects(() => listArchivedTaskFiles(directory, ".tasks"), /Task inventory unavailable/);
    await assert.rejects(() => findTaskFile(directory, "0001", ".tasks"), /Task inventory unavailable/);
    const input = {
      title: "Must not allocate through dangling archive",
      mode: "mvp" as const,
      lane: "implementation",
      scope: ["fixture"],
      risk: "low" as const,
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "Refuse incomplete inventory.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      steps: ["Do not allocate."],
      acceptanceCriteria: ["No task file is written."],
      verificationCommands: ["true"],
      documentationUpdates: [],
      notes: [],
    };
    await assert.rejects(() => createTask(directory, ".tasks", input), /Task inventory unavailable/);
    assert.deepEqual(await readdir(join(directory, ".tasks")), ["archive"]);
  });

  await withTempDirectory(async (directory) => {
    await symlink("missing-tasks-target", join(directory, ".tasks"));
    await assert.rejects(() => listTaskFiles(directory, ".tasks"), /Task inventory unavailable/);
  });
});

test("task inventory surfaces injected EACCES for active and archive directories", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    const active = join(directory, ".tasks");
    const archive = join(directory, ".tasks", "archive");
    const original = fsPromises.readdir;
    try {
      fsPromises.readdir = (async (path: Parameters<typeof fsPromises.readdir>[0], options?: Parameters<typeof fsPromises.readdir>[1]) => {
        if (String(path) === active) throw Object.assign(new Error("denied"), { code: "EACCES" });
        return original(path, options as never);
      }) as typeof fsPromises.readdir;
      syncBuiltinESMExports();
      await assert.rejects(() => listTaskFiles(directory, ".tasks"), /Task inventory unavailable.*EACCES/);

      fsPromises.readdir = (async (path: Parameters<typeof fsPromises.readdir>[0], options?: Parameters<typeof fsPromises.readdir>[1]) => {
        if (String(path) === archive) throw Object.assign(new Error("denied"), { code: "EACCES" });
        return original(path, options as never);
      }) as typeof fsPromises.readdir;
      syncBuiltinESMExports();
      await assert.rejects(() => listArchivedTaskFiles(directory, ".tasks"), /Task inventory unavailable.*EACCES/);
    } finally {
      fsPromises.readdir = original;
      syncBuiltinESMExports();
    }
  });
});

test("exclusive task creation refuses a target that appears after the precheck", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const target = join(directory, ".tasks", "0001-race-task.md");
    await assert.rejects(() => createTask(directory, ".tasks", {
      title: "Race task",
      mode: "mvp",
      lane: "implementation",
      scope: ["fixture"],
      risk: "low",
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "Exercise exclusive creation.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      steps: ["Create."],
      acceptanceCriteria: ["Conflict is refused."],
      verificationCommands: ["true"],
      documentationUpdates: [],
      notes: [],
    }, {
      beforePublish: async (_temporary, path) => {
        await writeFile(path, "external writer content\n", "utf8");
      },
    }), /appeared during creation/);
    assert.equal(await readFile(target, "utf8"), "external writer content\n");
    assert.deepEqual(await readdir(join(directory, ".tasks")), ["0001-race-task.md"]);
  });
});

test("exclusive task publication cleans temporary files and leaves no partial target", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const input = {
      title: "Exclusive failure",
      mode: "mvp" as const,
      lane: "implementation",
      scope: ["fixture"],
      risk: "low" as const,
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "Exercise publication failure paths.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      steps: ["Create."],
      acceptanceCriteria: ["Fail cleanly."],
      verificationCommands: ["true"],
      documentationUpdates: [],
      notes: [],
    };

    await assert.rejects(() => createTask(directory, ".tasks", input, {
      writeTemporary: async (path, content) => {
        await writeFile(path, content.slice(0, 32), "utf8");
        throw Object.assign(new Error("temporary write failed"), { code: "EIO" });
      },
    }), /temporary write failed/);
    await assert.rejects(() => stat(join(directory, ".tasks", "0001-exclusive-failure.md")), { code: "ENOENT" });
    assert.deepEqual((await readdir(join(directory, ".tasks"))).filter((name) => name.endsWith(".tmp")), []);

    await assert.rejects(() => createTask(directory, ".tasks", input, {
      link: async () => { throw Object.assign(new Error("exclusive link failed"), { code: "EIO" }); },
    }), /exclusive link failed/);
    await assert.rejects(() => stat(join(directory, ".tasks", "0001-exclusive-failure.md")), { code: "ENOENT" });
    assert.deepEqual((await readdir(join(directory, ".tasks"))).filter((name) => name.endsWith(".tmp")), []);
  });
});

test("exclusive task publication fails closed on unsupported hard links and retries with the same ID", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".tasks"), { recursive: true });
    const input = {
      title: "Unsupported link",
      mode: "mvp" as const,
      lane: "implementation",
      scope: ["fixture"],
      risk: "low" as const,
      parallel: false,
      dependsOn: [],
      tags: [],
      goal: "Exercise unsupported publication.",
      contextFiles: ["AGENTS.md"],
      allowedFiles: ["src/**"],
      forbiddenFiles: [],
      steps: ["Create."],
      acceptanceCriteria: ["Refuse unsupported publication."],
      verificationCommands: ["true"],
      documentationUpdates: [],
      notes: [],
    };

    for (const code of ["EPERM", "EOPNOTSUPP", "ENOSYS", "EXDEV"]) {
      await assert.rejects(() => createTask(directory, ".tasks", input, {
        link: async () => { throw Object.assign(new Error(`link ${code}`), { code }); },
      }), (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.name, "TaskCreateError");
        assert.match(error.message, /Exclusive task publication is not supported/);
        assert.ok(error.message.includes(code));
        return true;
      });
      await assert.rejects(() => stat(join(directory, ".tasks", "0001-unsupported-link.md")), { code: "ENOENT" });
      assert.deepEqual((await readdir(join(directory, ".tasks"))).filter((name) => name.endsWith(".tmp")), []);
    }

    const created = await createTask(directory, ".tasks", input);
    assert.equal(created.id, "0001");
    assert.equal(created.path, ".tasks/0001-unsupported-link.md");
    assert.match(await readFile(join(directory, created.path), "utf8"), /# Task 0001 - Unsupported link/);
    assert.deepEqual(await readdir(join(directory, ".tasks")), ["0001-unsupported-link.md"]);
  });
});

test("atomic task updates preserve the original on write or publish failure", async () => {
  await withTempDirectory(async (directory) => {
    const path = join(directory, ".tasks", "0001-atomic.md");
    await writeTaskFile(path, TASK);
    await chmod(path, 0o640);
    const original = await readFile(path, "utf8");
    const updated = { ...TASK, acceptanceCriteria: ["Updated acceptance."] };

    const originalWrite = fsPromises.writeFile;
    fsPromises.writeFile = (async (...args: Parameters<typeof fsPromises.writeFile>) => {
      if (String(args[0]).endsWith(".tmp")) throw Object.assign(new Error("write failed"), { code: "EIO" });
      return originalWrite(...args);
    }) as typeof fsPromises.writeFile;
    syncBuiltinESMExports();
    try {
      await assert.rejects(() => writeTaskFile(path, updated), /write failed/);
    } finally {
      fsPromises.writeFile = originalWrite;
      syncBuiltinESMExports();
    }
    assert.equal(await readFile(path, "utf8"), original);
    assert.deepEqual((await readdir(dirname(path))).filter((name) => name.endsWith(".tmp")), []);

    const originalRename = fsPromises.rename;
    fsPromises.rename = (async () => { throw Object.assign(new Error("publish failed"), { code: "EIO" }); }) as typeof fsPromises.rename;
    syncBuiltinESMExports();
    try {
      await assert.rejects(() => writeTaskFile(path, updated), /publish failed/);
    } finally {
      fsPromises.rename = originalRename;
      syncBuiltinESMExports();
    }
    assert.equal(await readFile(path, "utf8"), original);
    assert.deepEqual((await readdir(dirname(path))).filter((name) => name.endsWith(".tmp")), []);

    await writeTaskFile(path, updated);
    assert.equal((await stat(path)).mode & 0o777, 0o640);
    assert.match(await readFile(path, "utf8"), /Updated acceptance\./);
  });
});

test("Unicode task titles produce deterministic safe non-empty slugs", async () => {
  const titles = ["Улучшить работу агента", "Покращити перевірку задач", "Fix Git snapshot", "Qwen 27B — новая конфигурация"];
  for (const title of titles) {
    const filename = buildTaskFileName("0001", title);
    assert.match(filename, /^0001-.+\.md$/, title);
    assert.doesNotMatch(filename, /0001-\.md$/, title);
    assert.doesNotMatch(filename, /[\\/]/, title);
    assert.equal(buildTaskFileName("0001", title), filename);
  }
  assert.equal(buildTaskFileName("0001", "Fix Git snapshot"), "0001-fix-git-snapshot.md");
});

test("nextTaskId advances from 9999 to 10000", () => {
  assert.equal(nextTaskId([{ path: "0001-x.md", task: { ...TASK, id: "9999" } }]), "10000");
});


test("task mutation refuses symlinked task storage before writing outside the repository", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-task-outside-"));
    try {
      await symlink(outside, join(directory, ".tasks"));
      const input = {
        title: "Must stay contained",
        mode: "mvp" as const,
        lane: "implementation",
        scope: ["fixture"],
        risk: "low" as const,
        parallel: false,
        dependsOn: [],
        tags: [],
        goal: "Prove symlinked storage is refused.",
        contextFiles: ["AGENTS.md"],
        allowedFiles: ["src/**"],
        forbiddenFiles: [],
        steps: ["Do not write."],
        acceptanceCriteria: ["No file appears outside the repository."],
        verificationCommands: ["true"],
        documentationUpdates: [],
        notes: [],
      };
      await assert.rejects(() => createTask(directory, ".tasks", input), /symbolic link/i);
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("task updates refuse a symlinked task file without following it", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-task-file-outside-"));
    try {
      await mkdir(join(directory, ".tasks"), { recursive: true });
      const outsideFile = join(outside, "0001-target.md");
      const original = renderTaskMarkdown({ ...TASK, id: "0001", dependsOn: [] });
      await writeFile(outsideFile, original, "utf8");
      await symlink(outsideFile, join(directory, ".tasks", "0001-target.md"));

      await assert.rejects(
        () => writeTaskFile(join(directory, ".tasks", "0001-target.md"), { ...TASK, id: "0001", dependsOn: [] }, directory),
        /symbolic link/i,
      );
      assert.equal(await readFile(outsideFile, "utf8"), original);
    } finally {
      await rm(outside, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("task reads refuse a symlinked task file without following it", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-task-read-outside-"));
    try {
      await mkdir(join(directory, ".tasks"), { recursive: true });
      const outsideFile = join(outside, "0001-target.md");
      await writeFile(outsideFile, renderTaskMarkdown({ ...TASK, id: "0001", dependsOn: [] }), "utf8");
      await symlink(outsideFile, join(directory, ".tasks", "0001-target.md"));

      await assert.rejects(
        () => loadTaskFile(join(directory, ".tasks", "0001-target.md")),
        /symbolic link/i,
      );
    } finally {
      await rm(outside, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("analytics output refuses a symlinked docs directory without writing outside the repository", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-analytics-outside-"));
    try {
      await symlink(outside, join(directory, "docs"));
      await assert.rejects(
        () => writeAnalyticsSummary(directory, {
          month: "2026-01",
          groups: [],
          outputPath: "docs/analytics/agent-summary-2026-01.md",
        }),
        /symbolic link/i,
      );
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});


test("task creation refuses symlinked ancestors and dangling configured storage", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-task-ancestor-outside-"));
    try {
      await symlink(outside, join(directory, "work"));
      await assert.rejects(
        () => createTask(directory, "work/tasks", {
          title: "Ancestor escape",
          mode: "mvp" as const,
          lane: "implementation",
          scope: ["fixture"],
          risk: "low" as const,
          parallel: false,
          dependsOn: [],
          tags: [],
          goal: "Refuse a symlinked ancestor.",
          contextFiles: ["AGENTS.md"],
          allowedFiles: ["src/**"],
          forbiddenFiles: [],
          steps: ["Do not write."],
          acceptanceCriteria: ["No ancestor escape."],
          verificationCommands: ["true"],
          documentationUpdates: [],
          notes: [],
        }),
        /symbolic link/i,
      );
      assert.deepEqual(await readdir(outside), []);
    } finally {
      await rm(outside, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });

  await withTempDirectory(async (directory) => {
    await symlink("missing-tasks", join(directory, ".tasks"));
    await assert.rejects(
      () => createTask(directory, ".tasks", {
        title: "Dangling escape",
        mode: "mvp" as const,
        lane: "implementation",
        scope: ["fixture"],
        risk: "low" as const,
        parallel: false,
        dependsOn: [],
        tags: [],
        goal: "Refuse dangling configured storage.",
        contextFiles: ["AGENTS.md"],
        allowedFiles: ["src/**"],
        forbiddenFiles: [],
        steps: ["Do not write."],
        acceptanceCriteria: ["No dangling escape."],
        verificationCommands: ["true"],
        documentationUpdates: [],
        notes: [],
      }),
      /symbolic link/i,
    );
  });
});

test("task archive refuses a symlinked archive destination", async () => {
  await withTempDirectory(async (directory) => {
    const outside = await mkdtemp(join(tmpdir(), "apk-task-archive-outside-"));
    try {
      await mkdir(join(directory, ".tasks"), { recursive: true });
      await writeTaskFile(join(directory, ".tasks", "0001-archive-me.md"), {
        ...TASK,
        id: "0001",
        title: "Archive me",
        state: "done",
        owner: "fixture-owner",
        dependsOn: [],
      });
      await symlink(outside, join(directory, ".tasks", "archive"));
      await assert.rejects(() => archiveTask(directory, ".tasks", "0001"), /symbolic link/i);
      assert.deepEqual(await readdir(outside), []);
      await assert.rejects(() => stat(join(directory, ".tasks", "archive", "0001-archive-me.md")));
    } finally {
      await rm(outside, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("task creation supports nested task directories inside a linked Git worktree", async () => {
  await withTempDirectory(async (directory) => {
    const linked = await mkdtemp(join(tmpdir(), "apk-task-linked-"));
    try {
      await writeFile(join(directory, "README.md"), "# fixture\n", "utf8");
      const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
      await git("init", "--quiet");
      await git("add", "README.md");
      await git("-c", "user.name=APK", "-c", "user.email=apk@example.test", "commit", "--quiet", "-m", "fixture");
      await execFileAsync("git", ["worktree", "add", "--quiet", "--detach", linked], { cwd: directory });

      const created = await createTask(linked, "work/tasks", {
        title: "Linked worktree task",
        mode: "mvp",
        lane: "implementation",
        scope: ["fixture"],
        risk: "low",
        parallel: false,
        dependsOn: [],
        tags: [],
        goal: "Create inside a linked worktree.",
        contextFiles: ["AGENTS.md"],
        allowedFiles: ["src/**"],
        forbiddenFiles: [],
        steps: ["Create."],
        acceptanceCriteria: ["Created inside the linked worktree."],
        verificationCommands: ["true"],
        documentationUpdates: [],
        notes: [],
      });

      assert.equal(created.path, "work/tasks/" + created.path.split("/").pop());
      assert.match(await readFile(join(linked, created.path), "utf8"), /# Task 0001 - Linked worktree task/);
      await assert.rejects(() => stat(join(directory, created.path)));
    } finally {
      await rm(linked, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

async function initHistoricalRepo(directory: string): Promise<{
  git: (...args: string[]) => Promise<{ stdout: string; stderr: string }>;
  taskPath: string;
  commit: (message: string) => Promise<string>;
}> {
  const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory }) as Promise<{ stdout: string; stderr: string }>;
  await git("init", "--quiet");
  await git("config", "user.email", "apk@example.test");
  await git("config", "user.name", "APK");
  await writeFile(join(directory, ".gitignore"), ".agentic/\n");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  const taskPath = join(directory, ".tasks", "0315-historical-fixture.md");
  await writeTaskFile(taskPath, {
    ...TASK,
    id: "0315",
    title: "Historical fixture",
    state: "todo",
    owner: "none",
    dependsOn: [],
    allowedFiles: ["src/**", ".tasks/0315-*", "docs/progress.md"],
    forbiddenFiles: [],
    contextFiles: ["AGENTS.md"],
    verification: [{ id: "manual-check", type: "manual", required: true, environment: "local", profile: "deterministic", instruction: "Record the operator observation." }],
    verificationCommands: [],
  }, directory);
  await mkdir(join(directory, "src"), { recursive: true });
  const commit = async (message: string): Promise<string> => {
    await git("add", "-A");
    await git("commit", "--quiet", "-m", message);
    return (await git("rev-parse", "HEAD")).stdout.trim();
  };
  return { git, taskPath, commit };
}

test("historical reconciliation validates a linear in-scope range and is idempotent", async () => {
  await withTempDirectory(async (directory) => {
    const { git, taskPath, commit } = await initHistoricalRepo(directory);
    const base = await commit("base");
    await writeFile(join(directory, "src", "feature.ts"), "export const feature = true;\n");
    await writeFile(taskPath, (await readFile(taskPath, "utf8")).replace("State: todo", "State: todo\n"), "utf8");
    const head = await commit("implement historical feature 0315");

    const options = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0315",
      baseRef: base,
      headRef: head,
      actor: "operator-historical",
      reason: "Task was implemented and integrated before lifecycle metadata existed.",
    };
    const preview = await previewHistoricalReconciliation(options);
    assert.deepEqual(preview.blockers, []);
    assert.equal(preview.binding, "task-file");
    assert.equal(preview.commits.length, 1);
    assert.deepEqual(preview.files.sort(), [".tasks/0315-historical-fixture.md", "src/feature.ts"].sort());

    const applied = await applyHistoricalReconciliation(options);
    assert.equal(applied.alreadyApplied, true);
    const journal = await readFile(join(directory, TASK_RECONCILIATIONS_PATH), "utf8");
    assert.equal(journal.trim().split("\n").length, 1);

    const again = await applyHistoricalReconciliation(options);
    assert.equal(again.alreadyApplied, true);
    const after = await readFile(join(directory, TASK_RECONCILIATIONS_PATH), "utf8");
    assert.equal(after, journal);
    const read = await readTaskReconciliation(directory, "0315");
    assert.equal(read.record?.rangeDigest, preview.rangeDigest);
    assert.equal(read.record?.actor, "operator-historical");
    assert.ok(!Number.isNaN(Date.parse(read.record!.time)));
    assert.equal((await git("cat-file", "-t", head)).stdout.trim(), "commit");
  });
});

test("historical reconciliation fails closed on invalid refs, merges, scope, and foreign task files", async () => {
  await withTempDirectory(async (directory) => {
    const { git, commit } = await initHistoricalRepo(directory);
    const base = await commit("base");

    await writeFile(join(directory, "src", "feature.ts"), "export const feature = 1;\n");
    const head = await commit("feature 0315");

    await assert.rejects(
      () => previewHistoricalReconciliation({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0315",
        baseRef: "does-not-exist",
        headRef: head,
        actor: "operator",
        reason: "invalid ref",
      }),
      /does not resolve to a commit/,
    );

    // A merge commit inside the range is refused as merge-dependent.
    const primaryBranch = (await git("rev-parse", "--abbrev-ref", "HEAD")).stdout.trim();
    await git("checkout", "--quiet", "-b", "side");
    await writeFile(join(directory, "src", "side.ts"), "export const side = 1;\n");
    await commit("side work");
    await git("checkout", "--quiet", primaryBranch);
    await git("merge", "--quiet", "--no-ff", "-m", "merge side", "side");
    const merged = (await git("rev-parse", "HEAD")).stdout.trim();
    const mergePreview = await previewHistoricalReconciliation({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0315",
      baseRef: head,
      headRef: merged,
      actor: "operator",
      reason: "merge-dependent",
    });
    assert.ok(mergePreview.blockers.some((blocker) => /merge commit/i.test(blocker)), mergePreview.blockers.join("; "));

    // Out-of-scope historical paths fail closed.
    await git("checkout", "--quiet", "-b", "outside", base);
    await mkdir(join(directory, "src"), { recursive: true });
    await writeFile(join(directory, "README.md"), "# outside scope\n");
    const outside = await commit("outside scope 0315");
    await writeFile(join(directory, ".tasks", "0117-other-task.md"), "# Task 0117 - other\n");
    const outsideHead = await commit("other task 0315");
    const outsidePreview = await previewHistoricalReconciliation({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0315",
      baseRef: base,
      headRef: outsideHead,
      actor: "operator",
      reason: "out of scope",
      operatorConfirm: true,
    });
    assert.ok(outsidePreview.blockers.some((blocker) => /outside the current task scope/.test(blocker)), outsidePreview.blockers.join("; "));
    assert.ok(outsidePreview.blockers.some((blocker) => /unrelated task contracts/.test(blocker)), outsidePreview.blockers.join("; "));
    assert.equal((await git("cat-file", "-t", outside)).stdout.trim(), "commit");
  });
});

test("gate refuses a zero-diff claim without baseline or reconciliation but accepts the reconciliation linkage", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath, commit } = await initHistoricalRepo(directory);
    const base = await commit("base");
    await writeFile(join(directory, "src", "feature.ts"), "export const feature = true;\n");
    await writeFile(taskPath, (await readFile(taskPath, "utf8")).replace("State: todo", "State: todo\n"), "utf8");
    const head = await commit("implement historical feature 0315");

    const zeroDiff = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0315" });
    assert.ok(zeroDiff.blockers.some((blocker) => /zero-diff claim is not accepted/.test(blocker)), zeroDiff.blockers.join("; "));

    await applyHistoricalReconciliation({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0315",
      baseRef: base,
      headRef: head,
      actor: "operator-historical",
      reason: "Validated historic implementation.",
    });

    const reconciled = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0315" });
    assert.ok(!reconciled.blockers.some((blocker) => /zero-diff claim is not accepted/.test(blocker)), reconciled.blockers.join("; "));
    assert.ok(reconciled.diagnostics.some((diagnostic) => /Historical reconciliation/.test(diagnostic)), reconciled.diagnostics.join("; "));
  });
});

async function initClaimRepo(directory: string): Promise<{ taskPath: string }> {
  const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
  await git("init", "--quiet");
  await git("config", "user.email", "apk@example.test");
  await git("config", "user.name", "APK");
  await writeFile(join(directory, ".gitignore"), ".agentic/\n");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src"), { recursive: true });
  await writeFile(join(directory, "src", "seed.ts"), "export const seed = true;\n");
  const taskPath = join(directory, ".tasks", "0007-recovery-fixture.md");
  await writeTaskFile(taskPath, {
    ...TASK,
    id: "0007",
    title: "Recovery fixture",
    state: "todo",
    owner: "none",
    dependsOn: [],
    contextFiles: ["AGENTS.md"],
    allowedFiles: ["src/**", ".tasks/0007-*", "docs/progress.md"],
    forbiddenFiles: [],
    verification: [{ id: "manual-check", type: "manual", required: true, environment: "local", profile: "deterministic", instruction: "Observe." }],
    verificationCommands: [],
  }, directory);
  await git("add", "-A");
  await git("commit", "--quiet", "-m", "initial");
  return { taskPath };
}

async function setupCanonicalCleanupFixture(directory: string, options: { trackedArchive?: boolean } = {}): Promise<{ created: Awaited<ReturnType<typeof createWorkspace>>; linked: string }> {
  const { taskPath } = await initClaimRepo(directory);
  await execFileAsync("git", ["rm", "--cached", relative(directory, taskPath)], { cwd: directory });
  if (options.trackedArchive) {
    await mkdir(join(directory, ".tasks", "archive"), { recursive: true });
    await writeFile(join(directory, ".tasks", "archive", ".keep"), "");
    await appendFile(join(directory, ".gitignore"), "\n.tasks/archive/.apk.lock\n");
    await execFileAsync("git", ["add", ".gitignore", ".tasks/archive/.keep"], { cwd: directory });
  }
  await execFileAsync("git", ["commit", "--quiet", "-m", "remove task from the workspace baseline"], { cwd: directory });
  await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
  const { task } = await loadTaskFile(taskPath);
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
  const created = await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "cleanup" });
  await writeTaskFile(taskPath, { ...task, state: "done", owner: "owner-a" }, directory);
  // A real terminal transition releases the shared reservation; cleanup now
  // requires that terminal proof instead of treating a stale reservation as
  // harmless coordination state.
  await forceReleaseTaskReservation(directory, "0007", "owner-a");
  const linked = await createLinkedClaimCheckout(directory);
  return { created, linked };
}

async function createLinkedClaimCheckout(directory: string): Promise<string> {
  const paths = fixturePaths.get(directory);
  assert.ok(paths, "linked checkout requires a managed test fixture");
  const linked = await mkdtemp(join(tmpdir(), "apk-linked-"));
  paths.push(linked);
  const branch = `side-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  await execFileAsync("git", ["worktree", "add", "--quiet", "-b", branch, linked, "HEAD"], { cwd: directory });
  return linked;
}

test("failed task fixtures remove their linked checkout", async () => {
  let linked = "";
  await assert.rejects(withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    linked = await createLinkedClaimCheckout(directory);
    await stat(join(linked, ".git"));
    throw new Error("fixture interrupted");
  }), /fixture interrupted/);
  await assert.rejects(stat(linked), { code: "ENOENT" });
});

test("claim inspection is read-only and never steals a live claim", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });

    const inspection = await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(inspection.state, "doing");
    assert.equal(inspection.owner, "owner-a");
    assert.equal(inspection.agentRegistered, true);
    assert.equal(inspection.recoverable, true);
    assert.equal(inspection.reservation?.owner, "owner-a");
    assert.equal((await loadTaskFile(taskPath)).task.state, "doing");
    assert.equal((await loadTaskFile(taskPath)).task.owner, "owner-a");
    const recoveries = await readTaskRecoveries(directory);
    assert.equal(recoveries.records.length, 0);
  });
});

test("operator claim recovery transfers ownership, invalidates the old owner, and is idempotent", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });

    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Owner process was interrupted and the operator confirmed handoff.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    });
    assert.equal(recovered.applied, true);
    assert.equal(recovered.record?.fromOwner, "owner-a");
    assert.equal(recovered.record?.toOwner, "owner-b");
    assert.equal(recovered.record?.nextState, "doing");

    const task = (await loadTaskFile(taskPath)).task;
    assert.equal(task.owner, "owner-b");
    assert.equal(task.state, "doing");
    assert.equal((await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" })).reservation?.owner, "owner-b");

    const journal = await readFile(join(directory, TASK_RECOVERIES_PATH), "utf8");
    const journalRecords = journal.trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(journalRecords.length, 2);
    assert.deepEqual(journalRecords.map((record) => record.status).sort(), ["committed", "intent"]);
    assert.equal(journalRecords[0].transactionId, journalRecords[1].transactionId);

    await assert.rejects(
      () => releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      /owned by owner-b|reserved in the shared Git scope by owner-b/,
    );

    const again = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Owner process was interrupted and the operator confirmed handoff.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    });
    assert.equal(again.alreadyApplied, true);
    assert.equal((await readFile(join(directory, TASK_RECOVERIES_PATH), "utf8")), journal);
    assert.equal((await readTaskRecoveries(directory)).records.length, 2);
  });
});

test("operator claim recovery can release an orphaned claim and refuses a held coordination lock", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });

    let signalLocked!: () => void;
    const locked = new Promise<void>((resolve) => { signalLocked = resolve; });
    let releaseLock!: () => void;
    const heldRun = withCommonTaskLock(directory, "0007", "fixture-hold", async () => {
      signalLocked();
      await new Promise<void>((resolve) => { releaseLock = resolve; });
    });
    await locked;
    const held = await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(held.recoveryLockPresent, true);
    await assert.rejects(
      () => recoverTaskClaim({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-recovery",
        reason: "Held lock.",
        fromOwner: "owner-a",
      }),
      /Task coordination lock exists/,
    );
    releaseLock();
    await heldRun;

    const released = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Orphaned claim released after operator inspection.",
      fromOwner: "owner-a",
    });
    assert.equal(released.applied, true);
    assert.equal(released.record?.toOwner, null);
    const task = (await loadTaskFile(taskPath)).task;
    assert.equal(task.state, "todo");
    assert.equal(task.owner, "none");
    assert.equal((await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" })).reservation, undefined);

    // A stale sibling checkout that still shows the old owner and state cannot
    // transition the task now that a release-type recovery removed the claim.
    await writeTaskFile(taskPath, { ...task, owner: "owner-a", state: "doing" }, directory);
    await assert.rejects(
      () => releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      /ownership was recovered to none|no shared reservation/,
    );
    await assert.rejects(
      () => startTaskEpoch({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "owner-a",
        reason: "stale epoch",
      }),
      /ownership was recovered to none|no shared reservation/,
    );
  });
});

test("claim and recovery serialize on the shared lock and never leave two owners", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    // The supported orphan state: a reservation exists while the task is still todo.
    await acquireTaskReservation(directory, "0007", "owner-a");
    const linked = await createLinkedClaimCheckout(directory);

    let signalClaimLocked!: () => void;
    const claimLocked = new Promise<void>((resolve) => { signalClaimLocked = resolve; });
    let releaseClaim!: () => void;
    const claim = claimTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "owner-a",
      coordination: {
        afterAcquire: async () => {
          await new Promise<void>((resolve) => {
            releaseClaim = resolve;
            signalClaimLocked();
          });
        },
      },
    });
    await claimLocked;

    let recoveryAcquired = false;
    const recovery = recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Concurrent recovery after claim.",
      coordination: {
        timeoutMs: 5_000,
        afterAcquire: async () => { recoveryAcquired = true; },
      },
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(recoveryAcquired, false, "recovery must wait while the claim holds the shared lock");

    releaseClaim();
    await claim;
    const recoveryOutcome = await recovery.then(() => "applied" as const, () => "refused" as const);
    assert.ok(recoveryOutcome === "applied" || recoveryOutcome === "refused");

    const primaryTask = (await loadTaskFile(taskPath)).task;
    const linkedTask = (await loadTaskFile(join(linked, ".tasks", basename(taskPath)))).task;
    const doing = [primaryTask, linkedTask].filter((task) => task.state === "doing");
    assert.ok(doing.length <= 1, `two owners after claim/recovery: ${doing.map((task) => task.owner).join(",")}`);
    const reservation = await readTaskReservation(directory, "0007");
    if (doing.length === 1) {
      assert.equal(reservation?.owner, doing[0].owner);
    } else {
      assert.equal(reservation, undefined);
    }

    await claimTask({
      rootDirectory: linked,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "owner-b",
    }).catch(() => undefined);
    const afterPrimary = (await loadTaskFile(taskPath)).task;
    const afterLinked = (await loadTaskFile(join(linked, ".tasks", basename(taskPath)))).task;
    const afterDoing = [afterPrimary, afterLinked].filter((task) => task.state === "doing");
    assert.ok(afterDoing.length <= 1, `two owners after competing claim: ${afterDoing.map((task) => task.owner).join(",")}`);
  });
});

test("recovery and claim serialize when recovery wins and never leave two owners", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await acquireTaskReservation(directory, "0007", "owner-a");
    const linked = await createLinkedClaimCheckout(directory);

    let signalRecoveryLocked!: () => void;
    const recoveryLocked = new Promise<void>((resolve) => { signalRecoveryLocked = resolve; });
    let releaseRecovery!: () => void;
    const recovery = recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Operator transfers the orphaned claim.",
      toOwner: "owner-b",
      coordination: {
        afterAcquire: async () => {
          await new Promise<void>((resolve) => {
            releaseRecovery = resolve;
            signalRecoveryLocked();
          });
        },
      },
    });
    await recoveryLocked;

    let claimAcquired = false;
    const claim = claimTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "owner-a",
      coordination: {
        timeoutMs: 5_000,
        afterAcquire: async () => { claimAcquired = true; },
      },
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(claimAcquired, false, "claim must wait while recovery holds the shared lock");

    releaseRecovery();
    await recovery;
    const claimOutcome = await claim.then(() => "claimed" as const, () => "refused" as const);
    assert.equal(claimOutcome, "refused");

    const primaryTask = (await loadTaskFile(taskPath)).task;
    const linkedTask = (await loadTaskFile(join(linked, ".tasks", basename(taskPath)))).task;
    const doing = [primaryTask, linkedTask].filter((task) => task.state === "doing");
    assert.equal(doing.length, 1);
    assert.equal(doing[0].owner, "owner-b");
    const reservation = await readTaskReservation(directory, "0007");
    assert.equal(reservation?.owner, "owner-b");
  });
});

test("sibling recovery cannot release a live claim in another checkout", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const linked = await createLinkedClaimCheckout(directory);

    await assert.rejects(
      () => recoverTaskClaim({
        rootDirectory: linked,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-recovery",
        reason: "Sibling recovery must not release a live claim.",
      }),
      /run recovery from that checkout/,
    );

    const task = (await loadTaskFile(taskPath)).task;
    assert.equal(task.state, "doing");
    assert.equal(task.owner, "owner-a");
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");
    await assert.rejects(
      () => claimTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b" }),
      /reserved in the shared Git scope by owner-a/,
    );
    const linkedTask = (await loadTaskFile(join(linked, ".tasks", basename(taskPath)))).task;
    assert.notEqual(linkedTask.state, "doing");
  });
});

test("recovery may clear a reservation whose owning checkout is gone", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await acquireTaskReservation(directory, "0007", "owner-a", { targetCheckoutId: "checkout:deleted-owner" });
    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "The claiming checkout was deleted; clear the orphan reservation.",
    });
    assert.equal(recovered.applied, true);
    assert.equal(recovered.record?.toOwner, null);
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
  });
});

test("a malformed shared coordination lock fails with exact manual recovery guidance", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    const lockPath = join(directory, ".git", "apk-task-locks", "0007.lock");
    await mkdir(dirname(lockPath), { recursive: true });
    await writeFile(lockPath, "{}\n");
    await assert.rejects(
      () => claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      /remove this exact lock file manually/,
    );
    await rm(lockPath);
    const claimed = await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    assert.equal(claimed.state, "doing");
    assert.equal(claimed.owner, "owner-a");
  });
});

test("recovery clears an orphan reservation after the claiming checkout directory is deleted", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    const linked = await createLinkedClaimCheckout(directory);
    await registerAgent(linked, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");
    await rm(linked, { recursive: true, force: true });

    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "The claiming checkout directory was deleted.",
    });
    assert.equal(recovered.applied, true);
    assert.equal(recovered.record?.toOwner, null);
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
  });
});

test("recovery clears an orphan reservation after the claiming checkout becomes prunable", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    const linked = await createLinkedClaimCheckout(directory);
    await registerAgent(linked, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");
    // Remove the linked gitdir file while keeping the checkout directory so Git reports it as prunable.
    await rm(join(linked, ".git"));

    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "The claiming checkout is prunable.",
    });
    assert.equal(recovered.applied, true);
    assert.equal(recovered.record?.toOwner, null);
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
  });
});

test("a created managed workspace can claim and transition its own task", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "handoff" });
    const workspace = created.record.worktreePath;
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");

    // The creator checkout is fenced out after the handoff.
    await assert.rejects(
      () => startTaskEpoch({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "owner-a",
        reason: "pre-handoff epoch",
      }),
      /reserved in the shared Git scope by owner-a/,
    );

    const claimed = await claimTask({ rootDirectory: workspace, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    assert.equal(claimed.state, "doing");
    assert.equal(claimed.owner, "owner-a");
    const epoch = await startTaskEpoch({
      rootDirectory: workspace,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "owner-a",
      reason: "handoff epoch",
    });
    assert.ok(epoch.baselineId);
    const reviewed = await reviewTask({ rootDirectory: workspace, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    assert.equal(reviewed.state, "review");
    const released = await releaseTask({ rootDirectory: workspace, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    assert.equal(released.state, "todo");
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
  });
});

test("a sibling checkout cannot steal a handed-off reservation", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "first" });
    const workspace = created.record.worktreePath;
    await claimTask({ rootDirectory: workspace, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });

    const sibling = await createLinkedClaimCheckout(directory);
    await registerAgent(sibling, { id: "owner-a", platform: "generic", model: "fixture" });
    const siblingTaskPath = join(sibling, ".tasks", basename(taskPath));
    const { task } = await loadTaskFile(siblingTaskPath);
    await writeTaskFile(siblingTaskPath, { ...task, state: "doing", owner: "owner-a" }, sibling);

    await assert.rejects(
      () => createWorkspace({ rootDirectory: sibling, taskId: "0007", owner: "owner-a", name: "hijack" }),
      /already has managed workspace|bound to another checkout|run the handoff from its current checkout/,
    );
    await assert.rejects(
      () => rebindTaskReservation(directory, "0007", "owner-a", {
        checkoutPath: sibling,
        sourceCheckoutPath: sibling,
      }),
      /bound to another checkout/,
    );
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");
    const epoch = await startTaskEpoch({
      rootDirectory: workspace,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "owner-a",
      reason: "workspace still owns the reservation",
    });
    assert.ok(epoch.baselineId);
  });
});

test("a linked checkout creates a canonical workspace proved from every checkout", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    const linked = await createLinkedClaimCheckout(directory);
    await registerAgent(linked, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const created = await createWorkspace({ rootDirectory: linked, taskId: "0007", owner: "owner-a", name: "canonical" });
    assert.ok(created.record.worktreePath.startsWith(join(directory, ".apk-workspaces")), created.record.worktreePath);
    assert.equal((await readAllWorkspaceRecords(directory)).records.some((record) => record.id === created.record.id), true);
    assert.equal((await readAllWorkspaceRecords(linked)).records.length, 0);

    for (const root of [directory, linked, created.record.worktreePath]) {
      const status = (await listWorkspaceStatuses(root)).find((entry) => entry.id === created.record.id);
      assert.equal(status?.state, "active");
      const inventory = await listCommonGitWorktreeInventory(root);
      const entry = inventory.entries.find((candidate) => candidate.workspaceId === created.record.id);
      assert.equal(entry?.state, "managed");
      assert.equal(entry?.ownership, "proved");
      assert.equal(inventory.primary.path, directory);
    }

    await assert.rejects(
      () => createWorkspace({ rootDirectory: linked, taskId: "0007", owner: "owner-a", name: "duplicate" }),
      /already has managed workspace|bound to another checkout/,
    );
  });
});

test("separate-git-dir and bare layouts fail closed for canonical workspaces", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const work = join(directory, "work");
    const admin = join(directory, "admin.git");
    await mkdir(work, { recursive: true });
    await execFileAsync("git", ["init", "--quiet", "--separate-git-dir", admin, work]);
    const separate = await listCommonGitWorktreeInventory(work);
    assert.equal(separate.complete, false);
    assert.match(separate.diagnostics.join("\n"), /canonical primary checkout unsupported/i);

    const bare = join(directory, "bare.git");
    await execFileAsync("git", ["init", "--quiet", "--bare", bare]);
    const bareInventory = await listCommonGitWorktreeInventory(bare);
    assert.equal(bareInventory.complete, false);
  });
});

test("inventory reports legacy side-checkout workspaces without reclassifying them", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    const linked = await createLinkedClaimCheckout(directory);
    await mkdir(join(linked, ".apk-workspaces"), { recursive: true });
    await mkdir(join(linked, ".agentic", "workspaces"), { recursive: true });
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "legacy-nested", join(linked, ".apk-workspaces", "legacy"), "HEAD"], { cwd: directory });
    const inventory = await listCommonGitWorktreeInventory(directory, { includePaths: true });
    const legacy = inventory.entries.filter((entry) => entry.state === "legacy-side-checkout");
    assert.ok(legacy.length >= 2);
    assert.ok(legacy.some((entry) => (entry.path ?? "").includes(".apk-workspaces/legacy")));
    for (const entry of legacy) {
      assert.match(entry.reason, /Legacy side-checkout/);
      assert.equal(entry.ownership, "unknown");
      assert.equal(entry.workspaceId, undefined);
    }
  });
});

test("missing-workspace cleanup releases the branch reservation from any checkout", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "missing" });
    const linked = await createLinkedClaimCheckout(directory);
    const branchId = branchReservationId(created.record.branch);
    assert.equal((await readTaskReservation(directory, branchId))?.owner, "owner-a");
    await rm(created.record.worktreePath, { recursive: true, force: true });
    await execFileAsync("git", ["worktree", "prune"], { cwd: directory });
    const removed = await removeWorkspace({ rootDirectory: linked, id: created.record.id, apply: true });
    assert.equal(removed.removed, true);
    assert.equal(await readTaskReservation(directory, branchId), undefined);
    assert.equal((await readAllWorkspaceRecords(directory)).records.length, 0);
  });
});

test("full cleanup from a linked checkout retires the canonical record", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { created, linked } = await setupCanonicalCleanupFixture(directory);
    const removed = await removeWorkspace({ rootDirectory: linked, id: created.record.id, apply: true });
    assert.equal(removed.removed, true);
    assert.equal((await readAllWorkspaceRecords(directory)).records.length, 0);
  });
});

async function gitCommonDirectory(directory: string): Promise<string> {
  const { stdout } = await execFileAsync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: directory });
  return stdout.trim();
}

async function trackedDirectory(checkout: string): Promise<string> {
  const { stdout } = await execFileAsync("git", ["ls-files"], { cwd: checkout });
  const nested = stdout.split("\n").find((path) => path.includes("/"));
  assert.ok(nested, "fixture checkout needs a tracked subdirectory");
  return join(checkout, dirname(nested));
}

test("N1 recovery accepts only the sealed .git pointer after native registration removal", { timeout: 60_000, skip: process.platform !== "linux" || process.getuid?.() === 0 }, async () => {
  await withTempDirectory(async (directory) => {
    const { created, linked } = await setupCanonicalCleanupFixture(directory);
    const workspace = created.record.worktreePath;
    const common = await gitCommonDirectory(directory);
    const pointer = join(workspace, ".git");
    const original = await readFile(pointer);
    const other = await readFile(join(linked, ".git"));
    const cleanup = () => removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true });
    // Keep .git regardless of readdir order. The seal still needs a writable task directory.
    await mkdir(join(workspace, ".tasks"), { recursive: true });
    await chmod(workspace, 0o555);
    try {
      await assert.rejects(cleanup(), /native worktree removal returned an error/);
      assert.deepEqual(await readFile(pointer), original);
    } finally {
      await chmod(workspace, 0o755);
    }
    const sealed = await readLifecycleRemovalIntent(common);
    assert.ok(sealed?.nativeStarted && sealed.registration);
    assert.equal(sealed.phase, "preserved");
    assert.equal(original.toString(), `gitdir: ${sealed.registration.path}\n`);
    await assert.rejects(fsPromises.lstat(sealed.registration.path), { code: "ENOENT" });

    for (const changed of [other, Buffer.from(`gitdir: ${sealed.registration.path}/../other\n`),
      Buffer.from(`gitdir: ${sealed.registration.path} \n`), Buffer.concat([original, Buffer.from("notes")])]) {
      await writeFile(pointer, changed);
      await assert.rejects(cleanup(), /neither tracked content .* nor preserved lifecycle bytes .*\.git/);
      assert.deepEqual(await readFile(pointer), changed);
      assert.deepEqual(await readLifecycleRemovalIntent(common), sealed);
    }
    await unlink(pointer);
    await symlink(join(linked, ".git"), pointer);
    await assert.rejects(cleanup(), /\.git|symbolic link/);
    assert.equal(await fsPromises.readlink(pointer), join(linked, ".git"));
    await unlink(pointer);
    await writeFile(pointer, original);
    assert.equal((await cleanup()).removed, true);
    assert.equal(await readLifecycleRemovalIntent(common), undefined);
    assert.equal((await readAllWorkspaceRecords(directory)).records.length, 0);
    assert.deepEqual(await readFile(join(linked, ".git")), other);
    await assert.rejects(fsPromises.lstat(workspace), { code: "ENOENT" });
  });
});

test("C1 a failed native removal fences only its checkout and resumes from proof", { timeout: 60_000, skip: process.platform !== "linux" || process.getuid?.() === 0 }, async () => {
  await withTempDirectory(async (directory) => {
    const { created, linked } = await setupCanonicalCleanupFixture(directory);
    const workspace = created.record.worktreePath;
    const commonDirectory = await gitCommonDirectory(directory);
    const beforeRemovalAdmin = (await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: workspace })).stdout.trim();
    assert.ok(beforeRemovalAdmin);
    const backupAdmin = join(commonDirectory, "fixture-administration-backup");
    await fsPromises.cp(beforeRemovalAdmin, backupAdmin, { recursive: true });
    const locked = await trackedDirectory(workspace);
    await chmod(locked, 0o555);
    try {
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /native worktree removal returned an error.*Only this checkout stays fenced/s);
      const common = await gitCommonDirectory(directory);
      const intent = await readLifecycleRemovalIntent(common);
      assert.equal(intent?.phase, "preserved");
      assert.equal(intent?.nativeStarted, true);
      // Unrelated writers keep publishing; readers use the receipt, not the residue.
      await registerAgent(directory, { id: "bystander", platform: "generic", model: "fixture" });
      const discovery = await listLifecycleSources(directory, true);
      assert.equal(discovery.complete, true, discovery.diagnostics.join("; "));
      assert.equal(discovery.sources.some((source) => source.root === intent?.worktreePath), false);
      const status = await summarizeStatus(directory);
      assert.equal(status.pendingRemoval?.state, "native-interrupted");
      assert.match(status.pendingRemoval?.next ?? "", new RegExp(`cleanup ${created.record.id} --apply`));
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true, rollback: true }), /Rollback is refused once native removal .* has started/);
      // Still failing cause: actionable, still scoped, intent retained; the
      // partial residue is back at the checkout path.
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /could not be deleted \(EACCES\)\. Verified residue remains at /);
      assert.ok(await readLifecycleRemovalIntent(common));
      assert.ok(await stat(locked));
      assert.deepEqual((await readdir(dirname(workspace))).filter((name) => name.startsWith(".removing-")), []);
    } finally {
      await chmod(locked, 0o755).catch(() => undefined);
    }
    // Residue that is neither tracked content nor receipt bytes is never
    // deleted; the refused residue also returns to the checkout path.
    await writeFile(join(workspace, "operator-notes.txt"), "keep me\n");
    await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /neither tracked content .* nor preserved lifecycle bytes \(operator-notes\.txt\)/);
    assert.equal(await readFile(join(workspace, "operator-notes.txt"), "utf8"), "keep me\n");
    await rm(join(workspace, "operator-notes.txt"));
    const sealed = await readLifecycleRemovalIntent(await gitCommonDirectory(directory));
    assert.ok(sealed?.registration);
    const originalAdmin = sealed.registration.path;
    const parkedAdmin = join(commonDirectory, "fixture-original-administration");
    const adminSurvived = await rename(originalAdmin, parkedAdmin).then(() => true, (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false;
      throw error;
    });
    try {
      await mkdir(originalAdmin);
      await writeFile(join(originalAdmin, "gitdir"), "unrelated checkout\n");
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /matching registration|inventory|complete/i);
      assert.ok(await stat(locked));
      await rm(originalAdmin, { recursive: true });
      await fsPromises.symlink(join(commonDirectory, "absent-admin"), originalAdmin);
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /matching registration|inventory|complete|symbolic link/i);
      assert.ok(await stat(locked));
      await rm(originalAdmin);
      await fsPromises.cp(backupAdmin, originalAdmin, { recursive: true });
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /original sealed Git administration witness/);
      assert.ok(await stat(locked));
    } finally {
      await rm(originalAdmin, { recursive: true, force: true });
      if (adminSurvived) await rename(parkedAdmin, originalAdmin);
    }
    const conflicting = join(linked, ".agentic", "evidence.jsonl");
    const original = await appendTaskEvidence(directory, {
      id: "late-conflict",
      taskId: "0007",
      runId: "late-conflict",
      agent: "bystander",
      gateEligible: false,
      type: "report",
      result: "pass",
      subject: {
        taskId: "0007", repository: "none",
        baselineId: "unknown", candidateId: "candidate:unknown", worktreeId: "worktree:unknown",
      },
    });
    await mkdir(dirname(conflicting), { recursive: true });
    await writeFile(conflicting, `${JSON.stringify({ ...original, summary: "different fixture evidence" })}\n`);
    const sealedGeneration = (await stat(workspace, { bigint: true })).ino;
    await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /conflicting or ambiguous records/i);
    assert.equal((await stat(workspace, { bigint: true })).ino, sealedGeneration);
    assert.ok(await stat(locked));
    await rm(conflicting);
    const parked = `${linked}-parked`;
    await rename(linked, parked);
    try {
      const before = await stat(workspace, { bigint: true });
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /inventory|coverage|complete/i);
      const after = await stat(workspace, { bigint: true });
      assert.equal(after.ino, before.ino);
      assert.ok(await stat(locked));
      assert.deepEqual((await readdir(dirname(workspace))).filter((name) => name.startsWith(".removing-")), []);
    } finally {
      await rename(parked, linked);
    }
    // Replace the quarantine after its contents were verified, while the
    // final publication guard is being acquired. Neither tree may be retired.
    const quarantine = join(dirname(workspace), `.removing-${created.record.id}`);
    const parkedResidue = `${quarantine}-original`;
    const originalLink = fsPromises.link;
    let replaced = false;
    fsPromises.link = async (from, to) => {
      if (!replaced && String(to).endsWith("apk-lifecycle-publication.lock")
        && JSON.parse(await readFile(String(from), "utf8")).command === "workspace recovery removal") {
        await rename(quarantine, parkedResidue);
        await mkdir(quarantine);
        await writeFile(join(quarantine, "new-fixture"), "keep");
        replaced = true;
      }
      return originalLink(from, to);
    };
    syncBuiltinESMExports();
    try {
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /Cannot restore the original workspace safely/);
    } finally {
      fsPromises.link = originalLink;
      syncBuiltinESMExports();
    }
    assert.equal(replaced, true);
    assert.equal(await readFile(join(quarantine, "new-fixture"), "utf8"), "keep");
    assert.equal((await stat(parkedResidue, { bigint: true })).ino, sealedGeneration);
    assert.deepEqual(await readLifecycleRemovalIntent(commonDirectory), sealed);
    await rename(quarantine, join(directory, "retained-fixture"));
    await rename(parkedResidue, quarantine);
    const resumed = await removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(resumed.removed, true);
    assert.equal(await readLifecycleRemovalIntent(await gitCommonDirectory(directory)), undefined);
    assert.equal((await readAllWorkspaceRecords(directory)).records.length, 0);
    assert.equal((await summarizeStatus(directory)).pendingRemoval, undefined);
    await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /Workspace record not found/);
  });
});

test("C1 an unverifiable native removal stays fenced without technical quiescence", { timeout: 60_000, skip: process.platform !== "linux" || process.getuid?.() === 0 }, async () => {
  await withTempDirectory(async (directory) => {
    const { created } = await setupCanonicalCleanupFixture(directory);
    const workspace = created.record.worktreePath;
    const common = await gitCommonDirectory(directory);
    const locked = await trackedDirectory(workspace);
    await chmod(locked, 0o555);
    try {
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /native worktree removal returned an error/);
    } finally {
      await chmod(locked, 0o755).catch(() => undefined);
    }
    const interrupted = await readLifecycleRemovalIntent(common);
    assert.ok(interrupted?.nativeAttempt);
    const unverifiable = { ...interrupted };
    delete unverifiable.nativeAttempt;
    await publishLifecycleRemovalIntent(common, unverifiable);
    const status = await summarizeStatus(directory);
    assert.equal(status.pendingRemoval?.state, "native-unverifiable");
    assert.match(status.pendingRemoval?.next ?? "", /no supported destructive recovery/);
    await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }), /unsettled.*No additional Git operation was started/s);
    await assert.rejects(removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true, rollback: true }), /unsettled/);
    assert.deepEqual(await readLifecycleRemovalIntent(common), unverifiable);
    assert.equal((await readAllWorkspaceRecords(directory)).records.length, 1);
  });
});

test("post-restart inspection retains an interrupted checkout and its proof across a boot mismatch", {
  timeout: 60_000, skip: process.platform !== "linux" || process.getuid?.() === 0,
}, async () => {
  await withTempDirectory(async (directory) => {
    const { created } = await setupCanonicalCleanupFixture(directory);
    const { branch, id, worktreePath } = created.record;
    // Give preservation an actual local journal before inducing a Git error.
    await registerAgent(worktreePath, { id: "restart-witness", platform: "generic", model: "fixture" });
    const locked = await trackedDirectory(worktreePath);
    await chmod(locked, 0o555);
    try {
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id, apply: true }), /native worktree removal returned an error/);
    } finally {
      await chmod(locked, 0o755);
    }
    const common = await gitCommonDirectory(directory);
    const intent = await readLifecycleRemovalIntent(common);
    assert.ok(intent?.nativeAttempt && intent.registration && intent.receipt);
    assert.equal(intent.phase, "preserved");
    // Only change the synthetic attempt's boot witness. A missing PID after
    // this point cannot prove quiescence in the original boot.
    const identity = intent.nativeAttempt.identity;
    const boot = "00000000-0000-0000-0000-000000000000";
    assert.notEqual(identity.boot, boot);
    await publishLifecycleRemovalIntent(common, {
      ...intent, nativeAttempt: { ...intent.nativeAttempt, identity: { ...identity, boot } },
    });

    const capture = async () => {
      const info = await stat(worktreePath, { bigint: true });
      return {
        generation: [info.dev, info.ino, info.birthtimeNs],
        residue: await readFile(join(locked, "seed.ts")),
        records: await readAllWorkspaceRecords(directory),
        reservation: await readTaskReservation(directory, branchReservationId(branch)),
        intent: await readFile(join(common, LIFECYCLE_REMOVAL_INTENT)),
        receipt: await readFile(join(common, PRESERVED_LIFECYCLE_DIRECTORY, intent.receipt + ".json")),
        registrations: (await execFileAsync("git", ["worktree", "list", "--porcelain", "-z"], { cwd: directory })).stdout,
        tip: (await execFileAsync("git", ["rev-parse", "--verify", "refs/heads/" + branch], { cwd: directory })).stdout.trim(),
      };
    };
    const before = await capture();
    assert.equal(before.tip, intent.head);
    assert.equal(before.reservation?.workspaceId, id);
    assert.equal(before.records.records[0]?.id, id);
    assert.match(before.receipt.toString(), /restart-witness/);
    const entry = join(process.cwd(), "dist/cli/index.js");
    for (let attempt = 0; attempt < 2; attempt++) {
      const { stdout } = await execFileAsync(process.execPath, [entry, "workspaces", "inventory", "--json"], { cwd: directory });
      const { capacity } = JSON.parse(stdout);
      assert.equal(capacity.pendingCleanup, "native-unverifiable");
      assert.match(capacity.next, /retain the pending intent and receipt/i);
      const status = await summarizeStatus(directory);
      assert.equal(status.pendingRemoval?.state, "native-unverifiable");
      assert.match(status.pendingRemoval?.detail ?? "", /boot or PID namespace/);
      assert.match(status.pendingRemoval?.next ?? "", /no supported destructive recovery/);
      assert.deepEqual(await capture(), before);
    }
    await assert.rejects(removeWorkspace({ rootDirectory: directory, id, apply: true }), /unsettled/);
    assert.deepEqual(await capture(), before);
  });
});

test("C1 a sealed checkout refuses its own writers while other checkouts publish, until rollback", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { created, linked } = await setupCanonicalCleanupFixture(directory);
    const workspace = created.record.worktreePath;
    const common = await gitCommonDirectory(directory);
    const { stdout: head } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: workspace });
    const admin = (await execFileAsync("git", ["rev-parse", "--absolute-git-dir"], { cwd: workspace })).stdout.trim();
    const adminInfo = await stat(admin, { bigint: true });
    const info = await stat(workspace, { bigint: true });
    const record = (await readAllWorkspaceRecords(directory)).records.find((entry) => entry.id === created.record.id)!;
    await publishLifecycleRemovalIntent(common, {
      version: 1, workspaceId: record.id, worktreePath: await fsPromises.realpath(workspace),
      binding: createHash("sha256").update(JSON.stringify(record)).digest("hex"),
      generation: `${info.dev}:${info.ino}`, head: head.trim(), phase: "sealed", receipt: null, nativeStarted: false,
      registration: { path: admin, generation: `${adminInfo.dev}:${adminInfo.ino}:${adminInfo.birthtimeNs}` },
    });
    await assert.rejects(withLifecyclePublication(workspace, "fixture writer", async () => assert.fail("sealed checkout published")), /lifecycle writes here are fenced/);
    const legacy = join(workspace, ".agentic", "agents.jsonl");
    const legacyAgent = '{"id":"sealed-legacy","platform":"codex","model":"fixture"}\n';
    await mkdir(dirname(legacy), { recursive: true });
    await writeFile(legacy, legacyAgent);
    await assert.rejects(migrateAgentLogs(workspace, { removeLegacy: true }), /lifecycle writes here are fenced/);
    assert.equal(await readFile(legacy, "utf8"), legacyAgent);
    await assert.rejects(stat(join(dirname(legacy), "agents", "sealed-legacy.json")), { code: "ENOENT" });
    await withLifecyclePublication(linked, "fixture writer", async () => undefined);
    await registerAgent(directory, { id: "bystander", platform: "generic", model: "fixture" });
    const preview = await removeWorkspace({ rootDirectory: directory, id: record.id });
    assert.match(preview.reason, /pending removal \(sealed\)/);
    const parkedAdmin = join(common, "fixture-original-administration");
    await rename(admin, parkedAdmin);
    try {
      await fsPromises.cp(parkedAdmin, admin, { recursive: true });
      await assert.rejects(removeWorkspace({ rootDirectory: directory, id: record.id, apply: true, rollback: true }),
        /original sealed Git administration witness/);
      assert.ok(await readLifecycleRemovalIntent(common));
    } finally {
      await rm(admin, { recursive: true, force: true });
      await rename(parkedAdmin, admin);
    }
    const rolledBack = await removeWorkspace({ rootDirectory: directory, id: record.id, apply: true, rollback: true });
    assert.equal(rolledBack.removed, false);
    assert.equal(await readLifecycleRemovalIntent(common), undefined);
    assert.deepEqual((await migrateAgentLogs(workspace, { removeLegacy: true })).agentsWritten, ["sealed-legacy"]);
    await assert.rejects(stat(legacy), { code: "ENOENT" });
    await withLifecyclePublication(workspace, "fixture writer", async () => undefined);
    await writeFile(join(common, "apk-lifecycle-removal.json"), "{\n", { flag: "wx", mode: 0o600 });
    const unresolved = (await listWorkspaceStatuses(directory)).find((entry) => entry.id === record.id);
    assert.equal(unresolved?.safeToCleanup, false);
    assert.match(unresolved?.reason ?? "", /pending removal intent can be read/);
    assert.equal((await summarizeStatus(directory)).pendingRemoval?.state, "unreadable");
  });
});

test("C1 the removal seal waits for an archived-task writer in the target checkout", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { created } = await setupCanonicalCleanupFixture(directory, { trackedArchive: true });
    const workspace = created.record.worktreePath;
    const common = await gitCommonDirectory(directory);
    const hold = (path: string) => {
      let release!: () => void;
      let acquired!: () => void;
      const ready = new Promise<void>((resolveReady) => { acquired = resolveReady; });
      const done = withLocalMutationLock({ path, kind: "task-mutation", command: "fixture writer", timeoutMs: 20_000, retryMs: 10 }, async () => {
        acquired();
        await new Promise<void>((resolveHeld) => { release = resolveHeld; });
      });
      return { ready, done, release: () => release() };
    };
    // Hold the active-task lock so cleanup passes its eligibility checks and
    // then waits at the seal; an archived-task writer is admitted meanwhile.
    const active = hold(join(workspace, ".tasks", ".apk.lock"));
    await active.ready;
    const cleanup = removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true }).then(
      () => undefined, (error: Error) => error);
    await new Promise((resolveWait) => setTimeout(resolveWait, 1_500));
    const archived = hold(join(workspace, ".tasks", "archive", ".apk.lock"));
    await archived.ready;
    active.release();
    await active.done;
    const refusal = await cleanup;
    archived.release();
    await archived.done;
    // The seal never published while the archived writer held its lock.
    assert.ok(refusal instanceof Error);
    assert.doesNotMatch(refusal.message, /Complete Git status|changed before it could be sealed/);
    assert.equal(await readLifecycleRemovalIntent(common), undefined);
    assert.ok(await stat(workspace));
    const removed = await removeWorkspace({ rootDirectory: directory, id: created.record.id, apply: true });
    assert.equal(removed.removed, true);
  });
});

test("C1 resume refuses a different directory at the sealed workspace path", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { created } = await setupCanonicalCleanupFixture(directory);
    const workspace = created.record.worktreePath;
    const common = await gitCommonDirectory(directory);
    const { stdout: head } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: workspace });
    const record = (await readAllWorkspaceRecords(directory)).records.find((entry) => entry.id === created.record.id)!;
    await publishLifecycleRemovalIntent(common, {
      version: 1, workspaceId: record.id, worktreePath: await fsPromises.realpath(workspace),
      binding: createHash("sha256").update(JSON.stringify(record)).digest("hex"),
      generation: "1:1", head: head.trim(), phase: "preserved", receipt: null, nativeStarted: false,
    });
    await assert.rejects(removeWorkspace({ rootDirectory: directory, id: record.id, apply: true }), /A different directory now occupies/);
    assert.ok(await readLifecycleRemovalIntent(common));
    assert.ok(await stat(workspace));
  });
});

test("full cleanup from the managed workspace retires the canonical record", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { created } = await setupCanonicalCleanupFixture(directory);
    const removed = await removeWorkspace({ rootDirectory: created.record.worktreePath, id: created.record.id, apply: true });
    assert.equal(removed.removed, true);
    assert.equal((await readAllWorkspaceRecords(directory)).records.length, 0);
  });
});

test("concurrent create from primary and linked checkouts keeps one workspace", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    const linked = await createLinkedClaimCheckout(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(linked, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(join(linked, ".tasks", basename(taskPath)), task, linked);

    const results = await Promise.allSettled([
      createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "concurrent-primary" }),
      createWorkspace({ rootDirectory: linked, taskId: "0007", owner: "owner-a", name: "concurrent-linked" }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal((await readAllWorkspaceRecords(directory)).records.length, 1);
  });
});

test("adoption refuses a second managed workspace for the same task", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "first" });
    await execFileAsync("git", ["worktree", "add", "-q", "-b", "adopt-second", join(directory, ".apk-workspaces", "adopt-second"), "HEAD"], { cwd: directory });
    await assert.rejects(
      () => adoptWorkspace({ rootDirectory: directory, id: "adopt-second", taskId: "0007", owner: "owner-a", actor: "operator" }),
      /already has managed workspace/,
    );
  });
});

test("prepare claims a todo task while the primary holds an uncommitted mutable task", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await writeTaskFile(join(directory, ".tasks", "0008-uncommitted.md"), {
      ...TASK,
      id: "0008",
      title: "Uncommitted",
      state: "doing",
      owner: "owner-a",
      dependsOn: [],
      contextFiles: ["AGENTS.md"],
      allowedFiles: [".tasks/0008-*"],
      forbiddenFiles: [],
      verification: [],
      verificationCommands: [],
    }, directory);

    const result = await prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" });
    assert.ok(result.checkoutPath.includes(".apk-workspaces"));
    assert.equal(result.claimed, true);
    const targetTask = (await loadTaskFile(join(result.checkoutPath, ".tasks", basename(taskPath)))).task;
    assert.equal(targetTask.state, "doing");
    assert.equal(targetTask.owner, "owner-a");
    assert.equal((await loadTaskFile(taskPath)).task.state, "todo");
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");
    assert.equal((await listWorkspaceStatuses(directory)).find((entry) => entry.taskId === "0007")?.state, "active");
  });
});

test("prepare fails closed when the pinned snapshot contains another mutable task", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await writeTaskFile(join(directory, ".tasks", "0008-committed.md"), {
      ...TASK,
      id: "0008",
      title: "Committed",
      state: "doing",
      owner: "owner-a",
      dependsOn: [],
      contextFiles: ["AGENTS.md"],
      allowedFiles: [".tasks/0008-*"],
      forbiddenFiles: [],
      verification: [],
      verificationCommands: [],
    }, directory);
    await execFileAsync("git", ["add", "-A"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "committed mutable task"], { cwd: directory });
    await assert.rejects(
      () => prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" }),
      /pinned snapshot already contains mutable task/,
    );
  });
});

test("prepare resumes an interruption after the workspace record and claim are published", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await assert.rejects(
      () => prepareWorkspace({
        rootDirectory: directory,
        taskId: "0007",
        owner: "owner-a",
        hooks: { afterRecord: () => { throw new Error("injected interruption"); } },
      }),
      /injected interruption/,
    );
    const records = (await readAllWorkspaceRecords(directory)).records.filter((record) => record.taskId === "0007");
    assert.equal(records.length, 1);
    const retried = await prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" });
    assert.equal(retried.record.id, records[0].id);
    assert.equal(retried.claimed, true);
    assert.equal((await readAllWorkspaceRecords(directory)).records.filter((record) => record.taskId === "0007").length, 1);
  });
});

test("concurrent prepare converges on one managed workspace", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    const linked = await createLinkedClaimCheckout(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(linked, { id: "owner-a", platform: "generic", model: "fixture" });
    const results = await Promise.allSettled([
      prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" }),
      prepareWorkspace({ rootDirectory: linked, taskId: "0007", owner: "owner-a" }),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    assert.ok(fulfilled.length >= 1);
    assert.equal((await readAllWorkspaceRecords(directory)).records.filter((record) => record.taskId === "0007").length, 1);
  });
});

test("prepare resumes an interruption after worktree creation or rebind", { timeout: 60_000 }, async () => {
  for (const phase of ["afterWorktree", "afterRebind"] as const) {
    await withTempDirectory(async (directory) => {
      await initClaimRepo(directory);
      await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
      await assert.rejects(
        () => prepareWorkspace({
          rootDirectory: directory,
          taskId: "0007",
          owner: "owner-a",
          hooks: { [phase]: () => { throw new Error(`injected ${phase}`); } },
        }),
        new RegExp(`injected ${phase}`),
      );
      const retried = await prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" });
      assert.equal(retried.claimed, true);
      assert.equal((await readAllWorkspaceRecords(directory)).records.filter((record) => record.taskId === "0007").length, 1);
      assert.equal((await loadTaskFile(join(retried.checkoutPath, ".tasks", "0007-recovery-fixture.md"))).task.state, "doing");
    });
  }
});

test("prepare refuses foreign-owned records and interrupted intents", { timeout: 60_000 }, async () => {
  for (const phase of ["afterWorktree", "afterRecord"] as const) {
    await withTempDirectory(async (directory) => {
      await initClaimRepo(directory);
      await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
      await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
      await assert.rejects(
        () => prepareWorkspace({
          rootDirectory: directory,
          taskId: "0007",
          owner: "owner-b",
          hooks: { [phase]: () => { throw new Error(`injected ${phase}`); } },
        }),
        new RegExp(`injected ${phase}`),
      );
      await forceReleaseTaskReservation(directory, "0007", "owner-b");
      await assert.rejects(
        () => prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" }),
        /owned by owner-b/,
      );
    });
  }
});

test("prepare refuses a committed doing target contract before mutation", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, state: "doing", owner: "owner-a" }, directory);
    await execFileAsync("git", ["add", "-A"], { cwd: directory });
    await execFileAsync("git", ["commit", "--quiet", "-m", "doing target"], { cwd: directory });
    await writeTaskFile(taskPath, { ...task, state: "todo", owner: "none" }, directory);
    await assert.rejects(
      () => prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" }),
      /pinned snapshot; prepare requires an unclaimed todo task/,
    );
  });
});

test("prepare resumes interruptions after reservation and after claim", { timeout: 60_000 }, async () => {
  for (const phase of ["afterReservation", "afterClaim"] as const) {
    await withTempDirectory(async (directory) => {
      await initClaimRepo(directory);
      await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
      await assert.rejects(
        () => prepareWorkspace({
          rootDirectory: directory,
          taskId: "0007",
          owner: "owner-a",
          hooks: { [phase]: () => { throw new Error(`injected ${phase}`); } },
        }),
        new RegExp(`injected ${phase}`),
      );
      const retried = await prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" });
      assert.equal(retried.claimed, true);
      assert.equal((await readAllWorkspaceRecords(directory)).records.filter((record) => record.taskId === "0007").length, 1);
    });
  }
});

test("prepare uses the validated pinned SHA even if HEAD advances after reservation", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    const result = await prepareWorkspace({
      rootDirectory: directory,
      taskId: "0007",
      owner: "owner-a",
      hooks: {
        afterReservation: async () => {
          await writeTaskFile(join(directory, ".tasks", "0008-late.md"), {
            ...TASK,
            id: "0008",
            title: "Late mutable task",
            state: "doing",
            owner: "owner-a",
            dependsOn: [],
            contextFiles: ["AGENTS.md"],
            allowedFiles: [".tasks/0008-*"],
            forbiddenFiles: [],
            verification: [],
            verificationCommands: [],
          }, directory);
          await execFileAsync("git", ["add", "-A"], { cwd: directory });
          await execFileAsync("git", ["commit", "--quiet", "-m", "late mutable task"], { cwd: directory });
        },
      },
    });
    assert.equal(result.claimed, true);
    assert.equal((await loadTaskFile(join(result.checkoutPath, ".tasks", "0007-recovery-fixture.md"))).task.state, "doing");
  });
});

test("a failed claim baseline leaves no reservation or authoritative baseline", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    const baselinePath = join(directory, ".agentic", "task-baselines.jsonl");
    await mkdir(dirname(baselinePath), { recursive: true });
    await rm(baselinePath, { force: true });
    await mkdir(baselinePath);
    await assert.rejects(
      () => claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
    );
    await rm(baselinePath, { recursive: true, force: true });
    const task = (await loadTaskFile(taskPath)).task;
    assert.equal(task.state, "todo");
    assert.equal(task.owner, "none");
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
    assert.equal(await readTaskBaseline(directory, "0007"), undefined);
  });
});

test("terminal transitions clear the reservation even when the run log fails", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const runsDir = join(directory, ".agentic", "runs");
    await rm(runsDir, { recursive: true, force: true });
    await writeFile(runsDir, "not a directory\n", "utf8");
    await assert.rejects(
      () => releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
    );
    await rm(runsDir, { force: true });
    await mkdir(runsDir, { recursive: true });
    const released = (await loadTaskFile(taskPath)).task;
    assert.equal(released.state, "todo");
    assert.equal(released.owner, "none");
    assert.equal(await readTaskReservation(directory, "0007"), undefined);

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    await rm(runsDir, { recursive: true, force: true });
    await writeFile(runsDir, "not a directory\n", "utf8");
    await assert.rejects(
      () => cancelTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
    );
    await rm(runsDir, { force: true });
    await mkdir(runsDir, { recursive: true });
    const canceled = (await loadTaskFile(taskPath)).task;
    assert.equal(canceled.state, "canceled");
    assert.equal(canceled.owner, "none");
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
  });
});

test("terminal transition detects an unlink failure and reports both failures", { timeout: 30_000 }, async () => {
  if (process.platform === "win32" || process.getuid?.() === 0) return;
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const runsDir = join(directory, ".agentic", "runs");
    await rm(runsDir, { recursive: true, force: true });
    await writeFile(runsDir, "not a directory\n", "utf8");
    const reservationDir = join(directory, ".git", "apk-reservations");
    await chmod(reservationDir, 0o500);
    try {
      await assert.rejects(
        () => releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
        (error: unknown) => error instanceof Error
          && /run log failed/.test(error.message)
          && /Reservation release failed/.test(error.message),
      );
    } finally {
      await chmod(reservationDir, 0o755);
      await rm(runsDir, { force: true });
    }
    assert.notEqual(await readTaskReservation(directory, "0007"), undefined);
  });
});

test("a sibling checkout cannot force-release a reservation through cancel or block", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    const linked = await createLinkedClaimCheckout(directory);
    await registerAgent(linked, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });

    await assert.rejects(
      () => cancelTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      /reserved in the shared Git scope|another checkout/,
    );
    await assert.rejects(
      () => blockTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      /reserved in the shared Git scope|another checkout/,
    );
    assert.equal((await loadTaskFile(join(directory, ".tasks", "0007-recovery-fixture.md"))).task.state, "todo");
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");

    const released = await releaseTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    assert.equal(released.state, "todo");
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
  });
});

test("separate-git-dir with an admin .git directory fails closed", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const admin = join(directory, "admin");
    const work = join(directory, "work");
    await mkdir(admin, { recursive: true });
    await mkdir(work, { recursive: true });
    await execFileAsync("git", ["init", "--quiet", "--separate-git-dir", join(admin, ".git"), work]);
    const inventory = await listCommonGitWorktreeInventory(work);
    assert.equal(inventory.complete, false);
    assert.match(inventory.diagnostics.join("\n"), /canonical primary checkout unsupported|linked-worktree|primary/i);
    await assert.rejects(() => stat(join(admin, ".apk-workspaces")));
    await assert.rejects(() => stat(join(admin, ".agentic", "workspaces")));
  });
});

test("a symlinked base cannot authorize adoption or cleanup outside the repository", { timeout: 30_000 }, async () => {
  const outside = await mkdtemp(join(tmpdir(), "apk-outside-"));
  try {
    await withTempDirectory(async (directory) => {
      await initClaimRepo(directory);
      await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
      const created = await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "normal" });
      const baseRecord = (await readAllWorkspaceRecords(directory)).records.find((record) => record.id === created.record.id)!;
      await rm(join(directory, ".apk-workspaces"), { recursive: true, force: true });
      const external = join(outside, "adopted");
      await execFileAsync("git", ["worktree", "add", "-q", "-b", "ext-branch", external, "HEAD"], { cwd: directory });
      await writeFile(join(external, "OUTSIDE_SENTINEL.txt"), "keep\n", "utf8");
      await symlink(outside, join(directory, ".apk-workspaces"));

      await assert.rejects(
        () => adoptWorkspace({ rootDirectory: directory, id: "adopted", taskId: "0007", owner: "owner-a", actor: "operator" }),
        /symbolic link|outside the repository|containment/i,
      );

      await writeFile(workspaceRecordPath(directory, "outside"), JSON.stringify({
        ...baseRecord,
        id: "outside",
        worktreePath: external,
        worktreeId: `worktree:${"a".repeat(64)}`,
      }, null, 2), "utf8");
      await assert.rejects(
        () => removeWorkspace({ rootDirectory: directory, id: "outside", apply: true }),
        /symbolic link|outside the repository|unsafe|containment/i,
      );
      assert.equal(await readFile(join(external, "OUTSIDE_SENTINEL.txt"), "utf8"), "keep\n");
      const worktrees = await execFileAsync("git", ["worktree", "list", "--porcelain"], { cwd: directory });
      assert.match(worktrees.stdout, /adopted/);
    });
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
});

test("prepare rejects an existing record after the base is moved outside", { timeout: 30_000 }, async () => {
  const outside = await mkdtemp(join(tmpdir(), "apk-outside-"));
  try {
    await withTempDirectory(async (directory) => {
      const { taskPath } = await initClaimRepo(directory);
      await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
      await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "existing" });
      const { task } = await loadTaskFile(taskPath);
      await writeTaskFile(taskPath, { ...task, state: "todo", owner: "none" }, directory);
      await rename(join(directory, ".apk-workspaces"), join(outside, "moved-base"));
      await symlink(join(outside, "moved-base"), join(directory, ".apk-workspaces"));
      await assert.rejects(
        () => prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" }),
        /symbolic link|outside the repository|outside the canonical/i,
      );
    });
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
});

test("prepare rejects an interrupted intent whose destination is outside the canonical base", { timeout: 30_000 }, async () => {
  const outside = await mkdtemp(join(tmpdir(), "apk-outside-"));
  try {
    await withTempDirectory(async (directory) => {
      await initClaimRepo(directory);
      await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
      await assert.rejects(
        () => prepareWorkspace({
          rootDirectory: directory,
          taskId: "0007",
          owner: "owner-a",
          hooks: { afterWorktree: () => { throw new Error("injected after worktree"); } },
        }),
        /injected after worktree/,
      );
      const intentDir = join(directory, ".agentic", "workspaces", "intents");
      const [intentFile] = await readdir(intentDir);
      assert.ok(intentFile);
      const intentPath = join(intentDir, intentFile);
      const intent = JSON.parse(await readFile(intentPath, "utf8")) as Record<string, unknown>;
      const outsideTarget = join(outside, "intent-target");
      await mkdir(outsideTarget, { recursive: true });
      await writeFile(intentPath, JSON.stringify({ ...intent, worktreePath: outsideTarget }, null, 2), "utf8");
      await assert.rejects(
        () => prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" }),
        /outside the canonical workspace base/,
      );
    });
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
});

test("release handoff failure restores the doing state and keeps the reservation", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const baselinePath = join(directory, ".agentic", "task-baselines.jsonl");
    const backup = await readFile(baselinePath);
    await rm(baselinePath, { force: true });
    await mkdir(baselinePath);
    await assert.rejects(
      () => releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
    );
    await rm(baselinePath, { recursive: true, force: true });
    await writeFile(baselinePath, backup);
    const task = (await loadTaskFile(taskPath)).task;
    assert.equal(task.state, "doing");
    assert.equal(task.owner, "owner-a");
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");
  });
});

test("terminal orphan reservation recovery preserves terminal state and is idempotent", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, state: "canceled", owner: "none" }, directory);
    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Terminal reservation left by an interrupted process.",
    });
    assert.equal(recovered.applied, true);
    assert.equal((await loadTaskFile(taskPath)).task.state, "canceled");
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
    const again = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Terminal reservation left by an interrupted process.",
    });
    assert.equal(again.alreadyApplied, true);
  });
});

test("terminal reservation recovery survives a real process kill for done and canceled", { timeout: 60_000 }, async () => {
  for (const terminalState of ["canceled", "done"] as const) {
    await withTempDirectory(async (directory) => {
      const { taskPath } = await initClaimRepo(directory);
      await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
      const repo = process.cwd();
      const code = `import { loadTaskFile, writeTaskFile } from "file://${repo}/dist/core/tasks/index.js";
const root = process.env.APK_ROOT;
const taskPath = process.env.APK_TASK;
const terminalState = process.env.APK_STATE;
const { task } = await loadTaskFile(taskPath);
await writeTaskFile(taskPath, { ...task, state: terminalState, owner: terminalState === "canceled" ? "none" : task.owner }, root);
process.kill(process.pid, "SIGKILL");`;
      const outcome = await execFileAsync("node", ["--input-type=module", "--eval", code], {
        cwd: directory,
        env: { ...process.env, APK_ROOT: directory, APK_TASK: taskPath, APK_STATE: terminalState },
      }).then(() => ({ ok: true as const }), (error: unknown) => ({
        ok: false as const,
        signal: error && typeof error === "object" && "signal" in error ? String(error.signal) : undefined,
        stderr: error && typeof error === "object" && "stderr" in error ? String(error.stderr) : "",
      }));
      assert.equal(outcome.ok, false, outcome.ok ? "child unexpectedly survived" : outcome.stderr);
      assert.equal(outcome.signal, "SIGKILL", outcome.stderr);
      assert.equal((await loadTaskFile(taskPath)).task.state, terminalState);
      assert.notEqual(await readTaskReservation(directory, "0007"), undefined);
      const recovered = await recoverTaskClaim({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-recovery",
        reason: `Recover a reservation left by a killed ${terminalState} transition.`,
      });
      assert.equal(recovered.applied, true);
      assert.equal((await loadTaskFile(taskPath)).task.state, terminalState);
      assert.equal(await readTaskReservation(directory, "0007"), undefined);
    });
  }
});

// 0364: doneTask crash-consistency tests. Each window's persisted state is produced
// by a REAL child node process that mirrors doneTask's persistence tail with the
// real exported primitives and terminates itself with a real SIGKILL (the
// established pattern from the terminal-reservation kill test above); the crash is
// never mocked. doneTask has no injectable seam, so the child reproduces the exact
// persistence order: completion append -> task-file write -> run-log done append ->
// reservation release. Child module URLs resolve against this compiled test file so
// the child runs the same code under test regardless of the process cwd.
function doneTaskCrashChildCode(): string {
  const tasksIndex = new URL("./index.js", import.meta.url).href;
  const gateModule = new URL("./gate.js", import.meta.url).href;
  const agentsModule = new URL("../agents/index.js", import.meta.url).href;
  const reviewModule = new URL("./review.js", import.meta.url).href;
  const reconciliationModule = new URL("./reconciliation.js", import.meta.url).href;
  return `
const root = process.env.APK_ROOT;
const taskId = process.env.APK_TASKID;
const owner = process.env.APK_OWNER;
const taskPath = process.env.APK_TASK;
const crashWindow = process.env.APK_WINDOW;
const { loadTaskFile, writeTaskFile, appendTaskEvidence } = await import("${tasksIndex}");
const { evaluateTaskCompletionGate } = await import("${gateModule}");
const { listAgents, appendRunLog } = await import("${agentsModule}");
const { listTaskHumanDecisions } = await import("${reviewModule}");
const { readTaskReconciliation } = await import("${reconciliationModule}");
const { task } = await loadTaskFile(taskPath);
const gate = await evaluateTaskCompletionGate({ rootDirectory: root, taskDirectory: ".tasks", taskId });
if (!gate.passed) {
  console.error("GATE_BLOCKED " + JSON.stringify(gate.blockers));
  process.exit(2);
}
const agents = await listAgents(root);
const agent = agents.find((candidate) => candidate.id === owner);
const decisions = await listTaskHumanDecisions(root, taskId);
const reconciliation = await readTaskReconciliation(root, taskId);
const completionRunId = "completion-" + Date.now() + "-child";
// Mirrors the doneTask completion append exactly.
await appendTaskEvidence(root, {
  taskId,
  runId: completionRunId,
  agent: owner,
  type: "completion",
  result: "pass",
  gateEligible: true,
  subject: gate.subject,
  evidenceSet: gate.evidenceIds,
  evidenceRequiredAtDone: gate.evidenceRequiredAtDone,
  completionTimeSnapshot: {
    agentIds: agents.map((registered) => registered.id).sort(),
    dependencyIds: [...task.dependsOn],
    decisionIds: decisions.map((record) => record.id),
    reconciliationId: reconciliation.record?.id ?? null,
    reviewUsage: {
      passesUsed: gate.resourceUsageAtEval.passesUsed,
      frontierPasses: gate.resourceUsageAtEval.frontierPasses,
      frontierRuns: gate.resourceUsageAtEval.frontierRuns,
    },
  },
  summary: "Completion gate passed for the evaluated candidate.",
});
if (crashWindow !== "A") {
  await writeTaskFile(taskPath, { ...task, state: "done" }, root);
}
if (crashWindow === "C") {
  await appendRunLog(root, {
    event: "done",
    agent,
    task: taskId,
    runId: completionRunId,
    state: "done",
    outcome: "ok",
  });
}
process.kill(process.pid, "SIGKILL");
`;
}

async function runDoneTaskCrashChild(
  directory: string,
  taskPath: string,
  crashWindow: "A" | "B" | "C",
): Promise<{ ok: boolean; signal?: string; stderr: string }> {
  return execFileAsync("node", ["--input-type=module", "--eval", doneTaskCrashChildCode()], {
    cwd: directory,
    env: {
      ...process.env,
      APK_ROOT: directory,
      APK_TASK: taskPath,
      APK_TASKID: "0007",
      APK_OWNER: "codex-owner",
      APK_WINDOW: crashWindow,
    },
  }).then(() => ({ ok: true as const, stderr: "" }), (error: unknown) => ({
    ok: false as const,
    signal: error && typeof error === "object" && "signal" in error ? String(error.signal) : undefined,
    stderr: error && typeof error === "object" && "stderr" in error ? String(error.stderr) : "",
  }));
}

const DONE_TASK_FILE = ".tasks/0007-gated-done-task.md";

async function allCompletionRecords(directory: string, taskId: string): Promise<TaskEvidenceRecord[]> {
  return (await readTaskEvidence(directory, taskId)).filter((record) => record.type === "completion");
}

async function doneRunEventsFor(directory: string, taskId: string) {
  return (await readAuthoritativeRunLog(directory)).filter((event) => event.event === "done" && event.task === taskId);
}

test("done re-run after a crash between the completion append and the task-file write reuses the persisted completion record", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await prepareCommittedDoneTask(directory);
    const taskPath = join(directory, DONE_TASK_FILE);
    const outcome = await runDoneTaskCrashChild(directory, taskPath, "A");
    assert.equal(outcome.ok, false, outcome.ok ? "child unexpectedly survived" : outcome.stderr);
    assert.equal(outcome.signal, "SIGKILL", outcome.stderr);
    // Window A persisted state: completion record present, task still doing, reservation held.
    const before = await allCompletionRecords(directory, "0007");
    assert.equal(before.length, 1);
    const persistedRunId = before[0].runId;
    assert.equal((await loadTaskFile(taskPath)).task.state, "doing");
    assert.notEqual(await readTaskReservation(directory, "0007"), undefined);
    // The real doneTask re-run reuses the persisted completion record.
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    const completions = await allCompletionRecords(directory, "0007");
    assert.equal(completions.length, 1, "the re-run must reuse the persisted completion record, not append a duplicate");
    assert.equal(completions[0].runId, persistedRunId, "the reused completion record keeps its original run id");
    assert.equal((await loadTaskFile(taskPath)).task.state, "done");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    const doneEvents = await doneRunEventsFor(directory, "0007");
    assert.equal(doneEvents.length, 1);
    assert.equal(doneEvents[0].runId, persistedRunId, "the done run-log event binds to the reused completion run id");
    assert.equal(await readTaskReservation(directory, "0007"), undefined, "the completed transition releases the reservation");
  });
});

test("done re-run after a crash between the task-file write and the run-log done append resumes the missing event", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await prepareCommittedDoneTask(directory);
    const taskPath = join(directory, DONE_TASK_FILE);
    const outcome = await runDoneTaskCrashChild(directory, taskPath, "B");
    assert.equal(outcome.ok, false, outcome.ok ? "child unexpectedly survived" : outcome.stderr);
    assert.equal(outcome.signal, "SIGKILL", outcome.stderr);
    // Window B persisted state: task done, no run-log done event, reservation held.
    assert.equal((await loadTaskFile(taskPath)).task.state, "done");
    assert.equal((await doneRunEventsFor(directory, "0007")).length, 0);
    assert.notEqual(await readTaskReservation(directory, "0007"), undefined);
    const before = await allCompletionRecords(directory, "0007");
    assert.equal(before.length, 1);
    const persistedRunId = before[0].runId;
    // The real doneTask re-run resumes the missing done event from the persisted record.
    const resumed = await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    assert.equal(resumed.state, "done");
    const doneEvents = await doneRunEventsFor(directory, "0007");
    assert.equal(doneEvents.length, 1, "the resume appends the missing done event exactly once");
    assert.equal(doneEvents[0].runId, persistedRunId, "the resumed done event binds to the persisted completion run id");
    assert.equal((await allCompletionRecords(directory, "0007")).length, 1, "the resume must not re-append completion evidence");
    assert.equal(await readTaskReservation(directory, "0007"), undefined, "the resumed transition releases the reservation");
  });
});

test("done re-run after a crash before reservation release keeps the historical rejection and the supported recovery releases the reservation", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await prepareCommittedDoneTask(directory);
    const taskPath = join(directory, DONE_TASK_FILE);
    const outcome = await runDoneTaskCrashChild(directory, taskPath, "C");
    assert.equal(outcome.ok, false, outcome.ok ? "child unexpectedly survived" : outcome.stderr);
    assert.equal(outcome.signal, "SIGKILL", outcome.stderr);
    // Window C persisted state: the transition is fully published; the reservation leaked.
    assert.equal((await loadTaskFile(taskPath)).task.state, "done");
    assert.equal((await doneRunEventsFor(directory, "0007")).length, 1);
    assert.notEqual(await readTaskReservation(directory, "0007"), undefined);
    // The re-run keeps the historical rejection: the transition already completed.
    await assert.rejects(
      () => doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" }),
      /Task 0007 is done; expected one of: doing, review\./,
    );
    // The supported terminal recovery releases the leaked reservation, idempotently.
    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Recover a reservation left by a killed done transition.",
    });
    assert.equal(recovered.applied, true);
    assert.equal((await loadTaskFile(taskPath)).task.state, "done");
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
    const again = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Recover a reservation left by a killed done transition.",
    });
    assert.equal(again.alreadyApplied, true);
  });
});

test("duplicate completion records are classified by the supported recovery command and the historical gate re-proves from the kept record", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    const original = await completionRecord(directory, "0007");
    // Seed a second gate-eligible completion record with a distinct run id: the
    // state a pre-fix crash window left behind. The mirror keeps the original
    // subject, evidence set, and completion-time snapshot so both records are
    // gate-eligible.
    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "completion-duplicate-seed",
      agent: original.agent,
      type: "completion",
      result: "pass",
      gateEligible: true,
      subject: original.subject,
      evidenceSet: original.evidenceSet,
      evidenceRequiredAtDone: original.evidenceRequiredAtDone,
      completionTimeSnapshot: original.completionTimeSnapshot,
      summary: "Duplicate completion record seeded for the classification test.",
    });
    const blockedGate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(blockedGate.passed, false);
    assert.ok(blockedGate.blockers.some((blocker) => blocker.includes("2 gate-eligible completion records")), renderTaskCompletionGate(blockedGate));
    assert.ok(blockedGate.blockers.some((blocker) => blocker.includes("--keep-run-id")), renderTaskCompletionGate(blockedGate));
    const classified = await classifyDuplicateTaskCompletions({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      keepRunId: original.runId,
      actor: "operator-recovery",
      reason: "Classify the duplicate completion record left by a pre-fix crash window.",
    });
    assert.equal(classified.applied, true);
    assert.deepEqual(classified.duplicateRunIds, ["completion-duplicate-seed"]);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    const repeated = await classifyDuplicateTaskCompletions({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      keepRunId: original.runId,
      actor: "operator-recovery",
      reason: "Classify the duplicate completion record left by a pre-fix crash window.",
    });
    assert.equal(repeated.applied, false);
    assert.equal(repeated.alreadyApplied, true);
    await assert.rejects(
      () => classifyDuplicateTaskCompletions({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        keepRunId: "completion-duplicate-seed",
        actor: "operator-recovery",
        reason: "Re-classification with a different keep run id must be refused.",
      }),
      /already has a committed completion-deduplication classification keeping run/,
    );
  });
});

test("done refuses to append a second completion record when a non-eligible completion record exists", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await prepareCommittedDoneTask(directory);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "completion-noneligible-seed",
      agent: "codex-owner",
      type: "completion",
      result: "pass",
      gateEligible: false,
      subject: gate.subject,
      summary: "Non-eligible completion record seeded to verify the fail-closed branch.",
    });
    await assert.rejects(
      () => doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" }),
      /already has a completion record that is not a gate-eligible pass/,
    );
    assert.equal((await allCompletionRecords(directory, "0007")).length, 1, "the refused re-run must not append a second record");
    assert.equal((await loadTaskFile(join(directory, DONE_TASK_FILE))).task.state, "doing");
  });
});

test("done re-run on a fully completed task keeps the historical rejection", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await completeCommittedDoneTask(directory);
    await assert.rejects(
      () => doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" }),
      /Task 0007 is done; expected one of: doing, review\./,
    );
    assert.equal((await allCompletionRecords(directory, "0007")).length, 1);
    assert.equal((await doneRunEventsFor(directory, "0007")).length, 1);
  });
});

test("a doneTask run-log append failure keeps the reservation so the missing done event can be resumed", { timeout: 60_000 }, async () => {
  if (process.platform === "win32" || process.getuid?.() === 0) return;
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await prepareCommittedDoneTask(directory);
    const taskPath = join(directory, DONE_TASK_FILE);
    const runsDir = join(directory, ".agentic", "runs");
    // 0370 H12: remove the existing run-log shards and make the directory
    // read-only, so the done append must create a new shard and fails while
    // run-log reads keep working. The caught-error state must be at least as
    // recoverable as the Window B crash: the reservation stays held so a
    // done re-run can resume the missing event.
    await rm(runsDir, { recursive: true, force: true });
    await mkdir(runsDir, { recursive: true });
    await chmod(runsDir, 0o500);
    let caught: unknown;
    try {
      await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    } catch (error) {
      caught = error;
    } finally {
      await chmod(runsDir, 0o755);
    }
    assert.ok(caught instanceof Error, "the run-log append failure must reject the done transition");
    assert.equal((await loadTaskFile(taskPath)).task.state, "done");
    const completions = await allCompletionRecords(directory, "0007");
    assert.equal(completions.length, 1);
    assert.equal((await doneRunEventsFor(directory, "0007")).length, 0);
    const reservation = await readTaskReservation(directory, "0007");
    assert.notEqual(reservation, undefined, "the run-log failure must keep the terminal reservation held");
    assert.equal(reservation?.owner, "codex-owner");
    const resumed = await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" });
    assert.equal(resumed.state, "done");
    const doneEvents = await doneRunEventsFor(directory, "0007");
    assert.equal(doneEvents.length, 1, "the resume appends the missing done event exactly once");
    assert.equal(doneEvents[0].runId, completions[0].runId, "the resumed done event binds to the persisted completion run id");
    assert.equal((await allCompletionRecords(directory, "0007")).length, 1, "the resume must not re-append completion evidence");
    assert.equal(await readTaskReservation(directory, "0007"), undefined, "the resumed transition releases the reservation");
    assert.match(caught.message, /run log failed/);
  });
});

test("done re-run fails closed when the persisted completion record binds a superseded baseline", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await prepareCommittedDoneTask(directory);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    // 0370 H11: seed the Window A state with a completion record bound to a
    // superseded baseline id. candidateId excludes baselineId, so without the
    // baseline check this record would be reused after a release + re-claim or
    // a no-op epoch with unchanged content.
    const staleBaselineId = `${gate.subject.baselineId.slice(0, -1)}${gate.subject.baselineId.endsWith("0") ? "1" : "0"}`;
    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "completion-stale-baseline-seed",
      agent: "codex-owner",
      type: "completion",
      result: "pass",
      gateEligible: true,
      subject: { ...gate.subject, baselineId: staleBaselineId },
      evidenceSet: gate.evidenceIds,
      evidenceRequiredAtDone: gate.evidenceRequiredAtDone,
      completionTimeSnapshot: {
        agentIds: ["codex-owner", "codex-reviewer"],
        dependencyIds: [],
        decisionIds: [],
        reconciliationId: null,
        reviewUsage: {
          passesUsed: gate.resourceUsageAtEval.passesUsed,
          frontierPasses: gate.resourceUsageAtEval.frontierPasses,
          frontierRuns: gate.resourceUsageAtEval.frontierRuns,
        },
      },
      summary: "Completion record seeded with a superseded baseline for the reuse-validation test.",
    });
    await assert.rejects(
      () => doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" }),
      /Candidate changed between the persisted completion record and this re-run; completion fails closed\./,
    );
    assert.equal((await allCompletionRecords(directory, "0007")).length, 1, "the refused re-run must not append a second record");
    assert.equal((await loadTaskFile(join(directory, DONE_TASK_FILE))).task.state, "doing");
  });
});

test("a changes-required decision appended during done cannot diverge the completion snapshot from the gate inputs", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await prepareCommittedDoneTask(directory);
    const taskPath = join(directory, DONE_TASK_FILE);
    // 0370 H9: concurrent changes-required probes staggered across the done
    // transition. Every interleaving must end in either a gate-closed done
    // (no completion record) or a success whose pinned snapshot excludes the
    // probe decisions, so the historical re-proof cannot diverge from the
    // gate-evaluated inputs.
    const appendedIds: string[] = [];
    const recordDecision = async (index: number): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, index * 60));
      try {
        const decision = await recordTaskHumanDecision({
          rootDirectory: directory,
          taskDirectory: ".tasks",
          taskId: "0007",
          recorder: "codex-reviewer",
          actor: "operator-race",
          decision: "changes-required",
          reason: "Concurrent changes-required probe during the done transition.",
        });
        appendedIds.push(decision.evidence.id);
      } catch {
        // A probe that lands after the task file is published is refused by
        // the state guard; that is a valid interleaving, not a failure.
      }
    };
    const donePromise = doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" })
      .then(
        (task) => ({ status: "done" as const, task }),
        (error: unknown) => ({ status: "failed" as const, error }),
      );
    const probes = [0, 1, 2, 3, 4, 5].map((index) => recordDecision(index));
    const outcome = await donePromise;
    await Promise.allSettled(probes);
    const completions = await allCompletionRecords(directory, "0007");
    if (outcome.status === "done") {
      assert.equal(completions.length, 1);
      const pinned = new Set(completions[0].completionTimeSnapshot?.decisionIds ?? []);
      for (const id of appendedIds) {
        assert.ok(!pinned.has(id), `changes-required decision ${id} was pinned without being gate-evaluated`);
      }
      const historical = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
      assert.equal(historical.passed, true, renderTaskCompletionGate(historical));
    } else {
      const message = outcome.error instanceof Error ? outcome.error.message : String(outcome.error);
      // Two valid fail-closed aborts: the gate (or the post-fix revalidation)
      // blocked on the appended decision, or the journal-level guard refused a
      // read that raced with the concurrent append.
      assert.match(message, /Gate: blocked|changed while reading/);
      assert.equal(completions.length, 0, "a gate-closed done transition must not leave a completion record");
      assert.equal((await loadTaskFile(taskPath)).task.state, "doing");
    }
  });
});

test("an unreadable completion snapshot input aborts done without a completion record", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupDoneTaskRepository(directory);
    await prepareCommittedDoneTask(directory);
    // 0370 H13: the reconciliation journal is a completion snapshot input.
    // Replacing it with a directory makes its read fail, and done must abort
    // without a snapshot-less completion record.
    const reconciliationPath = join(directory, ".agentic", "task-reconciliations.jsonl");
    await rm(reconciliationPath, { force: true });
    await mkdir(reconciliationPath, { recursive: true });
    try {
      await assert.rejects(
        () => doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "codex-owner" }),
      );
    } finally {
      await rm(reconciliationPath, { recursive: true, force: true });
    }
    assert.equal((await allCompletionRecords(directory, "0007")).length, 0, "the aborted transition must not leave a completion record");
    assert.equal((await loadTaskFile(join(directory, DONE_TASK_FILE))).task.state, "doing");
    assert.notEqual(await readTaskReservation(directory, "0007"), undefined, "the aborted transition keeps the reservation");
  });
});

test("block handoff failure restores the doing state", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const baselinePath = join(directory, ".agentic", "task-baselines.jsonl");
    const backup = await readFile(baselinePath);
    await rm(baselinePath, { force: true });
    await mkdir(baselinePath);
    await assert.rejects(
      () => blockTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a", reason: "blocked" }),
    );
    await rm(baselinePath, { recursive: true, force: true });
    await writeFile(baselinePath, backup);
    const task = (await loadTaskFile(taskPath)).task;
    assert.equal(task.state, "doing");
    assert.equal(task.owner, "owner-a");
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");
  });
});

test("terminal recovery rejects an unreadable reservation and retries without duplicate intent", { timeout: 30_000 }, async () => {
  if (process.platform === "win32" || process.getuid?.() === 0) return;
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, state: "canceled", owner: "none" }, directory);
    const reservationDir = join(directory, ".git", "apk-reservations");
    const reservationPath = join(reservationDir, "0007.json");
    await chmod(reservationDir, 0o500);
    try {
      await assert.rejects(
        () => recoverTaskClaim({
          rootDirectory: directory,
          taskDirectory: ".tasks",
          taskId: "0007",
          actor: "operator-recovery",
          reason: "Retry terminal recovery after a failed release.",
        }),
        /Terminal reservation release failed/,
      );
    } finally {
      await chmod(reservationDir, 0o755);
    }
    await chmod(reservationPath, 0o000);
    await assert.rejects(
      () => recoverTaskClaim({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-recovery",
        reason: "Retry terminal recovery after a failed release.",
      }),
      /unreadable|fails closed/i,
    );
    await chmod(reservationPath, 0o600);
    await rm(reservationPath, { force: true });
    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Retry terminal recovery after a failed release.",
    });
    assert.equal(recovered.applied, true);
    assert.equal((await loadTaskFile(taskPath)).task.state, "canceled");
    assert.equal(await readTaskReservation(directory, "0007"), undefined);
    const records = await readTaskRecoveries(directory);
    assert.equal(records.records.filter((record) => record.taskId === "0007" && record.status === "committed").length, 1);
    assert.equal(records.records.filter((record) => record.taskId === "0007" && record.status === "intent").length, 1);
  });
});

test("terminal recovery refuses a replacement reservation", { timeout: 30_000 }, async () => {
  if (process.platform === "win32" || process.getuid?.() === 0) return;
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, state: "canceled", owner: "none" }, directory);
    const reservationDir = join(directory, ".git", "apk-reservations");
    const reservationPath = join(reservationDir, "0007.json");
    await chmod(reservationDir, 0o500);
    try {
      await assert.rejects(
        () => recoverTaskClaim({
          rootDirectory: directory,
          taskDirectory: ".tasks",
          taskId: "0007",
          actor: "operator-recovery",
          reason: "Replacement reservation check.",
        }),
        /Terminal reservation release failed/,
      );
    } finally {
      await chmod(reservationDir, 0o755);
    }
    const original = JSON.parse(await readFile(reservationPath, "utf8")) as Record<string, unknown>;
    await writeFile(reservationPath, JSON.stringify({
      ...original,
      owner: "owner-b",
      createdAt: new Date(Date.now() + 1000).toISOString(),
    }, null, 2), "utf8");
    await assert.rejects(
      () => recoverTaskClaim({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-recovery",
        reason: "Replacement reservation check.",
      }),
      /replaced|changed/,
    );
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-b");
  });
});

test("terminal recovery refuses a new reservation after a committed recovery", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, state: "canceled", owner: "none" }, directory);
    const first = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "First terminal recovery.",
    });
    assert.equal(first.applied, true);
    await acquireTaskReservation(directory, "0007", "owner-a");
    await assert.rejects(
      () => recoverTaskClaim({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-recovery",
        reason: "First terminal recovery.",
      }),
      /previous terminal recovery/,
    );
    assert.equal((await readTaskReservation(directory, "0007"))?.owner, "owner-a");
  });
});

test("prepare refuses a copied workspace record from an independent repository", { timeout: 60_000 }, async () => {
  await withTempDirectory(async (base) => {
    const a = join(base, "a");
    const b = join(base, "b");
    await mkdir(a, { recursive: true });
    await initClaimRepo(a);
    await registerAgent(a, { id: "owner-a", platform: "generic", model: "fixture" });
    const prepared = await prepareWorkspace({ rootDirectory: a, taskId: "0007", owner: "owner-a" });
    await execFileAsync("git", ["clone", "--quiet", "--no-hardlinks", a, b], { cwd: base });
    await registerAgent(b, { id: "owner-a", platform: "generic", model: "fixture" });
    const record = (await readAllWorkspaceRecords(a)).records.find((entry) => entry.id === prepared.record.id)!;
    await mkdir(join(b, ".agentic", "workspaces"), { recursive: true });
    await writeFile(workspaceRecordPath(b, record.id), JSON.stringify(record, null, 2), "utf8");
    await assert.rejects(
      () => prepareWorkspace({ rootDirectory: b, taskId: "0007", owner: "owner-a" }),
      /different repository identity|fails closed/,
    );
    assert.equal(await readTaskReservation(b, "0007"), undefined);
    assert.equal((await loadTaskFile(join(b, ".tasks", "0007-recovery-fixture.md"))).task.state, "todo");
  });
});

test("prepare refuses a tampered workspace marker", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "marker" });
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, state: "todo", owner: "none" }, directory);
    const markerPath = join(directory, ".git", "worktrees", basename(created.record.worktreePath), "apk-workspace.json");
    const marker = JSON.parse(await readFile(markerPath, "utf8")) as Record<string, unknown>;
    await writeFile(markerPath, JSON.stringify({ ...marker, marker: "tampered" }, null, 2), "utf8");
    await assert.rejects(
      () => prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" }),
      /marker|fails closed/,
    );
  });
});

test("prepare validates the target task state before rebinding the reservation", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const created = await createWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a", name: "blocked-target" });
    await rebindTaskReservation(directory, "0007", "owner-a", {
      checkoutPath: directory,
      sourceCheckoutPath: created.record.worktreePath,
    });
    const before = (await readTaskReservation(directory, "0007"))?.checkoutId;
    const targetTaskPath = join(created.record.worktreePath, ".tasks", "0007-recovery-fixture.md");
    const { task: targetTask } = await loadTaskFile(targetTaskPath);
    await writeTaskFile(targetTaskPath, { ...targetTask, state: "blocked", owner: "none" }, created.record.worktreePath);
    const { task } = await loadTaskFile(taskPath);
    await writeTaskFile(taskPath, { ...task, state: "todo", owner: "none" }, directory);
    await assert.rejects(
      () => prepareWorkspace({ rootDirectory: directory, taskId: "0007", owner: "owner-a" }),
      /cannot adopt|blocked/,
    );
    assert.equal((await readTaskReservation(directory, "0007"))?.checkoutId, before);
  });
});

test("historical reconciliation rejects contract-only ranges and a held reconciliation lock", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath, commit } = await initHistoricalRepo(directory);
    const base = await commit("base");
    await writeFile(taskPath, (await readFile(taskPath, "utf8")).replace("State: todo", "State: todo\n"), "utf8");
    const contractOnly = await commit("touch task contract only 0315");

    const preview = await previewHistoricalReconciliation({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0315",
      baseRef: base,
      headRef: contractOnly,
      actor: "operator",
      reason: "contract only",
    });
    assert.ok(preview.blockers.some((blocker) => /no implementation paths/.test(blocker)), preview.blockers.join("; "));

    await writeFile(join(directory, "src", "feature.ts"), "export const feature = true;\n");
    const head = await commit("implement feature 0315");
    const lockPath = join(directory, ".git", "apk-reconciliation-locks", "0315.lock");
    await mkdir(dirname(lockPath), { recursive: true });
    await writeFile(lockPath, "{}\n");
    await assert.rejects(
      () => applyHistoricalReconciliation({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0315",
        baseRef: base,
        headRef: head,
        actor: "operator",
        reason: "held lock",
      }),
      /reconciliation lock already exists/,
    );
    await rm(lockPath);
  });
});

test("a tampered reconciliation record fails closed at the gate", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath, commit } = await initHistoricalRepo(directory);
    const base = await commit("base");
    await writeFile(join(directory, "src", "feature.ts"), "export const feature = true;\n");
    await writeFile(taskPath, (await readFile(taskPath, "utf8")).replace("State: todo", "State: todo\n"), "utf8");
    const head = await commit("implement feature 0315");
    await applyHistoricalReconciliation({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0315",
      baseRef: base,
      headRef: head,
      actor: "operator",
      reason: "valid implementation",
    });
    const journalPath = join(directory, TASK_RECONCILIATIONS_PATH);
    const original = await readFile(journalPath, "utf8");
    const record = JSON.parse(original.trim());
    record.files = [".tasks/0315-historical-fixture.md"];
    await writeFile(journalPath, `${JSON.stringify(record)}\n`, "utf8");
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0315" });
    assert.ok(
      gate.blockers.some((blocker) => /reconciliation metadata is unreadable|union of its commit files|does not match/.test(blocker)),
      gate.blockers.join("; "),
    );
    await writeFile(journalPath, original, "utf8");
  });
});

test("a released owner cannot complete a task whose shared reservation was transferred", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Transfer after interrupted owner.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    });
    // Simulate a sibling checkout that still has the stale owner and state.
    const task = (await loadTaskFile(taskPath)).task;
    await writeTaskFile(taskPath, { ...task, owner: "owner-a", state: "doing" }, directory);
    await assert.rejects(
      () => doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      /reserved in the shared Git scope by owner-b/,
    );
    await assert.rejects(
      () => releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      /reserved in the shared Git scope by owner-b/,
    );
  });
});

test("provenance bounds evidence and surfaces truncation in compact status", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const subject = (await captureTaskCompletionCandidate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" })).subject;
    for (let index = 0; index < 520; index += 1) {
      await appendTaskEvidence(directory, {
        taskId: "0007",
        runId: `bulk-${index}`,
        agent: "owner-a",
        gateEligible: true,
        type: "automated-test",
        result: "pass",
        subject,
        checkId: "manual-check",
        profile: "deterministic",
        command: "true",
      });
    }
    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    assert.equal(provenance.evidence.length, 512);
    assert.ok(provenance.diagnostics.some((diagnostic) => /truncated to the most recent 512/.test(diagnostic)), provenance.diagnostics.join("; "));

    const summary = await summarizeStatus(directory);
    assert.ok(summary.warnings.some((warning) => /truncated to the most recent 512/.test(warning)), summary.warnings.join("; "));
  });
});

test("claim recovery fails closed when lifecycle evidence is unreadable", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    await writeFile(join(directory, ".agentic", "evidence.jsonl"), "{not json\n", "utf8");
    const inspection = await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(inspection.recoverable, false);
    assert.ok(inspection.blockers.some((blocker) => /unreadable|fails closed/i.test(blocker)), inspection.blockers.join("; "));
    await assert.rejects(
      () => recoverTaskClaim({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        actor: "operator-recovery",
        reason: "Should fail closed.",
        fromOwner: "owner-a",
      }),
      /unreadable|fails closed/i,
    );
  });
});

test("provenance reports the bounded supersession window instead of silently truncating", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    for (let index = 0; index < 70; index += 1) {
      await writeFile(join(directory, "src", "seed.ts"), `export const seed = ${index};\n`);
      const subject = (await captureTaskCompletionCandidate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" })).subject;
      await appendTaskEvidence(directory, {
        taskId: "0007",
        runId: `window-${index}`,
        agent: "owner-a",
        gateEligible: true,
        type: "automated-test",
        result: "pass",
        subject,
        checkId: "manual-check",
        profile: "deterministic",
        command: "true",
      });
    }
    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    assert.ok(provenance.diagnostics.some((diagnostic) => /supersession window is bounded to 64/.test(diagnostic)), provenance.diagnostics.join("; "));
    assert.ok(provenance.evidence.every((record) => record.supersededBy.length <= 16));
  });
});

test("claim recovery fails closed when a linked worktree lifecycle directory is a symlink", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const linked = join(directory, "linked-worktree");
    await execFileAsync("git", ["worktree", "add", "--detach", linked, "HEAD"], { cwd: directory });
    try {
      await symlink(join(directory, ".agentic"), join(linked, ".agentic"));
      const inspection = await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
      assert.equal(inspection.recoverable, false);
      assert.ok(
        inspection.diagnostics.some((diagnostic) => /symbolic link|was refused/i.test(diagnostic)),
        inspection.diagnostics.join("; "),
      );
      assert.ok(inspection.blockers.some((blocker) => /incomplete or ambiguous|symbolic link|refused/i.test(blocker)), inspection.blockers.join("; "));

      // A non-directory .agentic path is also an unavailable linked source.
      await rm(join(linked, ".agentic"), { force: true });
      await writeFile(join(linked, ".agentic"), "not a directory\n", "utf8");
      const fileInspection = await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
      assert.equal(fileInspection.recoverable, false);
      assert.ok(
        fileInspection.diagnostics.some((diagnostic) => /not a directory/i.test(diagnostic)),
        fileInspection.diagnostics.join("; "),
      );
    } finally {
      await execFileAsync("git", ["worktree", "remove", "--force", linked], { cwd: directory }).catch(() => undefined);
    }
  });
});

test("interrupted recovery intent is detected and completed without duplicating the audit trail", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const options = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-recovery",
      reason: "Crash-consistency fixture.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    };
    await recoverTaskClaim(options);
    const journalPath = join(directory, TASK_RECOVERIES_PATH);
    const journal = (await readFile(journalPath, "utf8")).trim().split("\n");
    assert.equal(journal.length, 2);

    // Simulate a crash after the state change but before the commit record.
    const intent = journal.find((line) => JSON.parse(line).status === "intent");
    assert.ok(intent);
    await writeFile(journalPath, `${intent}\n`, "utf8");
    const interrupted = await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(interrupted.pendingRecoveries?.length, 1);
    assert.ok(interrupted.diagnostics.some((diagnostic) => /Interrupted recovery intent/.test(diagnostic)), interrupted.diagnostics.join("; "));

    const resumed = await recoverTaskClaim(options);
    assert.equal(resumed.alreadyApplied, true);
    const repaired = (await readFile(journalPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(repaired.length, 2);
    assert.deepEqual(repaired.map((record) => record.status).sort(), ["committed", "intent"]);
    assert.equal(new Set(repaired.map((record) => record.transactionId)).size, 1);

    // A divergent state after an interrupted intent fails closed.
    const repairIntent = repaired.find((record) => record.status === "intent");
    await writeFile(journalPath, `${JSON.stringify(repairIntent)}\n`, "utf8");
    const task = (await loadTaskFile(taskPath)).task;
    await writeTaskFile(taskPath, { ...task, state: "review", owner: "owner-a" }, directory);
    await assert.rejects(
      () => recoverTaskClaim(options),
      /interrupted recovery|ownership changed|owned by owner-a|reservation changed/i,
    );
  });
});

test("an interrupted intent before mutation resumes instead of wedging recovery", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const actor = "operator-crash";
    const reason = "Interrupted before mutation.";
    const base = `recovery-tx:${createHash("sha256").update(JSON.stringify({
      taskId: "0007", actor, reason, fromOwner: "owner-a", toOwner: "owner-b",
    })).digest("hex").slice(0, 40)}`;
    const intent = {
      protocol: "apk-task-recovery-v1",
      id: `${base}#crashed:intent`,
      transactionId: `${base}#crashed`,
      status: "intent",
      taskId: "0007",
      actor,
      reason,
      fromOwner: "owner-a",
      toOwner: "owner-b",
      previousState: "doing",
      nextState: "doing",
      time: new Date().toISOString(),
    };
    await appendFile(join(directory, TASK_RECOVERIES_PATH), `${JSON.stringify(intent)}\n`, "utf8");

    const resumed = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor,
      reason,
      fromOwner: "owner-a",
      toOwner: "owner-b",
    });
    assert.equal(resumed.applied, true);
    assert.equal(resumed.record?.transactionId, `${base}#crashed`);
    assert.equal((await loadTaskFile(taskPath)).task.owner, "owner-b");
    const records = (await readFile(join(directory, TASK_RECOVERIES_PATH), "utf8"))
      .trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(records.length, 2);
    assert.deepEqual(records.map((record) => record.status).sort(), ["committed", "intent"]);
  });
});

test("a legitimate repeated recovery of the same operation gets a new transaction", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const options = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-repeat",
      reason: "Legitimate repeat recovery.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    };
    const first = await recoverTaskClaim(options);
    assert.equal(first.applied, true);
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const second = await recoverTaskClaim(options);
    assert.equal(second.applied, true);
    assert.notEqual(first.record?.transactionId, second.record?.transactionId);
    const records = (await readFile(join(directory, TASK_RECOVERIES_PATH), "utf8"))
      .trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(records.length, 4);
    assert.equal(new Set(records.map((record) => record.transactionId)).size, 2);
  });
});

test("release-type recovery committed record does not claim a new baseline", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-release",
      reason: "Release-type recovery.",
      fromOwner: "owner-a",
    });
    const committed = (await readFile(join(directory, TASK_RECOVERIES_PATH), "utf8"))
      .trim().split("\n").map((line) => JSON.parse(line))
      .find((record) => record.status === "committed");
    assert.ok(committed);
    assert.equal(committed.claimedBaselineId, undefined);
    assert.ok(committed.releasedBaselineId);
  });
});

test("a partially applied recovery resumes without releasing the rebound reservation", async () => {
  await withTempDirectory(async (directory) => {
    const { taskPath } = await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const options = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-partial",
      reason: "Partial mutation fixture.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    };
    await recoverTaskClaim(options);
    const journalPath = join(directory, TASK_RECOVERIES_PATH);
    const journal = (await readFile(journalPath, "utf8")).trim().split("\n");
    const intent = journal.find((line) => JSON.parse(line).status === "intent");
    assert.ok(intent);
    // Simulate a crash after the target reservation was rebound but before the
    // task file was written.
    await writeFile(journalPath, `${intent}\n`, "utf8");
    const task = (await loadTaskFile(taskPath)).task;
    await writeTaskFile(taskPath, { ...task, state: "doing", owner: "owner-a" }, directory);

    const resumed = await recoverTaskClaim(options);
    assert.equal(resumed.applied, true);
    assert.equal((await loadTaskFile(taskPath)).task.owner, "owner-b");
    const repaired = (await readFile(journalPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(repaired.length, 2);
    assert.deepEqual(repaired.map((record) => record.status).sort(), ["committed", "intent"]);
  });
});

test("a stale interrupted intent is abandoned and a fresh recovery can proceed", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const options = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-stale",
      reason: "Stale intent fixture.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    };
    await recoverTaskClaim(options);
    const journalPath = join(directory, TASK_RECOVERIES_PATH);
    const journal = (await readFile(journalPath, "utf8")).trim().split("\n");
    const intent = journal.find((line) => JSON.parse(line).status === "intent");
    assert.ok(intent);
    await writeFile(journalPath, `${intent}\n`, "utf8");
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });

    await assert.rejects(
      () => recoverTaskClaim(options),
      /is stale|marked abandoned/i,
    );
    const afterAbandon = (await readFile(journalPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.ok(afterAbandon.some((record) => record.status === "abandoned"));

    const fresh = await recoverTaskClaim({ ...options, reason: "Fresh recovery after stale intent." });
    assert.equal(fresh.applied, true);
    const finalRecords = (await readFile(journalPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(finalRecords.length, 4);
    assert.equal(finalRecords.filter((record) => record.status === "committed").length, 1);
    assert.equal(finalRecords.filter((record) => record.status === "abandoned").length, 1);
  });
});

test("a stale intent is abandoned even when the task was only released", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const options = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-released-stale",
      reason: "Released stale intent fixture.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    };
    await recoverTaskClaim(options);
    const journalPath = join(directory, TASK_RECOVERIES_PATH);
    const journal = (await readFile(journalPath, "utf8")).trim().split("\n");
    const intent = journal.find((line) => JSON.parse(line).status === "intent");
    assert.ok(intent);
    await writeFile(journalPath, `${intent}\n`, "utf8");
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b" });

    await assert.rejects(
      () => recoverTaskClaim(options),
      /is stale|marked abandoned/i,
    );
    const records = (await readFile(journalPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.ok(records.some((record) => record.status === "abandoned"));
    // After a released stale intent the task is a normal unclaimed task; the
    // correct next step is a canonical claim, not another recovery.
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b" });
    assert.equal((await loadTaskFile(join(directory, ".tasks", "0007-recovery-fixture.md"))).task.owner, "owner-b");
  });
});

test("a stale intent is abandoned after a third-party reclaim and a fresh recovery applies", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-b", platform: "generic", model: "fixture" });
    await registerAgent(directory, { id: "owner-c", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const options = {
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-third-party",
      reason: "Third-party stale intent fixture.",
      fromOwner: "owner-a",
      toOwner: "owner-b",
    };
    await recoverTaskClaim(options);
    const journalPath = join(directory, TASK_RECOVERIES_PATH);
    const journal = (await readFile(journalPath, "utf8")).trim().split("\n");
    const intent = journal.find((line) => JSON.parse(line).status === "intent");
    assert.ok(intent);
    await writeFile(journalPath, `${intent}\n`, "utf8");
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-c" });

    await assert.rejects(
      () => recoverTaskClaim(options),
      /is stale|marked abandoned/i,
    );
    const fresh = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-third-party",
      reason: "Fresh recovery after third-party reclaim.",
      fromOwner: "owner-c",
      toOwner: "owner-b",
    });
    assert.equal(fresh.applied, true);
    assert.equal((await loadTaskFile(join(directory, ".tasks", "0007-recovery-fixture.md"))).task.owner, "owner-b");
  });
});

test("reconciliation and recovery journals are canonical ignored bookkeeping", async () => {
  assert.ok(APK_OPERATIONAL_IGNORE_ENTRIES.includes(".agentic/task-reconciliations.jsonl"));
  assert.ok(APK_OPERATIONAL_IGNORE_ENTRIES.includes(".agentic/task-recoveries.jsonl"));
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const taskPath = join(directory, ".tasks", "0007-recovery-fixture.md");
    const { task } = await loadTaskFile(taskPath);
    const baseline = (await readTaskBaseline(directory, "0007"))!;
    const scope = await captureTaskScope({
      rootDirectory: directory,
      task,
      taskPath,
      baseline,
      changedFiles: [".agentic/task-reconciliations.jsonl", ".agentic/task-recoveries.jsonl"],
    });
    assert.deepEqual(scope.outOfScopeFiles, []);
    assert.deepEqual(scope.forbiddenTouchedFiles, []);
  });
});

test("a same-owner sibling checkout cannot transition the reservation", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    await execFileAsync("git", ["add", ".tasks"], { cwd: directory });
    await execFileAsync("git", ["-c", "user.name=APK", "-c", "user.email=apk@example.test", "commit", "--quiet", "-m", "claim state"], { cwd: directory });
    const linked = join(directory, "sibling-checkout");
    await execFileAsync("git", ["worktree", "add", "--detach", linked, "HEAD"], { cwd: directory });
    try {
      await registerAgent(linked, { id: "owner-a", platform: "generic", model: "fixture" });
      await assert.rejects(
        () => releaseTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
        /cannot transition it|reserved in the shared Git scope/i,
      );
      assert.equal((await loadTaskFile(join(directory, ".tasks", "0007-recovery-fixture.md"))).task.state, "doing");
    } finally {
      await execFileAsync("git", ["worktree", "remove", "--force", linked], { cwd: directory }).catch(() => undefined);
    }
  });
});

test("an orphan reservation on a todo task can be cleared without inventing a claim", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    const taskPath = join(directory, ".tasks", "0007-recovery-fixture.md");
    const task = (await loadTaskFile(taskPath)).task;
    // Simulate a crash after the reservation was published but before the
    // claim state was written: task is todo/none while the reservation remains.
    await writeTaskFile(taskPath, { ...task, state: "todo", owner: "none" }, directory);
    const inspection = await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    assert.equal(inspection.recoverable, true);
    assert.ok(inspection.reservation);
    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      actor: "operator-orphan",
      reason: "Clear an orphan reservation left by an interrupted claim.",
    });
    assert.equal(recovered.applied, true);
    const after = (await loadTaskFile(taskPath)).task;
    assert.equal(after.state, "todo");
    assert.equal(after.owner, "none");
    const reservationPath = join(directory, ".git", "apk-reservations", "0007.json");
    await assert.rejects(stat(reservationPath), { code: "ENOENT" });
  });
});

test("reconciliation honors custom task directories and multi-digit task ids", async () => {
  await withTempDirectory(async (directory) => {
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "--quiet");
    await git("config", "user.email", "apk@example.test");
    await git("config", "user.name", "APK");
    await writeFile(join(directory, ".gitignore"), ".agentic/\n");
    await mkdir(join(directory, "contracts"), { recursive: true });
    await mkdir(join(directory, "src"), { recursive: true });
    const taskPath = join(directory, "contracts", "10000-historical.md");
    await writeTaskFile(taskPath, {
      ...TASK,
      id: "10000",
      title: "Custom directory historical",
      state: "todo",
      owner: "none",
      dependsOn: [],
      allowedFiles: ["src/**", "contracts/10000-*"],
      forbiddenFiles: [],
      contextFiles: ["AGENTS.md"],
      verification: [{ id: "manual-check", type: "manual", required: true, environment: "local", profile: "deterministic", instruction: "Observe." }],
      verificationCommands: [],
    }, directory);
    const commit = async (message: string): Promise<string> => {
      await git("add", "-A");
      await git("commit", "--quiet", "-m", message);
      return (await git("rev-parse", "HEAD")).stdout.trim();
    };
    const base = await commit("base");
    await writeFile(join(directory, "contracts", "9999-other.md"), "# Task 9999 - other\n");
    await writeFile(join(directory, "src", "feature.ts"), "export const feature = true;\n");
    const head = await commit("custom range 10000");
    const preview = await previewHistoricalReconciliation({
      rootDirectory: directory,
      taskDirectory: "contracts",
      taskId: "10000",
      baseRef: base,
      headRef: head,
      actor: "operator",
      reason: "custom directory",
    });
    assert.ok(preview.blockers.some((blocker) => /unrelated task contracts/.test(blocker)), preview.blockers.join("; "));
    assert.ok(preview.commits.some((commit) => commit.files.includes("contracts/9999-other.md")));
  });
});

test("a failed duplicate claim leaves the active shared reservation intact", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
    await assert.rejects(
      () => claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      /doing|expected/i,
    );
    const reservation = JSON.parse(await readFile(join(directory, ".git", "apk-reservations", "0007.json"), "utf8"));
    assert.equal(reservation.owner, "owner-a");
    assert.equal((await inspectTaskClaim({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" })).reservation?.owner, "owner-a");
  });
});

test("independent per-worktree baseline chains merge without a false format error", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    const linked = join(directory, "baseline-sibling");
    await execFileAsync("git", ["worktree", "add", "--detach", linked, "HEAD"], { cwd: directory });
    try {
      await registerAgent(linked, { id: "owner-b", platform: "generic", model: "fixture" });
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });
      await startTaskEpoch({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a", reason: "main epoch" });
      await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" });

      await claimTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b" });
      await startTaskEpoch({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b", reason: "linked epoch" });
      await releaseTask({ rootDirectory: linked, taskDirectory: ".tasks", taskId: "0007", owner: "owner-b" });

      const diagnostics = await readTaskBaselineDiagnostics(directory);
      assert.ok(Array.isArray(diagnostics));
    } finally {
      await execFileAsync("git", ["worktree", "remove", "--force", linked], { cwd: directory }).catch(() => undefined);
    }
  });
});

test("a post-write claim failure keeps a consistent doing reservation", async () => {
  await withTempDirectory(async (directory) => {
    await initClaimRepo(directory);
    await registerAgent(directory, { id: "owner-a", platform: "generic", model: "fixture" });
    const external = await mkdtemp(join(tmpdir(), "apk-runs-external-"));
    try {
      await mkdir(join(directory, ".agentic"), { recursive: true });
      await rm(join(directory, ".agentic", "runs"), { force: true, recursive: true });
      await symlink(external, join(directory, ".agentic", "runs"));
      await assert.rejects(
        () => claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "owner-a" }),
      );
      const task = (await loadTaskFile(join(directory, ".tasks", "0007-recovery-fixture.md"))).task;
      assert.equal(task.state, "doing");
      assert.equal(task.owner, "owner-a");
      const reservation = JSON.parse(await readFile(join(directory, ".git", "apk-reservations", "0007.json"), "utf8"));
      assert.equal(reservation.owner, "owner-a");
    } finally {
      await unlink(join(directory, ".agentic", "runs")).catch(() => undefined);
      await rm(external, { force: true, recursive: true });
    }
  });
});

test("the current checkout refuses a symlinked lifecycle journal", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const external = join(directory, "external-evidence.jsonl");
    await writeFile(external, "{\"id\":\"external\"}\n", "utf8");
    await symlink(external, join(directory, ".agentic", "evidence.jsonl"));
    await assert.rejects(
      () => readTaskEvidenceWithSources(directory),
      /symbolic link.*current checkout/i,
    );
  });
});

test("the current checkout refuses a symlinked .agentic ancestor", async () => {
  await withTempDirectory(async (directory) => {
    const external = join(directory, "external-agentic");
    await mkdir(external, { recursive: true });
    await writeFile(join(external, "evidence.jsonl"), "{\"id\":\"injected\"}\n", "utf8");
    await symlink(external, join(directory, ".agentic"));
    await assert.rejects(
      () => readTaskEvidenceWithSources(directory),
      /\.agentic.*symbolic link|non-directory/i,
    );
    await assert.rejects(
      () => readTaskBaseline(directory, "0007"),
      /\.agentic.*symbolic link|non-directory/i,
    );
  });
});

async function setupSignalVerificationRepo(
  directory: string,
  checkCommand: string,
  additionalCheckCommands: string[] = [],
): Promise<void> {
  const git = async (...args: string[]) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, ".agentic"), { recursive: true });
  await writeFile(join(directory, ".agentic", "config.json"), "{}\n", "utf8");
  await writeTaskFile(join(directory, ".tasks", "0007-signal.md"), {
    ...TASK,
    risk: "low",
    dependsOn: [],
    allowedFiles: ["src/core/tasks/**", "CHECK_RUNNING"],
    forbiddenFiles: [],
    verificationCommands: [checkCommand, ...additionalCheckCommands],
  });
  await git("init", "--quiet");
  await git("config", "user.email", "signal@example.test");
  await git("config", "user.name", "Signal");
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "codex", model: "gpt-5" });
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
}

function spawnSignalVerification(directory: string, args: string[]): ReturnType<typeof spawn> {
  const sourceMode = import.meta.url.endsWith(".ts");
  const entrypoint = sourceMode
    ? [
        "--import",
        pathToFileURL(join(process.cwd(), "node_modules/tsx/dist/loader.mjs")).href,
        join(process.cwd(), "src/cli/index.ts"),
      ]
    : ["--enable-source-maps", fileURLToPath(new URL("../../cli/index.js", import.meta.url))];
  return spawn(process.execPath, [...entrypoint, ...args], { cwd: directory, stdio: ["ignore", "pipe", "pipe"] });
}

async function waitForFile(path: string, timeoutMs: number): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      await stat(path);
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  return false;
}

async function waitForExit(
  child: ReturnType<typeof spawn>,
  timeoutMs: number,
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("CLI did not exit in time"));
    }, timeoutMs);
    timer.unref?.();
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
  });
}

function killQuietly(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    process.kill(pid, "SIGKILL");
  } catch {}
}

function windowCheckMarker(directory: string): string {
  return join(dirname(directory), `${basename(directory)}-CHECK_RUNNING`);
}

function windowCheckCommand(directory: string): string {
  const marker = windowCheckMarker(directory).replace(/\\/g, "/");
  return `node -e "const fs=require('fs');const marker='${marker}';const timer=setInterval(()=>{if(fs.existsSync(marker)){clearInterval(timer);process.exit(0)}},10)"`;
}

async function waitForRunRecordByPid(directory: string, pid: number, timeoutMs = 30_000): Promise<{ runId: string }> {
  const journalPath = join(directory, VERIFICATION_RUNS_PATH);
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    let content = "";
    try {
      content = await readFile(journalPath, "utf8");
    } catch {
      content = "";
    }
    for (const line of content.split("\n")) {
      if (line.trim() === "") continue;
      try {
        const record = JSON.parse(line) as { event?: string; runId?: string; process?: { pid?: number } };
        if (record.event === "started" && record.process?.pid === pid) return { runId: String(record.runId) };
      } catch {
        continue;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`verification started record for PID ${pid} never appeared`);
}

async function waitForEvidenceForRun(directory: string, runId: string, expectedCount: number, timeoutMs = 30_000): Promise<void> {
  const evidencePath = join(directory, ".agentic", "evidence.jsonl");
  const needle = `"runId":"${runId}"`;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    let content = "";
    try {
      content = await readFile(evidencePath, "utf8");
    } catch {
      content = "";
    }
    const matched = content.split("\n").filter((line) => line.trim() !== "" && line.includes(needle));
    if (matched.length >= expectedCount) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`evidence for run ${runId} never reached ${expectedCount} records`);
}

async function readEvidenceRecords(directory: string): Promise<TaskEvidenceRecord[]> {
  const content = await readFile(join(directory, ".agentic", "evidence.jsonl"), "utf8");
  return content
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as TaskEvidenceRecord);
}

async function crashVerificationInEvidenceWindow(
  directory: string,
  verifyArgs: string[],
  options: { expectedEvidenceCount: number },
): Promise<{ childPid: number; runId: string }> {
  const child = spawnSignalVerification(directory, verifyArgs);
  const childPid = child.pid;
  assert.ok(childPid !== undefined, "spawned verification child has no pid");
  let stderr = "";
  child.stderr?.on("data", (chunk) => { stderr += String(chunk); });
  const startedRecord = await waitForRunRecordByPid(directory, childPid);
  let releaseHold!: () => void;
  const holdRelease = new Promise<void>((resolve) => { releaseHold = resolve; });
  let markHoldAcquired!: () => void;
  const holdAcquired = new Promise<void>((resolve) => { markHoldAcquired = resolve; });
  const hold = withLocalMutationLock({
    path: join(directory, VERIFICATION_RUNS_LOCK_PATH),
    kind: "crash-injection-hold",
    command: "test crash-injection hold",
    timeoutMs: 30_000,
  }, async () => {
    markHoldAcquired();
    await holdRelease;
  });
  try {
    const acquired = await Promise.race([
      holdAcquired.then(() => true),
      hold.then(() => false, () => false),
    ]);
    assert.ok(acquired, `crash-injection journal-lock hold failed: ${stderr}`);
    await writeFile(windowCheckMarker(directory), "go\n", "utf8");
    if (options.expectedEvidenceCount > 0) {
      await waitForEvidenceForRun(directory, startedRecord.runId, options.expectedEvidenceCount);
    } else {
      await new Promise((resolve) => setTimeout(resolve, 750));
    }
    child.kill("SIGKILL");
    const exit = await waitForExit(child, 15_000);
    assert.equal(exit.signal, "SIGKILL", `crash-injection child exited before SIGKILL: ${stderr}`);
    return { childPid, runId: startedRecord.runId };
  } finally {
    killQuietly(childPid);
    releaseHold();
    await hold.catch(() => undefined);
    await rm(windowCheckMarker(directory), { force: true });
  }
}

test("verification run journal records a started/terminal pair for a completed verification", async () => {
  await withTempDirectory(async (directory) => {
    await setupSignalVerificationRepo(directory, `node -e "setTimeout(()=>{}, 10)"`);
    const result = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      changedFiles: [],
      runCommand: async () => 0,
    });
    assert.equal(result.passed, true);
    const records = await readVerificationRunRecords(directory, "0007");
    assert.equal(records.length, 2);
    assert.equal(records[0]?.event, "started");
    assert.equal(records[0]?.runId, result.runId);
    assert.equal(records[0]?.taskId, "0007");
    assert.equal(records[0]?.owner, "agent-a");
    assert.equal(records[0]?.agent?.id, "agent-a");
    assert.equal(records[0]?.process.pid, process.pid);
    assert.ok(!Number.isNaN(Date.parse(records[0]?.process.processStart ?? "")));
    assert.equal(records[0]?.outcome, undefined);
    assert.equal(records[0]?.checkout?.repository, "git");
    const headSha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    assert.equal(records[0]?.checkout?.headSha, headSha);
    assert.equal(records[1]?.event, "terminal");
    assert.equal(records[1]?.runId, result.runId);
    assert.equal(records[1]?.outcome, "pass");
    assert.equal(records[1]?.reason, `verify passed (${result.runId})`);
    assert.ok(!Number.isNaN(Date.parse(records[1]?.endTime ?? "")));
    assert.equal(records[1]?.settledByRunId, undefined);
  });
});

test("verification run journal round-trips records and rejects malformed journals fail-closed", async () => {
  await withTempDirectory(async (directory) => {
    const started = await appendVerificationRunRecord(directory, {
      event: "started",
      taskId: "0007",
      runId: "vrun-roundtrip",
      owner: "agent-a",
      agent: { id: "agent-a", developer: "alice", platform: "codex", model: "gpt-5" },
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
      checkout: {
        repository: "git",
        headSha: "a".repeat(40),
        baselineId: "baseline-1",
        candidateId: "candidate-1",
        worktreeId: "worktree-1",
      },
      time: "2026-01-01T00:00:01.000Z",
    });
    const terminal = await appendVerificationRunRecord(directory, {
      event: "terminal",
      taskId: "0007",
      runId: "vrun-roundtrip",
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
      outcome: "pass",
      endTime: "2026-01-01T00:00:02.000Z",
      reason: "verify passed (vrun-roundtrip)",
      time: "2026-01-01T00:00:02.000Z",
    });
    assert.deepEqual(await readVerificationRunRecords(directory, "0007"), [started, terminal]);

    const base = {
      schema: 1,
      event: "started",
      time: "2026-01-01T00:00:00.000Z",
      taskId: "0007",
      runId: "vrun-case",
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    };
    const line = (patch: Record<string, unknown>): string =>
      JSON.stringify({ ...base, ...patch });

    await writeFile(join(directory, VERIFICATION_RUNS_PATH), `${line({ extraKey: "dropped" })}\n`, "utf8");
    const [extraRecord] = await readVerificationRunRecords(directory, "0007");
    assert.equal(extraRecord?.runId, "vrun-case");
    assert.equal("extraKey" in (extraRecord as object), false);

    const cases: [string, RegExp][] = [
      ["not json\n", /must be valid JSON/],
      [`${line({})}\n\n`, /line 2 must be valid JSON/],
      [line({ schema: 2 }), /schema must be 1/],
      [line({ outcome: "pass" }), /outcome is only valid for terminal records/],
      [line({ event: "terminal" }), /outcome is required for terminal records/],
      [
        line({ event: "terminal", outcome: "interrupted", endTime: "2026-01-01T00:00:01.000Z" }),
        /settledByRunId is required for interrupted records/,
      ],
      [line({ process: { pid: 0, processStart: "2026-01-01T00:00:00.000Z" } }), /pid must be a positive integer/],
      [line({ time: "not-a-date" }), /valid ISO timestamp/],
      [line({ runId: "r".repeat(121) }), /at most 120/],
    ];
    for (const [content, pattern] of cases) {
      await writeFile(join(directory, VERIFICATION_RUNS_PATH), content.endsWith("\n") ? content : `${content}\n`, "utf8");
      await assert.rejects(readVerificationRunRecords(directory), pattern);
    }
  });
});

test("verification run settlement classifies liveness, PID reuse, and uncertainty fail-closed", async () => {
  await withTempDirectory(async (directory) => {
    const appendStarted = async (runId: string, pid: number, taskId = "0007") =>
      appendVerificationRunRecord(directory, {
        event: "started",
        taskId,
        runId,
        owner: "agent-a",
        time: "2026-01-01T00:00:00.000Z",
        process: { pid, processStart: "2026-01-01T00:00:00.000Z" },
        checkout: { repository: "none" },
      });
    await appendStarted("vrun-dead", 424242);
    await appendStarted("vrun-alive-match", 424243);
    await appendStarted("vrun-alive-reuse", 424244);
    await appendStarted("vrun-uncertain", 424245);
    await appendStarted("vrun-identity-then-dead", 424246);
    await appendStarted("vrun-other-task", 424247, "0008");

    const livenessCalls = new Map<number, number>();
    const baseLiveness = new Map<number, ProcessLiveness>([
      [424242, "dead"],
      [424243, "alive"],
      [424244, "alive"],
      [424245, "uncertain"],
      [424247, "dead"],
    ]);
    const settlement = await settleInterruptedVerificationRuns(directory, "0007", "vrun-recovery", {
      now: () => new Date("2026-02-01T00:00:00.000Z"),
      processLiveness: (pid) => {
        const calls = (livenessCalls.get(pid) ?? 0) + 1;
        livenessCalls.set(pid, calls);
        if (pid === 424246) return calls === 1 ? "alive" : "dead";
        return baseLiveness.get(pid) ?? "dead";
      },
      processStartIdentity: async (pid) => {
        if (pid === 424243) return "2026-01-01T00:00:00.000Z";
        if (pid === 424244) return "2026-06-01T00:00:00.000Z";
        return undefined;
      },
    });
    await appendStarted("vrun-recovery", 424248);

    assert.deepEqual(
      settlement.settled.map((record) => record.runId).sort(),
      ["vrun-alive-reuse", "vrun-dead", "vrun-identity-then-dead"],
    );
    assert.deepEqual(
      settlement.unsettled.map((entry) => entry.runId).sort(),
      ["vrun-alive-match", "vrun-uncertain"],
    );
    assert.equal(settlement.diagnostics.length, 5);

    const records = await readVerificationRunRecords(directory, "0007");
    const terminals = records.filter((record) => record.event === "terminal");
    assert.equal(terminals.length, 3);
    for (const record of terminals) {
      assert.equal(record.outcome, "interrupted");
      assert.equal(record.settledByRunId, "vrun-recovery");
      assert.match(record.reason ?? "", /classified interrupted by recovery run vrun-recovery/);
      assert.equal(record.checkout?.repository, "none");
    }
    assert.match(
      terminals.find((record) => record.runId === "vrun-dead")?.reason ?? "",
      /is no longer running/,
    );
    assert.match(
      terminals.find((record) => record.runId === "vrun-alive-reuse")?.reason ?? "",
      /no longer matches the running process/,
    );

    const otherTask = await readVerificationRunRecords(directory, "0008");
    assert.equal(otherTask.length, 1);
    assert.equal(otherTask[0]?.event, "started");
  });
});

test("verification run settlement leaves the live self verification process unsettled", async () => {
  await withTempDirectory(async (directory) => {
    await appendVerificationRunRecord(directory, {
      event: "started",
      taskId: "0007",
      runId: "vrun-self",
      owner: "agent-a",
      process: { pid: process.pid, processStart: PROCESS_START },
    });
    const settlement = await settleInterruptedVerificationRuns(directory, "0007", "vrun-self-recovery");
    assert.equal(settlement.settled.length, 0);
    assert.equal(settlement.unsettled.length, 1);
    assert.match(settlement.unsettled[0]?.reason ?? "", /still running with a matching start identity/);
    const records = await readVerificationRunRecords(directory, "0007");
    assert.equal(records.length, 1);
    assert.equal(records[0]?.event, "started");
  });
});

test("verification run settlement skips settled runs and refuses duplicate started records", async () => {
  await withTempDirectory(async (directory) => {
    const input = {
      event: "started" as const,
      taskId: "0007",
      runId: "vrun-settled",
      owner: "agent-a",
      time: "2026-01-01T00:00:00.000Z",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    };
    await appendVerificationRunRecord(directory, input);
    await appendVerificationRunRecord(directory, {
      event: "terminal",
      taskId: "0007",
      runId: "vrun-settled",
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
      outcome: "pass",
      endTime: "2026-01-01T00:00:01.000Z",
    });
    const settled = await settleInterruptedVerificationRuns(directory, "0007", "vrun-recovery", {
      processLiveness: () => "dead",
    });
    assert.equal(settled.settled.length, 0);
    assert.equal(settled.unsettled.length, 0);

    await appendVerificationRunRecord(directory, { ...input, runId: "vrun-dup" });
    await appendVerificationRunRecord(directory, { ...input, runId: "vrun-dup" });
    await assert.rejects(
      settleInterruptedVerificationRuns(directory, "0007", "vrun-recovery", {
        processLiveness: () => "dead",
      }),
      /duplicate started records/,
    );
  });
});

test("verification run terminal append refuses a second terminal for an already-settled run", async () => {
  await withTempDirectory(async (directory) => {
    const base = {
      taskId: "0007",
      runId: "vrun-fence",
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    };
    await appendVerificationRunRecord(directory, { event: "started", ...base, time: "2026-01-01T00:00:00.000Z" });
    await appendVerificationRunRecord(directory, {
      event: "terminal",
      ...base,
      outcome: "pass",
      endTime: "2026-01-01T00:01:00.000Z",
    });
    await assert.rejects(
      appendVerificationRunRecord(directory, {
        event: "terminal",
        ...base,
        outcome: "fail",
        endTime: "2026-01-01T00:02:00.000Z",
      }),
      /already settled|duplicate terminal/i,
    );
    const records = await readVerificationRunRecords(directory, "0007");
    assert.equal(records.length, 2);
    assert.equal(records.filter((record) => record.event === "terminal").length, 1);
    assert.equal(records.find((record) => record.event === "terminal")?.outcome, "pass");
  });
});

test("verification run settlement re-checks a transient dead reading before classifying interrupted", async () => {
  await withTempDirectory(async (directory) => {
    await appendVerificationRunRecord(directory, {
      event: "started",
      taskId: "0007",
      runId: "vrun-transient",
      owner: "agent-a",
      time: "2026-01-01T00:00:00.000Z",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    });
    let calls = 0;
    const settlement = await settleInterruptedVerificationRuns(directory, "0007", "vrun-recovery", {
      now: () => new Date("2026-02-01T00:00:00.000Z"),
      processLiveness: () => {
        calls += 1;
        return calls === 1 ? "dead" : "alive";
      },
      processStartIdentity: async () => "2026-01-01T00:00:00.000Z",
    });
    assert.equal(settlement.settled.length, 0);
    assert.equal(settlement.unsettled.length, 1);
    assert.match(settlement.unsettled[0]?.reason ?? "", /inconsistent|cannot be proven/i);
    const records = await readVerificationRunRecords(directory, "0007");
    assert.equal(records.filter((record) => record.event === "terminal").length, 0);
  });
});

test("verification fails closed when the verification run journal is corrupted", async () => {
  await withTempDirectory(async (directory) => {
    await setupSignalVerificationRepo(directory, `node -e "0"`);
    await writeFile(join(directory, VERIFICATION_RUNS_PATH), "{not json}\n", "utf8");
    await assert.rejects(
      verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
        changedFiles: [],
        runCommand: async () => 0,
      }),
      /Invalid verification run record/,
    );
    assert.equal(await readFile(join(directory, VERIFICATION_RUNS_PATH), "utf8"), "{not json}\n");
  });
});

test("verification run journal append refuses a symlinked journal and never writes through", async () => {
  await withTempDirectory(async (directory) => {
    const outsideDirectory = await mkdtemp(join(tmpdir(), "apk-verification-journal-outside-"));
    try {
      const outsideFile = join(outsideDirectory, "outside.jsonl");
      await writeFile(outsideFile, "", "utf8");
      await mkdir(join(directory, ".agentic"), { recursive: true });
      await symlink(outsideFile, join(directory, VERIFICATION_RUNS_PATH));
      await assert.rejects(
        appendVerificationRunRecord(directory, {
          event: "started",
          taskId: "0007",
          runId: "vrun-symlink",
          owner: "agent-a",
          process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
        }),
        /symbolic link/,
      );
      await assert.rejects(
        settleInterruptedVerificationRuns(directory, "0007", "vrun-recovery", { processLiveness: () => "dead" }),
        /symbolic link/,
      );
      await assert.rejects(readVerificationRunRecords(directory), /symbolic link/);
      assert.equal(await readFile(outsideFile, "utf8"), "");
    } finally {
      await rm(outsideDirectory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

test("verification run journal reads and settlement refuse an oversized journal without truncating it", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const lines: string[] = [];
    for (let index = 0; index < 50_000; index += 1) {
      lines.push(JSON.stringify({
        schema: 1,
        event: "started",
        time: "2026-01-01T00:00:00.000Z",
        taskId: "0007",
        runId: `vrun-${String(index).padStart(6, "0")}`,
        owner: "agent-a",
        process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
      }));
    }
    const content = `${lines.join("\n")}\n`;
    await writeFile(join(directory, VERIFICATION_RUNS_PATH), content, "utf8");
    await assert.rejects(readVerificationRunRecords(directory), /exceeds the 8388608-byte safety bound/);
    await assert.rejects(
      settleInterruptedVerificationRuns(directory, "0007", "vrun-recovery", { processLiveness: () => "dead" }),
      /exceeds the 8388608-byte safety bound/,
    );
    assert.equal(await readFile(join(directory, VERIFICATION_RUNS_PATH), "utf8"), content);
  });
});

test("verification run journal reads refuse a journal over the record safety bound", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const lines: string[] = [];
    for (let index = 0; index < 20_001; index += 1) {
      lines.push(JSON.stringify({
        schema: 1,
        event: "started",
        time: "2026-01-01T00:00:00.000Z",
        taskId: "0007",
        runId: `vrun-${index}`,
        owner: "a",
        process: { pid: 1, processStart: "2026-01-01T00:00:00.000Z" },
      }));
    }
    const content = `${lines.join("\n")}\n`;
    await writeFile(join(directory, VERIFICATION_RUNS_PATH), content, "utf8");
    await assert.rejects(readVerificationRunRecords(directory), /exceeds the 20000-record safety bound at line 20001/);
    assert.equal(await readFile(join(directory, VERIFICATION_RUNS_PATH), "utf8"), content);
  });
});

test("verification run journal reads refuse structural lifecycle inconsistencies", async () => {
  const started = (runId: string, taskId = "0007", time = "2026-01-02T00:00:00.000Z") =>
    JSON.stringify({
      schema: 1,
      event: "started",
      time,
      taskId,
      runId,
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    });
  const terminal = (runId: string, patch: Record<string, unknown>) =>
    JSON.stringify({
      schema: 1,
      event: "terminal",
      time: "2026-01-03T00:00:00.000Z",
      taskId: "0007",
      runId,
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
      ...patch,
    });
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".agentic"), { recursive: true });
    const cases: [string, string[], RegExp][] = [
      [
        "terminal without a started record",
        [terminal("vrun-orphan", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" })],
        /terminal record for run "vrun-orphan" has no started record/,
      ],
      [
        "duplicate terminals for one run",
        [
          started("vrun-dup"),
          terminal("vrun-dup", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" }),
          terminal("vrun-dup", { outcome: "pass", endTime: "2026-01-03T00:00:02.000Z" }),
        ],
        /duplicate terminal records for run "vrun-dup"/,
      ],
      [
        "conflicting outcomes for one run",
        [
          started("vrun-con"),
          started("vrun-settler"),
          terminal("vrun-con", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" }),
          terminal("vrun-con", {
            outcome: "interrupted",
            endTime: "2026-01-03T00:00:02.000Z",
            reason: "classified interrupted by recovery run vrun-settler",
            settledByRunId: "vrun-settler",
          }),
        ],
        /conflicting outcomes \(pass, interrupted\)/,
      ],
      [
        "terminal endTime before the started record time",
        [
          started("vrun-temp", "0007", "2026-01-05T00:00:00.000Z"),
          terminal("vrun-temp", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" }),
        ],
        /before the started record time/,
      ],
      [
        "run identifier reused across tasks",
        [started("vrun-x", "0007"), started("vrun-x", "0008")],
        /reuses run "vrun-x".*for a different task/,
      ],
      [
        "dangling settledByRunId",
        [
          started("vrun-dang"),
          terminal("vrun-dang", {
            outcome: "interrupted",
            endTime: "2026-01-03T00:00:02.000Z",
            reason: "classified interrupted by recovery run vrun-missing",
            settledByRunId: "vrun-missing",
          }),
        ],
        /references settledByRunId "vrun-missing", which has no started record/,
      ],
    ];
    for (const [name, records, pattern] of cases) {
      await writeFile(join(directory, VERIFICATION_RUNS_PATH), `${records.join("\n")}\n`, "utf8");
      await assert.rejects(readVerificationRunRecords(directory), pattern, name);
      await assert.rejects(readVerificationRunRecords(directory, "0007"), pattern, name);
    }
    await writeFile(join(directory, VERIFICATION_RUNS_PATH), `${started("vrun-dang")}\n${terminal("vrun-dang", {
      outcome: "interrupted",
      endTime: "2026-01-03T00:00:02.000Z",
      reason: "classified interrupted by recovery run vrun-missing",
      settledByRunId: "vrun-missing",
    })}\n`, "utf8");
    await assert.rejects(
      settleInterruptedVerificationRuns(directory, "0007", "vrun-recovery", { processLiveness: () => "dead" }),
      /references settledByRunId "vrun-missing"/,
    );
    await writeFile(join(directory, VERIFICATION_RUNS_PATH), `${started("vrun-ok")}\n${terminal("vrun-ok", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" })}\n`, "utf8");
    assert.equal((await readVerificationRunRecords(directory)).length, 2);
  });
});

test("window SIGKILL leaves gate-eligible orphan evidence that settle names", { skip: process.platform === "win32", timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupSignalVerificationRepo(directory, windowCheckCommand(directory));
    const crash = await crashVerificationInEvidenceWindow(
      directory,
      ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "60000"],
      { expectedEvidenceCount: 1 },
    );
    const journal = await readVerificationRunRecords(directory, "0007");
    assert.equal(journal.length, 1);
    assert.equal(journal[0]?.event, "started");
    assert.equal(journal[0]?.runId, crash.runId);
    assert.equal(journal[0]?.process.pid, crash.childPid);
    const [orphan] = await readEvidenceRecords(directory);
    assert.ok(orphan);
    assert.equal(orphan.checkId, "check-1");
    assert.equal(orphan.result, "pass");
    assert.equal(orphan.gateEligible, true);
    assert.equal(orphan.agent, "agent-a");
    assert.equal(orphan.runId, crash.runId);
    assert.equal(isGateEligibleEvidence(orphan, new Set(["agent-a"])), true);
    const runEvents = await readRunLog(directory);
    assert.equal(runEvents.filter((event) => event.event === "verify").length, 0);
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007" });
    const checkVerification = gate.verification.find((entry) => entry.checkId === "check-1");
    assert.equal(checkVerification?.result, "pass");
    assert.equal(checkVerification?.freshness, "current");
    assert.equal(checkVerification?.evidenceId, orphan.id);
    const recovery = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      changedFiles: [],
      runCommand: async () => 0,
    });
    const orphanDiagnostic = recovery.diagnostics.find((diagnostic) => diagnostic.includes("appended without a terminal run event"));
    assert.ok(orphanDiagnostic, `settle did not name the orphan evidence: ${recovery.diagnostics.join(" | ")}`);
    assert.ok(orphanDiagnostic.includes(String(orphan.id)));
    assert.ok(orphanDiagnostic.includes(crash.runId));
    const settled = await readVerificationRunRecords(directory, "0007");
    assert.equal(settled.length, 4);
    assert.equal(settled[1]?.event, "started");
    assert.equal(settled[2]?.event, "terminal");
    assert.equal(settled[2]?.outcome, "interrupted");
    assert.equal(settled[2]?.settledByRunId, settled[1]?.runId);
    assert.equal(settled[3]?.event, "terminal");
    assert.equal(settled[3]?.outcome, "pass");
  });
});

test("resume recovers orphan evidence repeatably after a window SIGKILL", { skip: process.platform === "win32", timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupSignalVerificationRepo(directory, windowCheckCommand(directory));
    await crashVerificationInEvidenceWindow(
      directory,
      ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "60000"],
      { expectedEvidenceCount: 1 },
    );
    const [orphan] = await readEvidenceRecords(directory);
    assert.ok(orphan);
    const calls: string[] = [];
    const resumeOne = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      changedFiles: [],
      resume: true,
      runCommand: async (command) => {
        calls.push(command);
        return 0;
      },
    });
    assert.equal(resumeOne.checkResults[0]?.reusedFromEvidenceId, orphan.id);
    assert.equal(calls.length, 0);
    const diagnostic = resumeOne.diagnostics.find((entry) => entry.includes("appended without a terminal run event"));
    assert.ok(diagnostic?.includes(String(orphan.id)));
    assert.equal(resumeOne.passed, true);
    const journal = await readVerificationRunRecords(directory, "0007");
    assert.equal(journal.length, 4);
    assert.equal(journal[2]?.outcome, "interrupted");
    assert.equal(journal[3]?.outcome, "pass");
    const resumeTwo = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      changedFiles: [],
      resume: true,
      runCommand: async (command) => {
        calls.push(command);
        return 0;
      },
    });
    assert.equal(resumeTwo.checkResults[0]?.reusedFromEvidenceId, orphan.id);
    assert.equal(calls.length, 0);
    assert.equal((await readEvidenceRecords(directory)).length, 1);
    const finalJournal = await readVerificationRunRecords(directory, "0007");
    assert.equal(finalJournal.length, 6);
    assert.equal(finalJournal[5]?.outcome, "pass");
  });
});

test("window SIGKILL with mixed required-check results resumes correctly", { skip: process.platform === "win32", timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupSignalVerificationRepo(directory, windowCheckCommand(directory), ['node -e "process.exit(1)"']);
    const crash = await crashVerificationInEvidenceWindow(
      directory,
      ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "60000"],
      { expectedEvidenceCount: 2 },
    );
    const journal = await readVerificationRunRecords(directory, "0007");
    assert.equal(journal.length, 1);
    assert.equal(journal[0]?.runId, crash.runId);
    const records = await readEvidenceRecords(directory);
    assert.equal(records.length, 2);
    const byCheck = new Map(records.map((record) => [record.checkId, record]));
    assert.equal(byCheck.get("check-1")?.result, "pass");
    assert.equal(byCheck.get("check-2")?.result, "fail");
    assert.equal(byCheck.get("check-1")?.gateEligible, true);
    assert.equal(byCheck.get("check-2")?.gateEligible, true);
    const calls: string[] = [];
    const resume = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      changedFiles: [],
      resume: true,
      runCommand: async (command) => {
        calls.push(command);
        return 0;
      },
    });
    assert.equal(resume.checkResults[0]?.reusedFromEvidenceId, byCheck.get("check-1")?.id);
    assert.equal(calls.length, 1);
    assert.equal(resume.checkResults[1]?.status, "pass");
    assert.equal(resume.checkResults[1]?.reusedFromEvidenceId, undefined);
    const finalJournal = await readVerificationRunRecords(directory, "0007");
    assert.equal(finalJournal.length, 4);
    assert.equal(finalJournal[2]?.outcome, "interrupted");
    assert.equal(finalJournal[3]?.outcome, "pass");
    assert.equal((await readEvidenceRecords(directory)).length, 3);
  });
});

test("window SIGKILL with no selected evidence reruns on resume", { skip: process.platform === "win32", timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupSignalVerificationRepo(directory, windowCheckCommand(directory));
    const crash = await crashVerificationInEvidenceWindow(
      directory,
      ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "60000", "--profile", "report"],
      { expectedEvidenceCount: 0 },
    );
    const journal = await readVerificationRunRecords(directory, "0007");
    assert.equal(journal.length, 1);
    assert.equal(journal[0]?.event, "started");
    assert.equal(journal[0]?.runId, crash.runId);
    await assert.rejects(readFile(join(directory, ".agentic", "evidence.jsonl")), /ENOENT/);
    const calls: string[] = [];
    const resume = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      changedFiles: [],
      resume: true,
      runCommand: async (command) => {
        calls.push(command);
        return 0;
      },
    });
    assert.equal(calls.length, 1);
    assert.equal(resume.checkResults[0]?.status, "pass");
    assert.equal(resume.checkResults[0]?.reusedFromEvidenceId, undefined);
    const settled = await readVerificationRunRecords(directory, "0007");
    assert.equal(settled.length, 4);
    assert.equal(settled[1]?.event, "started");
    assert.equal(settled[2]?.outcome, "interrupted");
    assert.equal(settled[2]?.settledByRunId, settled[1]?.runId);
    assert.equal(settled[3]?.outcome, "pass");
  });
});

test("second window SIGKILL compounds without corrupting settlement", { skip: process.platform === "win32", timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupSignalVerificationRepo(directory, windowCheckCommand(directory));
    const verifyArgs = ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "60000"];
    const crashOne = await crashVerificationInEvidenceWindow(directory, verifyArgs, { expectedEvidenceCount: 1 });
    const crashTwo = await crashVerificationInEvidenceWindow(directory, verifyArgs, { expectedEvidenceCount: 1 });
    const journal = await readVerificationRunRecords(directory, "0007");
    assert.equal(journal.length, 3);
    assert.equal(journal[0]?.runId, crashOne.runId);
    assert.equal(journal[1]?.event, "started");
    assert.equal(journal[1]?.runId, crashTwo.runId);
    assert.equal(journal[1]?.process.pid, crashTwo.childPid);
    assert.equal(journal[2]?.event, "terminal");
    assert.equal(journal[2]?.outcome, "interrupted");
    assert.equal(journal[2]?.settledByRunId, crashTwo.runId);
    const records = await readEvidenceRecords(directory);
    assert.equal(records.length, 2);
    const orphanOne = records.find((record) => record.runId === crashOne.runId);
    const orphanTwo = records.find((record) => record.runId === crashTwo.runId);
    assert.ok(orphanOne && orphanTwo);
    const recovery = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      changedFiles: [],
      runCommand: async () => 0,
    });
    const diagnostic = recovery.diagnostics.find((entry) => entry.includes("appended without a terminal run event"));
    assert.ok(diagnostic?.includes(String(orphanTwo.id)));
    assert.ok(!diagnostic?.includes(String(orphanOne.id)));
    const settled = await readVerificationRunRecords(directory, "0007");
    assert.equal(settled.length, 6);
    assert.equal(settled[3]?.event, "started");
    assert.equal(settled[4]?.event, "terminal");
    assert.equal(settled[4]?.outcome, "interrupted");
    assert.equal(settled[4]?.settledByRunId, settled[3]?.runId);
    assert.equal(settled[5]?.event, "terminal");
    assert.equal(settled[5]?.outcome, "pass");
  });
});

test("task verify help text matches proven window behavior", async () => {
  await withTempDirectory(async (directory) => {
    const child = spawnSignalVerification(directory, ["task", "verify", "--help"]);
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr?.on("data", (chunk) => { stderr += String(chunk); });
    const exit = await waitForExit(child, 30_000);
    assert.equal(exit.code, 0, `help command failed: ${stderr}`);
    assert.ok(!stdout.includes("writes no evidence"), "help still claims a killed run writes no evidence");
    assert.match(stdout, /gate-eligible only while bound to the current candidate/);
    assert.match(stdout, /names any such evidence/);
  });
});

async function linuxVerificationProcessRunning(pid: number): Promise<boolean> {
  try {
    const info = await readFile(`/proc/${pid}/stat`, "utf8");
    return !/^\s*[ZX]\s/.test(info.slice(info.lastIndexOf(")") + 1));
  } catch (error) {
    if (error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ESRCH")) return false;
    throw error;
  }
}

async function waitForLinuxVerificationProcessStop(pid: number): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (!(await linuxVerificationProcessRunning(pid))) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`owned Linux process ${pid} survived recovery`);
}

test("guardian cannot launch a verification command if APK dies before publishing GO", { skip: process.platform !== "linux", timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const marker = join(directory, "never-launched");
    const sourceMode = import.meta.url.endsWith(".ts");
    const guardianModule = new URL(sourceMode ? "./verification-processes.ts" : "./verification-processes.js", import.meta.url).href;
    const loader = sourceMode ? ["--import", import.meta.resolve("tsx")] : [];
    const program = `
      import { spawnVerificationGuardian } from ${JSON.stringify(guardianModule)};
      const guardian = spawnVerificationGuardian("touch never-launched", process.cwd(), 100, process.env, "test-pre-go-death");
      guardian.once("spawn", () => console.log(guardian.pid));
    `;
    const parent = spawn(process.execPath, [...loader, "--input-type=module", "-e", program], { cwd: directory, stdio: ["ignore", "pipe", "inherit"] });
    const exit = waitForExit(parent, 20_000);
    const pid = await new Promise<number>((resolve, reject) => {
      parent.stdout.once("data", (bytes) => resolve(Number(String(bytes).trim())));
      parent.once("exit", () => reject(new Error("parent never spawned the guardian")));
    });
    assert.ok(Number.isSafeInteger(pid) && pid > 1);
    parent.kill("SIGKILL");
    assert.equal((await exit).signal, "SIGKILL");
    await waitForLinuxVerificationProcessStop(pid);
    await assert.rejects(stat(marker), /ENOENT/);
  });
});

test("guardian recovery never signals a reused process ID and remains repeatable", { skip: process.platform !== "linux", timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const unrelated = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { detached: true, stdio: "ignore" });
    const exit = waitForExit(unrelated, 20_000);
    try {
      await new Promise<void>((resolve, reject) => { unrelated.once("spawn", resolve); unrelated.once("error", reject); });
      assert.ok(unrelated.pid);
      const runId = "test-reused-guardian";
      await createVerificationGuardianJournal(directory, runId);
      const receipt = await recordVerificationGuardian(directory, runId, unrelated.pid);
      assert.match(await inspectVerificationGuardians(directory, runId) ?? "", /still running/);
      const receipts = join(directory, VERIFICATION_PROCESS_RECEIPTS);
      const [file] = await readdir(receipts);
      assert.ok(file);
      // Controlled fixture: this receipt names an earlier start tick for the
      // same numerical PID. Recovery must not signal the live test process.
      const lines = [{ schema: 1, runId }, { ...receipt, runId, ticks: String(BigInt(receipt.ticks) + 1n) }];
      await writeFile(join(receipts, file), lines.map((line) => JSON.stringify(line)).join("\n") + "\n");
      assert.equal(await inspectVerificationGuardians(directory, runId), undefined);
      assert.equal(await inspectVerificationGuardians(directory, runId), undefined);
      assert.equal(await linuxVerificationProcessRunning(unrelated.pid), true);
    } finally {
      unrelated.kill("SIGKILL");
      await exit;
    }
  });
});

test("verification admission waits for the shared task fence instead of publishing around it", { timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    await setupClaimedVerificationTask(directory, [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "pass",
    }]);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let held!: () => void;
    const acquired = new Promise<void>((resolve) => { held = resolve; });
    const holder = withCommonTaskLock(directory, "0007", "fixture-hold", async () => {
      held();
      await gate;
    });
    await acquired;
    let ran = false;
    const pending = verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => {
        ran = true;
        return 0;
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(ran, false, "verification must not execute while the shared task fence is held");
    release();
    await holder;
    const result = await pending;
    assert.equal(ran, true);
    assert.equal(result.passed, true, result.diagnostics.join("; "));
  });
});

test("guardian identity from another boot or PID namespace is unresolved", { skip: process.platform !== "linux" }, async () => {
  await withTempDirectory(async (directory) => {
    const unrelated = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { detached: true, stdio: "ignore" });
    const exit = waitForExit(unrelated, 20_000);
    try {
      await new Promise<void>((resolve, reject) => { unrelated.once("spawn", resolve); unrelated.once("error", reject); });
      const runId = "test-foreign-guardian-host";
      await createVerificationGuardianJournal(directory, runId);
      const receipt = await recordVerificationGuardian(directory, runId, unrelated.pid!);
      const receipts = join(directory, VERIFICATION_PROCESS_RECEIPTS);
      const [file] = await readdir(receipts);
      const lines = [{ schema: 1, runId }, { ...receipt, runId, boot: "00000000-0000-0000-0000-000000000000" }];
      await writeFile(join(receipts, file!), lines.map((line) => JSON.stringify(line)).join("\n") + "\n");
      assert.match(await inspectVerificationGuardians(directory, runId) ?? "", /boot or PID namespace/);
      assert.equal(await linuxVerificationProcessRunning(unrelated.pid!), true);
    } finally {
      unrelated.kill("SIGKILL");
      await exit;
    }
  });
});

test("guarded verification treats a lost receipt as unresolved", { skip: process.platform !== "linux" }, async () => {
  await withTempDirectory(async (directory) => {
    const runId = "test-expected-guardian";
    await createVerificationGuardianJournal(directory, runId);
    assert.equal(await inspectVerificationGuardians(directory, runId, true), undefined);
    const receipts = join(directory, VERIFICATION_PROCESS_RECEIPTS);
    const [file] = await readdir(receipts);
    assert.ok(file);
    const relativePath = `${VERIFICATION_PROCESS_RECEIPTS}/${file}`;
    const content = await readFile(join(receipts, file), "utf8");
    assert.deepEqual(parseVerificationGuardianJournal(relativePath, content), { runId, processes: [] });
    assert.throws(() => parseVerificationGuardianJournal(`${relativePath}.other`, content), /matching path/);
    assert.throws(() => parseVerificationGuardianJournal(relativePath, content + "{\n"), /Invalid JSON/);
    await writeFile(join(receipts, file), "");
    assert.match(await inspectVerificationGuardians(directory, runId, true) ?? "", /Incomplete/);
    await unlink(join(receipts, file));
    assert.match(await inspectVerificationGuardians(directory, runId, true) ?? "", /expected guarded verification receipt is missing/i);
  });
});

test("verification returns bounded failure when its guardian is externally stopped", { skip: process.platform !== "linux", timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const marker = join(directory, "CHECK_RUNNING");
    const command = `node -e "require('fs').writeFileSync('${marker}', 'running');setInterval(()=>{},1000)"`;
    await setupSignalVerificationRepo(directory, command);
    const child = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "2500"]);
    const exit = waitForExit(child, 10_000);
    let output = "";
    child.stdout?.on("data", (chunk) => { output += String(chunk); });
    child.stderr?.on("data", (chunk) => { output += String(chunk); });
    let guardianPid: number | undefined;
    try {
      assert.equal(await waitForFile(marker, 5_000), true, output);
      const records = await readVerificationRunRecords(directory, "0007");
      assert.equal(records[0]?.linuxGuarded, true);
      const receipts = join(directory, VERIFICATION_PROCESS_RECEIPTS);
      const [file] = await readdir(receipts);
      assert.ok(file);
      const [, line] = (await readFile(join(receipts, file), "utf8")).split("\n");
      const identity = JSON.parse(line!);
      assert.equal(identity.runId, records[0]?.runId);
      assert.match(await inspectVerificationGuardians(directory, identity.runId) ?? "", /still running/);
      guardianPid = Number(identity.pid);
      process.kill(guardianPid, "SIGSTOP");
      assert.equal((await exit).code, 1, output);
      assert.match(output, /left unsettled.*unresolved Linux verification processes/);
      assert.equal((await readVerificationRunRecords(directory, "0007")).length, 1);
      assert.equal(await linuxVerificationProcessRunning(guardianPid), true);
      const retry = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a"]);
      let retryOutput = "";
      retry.stdout?.on("data", (chunk) => { retryOutput += String(chunk); });
      assert.equal((await waitForExit(retry, 10_000)).code, 1);
      assert.match(retryOutput, /New checks were not launched/);
      process.kill(guardianPid, "SIGCONT"); // Resume only this test fixture's guardian.
      await waitForLinuxVerificationProcessStop(guardianPid);
      guardianPid = undefined;
      const recovery = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--check-files-only"]);
      assert.equal((await waitForExit(recovery, 10_000)).code, 0);
      const recovered = await readVerificationRunRecords(directory, "0007");
      assert.equal(recovered.find((entry) => entry.event === "terminal" && entry.runId === records[0]?.runId)?.outcome, "interrupted");
    } finally {
      if (guardianPid !== undefined) {
        try { process.kill(guardianPid, "SIGCONT"); } catch { /* Fixture exited. */ }
      }
    }
  });
});

test("verification detects a survivor in another group of its Linux session without signalling it", { skip: process.platform !== "linux", timeout: 30_000 }, async (t) => {
  try { await execFileAsync("python3", ["--version"]); } catch { t.skip("python3 process-group fixture unavailable"); return; }
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "subgroup.py"), [
      "import os, pathlib, time",
      "os.setpgid(0, 0)",
      "pathlib.Path('CHECK_RUNNING').write_text(str(os.getpid()))",
      "deadline = time.monotonic() + 15",
      "while time.monotonic() < deadline and not pathlib.Path('SUBGROUP_RELEASE').exists():",
      "    time.sleep(0.05)",
    ].join("\n"));
    const command = "python3 subgroup.py & while [ ! -s CHECK_RUNNING ]; do sleep 0.05; done";
    await setupSignalVerificationRepo(directory, command);
    const child = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "3000"]);
    let output = "";
    child.stdout?.on("data", (chunk) => { output += String(chunk); });
    child.stderr?.on("data", (chunk) => { output += String(chunk); });
    let subgroupPid: number | undefined;
    try {
      assert.equal((await waitForExit(child, 15_000)).code, 1, output);
      subgroupPid = Number(await readFile(join(directory, "CHECK_RUNNING"), "utf8"));
      assert.match(output, /still occupies a recorded verification session/);
      assert.equal(await linuxVerificationProcessRunning(subgroupPid), true);
      assert.equal((await readVerificationRunRecords(directory, "0007")).length, 1);
    } finally {
      await writeFile(join(directory, "SUBGROUP_RELEASE"), "");
      if (subgroupPid) await waitForLinuxVerificationProcessStop(subgroupPid);
    }
  });
});

test("verification detects a descendant that escaped into a new session via its inherited run marker", { skip: process.platform !== "linux", timeout: 30_000 }, async (t) => {
  try { await execFileAsync("setsid", ["--help"]); } catch { t.skip("setsid fixture unavailable"); return; }
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "daemon.py"), [
      "import os, pathlib, time",
      "pathlib.Path('CHECK_RUNNING').write_text(str(os.getpid()))",
      "deadline = time.monotonic() + 15",
      "while time.monotonic() < deadline and not pathlib.Path('DAEMON_RELEASE').exists():",
      "    time.sleep(0.05)",
    ].join("\n"));
    const command = "setsid python3 daemon.py & while [ ! -s CHECK_RUNNING ]; do sleep 0.05; done";
    await setupSignalVerificationRepo(directory, command);
    const child = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "3000"]);
    let output = "";
    child.stdout?.on("data", (chunk) => { output += String(chunk); });
    child.stderr?.on("data", (chunk) => { output += String(chunk); });
    let daemonPid: number | undefined;
    try {
      assert.equal((await waitForExit(child, 15_000)).code, 1, output);
      daemonPid = Number(await readFile(join(directory, "CHECK_RUNNING"), "utf8"));
      assert.match(output, /environment marker/);
      assert.equal(await linuxVerificationProcessRunning(daemonPid), true);
      assert.equal((await readVerificationRunRecords(directory, "0007")).length, 1);
    } finally {
      await writeFile(join(directory, "DAEMON_RELEASE"), "");
      if (daemonPid) await waitForLinuxVerificationProcessStop(daemonPid);
    }
  });
});

test("verification leaves an unsettled run when its guardian is SIGKILLed and never signals the orphan", { skip: process.platform !== "linux", timeout: 30_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const marker = join(directory, "CHECK_RUNNING");
    const command = `node -e "require('fs').writeFileSync('${marker.replace(/\\/g, "/")}', String(process.pid));setInterval(()=>{},1000)"`;
    await setupSignalVerificationRepo(directory, command);
    const child = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "60000"]);
    let output = "";
    child.stdout?.on("data", (chunk) => { output += String(chunk); });
    child.stderr?.on("data", (chunk) => { output += String(chunk); });
    let orphanPid: number | undefined;
    try {
      assert.equal(await waitForFile(marker, 10_000), true, output);
      const [started] = await readVerificationRunRecords(directory, "0007");
      const receipts = join(directory, VERIFICATION_PROCESS_RECEIPTS);
      const [file] = await readdir(receipts);
      const [, line] = (await readFile(join(receipts, file!), "utf8")).split("\n");
      const identity = JSON.parse(line!);
      assert.equal(identity.runId, started?.runId);
      orphanPid = Number((await readFile(marker, "utf8")).trim());
      process.kill(Number(identity.pid), "SIGKILL");
      assert.equal((await waitForExit(child, 15_000)).code, 1, output);
      assert.match(output, /containment unresolved|unresolved Linux verification process/i);
      assert.equal((await readVerificationRunRecords(directory, "0007")).length, 1);
      assert.equal(await linuxVerificationProcessRunning(orphanPid), true);
    } finally {
      if (orphanPid) {
        try { process.kill(orphanPid, "SIGKILL"); } catch { /* Already gone. */ }
        await waitForLinuxVerificationProcessStop(orphanPid);
      }
    }
    const recovery = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--check-files-only"]);
    assert.equal((await waitForExit(recovery, 60_000)).code, 0);
    const records = await readVerificationRunRecords(directory, "0007");
    assert.equal(records.find((entry) => entry.event === "terminal" && entry.outcome === "interrupted")?.runId, records[0]?.runId);
  });
});

test("CLI SIGKILL leaves an unsettled verification run that the next verify settles as interrupted", { skip: process.platform === "win32", timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const pidFile = join(directory, "CHECK_RUNNING");
    const checkCommand = `node -e "require('fs').writeFileSync('${pidFile.replace(/\\/g, "/")}',String(process.pid));setInterval(()=>{},1000)"`;
    await setupSignalVerificationRepo(directory, checkCommand);
    const child = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "60000"]);
    let stderr = "";
    child.stderr?.on("data", (chunk) => { stderr += String(chunk); });
    const checkStarted = await waitForFile(pidFile, 20_000);
    assert.equal(checkStarted, true, `verification check never started: ${stderr}`);
    let orphanPid: number | undefined;
    try {
      orphanPid = Number((await readFile(pidFile, "utf8")).trim());
    } catch {
      orphanPid = undefined;
    }
    child.kill("SIGKILL");
    const exit = await waitForExit(child, 15_000);
    if (process.platform === "linux") {
      assert.ok(orphanPid);
      await waitForLinuxVerificationProcessStop(orphanPid);
    } else {
      killQuietly(orphanPid);
    }
    assert.equal(exit.signal, "SIGKILL");
    assert.equal(exit.code, null);

    const unsettled = await readVerificationRunRecords(directory, "0007");
    assert.equal(unsettled.length, 1);
    assert.equal(unsettled[0]?.event, "started");
    assert.match(unsettled[0]?.runId ?? "", /^verify-/);
    assert.equal(unsettled[0]?.process.pid, child.pid);
    assert.equal(unsettled[0]?.owner, "agent-a");
    assert.equal(unsettled[0]?.agent?.id, "agent-a");
    assert.equal(unsettled[0]?.outcome, undefined);
    if (process.platform === "linux") {
      const receipts = join(directory, VERIFICATION_PROCESS_RECEIPTS);
      const [file] = await readdir(receipts);
      assert.ok(file);
      const [, receiptLine] = (await readFile(join(receipts, file), "utf8")).split("\n");
      const receipt = JSON.parse(receiptLine!);
      assert.equal(receipt.runId, unsettled[0]?.runId);
      assert.match(receipt.ticks, /^\d+$/);
      // The guardian can outlive the killed APK by the bounded drain/stop
      // interval; wait for its own process identity to clear before asserting
      // that recovery reports no survivor.
      await waitForLinuxVerificationProcessStop(receipt.pid);
      assert.equal(await inspectVerificationGuardians(directory, receipt.runId), undefined);
    }
    await assert.rejects(readFile(join(directory, ".agentic", "evidence.jsonl")), /ENOENT/);
    const runEvents = await readRunLog(directory);
    assert.equal(runEvents.filter((event) => event.event === "verify").length, 0);

    let recoveryStderr = "";
    const recovery = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--check-files-only"]);
    recovery.stderr?.on("data", (chunk) => { recoveryStderr += String(chunk); });
    const recoveryExit = await waitForExit(recovery, 60_000);
    assert.equal(recoveryExit.code, 0, `recovery verify failed: ${recoveryStderr}`);

    const records = await readVerificationRunRecords(directory, "0007");
    assert.equal(records.length, 4);
    assert.equal(records[0]?.event, "started");
    assert.equal(records[0]?.runId, unsettled[0]?.runId);
    const recoveryRunId = records[1]?.runId;
    assert.equal(records[1]?.event, "started");
    assert.equal(records[2]?.event, "terminal");
    assert.equal(records[2]?.runId, unsettled[0]?.runId);
    assert.equal(records[2]?.outcome, "interrupted");
    assert.match(records[2]?.reason ?? "", /is no longer running; classified interrupted by recovery run/);
    assert.equal(records[2]?.settledByRunId, recoveryRunId);
    assert.equal(records[3]?.event, "terminal");
    assert.equal(records[3]?.runId, recoveryRunId);
    assert.equal(records[3]?.outcome, "pass");
  });
});

test("CLI SIGTERM preserves the graceful verification outcome instead of an interrupted record", { skip: process.platform === "win32", timeout: 90_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const pidFile = join(directory, "CHECK_RUNNING");
    const checkCommand = `node -e "require('fs').writeFileSync('${pidFile.replace(/\\/g, "/")}',String(process.pid));setInterval(()=>{},1000)"`;
    await setupSignalVerificationRepo(directory, checkCommand);
    const child = spawnSignalVerification(directory, ["task", "verify", "0007", "--owner", "agent-a", "--command-timeout-ms", "60000"]);
    let stderr = "";
    child.stderr?.on("data", (chunk) => { stderr += String(chunk); });
    const checkStarted = await waitForFile(pidFile, 20_000);
    assert.equal(checkStarted, true, `verification check never started: ${stderr}`);
    let orphanPid: number | undefined;
    try {
      orphanPid = Number((await readFile(pidFile, "utf8")).trim());
    } catch {
      orphanPid = undefined;
    }
    child.kill("SIGTERM");
    const exit = await waitForExit(child, 30_000);
    killQuietly(orphanPid);
    assert.equal(exit.code, 1, `SIGTERM verify did not exit with a failure code: ${stderr}`);

    const evidence = await readFile(join(directory, ".agentic", "evidence.jsonl"), "utf8");
    assert.match(evidence, /"result":"fail"/);
    assert.match(evidence, /command was cancelled with SIGTERM/);

    const records = await readVerificationRunRecords(directory, "0007");
    assert.equal(records.length, 2);
    assert.equal(records[0]?.event, "started");
    assert.equal(records[0]?.process.pid, child.pid);
    assert.equal(records[1]?.event, "terminal");
    assert.equal(records[1]?.outcome, "fail");
    assert.match(records[1]?.reason ?? "", /verify failed/);
    assert.equal(records[1]?.settledByRunId, undefined);

    const runEvents = await readRunLog(directory);
    const verifyEvent = runEvents.find((event) => event.event === "verify" && event.runId === records[1]?.runId);
    assert.ok(verifyEvent);
    assert.equal(verifyEvent?.outcome, "error");
  });
});

test("verification run start publishes its started record before settlement so settledByRunId always resolves", async () => {
  await withTempDirectory(async (directory) => {
    const base = {
      taskId: "0007",
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    };
    await appendVerificationRunRecord(directory, {
      event: "started",
      ...base,
      runId: "vrun-crashed",
      time: "2026-01-01T00:00:00.000Z",
    });
    const start = await startVerificationRun(directory, {
      taskId: "0007",
      runId: "vrun-recovery",
      owner: "agent-a",
      process: { pid: process.pid, processStart: PROCESS_START },
    }, {
      now: () => new Date("2026-02-01T00:00:00.000Z"),
      processLiveness: () => "dead",
      processStartIdentity: async () => undefined,
    });
    assert.equal(start.record.event, "started");
    assert.equal(start.record.runId, "vrun-recovery");
    assert.equal(start.settled.length, 1);
    assert.equal(start.settled[0]?.runId, "vrun-crashed");
    assert.equal(start.settled[0]?.settledByRunId, "vrun-recovery");
    assert.deepEqual(start.unsettled, []);
    const records = await readVerificationRunRecords(directory, "0007");
    assert.deepEqual(records.map((record) => `${record.runId}:${record.event}`), [
      "vrun-crashed:started",
      "vrun-recovery:started",
      "vrun-crashed:terminal",
    ]);
  });
});

test("verification run start for one task leaves another task's runs untouched", async () => {
  await withTempDirectory(async (directory) => {
    await appendVerificationRunRecord(directory, {
      event: "started",
      taskId: "0007",
      runId: "vrun-a",
      owner: "agent-a",
      time: "2026-01-01T00:00:00.000Z",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    });
    const start = await startVerificationRun(directory, {
      taskId: "0008",
      runId: "vrun-b",
      owner: "agent-a",
      process: { pid: process.pid, processStart: PROCESS_START },
    }, { processLiveness: () => "dead" });
    assert.equal(start.settled.length, 0);
    assert.equal(start.unsettled.length, 0);
    const taskA = await readVerificationRunRecords(directory, "0007");
    assert.equal(taskA.length, 1);
    assert.equal(taskA[0]?.event, "started");
    const taskB = await readVerificationRunRecords(directory, "0008");
    assert.equal(taskB.length, 1);
    assert.equal(taskB[0]?.event, "started");
    assert.equal(taskB[0]?.runId, "vrun-b");
  });
});

test("verification run start admits a concurrent same-task run and names the in-progress run", async () => {
  await withTempDirectory(async (directory) => {
    const base = { taskId: "0007", owner: "agent-a" };
    await appendVerificationRunRecord(directory, {
      event: "started",
      ...base,
      runId: "vrun-live",
      time: "2026-01-01T00:00:00.000Z",
      process: { pid: 424243, processStart: "2026-01-01T00:00:00.000Z" },
    });
    const start = await startVerificationRun(directory, {
      taskId: "0007",
      runId: "vrun-second",
      owner: "agent-a",
      time: "2026-01-01T00:00:00.000Z",
      process: { pid: process.pid, processStart: PROCESS_START },
    }, {
      processLiveness: (pid) => (pid === 424243 ? "alive" : "dead"),
      processStartIdentity: async () => "2026-01-01T00:00:00.000Z",
    });
    assert.equal(start.record.runId, "vrun-second");
    assert.equal(start.settled.length, 0);
    assert.equal(start.unsettled.length, 1);
    assert.equal(start.unsettled[0]?.runId, "vrun-live");
    assert.match(start.unsettled[0]?.reason ?? "", /still running with a matching start identity/);
    assert.ok(start.diagnostics.some((diagnostic) => diagnostic.includes("vrun-live") && diagnostic.includes("still in progress")));
    const records = await readVerificationRunRecords(directory, "0007");
    assert.equal(records.filter((record) => record.event === "started").length, 2);
    await appendVerificationRunRecord(directory, {
      event: "terminal",
      ...base,
      runId: "vrun-second",
      process: { pid: process.pid, processStart: PROCESS_START },
      outcome: "pass",
      endTime: "2026-01-01T00:05:00.000Z",
    });
    const finalRecords = await readVerificationRunRecords(directory, "0007");
    assert.equal(finalRecords.filter((record) => record.event === "terminal").length, 1);
    assert.equal(finalRecords.filter((record) => record.runId === "vrun-live").length, 1);
  });
});

test("verification run terminal fence blocks a mis-settled live run from duplicating its terminal", async () => {
  await withTempDirectory(async (directory) => {
    const liveProcess = { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" };
    await appendVerificationRunRecord(directory, {
      event: "started",
      taskId: "0007",
      runId: "vrun-live",
      owner: "agent-a",
      process: liveProcess,
      time: "2026-01-01T00:00:00.000Z",
    });
    await appendVerificationRunRecord(directory, {
      event: "started",
      taskId: "0007",
      runId: "vrun-recovery",
      owner: "agent-a",
      process: { pid: process.pid, processStart: PROCESS_START },
      time: "2026-01-01T00:00:01.000Z",
    });
    const settlement = await settleInterruptedVerificationRuns(directory, "0007", "vrun-recovery", {
      now: () => new Date("2026-01-01T00:01:00.000Z"),
      processLiveness: (pid) => (pid === 424242 ? "dead" : "alive"),
    });
    assert.equal(settlement.settled.length, 1);
    assert.equal(settlement.settled[0]?.runId, "vrun-live");
    assert.equal(settlement.settled[0]?.outcome, "interrupted");
    await assert.rejects(
      appendVerificationRunRecord(directory, {
        event: "terminal",
        taskId: "0007",
        runId: "vrun-live",
        owner: "agent-a",
        process: liveProcess,
        outcome: "pass",
        endTime: "2026-01-01T00:02:00.000Z",
      }),
      TaskVerificationRunConflictError,
    );
    const records = await readVerificationRunRecords(directory, "0007");
    const terminals = records.filter((record) => record.event === "terminal");
    assert.equal(terminals.length, 1);
    assert.equal(terminals[0]?.outcome, "interrupted");
    assert.equal(terminals[0]?.settledByRunId, "vrun-recovery");
  });
});

test("verification treats transient lock artifacts as bookkeeping instead of candidate drift", async () => {
  await withTempDirectory(async (directory) => {
    await setupReclaimRepo(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const transientNames = [
      "verification-runs.append.lock.owner-6f1c2a34-5b67-4c8d-9a05c34e9e0c.tmp",
      "verification-runs.append.lock.recovery.owner-7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d.tmp",
    ];
    let checkCalls = 0;
    const verification = await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => {
        checkCalls += 1;
        await mkdir(join(directory, ".agentic"), { recursive: true });
        for (const name of transientNames) {
          await writeFile(join(directory, ".agentic", name), "{}\n", "utf8");
        }
        return 0;
      },
    });
    assert.ok(checkCalls >= 1, "the injected runner must execute so the transients exist at the after-capture");
    const attribution = verification.attribution;
    assert.ok(attribution, "scope attribution must be present for a claimed task");
    for (const name of transientNames) {
      assert.ok(
        attribution.bookkeepingFiles.includes(`.agentic/${name}`),
        `the transient lock artifact .agentic/${name} must be classified as bookkeeping`,
      );
      assert.ok(
        !verification.outOfScopeFiles.includes(`.agentic/${name}`),
        `the transient lock artifact .agentic/${name} must not count as out of scope`,
      );
    }
    assert.equal(verification.passed, true, "transient lock artifacts must not flip the candidate subject or fail the run");
  });
});

test("historical completion format does not turn missing or incomplete evidence into proof", () => {
  assert.equal(historicalCompletionFormats(["0001"], [], true).get("0001"), "legacy/unknown");
  assert.equal(historicalCompletionFormats(["0001"], [], false).get("0001"), "evidence-unavailable");
});

for (const scenario of ["direct", "release", "blocked-todo", "multiple", "recovery", "epoch", "unproven", "pending", "pre-mutation-intent", "abandoned-intent", "missing-recovery", "unrelated-recovery", "malformed-recovery", "preserved"] as const) {
  test(`F08 completion ownership: ${scenario}`, async () => {
    await withTempDirectory(async (directory) => {
      await setupDoneTaskRepository(directory);
      const original = "codex-owner";
      const successor = "successor";
      const last = "last-owner";
      for (const id of [successor, last]) {
        await registerAgent(directory, { id, platform: "generic", model: "fixture" });
      }
      const taskId = "0007";
      let root = directory;
      let workspace: Awaited<ReturnType<typeof prepareWorkspace>> | undefined;
      if (scenario === "preserved") {
        await writeFile(join(root, ".gitignore"), ".agentic/\n.apk-workspaces/\n");
        await execFileAsync("git", ["add", ".gitignore"], { cwd: root });
        await execFileAsync("git", ["commit", "-qm", "ignore fixture runtime"], { cwd: root });
        workspace = await prepareWorkspace({ rootDirectory: directory, taskId, owner: original, name: "f08" });
        root = workspace.checkoutPath;
      }
      const options = { rootDirectory: root, taskDirectory: ".tasks", taskId };
      const git = async (...args: string[]) => execFileAsync("git", args, { cwd: root });
      if (!workspace) await claimTask({ ...options, owner: original });
      const initial = await readTaskBaseline(root, taskId);
      assert.equal(initial?.owner, original);
      await mkdir(join(root, "src"), { recursive: true });
      await writeFile(join(root, "src", "early.ts"), "export const fromA = true;\n");
      await git("add", "src/early.ts");
      await git("commit", "-qm", "contribution from A");

      if (scenario === "pre-mutation-intent" || scenario === "abandoned-intent") {
        const transactionId = "recovery-tx:fixture";
        const intent = {
          protocol: "apk-task-recovery-v1", id: `${transactionId}:intent`,
          transactionId, status: "intent", taskId, actor: "fixture-operator",
          reason: "Fixture interruption before publish", fromOwner: original, toOwner: successor,
          previousState: "doing", nextState: "doing", time: new Date().toISOString(),
        };
        const journal = join(root, TASK_RECOVERIES_PATH);
        await writeFile(journal, `${JSON.stringify(intent)}\n`);
        if (scenario === "abandoned-intent") {
          await appendFile(journal, `${JSON.stringify({
            ...intent, id: `${transactionId}:abandoned`, status: "abandoned",
            reason: "Fixture: stale recovery was abandoned", time: new Date().toISOString(),
          })}\n`);
        }
      }
      let owner = original;
      if (scenario === "recovery" || scenario === "pending" || scenario === "missing-recovery" || scenario === "preserved") {
        await recoverTaskClaim({ ...options, actor: "fixture-operator", reason: "Authorized transfer", fromOwner: original, toOwner: successor });
        owner = successor;
        if (scenario === "pending") {
          const journal = join(root, TASK_RECOVERIES_PATH);
          const events = (await readFile(journal, "utf8")).trim().split("\n");
          assert.match(events.at(-1) ?? "", /"status":"committed"/);
          await writeFile(journal, `${events.slice(0, -1).join("\n")}\n`);
        } else if (scenario === "missing-recovery") {
          await unlink(join(root, TASK_RECOVERIES_PATH));
        }
      } else if (scenario === "unproven") {
        // Simulate a local state/reservation disagreement with no handoff history.
        await forceReleaseTaskReservation(root, taskId, original);
        await acquireTaskReservation(root, taskId, successor);
        const path = join(root, ".tasks/0007-gated-done-task.md");
        const { task } = await loadTaskFile(path);
        await writeTaskFile(path, { ...task, owner: successor }, root);
        owner = successor;
      } else if (scenario === "malformed-recovery") {
        await blockTask({ ...options, owner: original });
        await releaseTask({ ...options, owner: original });
        await claimTask({ ...options, owner: successor });
        owner = successor;
        const history = await readTaskBaselineHistory(root, taskId);
        const blocked = history.find((entry) => entry.phase === "block")!;
        const claim = history.at(-1)!;
        const transactionId = "recovery-tx:malformed-fixture";
        const intent = {
          protocol: "apk-task-recovery-v1", id: `${transactionId}:intent`,
          transactionId, status: "intent", taskId, actor: "fixture-operator",
          reason: "Fixture with invalid release reference", fromOwner: original, toOwner: successor,
          previousState: "doing", nextState: "doing", time: blocked.time,
        };
        const settlement = { ...intent, id: `${transactionId}:committed`, status: "committed",
          releasedBaselineId: blocked.baselineId, claimedBaselineId: claim.baselineId, time: claim.time };
        await writeFile(join(root, TASK_RECOVERIES_PATH), `${JSON.stringify(intent)}\n${JSON.stringify(settlement)}\n`);
      } else if (scenario !== "direct" && scenario !== "pre-mutation-intent") {
        await releaseTask({ ...options, owner: original });
        if (scenario === "blocked-todo") {
          await blockTask({ ...options, owner: last });
          await releaseTask({ ...options, owner: last });
        }
        if (scenario === "unrelated-recovery") {
          // An interrupted new claim can leave an orphan reservation.
          await acquireTaskReservation(root, taskId, last);
          await recoverTaskClaim({ ...options, actor: "fixture-operator",
            reason: "Recover the unowned orphan reservation", toOwner: successor });
          const runs = join(root, ".agentic/runs");
          for (const name of (await readdir(runs)).filter((file) => file.endsWith(".jsonl"))) {
            const path = join(runs, name);
            const lines = (await readFile(path, "utf8")).trim().split("\n");
            const retained = lines.filter((line) => {
              const event = JSON.parse(line);
              return event.task !== taskId || event.agent !== original || event.event !== "release";
            });
            if (retained.length !== lines.length) await writeFile(path, `${retained.join("\n")}\n`);
          }
        } else {
          await claimTask({ ...options, owner: successor });
        }
        owner = successor;
        if (scenario === "multiple") {
          await blockTask({ ...options, owner });
          await releaseTask({ ...options, owner });
          await claimTask({ ...options, owner: last });
          owner = last;
        }
        if (scenario === "epoch") await startTaskEpoch({ ...options, owner, reason: "Renew verification epoch" });
      }

      await writeFile(join(root, "src", "late.ts"), "export const fromFinalOwner = true;\n");
      await git("add", "src/late.ts");
      await git("commit", "-qm", "contribution from final owner");
      const verification = await verifyTask({ ...options, owner, runCommand: async () => 0 });
      assert.equal(verification.passed, true);
      await recordTaskReview({ ...options, reviewer: "codex-reviewer", outcome: "pass", implementationRunId: verification.runId });
      const live = await evaluateTaskCompletionGate(options);
      if (scenario !== "epoch") assert.equal(live.subject.baselineId, initial?.baselineId);
      assert.deepEqual(live.changedFiles, ["src/early.ts", "src/late.ts"]);

      if (scenario === "unproven" || scenario === "pending" || scenario === "missing-recovery" || scenario === "pre-mutation-intent" || scenario === "unrelated-recovery" || scenario === "malformed-recovery") {
        assert.equal(live.passed, false, renderTaskCompletionGate(live));
        assert.match(live.blockers.join(" "), /completion ownership cannot be proven/);
        await assert.rejects(doneTask({ ...options, owner }), /completion ownership cannot be proven/);
        assert.equal((await readTaskEvidence(root, taskId)).filter((record) => record.type === "completion").length, 0);
        assert.notEqual((await loadTaskFile(join(root, ".tasks/0007-gated-done-task.md"))).task.state, "done");
        return;
      }
      assert.equal(live.passed, true, renderTaskCompletionGate(live));
      await doneTask({ ...options, owner });
      const completions = (await readTaskEvidence(root, taskId)).filter((record) => record.type === "completion");
      assert.equal(completions.length, 1);
      assert.equal(completions[0].subject.baselineId, live.subject.baselineId);
      assert.deepEqual(completions[0].evidenceSet, live.evidenceIds);

      if (workspace) {
        await git("add", ".tasks/0007-gated-done-task.md");
        await git("commit", "-qm", "complete transferred task");
        await execFileAsync("git", ["merge", "--ff-only", workspace.record.branch], { cwd: directory });
        await preserveWorkspaceLifecycle({ rootDirectory: directory, id: workspace.record.id, apply: true });
        const removed = await removeWorkspace({ rootDirectory: directory, id: workspace.record.id, apply: true });
        assert.equal(removed.removed, true, removed.reason);
      }
      const historical = await evaluateTaskCompletionGate({ ...options, rootDirectory: workspace ? directory : root });
      assert.equal(historical.passed, true, renderTaskCompletionGate(historical));
      assert.deepEqual(historical.evidenceIds, live.evidenceIds);
      if (scenario === "recovery") {
        // Simulate an older APK completion with no ownership pin. Keep the
        // candidate, evidence set, and completion identity intact.
        const path = join(root, ".agentic/evidence.jsonl");
        const journal = await readFile(path, "utf8");
        const records = journal.trim().split("\n").map((line) => JSON.parse(line));
        const completion = records.find((record) => record.id === completions[0].id);
        delete completion.completionTimeSnapshot.ownershipTrailDigest;
        await writeFile(path, `${records.map((record) => JSON.stringify(record)).join("\n")}\n`);
        const legacy = await evaluateTaskCompletionGate(options);
        assert.equal(legacy.passed, true, renderTaskCompletionGate(legacy));
        assert.deepEqual(legacy.subject, historical.subject);
        assert.deepEqual(legacy.evidenceIds, historical.evidenceIds);
      }
    });
  });
}
