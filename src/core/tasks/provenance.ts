import { renderScopeAttribution } from "./attribution.js";
import { historicalCompletionFormats, type HistoricalCompletionFormat } from "./completion-format.js";
import type { TaskDiagnosticSnapshot } from "./diagnostics.js";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  listAgents,
  readRunLog,
  type RegisteredAgent,
  type RunLogEvent,
} from "../agents/index.js";
import {
  captureTaskCompletionCandidate,
} from "./gate.js";
import {
  readTaskBaselineDiagnostics,
  readTaskBaselineHistory,
  type TaskScopeAttribution,
} from "./index.js";
import {
  compareTaskEvidenceFreshness,
  readTaskEvidenceWithSources,
  type TaskEvidenceCandidateSubject,
  type TaskEvidenceFreshness,
  type TaskEvidenceRecord,
  type TaskEvidenceSubject,
} from "./evidence.js";
import { isSafeRunId } from "../work/contract.js";
import { observedExecFile } from "../perf/index.js";
import { lifecycleGitArgs, lifecycleGitEnvironment, rejectGitAuthorityOverrides } from "../repository/lifecycle-sources.js";
import { readActiveWorkerSession } from "../work/session.js";
import { listWorkspaceStatuses, type WorkspaceStatusEntry } from "../workspaces/index.js";

const MAX_COMMITS = 64;
const MAX_DIFF_FILES = 256;
const MAX_RUNS = 128;
const MAX_WORKER_RUNS = 128;
const MAX_EVIDENCE_RECORDS = 512;
const MAX_SUPERSEDED_BY = 16;
const SUPERSESSION_WINDOW = 64;

export interface TaskProvenanceBaseline {
  baselineId: string;
  repository: "git" | "none";
  headSha?: string;
  time: string;
  taskFile: string;
  dirtyFiles: string[];
  bookkeepingPaths: string[];
  epochId?: string;
  predecessorBaselineId?: string;
  predecessorEpochId?: string;
  epochReason?: string;
  carriedForwardFiles?: string[];
  carriedForwardCandidateId?: string;
}

export interface TaskProvenanceEpoch {
  epochId: string;
  baselineId: string;
  predecessorBaselineId?: string;
  predecessorEpochId?: string;
  reason: string;
  headSha?: string;
  carriedForwardFiles: string[];
  carriedForwardCandidateId?: string;
  current: boolean;
}

export interface TaskProvenanceCommit {
  sha: string;
  time: string;
  author: string;
  subject: string;
}

export interface TaskProvenanceDiffFile {
  status: string;
  path: string;
}

export interface TaskProvenanceRun {
  time: string;
  event: RunLogEvent["event"];
  runId?: string;
  task?: string;
  agent: string;
  developer: string;
  platform: string;
  model: string;
  state?: RunLogEvent["state"];
  durationSec?: number;
  outcome: RunLogEvent["outcome"];
  reason?: string;
}

export interface TaskProvenanceParticipant {
  agent: string;
  developer: string;
  platform: string;
  model: string;
  runIds: string[];
  evidenceIds: string[];
}

export interface TaskRepositoryActivity {
  commits: TaskProvenanceCommit[];
  diffFiles: TaskProvenanceDiffFile[];
}

export interface TaskProvenanceEvidence extends TaskEvidenceRecord {
  freshness: TaskEvidenceFreshness;
  freshnessReason: string;
  freshnessAtDecision: TaskEvidenceFreshness | "not-selected";
  supersededBy: string[];
}

export interface TaskProvenanceCompletion {
  evidenceId: string;
  runId: string;
  time: string;
  result: TaskEvidenceRecord["result"];
  subject: TaskEvidenceSubject;
  evidenceSet: string[];
  currentFreshness: TaskEvidenceFreshness;
  currentFreshnessReason: string;
}

