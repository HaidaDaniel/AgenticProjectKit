// Failing-signal reproducer for corrective task 0362 (H1 + H3).
// Scratch research artifact; not a repository test. Run: node --test tmp/apk/repro-0362.mjs
//
// H3: a done task whose pinned baseline..head range contains an interleaved,
//     proven other-task commit on disjoint files must re-prove (PASS). The
//     historical tree match currently uses a raw diff without applying
//     baseline.provenOtherTaskCommits, so the completion can never be re-proven.
//     Legitimate flow: claim 0007 -> release -> fully complete 0008 (candidate +
//     bookkeeping commits) -> reclaim 0007 (stale anchor retained, lineage
//     attributed) -> implement -> done. The proven 0008 commits then sit inside
//     the pinned baseline..head range.
// H1: a completion record whose evidenceSet is absent (legacy) or empty must
//     fail closed as legacy/unknown. The current gate loop is vacuous for both
//     shapes, so the completion re-proves with no evidence binding.
// H1 observation/control: a normally completed task (evidence bound, no
// interleaving) must re-prove cleanly; logged to isolate the H3 signal.
// Zero-evidence reachability is not claimed here: the parser requires at least
// one verification check, so the empty/absent-set mechanism is exercised via
// the tampered variants below, and the fail-closed condition ("the live gate
// required evidence") is a step 2-3 design question for the ADR.

import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const execFileAsync = promisify(execFile);

const {
  writeTaskFile,
  evaluateTaskCompletionGate,
  renderTaskCompletionGate,
  verifyTask,
  recordTaskReview,
  readTaskEvidence,
  readTaskBaseline,
  TASK_EVIDENCE_PATH,
} = await import("../../dist/core/tasks/index.js");
const { registerAgent } = await import("../../dist/core/agents/index.js");
const { claimTask, releaseTask, doneTask } = await import("../../dist/core/tasks/workflow.js");

function taskFixture(id, title, overrides = {}) {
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
    allowedFiles: ["src/**"],
    forbiddenFiles: [],
    steps: ["Change one scoped file."],
    acceptanceCriteria: ["Scoped change exists."],
    verificationCommands: ["pass"],
    documentationUpdates: [],
    notes: [],
    ...overrides,
  };
}

async function withTempDirectory(run) {
  const directory = await mkdtemp(join(tmpdir(), "apk-repro-0362-"));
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

async function setupRepository(directory) {
  const git = async (...args) => {
    await execFileAsync("git", args, { cwd: directory });
  };
  await git("init", "--quiet");
  await git("config", "user.email", "repro@example.test");
  await git("config", "user.name", "Repro");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src"), { recursive: true });
  await mkdir(join(directory, "docs", "task-b"), { recursive: true });
  await writeTaskFile(join(directory, ".tasks", "0007-reader-task.md"), taskFixture("0007", "Reader Task"));
  await writeTaskFile(join(directory, ".tasks", "0008-bounded-task.md"), taskFixture("0008", "Bounded Task B", {
    allowedFiles: ["docs/task-b/**"],
  }));
  await git("add", ".");
  await git("commit", "--quiet", "-m", "initial");
  await registerAgent(directory, { id: "agent-a", developer: "alice", platform: "opencode", model: "m1" });
  await registerAgent(directory, { id: "agent-b", developer: "bob", platform: "opencode", model: "m1" });
  return git;
}

// H3: proven other-task commits interleaved inside the stale pinned baseline range.
test("H3: done task re-proves with interleaved proven other-task commits inside the baseline range", async () => {
  await withTempDirectory(async (directory) => {
    const git = await setupRepository(directory);

    // Claim then release 0007 so 0008 can run in the same checkout; the claim
    // anchor stays at the initial commit (stale baseline, attributed lineage).
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    await releaseTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    // Fully complete 0008 between the release and the reclaim.
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await writeFile(join(directory, "docs", "task-b", "change.md"), "task B change\n", "utf8");
    await git("add", "docs/task-b/change.md");
    await git("commit", "--quiet", "-m", "task B candidate");
    const otherCandidateSha = await headSha(directory);
    await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
      owner: "agent-b",
      runCommand: async () => 0,
    });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
    await git("add", ".tasks/0008-bounded-task.md");
    await git("commit", "--quiet", "-m", "task B completion bookkeeping");
    const otherBookkeepingSha = await headSha(directory);

    // Reclaim 0007; the stale claim anchor must be retained and the 0008
    // commits proven as other-task commits (premise of the H3 signal).
    await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
    const baseline = await readTaskBaseline(directory, "0007");
    console.log("H3 baseline:", JSON.stringify({
      baselineId: baseline?.baselineId,
      headSha: baseline?.headSha,
      lineageStatus: baseline?.lineageStatus,
      lineageDiagnostic: baseline?.lineageDiagnostic,
      proven: baseline?.provenOtherTaskCommits?.map(({ sha, taskId, kind, files }) => ({ sha, taskId, kind, files })),
    }, null, 2));
    assert.equal(baseline?.lineageStatus, "attributed", baseline?.lineageDiagnostic);
    assert.ok(baseline?.provenOtherTaskCommits?.some(({ sha }) => sha === otherCandidateSha), "0008 candidate commit must be proven");

    // Finish 0007 on disjoint files.
    await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
    await git("add", "src/impl.ts");
    await git("commit", "--quiet", "-m", "implement 0007");
    const implementSha = await headSha(directory);
    await verifyTask({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
      owner: "agent-a",
      runCommand: async () => 0,
    });
    await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });

    const completion = (await readTaskEvidence(directory, "0007")).find((record) => record.type === "completion");
    console.log("H3 completion subject:", JSON.stringify(completion?.subject, null, 2));
    console.log("H3 completion evidenceSet:", JSON.stringify(completion?.evidenceSet));

    // Control: 0008 completed normally with bound evidence and no interleaving
    // inside its own range; its historical gate must re-prove cleanly.
    const otherCompletion = (await readTaskEvidence(directory, "0008")).find((record) => record.type === "completion");
    console.log("H3 control 0008 completion evidenceSet:", JSON.stringify(otherCompletion?.evidenceSet));
    const otherGate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0008",
    });
    logGate("H3 control 0008 historical gate (must pass)", otherGate);
    assert.equal(otherGate.passed, true, renderTaskCompletionGate(otherGate));

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: directory,
      taskDirectory: ".tasks",
      taskId: "0007",
    });
    logGate("H3 historical gate (desired: passed=true)", gate);
    // Desired post-fix behavior: the historical tree match reapplies the
    // proven other-task exclusions recorded at capture time and re-proves.
    assert.equal(gate.passed, true, renderTaskCompletionGate(gate));
  });
});

