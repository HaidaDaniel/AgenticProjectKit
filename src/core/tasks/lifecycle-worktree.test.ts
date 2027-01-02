import { classifyDuplicateTaskCompletions } from "./claim-recovery.js";
import { prepareWorkspace, preserveWorkspaceLifecycle, reclaimWorkspaces, removeWorkspace } from "../workspaces/index.js";
import { publishLifecycleRemovalIntent, readLifecycleRemovalIntent } from "../repository/lifecycle-removal.js";
import { recordTaskReview } from "./review.js";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, chmod, cp, lstat, readdir, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { listAgents, readRunLog, registerAgent } from "../agents/index.js";
import { withLifecycleAdmission, withLifecyclePublication } from "../repository/lifecycle-publication.js";
import {
  listLifecycleSources,
  withLifecycleRecoveryBudget,
  readLifecycleDirectoryFiles,
  readLifecycleTextFiles,
  readMergedLifecycleJsonl,
} from "../repository/lifecycle-sources.js";
import {
  appendTaskEvidence,
  assessTaskContractPin,
  captureTaskEvidenceSubject,
  captureTaskScope,
  renderTaskCompletionGate,
  renderTaskVerifyResult,
  renderTaskProvenance,
  buildTaskProvenance,
  evaluateTaskCompletionGate,
  inspectTaskPredecessorDag,
  listGitChangedFiles,
  loadTaskFile,
  normalizeVerificationCommands,
  readTaskBaseline,
  readTaskBaselineDiagnostics,
  readTaskBaselineLocations,
  readTaskEvidence,
  startTaskVerificationEpoch,
  TASK_BASELINES_PATH,
  TASK_EVIDENCE_PATH,
  TaskBaselineFormatError,
  verifyTask,
  writeTaskFile,
  type ProjectTask,
} from "./index.js";
import { blockTask, claimTask, doneTask, releaseTask, startTaskEpoch } from "./workflow.js";
import { withDiagnosticSnapshot } from "./diagnostics.js";
import { readPreservationVerificationRuns, VERIFICATION_RUNS_PATH } from "./verification-runs.js";
import {
  PRESERVED_LIFECYCLE_PROTOCOL,
  publishLifecycleSnapshot,
  serializePreservedLifecycle,
} from "../repository/lifecycle-preservation.js";

const execFileAsync = promisify(execFile);

function fixtureTask(id: string, title: string): ProjectTask {
  return {
    id,
    title,
    state: "todo",
    owner: "none",
    mode: "maintenance",
    lane: "workflow",
    type: "bugfix",
    scope: ["workflow"],
    risk: "low",
    parallel: true,
    dependsOn: [],
    tags: ["fixture"],
    goal: `${title} goal.`,
    contextFiles: ["README.md"],
    allowedFiles: ["src/core/tasks/**"],
    forbiddenFiles: [],
    steps: ["Change one scoped file."],
    acceptanceCriteria: ["Scoped change exists."],
    verification: [{
      id: "check",
      type: "automated",
      required: true,
      environment: "local",
      profile: "deterministic",
      command: "true",
    }],
    verificationCommands: ["true"],
    documentationUpdates: [],
    notes: [],
  };
}

async function withTempDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-lifecycle-worktree-"));
  try {
    await run(directory);
  } finally {
    await rm(`${directory}-linked`, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
}

async function setupRepository(directory: string): Promise<void> {
  const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
  await git("init", "--quiet");
  await git("config", "user.email", "fixture@example.test");
  await git("config", "user.name", "Fixture");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
  await writeFile(join(directory, ".gitignore"), [
    ".agentic/evidence.jsonl",
    ".agentic/task-baselines.jsonl",
    ".agentic/evidence.append.lock",
    ".agentic/agents/*",
    ".agentic/runs/*",
    ".agentic/reviews/*",
    ".agentic/sessions/*",
    "",
  ].join("\n"), "utf8");
  await writeFile(join(directory, "README.md"), "# Fixture\n", "utf8");
  await writeTaskFile(join(directory, ".tasks", "0007-scoped-task.md"), fixtureTask("0007", "Scoped Task"));
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "opencode", model: "m1" });
}

async function crossWorktreeSubject(directory: string): Promise<{
  subject: Awaited<ReturnType<typeof captureTaskEvidenceSubject>>;
  worktree: string;
}> {
  await setupRepository(directory);
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
  await writeFile(join(directory, "src", "core", "tasks", "shared.ts"), "task change\n", "utf8");
  const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
  const { task } = await loadTaskFile(taskPath);
  const baseline = await readTaskBaseline(directory, "0007");
  assert.ok(baseline);
  const capturedSubject = await captureTaskEvidenceSubject(
    directory,
    task,
    ["src/core/tasks/shared.ts"],
    baseline,
  );
  const subject = { ...capturedSubject, baselineId: baseline.baselineId };
  const worktree = `${directory}-linked`;
  await execFileAsync("git", ["worktree", "add", "--quiet", "--detach", worktree, "HEAD"], { cwd: directory });
  return { subject, worktree };
}

test("evidence recorded in a linked worktree resolves for the canonical claim", async () => {
  await withTempDirectory(async (directory) => {
    const { subject, worktree } = await crossWorktreeSubject(directory);
    const record = await appendTaskEvidence(worktree, {
      taskId: "0007",
      runId: "run-linked",
      agent: "agent-a",
      gateEligible: true,
      type: "automated-test",
      result: "pass",
      time: "2026-11-26T10:00:00.000Z",
      subject,
      checkId: "check",
      profile: "deterministic",
      command: "true",
    });

    const visibleFromPrimary = await readTaskEvidence(directory, "0007");
    assert.deepEqual(visibleFromPrimary.map((entry) => entry.id), [record.id]);
    const visibleFromLinked = await readTaskEvidence(worktree, "0007");
    assert.deepEqual(visibleFromLinked.map((entry) => entry.id), [record.id]);

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(gate.passed, true, gate.blockers.join("; "));
    assert.equal(gate.verification[0]?.evidenceId, record.id);
    assert.ok(gate.diagnostics.some((diagnostic) => /linked Git worktrees/.test(diagnostic)));
  });
});

test("current evidence selection prefers the newest applicable result without deleting history", async () => {
  await withTempDirectory(async (directory) => {
    const { subject, worktree } = await crossWorktreeSubject(directory);
    await appendTaskEvidence(worktree, {
      taskId: "0007",
      runId: "run-pass",
      agent: "agent-a",
      gateEligible: true,
      type: "automated-test",
      result: "pass",
      time: "2026-11-26T10:00:00.000Z",
      subject,
      checkId: "check",
      profile: "deterministic",
      command: "true",
    });
    const failed = await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "run-fail",
      agent: "agent-a",
      gateEligible: true,
      type: "automated-test",
      result: "fail",
      time: "2026-11-26T10:05:00.000Z",
      subject,
      checkId: "check",
      profile: "deterministic",
      command: "true",
    });

    const blocked = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(blocked.passed, false);
    assert.equal(blocked.verification[0]?.result, "fail");
    assert.equal(blocked.verification[0]?.evidenceId, failed.id);

    const recovered = await appendTaskEvidence(worktree, {
      taskId: "0007",
      runId: "run-pass-again",
      agent: "agent-a",
      gateEligible: true,
      type: "automated-test",
      result: "pass",
      time: "2026-11-26T10:10:00.000Z",
      subject,
      checkId: "check",
      profile: "deterministic",
      command: "true",
    });
    const passed = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    assert.equal(passed.passed, true, passed.blockers.join("; "));
    assert.equal(passed.verification[0]?.evidenceId, recovered.id);
    assert.equal((await readTaskEvidence(directory, "0007")).length, 3);
  });
});

test("conflicting evidence identity across linked worktrees fails closed", async () => {
  await withTempDirectory(async (directory) => {
    const { subject, worktree } = await crossWorktreeSubject(directory);
    await appendTaskEvidence(directory, {
      id: "evidence-shared-id",
      taskId: "0007",
      runId: "run-local",
      agent: "agent-a",
      gateEligible: true,
      type: "automated-test",
      result: "pass",
      time: "2026-11-26T10:00:00.000Z",
      subject,
      checkId: "check",
      profile: "deterministic",
      command: "true",
    });
    await appendTaskEvidence(worktree, {
      id: "evidence-shared-id",
      taskId: "0007",
      runId: "run-linked",
      agent: "agent-a",
      gateEligible: true,
      type: "automated-test",
      result: "fail",
      time: "2026-11-26T10:00:00.000Z",
      subject,
      checkId: "check",
      profile: "deterministic",
      command: "true",
    });

    await assert.rejects(
      () => readTaskEvidence(directory, "0007"),
      /Lifecycle metadata conflict for evidence-shared-id/,
    );
  });
});

test("conflicting baseline identity across linked worktrees fails closed", async () => {
  await withTempDirectory(async (directory) => {
    const { worktree } = await crossWorktreeSubject(directory);
    const baseline = await readTaskBaseline(directory, "0007");
    assert.ok(baseline);
    await mkdir(join(worktree, ".agentic"), { recursive: true });
    await writeFile(
      join(worktree, TASK_BASELINES_PATH),
      `${JSON.stringify({ ...baseline, owner: "different-owner" })}\n`,
      "utf8",
    );
    await assert.rejects(
      () => readTaskBaselineLocations(directory, "0007"),
      /Lifecycle metadata conflict for baseline:/,
    );
  });
});

test("unreadable linked baseline journals surface as bounded diagnostics", async () => {
  await withTempDirectory(async (directory) => {
    const { worktree } = await crossWorktreeSubject(directory);
    await mkdir(join(worktree, ".agentic"), { recursive: true });
    await writeFile(join(worktree, "linked-baselines-target.jsonl"), "{}\n", "utf8");
    await (await import("node:fs/promises")).symlink(
      join(worktree, "linked-baselines-target.jsonl"),
      join(worktree, TASK_BASELINES_PATH),
    );

    const diagnostics = await readTaskBaselineDiagnostics(directory);
    assert.ok(diagnostics.some((diagnostic) => /symbolic link/.test(diagnostic)), diagnostics.join("; "));
    assert.ok(diagnostics.every((diagnostic) => !diagnostic.includes(worktree)), diagnostics.join("; "));
  });
});

