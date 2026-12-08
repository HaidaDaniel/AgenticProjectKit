import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import {
  appendRunLog,
  durationSinceLastClaim,
  listAgents,
  normalizeReasonText,
  REASON_STORAGE_LIMIT,
  requireAgent,
  type RegisteredAgent,
  type RunEventType,
} from "../agents/index.js";
import { acquireTaskReservationDetailed, currentTaskCheckoutId, forceReleaseTaskReservation, legacyTaskCheckoutId, readTaskReservation, releaseTaskReservation, reservationCheckoutBinding, resolveReservationContext, TaskReservationError } from "../workspaces/reservations.js";
import { withCommonTaskLock, type TaskCoordinationOptions } from "./common-lock.js";
import { appendTaskEvidence } from "./evidence.js";
import {
  captureTaskCompletionCandidate,
  evaluateTaskCompletionGate,
  TaskCompletionGateError,
} from "./gate.js";
import { listTaskHumanDecisions } from "./review.js";
import { readTaskReconciliation } from "./reconciliation.js";
import {
  allTaskFiles,
  findTaskFile,
  ensureTaskBaseline,
  loadTaskFile,
  recordTaskHandoff,
  startTaskVerificationEpoch,
  type TaskClaimBaseline,
  taskContractHash,
  taskContractSnapshot,
  withTaskMutationLock,
  writeTaskFile,
  type ProjectTask,
  type TaskState,
} from "./index.js";
import { resolveContainedRepositoryPath } from "../config/paths.js";
import { requireLifecycleCheckoutRoot } from "../repository/lifecycle-sources.js";

export interface TaskTransitionOptions {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  owner: string;
  reason?: string;
  coordination?: TaskCoordinationOptions;
  /** Caller already holds the shared task coordination lock. */
  coordinationHeld?: boolean;
}

export interface TaskEpochOptions extends TaskTransitionOptions {
  reason: string;
  contractAmendment?: {
    priorSnapshot?: string;
    actor?: string;
    approvalDigest?: string;
  };
}

async function withTaskLock<T>(
  rootDirectory: string,
  taskDirectory: string,
  command: string,
  taskId: string,
  run: () => Promise<T>,
): Promise<T> {
  return withTaskMutationLock(rootDirectory, taskDirectory, command, taskId, run);
}

function requireOwner(task: ProjectTask, owner: string): void {
  if (task.owner !== owner) {
    throw new Error(`Task ${task.id} is owned by ${task.owner}, not ${owner}.`);
  }
}

/**
 * The shared Git-scope reservation is the cross-worktree ownership authority.
 * A transition from an owner that no longer holds the reservation is refused,
 * so a stale owner in a sibling checkout cannot release, review, block, cancel,
 * or complete a task after an operator recovery transferred it.
 */
async function requireReservationOwner(
  rootDirectory: string,
  taskId: string,
  owner: string,
): Promise<void> {
  let reservation;
  try {
    reservation = await readTaskReservation(rootDirectory, taskId);
  } catch (error: unknown) {
    if (error instanceof TaskReservationError) {
      throw new Error(`Task ${taskId} reservation cannot be verified: ${error.message}`);
    }
    throw error;
  }
  if (reservation) {
    const checkoutId = await currentTaskCheckoutId(rootDirectory);
    const legacyCheckoutId = await legacyTaskCheckoutId(rootDirectory);
    if (reservation.owner !== owner || (reservation.checkoutId !== checkoutId && reservation.checkoutId !== legacyCheckoutId)) {
      throw new Error(
        `Task ${taskId} is reserved in the shared Git scope by ${reservation.owner} in ${reservation.checkoutId}; ${owner} in ${checkoutId} cannot transition it. Use apk task recover after operator inspection.`,
      );
    }
    return;
  }
  // Legacy tasks may predate shared reservations. Only fail closed when a
  // recovery audit proves ownership was transferred or released: in that case
  // a missing reservation is not evidence that the stale owner still owns it.
  const context = await resolveReservationContext(rootDirectory);
  if (!context) return;
  let lastRecovery;
  try {
    const { readTaskRecoveries } = await import("./claim-recovery.js");
    lastRecovery = (await readTaskRecoveries(rootDirectory)).records
      .filter((record) => record.taskId === taskId)
      .at(-1);
  } catch {
    return;
  }
  if (!lastRecovery) return;
  if (lastRecovery.toOwner === owner) {
    throw new Error(
      `Task ${taskId} was recovered to ${owner} by ${lastRecovery.id} but no shared reservation exists; inspect the claim before transitioning.`,
    );
  }
  throw new Error(
    `Task ${taskId} ownership was recovered to ${lastRecovery.toOwner ?? "none (released)"} by ${lastRecovery.id}; ${owner} can no longer transition it.`,
  );
}

