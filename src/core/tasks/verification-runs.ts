import { constants } from "node:fs";
import { appendFile, lstat, mkdir, open } from "node:fs/promises";
import { dirname, join } from "node:path";
import { readLifecycleTextFiles, type LifecycleSourceDiscovery } from "../repository/lifecycle-sources.js";
import { withLifecycleAdmission, withLifecyclePublication } from "../repository/lifecycle-publication.js";
import { resolveContainedAgenticPath } from "../config/paths.js";
import {
  PROCESS_START,
  defaultProcessLiveness,
  defaultProcessStartIdentity,
  sameProcessStart,
  withLocalMutationLock,
  type ProcessLiveness,
} from "./lock.js";
import { createVerificationGuardianJournal, inspectVerificationGuardians, inspectVerificationReboot } from "./verification-processes.js";
import { TASK_EVIDENCE_REPOSITORIES, readTaskEvidence, type TaskEvidenceRepository } from "./evidence.js";

export const VERIFICATION_RUNS_PATH = ".agentic/verification-runs.jsonl";
export const VERIFICATION_RUNS_LOCK_PATH = ".agentic/verification-runs.append.lock";

export const MAX_VERIFICATION_RUN_JOURNAL_BYTES = 8 * 1024 * 1024;
export const MAX_VERIFICATION_RUN_RECORDS = 20_000;

export const VERIFICATION_RUN_EVENTS = ["started", "terminal"] as const;
export type VerificationRunEvent = (typeof VERIFICATION_RUN_EVENTS)[number];

export const VERIFICATION_RUN_OUTCOMES = ["pass", "fail", "interrupted"] as const;
export type VerificationRunOutcome = (typeof VERIFICATION_RUN_OUTCOMES)[number];

export interface VerificationRunProcessIdentity {
  pid: number;
  processStart: string;
}

export interface VerificationRunCheckout {
  repository?: TaskEvidenceRepository;
  headSha?: string;
  baselineId?: string;
  candidateId?: string;
  worktreeId?: string;
}

export interface VerificationRunAgentIdentity {
  id: string;
  developer: string;
  platform: string;
  model: string;
}

export interface VerificationRunRecord {
  schema: 1;
  event: VerificationRunEvent;
  time: string;
  taskId: string;
  runId: string;
  owner: string;
  agent?: VerificationRunAgentIdentity;
  process: VerificationRunProcessIdentity;
  checkout?: VerificationRunCheckout;
  linuxGuarded?: true;
  outcome?: VerificationRunOutcome;
  endTime?: string;
  reason?: string;
  settledByRunId?: string;
}

export interface AppendVerificationRunInput {
  event: VerificationRunEvent;
  time?: string;
  taskId: string;
  runId: string;
  owner: string;
  agent?: VerificationRunAgentIdentity;
  process: VerificationRunProcessIdentity;
  checkout?: VerificationRunCheckout;
  outcome?: VerificationRunOutcome;
  endTime?: string;
  reason?: string;
  settledByRunId?: string;
}

export class TaskVerificationRunFormatError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid verification run record:\n- ${issues.join("\n- ")}`);
    this.name = "TaskVerificationRunFormatError";
    this.issues = issues;
  }
}

export class TaskVerificationRunJournalError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid verification run journal:\n- ${issues.join("\n- ")}`);
    this.name = "TaskVerificationRunJournalError";
    this.issues = issues;
  }
}

export class TaskVerificationRunConflictError extends Error {
  readonly runId: string;

  constructor(runId: string, detail: string) {
    super(`Verification run ${JSON.stringify(runId)} ${detail}`);
    this.name = "TaskVerificationRunConflictError";
    this.runId = runId;
  }
}

export interface VerificationRunRecoveryRuntime {
  processLiveness?: (pid: number) => ProcessLiveness;
  processStartIdentity?: (pid: number) => Promise<string | undefined>;
  now?: () => Date;
}

