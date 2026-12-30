import { withLifecycleAdmission, withLifecyclePublication } from "../repository/lifecycle-publication.js";
import type { TaskDiagnosticSnapshot } from "./diagnostics.js";
import { createHash } from "node:crypto";
import { appendFile, lstat, mkdir } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import {
  appendRunLog,
  findAgent,
  listAgents,
  readRunLog,
  type RegisteredAgent,
} from "../agents/index.js";
import {
  acquireTaskReservation,
  forceReleaseTaskReservation,
  readTaskReservation,
  reservationCheckoutBinding,
  type TaskReservation,
} from "../workspaces/reservations.js";
import { resolveCommonTaskLockPath, withCommonTaskLock, type TaskCoordinationOptions } from "./common-lock.js";
import { listWorkerSessions } from "../work/session.js";
import { readMergedLifecycleJsonl, type LifecycleSourceDiscovery } from "../repository/lifecycle-sources.js";
import { resolveContainedAgenticPath } from "../config/paths.js";
import { readTaskEvidenceWithSources } from "./evidence.js";
// 0364: gate.ts only ever loads this module lazily, so this static import
// keeps the module graph acyclic.
import { isGateEligibleEvidence } from "./gate.js";
import {
  ensureTaskBaseline,
  conditionalDependencyBlockers,
  evaluateTaskDependencyAdmission,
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

export class TaskClaimRecoveryError extends Error {
  readonly issues: string[];

  constructor(issues: readonly string[]) {
    super(`Task claim recovery failed:\n- ${issues.join("\n- ")}`);
    this.name = "TaskClaimRecoveryError";
    this.issues = [...issues];
  }
}

export type TaskRecoveryStatus = "intent" | "committed" | "abandoned";

/**
 * 0364: A committed classification of duplicate completion records left by a
 * crash inside doneTask's persistence sequence before the append uniqueness
 * guard existed. keepRunId names the gate-eligible completion record that
 * re-proves the task; duplicateRunIds are the gate-eligible records the
 * historical gate must exclude. The recovery journal is append-only, so a
 * classification is never rewritten; a conflicting keepRunId is refused.
 */
export interface TaskCompletionDeduplication {
  keepRunId: string;
  duplicateRunIds: string[];
}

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
  completionDedup?: TaskCompletionDeduplication;
  previousReservation?: {
    owner: string;
    checkoutId: string;
    commonId?: string;
    createdAt?: string;
    branch?: string;
    workspaceId?: string;
  };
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
  let completionDedup: TaskRecoveryRecord["completionDedup"];
  if (record.completionDedup !== undefined) {
    const raw = record.completionDedup;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      issues.push(`Recovery line ${lineNumber}.completionDedup must be an object.`);
    } else {
      const candidate = raw as Record<string, unknown>;
      const keepRunId = typeof candidate.keepRunId === "string" ? candidate.keepRunId : "";
      if (keepRunId.length === 0) {
        issues.push(`Recovery line ${lineNumber}.completionDedup.keepRunId must be a non-empty string.`);
      }
      const rawDuplicates = candidate.duplicateRunIds;
      const duplicateRunIds = Array.isArray(rawDuplicates) ? rawDuplicates : undefined;
      if (!duplicateRunIds || duplicateRunIds.length === 0
        || duplicateRunIds.some((id) => typeof id !== "string" || id.length === 0)
        || new Set(duplicateRunIds).size !== duplicateRunIds.length) {
        issues.push(`Recovery line ${lineNumber}.completionDedup.duplicateRunIds must be a non-empty list of unique non-empty strings.`);
      } else if (keepRunId.length > 0 && (duplicateRunIds as string[]).includes(keepRunId)) {
        issues.push(`Recovery line ${lineNumber}.completionDedup cannot classify the kept run id as a duplicate.`);
      } else if (keepRunId.length > 0) {
        completionDedup = { keepRunId, duplicateRunIds: [...(duplicateRunIds as string[])] };
      }
    }
  }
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
          ...(typeof candidate.commonId === "string" ? { commonId: candidate.commonId } : {}),
          ...(typeof candidate.createdAt === "string" ? { createdAt: candidate.createdAt } : {}),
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
    ...(completionDedup ? { completionDedup } : {}),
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
  // 0364: Completion-deduplication classifications are a distinct logical
  // operation; the discriminator keeps their transaction ids disjoint from
  // claim recoveries with the same actor/reason. Omitted for every existing
  // caller, so their hashes are unchanged.
  dedup?: TaskCompletionDeduplication;
}): string {
  return `recovery-tx:${createHash("sha256").update(JSON.stringify({
    taskId: options.taskId,
    actor: options.actor.trim(),
    reason: options.reason.trim(),
    fromOwner: options.fromOwner,
    toOwner: options.toOwner,
    ...(options.dedup ? { completionDedup: options.dedup } : {}),
  })).digest("hex").slice(0, 40)}`;
}

