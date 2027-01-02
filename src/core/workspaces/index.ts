import { createHash, randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, opendir, readFile, readdir, readlink, realpath, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

import {
  isBranchSelection, planWorkspaceMutation, recheckBranchPlan, selectionFromPlan, verifyPinnedTodo,
  type BranchSelection, type BranchOptions,
} from "./branch-plan.js";
import { pendingCleanup, projectCapacity } from "./capacity.js";
import { readAuthoritativeRunLog, requireAgent } from "../agents/index.js";
import { readAgenticConfigFile } from "../config/index.js";
import { resolveContainedAgenticPath, resolveContainedRepositoryPath } from "../config/paths.js";
import { observedExecFile } from "../perf/index.js";
import { withLifecycleAdmission, withLifecyclePublication } from "../repository/lifecycle-publication.js";
import { assertLifecycleInputVersions, assertLifecycleSourceInventory, lifecycleGitArgs, lifecycleGitEnvironment, listLifecycleSources, MAX_LIFECYCLE_RECOVERY_WORKTREES, MAX_LIFECYCLE_WORKTREES, observeLifecycleInput, readMergedLifecycleJsonl, readPendingLifecycleRemoval, rejectGitAuthorityOverrides, requireCompleteGitHistory, withLifecycleRecoveryBudget } from "../repository/lifecycle-sources.js";
import { captureLifecycleSource, lifecycleSnapshotDigest, PRESERVED_LIFECYCLE_PROTOCOL, publishLifecycleSnapshot, readPreservedLifecycleSnapshots, serializePreservedLifecycle } from "../repository/lifecycle-preservation.js";
import { classifyLifecycleRemoval, publishLifecycleRemovalIntent, readLifecycleRemovalIntent, runGuardedNativeRemoval, settleLifecycleRemovalIntent, type LifecycleRemovalIntent } from "../repository/lifecycle-removal.js";
import { readTaskRecoveries } from "../tasks/claim-recovery.js";
import { readTaskEvidenceWithSources } from "../tasks/evidence.js";
import { readTaskReconciliations } from "../tasks/reconciliation.js";
import { inspectVerificationGuardians, inspectVerificationReboot, parseVerificationGuardianJournal, VERIFICATION_PROCESS_RECEIPTS } from "../tasks/verification-processes.js";
import { conditionalDependencyBlockers, evaluateTaskCompletionGate, evaluateTaskDependencyAdmission, findTaskFile, loadTaskFile, readMergedTaskBaselineHistory, readTaskBaseline, readTaskBaselineDiagnostics, type ProjectTask, type TaskState } from "../tasks/index.js";
import { normalizeVerificationRunRecord, readPreservationVerificationRuns, readVerificationRunRecords, VERIFICATION_RUNS_PATH } from "../tasks/verification-runs.js";
import { withLocalMutationLock } from "../tasks/lock.js";
import { withCommonTaskLock, type TaskCoordinationOptions } from "../tasks/common-lock.js";
import { claimTask } from "../tasks/workflow.js";
import { isSafeRunId } from "../work/contract.js";
import { resolveCanonicalRunBinding } from "../work/session.js";
import { acquireTaskReservation, branchReservationId, checkoutIdForPath, forceReleaseTaskReservation, readTaskReservation, rebindTaskReservation, reservationCheckoutBinding, resolveReservationContext, TaskReservationError, type ReservationContext } from "./reservations.js";

export const WORKSPACE_PROTOCOL = "apk-workspace-v1";
export const WORKSPACE_RECORDS_DIR = ".agentic/workspaces";
export const DEFAULT_WORKSPACE_BASE = ".apk-workspaces";
export const WORKSPACE_MARKER_FILE = "apk-workspace.json";
export const WORKSPACE_STATE_PROTOCOL = "apk-workspace-state-v1";
export const WORKSPACE_INTENT_PROTOCOL = "apk-workspace-intent-v1";
export const WORKSPACE_INTENTS_DIR = `${WORKSPACE_RECORDS_DIR}/intents`;

export const WORKSPACE_STATES = [
  "active",
  "missing",
  "unregistered",
  "foreign",
  "unsafe",
  "unknown",
  "ambiguous",
] as const;
export type WorkspaceState = (typeof WORKSPACE_STATES)[number];

export interface WorkspaceRecord {
  branchSelection?: BranchSelection;
  protocol: typeof WORKSPACE_PROTOCOL;
  id: string;
  taskId: string;
  owner?: string;
  runId?: string;
  resourceId?: string;
  branch: string;
  /** Absolute real path of the managed worktree. Runtime-only, never analytics. */
  worktreePath: string;
  /** Stable hash of the normalized absolute path. */
  worktreeId: string;
  repositoryId: string;
  baselineHeadSha?: string;
  candidateRevision?: string;
  marker: string;
  createdAt: string;
}

export interface WorkspaceMarkerFile {
  protocol: typeof WORKSPACE_PROTOCOL;
  id: string;
  taskId: string;
  runId?: string;
  resourceId?: string;
  worktreeId: string;
  marker: string;
}

/** Durable, exclusive intent published before any Git worktree mutation. */
export interface WorkspaceCreationIntent {
  branchSelection?: BranchSelection;
  protocol: typeof WORKSPACE_INTENT_PROTOCOL;
  id: string;
  taskId: string;
  owner: string;
  branch: string;
  baselineHeadSha: string;
  base: string;
  worktreePath: string;
  repositoryId: string;
  worktreeId: string;
  createdAt: string;
}

export type CreationProbe = "present" | "absent" | "unreadable";

export interface CreationFailureDiagnostic {
  intent: string;
  path: CreationProbe;
  registration: CreationProbe;
  branch: CreationProbe;
  marker: CreationProbe;
  record: CreationProbe;
  materialized: boolean;
  summary: string;
}

export interface WorkspaceStatusEntry {
  id: string;
  taskId: string;
  runId?: string;
  resourceId?: string;
  branch: string;
  worktreeId: string;
  state: WorkspaceState;
  safeToCleanup: boolean;
  reason: string;
  nextAction: string;
}

export interface WorkspacePrepareHooks {
  afterReservation?: () => void | Promise<void>;
  afterWorktree?: () => void | Promise<void>;
  afterRebind?: () => void | Promise<void>;
  afterRecord?: () => void | Promise<void>;
  afterClaim?: () => void | Promise<void>;
}

export interface CreateWorkspaceOptions extends BranchOptions {
  rootDirectory: string;
  taskId: string;
  owner: string;
  resourceId?: string;
  runId?: string;
  branch?: string;
  /** Relative directory name under the workspace base. Defaults to the id. */
  name?: string;
  baseline?: string;
  baseDirectory?: string;
  /** Internal prepare seam: allow an unclaimed todo task and do not reacquire the shared lock. */
  allowTodoTask?: boolean;
  coordinationHeld?: boolean;
  prepareHooks?: WorkspacePrepareHooks;
}

export interface PrepareWorkspaceOptions extends BranchOptions {
  rootDirectory: string;
  taskId: string;
  owner: string;
  branch?: string;
  name?: string;
  baseline?: string;
  coordination?: TaskCoordinationOptions;
  hooks?: WorkspacePrepareHooks;
}

export interface PrepareWorkspaceResult extends CreateWorkspaceResult {
  checkoutPath: string;
  claimed: boolean;
}

export interface CreateWorkspaceResult {
  record: WorkspaceRecord;
}

export interface RemoveWorkspaceOptions {
  rootDirectory: string;
  id: string;
  apply?: boolean;
  rollback?: boolean;
  expectedProof?: string;
  /** Named local branch whose tip must contain the candidate and managed branch. */
  target?: string;
}

export interface RemoveWorkspaceResult {
  proof?: CleanupProof;
  pending?: { state: string; receipt: string | null; digest?: string };
  applied: boolean;
  removed: boolean;
  state: WorkspaceState;
  reason: string;
  record?: WorkspaceRecord;
}

export class WorkspaceSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkspaceSafetyError";
  }
}

export interface GitWorktreeEntry {
  path: string;
  head?: string;
  branch?: string;
  detached: boolean;
  bare?: boolean;
  locked?: string;
  prunable?: string;
}

export function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function normalizePathCase(value: string): string {
  return process.platform === "win32" ? value.toLowerCase() : value;
}

/** Resolve a path to a real absolute path, allowing the final segments to be absent. */
async function realpathAllowMissing(path: string): Promise<string> {
  let current = resolve(path);
  const suffix: string[] = [];
  for (;;) {
    try {
      const real = await realpath(current);
      return suffix.length === 0 ? real : join(real, ...suffix.reverse());
    } catch (error: unknown) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) {
        throw error;
      }
      const parent = resolve(current, "..");
      if (parent === current) {
        throw new WorkspaceSafetyError(`Cannot resolve path: ${path}`);
      }
      suffix.push(current.slice(parent.length).replace(/^[/\\]+/, ""));
      current = parent;
    }
  }
}

function isContainedWithin(parentReal: string, childReal: string): boolean {
  const parent = normalizePathCase(resolve(parentReal));
  const child = normalizePathCase(resolve(childReal));
  if (parent === child) return false;
  const rel = relative(parent, child);
  return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel);
}

function requireSafeSegment(name: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name === "." || name === ".." || name.includes("..")) {
    throw new WorkspaceSafetyError(`Workspace name must be a single safe path segment: ${name}`);
  }
  return name;
}

export async function git(rootDirectory: string, args: readonly string[]): Promise<string> {
  rejectGitAuthorityOverrides();
  const result = await observedExecFile("git", lifecycleGitArgs(args), {
    cwd: rootDirectory,
    env: lifecycleGitEnvironment(),
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  return result.stdout;
}

async function gitError(rootDirectory: string, args: readonly string[]): Promise<string> {
  try {
    await git(rootDirectory, args);
    return "";
  } catch (error: unknown) {
    if (error && typeof error === "object" && "stderr" in error) {
      return String((error as { stderr?: unknown }).stderr ?? "").trim();
    }
    return error instanceof Error ? error.message : String(error);
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error: unknown) {
    if (
      error && typeof error === "object" && "code" in error
      && (error.code === "ENOENT" || error.code === "ENOTDIR")
    ) {
      return false;
    }
    throw error;
  }
}

export async function resolveRepositoryRoot(rootDirectory: string): Promise<string> {
  try {
    const result = await git(rootDirectory, ["rev-parse", "--show-toplevel"]);
    const root = result.trim();
    if (!root) throw new Error("empty repository root");
    return realpath(root);
  } catch (error: unknown) {
    throw new WorkspaceSafetyError(
      `Workspace operations require a Git repository with a resolvable root: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function parseGitWorktreePorcelain(output: string, nulDelimited: boolean): GitWorktreeEntry[] {
  const fields = nulDelimited ? output.split("\0") : output.split(/\r?\n/);
  const entries: GitWorktreeEntry[] = [];
  let current: Partial<GitWorktreeEntry> | undefined;
  const push = (): void => {
    if (current?.path) {
      entries.push({
        path: current.path,
        ...(current.head ? { head: current.head } : {}),
        ...(current.branch ? { branch: current.branch } : {}),
        detached: current.detached ?? false,
        ...(current.bare ? { bare: true } : {}),
        ...(current.locked ? { locked: current.locked } : {}),
        ...(current.prunable ? { prunable: current.prunable } : {}),
      });
    }
    current = undefined;
  };
  for (const raw of fields) {
    const line = nulDelimited ? raw : raw.trim();
    if (!line) {
      if (nulDelimited) push();
      continue;
    }
    if (line.startsWith("worktree ")) {
      push();
      const rawPath = line.slice("worktree ".length);
      current = { path: nulDelimited ? rawPath : rawPath.trim() };
    } else if (line.startsWith("HEAD ") && current) {
      current.head = line.slice("HEAD ".length).trim();
    } else if (line.startsWith("branch ") && current) {
      current.branch = line.slice("branch ".length).trim();
    } else if (line === "detached" && current) {
      current.detached = true;
    } else if (line === "bare" && current) {
      current.bare = true;
    } else if (line.startsWith("locked") && current) {
      current.locked = line.slice("locked".length).trim() || "locked";
    } else if (line.startsWith("prunable") && current) {
      current.prunable = line.slice("prunable".length).trim() || "prunable";
    }
  }
  push();
  return entries;
}

export async function listGitWorktrees(repoRoot: string): Promise<GitWorktreeEntry[]> {
  try {
    return parseGitWorktreePorcelain(await git(repoRoot, ["worktree", "list", "--porcelain", "-z"]), true);
  } catch {
    return parseGitWorktreePorcelain(await git(repoRoot, ["worktree", "list", "--porcelain"]), false);
  }
}

export function findWorktreeEntry(entries: readonly GitWorktreeEntry[], targetReal: string): GitWorktreeEntry | undefined {
  const normalized = normalizePathCase(resolve(targetReal));
  return entries.find((entry) => normalizePathCase(resolve(entry.path)) === normalized);
}

export async function readWorkspaceMarker(gitDir: string): Promise<WorkspaceMarkerFile | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(join(gitDir, WORKSPACE_MARKER_FILE), "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const raw = parsed as Record<string, unknown>;
    if (raw.protocol !== WORKSPACE_PROTOCOL || typeof raw.id !== "string" || typeof raw.worktreeId !== "string" || typeof raw.marker !== "string") {
      return undefined;
    }
    return raw as unknown as WorkspaceMarkerFile;
  } catch {
    return undefined;
  }
}

export async function worktreeGitDirectory(worktreePath: string): Promise<string | undefined> {
  try {
    const result = (await git(worktreePath, ["rev-parse", "--absolute-git-dir"])).trim();
    return result || undefined;
  } catch {
    return undefined;
  }
}

export function workspaceRecordPath(rootDirectory: string, id: string): string {
  return join(rootDirectory, WORKSPACE_RECORDS_DIR, `${id}.json`);
}

function validateWorkspaceId(id: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) {
    throw new WorkspaceSafetyError(`Unsafe workspace id: ${id}`);
  }
  return id;
}

export async function readWorkspaceRecord(rootDirectory: string, id: string): Promise<WorkspaceRecord> {
  validateWorkspaceId(id);
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(workspaceRecordPath(rootDirectory, id), "utf8"));
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      throw new WorkspaceSafetyError(`Workspace record not found: ${id}`);
    }
    throw new WorkspaceSafetyError(`Workspace record ${id} is unreadable: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new WorkspaceSafetyError(`Workspace record ${id} is malformed.`);
  }
  const raw = parsed as Record<string, unknown>;
  if (
    raw.protocol !== WORKSPACE_PROTOCOL
    || (raw.branchSelection !== undefined && !isBranchSelection(raw.branchSelection))
    || typeof raw.id !== "string"
    || typeof raw.taskId !== "string"
    || typeof raw.branch !== "string"
    || typeof raw.worktreePath !== "string"
    || typeof raw.worktreeId !== "string"
    || typeof raw.repositoryId !== "string"
    || typeof raw.marker !== "string"
    || typeof raw.createdAt !== "string"
  ) {
    throw new WorkspaceSafetyError(`Workspace record ${id} is malformed.`);
  }
  if (raw.id !== id) {
    throw new WorkspaceSafetyError(`Requested workspace id ${id} does not match the verified record.`);
  }
  return raw as unknown as WorkspaceRecord;
}

export async function readAllWorkspaceRecords(rootDirectory: string): Promise<{ records: WorkspaceRecord[]; malformed: string[] }> {
  const directory = join(rootDirectory, WORKSPACE_RECORDS_DIR);
  let entries: string[];
  try {
    entries = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return { records: [], malformed: [] };
    throw error;
  }
  const records: WorkspaceRecord[] = [];
  const malformed: string[] = [];
  for (const entry of entries) {
    const id = entry.replace(/\.json$/, "");
    try {
      records.push(await readWorkspaceRecord(rootDirectory, id));
    } catch {
      malformed.push(id);
    }
  }
  return { records, malformed };
}

function workspaceIntentPath(rootDirectory: string, id: string): string {
  validateWorkspaceId(id);
  return join(rootDirectory, WORKSPACE_INTENTS_DIR, `${id}.json`);
}

async function readWorkspaceIntent(rootDirectory: string, id: string): Promise<WorkspaceCreationIntent | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(workspaceIntentPath(rootDirectory, id), "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const raw = parsed as Record<string, unknown>;
    if (
      raw.protocol !== WORKSPACE_INTENT_PROTOCOL
      || (raw.branchSelection !== undefined && !isBranchSelection(raw.branchSelection))
      || raw.id !== id
      || typeof raw.taskId !== "string"
      || typeof raw.owner !== "string"
      || typeof raw.branch !== "string"
      || typeof raw.baselineHeadSha !== "string"
      || typeof raw.worktreePath !== "string"
      || typeof raw.repositoryId !== "string"
      || typeof raw.worktreeId !== "string"
    ) return undefined;
    return raw as unknown as WorkspaceCreationIntent;
  } catch {
    return undefined;
  }
}

export async function readAllWorkspaceIntents(rootDirectory: string): Promise<{ intents: WorkspaceCreationIntent[]; malformed: string[] }> {
  let entries: string[];
  try {
    entries = (await readdir(join(rootDirectory, WORKSPACE_INTENTS_DIR))).filter((name) => name.endsWith(".json")).sort();
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return { intents: [], malformed: [] };
    throw error;
  }
  const intents: WorkspaceCreationIntent[] = [];
  const malformed: string[] = [];
  for (const entry of entries) {
    const id = entry.replace(/\.json$/, "");
    const intent = await readWorkspaceIntent(rootDirectory, id);
    if (intent) intents.push(intent);
    else malformed.push(id);
  }
  return { intents, malformed };
}

async function writeWorkspaceIntent(rootDirectory: string, intent: WorkspaceCreationIntent): Promise<void> {
  const path = workspaceIntentPath(rootDirectory, intent.id);
  const contained = relative(rootDirectory, path).replace(/\\/g, "/");
  await resolveContainedAgenticPath(rootDirectory, contained, "file");
  await mkdir(join(rootDirectory, WORKSPACE_INTENTS_DIR), { recursive: true });
  await writeFile(path, `${JSON.stringify(intent, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
}

async function removeWorkspaceIntent(rootDirectory: string, id: string): Promise<void> {
  const path = workspaceIntentPath(rootDirectory, id);
  const contained = relative(rootDirectory, path).replace(/\\/g, "/");
  await resolveContainedAgenticPath(rootDirectory, contained, "file");
  await unlink(path).catch(() => undefined);
}

async function branchExists(repoRoot: string, branch: string): Promise<boolean> {
  try {
    await git(repoRoot, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
}

async function probeDiagnostic(
  present: boolean,
  check: () => Promise<boolean>,
): Promise<CreationProbe> {
  if (!present) return "absent";
  try {
    return (await check()) ? "present" : "absent";
  } catch {
    return "unreadable";
  }
}

async function reconcileCreationFailure(
  rootDirectory: string,
  intent: WorkspaceCreationIntent,
  repoRoot: string,
): Promise<CreationFailureDiagnostic> {
  const path = await probeDiagnostic(true, () => pathExists(intent.worktreePath));
  let gitDir: string | undefined;
  if (path === "present") gitDir = await worktreeGitDirectory(intent.worktreePath);
  const registration = await probeDiagnostic(true, async () => Boolean(findWorktreeEntry(await listGitWorktrees(repoRoot), intent.worktreePath)));
  const branch = await probeDiagnostic(true, () => branchExists(repoRoot, intent.branch));
  const marker = await probeDiagnostic(Boolean(gitDir), async () => Boolean(await readWorkspaceMarker(gitDir!)));
  const record = await probeDiagnostic(true, () => pathExists(workspaceRecordPath(rootDirectory, intent.id)));
  const flags = { path, registration, branch, marker, record };
  const materialized = Object.values(flags).some((value) => value !== "absent");
  const summary = [
    `intent=${intent.id}`,
    ...Object.entries(flags).map(([key, value]) => `${key}=${value}`),
  ].join(" ");
  return { intent: intent.id, ...flags, materialized, summary };
}

async function verifyWorktreeAdministration(
  repoRoot: string,
  worktreeLexical: string,
  worktreeReal: string,
  gitDirFromRevParse: string,
  expectedWorktreeId: string,
): Promise<string> {
  if (normalizePathCase(resolve(worktreeLexical)) !== normalizePathCase(worktreeReal)) {
    throw new WorkspaceSafetyError("Refusing to own a worktree whose destination resolves through a symlink.");
  }
  const commonDirRaw = (await git(repoRoot, ["rev-parse", "--git-common-dir"])).trim();
  const commonDir = isAbsolute(commonDirRaw) ? commonDirRaw : resolve(repoRoot, commonDirRaw);
  const commonReal = await realpath(commonDir);
  const gitDirReal = await realpath(gitDirFromRevParse);
  if (!isContainedWithin(commonReal, gitDirReal)) {
    throw new WorkspaceSafetyError("Refusing to own a worktree whose Git administration is outside the expected common directory.");
  }
  let dotGit: string;
  let backPointer: string;
  try {
    dotGit = (await readFile(join(worktreeReal, ".git"), "utf8")).trim();
    backPointer = (await readFile(join(gitDirReal, "gitdir"), "utf8")).trim();
  } catch {
    throw new WorkspaceSafetyError("Cannot verify the worktree administration link files.");
  }
  const normalizeAdminPath = (value: string): string => process.platform === "win32"
    ? normalizePathCase(value.replace(/\\/g, "/").replace(/\/+$/, ""))
    : value;
  const declaredGitDir = dotGit.startsWith("gitdir: ") ? dotGit.slice("gitdir: ".length).trim() : dotGit;
  if (normalizeAdminPath(declaredGitDir) !== normalizeAdminPath(gitDirReal)) {
    throw new WorkspaceSafetyError("Worktree .git pointer does not match its resolved Git administration directory.");
  }
  if (normalizeAdminPath(resolve(backPointer)) !== normalizeAdminPath(resolve(join(worktreeReal, ".git")))) {
    throw new WorkspaceSafetyError("Git administration gitdir pointer does not match the worktree path.");
  }
  const currentWorktreeId = `worktree:${hashText(normalizePathCase(worktreeReal))}`;
  if (currentWorktreeId !== expectedWorktreeId) {
    throw new WorkspaceSafetyError("Resolved worktree path does not match the published intent.");
  }
  return gitDirReal;
}

const IN_FLIGHT_GIT_MARKERS = [
  "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD", "BISECT_LOG", "index.lock", "sequencer",
  "rebase-merge", "rebase-apply", "BISECT_START",
] as const;

const APK_LIFECYCLE_FILES = new Set([
  ".agentic/evidence.jsonl",
  ".agentic/task-baselines.jsonl",
  ".agentic/task-reconciliations.jsonl",
  ".agentic/task-recoveries.jsonl",
  ".agentic/verification-runs.jsonl",
  ".agentic/agents.jsonl",
  ".agentic/runs.jsonl",
  ".agentic/evidence.append.lock",
  ".agentic/verification-runs.append.lock",
  ".tasks/.apk.lock",
]);
const APK_LIFECYCLE_DIRECTORIES = [
  ".agentic/agents/",
  ".agentic/runs/",
  // Transient coordination/observation state: removed with its checkout, but
  // never treated as completion evidence. Review evidence lives in the
  // evidence journal; review/session files are not Gate proof.
  ".agentic/reviews/",
  ".agentic/sessions/",
  ".agentic/perf/",
  ".agentic/task-locks/",
  ".agentic/verify/",
] as const;

/**
 * Exact APK runtime/coordination state. Deliberately not `.agentic/**`:
 * an unknown file or a user-managed config under `.agentic` must still hold
 * cleanup unless it is preserved or explicitly handled.
 */
function isApkLifecycleIgnoredPath(path: string): boolean {
  const normalized = path.replace(/\\/g, "/").replace(/\/+$/, "");
  return APK_LIFECYCLE_FILES.has(normalized)
    || APK_LIFECYCLE_DIRECTORIES.some((prefix) => normalized === prefix.slice(0, -1) || normalized.startsWith(prefix));
}

/**
 * Git may collapse a wholly untracked `.agentic/` into one status entry. It is
 * exempt only when every direct child is a known lifecycle file or directory;
 * an unknown file anywhere outside a known transient directory holds cleanup.
 */
async function apkLifecycleDirectoryIsExact(worktreePath: string): Promise<boolean> {
  const directory = join(worktreePath, ".agentic");
  const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return undefined;
    throw error;
  });
  if (!entries) return false;
  for (const entry of entries) {
    const relativePath = `.agentic/${entry.name}`;
    if (entry.isSymbolicLink()) return false;
    if (entry.isDirectory()) {
      if (!APK_LIFECYCLE_DIRECTORIES.some((prefix) => `${relativePath}/` === prefix)) return false;
      continue;
    }
    if (!isApkLifecycleIgnoredPath(relativePath)) return false;
  }
  return true;
}

async function isAllowedUntrackedLifecyclePath(worktreePath: string, path: string, agenticOnly?: boolean): Promise<boolean> {
  const normalized = path.replace(/\\/g, "/").replace(/\/+$/, "");
  if (isApkLifecycleIgnoredPath(normalized)) return true;
  if (normalized === ".agentic") return agenticOnly ?? await apkLifecycleDirectoryIsExact(worktreePath);
  return false;
}

async function inspectWorktreeContents(worktreePath: string): Promise<{ clean: boolean; reason: string }> {
  let tracked: Set<string>;
  let statusRaw: string;
  try {
    tracked = new Set();
    const indexOutput = await git(worktreePath, ["ls-files", "-v", "-z"]);
    for (const entry of indexOutput.split("\0").filter(Boolean)) {
      const tag = entry[0] ?? "";
      if (tag === "S" || (tag.length === 1 && tag >= "a" && tag <= "z")) {
        return {
          clean: false,
          reason: `Tracked path ${entry.slice(2)} carries a sparse/assume-unchanged index flag (${tag}); its on-disk content cannot be proven retained.`,
        };
      }
      tracked.add(entry.slice(2));
    }
    statusRaw = await git(worktreePath, [
      "status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching", "-z",
    ]);
  } catch {
    return { clean: false, reason: "Cannot read complete Git status with explicit flags." };
  }
  const changes = statusRaw.split("\0").filter(Boolean);
  // APK-owned runtime state is the one ignored class that may disappear with
  // an exact managed worktree. Preservation captures its authoritative subset
  // immediately before removal; non-lifecycle ignored artifacts (node_modules,
  // build output, tmp, arbitrary files) still block, and no ignored content is
  // ever treated as safe merely because it is ignored.
  const hasCollapsedAgentic = changes.some((entry) => entry.startsWith("?? ") && entry.slice(3).replace(/\/+$/, "") === ".agentic");
  const agenticOnly = hasCollapsedAgentic ? await apkLifecycleDirectoryIsExact(worktreePath) : undefined;
  const blocking: string[] = [];
  for (const entry of changes) {
    if (entry.startsWith("!! ") || entry.startsWith("?? ")) {
      if (await isAllowedUntrackedLifecyclePath(worktreePath, entry.slice(3), agenticOnly)) continue;
    }
    blocking.push(entry);
  }
  if (blocking.length > 0) {
    const shown = blocking.slice(0, 3).map((entry) => entry.slice(3)).join(", ");
    return { clean: false, reason: `Complete Git status reports ${blocking.length} changed, untracked or non-lifecycle ignored path(s)${shown ? `: ${shown}` : ""}.` };
  }

  const problems: string[] = [];
  let visited = 0;
  const walk = async (directory: string, relativeDirectory: string, depth: number): Promise<void> => {
    if (depth > 64) {
      problems.push("directory depth exceeds bound");
      return;
    }
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      problems.push(`unreadable directory ${relativeDirectory || "."}`);
      return;
    }
    for (const entry of entries) {
      visited += 1;
      if (visited > 20_000) {
        problems.push("entry count exceeds bound");
        return;
      }
      const relative = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      if (relative === ".git") continue;
      // Known APK lifecycle directories are either preserved (agents/runs) or
      // transient coordination/observation state. Unknown `.agentic` files and
      // unknown nested workspaces are still visited and held.
      if (entry.isDirectory() && APK_LIFECYCLE_DIRECTORIES.some((prefix) => `${relative}/` === prefix)) continue;
      if (isApkLifecycleIgnoredPath(relative)) continue;
      if (entry.isSymbolicLink()) {
        problems.push(`symbolic link ${relative}`);
      } else if (entry.isDirectory()) {
        await walk(join(directory, entry.name), relative, depth + 1);
      } else if (!tracked.has(relative)) {
        problems.push(`untracked or ignored file ${relative}`);
      }
    }
  };
  await walk(worktreePath, "", 0);
  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join(", ");
    return {
      clean: false,
      reason: `Independent content inventory found ${problems.length} item(s): ${shown}${problems.length > 5 ? ", ..." : ""}.`,
    };
  }
  return { clean: true, reason: "Complete status and independent inventory agree the checkout holds only tracked content." };
}