function requireState(task: ProjectTask, allowed: readonly TaskState[]): void {
  if (!allowed.includes(task.state)) {
    throw new Error(`Task ${task.id} is ${task.state}; expected one of: ${allowed.join(", ")}.`);
  }
}

function appendReason(task: ProjectTask, event: RunEventType, reason: string | undefined): ProjectTask {
  if (!reason) {
    return task;
  }

  return {
    ...task,
    notes: [...task.notes, `${event}: ${normalizeReasonText(reason, REASON_STORAGE_LIMIT)}`],
  };
}

async function requireNoOtherMutableTask(
  rootDirectory: string,
  taskDirectory: string,
  taskId: string,
): Promise<void> {
  const active = (await allTaskFiles(rootDirectory, taskDirectory))
    .filter(({ task }) => task.id !== taskId && (task.state === "doing" || task.state === "review"))
    .map(({ task }) => `${task.id} (${task.state})`);
  if (active.length > 0) {
    throw new Error(
      `Task ${taskId} cannot be claimed while another mutable task is active: ${active.join(", ")}. `
      + "Release the current task first, or use `apk workspaces prepare` for parallel work.",
    );
  }
}

async function releaseTerminalReservation(rootDirectory: string, taskId: string, owner: string): Promise<void> {
  let releaseError: unknown;
  try {
    await releaseTaskReservation(rootDirectory, taskId, owner);
  } catch (error: unknown) {
    releaseError = error;
  }
  let remaining;
  try {
    remaining = await readTaskReservation(rootDirectory, taskId);
  } catch (error: unknown) {
    releaseError = error;
    remaining = undefined;
  }
  if (!releaseError && !remaining) return;
  if (!remaining) {
    throw new Error(
      `Reservation release failed (${releaseError instanceof Error ? releaseError.message : String(releaseError)}); the shared reservation is unreadable. Inspect it before retrying.`,
    );
  }
  const binding = await reservationCheckoutBinding(rootDirectory, remaining).catch(() => undefined);
  if (!binding?.invoking) {
    throw new Error(
      `Reservation release failed: task ${taskId} is reserved in another checkout (${binding?.checkoutPath ?? "unknown"}). The checkout fence is preserved; run the transition from the owning checkout.`,
    );
  }
  try {
    await forceReleaseTaskReservation(rootDirectory, taskId, owner);
  } catch (forceError: unknown) {
    throw new Error(
      `Reservation release failed (${releaseError ? (releaseError instanceof Error ? releaseError.message : String(releaseError)) : "the shared reservation remained after the checkout-fenced release"}); `
      + `owner-fenced force release also failed (${forceError instanceof Error ? forceError.message : String(forceError)}). `
      + "Inspect the shared reservation before retrying.",
    );
  }
  let after;
  try {
    after = await readTaskReservation(rootDirectory, taskId);
  } catch {
    after = undefined;
  }
  if (after) {
    throw new Error(
      `Reservation release failed: task ${taskId} still has a shared reservation after an owner-fenced force release. Inspect it before retrying.`,
    );
  }
}