test("linked worktree agents and run logs are visible without copying journals", async () => {
  await withTempDirectory(async (directory) => {
    const { worktree } = await crossWorktreeSubject(directory);
    await registerAgent(worktree, { id: "agent-b", developer: "bob", platform: "codex", model: "m2" });

    const agents = await listAgents(directory);
    assert.ok(agents.some((agent) => agent.id === "agent-b"));
    const events = await readRunLog(directory);
    assert.ok(events.some((event) => event.agent === "agent-b"));
  });
});

test("an unavailable linked worktree is skipped with a diagnostic and local evidence survives", async () => {
  await withTempDirectory(async (directory) => {
    const { subject, worktree } = await crossWorktreeSubject(directory);
    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "run-local",
      agent: "agent-a",
      gateEligible: true,
      type: "automated-test",
      result: "pass",
      time: "2026-11-26T10:00:00.000Z",
      subject,
      checkId: "check",
      profile: "deterministic",
      command: "true",
    });
    await rm(worktree, { recursive: true, force: true });

    const merged = await readLifecycleTextFiles(directory, TASK_EVIDENCE_PATH);
    assert.ok(merged.diagnostics.some((diagnostic) => /Skipped an unavailable Git worktree registration/.test(diagnostic)));
    assert.equal((await readTaskEvidence(directory, "0007")).length, 1);
  });
});

// ---------------------------------------------------------------------------
// Merged-lineage regression fixtures (0349/0350). Task 0007 is the reader whose
// baseline lineage is resolved; task 0008 is a bounded task completed by a
// different agent between 0007's release and reclaim.
// ---------------------------------------------------------------------------

async function git(directory: string, ...args: string[]): Promise<string> {
  return (await execFileAsync("git", args, { cwd: directory, maxBuffer: 8 * 1024 * 1024 })).stdout.trim();
}

async function setupLineageRepository(
  directory: string,
  reader = fixtureTask("0007", "Scoped Task"),
  producer = fixtureTask("0008", "Bounded Task B"),
): Promise<void> {
  await git(directory, "init", "--quiet");
  await git(directory, "config", "user.email", "fixture@example.test");
  await git(directory, "config", "user.name", "Fixture");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
  await mkdir(join(directory, "secrets"), { recursive: true });
  await mkdir(join(directory, "docs", "task-b"), { recursive: true });
  await writeFile(join(directory, "secrets", "config.txt"), "clean\n", "utf8");
  await writeTaskFile(join(directory, ".tasks", "0007-scoped-task.md"), {
    ...reader,
    forbiddenFiles: ["secrets/**"],
    verificationCommands: [],
  });
  await writeTaskFile(join(directory, ".tasks", "0008-bounded-task.md"), {
    ...producer,
    allowedFiles: ["docs/task-b/**"],
    verificationCommands: [],
  });
  await git(directory, "add", ".");
  await git(directory, "commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "opencode", model: "m1" });
  await registerAgent(directory, { id: "agent-b", developer: "bob", platform: "opencode", model: "m1" });
}

async function claimAndReleaseReader(directory: string): Promise<void> {
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
  await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
}

async function completeTaskB(
  directory: string,
  options: { files?: readonly string[]; commits?: number; beforeClaim?: () => Promise<void>; afterDone?: () => Promise<void> } = {},
): Promise<{ candidateSha: string; bookkeepingSha: string; files: string[] }> {
  const files = [...(options.files ?? ["docs/task-b/change.md"])];
  await options.beforeClaim?.();
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
  for (const file of files) {
    await mkdir(join(directory, file.split("/").slice(0, -1).join("/")), { recursive: true });
    await writeFile(join(directory, file), `task B ${file}\n`, "utf8");
  }
  const commits = options.commits ?? 1;
  for (let index = 0; index < commits; index++) {
    const paths = index === commits - 1 ? files.slice(index) : [files[index]];
    await git(directory, "add", "--", ...paths);
    await git(directory, "commit", "--quiet", "-m", "task B candidate");
  }
  const candidateSha = await git(directory, "rev-parse", "HEAD");
  const verification = await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0008",
    owner: "agent-b",
    runCommand: async () => 0,
  });
  assert.equal(verification.passed, true, verification.diagnostics.join("; "));
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
  await options.afterDone?.();
  await git(directory, "add", ".tasks/0008-bounded-task.md");
  await git(directory, "commit", "--quiet", "-m", "task B completion bookkeeping");
  const bookkeepingSha = await git(directory, "rev-parse", "HEAD");
  return { candidateSha, bookkeepingSha, files };
}

function reclaimReader(directory: string) {
  return claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
}

function verifyReaderFilesOnly(directory: string) {
  return verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId: "0007",
    owner: "agent-a",
    checkFilesOnly: true,
  });
}

async function readBaselineLines(directory: string): Promise<Record<string, unknown>[]> {
  return (await readFile(join(directory, TASK_BASELINES_PATH), "utf8"))
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

function omitFields(record: Record<string, unknown>, ...fields: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([field]) => !fields.includes(field)));
}

async function writeBaselineLines(directory: string, records: readonly Record<string, unknown>[]): Promise<void> {
  await writeFile(join(directory, TASK_BASELINES_PATH), records.map((record) => `${JSON.stringify(record)}\n`).join(""), "utf8");
}

test("merged lineage: a proven foreign commit overlapping a current dirty file fails closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimAndReleaseReader(directory);
    const commits = await completeTaskB(directory);
    await reclaimReader(directory);

    const attributed = await readTaskBaseline(directory, "0007");
    assert.equal(attributed?.lineageStatus, "attributed", attributed?.lineageDiagnostic);
    assert.ok(attributed?.provenOtherTaskCommits?.some(({ sha }) => sha === commits.candidateSha));

    // The reader now edits the same path task 0008 committed: attribution of
    // that path cannot be split between the two tasks.
    await writeFile(join(directory, commits.files[0]!), "reader edit after reclaim\n", "utf8");
    const ambiguous = await readTaskBaseline(directory, "0007");
    assert.equal(ambiguous?.lineageStatus, "intervening");
    assert.match(ambiguous?.lineageDiagnostic ?? "", new RegExp(commits.candidateSha.slice(0, 12)));
    assert.match(ambiguous?.lineageDiagnostic ?? "", /working-tree/);
    const verified = await verifyReaderFilesOnly(directory);
    assert.equal(verified.passed, false);
  });
});

test("merged lineage: a foreign commit of content that was dirty before that task's claim is not attributed", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimAndReleaseReader(directory);
    const file = "docs/task-b/change.md";
    const commits = await completeTaskB(directory, {
      files: [file],
      beforeClaim: () => writeFile(join(directory, file), "pre-existing bytes from an unknown author\n", "utf8"),
    });
    await reclaimReader(directory);

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", new RegExp(commits.candidateSha.slice(0, 12)));
    assert.match(baseline?.lineageDiagnostic ?? "", /already dirty/);
    assert.equal((await verifyReaderFilesOnly(directory)).passed, false);
  });
});

// Include the terminal task card in both counts. The final source commit
// can have many paths, so the summed entries and commit cutoffs are independent.
async function interleaveForeignWork(directory: string, commits: number, entries: number, merge = false) {
  const reader = fixtureTask("0007", "Scoped Task");
  // Two checks exercise order-sensitive replay of the selected evidence set.
  reader.verification = normalizeVerificationCommands(["true", "true"]);
  const producer = fixtureTask("0008", "Bounded Task B");
  producer.verification = normalizeVerificationCommands(["true", "true"]);
  await setupLineageRepository(directory, reader, producer);
  await claimAndReleaseReader(directory);
  const branch = await git(directory, "branch", "--show-current");
  if (merge) await git(directory, "checkout", "--quiet", "-b", "dependency");
  const files = Array.from({ length: entries - 1 }, (_, i) => `docs/task-b/${String(i).padStart(3, "0")}.md`);
  const work = await completeTaskB(directory, { commits: commits - 1, files });
  if (merge) {
    await git(directory, "checkout", "--quiet", branch);
    await git(directory, "merge", "--quiet", "--no-ff", "dependency", "-m", "integrate dependency");
  }
  await reclaimReader(directory);
  return work;
}

for (const [commits, entries] of [[16, 16], [17, 17], [18, 18], [18, 93], [2, 128], [2, 129]]) {
  test(`R04 attribution retains ${commits} commits and ${entries} file entries through verification`, async () => {
    await withTempDirectory(async (directory) => {
      const foreign = await interleaveForeignWork(directory, commits, entries);
      const checked = await verifyReaderFilesOnly(directory);
      assert.equal(checked.passed, true, checked.diagnostics.join("; "));
      const report = renderTaskVerifyResult(checked);
      const clipped = commits > 16 || entries > 128;
      assert.ok(report.includes(`/${commits} commits,`));
      assert.ok(report.includes(`/${entries} file entries, truncated=${clipped}`));
      assert.equal(report.includes(foreign.bookkeepingSha.slice(0, 12)), !clipped);
      assert.deepEqual(checked.changedFiles, []);
      assert.equal(checked.attribution?.excludedCommits.length, commits);
      assert.equal(checked.attribution?.excludedCommits.at(-1)?.sha, foreign.bookkeepingSha);
      assert.equal(checked.attribution?.excludedFiles.length, entries);
    });
  });
}