async function inflightGitOperation(gitDir: string): Promise<string | undefined> {
  for (const marker of IN_FLIGHT_GIT_MARKERS) {
    if (await pathExists(join(gitDir, marker))) return marker;
  }
  return undefined;
}

async function resolveCleanupTarget(repoRoot: string, requested?: string): Promise<{ ref: string; tip: string }> {
  const refName = requested ?? (await git(repoRoot, ["symbolic-ref", "--short", "HEAD"])).trim();
  if (Buffer.byteLength(refName) > 512 || await gitError(repoRoot, ["check-ref-format", "--branch", refName])) {
    throw new WorkspaceSafetyError(`Invalid cleanup target ref: ${refName}`);
  }
  const full = `refs/heads/${refName}`;
  let tip: string;
  try {
    tip = (await git(repoRoot, ["rev-parse", "--verify", `${full}^{commit}`])).trim();
  } catch {
    throw new WorkspaceSafetyError(`Cleanup target ${refName} is not a local named branch with a readable commit.`);
  }
  return { ref: refName, tip };
}

/** One immutable branch-tip snapshot per inventory command. */
async function listBranchTips(repoRoot: string): Promise<ReadonlyMap<string, string>> {
  const output = await git(repoRoot, ["for-each-ref", "--format=%(refname:short)%09%(objectname)", "refs/heads"]);
  const tips = new Map<string, string>();
  for (const line of output.split(/\r?\n/)) {
    const [name, sha] = line.split("\t");
    if (name && sha) tips.set(name, sha.trim());
  }
  return tips;
}

async function isAncestor(repoRoot: string, ancestor: string, descendant: string): Promise<boolean> {
  try {
    await git(repoRoot, ["merge-base", "--is-ancestor", ancestor, descendant]);
    return true;
  } catch {
    return false;
  }
}

async function resolveCleanupTaskState(rootDirectory: string, taskId: string): Promise<TaskState | undefined> {
  try {
    const config = await readAgenticConfigFile(rootDirectory);
    const taskPath = await findTaskFile(rootDirectory, taskId, config.taskDirectory);
    const { task } = await loadTaskFile(taskPath);
    return task.state;
  } catch {
    return undefined;
  }
}

/**
 * Native Git refuses to remove a worktree containing untracked files. After
 * the exact lifecycle bytes have been archived, only the known APK runtime
 * files that are not covered by the host's ignore rules are deleted so the
 * exact native removal can proceed without a force flag. Anything else still
 * refuses cleanup.
 */
async function clearPreservedUntrackedRuntime(
  worktreePath: string, preservedFiles: ReadonlyMap<string, string>, authorize: (unlinkFile: () => Promise<void>) => Promise<void>,
): Promise<void> {
  const raw = await git(worktreePath, [
    "status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching", "-z",
  ]);
  for (const entry of raw.split("\0").filter(Boolean)) {
    if (!entry.startsWith("?? ")) continue;
    const relativePath = entry.slice(3);
    const preserved = preservedFiles.get(relativePath);
    if (preserved === undefined) continue;
    const path = await resolveContainedAgenticPath(worktreePath, relativePath, "file");
    const expected = Buffer.from(preserved);
    const actual = Buffer.alloc(expected.length + 1);
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = await handle.stat({ bigint: true });
      let offset = 0;
      while (offset < actual.length) {
        const read = await handle.read(actual, offset, actual.length - offset, offset);
        if (read.bytesRead === 0) break;
        offset += read.bytesRead;
      }
      const after = await lstat(path, { bigint: true });
      if (!before.isFile() || before.nlink !== 1n || before.dev !== after.dev || before.ino !== after.ino
        || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs
        || offset !== expected.length || !actual.subarray(0, offset).equals(expected)) {
        throw new WorkspaceSafetyError(`Untracked lifecycle file ${relativePath} differs from the verified receipt; recovery is refused.`);
      }
      await authorize(async () => {
        const current = await lstat(path, { bigint: true });
        if (current.dev !== before.dev || current.ino !== before.ino || current.ctimeNs !== before.ctimeNs) {
          throw new WorkspaceSafetyError(`Untracked lifecycle file ${relativePath} changed before removal.`);
        }
        await unlink(path);
      });
    } finally {
      await handle.close();
    }
  }
}

async function releaseBranchReservation(
  rootDirectory: string,
  branch: string,
  owner: string,
  options: { strict?: boolean; workspaceId?: string } = {},
): Promise<void> {
  try {
    await forceReleaseTaskReservation(rootDirectory, branchReservationId(branch), owner,
      options.workspaceId ? { branch, workspaceId: options.workspaceId } : undefined);
  } catch (error: unknown) {
    if (options.strict) {
      throw new WorkspaceSafetyError(
        `Branch reservation for ${branch} could not be released: ${error instanceof Error ? error.message : String(error)}. Inspect the shared reservation before retrying cleanup.`,
      );
    }
    if (!(error instanceof TaskReservationError)) throw error;
  }
}

function cleanupHold(reason: string): SafetyAssessment {
  return { state: "active", safeToCleanup: false, reason, nextAction: "inspect the checkout, branch and evidence manually; automatic cleanup is refused" };
}

// The creation record pins a starting revision. Only historical replay can
// identify the reviewed candidate and the evidence that must survive removal.
interface CleanupProof {
  mode: "verified" | "canceled" | "external-card";
  target: { ref: string; tip: string };
  lifecycleTip: string;
  receipt: string | null;
  recoveryIds: string[];
  verificationRunIds?: string[];
  integration?: { paths: number; subsequentlyEdited: number };
  originalClaim?: { baselineId: string; owner: string; headSha?: string };
  baselineId?: string;
  candidate?: { id: string; headSha: string };
  evidenceIds?: string[];
  reviewId?: string;
  digest: string;
}

type Authority = Awaited<ReturnType<typeof listLifecycleSources>>;

async function registrationBinding(commonDir: string, record: WorkspaceRecord) {
  const checkout = await lstat(record.worktreePath, { bigint: true });
  const registration = await findRemovalAdministration(commonDir, record, record.worktreePath);
  if (!registration.path || !checkout.isDirectory()) throw new WorkspaceSafetyError("Original Git administration or checkout unavailable.");
  return { generation: `${checkout.dev}:${checkout.ino}`, registration };
}

async function settledRecoveryIds(root: string, taskId: string, discovery?: Authority): Promise<string[]> {
  const recovery = await readTaskRecoveries(root, discovery);
  const rows = recovery.records.filter(row => row.taskId === taskId);
  const transactions = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = transactions.get(row.transactionId) ?? [];
    group.push(row);
    transactions.set(row.transactionId, group);
  }
  const invalid = () => new WorkspaceSafetyError("Recovery records are incomplete, conflicting or pending.");
  if (!recovery.complete || recovery.diagnostics.length) throw invalid();
  for (const group of transactions.values()) {
    const intent = group.find(row => row.status === "intent");
    const end = group.find(row => row.status !== "intent");
    // Legacy committed recoveries predate paired intent records.
    if (!intent && group.length === 1 && end?.status === "committed") {
      if (end.id === end.transactionId) continue;
      // Duplicate classification appends one decision with no state change.
      // The historical gate replays it against the eligible completions.
      if (end.completionDedup && end.transactionId.endsWith("#completion-dedup")
        && end.id === end.transactionId + ":committed" && end.toOwner === null
        && end.previousState === end.nextState) continue;
    }
    if (group.length !== 2 || !intent || !end || end.time < intent.time || intent.fromOwner !== end.fromOwner
      || intent.toOwner !== end.toOwner || intent.actor !== end.actor || intent.previousState !== end.previousState
      || intent.nextState !== end.nextState || (end.status === "committed" && intent.reason !== end.reason)
      || JSON.stringify(intent.completionDedup) !== JSON.stringify(end.completionDedup)) throw invalid();
  }
  return rows.map(row => row.id).sort();
}

async function verificationTrail(root: string, taskId: string, evidenceIds: string[], discovery?: Authority) {
  const evidence = await readTaskEvidenceWithSources(root, taskId, undefined, discovery);
  const chosen = new Set(evidenceIds);
  const selected = evidence.records.filter(row => chosen.has(row.id));
  if (!evidence.complete || selected.length !== chosen.size) {
    throw new WorkspaceSafetyError("Selected gate evidence is missing.");
  }
  const checks = selected.filter(row => row.checkId && row.runId.startsWith("verify-"));
  if (checks.length) {
    // A settled interruption can retain a valid check. Match its run, without
    // inferring a new check result from the terminal process event.
    const journal = await readMergedLifecycleJsonl({
      rootDirectory: root, relativePath: VERIFICATION_RUNS_PATH, discovery,
      parse: normalizeVerificationRunRecord, key: row => JSON.stringify([row.runId, row.event]),
      order: row => [row.time, row.runId], onConflict: "error",
    });
    const events = new Map(journal.records.map(row => [row.event + ":" + row.runId, row]));
    const identity = ["repository", "headSha", "baselineId", "candidateId", "worktreeId"] as const;
    for (const check of checks) {
      for (const event of ["started", "terminal"]) {
        const run = events.get(event + ":" + check.runId);
        if (!journal.complete || !run || run.taskId !== taskId || run.owner !== check.agent
          || (run.agent && run.agent.id !== check.agent) || !run.checkout
          || identity.some(key => run.checkout?.[key] !== check.subject[key])) {
          throw new WorkspaceSafetyError("Verification run journal is missing or conflicts with selected evidence.");
        }
      }
    }
  }
  return [...new Set(checks.map(row => row.runId))].sort();
}

// Report subsequent edits separately from outright loss. Ancestry alone
// can hide a merge which took the other parent's version of a file.
async function retainedPaths(
  root: string, base: string, candidate: string, target: string, card: string, survivor: string, observed?: Authority,
) {
  const diff = async (a: string, b: string, ...flags: string[]) => {
    const names = await git(root, ["diff", "--name-only", "-z", "--no-ext-diff", "--no-renames", ...flags, a, b, "--"]);
    if (names.includes("\ufffd")) throw new WorkspaceSafetyError("Unrepresentable path in cleanup integration comparison.");
    return new Set(names.split("\0").filter(Boolean));
  };
  const paths = await diff(base, candidate);
  paths.delete(card);
  if (observed) {
    for (const path of paths) {
      await observeLifecycleInput(observed, join(survivor, path));
    }
  }
  // The committed target can look correct even after a staged deletion.
  // Consult Git without refreshing the index and retain unrelated untracked files.
  if (await git(survivor, ["status", "--porcelain=v1", "-z", "--untracked-files=no", "--ignore-submodules=none"])) {
    throw new WorkspaceSafetyError("Integration checkout has staged or unstaged tracked changes.");
  }
  const edits = [...await diff(candidate, target)].filter(path => paths.has(path));
  if (edits.length) {
    const remaining = await diff(base, target);
    const deleted = await diff(candidate, target, "--diff-filter=D");
    if (edits.some(path => !remaining.has(path) || deleted.has(path))) {
      throw new WorkspaceSafetyError("Integration dropped or reverted a candidate path. Retain the checkout for inspection.");
    }
  }
  return { paths: paths.size, subsequentlyEdited: edits.length };
}

async function retirementProof(
  canonical: CanonicalWorkspaceContext, record: WorkspaceRecord, mode: CleanupProof["mode"],
  target: CleanupProof["target"], lifecycleTip: string, receipt: string | null,
  sealed?: { generation: string; registration: NonNullable<LifecycleRemovalIntent["registration"]> }, observed?: Authority,
): Promise<CleanupProof> {
  const root = canonical.primaryRoot;
  const witness = async (...paths: string[]) => {
    if (observed) await observeLifecycleInput(observed, ...paths);
  };
  const hold = (reason: string): never => { throw new WorkspaceSafetyError("Cleanup proof incomplete. " + reason); };
  if (canonical.worktrees.filter(w => !w.bare && !w.prunable).length > MAX_LIFECYCLE_RECOVERY_WORKTREES) {
    hold("Live registrations exceed the recovery limit.");
  }
  await witness(join(canonical.commonDir, "packed-refs"), join(canonical.commonDir, "refs/heads", target.ref),
    join(canonical.commonDir, "refs/heads", record.branch));
  const identity = sealed ?? await registrationBinding(canonical.commonDir, record);
  const current = await resolveCleanupTarget(root, target.ref);
  if (current.tip !== target.tip || target.ref === record.branch ||
      (await git(root, ["rev-parse", "--verify", `refs/heads/${record.branch}^{commit}`])).trim() !== lifecycleTip ||
      !await isAncestor(root, lifecycleTip, target.tip)) hold("Managed branch or integration target changed.");
  const integration = canonical.worktrees.find(w => w.branch === "refs/heads/" + target.ref);
  const survivor = integration ?? canonical.worktrees.find(w => w.head === target.tip && !w.prunable && w.path !== record.worktreePath);
  if (survivor) {
    const admin = await worktreeGitDirectory(survivor.path);
    if (!admin || survivor.head !== target.tip) return hold("Integration checkout changed.");
    await witness(join(admin, "HEAD"), join(admin, "index"), ...IN_FLIGHT_GIT_MARKERS.map(name => join(admin, name)));
    if (await inflightGitOperation(admin) || await git(survivor.path, ["ls-files", "-u", "-z"])) {
      hold("Resolve the in-flight integration or unmerged index first.");
    }
  }
  const proof: Omit<CleanupProof, "digest"> = {
    mode, target, lifecycleTip, receipt, recoveryIds: await settledRecoveryIds(root, record.taskId, observed),
  };
  let cardHash: string | undefined;
  if (mode !== "external-card") {
    if (!survivor || survivor.path === record.worktreePath) return hold("Open the integrated target in a surviving checkout for historical replay.");
    const path = survivor.path;
    await witness(join(path, ".agentic/config.json"));
    const { taskDirectory } = await readAgenticConfigFile(path);
    const file = await findTaskFile(path, record.taskId, taskDirectory);
    const relativePath = relative(path, file).replace(/\\/g, "/");
    await witness(file, dirname(file));
    const { task } = await loadTaskFile(file);
    const card = await git(root, ["show", target.tip + ":" + relativePath]);
    if (task.state !== (mode === "verified" ? "done" : "canceled")
      || card !== await readFile(file, "utf8") || card !== await git(root, ["show", lifecycleTip + ":" + relativePath])) {
      hold("The terminal task card differs between the workspace, checkout and integrated target.");
    }
    cardHash = hashText(card);
    if (mode === "verified") {
      const gate = await evaluateTaskCompletionGate({ rootDirectory: path, taskDirectory, taskId: record.taskId });
      const { headSha, baselineId, candidateId } = gate.subject;
      if (!gate.passed || !headSha || !await isAncestor(root, headSha, lifecycleTip)) {
        return hold("Historical gate, baseline, evidence or verified candidate ancestry is unproven.");
      }
      const history = await readMergedTaskBaselineHistory(path, record.taskId);
      const claims = history.chains.filter(chain => chain.some(b => b.baselineId === baselineId))
        .map(chain => chain.find(b => !b.phase || b.phase === "claim"));
      const claim = claims[0];
      if (!history.complete || !claim || claims.some(row => row?.baselineId !== claim.baselineId || row.owner !== claim.owner)) {
        return hold("Missing or conflicting original claim.");
      }
      if (!claim.headSha || !await isAncestor(root, claim.headSha, headSha)) return hold("Original claim anchor is unavailable.");
      proof.integration = await retainedPaths(root, claim.headSha, headSha, target.tip, relativePath, path, observed);
      proof.originalClaim = { baselineId: claim.baselineId, owner: claim.owner, headSha: claim.headSha };
      proof.baselineId = baselineId;
      proof.candidate = { id: candidateId, headSha };
      proof.evidenceIds = [...gate.evidenceIds].sort();
      proof.verificationRunIds = await verificationTrail(root, record.taskId, proof.evidenceIds, observed);
      proof.reviewId = gate.review.evidenceId ?? gate.review.decision?.evidenceId;
    }
  } else {
    if (record.baselineHeadSha !== lifecycleTip) hold("An advanced branch requires its own terminal card.");
    await witness(join(root, ".agentic/config.json"));
    const { taskDirectory } = await readAgenticConfigFile(root);
    const file = await findTaskFile(root, record.taskId, taskDirectory);
    await witness(file, dirname(file));
    const { task } = await loadTaskFile(file);
    if (task.state !== "done" && task.state !== "canceled") hold("External task card must remain terminal.");
    cardHash = hashText(JSON.stringify([relative(root, file), await readFile(file, "utf8")]));
  }
  return { ...proof, digest: hashText(JSON.stringify({ record, identity, cardHash, proof })) };
}

function checkRetirementProof(expected: LifecycleRemovalIntent["retention"], proof?: CleanupProof) {
  if (!expected || !proof || expected.digest !== proof.digest) {
    throw new WorkspaceSafetyError("Cleanup target or retention proof changed or is unavailable. Preserve the checkout and inspect a fresh preview.");
  }
}

/**
 * Layer settlement, retention and exclusive-content proof over the structural
 * workspace assessment. Only an integrated, terminal, fully retained checkout
 * with an exclusive maintenance window is eligible for exact removal.
 */