export interface VerificationRunSettlement {
  settled: VerificationRunRecord[];
  unsettled: { runId: string; reason: string; linuxContainmentUnresolved?: true }[];
  diagnostics: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function textValue(
  value: unknown,
  label: string,
  issues: string[],
  maxLength = 160,
): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    issues.push(`${label} must be a non-empty string.`);
    return "";
  }
  if (value.includes("\n") || value.includes("\r")) {
    issues.push(`${label} must be single-line.`);
  }
  if (value.length > maxLength) {
    issues.push(`${label} must be at most ${maxLength} characters.`);
  }
  return value;
}

function optionalText(
  value: unknown,
  label: string,
  issues: string[],
  maxLength = 240,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return textValue(value, label, issues, maxLength);
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
  issues: string[],
): T {
  if ((allowed as readonly unknown[]).includes(value)) {
    return value as T;
  }
  issues.push(`${label} must be one of: ${allowed.join(", ")}.`);
  return allowed[0];
}

function timestampValue(
  value: unknown,
  label: string,
  issues: string[],
): string {
  const text = textValue(value, label, issues, 40);
  if (typeof value === "string" && Number.isNaN(Date.parse(value))) {
    issues.push(`${label} must be a valid ISO timestamp.`);
  }
  return text;
}

function positiveIntegerValue(
  value: unknown,
  label: string,
  issues: string[],
): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    issues.push(`${label} must be a positive integer.`);
    return 0;
  }
  return value;
}

function normalizeAgent(
  value: unknown,
  label: string,
  issues: string[],
): VerificationRunAgentIdentity | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value)) {
    issues.push(`${label} must be an object when provided.`);
    return undefined;
  }
  return {
    id: textValue(value.id, `${label}.id`, issues, 120),
    developer: textValue(value.developer, `${label}.developer`, issues, 120),
    platform: textValue(value.platform, `${label}.platform`, issues, 120),
    model: textValue(value.model, `${label}.model`, issues, 400),
  };
}

function normalizeCheckout(
  value: unknown,
  label: string,
  issues: string[],
): VerificationRunCheckout | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value)) {
    issues.push(`${label} must be an object when provided.`);
    return undefined;
  }
  const checkout: VerificationRunCheckout = {};
  if (value.repository !== undefined) {
    checkout.repository = oneOf(value.repository, TASK_EVIDENCE_REPOSITORIES, `${label}.repository`, issues);
  }
  const headSha = optionalText(value.headSha, `${label}.headSha`, issues, 64);
  if (headSha !== undefined) checkout.headSha = headSha;
  const baselineId = optionalText(value.baselineId, `${label}.baselineId`, issues, 120);
  if (baselineId !== undefined) checkout.baselineId = baselineId;
  const candidateId = optionalText(value.candidateId, `${label}.candidateId`, issues, 120);
  if (candidateId !== undefined) checkout.candidateId = candidateId;
  const worktreeId = optionalText(value.worktreeId, `${label}.worktreeId`, issues, 120);
  if (worktreeId !== undefined) checkout.worktreeId = worktreeId;
  return checkout;
}

function normalizeProcess(
  value: unknown,
  label: string,
  issues: string[],
): VerificationRunProcessIdentity {
  if (!isRecord(value)) {
    issues.push(`${label} must be an object.`);
    return { pid: 0, processStart: "" };
  }
  return {
    pid: positiveIntegerValue(value.pid, `${label}.pid`, issues),
    processStart: timestampValue(value.processStart, `${label}.processStart`, issues),
  };
}

function throwIfInvalid(record: VerificationRunRecord, issues: string[]): void {
  if (issues.length > 0) {
    throw new TaskVerificationRunFormatError(issues);
  }
}