for (const [commits, entries] of [[2, 129], [18, 93]]) {
  test(`R04 foreign attribution requires complete evidence for ${commits} commits and ${entries} entries`, async () => {
    await withTempDirectory(async (directory) => {
      const { files } = await interleaveForeignWork(directory, commits, entries);
      const reader = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
      const producer = { ...reader, taskId: "0008", owner: "agent-b" };
      const verified = await verifyTask({ ...reader, runCommand: async () => 0 });
      assert.equal(verified.passed, true, verified.diagnostics.join("; "));
      assert.equal((await evaluateTaskCompletionGate(reader)).passed, true);
      assert.equal((await evaluateTaskCompletionGate(producer)).passed, true);
      const journal = join(directory, TASK_EVIDENCE_PATH);
      const rows = (await readFile(journal, "utf8")).trim().split("\n").map(line => JSON.parse(line));
      const completion = rows.find(row => row.taskId === producer.taskId && row.type === "completion");
      assert.equal(completion.exclusionDigest, undefined);
      assert.equal(completion.evidenceRequiredAtDone, true);
      const ids = completion.evidenceSet;
      assert.equal(ids.length, 2);
      const corruptions = [
        { evidenceSet: ids.slice(0, 1) },
        { evidenceSet: [] },
        { evidenceSet: [...ids].reverse() },
        { completionTimeSnapshot: undefined },
      ];
      for (const changes of corruptions) {
        await writeFile(journal, rows.map(row => JSON.stringify(row === completion ? { ...row, ...changes } : row)).join("\n") + "\n");
        assert.equal((await evaluateTaskCompletionGate(producer)).passed, false);
        const denied = await evaluateTaskCompletionGate(reader);
        assert.equal(denied.passed, false, JSON.stringify(changes));
        assert.deepEqual(denied.attribution?.excludedFiles, []);
        assert.ok(denied.changedFiles.includes(files.at(-1)!));
      }
      assert.equal((await verifyReaderFilesOnly(directory)).passed, false);
    });
  });
}

test("R04 attribution blocks hidden-tail overlap, changed witnesses and missing ownership", async () => {
  await withTempDirectory(async (directory) => {
    const { files, candidateSha } = await interleaveForeignWork(directory, 18, 18);
    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed");
    assert.equal(baseline?.provenOtherTaskCommits?.[16].sha, candidateSha);
    const path = files.at(-1)!;
    const original = await readFile(join(directory, path));
    await writeFile(join(directory, path), "reader changed hidden source");
    const { task } = await loadTaskFile(join(directory, ".tasks/0007-scoped-task.md"));
    const stale = await captureTaskScope({ rootDirectory: directory, task, baseline });
    assert.equal(stale.comparisonKnown, false);
    assert.ok(stale.changedFiles.includes(path));
    const ambiguous = await verifyReaderFilesOnly(directory);
    assert.equal(ambiguous.passed, false);
    assert.ok(ambiguous.changedFiles.includes(path));
    assert.ok(ambiguous.diagnostics.some(line => line.includes(path) && line.includes("working-tree")));
    await writeFile(join(directory, path), original);
    const journal = join(directory, TASK_EVIDENCE_PATH);
    const rows = (await readFile(journal, "utf8")).trim().split("\n");
    const remaining = rows.filter(line => JSON.parse(line).type !== "completion");
    assert.equal(rows.length - remaining.length, 1);
    await writeFile(journal, remaining.join("\n") + "\n");
    const incomplete = await verifyReaderFilesOnly(directory);
    assert.equal(incomplete.passed, false);
    assert.ok(incomplete.changedFiles.includes(path));
    assert.deepEqual(incomplete.attribution?.excludedFiles, []);
  });
});

test("R04 attribution retains full merged proof in done and a fresh historical gate process", async () => {
  await withTempDirectory(async (directory) => {
    const foreign = await interleaveForeignWork(directory, 18, 134, true);
    const task = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    const owned = "src/core/tasks/reader.ts";
    await mkdir(dirname(join(directory, owned)), { recursive: true });
    await writeFile(join(directory, owned), "export {};\n");
    await git(directory, "add", "--", owned);
    await git(directory, "commit", "--quiet", "-m", "reader candidate");
    const verified = await verifyTask({ ...task, runCommand: async () => 0 });
    assert.equal(verified.passed, true, verified.diagnostics.join("; "));
    assert.deepEqual(verified.changedFiles, [owned]);
    const gate = await evaluateTaskCompletionGate(task);
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
    const provenance = await buildTaskProvenance(directory, ".tasks", "0007");
    for (const text of [renderTaskVerifyResult(verified), renderTaskCompletionGate(gate), renderTaskProvenance(provenance)]) {
      assert.match(text, /16\/19 commits, 16\/268 file entries, truncated=true/);
    }
    assert.equal(gate.attribution?.mergeCommits?.[0].files.length, 134);
    assert.deepEqual(provenance.scopeAttribution, gate.attribution);
    assert.equal(gate.subject.candidateId, verified.subject.candidateId);
    assert.equal(gate.subject.excludedCommitShas?.length, 18);
    assert.equal(gate.subject.excludedFiles?.length, 134);
    assert.ok(gate.subject.excludedCommitShas?.includes(foreign.candidateSha));
    await doneTask(task);
    await git(directory, "add", "--", ".tasks/0007-scoped-task.md");
    await git(directory, "commit", "--quiet", "-m", "reader bookkeeping");
    const source = import.meta.url.endsWith(".ts");
    const cli = fileURLToPath(new URL(source ? "../../cli/index.ts" : "../../cli/index.js", import.meta.url));
    const loader = source ? ["--import", import.meta.resolve("tsx")] : [];
    const { stdout } = await execFileAsync(process.execPath, [...loader, cli, "task", "gate", "0007", "--json"], { cwd: directory });
    const replay = JSON.parse(stdout);
    assert.equal(replay.protocol, "apk-task-gate-v1");
    assert.equal(replay.state, "done");
    assert.equal(replay.passed, true);
    assert.deepEqual(replay.changedFiles, [owned]);
    assert.equal(replay.subject.candidateId, verified.subject.candidateId);
    assert.deepEqual(replay.subject.excludedCommitShas, gate.subject.excludedCommitShas);
    assert.deepEqual(replay.subject.excludedFiles, gate.subject.excludedFiles);
    const journal = join(directory, TASK_EVIDENCE_PATH);
    const rows = (await readFile(journal, "utf8")).trim().split("\n").map(line => JSON.parse(line));
    const completion = rows.find(record => record.taskId === "0007" && record.type === "completion");
    assert.match(completion.exclusionDigest, /^[a-f0-9]{64}$/);
    for (const field of ["excludedFiles", "excludedCommitShas"]) {
      const complete = completion.subject[field];
      for (const corrupt of [complete.slice(0, -1), [...complete].reverse()]) {
        completion.subject[field] = corrupt;
        await writeFile(journal, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
        const refused = await evaluateTaskCompletionGate(task);
        assert.equal(refused.passed, false, field);
        assert.equal(refused.comparisonKnown, false, field);
        assert.match(refused.blockers.join(" "), /Completion exclusion replay/);
      }
      completion.subject[field] = complete;
    }
    assert.equal(completion.evidenceSet.length, 2);
    completion.evidenceSet.reverse();
    await writeFile(journal, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
    assert.equal((await evaluateTaskCompletionGate(task)).passed, false, "reordered evidence");
    completion.evidenceSet.reverse();
    delete completion.exclusionDigest;
    await writeFile(journal, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
    assert.equal((await evaluateTaskCompletionGate(task)).passed, false, "oversized proof cannot use legacy fallback");
  });
});

for (const scenario of ["exact", "overlap", "changed", "unpinned", "shifted", "symbolic"] as const) {
  test(`merged epoch: blocked legacy competing claim without a tracked anchor card - ${scenario}`, async () => {
    await withTempDirectory(async (directory) => {
      await setupLineageRepository(directory);
      const earlier = await git(directory, "rev-parse", "HEAD");
      await git(directory, "commit", "--quiet", "--allow-empty", "-m", "claim anchor");
      await git(directory, "branch", "legacy-anchor");
      const path = ".tasks/0009-legacy.md";
      const legacy = {
        ...fixtureTask("0009", "Legacy"),
        allowedFiles: [scenario === "overlap" ? "docs/task-b/**" : "docs/legacy/**"],
      };
      await writeTaskFile(join(directory, path), legacy);
      const claim = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0009", owner: "agent-b" };
      await claimTask(claim);
      await blockTask({ ...claim, reason: "historical block without a journal handoff" });
      // Model a pre-snapshot claim and a Markdown-only block in this disposable repository.
      const [record] = await readBaselineLines(directory);
      assert.equal(record?.phase, "claim");
      const original = omitFields(record!, "taskContractSnapshot");
      if (scenario === "shifted") original.headSha = earlier;
      if (scenario === "symbolic") original.headSha = "legacy-anchor";
      await writeBaselineLines(directory, [scenario === "unpinned" ? omitFields(original, "taskContractHash") : original]);
      if (scenario === "changed") {
        await writeTaskFile(join(directory, path), { ...legacy, state: "blocked", allowedFiles: ["docs/changed/**"] });
      }
      await git(directory, "add", "--", path);
      await git(directory, "commit", "--quiet", "-m", "publish blocked card");
      await claimAndReleaseReader(directory);
      const branch = await git(directory, "branch", "--show-current");
      await git(directory, "checkout", "-qb", "dependency");
      await completeTaskB(directory);
      await git(directory, "checkout", "-q", branch);
      await git(directory, "merge", "--quiet", "--no-ff", "dependency", "-m", "merge dependency");
      await reclaimReader(directory);
      const before = await readBaselineLines(directory);
      const epoch = () => startTaskEpoch({
        rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a",
        reason: "check pinned competing scope",
      });
      if (scenario !== "exact") {
        await assert.rejects(epoch, scenario === "overlap" ? /compatible with active task 0009/ : /Cannot establish the scope of active task 0009/);
        assert.deepEqual(await readBaselineLines(directory), before);
        return;
      }
      const proof = await epoch();
      assert.ok(proof.mergedPredecessorDigest);
      assert.ok(proof.carriedForwardFiles?.some(({ path }) => path === "docs/task-b/change.md"));
      assert.equal((await readTaskBaseline(directory, "0007"))?.baselineId, proof.baselineId);
      const records = await readBaselineLines(directory);
      assert.deepEqual(records[0], original);
      await writeBaselineLines(directory, records.slice(1));
      assert.match((await readTaskBaseline(directory, "0007"))?.lineageDiagnostic ?? "", /epoch predecessor/i);
    });
  });
}

test("R04 attribution allows 512 excluded paths but refuses an unreplayable 513-path endpoint", async () => {
  await withTempDirectory(async (directory) => {
    await interleaveForeignWork(directory, 2, 512);
    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "attributed", baseline?.lineageDiagnostic);
    const owned = "src/core/tasks/reader.ts";
    await mkdir(dirname(join(directory, owned)), { recursive: true });
    await writeFile(join(directory, owned), "export {};\n");
    await git(directory, "add", "--", owned);
    await git(directory, "commit", "--quiet", "-m", "reader candidate");
    const refused = await readTaskBaseline(directory, "0007");
    assert.equal(refused?.lineageStatus, "unresolved");
    assert.match(refused?.lineageDiagnostic ?? "", /completion replay paths.*512-file/);
    assert.equal(refused?.provenOtherTaskCommits, undefined);
  });
});

test("R04 exclusion journals support complete SHA and path lists up to their technical limits", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    const shas = Array.from({ length: 128 }, (_, index) => index.toString(16).padStart(40, "0"));
    const files = Array.from({ length: 512 }, (_, index) => `docs/${String(index).padStart(3, "0")}.md`);
    const append = (excludedCommitShas: string[], excludedFiles: string[]) => appendTaskEvidence(directory, {
      taskId: "0007", runId: "fixture", agent: "agent-a", type: "report", result: "pass", gateEligible: false,
      subject: {
        taskId: "0007", repository: "git", headSha: shas[0], baselineId: "fixture", candidateId: "fixture",
        worktreeId: "fixture", excludedCommitShas, excludedFiles,
      },
    });
    const stored = await append(shas, files);
    await assert.rejects(append([...shas, "f".repeat(40)], files), /excludedCommitShas must contain at most 128/);
    await assert.rejects(append(shas, [...files, "more"]), /excludedFiles must contain at most 512/);
    assert.deepEqual(await readTaskEvidence(directory, "0007"), [stored]);
  });
});

