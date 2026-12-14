// Task 0364: crash-window reproducers for doneTask, flipped to POST-FIX assertions.
// The pre-fix observations (2 completion records + permanently blocked historical
// gate for window A; rejected re-run + permanently missing done event for window B;
// supported terminal recovery for window C) are recorded in the task file's Notes
// and in tmp/apk/repro-0364-prefix.log, captured against build 6281705.
// Technique: each window's persisted state is produced by a REAL child node process
// that calls REAL exported primitives in doneTask's exact order and then terminates
// itself with a real SIGKILL (the established pattern from task.test.ts:16264).
// doneTask itself has no injectable seam, and every in-function fault was evaluated
// and rejected: lock publication requires .tasks directory write (lock.ts:340-353),
// run-log reads degrade to diagnostics instead of throwing (lifecycle-sources.ts:611-616),
// and FIFO shards are refused by lifecycle discovery (lifecycle-sources.ts:369-371).
// The child therefore mirrors the doneTask tail (append -> task write -> run-log append)
// with the real functions; the crash itself is never mocked.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

const execFileAsync = promisify(execFile);
const repo = process.cwd();

const {
  writeTaskFile,
  loadTaskFile,
  verifyTask,
  recordTaskReview,
  readTaskEvidence,
  buildTaskFileName,
} = await import("../../dist/core/tasks/index.js");
const { evaluateTaskCompletionGate } = await import("../../dist/core/tasks/gate.js");
const { claimTask, doneTask } = await import("../../dist/core/tasks/workflow.js");
const {
  registerAgent,
  appendRunLog,
  readAuthoritativeRunLog,
} = await import("../../dist/core/agents/index.js");
const { recoverTaskClaim } = await import("../../dist/core/tasks/claim-recovery.js");
const { readTaskReservation } = await import("../../dist/core/workspaces/reservations.js");

const TASK_ID = "0007";
const TASK_FILE = buildTaskFileName(TASK_ID, "window crash");

function taskFixture(id, title, overrides = {}) {
  const risk = overrides.risk ?? "high";
  return {
    id,
    title,
    state: "todo",
    owner: "none",
    mode: "maintenance",
    lane: "workflow",
    type: "bugfix",
    scope: ["workflow"],
    risk,
    parallel: true,
    dependsOn: [],
    tags: ["fixture"],
    goal: `${title} goal.`,
    contextFiles: ["README.md"],
    allowedFiles: ["src/**"],
    forbiddenFiles: [],
    steps: ["Change one scoped file."],
    acceptanceCriteria: ["Scoped change exists."],
    ...(risk === "high"
      ? {
        verificationCommands: [],
        verification: [
          { id: "check-1", type: "automated", required: true, environment: "local", profile: "report", command: "pass" },
        ],
      }
      : { verificationCommands: ["pass"] }),
    documentationUpdates: [],
    notes: [],
    ...overrides,
  };
}

async function withTempDirectory(run) {
  const directory = await mkdtemp(join(tmpdir(), "apk-repro-0364-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
}

async function headSha(directory) {
  return (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
}

async function setupRepository(directory) {
  const git = async (...args) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "repro@example.test");
  await git("config", "user.name", "Repro");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src"), { recursive: true });
  await writeTaskFile(join(directory, ".tasks", TASK_FILE), taskFixture(TASK_ID, "window crash"));
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "opencode", model: "m1" });
  await registerAgent(directory, { id: "agent-b", developer: "bob", platform: "opencode", model: "m1" });
  await git("add", ".");
  await git("commit", "--quiet", "-m", "agents");
  return { git, initialSha: await headSha(directory) };
}

// claim -> implement+commit -> verify -> pass review; everything doneTask needs,
// stopped immediately before the doneTask call itself.
async function prepareForDone(directory, git, { taskId = TASK_ID, owner = "agent-a", reviewer = "agent-b" } = {}) {
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId, owner });
  await mkdir(dirname(join(directory, "src/impl.ts")), { recursive: true });
  await writeFile(join(directory, "src/impl.ts"), "export const impl = true;\n", "utf8");
  await git("add", "src/impl.ts");
  await git("commit", "--quiet", "-m", `implement ${taskId}`);
  const verification = await verifyTask({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId,
    owner,
    runCommand: async () => 0,
  });
  await recordTaskReview({
    rootDirectory: directory,
    taskDirectory: ".tasks",
    taskId,
    reviewer,
    outcome: "pass",
    implementationRunId: verification.runId,
  });
}