export function normalizeVerificationRunRecord(
  value: unknown,
  lineNumber?: number,
): VerificationRunRecord {
  const prefix = lineNumber === undefined ? "Verification run record" : `Verification run journal line ${lineNumber}`;
  const issues: string[] = [];
  if (!isRecord(value)) {
    throw new TaskVerificationRunFormatError([`${prefix} must be a JSON object.`]);
  }

  if (value.schema !== 1) {
    issues.push(`${prefix}.schema must be 1.`);
  }
  const event = oneOf(value.event, VERIFICATION_RUN_EVENTS, `${prefix}.event`, issues);
  const record: VerificationRunRecord = {
    schema: 1,
    event,
    time: timestampValue(value.time, `${prefix}.time`, issues),
    taskId: textValue(value.taskId, `${prefix}.taskId`, issues),
    runId: textValue(value.runId, `${prefix}.runId`, issues, 120),
    owner: textValue(value.owner, `${prefix}.owner`, issues),
    ...(value.agent !== undefined ? { agent: normalizeAgent(value.agent, `${prefix}.agent`, issues)! } : {}),
    process: normalizeProcess(value.process, `${prefix}.process`, issues),
  };
  const checkout = normalizeCheckout(value.checkout, `${prefix}.checkout`, issues);
  if (checkout !== undefined) record.checkout = checkout;
  if (value.linuxGuarded !== undefined) {
    if (event !== "started" || value.linuxGuarded !== true) issues.push(`${prefix}.linuxGuarded must be true on a started record.`);
    else record.linuxGuarded = true;
  }
  if (value.outcome !== undefined) record.outcome = oneOf(value.outcome, VERIFICATION_RUN_OUTCOMES, `${prefix}.outcome`, issues);
  if (value.endTime !== undefined) record.endTime = timestampValue(value.endTime, `${prefix}.endTime`, issues);
  const reason = optionalText(value.reason, `${prefix}.reason`, issues, 400);
  if (reason !== undefined) record.reason = reason;
  const settledByRunId = optionalText(value.settledByRunId, `${prefix}.settledByRunId`, issues, 120);
  if (settledByRunId !== undefined) record.settledByRunId = settledByRunId;

  if (event === "started") {
    if (record.outcome !== undefined) issues.push(`${prefix}.outcome is only valid for terminal records.`);
    if (record.endTime !== undefined) issues.push(`${prefix}.endTime is only valid for terminal records.`);
    if (record.settledByRunId !== undefined) issues.push(`${prefix}.settledByRunId is only valid for terminal records.`);
  } else {
    if (record.outcome === undefined) issues.push(`${prefix}.outcome is required for terminal records.`);
    if (record.endTime === undefined) issues.push(`${prefix}.endTime is required for terminal records.`);
    if (record.outcome === "interrupted" && record.settledByRunId === undefined) {
      issues.push(`${prefix}.settledByRunId is required for interrupted records.`);
    }
  }

  throwIfInvalid(record, issues);
  return record;
}

interface VerificationRunJournalEntry {
  record: VerificationRunRecord;
  lineNumber: number;
}

async function readVerificationRunJournalBytes(path: string): Promise<string> {
  const info = await lstat(path);
  if (info.size > MAX_VERIFICATION_RUN_JOURNAL_BYTES) {
    throw new TaskVerificationRunJournalError([
      `Verification run journal ${VERIFICATION_RUNS_PATH} is ${info.size} bytes and exceeds the ${MAX_VERIFICATION_RUN_JOURNAL_BYTES}-byte safety bound; refusing to read or settle.`,
    ]);
  }
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.size > MAX_VERIFICATION_RUN_JOURNAL_BYTES) {
      throw new TaskVerificationRunJournalError([
        `Verification run journal ${VERIFICATION_RUNS_PATH} changed while opening and was refused.`,
      ]);
    }
    const bytes = Buffer.alloc(opened.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset !== opened.size) {
      throw new TaskVerificationRunJournalError([
        `Verification run journal ${VERIFICATION_RUNS_PATH} changed while reading and was refused.`,
      ]);
    }
    return bytes.subarray(0, offset).toString("utf8");
  } finally {
    await handle.close();
  }
}

