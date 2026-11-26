import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { listAgents, readRunLog, registerAgent } from "../agents/index.js";
import { readLifecycleTextFiles } from "../repository/lifecycle-sources.js";
import {
  appendTaskEvidence,
  captureTaskEvidenceSubject,
  evaluateTaskCompletionGate,
  loadTaskFile,
  readTaskBaseline,
  readTaskBaselineDiagnostics,
  readTaskBaselineLocations,
  readTaskEvidence,
  TASK_BASELINES_PATH,
  TASK_EVIDENCE_PATH,
  writeTaskFile,
  type ProjectTask,
} from "./index.js";
import { claimTask } from "./workflow.js";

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