async function transitionLocked(
  options: TaskTransitionOptions,
  event: RunEventType,
  update: (task: ProjectTask, agent: RegisteredAgent) => Promise<ProjectTask> | ProjectTask,
): Promise<ProjectTask> {
  return withTaskLock(options.rootDirectory, options.taskDirectory, event, options.taskId, async () => {
    const agent = await requireAgent(options.rootDirectory, options.owner);
    const taskPath = await findTaskFile(
      options.rootDirectory,
      options.taskId,
      options.taskDirectory,
    );
    const { task } = await loadTaskFile(taskPath);
    if (event === "claim") {
      await requireNoOtherMutableTask(options.rootDirectory, options.taskDirectory, task.id);
    } else if (task.owner !== "none") {
      await requireReservationOwner(options.rootDirectory, task.id, options.owner);
    } else {
      const reservation = await readTaskReservation(options.rootDirectory, task.id);
      if (reservation) {
        await requireReservationOwner(options.rootDirectory, task.id, options.owner);
      }
    }
    const nextTask = await update(task, agent);
    const taskRelativePath = relative(options.rootDirectory, taskPath).replace(/\\/g, "/");
    const durationSec = event === "done"
      ? await durationSinceLastClaim(options.rootDirectory, task.id, agent.id)
      : undefined;

    await writeTaskFile(taskPath, nextTask, options.rootDirectory);
    if (event === "release" || event === "block") {
      try {
        await recordTaskHandoff(
          options.rootDirectory,
          task.id,
          agent.id,
          taskRelativePath,
          event,
          taskContractHash(task),
        );
      } catch (handoffError: unknown) {
        try {
          await writeTaskFile(taskPath, task, options.rootDirectory);
        } catch (restoreError: unknown) {
          throw new Error(
            `${event} handoff failed (${handoffError instanceof Error ? handoffError.message : String(handoffError)}) and restoring the prior task state also failed `
            + `(${restoreError instanceof Error ? restoreError.message : String(restoreError)}); inspect the task and reservation.`,
          );
        }
        throw handoffError;
      }
    }
    if (event === "claim") {
      try {
        await ensureTaskBaseline(
          options.rootDirectory,
          task.id,
          agent.id,
          taskRelativePath,
          taskContractHash(task),
          taskContractSnapshot(task),
        );
      } catch (error: unknown) {
        // A baseline must never outlive a claim that did not publish.
        try {
          await writeTaskFile(taskPath, task, options.rootDirectory);
        } catch (restoreError: unknown) {
          throw new Error(
            `Claim baseline failed (${error instanceof Error ? error.message : String(error)}) and restoring the todo task also failed `
            + `(${restoreError instanceof Error ? restoreError.message : String(restoreError)}); inspect the task and reservation.`,
          );
        }
        throw error;
      }
    }

    let runLogError: unknown;
    try {
      await appendRunLog(options.rootDirectory, {
        event,
        agent,
        task: task.id,
        state: nextTask.state,
        outcome: "ok",
        reason: options.reason,
        durationSec,
      });
    } catch (error: unknown) {
      runLogError = error;
    }

    let releaseError: unknown;
    if (event === "release" || event === "block" || event === "cancel") {
      const releasingOwner = task.owner !== "none" ? task.owner : options.owner;
      try {
        await releaseTerminalReservation(options.rootDirectory, task.id, releasingOwner);
      } catch (error: unknown) {
        releaseError = error;
      }
    }

    if (runLogError && releaseError) {
      throw new Error(
        `Task ${task.id} state ${nextTask.state} was published, but the run log failed `
        + `(${runLogError instanceof Error ? runLogError.message : String(runLogError)}) and ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`,
      );
    }
    if (releaseError) throw releaseError;
    if (runLogError) throw runLogError;
    return nextTask;
  });
}

async function transition(
  options: TaskTransitionOptions,
  event: RunEventType,
  update: (task: ProjectTask, agent: RegisteredAgent) => Promise<ProjectTask> | ProjectTask,
): Promise<ProjectTask> {
  await requireLifecycleCheckoutRoot(options.rootDirectory, { allowNonGit: true });
  return withCommonTaskLock(
    options.rootDirectory,
    options.taskId,
    event,
    () => transitionLocked(options, event, update),
    options.coordination,
  );
}