function validateVerificationRunJournalStructure(entries: VerificationRunJournalEntry[]): void {
  const issues: string[] = [];
  const startedByRunId = new Map<string, VerificationRunJournalEntry>();
  const taskByRunId = new Map<string, { taskId: string; lineNumber: number }>();
  const terminalsByRunId = new Map<string, VerificationRunJournalEntry[]>();
  for (const entry of entries) {
    const { record, lineNumber } = entry;
    const existingTask = taskByRunId.get(record.runId);
    if (existingTask === undefined) {
      taskByRunId.set(record.runId, { taskId: record.taskId, lineNumber });
    } else if (existingTask.taskId !== record.taskId) {
      issues.push(
        `Verification run journal line ${lineNumber} reuses run ${JSON.stringify(record.runId)} from line ${existingTask.lineNumber} for a different task (${JSON.stringify(existingTask.taskId)} vs ${JSON.stringify(record.taskId)}); a run identifier must belong to exactly one task.`,
      );
    }
    if (record.event === "started") {
      if (!startedByRunId.has(record.runId)) startedByRunId.set(record.runId, entry);
    } else {
      const terminals = terminalsByRunId.get(record.runId) ?? [];
      terminals.push(entry);
      terminalsByRunId.set(record.runId, terminals);
    }
  }
  for (const [runId, terminals] of terminalsByRunId) {
    const started = startedByRunId.get(runId);
    for (const terminal of terminals) {
      if (started === undefined) {
        issues.push(
          `Verification run journal line ${terminal.lineNumber}: terminal record for run ${JSON.stringify(runId)} has no started record anywhere in the journal.`,
        );
      } else if (Date.parse(terminal.record.endTime!) < Date.parse(started.record.time)) {
        issues.push(
          `Verification run journal line ${terminal.lineNumber}: terminal record for run ${JSON.stringify(runId)} has endTime ${terminal.record.endTime} before the started record time ${started.record.time} (line ${started.lineNumber}).`,
        );
      }
      if (terminal.record.settledByRunId !== undefined && !startedByRunId.has(terminal.record.settledByRunId)) {
        issues.push(
          `Verification run journal line ${terminal.lineNumber}: terminal record for run ${JSON.stringify(runId)} references settledByRunId ${JSON.stringify(terminal.record.settledByRunId)}, which has no started record anywhere in the journal.`,
        );
      }
    }
    if (terminals.length > 1) {
      const outcomes = [...new Set(terminals.map((terminal) => terminal.record.outcome))];
      const conflict = outcomes.length > 1 ? ` with conflicting outcomes (${outcomes.join(", ")})` : "";
      issues.push(
        `Verification run journal has duplicate terminal records for run ${JSON.stringify(runId)} (${terminals.map((terminal) => `line ${terminal.lineNumber}`).join(" and ")})${conflict}; journal integrity cannot be proven.`,
      );
    }
  }
  if (issues.length > 0) {
    throw new TaskVerificationRunJournalError(issues);
  }
}

async function appendVerificationRunRecordUnlocked(
  rootDirectory: string,
  record: VerificationRunRecord,
  createGuardian = false,
): Promise<void> {
  const line = `${JSON.stringify(record)}\n`;
  await withLifecyclePublication(rootDirectory, "task verify journal append", async () => {
    const path = await resolveContainedAgenticPath(rootDirectory, VERIFICATION_RUNS_PATH, "file");
    await mkdir(dirname(path), { recursive: true });
    if (createGuardian) {
      await createVerificationGuardianJournal(rootDirectory, record.runId);
    }
    await appendFile(path, line, "utf8");
  });
}

function withVerificationRunJournalLock<T>(
  rootDirectory: string,
  command: string,
  publish: () => Promise<T>,
): Promise<T> {
  return withLifecycleAdmission(rootDirectory, async () => {
    await resolveContainedAgenticPath(rootDirectory, VERIFICATION_RUNS_LOCK_PATH, "file");
    return withLocalMutationLock({
      path: join(rootDirectory, VERIFICATION_RUNS_LOCK_PATH),
      kind: "verification-runs-append",
      command,
      timeoutMs: 10_000,
    }, publish);
  });
}