export interface TaskProvenanceWorkerRun {
  runId: string;
  role: string;
  agent: string;
  activated: boolean;
  issuedSubject: TaskEvidenceCandidateSubject;
  outputSubject?: TaskEvidenceCandidateSubject;
  status: "unactivated" | "pending" | "completed" | "failed" | "changes_requested";
  evidenceId?: string;
}

export interface TaskProvenance {
  taskId: string;
  taskPath: string;
  currentSubject: TaskEvidenceCandidateSubject;
  changedFiles: string[];
  baseline?: TaskProvenanceBaseline;
  epochs: TaskProvenanceEpoch[];
  taskAttributedFiles: string[];
  scopeAttribution?: TaskScopeAttribution;
  repositoryActivity: TaskRepositoryActivity;
  /** Backward-compatible aliases for repositoryActivity. */
  commits: TaskProvenanceCommit[];
  diffFiles: TaskProvenanceDiffFile[];
  participants: TaskProvenanceParticipant[];
  runs: TaskProvenanceRun[];
  workerRuns: TaskProvenanceWorkerRun[];
  /** Bounded managed-worktree bindings for this task; no absolute paths. */
  workspaces: WorkspaceStatusEntry[];
  evidence: TaskProvenanceEvidence[];
  completion?: TaskProvenanceCompletion;
  completionFormat?: HistoricalCompletionFormat;
  diagnostics: string[];
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "");
}

