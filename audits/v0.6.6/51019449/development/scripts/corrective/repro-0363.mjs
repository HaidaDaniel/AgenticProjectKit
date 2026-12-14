// Failing-signal reproducer for corrective task 0363 (H2): the historical
// done-gate re-proves a completion against LIVE policy inputs, so later
// unrelated activity flips a legitimately completed task to BLOCKED.
// Audit: docs/audits/2026-12-08-lifecycle-corrective.md (H2, invalidation
// paths 1-5; operator-confirmed snapshot semantics, 2026-12-08).
//
// Scenarios (each in a fresh fixture repository):
//   S0 control: a normally completed task re-proves (must pass pre- and post-fix).
//   S1 invalidation path 1: post-completion scarce-frontier review spend pushes
//      frontier usage over the done-time cap -> historical gate must stay PASS.
//   S2 invalidation path 2: a later changes-required human decision (the record
//      API requires doing/review, so a later decision arrives as a journal
//      append bound to the same candidate) -> historical gate must stay PASS.
//   S3 invalidation path 3: a later reconciliation appended after completion ->
//      historical gate must stay PASS; the done-time reconciliation state
//      (none here) remains authoritative.
//   S4 invalidation path 4: a dependency task-file state edit after completion
//      -> historical gate must stay PASS.
//   S5 invalidation path 5: agent-registry change after completion
//      (deregistration simulation via registry edit) -> historical gate must
//      stay PASS.
//
// Post-fix only (APK_REPRO_0363_POST_FIX=1):
//   S6 legacy completion without a snapshot fails closed as legacy/unknown.
//   S7 forged/inconsistent snapshot fields fail closed (agent set without the
//      completion agent, dependency set mismatch, dangling reconciliation id,
//      malformed structure via whole-file fail-closed parsing).
//
// Pre-fix run: S0 passes, S1-S5 flip to BLOCKED (the failing signal).
// Usage: node --test tmp/apk/repro-0363.mjs
//        APK_REPRO_0363_POST_FIX=1 node --test tmp/apk/repro-0363.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

const execFileAsync = promisify(execFile);
const postFix = process.env.APK_REPRO_0363_POST_FIX === "1";

const {
  writeTaskFile,
  evaluateTaskCompletionGate,
  renderTaskCompletionGate,
  verifyTask,
  recordTaskReview,
  readTaskEvidence,
  appendTaskEvidence,
  TASK_EVIDENCE_PATH,
} = await import("../../dist/core/tasks/index.js");
const { applyHistoricalReconciliation } = await import("../../dist/core/tasks/reconciliation.js");
const { registerAgent } = await import("../../dist/core/agents/index.js");
const { claimTask, doneTask } = await import("../../dist/core/tasks/workflow.js");

const TASK_DECISION_TRUST_MODEL = "operator-asserted";

function taskFixture(id, title, overrides = {}) {
  const risk = overrides.risk ?? "low";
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
    // risk=high requires a declared evidence category; a local report-profile
    // check declares "report" and verifyTask records a matching report record.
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
  const directory = await mkdtemp(join(tmpdir(), "apk-repro-0363-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
}

async function headSha(directory) {
  return (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
}

function logGate(label, gate) {
  console.log(`--- ${label} ---`);
  console.log(JSON.stringify({
    passed: gate.passed,
    comparisonKnown: gate.comparisonKnown,
    changedFiles: gate.changedFiles,
    evidenceIds: gate.evidenceIds,
    blockers: gate.blockers,
    diagnostics: gate.diagnostics,
  }, null, 2));
}

async function setupRepository(directory, taskFiles) {
  const git = async (...args) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "repro@example.test");
  await git("config", "user.name", "Repro");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src"), { recursive: true });
  await mkdir(join(directory, "docs", "task-b"), { recursive: true });
  for (const [fileName, task] of taskFiles) {
    await writeTaskFile(join(directory, ".tasks", fileName), task);
  }
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "opencode", model: "m1" });
  await registerAgent(directory, { id: "agent-b", developer: "bob", platform: "opencode", model: "m1" });
  return { git, initialSha: await headSha(directory) };
}

async function implementAndCommit(directory, git, relPath, content, message) {
  await mkdir(dirname(join(directory, relPath)), { recursive: true });
  await writeFile(join(directory, relPath), content, "utf8");
  await git("add", relPath);
  await git("commit", "--quiet", "-m", message);
  return headSha(directory);
}