export async function appendVerificationRunRecord(
  rootDirectory: string,
  input: AppendVerificationRunInput,
): Promise<VerificationRunRecord> {
  const record = normalizeVerificationRunRecord({
    schema: 1,
    ...input,
    time: input.time ?? new Date().toISOString(),
  });
  await withVerificationRunJournalLock(rootDirectory, "task verify journal append", async () => {
    if (record.event === "terminal") {
      const existing = await readVerificationRunRecords(rootDirectory, record.taskId);
      const prior = existing.find((entry) => entry.event === "terminal" && entry.runId === record.runId);
      if (prior !== undefined) {
        throw new TaskVerificationRunConflictError(
          record.runId,
          `already has a terminal record (outcome ${prior.outcome} recorded at ${prior.endTime}); refusing to append a duplicate terminal`,
        );
      }
    }
    await appendVerificationRunRecordUnlocked(rootDirectory, record);
  });
  return record;
}

export async function readVerificationRunRecords(
  rootDirectory: string,
  taskId?: string,
): Promise<VerificationRunRecord[]> {
  await resolveContainedAgenticPath(rootDirectory, VERIFICATION_RUNS_PATH, "file");
  const path = join(rootDirectory, VERIFICATION_RUNS_PATH);
  let content: string;
  try {
    content = await readVerificationRunJournalBytes(path);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const records = parseVerificationRunJournal(content);
  return taskId === undefined ? records : records.filter((record) => record.taskId === taskId);
}

function parseVerificationRunJournal(content: string): VerificationRunRecord[] {
  if (Buffer.byteLength(content, "utf8") > MAX_VERIFICATION_RUN_JOURNAL_BYTES) {
    throw new TaskVerificationRunJournalError(["Verification run journal exceeds its byte safety bound."]);
  }
  const lines = content.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const records: VerificationRunRecord[] = [];
  const entries: VerificationRunJournalEntry[] = [];
  for (const [index, line] of lines.entries()) {
    if (records.length >= MAX_VERIFICATION_RUN_RECORDS) {
      throw new TaskVerificationRunJournalError([
        `Verification run journal exceeds the ${MAX_VERIFICATION_RUN_RECORDS}-record safety bound at line ${index + 1}; refusing to read or settle.`,
      ]);
    }
    if (line.trim() === "") {
      throw new TaskVerificationRunFormatError([`Verification run journal line ${index + 1} must be valid JSON.`]);
    }
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new TaskVerificationRunFormatError([`Verification run journal line ${index + 1} must be valid JSON (${detail}).`]);
    }
    const record = normalizeVerificationRunRecord(value, index + 1);
    records.push(record);
    entries.push({ record, lineNumber: index + 1 });
  }
  validateVerificationRunJournalStructure(entries);
  return records;
}

export async function readPreservationVerificationRuns(
  rootDirectory: string,
  selectedRoot: string,
  discovery: LifecycleSourceDiscovery,
): Promise<VerificationRunRecord[]> {
  const result = await readLifecycleTextFiles(rootDirectory, VERIFICATION_RUNS_PATH, undefined, discovery);
  if (!result.complete) throw new Error("Verification run journal inventory is incomplete.");
  const identities = new Map<string, string>();
  const tasks = new Map<string, string>();
  let selected: VerificationRunRecord[] = [];
  for (const file of result.files) {
    const records = parseVerificationRunJournal(file.content);
    for (const record of records) {
      const key = JSON.stringify([record.runId, record.event]);
      const value = JSON.stringify(record);
      const prior = identities.get(key);
      const taskId = tasks.get(record.runId);
      if ((prior !== undefined && prior !== value) || (taskId !== undefined && taskId !== record.taskId)) {
        throw new Error("Conflicting verification run identities across lifecycle sources.");
      }
      identities.set(key, value);
      tasks.set(record.runId, record.taskId);
    }
    if (file.source.root === selectedRoot && !file.source.preserved) selected = records;
  }
  return selected;
}