function capText(value: string, maxLength: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function provenanceRun(event: RunLogEvent): TaskProvenanceRun {
  return {
    time: event.time,
    event: event.event,
    ...(event.runId ? { runId: event.runId } : {}),
    ...(event.task ? { task: event.task } : {}),
    agent: event.agent,
    developer: event.developer,
    platform: event.platform,
    model: event.model,
    ...(event.state ? { state: event.state } : {}),
    ...(event.durationSec === undefined ? {} : { durationSec: event.durationSec }),
    outcome: event.outcome,
    ...(event.reason ? { reason: event.reason } : {}),
  };
}

async function gitLines(rootDirectory: string, args: string[], diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<string[] | undefined> {
  const load = async () => {
    try {
      rejectGitAuthorityOverrides(diagnosticSnapshot !== undefined);
      const result = await observedExecFile("git", lifecycleGitArgs(args), {
        cwd: rootDirectory,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        env: lifecycleGitEnvironment(),
      });
      return result.stdout.split(/\r?\n/).filter((line) => line.length > 0);
    } catch {
      return undefined;
    }
  };
  return diagnosticSnapshot
    ? diagnosticSnapshot.memo(rootDirectory, `provenance-git-lines:${JSON.stringify(args)}`, load)
    : load();
}

function parseCommits(lines: readonly string[] | undefined): TaskProvenanceCommit[] {
  if (!lines) return [];
  return lines.slice(0, MAX_COMMITS).flatMap((line) => {
    const [sha, time, author, ...subjectParts] = line.split("\t");
    if (!sha || !time || !author || subjectParts.length === 0) return [];
    return [{
      sha: capText(sha, 160),
      time: capText(time, 40),
      author: capText(author, 160),
      subject: capText(subjectParts.join("\t"), 240),
    }];
  });
}

function parseDiff(lines: readonly string[] | undefined): TaskProvenanceDiffFile[] {
  if (!lines) return [];
  const files = lines.flatMap((line) => {
    const parts = line.split("\t");
    if (parts.length < 2) return [];
    return [{ status: capText(parts[0], 20), path: normalizePath(capText(parts.slice(1).join(" -> "), 320)) }];
  });
  const unique = new Map<string, TaskProvenanceDiffFile>();
  for (const file of files) unique.set(`${file.status}:${file.path}`, file);
  return [...unique.values()].sort((left, right) => left.path.localeCompare(right.path) || left.status.localeCompare(right.status)).slice(0, MAX_DIFF_FILES);
}

function parseStatus(lines: readonly string[] | undefined): TaskProvenanceDiffFile[] {
  if (!lines) return [];
  return lines.flatMap((line) => {
    if (line.length < 4) return [];
    return [{ status: capText(line.slice(0, 2), 20), path: normalizePath(capText(line.slice(3), 320)) }];
  });
}

function evidenceKey(record: TaskEvidenceRecord): string {
  if (record.type === "completion") return "completion";
  return `${record.type}:${record.checkId ?? ""}`;
}

function completionRecord(records: readonly TaskEvidenceRecord[]): TaskEvidenceRecord | undefined {
  return [...records].reverse().find((record) => record.type === "completion");
}

/**
 * Supersession is a bounded recent-window projection. The previous
 * implementation scanned the entire remaining evidence array for every record,
 * which is quadratic in the number of records and could exhaust memory on large
 * merged journals. Only the most recent same-key records can supersede an older
 * record, so a bounded per-key window preserves the meaningful relationship
 * while keeping the work linear.
 */
function evidenceWithProvenance(
  records: readonly TaskEvidenceRecord[],
  currentSubject: TaskEvidenceCandidateSubject,
  completion: TaskEvidenceRecord | undefined,
): { evidence: TaskProvenanceEvidence[]; diagnostics: string[] } {
  const diagnostics: string[] = [];
  const supersessions = new Array<string[]>(records.length);
  const recentByKey = new Map<string, { id: string; candidateId: string }[]>();
  let capHit = false;
  let windowHit = false;
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index]!;
    const key = evidenceKey(record);
    const recent = recentByKey.get(key) ?? [];
    const supersededBy: string[] = [];
    for (const later of recent) {
      if (later.candidateId === record.subject.candidateId) continue;
      if (supersededBy.length >= MAX_SUPERSEDED_BY) {
        capHit = true;
        break;
      }
      supersededBy.push(later.id);
    }
    supersessions[index] = supersededBy;
    recent.unshift({ id: record.id, candidateId: record.subject.candidateId });
    if (recent.length > SUPERSESSION_WINDOW) {
      windowHit = true;
      recent.pop();
    }
    recentByKey.set(key, recent);
  }
  if (capHit) diagnostics.push(`Evidence supersession is bounded to ${MAX_SUPERSEDED_BY} superseding records per item; further links are omitted.`);
  if (windowHit) diagnostics.push(`Evidence supersession window is bounded to ${SUPERSESSION_WINDOW} recent records per evidence key; older links are omitted.`);
  const evidence: TaskProvenanceEvidence[] = records.map((record, index) => {
    const freshness = compareTaskEvidenceFreshness(record, currentSubject);
    const decisionFreshness = completion?.evidenceSet?.includes(record.id)
      ? compareTaskEvidenceFreshness(record, completion.subject)
      : undefined;
    return {
      ...record,
      freshness: freshness.freshness,
      freshnessReason: freshness.reason,
      freshnessAtDecision: decisionFreshness?.freshness ?? "not-selected",
      supersededBy: supersessions[index] ?? [],
    };
  });
  return { evidence, diagnostics };
}

function workerSubject(value: unknown, taskId: string): TaskEvidenceCandidateSubject | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  if (
    (raw.taskId !== undefined && raw.taskId !== taskId)
    || (raw.repository !== "git" && raw.repository !== "none")
    || typeof raw.baselineId !== "string"
    || typeof raw.candidateId !== "string"
    || typeof raw.worktreeId !== "string"
    || (raw.headSha !== undefined && typeof raw.headSha !== "string")
  ) return undefined;
  return {
    taskId,
    repository: raw.repository,
    ...(raw.headSha === undefined ? {} : { headSha: raw.headSha }),
    baselineId: raw.baselineId,
    candidateId: raw.candidateId,
    worktreeId: raw.worktreeId,
  };
}

function workerStatus(record: TaskEvidenceRecord | undefined): TaskProvenanceWorkerRun["status"] {
  if (!record) return "pending";
  if (record.workerStatus === "completed") return "completed";
  if (record.workerStatus === "changes_requested") return "changes_requested";
  if (record.workerStatus === "failed") return "failed";
  if (record.result === "pass") return "completed";
  if (record.result === "changes_requested") return "changes_requested";
  return "failed";
}