test("R04 attribution refuses 513 summed entries without exposing a partial exclusion set", async () => {
  await withTempDirectory(async (directory) => {
    await interleaveForeignWork(directory, 2, 513);
    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /513 file entries.*proof limit/);
    assert.equal(baseline?.provenOtherTaskCommits, undefined);
    const verified = await verifyReaderFilesOnly(directory);
    assert.deepEqual(verified.attribution?.excludedFiles, []);
    assert.equal(verified.passed, false);
  });
});

test("merged lineage: a second claim that advanced HEAD without a release/block handoff fails closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await writeFile(join(directory, "src", "core", "tasks", "work.ts"), "work\n", "utf8");
    await git(directory, "add", "src/core/tasks/work.ts");
    await git(directory, "commit", "--quiet", "-m", "reader work");
    const advancedHead = await git(directory, "rev-parse", "HEAD");
    assert.equal((await readTaskBaseline(directory, "0007"))?.lineageStatus, "clean");

    const [claim] = await readBaselineLines(directory);
    assert.ok(claim);
    await appendFile(join(directory, TASK_BASELINES_PATH), `${JSON.stringify({
      ...claim,
      baselineId: `${String(claim.baselineId)}-forged`,
      time: new Date(Date.parse(String(claim.time)) + 1000).toISOString(),
      headSha: advancedHead,
    })}\n`, "utf8");

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /without a recorded release\/block handoff/);
    assert.match(baseline?.lineageDiagnostic ?? "", new RegExp(advancedHead.slice(0, 12)));
  });
});

test("merged lineage: a release/reclaim handoff without a Git HEAD fails closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimAndReleaseReader(directory);
    await reclaimReader(directory);
    assert.equal((await readTaskBaseline(directory, "0007"))?.lineageStatus, "clean");

    const records = await readBaselineLines(directory);
    const releaseIndex = records.findIndex((record) => record.phase === "release");
    assert.ok(releaseIndex > 0);
    records[releaseIndex] = { ...omitFields(records[releaseIndex]!, "headSha"), repository: "none" };
    await writeBaselineLines(directory, records);

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /do not contain Git HEAD/);
  });
});

test("merged lineage: a transient task-file-only contract change during release is not laundered", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimAndReleaseReader(directory);
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const { task } = await loadTaskFile(taskPath);
    // Widen and then restore the contract in task-file-only commits: the
    // release and reclaim records carry the same contract hash, so only the
    // interval replay can see the material change.
    await writeTaskFile(taskPath, { ...task, allowedFiles: [...task.allowedFiles, "secrets/**"] });
    await git(directory, "add", ".tasks/0007-scoped-task.md");
    await git(directory, "commit", "--quiet", "-m", "widen reader scope while released");
    const contractSha = await git(directory, "rev-parse", "HEAD");
    await writeTaskFile(taskPath, task);
    await git(directory, "add", ".tasks/0007-scoped-task.md");
    await git(directory, "commit", "--quiet", "-m", "restore reader scope");
    await reclaimReader(directory);

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", /Task contract changed in release\/reclaim interval/);
    assert.match(baseline?.lineageDiagnostic ?? "", new RegExp(contractSha.slice(0, 12)));
  });
});

test("merged lineage: an unparsable task file committed during release fails closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimAndReleaseReader(directory);
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const original = await readFile(taskPath, "utf8");
    await writeFile(taskPath, "# not a task contract\n", "utf8");
    await git(directory, "add", ".tasks/0007-scoped-task.md");
    await git(directory, "commit", "--quiet", "-m", "corrupt reader contract while released");
    const corruptSha = await git(directory, "rev-parse", "HEAD");
    await writeFile(taskPath, original, "utf8");
    await git(directory, "add", ".tasks/0007-scoped-task.md");
    await git(directory, "commit", "--quiet", "-m", "restore reader contract");
    await reclaimReader(directory);

    const baseline = await readTaskBaseline(directory, "0007");
    assert.equal(baseline?.lineageStatus, "intervening");
    assert.match(baseline?.lineageDiagnostic ?? "", new RegExp(corruptSha.slice(0, 12)));
  });
});

async function commitTree(directory: string, tree: string, parents: readonly string[], message: string): Promise<string> {
  return git(directory, "commit-tree", tree, ...parents.flatMap((parent) => ["-p", parent]), "-m", message);
}

test("bounded DAG: an octopus merge after the claim fails lineage closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const anchor = await git(directory, "rev-parse", "HEAD");
    const tree = await git(directory, "rev-parse", "HEAD^{tree}");
    const left = await commitTree(directory, tree, [anchor], "left");
    const right = await commitTree(directory, tree, [anchor], "right");
    const middle = await commitTree(directory, tree, [anchor], "middle");
    const octopus = await commitTree(directory, tree, [left, right, middle], "octopus");
    await git(directory, "reset", "--quiet", "--soft", octopus);

    const baseline = await readTaskBaseline(directory, "0007");
    assert.notEqual(baseline?.lineageStatus, "clean");
    assert.notEqual(baseline?.lineageStatus, "attributed");
    assert.match(baseline?.lineageDiagnostic ?? "", /octopus/i);
    assert.equal((await verifyReaderFilesOnly(directory)).passed, false);
  });
});

test("R04 bounded DAG: a merged side branch beyond the commit bound fails lineage closed", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    const root = await git(directory, "rev-parse", "HEAD");
    const rootTree = await git(directory, "rev-parse", "HEAD^{tree}");
    await writeFile(join(directory, "docs", "anchor.md"), "anchor\n", "utf8");
    await git(directory, "add", "docs/anchor.md");
    await git(directory, "commit", "--quiet", "-m", "anchor");
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const anchor = await git(directory, "rev-parse", "HEAD");
    const anchorTree = await git(directory, "rev-parse", "HEAD^{tree}");

    // The ancestry path from the anchor is a single merge, but the merge
    // imports 129 side commits that are not descendants of the anchor.
    let side = root;
    for (let index = 0; index < 129; index += 1) {
      side = await commitTree(directory, rootTree, [side], `side ${index}`);
    }
    const merge = await commitTree(directory, anchorTree, [anchor, side], "merge oversized side branch");
    await git(directory, "reset", "--quiet", "--soft", merge);

    const baseline = await readTaskBaseline(directory, "0007");
    assert.notEqual(baseline?.lineageStatus, "clean");
    assert.notEqual(baseline?.lineageStatus, "attributed");
    assert.match(baseline?.lineageDiagnostic ?? "", /128-commit attribution limit/);
  });
});

test("predecessor DAG inspection refuses malformed IDs, tag objects, and unrelated root histories", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    const anchor = await git(directory, "rev-parse", "HEAD");
    const tree = await git(directory, "rev-parse", "HEAD^{tree}");

    await assert.rejects(() => inspectTaskPredecessorDag(directory, anchor.slice(0, 12), anchor), /full lowercase commit object IDs/);
    await assert.rejects(() => inspectTaskPredecessorDag(directory, anchor.toUpperCase(), anchor), /full lowercase commit object IDs/);

    await git(directory, "tag", "-a", "fixture-tag", "-m", "annotated", anchor);
    const tagObject = await git(directory, "rev-parse", "fixture-tag");
    assert.notEqual(tagObject, anchor);
    await assert.rejects(() => inspectTaskPredecessorDag(directory, anchor, tagObject), /is not the requested commit/);

    const orphan = await commitTree(directory, tree, [], "unrelated root");
    const merged = await commitTree(directory, tree, [anchor, orphan], "merge unrelated history");
    await assert.rejects(() => inspectTaskPredecessorDag(directory, anchor, merged), /unsupported or malformed commit node/);

    // Control: a linear descendant is inspected successfully.
    const child = await commitTree(directory, tree, [anchor], "linear child");
    const inspection = await inspectTaskPredecessorDag(directory, anchor, child);
    assert.deepEqual(inspection.nodes.map(({ sha }) => sha), [child]);
  });
});