export async function assessWorkspaceCleanup(
  rootDirectory: string,
  record: WorkspaceRecord,
  options: {
    repoRoot?: string;
    requestedId?: string;
    target?: string;
    gitWorktrees?: readonly GitWorktreeEntry[];
    baseDirectory?: string;
    repositoryIds?: readonly string[];
    taskRootDirectory?: string;
    /** Command-local immutable snapshot used by inventory; apply never supplies it. */
    cleanupTarget?: { ref: string; tip: string };
    branchTips?: ReadonlyMap<string, string>;
    reservationContext?: ReservationContext;
    /** Preview/apply validate preservation; inventory reports it unverified. */
    verifyPreservation?: boolean;
    localReboot?: boolean;
  } = {},
): Promise<SafetyAssessment> {
  const repoRoot = options.repoRoot ?? await resolveRepositoryRoot(rootDirectory);
  const taskRoot = options.taskRootDirectory ?? rootDirectory;
  if (options.requestedId && options.requestedId !== record.id) {
    return cleanupHold("Requested workspace id does not match the verified record.");
  }
  const gitWorktrees = options.gitWorktrees ?? await listGitWorktrees(repoRoot);
  const structural = await assessWorkspaceSafety(taskRoot, record, {
    repoRoot,
    gitWorktrees,
    ...(options.baseDirectory ? { baseDirectory: options.baseDirectory } : {}),
    ...(options.repositoryIds ? { repositoryIds: options.repositoryIds } : {}),
    taskRootDirectory: taskRoot,
  });
  if (!structural.safeToCleanup) return structural;
  try {
    const branchReservation = await readTaskReservation(repoRoot, branchReservationId(record.branch), options.reservationContext);
    if (branchReservation && (record.owner !== branchReservation.owner
      || record.branch !== branchReservation.branch || record.id !== branchReservation.workspaceId)) {
      return { ...cleanupHold("The managed branch reservation does not match the workspace record."), state: structural.state };
    }
  } catch (error: unknown) {
    return { ...cleanupHold(`Cannot establish branch reservation ownership: ${error instanceof Error ? error.message : String(error)}`), state: structural.state };
  }
  if (structural.state !== "active") return structural;
  let target: { ref: string; tip: string };
  try {
    target = options.cleanupTarget ?? await resolveCleanupTarget(repoRoot, options.target);
  } catch (error: unknown) {
    return cleanupHold(error instanceof Error ? error.message : String(error));
  }
  if (target.ref === record.branch) {
    return cleanupHold("Cleanup target cannot be the managed branch itself.");
  }

  const taskState = await resolveCleanupTaskState(taskRoot, record.taskId);
  if (taskState !== "done" && taskState !== "canceled") {
    return cleanupHold(`Task ${record.taskId} is ${taskState ?? "unreadable"}; authoritative terminal lifecycle proof is required.`);
  }

  try {
    const taskReservation = await readTaskReservation(repoRoot, record.taskId, options.reservationContext);
    if (taskReservation) return cleanupHold(`Task ${record.taskId} still has a shared task reservation.`);
    const runs = await readVerificationRunRecords(record.worktreePath);
    const terminalIds = new Set(runs.filter((run) => run.event === "terminal").map((run) => run.runId));
    const unsettled = runs.filter((run) => run.event === "started" && !terminalIds.has(run.runId));
    if (unsettled.length > 0) {
      return cleanupHold(`The worktree has ${unsettled.length} unsettled verification run(s); resolve verification before cleanup.`);
    }
  } catch (error: unknown) {
    return cleanupHold(`Cannot establish reservation or verification state: ${error instanceof Error ? error.message : String(error)}`);
  }

  const candidate = record.candidateRevision;
  if (!candidate) return cleanupHold("The verified candidate commit is not recorded.");

  let branchTip: string | undefined;
  try {
    branchTip = options.branchTips?.get(record.branch)
      ?? (await git(repoRoot, ["rev-parse", "--verify", `refs/heads/${record.branch}^{commit}`])).trim();
  } catch {
    return cleanupHold("The managed branch ref is missing or unreadable.");
  }
  if (!branchTip) return cleanupHold("The managed branch ref is missing or unreadable.");
  const registration = findWorktreeEntry(gitWorktrees, record.worktreePath);
  if (!registration?.head || registration.head !== branchTip) {
    return cleanupHold("The managed branch tip drifted from the registered worktree HEAD.");
  }
  // A live branch ref and matching registration already prove the branch-tip
  // object is retained; only a distinct recorded candidate needs its own
  // object check. This avoids two redundant Git subprocesses per clean record.
  if (candidate !== branchTip) {
    try {
      await git(repoRoot, ["cat-file", "-e", `${candidate}^{commit}`]);
    } catch {
      return cleanupHold("The recorded candidate commit is not retained in the repository.");
    }
  }
  if (!(await isAncestor(repoRoot, branchTip, target.tip))) {
    return cleanupHold(`Managed branch tip ${branchTip.slice(0, 12)} is not reachable from ${target.ref}; unintegrated or ahead work is not settlement proof.`);
  }
  if (candidate !== branchTip && !(await isAncestor(repoRoot, candidate, target.tip))) {
    return cleanupHold("The recorded candidate is not reachable from the named cleanup target.");
  }

  const gitDir = await worktreeGitDirectory(record.worktreePath);
  if (!gitDir) return cleanupHold("Cannot resolve the worktree Git administration for final checks.");
  const inflight = await inflightGitOperation(gitDir);
  if (inflight) return cleanupHold(`The worktree has in-flight Git operation state (${inflight}).`);
  const contents = await inspectWorktreeContents(record.worktreePath);
  if (!contents.clean) return cleanupHold(contents.reason);

  let proof: CleanupProof | undefined;
  if (options.verifyPreservation) {
    // Read-only dry run: an attempt that witnessed concurrent appends from
    // other checkouts is repeated (bounded); persistent churn still holds.
    for (let attempt = 1; ; attempt += 1) {
      try {
        const preview = await preserveWorkspaceLifecycleUnlocked({ rootDirectory: repoRoot, id: record.id }, false, false, options.localReboot);
        const managed = taskRoot === record.worktreePath;
        if (!managed && preview.files.some(entry => /\/(?:task-baselines|evidence)\.jsonl$/.test(entry.path))) {
          throw new WorkspaceSafetyError("The managed checkout has lifecycle journals but no readable task card.");
        }
        proof = await retirementProof(await canonicalContext(repoRoot), record,
          !managed ? "external-card" : taskState === "done" ? "verified" : "canceled",
          target, branchTip, preview.files.length ? preview.digest : null);
        break;
      } catch (error: unknown) {
        if (attempt < PRESERVATION_ATTEMPTS && error instanceof WorkspaceSafetyError && CONCURRENT_PRESERVATION_CHANGE.test(error.message)) {
          await preservationBackoff(attempt);
          continue;
        }
        const detail = error instanceof WorkspaceSafetyError
          ? error.message
          : "lifecycle preservation could not prove a complete, consistent snapshot";
        return cleanupHold(`Lifecycle preservation cannot be proven: ${detail}`);
      }
    }
  } else {
    const hasLifecycleState = await lstat(join(record.worktreePath, ".agentic")).catch(() => undefined)
      || await lstat(join(record.worktreePath, ".tasks", ".apk.lock")).catch(() => undefined);
    if (hasLifecycleState) {
      return cleanupHold("Lifecycle preservation is not verified by inventory; run the cleanup preview before apply.");
    }
  }

  return {
    state: "active",
    safeToCleanup: true,
    ...(proof ? { proof } : {}),
    reason: `Integrated into ${target.ref} (${target.tip.slice(0, 12)}); task ${taskState}; ${contents.reason}`,
    nextAction: `apk workspaces cleanup ${record.id} --apply`,
  };
}

export class UnsupportedWorkspaceLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedWorkspaceLayoutError";
  }
}

export interface CanonicalWorkspaceContext {
  primaryRoot: string;
  primaryRegisteredPath: string;
  commonDir: string;
  invokingTop: string;
  invokingGitDir: string;
  repositoryId: string;
  repositoryIds: string[];
  worktrees: GitWorktreeEntry[];
}

async function registeredEntryForPrimary(
  worktrees: readonly GitWorktreeEntry[],
  primaryRoot: string,
): Promise<GitWorktreeEntry | undefined> {
  const target = normalizePathCase(primaryRoot);
  for (const entry of worktrees) {
    if (normalizePathCase(resolve(entry.path)) === target) return entry;
    try {
      if (normalizePathCase(await realpath(entry.path)) === target) return entry;
    } catch {
      // A missing registration cannot prove the primary checkout.
    }
  }
  return undefined;
}

/** Resolve the one canonical primary checkout; bare/separate/ambiguous layouts fail closed. */
export async function resolveCanonicalWorkspaceContext(
  rootDirectory: string,
): Promise<CanonicalWorkspaceContext> {
  rejectGitAuthorityOverrides();
  let top: string;
  try {
    top = await realpath((await git(rootDirectory, ["rev-parse", "--show-toplevel"])).trim());
  } catch {
    throw new UnsupportedWorkspaceLayoutError("No worktree checkout is available (bare repository or outside Git).");
  }
  let commonRaw: string;
  try {
    commonRaw = (await git(rootDirectory, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim();
  } catch {
    commonRaw = (await git(rootDirectory, ["rev-parse", "--git-common-dir"])).trim();
    if (!isAbsolute(commonRaw)) commonRaw = resolve(top, commonRaw);
  }
  const commonDir = await realpath(commonRaw).catch(() => {
    throw new UnsupportedWorkspaceLayoutError("The Git common directory is unreadable.");
  });
  let invokingGitDirRaw: string;
  try {
    invokingGitDirRaw = (await git(rootDirectory, ["rev-parse", "--path-format=absolute", "--git-dir"])).trim();
  } catch {
    invokingGitDirRaw = (await git(rootDirectory, ["rev-parse", "--git-dir"])).trim();
    if (!isAbsolute(invokingGitDirRaw)) invokingGitDirRaw = resolve(top, invokingGitDirRaw);
  }
  const invokingGitDir = await realpath(invokingGitDirRaw).catch(() => {
    throw new UnsupportedWorkspaceLayoutError("The invoking checkout Git directory is unreadable.");
  });
  if (basename(commonDir) !== ".git") {
    throw new UnsupportedWorkspaceLayoutError(
      `The Git common directory is not a primary .git store (${basename(commonDir)}); separate-git-dir layouts are unsupported.`,
    );
  }
  const primaryRoot = await realpath(dirname(commonDir)).catch(() => {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout directory is unreadable.");
  });
  let primaryStat;
  try {
    primaryStat = await stat(primaryRoot);
  } catch {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout directory is unreadable.");
  }
  if (!primaryStat.isDirectory()) {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout is not a directory.");
  }
  let primaryGitDir: string;
  let primaryCommon: string;
  let primaryTop: string;
  try {
    primaryGitDir = await realpath((await git(primaryRoot, ["rev-parse", "--path-format=absolute", "--git-dir"])).trim());
    primaryCommon = await realpath((await git(primaryRoot, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim());
    primaryTop = await realpath((await git(primaryRoot, ["rev-parse", "--show-toplevel"])).trim());
  } catch {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout Git identity is unreadable.");
  }
  if (normalizePathCase(primaryGitDir) !== normalizePathCase(commonDir)) {
    throw new UnsupportedWorkspaceLayoutError("The resolved primary directory is a linked worktree or a separate Git directory, not the primary checkout.");
  }
  if (normalizePathCase(primaryCommon) !== normalizePathCase(commonDir)) {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout common identity is inconsistent.");
  }
  if (normalizePathCase(primaryTop) !== normalizePathCase(primaryRoot)) {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout top-level does not resolve to itself.");
  }
  if (await pathExists(join(commonDir, "commondir"))) {
    throw new UnsupportedWorkspaceLayoutError("The Git common directory is a linked-worktree administration directory, not a primary store.");
  }
  if (normalizePathCase(top) === normalizePathCase(primaryRoot)) {
    if (normalizePathCase(invokingGitDir) !== normalizePathCase(commonDir)) {
      throw new UnsupportedWorkspaceLayoutError("The invoking checkout top-level is the primary candidate but its Git directory is not the shared common store.");
    }
  } else {
    if (!isContainedWithin(commonDir, invokingGitDir)) {
      throw new UnsupportedWorkspaceLayoutError(
        "The invoking checkout is not the registered primary and its Git directory is not a linked-worktree administration directory.",
      );
    }
  }
  const worktrees = await listGitWorktrees(primaryRoot);
  if (normalizePathCase(top) !== normalizePathCase(primaryRoot)) {
    const invokingEntry = await registeredEntryForPrimary(worktrees, top);
    if (!invokingEntry || invokingEntry.bare || invokingEntry.prunable) {
      throw new UnsupportedWorkspaceLayoutError(
        "The invoking checkout is not a live native worktree registration of the canonical primary.",
      );
    }
  }
  const entry = await registeredEntryForPrimary(worktrees, primaryRoot);
  if (!entry) {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout has no native worktree registration; ownership cannot be proved.");
  }
  if (entry.bare) throw new UnsupportedWorkspaceLayoutError("The primary registration is bare.");
  if (entry.prunable) throw new UnsupportedWorkspaceLayoutError("The primary registration is prunable.");
  const repositoryId = `repository:${hashText(normalizePathCase(primaryRoot))}`;
  const repositoryIds = new Set<string>([repositoryId]);
  repositoryIds.add(`repository:${hashText(normalizePathCase(resolve(entry.path)))}`);
  return {
    primaryRoot,
    primaryRegisteredPath: entry.path,
    commonDir,
    invokingTop: top,
    invokingGitDir,
    repositoryId,
    repositoryIds: [...repositoryIds],
    worktrees,
  };
}

export function workspaceBaseDirectory(repoRoot: string, baseDirectory?: string): string {
  if (baseDirectory === undefined) return join(repoRoot, DEFAULT_WORKSPACE_BASE);
  return isAbsolute(baseDirectory) ? baseDirectory : resolve(repoRoot, baseDirectory);
}

async function canonicalContext(rootDirectory: string) {
  try {
    return await resolveCanonicalWorkspaceContext(rootDirectory);
  } catch (error: unknown) {
    if (error instanceof UnsupportedWorkspaceLayoutError) {
      throw new WorkspaceSafetyError(`Unsupported workspace layout: ${error.message}`);
    }
    throw error;
  }
}

export async function resolveContainedWorkspaceBase(repoRoot: string, baseDirectory?: string): Promise<string> {
  const repoReal = await realpath(repoRoot);
  const lexical = workspaceBaseDirectory(repoReal, baseDirectory);
  if (!isContainedWithin(repoReal, resolve(lexical))) {
    throw new WorkspaceSafetyError(`Workspace base must stay inside the repository: ${lexical}`);
  }
  const rel = relative(repoReal, resolve(lexical));
  let current = repoReal;
  for (const segment of rel.split(/[\\/]+/).filter(Boolean)) {
    current = join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink()) {
        throw new WorkspaceSafetyError(`Workspace base component is a symbolic link: ${current}`);
      }
      if (!info.isDirectory()) {
        throw new WorkspaceSafetyError(`Workspace base component is not a directory: ${current}`);
      }
    } catch (error: unknown) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") break;
      throw error;
    }
  }
  const baseReal = await realpathAllowMissing(lexical);
  if (!isContainedWithin(repoReal, baseReal) && normalizePathCase(baseReal) !== normalizePathCase(repoReal)) {
    throw new WorkspaceSafetyError(`Workspace base resolves outside the repository: ${baseReal}`);
  }
  return baseReal;
}

function newWorkspaceId(): string {
  return `ws-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
}

export async function withWorkspaceLock<T>(
  rootDirectory: string,
  taskId: string,
  command: string,
  run: () => Promise<T>,
): Promise<T> {
  let canonical: CanonicalWorkspaceContext;
  try {
    canonical = await resolveCanonicalWorkspaceContext(rootDirectory);
  } catch (error: unknown) {
    if (error instanceof UnsupportedWorkspaceLayoutError) {
      throw new WorkspaceSafetyError(`Unsupported workspace layout: ${error.message}`);
    }
    throw error;
  }
  return withLifecycleAdmission(canonical.primaryRoot, () => withLocalMutationLock({
    path: join(canonical.commonDir, "apk-workspace-locks", "workspace.lock"),
    kind: "workspace-mutation",
    command,
    taskId,
    timeoutMs: 5_000,
    retryMs: 10,
  }, async () => {
    // Keep the primary generation pinned through the membership-lock wait.
    // Check writer compatibility before shared records or reservations change.
    await withLifecyclePublication(canonical.primaryRoot, command, async () => undefined);
    return run();
  }));
}

async function requireWorkspaceTaskAdmission(
  rootDirectory: string,
  taskDirectory: string,
  task: ProjectTask,
): Promise<void> {
  if (task.dependsOn.length === 0) return;
  const admission = await evaluateTaskDependencyAdmission({ rootDirectory, taskDirectory, task });
  const blockers = conditionalDependencyBlockers(admission);
  if (blockers.length > 0) {
    throw new WorkspaceSafetyError(`Task ${task.id} cannot be admitted: ${blockers.join("; ")}`);
  }
}

export async function createWorkspace(options: CreateWorkspaceOptions): Promise<CreateWorkspaceResult> {
  let publishedIntent: WorkspaceCreationIntent | undefined;
  let publishedError: string | undefined;
  const captureIntent = (intent: WorkspaceCreationIntent): void => {
    publishedIntent = intent;
  };
  const captureError = (message: string): void => {
    publishedError = message;
  };
  try {
    const initialConfig = await readAgenticConfigFile(options.rootDirectory);
    const initialTask = (await loadTaskFile(await findTaskFile(options.rootDirectory, options.taskId, initialConfig.taskDirectory))).task;
    await requireWorkspaceTaskAdmission(options.rootDirectory, initialConfig.taskDirectory, initialTask);
    const before = await planWorkspaceMutation(options);
    return await withWorkspaceLock(options.rootDirectory, options.taskId, "workspace create", async () => {
      const run = async () => {
        const current = await planWorkspaceMutation(options);
        recheckBranchPlan(before, current, options);
        if (!current) return createWorkspaceLocked(options, captureIntent, captureError);
        if (current.resume) throw new WorkspaceSafetyError("Existing selection. Inspect the recorded workspace or resume prepare.");
        const config = await readAgenticConfigFile(options.rootDirectory);
        const blockers = await committedMutableTasks(options.rootDirectory, config.taskDirectory, options.taskId, current.baselineHeadSha!);
        if (blockers.length) throw new WorkspaceSafetyError("The pinned snapshot contains another mutable task.");
        return createWorkspaceLocked({
          ...options, branch: current.branch ?? options.branch, baseline: current.baselineHeadSha!,
          coordinationHeld: true, branchSelection: selectionFromPlan(current),
        }, captureIntent, captureError);
      };
      return before ? withCommonTaskLock(options.rootDirectory, options.taskId, "workspace create", run) : run();
    });
  } catch (error: unknown) {
    if (!publishedIntent) throw error;
    try {
      const canonical = await canonicalContext(options.rootDirectory);
      const diagnostic = await reconcileCreationFailure(canonical.primaryRoot, publishedIntent, canonical.primaryRoot);
      const cause = publishedError ?? (error instanceof Error ? error.message : String(error));
      throw new WorkspaceSafetyError(
        `${cause}. Surviving creation state: ${diagnostic.summary}. APK preserved all surviving data and refs; inspect and resume manually.`,
      );
    } catch (enrichmentError: unknown) {
      if (enrichmentError instanceof WorkspaceSafetyError) throw enrichmentError;
      throw error;
    }
  }
}

async function createWorkspaceLocked(
  options: CreateWorkspaceOptions & { branchSelection?: BranchSelection },
  onIntent?: (intent: WorkspaceCreationIntent) => void,
  onError?: (message: string) => void,
): Promise<CreateWorkspaceResult> {
  const canonical = await canonicalContext(options.rootDirectory);
  const repoRoot = canonical.primaryRoot;
  const repositoryId = canonical.repositoryId;
  const recordsRoot = canonical.primaryRoot;
  const config = await readAgenticConfigFile(options.rootDirectory);
  const taskDirectory = config.taskDirectory;
  // Admission happens before the operating bound is exceeded: a new worktree
  // that would leave lifecycle coverage incomplete is refused up front.
  const live = canonical.worktrees.filter((entry) => !entry.bare && !entry.prunable).length;
  if (live + 1 > MAX_LIFECYCLE_WORKTREES) {
    throw new WorkspaceSafetyError(`Refusing a new workspace: the repository already has ${live} live worktrees and lifecycle coverage is bounded at ${MAX_LIFECYCLE_WORKTREES}. Preview integrated workspaces first (apk workspaces cleanup --at-capacity --target <local-branch>).`);
  }

  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  await requireWorkspaceTaskAdmission(options.rootDirectory, taskDirectory, task);
  if (options.allowTodoTask) {
    if (task.state !== "todo") {
      throw new WorkspaceSafetyError(`Task ${task.id} is ${task.state}; workspace prepare requires a todo task.`);
    }
  } else {
    if (task.owner !== options.owner || task.owner === "none") {
      throw new WorkspaceSafetyError(
        `Task ${task.id} is owned by ${task.owner}, not ${options.owner}; claim it before creating a workspace.`,
      );
    }
    if (task.state !== "doing" && task.state !== "review") {
      throw new WorkspaceSafetyError(`Task ${task.id} is ${task.state}; expected doing or review for workspace creation.`);
    }
  }

  const reservation = await readTaskReservation(options.rootDirectory, task.id);
  if (reservation && reservation.owner !== options.owner) {
    throw new WorkspaceSafetyError(
      `Task ${task.id} is reserved in the shared Git scope by ${reservation.owner}; the caller ${options.owner} cannot create its workspace.`,
    );
  }
  if (reservation) {
    let binding;
    try {
      binding = await reservationCheckoutBinding(options.rootDirectory, reservation);
    } catch (error: unknown) {
      throw new WorkspaceSafetyError(
        `Task ${task.id} reservation checkout cannot be verified: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!binding.invoking) {
      throw new WorkspaceSafetyError(
        `Task ${task.id} reservation is bound to another checkout (${binding.checkoutPath ?? "unavailable"}); run workspace creation from that checkout or recover the task first.`,
      );
    }
  }

  if (options.runId !== undefined && !isSafeRunId(options.runId)) {
    throw new WorkspaceSafetyError(`Unsafe run id: ${options.runId}`);
  }

  if (options.resourceId !== undefined) {
    const worker = config.resources?.workers.find((entry) => entry.id === options.resourceId);
    if (!worker) {
      throw new WorkspaceSafetyError(`Unknown worker resource: ${options.resourceId}.`);
    }
  }

  if (options.resourceId !== undefined && options.runId === undefined) {
    // A resource binding is only meaningful as provenance when the canonical run
    // it belongs to can be proven; otherwise cleanup could not re-validate it.
    throw new WorkspaceSafetyError("A workspace resource binding requires a canonical run id; pass --run together with --resource.");
  }

  let canonicalResourceId: string | undefined;
  if (options.runId !== undefined) {
    // Prove the caller-supplied task/run/resource binding against canonical
    // session state before any mutation. A user-provided binding is never
    // trusted on its own, and a matched session's own resource identity is
    // captured automatically so provenance is not lost when --resource is
    // omitted.
    const binding = await resolveCanonicalRunBinding(
      options.rootDirectory,
      task.id,
      options.runId,
      {
        ...(options.resourceId !== undefined ? { resourceId: options.resourceId } : {}),
        owner: options.owner,
        role: "implement",
      },
    );
    if (binding.status !== "matched") {
      throw new WorkspaceSafetyError(
        `Workspace run binding refused for task ${task.id} run ${options.runId}: ${binding.reason}.`,
      );
    }
    canonicalResourceId = binding.resourceId;
  }

  // Explicit selection wins; otherwise the proven canonical session resource is
  // persisted. A legacy resource-less session yields undefined, which carries no
  // resource-level provenance.
  const effectiveResourceId = options.resourceId ?? canonicalResourceId;

  const baseReal = await resolveContainedWorkspaceBase(repoRoot, options.baseDirectory);
  const base = baseReal;

  const id = newWorkspaceId();
  const name = requireSafeSegment(options.name ?? id);
  const worktreePath = resolve(base, name);
  const worktreeReal = await realpathAllowMissing(worktreePath);
  if (normalizePathCase(worktreeReal) === normalizePathCase(await realpath(repoRoot))) {
    throw new WorkspaceSafetyError("Refusing to create a workspace at the repository root.");
  }
  if (!isContainedWithin(baseReal, worktreeReal)) {
    throw new WorkspaceSafetyError(`Workspace path escapes the allowed area: ${worktreePath}`);
  }

  // Collision checks before any mutation.
  if (await pathExists(worktreePath)) {
    throw new WorkspaceSafetyError(`Workspace path already exists: ${worktreePath}`);
  }
  const gitWorktrees = await listGitWorktrees(repoRoot);
  if (findWorktreeEntry(gitWorktrees, worktreePath)) {
    throw new WorkspaceSafetyError(`Path is already a registered Git worktree: ${worktreePath}`);
  }
  const { records: existingRecords } = await readAllWorkspaceRecords(recordsRoot);
  const activeForTask = existingRecords.filter((record) => record.taskId === task.id);
  if (activeForTask.some((record) => record.worktreePath === worktreePath || record.id === id)) {
    throw new WorkspaceSafetyError(`Workspace collision for task ${task.id}.`);
  }
  if (activeForTask.length > 0) {
    throw new WorkspaceSafetyError(
      `Task ${task.id} already has managed workspace ${activeForTask[0].id}; clean it up before creating another.`,
    );
  }
  if (existingRecords.some((record) => normalizePathCase(record.worktreePath) === normalizePathCase(worktreePath))) {
    throw new WorkspaceSafetyError(`An APK workspace record already claims this path: ${worktreePath}`);
  }

  const branch = options.branch ?? `apk/workspace/${id}`;
  const branchCheck = await gitError(repoRoot, ["check-ref-format", "--branch", branch]);
  if (branchCheck) {
    throw new WorkspaceSafetyError(`Invalid branch name: ${branch}.`);
  }
  try {
    await acquireTaskReservation(options.rootDirectory, branchReservationId(branch), options.owner, { branch, workspaceId: id });
  } catch (error: unknown) {
    throw new WorkspaceSafetyError(`Ref reservation refused for branch ${branch}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const baseline = options.baseline ?? "HEAD";
  const worktreeId = `worktree:${hashText(normalizePathCase(worktreeReal))}`;
  let baselineHeadSha: string;
  try {
    try {
      baselineHeadSha = (await git(options.rootDirectory, ["rev-parse", "--verify", `${baseline}^{commit}`])).trim();
    } catch {
      throw new WorkspaceSafetyError(`Unknown baseline revision: ${baseline}`);
    }

    const intent: WorkspaceCreationIntent = {
      protocol: WORKSPACE_INTENT_PROTOCOL,
      ...(options.branchSelection ? { branchSelection: options.branchSelection } : {}),
      id,
      taskId: task.id,
      owner: options.owner,
      branch,
      baselineHeadSha,
      base: baseReal,
      worktreePath: worktreeReal,
      repositoryId,
      worktreeId,
      createdAt: new Date().toISOString(),
    };
    onIntent?.(intent);

    // Reconcile durable intent before any Git mutation. A prior intent whose
    // blueprint never materialized is safe to retire; one with surviving state
    // is held for explicit inspection. APK never removes surviving data here.
    const priorIntents = await readAllWorkspaceIntents(recordsRoot);
    if (priorIntents.malformed.length > 0) {
      throw new WorkspaceSafetyError(
        `Malformed workspace creation intent(s): ${priorIntents.malformed.join(", ")}. Inspect manually before creating another workspace.`,
      );
    }
    for (const prior of priorIntents.intents) {
      const priorBaseReal = await realpathAllowMissing(prior.base);
      if (!isContainedWithin(await realpath(repoRoot), priorBaseReal)) {
        throw new WorkspaceSafetyError(
          `Workspace creation intent ${prior.id} targets a base outside the repository (${prior.base}); inspect and preserve it manually.`,
        );
      }
      if (prior.taskId !== task.id && prior.branch !== branch && prior.worktreePath !== worktreeReal) continue;
      const diagnostic = await reconcileCreationFailure(recordsRoot, prior, repoRoot);
      if (diagnostic.materialized) {
        throw new WorkspaceSafetyError(
          `Unresolved workspace creation intent ${prior.id}: ${diagnostic.summary}. Inspect and resume manually; APK refuses to remove or overwrite surviving creation data.`,
        );
      }
      await removeWorkspaceIntent(recordsRoot, prior.id);
    }
    await writeWorkspaceIntent(recordsRoot, intent);

    await mkdir(base, { recursive: true });
  } catch (error: unknown) {
    // No Git worktree was created yet, so a self-created branch reservation
    // must not survive an aborted preparation.
    await releaseBranchReservation(options.rootDirectory, branch, options.owner);
    throw error;
  }
  try {
    await git(repoRoot, ["worktree", "add", "-b", branch, worktreePath, baselineHeadSha]);
    await options.prepareHooks?.afterWorktree?.();
  } catch (error: unknown) {
    const detail = error && typeof error === "object" && "stderr" in error
      ? String((error as { stderr?: unknown }).stderr ?? "").trim()
      : error instanceof Error ? error.message : String(error);
    await releaseBranchReservation(options.rootDirectory, branch, options.owner);
    onError?.(`git worktree add failed: ${detail}`);
    throw new WorkspaceSafetyError(`git worktree add failed: ${detail}`);
  }

  let handedOff = false;
  let handoffPath: string | undefined;
  let previousReservation: Awaited<ReturnType<typeof readTaskReservation>>;
  let recordPublished = false;
  try {
    const worktreeRealAfter = await realpath(worktreePath);
    const gitDir = await worktreeGitDirectory(worktreePath);
    if (!gitDir) {
      throw new WorkspaceSafetyError("Cannot resolve the new worktree Git directory.");
    }
    const adminDir = await verifyWorktreeAdministration(repoRoot, worktreePath, worktreeRealAfter, gitDir, worktreeId);
    if (options.branchSelection) {
      const targetTask = await loadTaskFile(await findTaskFile(worktreeRealAfter, task.id, taskDirectory));
      if (targetTask.task.id !== task.id) throw new WorkspaceSafetyError("Workspace task ID changed.");
      await verifyPinnedTodo(worktreeRealAfter, targetTask.task, taskDirectory, baselineHeadSha, options.branchSelection);
    }
    const handoff = async () => {
      const currentReservation = await readTaskReservation(options.rootDirectory, task.id);
      if (!currentReservation) return;
      if (currentReservation.owner !== options.owner) {
        throw new WorkspaceSafetyError(
          `Task ${task.id} is reserved in the shared Git scope by ${currentReservation.owner}; the caller ${options.owner} cannot hand it off.`,
        );
      }
      previousReservation = currentReservation;
      await rebindTaskReservation(options.rootDirectory, task.id, options.owner, {
        checkoutPath: worktreeRealAfter,
        sourceCheckoutPath: options.rootDirectory,
        branchSelection: options.branchSelection,
        branch,
        workspaceId: id,
      });
      handedOff = true;
      handoffPath = worktreeRealAfter;
      await options.prepareHooks?.afterRebind?.();
    };
    if (options.coordinationHeld) await handoff();
    else await withCommonTaskLock(options.rootDirectory, task.id, "workspace-handoff", handoff, { timeoutMs: 5_000 });
    const marker = randomBytes(16).toString("hex");
    const candidateRevision = (await git(worktreePath, ["rev-parse", "HEAD"])).trim();
    const markerFile: WorkspaceMarkerFile = {
      protocol: WORKSPACE_PROTOCOL,
      id,
      taskId: task.id,
      ...(options.runId ? { runId: options.runId } : {}),
      ...(effectiveResourceId ? { resourceId: effectiveResourceId } : {}),
      worktreeId,
      marker,
    };
    await writeFile(join(adminDir, WORKSPACE_MARKER_FILE), `${JSON.stringify(markerFile, null, 2)}\n`, { encoding: "utf8", flag: "wx" });

    const record: WorkspaceRecord = {
      protocol: WORKSPACE_PROTOCOL,
      ...(options.branchSelection ? { branchSelection: options.branchSelection } : {}),
      id,
      taskId: task.id,
      owner: options.owner,
      ...(options.runId ? { runId: options.runId } : {}),
      ...(effectiveResourceId ? { resourceId: effectiveResourceId } : {}),
      branch,
      worktreePath: worktreeRealAfter,
      worktreeId,
      repositoryId,
      baselineHeadSha,
      candidateRevision,
      marker,
      createdAt: new Date().toISOString(),
    };
    const recordPath = workspaceRecordPath(recordsRoot, id);
    await resolveContainedAgenticPath(recordsRoot, relative(recordsRoot, recordPath).replace(/\\/g, "/"), "file");
    await mkdir(join(recordsRoot, WORKSPACE_RECORDS_DIR), { recursive: true });
    await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    recordPublished = true;
    await options.prepareHooks?.afterRecord?.();
    await removeWorkspaceIntent(recordsRoot, id);
    return { record };
  } catch (error: unknown) {
    let detail = error instanceof Error ? error.message : String(error);
    if (handedOff && !recordPublished && previousReservation && handoffPath) {
      try {
        const restore = () => rebindTaskReservation(
          options.rootDirectory,
          task.id,
          options.owner,
          {
            checkoutPath: options.rootDirectory,
            sourceCheckoutPath: handoffPath,
            branch: previousReservation?.branch ?? null,
            branchSelection: previousReservation?.branchSelection ?? null,
            workspaceId: previousReservation?.workspaceId ?? null,
          },
        );
        if (options.coordinationHeld) await restore();
        else await withCommonTaskLock(options.rootDirectory, task.id, "workspace-handoff-restore", restore);
      } catch (restoreError: unknown) {
        detail += `; reservation restore failed: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}. Run apk task recover ${task.id} --actor <operator> --reason "<reason>" --apply after inspection.`;
      }
    }
    await releaseBranchReservation(options.rootDirectory, branch, options.owner);
    onError?.(`Workspace creation did not complete: ${detail}`);
    throw new WorkspaceSafetyError(`Workspace creation did not complete: ${detail}`);
  }
}

async function committedMutableTasks(
  rootDirectory: string,
  taskDirectory: string,
  taskId: string,
  baselineSha: string,
): Promise<string[]> {
  const output = await git(rootDirectory, ["ls-tree", "-r", "--name-only", "-z", baselineSha, "--", taskDirectory]);
  const paths = output.split("\0").filter((path) => path.endsWith(".md") && !path.includes("/archive/"));
  if (paths.length > 500) {
    throw new WorkspaceSafetyError("The pinned snapshot contains too many task contracts to validate safely.");
  }
  const blockers: string[] = [];
  for (const path of paths) {
    let text: string;
    try {
      text = await git(rootDirectory, ["show", `${baselineSha}:${path}`]);
    } catch {
      continue;
    }
    const id = text.match(/^#\s+Task\s+(\d+)/m)?.[1];
    const state = text.match(/^State:\s*(\w+)/m)?.[1];
    if (id && id !== taskId && (state === "doing" || state === "review")) {
      blockers.push(`${id} (${state})`);
    }
  }
  return blockers;
}

async function finalizePreparedWorkspace(
  intent: WorkspaceCreationIntent,
  recordsRoot: string,
  baseReal: string,
): Promise<WorkspaceRecord> {
  const worktreeReal = await realpath(intent.worktreePath);
  if (normalizePathCase(worktreeReal) !== normalizePathCase(intent.worktreePath)) {
    throw new WorkspaceSafetyError(`Workspace ${intent.id} path resolves through a symlink; inspect it before prepare.`);
  }
  if (!isContainedWithin(baseReal, worktreeReal)) {
    throw new WorkspaceSafetyError(`Workspace ${intent.id} destination is outside the canonical workspace base; inspect it.`);
  }
  const gitDir = await worktreeGitDirectory(worktreeReal);
  if (!gitDir) throw new WorkspaceSafetyError(`Workspace ${intent.id} has no resolvable Git administration directory.`);
  const adminDir = await verifyWorktreeAdministration(recordsRoot, worktreeReal, worktreeReal, gitDir, intent.worktreeId);
  const existingMarker = await readWorkspaceMarker(adminDir);
  if (existingMarker && (
    existingMarker.id !== intent.id
    || existingMarker.taskId !== intent.taskId
    || existingMarker.worktreeId !== intent.worktreeId
  )) {
    throw new WorkspaceSafetyError(`Workspace ${intent.id} marker does not match its creation intent; inspect it manually.`);
  }
  let markerValue = existingMarker?.marker;
  if (!existingMarker) {
    markerValue = randomBytes(16).toString("hex");
    await writeFile(join(adminDir, WORKSPACE_MARKER_FILE), `${JSON.stringify({
      protocol: WORKSPACE_PROTOCOL,
      id: intent.id,
      taskId: intent.taskId,
      worktreeId: intent.worktreeId,
      marker: markerValue,
    }, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  }
  const candidateRevision = (await git(worktreeReal, ["rev-parse", "HEAD"])).trim();
  const record: WorkspaceRecord = {
    protocol: WORKSPACE_PROTOCOL,
    ...(intent.branchSelection ? { branchSelection: intent.branchSelection } : {}),
    id: intent.id,
    taskId: intent.taskId,
    owner: intent.owner,
    branch: intent.branch,
    worktreePath: worktreeReal,
    worktreeId: intent.worktreeId,
    repositoryId: intent.repositoryId,
    baselineHeadSha: intent.baselineHeadSha,
    candidateRevision,
    marker: markerValue!,
    createdAt: new Date().toISOString(),
  };
  const recordPath = workspaceRecordPath(recordsRoot, intent.id);
  await resolveContainedAgenticPath(recordsRoot, relative(recordsRoot, recordPath).replace(/\\/g, "/"), "file");
  await mkdir(join(recordsRoot, WORKSPACE_RECORDS_DIR), { recursive: true });
  await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  await removeWorkspaceIntent(recordsRoot, intent.id);
  return record;
}

async function validateManagedResumeRecord(
  record: WorkspaceRecord,
  canonical: CanonicalWorkspaceContext,
  baseReal: string,
): Promise<string> {
  if (!canonical.repositoryIds.includes(record.repositoryId)) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} belongs to a different repository identity; prepare fails closed.`);
  }
  const targetReal = await realpath(record.worktreePath);
  if (!isContainedWithin(baseReal, targetReal)) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} target is outside the canonical workspace base; prepare fails closed.`);
  }
  if (record.worktreeId !== `worktree:${hashText(normalizePathCase(targetReal))}`) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} worktree identity does not match its path; prepare fails closed.`);
  }
  const entry = findWorktreeEntry(canonical.worktrees, targetReal);
  if (!entry || entry.bare || entry.locked || entry.prunable || entry.detached || !entry.branch) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} has no live attached native registration; prepare fails closed.`);
  }
  if (entry.branch.replace(/^refs\/heads\//, "") !== record.branch) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} branch does not match its registration; prepare fails closed.`);
  }
  const gitDir = await worktreeGitDirectory(targetReal);
  if (!gitDir) throw new WorkspaceSafetyError(`Workspace ${record.id} administration is unreadable; prepare fails closed.`);
  const adminReal = await realpath(gitDir);
  const adminRel = relative(canonical.commonDir, adminReal);
  if (!adminRel || adminRel.startsWith("..") || adminRel.includes("..")) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} administration is outside the canonical common store; prepare fails closed.`);
  }
  const marker = await readWorkspaceMarker(adminReal);
  if (!marker || marker.id !== record.id || marker.taskId !== record.taskId || marker.worktreeId !== record.worktreeId || marker.marker !== record.marker) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} ownership marker does not match its record; prepare fails closed.`);
  }
  return targetReal;
}

