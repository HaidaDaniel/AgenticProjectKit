import { join } from "node:path";

import { resolveContainedAgenticPath } from "../config/paths.js";
import { resolveReservationContext } from "../workspaces/reservations.js";
import { withLocalMutationLock, type LocalLockRuntime } from "./lock.js";

export const COMMON_TASK_LOCK_DIRECTORY = "apk-task-locks";
export const COMMON_TASK_LOCK_FALLBACK_DIRECTORY = ".agentic/task-locks";

export interface TaskCoordinationOptions {
  timeoutMs?: number;
  retryMs?: number;
  runtime?: LocalLockRuntime;
  /** Test seam: runs after the shared lock is published and before the critical section. */
  afterAcquire?: () => void | Promise<void>;
}

function safeTaskId(taskId: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(taskId)) {
    throw new Error(`Unsafe task id for the shared coordination lock: ${taskId}`);
  }
  return taskId;
}

/**
 * The shared coordination lock lives beside the task reservation in the Git
 * common store so every linked checkout of one repository serializes ownership
 * mutations for the same logical task. Outside Git it falls back to the
 * contained .agentic runtime directory.
 */
export async function resolveCommonTaskLockPath(
  rootDirectory: string,
  taskId: string,
): Promise<string> {
  const safe = safeTaskId(taskId);
  const context = await resolveReservationContext(rootDirectory);
  if (context) {
    return join(context.commonDir, COMMON_TASK_LOCK_DIRECTORY, `${safe}.lock`);
  }
  await resolveContainedAgenticPath(rootDirectory, COMMON_TASK_LOCK_FALLBACK_DIRECTORY, "directory");
  return join(rootDirectory, COMMON_TASK_LOCK_FALLBACK_DIRECTORY, `${safe}.lock`);
}

/**
 * Serialize ownership mutations (claim, transition, recovery, adoption) for one
 * logical task across linked checkouts. The shared lock is always acquired
 * first. Claim then takes the reservation before the checkout-local mutation
 * lock; recovery holds the local lock while rebinding; adoption mutates the
 * reservation under this shared lock.
 */
export async function withCommonTaskLock<T>(
  rootDirectory: string,
  taskId: string,
  command: string,
  run: () => Promise<T>,
  options: TaskCoordinationOptions = {},
): Promise<T> {
  const path = await resolveCommonTaskLockPath(rootDirectory, taskId);
  return withLocalMutationLock({
    path,
    kind: "task-coordination",
    command,
    taskId,
    timeoutMs: options.timeoutMs ?? 5_000,
    retryMs: options.retryMs ?? 10,
    ...(options.runtime ? { runtime: options.runtime } : {}),
  }, async () => {
    await options.afterAcquire?.();
    return run();
  });
}