test("baseline journal validation refuses tampered records and leaves the journal unchanged", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const [claim] = await readBaselineLines(directory);
    assert.ok(claim);
    assert.equal(typeof claim.taskContractSnapshot, "string");
    const withoutHead = omitFields(claim, "headSha");
    const digest = "a".repeat(64);
    const tampered: Array<[string, unknown, RegExp]> = [
      ["non-object line", [claim], /must be a JSON object/],
      ["unknown phase", { ...claim, phase: "handoff" }, /phase must be claim, release, block, or epoch/],
      ["array dirtyFiles", { ...claim, dirtyFiles: [] }, /dirtyFiles must be an object/],
      ["edited contract snapshot", {
        ...claim,
        taskContractSnapshot: String(claim.taskContractSnapshot).replace("src/core/tasks/**", "**"),
      }, /taskContractSnapshot does not match taskContractHash/],
      ["merged predecessor digest on a claim", { ...claim, mergedPredecessorDigest: digest }, /mergedPredecessorDigest must be a SHA-256 digest on an epoch/],
      ["publication digest on a claim", { ...claim, epochPublicationDigest: digest }, /epochPublicationDigest must be a SHA-256 digest on an epoch/],
      ["git baseline without HEAD", withoutHead, /headSha is required for git baselines/],
      ["non-object amendment", { ...claim, contractAmendment: "approved" }, /contractAmendment must be an object/],
    ];
    for (const [label, record, issue] of tampered) {
      const content = `${JSON.stringify(record)}\n`;
      await writeFile(join(directory, TASK_BASELINES_PATH), content, "utf8");
      await assert.rejects(
        () => readTaskBaseline(directory, "0007"),
        (error: unknown) => error instanceof TaskBaselineFormatError && error.issues.some((entry) => issue.test(entry)),
        label,
      );
      assert.equal(await readFile(join(directory, TASK_BASELINES_PATH), "utf8"), content, `${label} journal was rewritten`);
    }
  });
});

test("legacy baselines without a stored contract hash still pin the Git claim contract", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const [claim] = await readBaselineLines(directory);
    assert.ok(claim);
    const legacy = omitFields(claim, "taskContractHash", "taskContractSnapshot");
    await writeBaselineLines(directory, [legacy]);
    const baseline = await readTaskBaseline(directory, "0007");
    assert.ok(baseline);
    assert.equal(baseline.taskContractHash, undefined);
    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));

    assert.deepEqual(await assessTaskContractPin(directory, task, baseline), {});
    const widened = { ...task, allowedFiles: [...task.allowedFiles, "secrets/**"] };
    const pinned = await assessTaskContractPin(directory, widened, baseline);
    assert.match(pinned.mismatch ?? "", /changed since the authoritative Git claim baseline/);

    // A legacy record whose historical contract is not in Git cannot pin;
    // it is reported rather than silently accepted as matching.
    const unreadable = await assessTaskContractPin(directory, task, { ...baseline, taskFile: ".tasks/missing.md" });
    assert.equal(unreadable.mismatch, undefined);
    assert.match(unreadable.diagnostic ?? "", /cannot be read/);
  });
});

test("verification epoch start refuses unneeded amendments and foreign or inactive callers without writing", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const journalPath = join(directory, TASK_BASELINES_PATH);
    const before = await readFile(journalPath, "utf8");
    const taskPath = join(directory, ".tasks", "0007-scoped-task.md");
    const { task } = await loadTaskFile(taskPath);

    await assert.rejects(() => startTaskEpoch({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      reason: "recover after an unrelated failure",
      contractAmendment: { actor: "operator", approvalDigest: "b".repeat(64) },
    }), /no material change/);
    await assert.rejects(() => startTaskVerificationEpoch({
      rootDirectory: directory, task, taskPath, owner: "agent-b", reason: "foreign epoch",
    }), /is owned by agent-a, not agent-b/);
    await assert.rejects(() => startTaskVerificationEpoch({
      rootDirectory: directory, task: { ...task, state: "done" }, taskPath, owner: "agent-a", reason: "late epoch",
    }), /an epoch can only start for doing or review/);
    assert.equal(await readFile(journalPath, "utf8"), before);

    // Control: the same owner without an amendment can start an epoch.
    const epoch = await startTaskEpoch({
      rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", reason: "recover",
    });
    assert.equal(epoch.phase, "epoch");
  });
});

async function stageGitlink(directory: string, path: string, sha: string, stage = 0): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = execFile("git", ["update-index", "--index-info"], { cwd: directory }, (error) => (error ? reject(error) : resolve()));
    child.stdin?.end(`160000 ${sha} ${stage}\t${path}\n`);
  });
}

test("gitlink integrity: unverifiable submodule checkouts fail closed and unmerged gitlinks count as changed", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    const head = await git(directory, "rev-parse", "HEAD");

    // An empty, uninitialized gitlink checkout is not a change.
    await stageGitlink(directory, "vendor/lib", head);
    await mkdir(join(directory, "vendor", "lib"), { recursive: true });
    await assert.doesNotReject(() => listGitChangedFiles(directory));

    // Contents without a Git marker could hide arbitrary edits.
    await writeFile(join(directory, "vendor", "lib", "hidden.ts"), "hidden\n", "utf8");
    await assert.rejects(() => listGitChangedFiles(directory), /has contents but no Git marker/);

    // A symbolic-link marker cannot prove the nested checkout.
    await rm(join(directory, "vendor", "lib", "hidden.ts"));
    await symlink(join(directory, ".git"), join(directory, "vendor", "lib", ".git"));
    await assert.rejects(() => listGitChangedFiles(directory), /Invalid Git submodule marker/);
    await rm(join(directory, "vendor", "lib", ".git"));

    // A conflicted gitlink stage is always reported as changed.
    await git(directory, "rm", "--quiet", "--cached", "vendor/lib");
    await stageGitlink(directory, "vendor/conflict", head, 2);
    assert.ok((await listGitChangedFiles(directory)).includes("vendor/conflict"));
  });
});

test("candidate capture refuses uninitialized submodules and staged deletions that still exist", async () => {
  await withTempDirectory(async (directory) => {
    await setupLineageRepository(directory);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const head = await git(directory, "rev-parse", "HEAD");
    const { task } = await loadTaskFile(join(directory, ".tasks", "0007-scoped-task.md"));
    const baseline = await readTaskBaseline(directory, "0007");
    assert.ok(baseline);

    await stageGitlink(directory, "src/core/tasks/vendored", head);
    await assert.rejects(
      () => captureTaskEvidenceSubject(directory, task, ["src/core/tasks/vendored"], baseline),
      /Git submodule worktree is not initialized/,
    );
    await git(directory, "rm", "--quiet", "--cached", "src/core/tasks/vendored");

    await writeFile(join(directory, "src", "core", "tasks", "kept.ts"), "kept\n", "utf8");
    await git(directory, "add", "src/core/tasks/kept.ts");
    await git(directory, "commit", "--quiet", "-m", "reader file");
    const committed = await readTaskBaseline(directory, "0007");
    assert.ok(committed);
    await git(directory, "rm", "--quiet", "--cached", "src/core/tasks/kept.ts");
    await assert.rejects(
      () => captureTaskEvidenceSubject(directory, task, ["src/core/tasks/kept.ts"], committed),
      /Staged deletion has a worktree path/,
    );
  });
});

async function addLinkedWorktree(directory: string, path = `${directory}-linked`): Promise<string> {
  await git(directory, "worktree", "add", "--quiet", "--detach", path, "HEAD");
  return path;
}

test("lifecycle sources: merged JSONL prefers the current checkout only when asked and rejects invalid linked JSON", async () => {
  await withTempDirectory(async (directory) => {
    await setupRepository(directory);
    const worktree = await addLinkedWorktree(directory);
    const relativePath = ".agentic/fixture.jsonl";
    await mkdir(join(worktree, ".agentic"), { recursive: true });
    await writeFile(join(directory, relativePath), `${JSON.stringify({ id: "shared", value: "current" })}\n`, "utf8");
    await writeFile(join(worktree, relativePath), [
      JSON.stringify({ id: "shared", value: "linked" }),
      JSON.stringify({ id: "linked-only", value: "linked" }),
      "",
    ].join("\n"), "utf8");
    const read = (onConflict?: "error" | "prefer-current") => readMergedLifecycleJsonl({
      rootDirectory: directory,
      relativePath,
      parse: (value) => value as { id: string; value: string },
      key: (record) => record.id,
      order: (record) => [record.id, record.value] as const,
      ...(onConflict ? { onConflict } : {}),
    });

    await assert.rejects(() => read(), /Lifecycle metadata conflict for shared/);
    const preferred = await read("prefer-current");
    assert.deepEqual(preferred.records, [
      { id: "linked-only", value: "linked" },
      { id: "shared", value: "current" },
    ]);
    // Preference follows the reading checkout, not discovery order: read from
    // the linked checkout, its own record is the current one.
    const fromLinked = await readMergedLifecycleJsonl({
      rootDirectory: worktree,
      relativePath,
      parse: (value) => value as { id: string; value: string },
      key: (record) => record.id,
      order: (record) => [record.id, record.value] as const,
      onConflict: "prefer-current",
    });
    assert.deepEqual(fromLinked.records.find(({ id }) => id === "shared"), { id: "shared", value: "linked" });

    await appendFile(join(worktree, relativePath), "{not json\n", "utf8");
    await assert.rejects(() => read("prefer-current"), /line 3 .* must be valid JSON/);
  });
});

test("lifecycle sources: a non-directory lifecycle directory in a linked worktree marks discovery incomplete", async () => {
  await withTempDirectory(async (directory) => {
    await setupRepository(directory);
    const worktree = await addLinkedWorktree(directory);
    await mkdir(join(directory, ".agentic", "shards"), { recursive: true });
    await writeFile(join(directory, ".agentic", "shards", "local.json"), "{}\n", "utf8");
    await mkdir(join(worktree, ".agentic"), { recursive: true });
    await writeFile(join(worktree, ".agentic", "shards"), "not a directory\n", "utf8");

    const read = await readLifecycleDirectoryFiles(directory, ".agentic/shards", ".json");
    assert.equal(read.complete, false);
    assert.ok(read.diagnostics.some((diagnostic) => /refused|unreadable/.test(diagnostic)), read.diagnostics.join("; "));
    assert.deepEqual(read.files.map(({ relativePath, source }) => [relativePath, source.current]), [[".agentic/shards/local.json", true]]);

    // Control: once the linked path is a real directory, discovery is complete.
    await rm(join(worktree, ".agentic", "shards"));
    await mkdir(join(worktree, ".agentic", "shards"));
    await writeFile(join(worktree, ".agentic", "shards", "linked.json"), "{}\n", "utf8");
    const repaired = await readLifecycleDirectoryFiles(directory, ".agentic/shards", ".json");
    assert.equal(repaired.complete, true, repaired.diagnostics.join("; "));
    assert.equal(repaired.files.length, 2);
  });
});