interface SettleVerificationRunOptions {
  now: () => Date;
  livenessOf: (pid: number) => ProcessLiveness;
  identityOf: (pid: number) => Promise<string | undefined>;
  excludeRunId?: string;
  rebootRunId?: string;
  epochRecovery?: VerificationRunRecord;
}

async function settleVerificationRunRecordsUnlocked(
  rootDirectory: string,
  taskId: string,
  recoveryRunId: string,
  options: SettleVerificationRunOptions,
): Promise<VerificationRunSettlement> {
  const { now, livenessOf, identityOf, excludeRunId } = options;
  const records = await readVerificationRunRecords(rootDirectory, taskId);
  const settledByRunId = new Set(
    records.filter((record) => record.event === "terminal").map((record) => record.runId),
  );
  const startedRecords = records.filter((record) => record.event === "started");
  const seenStarted = new Set<string>();
  for (const record of startedRecords) {
    if (seenStarted.has(record.runId)) {
      throw new TaskVerificationRunFormatError([
        `Verification run journal contains duplicate started records for run ${record.runId}; journal integrity cannot be proven.`,
      ]);
    }
    seenStarted.add(record.runId);
  }
  const candidates = startedRecords.filter(
    (record) => !settledByRunId.has(record.runId) && record.runId !== excludeRunId
      && (options.rebootRunId === undefined || options.rebootRunId === record.runId),
  );

  const settled: VerificationRunRecord[] = [];
  const unsettled: VerificationRunSettlement["unsettled"] = [];
  const diagnostics: string[] = [];

  try {
    const evidenceRecords = await readTaskEvidence(rootDirectory, taskId);
    const orphanedEvidence = evidenceRecords.filter(
      (record) => seenStarted.has(record.runId) && !settledByRunId.has(record.runId),
    );
    if (orphanedEvidence.length > 0) {
      const listed = orphanedEvidence
        .map((record) => `${record.id} (run ${record.runId})`)
        .join(", ");
      diagnostics.push(`Verification evidence appended without a terminal run event: ${listed}; the records remain bound to their recorded candidate, and recovery run ${recoveryRunId} settles the owning runs as interrupted when process liveness is proven.`);
    }
  } catch (error: unknown) {
    diagnostics.push(`Orphan verification-evidence check skipped: ${error instanceof Error ? error.message : String(error)}`);
  }

  for (const record of candidates) {
    let liveness = livenessOf(record.process.pid);
    let reason: string | undefined;
    if (liveness === "uncertain") {
      unsettled.push({ runId: record.runId, reason: "process liveness is unavailable" });
      diagnostics.push(`Verification run ${record.runId} (PID ${record.process.pid}) left unsettled: process liveness is unavailable; interruption cannot be proven.`);
      continue;
    }
    if (liveness === "alive") {
      const observed = record.process.pid === process.pid
        ? PROCESS_START
        : await identityOf(record.process.pid);
      if (observed === undefined) {
        const rechecked = livenessOf(record.process.pid);
        if (rechecked !== "dead") {
          unsettled.push({ runId: record.runId, reason: "process is running but start identity is unavailable" });
          diagnostics.push(`Verification run ${record.runId} (PID ${record.process.pid}) left unsettled: the process is running but its start identity is unavailable; interruption cannot be proven.`);
          continue;
        }
        liveness = "dead";
      } else if (sameProcessStart(record.process.processStart, observed)) {
        unsettled.push({ runId: record.runId, reason: "recorded process is still running with a matching start identity" });
        diagnostics.push(`Verification run ${record.runId} (PID ${record.process.pid}) is still in progress; left unsettled.`);
        continue;
      } else {
        reason = `recorded process PID ${record.process.pid} (start ${record.process.processStart}) no longer matches the running process (start ${observed}); PID reuse proves the recorded verification process ended`;
      }
    }
    if (liveness === "dead") {
      const confirmed = livenessOf(record.process.pid);
      if (confirmed !== "dead") {
        unsettled.push({ runId: record.runId, reason: "process liveness readings are inconsistent; interruption cannot be proven" });
        diagnostics.push(`Verification run ${record.runId} (PID ${record.process.pid}) left unsettled: liveness readings are inconsistent (latest reading: ${confirmed}); interruption cannot be proven.`);
        continue;
      }
      if (reason === undefined) {
        reason = `verification process PID ${record.process.pid} (start ${record.process.processStart}) is no longer running`;
      }
    }
    const guarded = options.rebootRunId
      ? await inspectVerificationReboot(rootDirectory, record.runId, record.time, record.process)
      : await inspectVerificationGuardians(rootDirectory, record.runId, record.linuxGuarded);
    if (guarded) {
      unsettled.push({ runId: record.runId, reason: guarded, linuxContainmentUnresolved: true });
      diagnostics.push(`Verification run ${record.runId} left unsettled: ${guarded}.`);
      continue;
    }
    if (options.epochRecovery && !await (await import("./index.js")).provesRebootPredecessor(rootDirectory, record, options.epochRecovery)) {
      throw new Error("Reboot recovery epoch changed during inspection.");
    }
    if (options.rebootRunId) reason += "; local reboot confirmed by system journal";
    const terminalTime = now().toISOString();
    const terminal = normalizeVerificationRunRecord({
      schema: 1,
      event: "terminal",
      time: terminalTime,
      taskId: record.taskId,
      runId: record.runId,
      owner: record.owner,
      ...(record.agent ? { agent: record.agent } : {}),
      process: record.process,
      ...(record.checkout ? { checkout: record.checkout } : {}),
      outcome: "interrupted",
      endTime: terminalTime,
      reason: `${reason}; classified interrupted by recovery run ${recoveryRunId}`,
      settledByRunId: recoveryRunId,
    });
    await appendVerificationRunRecordUnlocked(rootDirectory, terminal);
    settled.push(terminal);
    diagnostics.push(`Verification run ${record.runId} classified interrupted: ${reason}.`);
  }

  return { settled, unsettled, diagnostics };
}

