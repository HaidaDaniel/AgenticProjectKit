import { lstat, readdir } from "node:fs/promises";
import { join, relative } from "node:path";

import { CONFIG_PATH, readAgenticConfigFile } from "../config/file.js";
import { parseAgenticConfig, parseAgenticConfigJson } from "../config/schema.js";
import { BRANCH_COORDINATION, BRANCH_PREFIXES, type BranchPolicy } from "../config/types.js";
import { requireCompleteGitHistory } from "../repository/lifecycle-sources.js";
import { conditionalDependencyBlockers, evaluateTaskDependencyAdmission, findTaskFile, loadTaskFile, parseTaskMarkdown, readTaskBaselineHistory, taskContractHash, type ProjectTask, type TaskAdmissionResult } from "../tasks/index.js";
import {
  findWorktreeEntry, git, hashText, readAllWorkspaceIntents, readAllWorkspaceRecords, readWorkspaceMarker, resolveCanonicalWorkspaceContext, worktreeGitDirectory,
  type CanonicalWorkspaceContext, type WorkspaceCreationIntent, type WorkspaceRecord,
} from "./index.js";
import {
  branchReservationId, COMMON_RESERVATIONS_DIR, readTaskReservation, resolveReservationContext,
} from "./reservations.js";

export const BRANCH_PLAN_PROTOCOL = "apk-branch-plan-v1";
const INTENTS = [...BRANCH_PREFIXES, ...BRANCH_COORDINATION, "idea"] as const;
type Intent = (typeof INTENTS)[number];

export interface BranchInput {
  rootDirectory: string;
  taskId?: string;
  intent?: string;
  target?: string;
  topic?: string;
  baseline?: string;
  branch?: string;
}

export interface BranchPlan {
  protocol: typeof BRANCH_PLAN_PROTOCOL;
  policyVersion: 1;
  policyId: string;
  mode: BranchPolicy["mode"];
  intent: Intent;
  taskId: string | null;
  currentRef: string | null;
  currentRole: (typeof BRANCH_PREFIXES)[number] | "stable" | "integration" | "unknown" | "detached";
  baseRef: string | null;
  baselineHeadSha: string | null;
  branch: string | null;
  target: string | null;
  planId: string;
  resume: boolean;
  reasons: string[];
  exceptions: string[];
  warnings: string[];
  nextAction: string;
  /** Candidate-bound dependency admission summary; included in planId. */
  admission?: TaskAdmissionResult;
}

/** The initial decision survives a crash before the worktree or marker exists. */
export interface BranchSelection {
  planId: string;
  policyId: string;
  mode: "warn" | "enforce";
  intent: "task" | "hotfix";
  branch: string;
  baseRef: string;
  baselineHeadSha: string;
  target: string;
}

export function isBranchSelection(raw: unknown): raw is BranchSelection {
  if (!raw || typeof raw !== "object") return false;
  const value = raw as Partial<BranchSelection>;
  return [value.planId, value.policyId].every((id) => typeof id === "string" && /^[a-f0-9]{64}$/.test(id))
    && (value.mode === "enforce" || value.mode === "warn")
    && (value.intent === "task" || value.intent === "hotfix")
    && typeof value.baselineHeadSha === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value.baselineHeadSha)
    && typeof value.target === "string" && value.baseRef === `refs/heads/${value.target}`
    && typeof value.branch === "string" && value.branch.length > 0;
}

export function selectionFromPlan(plan?: BranchPlan): BranchSelection | undefined {
  if (!plan || plan.mode === "off" || (plan.intent !== "task" && plan.intent !== "hotfix")
    || !plan.branch || !plan.baseRef || !plan.baselineHeadSha || !plan.target) return undefined;
  const { planId, policyId, mode, intent, branch, baseRef, baselineHeadSha, target } = plan;
  return { planId, policyId, mode, intent, branch, baseRef, baselineHeadSha, target };
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-/, "").slice(0, 48).replace(/-$/, "");
}

function collisions(a: string, b: string): boolean {
  a = a.toLowerCase();
  b = b.toLowerCase();
  return a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
}

