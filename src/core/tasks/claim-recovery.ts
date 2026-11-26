import { createHash } from "node:crypto";
import { appendFile, lstat, mkdir, unlink, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import { dirname, join, relative } from "node:path";

import {
  appendRunLog,
  findAgent,
  listAgents,
  readRunLog,
  type RegisteredAgent,
} from "../agents/index.js";
import { resolveReservationContext } from "../workspaces/reservations.js";
import {
  acquireTaskReservation,
  forceReleaseTaskReservation,
  readTaskReservation,
  type TaskReservation,
} from "../workspaces/reservations.js";
import { listWorkerSessions } from "../work/session.js";
import { readMergedLifecycleJsonl } from "../repository/lifecycle-sources.js";
import { resolveContainedAgenticPath } from "../config/paths.js";
import { readTaskEvidenceWithSources } from "./evidence.js";
import {
  ensureTaskBaseline,
  findTaskFile,
  loadTaskFile,
  readTaskBaseline,
  readTaskBaselineDiagnostics,
  readTaskBaselineHistory,
  readTaskBaselineLocations,
  recordTaskHandoff,
  taskContractHash,
  taskContractSnapshot,
  withTaskMutationLock,
  writeTaskFile,
  type ProjectTask,
  type TaskClaimBaseline,
} from "./index.js";

export const TASK_RECOVERIES_PATH = ".agentic/task-recoveries.jsonl";
export const TASK_RECOVERY_PROTOCOL = "apk-task-recovery-v1";
export const TASK_RECOVERY_LOCK_DIRECTORY = "apk-recovery-locks";

export class TaskClaimRecoveryError extends Error {
  readonly issues: string[];

  constructor(issues: readonly string[]) {
    super(`Task claim recovery failed:\n- ${issues.join("\n- ")}`);
    this.name = "TaskClaimRecoveryError";
    this.issues = [...issues];
  }
}

export type TaskRecoveryStatus = "intent" | "committed" | "abandoned";

export interface TaskRecoveryRecord {
  protocol: typeof TASK_RECOVERY_PROTOCOL;
  id: string;
  transactionId: string;
  status: TaskRecoveryStatus;
  taskId: string;
  actor: string;
  reason: string;
  fromOwner: string;
  toOwner: string | null;
  previousState: ProjectTask["state"];
  nextState: ProjectTask["state"];
  previousReservation?: Pick<TaskReservation, "owner" | "checkoutId" | "branch" | "workspaceId">;
  releasedBaselineId?: string;
  claimedBaselineId?: string;
  time: string;
}

export interface TaskClaimInspection {
  taskId: string;
  title: string;
  state: ProjectTask["state"];
  owner: string;
  baseline?: {
    baselineId: string;
    phase: string;
    owner: string;
    time: string;
    headSha?: string;
    epochId?: string;
  };
  epochId?: string;
  lastActivity?: string;
  agentRegistered: boolean;
  reservation?: TaskReservation;
  reservationOwnerMatches: boolean;
  workerSessions: number;
  linkedClaims: number;
  recoveryLockPresent: boolean;
  recoverable: boolean;
  blockers: string[];
  diagnostics: string[];
  lastRecovery?: TaskRecoveryRecord;
  pendingRecoveries?: TaskRecoveryRecord[];
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/");
}

function isRecoveryRecord(value: unknown, lineNumber: number): TaskRecoveryRecord {
  const issues: string[] = [];
  const record = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
  if (!record) throw new TaskClaimRecoveryError([`Recovery line ${lineNumber} must be a JSON object.`]);
  if (record.protocol !== TASK_RECOVERY_PROTOCOL) issues.push(`Recovery line ${lineNumber}.protocol is unsupported.`);
  const stringField = (key: string): string => {
    if (typeof record[key] !== "string" || (record[key] as string).length === 0) {
      issues.push(`Recovery line ${lineNumber}.${key} must be a non-empty string.`);
      return "";
    }
    return record[key] as string;
  };
  const id = stringField("id");
  const transactionId = typeof record.transactionId === "string" && record.transactionId.length > 0
    ? record.transactionId
    : id;
  const status = record.status === undefined ? "committed" : record.status;
  if (status !== "intent" && status !== "committed" && status !== "abandoned") {
    issues.push(`Recovery line ${lineNumber}.status must be intent, committed, or abandoned.`);
  }
  const taskId = stringField("taskId");
  const actor = stringField("actor");
  const reason = stringField("reason");
  const fromOwner = stringField("fromOwner");
  const previousState = stringField("previousState");
  const nextState = stringField("nextState");
  const time = stringField("time");
  if (Number.isNaN(Date.parse(time))) issues.push(`Recovery line ${lineNumber}.time must be an ISO timestamp.`);
  const toOwner = record.toOwner === null || typeof record.toOwner === "string" ? record.toOwner : undefined;
  if (toOwner === undefined) issues.push(`Recovery line ${lineNumber}.toOwner must be a string or null.`);
  const releasedBaselineId = typeof record.releasedBaselineId === "string" ? record.releasedBaselineId : undefined;
  const claimedBaselineId = typeof record.claimedBaselineId === "string" ? record.claimedBaselineId : undefined;
  let previousReservation: TaskRecoveryRecord["previousReservation"];
  if (record.previousReservation !== undefined) {
    const raw = record.previousReservation;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      issues.push(`Recovery line ${lineNumber}.previousReservation must be an object.`);
    } else {
      const candidate = raw as Record<string, unknown>;
      if (typeof candidate.owner !== "string" || typeof candidate.checkoutId !== "string") {
        issues.push(`Recovery line ${lineNumber}.previousReservation must carry owner and checkoutId.`);
      } else {
        previousReservation = {
          owner: candidate.owner,
          checkoutId: candidate.checkoutId,
          ...(typeof candidate.branch === "string" ? { branch: candidate.branch } : {}),
          ...(typeof candidate.workspaceId === "string" ? { workspaceId: candidate.workspaceId } : {}),
        };
      }
    }
  }
  if (issues.length > 0) throw new TaskClaimRecoveryError(issues);
  return {
    protocol: TASK_RECOVERY_PROTOCOL,
    id,
    transactionId,
    status: status as TaskRecoveryStatus,
    taskId,
    actor,
    reason,
    fromOwner,
    toOwner: toOwner as string | null,
    previousState: previousState as ProjectTask["state"],
    nextState: nextState as ProjectTask["state"],
    ...(previousReservation ? { previousReservation } : {}),
    ...(releasedBaselineId ? { releasedBaselineId } : {}),
    ...(claimedBaselineId ? { claimedBaselineId } : {}),
    time,
  };
}