export async function settleInterruptedVerificationRuns(
  rootDirectory: string,
  taskId: string,
  recoveryRunId: string,
  runtime: VerificationRunRecoveryRuntime = {},
): Promise<VerificationRunSettlement> {
  return withVerificationRunJournalLock(rootDirectory, "task verify journal settle", async () => settleVerificationRunRecordsUnlocked(rootDirectory, taskId, recoveryRunId, {
    now: runtime.now ?? (() => new Date()),
    livenessOf: runtime.processLiveness ?? defaultProcessLiveness,
    identityOf: runtime.processStartIdentity ?? defaultProcessStartIdentity,
  }));
}

export interface StartVerificationRunInput {
  taskId: string;
  runId: string;
  owner: string;
  agent?: VerificationRunAgentIdentity;
  process: VerificationRunProcessIdentity;
  checkout?: VerificationRunCheckout;
  linuxGuarded?: true;
  rebootRunId?: string;
  time?: string;
}

export interface VerificationRunStart extends VerificationRunSettlement {
  record: VerificationRunRecord;
}

export async function startVerificationRun(
  rootDirectory: string,
  input: StartVerificationRunInput,
  runtime: VerificationRunRecoveryRuntime = {},
): Promise<VerificationRunStart> {
  return withVerificationRunJournalLock(rootDirectory, "task verify journal start", async () => {
    const history = await readVerificationRunRecords(rootDirectory);
    const record = normalizeVerificationRunRecord({
      schema: 1,
      event: "started",
      time: input.time ?? (runtime.now ?? (() => new Date()))().toISOString(),
      taskId: input.taskId,
      runId: input.runId,
      owner: input.owner,
      ...(input.agent ? { agent: input.agent } : {}),
      process: input.process,
      ...(input.checkout ? { checkout: input.checkout } : {}),
      ...(input.linuxGuarded ? { linuxGuarded: true } : {}),
    });
    let epochRecovery: VerificationRunRecord | undefined;
    if (input.rebootRunId !== undefined) {
      const target = history.filter(row => row.runId === input.rebootRunId);
      const prior = target[0];
      const issued = Number(/^verify-([1-9]\d{12})-[a-z0-9]{1,6}$/.exec(input.rebootRunId)?.[1]);
      if (target.length !== 1 || prior?.taskId !== input.taskId || prior.event !== "started" || !prior.linuxGuarded
        || input.linuxGuarded || !input.owner || input.owner === "none" || prior.owner !== input.owner
        || input.agent?.id !== input.owner || prior.agent?.id !== input.owner
        || prior.agent.developer !== input.agent.developer || prior.agent.platform !== input.agent.platform
        || prior.agent.model !== input.agent.model || prior.process.pid < 2 || prior.process.pid >= 4194304
        || [prior.time, prior.process.processStart].some(value => value.length !== 24 || new Date(value).toISOString() !== value)
        || !(Date.parse(prior.process.processStart) <= issued && issued <= Date.parse(prior.time))
        || prior.checkout?.repository !== "git" || input.checkout?.repository !== "git"
        || !prior.checkout.baselineId || !input.checkout.baselineId) {
        throw new Error("Reboot recovery requires a pending guarded run by this owner on this task baseline.");
      }
      if (prior.checkout.baselineId !== input.checkout.baselineId) {
        const { provesRebootPredecessor } = await import("./index.js");
        if (!await provesRebootPredecessor(rootDirectory, prior, record)) {
          throw new Error("Reboot recovery requires a pending guarded run on this baseline or its proven direct predecessor.");
        }
        epochRecovery = record;
      }
      // A crash can leave a parseable JSON value without its line ending.
      // Appending there would corrupt the original observation. Refuse
      // duplicate keys, noncanonical bytes and incomplete records up front.
      const path = await resolveContainedAgenticPath(rootDirectory, VERIFICATION_RUNS_PATH, "file");
      const bytes = await readVerificationRunJournalBytes(path);
      const starts = history.filter(row => row.event === "started");
      if (bytes !== history.map(row => JSON.stringify(row) + "\n").join("")
        || bytes.includes("\uFFFD") || (await lstat(path)).nlink !== 1
        || new Set(starts.map(row => row.runId)).size !== starts.length
        || history.some(row => row.runId === record.runId)) {
        throw new Error("Reboot recovery requires a complete canonical verification journal.");
      }
      // One new start, the previous interruption and the file-only terminal.
      // Reserve extra space for bounded terminal metadata and escaped reasons.
      const needed = 2 * Buffer.byteLength(JSON.stringify(record)) + Buffer.byteLength(JSON.stringify(prior)) + 8192;
      if (history.length + 3 > MAX_VERIFICATION_RUN_RECORDS
        || Buffer.byteLength(bytes) + needed > MAX_VERIFICATION_RUN_JOURNAL_BYTES) {
        throw new Error("Insufficient verification journal capacity for reboot recovery.");
      }
    }
    await appendVerificationRunRecordUnlocked(rootDirectory, record, input.linuxGuarded);
    const settlement = await settleVerificationRunRecordsUnlocked(rootDirectory, input.taskId, input.runId, {
      now: runtime.now ?? (() => new Date()),
      livenessOf: runtime.processLiveness ?? defaultProcessLiveness,
      identityOf: runtime.processStartIdentity ?? defaultProcessStartIdentity,
      excludeRunId: input.runId,
      rebootRunId: input.rebootRunId, epochRecovery,
    });
    return { record, ...settlement };
  });
}