test("lifecycle sources: discovery stops at the linked worktree bound and reports incompleteness", async () => {
  await withTempDirectory(async (directory) => {
    await setupRepository(directory);
    const linkedBase = `${directory}-linked`;
    await mkdir(linkedBase, { recursive: true });
    for (let index = 0; index < 32; index += 1) {
      await addLinkedWorktree(directory, join(linkedBase, `w${index}`));
    }
    const discovery = await listLifecycleSources(directory);
    assert.equal(discovery.complete, false);
    assert.equal(discovery.sources.length, 32);
    assert.ok(discovery.diagnostics.some((diagnostic) => /32-worktree bound/.test(diagnostic)), discovery.diagnostics.join("; "));
    assert.ok(discovery.diagnostics.some((diagnostic) =>
      /APK cleanup requires at most 128 live worktrees and complete authority/.test(diagnostic)));
    assert.ok(discovery.diagnostics.every((diagnostic) => !/--apply remains available/.test(diagnostic)));
    // Count-reducing operations keep complete coverage past the operating bound.
    const recovery = await withLifecycleRecoveryBudget(() => listLifecycleSources(directory));
    assert.equal(recovery.complete, true, recovery.diagnostics.join("; "));
    assert.equal(recovery.sources.length, 33);
    assert.equal((await listLifecycleSources(directory)).complete, false, "the budget is scoped to its operation");
  });
});

test("v0.6.6 qualification preserves separate archive memberships and detects a damaged source", {
  skip: process.platform === "win32",
}, async () => {
  await withTempDirectory(async (directory) => {
    await setupRepository(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    const commonDirectory = (await git("rev-parse", "--path-format=absolute", "--git-common-dir")).stdout.trim();
    const head = (await git("rev-parse", "HEAD")).stdout.trim();
    const sha256 = (data: string) => createHash("sha256").update(data).digest("hex");
    const paths: string[] = [];
    for (let index = 0; index < 100; index += 1) {
      const name = String(index);
      const content = '{"id":"identical-payload"}\n';
      const snapshot = serializePreservedLifecycle({
        protocol: PRESERVED_LIFECYCLE_PROTOCOL,
        source: {
          repositoryId: `repository:${sha256(dirname(commonDirectory))}`,
          workspaceId: `ws-fixture-${name}`,
          worktreeId: `worktree:${sha256(name)}`,
          taskId: "0007",
          branch: `fixture-${name}`,
          registrationHead: head,
        },
        files: [{ path: ".agentic/runs.jsonl", bytes: Buffer.byteLength(content), sha256: sha256(content), content }],
      });
      paths.push((await publishLifecycleSnapshot(commonDirectory, snapshot)).path);
    }

    const intact = await listLifecycleSources(directory);
    assert.equal(intact.complete, true, intact.diagnostics.join("; "));
    assert.equal(intact.sources.filter((source) => source.preserved).length, 100);
    assert.equal(intact.sources.filter((source) => !source.preserved).length, 1);

    await assert.rejects(withDiagnosticSnapshot(directory, ".tasks", async (snapshot) => {
      const first = await snapshot.lifecycleSources(directory);
      assert.equal(await snapshot.lifecycleSources(directory), first);
      assert.equal(first.complete, true);
      await appendFile(paths[0], "corruption");
      return first;
    }), /lifecycle authority could not be validated .*Revalidate preservation/);

    const damaged = await listLifecycleSources(directory);
    assert.equal(damaged.complete, false);
    assert.equal(damaged.sources.filter((source) => source.preserved).length, 99);
    assert.ok(damaged.diagnostics.some((line) => line.includes("receipt") && line.includes("refused")), damaged.diagnostics.join("; "));
  });
});

test("archive authority is incomplete when the current linked checkout has an unqualified commondir pointer", {
  skip: process.platform === "win32",
}, async () => {
  await withTempDirectory(async (directory) => {
    await setupRepository(directory);
    const linked = `${directory}-linked`;
    await addLinkedWorktree(directory, linked);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: linked });
    const admin = (await git("rev-parse", "--absolute-git-dir")).stdout.trim();
    const pointer = join(admin, "commondir");
    const original = await readFile(pointer, "utf8");
    const replacement = join(admin, "fixture-commondir");
    await writeFile(replacement, original);
    await rm(pointer);
    await symlink(replacement, pointer);

    const archives = join(directory, ".git", "apk-lifecycle-preservation");
    await mkdir(archives, { mode: 0o700 });
    await writeFile(join(archives, "unexpected"), "this archive cannot be silently omitted");
    const observed = await listLifecycleSources(linked, true);
    assert.equal(observed.complete, false);
    assert.ok(observed.diagnostics.some((message) => message.includes("common-directory identity")));
    const direct = await listLifecycleSources(linked);
    assert.equal(direct.complete, false);
    assert.ok(direct.diagnostics.some((message) => message.includes("unexpected entry")));
  });
});

test("lifecycle publication nests for one checkout and leaves an independent repository free", { timeout: 10_000 }, async () => {
  await withTempDirectory(async (first) => withTempDirectory(async (second) => {
    await Promise.all([setupRepository(first), setupRepository(second)]);
    let signalAdmission!: () => void;
    let releasePublication!: () => void;
    const admitted = new Promise<void>((resolve) => { signalAdmission = resolve; });
    const release = new Promise<void>((resolve) => { releasePublication = resolve; });
    const held = withLifecyclePublication(first, "fixture publication", async () => {
      await withLifecyclePublication(first, "nested fixture publication", async () => signalAdmission());
      await release;
    });
    try {
      await Promise.race([held, admitted]);
      await registerAgent(second, { id: "independent", developer: "alice", platform: "generic", model: "fixture" });
      assert.ok((await listAgents(second)).some((agent) => agent.id === "independent"));
    } finally {
      releasePublication();
      await held;
    }
  }));
});

test("preservation reads exact verification identities across registered sources", async () => {
  await withTempDirectory(async (root) => {
    await setupRepository(root);
    const linked = `${root}-linked`;
    await execFileAsync("git", ["worktree", "add", "--quiet", "--detach", linked, "HEAD"], { cwd: root });
    await mkdir(join(linked, ".agentic"), { recursive: true });
    const record = {
      schema: 1,
      event: "started",
      time: "2026-12-12T12:00:00.000Z",
      taskId: "0007",
      runId: "same-run",
      owner: "agent-a",
      process: { pid: 100, processStart: "2026-12-12T11:59:00.000Z" },
    };
    const encode = (value: object) => `${JSON.stringify(value)}\n`;
    await writeFile(join(root, VERIFICATION_RUNS_PATH), encode(record));
    await writeFile(join(linked, VERIFICATION_RUNS_PATH), encode(record));
    const read = async () => readPreservationVerificationRuns(root, linked, await listLifecycleSources(root, true));
    assert.deepEqual(await read(), [record]);
    await writeFile(join(linked, VERIFICATION_RUNS_PATH), encode({ ...record, owner: "agent-b" }));
    await assert.rejects(read, /conflicting verification run identities/i);
  });
});

test("a deferred publication refuses a checkout recreated at its original path", async () => {
  await withTempDirectory(async (root) => {
    await setupRepository(root);
    await withLifecycleAdmission(root, async () => {
      await rename(root, `${root}-linked`);
      await mkdir(root);
      await execFileAsync("git", ["init", "--quiet"], { cwd: root });
      await assert.rejects(
        () => withLifecyclePublication(root, "deferred fixture", async () => assert.fail("stale publication ran")),
        /checkout generation changed/i,
      );
    });
  });
});

test("branch policy serializes parallel prepare and same-task races with distinct wide IDs", { timeout: 60_000 }, async () => {
  const { prepareWorkspace, readAllWorkspaceRecords } = await import("../workspaces/index.js");
  const { resolveBranchPlan } = await import("../workspaces/branch-plan.js");
  await withTempDirectory(async (directory) => {
    await setupRepository(directory);
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ branchPolicy: { mode: "enforce" } }));
    await writeTaskFile(join(directory, ".tasks/10007-other.md"), fixtureTask("10007", "Scoped Task"));
    await git("add", ".agentic/config.json", ".tasks/10007-other.md");
    await git("commit", "-qm", "Contracts");
    await git("branch", "stage");
    const first = { rootDirectory: directory, taskId: "0007", owner: "agent-a" };
    const second = { ...first, taskId: "10007" };
    const observed = await resolveBranchPlan(first);
    const results = await Promise.allSettled([
      prepareWorkspace({ ...first, expectPlan: observed.planId }),
      prepareWorkspace(second),
      prepareWorkspace({ ...first, owner: "other" }),
    ]);
    assert.deepEqual(results.map((result) => result.status), ["fulfilled", "fulfilled", "rejected"], JSON.stringify(results));
    const { records } = await readAllWorkspaceRecords(directory);
    assert.deepEqual(records.map((record) => record.branch).sort(), ["task/0007-scoped-task", "task/10007-scoped-task"]);
    assert.equal(records.find((record) => record.taskId === "0007")?.branchSelection?.planId, observed.planId);
    for (const record of records) {
      const path = record.taskId === "0007" ? "0007-scoped-task.md" : "10007-other.md";
      const { task } = await loadTaskFile(join(record.worktreePath, ".tasks", path));
      assert.equal(task.state, "doing");
      assert.equal(task.owner, "agent-a");
      assert.equal(record.baselineHeadSha, observed.baselineHeadSha);
    }
  });
});

test("0613-0463 inspect incoming completion commits without mistaking a clean merge for a mixed closure", async () => {
  for (const mixed of [false, true]) {
    await withTempDirectory(async directory => {
      await setupLineageRepository(directory);
      await claimAndReleaseReader(directory);
      const base = await git(directory, "branch", "--show-current");
      await git(directory, "switch", "-qc", "producer");
      const extra = "docs/unrelated.md";
      const { bookkeepingSha, candidateSha } = await completeTaskB(directory, {
        afterDone: mixed ? async () => {
          await writeFile(join(directory, extra), "unrelated\n");
          await git(directory, "add", "--", extra);
        } : undefined,
      });
      await git(directory, "switch", "-q", base);
      await git(directory, "merge", "--no-ff", "-qm", "integrate producer", "producer");
      const b = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008" });
      assert.equal(b.passed, true, renderTaskCompletionGate(b));
      assert.equal(b.subject.headSha, candidateSha);
      const history = await readBaselineLines(directory);
      if (mixed) {
        await assert.rejects(reclaimReader(directory), new RegExp(bookkeepingSha + ".*unrelated.md"));
        assert.deepEqual(await readBaselineLines(directory), history);
      } else {
        await reclaimReader(directory);
        const result = await verifyReaderFilesOnly(directory);
        assert.equal(result.passed, true, result.diagnostics.join("; "));
      }
    });
  }
});