// The child mirrors the doneTask persistence tail using the real primitives:
//   window A: completion append, then SIGKILL before the task-file write.
//   window B: completion append + task-file write (done), then SIGKILL before the run-log append.
//   window C: completion append + task-file write (done) + run-log done append, then SIGKILL before reservation release.
const childCode = `
const root = process.env.APK_ROOT;
const taskId = process.env.APK_TASKID;
const owner = process.env.APK_OWNER;
const taskPath = process.env.APK_TASK;
const window = process.env.APK_WINDOW;
const { loadTaskFile, writeTaskFile, appendTaskEvidence } = await import("file://${repo}/dist/core/tasks/index.js");
const { evaluateTaskCompletionGate } = await import("file://${repo}/dist/core/tasks/gate.js");
const { listAgents, appendRunLog } = await import("file://${repo}/dist/core/agents/index.js");
const { listTaskHumanDecisions } = await import("file://${repo}/dist/core/tasks/review.js");
const { readTaskReconciliation } = await import("file://${repo}/dist/core/tasks/reconciliation.js");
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
// Mirrors the doneTask completion append (workflow.ts:506-535) exactly.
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
if (window !== "A") {
  await writeTaskFile(taskPath, { ...task, state: "done" }, root);
}
if (window === "C") {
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

async function runChild(directory, window) {
  return execFileAsync("node", ["--input-type=module", "--eval", childCode], {
    cwd: directory,
    env: {
      ...process.env,
      APK_ROOT: directory,
      APK_TASK: join(directory, ".tasks", TASK_FILE),
      APK_TASKID: TASK_ID,
      APK_OWNER: "agent-a",
      APK_WINDOW: window,
    },
  }).then(() => ({ ok: true, stderr: "" }), (error) => ({
    ok: false,
    signal: error && typeof error === "object" && "signal" in error ? String(error.signal) : undefined,
    stderr: error && typeof error === "object" && "stderr" in error ? String(error.stderr) : "",
  }));
}

function assertKilled(outcome) {
  assert.equal(outcome.ok, false, outcome.ok ? "child unexpectedly survived" : outcome.stderr);
  assert.equal(outcome.signal, "SIGKILL", outcome.stderr);
}

async function completionRecords(directory) {
  const records = await readTaskEvidence(directory, TASK_ID);
  return records.filter((record) => record.type === "completion");
}

async function doneRunEvents(directory) {
  const events = await readAuthoritativeRunLog(directory);
  return events.filter((event) => event.event === "done" && event.task === TASK_ID);
}

test("S-A Window A: crash between completion append and task-file write; post-fix re-run reuses the persisted completion and the historical gate passes", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory);
    await prepareForDone(directory, git);
    const taskPath = join(directory, ".tasks", TASK_FILE);
    assertKilled(await runChild(directory, "A"));
    // Window A persisted state: completion record present, task still doing, reservation held.
    const before = await completionRecords(directory);
    assert.equal(before.length, 1);
    const persistedRunId = before[0].runId;
    assert.equal((await loadTaskFile(taskPath)).task.state, "doing");
    assert.notEqual(await readTaskReservation(directory, TASK_ID), undefined);
    // Post-fix behavior: the real doneTask re-run reuses the persisted completion record.
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: TASK_ID, owner: "agent-a" });
    const completions = await completionRecords(directory);
    const state = (await loadTaskFile(taskPath)).task.state;
    const gate = await evaluateTaskCompletionGate({ rootDirectory: directory, taskDirectory: ".tasks", taskId: TASK_ID });
    const doneEvents = await doneRunEvents(directory);
    console.log("--- S-A observations (post-fix) ---");
    console.log(JSON.stringify({
      completionRecords: completions.length,
      runIds: completions.map((record) => record.runId ?? record.subject?.runId),
      persistedRunId,
      taskState: state,
      historicalGatePassed: gate.passed,
      blockers: gate.blockers,
      doneRunEvents: doneEvents.length,
      doneRunIds: doneEvents.map((event) => event.runId),
      reservationAfter: await readTaskReservation(directory, TASK_ID) ?? null,
    }, null, 2));
    assert.equal(completions.length, 1, "post-fix: the re-run must reuse the persisted completion record, not append a duplicate");
    assert.equal(completions[0].runId, persistedRunId, "the reused completion record keeps its original run id");
    assert.equal(state, "done");
    assert.equal(gate.passed, true, "post-fix: the historical gate must pass from the single reused completion record");
    assert.equal(doneEvents.length, 1);
    assert.equal(doneEvents[0].runId, persistedRunId, "the done run-log event binds to the reused completion run id");
    assert.equal(await readTaskReservation(directory, TASK_ID), undefined, "the completed transition releases the reservation");
  });
});

test("S-B Window B: crash between task-file write and run-log done append; post-fix done re-run resumes the sequence without re-appending evidence", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory);
    await prepareForDone(directory, git);
    const taskPath = join(directory, ".tasks", TASK_FILE);
    assertKilled(await runChild(directory, "B"));
    // Window B persisted state: task done, no run-log done event, reservation still held.
    assert.equal((await loadTaskFile(taskPath)).task.state, "done");
    assert.equal((await doneRunEvents(directory)).length, 0);
    assert.notEqual(await readTaskReservation(directory, TASK_ID), undefined);
    const before = await completionRecords(directory);
    assert.equal(before.length, 1);
    const persistedRunId = before[0].runId;
    // Post-fix behavior: the real doneTask re-run resumes the missing done event.
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: TASK_ID, owner: "agent-a" });
    const doneEvents = await doneRunEvents(directory);
    const completions = await completionRecords(directory);
    console.log("--- S-B observations (post-fix) ---");
    console.log(JSON.stringify({
      doneRunEvents: doneEvents.length,
      doneRunIds: doneEvents.map((event) => event.runId),
      completionRecords: completions.length,
      persistedRunId,
      reservationAfter: await readTaskReservation(directory, TASK_ID) ?? null,
    }, null, 2));
    assert.equal(doneEvents.length, 1, "post-fix: the resume appends the missing done event exactly once");
    assert.equal(doneEvents[0].runId, persistedRunId, "the resumed done event binds to the persisted completion run id");
    assert.equal(completions.length, 1, "the resume must not re-append completion evidence");
    assert.equal(await readTaskReservation(directory, TASK_ID), undefined, "the resumed transition releases the reservation");
  });
});

test("S-C Window C: crash between run-log append and reservation release; supported recovery observation", { timeout: 120_000 }, async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory);
    await prepareForDone(directory, git);
    const taskPath = join(directory, ".tasks", TASK_FILE);
    assertKilled(await runChild(directory, "C"));
    // Window C persisted state: task done, run-log done event present, reservation leaked.
    assert.equal((await loadTaskFile(taskPath)).task.state, "done");
    assert.equal((await doneRunEvents(directory)).length, 1);
    assert.notEqual(await readTaskReservation(directory, TASK_ID), undefined);
    // Step 5 observation: does the supported recovery path release the leaked reservation?
    const recovered = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: TASK_ID,
      actor: "operator-recovery",
      reason: "Recover a reservation left by a killed done transition.",
    });
    const recoveredAgain = await recoverTaskClaim({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: TASK_ID,
      actor: "operator-recovery",
      reason: "Recover a reservation left by a killed done transition.",
    });
    console.log("--- S-C observations (post-fix) ---");
    console.log(JSON.stringify({
      recoveryApplied: recovered.applied,
      alreadyApplied: recovered.alreadyApplied,
      reRunAlreadyApplied: recoveredAgain.alreadyApplied,
      reservationAfter: await readTaskReservation(directory, TASK_ID) ?? null,
      diagnostics: recovered.diagnostics,
    }, null, 2));
    assert.equal(await readTaskReservation(directory, TASK_ID), undefined, "recoverTaskClaim should release the leaked terminal reservation");
    assert.equal(recoveredAgain.alreadyApplied, true, "the terminal recovery stays idempotent");
  });
});