async function validateResumableTarget(
  rootDirectory: string,
  taskId: string,
  taskDirectory: string,
  owner: string,
  expectedBaseline?: string,
  selection?: BranchSelection,
): Promise<void> {
  let task;
  try {
    const taskPath = await findTaskFile(rootDirectory, taskId, taskDirectory);
    task = (await loadTaskFile(taskPath)).task;
  } catch {
    throw new WorkspaceSafetyError(`Task ${taskId} has a managed workspace but its task contract is unreadable; inspect it before prepare.`);
  }
  if (task.state === "todo") {
    if (task.id !== taskId) throw new WorkspaceSafetyError("Workspace task ID changed.");
    if (expectedBaseline && selection) await verifyPinnedTodo(rootDirectory, task, taskDirectory, expectedBaseline, selection);
    return;
  }
  if (task.state === "doing" && task.owner === owner) {
    const baseline = await readTaskBaseline(rootDirectory, taskId);
    if (!baseline) throw new WorkspaceSafetyError(`Task ${taskId} workspace is doing but has no claim baseline; inspect it before prepare.`);
    if (expectedBaseline && baseline.headSha && baseline.headSha !== expectedBaseline) {
      throw new WorkspaceSafetyError(`Task ${taskId} claim baseline does not match the workspace record; inspect it before prepare.`);
    }
    return;
  }
  throw new WorkspaceSafetyError(`Task ${taskId} workspace is ${task.state}/${task.owner}; prepare cannot adopt it.`);
}