test("0613-0463 mixed completion during a block remains visible across the following release", async () => {
  await withTempDirectory(async directory => {
    await setupLineageRepository(directory);
    const owner = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" };
    await claimTask(owner);
    await blockTask(owner);
    const { bookkeepingSha } = await completeTaskB(directory, {
      afterDone: async () => {
        await writeFile(join(directory, "docs/progress.md"), "mixed\n");
        await git(directory, "add", "--", "docs/progress.md");
      },
    });
    await releaseTask(owner);
    const history = await readBaselineLines(directory);
    await assert.rejects(reclaimReader(directory), new RegExp(bookkeepingSha));
    assert.deepEqual(await readBaselineLines(directory), history);
  });
});

test("0613-0463 a manual conflict resolution introducing a terminal card cannot prove closure", async () => {
  await withTempDirectory(async directory => {
    await setupLineageRepository(directory);
    await claimAndReleaseReader(directory);
    const branch = await git(directory, "branch", "--show-current");
    const card = ".tasks/0008-bounded-task.md";
    const file = join(directory, card);
    const { task } = await loadTaskFile(file);
    await git(directory, "switch", "-qc", "other");
    for (const name of ["other", branch]) {
      await git(directory, "switch", "-q", name);
      await writeTaskFile(file, { ...task, title: "Branch " + name });
      await git(directory, "add", "--", card);
      await git(directory, "commit", "-qm", name);
    }
    await assert.rejects(git(directory, "merge", "--no-ff", "other"));
    const beforeResolution = await readBaselineLines(directory);
    await assert.rejects(reclaimReader(directory), /Unresolved conflict.*0008-bounded-task.md/);
    assert.deepEqual(await readBaselineLines(directory), beforeResolution);
    await writeTaskFile(file, { ...task, state: "done", owner: "agent-b" });
    await writeFile(join(directory, "docs/progress.md"), "resolution\n");
    await git(directory, "add", "--", card, "docs/progress.md");
    await git(directory, "commit", "-qm", "resolve");
    const sha = await git(directory, "rev-parse", "HEAD");
    const history = await readBaselineLines(directory);
    await assert.rejects(reclaimReader(directory), new RegExp(sha));
    assert.deepEqual(await readBaselineLines(directory), history);
  });
});

async function retirementFixture(root: string) {
  await setupRepository(root);
  await appendFile(join(root, ".git/info/exclude"), "\n.agentic/\n.apk-workspaces/\n");
  await registerAgent(root, { id: "reviewer", developer: "bob", platform: "generic", model: "fixture" });
  return integratedTask(root, "0007");
}

async function integratedTask(root: string, id: string) {
  const card = `.tasks/${id}-scoped-task.md`;
  await writeTaskFile(join(root, card), {
    ...fixtureTask(id, "Scoped Task"), risk: "high",
    verification: [{ id: "check", type: "automated", required: true, environment: "local",
      profile: "report", command: "true", evidenceRef: "README.md" }],
  });
  await git(root, "add", "--", card);
  await git(root, "commit", "-qm", "require review");
  const prepared = await prepareWorkspace({ rootDirectory: root, taskId: id, owner: "agent-a", name: "retire" + id });
  const workspace = prepared.checkoutPath;
  const source = id === "0007" ? "src/core/tasks/example.ts" : `src/core/tasks/${id}.ts`;
  await mkdir(dirname(join(workspace, source)), { recursive: true });
  await writeFile(join(workspace, source), "export {};\n");
  await git(workspace, "add", "--", source, card);
  await git(workspace, "commit", "-qm", "candidate");
  const task = { rootDirectory: workspace, taskDirectory: ".tasks", taskId: id, owner: "agent-a" };
  const verification = await verifyTask({ ...task, runCommand: async () => 0 });
  const review = await recordTaskReview({ ...task, reviewer: "reviewer", outcome: "pass", implementationRunId: verification.runId });
  await doneTask(task);
  await git(workspace, "add", "--", card);
  await git(workspace, "commit", "-qm", "terminal");
  await git(root, "merge", "--ff-only", prepared.record.branch);
  return {
    request: { rootDirectory: root, id: prepared.record.id },
    gate: () => evaluateTaskCompletionGate({ ...task, rootDirectory: root }),
    workspace, verification, review, record: prepared.record, card, source,
  };
}

test("0613-0464 preview binds the original claim, historical candidate, review and integration through native removal", { timeout: 120000, skip: process.platform !== "linux" }, async () => {
  await withTempDirectory(async root => {
    const { request, gate, workspace, verification, review, record } = await retirementFixture(root);
    const before = await gate();
    assert.equal(before.passed, true, renderTaskCompletionGate(before));
    const common = join(root, ".git");
    const snapshots = async () => {
      const result = [];
      for (const file of (await readdir(root, { recursive: true })).sort()) {
        const path = join(root, file);
        if ((await lstat(path)).isFile()) result.push([file, createHash("sha256").update(await readFile(path)).digest("hex")]);
      }
      return result;
    };
    const files = await snapshots();
    const { proof } = await removeWorkspace(request);
    assert.deepEqual(await snapshots(), files);
    assert.equal(proof?.mode, "verified");
    assert.equal(proof?.originalClaim?.owner, "agent-a");
    assert.equal(proof?.originalClaim?.headSha, record.baselineHeadSha);
    assert.equal(proof?.baselineId, verification.subject.baselineId);
    assert.equal(proof?.candidate?.headSha, verification.subject.headSha);
    assert.notEqual(proof?.candidate?.headSha, record.candidateRevision);
    assert.equal(proof?.reviewId, review.evidence.id);
    assert.deepEqual(proof?.evidenceIds, [...before.evidenceIds].sort());
    assert.deepEqual(proof?.recoveryIds, []);
    assert.deepEqual(proof?.verificationRunIds, [verification.runId]);
    assert.deepEqual(proof?.integration, { paths: 1, subsequentlyEdited: 0 });
    assert.ok(proof?.receipt && proof.digest);
    assert.equal(proof.lifecycleTip, await git(workspace, "rev-parse", "HEAD"));
    assert.equal(proof.target.tip, proof.lifecycleTip);
    const journal = join(workspace, TASK_EVIDENCE_PATH);
    const bytes = await readFile(journal);
    await rm(journal);
    for (const apply of [false, true]) await assert.rejects(removeWorkspace({ ...request, apply }), /gate|evidence|journal/i);
    assert.equal(await readLifecycleRemovalIntent(common), undefined);
    await writeFile(journal, bytes);
    const merge = join(common, "MERGE_HEAD");
    await writeFile(merge, proof.lifecycleTip + "\n");
    await assert.rejects(removeWorkspace(request), /in-flight integration/);
    await rm(merge);
    await writeFile(join(root, "advance"), "new target\n");
    await git(root, "add", "--", "advance");
    await git(root, "commit", "-qm", "advance target");
    await assert.rejects(removeWorkspace({ ...request, apply: true, expectedProof: proof.digest }), /preview changed/);
    assert.equal(await readLifecycleRemovalIntent(common), undefined);
    assert.deepEqual(await readFile(journal), bytes);
    const fresh = await removeWorkspace(request);
    assert.notEqual(fresh.proof?.digest, proof.digest);
    const applied = await removeWorkspace({ ...request, apply: true, expectedProof: fresh.proof!.digest });
    assert.equal(applied.removed, true);
    assert.deepEqual(applied.proof, fresh.proof);
    await assert.rejects(lstat(workspace), { code: "ENOENT" });
    const after = await gate();
    assert.equal(after.passed, true, renderTaskCompletionGate(after));
    assert.deepEqual(after.subject, before.subject);
    assert.deepEqual(after.evidenceIds, before.evidenceIds);
    assert.deepEqual(after.review, before.review);
    assert.equal(await git(root, "rev-parse", record.branch), proof.lifecycleTip);
  });
});

test("0613-0464 interrupted retirement never retries a different boot or accepts a changed integration target", {
  timeout: 120000, skip: process.platform !== "linux" || process.getuid?.() === 0,
}, async () => {
  await withTempDirectory(async root => {
    const { request, workspace, source } = await retirementFixture(root);
    const preview = await removeWorkspace(request);
    assert.ok(preview.proof?.digest);
    const directory = dirname(join(workspace, source));
    const apply = () => removeWorkspace({ ...request, apply: true });
    await chmod(directory, 0o555);
    try { await assert.rejects(apply(), /native worktree removal returned an error/); }
    finally { await chmod(directory, 0o755); }
    const common = join(root, ".git");
    const original = await readLifecycleRemovalIntent(common);
    assert.ok(original?.nativeAttempt && original.receipt);
    assert.equal(original.retention?.digest, preview.proof.digest);
    const mismatch = structuredClone(original);
    mismatch.nativeAttempt!.identity.boot = "00000000-0000-0000-0000-000000000000";
    await publishLifecycleRemovalIntent(common, mismatch);
    const pending = await removeWorkspace(request);
    assert.equal(pending.pending?.state, "native-unverifiable");
    assert.equal(pending.pending?.receipt, original.receipt);
    await assert.rejects(apply(), /unsettled/);
    assert.deepEqual(await readLifecycleRemovalIntent(common), mismatch);
    await publishLifecycleRemovalIntent(common, original);
    await writeFile(join(root, "advance"), "changed after interruption\n");
    await git(root, "add", "--", "advance");
    await git(root, "commit", "-qm", "changed integration tip");
    await assert.rejects(apply(), /integration target changed/);
    assert.deepEqual(await readLifecycleRemovalIntent(common), original);
    assert.equal(await readFile(join(workspace, source), "utf8"), "export {};\n");
  });
});