// H1: completion record with an absent (legacy) or empty evidenceSet.
for (const variant of ["missing-field", "empty-array"]) {
  test(`H1 (${variant}): done gate fails closed as legacy/unknown for an unbound completion`, async () => {
    await withTempDirectory(async (directory) => {
      const git = await setupRepository(directory);
      await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
      await writeFile(join(directory, "src", "impl.ts"), "export const impl = true;\n", "utf8");
      await git("add", "src/impl.ts");
      await git("commit", "--quiet", "-m", "implement 0007");
      const verification = await verifyTask({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
        owner: "agent-a",
        runCommand: async () => 0,
      });
      await doneTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a" });
      const completionBefore = (await readTaskEvidence(directory, "0007")).find((record) => record.type === "completion");
      console.log(`H1 (${variant}) original evidenceSet:`, JSON.stringify(completionBefore?.evidenceSet));
      assert.ok((completionBefore?.evidenceSet ?? []).length > 0, "the live completion must bind evidence before tampering");

      const journalPath = join(directory, TASK_EVIDENCE_PATH);
      const lines = (await readFile(journalPath, "utf8")).split("\n").filter((line) => line.trim().length > 0);
      let rewritten = 0;
      await writeFile(journalPath, `${lines.map((line) => {
        const record = JSON.parse(line);
        if (record.type === "completion") {
          rewritten += 1;
          if (variant === "missing-field") delete record.evidenceSet;
          else record.evidenceSet = [];
        }
        return JSON.stringify(record);
      }).join("\n")}\n`, "utf8");
      assert.equal(rewritten, 1);

      const gate = await evaluateTaskCompletionGate({
        rootDirectory: directory,
        taskDirectory: ".tasks",
        taskId: "0007",
      });
      logGate(`H1 (${variant}) historical gate (desired: passed=false, legacy/unknown)`, gate);
      // Desired post-fix behavior: an empty/absent evidenceSet on a completion
      // whose done-time gate required evidence is labeled legacy/unknown and
      // fails closed instead of re-proving vacuously.
      assert.equal(gate.passed, false);
      assert.ok(
        gate.blockers.some((blocker) => /legacy|unknown|evidence set/i.test(blocker)),
        `expected a legacy/unknown evidenceSet blocker, got: ${JSON.stringify(gate.blockers)}`,
      );
    });
  });
}