export async function claimTask(options: TaskTransitionOptions): Promise<ProjectTask> {
  await requireLifecycleCheckoutRoot(options.rootDirectory, { allowNonGit: true });
  // Lock order: the shared task coordination lock serializes claim against
  // recovery and sibling checkouts, then the shared reservation is acquired,
  // then the checkout-local task mutation lock guards the file write.
  let reserved = false;
  const run = async () => {
    try {
      const acquired = await acquireTaskReservationDetailed(options.rootDirectory, options.taskId, options.owner);
      // Only release a reservation that this attempt created. An idempotent
      // existing reservation belongs to the active claim and must survive a
      // failed duplicate transition.
      reserved = acquired?.created === true;
      return await transitionLocked(options, "claim", (task) => {
        requireState(task, ["todo"]);
        return {
          ...task,
          state: "doing",
          owner: options.owner,
        };
      });
    } catch (error: unknown) {
      if (reserved) {
        // The task state may already have been published before a later failure.
        // Keep the reservation when the task is doing for this owner; releasing
        // it would let a sibling checkout claim the same logical task. When the
        // state cannot be read, fail closed by keeping the reservation.
        let keepReservation = true;
        try {
          const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
          const { task } = await loadTaskFile(taskPath);
          keepReservation = task.state === "doing" && task.owner === options.owner;
        } catch {
          keepReservation = true;
        }
        if (!keepReservation) {
          try {
            await releaseTerminalReservation(options.rootDirectory, options.taskId, options.owner);
          } catch (releaseError: unknown) {
            throw new Error(
              `${error instanceof Error ? error.message : String(error)}; releasing the failed claim reservation also failed `
              + `(${releaseError instanceof Error ? releaseError.message : String(releaseError)}). Inspect the shared reservation.`,
            );
          }
        }
      }
      if (error instanceof TaskReservationError) throw new Error(error.message);
      throw error;
    }
  };
  if (options.coordinationHeld) return run();
  return withCommonTaskLock(options.rootDirectory, options.taskId, "claim", run, options.coordination);
}

export async function startTaskEpoch(options: TaskEpochOptions): Promise<TaskClaimBaseline> {
  await requireLifecycleCheckoutRoot(options.rootDirectory);
  return withCommonTaskLock(options.rootDirectory, options.taskId, "epoch", () => withTaskLock(options.rootDirectory, options.taskDirectory, "epoch", options.taskId, async () => {
    const agent = await requireAgent(options.rootDirectory, options.owner);
    const taskPath = await findTaskFile(
      options.rootDirectory,
      options.taskId,
      options.taskDirectory,
    );
    const { task } = await loadTaskFile(taskPath);
    requireOwner(task, options.owner);
    requireState(task, ["doing", "review"]);
    await requireReservationOwner(options.rootDirectory, task.id, options.owner);
    // The epoch journal itself is the audit record. A separate success append
    // would reintroduce an interrupted state after the baseline becomes visible.
    return startTaskVerificationEpoch({
      rootDirectory: options.rootDirectory,
      task,
      taskPath,
      owner: agent.id,
      reason: options.reason,
      ...(options.contractAmendment ? { contractAmendment: options.contractAmendment } : {}),
    });
  }), options.coordination);
}

export async function releaseTask(options: TaskTransitionOptions): Promise<ProjectTask> {
  const task = await transition(options, "release", (current) => {
    requireState(current, ["doing", "review", "blocked"]);
    if (current.owner !== "none") {
      requireOwner(current, options.owner);
    }

    return {
      ...current,
      state: "todo",
      owner: "none",
    };
  });
  return task;
}

export async function blockTask(options: TaskTransitionOptions): Promise<ProjectTask> {
  return transition(options, "block", (task) => {
    requireState(task, ["todo", "doing", "review"]);
    if (task.owner !== "none") {
      requireOwner(task, options.owner);
    }

    return appendReason({
      ...task,
      state: "blocked",
      owner: "none",
    }, "block", options.reason);
  });
}

export async function reviewTask(options: TaskTransitionOptions): Promise<ProjectTask> {
  return transition(options, "review", (task) => {
    requireState(task, ["doing"]);
    requireOwner(task, options.owner);
    return {
      ...task,
      state: "review",
    };
  });
}