function branchRole(policy: BranchPolicy, currentRef: string | null): BranchPlan["currentRole"] {
  if (!currentRef) return "detached";
  const branch = currentRef.replace(/^refs\/heads\//, "");
  if (branch === policy.integration) return "integration";
  if (branch === policy.stable) return "stable";
  return BRANCH_PREFIXES.find((role) => branch.startsWith(policy.prefixes[role] + "/")) ?? "unknown";
}

function taskBranch(task: ProjectTask, prefix: string): string {
  const suffix = slug(task.title);
  return `${prefix}/${task.id}${suffix ? "-" + suffix : ""}`;
}

async function verifyRef(root: string, branch: string): Promise<void> {
  // Reject shorthand like @{-1} even if Git could expand it in this checkout.
  if (!branch || branch.startsWith("-") || branch.startsWith("refs/") || branch.toLowerCase() === "head"
    || branch.includes("@{") || branch.length > 200) throw new Error("Invalid branch name.");
  await git(root, ["check-ref-format", "--branch", branch]).catch(() => { throw new Error("Invalid Git branch name."); });
}

async function checkCollision(
  canonical: CanonicalWorkspaceContext, heads: string[], branch: string,
  entries: (WorkspaceRecord | WorkspaceCreationIntent)[], resume?: WorkspaceRecord | WorkspaceCreationIntent,
  currentBranch?: string,
  retry?: { taskId: string; planId: string },
): Promise<void> {
  await verifyRef(canonical.primaryRoot, branch);
  const ownPath = resume?.worktreePath ?? (currentBranch === branch ? canonical.invokingTop : undefined);
  if (heads.some((other) => collisions(branch, other) && (!ownPath || branch !== other))
    || canonical.worktrees.some((entry) => entry.branch && collisions(branch, entry.branch.replace(/^refs\/heads\//, ""))
      && (entry.path !== ownPath || entry.branch !== `refs/heads/${branch}`))
    || entries.some((entry) => entry.id !== resume?.id && collisions(branch, entry.branch))) {
    throw new Error(`Branch collision for ${branch} with a local ref, workspace or creation intent.`);
  }
  // Reservation filenames are hashes, so an exact lookup would miss prefix and case conflicts.
  const context = await resolveReservationContext(canonical.primaryRoot);
  if (!context) throw new Error("Cannot identify shared branch reservations.");
  const names = await readdir(join(context.commonDir, COMMON_RESERVATIONS_DIR)).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  });
  if (names.length > 8192) throw new Error("Branch reservation inventory exceeds the safety bound.");
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const id = name.slice(0, -5);
    const reservation = await readTaskReservation(canonical.primaryRoot, id, context);
    if (!reservation) throw new Error("Reservation inventory changed. Preview again.");
    if (!id.startsWith("branch-")) {
      // A task reservation is the only durable choice between initial reservation
      // and branch reservation. Other tasks must respect it even after a crash.
      const selection = reservation.branchSelection;
      if (selection === undefined) continue;
      if (!isBranchSelection(selection) || (reservation.branch && reservation.branch !== selection.branch)) {
        throw new Error("Invalid task branch selection.");
      }
      if (collisions(branch, selection.branch)
        && !(retry && id === retry.taskId && selection.planId === retry.planId && selection.branch === branch)) {
        throw new Error(`Branch collision with task reservation for ${branch}.`);
      }
      continue;
    }
    if (!reservation.branch || branchReservationId(reservation.branch) !== id) throw new Error("Invalid branch reservation.");
    if (collisions(branch, reservation.branch)
      && !(resume && reservation.workspaceId === resume.id && reservation.branch === branch && reservation.owner === resume.owner)) {
      throw new Error(`Branch collision with shared reservation for ${branch}.`);
    }
  }
}

async function requireCleanIndex(root: string, ...paths: string[]): Promise<void> {
  await git(root, ["diff", "--cached", "--quiet", "--no-ext-diff", "--no-textconv", "HEAD", "--",
    ...paths.map((path) => `:(literal)${path}`)]).catch(() => {
    throw new Error("Staged or unreadable task or policy changes. Inspect the index before starting work.");
  });
}

