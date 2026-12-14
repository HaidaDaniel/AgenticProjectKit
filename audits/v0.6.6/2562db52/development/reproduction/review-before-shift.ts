import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { listAgents, readRunLog, registerAgent } from "../../../dist/core/agents/index.js";
import { withLifecycleAdmission, withLifecyclePublication } from "../../../dist/core/repository/lifecycle-publication.js";
import {
  listLifecycleSources,
  withLifecycleRecoveryBudget,
  readLifecycleDirectoryFiles,
  readLifecycleTextFiles,
  readMergedLifecycleJsonl,
} from "../../../dist/core/repository/lifecycle-sources.js";
import {
  appendTaskEvidence,
  assessTaskContractPin,
  captureTaskEvidenceSubject,
  evaluateTaskCompletionGate,
  inspectTaskPredecessorDag,
  listGitChangedFiles,
  loadTaskFile,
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
} from "../../../dist/core/tasks/index.js";
import { blockTask, claimTask, doneTask, releaseTask, startTaskEpoch } from "../../../dist/core/tasks/workflow.js";
import { withDiagnosticSnapshot } from "../../../dist/core/tasks/diagnostics.js";
import { readPreservationVerificationRuns, VERIFICATION_RUNS_PATH } from "../../../dist/core/tasks/verification-runs.js";
import {
  PRESERVED_LIFECYCLE_PROTOCOL,
  publishLifecycleSnapshot,
  serializePreservedLifecycle,
} from "../../../dist/core/repository/lifecycle-preservation.js";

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

// ---------------------------------------------------------------------------

async function git(directory: string, ...args: string[]): Promise<string> {
  return (await execFileAsync("git", args, { cwd: directory, maxBuffer: 8 * 1024 * 1024 })).stdout.trim();
}

async function setupLineageRepository(directory: string): Promise<void> {
  await git(directory, "init", "--quiet");
  await git(directory, "config", "user.email", "fixture@example.test");
  await git(directory, "config", "user.name", "Fixture");
  await mkdir(join(directory, ".tasks"), { recursive: true });
  await mkdir(join(directory, "src", "core", "tasks"), { recursive: true });
  await mkdir(join(directory, "secrets"), { recursive: true });
  await mkdir(join(directory, "docs", "task-b"), { recursive: true });
  await writeFile(join(directory, "secrets", "config.txt"), "clean\n", "utf8");
  await writeTaskFile(join(directory, ".tasks", "0007-scoped-task.md"), {
    ...fixtureTask("0007", "Scoped Task"), allowedFiles: [".tasks/0009-legacy.md", "src/core/tasks/**"],
    forbiddenFiles: ["secrets/**"],
    verificationCommands: [],
  });
  await writeTaskFile(join(directory, ".tasks", "0008-bounded-task.md"), {
    ...fixtureTask("0008", "Bounded Task B"),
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
  options: { files?: readonly string[]; beforeClaim?: () => Promise<void> } = {},
): Promise<{ candidateSha: string; bookkeepingSha: string; files: string[] }> {
  const files = [...(options.files ?? ["docs/task-b/change.md"])];
  await options.beforeClaim?.();
  await claimTask({ rootDirectory: directory, taskDirectory: ".tasks", taskId: "0008", owner: "agent-b" });
  for (const file of files) {
    await mkdir(join(directory, file.split("/").slice(0, -1).join("/")), { recursive: true });
    await writeFile(join(directory, file), `task B ${file}\n`, "utf8");
  }
  await git(directory, "add", "--", ...files);
  await git(directory, "commit", "--quiet", "-m", "task B candidate");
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

for (const scenario of ["overlap","moved"] as const) {
  test(`merged epoch: blocked legacy competing claim without a tracked anchor card - ${scenario}`, async () => {
    await withTempDirectory(async (directory) => {
      await setupLineageRepository(directory);
      const path = ".tasks/0009-legacy.md";
      const legacy = {
        ...fixtureTask("0009", "Legacy"),
        allowedFiles: ["docs/task-b/**"],
      };
      await writeTaskFile(join(directory, path), legacy);
      const claim = { rootDirectory: directory, taskDirectory: ".tasks", taskId: "0009", owner: "agent-b" };
      await claimTask(claim);
      await blockTask({ ...claim, reason: "historical block without a journal handoff" });
      // Model a pre-snapshot claim and a Markdown-only block in this disposable repository.
      const [record] = await readBaselineLines(directory);
      assert.equal(record?.phase, "claim");
      const original = omitFields(record!, "taskContractSnapshot");
      if(scenario==="missingdirty")original.dirtyFiles={};
      if(scenario==="symbolic"){await git(directory,"branch","claim-base"); original.headSha="claim-base"}
      if(scenario==="head-shift"){await git(directory,"commit","--allow-empty","--quiet","-m","other"); original.headSha=await git(directory,"rev-parse","HEAD")}
      if(scenario==="no-owner"){original.owner="none"}

      await writeBaselineLines(directory, [scenario === "unpinned" ? omitFields(original, "taskContractHash") : original]);
      if(scenario==="secondclaim")await writeBaselineLines(directory,[{...original,baselineId:"older"},original]);
      if (scenario === "changed") {
        await writeTaskFile(join(directory, path), { ...legacy, state: "blocked", allowedFiles: ["docs/changed/**"] });
      }
      const blocked = await readFile(join(directory,path));
      await rm(join(directory,path));
      await claimAndReleaseReader(directory);
      const branch = await git(directory, "branch", "--show-current");
      await git(directory, "checkout", "-qb", "dependency");
      const {candidateSha} = await completeTaskB(directory);
      await git(directory, "checkout", "-q", branch);
      await writeFile(join(directory,path),blocked);
      await git(directory,"add","--",path);
      await git(directory,"commit","--quiet","-m","publish blocked card");
      await git(directory, "merge", "--quiet", "--no-ff", "dependency", "-m", "merge dependency");
      await reclaimReader(directory);
      const before = await readBaselineLines(directory);
      if(scenario==="moved"){
        before[0].headSha=candidateSha;
        await writeBaselineLines(directory,before);
      }
      const epoch = () => startTaskEpoch({
        rootDirectory: directory, taskDirectory: ".tasks", taskId: "0007", owner: "agent-a",
        reason: "check pinned competing scope",
      });
      if (scenario !== "moved") {
        await assert.rejects(epoch, scenario === "overlap" ? /compatible with active task 0009/ : /Cannot establish the scope of active task 0009/);
        assert.deepEqual(await readBaselineLines(directory), before);
        return;
      }
      const proof = await epoch();
      assert.ok(proof.mergedPredecessorDigest);
      assert.ok(proof.carriedForwardFiles?.some(({ path }) => path === "docs/task-b/change.md"));
      assert.equal((await readTaskBaseline(directory, "0007"))?.baselineId, proof.baselineId);
      const records = await readBaselineLines(directory);
      console.log("EPOCH CREATED FOR SHIFTED CLAIM",proof.mergedPredecessorDigest,original.headSha,candidateSha);
      await writeBaselineLines(directory, records.slice(1));
      assert.match((await readTaskBaseline(directory, "0007"))?.lineageDiagnostic ?? "", /epoch predecessor/i);
    });
  });
}