async function readWorkerRuns(
  rootDirectory: string,
  taskId: string,
  records: readonly TaskEvidenceRecord[],
  diagnostics: string[],
): Promise<TaskProvenanceWorkerRun[]> {
  const taskDirectory = join(rootDirectory, ".agentic/sessions/work", taskId);
  let entries: string[];
  try {
    entries = (await readdir(taskDirectory, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return [];
    diagnostics.push(`Worker-run provenance unavailable for ${taskId}: ${error instanceof Error ? error.message : String(error)}.`);
    return [];
  }
  if (entries.length > MAX_WORKER_RUNS) {
    diagnostics.push(`Worker-run provenance truncated at ${MAX_WORKER_RUNS} runs for ${taskId}.`);
  }
  const workerRuns: TaskProvenanceWorkerRun[] = [];
  for (const runId of entries.slice(0, MAX_WORKER_RUNS)) {
    if (!isSafeRunId(runId)) {
      diagnostics.push(`Worker-run provenance ignored unsafe run directory ${taskId}/${runId}.`);
      continue;
    }
    let raw: Record<string, unknown>;
    try {
      const value: unknown = JSON.parse(await readFile(join(taskDirectory, runId, "metadata.json"), "utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("metadata is not an object");
      raw = value as Record<string, unknown>;
    } catch (error: unknown) {
      diagnostics.push(`Worker-run provenance ignored malformed metadata for ${taskId}/${runId}: ${error instanceof Error ? error.message : String(error)}.`);
      continue;
    }
    const issuedSubject = workerSubject(raw.issuedSubject, taskId);
    if (
      raw.protocol !== "apk-worker-v1"
      || raw.taskId !== taskId
      || raw.runId !== runId
      || typeof raw.owner !== "string"
      || typeof raw.role !== "string"
      || issuedSubject === undefined
    ) {
      diagnostics.push(`Worker-run provenance ignored malformed metadata identity for ${taskId}/${runId}.`);
      continue;
    }
    const evidence = [...records].reverse().find((record) => (
      record.runId === runId
      && (record.workerProtocol === "apk-worker-v1" || record.type === "review")
    ));
    let activated = false;
    try {
      await readActiveWorkerSession(rootDirectory, taskId, runId);
      activated = true;
    } catch (error: unknown) {
      diagnostics.push(`Worker run ${taskId}/${runId} is unactivated: ${error instanceof Error ? error.message : String(error)}.`);
    }
    const outputSubject = evidence ? workerSubject(evidence.subject, taskId) : undefined;
    if (evidence && outputSubject === undefined) {
      diagnostics.push(`Worker-run provenance found malformed output subject for ${taskId}/${runId}.`);
    }
    if (!evidence) {
      diagnostics.push(`Worker run ${taskId}/${runId} has no matching evidence; status is pending.`);
    }
    workerRuns.push({
      runId,
      role: raw.role,
      agent: evidence?.agent ?? raw.owner,
      activated,
      issuedSubject,
      ...(outputSubject ? { outputSubject } : {}),
      status: activated ? workerStatus(evidence) : "unactivated",
      ...(evidence ? { evidenceId: evidence.id } : {}),
    });
  }
  return workerRuns;
}

function participantRecords(
  agents: readonly RegisteredAgent[],
  runs: readonly TaskProvenanceRun[],
  workerRuns: readonly TaskProvenanceWorkerRun[],
  evidence: readonly TaskProvenanceEvidence[],
): TaskProvenanceParticipant[] {
  const ids = new Set([
    ...runs.map((run) => run.agent),
    ...workerRuns.map((run) => run.agent),
    ...evidence.map((record) => record.agent),
  ]);
  const agentMap = new Map(agents.map((agent) => [agent.id, agent]));
  return [...ids].sort().map((agentId) => {
    const agent = agentMap.get(agentId);
    return {
      agent: agentId,
      developer: agent?.developer ?? "unknown",
      platform: agent?.platform ?? "unknown",
      model: agent?.model ?? "unknown",
      runIds: [...new Set([
        ...runs.filter((run) => run.agent === agentId && run.runId).map((run) => run.runId!),
        ...workerRuns.filter((run) => run.agent === agentId).map((run) => run.runId),
        ...evidence.filter((record) => record.agent === agentId).map((record) => record.runId),
      ])].sort(),
      evidenceIds: evidence.filter((record) => record.agent === agentId).map((record) => record.id),
    };
  });
}

function renderBaseline(baseline: TaskProvenanceBaseline | undefined): string {
  if (!baseline) return "Baseline: none";
  return [
    `Baseline: ${baseline.baselineId}`,
    `Baseline HEAD: ${baseline.headSha ?? "none"}`,
    `Baseline repository: ${baseline.repository}`,
    `Baseline dirty files: ${baseline.dirtyFiles.length}`,
    ...(baseline.epochId ? [`Baseline epoch: ${baseline.epochId}`] : []),
    ...(baseline.predecessorBaselineId ? [`Epoch predecessor: ${baseline.predecessorBaselineId}`] : []),
    ...(baseline.carriedForwardFiles ? [`Epoch carried paths: ${baseline.carriedForwardFiles.length}`] : []),
  ].join("\n");
}

export async function buildTaskProvenance(
  rootDirectory: string,
  taskDirectory: string,
  taskId: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<TaskProvenance> {
  const candidate = await captureTaskCompletionCandidate({
    rootDirectory,
    taskDirectory,
    taskId,
    diagnosticSnapshot,
  });
  const baselineHistory = await readTaskBaselineHistory(rootDirectory, taskId, diagnosticSnapshot);
  const evidenceRead = await readTaskEvidenceWithSources(rootDirectory, taskId, diagnosticSnapshot);
  const allRecords = evidenceRead.records;
  const completionFormat = candidate.task.state === "done"
    ? historicalCompletionFormats([taskId], allRecords, evidenceRead.complete).get(taskId)
    : undefined;
  const records = allRecords.slice(-MAX_EVIDENCE_RECORDS);
  const completion = completionRecord(allRecords);
  const provenanceEvidence = evidenceWithProvenance(records, candidate.subject, completion);
  const evidence = provenanceEvidence.evidence;
  const rawRuns = (await readRunLog(rootDirectory, diagnosticSnapshot)).filter((run) => run.task === taskId);
  const runs = rawRuns.slice(-MAX_RUNS).map(provenanceRun);
  const runIds = new Set(runs.map((run) => run.runId).filter((runId): runId is string => Boolean(runId)));
  const syntheticRuns = evidence
    .filter((record) => !runIds.has(record.runId))
    .map((record): TaskProvenanceRun => ({
      time: record.time,
      event: record.type === "review" || record.type === "human-decision" ? "review" : record.type === "completion" ? "done" : record.type === "dogfood" ? "work" : "verify",
      runId: record.runId,
      task: record.taskId,
      agent: record.agent,
      developer: "unknown",
      platform: "unknown",
      model: "unknown",
      outcome: record.result === "pass" ? "ok" : "error",
      reason: record.type === "human-decision"
        ? `human decision ${record.decision} actor=${record.actor} (${record.trustModel})`
        : record.type === "outcome"
          ? `outcome ${record.outcome ?? "unknown"} accepted-evidence=${record.evidenceSet?.join(",") ?? "none"}`
          : `evidence ${record.type}`,
    }));
  const allRuns = [...runs, ...syntheticRuns]
    .sort((left, right) => left.time.localeCompare(right.time) || left.runId?.localeCompare(right.runId ?? "") || 0)
    .slice(-MAX_RUNS);

  const baseline = candidate.baseline
    ? {
      baselineId: candidate.baseline.baselineId,
      repository: candidate.baseline.repository,
      ...(candidate.baseline.headSha ? { headSha: candidate.baseline.headSha } : {}),
      time: candidate.baseline.time,
      taskFile: candidate.baseline.taskFile,
      dirtyFiles: Object.keys(candidate.baseline.dirtyFiles).sort(),
      bookkeepingPaths: [...candidate.baseline.bookkeepingPaths].sort(),
      ...(candidate.baseline.epochId ? { epochId: candidate.baseline.epochId } : {}),
      ...(candidate.baseline.predecessorBaselineId ? { predecessorBaselineId: candidate.baseline.predecessorBaselineId } : {}),
      ...(candidate.baseline.predecessorEpochId ? { predecessorEpochId: candidate.baseline.predecessorEpochId } : {}),
      ...(candidate.baseline.epochReason ? { epochReason: candidate.baseline.epochReason } : {}),
      ...(candidate.baseline.carriedForwardFiles ? { carriedForwardFiles: candidate.baseline.carriedForwardFiles.map(({ path }) => path).sort() } : {}),
      ...(candidate.baseline.carriedForwardCandidateId ? { carriedForwardCandidateId: candidate.baseline.carriedForwardCandidateId } : {}),
    }
    : undefined;
  const currentEpochId = candidate.baseline?.epochId;
  const epochs = baselineHistory
    .filter((record) => record.phase === "epoch" && record.epochId)
    .map((record): TaskProvenanceEpoch => ({
      epochId: record.epochId!,
      baselineId: record.baselineId,
      ...(record.predecessorBaselineId ? { predecessorBaselineId: record.predecessorBaselineId } : {}),
      ...(record.predecessorEpochId ? { predecessorEpochId: record.predecessorEpochId } : {}),
      reason: record.epochReason ?? "unspecified",
      ...(record.headSha ? { headSha: record.headSha } : {}),
      carriedForwardFiles: (record.carriedForwardFiles ?? []).map(({ path }) => path).sort(),
      ...(record.carriedForwardCandidateId ? { carriedForwardCandidateId: record.carriedForwardCandidateId } : {}),
      current: record.epochId === currentEpochId,
    }));
  const diagnostics: string[] = [
    ...candidate.diagnostics,
    ...evidenceRead.diagnostics,
    ...(!evidenceRead.complete ? ["Lifecycle evidence source discovery was incomplete."] : []),
    ...(await readTaskBaselineDiagnostics(rootDirectory, diagnosticSnapshot)),
    ...provenanceEvidence.diagnostics,
  ];
  if (allRecords.length > records.length) {
    diagnostics.push(
      `Evidence provenance truncated to the most recent ${MAX_EVIDENCE_RECORDS} of ${allRecords.length} records.`,
    );
  }
  const workerRuns = await readWorkerRuns(rootDirectory, taskId, records, diagnostics);
  let workspaces: WorkspaceStatusEntry[] = [];
  try {
    const statusResult = diagnosticSnapshot
      ? await diagnosticSnapshot.memo(rootDirectory, "workspace-statuses", async () => {
        try {
          return { ok: true as const, value: await listWorkspaceStatuses(rootDirectory) };
        } catch (error: unknown) {
          return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
        }
      })
      : { ok: true as const, value: await listWorkspaceStatuses(rootDirectory) };
    if (!statusResult.ok) throw new Error(statusResult.error);
    workspaces = statusResult.value.filter((workspace) => workspace.taskId === taskId);
  } catch (error: unknown) {
    diagnostics.push(`Workspace provenance unavailable for ${taskId}: ${error instanceof Error ? error.message : String(error)}.`);
  }
  const commits = baseline?.headSha
    ? parseCommits(await gitLines(rootDirectory, ["log", "--no-decorate", "--format=%H%x09%aI%x09%an%x09%s", `--max-count=${MAX_COMMITS}`, `${baseline.headSha}..HEAD`], diagnosticSnapshot))
    : [];
  if (!baseline?.headSha) {
    diagnostics.push("No baseline HEAD is available; commit range is unavailable.");
  }
  const diffLines = baseline?.headSha
    ? [
      ...(await gitLines(rootDirectory, ["diff", "--name-status", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", baseline.headSha], diagnosticSnapshot) ?? []),
      ...(await gitLines(rootDirectory, ["diff", "--cached", "--name-status", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", baseline.headSha], diagnosticSnapshot) ?? []),
    ]
    : undefined;
  const statusLines = await gitLines(rootDirectory, ["status", "--short", "--untracked-files=all", "--ignore-submodules=none"], diagnosticSnapshot);
  const diffFiles = parseDiff(diffLines);
  const allDiffFiles = [...diffFiles, ...parseStatus(statusLines)];
  const uniqueDiffFiles = new Map<string, TaskProvenanceDiffFile>();
  for (const file of allDiffFiles) uniqueDiffFiles.set(`${file.status}:${file.path}`, file);
  if (!statusLines && !diffLines) diagnostics.push("Git diff/status unavailable; non-code provenance is retained without commit details.");
  const completionFreshness = completion
    ? compareTaskEvidenceFreshness(completion, candidate.subject)
    : undefined;
  const agents = await listAgents(rootDirectory, diagnosticSnapshot);

  const repositoryActivity = {
    commits,
    diffFiles: [...uniqueDiffFiles.values()]
      .sort((left, right) => left.path.localeCompare(right.path) || left.status.localeCompare(right.status))
      .slice(0, MAX_DIFF_FILES),
  };
  const taskAttributedFiles = candidate.changedFiles
    .filter((file) => !candidate.scope.outOfScopeFiles.includes(file))
    .filter((file) => !candidate.scope.forbiddenTouchedFiles.includes(file))
    .sort();

  return {
    taskId,
    taskPath: candidate.taskPath.replace(/\\/g, "/"),
    currentSubject: candidate.subject,
    changedFiles: [...candidate.changedFiles].sort(),
    ...(candidate.scope.attribution ? { scopeAttribution: candidate.scope.attribution } : {}),
    ...(baseline ? { baseline } : {}),
    epochs,
    taskAttributedFiles,
    repositoryActivity,
    commits: repositoryActivity.commits,
    diffFiles: repositoryActivity.diffFiles,
    participants: participantRecords(agents, allRuns, workerRuns, evidence),
    runs: allRuns,
    workerRuns,
    workspaces,
    evidence,
    ...(completionFormat ? { completionFormat } : {}),
    ...(completion && completionFreshness ? {
      completion: {
        evidenceId: completion.id,
        runId: completion.runId,
        time: completion.time,
        result: completion.result,
        subject: completion.subject as TaskEvidenceSubject,
        evidenceSet: [...(completion.evidenceSet ?? [])],
        currentFreshness: completionFreshness.freshness,
        currentFreshnessReason: completionFreshness.reason,
      },
    } : {}),
    diagnostics,
  };
}

export function renderTaskProvenance(provenance: TaskProvenance): string {
  const lines = [
    `Task: ${provenance.taskId}`,
    `Task path: ${provenance.taskPath}`,
    ...(provenance.completionFormat ? [`Completion format: ${provenance.completionFormat} (not a gate verdict)`] : []),
    `Current candidate: ${provenance.currentSubject.candidateId}`,
    `Current worktree: ${provenance.currentSubject.worktreeId}`,
    renderBaseline(provenance.baseline),
    ...(provenance.epochs.length > 0 ? [
      "Verification epochs:",
      ...provenance.epochs.map((epoch) => `  - ${epoch.epochId} baseline=${epoch.baselineId} current=${epoch.current ? "yes" : "no"} predecessor=${epoch.predecessorBaselineId ?? "legacy"} carried=${epoch.carriedForwardFiles.length}${epoch.reason ? ` reason=${epoch.reason}` : ""}`),
    ] : []),
    `Changed files: ${provenance.changedFiles.length > 0 ? provenance.changedFiles.join(", ") : "none"}`,
    ...renderScopeAttribution(provenance.scopeAttribution),
    "Participants:",
    ...(provenance.participants.length > 0
      ? provenance.participants.map((participant) => `  - ${participant.agent} (${participant.platform}/${participant.model}; runs=${participant.runIds.length}; evidence=${participant.evidenceIds.length})`)
      : ["  - none"]),
    "Task-attributed changed files:",
    ...(provenance.taskAttributedFiles.length > 0
      ? provenance.taskAttributedFiles.map((file) => `  - ${file}`)
      : ["  - none"]),
    "Repository activity since task baseline:",
    ...(provenance.repositoryActivity.commits.length > 0
      ? provenance.repositoryActivity.commits.map((commit) => `  - ${commit.sha} ${commit.time} ${commit.author}: ${commit.subject}`)
      : ["  - none" ]),
    "Repository diff files:",
    ...(provenance.repositoryActivity.diffFiles.length > 0
      ? provenance.repositoryActivity.diffFiles.map((file) => `  - ${file.status} ${file.path}`)
      : ["  - none"]),
    "Runs:",
    ...(provenance.runs.length > 0
      ? provenance.runs.map((run) => `  - ${run.time} ${run.event}${run.runId ? ` ${run.runId}` : ""} agent=${run.agent} ${run.platform}/${run.model} outcome=${run.outcome}`)
      : ["  - none"]),
    "Human decisions:",
    ...(provenance.evidence.filter((record) => record.type === "human-decision").length > 0
      ? provenance.evidence
        .filter((record) => record.type === "human-decision")
        .map((record) => `  - ${record.id} ${record.decision} actor=${record.actor} freshness=${record.freshness} run=${record.runId}${record.resolvedBlocker ? ` resolves=${record.resolvedBlocker}` : ""}${record.reviewBudgetGrant ? ` grant-passes=${record.reviewBudgetGrant}` : ""} trust=${record.trustModel}`)
      : ["  - none"]),
    "Worker runs:",
    ...(provenance.workerRuns.length > 0
      ? provenance.workerRuns.map((run) => `  - ${run.runId} ${run.role}: ${run.issuedSubject.candidateId} -> ${run.outputSubject?.candidateId ?? "pending"} activated=${run.activated} status=${run.status}${run.evidenceId ? ` evidence=${run.evidenceId}` : ""}`)
      : ["  - none"]),
    "Workspaces:",
    ...(provenance.workspaces.length > 0
      ? provenance.workspaces.map((workspace) => `  - ${workspace.id} state=${workspace.state} cleanup=${workspace.safeToCleanup ? "safe" : "blocked"} worktree=${workspace.worktreeId.slice(0, 16)}${workspace.runId ? ` run=${workspace.runId}` : ""}`)
      : ["  - none"]),
    "Evidence:",
    ...(provenance.evidence.length > 0
      ? provenance.evidence.map((record) => `  - ${record.id} ${record.type}=${record.result}${record.type === "outcome" ? ` outcome=${record.outcome ?? "unknown"} accepted-evidence=${record.evidenceSet?.join(",") ?? "none"}` : ""} run=${record.runId} freshness=${record.freshness} at-decision=${record.freshnessAtDecision}${record.supersededBy.length > 0 ? ` superseded-by=${record.supersededBy.join(",")}` : ""}`)
      : ["  - none"]),
    `Completion: ${provenance.completion ? `${provenance.completion.evidenceId} freshness=${provenance.completion.currentFreshness} evidence-set=${provenance.completion.evidenceSet.join(",") || "none"}` : "none"}`,
  ];
  if (provenance.diagnostics.length > 0) {
    lines.push("Diagnostics:", ...provenance.diagnostics.map((diagnostic) => `  - ${diagnostic}`));
  }
  lines.push("");
  return lines.join("\n");
}