async function committedContract(root: string, sha: string, path: string, task: ProjectTask): Promise<void> {
  const markdown = await git(root, ["show", `${sha}:${path}`]).catch(() => {
    throw new Error(`Commit task ${task.id} at both the selected baseline and checkout before starting work.`);
  });
  const saved = parseTaskMarkdown(markdown);
  if (saved.state !== "todo" || saved.owner !== "none" || taskContractHash(task) !== taskContractHash(saved)) {
    throw new Error(`Task ${task.id} needs the same committed free todo contract at the baseline and checkout.`);
  }
}

/** An unclaimed materialized target must still be the original free snapshot.
 * Once claimed, the regular baseline and evidence rules cover its later commits. */
export async function verifyPinnedTodo(
  root: string, task: ProjectTask, taskDirectory: string, expectedBaseline: string, selection?: BranchSelection,
): Promise<void> {
  if (selection) {
    const config = await readAgenticConfigFile(root);
    if (config.taskDirectory !== taskDirectory || !config.branchPolicy || hashText(JSON.stringify(config.branchPolicy)) !== selection.policyId) {
      throw new Error("Unclaimed workspace policy differs from the stored branch plan.");
    }
  }
  const path = await findTaskFile(root, task.id, taskDirectory);
  const history = await readTaskBaselineHistory(root, task.id);
  if (history.at(-1)?.phase === "release" && history[0]?.headSha === expectedBaseline) return;
  if (await resolvePinnedCommit(root, "HEAD") !== expectedBaseline) {
    throw new Error("Unclaimed workspace HEAD differs from its pinned baseline.");
  }
  await requireCleanIndex(root, CONFIG_PATH, relative(root, path).replace(/\\/g, "/"));
  if (task.state !== "todo" || task.owner !== "none") throw new Error("Workspace requires a free todo task.");
  await committedContract(root, expectedBaseline, relative(root, path).replace(/\\/g, "/"), task);
}

async function resolvePinnedCommit(root: string, ref: string): Promise<string> {
  return (await git(root, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]).catch(() => {
    throw new Error("Cannot resolve the selected local baseline.");
  })).trim();
}

async function requirePolicyAt(root: string, sha: string, policyId: string, taskDirectory: string): Promise<void> {
  const raw = await git(root, ["show", `${sha}:${CONFIG_PATH}`]).catch(() => undefined);
  const saved = raw && parseAgenticConfigJson(raw);
  if (!saved || !saved.branchPolicy || saved.taskDirectory !== taskDirectory
    || hashText(JSON.stringify(saved.branchPolicy)) !== policyId) {
    throw new Error("Branch policy must agree with the committed policy at checkout and baseline.");
  }
}

function chooseTarget(intent: Intent, policy: BranchPolicy, target?: string): string {
  const expected = intent === "hotfix" || intent === "release" ? policy.stable : policy.integration;
  if (!target || target === expected) return expected;
  if (intent === "task" && target.startsWith(policy.prefixes.sprint + "/")
    && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(target.slice(policy.prefixes.sprint.length + 1))) return target;
  throw new Error("Invalid integration target for this branch intent.");
}

function nonTaskAction(intent: Intent, topic: string, docs: string): string {
  switch (intent) {
    case "research": return "Use an optional document proposal or record isolated research and its limits. No implementation authority.";
    case "planning": return `Write one handoff at ${docs}/handoff/${topic}.md and refer to its immutable commit.`;
    case "sprint": return "Use only for indivisible integration. Prepare each writer separately and test the combined result.";
    case "release": return "Retain this exact candidate for qualification. Publication requires separate authority.";
    case "contracts": return "Commit only reviewed task definitions on the integration ref.";
    case "integration": return "Fast-forward reviewed history or retain both parents and verify the merge.";
    case "recovery": return "Inspect journals, ownership and pending intents before any separately authorized recovery.";
    default: return "Prepare one managed checkout, then continue only in the returned checkoutPath.";
  }
}

