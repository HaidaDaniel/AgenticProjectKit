import { createHash, randomBytes } from "node:crypto";
import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";

import type { BranchSelection } from "./branch-plan.js";
import { observedExecFile } from "../perf/index.js";
import { lifecycleGitArgs, lifecycleGitEnvironment, requireLifecycleCheckoutRoot } from "../repository/lifecycle-sources.js";

/** F05: lifecycle identity is bound to the repository path; say so where it surfaces. */
export const RELOCATION_HINT = " If this repository was moved or copied, APK lifecycle identity is path-bound: move it back to its original path to continue its history (see docs/task-system.md, Repository relocation).";

export const TASK_RESERVATION_PROTOCOL = "apk-task-reservation-v1";
export const COMMON_RESERVATIONS_DIR = "apk-reservations";

export class TaskReservationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskReservationError";
  }
}

export interface TaskReservation {
  protocol: typeof TASK_RESERVATION_PROTOCOL;
  taskId: string;
  owner: string;
  checkoutId: string;
  commonId: string;
  branch?: string;
  branchSelection?: BranchSelection;
  workspaceId?: string;
  createdAt: string;
}

export interface ReservationContext {
  commonDir: string;
  commonId: string;
}

function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeCheckoutPath(value: string): string {
  return process.platform === "win32" ? value.toLowerCase() : value;
}

/** Stable identity for an exact checkout path, case-normalized on Windows. */
export async function checkoutIdForPath(path: string): Promise<string> {
  const real = await realpath(path).catch(() => resolve(path));
  return `checkout:${hashText(normalizeCheckoutPath(real))}`;
}

/** Legacy (pre-case-normalization) checkout identity for upgrade compatibility. */
export async function legacyCheckoutIdForPath(path: string): Promise<string> {
  const real = await realpath(path).catch(() => resolve(path));
  return `checkout:${hashText(real)}`;
}

/** Stable identity of the invoking checkout for shared reservation fencing. */
export async function currentTaskCheckoutId(rootDirectory: string): Promise<string> {
  return checkoutIdForPath(resolve(rootDirectory));
}

/** Legacy identity of the invoking checkout, accepted for pre-upgrade records. */
export async function legacyTaskCheckoutId(rootDirectory: string): Promise<string> {
  return legacyCheckoutIdForPath(resolve(rootDirectory));
}

export interface ReservationCheckoutBinding {
  invoking: boolean;
  known: boolean;
  checkoutPath?: string;
}

async function listWorktreePaths(rootDirectory: string): Promise<string[]> {
  const output = (await observedExecFile("git", lifecycleGitArgs(["worktree", "list", "--porcelain", "-z"]), {
    cwd: rootDirectory,
    env: lifecycleGitEnvironment(),
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
  })).stdout;
  const entries: Array<{ path: string; prunable: boolean }> = [];
  for (const token of output.split("\0")) {
    if (token.startsWith("worktree ")) {
      entries.push({ path: token.slice("worktree ".length), prunable: false });
    } else if (token.startsWith("prunable") && entries.length > 0) {
      entries[entries.length - 1].prunable = true;
    }
  }
  const paths: string[] = [];
  for (const entry of entries) {
    if (entry.prunable) continue;
    try {
      await lstat(entry.path);
      paths.push(entry.path);
    } catch {
      // A deleted checkout is no longer a live binding even if Git still lists it.
    }
  }
  return paths;
}

/**
 * Resolve whether a reservation belongs to the invoking checkout. A live
 * reservation in a different, still-registered checkout must not be treated as
 * an orphan by a sibling recovery. If the registered checkout is gone, the
 * binding is unknown and recovery may proceed after its normal revalidation.
 */