// Full legitimate completion for a task whose policy requires independent
// review (risk=high): claim -> implement -> verify -> independent pass review
// -> done. Returns the verify result and the persisted completion record.
async function completeWithReview(directory, git, { taskId, owner = "agent-a", reviewer = "agent-b" }) {
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId, owner });
  await implementAndCommit(directory, git, "src/impl.ts", "export const impl = true;\n", `implement ${taskId}`);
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
  await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId, owner });
  const completion = (await readTaskEvidence(directory, taskId)).find((record) => record.type === "completion");
  assert.ok(completion, `task ${taskId} must have a completion record`);
  return { verification, completion };
}

async function tamperCompletion(directory, mutate) {
  const journalPath = join(directory, TASK_EVIDENCE_PATH);
  const lines = (await readFile(journalPath, "utf8")).split("\n").filter((line) => line.trim().length > 0);
  let rewritten = 0;
  await writeFile(journalPath, `${lines.map((line) => {
    const record = JSON.parse(line);
    if (record.type === "completion") {
      rewritten += 1;
      mutate(record);
    }
    return JSON.stringify(record);
  }).join("\n")}\n`, "utf8");
  assert.equal(rewritten, 1, "exactly one completion record must be tampered");
}

async function deregisterAgents(directory, ids) {
  // Agents are stored as individual JSON shards under .agentic/agents/.
  for (const id of ids) {
    await rm(join(directory, ".agentic", "agents", `${id}.json`), { force: true });
  }
}

async function setTaskState(directory, fileName, state) {
  const path = join(directory, ".tasks", fileName);
  const text = await readFile(path, "utf8");
  const updated = text.replace(/^State: .*$/m, `State: ${state}`);
  assert.notEqual(updated, text, `task state line must be found in ${fileName}`);
  await writeFile(path, updated, "utf8");
}

// S0 control.
test("S0 control: a normally completed task re-proves its historical completion", async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory, [
      ["0007-reader-task.md", taskFixture("0007", "Reader Task", { risk: "high" })],
    ]);
    const { completion } = await completeWithReview(directory, git, { taskId: "0007" });
    console.log("S0 completion evidenceSet:", JSON.stringify(completion.evidenceSet));
    console.log("S0 completion snapshot:", JSON.stringify(completion.completionTimeSnapshot ?? null));
    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    logGate("S0 historical gate (must pass pre- and post-fix)", gate);
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