function entriesDisagree(record?: WorkspaceRecord, intent?: WorkspaceCreationIntent, reservation?: BranchSelection): boolean {
  const witnesses = [record, intent].filter((item) => item !== undefined).map((item) => item.branchSelection);
  if (reservation !== undefined) witnesses.push(reservation);
  return new Set(witnesses.map((selection) => JSON.stringify(selection))).size > 1;
}

export async function resolveBranchPlan(input: BranchInput, direct = false): Promise<BranchPlan> {
  const root = input.rootDirectory;
  const config = await readAgenticConfigFile(root);
  const policy = config.branchPolicy ?? parseAgenticConfig({ branchPolicy: { mode: "off" } }).branchPolicy!;
  const canonical = await resolveCanonicalWorkspaceContext(root);
  const checkout = findWorktreeEntry(canonical.worktrees, canonical.invokingTop);
  if (!checkout?.head) throw new Error("Cannot identify this checkout's HEAD.");
  const currentRef = checkout.branch ?? null;
  const taskId = input.taskId ?? null;
  if (taskId !== null && !/^\d{4,}$/.test(taskId)) throw new Error("Use a canonical task ID of four or more digits.");
  const taskPath = taskId ? await findTaskFile(root, taskId, config.taskDirectory) : undefined;
  const task = taskPath ? (await loadTaskFile(taskPath)).task : undefined;
  if (task && task.id !== taskId) throw new Error("Task file and requested ID differ.");
  const admission = task && task.dependsOn.length > 0
    ? await evaluateTaskDependencyAdmission({ rootDirectory: root, taskDirectory: config.taskDirectory, task })
    : undefined;
  const intent = INTENTS.find((item) => item === (input.intent ?? (task?.tags.includes("hotfix") ? "hotfix" : "task")));
  if (!intent) throw new Error(`Unknown branch intent. Choose ${INTENTS.join(", ")}.`);
  const executable = intent === "task" || intent === "hotfix";
  if (executable !== Boolean(task)) throw new Error("Only task and hotfix intents take and require --task.");
  const needsTopic = ["planning", "research", "sprint", "release"].includes(intent);
  if (needsTopic !== Boolean(input.topic)) throw new Error("Provide --topic only for planning, research, sprint or release.");
  if (!executable && (input.branch || (input.baseline && intent !== "release"))) throw new Error("Invalid branch or baseline override.");
  const policyId = hashText(JSON.stringify(policy));
  const plan: BranchPlan = {
    protocol: BRANCH_PLAN_PROTOCOL, policyVersion: 1, policyId, mode: policy.mode, intent, taskId,
    currentRef, currentRole: branchRole(policy, currentRef), baseRef: null, baselineHeadSha: null, branch: null, target: null, planId: "", resume: false,
    reasons: [], exceptions: [], warnings: [], nextAction: "",
    ...(admission ? { admission } : {}),
  };
  const finish = () => {
    plan.planId = hashText(JSON.stringify([plan, checkout.head, canonical.repositoryId, task && taskContractHash(task)]));
    return plan;
  };
  if (!currentRef) plan.warnings.push("HEAD is detached. Do not implement directly here.");
  const admissionBlockers = admission ? conditionalDependencyBlockers(admission) : [];
  if (admissionBlockers.length > 0) {
    plan.warnings.push(...admissionBlockers.map((blocker) => `admission blocked: ${blocker}`));
    plan.nextAction = `Task ${taskId} cannot be admitted until dependency requirements are satisfied: ${admissionBlockers.join("; ")}`;
  }
  if (intent === "idea") {
    if (input.target) throw new Error("Backlog ideas have no branch target.");
    plan.reasons.push("An idea has no executable task or branch.");
    plan.nextAction = `Use ${config.taskDirectory}/backlog/ only on explicit request. Promotion is separate.`;
    return finish();
  }
  await requireCompleteGitHistory(root);
  const { records, malformed } = await readAllWorkspaceRecords(canonical.primaryRoot);
  const pending = await readAllWorkspaceIntents(canonical.primaryRoot);
  if (malformed.length || pending.malformed.length) throw new Error("Malformed workspace record or intent. Inspect before planning.");
  const matching = records.filter((entry) => entry.taskId === taskId);
  const intents = pending.intents.filter((entry) => entry.taskId === taskId);
  const previous = matching[0] ?? intents[0];
  if (matching.length > 1 || intents.length > 1 || (matching.length && intents.length
    && (previous.id !== intents[0].id || previous.branch !== intents[0].branch || previous.baselineHeadSha !== intents[0].baselineHeadSha))) {
    throw new Error("Ambiguous workspace records or intents for this task.");
  }
  const reservation = taskId ? await readTaskReservation(root, taskId) : undefined;
  const saved = previous?.branchSelection ?? reservation?.branchSelection;
  if (entriesDisagree(matching[0], intents[0], reservation?.branchSelection)) {
    throw new Error("Branch selection differs between record, intent or reservation.");
  }
  const heads = (await git(root, ["for-each-ref", "--format=%(refname:strip=2)", "refs/heads"])).split("\n").filter(Boolean);
  const entries = [...records, ...pending.intents];
  if (previous || saved) {
    const branch = previous?.branch ?? saved!.branch;
    const sha = previous?.baselineHeadSha ?? saved?.baselineHeadSha;
    if ((saved !== undefined && !isBranchSelection(saved)) || !sha || (previous && !canonical.repositoryIds.includes(previous.repositoryId))
      || (saved && (saved.branch !== branch || saved.baselineHeadSha !== sha))
      || (input.branch && input.branch !== branch) || (input.baseline && await resolvePinnedCommit(root, input.baseline) !== sha)
      || (input.intent && saved && input.intent !== saved.intent) || (input.target && input.target !== saved?.target)) {
      throw new Error("Stored branch plan conflicts with this request. Inspect the existing workspace.");
    }
    if (direct && saved && (saved.policyId !== policyId || saved.mode !== policy.mode
      || previous?.worktreePath !== canonical.invokingTop || currentRef !== `refs/heads/${branch}`)) {
      throw new Error("Managed workspace policy, branch or checkout changed. Inspect the original selection before issuing work.");
    }
    if (direct && saved) {
      await requirePolicyAt(root, checkout.head, policyId, config.taskDirectory);
      await requireCleanIndex(root, CONFIG_PATH);
    }
    await checkCollision(canonical, heads, branch, entries, previous, undefined,
      saved && taskId ? { taskId, planId: saved.planId } : undefined);
    if (direct && saved && previous?.worktreePath === canonical.invokingTop && task?.state === "todo") {
      await verifyPinnedTodo(root, task, config.taskDirectory, sha, saved);
    }
    plan.reasons.push("Reuse the original selection. Resume still requires ownership and checkout proof.");
    plan.resume = true;
    plan.branch = branch;
    plan.baselineHeadSha = sha;
    plan.mode = "off";
    plan.policyId = "legacy";
    plan.nextAction = "Resume with the recorded owner. Inspect the returned checkoutPath before continuing.";
    if (saved) {
      await requirePolicyAt(root, sha, saved.policyId, config.taskDirectory);
      const { planId, policyId, mode, intent, baseRef, target } = saved;
      return { ...plan, planId, policyId, mode, intent, baseRef, target };
    }
    return finish();
  }
  if (policy.mode === "off" && executable) {
    if (input.target || input.intent) throw new Error("Enable branchPolicy before selecting a task intent or target.");
    if (input.branch && config.branchPolicy && [policy.stable, policy.integration].some((role) => collisions(role, input.branch!))) {
      throw new Error("Do not create a protected role as a managed branch.");
    }
    plan.baseRef = input.baseline ?? "HEAD";
    plan.baselineHeadSha = await resolvePinnedCommit(root, plan.baseRef);
    plan.branch = input.branch ?? null;
    plan.reasons.push("Policy off. Legacy creation allocates apk/workspace/<workspace-id> unless --branch is supplied.");
    plan.nextAction = "Use the existing project convention or opt in to branchPolicy.";
    return finish();
  }
  const target = chooseTarget(intent, policy, input.target);
  plan.target = target;
  const topic = slug(input.topic ?? "");
  plan.nextAction = nonTaskAction(intent, topic, config.docsDirectory);
  const coordination = BRANCH_COORDINATION.find((item) => item === intent);
  if (coordination) {
    if (!policy.coordination.includes(coordination)) throw new Error("This coordination action is disabled by policy.");
    plan.exceptions.push(coordination);
    plan.branch = target;
  }
  if (intent === "release") {
    if (!/^v\d+\.\d+\.\d+$/.test(input.topic!) || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(input.baseline ?? "")) {
      throw new Error("Release preview requires --topic vX.Y.Z and --baseline <full-candidate-sha>.");
    }
    plan.baseRef = input.baseline!;
    plan.branch = `${policy.prefixes.release}/${input.topic}`;
  } else {
    const matches = heads.filter((head) => head.toLowerCase() === target.toLowerCase());
    if (matches.length !== 1 || matches[0] !== target) {
      throw new Error(`Missing or ambiguous local base refs/heads/${target}. Tracking refs cannot supply it.`);
    }
    plan.baseRef = `refs/heads/${target}`;
    if (intent === "task" || intent === "hotfix") {
      plan.branch = taskBranch(task!, policy.prefixes[intent]);
    } else if (intent === "planning" || intent === "research" || intent === "sprint") {
      if (!topic) throw new Error("A topic must include an ASCII letter or digit.");
      plan.branch = `${policy.prefixes[intent]}/${topic}`;
    }
  }
  plan.baselineHeadSha = await resolvePinnedCommit(root, plan.baseRef);
  if (input.baseline && await resolvePinnedCommit(root, input.baseline) !== plan.baselineHeadSha) {
    throw new Error("Stale or conflicting branch baseline. Refresh the branch plan.");
  }
  if (input.branch && [policy.integration, policy.stable].some((ref) => collisions(ref, input.branch!))) {
    throw new Error("A managed branch cannot replace or shadow a protected role.");
  }
  if (input.branch && plan.branch !== input.branch) {
    if (policy.mode === "enforce") throw new Error(`Branch policy requires ${plan.branch}.`);
    plan.warnings.push(`Requested branch differs from ${plan.branch}.`);
    plan.branch = input.branch;
  }
  const reclaim = direct && task?.state === "todo" && (await readTaskBaselineHistory(root, task.id)).at(-1)?.phase === "release";
  if (direct) {
    const actual = currentRef?.replace(/^refs\/heads\//, "");
    if (actual === plan.branch) await checkCollision(canonical, heads, actual, entries, undefined, actual);
    if (!reclaim && task?.state === "todo" && checkout.head !== plan.baselineHeadSha) {
      const message = "Direct claim must start from the current local policy base.";
      if (policy.mode === "enforce") throw new Error(message);
      plan.warnings.push(message);
    }
  } else if (!coordination) await checkCollision(canonical, heads, plan.branch!, entries);
  if (task) {
    await requirePolicyAt(root, plan.baselineHeadSha, policyId, config.taskDirectory);
    if (checkout.head !== plan.baselineHeadSha) await requirePolicyAt(root, checkout.head, policyId, config.taskDirectory);
  }
  if (task && taskPath && !reclaim && (!direct || task.state === "todo")) {
    const path = relative(root, taskPath).replace(/\\/g, "/");
    await requireCleanIndex(root, CONFIG_PATH, path);
    await committedContract(root, plan.baselineHeadSha, path, task);
    if (checkout.head !== plan.baselineHeadSha) await committedContract(root, checkout.head, path, task);
    if (task.state !== "todo" || task.owner !== "none") {
      if (!["doing", "review"].includes(task.state) || task.owner === "none") throw new Error("Task is unavailable.");
      plan.nextAction = "Use create for an existing owned claim. Only a free todo can use prepare.";
    }
  }
  plan.reasons.push(`Selected ${plan.baseRef} from local Git. Remote freshness and deployment are unknown.`);
  return finish();
}

// A dirty config must not silently downgrade an enrolled checkout to legacy mode.
// Missing config, unborn HEAD and non-Git projects remain valid legacy inputs.
async function mutationPolicy(root: string): Promise<BranchPolicy | undefined> {
  const policy = (await readAgenticConfigFile(root)).branchPolicy;
  if (policy && policy.mode !== "off") return policy;
  const tracked = await git(root, ["show", `HEAD:${CONFIG_PATH}`]).catch(() => undefined);
  if (tracked && tracked.includes("branchPolicy")) {
    const committed = parseAgenticConfigJson(tracked).branchPolicy;
    if (committed && committed.mode !== "off") throw new Error("Commit the branch policy change before disabling branch admission.");
  }
  return policy;
}

export interface BranchOptions {
  intent?: string;
  target?: string;
  expectPlan?: string;
  onBranchWarning?: (message: string) => void;
}

/** Called before and inside workspace + common task locks. No-policy repositories
 * keep their existing branch allocation, baseline and non-planning CLI behavior. */
export async function planWorkspaceMutation(input: BranchInput & BranchOptions): Promise<BranchPlan | undefined> {
  const policy = await mutationPolicy(input.rootDirectory);
  if ((!policy || policy.mode === "off") && !input.expectPlan && !input.intent && !input.target) {
    if (input.branch && policy && [policy.stable, policy.integration].some((role) => collisions(role, input.branch!))) {
      throw new Error("Do not create a protected role as a managed branch.");
    }
    if (!input.taskId || !(await readTaskReservation(input.rootDirectory, input.taskId))?.branchSelection) return undefined;
  }
  const plan = await resolveBranchPlan(input);
  if (input.expectPlan !== undefined && plan.planId !== input.expectPlan) {
    throw new Error("Stale branch plan. Refresh the branch plan before mutation.");
  }
  return plan;
}

export function recheckBranchPlan(before: BranchPlan | undefined, current: BranchPlan | undefined, options: BranchOptions): void {
  if (before?.planId !== current?.planId) throw new Error("Branch plan changed while acquiring locks. Preview again.");
  for (const warning of current?.warnings ?? []) options.onBranchWarning?.(warning);
}

/** Mutable direct admission never creates a ref or a workspace. For a new
 * unmanaged claim the checked-out task branch must still be at its pinned tip.
 * Existing work keeps its baseline when the integration branch advances. */
export async function directBranchAdmission(root: string, taskId: string): Promise<BranchPlan | undefined> {
  const policy = await mutationPolicy(root);
  if (!policy || policy.mode === "off") {
    // A linked checkout may have switched to an older ref without this policy.
    // Retain its original admission even when the working config disappeared.
    const linked = await lstat(join(root, ".git")).then((info) => info.isFile(), () => false);
    if (!linked) return undefined;
    const mismatch = "Managed workspace policy differs from the original selection.";
    if ((await readTaskReservation(root, taskId))?.branchSelection) throw new Error(mismatch);
    // A .git file is also used by ordinary separate-git-dir repositories.
    // Only a managed marker warrants requiring the canonical workspace layout.
    const admin = await worktreeGitDirectory(root);
    if (!admin || !await readWorkspaceMarker(admin)) return undefined;
    const canonical = await resolveCanonicalWorkspaceContext(root);
    const { records } = await readAllWorkspaceRecords(canonical.primaryRoot);
    if (records.some((record) => record.worktreePath === canonical.invokingTop && record.branchSelection)) throw new Error(mismatch);
    return undefined;
  }
  const plan = await resolveBranchPlan({ rootDirectory: root, taskId }, true);
  const actual = plan.currentRef?.replace(/^refs\/heads\//, "");
  const protectedRef = [policy.stable, policy.integration].some((name) => name.toLowerCase() === actual?.toLowerCase());
  if (protectedRef || !actual || actual !== plan.branch) {
    const message = `Branch policy: direct implementation on ${actual ?? "detached HEAD"} requires ${plan.branch}. Use apk workspaces prepare.`;
    if (policy.mode === "enforce") throw new Error(message);
    plan.warnings.push(message);
  }
  return plan;
}