function recoveryRecordId(transactionId: string, status: TaskRecoveryStatus): string {
  return `${transactionId}:${status}`;
}

async function appendRecoveryRecord(rootDirectory: string, record: TaskRecoveryRecord): Promise<void> {
  return withLifecyclePublication(rootDirectory, "task recovery journal append", async () => {
    const auditPath = join(rootDirectory, TASK_RECOVERIES_PATH);
    await resolveContainedAgenticPath(rootDirectory, TASK_RECOVERIES_PATH, "file");
    await mkdir(dirname(auditPath), { recursive: true });
    await appendFile(auditPath, `${JSON.stringify(record)}\n`, "utf8");
  });
}

export async function readTaskRecoveries(
  rootDirectory: string,
  discovery?: LifecycleSourceDiscovery,
  snapshot?: TaskDiagnosticSnapshot,
): Promise<{ records: TaskRecoveryRecord[]; diagnostics: string[]; complete: boolean }> {
  if (!discovery && snapshot) {
    return snapshot.memo(rootDirectory, "task-recoveries", async () => (
      readTaskRecoveries(rootDirectory, await snapshot.lifecycleSources(rootDirectory))
    ));
  }
  const merged = await readMergedLifecycleJsonl({
    rootDirectory,
    relativePath: TASK_RECOVERIES_PATH,
    parse: (value, lineNumber) => isRecoveryRecord(value, lineNumber),
    key: (record) => record.id,
    order: (record) => [record.taskId, record.time],
    ...(discovery ? { discovery } : {}),
    onConflict: "error",
    preserveSingleFileOrder: true,
  });
  return { records: merged.records, diagnostics: merged.diagnostics, complete: merged.complete };
}