function recoveryTransactionId(options: {
  taskId: string;
  actor: string;
  reason: string;
  fromOwner: string;
  toOwner: string | null;
}): string {
  return `recovery-tx:${createHash("sha256").update(JSON.stringify({
    taskId: options.taskId,
    actor: options.actor.trim(),
    reason: options.reason.trim(),
    fromOwner: options.fromOwner,
    toOwner: options.toOwner,
  })).digest("hex").slice(0, 40)}`;
}

function recoveryRecordId(transactionId: string, status: TaskRecoveryStatus): string {
  return `${transactionId}:${status}`;
}

async function appendRecoveryRecord(rootDirectory: string, record: TaskRecoveryRecord): Promise<void> {
  const auditPath = join(rootDirectory, TASK_RECOVERIES_PATH);
  await resolveContainedAgenticPath(rootDirectory, TASK_RECOVERIES_PATH, "file");
  await mkdir(dirname(auditPath), { recursive: true });
  await appendFile(auditPath, `${JSON.stringify(record)}\n`, "utf8");
}

export async function readTaskRecoveries(
  rootDirectory: string,
): Promise<{ records: TaskRecoveryRecord[]; diagnostics: string[] }> {
  const merged = await readMergedLifecycleJsonl({
    rootDirectory,
    relativePath: TASK_RECOVERIES_PATH,
    parse: (value, lineNumber) => isRecoveryRecord(value, lineNumber),
    key: (record) => record.id,
    order: (record) => [record.taskId, record.time],
    onConflict: "error",
    preserveSingleFileOrder: true,
  });
  return { records: merged.records, diagnostics: merged.diagnostics };
}

function recoveryLockPath(commonDir: string | undefined, rootDirectory: string, taskId: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(taskId)) {
    throw new TaskClaimRecoveryError([`Unsafe task id for recovery lock: ${taskId}`]);
  }
  return commonDir
    ? join(commonDir, TASK_RECOVERY_LOCK_DIRECTORY, `${taskId}.lock`)
    : join(rootDirectory, ".agentic", "recovery-locks", `${taskId}.lock`);
}

async function inspectRecoveryLock(rootDirectory: string, taskId: string): Promise<{ path: string; present: boolean }> {
  const context = await resolveReservationContext(rootDirectory);
  if (!context?.commonDir) {
    await resolveContainedAgenticPath(rootDirectory, ".agentic/recovery-locks", "directory");
  }
  const path = recoveryLockPath(context?.commonDir, rootDirectory, taskId);
  try {
    await lstat(path);
    return { path, present: true };
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return { path, present: false };
    }
    throw error;
  }
}

