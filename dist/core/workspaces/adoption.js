import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, realpath, stat, unlink, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { readAgenticConfigFile } from "../config/index.js";
import { resolveContainedAgenticPath } from "../config/paths.js";
import { findTaskFile, loadTaskFile, readTaskBaseline } from "../tasks/index.js";
import { withWorkspaceLock } from "./index.js";
import { withCommonTaskLock } from "../tasks/common-lock.js";
import { findWorktreeEntry, hashText, listGitWorktrees, normalizePathCase, readAllWorkspaceRecords, resolveCanonicalWorkspaceContext, resolveContainedWorkspaceBase, readWorkspaceMarker, WORKSPACE_MARKER_FILE, WORKSPACE_PROTOCOL, WorkspaceSafetyError, worktreeGitDirectory, workspaceRecordPath, } from "./index.js";
import { acquireTaskReservation, checkoutIdForPath, forceReleaseTaskReservation, legacyCheckoutIdForPath, readTaskReservation, resolveReservationContext } from "./reservations.js";
export const ADOPTION_PROOF_PROTOCOL = "apk-workspace-adoption-proof-v1";
function hashValue(value) {
    return createHash("sha256").update(value).digest("hex");
}
function adoptionFactText(preview) {
    return [
        ADOPTION_PROOF_PROTOCOL,
        preview.commonId,
        preview.repositoryId,
        preview.workspaceId,
        preview.taskId,
        preview.owner,
        preview.actor,
        preview.branch,
        preview.head,
        preview.reservationCheckoutId,
    ].join("\n");
}
async function pathExists(path) {
    try {
        await stat(path);
        return true;
    }
    catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT")
            return false;
        throw error;
    }
}
async function prepareAdoption(options) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(options.id)) {
        throw new WorkspaceSafetyError(`Unsafe workspace id: ${options.id}`);
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(options.owner) || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(options.actor)) {
        throw new WorkspaceSafetyError("Owner and operator actor must be safe identifiers.");
    }
    if (options.authorization !== undefined && !/^[a-f0-9]{64}$/.test(options.authorization.toLowerCase())) {
        throw new WorkspaceSafetyError("Operator authorization must be a 64-character SHA-256 digest of the adoption facts.");
    }
    const canonical = await resolveCanonicalWorkspaceContext(options.rootDirectory);
    const repoRoot = canonical.primaryRoot;
    const context = await resolveReservationContext(options.rootDirectory);
    if (!context)
        throw new WorkspaceSafetyError("Adoption requires a Git repository with a resolvable common directory.");
    const repositoryId = canonical.repositoryId;
    const base = await resolveContainedWorkspaceBase(repoRoot);
    const path = resolve(base, options.id);
    const pathReal = await realpath(path);
    if (normalizePathCase(pathReal) !== normalizePathCase(resolve(path))) {
        throw new WorkspaceSafetyError("Refusing to adopt a workspace whose path resolves through a symlink.");
    }
    const rel = relative(base, pathReal);
    if (!rel || rel.startsWith("..") || rel.includes("..")) {
        throw new WorkspaceSafetyError("Adoption target must be an immediate child of the workspace base.");
    }
    if (!(await pathExists(path))) {
        throw new WorkspaceSafetyError(`Adoption target does not exist: ${path}`);
    }
    const registration = findWorktreeEntry(await listGitWorktrees(repoRoot), pathReal);
    if (!registration) {
        throw new WorkspaceSafetyError("Adoption target has no exact native Git registration in this common store.");
    }
    if (registration.locked || registration.prunable || registration.bare) {
        throw new WorkspaceSafetyError("Adoption target is locked, prunable or bare; ownership cannot be proven.");
    }
    if (registration.detached || !registration.branch) {
        throw new WorkspaceSafetyError("Adoption target is detached; an attached branch is required.");
    }
    const branch = registration.branch.replace(/^refs\/heads\//, "");
    if (!registration.head)
        throw new WorkspaceSafetyError("Adoption target has no readable HEAD.");
    try {
        await promisify(execFile)("git", ["cat-file", "-e", `${registration.head}^{commit}`], { cwd: repoRoot, windowsHide: true });
    }
    catch {
        throw new WorkspaceSafetyError("Adoption target HEAD object is unreadable or damaged.");
    }
    const gitDir = await worktreeGitDirectory(path);
    if (!gitDir)
        throw new WorkspaceSafetyError("Cannot resolve the adoption target Git administration directory.");
    const gitDirReal = await realpath(gitDir);
    const commonRoot = await realpath(context.commonDir);
    const adminRel = relative(commonRoot, gitDirReal);
    if (!adminRel || adminRel.startsWith("..") || adminRel.includes("..")) {
        throw new WorkspaceSafetyError("Adoption target administration is outside the common Git directory.");
    }
    const marker = await readWorkspaceMarker(gitDirReal);
    if (marker && (marker.id !== options.id || marker.taskId !== options.taskId || marker.worktreeId !== `worktree:${hashText(normalizePathCase(pathReal))}`)) {
        throw new WorkspaceSafetyError("Adoption target carries an ownership marker that does not match the requested task and path.");
    }
    if (await pathExists(workspaceRecordPath(canonical.primaryRoot, options.id))) {
        throw new WorkspaceSafetyError(`An APK workspace record already exists for ${options.id}.`);
    }
    const existingForTask = (await readAllWorkspaceRecords(canonical.primaryRoot)).records
        .filter((record) => record.taskId === options.taskId && record.id !== options.id);
    if (existingForTask.length > 0) {
        throw new WorkspaceSafetyError(`Task ${options.taskId} already has managed workspace ${existingForTask[0].id}; clean it up before adopting another.`);
    }
    const config = await readAgenticConfigFile(options.rootDirectory);
    const taskPath = await findTaskFile(options.rootDirectory, options.taskId, config.taskDirectory);
    const { task } = await loadTaskFile(taskPath);
    if (task.state !== "doing" && task.state !== "review") {
        throw new WorkspaceSafetyError(`Task ${options.taskId} is ${task.state}; an open claimed task with a baseline is required.`);
    }
    if (task.owner !== options.owner) {
        throw new WorkspaceSafetyError(`Task ${options.taskId} is owned by ${task.owner}, not ${options.owner}.`);
    }
    const baseline = await readTaskBaseline(options.rootDirectory, options.taskId);
    if (!baseline)
        throw new WorkspaceSafetyError(`Task ${options.taskId} has no claim baseline; adoption cannot prove ownership.`);
    const checkoutId = await checkoutIdForPath(pathReal);
    const currentCheckoutId = await checkoutIdForPath(resolve(options.rootDirectory));
    // Accept pre-upgrade (case-preserved) checkout identities for the same path.
    const legacyCheckoutId = await legacyCheckoutIdForPath(pathReal);
    const legacyCurrentCheckoutId = await legacyCheckoutIdForPath(resolve(options.rootDirectory));
    const reservation = await readTaskReservation(options.rootDirectory, options.taskId);
    if (reservation) {
        const checkoutMatches = reservation.checkoutId === checkoutId
            || reservation.checkoutId === currentCheckoutId
            || reservation.checkoutId === legacyCheckoutId
            || reservation.checkoutId === legacyCurrentCheckoutId;
        const branchConflict = reservation.branch !== undefined && reservation.branch !== branch;
        const workspaceConflict = reservation.workspaceId !== undefined && reservation.workspaceId !== options.id;
        if (reservation.owner !== options.owner || !checkoutMatches || branchConflict || workspaceConflict) {
            const detail = branchConflict
                ? `branch ${reservation.branch} conflicts with ${branch}`
                : workspaceConflict
                    ? `workspace ${reservation.workspaceId} conflicts with ${options.id}`
                    : `checkout ${reservation.checkoutId} does not match the adoption target or invoking checkout`;
            throw new WorkspaceSafetyError(`Conflicting shared reservation for task ${options.taskId}: ${reservation.owner}; ${detail}.`);
        }
    }
    const preview = {
        protocol: ADOPTION_PROOF_PROTOCOL,
        workspaceId: options.id,
        taskId: options.taskId,
        owner: options.owner,
        actor: options.actor,
        path: pathReal,
        commonId: context.commonId,
        repositoryId,
        branch,
        head: registration.head,
        markerPresent: Boolean(marker),
        ...(baseline.baselineId ? { baselineId: baseline.baselineId } : {}),
        reservationCheckoutId: checkoutId,
    };
    if (options.authorization !== undefined && hashValue(adoptionFactText(preview)) !== options.authorization.toLowerCase()) {
        throw new WorkspaceSafetyError("Operator authorization digest does not match the observed adoption facts.");
    }
    return preview;
}
export async function adoptWorkspace(options) {
    if (options.apply && options.authorization === undefined) {
        throw new WorkspaceSafetyError("Adoption --apply requires an independently computed --authorization digest.");
    }
    const preview = await prepareAdoption(options);
    if (!options.apply) {
        return { applied: false, reason: "Read-only adoption preview; no ownership was registered.", preview };
    }
    const canonical = await resolveCanonicalWorkspaceContext(options.rootDirectory);
    return withWorkspaceLock(canonical.primaryRoot, preview.taskId, "workspace adopt", () => withCommonTaskLock(options.rootDirectory, preview.taskId, "adopt", async () => {
        await resolveContainedWorkspaceBase(canonical.primaryRoot);
        const targetReal = await realpath(preview.path);
        if (normalizePathCase(targetReal) !== normalizePathCase(preview.path)) {
            throw new WorkspaceSafetyError("Adoption target resolves through a symlink; refresh and retry.");
        }
        const registration = findWorktreeEntry(canonical.worktrees, targetReal);
        if (!registration || registration.bare || registration.locked || registration.prunable || registration.detached || !registration.branch) {
            throw new WorkspaceSafetyError("Adoption target is no longer an attached, unlocked, non-prunable native worktree; refresh and retry.");
        }
        if (registration.branch.replace(/^refs\/heads\//, "") !== preview.branch || registration.head !== preview.head) {
            throw new WorkspaceSafetyError("Adoption target branch or HEAD changed after preview; refresh and recompute the authorization digest.");
        }
        const preGitDir = await worktreeGitDirectory(targetReal);
        if (!preGitDir)
            throw new WorkspaceSafetyError("Adoption target Git administration is unreadable.");
        const preAdmin = await realpath(preGitDir);
        const adminRel = relative(canonical.commonDir, preAdmin);
        if (!adminRel || adminRel.startsWith("..") || adminRel.includes("..")) {
            throw new WorkspaceSafetyError("Adoption target administration is outside the canonical common store.");
        }
        const preMarker = await readWorkspaceMarker(preAdmin);
        if (preMarker && (preMarker.id !== preview.workspaceId
            || preMarker.taskId !== preview.taskId
            || preMarker.worktreeId !== `worktree:${hashText(normalizePathCase(targetReal))}`)) {
            throw new WorkspaceSafetyError("Adoption target marker changed after preview; refresh and retry.");
        }
        const config = await readAgenticConfigFile(options.rootDirectory);
        const taskPath = await findTaskFile(options.rootDirectory, options.taskId, config.taskDirectory);
        const { task } = await loadTaskFile(taskPath);
        if ((task.state !== "doing" && task.state !== "review") || task.owner !== preview.owner) {
            throw new WorkspaceSafetyError(`Task ${options.taskId} changed during adoption (${task.state}/${task.owner}); refresh and recompute the authorization digest.`);
        }
        const currentBaseline = await readTaskBaseline(options.rootDirectory, options.taskId);
        if (!currentBaseline || (preview.baselineId !== undefined && currentBaseline.baselineId !== preview.baselineId)) {
            throw new WorkspaceSafetyError(`Task ${options.taskId} claim baseline changed during adoption; refresh and recompute the authorization digest.`);
        }
        const currentForTask = (await readAllWorkspaceRecords(canonical.primaryRoot)).records
            .filter((record) => record.taskId === options.taskId && record.id !== preview.workspaceId);
        if (currentForTask.length > 0) {
            throw new WorkspaceSafetyError(`Task ${options.taskId} already has managed workspace ${currentForTask[0].id}; clean it up before adopting another.`);
        }
        const gitDir = await worktreeGitDirectory(preview.path);
        if (!gitDir)
            throw new WorkspaceSafetyError("Cannot resolve the adoption target Git administration directory.");
        const adminDir = await realpath(gitDir);
        const marker = {
            protocol: WORKSPACE_PROTOCOL,
            id: preview.workspaceId,
            taskId: preview.taskId,
            worktreeId: `worktree:${hashText(normalizePathCase(preview.path))}`,
            marker: randomBytes(16).toString("hex"),
        };
        const markerPath = join(adminDir, WORKSPACE_MARKER_FILE);
        let markerWritten = false;
        let recordPublished = false;
        let reservationChanged = false;
        let previousReservation;
        try {
            const existing = await readTaskReservation(options.rootDirectory, preview.taskId);
            previousReservation = existing;
            const needsRebind = Boolean(existing && (existing.checkoutId !== preview.reservationCheckoutId
                || existing.branch !== preview.branch
                || existing.workspaceId !== preview.workspaceId));
            if (existing && needsRebind) {
                if (existing.owner !== preview.owner) {
                    throw new WorkspaceSafetyError(`Task ${preview.taskId} reservation owner changed from ${preview.owner} to ${existing.owner} during adoption; refresh and retry.`);
                }
                if ((existing.branch !== undefined && existing.branch !== preview.branch)
                    || (existing.workspaceId !== undefined && existing.workspaceId !== preview.workspaceId)) {
                    throw new WorkspaceSafetyError(`Task ${preview.taskId} reservation gained conflicting branch/workspace metadata during adoption; inspect and retry.`);
                }
                await forceReleaseTaskReservation(options.rootDirectory, preview.taskId, preview.owner, {
                    branch: existing.branch,
                    workspaceId: existing.workspaceId,
                });
                reservationChanged = true;
            }
            const acquired = await acquireTaskReservation(options.rootDirectory, preview.taskId, preview.owner, {
                targetCheckoutId: preview.reservationCheckoutId,
                branch: preview.branch,
                workspaceId: preview.workspaceId,
            });
            if (!existing && acquired)
                reservationChanged = true;
            if (!preview.markerPresent) {
                await writeFile(markerPath, `${JSON.stringify(marker, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
                markerWritten = true;
            }
            const existingMarker = await readWorkspaceMarker(adminDir);
            const markerValue = existingMarker?.marker ?? marker.marker;
            const record = {
                protocol: WORKSPACE_PROTOCOL,
                id: preview.workspaceId,
                taskId: preview.taskId,
                owner: preview.owner,
                branch: preview.branch,
                worktreePath: preview.path,
                worktreeId: `worktree:${hashText(normalizePathCase(preview.path))}`,
                repositoryId: preview.repositoryId,
                baselineHeadSha: preview.head,
                candidateRevision: preview.head,
                marker: markerValue,
                createdAt: new Date().toISOString(),
            };
            const recordPath = workspaceRecordPath(canonical.primaryRoot, preview.workspaceId);
            await resolveContainedAgenticPath(canonical.primaryRoot, relative(canonical.primaryRoot, recordPath).replace(/\\/g, "/"), "file");
            await mkdir(join(canonical.primaryRoot, ".agentic", "workspaces"), { recursive: true });
            await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
            recordPublished = true;
            return { applied: true, reason: "Registered exact in-base ownership from independently verified operator proof.", preview, record };
        }
        catch (error) {
            if (!recordPublished && markerWritten)
                await unlink(markerPath).catch(() => undefined);
            if (!recordPublished && reservationChanged) {
                await forceReleaseTaskReservation(options.rootDirectory, preview.taskId, preview.owner, {
                    branch: preview.branch,
                    workspaceId: preview.workspaceId,
                }).catch(() => undefined);
                if (previousReservation) {
                    try {
                        await acquireTaskReservation(options.rootDirectory, preview.taskId, previousReservation.owner, {
                            targetCheckoutId: previousReservation.checkoutId,
                            ...(previousReservation.branch ? { branch: previousReservation.branch } : {}),
                            ...(previousReservation.workspaceId ? { workspaceId: previousReservation.workspaceId } : {}),
                        });
                    }
                    catch (restoreError) {
                        throw new WorkspaceSafetyError(`Adoption registration failed and the prior reservation could not be restored; task ${preview.taskId} was previously reserved by ${previousReservation.owner} in ${previousReservation.checkoutId}. Confirm no writer is active, then run: apk task recover ${preview.taskId} --actor <operator> --reason "<reason>" --to-owner ${previousReservation.owner} --apply. Cause: ${error instanceof Error ? error.message : String(error)}; restore: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`);
                    }
                }
            }
            throw new WorkspaceSafetyError(recordPublished
                ? `Adoption record was published but a follow-up step failed; inspect the marker and record manually: ${error instanceof Error ? error.message : String(error)}`
                : `Adoption registration failed; ${reservationChanged ? "the prior reservation was restored" : "prior journals were left intact"}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }));
}
export function renderAdoptionResult(result, json = false) {
    if (json)
        return `${JSON.stringify({ protocol: ADOPTION_PROOF_PROTOCOL, applied: result.applied, reason: result.reason, preview: result.preview, ...(result.record ? { workspace: result.record } : {}) }, null, 2)}\n`;
    return [
        `Applied: ${result.applied}`,
        `Workspace: ${result.preview.workspaceId}`,
        `Task: ${result.preview.taskId}`,
        `Path: ${result.preview.path}`,
        `Reason: ${result.reason}`,
        "",
    ].join("\n");
}
export function adoptionFactDigest(preview) {
    return hashValue(adoptionFactText(preview));
}