export async function reservationCheckoutBinding(
  rootDirectory: string,
  reservation: TaskReservation,
): Promise<ReservationCheckoutBinding> {
  const invoking = await currentTaskCheckoutId(rootDirectory);
  const legacyInvoking = await legacyTaskCheckoutId(rootDirectory);
  if (reservation.checkoutId === invoking || reservation.checkoutId === legacyInvoking) {
    return { invoking: true, known: true };
  }
  let paths: string[];
  try {
    paths = await listWorktreePaths(rootDirectory);
  } catch {
    throw new TaskReservationError(
      "Cannot enumerate linked checkouts to validate the reservation owner; inspect the shared reservation before recovery.",
    );
  }
  for (const path of paths) {
    const currentId = await checkoutIdForPath(path);
    const legacyId = await legacyCheckoutIdForPath(path);
    if (reservation.checkoutId === currentId || reservation.checkoutId === legacyId) {
      return { invoking: false, known: true, checkoutPath: path };
    }
  }
  return { invoking: false, known: false };
}

function safeId(value: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) {
    throw new TaskReservationError(`Unsafe reservation identity: ${value}`);
  }
  return value;
}

async function gitText(rootDirectory: string, args: readonly string[]): Promise<string> {
  return (await observedExecFile("git", lifecycleGitArgs(args), {
    cwd: rootDirectory,
    env: lifecycleGitEnvironment(),
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
  })).stdout.trim();
}

/** Resolve the shared Git common directory; returns undefined outside a Git store. */
export async function resolveReservationContext(rootDirectory: string): Promise<ReservationContext | undefined> {
  if (!(await requireLifecycleCheckoutRoot(rootDirectory, { allowNonGit: true }))) return undefined;
  let raw: string;
  try {
    raw = await gitText(rootDirectory, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  } catch {
    raw = await gitText(rootDirectory, ["rev-parse", "--git-common-dir"]);
  }
  if (!raw) throw new TaskReservationError("Git common directory is unavailable; reservation authority fails closed.");
  const resolved = isAbsolute(raw) ? raw : resolve(rootDirectory, raw);
  const commonDir = await realpath(resolved);
  return { commonDir, commonId: `common:${hashText(commonDir)}` };
}

function reservationPath(context: ReservationContext, taskId: string): string {
  safeId(taskId);
  const directory = join(context.commonDir, COMMON_RESERVATIONS_DIR);
  const path = join(directory, `${taskId}.json`);
  const rel = relative(directory, path);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
    throw new TaskReservationError(`Reservation path escapes the Git common directory: ${taskId}`);
  }
  return path;
}

function isReservation(value: unknown): value is TaskReservation {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<TaskReservation>;
  return record.protocol === TASK_RESERVATION_PROTOCOL
    && typeof record.taskId === "string"
    && typeof record.owner === "string"
    && typeof record.checkoutId === "string"
    && typeof record.commonId === "string"
    && typeof record.createdAt === "string"
    && (record.branch === undefined || typeof record.branch === "string")
    && (record.workspaceId === undefined || typeof record.workspaceId === "string");
}

export async function readTaskReservation(
  rootDirectory: string,
  taskId: string,
  knownContext?: ReservationContext,
): Promise<TaskReservation | undefined> {
  const context = knownContext ?? await resolveReservationContext(rootDirectory);
  if (!context) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(reservationPath(context, taskId), "utf8"));
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
    throw new TaskReservationError(`Task reservation ${taskId} is unreadable.`);
  }
  if (!isReservation(parsed) || parsed.taskId !== taskId || parsed.commonId !== context.commonId) {
    throw new TaskReservationError(`Task reservation ${taskId} is malformed or belongs to another Git common store.${RELOCATION_HINT}`);
  }
  return parsed;
}

/**
 * Reserve a logical task in the shared Git scope before acquiring the
 * checkout-local task lock. When `targetCheckoutId` is supplied the reservation
 * is scoped to that checkout so workspace-first orchestration can claim there.
 * Idempotent for the exact same subject; conflicting subjects are refused.
 */
export interface AcquiredTaskReservation {
  reservation: TaskReservation;
  created: boolean;
}