async function inspectRecoveryLock(rootDirectory: string, taskId: string): Promise<{ path: string; present: boolean }> {
  const path = await resolveCommonTaskLockPath(rootDirectory, taskId);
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
  const terminalReservation = (task.state === "done" || task.state === "canceled") && reservation !== undefined;
  if (task.state !== "doing" && task.state !== "review" && task.state !== "blocked" && !orphanReservation && !terminalReservation) {
    blockers.push(`Task ${task.id} is ${task.state}; stale-claim recovery only applies to doing, review, or blocked tasks, or an orphan reservation on a todo task.`);
  }
  if (hasClaim && task.owner === "none") {
    blockers.push(`Task ${task.id} is ${task.state} without an owner; use the normal transition or operator decision path instead.`);
  }
  if (!hasClaim && !reservation && !orphanReservation && !terminalReservation) {
    blockers.push(`Task ${task.id} is ${task.state} and has no shared-scope reservation; there is no claim to recover.`);
  }
  if (orphanReservation && reservation) {
    diagnostics.push(
      `Task ${task.id} is todo with no owner but still holds a reservation from ${reservation.owner}; an explicit recovery can clear the orphan reservation without inventing a claim.`,
    );
  }
  if (terminalReservation && reservation) {
    diagnostics.push(
      `Task ${task.id} is ${task.state} but still holds a reservation from ${reservation.owner}; an explicit release-only recovery can clear the terminal orphan reservation without changing lifecycle state.`,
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
    diagnostics.push(`A shared coordination lock is present at ${lock.path}; another recovery or ownership mutation may be interrupted or running.`);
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
  coordination?: TaskCoordinationOptions;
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

function terminalReservationUnsafe(inspection: TaskClaimInspection): boolean {
  return inspection.diagnostics.some((diagnostic) => (
    /Shared-scope reservation is unreadable|reservation .*unreadable|reservation .*malformed/i.test(diagnostic)
  )) || inspection.blockers.some((blocker) => (
    /reservation/i.test(blocker) && /unreadable|malformed/i.test(blocker)
  ));
}

async function recoverTerminalReservation(
  options: RecoverTaskClaimOptions,
  inspection: TaskClaimInspection,
): Promise<TaskClaimRecoveryResult> {
  if (options.toOwner !== undefined) {
    throw new TaskClaimRecoveryError(["--to-owner is not valid for a terminal orphan reservation; recovery only releases the reservation."]);
  }
  const terminalState = inspection.state === "done" || inspection.state === "canceled";
  if (!terminalState) {
    throw new TaskClaimRecoveryError([`Task ${options.taskId} is ${inspection.state}; terminal recovery requires done or canceled.`]);
  }
  if (terminalReservationUnsafe(inspection)) {
    throw new TaskClaimRecoveryError([
      `Task ${options.taskId} shared reservation is unreadable or malformed; terminal recovery fails closed until it is inspected.`,
    ]);
  }
  if (!inspection.reservation) {
    return withCommonTaskLock(options.rootDirectory, options.taskId, "terminal-recovery-commit", async () => {
      const current = await inspectTaskClaim(options);
      if (current.reservation) {
        throw new TaskClaimRecoveryError([`Task ${options.taskId} reservation appeared while completing terminal recovery; retry from the reservation path.`]);
      }
      if (terminalReservationUnsafe(current)) {
        throw new TaskClaimRecoveryError([`Task ${options.taskId} shared reservation is unreadable or malformed; terminal recovery fails closed.`]);
      }
      const records = (await readTaskRecoveries(options.rootDirectory)).records
        .filter((record) => record.taskId === options.taskId
          && record.toOwner === null
          // 0364: Completion-deduplication classifications are not terminal
          // reservation recoveries and must never match this filter.
          && record.completionDedup === undefined
          && record.previousState === inspection.state
          && record.nextState === inspection.state);
      const committed = [...records].reverse().find((record) => record.status === "committed");
      if (committed) {
        return { applied: false, alreadyApplied: true, inspection, record: committed, diagnostics: [] };
      }
      const pending = [...records].reverse().find((record) => record.status === "intent");
      if (!pending) {
        throw new TaskClaimRecoveryError([`Task ${options.taskId} is ${inspection.state} and has no shared reservation; there is no terminal reservation to recover.`]);
      }
      const completed: TaskRecoveryRecord = {
        ...pending,
        id: recoveryRecordId(pending.transactionId, "committed"),
        status: "committed",
        time: new Date().toISOString(),
      };
      await appendRecoveryRecord(options.rootDirectory, completed);
      return { applied: true, alreadyApplied: false, inspection: await inspectTaskClaim(options), record: completed, diagnostics: ["Completed a previously released terminal reservation recovery."] };
    }, { timeoutMs: 0 });
  }
  const reservation = inspection.reservation;
  if (options.fromOwner !== undefined && options.fromOwner !== reservation.owner) {
    throw new TaskClaimRecoveryError([
      `Task ${options.taskId} terminal reservation is held by ${reservation.owner}, not ${options.fromOwner}.`,
    ]);
  }
  const terminalRecords = (await readTaskRecoveries(options.rootDirectory)).records
    .filter((record) => record.taskId === options.taskId
      && record.toOwner === null
      // 0364: Completion-deduplication classifications are not terminal
      // reservation recoveries and must never match this filter.
      && record.completionDedup === undefined
      && (record.previousState === "done" || record.previousState === "canceled")
      && (record.nextState === "done" || record.nextState === "canceled"));
  if (terminalRecords.some((record) => record.status === "committed")) {
    throw new TaskClaimRecoveryError([
      `Task ${options.taskId} has a shared reservation after a previous terminal recovery; inspect it before retrying.`,
    ]);
  }
  const matchingIntent = terminalRecords
    .filter((record) => record.status === "intent")
    .find((record) => {
      const previous = record.previousReservation;
      return previous !== undefined
        && previous.owner === reservation.owner
        && previous.checkoutId === reservation.checkoutId
        && (previous.commonId === undefined || previous.commonId === reservation.commonId)
        && (previous.createdAt === undefined || previous.createdAt === reservation.createdAt)
        && previous.branch === reservation.branch
        && previous.workspaceId === reservation.workspaceId;
    });
  if (terminalRecords.some((record) => record.status === "intent") && !matchingIntent) {
    throw new TaskClaimRecoveryError([
      `Task ${options.taskId} terminal reservation was replaced or changed since the interrupted recovery; inspect both the reservation and the recovery journal.`,
    ]);
  }
  const transactionId = matchingIntent?.transactionId ?? `${recoveryTransactionId({
    taskId: options.taskId,
    actor: options.actor,
    reason: options.reason,
    fromOwner: reservation.owner,
    toOwner: null,
  })}#terminal`;
  return withCommonTaskLock(options.rootDirectory, options.taskId, "terminal-reservation-recovery", async () => {
    const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
    const directory = dirname(taskPath);
    const taskDirectory = relative(options.rootDirectory, directory).replace(/\\/g, "/");
    return withTaskMutationLock(
      options.rootDirectory,
      taskDirectory === "." ? options.taskDirectory : taskDirectory,
      "recovery",
      options.taskId,
      async () => {
        const { task } = await loadTaskFile(taskPath);
        if (task.state !== inspection.state) {
          throw new TaskClaimRecoveryError([`Task ${task.id} changed to ${task.state}; terminal recovery fails closed.`]);
        }
        const current = await inspectTaskClaim(options);
        if (terminalReservationUnsafe(current)) {
          throw new TaskClaimRecoveryError([`Task ${task.id} shared reservation is unreadable or malformed; terminal recovery fails closed.`]);
        }
        if (!current.reservation) {
          const last = current.lastRecovery;
          if (last && last.status === "committed" && last.nextState === task.state && last.toOwner === null) {
            return { applied: false, alreadyApplied: true, inspection: current, record: last, diagnostics: [] };
          }
          throw new TaskClaimRecoveryError([`Task ${task.id} no longer has a terminal reservation.`]);
        }
        const observed = current.reservation;
        if (
          observed.owner !== reservation.owner
          || observed.checkoutId !== reservation.checkoutId
          || observed.commonId !== reservation.commonId
          || observed.createdAt !== reservation.createdAt
          || observed.branch !== reservation.branch
          || observed.workspaceId !== reservation.workspaceId
        ) {
          throw new TaskClaimRecoveryError([`Task ${task.id} reservation changed since inspection; terminal recovery fails closed.`]);
        }
        const binding = await reservationCheckoutBinding(options.rootDirectory, observed);
        if (!binding.invoking && binding.known) {
          throw new TaskClaimRecoveryError([
            `Task ${task.id} reservation is bound to another live checkout (${binding.checkoutPath}); run terminal recovery from that checkout.`,
          ]);
        }
        const previousReservation = {
          owner: observed.owner,
          checkoutId: observed.checkoutId,
          commonId: observed.commonId,
          createdAt: observed.createdAt,
          ...(observed.branch ? { branch: observed.branch } : {}),
          ...(observed.workspaceId ? { workspaceId: observed.workspaceId } : {}),
        };
        const existing = (await readTaskRecoveries(options.rootDirectory)).records
          .filter((record) => record.taskId === task.id && record.transactionId === transactionId);
        const committedNow = existing.find((record) => record.status === "committed");
        if (committedNow) {
          return { applied: false, alreadyApplied: true, inspection: current, record: committedNow, diagnostics: [] };
        }
        const priorIntent = existing.find((record) => record.status === "intent");
        const intent: TaskRecoveryRecord = priorIntent ?? {
          protocol: TASK_RECOVERY_PROTOCOL,
          id: recoveryRecordId(transactionId, "intent"),
          transactionId,
          status: "intent",
          taskId: task.id,
          actor: options.actor,
          reason: options.reason,
          fromOwner: observed.owner,
          toOwner: null,
          previousState: task.state,
          nextState: task.state,
          previousReservation,
          time: new Date().toISOString(),
        };
        if (!priorIntent) await appendRecoveryRecord(options.rootDirectory, intent);
        try {
          await forceReleaseTaskReservation(options.rootDirectory, task.id, observed.owner, {
            ...(observed.branch ? { branch: observed.branch } : {}),
            ...(observed.workspaceId ? { workspaceId: observed.workspaceId } : {}),
          });
        } catch (error: unknown) {
          throw new TaskClaimRecoveryError([
            `Terminal reservation release failed (${error instanceof Error ? error.message : String(error)}); the task state was not changed.`,
          ]);
        }
        const committedExisting = (await readTaskRecoveries(options.rootDirectory)).records
          .find((record) => record.taskId === task.id && record.transactionId === transactionId && record.status === "committed");
        if (committedExisting) {
          return { applied: false, alreadyApplied: true, inspection: await inspectTaskClaim(options), record: committedExisting, diagnostics: [] };
        }
        const committed: TaskRecoveryRecord = {
          ...intent,
          id: recoveryRecordId(transactionId, "committed"),
          status: "committed",
          time: new Date().toISOString(),
        };
        await appendRecoveryRecord(options.rootDirectory, committed);
        return {
          applied: true,
          alreadyApplied: false,
          inspection: await inspectTaskClaim(options),
          record: committed,
          diagnostics: [`Released the terminal orphan reservation for ${task.state} state without changing lifecycle evidence.`],
        };
      },
    );
  }, { timeoutMs: 0 });
}

export async function recoverTaskClaim(options: RecoverTaskClaimOptions): Promise<TaskClaimRecoveryResult> {
  return withLifecycleAdmission(options.rootDirectory, () => recoverAdmittedTaskClaim(options));
}

async function recoverAdmittedTaskClaim(options: RecoverTaskClaimOptions): Promise<TaskClaimRecoveryResult> {
  if (options.actor.trim().length === 0) throw new TaskClaimRecoveryError(["An explicit operator --actor is required."]);
  if (options.reason.trim().length === 0) throw new TaskClaimRecoveryError(["An explicit --reason is required so the recovery stays auditable."]);
  const inspection = await inspectTaskClaim(options);
  if (inspection.state === "done" || inspection.state === "canceled") {
    return await recoverTerminalReservation(options, inspection);
  }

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

  return await withCommonTaskLock(options.rootDirectory, options.taskId, "recovery", async () => {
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
        if (current.reservation) {
          const binding = await reservationCheckoutBinding(options.rootDirectory, current.reservation);
          if (!binding.invoking && binding.known) {
            throw new TaskClaimRecoveryError([
              `Task ${task.id} is reserved by ${current.reservation.owner} in ${binding.checkoutPath}; run recovery from that checkout. A sibling checkout cannot safely release a live claim.`,
            ]);
          }
        }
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
        if (options.toOwner !== undefined && task.dependsOn.length > 0) {
          const admission = await evaluateTaskDependencyAdmission({
            rootDirectory: options.rootDirectory,
            taskDirectory: options.taskDirectory,
            task,
          });
          const blockers = conditionalDependencyBlockers(admission);
          if (blockers.length > 0) {
            throw new TaskClaimRecoveryError([
              `Task ${task.id} cannot be recovered to a new owner: ${blockers.join("; ")}`,
            ]);
          }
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
  }, { timeoutMs: 0, ...options.coordination });
}

export interface ClassifyDuplicateTaskCompletionsOptions {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  actor: string;
  reason: string;
  keepRunId: string;
  coordination?: TaskCoordinationOptions;
}

export interface DuplicateCompletionClassificationResult {
  applied: boolean;
  alreadyApplied: boolean;
  taskId: string;
  keptRunId: string;
  duplicateRunIds: string[];
  record?: TaskRecoveryRecord;
  diagnostics: string[];
}

/**
 * 0364: Classify duplicate gate-eligible completion records left by a crash
 * inside doneTask's persistence sequence before the append uniqueness guard
 * existed. The operator names the completion record to keep; the command
 * appends one committed recovery record classifying the remaining
 * gate-eligible records as duplicates. The historical done gate then
 * re-proves completion from the kept record. Re-classification with a
 * different keepRunId is refused: the recovery journal is append-only and a
 * classification is a permanent operator decision.
 */
export async function classifyDuplicateTaskCompletions(
  options: ClassifyDuplicateTaskCompletionsOptions,
): Promise<DuplicateCompletionClassificationResult> {
  return withLifecycleAdmission(options.rootDirectory, () => classifyAdmittedDuplicateCompletions(options));
}

async function classifyAdmittedDuplicateCompletions(
  options: ClassifyDuplicateTaskCompletionsOptions,
): Promise<DuplicateCompletionClassificationResult> {
  if (options.actor.trim().length === 0) throw new TaskClaimRecoveryError(["An explicit operator --actor is required."]);
  if (options.reason.trim().length === 0) throw new TaskClaimRecoveryError(["An explicit --reason is required so the recovery stays auditable."]);
  const keepRunId = options.keepRunId.trim();
  if (keepRunId.length === 0) {
    throw new TaskClaimRecoveryError(["An explicit --keep-run-id naming the completion record to keep is required."]);
  }

  return await withCommonTaskLock(options.rootDirectory, options.taskId, "recovery", async () => {
    const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
    const directory = dirname(taskPath);
    const taskDirectory = relative(options.rootDirectory, directory).replace(/\\/g, "/");
    return await withTaskMutationLock(
      options.rootDirectory,
      taskDirectory === "." ? options.taskDirectory : taskDirectory,
      "recovery",
      options.taskId,
      async () => {
        const { task } = await loadTaskFile(taskPath);
        if (task.state !== "done" && task.state !== "doing" && task.state !== "review") {
          throw new TaskClaimRecoveryError([`Task ${task.id} is ${task.state}; completion-deduplication classification only applies to doing, review, or done tasks.`]);
        }
        const evidence = await readTaskEvidenceWithSources(options.rootDirectory, task.id);
        const eligible = evidence.records
          .filter((record) => record.type === "completion" && record.subject.taskId === task.id)
          .filter((record) => (
            record.result === "pass"
            && record.completionTimeSnapshot !== undefined
            && isGateEligibleEvidence(record, new Set(record.completionTimeSnapshot.agentIds))
          ));
        if (eligible.length === 0) {
          throw new TaskClaimRecoveryError([`Task ${task.id} has no gate-eligible completion record to classify.`]);
        }
        const eligibleRunIds = eligible.map((record) => record.runId);
        if (!eligibleRunIds.includes(keepRunId)) {
          throw new TaskClaimRecoveryError([
            `--keep-run-id ${keepRunId} is not a gate-eligible completion record for task ${task.id}; gate-eligible run ids: ${eligibleRunIds.join(", ")}.`,
          ]);
        }
        const priorRecords = (await readTaskRecoveries(options.rootDirectory)).records
          .filter((record) => record.taskId === task.id && record.completionDedup !== undefined);
        const priorCommitted = [...priorRecords].reverse().find((record) => record.status === "committed");
        if (priorCommitted?.completionDedup) {
          if (priorCommitted.completionDedup.keepRunId !== keepRunId) {
            throw new TaskClaimRecoveryError([
              `Task ${task.id} already has a committed completion-deduplication classification keeping run ${priorCommitted.completionDedup.keepRunId}; re-classification is not supported and the recovery journal is append-only. Inspect ${TASK_RECOVERIES_PATH} before retrying.`,
            ]);
          }
          return {
            applied: false,
            alreadyApplied: true,
            taskId: task.id,
            keptRunId: priorCommitted.completionDedup.keepRunId,
            duplicateRunIds: [...priorCommitted.completionDedup.duplicateRunIds],
            record: priorCommitted,
            diagnostics: [],
          };
        }
        const duplicateRunIds = eligibleRunIds.filter((runId) => runId !== keepRunId);
        if (duplicateRunIds.length === 0) {
          throw new TaskClaimRecoveryError([
            `Task ${task.id} has exactly one gate-eligible completion record (${keepRunId}); there are no duplicate completion records to classify.`,
          ]);
        }
        const completionDedup: TaskCompletionDeduplication = { keepRunId, duplicateRunIds };
        const transactionId = `${recoveryTransactionId({
          taskId: task.id,
          actor: options.actor,
          reason: options.reason,
          fromOwner: task.owner,
          toOwner: null,
          dedup: completionDedup,
        })}#completion-dedup`;
        const record: TaskRecoveryRecord = {
          protocol: TASK_RECOVERY_PROTOCOL,
          id: recoveryRecordId(transactionId, "committed"),
          transactionId,
          status: "committed",
          taskId: task.id,
          actor: options.actor,
          reason: options.reason,
          fromOwner: task.owner,
          toOwner: null,
          previousState: task.state,
          nextState: task.state,
          completionDedup,
          time: new Date().toISOString(),
        };
        await appendRecoveryRecord(options.rootDirectory, record);
        return {
          applied: true,
          alreadyApplied: false,
          taskId: task.id,
          keptRunId: keepRunId,
          duplicateRunIds,
          record,
          diagnostics: [`Classified ${duplicateRunIds.length} duplicate completion record(s) for task ${task.id}; the historical done gate now re-proves completion from the kept run ${keepRunId}.`],
        };
      },
    );
  }, { timeoutMs: 0, ...options.coordination });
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

export function renderDuplicateCompletionClassification(result: DuplicateCompletionClassificationResult): string {
  return [
    `Task: ${result.taskId}`,
    `Completion deduplication: ${result.alreadyApplied ? "already applied (idempotent)" : result.applied ? "applied" : "not applied"}`,
    `Kept run: ${result.keptRunId}`,
    `Duplicate runs: ${result.duplicateRunIds.length > 0 ? result.duplicateRunIds.join(", ") : "none"}`,
    ...(result.record ? [`Recovery record: ${result.record.id}`] : []),
    ...(result.diagnostics.length > 0 ? ["Diagnostics:", ...result.diagnostics.map((entry) => `  - ${entry}`)] : []),
    "",
  ].join("\n");
}