// S1: invalidation path 1 - post-completion frontier review spend.
test("S1: post-completion frontier review spend does not flip a legitimate completion to BLOCKED", async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory, [
      ["0007-reader-task.md", taskFixture("0007", "Reader Task", { risk: "high" })],
    ]);
    const { verification, completion } = await completeWithReview(directory, git, { taskId: "0007" });

    // Later scarce-frontier review activity against the same task (the record
    // API would refuse it after done; a journal append models the later spend).
    for (const [index, resourceId] of ["res-frontier-1", "res-frontier-2"].entries()) {
      await appendTaskEvidence(directory, {
        taskId: "0007",
        runId: `late-frontier-${index}`,
        agent: "agent-b",
        gateEligible: true,
        type: "review",
        result: "pass",
        subject: completion.subject,
        reviewer: "agent-b",
        implementationRunId: verification.runId,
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
    logGate("S1 historical gate (desired: passed=true; pre-fix flips to BLOCKED on frontier overrun)", gate);
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

// S2: invalidation path 2 - a later changes-required decision.
test("S2: a later changes-required decision does not silently invalidate the historical completion", async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory, [
      ["0007-reader-task.md", taskFixture("0007", "Reader Task", { risk: "high" })],
    ]);
    const { completion } = await completeWithReview(directory, git, { taskId: "0007" });

    await appendTaskEvidence(directory, {
      taskId: "0007",
      runId: "late-decision-1",
      agent: "agent-b",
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
    logGate("S2 historical gate (desired: passed=true per snapshot rule; reopening stays an explicit operator path)", gate);
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

// S3: invalidation path 3 - a later reconciliation appended after completion.
test("S3: a later reconciliation does not silently invalidate the historical completion", async () => {
  await withTempDirectory(async (directory) => {
    const { git, initialSha } = await setupRepository(directory, [
      ["0007-reader-task.md", taskFixture("0007", "Reader Task", { risk: "high" })],
    ]);
    await completeWithReview(directory, git, { taskId: "0007" });

    // Commit the completion bookkeeping, then a later in-scope change, then
    // reconcile the historical range (base=initial, head=late change).
    await git("add", ".tasks/0007-reader-task.md");
    await git("commit", "--quiet", "-m", "completion bookkeeping");
    await implementAndCommit(directory, git, "src/late.ts", "export const late = true;\n", "late change after completion");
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
    logGate("S3 historical gate (desired: passed=true; done-time reconciliation state stays authoritative)", gate);
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

// S4: invalidation path 4 - a dependency task-file state edit.
test("S4: a dependency task-file state edit does not flip the historical completion to BLOCKED", async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory, [
      ["0007-reader-task.md", taskFixture("0007", "Reader Task")],
      ["0008-bounded-task.md", taskFixture("0008", "Bounded Task B", {
        allowedFiles: ["docs/task-b/**"],
        dependsOn: ["0007"],
      })],
    ]);
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await implementAndCommit(directory, git, "src/impl.ts", "export const impl = true;\n", "implement 0007");
    await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a", runCommand: async () => 0 });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await implementAndCommit(directory, git, "docs/task-b/change.md", "task B change\n", "implement 0008");
    await verifyTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b", runCommand: async () => 0 });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });

    const control = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
    });
    logGate("S4 control historical gate before the dependency edit (must pass)", control);
    assert.equal(control.passed, true, renderTaskCompletionGate(control));

    // Later activity edits the dependency's task-file state (manual edit).
    await setTaskState(directory, "0007-reader-task.md", "doing");

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
    });
    logGate("S4 historical gate after the dependency state edit (desired: passed=true; pre-fix flips to BLOCKED)", gate);
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

// S5: invalidation path 5 - agent-registry change (deregistration simulation).
test("S5: an agent-registry change after completion does not flip the historical completion to BLOCKED", async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory, [
      ["0007-reader-task.md", taskFixture("0007", "Reader Task", { risk: "high" })],
    ]);
    await completeWithReview(directory, git, { taskId: "0007" });

    // Simulate later deregistration by editing the registry (no API exists).
    await deregisterAgents(directory, ["agent-a", "agent-b"]);

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    logGate("S5 historical gate after registry change (desired: passed=true; pre-fix flips to BLOCKED)", gate);
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

// S6: legacy completion without a snapshot fails closed as legacy/unknown.
(postFix ? test : test.skip)("S6: a legacy completion without a snapshot fails closed as legacy/unknown", async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory, [
      ["0007-reader-task.md", taskFixture("0007", "Reader Task", { risk: "high" })],
    ]);
    const { completion } = await completeWithReview(directory, git, { taskId: "0007" });
    assert.ok(completion.completionTimeSnapshot, "post-fix completions must carry the completion-time snapshot");

    await tamperCompletion(directory, (record) => {
      delete record.completionTimeSnapshot;
    });

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    logGate("S6 historical gate (desired: passed=false, legacy/unknown)", gate);
    assert.equal(gate.passed, false);
    assert.ok(
      gate.blockers.some((blocker) => /legacy|unknown|snapshot/i.test(blocker)),
      `expected a legacy/unknown snapshot blocker, got: ${JSON.stringify(gate.blockers)}`,
    );
  });
});

// S7: forged/inconsistent snapshot fields fail closed.
const forgedVariants = {
  "agent-set-without-completion-agent": (record) => {
    record.completionTimeSnapshot.agentIds = record.completionTimeSnapshot.agentIds.filter((id) => id !== record.agent);
  },
  "dependency-set-mismatch": (record) => {
    record.completionTimeSnapshot.dependencyIds = ["9999"];
  },
  "dangling-reconciliation-id": (record) => {
    record.completionTimeSnapshot.reconciliationId = "recon-does-not-exist";
  },
};
for (const [variant, mutate] of Object.entries(forgedVariants)) {
  (postFix ? test : test.skip)(`S7 (${variant}): a forged snapshot field fails closed`, async () => {
    await withTempDirectory(async (directory) => {
      const { git } = await setupRepository(directory, [
        ["0007-reader-task.md", taskFixture("0007", "Reader Task", { risk: "high" })],
      ]);
      await completeWithReview(directory, git, { taskId: "0007" });
      await tamperCompletion(directory, mutate);

      const gate = await evaluateTaskCompletionGate({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
      });
      logGate(`S7 (${variant}) historical gate (desired: passed=false, tampered/inconsistent)`, gate);
      assert.equal(gate.passed, false);
      assert.ok(
        gate.blockers.some((blocker) => /snapshot|tamper|inconsistent|legacy/i.test(blocker)),
        `expected a snapshot consistency blocker, got: ${JSON.stringify(gate.blockers)}`,
      );
    });
  });
}

(postFix ? test : test.skip)("S7 (malformed-structure): a malformed snapshot fails closed via whole-file parsing", async () => {
  await withTempDirectory(async (directory) => {
    const { git } = await setupRepository(directory, [
      ["0007-reader-task.md", taskFixture("0007", "Reader Task", { risk: "high" })],
    ]);
    await completeWithReview(directory, git, { taskId: "0007" });
    await tamperCompletion(directory, (record) => {
      record.completionTimeSnapshot.reviewUsage = null;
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