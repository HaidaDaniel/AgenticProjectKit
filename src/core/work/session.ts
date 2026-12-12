import { withLifecyclePublication } from "../repository/lifecycle-publication.js";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";

import { resolveContainedAgenticPath } from "../config/paths.js";
import { withLocalMutationLock } from "../tasks/lock.js";
import { listLifecycleSources } from "../repository/lifecycle-sources.js";

import {
  parseWorkerPackage,
  serializeWorkerPackage,
  validateWorkerRunId,
  WORKER_PROTOCOL,
  type WorkerPackage,
  type WorkerRole,
} from "./contract.js";

export const WORK_SESSION_DIRECTORY = ".agentic/sessions/work";

export interface WorkerRunActivation {
  protocol: typeof WORKER_PROTOCOL;
  taskId: string;
  runId: string;
  packageHash: string;
  activatedAt: string;
}

export interface ActiveWorkerSession {
  taskId: string;
  runId: string;
  owner: string;
  role: WorkerRole;
  packageHash: string;
  workerPackage: WorkerPackage;
  activation: WorkerRunActivation;
}

export const DISCOVERED_SESSION_STATES = ["active", "unactivated", "malformed"] as const;
export type DiscoveredSessionState = (typeof DISCOVERED_SESSION_STATES)[number];

/**
 * Bounded read of one issued worker-session directory. It uses the same
 * metadata/activation files as `readActiveWorkerSession` but does not require a
 * full package round-trip, so a malformed or incomplete session is reported
 * instead of thrown. It never returns live process state.
 */
export interface DiscoveredWorkerSession {
  taskId: string;
  runId: string;
  owner?: string;
  role?: string;
  resourceId?: string;
  activated: boolean;
  state: DiscoveredSessionState;
  reason: string;
}

async function readOptionalText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function safeDirectoryNames(entries: readonly { name: string; isDirectory: () => boolean }[]): string[] {
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
}

export async function listWorkerSessions(rootDirectory: string, inventory?: Awaited<ReturnType<typeof listLifecycleSources>>): Promise<DiscoveredWorkerSession[]> {
  const discovery = inventory ?? await listLifecycleSources(rootDirectory);
  const byKey = new Map<string, DiscoveredWorkerSession>();
  for (const source of discovery.sources) {
    for (const session of await listWorkerSessionsFrom(source.root)) {
      const key = `${session.taskId}\0${session.runId}`;
      if (source.current || !byKey.has(key)) byKey.set(key, session);
    }
  }
  return [...byKey.values()].sort((left, right) => (
    left.taskId.localeCompare(right.taskId) || left.runId.localeCompare(right.runId)
  ));
}

/**
 * Enumerate issued worker sessions across every task. Directories are bounded
 * and sorted; malformed or incomplete sessions are surfaced as diagnostics
 * inputs rather than silently treated as free capacity.
 */
async function listWorkerSessionsFrom(rootDirectory: string): Promise<DiscoveredWorkerSession[]> {
  const base = join(rootDirectory, WORK_SESSION_DIRECTORY);
  let taskEntries;
  try {
    taskEntries = await readdir(base, { withFileTypes: true });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }

  const sessions: DiscoveredWorkerSession[] = [];
  for (const taskId of safeDirectoryNames(taskEntries)) {
    // Once discovered, a task directory must be enumerated completely. Even
    // ENOENT here can mean concurrent removal; partial results cannot prove
    // that any declared resource is free. Let diagnostic callers fail closed.
    const runEntries = await readdir(join(base, taskId), { withFileTypes: true });
    for (const runId of safeDirectoryNames(runEntries)) {
      try {
        validateWorkerRunId(runId);
      } catch {
        sessions.push({
          taskId,
          runId,
          activated: false,
          state: "malformed",
          reason: "run id is not a safe compact identifier",
        });
        continue;
      }
      const directory = sessionDirectory(rootDirectory, taskId, runId);
      const metadataValue = await readOptionalText(join(directory, "metadata.json"));
      const activationValue = await readOptionalText(join(directory, "activation.json"));
      let activated = false;
      let activationMalformed = false;
      if (activationValue !== undefined) {
        try {
          const parsedActivation: unknown = JSON.parse(activationValue);
          if (!parsedActivation || typeof parsedActivation !== "object" || Array.isArray(parsedActivation)) {
            throw new Error("activation is not an object");
          }
          const rawActivation = parsedActivation as Record<string, unknown>;
          activated = rawActivation.protocol === WORKER_PROTOCOL
            && rawActivation.taskId === taskId
            && rawActivation.runId === runId;
          if (!activated) activationMalformed = true;
        } catch {
          activationMalformed = true;
        }
      }

      if (metadataValue === undefined) {
        sessions.push({
          taskId,
          runId,
          activated,
          state: "malformed",
          reason: "session metadata is missing",
        });
        continue;
      }

      let raw: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(metadataValue);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("metadata is not an object");
        raw = parsed as Record<string, unknown>;
      } catch (error: unknown) {
        sessions.push({
          taskId,
          runId,
          activated,
          state: "malformed",
          reason: `session metadata is malformed: ${error instanceof Error ? error.message : String(error)}`,
        });
        continue;
      }

      const owner = typeof raw.owner === "string" ? raw.owner : undefined;
      const role = typeof raw.role === "string" ? raw.role : undefined;
      const resourceId = raw.resourceId === undefined
        ? undefined
        : typeof raw.resourceId === "string" ? raw.resourceId : undefined;
      if (
        raw.protocol !== WORKER_PROTOCOL
        || raw.taskId !== taskId
        || raw.runId !== runId
        || owner === undefined
        || role === undefined
        || (raw.resourceId !== undefined && typeof raw.resourceId !== "string")
      ) {
        sessions.push({
          taskId,
          runId,
          ...(owner ? { owner } : {}),
          ...(role ? { role } : {}),
          ...(resourceId ? { resourceId } : {}),
          activated,
          state: "malformed",
          reason: "session metadata identity is malformed",
        });
        continue;
      }

      if (activationMalformed) {
        sessions.push({
          taskId,
          runId,
          owner,
          role,
          ...(resourceId ? { resourceId } : {}),
          activated: false,
          state: "malformed",
          reason: "session activation marker is malformed",
        });
        continue;
      }

      sessions.push({
        taskId,
        runId,
        owner,
        role,
        ...(resourceId ? { resourceId } : {}),
        activated,
        state: activated ? "active" : "unactivated",
        reason: activated ? "activated APK-recorded session" : "issued session has no activation marker",
      });
    }
  }
  return sessions;
}