async function validatePendingIntent(
  intent: WorkspaceCreationIntent,
  canonical: CanonicalWorkspaceContext,
  baseReal: string,
): Promise<void> {
  if (!canonical.repositoryIds.includes(intent.repositoryId)) {
    throw new WorkspaceSafetyError(`Workspace intent ${intent.id} belongs to a different repository identity; prepare fails closed.`);
  }
  const targetReal = await realpathAllowMissing(intent.worktreePath);
  if (!isContainedWithin(baseReal, targetReal)) {
    throw new WorkspaceSafetyError(`Workspace intent ${intent.id} target is outside the canonical workspace base; prepare fails closed.`);
  }
  if (intent.worktreeId !== `worktree:${hashText(normalizePathCase(targetReal))}`) {
    throw new WorkspaceSafetyError(`Workspace intent ${intent.id} worktree identity does not match its path; prepare fails closed.`);
  }
  const entry = findWorktreeEntry(canonical.worktrees, targetReal);
  if (!entry || entry.bare || entry.locked || entry.prunable || entry.detached || !entry.branch) {
    throw new WorkspaceSafetyError(`Workspace intent ${intent.id} has no live attached native registration; prepare fails closed.`);
  }
  if (entry.branch.replace(/^refs\/heads\//, "") !== intent.branch) {
    throw new WorkspaceSafetyError(`Workspace intent ${intent.id} branch does not match its registration; prepare fails closed.`);
  }
  const gitDir = await worktreeGitDirectory(targetReal);
  if (!gitDir) throw new WorkspaceSafetyError(`Workspace intent ${intent.id} administration is unreadable; prepare fails closed.`);
  const adminReal = await realpath(gitDir);
  const adminRel = relative(canonical.commonDir, adminReal);
  if (!adminRel || adminRel.startsWith("..") || adminRel.includes("..")) {
    throw new WorkspaceSafetyError(`Workspace intent ${intent.id} administration is outside the canonical common store; prepare fails closed.`);
  }
  const marker = await readWorkspaceMarker(adminReal);
  if (marker && (marker.id !== intent.id || marker.taskId !== intent.taskId || marker.worktreeId !== intent.worktreeId)) {
    throw new WorkspaceSafetyError(`Workspace intent ${intent.id} marker does not match the intent; prepare fails closed.`);
  }
}

/**
 * One-step coordinator prepare: validate an unclaimed todo task in a pinned
 * snapshot, reserve it, create a canonical managed worktree, hand the
 * reservation to the new checkout, and claim it there. The caller holds the
 * canonical workspace lock and then the shared task coordination lock.
 */
export async function prepareWorkspace(options: PrepareWorkspaceOptions): Promise<PrepareWorkspaceResult> {
  await requireCompleteGitHistory(options.rootDirectory);
  const canonical = await canonicalContext(options.rootDirectory);
  const config = await readAgenticConfigFile(options.rootDirectory);
  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, config.taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  if (task.state !== "todo" || task.owner !== "none") {
    throw new WorkspaceSafetyError(
      `Task ${task.id} is ${task.state}/${task.owner}; prepare requires an unclaimed todo task.`,
    );
  }
  await requireWorkspaceTaskAdmission(options.rootDirectory, config.taskDirectory, task);
  const before = await planWorkspaceMutation(options);
  const baseline = before?.baselineHeadSha ?? options.baseline ?? "HEAD";
  let baselineSha: string;
  try {
    baselineSha = (await git(options.rootDirectory, ["rev-parse", "--verify", `${baseline}^{commit}`])).trim();
  } catch {
    throw new WorkspaceSafetyError(`Unknown prepare baseline revision: ${baseline}`);
  }
  const taskRel = relative(options.rootDirectory, taskPath).replace(/\\/g, "/");
  let baselineText: string;
  try {
    baselineText = await git(options.rootDirectory, ["show", `${baselineSha}:${taskRel}`]);
  } catch {
    throw new WorkspaceSafetyError(
      `Task ${task.id} contract is not present at ${baselineSha.slice(0, 12)}; commit the task before prepare.`,
    );
  }
  const baselineState = baselineText.match(/^State:\s*(\w+)/m)?.[1];
  const baselineOwner = baselineText.match(/^Owner:\s*(.+)$/m)?.[1]?.trim();
  if (baselineState !== "todo" || (baselineOwner !== undefined && baselineOwner !== "none")) {
    throw new WorkspaceSafetyError(
      `Task ${task.id} is ${baselineState ?? "unknown"}/${baselineOwner ?? "unknown"} at the pinned snapshot; prepare requires an unclaimed todo task.`,
    );
  }
  const blockers = await committedMutableTasks(options.rootDirectory, config.taskDirectory, task.id, baselineSha);
  if (blockers.length > 0) {
    throw new WorkspaceSafetyError(
      `The pinned snapshot already contains mutable task(s): ${blockers.join(", ")}. Release them before prepare.`,
    );
  }

  const recordsRoot = canonical.primaryRoot;
  return withWorkspaceLock(canonical.primaryRoot, options.taskId, "workspace prepare", () => withCommonTaskLock(
    options.rootDirectory,
    options.taskId,
    "prepare",
    async () => {
      const current = await planWorkspaceMutation(options);
      recheckBranchPlan(before, current, options);
      if (current) await requireAgent(options.rootDirectory, options.owner);
      const branchSelection = selectionFromPlan(current);
      const lockedCanonical = await canonicalContext(options.rootDirectory);
      const canonicalBase = await resolveContainedWorkspaceBase(lockedCanonical.primaryRoot);
      const currentTask = (await loadTaskFile(await findTaskFile(options.rootDirectory, options.taskId, config.taskDirectory))).task;
      if (currentTask.state !== "todo" || currentTask.owner !== "none") {
        throw new WorkspaceSafetyError(
          `Task ${task.id} changed to ${currentTask.state}/${currentTask.owner}; prepare requires an unclaimed todo task.`,
        );
      }
      await requireWorkspaceTaskAdmission(options.rootDirectory, config.taskDirectory, currentTask);
      const existingRecords = (await readAllWorkspaceRecords(recordsRoot)).records
        .filter((record) => record.taskId === task.id);
      if (existingRecords.length > 1) {
        throw new WorkspaceSafetyError(`Task ${task.id} has multiple managed workspaces; inspect them before prepare.`);
      }
      const existingRecord = existingRecords[0];
      if (existingRecord && existingRecord.owner !== options.owner) {
        throw new WorkspaceSafetyError(
          `Task ${task.id} has a managed workspace ${existingRecord.id} owned by ${existingRecord.owner}; the caller ${options.owner} cannot adopt it.`,
        );
      }
      const intents = (await readAllWorkspaceIntents(recordsRoot)).intents
        .filter((intent) => intent.taskId === task.id);
      if (intents.length > 1) {
        throw new WorkspaceSafetyError(`Task ${task.id} has multiple creation intents; inspect them before prepare.`);
      }
      const pendingIntent = existingRecord ? undefined : intents[0];
      if (pendingIntent && pendingIntent.owner !== options.owner) {
        throw new WorkspaceSafetyError(
          `Task ${task.id} has an interrupted prepare intent owned by ${pendingIntent.owner}; the caller ${options.owner} cannot adopt it.`,
        );
      }
      if (existingRecord) {
        if (!(await pathExists(existingRecord.worktreePath))) {
          throw new WorkspaceSafetyError(
            `Task ${task.id} has a managed workspace record ${existingRecord.id} but its checkout is missing; clean up or adopt it before prepare.`,
          );
        }
        await validateManagedResumeRecord(existingRecord, lockedCanonical, canonicalBase);
        await validateResumableTarget(existingRecord.worktreePath, task.id, config.taskDirectory, options.owner, existingRecord.baselineHeadSha, existingRecord.branchSelection);
      }
      if (pendingIntent) {
        await validatePendingIntent(pendingIntent, lockedCanonical, canonicalBase);
        const previewEntry = findWorktreeEntry(lockedCanonical.worktrees, pendingIntent.worktreePath);
        if (previewEntry && !previewEntry.prunable && !previewEntry.locked && (await pathExists(pendingIntent.worktreePath))) {
          await validateResumableTarget(pendingIntent.worktreePath, task.id, config.taskDirectory, options.owner, pendingIntent.baselineHeadSha, pendingIntent.branchSelection);
        }
      }
      let reservation = await readTaskReservation(options.rootDirectory, task.id);
      if (reservation && reservation.owner !== options.owner) {
        throw new WorkspaceSafetyError(
          `Task ${task.id} is reserved in the shared Git scope by ${reservation.owner}; the caller ${options.owner} cannot prepare it.`,
        );
      }
      if (reservation) {
        const binding = await reservationCheckoutBinding(options.rootDirectory, reservation);
        const resumeTargetId = existingRecord
          ? await checkoutIdForPath(existingRecord.worktreePath)
          : pendingIntent
            ? await checkoutIdForPath(pendingIntent.worktreePath)
            : undefined;
        if (!binding.invoking && reservation.checkoutId !== resumeTargetId) {
          throw new WorkspaceSafetyError(
            `Task ${task.id} reservation is bound to another checkout (${binding.checkoutPath ?? "unavailable"}); recover it first.`,
          );
        }
      } else {
        await acquireTaskReservation(options.rootDirectory, task.id, options.owner, { branchSelection });
        reservation = await readTaskReservation(options.rootDirectory, task.id);
        await options.hooks?.afterReservation?.();
      }

      if (existingRecord) {
        if (!(await pathExists(existingRecord.worktreePath))) {
          throw new WorkspaceSafetyError(
            `Task ${task.id} has a managed workspace record ${existingRecord.id} but its checkout is missing; clean up or adopt it before prepare.`,
          );
        }
        await validateManagedResumeRecord(existingRecord, lockedCanonical, canonicalBase);
        await removeWorkspaceIntent(recordsRoot, existingRecord.id).catch(() => undefined);
        const targetId = await checkoutIdForPath(existingRecord.worktreePath);
        if (reservation?.checkoutId !== targetId) {
          await rebindTaskReservation(options.rootDirectory, task.id, options.owner, {
            checkoutPath: existingRecord.worktreePath,
            sourceCheckoutPath: options.rootDirectory,
          });
        }
        let targetTask;
        try {
          const targetTaskPath = await findTaskFile(existingRecord.worktreePath, task.id, config.taskDirectory);
          targetTask = (await loadTaskFile(targetTaskPath)).task;
        } catch {
          throw new WorkspaceSafetyError(
            `Task ${task.id} has a managed workspace but its task contract is unreadable; inspect it before prepare.`,
          );
        }
        const targetBaseline = await readTaskBaseline(existingRecord.worktreePath, task.id);
        if (targetTask.state === "doing" && targetTask.owner === options.owner && !targetBaseline) {
          throw new WorkspaceSafetyError(
            `Task ${task.id} workspace is doing but has no claim baseline; inspect it before prepare.`,
          );
        }
        if (targetTask.state === "todo") {
          await claimTask({
            rootDirectory: existingRecord.worktreePath,
            taskDirectory: config.taskDirectory,
            taskId: task.id,
            owner: options.owner,
            coordinationHeld: true,
          });
        } else if (targetTask.state !== "doing" || targetTask.owner !== options.owner) {
          throw new WorkspaceSafetyError(
            `Task ${task.id} workspace is ${targetTask.state}/${targetTask.owner}; prepare cannot adopt it.`,
          );
        }
        await options.hooks?.afterClaim?.();
        return { record: existingRecord, checkoutPath: existingRecord.worktreePath, claimed: true };
      }

      if (pendingIntent) {
        const intentBaseReal = await realpathAllowMissing(pendingIntent.base);
        if (!isContainedWithin(lockedCanonical.primaryRoot, intentBaseReal)) {
          throw new WorkspaceSafetyError(
            `Task ${task.id} interrupted workspace intent ${pendingIntent.id} targets a base outside the repository; inspect and preserve it.`,
          );
        }
        await validatePendingIntent(pendingIntent, lockedCanonical, canonicalBase);
        const entry = findWorktreeEntry(lockedCanonical.worktrees, pendingIntent.worktreePath);
        if (entry && !entry.prunable && !entry.locked && (await pathExists(pendingIntent.worktreePath))) {
          const record = await finalizePreparedWorkspace(pendingIntent, recordsRoot, canonicalBase);
          const targetId = await checkoutIdForPath(record.worktreePath);
          if (reservation?.checkoutId !== targetId) {
            await rebindTaskReservation(options.rootDirectory, task.id, options.owner, {
              checkoutPath: record.worktreePath,
              sourceCheckoutPath: options.rootDirectory,
            });
          }
          const targetTaskPath = await findTaskFile(record.worktreePath, task.id, config.taskDirectory);
          const targetTask = (await loadTaskFile(targetTaskPath)).task;
          if (targetTask.state === "todo") {
            await claimTask({
              rootDirectory: record.worktreePath,
              taskDirectory: config.taskDirectory,
              taskId: task.id,
              owner: options.owner,
              coordinationHeld: true,
            });
          } else if (targetTask.state !== "doing" || targetTask.owner !== options.owner) {
            throw new WorkspaceSafetyError(
              `Task ${task.id} resumed workspace is ${targetTask.state}/${targetTask.owner}; prepare cannot adopt it.`,
            );
          }
          await options.hooks?.afterClaim?.();
          return { record, checkoutPath: record.worktreePath, claimed: true };
        }
        if (entry || (await pathExists(pendingIntent.worktreePath))) {
          throw new WorkspaceSafetyError(
            `Task ${task.id} has an interrupted workspace intent at ${pendingIntent.worktreePath} that cannot be resumed safely; inspect it.`,
          );
        }
        await removeWorkspaceIntent(recordsRoot, pendingIntent.id).catch(() => undefined);
      }

      const name = options.name ?? `prepare-${task.id}`;
      const created = await createWorkspaceLocked({
        rootDirectory: options.rootDirectory,
        taskId: options.taskId,
        owner: options.owner,
        branch: current?.branch ?? options.branch,
        branchSelection,
        name,
        baseline: baselineSha,
        allowTodoTask: true,
        coordinationHeld: true,
        prepareHooks: options.hooks,
      });
      await claimTask({
        rootDirectory: created.record.worktreePath,
        taskDirectory: config.taskDirectory,
        taskId: task.id,
        owner: options.owner,
        coordinationHeld: true,
      });
      await options.hooks?.afterClaim?.();
      return { record: created.record, checkoutPath: created.record.worktreePath, claimed: true };
    },
    options.coordination,
  ));
}

interface SafetyAssessment {
  proof?: CleanupProof;
  ownershipProven?: boolean;
  state: WorkspaceState;
  safeToCleanup: boolean;
  reason: string;
  nextAction: string;
}

export async function assessWorkspaceSafety(
  rootDirectory: string,
  record: WorkspaceRecord,
  options: { repoRoot?: string; gitWorktrees?: readonly GitWorktreeEntry[]; baseDirectory?: string; repositoryIds?: readonly string[]; taskRootDirectory?: string; ownershipOnly?: boolean } = {},
): Promise<SafetyAssessment> {
  const repoRoot = options.repoRoot ?? await resolveRepositoryRoot(rootDirectory);
  const expectedRepositoryIds = options.repositoryIds ?? [`repository:${hashText(normalizePathCase(repoRoot))}`];
  if (!expectedRepositoryIds.includes(record.repositoryId)) {
    return { state: "foreign", safeToCleanup: false, reason: "Workspace record belongs to a different repository identity.", nextAction: "do not delete; inspect the record manually" };
  }

  let baseReal: string;
  try {
    baseReal = await resolveContainedWorkspaceBase(repoRoot, options.baseDirectory);
  } catch (error: unknown) {
    return {
      state: "unsafe",
      safeToCleanup: false,
      reason: error instanceof Error ? error.message : String(error),
      nextAction: "inspect the workspace base and the checkout manually; automatic cleanup is refused",
    };
  }

  const recordPathNormalized = normalizePathCase(resolve(record.worktreePath));
  if (recordPathNormalized === normalizePathCase(await realpath(repoRoot))) {
    return { state: "unsafe", safeToCleanup: false, reason: "Workspace path resolves to the repository root.", nextAction: "remove the record manually after review" };
  }

  const exists = await pathExists(record.worktreePath);
  const worktreeReal = exists ? await realpath(record.worktreePath) : await realpathAllowMissing(record.worktreePath);
  if (!isContainedWithin(baseReal, worktreeReal)) {
    return { state: "unsafe", safeToCleanup: false, reason: "Workspace path is outside the allowed workspace area.", nextAction: "remove the record manually after review" };
  }

  const gitWorktrees = options.gitWorktrees ?? await listGitWorktrees(repoRoot);
  const registration = findWorktreeEntry(gitWorktrees, worktreeReal);

  if (!exists) {
    if (registration) {
      return { state: "unregistered", safeToCleanup: false, reason: "Worktree path is missing but still registered in Git.", nextAction: `run git worktree prune in the repository, then re-check workspace ${record.id}` };
    }
    return { state: "missing", safeToCleanup: true, reason: "Managed worktree no longer exists and Git has no registration.", nextAction: `apk workspaces cleanup ${record.id} --apply to remove stale metadata` };
  }

  if (!registration) {
    return { state: "foreign", safeToCleanup: false, reason: "Path exists but is not a registered Git worktree of this repository.", nextAction: "do not delete; inspect the path manually" };
  }
  if (registration.locked) {
    return cleanupHold("The native Git worktree registration is locked.");
  }
  if (registration.detached) {
    return { state: "ambiguous", safeToCleanup: false, reason: "Registered worktree is detached; branch ownership cannot be proven.", nextAction: "do not delete; inspect the worktree manually" };
  }
  const registeredBranch = registration.branch?.replace(/^refs\/heads\//, "");
  if (!registeredBranch || registeredBranch !== record.branch) {
    return { state: "foreign", safeToCleanup: false, reason: "Git worktree branch does not match the APK record.", nextAction: "do not delete; inspect the worktree manually" };
  }

  const gitDir = await worktreeGitDirectory(record.worktreePath);
  if (!gitDir) {
    return { state: "ambiguous", safeToCleanup: false, reason: "Cannot resolve the worktree Git directory.", nextAction: "inspect the worktree manually" };
  }
  const marker = await readWorkspaceMarker(gitDir);
  if (
    !marker
    || marker.id !== record.id
    || marker.taskId !== record.taskId
    || marker.marker !== record.marker
    || marker.worktreeId !== record.worktreeId
    || marker.runId !== record.runId
    || marker.resourceId !== record.resourceId
  ) {
    return { state: "foreign", safeToCleanup: false, reason: "Ownership marker is missing or does not match the APK record.", nextAction: "do not delete; inspect the path manually" };
  }

  const currentWorktreeId = `worktree:${hashText(normalizePathCase(worktreeReal))}`;
  if (currentWorktreeId !== record.worktreeId) {
    return { state: "foreign", safeToCleanup: false, reason: "Worktree path no longer matches the recorded worktree identity.", nextAction: "do not delete; inspect the path manually" };
  }

  if (options.ownershipOnly) {
    // This deliberately cannot authorize cleanup; it only proves the source
    // identity for an explicitly non-destructive preservation checkpoint.
    return { state: "active", ownershipProven: true, safeToCleanup: false, reason: "Exact APK-owned registered worktree.", nextAction: "preserve only; cleanup assessment not performed" };
  }

  let dirty: string[];
  try {
    const lines = (await git(record.worktreePath, ["status", "--porcelain"]))
      .split(/\r?\n/)
      .filter((line) => line.length > 0);
    const agenticOnly = lines.some((line) => line.startsWith("?? ") && line.slice(3).replace(/\/+$/, "") === ".agentic")
      ? await apkLifecycleDirectoryIsExact(record.worktreePath)
      : undefined;
    dirty = [];
    for (const line of lines) {
      // APK-owned runtime state is not user work even when the host project
      // has not adopted the generated ignore rules yet.
      if (line.startsWith("?? ") && await isAllowedUntrackedLifecyclePath(record.worktreePath, line.slice(3), agenticOnly)) continue;
      dirty.push(line);
    }
  } catch {
    return { state: "ambiguous", safeToCleanup: false, reason: "Cannot read worktree Git status.", nextAction: "inspect the worktree manually" };
  }
  if (dirty.length > 0) {
    return { state: "active", safeToCleanup: false, reason: "Worktree has uncommitted or unmerged changes.", nextAction: `commit, stash, or discard the work in ${record.worktreeId} before cleanup` };
  }

  if (record.runId) {
    const runState = await assessWorkspaceRun(options.taskRootDirectory ?? rootDirectory, record.taskId, record.runId, record.resourceId);
    if (runState.state === "active") {
      return { state: "active", safeToCleanup: false, reason: `Workspace is bound to an open activated run: ${runState.reason}`, nextAction: `finish or release run ${record.runId} before cleanup` };
    }
    if (runState.state === "unknown") {
      return { state: "unknown", safeToCleanup: false, reason: `Cannot prove the bound run is inactive: ${runState.reason}`, nextAction: `inspect run ${record.runId} session state manually; automatic cleanup is refused` };
    }
  }

  return { state: "active", safeToCleanup: true, reason: "Exact APK-owned worktree with a clean, registered Git state.", nextAction: `apk workspaces cleanup ${record.id} --apply` };
}

export const WORKSPACE_RUN_STATES = ["active", "terminal", "unknown"] as const;
export type WorkspaceRunState = (typeof WORKSPACE_RUN_STATES)[number];

export interface WorkspaceRunAssessment {
  state: WorkspaceRunState;
  reason: string;
}

/**
 * Resolve a bound worker run's lifecycle and canonical resource identity without
 * ever treating an unreadable or malformed record as inactive. An activated
 * session is active only while its task is still open; a done/canceled task
 * makes the activation historical. When the record carries a resourceId it must
 * match the canonical session resource exactly. Any uncertainty fails closed to
 * `unknown`, which refuses destructive cleanup.
 */
export async function assessWorkspaceRun(
  rootDirectory: string,
  taskId: string,
  runId: string,
  expectedResourceId?: string,
): Promise<WorkspaceRunAssessment> {
  const binding = await resolveCanonicalRunBinding(
    rootDirectory,
    taskId,
    runId,
    expectedResourceId !== undefined ? { resourceId: expectedResourceId } : {},
  );
  if (binding.status === "unavailable") {
    return { state: "unknown", reason: `canonical worker-session state unavailable: ${binding.reason}` };
  }
  if (binding.status === "missing") {
    return { state: "unknown", reason: "no canonical worker-session record for the bound run" };
  }
  if (binding.status === "malformed") {
    return { state: "unknown", reason: "bound worker-session metadata is malformed" };
  }
  if (binding.status === "mismatch") {
    return { state: "unknown", reason: `bound run/resource identity mismatch: ${binding.reason}` };
  }
  if (!binding.activated) {
    return { state: "unknown", reason: "bound worker session has no activation marker" };
  }

  let taskState: TaskState;
  try {
    const config = await readAgenticConfigFile(rootDirectory);
    const taskPath = await findTaskFile(rootDirectory, taskId, config.taskDirectory);
    const { task } = await loadTaskFile(taskPath);
    taskState = task.state;
  } catch (error: unknown) {
    return { state: "unknown", reason: `cannot resolve the bound task state: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (taskState === "done" || taskState === "canceled") {
    return { state: "terminal", reason: `bound task is ${taskState}; activation is historical` };
  }
  return { state: "active", reason: `bound task is ${taskState}` };
}

/**
 * F05 relocation diagnostic: workspace records carry the path-bound repository
 * identity and the absolute checkout path they were created for.
 */
export async function detectRepositoryRelocation(rootDirectory: string): Promise<string | undefined> {
  let canonical: CanonicalWorkspaceContext;
  try {
    canonical = await canonicalContext(rootDirectory);
  } catch {
    return undefined;
  }
  const { records } = await readAllWorkspaceRecords(canonical.primaryRoot).catch(() => ({ records: [] as WorkspaceRecord[] }));
  const foreign = records.find((record) => !canonical.repositoryIds.includes(record.repositoryId));
  if (!foreign) return undefined;
  const marker = `/${DEFAULT_WORKSPACE_BASE}/`;
  const normalized = foreign.worktreePath.replace(/\\/g, "/");
  const original = normalized.includes(marker) ? normalized.slice(0, normalized.indexOf(marker)) : undefined;
  return `Repository identity changed: workspace ${foreign.id} was recorded for ${original ?? "another repository path"}, but this checkout is ${canonical.primaryRoot}. APK lifecycle identity is path-bound (F05), so claims, reservations, verification attribution and historical Gate for that history refuse here. Move the repository back${original ? ` to ${original}` : ""} to continue it; see docs/task-system.md, Repository relocation.`;
}

export async function listWorkspaceStatuses(
  rootDirectory: string,
  options: { baseDirectory?: string } = {},
): Promise<WorkspaceStatusEntry[]> {
  // Listing shows which workspaces cleanup can remove, so it uses the same
  // recovery source bound as cleanup itself.
  return withLifecycleRecoveryBudget(() => listWorkspaceStatusesBudgeted(rootDirectory, options));
}

async function listWorkspaceStatusesBudgeted(
  rootDirectory: string,
  options: { baseDirectory?: string },
): Promise<WorkspaceStatusEntry[]> {
  let canonical;
  try {
    canonical = await canonicalContext(rootDirectory);
  } catch {
    canonical = undefined;
  }
  const recordsRoot = canonical?.primaryRoot ?? rootDirectory;
  const { records, malformed } = await readAllWorkspaceRecords(recordsRoot);
  const gitWorktrees = canonical?.worktrees ?? [];
  const entries: WorkspaceStatusEntry[] = [];
  const { intents, malformed: malformedIntents } = await readAllWorkspaceIntents(recordsRoot);
  for (const intent of intents) {
    if (records.some((record) => record.id === intent.id)) continue;
    entries.push({
      id: intent.id,
      taskId: intent.taskId,
      branch: intent.branch,
      worktreeId: intent.worktreeId,
      state: "ambiguous",
      safeToCleanup: false,
      reason: `Unresolved workspace creation intent for task ${intent.taskId}; baseline ${intent.baselineHeadSha.slice(0, 12)}, destination ${intent.worktreePath}.`,
      nextAction: "inspect the intent, registration and checkout manually; APK will not remove or overwrite surviving creation data",
    });
  }
  for (const id of malformedIntents) {
    entries.push({
      id,
      taskId: "unknown",
      branch: "unknown",
      worktreeId: "unknown",
      state: "ambiguous",
      safeToCleanup: false,
      reason: "Workspace creation intent is malformed and cannot be verified.",
      nextAction: "inspect the intent manually; automatic cleanup is refused",
    });
  }
  for (const id of malformed) {
    entries.push({
      id,
      taskId: "unknown",
      branch: "unknown",
      worktreeId: "unknown",
      state: "ambiguous",
      safeToCleanup: false,
      reason: "Workspace record is malformed and cannot be verified.",
      nextAction: "inspect the record manually; automatic cleanup is refused",
    });
  }
  // Inventory performs the identical classifier once per record, but reuses
  // immutable command-local Git facts instead of repeating target and ref
  // queries for every worktree. Apply still resolves everything fresh.
  const [reservationContext, cleanupTarget, branchTips] = canonical ? await Promise.all([
    resolveReservationContext(canonical.primaryRoot),
    resolveCleanupTarget(canonical.primaryRoot).catch(() => undefined),
    listBranchTips(canonical.primaryRoot).catch(() => undefined),
  ]) : [undefined, undefined, undefined];
  const pendingRemoval = canonical && await readPendingLifecycleRemoval(canonical.primaryRoot);
  if (pendingRemoval && (pendingRemoval.state === "unreadable" || !records.some((record) => record.id === pendingRemoval.workspaceId))) {
    entries.push({
      id: pendingRemoval.workspaceId, taskId: "unknown", branch: "unknown", worktreeId: "unknown",
      state: "ambiguous", safeToCleanup: false,
      reason: `Removal pending (${pendingRemoval.state}): ${pendingRemoval.detail}`,
      nextAction: pendingRemoval.state === "unreadable" ? pendingRemoval.next
        : "retain the removal intent and receipt; the matching workspace record is unavailable",
    });
  }
  for (const record of records) {
    if (pendingRemoval) {
      const targetsRecord = pendingRemoval.workspaceId === record.id;
      entries.push({
        id: record.id, taskId: record.taskId,
        ...(record.runId ? { runId: record.runId } : {}),
        ...(record.resourceId ? { resourceId: record.resourceId } : {}),
        branch: record.branch, worktreeId: record.worktreeId, state: "ambiguous", safeToCleanup: false,
        reason: targetsRecord
          ? `Removal pending (${pendingRemoval.state}): ${pendingRemoval.detail}; this checkout is fenced.`
          : pendingRemoval.state === "unreadable"
            ? `Cleanup is unavailable until the pending removal intent can be read: ${pendingRemoval.detail}`
            : `Workspace ${pendingRemoval.workspaceId} has a pending removal. Cleanups run one at a time.`,
        nextAction: targetsRecord || pendingRemoval.state === "unreadable" ? pendingRemoval.next
          : `inspect the pending removal for ${pendingRemoval.workspaceId} before retrying this cleanup`,
      });
      continue;
    }
    const taskRoot = await resolveTaskRoot(record, canonical?.primaryRoot ?? rootDirectory, rootDirectory);
    const assessment = canonical ? await assessWorkspaceCleanup(canonical.primaryRoot, record, {
      requestedId: record.id,
      ...(canonical ? { repoRoot: canonical.primaryRoot, repositoryIds: canonical.repositoryIds } : {}),
      gitWorktrees,
      taskRootDirectory: taskRoot,
      ...(options.baseDirectory ? { baseDirectory: options.baseDirectory } : {}),
      ...(reservationContext ? { reservationContext } : {}),
      ...(cleanupTarget ? { cleanupTarget } : {}),
      ...(branchTips ? { branchTips } : {}),
    }) : {
      state: "unknown",
      safeToCleanup: false,
      reason: "Cannot establish the canonical Git worktree layout.",
      nextAction: "inspect the Git layout; automatic cleanup is refused",
    } satisfies SafetyAssessment;
    entries.push({
      id: record.id,
      taskId: record.taskId,
      ...(record.runId ? { runId: record.runId } : {}),
      ...(record.resourceId ? { resourceId: record.resourceId } : {}),
      branch: record.branch,
      worktreeId: record.worktreeId,
      state: assessment.state,
      safeToCleanup: assessment.safeToCleanup,
      reason: assessment.reason,
      nextAction: assessment.nextAction,
    });
  }
  return entries.sort((left, right) => left.id.localeCompare(right.id));
}

async function resolveTaskRoot(record: WorkspaceRecord, primaryRoot: string, invokingRoot: string): Promise<string> {
  for (const candidate of [record.worktreePath, primaryRoot, invokingRoot]) {
    if (!(await pathExists(candidate))) continue;
    try {
      const config = await readAgenticConfigFile(candidate);
      await findTaskFile(candidate, record.taskId, config.taskDirectory);
      return candidate;
    } catch {
      // Try the next checkout; task Markdown is checkout-local.
    }
  }
  return primaryRoot;
}

async function hasLegacySideWorkspace(pathValue: string): Promise<boolean> {
  if ((await pathExists(join(pathValue, DEFAULT_WORKSPACE_BASE)))
    || (await pathExists(join(pathValue, WORKSPACE_RECORDS_DIR)))) return true;
  const normalized = pathValue.replace(/\\/g, "/");
  const marker = `/${DEFAULT_WORKSPACE_BASE}/`;
  const index = normalized.indexOf(marker);
  if (index <= 0) return false;
  const ownerCheckout = normalized.slice(0, index);
  return pathExists(join(ownerCheckout, WORKSPACE_RECORDS_DIR));
}

export const WORKTREE_INVENTORY_PROTOCOL = "apk-worktree-inventory-v1";

export type WorktreeInventoryState =
  | "primary" | "managed" | "unmanaged-internal" | "unmanaged-external"
  | "stale" | "locked" | "detached" | "damaged" | "missing" | "unregistered" | "ambiguous"
  | "legacy-side-checkout";

export interface WorktreeInventoryEntry {
  worktreeId: string;
  state: WorktreeInventoryState;
  ownership: "proved" | "unmanaged" | "unknown";
  bindingConfidence: "proved" | "observed" | "none";
  reason: string;
  path?: string;
  head?: string;
  branch?: string;
  detached?: boolean;
  locked?: string;
  prunable?: string;
  workspaceId?: string;
  taskId?: string;
}

export interface WorktreeInventory {
  capacity: ReturnType<typeof projectCapacity>;
  protocol: typeof WORKTREE_INVENTORY_PROTOCOL;
  primary: { path: string; commonDir: string; repositoryId: string; branch?: string; head?: string };
  invokedFrom: string;
  entries: WorktreeInventoryEntry[];
  diagnostics: string[];
  complete: boolean;
  empty: boolean;
  nulPorcelain: boolean;
}

function worktreeIdForPath(pathValue: string): string {
  return `worktree:${hashText(normalizePathCase(resolve(pathValue)))}`;
}

async function resolveCommonDirectory(rootDirectory: string, repoRoot: string): Promise<{ commonDir: string; absoluteForm: boolean }> {
  try {
    const raw = (await git(rootDirectory, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim();
    return { commonDir: await realpath(isAbsolute(raw) ? raw : resolve(repoRoot, raw)), absoluteForm: true };
  } catch {
    const raw = (await git(rootDirectory, ["rev-parse", "--git-common-dir"])).trim();
    return { commonDir: await realpath(isAbsolute(raw) ? raw : resolve(repoRoot, raw)), absoluteForm: false };
  }
}

/**
 * Read-only inventory of the native Git common store. It observes registrations
 * and proved APK ownership; names or equal commits never confer ownership, and
 * external checkout configuration is never read to launch code.
 */
export async function listCommonGitWorktreeInventory(
  rootDirectory: string,
  options: { includePaths?: boolean } = {},
): Promise<WorktreeInventory> {
  const diagnostics: string[] = [];
  let repoRoot: string;
  try {
    repoRoot = await realpath((await git(rootDirectory, ["rev-parse", "--show-toplevel"])).trim());
  } catch (error: unknown) {
    return {
      protocol: WORKTREE_INVENTORY_PROTOCOL,
      capacity: projectCapacity(undefined, 0, 0, "unknown"),
      primary: { path: resolve(rootDirectory), commonDir: "unknown", repositoryId: "repository:unknown" },
      invokedFrom: resolve(rootDirectory),
      entries: [],
      diagnostics: [`Native Git inventory unavailable: ${error instanceof Error ? error.message : String(error)}`],
      complete: false,
      empty: true,
      nulPorcelain: false,
    };
  }

  let native: GitWorktreeEntry[];
  let nulPorcelain = true;
  try {
    native = parseGitWorktreePorcelain(await git(rootDirectory, ["worktree", "list", "--porcelain", "-z"]), true);
  } catch {
    native = parseGitWorktreePorcelain(await git(rootDirectory, ["worktree", "list", "--porcelain"]), false);
    nulPorcelain = false;
    diagnostics.push("NUL-delimited worktree porcelain unsupported by this Git; line parser used.");
  }

  const common = await resolveCommonDirectory(rootDirectory, repoRoot);
  if (!common.absoluteForm) diagnostics.push("Absolute common-directory form unsupported; resolved the relative form.");
  let canonical;
  try {
    canonical = await canonicalContext(rootDirectory);
  } catch (error: unknown) {
    canonical = undefined;
    diagnostics.push(`Canonical primary checkout unsupported: ${error instanceof Error ? error.message : String(error)}`);
  }
  const mainPath = canonical?.primaryRoot ?? repoRoot;
  const repositoryId = canonical?.repositoryId ?? "repository:unknown";
  let baseReal: string | undefined;
  try {
    baseReal = await resolveContainedWorkspaceBase(canonical?.primaryRoot ?? repoRoot);
  } catch (error: unknown) {
    baseReal = undefined;
    diagnostics.push(`Workspace base containment failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const recordsRoot = canonical?.primaryRoot ?? rootDirectory;

  const { records, malformed } = await readAllWorkspaceRecords(recordsRoot);
  const { intents, malformed: malformedIntents } = await readAllWorkspaceIntents(recordsRoot);
  const byPath = new Map(records.map((record) => [normalizePathCase(resolve(record.worktreePath)), record]));
  const byId = new Map(records.map((record) => [record.id, record]));

  const entries: WorktreeInventoryEntry[] = [];
  for (const entry of native) {
    const pathReal = await realpathAllowMissing(entry.path);
    const isPrimary = normalizePathCase(pathReal) === normalizePathCase(mainPath);
    const insideBase = isPrimary || (baseReal !== undefined && isContainedWithin(baseReal, pathReal));
    const record = byPath.get(normalizePathCase(pathReal));
    const includePath = (value: string) => (options.includePaths ? { path: value } : {});

    let proved = false;
    if (record && !isPrimary && !entry.locked && !entry.prunable && insideBase) {
      try {
        const gitDir = await worktreeGitDirectory(entry.path);
        if (gitDir) {
          const gitDirReal = await realpath(gitDir);
          const marker = await readWorkspaceMarker(gitDirReal);
          if (
            isContainedWithin(common.commonDir, gitDirReal)
            && marker
            && marker.id === record.id
            && marker.taskId === record.taskId
            && marker.marker === record.marker
            && marker.worktreeId === record.worktreeId
            && marker.worktreeId === worktreeIdForPath(pathReal)
            && entry.branch?.replace(/^refs\/heads\//, "") === record.branch
            && (canonical ? canonical.repositoryIds.includes(record.repositoryId) : record.repositoryId === repositoryId)
          ) proved = true;
        }
      } catch {
        proved = false;
      }
    }

    let damaged = false;
    if (entry.head && !entry.prunable) {
      try {
        await git(rootDirectory, ["cat-file", "-e", `${entry.head}^{commit}`]);
      } catch {
        damaged = true;
        diagnostics.push(`Worktree ${worktreeIdForPath(pathReal).slice(0, 24)} has an unreadable HEAD object.`);
      }
    }

    const legacySide = !isPrimary && !insideBase && await hasLegacySideWorkspace(entry.path);
    let state: WorktreeInventoryState;
    if (isPrimary) state = "primary";
    else if (legacySide) state = "legacy-side-checkout";
    else if (entry.locked) state = "locked";
    else if (damaged) state = "damaged";
    else if (entry.prunable || !(await pathExists(entry.path))) state = "stale";
    else if (entry.detached) state = "detached";
    else if (proved) state = "managed";
    else if (insideBase) state = "unmanaged-internal";
    else state = "unmanaged-external";

    const ownership: WorktreeInventoryEntry["ownership"] = proved
      ? "proved"
      : isPrimary || Boolean(record) || entry.locked || damaged || entry.prunable || entry.detached || legacySide
        ? "unknown"
        : "unmanaged";
    entries.push({
      worktreeId: worktreeIdForPath(pathReal),
      state,
      ownership,
      bindingConfidence: proved ? "proved" : isPrimary || Boolean(record) || legacySide ? "observed" : "none",
      reason: isPrimary
        ? "Primary worktree of this Git common store."
        : legacySide
          ? "Legacy side-checkout workspace base exists outside the canonical primary base; preserve it and migrate explicitly. Autonomous APK cleanup is refused."
        : proved
          ? `APK ownership proved for task ${record!.taskId} via marker, registration and common identity.`
          : entry.locked
            ? "Native worktree is locked; ownership is not inferred."
            : damaged
              ? "Registered HEAD object is unreadable; state is damaged and preserved."
              : entry.prunable
                ? "Native registration is prunable; preservation does not imply ownership."
                : insideBase
                  ? "Inside the workspace base without proved APK ownership; observe only."
                  : "External linked registration; observe only.",
      ...includePath(entry.path),
      ...(entry.head ? { head: entry.head } : {}),
      ...(entry.branch ? { branch: entry.branch } : {}),
      ...(entry.detached ? { detached: true } : {}),
      ...(entry.locked ? { locked: entry.locked } : {}),
      ...(entry.prunable ? { prunable: entry.prunable } : {}),
      ...(proved ? { workspaceId: record!.id, taskId: record!.taskId } : {}),
    });
  }

  const recordedPaths = new Set(native.map((entry) => normalizePathCase(resolve(entry.path))));
  for (const record of records) {
    if (recordedPaths.has(normalizePathCase(resolve(record.worktreePath)))) continue;
    const exists = await pathExists(record.worktreePath);
    entries.push({
      worktreeId: record.worktreeId,
      state: exists ? "unregistered" : "missing",
      ownership: "unknown",
      bindingConfidence: "observed",
      reason: exists
        ? "APK record exists but has no native registration; observe only."
        : "APK record exists but its checkout is absent; no ownership inferred.",
      ...(options.includePaths ? { path: record.worktreePath } : {}),
      ...(record.branch ? { branch: record.branch } : {}),
      workspaceId: record.id,
      taskId: record.taskId,
    });
  }
  for (const id of malformed) {
    entries.push({ worktreeId: `unknown:${id}`, state: "ambiguous", ownership: "unknown", bindingConfidence: "none", reason: "APK workspace record is malformed." });
  }
  for (const intent of intents) {
    if (byId.has(intent.id)) continue;
    entries.push({
      worktreeId: intent.worktreeId,
      state: "ambiguous",
      ownership: "unknown",
      bindingConfidence: "none",
      reason: `Pending creation intent for task ${intent.taskId}; no ownership claimed.`,
      ...(options.includePaths ? { path: intent.worktreePath } : {}),
      workspaceId: intent.id,
      taskId: intent.taskId,
    });
  }
  for (const id of malformedIntents) {
    entries.push({ worktreeId: `unknown:${id}`, state: "ambiguous", ownership: "unknown", bindingConfidence: "none", reason: "APK creation intent is malformed." });
  }

  let primary: GitWorktreeEntry | undefined;
  for (const entry of native) {
    if (normalizePathCase(await realpathAllowMissing(entry.path)) === normalizePathCase(mainPath)) {
      primary = entry;
      break;
    }
  }
  // Reuse the two native observations already made during inventory.
  const consistent = !diagnostics.length && canonical?.commonDir === common.commonDir
    && JSON.stringify(canonical.worktrees) === JSON.stringify(native)
    && !entries.some(entry => entry.state === "ambiguous");
  const capacity = projectCapacity(
    consistent ? native : undefined, records.length,
    entries.filter(entry => entry.ownership === "proved").length,
    await pendingCleanup(canonical?.commonDir),
  );
  return {
    protocol: WORKTREE_INVENTORY_PROTOCOL,
    capacity,
    primary: {
      path: mainPath,
      commonDir: common.commonDir,
      repositoryId,
      ...(primary?.branch ? { branch: primary.branch } : {}),
      ...(primary?.head ? { head: primary.head } : {}),
    },
    invokedFrom: resolve(rootDirectory),
    entries: entries.sort((left, right) => left.worktreeId.localeCompare(right.worktreeId)),
    diagnostics,
    complete: diagnostics.length === 0,
    empty: entries.length === 0,
    nulPorcelain,
  };
}

export function renderWorktreeInventory(inventory: WorktreeInventory, json = false): string {
  if (json) return `${JSON.stringify(inventory, null, 2)}\n`;
  const c = inventory.capacity;
  const lines = [
    `Worktree inventory: ${inventory.entries.length}`,
    `Primary: ${inventory.primary.commonDir.slice(0, 16)} complete=${inventory.complete ? "yes" : "no"} empty=${inventory.empty ? "yes" : "no"}`,
  ];
  lines.push(
    `Capacity: ${c.live ?? "?"}/${c.operatingLimit} live, remaining=${c.remaining ?? "?"}, recovery limit=${c.recoveryLimit} (${c.state})`,
    `Managed: ${c.managedRecords} records, ${c.provedManaged} proved registrations, pending cleanup=${c.pendingCleanup ?? "none"}`,
    `Next: ${c.next}`,
  );
  for (const entry of inventory.entries) {
    lines.push(`- ${entry.worktreeId.slice(0, 20)} state=${entry.state} ownership=${entry.ownership} confidence=${entry.bindingConfidence} reason=${entry.reason}${entry.path ? ` path=${entry.path}` : ""}`);
  }
  for (const diagnostic of inventory.diagnostics) lines.push(`! ${diagnostic}`);
  lines.push("");
  return lines.join("\n");
}

function sanitizedPreservationFailure(label: string, error: unknown): never {
  const message = error instanceof Error ? error.message : "";
  const line = /\bline (\d{1,8})\b/i.exec(message)?.[1];
  const reason = /conflict|ambiguous/i.test(message) ? "conflicting or ambiguous records"
    : /valid JSON|syntax/i.test(message) ? "invalid JSON"
      : "validation failed or input unreadable";
  // Parser errors may include raw input excerpts. Emit only fixed text and a
  // bounded line number, never the original message, ID, or quoted fields.
  throw new WorkspaceSafetyError(`Cannot preserve ${label}${line ? ` (line ${line})` : ""}: ${reason}.`);
}

async function validateRemovalSources(root: string, selected: string, discovery: Awaited<ReturnType<typeof listLifecycleSources>>) {
  const [evidence, baselines, recoveries, reconciliations, , runs] = await Promise.all([
    readTaskEvidenceWithSources(root, undefined, undefined, discovery).catch((error: unknown) => sanitizedPreservationFailure("evidence journal", error)),
    readTaskBaselineDiagnostics(root, undefined, discovery).catch((error: unknown) => sanitizedPreservationFailure("baseline journals", error)),
    readTaskRecoveries(root, discovery).catch((error: unknown) => sanitizedPreservationFailure("recovery journals", error)),
    readTaskReconciliations(root, discovery).catch((error: unknown) => sanitizedPreservationFailure("reconciliation journals", error)),
    readAuthoritativeRunLog(root, discovery).catch((error: unknown) => sanitizedPreservationFailure("agent registration and run journals", error)),
    readPreservationVerificationRuns(root, selected, discovery).catch((error: unknown) => sanitizedPreservationFailure("verification run journals", error)),
  ]);
  if (!evidence.complete || !reconciliations.complete || !recoveries.complete || baselines.length > 0 || recoveries.diagnostics.length > 0) {
    throw new WorkspaceSafetyError("Cannot prove complete evidence, baseline, recovery and reconciliation inventory.");
  }
  return runs;
}

async function assertRemovalSettlementAuthority({ canonical, record }: RemovalContext, intent: LifecycleRemovalIntent) {
  const root = canonical.primaryRoot;
  const discovery = await listLifecycleSources(root, true);
  if (!discovery.complete) throw new WorkspaceSafetyError("Cannot prove complete lifecycle source inventory for removal.");
  // Preserved sources replace the target in journal discovery. Keep the actual
  // filesystem destinations in the same version proof until effect submission.
  const admin = intent.registration?.path;
  if (!admin || dirname(admin) !== join(canonical.commonDir, "worktrees")) {
    throw new WorkspaceSafetyError("Removal requires the original sealed Git administration witness.");
  }
  await observeLifecycleInput(discovery, workspaceRecordPath(root, record.id),
    record.worktreePath, join(record.worktreePath, ".git"), await removalQuarantinePath(root, record),
    admin, join(admin, "gitdir"), join(admin, "HEAD"), join(admin, "locked"), join(admin, WORKSPACE_MARKER_FILE),
    join(admin, "index"), ...IN_FLIGHT_GIT_MARKERS.map(name => join(admin, name)));
  // A preserved receipt replaces the live journals, never Git operation
  // state. The checkout itself may already be quarantined or absent.
  if (await inflightGitOperation(admin)
    || (await removalEntry(join(admin, "index")) && await git(root, ["--git-dir", admin, "ls-files", "-u", "-z"]))) {
    throw new WorkspaceSafetyError("The retiring worktree has an in-flight operation or unmerged index. Inspect the pending cleanup.");
  }
  if (hashText(JSON.stringify(await readWorkspaceRecord(root, record.id))) !== intent.binding
    || JSON.stringify(await readLifecycleRemovalIntent(canonical.commonDir)) !== JSON.stringify(intent)) {
    throw new WorkspaceSafetyError("Removal intent or workspace binding changed before publication.");
  }
  await validateRemovalSources(root, intent.worktreePath, discovery);
  const retained = intent.retention;
  if (!retained || !intent.registration) throw new WorkspaceSafetyError("No sealed retention proof. Keep the checkout and receipt.");
  const reservation = await readTaskReservation(root, branchReservationId(record.branch));
  if (await readTaskReservation(root, record.taskId) || (reservation &&
      (reservation.owner !== record.owner || reservation.branch !== record.branch || reservation.workspaceId !== record.id))) {
    throw new WorkspaceSafetyError("Task or branch reservation changed during cleanup.");
  }
  const proof = await retirementProof(await canonicalContext(root), record, retained.mode,
    { ref: retained.ref, tip: retained.tip }, intent.head, intent.receipt,
    { generation: intent.generation, registration: intent.registration }, discovery);
  checkRetirementProof(retained, proof);
  await assertLifecycleSourceInventory(root, discovery, true);
  return discovery;
}

export interface PreserveWorkspaceLifecycleOptions {
  rootDirectory: string;
  id: string;
  apply?: boolean;
}

async function preserveWorkspaceLifecycleUnlocked(options: PreserveWorkspaceLifecycleOptions, apply: boolean, manual = false, localReboot = false) {
    const canonical = await canonicalContext(options.rootDirectory);
    const record = await readWorkspaceRecord(canonical.primaryRoot, options.id);
    if (record.id !== options.id) throw new WorkspaceSafetyError("Requested preservation source differs from its canonical workspace record.");
    const ownership = await assessWorkspaceSafety(canonical.primaryRoot, record, {
      repoRoot: canonical.primaryRoot, gitWorktrees: canonical.worktrees,
      repositoryIds: canonical.repositoryIds, ownershipOnly: true,
    });
    const registration = findWorktreeEntry(canonical.worktrees, record.worktreePath);
    if (!ownership.ownershipProven || !registration?.head) {
      throw new WorkspaceSafetyError(`Refusing lifecycle preservation: ${ownership.reason}`);
    }
    const source = {
      repositoryId: record.repositoryId, workspaceId: record.id,
      worktreeId: record.worktreeId, taskId: record.taskId,
      branch: record.branch, registrationHead: registration.head,
    };
    const workspace = await realpath(record.worktreePath);
    // Receipt bytes belong to the selected checkout, but preservation
    // eligibility uses the same source set as historical Gate. A conflict in
    // any registered checkout or retained receipt can invalidate the proof.
    const discovery = await listLifecycleSources(canonical.primaryRoot, true);
    if (!discovery.complete || !discovery.sources.some((entry) => entry.root === workspace && !entry.current)) {
      throw new WorkspaceSafetyError("Cannot prove complete lifecycle source coverage for workspace preservation.");
    }
    const before = await captureLifecycleSource(workspace, source, (path) => observeLifecycleInput(discovery, path));
    const runs = await validateRemovalSources(canonical.primaryRoot, workspace, discovery);
    const started = runs.filter((entry) => entry.event === "started");
    const terminal = new Map(runs.filter(entry => entry.event === "terminal").map(entry => [entry.runId, entry]));
    if (started.some((entry) => !terminal.has(entry.runId))) {
      throw new WorkspaceSafetyError("Selected workspace has an unsettled verification run; inspect its recovery before preserving.");
    }
    if (localReboot && new Set(started.map(entry => entry.runId)).size !== started.length) {
      throw new WorkspaceSafetyError("Repeated verification start prevents local reboot inspection.");
    }
    const receipts = new Map<string, ReturnType<typeof parseVerificationGuardianJournal>>();
    for (const file of before.files.filter((file) => file.path.startsWith(`${VERIFICATION_PROCESS_RECEIPTS}/`))) {
      try {
        const receipt = parseVerificationGuardianJournal(file.path, file.content);
        if (receipts.has(receipt.runId)) throw new Error("Duplicate guarded receipt identity.");
        receipts.set(receipt.runId, receipt);
      } catch (error: unknown) {
        sanitizedPreservationFailure("verification guardian receipt", error);
      }
    }
    for (const entry of started) {
      const receipt = receipts.get(entry.runId);
      receipts.delete(entry.runId);
      if (entry.linuxGuarded && !receipt) {
        throw new WorkspaceSafetyError("A Linux-guarded verification run is missing its required guardian receipt.");
      }
      if (!receipt) continue;
      if (!entry.linuxGuarded && receipt.processes.length > 0) {
        throw new WorkspaceSafetyError("Guardian receipt has process records but the verification run was not recorded as guarded.");
      }
      let blocked = await inspectVerificationGuardians(workspace, entry.runId, true);
      const end = terminal.get(entry.runId);
      if (blocked && localReboot && entry.linuxGuarded && end?.endTime
        && runs.indexOf(entry) < runs.indexOf(end) && entry.owner === end.owner
        && entry.agent && entry.checkout && entry.agent.id === entry.owner
        && JSON.stringify(entry.process) === JSON.stringify(end.process)
        && JSON.stringify(entry.agent) === JSON.stringify(end.agent)
        && JSON.stringify(entry.checkout) === JSON.stringify(end.checkout)
        && (end.outcome === "pass" || end.outcome === "fail") && !end.settledByRunId) {
        blocked = await inspectVerificationReboot(workspace, entry.runId, entry.time, entry.process, { endTime: end.endTime, time: end.time });
      }
      if (blocked) throw new WorkspaceSafetyError("Verification guardian receipts or local process state could not be safely validated; inspect recovery first.");
    }
    // A crash may leave the durable header just before started publication.
    // A canonical header-only receipt proves no processes were admitted by
    // that receipt; merely being empty or named like a receipt is not proof.
    if ([...receipts.values()].some((receipt) => receipt.processes.length > 0)) {
      throw new WorkspaceSafetyError("Unmatched verification guardian receipt has process records; inspect recovery first.");
    }
    // Recheck the complete observed inventory before publishing. The
    // separate selected-workspace capture below also checks exact receipt bytes.
    try {
      await assertLifecycleSourceInventory(canonical.primaryRoot, discovery, true);
    } catch {
      throw new WorkspaceSafetyError("Lifecycle source inventory changed between validation and publication; retry preservation.");
    }
    const serialized = serializePreservedLifecycle(before);
    const after = serializePreservedLifecycle(await captureLifecycleSource(workspace, source));
    if (!after.equals(serialized)) {
      throw new WorkspaceSafetyError("Lifecycle files changed between validation and publication; retry preservation.");
    }
    const current = await canonicalContext(options.rootDirectory);
    if (current.commonDir !== canonical.commonDir
      || findWorktreeEntry(current.worktrees, workspace)?.head !== registration.head) {
      throw new WorkspaceSafetyError("Workspace registration changed between validation and publication.");
    }
    const published = apply && before.files.length > 0
      ? await publishLifecycleSnapshot(canonical.commonDir, serialized, manual ? (publish) =>
        withLifecyclePublication(canonical.primaryRoot, "workspace preserve", async () => {
          await assertLifecycleInputVersions(discovery, true);
          if (await readLifecycleRemovalIntent(canonical.commonDir)) {
            throw new WorkspaceSafetyError("A workspace removal is pending; resolve it before manual preservation.");
          }
          await publish();
        }) : undefined) : undefined;
    return {
      protocol: PRESERVED_LIFECYCLE_PROTOCOL,
      workspaceId: record.id,
      source,
      digest: lifecycleSnapshotDigest(serialized),
      files: before.files.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 })),
      applied: published !== undefined,
      cleanupAuthorized: false,
      ...published,
    };
}

export async function preserveWorkspaceLifecycle(options: PreserveWorkspaceLifecycleOptions) {
  // Dry-run remains strictly read-only. Apply coordinates with APK/Git
  // workspace operations and the common task lock held by cleanup.
  return withLifecycleRecoveryBudget(() => preserveWorkspaceLifecycleBudgeted(options));
}

async function preserveWorkspaceLifecycleBudgeted(options: PreserveWorkspaceLifecycleOptions) {
  if (!options.apply) return preserveWorkspaceLifecycleUnlocked(options, false);
  return withWorkspaceLock(options.rootDirectory, options.id, "workspace preserve", () => (
    withLifecycleAdmission(options.rootDirectory, () => preserveWorkspaceLifecycleUnlocked(options, true, true))
  ));
}

interface ReclaimGuard {
  registrations: GitWorktreeEntry[];
  target: { ref: string; tip: string };
  localReboot: boolean;
}

async function checkReclaimTarget(canonical: CanonicalWorkspaceContext, guard: ReclaimGuard) {
  const target = canonical.worktrees.find(w => w.branch === "refs/heads/" + guard.target.ref);
  if (JSON.stringify(canonical.worktrees) !== JSON.stringify(guard.registrations)
    || !target || target.head !== guard.target.tip || target.prunable || target.locked
    || await git(target.path, ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all", "--ignore-submodules=none"])) {
    throw new WorkspaceSafetyError("Reclaim requires unchanged registrations and a clean, checked-out integration target.");
  }
}

/** A bounded pass over one observed generation. No retry of uncertain effects. */
export async function reclaimWorkspaces(options: {
  rootDirectory: string; target: string; apply?: boolean; localReboot?: boolean;
}) {
  const root = await realpath(options.rootDirectory);
  const initial = await listCommonGitWorktreeInventory(root);
  if (initial.primary.path !== root || !options.target) {
    throw new WorkspaceSafetyError("Reclaim requires the primary checkout and a named integration target.");
  }
  const { live, operatingLimit, recoveryLimit, pendingCleanup: pending } = initial.capacity;
  if (!initial.complete || !live || live > recoveryLimit || pending !== null) {
    throw new WorkspaceSafetyError("Reclaim requires complete inventory within recovery limits and no pending removal.");
  }
  const goal = operatingLimit - 8;
  const target = await resolveCleanupTarget(root, options.target);
  const steps: { id: string; taskId: string; status: "eligible" | "removed" | "held"; reason?: string; proof?: CleanupProof }[] = [];
  const result = { protocol: "apk-workspace-reclaim-v1", target, apply: !!options.apply, before: live, after: live as number | null,
    operatingLimit, goal, steps, stopped: null as string | null };
  if (live < operatingLimit) return result;

  const canonical = await canonicalContext(root);
  const guard = { target, registrations: [...canonical.worktrees], localReboot: !!options.localReboot };
  if (guard.registrations.filter(w => !w.bare && !w.prunable).length !== live) {
    throw new WorkspaceSafetyError("Capacity changed during inventory. Refresh before reclaiming.");
  }
  await checkReclaimTarget(canonical, guard);
  const candidates = [];
  for (const entry of initial.entries) {
    if (entry.state !== "managed" || entry.ownership !== "proved" || !entry.workspaceId || !entry.head) continue;
    const record = await readWorkspaceRecord(root, entry.workspaceId);
    const registration = findWorktreeEntry(guard.registrations, record.worktreePath);
    if (registration?.head !== entry.head || entry.worktreeId !== record.worktreeId
      || entry.branch !== registration.branch || entry.taskId !== record.taskId) {
      throw new WorkspaceSafetyError("Workspace identity changed during inventory.");
    }
    const created = Date.parse(record.createdAt);
    const committed = 1000 * Number((await git(root, ["show", "-s", "--format=%ct", entry.head])).trim());
    const ageFrom = Math.max(created, committed);
    if (!Number.isSafeInteger(ageFrom) || !committed || new Date(created).toISOString() !== record.createdAt
      || ageFrom > Date.now() - 86_400_000) {
      steps.push({ id: record.id, taskId: record.taskId, status: "held", reason: "Recent or unknown age." });
      continue;
    }
    candidates.push({ record, ageFrom, registration });
  }
  candidates.sort((a, b) => a.ageFrom - b.ageFrom || a.record.id.localeCompare(b.record.id));
  let projected = live;
  for (const { record, registration } of candidates) {
    if (projected <= goal) break;
    const { id, taskId } = record;
    const request = { rootDirectory: root, id, target: target.ref };
    try {
      const current = await canonicalContext(root);
      await checkReclaimTarget(current, guard);
      if (await pendingCleanup(current.commonDir) !== null) throw new WorkspaceSafetyError("Removal pending.");
      let preview;
      try {
        preview = await withLifecycleRecoveryBudget(() => removeWorkspaceBudgeted(request, guard));
      } catch (error) {
        if (!(error instanceof WorkspaceSafetyError) || !error.message.startsWith("Refusing to remove workspace ")) throw error;
        steps.push({ id, taskId, status: "held", reason: error.message.slice(0, 360) });
        continue;
      }
      const { proof } = preview;
      if (!proof || proof.mode !== "verified" || !proof.receipt || !proof.candidate
        || proof.target.tip !== target.tip || proof.lifecycleTip !== registration.head
        || JSON.stringify(preview.record) !== JSON.stringify(record)) {
        steps.push({ id, taskId, status: "held", reason: "No matching verified completion." });
        continue;
      }
      if (options.apply) {
        const applied = await withLifecycleRecoveryBudget(() => removeWorkspaceBudgeted({
          ...request, apply: true, expectedProof: proof.digest,
        }, guard));
        if (!applied.removed) throw new WorkspaceSafetyError("Removal not confirmed.");
        guard.registrations = guard.registrations.filter(w => w !== registration);
      }
      steps.push({ id, taskId, status: options.apply ? "removed" : "eligible", proof });
      projected--;
    } catch (error) {
      result.stopped = error instanceof WorkspaceSafetyError ? error.message : "Reclaim interrupted. Inspect inventory before retry.";
      break;
    }
  }
  result.after = null;
  try {
    const final = await listCommonGitWorktreeInventory(root);
    result.after = final.capacity.live;
    if (final.capacity.pendingCleanup !== null || result.after !== (options.apply ? projected : live)) {
      result.stopped ??= "Registration or removal state changed. Inspect inventory before retry.";
    }
    await checkReclaimTarget(await canonicalContext(root), guard);
  } catch {
    result.stopped ??= "Could not confirm final inventory and target. Inspect before retry.";
  }
  return result;
}

export async function removeWorkspace(options: RemoveWorkspaceOptions): Promise<RemoveWorkspaceResult> {
  // Preview is strictly read-only: it must not create the workspace record
  // directory, acquire a mutation lock, or touch Git administration.
  if (options.rollback && !options.apply) throw new WorkspaceSafetyError("Cleanup rollback requires --apply.");
  return withLifecycleRecoveryBudget(() => removeWorkspaceBudgeted(options));
}

async function removeWorkspaceBudgeted(options: RemoveWorkspaceOptions, batch?: ReclaimGuard): Promise<RemoveWorkspaceResult> {
  if (!options.apply) return removeWorkspaceLocked(options, undefined, batch);
  // Cleanups serialize on the workspace lock and on the task's common lock.
  // The repository-wide publication guard is taken only for the instant the
  // target checkout is sealed; unrelated checkouts keep publishing.
  return withWorkspaceLock(options.rootDirectory, options.id, "workspace cleanup", async () => {
    const canonical = await canonicalContext(options.rootDirectory);
    const record = await readWorkspaceRecord(canonical.primaryRoot, options.id);
    return withCommonTaskLock(canonical.primaryRoot, record.taskId, "workspace cleanup", () => (
      withLifecycleAdmission(canonical.primaryRoot, () => removeWorkspaceLocked(options, record.taskId, batch))
    ));
  });
}

interface RemovalContext {
  batch?: ReclaimGuard;
  options: RemoveWorkspaceOptions;
  canonical: CanonicalWorkspaceContext;
  record: WorkspaceRecord;
  binding: string;
  taskRoot: string;
  assessmentOptions: NonNullable<Parameters<typeof assessWorkspaceCleanup>[2]>;
}

async function removeWorkspaceLocked(options: RemoveWorkspaceOptions, expectedTaskId?: string, batch?: ReclaimGuard): Promise<RemoveWorkspaceResult> {
  const canonical = await canonicalContext(options.rootDirectory);
  const recordsRoot = canonical.primaryRoot;
  const record = await readWorkspaceRecord(recordsRoot, options.id);
  if (expectedTaskId !== undefined && record.taskId !== expectedTaskId) {
    throw new WorkspaceSafetyError(`Task binding changed while locking workspace ${record.id}; retry preview before cleanup.`);
  }
  const binding = createHash("sha256").update(JSON.stringify(record)).digest("hex");
  const taskRoot = await resolveTaskRoot(record, canonical.primaryRoot, options.rootDirectory);
  const context: RemovalContext = {
    options, canonical, record, binding, taskRoot, batch,
    assessmentOptions: {
      repoRoot: canonical.primaryRoot,
      requestedId: options.id,
      localReboot: batch?.localReboot,
      ...(options.target ? { target: options.target } : {}),
      repositoryIds: canonical.repositoryIds,
      taskRootDirectory: taskRoot,
      verifyPreservation: true,
    },
  };
  const pending = await readLifecycleRemovalIntent(canonical.commonDir);
  if (batch && pending) throw new WorkspaceSafetyError("Reclaim cannot resume pending removal.");
  if (pending && pending.workspaceId !== record.id) {
    const state = await classifyLifecycleRemoval(pending);
    throw new WorkspaceSafetyError(`Workspace ${pending.workspaceId} has a pending removal (${state.state}); next: ${state.next}. Cleanups run one at a time.`);
  }
  if (pending) {
    if (options.expectedProof && options.expectedProof !== pending.retention?.digest) throw new WorkspaceSafetyError("Pending retention proof changed.");
    return resumePendingRemoval(context, pending);
  }
  if (options.rollback) throw new WorkspaceSafetyError(`Workspace ${record.id} has no pending removal to roll back.`);

  const assessment = await assessWorkspaceCleanup(taskRoot, record, { ...context.assessmentOptions, gitWorktrees: canonical.worktrees });
  if (!assessment.safeToCleanup) {
    throw new WorkspaceSafetyError(`Refusing to remove workspace ${record.id}: ${assessment.reason}`);
  }
  if (batch && options.apply) {
    await checkReclaimTarget(await canonicalContext(recordsRoot), batch);
    if (assessment.proof?.mode !== "verified" || !options.expectedProof) throw new WorkspaceSafetyError("Missing batch proof.");
  }
  if (options.expectedProof !== undefined && options.expectedProof !== assessment.proof?.digest) {
    throw new WorkspaceSafetyError("Cleanup preview changed. Refresh the retention proof before apply.");
  }
  if (!options.apply) {
    return { proof: assessment.proof, applied: false, removed: false, state: assessment.state, reason: `dry-run: ${assessment.reason}`, record };
  }
  if (assessment.state === "missing") {
    const recheck = await assessWorkspaceCleanup(taskRoot, record, context.assessmentOptions);
    if (!recheck.safeToCleanup || recheck.state !== "missing") {
      throw new WorkspaceSafetyError(`Refusing to remove workspace ${record.id} after final recheck: ${recheck.reason}`);
    }
    if (record.owner) await releaseBranchReservation(recordsRoot, record.branch, record.owner, { strict: true, workspaceId: record.id });
    await retireWorkspaceRecord(recordsRoot, record.id);
    return { applied: true, removed: true, state: recheck.state, reason: "Retired stale APK workspace metadata; no Git administration was changed.", record };
  }

  requireNativeRemovalGuardian();
  const checkout = await lstat(record.worktreePath, { bigint: true });
  const registration = findWorktreeEntry(canonical.worktrees, record.worktreePath);
  if (!registration?.head) throw new WorkspaceSafetyError("Native workspace identity is unavailable.");
  const admin = await findRemovalAdministration(canonical.commonDir, record, record.worktreePath);
  if (!admin.path) throw new WorkspaceSafetyError("Original Git administration is unavailable before sealing.");
  const proof = assessment.proof;
  if (!proof || proof.lifecycleTip !== registration.head) throw new WorkspaceSafetyError("Retention proof is unavailable for this registration.");
  const intent: LifecycleRemovalIntent = {
    retention: { ...proof.target, mode: proof.mode, digest: proof.digest },
    version: 1, workspaceId: record.id, worktreePath: await realpath(record.worktreePath), binding,
    generation: `${checkout.dev}:${checkout.ino}`, head: registration.head,
    registration: admin,
    phase: "sealed", receipt: null, nativeStarted: false,
  };
  await sealWorkspaceRemoval(context, intent);
  // Supported writers in the target are now fenced, so this recheck sees a
  // stable checkout. A refusal here undoes only the seal.
  try {
    const current = await canonicalContext(recordsRoot);
    if (current.commonDir !== canonical.commonDir
      || findWorktreeEntry(current.worktrees, record.worktreePath)?.head !== intent.head) {
      throw new WorkspaceSafetyError(`Workspace ${record.id} registration changed before final cleanup admission.`);
    }
    const recheck = await assessWorkspaceCleanup(taskRoot, record, { ...context.assessmentOptions, gitWorktrees: current.worktrees });
    checkRetirementProof(intent.retention, recheck.proof);
    if (!recheck.safeToCleanup || recheck.state !== assessment.state) {
      throw new WorkspaceSafetyError(`Refusing to remove workspace ${record.id} after final recheck: ${recheck.reason}`);
    }
  } catch (error: unknown) {
    await settleLifecycleRemovalIntent(canonical.commonDir);
    throw error;
  }
  return { ...await continueRemoval(context, intent), proof };
}

/**
 * Publish the sealed intent while holding the target checkout's task lock and
 * the short publication guard: every supported writer of the target either
 * finished before this point or observes the seal at admission.
 */
async function sealWorkspaceRemoval(context: RemovalContext, intent: LifecycleRemovalIntent): Promise<void> {
  const { canonical, record } = context;
  const config = await readAgenticConfigFile(record.worktreePath).catch(() => undefined);
  const taskDirectory = config?.taskDirectory ?? ".tasks";
  const lockPath = await resolveContainedRepositoryPath(record.worktreePath, join(taskDirectory, ".apk.lock"), "file");
  // Archived-task writers hold their own task lock; the seal waits for both,
  // so no writer admitted before the seal can append after it.
  const archiveLock = await lstat(join(record.worktreePath, taskDirectory, "archive")).then((entry) => entry.isDirectory(), () => false)
    ? await resolveContainedRepositoryPath(record.worktreePath, join(taskDirectory, "archive", ".apk.lock"), "file")
    : undefined;
  const lockOptions = { kind: "task-mutation" as const, command: "workspace cleanup seal", taskId: record.taskId, timeoutMs: 5_000, retryMs: 10 };
  const underArchiveLock = <T>(run: () => Promise<T>): Promise<T> => archiveLock
    ? withLocalMutationLock({ path: archiveLock, ...lockOptions }, run)
    : run();
  await withLocalMutationLock({ path: lockPath, ...lockOptions }, () => underArchiveLock(async () => {
    const current = await canonicalContext(canonical.primaryRoot);
    if (current.commonDir !== canonical.commonDir
      || findWorktreeEntry(current.worktrees, record.worktreePath)?.head !== intent.head) {
      throw new WorkspaceSafetyError(`Workspace ${record.id} registration changed before it could be sealed; retry preview.`);
    }
    await withLifecyclePublication(canonical.primaryRoot, "workspace cleanup seal", async () => {
      if (await readLifecycleRemovalIntent(canonical.commonDir)) throw new WorkspaceSafetyError("Another workspace removal became pending; retry after it settles.");
      const checkout = await lstat(record.worktreePath, { bigint: true });
      const admin = intent.registration && await lstat(intent.registration.path, { bigint: true });
      if (!admin || `${admin.dev}:${admin.ino}:${admin.birthtimeNs}` !== intent.registration?.generation
        || `${checkout.dev}:${checkout.ino}` !== intent.generation) {
        throw new WorkspaceSafetyError(`Workspace ${record.id} checkout changed before it could be sealed; retry preview.`);
      }
      await publishLifecycleRemovalIntent(canonical.commonDir, intent);
    });
  }));
}

async function retireWorkspaceRecord(recordsRoot: string, id: string): Promise<void> {
  const path = workspaceRecordPath(recordsRoot, id);
  await resolveContainedAgenticPath(recordsRoot, relative(recordsRoot, path).replace(/\\/g, "/"), "file");
  await rm(path, { force: true });
}

async function receiptFiles(context: RemovalContext, intent: LifecycleRemovalIntent): Promise<ReadonlyMap<string, string>> {
  if (!intent.receipt) return new Map();
  const archive = await readPreservedLifecycleSnapshots(context.canonical.commonDir);
  const snapshot = archive.complete ? archive.snapshots.find(({ digest, source }) =>
    digest === intent.receipt && source.workspaceId === context.record.id
    && source.worktreeId === context.record.worktreeId && source.registrationHead === intent.head) : undefined;
  if (!snapshot) throw new WorkspaceSafetyError("Pending lifecycle removal requires its original verified preservation receipt.");
  return snapshot.files;
}

// A damaged entry (including a dangling link) is not proof of absence.
async function removalEntry(path: string) {
  return lstat(path, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
}

async function resumePendingRemoval(context: RemovalContext, pending: LifecycleRemovalIntent): Promise<RemoveWorkspaceResult> {
  const { options, canonical, record, binding } = context;
  if (pending.binding !== binding) {
    throw new WorkspaceSafetyError(`Pending removal of ${record.id} was sealed for a different workspace record; inspect .agentic workspace metadata before any further cleanup.`);
  }
  const files = await receiptFiles(context, pending);
  const classification = await classifyLifecycleRemoval(pending);
  if (!options.apply) {
    return { pending: { state: classification.state, receipt: pending.receipt, digest: pending.retention?.digest },
      applied: false, removed: false, state: "active", reason: `pending removal (${classification.state}): ${classification.detail}; next: ${classification.next}`, record };
  }
  if (classification.state === "native-running" || classification.state === "native-unverifiable") {
    throw new WorkspaceSafetyError(`Native removal of ${record.id} is unsettled: ${classification.detail}. No additional Git operation was started; next: ${classification.next}.`);
  }
  if (!options.rollback && pending.retention) {
    if (options.target && options.target !== pending.retention.ref) throw new WorkspaceSafetyError("Cleanup target differs from the sealed target.");
    context.assessmentOptions.target = pending.retention.ref;
  }
  const quarantine = await removalQuarantinePath(canonical.primaryRoot, record);
  const quarantined = pending.nativeStarted ? await removalEntry(quarantine) : undefined;
  if (quarantined && `${quarantined.dev}:${quarantined.ino}` !== pending.generation) {
    throw new WorkspaceSafetyError(`${quarantine} does not hold the sealed checkout; inspect and remove it deliberately before resuming.`);
  }
  const checkout = await removalEntry(record.worktreePath);
  if (checkout && quarantined) throw new WorkspaceSafetyError(`Both ${record.worktreePath} and its removal quarantine exist; inspect them before resuming.`);
  const registration = findWorktreeEntry(canonical.worktrees, record.worktreePath);
  const generation = checkout && `${checkout.dev}:${checkout.ino}`;
  if (checkout && generation !== pending.generation) {
    throw new WorkspaceSafetyError(`A different directory now occupies ${record.worktreePath}; it was not created by this removal. Move it aside deliberately before resuming.`);
  }
  const intactRegistration = registration?.head === pending.head && !registration.prunable;
  if (registration && (registration.head !== pending.head || registration.detached || registration.locked
    || registration.branch?.replace(/^refs\/heads\//, "") !== record.branch)) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} registration changed or is locked after sealing; refusing to resume.`);
  }

  if (options.rollback) {
    // Native removal may already have deleted tracked content while the
    // directory and registration survive; abandoning would leave a damaged
    // checkout, so only resume is supported once it started.
    if (pending.nativeStarted) {
      throw new WorkspaceSafetyError(`Rollback is refused once native removal of ${record.id} has started; it may already have deleted checkout content. Resume with apk workspaces cleanup ${record.id} --apply instead.`);
    }
    if (!checkout || !intactRegistration || quarantined) {
      throw new WorkspaceSafetyError("Rollback requires the original checkout and Git registration; native removal already changed them, so resume cleanup instead.");
    }
    const admin = await findRemovalAdministration(canonical.commonDir, record, pending.worktreePath);
    if (!admin.path || (pending.registration && !sameRemovalAdministration(pending, admin))) {
      throw new WorkspaceSafetyError("Rollback requires the original sealed Git administration witness.");
    }
    if (pending.phase === "preserved") {
      const current = serializePreservedLifecycle(await captureLifecycleSource(pending.worktreePath, preservationSource(record, pending.head)));
      const digest = current.length && JSON.parse(current.toString()).files?.length ? lifecycleSnapshotDigest(current) : null;
      if (pending.receipt !== digest) {
        throw new WorkspaceSafetyError("Rollback requires intact original lifecycle bytes; resume cleanup or inspect the retained receipt.");
      }
    }
    await settleLifecycleRemovalIntent(canonical.commonDir);
    return { applied: true, removed: false, state: "active",
      reason: "Rolled back the pending removal. Original checkout, receipt, and reservation were preserved.", record };
  }

  if (!pending.nativeStarted) {
    if (!pending.registration) {
      throw new WorkspaceSafetyError("Removal intent lacks the original registration witness; destructive resume is refused.");
    }
    if (!checkout || !intactRegistration) {
      throw new WorkspaceSafetyError(`Workspace ${record.id} changed outside APK before native removal started; inspect it manually.`);
    }
    if (pending.phase === "sealed") {
      const recheck = await assessWorkspaceCleanup(context.taskRoot, record, context.assessmentOptions);
      checkRetirementProof(pending.retention, recheck.proof);
      if (!recheck.safeToCleanup) throw new WorkspaceSafetyError(`Refusing to resume removal of ${record.id}: ${recheck.reason}; roll back with --rollback if the workspace should stay.`);
    }
    return continueRemoval(context, pending);
  }

  // The native attempt is proven quiescent. Finish only from evidence: the
  // original seal identity, the verified receipt, the original directory
  // generation and a residue made solely of tracked content at the sealed
  // head plus receipt-identical lifecycle bytes.
  if (checkout || quarantined) await resolveContainedWorkspaceBase(canonical.primaryRoot);
  const original = await proveRemovalRecoveryAuthority(context, pending);
  if (checkout || quarantined) {
    // Move the residue out of its working path first, so verification and
    // deletion address one contained directory that no process reaches by
    // the checkout path any more.
    if (checkout) {
      await withLifecyclePublication(canonical.primaryRoot, "workspace quarantine", async () => {
        await assertLifecycleInputVersions(original.authority, true);
        const source = await removalEntry(record.worktreePath);
        if (!source || `${source.dev}:${source.ino}` !== pending.generation || await removalEntry(quarantine)) {
          throw new WorkspaceSafetyError(`Workspace or quarantine changed before the move to ${quarantine}.`);
        }
        await rename(record.worktreePath, quarantine);
      });
    }
    const moved = await removalEntry(quarantine);
    if (!moved || `${moved.dev}:${moved.ino}` !== pending.generation) {
      throw new WorkspaceSafetyError(`Cannot prove the sealed workspace generation at quarantine path ${quarantine}; inspect that location and the original checkout path.`);
    }
    let verified = false;
    try {
      const unexplained = await unexplainedRemovalResidue(canonical, pending, files, quarantine);
      if (unexplained.length > 0) {
        throw new WorkspaceSafetyError(`Workspace ${record.id} residue contains ${unexplained.length} path(s) that are neither tracked content at ${pending.head.slice(0, 12)} nor preserved lifecycle bytes (${unexplained.slice(0, 8).join(", ")}).`);
      }
      const { authority } = await proveRemovalRecoveryAuthority(context, pending, original.admin);
      const checked = await removalEntry(quarantine);
      if (!checked || checked.dev !== moved.dev || checked.ino !== moved.ino || checked.ctimeNs !== moved.ctimeNs
        || await removalEntry(record.worktreePath)) {
        throw new WorkspaceSafetyError(`Workspace or quarantine changed during verification of ${quarantine}.`);
      }
      verified = true;
      await submitRecoveryRemoval(canonical.primaryRoot, quarantine, authority);
    } catch (error: unknown) {
      const remaining = await removalEntry(quarantine);
      if (!remaining || remaining.dev !== moved.dev || remaining.ino !== moved.ino || await removalEntry(record.worktreePath)) {
        throw new WorkspaceSafetyError(`Cannot restore the original workspace safely. Inspect ${quarantine} and ${record.worktreePath}. The removal intent was retained.`);
      }
      const location = await rename(quarantine, record.worktreePath).then(() => record.worktreePath, () => quarantine);
      if (verified && error && typeof error === "object" && "code" in error) {
        throw new WorkspaceSafetyError(`Workspace ${record.id} residue could not be deleted (${String(error.code)}). Verified residue remains at ${location} and may be partial. Fix the filesystem error before retrying cleanup.`);
      }
      throw new WorkspaceSafetyError(`${error instanceof Error ? error.message : String(error)} Residue remains at ${location}.`);
    }
  }
  const { admin, authority } = await proveRemovalRecoveryAuthority(context, pending, original.admin);
  if (await removalEntry(record.worktreePath) || await removalEntry(quarantine)) {
    throw new WorkspaceSafetyError(`Checkout or quarantine residue remains. Inspect ${record.worktreePath} and ${quarantine}.`);
  }
  if (admin.path) await submitRecoveryRemoval(canonical.primaryRoot, admin.path, authority);
  return settleRemoval(context, pending);
}

async function submitRecoveryRemoval(
  root: string, path: string, authority: Awaited<ReturnType<typeof assertRemovalSettlementAuthority>>,
): Promise<void> {
  const { removal } = await withLifecyclePublication(root, "workspace recovery removal", async () => {
    await assertLifecycleInputVersions(authority, true);
    const removal = rm(path, { recursive: true, force: false });
    // The native work can outlast the guard. Its submission, not its
    // completion, is ordered against writers in sibling checkouts.
    void removal.catch(() => undefined);
    return { removal };
  });
  await removal;
}

function preservationSource(record: WorkspaceRecord, head: string) {
  return {
    repositoryId: record.repositoryId, workspaceId: record.id, worktreeId: record.worktreeId,
    taskId: record.taskId, branch: record.branch, registrationHead: head,
  };
}

async function continueRemoval(context: RemovalContext, sealed: LifecycleRemovalIntent): Promise<RemoveWorkspaceResult> {
  const { canonical, record } = context;
  requireNativeRemovalGuardian();
  let intent = sealed;
  if (intent.phase === "sealed") {
    let preservation: Awaited<ReturnType<typeof preserveWorkspaceLifecycleUnlocked>> | undefined;
    let failure: unknown;
    // The target is frozen, but other checkouts keep publishing; a witnessed
    // read that observed their appends is repeated (bounded), never trusted.
    for (let attempt = 0; attempt < PRESERVATION_ATTEMPTS && !preservation; attempt += 1) {
      try {
        preservation = await preserveWorkspaceLifecycleUnlocked({ rootDirectory: canonical.primaryRoot, id: record.id }, true, false, context.batch?.localReboot);
      } catch (error: unknown) {
        failure = error;
        if (!(error instanceof WorkspaceSafetyError) || !CONCURRENT_PRESERVATION_CHANGE.test(error.message)) break;
        if (attempt + 1 < PRESERVATION_ATTEMPTS) await preservationBackoff(attempt + 1);
      }
    }
    if (!preservation) {
      // Nothing native happened in phase sealed: undo only the seal.
      await settleLifecycleRemovalIntent(canonical.commonDir);
      const detail = failure instanceof WorkspaceSafetyError
        ? failure.message
        : "lifecycle preservation could not prove a complete, consistent snapshot";
      throw new WorkspaceSafetyError(`Refusing to remove workspace ${record.id}: ${detail} The seal was released and the workspace is unchanged; retry cleanup.`);
    }
    intent = { ...intent, phase: "preserved", receipt: preservation.applied ? preservation.digest : null };
    await publishLifecycleRemovalIntent(canonical.commonDir, intent);
  }
  const preservedFiles = await receiptFiles(context, intent);
  const authority = await proveNativeRemovalAdmission(context, intent, preservedFiles);
  await clearPreservedUntrackedRuntime(record.worktreePath, preservedFiles, async (unlinkFile) => {
    if (!sameRemovalAdministration(intent, await findRemovalAdministration(canonical.commonDir, record, intent.worktreePath))) {
      throw new WorkspaceSafetyError("Original Git administration changed before runtime retirement.");
    }
    if (JSON.stringify(await readLifecycleRemovalIntent(canonical.commonDir)) !== JSON.stringify(intent)) {
      throw new WorkspaceSafetyError("Removal intent changed before runtime retirement.");
    }
    await withLifecyclePublication(canonical.primaryRoot, "workspace runtime retirement", async () => {
      await assertLifecycleInputVersions(authority, true);
      await unlinkFile();
    });
  });
  await resolveContainedWorkspaceBase(canonical.primaryRoot);
  try {
    const args = ["worktree", "remove", record.worktreePath];
    intent = await runGuardedNativeRemoval(canonical.commonDir, intent, canonical.primaryRoot, lifecycleGitArgs(args), lifecycleGitEnvironment(),
      async (admitted, start) => {
        const proof = await proveNativeRemovalAdmission(context, admitted, preservedFiles);
        await withLifecyclePublication(canonical.primaryRoot, "workspace native admission", async () => {
          await assertLifecycleInputVersions(proof, true);
          start();
        });
      });
  } catch (error: unknown) {
    if (error instanceof WorkspaceSafetyError) throw error;
    const detail = error && typeof error === "object" && "stderr" in error
      ? String((error as { stderr?: unknown }).stderr ?? "").trim()
      : error instanceof Error ? error.message : String(error);
    if (JSON.stringify(await readLifecycleRemovalIntent(canonical.commonDir)) === JSON.stringify(intent)) {
      throw new WorkspaceSafetyError(`Native removal of ${record.id} was refused before Git started. Inspect the original checkout and registration before retrying. ${detail}`);
    }
    throw new WorkspaceSafetyError(`Refusing to remove workspace ${record.id}: native worktree removal returned an error; retained the preservation receipt and workspace record. Only this checkout stays fenced; after fixing the cause, resume with apk workspaces cleanup ${record.id} --apply. ${detail}`);
  }
  return settleRemoval(context, intent);
}

async function proveNativeRemovalAdmission(
  context: RemovalContext,
  intent: LifecycleRemovalIntent,
  preservedFiles: ReadonlyMap<string, string>,
) {
  const { canonical, record } = context;
  const authority = await assertRemovalSettlementAuthority(context, intent);
  const current = await canonicalContext(canonical.primaryRoot);
  if (context.batch) await checkReclaimTarget(current, context.batch);
  const registration = findWorktreeEntry(current.worktrees, record.worktreePath);
  const generation = await lstat(record.worktreePath, { bigint: true });
  if (current.commonDir !== canonical.commonDir || registration?.head !== intent.head
    || registration.locked || registration.branch?.replace(/^refs\/heads\//, "") !== record.branch
    || `${generation.dev}:${generation.ino}` !== intent.generation
    || JSON.stringify(await readLifecycleRemovalIntent(canonical.commonDir)) !== JSON.stringify(intent)) {
    throw new WorkspaceSafetyError("Workspace registration, checkout generation or removal intent changed before native removal.");
  }
  if (!sameRemovalAdministration(intent, await findRemovalAdministration(canonical.commonDir, record, intent.worktreePath))) {
    throw new WorkspaceSafetyError("Original Git administration is unavailable before native removal.");
  }
  const contents = await inspectWorktreeContents(record.worktreePath);
  if (!contents.clean) throw new WorkspaceSafetyError(contents.reason);
  const live = await captureLifecycleSource(record.worktreePath, preservationSource(record, intent.head));
  if (live.files.some((file) => preservedFiles.get(file.path) !== file.content)) {
    throw new WorkspaceSafetyError("Live lifecycle files changed after preservation; native removal is refused.");
  }
  await assertLifecycleInputVersions(authority);
  return authority;
}

function requireNativeRemovalGuardian(): void {
  if (process.platform !== "linux") {
    throw new WorkspaceSafetyError("Destructive workspace cleanup requires the Linux native removal guardian. Workspace inspection and preservation are available.");
  }
}

async function settleRemoval(context: RemovalContext, intent: LifecycleRemovalIntent): Promise<RemoveWorkspaceResult> {
  const { canonical, record } = context;
  const authority = await assertRemovalSettlementAuthority(context, intent);
  // A successful child exit is insufficient evidence of the native effect.
  // Preserve the APK record and reservation if either native witness survives.
  const afterRemoval = await canonicalContext(canonical.primaryRoot);
  const localEntry = await removalEntry(record.worktreePath);
  if (afterRemoval.commonDir !== canonical.commonDir || localEntry
    || findWorktreeEntry(afterRemoval.worktrees, record.worktreePath)
    || await removalEntry(await removalQuarantinePath(canonical.primaryRoot, record))
    || !intent.registration || await removalEntry(intent.registration.path)) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} removal could not prove both native witnesses absent; retained the preservation receipt and workspace record. Resume with apk workspaces cleanup ${record.id} --apply.`);
  }
  if ((await classifyLifecycleRemoval(intent)).state !== "native-interrupted") {
    throw new WorkspaceSafetyError("Removal intent or technical quiescence changed before settlement; the receipt and workspace record were retained.");
  }
  try {
    await assertLifecycleInputVersions(authority);
    if (record.owner) await releaseBranchReservation(canonical.primaryRoot, record.branch, record.owner, { strict: true, workspaceId: record.id });
    await withLifecyclePublication(canonical.primaryRoot, "workspace removal settlement", async () => {
      await assertLifecycleInputVersions(authority, true);
      await settleLifecycleRemovalIntent(canonical.commonDir);
      await retireWorkspaceRecord(canonical.primaryRoot, record.id);
    });
  } catch (error: unknown) {
    throw new WorkspaceSafetyError(
      `Workspace ${record.id} native removal succeeded but branch-reservation or metadata retirement failed. Inspect the checkout path, registration and retained state before retrying settlement. ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return {
    applied: true,
    removed: true,
    state: "active",
    reason: `Removed exact APK-owned workspace after integration and lifecycle proof; branch ${record.branch} and all unrelated registrations were preserved.`,
    record,
  };
}

const PRESERVATION_ATTEMPTS = 5;
/** Bounded, jittered pause (about 1.6 s in total) so a retry can land between other checkouts' appends. */
function preservationBackoff(attempt: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, 100 * 2 ** (attempt - 1) + Math.floor(Math.random() * 100)));
}
const CONCURRENT_PRESERVATION_CHANGE = /changed between validation and publication|inventory changed|inputs changed during/i;

const MAX_RESIDUE_ENTRIES = 1_000_000;
const MAX_RESIDUE_DEPTH = 128;
const MAX_RESIDUE_FILE_BYTES = 64 * 1024 * 1024;
const MAX_RESIDUE_TOTAL_BYTES = 1024 * 1024 * 1024;

/**
 * List residue paths that cannot be explained by tracked content at the sealed
 * head (byte-identical blobs, identical symlink targets) or by byte-identical
 * receipt files. Residual equality of tracked files alone never suffices: the
 * caller has already proven the seal identity, receipt and quiescent attempt.
 */
/** A sibling of the checkout inside the contained workspace base (same filesystem, so rename keeps the generation). */
async function removalQuarantinePath(primaryRoot: string, record: WorkspaceRecord): Promise<string> {
  const base = await resolveContainedWorkspaceBase(primaryRoot);
  const parent = dirname(resolve(record.worktreePath));
  if (!isContainedWithin(base, parent) && normalizePathCase(parent) !== normalizePathCase(base)) {
    throw new WorkspaceSafetyError(`Workspace ${record.id} is outside the contained workspace base; resume is refused.`);
  }
  return join(parent, `.removing-${record.id}`);
}

async function unexplainedRemovalResidue(
  canonical: CanonicalWorkspaceContext, intent: LifecycleRemovalIntent, receipt: ReadonlyMap<string, string>, root: string,
): Promise<string[]> {
  const format = (await git(canonical.primaryRoot, ["rev-parse", "--show-object-format"])).trim() === "sha256" ? "sha256" : "sha1";
  const tree = new Map<string, { mode: string; oid: string }>();
  for (const entry of (await git(canonical.primaryRoot, ["ls-tree", "-r", "-z", "--full-tree", intent.head])).split("\0").filter(Boolean)) {
    const match = /^(\d+) \w+ ([a-f0-9]+)\t(.+)$/s.exec(entry);
    if (match) tree.set(match[3]!, { mode: match[1]!, oid: match[2]! });
  }
  const unexplained: string[] = [];
  let seen = 0;
  let bytesRead = 0;
  const walk = async (relativeDir: string, depth: number): Promise<void> => {
    if (depth > MAX_RESIDUE_DEPTH) throw new WorkspaceSafetyError("Workspace residue exceeds the verification depth bound.");
    for await (const entry of await opendir(join(root, relativeDir))) {
      if (++seen > MAX_RESIDUE_ENTRIES) throw new WorkspaceSafetyError("Workspace residue exceeds the verification bound.");
      const path = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      const absolute = join(root, path);
      const tracked = tree.get(path);
      if (path === ".git" && !entry.isFile()) { unexplained.push(path); continue; }
      if (entry.isDirectory()) {
        if (tracked?.mode === "160000") {
          const submodule = await opendir(absolute);
          try {
            if (await submodule.read()) unexplained.push(path);
          } finally {
            await submodule.close();
          }
        } else await walk(path, depth + 1);
        continue;
      }
      if (entry.isSymbolicLink()) {
        if (tracked?.mode !== "120000" || gitBlobId(format, Buffer.from(await readlink(absolute))) !== tracked.oid) unexplained.push(path);
        continue;
      }
      if (!entry.isFile()) { unexplained.push(path); continue; }
      const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      let bytes: Buffer;
      try {
        const before = await handle.stat({ bigint: true });
        if (!before.isFile() || before.nlink !== 1n || before.size > BigInt(MAX_RESIDUE_FILE_BYTES)
          || bytesRead + Number(before.size) > MAX_RESIDUE_TOTAL_BYTES) {
          throw new WorkspaceSafetyError("Workspace residue contains an unsafe file or exceeds the verification byte bound.");
        }
        bytes = Buffer.alloc(Number(before.size));
        let offset = 0;
        while (offset < bytes.length) {
          const read = await handle.read(bytes, offset, bytes.length - offset, offset);
          if (read.bytesRead === 0) break;
          offset += read.bytesRead;
        }
        const after = await lstat(absolute, { bigint: true });
        if (offset !== bytes.length || after.dev !== before.dev || after.ino !== before.ino
          || after.size !== before.size || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs) {
          throw new WorkspaceSafetyError("Workspace residue changed during verification.");
        }
        bytesRead += bytes.length;
      } finally {
        await handle.close();
      }
      // Git can retire the registration before it finishes unlinking the checkout.
      // Recovery already proved the sealed administration unchanged or absent.
      if (path === ".git") {
        if (!intent.registration || !bytes.equals(Buffer.from(`gitdir: ${intent.registration.path}\n`))) unexplained.push(path);
        continue;
      }
      if (tracked && (tracked.mode === "100644" || tracked.mode === "100755") && gitBlobId(format, bytes) === tracked.oid) continue;
      const preserved = receipt.get(path);
      if (preserved !== undefined && Buffer.from(preserved, "utf8").equals(bytes)) continue;
      unexplained.push(path);
    }
  };
  await walk("", 0);
  return unexplained.sort();
}

function gitBlobId(format: "sha1" | "sha256", bytes: Buffer): string {
  return createHash(format).update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

type RemovalAdminWitness = { path: string; generation: string } | { path: undefined };

function sameRemovalAdministration(intent: LifecycleRemovalIntent, observed: RemovalAdminWitness): boolean {
  return Boolean(observed.path && intent.registration?.path === observed.path
    && intent.registration.generation === observed.generation);
}

async function proveRemovalRecoveryAuthority(
  context: RemovalContext, intent: LifecycleRemovalIntent, expectedAdmin?: RemovalAdminWitness,
) {
  const { canonical, record } = context;
  const authority = await assertRemovalSettlementAuthority(context, intent);
  if ((await classifyLifecycleRemoval(intent)).state !== "native-interrupted") {
    throw new WorkspaceSafetyError("Removal intent, workspace binding or native quiescence changed before recovery.");
  }
  const admin = await findRemovalAdministration(canonical.commonDir, record, intent.worktreePath);
  if (!intent.registration || (admin.path && !sameRemovalAdministration(intent, admin))) {
    throw new WorkspaceSafetyError("Recovery requires the original sealed Git administration witness.");
  }
  if (!admin.path && await removalEntry(intent.registration.path)) {
    throw new WorkspaceSafetyError("The original Git administration still exists without a readable matching registration.");
  }
  const current = await canonicalContext(canonical.primaryRoot);
  const registration = findWorktreeEntry(current.worktrees, record.worktreePath);
  if (current.commonDir !== canonical.commonDir || Boolean(registration) !== Boolean(admin.path)
    || (registration && (registration.head !== intent.head || registration.detached || registration.locked
      || registration.branch?.replace(/^refs\/heads\//, "") !== record.branch))) {
    throw new WorkspaceSafetyError("Git worktree registration changed before recovery.");
  }
  if (expectedAdmin && JSON.stringify(admin) !== JSON.stringify(expectedAdmin)) {
    throw new WorkspaceSafetyError("Git worktree administration changed during removal recovery.");
  }
  await assertLifecycleInputVersions(authority);
  return { admin, authority };
}

/** Prove the one Git administration entry that still points at this checkout. */
async function findRemovalAdministration(commonDir: string, record: WorkspaceRecord, sealedPath: string): Promise<RemovalAdminWitness> {
  const base = await resolveContainedRepositoryPath(commonDir, "worktrees", "directory");
  const pointers = new Set([record.worktreePath, sealedPath].map((path) => normalizePathCase(resolve(path, ".git"))));
  const names = await readdir(base).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [] as string[];
    throw error;
  });
  const matches: string[] = [];
  for (const name of names) {
    const gitdir = await readFile(join(base, name, "gitdir"), "utf8").catch(() => undefined);
    if (gitdir !== undefined && pointers.has(normalizePathCase(resolve(base, name, gitdir.trim())))) matches.push(name);
  }
  if (matches.length === 0) return { path: undefined };
  if (matches.length > 1) throw new WorkspaceSafetyError("More than one Git administration entry points at the removed checkout; inspect .git/worktrees manually.");
  const admin = await resolveContainedRepositoryPath(commonDir, join("worktrees", matches[0]!), "directory");
  if (await pathExists(join(admin, "locked"))) {
    throw new WorkspaceSafetyError(`Git administration ${matches[0]} is locked; unlock it deliberately with git worktree unlock before resuming.`);
  }
  const marker = await readWorkspaceMarker(admin);
  if (!marker || marker.id !== record.id || marker.worktreeId !== record.worktreeId
    || marker.marker !== record.marker || marker.taskId !== record.taskId
    || marker.runId !== record.runId || marker.resourceId !== record.resourceId) {
    throw new WorkspaceSafetyError("Git worktree administration no longer has the original APK ownership marker.");
  }
  const { dev, ino, birthtimeNs } = await lstat(admin, { bigint: true });
  return { path: admin, generation: `${dev}:${ino}:${birthtimeNs}` };
}

export function renderWorkspaceStatuses(entries: readonly WorkspaceStatusEntry[], json = false): string {
  if (json) {
    return `${JSON.stringify({ protocol: WORKSPACE_STATE_PROTOCOL, workspaces: entries }, null, 2)}\n`;
  }
  const lines = [`Workspaces: ${entries.length}`];
  for (const entry of entries) {
    lines.push(`- ${entry.id} task=${entry.taskId}${entry.runId ? ` run=${entry.runId}` : ""} branch=${entry.branch} state=${entry.state} cleanup=${entry.safeToCleanup ? "safe" : "blocked"} worktree=${entry.worktreeId.slice(0, 16)} reason=${entry.reason} next=${entry.nextAction}`);
  }
  if (entries.length === 0) lines.push("- none");
  lines.push("");
  return lines.join("\n");
}

export function renderCreateWorkspaceResult(result: CreateWorkspaceResult, json = false): string {
  if (json) {
    return `${JSON.stringify({ protocol: WORKSPACE_STATE_PROTOCOL, workspace: result.record }, null, 2)}\n`;
  }
  return [
    `Workspace: ${result.record.id}`,
    `Task: ${result.record.taskId}`,
    `Branch: ${result.record.branch}`,
    `Worktree id: ${result.record.worktreeId}`,
    `Baseline: ${result.record.baselineHeadSha ?? "unknown"}`,
    `Candidate: ${result.record.candidateRevision ?? "unknown"}`,
    "",
  ].join("\n");
}

export function renderRemoveWorkspaceResult(result: RemoveWorkspaceResult, json = false): string {
  if (json) {
    return `${JSON.stringify({ protocol: WORKSPACE_STATE_PROTOCOL, applied: result.applied, removed: result.removed, state: result.state, reason: result.reason, proof: result.proof, pending: result.pending, ...(result.record ? { workspace: result.record } : {}) }, null, 2)}\n`;
  }
  return [
    `Workspace: ${result.record?.id ?? "unknown"}`,
    `Applied: ${result.applied}`,
    `Removed: ${result.removed}`,
    ...(result.proof ? [
      `Retention: ${result.proof.mode} ${result.proof.digest}`,
      `Integration: ${result.proof.target.ref} ${result.proof.target.tip}`,
      `Lifecycle tip: ${result.proof.lifecycleTip}`,
      `Original claim: ${result.proof.originalClaim?.baselineId ?? "unavailable"}`,
      `Baseline: ${result.proof.baselineId ?? "unavailable"}`,
      `Verified candidate: ${result.proof.candidate?.headSha ?? "unavailable"}`,
      `Review: ${result.proof.reviewId ?? "unavailable"}`,
      `Receipt: ${result.proof.receipt ?? "none"}`,
      `Recovery records: ${result.proof.recoveryIds.length}`,
    ] : []),
    `State: ${result.state}`,
    `Reason: ${result.reason}`,
    "",
  ].join("\n");
}