async function acquireRecoveryLock(rootDirectory: string, taskId: string, actor: string): Promise<{ release: () => Promise<void>; path: string }> {
  const context = await resolveReservationContext(rootDirectory);
  if (!context?.commonDir) {
    await resolveContainedAgenticPath(rootDirectory, ".agentic/recovery-locks", "directory");
  }
  const path = recoveryLockPath(context?.commonDir, rootDirectory, taskId);
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(path, `${JSON.stringify({
      protocol: TASK_RECOVERY_PROTOCOL,
      taskId,
      actor,
      pid: process.pid,
      hostname: hostname(),
      created: new Date().toISOString(),
    }, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
      throw new TaskClaimRecoveryError([
        `A recovery lock already exists for task ${taskId} at ${path}. Another recovery may be in progress; inspect it and remove it only after confirming no recovery is running.`,
      ]);
    }
    throw error;
  }
  return { release: async () => { await unlink(path).catch(() => undefined); }, path };
}

function latestBaseline(records: readonly TaskClaimBaseline[]): TaskClaimBaseline | undefined {
  return records.at(-1);
}

export async function inspectTaskClaim(options: {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
}): Promise<TaskClaimInspection> {
  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  const baseline = await readTaskBaseline(options.rootDirectory, task.id);
  const history = await readTaskBaselineHistory(options.rootDirectory, task.id);
  const latest = latestBaseline(history);
  const diagnostics: string[] = [];
  let evidence: Awaited<ReturnType<typeof readTaskEvidenceWithSources>>["records"] = [];
  let criticalUnreadable: string | undefined;
  try {
    const evidenceRead = await readTaskEvidenceWithSources(options.rootDirectory, task.id);
    evidence = evidenceRead.records;
    diagnostics.push(...evidenceRead.diagnostics);
  } catch (error: unknown) {
    criticalUnreadable = `Lifecycle evidence is unreadable (${error instanceof Error ? error.message : String(error)}).`;
    diagnostics.push(criticalUnreadable);
  }
  let runEvents: Awaited<ReturnType<typeof readRunLog>> = [];
  try {
    runEvents = await readRunLog(options.rootDirectory);
  } catch (error: unknown) {
    diagnostics.push(`Run history is unreadable (${error instanceof Error ? error.message : String(error)}).`);
  }
  let agents: RegisteredAgent[] = [];
  try {
    agents = await listAgents(options.rootDirectory);
  } catch (error: unknown) {
    diagnostics.push(`Agent registry is unreadable (${error instanceof Error ? error.message : String(error)}).`);
  }
  const agentRegistered = task.owner === "none" ? false : agents.some((agent) => agent.id === task.owner);
  let reservation: TaskReservation | undefined;
  try {
    reservation = await readTaskReservation(options.rootDirectory, task.id);
  } catch (error: unknown) {
    diagnostics.push(`Shared-scope reservation is unreadable: ${error instanceof Error ? error.message : String(error)}`);
  }
  let workerSessions = 0;
  try {
    workerSessions = (await listWorkerSessions(options.rootDirectory)).filter((session) => session.taskId === task.id).length;
  } catch (error: unknown) {
    diagnostics.push(`Worker-session history is unreadable (${error instanceof Error ? error.message : String(error)}).`);
  }
  const locations = await readTaskBaselineLocations(options.rootDirectory, task.id);
  diagnostics.push(...await readTaskBaselineDiagnostics(options.rootDirectory));
  const lock = await inspectRecoveryLock(options.rootDirectory, task.id);
  const recoveries = await readTaskRecoveries(options.rootDirectory).catch((error: unknown) => {
    diagnostics.push(`Recovery audit history is unreadable (${error instanceof Error ? error.message : String(error)}).`);
    return { records: [] as TaskRecoveryRecord[], diagnostics: [] as string[] };
  });
  diagnostics.push(...recoveries.diagnostics);
  const taskRecoveries = recoveries.records.filter((record) => record.taskId === task.id);
  const settledTransactions = new Set(
    taskRecoveries
      .filter((record) => record.status === "committed" || record.status === "abandoned")
      .map((record) => record.transactionId),
  );
  const pendingRecoveries = taskRecoveries.filter((record) => (
    record.status === "intent" && !settledTransactions.has(record.transactionId)
  ));
  const lastRecovery = [...taskRecoveries].reverse().find((record) => record.status === "committed");
  for (const pending of pendingRecoveries) {
    diagnostics.push(
      `Interrupted recovery intent ${pending.transactionId} by ${pending.actor} (${pending.previousState} -> ${pending.nextState}) has no completion record; re-apply the same actor/reason/from-owner/to-owner to complete it, or inspect the task and baselines.`,
    );
  }

  const activityTimes = [
    ...(latest ? [latest.time] : []),
    ...evidence.map((record) => record.time),
    ...runEvents.filter((event) => event.task === task.id).map((event) => event.time),
    ...(reservation ? [reservation.createdAt] : []),
  ].filter((time) => !Number.isNaN(Date.parse(time))).sort();
  const lastActivity = activityTimes.at(-1);

  const blockers: string[] = [];
  if (criticalUnreadable) {
    blockers.push(`${criticalUnreadable} Recovery fails closed until the journal is repaired.`);
  }
  const unsafeMetadata = diagnostics.find((diagnostic) => (
    /conflict|truncat|stopped at|exceed(?:s|ed) the|is unreadable|malformed|invalid json|was refused|is not a regular file|is not a directory|symbolic link/i.test(diagnostic)
    && !/Skipped an unavailable/i.test(diagnostic)
  ));
  if (unsafeMetadata && !criticalUnreadable) {
    blockers.push(`Lifecycle metadata is incomplete or ambiguous (${unsafeMetadata}); recovery fails closed.`);
  }
  const hasClaim = task.state === "doing" || task.state === "review";
  const orphanReservation = task.state === "todo" && task.owner === "none" && reservation !== undefined;
  if (task.state !== "doing" && task.state !== "review" && task.state !== "blocked" && !orphanReservation) {
    blockers.push(`Task ${task.id} is ${task.state}; stale-claim recovery only applies to doing, review, or blocked tasks, or an orphan reservation on a todo task.`);
  }
  if (hasClaim && task.owner === "none") {
    blockers.push(`Task ${task.id} is ${task.state} without an owner; use the normal transition or operator decision path instead.`);
  }
  if (!hasClaim && !reservation && !orphanReservation) {
    blockers.push(`Task ${task.id} is ${task.state} and has no shared-scope reservation; there is no claim to recover.`);
  }
  if (orphanReservation && reservation) {
    diagnostics.push(
      `Task ${task.id} is todo with no owner but still holds a reservation from ${reservation.owner}; an explicit recovery can clear the orphan reservation without inventing a claim.`,
    );
  }
  const reservationOwnerMatches = !reservation || reservation.owner === task.owner;
  if (reservation && !reservationOwnerMatches) {
    diagnostics.push(
      `Reservation owner ${reservation.owner} in ${reservation.checkoutId} differs from task owner ${task.owner}; recovery would reconcile both authorities.`,
    );
  }
  if (!agentRegistered && task.owner !== "none") {
    diagnostics.push(`Task owner ${task.owner} is not present in the local agent registry; this is one signal, not proof that the owner is gone.`);
  }
  if (lock.present) {
    diagnostics.push(`A shared recovery lock is present at ${lock.path}; another recovery may be interrupted or running.`);
  }

  return {
    taskId: task.id,
    title: task.title,
    state: task.state,
    owner: task.owner,
    ...(baseline ? {
      baseline: {
        baselineId: baseline.baselineId,
        phase: baseline.phase ?? "claim",
        owner: baseline.owner,
        time: baseline.time,
        ...(baseline.headSha ? { headSha: baseline.headSha } : {}),
        ...(baseline.epochId ? { epochId: baseline.epochId } : {}),
      },
    } : {}),
    ...(baseline?.epochId ? { epochId: baseline.epochId } : {}),
    ...(lastActivity ? { lastActivity } : {}),
    agentRegistered,
    ...(reservation ? { reservation } : {}),
    reservationOwnerMatches,
    workerSessions,
    linkedClaims: locations.linked,
    recoveryLockPresent: lock.present,
    recoverable: blockers.length === 0,
    blockers,
    diagnostics,
    ...(lastRecovery ? { lastRecovery } : {}),
    ...(pendingRecoveries.length > 0 ? { pendingRecoveries } : {}),
  };
}

export interface RecoverTaskClaimOptions {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  actor: string;
  reason: string;
  fromOwner?: string;
  toOwner?: string;
}

export interface TaskClaimRecoveryResult {
  applied: boolean;
  alreadyApplied: boolean;
  inspection: TaskClaimInspection;
  record?: TaskRecoveryRecord;
  diagnostics: string[];
}

async function findRegisteredAgent(rootDirectory: string, owner: string | undefined): Promise<RegisteredAgent | undefined> {
  if (!owner || owner === "none") return undefined;
  return findAgent(rootDirectory, owner).catch(() => undefined);
}

export async function recoverTaskClaim(options: RecoverTaskClaimOptions): Promise<TaskClaimRecoveryResult> {
  if (options.actor.trim().length === 0) throw new TaskClaimRecoveryError(["An explicit operator --actor is required."]);
  if (options.reason.trim().length === 0) throw new TaskClaimRecoveryError(["An explicit --reason is required so the recovery stays auditable."]);
  const inspection = await inspectTaskClaim(options);

  const fromOwner = options.fromOwner ?? inspection.owner;
  const expectedOwner = options.toOwner ?? "none";
  const expectedNextState = options.toOwner !== undefined ? "doing" : "todo";
  const baseTransactionId = recoveryTransactionId({
    taskId: options.taskId,
    actor: options.actor,
    reason: options.reason,
    fromOwner,
    toOwner: options.toOwner ?? null,
  });
  const matchesBase = (candidate: TaskRecoveryRecord): boolean => (
    candidate.transactionId === baseTransactionId || candidate.transactionId.startsWith(`${baseTransactionId}#`)
  );
  const priorRecords = (await readTaskRecoveries(options.rootDirectory)
    .catch(() => ({ records: [] as TaskRecoveryRecord[], diagnostics: [] as string[] })))
    .records.filter((record) => record.taskId === options.taskId);
  const committedTransactions = new Set(
    priorRecords
      .filter((record) => record.status === "committed" || record.status === "abandoned")
      .map((record) => record.transactionId),
  );
  const pendingForBase = priorRecords.find((record) => (
    record.status === "intent"
    && matchesBase(record)
    && !committedTransactions.has(record.transactionId)
  ));
  const latestCommittedForBase = [...priorRecords]
    .reverse()
    .find((record) => record.status === "committed" && matchesBase(record));
  const otherPending = priorRecords.find((record) => (
    record.status === "intent"
    && !committedTransactions.has(record.transactionId)
    && !matchesBase(record)
  ));
  let transactionId: string;
  if (pendingForBase) {
    transactionId = pendingForBase.transactionId;
  } else if (
    latestCommittedForBase
    && inspection.state === latestCommittedForBase.nextState
    && inspection.owner === (latestCommittedForBase.toOwner ?? "none")
  ) {
    return {
      applied: false,
      alreadyApplied: true,
      inspection,
      record: latestCommittedForBase,
      diagnostics: inspection.diagnostics,
    };
  } else {
    // A new recovery of the same logical operation gets a distinct transaction
    // so a later legitimate repeat does not collide with an earlier committed
    // record. An interrupted transaction is resumed by its existing id.
    transactionId = `${baseTransactionId}#${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }
  if (otherPending) {
    throw new TaskClaimRecoveryError([
      `Task ${options.taskId} has an interrupted recovery intent ${otherPending.transactionId} by ${otherPending.actor}; inspect or complete it with the same actor/reason/from-owner/to-owner before starting a different recovery.`,
    ]);
  }
  if (!inspection.recoverable && !pendingForBase) {
    throw new TaskClaimRecoveryError(inspection.blockers);
  }
  if (!pendingForBase && inspection.owner !== "none" && fromOwner !== inspection.owner && options.fromOwner !== undefined) {
    throw new TaskClaimRecoveryError([
      `Task ${options.taskId} is owned by ${inspection.owner}, not ${fromOwner}; refresh the inspection and retry.`,
    ]);
  }
  if (options.toOwner !== undefined && options.toOwner === "none") {
    throw new TaskClaimRecoveryError(["--to-owner must name a registered agent id, or be omitted to release the claim."]);
  }
  if (options.toOwner !== undefined) {
    const agent = await findRegisteredAgent(options.rootDirectory, options.toOwner);
    if (!agent) {
      throw new TaskClaimRecoveryError([`--to-owner ${options.toOwner} is not a registered agent.`]);
    }
  }

  const registration = await acquireRecoveryLock(options.rootDirectory, options.taskId, options.actor);
  try {
    const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
    const directory = dirname(taskPath);
    const taskDirectory = relative(options.rootDirectory, directory).replace(/\\/g, "/");
    return await withTaskMutationLock(
      options.rootDirectory,
      taskDirectory === "." ? options.taskDirectory : taskDirectory,
      "recovery",
      options.taskId,
      async () => {
        const attemptTime = new Date().toISOString();
        const { task } = await loadTaskFile(taskPath);
        const current = await inspectTaskClaim(options);
        const records = (await readTaskRecoveries(options.rootDirectory)).records
          .filter((record) => record.taskId === task.id);
        const committedTx = new Set(
          records
            .filter((record) => record.status === "committed" || record.status === "abandoned")
            .map((record) => record.transactionId),
        );
        const committedNow = records.find((record) => (
          record.transactionId === transactionId && record.status === "committed"
        ));
        if (
          committedNow
          && task.state === expectedNextState
          && task.owner === expectedOwner
        ) {
          return { applied: false, alreadyApplied: true, inspection: current, record: committedNow, diagnostics: current.diagnostics };
        }
        const foreignPending = records.find((record) => (
          record.status === "intent"
          && !committedTx.has(record.transactionId)
          && record.transactionId !== transactionId
        ));
        if (foreignPending) {
          throw new TaskClaimRecoveryError([
            `Task ${task.id} has an interrupted recovery intent ${foreignPending.transactionId} by ${foreignPending.actor}; refuse to start a different recovery.`,
          ]);
        }
        const pending = records.find((record) => (
          record.transactionId === transactionId && record.status === "intent"
        ));
        if (!current.recoverable && !pending) throw new TaskClaimRecoveryError(current.blockers);
        const history = await readTaskBaselineHistory(options.rootDirectory, task.id);
        const happenedAfter = (time: string): boolean => Date.parse(time) >= Date.parse(pending?.time ?? attemptTime);
        if (pending) {
          const intendedOwner = pending.toOwner ?? "none";
          if (task.state === pending.nextState && task.owner === intendedOwner) {
            const lastRelease = [...history].reverse().find((record) => record.phase === "release" && happenedAfter(record.time));
            const lastClaim = pending.toOwner
              ? [...history].reverse().find((record) => ((record.phase ?? "claim") === "claim" || record.phase === "epoch") && record.owner === pending.toOwner && happenedAfter(record.time))
              : undefined;
            const completed: TaskRecoveryRecord = {
              ...pending,
              id: recoveryRecordId(transactionId, "committed"),
              status: "committed",
              ...(lastRelease ? { releasedBaselineId: lastRelease.baselineId } : {}),
              ...(lastClaim ? { claimedBaselineId: lastClaim.baselineId } : {}),
              time: new Date().toISOString(),
            };
            await appendRecoveryRecord(options.rootDirectory, completed);
            return { applied: false, alreadyApplied: true, inspection: await inspectTaskClaim(options), record: completed, diagnostics: current.diagnostics };
          }
          const targetReleasedAfterIntent = pending.toOwner !== null && history.some((record) => (
            record.phase === "release"
            && record.owner === pending.toOwner
            && happenedAfter(record.time)
          ));
          const sourceReclaimedAfterIntent = history.some((record) => (
            ((record.phase ?? "claim") === "claim" || record.phase === "epoch")
            && record.owner === pending.fromOwner
            && happenedAfter(record.time)
          ));
          const anyClaimAfterIntent = history.some((record) => (
            ((record.phase ?? "claim") === "claim" || record.phase === "epoch")
            && happenedAfter(record.time)
          ));
          const diverged = task.state !== pending.previousState || task.owner !== pending.fromOwner;
          if (targetReleasedAfterIntent || sourceReclaimedAfterIntent || (diverged && anyClaimAfterIntent)) {
            const abandoned: TaskRecoveryRecord = {
              ...pending,
              id: recoveryRecordId(transactionId, "abandoned"),
              status: "abandoned",
              reason: `${pending.reason} [abandoned: task moved through the intended next state and was released/reclaimed afterwards]`,
              time: new Date().toISOString(),
            };
            await appendRecoveryRecord(options.rootDirectory, abandoned);
            throw new TaskClaimRecoveryError([
              `Interrupted recovery intent ${transactionId} is stale: the task moved through ${pending.nextState}/${pending.toOwner ?? "none"} and was released/reclaimed afterwards. The intent was marked abandoned; re-run with a new explicit reason to start a fresh recovery.`,
            ]);
          }
          if (diverged) {
            throw new TaskClaimRecoveryError([
              `Interrupted recovery intent ${transactionId} exists but task ${task.id} is ${task.state}/${task.owner}; the intent started from ${pending.previousState}/${pending.fromOwner} and targets ${pending.nextState}/${intendedOwner}. Inspect the task, baselines, and reservation before retrying.`,
            ]);
          }
          // The mutation never completed: resume it idempotently below.
        }

        if (!pending && options.fromOwner !== undefined && task.owner !== options.fromOwner) {
          throw new TaskClaimRecoveryError([
            `Task ${task.id} ownership changed from the expected ${options.fromOwner} to ${task.owner}; recovery fails closed.`,
          ]);
        }
        const orphanReservation = task.state === "todo" && task.owner === "none" && current.reservation !== undefined;
        if (task.state !== "doing" && task.state !== "review" && task.state !== "blocked" && !orphanReservation) {
          throw new TaskClaimRecoveryError([`Task ${task.id} is ${task.state}; recovery only applies to doing, review, or blocked tasks, or an orphan reservation on a todo task.`]);
        }

        const nextTask: ProjectTask = pending
          ? { ...task, state: pending.nextState, owner: pending.toOwner ?? "none" }
          : options.toOwner !== undefined
            ? { ...task, state: "doing", owner: options.toOwner }
            : { ...task, state: "todo", owner: "none" };
        const recordOwner = task.owner !== "none"
          ? task.owner
          : (current.reservation?.owner ?? options.actor);

        const intent: TaskRecoveryRecord = pending ?? {
          protocol: TASK_RECOVERY_PROTOCOL,
          id: recoveryRecordId(transactionId, "intent"),
          transactionId,
          status: "intent",
          taskId: task.id,
          actor: options.actor,
          reason: options.reason,
          fromOwner: task.owner === "none" ? fromOwner : task.owner,
          toOwner: options.toOwner ?? null,
          previousState: task.state,
          nextState: nextTask.state,
          ...(current.reservation ? {
            previousReservation: {
              owner: current.reservation.owner,
              checkoutId: current.reservation.checkoutId,
              ...(current.reservation.branch ? { branch: current.reservation.branch } : {}),
              ...(current.reservation.workspaceId ? { workspaceId: current.reservation.workspaceId } : {}),
            },
          } : {}),
          time: new Date().toISOString(),
        };
        if (!pending) await appendRecoveryRecord(options.rootDirectory, intent);

        // A resumed attempt may find the reservation already rebound to the
        // target owner; do not release that newer reservation. A third-party
        // owner that is neither the previous nor the target fails closed.
        const targetOwner = intent.toOwner;
        let previousReservation: TaskRecoveryRecord["previousReservation"] = intent.previousReservation;
        const observedReservation = current.reservation;
        if (observedReservation) {
          const observedOwner = observedReservation.owner;
          const isTarget = targetOwner !== null && observedOwner === targetOwner;
          const isPrevious = observedOwner === intent.fromOwner
            || observedOwner === intent.previousReservation?.owner;
          if (!isTarget && !isPrevious) {
            throw new TaskClaimRecoveryError([
              `Task ${task.id} reservation is now owned by ${observedOwner}, which is neither the previous owner ${intent.fromOwner} nor the target ${targetOwner ?? "none"}; recovery fails closed.`,
            ]);
          }
          if (isPrevious) {
            try {
              const releasedReservation = await forceReleaseTaskReservation(
                options.rootDirectory,
                task.id,
                observedOwner,
              );
              if (releasedReservation) {
                previousReservation = {
                  owner: releasedReservation.owner,
                  checkoutId: releasedReservation.checkoutId,
                  ...(releasedReservation.branch ? { branch: releasedReservation.branch } : {}),
                  ...(releasedReservation.workspaceId ? { workspaceId: releasedReservation.workspaceId } : {}),
                };
              }
            } catch (error: unknown) {
              throw new TaskClaimRecoveryError([
                `Shared-scope reservation could not be released (${error instanceof Error ? error.message : String(error)}); task state was not changed.`,
              ]);
            }
          }
        }

        if (targetOwner !== null) {
          try {
            await acquireTaskReservation(options.rootDirectory, task.id, targetOwner);
          } catch (error: unknown) {
            throw new TaskClaimRecoveryError([
              `Could not reserve task ${task.id} for ${targetOwner} (${error instanceof Error ? error.message : String(error)}); task state was not changed.`,
            ]);
          }
        }

        // Resuming must not duplicate a release/claim baseline that already
        // settled after the intent was written.
        const existingRelease = pending
          ? [...history].reverse().find((record) => record.phase === "release" && happenedAfter(record.time))
          : undefined;
        const existingClaim = pending && targetOwner
          ? [...history].reverse().find((record) => (
            ((record.phase ?? "claim") === "claim" || record.phase === "epoch")
            && record.owner === targetOwner
            && happenedAfter(record.time)
          ))
          : undefined;
        const released = orphanReservation
          ? existingRelease
          : existingRelease ?? await recordTaskHandoff(
            options.rootDirectory,
            task.id,
            recordOwner,
            normalizePath(relative(options.rootDirectory, taskPath)),
            "release",
            taskContractHash(task),
          );
        let claimed: TaskClaimBaseline | undefined = existingClaim;
        if (targetOwner !== null && !claimed) {
          claimed = await ensureTaskBaseline(
            options.rootDirectory,
            task.id,
            targetOwner,
            normalizePath(relative(options.rootDirectory, taskPath)),
            taskContractHash(task),
            taskContractSnapshot(task),
          );
        }

        await writeTaskFile(taskPath, nextTask, options.rootDirectory);

        const committed: TaskRecoveryRecord = {
          ...intent,
          id: recoveryRecordId(transactionId, "committed"),
          status: "committed",
          ...(previousReservation ? { previousReservation } : {}),
          ...(released ? { releasedBaselineId: released.baselineId } : {}),
          ...(targetOwner !== null && claimed ? { claimedBaselineId: claimed.baselineId } : {}),
          time: new Date().toISOString(),
        };
        await appendRecoveryRecord(options.rootDirectory, committed);

        const runAgent = (await findRegisteredAgent(options.rootDirectory, targetOwner ?? undefined))
          ?? (await findRegisteredAgent(options.rootDirectory, task.owner));
        if (runAgent) {
          await appendRunLog(options.rootDirectory, {
            event: "work",
            agent: runAgent,
            task: task.id,
            state: nextTask.state,
            outcome: "ok",
            reason: `claim-recovery actor=${options.actor}: ${options.reason}`,
          });
        }

        const diagnostics = [
          ...current.diagnostics,
          ...(runAgent ? [] : ["No registered owner agent was available to attach a run-log event; the recovery audit record is authoritative."]),
        ];
        return {
          applied: true,
          alreadyApplied: false,
          inspection: await inspectTaskClaim(options),
          record: committed,
          diagnostics,
        };
      },
    );
  } finally {
    await registration.release();
  }
}

export function renderTaskClaimInspection(inspection: TaskClaimInspection): string {
  return [
    `Task: ${inspection.taskId}`,
    `State: ${inspection.state}`,
    `Owner: ${inspection.owner}${inspection.agentRegistered ? " (registered)" : inspection.owner === "none" ? "" : " (not registered)"}`,
    ...(inspection.baseline ? [`Baseline: ${inspection.baseline.baselineId} phase=${inspection.baseline.phase}`] : ["Baseline: none"]),
    ...(inspection.epochId ? [`Epoch: ${inspection.epochId}`] : []),
    `Last activity: ${inspection.lastActivity ?? "unknown"}`,
    `Reservation: ${inspection.reservation ? `${inspection.reservation.owner} in ${inspection.reservation.checkoutId}${inspection.reservationOwnerMatches ? "" : " (owner mismatch)"}` : "none"}`,
    `Worker sessions: ${inspection.workerSessions}`,
    `Linked claim records: ${inspection.linkedClaims}`,
    `Recovery lock: ${inspection.recoveryLockPresent ? "present" : "absent"}`,
    `Interrupted recovery intents: ${inspection.pendingRecoveries?.map((record) => record.transactionId).join(",") || "none"}`,
    `Recoverable: ${inspection.recoverable ? "yes (explicit apply still required)" : "no"}`,
    ...(inspection.blockers.length > 0 ? ["Blockers:", ...inspection.blockers.map((blocker) => `  - ${blocker}`)] : []),
    ...(inspection.diagnostics.length > 0 ? ["Diagnostics:", ...inspection.diagnostics.map((entry) => `  - ${entry}`)] : []),
    "",
  ].join("\n");
}

export function renderTaskClaimRecovery(result: TaskClaimRecoveryResult): string {
  return [
    `Task: ${result.inspection.taskId}`,
    `Recovery: ${result.record?.id ?? "none"}`,
    `Status: ${result.alreadyApplied ? "already applied (idempotent)" : result.applied ? "applied" : "not applied"}`,
    ...(result.record ? [
      `From owner: ${result.record.fromOwner}`,
      `To owner: ${result.record.toOwner ?? "none (released)"}`,
      `Transition: ${result.record.previousState} -> ${result.record.nextState}`,
    ] : []),
    ...(result.diagnostics.length > 0 ? ["Diagnostics:", ...result.diagnostics.map((entry) => `  - ${entry}`)] : []),
    "",
  ].join("\n");
}