export const CANONICAL_RUN_BINDING_STATUSES = ["matched", "missing", "malformed", "mismatch", "unavailable"] as const;
export type CanonicalRunBindingStatus = (typeof CANONICAL_RUN_BINDING_STATUSES)[number];

export interface CanonicalRunBinding {
  status: CanonicalRunBindingStatus;
  taskId: string;
  runId: string;
  resourceId?: string;
  role?: string;
  owner?: string;
  activated: boolean;
  reason: string;
}

/**
 * Single shared primitive that proves the canonical task/run/resource identity
 * of an issued worker session. Workspace creation and cleanup both use it so the
 * binding semantics cannot drift, and no second state store is introduced. A
 * missing, malformed, mismatched, or unreadable session is reported explicitly
 * so callers can fail closed instead of trusting a caller-supplied binding.
 */
export async function resolveCanonicalRunBinding(
  rootDirectory: string,
  taskId: string,
  runId: string,
  options: { resourceId?: string; role?: string; owner?: string } = {},
): Promise<CanonicalRunBinding> {
  let sessions: DiscoveredWorkerSession[];
  try {
    sessions = await listWorkerSessions(rootDirectory);
  } catch (error: unknown) {
    return {
      status: "unavailable",
      taskId,
      runId,
      activated: false,
      reason: `canonical worker-session scan failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  const session = sessions.find((entry) => entry.taskId === taskId && entry.runId === runId);
  if (!session) {
    return { status: "missing", taskId, runId, activated: false, reason: "no canonical worker-session record for this task/run" };
  }
  if (session.state === "malformed") {
    return { status: "malformed", taskId, runId, activated: false, reason: "canonical worker-session metadata is malformed" };
  }
  const sessionResourceId = session.resourceId;
  if (options.resourceId !== undefined && sessionResourceId !== options.resourceId) {
    return {
      status: "mismatch",
      taskId,
      runId,
      ...(sessionResourceId ? { resourceId: sessionResourceId } : {}),
      activated: session.activated,
      reason: `canonical session resource ${sessionResourceId ?? "none"} does not match requested resource ${options.resourceId}`,
    };
  }
  if (options.role !== undefined && session.role !== options.role) {
    return {
      status: "mismatch",
      taskId,
      runId,
      ...(sessionResourceId ? { resourceId: sessionResourceId } : {}),
      role: session.role,
      owner: session.owner,
      activated: session.activated,
      reason: `canonical session role ${session.role ?? "none"} does not match requested role ${options.role}`,
    };
  }
  if (options.owner !== undefined && session.owner !== options.owner) {
    return {
      status: "mismatch",
      taskId,
      runId,
      ...(sessionResourceId ? { resourceId: sessionResourceId } : {}),
      role: session.role,
      owner: session.owner,
      activated: session.activated,
      reason: `canonical session owner ${session.owner ?? "none"} does not match requested owner ${options.owner}`,
    };
  }
  return {
    status: "matched",
    taskId,
    runId,
    ...(sessionResourceId ? { resourceId: sessionResourceId } : {}),
    role: session.role,
    owner: session.owner,
    activated: session.activated,
    reason: session.activated
      ? "canonical activated worker session matches task/run/resource"
      : "canonical worker session exists but is not activated",
  };
}

function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function sessionDirectory(rootDirectory: string, taskId: string, runId: string): string {
  return join(rootDirectory, WORK_SESSION_DIRECTORY, taskId, runId);
}

export async function withWorkerReviewLifecycleLock<T>(
  rootDirectory: string,
  taskId: string,
  runId: string,
  run: () => Promise<T>,
): Promise<T> {
  return withLifecyclePublication(rootDirectory, "worker review lifecycle", async () => {
    validateWorkerRunId(runId);
    const lockDirectory = join(rootDirectory, WORK_SESSION_DIRECTORY, ".review-locks");
    await resolveContainedAgenticPath(rootDirectory, relative(rootDirectory, lockDirectory).replace(/\\/g, "/"), "directory");
    await mkdir(lockDirectory, { recursive: true });
    const lockName = `${hashText(`${taskId}\0${runId}`)}.lock`;
    return withLocalMutationLock({
      path: join(lockDirectory, lockName),
      kind: "worker-review-lifecycle",
      command: "worker review lifecycle",
      taskId,
      timeoutMs: 10_000,
    }, run);
  });
}

export async function readActiveWorkerSession(
  rootDirectory: string,
  taskId: string,
  runId: string,
): Promise<ActiveWorkerSession> {
  const local = sessionDirectory(rootDirectory, taskId, runId);
  let localExists = false;
  try {
    localExists = (await lstat(local)).isDirectory();
  } catch {
    localExists = false;
  }
  if (localExists) {
    return readActiveWorkerSessionFrom(rootDirectory, taskId, runId);
  }
  const discovery = await listLifecycleSources(rootDirectory);
  let firstError: unknown;
  for (const source of discovery.sources) {
    if (source.current) continue;
    try {
      return await readActiveWorkerSessionFrom(source.root, taskId, runId);
    } catch (error: unknown) {
      if (firstError === undefined) firstError = error;
    }
  }
  throw firstError instanceof Error
    ? firstError
    : new Error(`Worker run ${runId} session is unavailable for task ${taskId}.`);
}

async function readActiveWorkerSessionFrom(
  rootDirectory: string,
  taskId: string,
  runId: string,
): Promise<ActiveWorkerSession> {
  validateWorkerRunId(runId);
  const directory = sessionDirectory(rootDirectory, taskId, runId);
  let packageValue: string;
  let metadataValue: string;
  try {
    [packageValue, metadataValue] = await Promise.all([
      readFile(join(directory, "package.json"), "utf8"),
      readFile(join(directory, "metadata.json"), "utf8"),
    ]);
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      throw new Error(`Worker run ${runId} session is incomplete for task ${taskId}.`);
    }
    throw error;
  }

  let activationValue: string;
  try {
    activationValue = await readFile(join(directory, "activation.json"), "utf8");
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      throw new Error(`Worker run ${runId} is not activated for task ${taskId}.`);
    }
    throw error;
  }

  let metadata: Record<string, unknown>;
  let activation: Partial<WorkerRunActivation>;
  try {
    const parsedMetadata: unknown = JSON.parse(metadataValue);
    const parsedActivation: unknown = JSON.parse(activationValue);
    if (!parsedMetadata || typeof parsedMetadata !== "object" || Array.isArray(parsedMetadata)) {
      throw new Error("metadata is not an object");
    }
    if (!parsedActivation || typeof parsedActivation !== "object" || Array.isArray(parsedActivation)) {
      throw new Error("activation is not an object");
    }
    metadata = parsedMetadata as Record<string, unknown>;
    activation = parsedActivation as Partial<WorkerRunActivation>;
  } catch (error: unknown) {
    throw new Error(`Worker run ${runId} session metadata is malformed: ${error instanceof Error ? error.message : String(error)}.`);
  }

  const workerPackage = parseWorkerPackage(packageValue);
  const actualPackageHash = hashText(serializeWorkerPackage(workerPackage));
  if (
    metadata.protocol !== WORKER_PROTOCOL
    || metadata.taskId !== taskId
    || metadata.runId !== runId
    || typeof metadata.owner !== "string"
    || metadata.resourceId !== workerPackage.provenance.resourceId
    || workerPackage.task.id !== taskId
    || metadata.role !== workerPackage.role
    || typeof metadata.packageHash !== "string"
    || metadata.packageHash !== actualPackageHash
    || workerPackage.provenance.runId !== runId
    || activation.protocol !== WORKER_PROTOCOL
    || activation.taskId !== taskId
    || activation.runId !== runId
    || typeof activation.packageHash !== "string"
    || activation.packageHash !== actualPackageHash
    || typeof activation.activatedAt !== "string"
  ) {
    throw new Error(`Worker run ${runId} activation or package binding is malformed.`);
  }

  return {
    taskId,
    runId,
    owner: metadata.owner,
    role: workerPackage.role,
    packageHash: actualPackageHash,
    workerPackage,
    activation: activation as WorkerRunActivation,
  };
}