export async function doneTask(options: TaskTransitionOptions): Promise<ProjectTask> {
  await requireLifecycleCheckoutRoot(options.rootDirectory, { allowNonGit: true });
  return withCommonTaskLock(options.rootDirectory, options.taskId, "done", () => withTaskLock(options.rootDirectory, options.taskDirectory, "done", options.taskId, async () => {
    const agent = await requireAgent(options.rootDirectory, options.owner);
    const taskPath = await findTaskFile(
      options.rootDirectory,
      options.taskId,
      options.taskDirectory,
    );
    const { task } = await loadTaskFile(taskPath);
    requireState(task, ["doing", "review"]);
    requireOwner(task, options.owner);
    await requireReservationOwner(options.rootDirectory, task.id, options.owner);

    const gate = await evaluateTaskCompletionGate({
      rootDirectory: options.rootDirectory,
      taskDirectory: options.taskDirectory,
      taskId: task.id,
    });
    if (!gate.passed) {
      throw new TaskCompletionGateError(gate);
    }

    const candidateAfterEvaluation = await captureTaskCompletionCandidate({
      rootDirectory: options.rootDirectory,
      taskDirectory: options.taskDirectory,
      taskId: task.id,
    });
    if (
      candidateAfterEvaluation.subject.candidateId !== gate.subject.candidateId ||
      candidateAfterEvaluation.subject.worktreeId !== gate.subject.worktreeId
    ) {
      throw new TaskCompletionGateError({
        ...gate,
        passed: false,
        blockers: [
          ...gate.blockers,
          "Candidate changed between gate evaluation and completion persistence.",
        ],
      });
    }

    const completionRunId = `completion-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    // 0363: Snapshot the policy inputs a historical re-proof must not
    // re-evaluate against live state. The write is all-or-nothing: if any
    // input cannot be read, completion fails without a snapshot-less record.
    const agentsAtDone = await listAgents(options.rootDirectory);
    const decisionsAtDone = await listTaskHumanDecisions(options.rootDirectory, task.id);
    const reconciliationAtDone = await readTaskReconciliation(options.rootDirectory, task.id);
    await appendTaskEvidence(options.rootDirectory, {
      taskId: task.id,
      runId: completionRunId,
      agent: agent.id,
      type: "completion",
      result: "pass",
      gateEligible: true,
      subject: gate.subject,
      evidenceSet: gate.evidenceIds,
      evidenceRequiredAtDone: gate.evidenceRequiredAtDone,
      completionTimeSnapshot: {
        agentIds: agentsAtDone.map((registered) => registered.id).sort(),
        dependencyIds: [...task.dependsOn],
        decisionIds: decisionsAtDone.map((record) => record.id),
        reconciliationId: reconciliationAtDone.record?.id ?? null,
        reviewUsage: {
          passesUsed: gate.resourceUsageAtEval.passesUsed,
          frontierPasses: gate.resourceUsageAtEval.frontierPasses,
          frontierRuns: gate.resourceUsageAtEval.frontierRuns,
        },
      },
      summary: "Completion gate passed for the evaluated candidate.",
    });

    const durationSec = await durationSinceLastClaim(options.rootDirectory, task.id, agent.id);
    const nextTask = {
      ...task,
      state: "done" as const,
    };
    await writeTaskFile(taskPath, nextTask, options.rootDirectory);
    let runLogError: unknown;
    try {
      await appendRunLog(options.rootDirectory, {
        event: "done",
        agent,
        task: task.id,
        runId: completionRunId,
        state: nextTask.state,
        outcome: "ok",
        reason: options.reason,
        durationSec,
      });
    } catch (error: unknown) {
      runLogError = error;
    }

    let releaseError: unknown;
    try {
      await releaseTerminalReservation(options.rootDirectory, task.id, agent.id);
    } catch (error: unknown) {
      releaseError = error;
    }

    if (runLogError && releaseError) {
      throw new Error(
        `Task ${task.id} state done was published, but the run log failed `
        + `(${runLogError instanceof Error ? runLogError.message : String(runLogError)}) and ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`,
      );
    }
    if (releaseError) throw releaseError;
    if (runLogError) throw runLogError;
    return nextTask;
  }), options.coordination);
}

export async function cancelTask(options: TaskTransitionOptions): Promise<ProjectTask> {
  return transition(options, "cancel", (task) => {
    requireState(task, ["todo", "doing", "review", "blocked"]);
    if (task.owner !== "none") {
      requireOwner(task, options.owner);
    }

    return appendReason({
      ...task,
      state: "canceled",
      owner: "none",
    }, "cancel", options.reason);
  });
}

export async function createStaleTaskLock(
  rootDirectory: string,
  taskDirectory: string,
): Promise<string> {
  await resolveContainedRepositoryPath(rootDirectory, taskDirectory, "directory");
  const lockPath = join(rootDirectory, taskDirectory, ".apk.lock");
  await mkdir(dirname(lockPath), { recursive: true });
  await writeFile(lockPath, "stale\n", {
    encoding: "utf8",
    flag: "wx",
  });
  return lockPath;
}