export async function acquireTaskReservationDetailed(
  rootDirectory: string,
  taskId: string,
  owner: string,
  options: { checkoutId?: string; branch?: string; workspaceId?: string; targetCheckoutId?: string; branchSelection?: BranchSelection } = {},
): Promise<AcquiredTaskReservation | undefined> {
  const context = await resolveReservationContext(rootDirectory);
  if (!context) return undefined;
  const checkoutId = options.targetCheckoutId ?? await currentTaskCheckoutId(rootDirectory);
  const path = reservationPath(context, taskId);
  const directory = join(context.commonDir, COMMON_RESERVATIONS_DIR);
  const reservation: TaskReservation = {
    protocol: TASK_RESERVATION_PROTOCOL,
    taskId,
    owner,
    checkoutId,
    commonId: context.commonId,
    ...(options.branch ? { branch: options.branch } : {}),
    ...(options.branchSelection ? { branchSelection: options.branchSelection } : {}),
    ...(options.workspaceId ? { workspaceId: options.workspaceId } : {}),
    createdAt: new Date().toISOString(),
  };
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(path, `${JSON.stringify(reservation, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    return { reservation, created: true };
  } catch (error: unknown) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "EEXIST")) throw error;
  }
  const existing = await readTaskReservation(rootDirectory, taskId);
  if (!existing) {
    throw new TaskReservationError(`Task reservation ${taskId} exists but cannot be verified.`);
  }
  const legacyCheckoutId = options.targetCheckoutId === undefined
    ? await legacyTaskCheckoutId(rootDirectory)
    : undefined;
  if (
    existing.owner === owner
    && (existing.checkoutId === checkoutId || existing.checkoutId === legacyCheckoutId)
    && (!options.branch || existing.branch === options.branch)
    && (!options.workspaceId || existing.workspaceId === options.workspaceId)
  ) return { reservation: existing, created: false };
  throw new TaskReservationError(
    `Task ${taskId} is already reserved in the shared Git scope by ${existing.owner} in ${existing.checkoutId}.`,
  );
}

export async function acquireTaskReservation(
  rootDirectory: string,
  taskId: string,
  owner: string,
  options: { checkoutId?: string; branch?: string; workspaceId?: string; targetCheckoutId?: string; branchSelection?: BranchSelection } = {},
): Promise<TaskReservation | undefined> {
  return (await acquireTaskReservationDetailed(rootDirectory, taskId, owner, options))?.reservation;
}

export interface RebindTaskReservationTarget {
  checkoutPath: string;
  /** Checkout that currently owns the reservation; defaults to the invoking checkout. */
  sourceCheckoutPath?: string;
  branch?: string | null;
  branchSelection?: BranchSelection | null;
  workspaceId?: string | null;
}

/**
 * Atomically move a reservation to a new checkout while preserving its owner
 * and common-store identity. Callers must hold the shared task coordination
 * lock so no claim or recovery observes an intermediate binding.
 */
export async function rebindTaskReservation(
  rootDirectory: string,
  taskId: string,
  owner: string,
  target: RebindTaskReservationTarget,
): Promise<TaskReservation> {
  const existing = await readTaskReservation(rootDirectory, taskId);
  if (!existing) throw new TaskReservationError(`Task ${taskId} has no shared reservation to rebind.`);
  if (existing.owner !== owner) {
    throw new TaskReservationError(`Task ${taskId} is reserved by ${existing.owner}, not ${owner}.`);
  }
  const context = await resolveReservationContext(rootDirectory);
  if (!context) throw new TaskReservationError(`Task ${taskId} has a reservation but no resolvable Git common store.`);
  if (existing.commonId !== context.commonId) {
    throw new TaskReservationError(`Task ${taskId} reservation belongs to another Git common store.${RELOCATION_HINT}`);
  }
  const sourceCheckoutId = target.sourceCheckoutPath === undefined
    ? await currentTaskCheckoutId(rootDirectory)
    : await checkoutIdForPath(target.sourceCheckoutPath);
  const legacySourceCheckoutId = target.sourceCheckoutPath === undefined
    ? await legacyTaskCheckoutId(rootDirectory)
    : await legacyCheckoutIdForPath(target.sourceCheckoutPath);
  if (existing.checkoutId !== sourceCheckoutId && existing.checkoutId !== legacySourceCheckoutId) {
    throw new TaskReservationError(
      `Task ${taskId} reservation is bound to another checkout; run the handoff from its current checkout.`,
    );
  }
  const checkoutId = await checkoutIdForPath(target.checkoutPath);
  const next: TaskReservation = {
    protocol: TASK_RESERVATION_PROTOCOL,
    taskId: existing.taskId,
    ...(existing.branchSelection ? { branchSelection: existing.branchSelection } : {}),
    owner: existing.owner,
    checkoutId,
    commonId: existing.commonId,
    createdAt: new Date().toISOString(),
  };
  if (target.branchSelection !== undefined) {
    if (target.branchSelection === null) delete next.branchSelection;
    else next.branchSelection = target.branchSelection;
  }
  if (target.branch !== undefined) {
    if (target.branch !== null) next.branch = target.branch;
  } else if (existing.branch !== undefined) {
    next.branch = existing.branch;
  }
  if (target.workspaceId !== undefined) {
    if (target.workspaceId !== null) next.workspaceId = target.workspaceId;
  } else if (existing.workspaceId !== undefined) {
    next.workspaceId = existing.workspaceId;
  }
  if (
    next.checkoutId === existing.checkoutId
    && next.branch === existing.branch
    && next.branchSelection === existing.branchSelection
    && next.workspaceId === existing.workspaceId
  ) return existing;

  const path = reservationPath(context, taskId);
  const temporary = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  try {
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
  return next;
}

export function branchReservationId(branch: string): string {
  return `branch-${hashText(branch)}`;
}

export async function releaseTaskReservation(
  rootDirectory: string,
  taskId: string,
  owner: string,
): Promise<void> {
  const existing = await readTaskReservation(rootDirectory, taskId);
  if (!existing) return;
  const context = await resolveReservationContext(rootDirectory);
  if (!context) return;
  const checkoutId = await currentTaskCheckoutId(rootDirectory);
  const legacyCheckoutId = await legacyTaskCheckoutId(rootDirectory);
  if (existing.owner !== owner || (existing.checkoutId !== checkoutId && existing.checkoutId !== legacyCheckoutId)) {
    throw new TaskReservationError(
      `Task ${taskId} is reserved by ${existing.owner} in ${existing.checkoutId}; ${owner} in ${checkoutId} cannot release it.`,
    );
  }
  await unlink(reservationPath(context, taskId)).catch(() => undefined);
}

/**
 * Operator-authorized removal of a reservation for stale-claim recovery. The
 * caller must present an explicit actor, reason, and cross-worktree recovery
 * lock; this helper only performs the file removal after re-validating the
 * record belongs to the current common store.
 */
export async function forceReleaseTaskReservation(
  rootDirectory: string,
  taskId: string,
  expectedOwner?: string,
  expected?: { branch?: string; workspaceId?: string },
): Promise<TaskReservation | undefined> {
  const existing = await readTaskReservation(rootDirectory, taskId);
  if (!existing) return undefined;
  if (expectedOwner !== undefined && existing.owner !== expectedOwner) {
    throw new TaskReservationError(
      `Task ${taskId} reservation changed from ${expectedOwner} to ${existing.owner}; recovery fails closed.`,
    );
  }
  if (expected && (existing.branch !== expected.branch || existing.workspaceId !== expected.workspaceId)) {
    throw new TaskReservationError(
      `Task ${taskId} reservation branch/workspace changed; refusing to release a concurrently updated reservation.`,
    );
  }
  const context = await resolveReservationContext(rootDirectory);
  if (!context) {
    throw new TaskReservationError(`Task ${taskId} has a reservation record but no resolvable Git common store.`);
  }
  if (existing.commonId !== context.commonId) {
    throw new TaskReservationError(`Task ${taskId} reservation belongs to another Git common store.${RELOCATION_HINT}`);
  }
  await unlink(reservationPath(context, taskId));
  return existing;
}