test("0613-0464 holds changed registration, lost runs, ambiguous recoveries and dropped implementation", { timeout: 120000 }, async () => {
  await withTempDirectory(async root => {
    const { request, workspace, source } = await retirementFixture(root);
    const expectedProof = (await removeWorkspace(request)).proof!.digest;
    const admin = await git(workspace, "rev-parse", "--absolute-git-dir");
    const saved = join(root, "saved-admin");
    await rename(admin, saved);
    await cp(saved, admin, { recursive: true });
    await assert.rejects(removeWorkspace({ ...request, expectedProof, apply: true }), /preview changed/);
    assert.equal(await readLifecycleRemovalIntent(join(root, ".git")), undefined);
    await rm(admin, { recursive: true });
    await rename(saved, admin);
    const runs = join(workspace, ".agentic/verification-runs.jsonl");
    const bytes = await readFile(runs);
    await rm(runs);
    await assert.rejects(removeWorkspace(request), /verification run journal/i);
    await writeFile(runs, bytes);
    const recoveries = join(root, ".agentic/task-recoveries.jsonl");
    const row = (status: string) => JSON.stringify({
      protocol: "apk-task-recovery-v1", id: "test:" + status, transactionId: "test", status, taskId: "0007",
      actor: "fixture", reason: "fixture", fromOwner: "agent-a", toOwner: null, previousState: "done",
      nextState: "done", time: new Date().toISOString(),
    }) + "\n";
    await writeFile(recoveries, row("intent"));
    await assert.rejects(removeWorkspace(request), /pending/);
    await appendFile(recoveries, row("committed"));
    assert.deepEqual((await removeWorkspace(request)).proof?.recoveryIds, ["test:committed", "test:intent"]);
    await appendFile(recoveries, row("abandoned"));
    await assert.rejects(removeWorkspace(request), /conflicting/);
    await rm(recoveries);
    await writeFile(join(root, source), "changed but unstaged");
    await assert.rejects(removeWorkspace(request), /unstaged tracked changes/);
    await writeFile(join(root, source), "export {};\n");
    await git(root, "rm", "--", source);
    await assert.rejects(removeWorkspace({ ...request, apply: true, expectedProof }), /staged or unstaged/);
    assert.equal(await readLifecycleRemovalIntent(join(root, ".git")), undefined);
    await git(root, "commit", "-qm", "drop integrated code");
    await assert.rejects(removeWorkspace(request), /dropped or reverted/);
    assert.equal(await readFile(join(workspace, source), "utf8"), "export {};\n");
  });
});

test("0613-0464 replay preserves a single classified duplicate completion", {
  timeout: 120000, skip: process.platform !== "linux",
}, async () => {
  await withTempDirectory(async root => {
    const { request, gate, workspace } = await retirementFixture(root);
    const original = (await readTaskEvidence(workspace, "0007")).find(row => row.type === "completion")!;
    await appendTaskEvidence(workspace, {
      taskId: "0007", runId: "duplicate-fixture", agent: original.agent, type: "completion", result: "pass",
      gateEligible: true, subject: original.subject, evidenceSet: original.evidenceSet,
      evidenceRequiredAtDone: original.evidenceRequiredAtDone, completionTimeSnapshot: original.completionTimeSnapshot,
      summary: "Test an interrupted completion.",
    });
    assert.equal((await gate()).passed, false);
    const classified = await classifyDuplicateTaskCompletions({
      rootDirectory: workspace, taskDirectory: ".tasks", taskId: "0007", keepRunId: original.runId,
      actor: "fixture", reason: "Retain the original test completion.",
    });
    assert.ok(classified.applied && classified.record);
    const before = await gate();
    assert.equal(before.passed, true);
    const { proof } = await removeWorkspace(request);
    assert.deepEqual(proof?.recoveryIds, [classified.record.id]);
    const applied = await removeWorkspace({ ...request, apply: true, expectedProof: proof!.digest });
    assert.equal(applied.removed, true);
    const after = await gate();
    assert.equal(after.passed, true);
    assert.deepEqual(after.subject, before.subject);
    assert.deepEqual(after.evidenceIds, before.evidenceIds);
  });
});

test("0613-0464 preserved resume retains a clean worktree during a merge", {
  timeout: 120000, skip: process.platform !== "linux",
}, async () => {
  await withTempDirectory(async root => {
    const { request, record, workspace } = await retirementFixture(root);
    const { proof } = await removeWorkspace(request);
    assert.ok(proof);
    const admin = await git(workspace, "rev-parse", "--absolute-git-dir");
    const checkout = await lstat(workspace, { bigint: true });
    const { dev, ino, birthtimeNs } = await lstat(admin, { bigint: true });
    const receipt = await preserveWorkspaceLifecycle({ ...request, apply: true });
    assert.equal(receipt.digest, proof.receipt);
    const common = join(root, ".git");
    const pending = {
      retention: { ...proof.target, mode: proof.mode, digest: proof.digest },
      version: 1, workspaceId: record.id, worktreePath: workspace,
      binding: createHash("sha256").update(JSON.stringify(record)).digest("hex"),
      generation: [checkout.dev, checkout.ino].join(":"), head: proof.lifecycleTip,
      registration: { path: admin, generation: [dev, ino, birthtimeNs].join(":") },
      phase: "preserved", receipt: receipt.digest, nativeStarted: false,
    } as const;
    await publishLifecycleRemovalIntent(common, pending);
    // Use the terminal tree with a different parent to produce a real merge
    // in progress without changing either tracked or untracked files.
    const tree = await git(workspace, "rev-parse", "HEAD^{tree}");
    const second = await git(workspace, "commit-tree", tree, "-p", proof.candidate!.headSha, "-m", "parallel closure");
    await git(workspace, "merge", "--no-ff", "--no-commit", second);
    assert.equal(await git(workspace, "status", "--short"), "");
    const apply = () => removeWorkspace({ ...request, apply: true, expectedProof: proof.digest });
    await assert.rejects(apply(), /in-flight operation/);
    assert.equal((await readFile(join(admin, "MERGE_HEAD"), "utf8")).trim(), second);
    assert.deepEqual(await readLifecycleRemovalIntent(common), pending);
    await git(workspace, "merge", "--abort");
    const source = join(root, "src/core/tasks/example.ts");
    await writeFile(source, "edited after preservation");
    await assert.rejects(apply(), /staged or unstaged/);
    assert.deepEqual(await readLifecycleRemovalIntent(common), pending);
    await writeFile(source, "export {};\n");
    assert.equal((await apply()).removed, true);
  });
});

test("0613-0464 both verification events must identify the evidence owner and exact checkout", { timeout: 120000 }, async () => {
  await withTempDirectory(async root => {
    const { request, workspace, record, verification } = await retirementFixture(root);
    const journal = join(workspace, ".agentic/verification-runs.jsonl");
    const [start, end] = (await readFile(journal, "utf8")).trim().split("\n").map(line => JSON.parse(line));
    const write = (...rows: unknown[]) => writeFile(journal, rows.map(row => JSON.stringify(row) + "\n").join(""));
    for (const index of [0, 1]) {
      const rows = structuredClone([start, end]);
      if (index === 0) rows[index].checkout.headSha = record.baselineHeadSha;
      else rows[index].owner = "different";
      await write(...rows);
      await assert.rejects(removeWorkspace({ ...request, apply: true }), /conflicts with selected evidence/);
      assert.equal(await readLifecycleRemovalIntent(join(root, ".git")), undefined);
    }
    const recovery = "verify-recovery-fixture";
    await write(start, { ...start, runId: recovery },
      { ...end, outcome: "interrupted", settledByRunId: recovery }, { ...end, runId: recovery });
    assert.deepEqual((await removeWorkspace(request)).proof?.verificationRunIds, [verification.runId]);
  });
});

test("0537 capacity cleanup retires multiple old completions, retaining dirty and unmanaged worktrees", {
  timeout: 180000, skip: process.platform !== "linux",
}, async context => {
  await withTempDirectory(async root => {
    const first = await retirementFixture(root);
    const held = await integratedTask(root, "0008");
    const last = await integratedTask(root, "0009");
    const target = await git(root, "branch", "--show-current");
    const request = { rootDirectory: root, target };
    assert.deepEqual((await reclaimWorkspaces({ ...request, apply: true })).steps, []);
    await assert.rejects(reclaimWorkspaces({ ...request, rootDirectory: first.workspace }), /primary checkout/);
    const protectedPath = join(held.workspace, "keep");
    await writeFile(protectedPath, "local");
    for (let i = 4; i < 33; i++) {
      await git(root, "worktree", "add", "--quiet", "--detach", ".apk-workspaces/foreign-" + i);
    }
    const recent = await reclaimWorkspaces({ ...request, apply: true });
    assert.equal(recent.before, 33);
    assert.equal(recent.after, 33);
    assert.equal(recent.steps.filter(step => step.status === "held").length, 3);
    const now = Date.now;
    context.mock.method(Date, "now", () => now() + 172800000);
    await writeFile(join(root, "untracked"), "keep");
    await assert.rejects(reclaimWorkspaces({ ...request, apply: true }), /clean/);
    await rm(join(root, "untracked"));
    const preview = await reclaimWorkspaces(request);
    assert.equal(preview.stopped, null);
    assert.equal(preview.after, 33);
    assert.deepEqual(preview.steps.map(s => [s.taskId, s.status]), [
      ["0007", "eligible"], ["0008", "held"], ["0009", "eligible"],
    ]);
    const applied = await reclaimWorkspaces({ ...request, apply: true });
    assert.equal(applied.stopped, null);
    assert.deepEqual(applied.steps.filter(s => s.status === "removed").map(s => s.taskId), ["0007", "0009"]);
    assert.equal(applied.after, 31);
    assert.equal(applied.goal, 24);
    assert.equal(await readFile(protectedPath, "utf8"), "local");
    for (const item of [first, last]) {
      await assert.rejects(lstat(item.workspace), { code: "ENOENT" });
      assert.equal((await item.gate()).passed, true);
      await git(root, "rev-parse", "--verify", item.record.branch);
    }
    assert.equal((await reclaimWorkspaces({ ...request, apply: true })).steps.length, 0);
  });
});
