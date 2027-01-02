import { continuation } from "./review-continuation.js";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { appendRunLog, durationSinceLastClaim, listAgents, normalizeReasonText, REASON_STORAGE_LIMIT, readAuthoritativeRunLog, requireAgent, } from "../agents/index.js";
import { directBranchAdmission, recheckBranchPlan } from "../workspaces/branch-plan.js";
import { acquireTaskReservationDetailed, currentTaskCheckoutId, forceReleaseTaskReservation, legacyTaskCheckoutId, readTaskReservation, releaseTaskReservation, reservationCheckoutBinding, resolveReservationContext, TaskReservationError } from "../workspaces/reservations.js";
import { withLifecycleAdmission } from "../repository/lifecycle-publication.js";
import { withCommonTaskLock } from "./common-lock.js";
import { appendTaskEvidence, readTaskEvidence } from "./evidence.js";
import { captureTaskCompletionCandidate, evaluateTaskCompletionGate, TaskCompletionGateError, } from "./gate.js";
import { listTaskHumanDecisions } from "./review.js";
import { readTaskReconciliation } from "./reconciliation.js";
import { allTaskFiles, assessTaskContractPin, parseTaskContractSnapshot, readTaskBaseline, readTaskBaselineHistory, pausedCompletionIssue, findTaskFile, ensureTaskBaseline, conditionalDependencyBlockers, evaluateTaskDependencyAdmission, loadTaskFile, localTaskInputWarnings, normalizeRepoPath, proveTaskCompletionOwner, readMergedTaskBaselineHistory, recordTaskHandoff, startTaskVerificationEpoch, taskContractHash, taskContractSnapshot, withTaskMutationLock, writeTaskFile, } from "./index.js";
import { resolveContainedRepositoryPath } from "../config/paths.js";
import { requireLifecycleCheckoutRoot } from "../repository/lifecycle-sources.js";
async function withTaskLock(rootDirectory, taskDirectory, command, taskId, run) {
    return withTaskMutationLock(rootDirectory, taskDirectory, command, taskId, run);
}
function requireOwner(task, owner) {
    if (task.owner !== owner) {
        throw new Error(`Task ${task.id} is owned by ${task.owner}, not ${owner}.`);
    }
}
/**
 * The shared Git-scope reservation is the cross-worktree ownership authority.
 * A transition from an owner that no longer holds the reservation is refused,
 * so a stale owner in a sibling checkout cannot release, review, block, cancel,
 * or complete a task after an operator recovery transferred it.
 */
async function requireReservationOwner(rootDirectory, taskId, owner) {
    let reservation;
    try {
        reservation = await readTaskReservation(rootDirectory, taskId);
    }
    catch (error) {
        if (error instanceof TaskReservationError) {
            throw new Error(`Task ${taskId} reservation cannot be verified: ${error.message}`);
        }
        throw error;
    }
    if (reservation) {
        const checkoutId = await currentTaskCheckoutId(rootDirectory);
        const legacyCheckoutId = await legacyTaskCheckoutId(rootDirectory);
        if (reservation.owner !== owner || (reservation.checkoutId !== checkoutId && reservation.checkoutId !== legacyCheckoutId)) {
            throw new Error(`Task ${taskId} is reserved in the shared Git scope by ${reservation.owner} in ${reservation.checkoutId}; ${owner} in ${checkoutId} cannot transition it. Use apk task recover after operator inspection.`);
        }
        return;
    }
    // Legacy tasks may predate shared reservations. Only fail closed when a
    // recovery audit proves ownership was transferred or released: in that case
    // a missing reservation is not evidence that the stale owner still owns it.
    const context = await resolveReservationContext(rootDirectory);
    if (!context)
        return;
    let lastRecovery;
    try {
        const { readTaskRecoveries } = await import("./claim-recovery.js");
        lastRecovery = (await readTaskRecoveries(rootDirectory)).records
            .filter((record) => record.taskId === taskId)
            .at(-1);
    }
    catch {
        return;
    }
    if (!lastRecovery)
        return;
    if (lastRecovery.toOwner === owner) {
        throw new Error(`Task ${taskId} was recovered to ${owner} by ${lastRecovery.id} but no shared reservation exists; inspect the claim before transitioning.`);
    }
    throw new Error(`Task ${taskId} ownership was recovered to ${lastRecovery.toOwner ?? "none (released)"} by ${lastRecovery.id}; ${owner} can no longer transition it.`);
}
function requireState(task, allowed) {
    if (!allowed.includes(task.state)) {
        throw new Error(`Task ${task.id} is ${task.state}; expected one of: ${allowed.join(", ")}.`);
    }
}
function appendReason(task, event, reason) {
    if (!reason) {
        return task;
    }
    return {
        ...task,
        notes: [...task.notes, `${event}: ${normalizeReasonText(reason, REASON_STORAGE_LIMIT)}`],
    };
}
async function requireNoOtherMutableTask(rootDirectory, taskDirectory, taskId) {
    const active = (await allTaskFiles(rootDirectory, taskDirectory))
        .filter(({ task }) => task.id !== taskId && (task.state === "doing" || task.state === "review"))
        .map(({ task }) => `${task.id} (${task.state})`);
    if (active.length > 0) {
        throw new Error(`Task ${taskId} cannot be claimed while another mutable task is active: ${active.join(", ")}. `
            + "Release the current task first, or use `apk workspaces prepare` for parallel work.");
    }
}
async function releaseTerminalReservation(rootDirectory, taskId, owner) {
    let releaseError;
    try {
        await releaseTaskReservation(rootDirectory, taskId, owner);
    }
    catch (error) {
        releaseError = error;
    }
    let remaining;
    try {
        remaining = await readTaskReservation(rootDirectory, taskId);
    }
    catch (error) {
        releaseError = error;
        remaining = undefined;
    }
    if (!releaseError && !remaining)
        return;
    if (!remaining) {
        throw new Error(`Reservation release failed (${releaseError instanceof Error ? releaseError.message : String(releaseError)}); the shared reservation is unreadable. Inspect it before retrying.`);
    }
    const binding = await reservationCheckoutBinding(rootDirectory, remaining).catch(() => undefined);
    if (!binding?.invoking) {
        throw new Error(`Reservation release failed: task ${taskId} is reserved in another checkout (${binding?.checkoutPath ?? "unknown"}). The checkout fence is preserved; run the transition from the owning checkout.`);
    }
    try {
        await forceReleaseTaskReservation(rootDirectory, taskId, owner);
    }
    catch (forceError) {
        throw new Error(`Reservation release failed (${releaseError ? (releaseError instanceof Error ? releaseError.message : String(releaseError)) : "the shared reservation remained after the checkout-fenced release"}); `
            + `owner-fenced force release also failed (${forceError instanceof Error ? forceError.message : String(forceError)}). `
            + "Inspect the shared reservation before retrying.");
    }
    let after;
    try {
        after = await readTaskReservation(rootDirectory, taskId);
    }
    catch {
        after = undefined;
    }
    if (after) {
        throw new Error(`Reservation release failed: task ${taskId} still has a shared reservation after an owner-fenced force release. Inspect it before retrying.`);
    }
}
async function transitionLocked(options, event, update, onClaimRecorded) {
    return withTaskLock(options.rootDirectory, options.taskDirectory, event, options.taskId, async () => {
        const agent = await requireAgent(options.rootDirectory, options.owner);
        const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
        const { task } = await loadTaskFile(taskPath);
        if (event === "claim") {
            const history = await readTaskBaselineHistory(options.rootDirectory, task.id);
            const issue = await pausedCompletionIssue(options.rootDirectory, history);
            if (issue)
                throw new Error(issue);
            await requireNoOtherMutableTask(options.rootDirectory, options.taskDirectory, task.id);
        }
        else if (task.owner !== "none") {
            await requireReservationOwner(options.rootDirectory, task.id, options.owner);
        }
        else {
            const reservation = await readTaskReservation(options.rootDirectory, task.id);
            if (reservation) {
                await requireReservationOwner(options.rootDirectory, task.id, options.owner);
            }
        }
        const nextTask = await update(task, agent);
        const taskRelativePath = relative(options.rootDirectory, taskPath).replace(/\\/g, "/");
        const durationSec = event === "done"
            ? await durationSinceLastClaim(options.rootDirectory, task.id, agent.id)
            : undefined;
        await writeTaskFile(taskPath, nextTask, options.rootDirectory);
        if (event === "release" || event === "block") {
            try {
                await recordTaskHandoff(options.rootDirectory, task.id, agent.id, taskRelativePath, event, taskContractHash(task));
            }
            catch (handoffError) {
                try {
                    await writeTaskFile(taskPath, task, options.rootDirectory);
                }
                catch (restoreError) {
                    throw new Error(`${event} handoff failed (${handoffError instanceof Error ? handoffError.message : String(handoffError)}) and restoring the prior task state also failed `
                        + `(${restoreError instanceof Error ? restoreError.message : String(restoreError)}); inspect the task and reservation.`);
                }
                throw handoffError;
            }
        }
        if (event === "claim") {
            let claim;
            try {
                claim = await ensureTaskBaseline(options.rootDirectory, task.id, agent.id, taskRelativePath, taskContractHash(task), taskContractSnapshot(task));
            }
            catch (error) {
                // A baseline must never outlive a claim that did not publish.
                try {
                    await writeTaskFile(taskPath, task, options.rootDirectory);
                }
                catch (restoreError) {
                    throw new Error(`Claim baseline failed (${error instanceof Error ? error.message : String(error)}) and restoring the todo task also failed `
                        + `(${restoreError instanceof Error ? restoreError.message : String(restoreError)}); inspect the task and reservation.`);
                }
                throw error;
            }
            onClaimRecorded?.(claim.baselineId);
        }
        let runLogError;
        try {
            await appendRunLog(options.rootDirectory, {
                event,
                agent,
                task: task.id,
                state: nextTask.state,
                outcome: "ok",
                reason: options.reason,
                durationSec,
            });
        }
        catch (error) {
            runLogError = error;
        }
        let releaseError;
        if (event === "release" || event === "block" || event === "cancel") {
            const releasingOwner = task.owner !== "none" ? task.owner : options.owner;
            try {
                await releaseTerminalReservation(options.rootDirectory, task.id, releasingOwner);
            }
            catch (error) {
                releaseError = error;
            }
        }
        if (runLogError && releaseError) {
            throw new Error(`Task ${task.id} state ${nextTask.state} was published, but the run log failed `
                + `(${runLogError instanceof Error ? runLogError.message : String(runLogError)}) and ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`);
        }
        if (releaseError)
            throw releaseError;
        if (runLogError)
            throw runLogError;
        return nextTask;
    });
}
async function transition(options, event, update) {
    return withLifecycleAdmission(options.rootDirectory, () => withCommonTaskLock(options.rootDirectory, options.taskId, event, () => transitionLocked(options, event, update), options.coordination));
}
/** A registry id must also be representable as a task owner and evidence agent. */
export function requireTaskActor(owner) {
    if (owner === "none" || !owner.trim() || owner.length > 120) {
        throw new Error("A task actor must have a registered id other than none, at most 120 characters.");
    }
}
async function requireDependencyAdmission(rootDirectory, taskDirectory, task) {
    if (task.dependsOn.length === 0)
        return;
    const admission = await evaluateTaskDependencyAdmission({ rootDirectory, taskDirectory, task });
    const blockers = conditionalDependencyBlockers(admission);
    if (blockers.length > 0) {
        throw new Error(`Task ${task.id} cannot be admitted: ${blockers.join("; ")}`);
    }
}
export async function claimTask(options) {
    // Acquire the reservation after checkout admission while holding the task
    // coordination and checkout mutation locks.
    requireTaskActor(options.owner);
    const before = await directBranchAdmission(options.rootDirectory, options.taskId);
    let reserved = false;
    const run = async () => {
        // Plain claim may be needed to start a corrective epoch. An auto-claim
        // promises an issuable contract and cannot cross an existing pin.
        if (options.expectedContract !== undefined) {
            const projected = parseTaskContractSnapshot(options.expectedContract);
            const baseline = await readTaskBaseline(options.rootDirectory, options.taskId);
            const pin = await assessTaskContractPin(options.rootDirectory, projected, baseline);
            if (pin.mismatch)
                throw new Error(pin.mismatch);
        }
        try {
            return await transitionLocked(options, "claim", async (task) => {
                requireState(task, ["todo"]);
                if (options.expectedContract !== undefined && options.expectedContract !== taskContractSnapshot(task)) {
                    throw new Error("Task contract changed during preflight. Retry with the current contract.");
                }
                recheckBranchPlan(before, await directBranchAdmission(options.rootDirectory, task.id), options);
                await requireDependencyAdmission(options.rootDirectory, options.taskDirectory, task);
                await options.beforeReservation?.();
                const acquired = await acquireTaskReservationDetailed(options.rootDirectory, task.id, options.owner);
                // An existing reservation belongs to its original claim and cannot
                // be rolled back by this invocation.
                reserved = acquired?.created === true;
                return {
                    ...task,
                    state: "doing",
                    owner: options.owner,
                };
            }, options.onClaimRecorded);
        }
        catch (error) {
            if (reserved) {
                // The task state may already have been published before a later failure.
                // Keep the reservation when the task is doing for this owner; releasing
                // it would let a sibling checkout claim the same logical task. When the
                // state cannot be read, fail closed by keeping the reservation.
                let keepReservation = true;
                try {
                    const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
                    const { task } = await loadTaskFile(taskPath);
                    keepReservation = task.state === "doing" && task.owner === options.owner;
                }
                catch {
                    keepReservation = true;
                }
                if (!keepReservation) {
                    try {
                        await releaseTerminalReservation(options.rootDirectory, options.taskId, options.owner);
                    }
                    catch (releaseError) {
                        throw new Error(`${error instanceof Error ? error.message : String(error)}; releasing the failed claim reservation also failed `
                            + `(${releaseError instanceof Error ? releaseError.message : String(releaseError)}). Inspect the shared reservation.`);
                    }
                }
            }
            if (error instanceof TaskReservationError)
                throw new Error(error.message);
            throw error;
        }
    };
    return withLifecycleAdmission(options.rootDirectory, () => options.coordinationHeld
        ? run()
        : withCommonTaskLock(options.rootDirectory, options.taskId, "claim", run, options.coordination));
}
export async function startTaskEpoch(options) {
    await requireLifecycleCheckoutRoot(options.rootDirectory);
    return withLifecycleAdmission(options.rootDirectory, () => withCommonTaskLock(options.rootDirectory, options.taskId, "epoch", () => withTaskLock(options.rootDirectory, options.taskDirectory, "epoch", options.taskId, async () => {
        const agent = await requireAgent(options.rootDirectory, options.owner);
        const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
        const { task } = await loadTaskFile(taskPath);
        requireOwner(task, options.owner);
        requireState(task, ["doing", "review"]);
        await requireReservationOwner(options.rootDirectory, task.id, options.owner);
        // The epoch journal itself is the audit record. A separate success append
        // would reintroduce an interrupted state after the baseline becomes visible.
        return startTaskVerificationEpoch({
            rootDirectory: options.rootDirectory,
            task,
            taskPath,
            owner: agent.id,
            reason: options.reason,
            ...(options.contractAmendment ? { contractAmendment: options.contractAmendment } : {}),
        });
    }), options.coordination));
}
export async function releaseTask(options) {
    const task = await transition(options, "release", (current) => {
        requireState(current, ["doing", "review", "blocked"]);
        if (current.owner !== "none") {
            requireOwner(current, options.owner);
        }
        return {
            ...current,
            state: "todo",
            owner: "none",
        };
    });
    return task;
}
export async function blockTask(options) {
    return transition(options, "block", (task) => {
        requireState(task, ["todo", "doing", "review"]);
        if (task.owner !== "none") {
            requireOwner(task, options.owner);
        }
        return appendReason({
            ...task,
            state: "blocked",
            owner: "none",
        }, "block", options.reason);
    });
}
export async function reviewTask(options) {
    return (options.coordinationHeld ? transitionLocked : transition)(options, "review", async (task) => {
        requireState(task, ["doing"]);
        requireOwner(task, options.owner);
        await requireDependencyAdmission(options.rootDirectory, options.taskDirectory, task);
        return {
            ...task,
            state: "review",
        };
    });
}
/**
 * 0364: Select the completion records a done transition may rely on.
 * Committed completion-deduplication classifications (see
 * classifyDuplicateTaskCompletions) exclude the duplicates a pre-fix crash
 * window left behind. An unreadable or malformed recovery journal propagates
 * its error so callers fail closed instead of guessing.
 */
async function selectCompletionRecords(rootDirectory, taskId) {
    const completions = (await readTaskEvidence(rootDirectory, taskId))
        .filter((record) => record.type === "completion" && record.subject.taskId === taskId);
    if (completions.length === 0) {
        return { surviving: [], excludedCount: 0 };
    }
    const { readTaskRecoveries } = await import("./claim-recovery.js");
    const classifications = (await readTaskRecoveries(rootDirectory)).records
        .filter((record) => (record.taskId === taskId
        && record.status === "committed"
        && record.completionDedup !== undefined));
    if (classifications.length === 0) {
        return { surviving: completions, excludedCount: 0 };
    }
    const keepRunIds = new Set(classifications.map((record) => record.completionDedup?.keepRunId ?? ""));
    if (keepRunIds.size > 1) {
        throw new Error(`Task ${taskId} has conflicting committed completion-deduplication classifications keeping run ids ${[...keepRunIds].sort().join(", ")}; completion fails closed. Inspect the recovery journal before retrying.`);
    }
    const latest = classifications.at(-1)?.completionDedup;
    if (!latest) {
        throw new Error(`Task ${taskId} has a committed completion-deduplication recovery record without a classification payload; completion fails closed. Inspect the recovery journal before retrying.`);
    }
    const completionRunIds = new Set(completions.map((record) => record.runId));
    if (!completionRunIds.has(latest.keepRunId)) {
        throw new Error(`The committed completion-deduplication record for task ${taskId} keeps run ${latest.keepRunId}, which is not a completion record in the evidence journal; completion fails closed.`);
    }
    const unknown = latest.duplicateRunIds.filter((runId) => !completionRunIds.has(runId));
    if (unknown.length > 0) {
        throw new Error(`The committed completion-deduplication record for task ${taskId} classifies run ids ${unknown.join(", ")} as duplicates, but they are not completion records in the evidence journal; completion fails closed.`);
    }
    const excluded = new Set(latest.duplicateRunIds);
    return {
        surviving: completions.filter((record) => !excluded.has(record.runId)),
        excludedCount: completions.filter((record) => excluded.has(record.runId)).length,
    };
}
/**
 * 0364 Window B: reservation authority for resuming a done transition.
 * A live reservation must be held by the resuming owner in this checkout,
 * exactly like requireReservationOwner. When the reservation is absent, a
 * committed terminal recovery that released it (toOwner none, done -> done)
 * is the only accepted alternative: that recovery is the operator-authorized
 * path that can leave a done task without its reservation. Legacy tasks with
 * no reservation context remain resumable, as in requireReservationOwner.
 */
async function requireResumableDoneReservation(rootDirectory, taskId, owner) {
    let reservation;
    try {
        reservation = await readTaskReservation(rootDirectory, taskId);
    }
    catch (error) {
        if (error instanceof TaskReservationError) {
            throw new Error(`Task ${taskId} reservation cannot be verified: ${error.message}`);
        }
        throw error;
    }
    if (reservation) {
        const checkoutId = await currentTaskCheckoutId(rootDirectory);
        const legacyCheckoutId = await legacyTaskCheckoutId(rootDirectory);
        if (reservation.owner !== owner || (reservation.checkoutId !== checkoutId && reservation.checkoutId !== legacyCheckoutId)) {
            throw new Error(`Task ${taskId} is reserved in the shared Git scope by ${reservation.owner} in ${reservation.checkoutId}; ${owner} in ${checkoutId} cannot resume its done transition. Use apk task recover after operator inspection.`);
        }
        return;
    }
    const context = await resolveReservationContext(rootDirectory);
    if (!context)
        return;
    const { readTaskRecoveries } = await import("./claim-recovery.js");
    const terminalRelease = [...(await readTaskRecoveries(rootDirectory)).records]
        .reverse()
        .find((record) => (record.taskId === taskId
        && record.status === "committed"
        && record.completionDedup === undefined
        && record.toOwner === null
        && record.previousState === "done"
        && record.nextState === "done"));
    if (terminalRelease)
        return;
    throw new Error(`Task ${taskId} is done but holds no shared reservation and no committed terminal recovery released one; the done transition cannot be resumed safely. Inspect the task claim before retrying.`);
}
/**
 * 0364 Window B: complete a done transition that crashed after the task-file
 * write but before the run-log done append. The persisted completion record
 * already proved the candidate; the resume appends the missing done event with
 * that record's run id and releases the reservation. Completion evidence is
 * never re-appended and the gate is not re-run: the done state is already
 * published and the historical done gate re-proves the record downstream.
 */
async function resumeDoneTask(options, agent, task) {
    const doneEvents = (await readAuthoritativeRunLog(options.rootDirectory))
        .filter((event) => event.event === "done" && event.task === task.id);
    if (doneEvents.length > 1) {
        throw new Error(`Task ${task.id} is done but its run log contains ${doneEvents.length} done events; the run log is inconsistent and the transition cannot be resumed safely.`);
    }
    if (doneEvents.length === 1) {
        // The transition completed; a second done run is a caller error and keeps
        // the historical rejection verbatim.
        throw new Error(`Task ${task.id} is done; expected one of: doing, review.`);
    }
    requireOwner(task, options.owner);
    await requireResumableDoneReservation(options.rootDirectory, task.id, options.owner);
    const selection = await selectCompletionRecords(options.rootDirectory, task.id);
    if (selection.surviving.length !== 1) {
        throw new Error(`Task ${task.id} is done without a unique unclassified completion record (${selection.surviving.length} found); the missing run-log done event cannot be resumed safely. `
            + (selection.excludedCount > 0
                ? `Classify the duplicates with a supported recovery command, for example: apk task recover ${task.id} --keep-run-id <run-id> --apply --actor <operator-id> --reason <text>, then re-run.`
                : "Inspect the evidence journal before retrying."));
    }
    const completion = selection.surviving[0];
    if (completion.agent !== task.owner) {
        throw new Error(`Task ${task.id} is done and owned by ${task.owner}, but its completion record was recorded by ${completion.agent}; the transition cannot be resumed safely.`);
    }
    const durationSec = await durationSinceLastClaim(options.rootDirectory, task.id, agent.id);
    await appendRunLog(options.rootDirectory, {
        event: "done",
        agent,
        task: task.id,
        runId: completion.runId,
        state: "done",
        outcome: "ok",
        reason: options.reason,
        durationSec,
    });
    // 0364 Window C: release is idempotent. A crash between the run-log append
    // and the release, or a recovery that already released, leaves nothing to
    // release here; releaseTaskReservation is a clean no-op in that case.
    await releaseTerminalReservation(options.rootDirectory, task.id, agent.id);
    return task;
}
export async function doneTask(options) {
    return withLifecycleAdmission(options.rootDirectory, () => withCommonTaskLock(options.rootDirectory, options.taskId, "done", () => withTaskLock(options.rootDirectory, options.taskDirectory, "done", options.taskId, async () => {
        const agent = await requireAgent(options.rootDirectory, options.owner);
        const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
        const { task } = await loadTaskFile(taskPath);
        if (task.state === "done") {
            // 0364 Window B: a crash between the task-file write and the run-log
            // done append leaves a done task without its done event. Resume the
            // sequence from the persisted completion record instead of rejecting
            // the re-run.
            return await resumeDoneTask(options, agent, task);
        }
        requireState(task, ["doing", "review"]);
        requireOwner(task, options.owner);
        await requireReservationOwner(options.rootDirectory, task.id, options.owner);
        // 0370 H9: Read the human-decision set before gate evaluation so the
        // completion record pins exactly the decisions the gate evaluated. The
        // revalidation before the append fails closed if the append-only set
        // changed in between.
        const decisionsBeforeGate = await listTaskHumanDecisions(options.rootDirectory, task.id);
        const gate = await evaluateTaskCompletionGate({
            rootDirectory: options.rootDirectory,
            taskDirectory: options.taskDirectory,
            taskId: task.id,
        });
        if (!gate.passed) {
            throw new TaskCompletionGateError(gate);
        }
        const candidateAfterEvaluation = await captureTaskCompletionCandidate({
            rootDirectory: options.rootDirectory,
            taskDirectory: options.taskDirectory,
            taskId: task.id,
        });
        if ((gate[continuation] && (candidateAfterEvaluation.subject.headSha !== gate.subject.headSha
            || candidateAfterEvaluation.subject.baselineId !== gate.subject.baselineId)) ||
            candidateAfterEvaluation.subject.candidateId !== gate.subject.candidateId ||
            candidateAfterEvaluation.subject.worktreeId !== gate.subject.worktreeId) {
            throw new TaskCompletionGateError({
                ...gate,
                passed: false,
                blockers: [
                    ...gate.blockers,
                    "Candidate changed between gate evaluation and completion persistence.",
                ],
            });
        }
        const localInputs = options.onCompletionWarning
            ? await localTaskInputWarnings(options.rootDirectory, task, candidateAfterEvaluation.baseline, candidateAfterEvaluation.changedFiles)
            : [];
        // 0364 Window A: a crash between the completion-evidence append and the
        // task-file write leaves a completion record behind. Reuse it instead of
        // appending a duplicate that would permanently block the historical gate.
        const selection = await selectCompletionRecords(options.rootDirectory, task.id);
        if (selection.surviving.length > 1) {
            throw new Error(`Task ${task.id} has ${selection.surviving.length} completion records after deduplication classification; completion cannot proceed. `
                + `Classify the duplicates with a supported recovery command, for example: apk task recover ${task.id} --keep-run-id <run-id> --apply --actor <operator-id> --reason <text>, then re-run.`);
        }
        const existing = selection.surviving[0];
        const reusable = existing !== undefined
            && existing.result === "pass"
            && existing.gateEligible === true
            && existing.completionTimeSnapshot !== undefined;
        if (existing !== undefined && !reusable) {
            throw new Error(`Task ${task.id} already has a completion record that is not a gate-eligible pass; completion cannot append a second record. Inspect the evidence journal before retrying.`);
        }
        const ownershipHistory = candidateAfterEvaluation.baseline
            ? await readMergedTaskBaselineHistory(options.rootDirectory, task.id)
            : undefined;
        if (ownershipHistory && !ownershipHistory.complete) {
            throw new Error(`Task ${task.id} completion ownership cannot be proven: lifecycle sources are incomplete.`);
        }
        const ownershipTime = existing?.time ?? new Date().toISOString();
        const ownershipTrailDigest = ownershipHistory
            ? await proveTaskCompletionOwner({
                rootDirectory: options.rootDirectory,
                taskId: task.id,
                taskFile: normalizeRepoPath(relative(options.rootDirectory, taskPath)),
                baselineId: gate.subject.baselineId,
                owner: agent.id,
                time: ownershipTime,
                chains: ownershipHistory.chains,
                ...(gate.subject.headSha ? { headSha: gate.subject.headSha } : {}),
                ...(existing?.completionTimeSnapshot?.ownershipTrailDigest
                    ? { pinnedDigest: existing.completionTimeSnapshot.ownershipTrailDigest } : {}),
            })
            : undefined;
        let completionRunId;
        if (reusable && existing) {
            if (existing.agent !== agent.id) {
                throw new Error(`Task ${task.id} has a persisted completion record recorded by ${existing.agent}, not ${agent.id}; completion fails closed.`);
            }
            // 0370 H11: candidateId excludes baselineId, so a record reused after a
            // release + re-claim or a no-op epoch with unchanged content must still
            // bind the baseline the gate evaluated. A superseded baseline fails
            // closed like any other candidate change.
            if (existing.subject.candidateId !== gate.subject.candidateId
                || existing.subject.worktreeId !== gate.subject.worktreeId
                || existing.subject.baselineId !== gate.subject.baselineId) {
                throw new TaskCompletionGateError({
                    ...gate,
                    passed: false,
                    blockers: [
                        ...gate.blockers,
                        "Candidate changed between the persisted completion record and this re-run; completion fails closed.",
                    ],
                });
            }
            completionRunId = existing.runId;
        }
        else {
            completionRunId = `completion-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            // 0370 H9: The journal is append-only and the gate already evaluated a
            // read taken after this pre-read, so an unchanged set proves the gate
            // evaluated exactly the pinned decisions. Any change in between fails
            // closed instead of pinning a set the gate never saw.
            const decisionsAtRevalidation = await listTaskHumanDecisions(options.rootDirectory, task.id);
            const pinnedDecisionIds = decisionsBeforeGate.map((record) => record.id);
            const revalidatedDecisionIds = decisionsAtRevalidation.map((record) => record.id);
            if (pinnedDecisionIds.length !== revalidatedDecisionIds.length
                || pinnedDecisionIds.some((id, index) => id !== revalidatedDecisionIds[index])) {
                throw new TaskCompletionGateError({
                    ...gate,
                    passed: false,
                    blockers: [
                        ...gate.blockers,
                        "Human-decision set changed between gate evaluation and completion persistence; completion fails closed.",
                    ],
                });
            }
            // 0363: Snapshot the policy inputs a historical re-proof must not
            // re-evaluate against live state. The write is all-or-nothing: if any
            // input cannot be read, completion fails without a snapshot-less record.
            const agentsAtDone = await listAgents(options.rootDirectory);
            const reconciliationAtDone = await readTaskReconciliation(options.rootDirectory, task.id);
            await appendTaskEvidence(options.rootDirectory, {
                taskId: task.id,
                runId: completionRunId,
                agent: agent.id,
                type: "completion",
                time: ownershipTime,
                result: "pass",
                gateEligible: true,
                subject: gate.subject,
                evidenceSet: gate.evidenceIds,
                ...(gate[continuation] ? { continuationDigest: gate[continuation].digest } : {}),
                evidenceRequiredAtDone: gate.evidenceRequiredAtDone,
                completionTimeSnapshot: {
                    agentIds: agentsAtDone.map((registered) => registered.id).sort(),
                    dependencyIds: [...task.dependsOn],
                    decisionIds: pinnedDecisionIds,
                    reconciliationId: reconciliationAtDone.record?.id ?? null,
                    ...(ownershipTrailDigest ? { ownershipTrailDigest } : {}),
                    reviewUsage: {
                        passesUsed: gate.resourceUsageAtEval.passesUsed,
                        frontierPasses: gate.resourceUsageAtEval.frontierPasses,
                        frontierRuns: gate.resourceUsageAtEval.frontierRuns,
                    },
                },
                summary: "Completion gate passed for the evaluated candidate.",
            }, {
                // The selection above is a pre-check outside the append lock; this
                // guard is the fail-closed net if a concurrent append slips a
                // completion record in between.
                conflictsWith: (record) => record.type === "completion" && record.subject.taskId === task.id,
                conflictMessage: `Task ${task.id} already has a completion record; completion refuses to append a duplicate. Inspect the evidence journal; a record left by a crashed transition can be resumed or classified with supported recovery.`,
            });
        }
        const durationSec = await durationSinceLastClaim(options.rootDirectory, task.id, agent.id);
        const nextTask = {
            ...task,
            state: "done",
        };
        await writeTaskFile(taskPath, nextTask, options.rootDirectory);
        let runLogError;
        try {
            await appendRunLog(options.rootDirectory, {
                event: "done",
                agent,
                task: task.id,
                runId: completionRunId,
                state: nextTask.state,
                outcome: "ok",
                reason: options.reason,
                durationSec,
            });
        }
        catch (error) {
            runLogError = error;
        }
        // 0370 H12: a run-log append failure must not release the terminal
        // reservation. Keeping the reservation held lets a done re-run resume the
        // missing done event from the persisted completion record, the same
        // recovery the 0364 Window B crash leaves behind.
        if (runLogError === undefined) {
            let releaseError;
            try {
                await releaseTerminalReservation(options.rootDirectory, task.id, agent.id);
            }
            catch (error) {
                releaseError = error;
            }
            if (releaseError)
                throw releaseError;
        }
        if (runLogError) {
            throw new Error(`Task ${task.id} state done was published, but the run log failed `
                + `(${runLogError instanceof Error ? runLogError.message : String(runLogError)}); `
                + `the terminal reservation is kept held so re-running the done transition appends the missing run-log event.`);
        }
        for (const warning of localInputs)
            options.onCompletionWarning?.(warning);
        return nextTask;
    }), options.coordination));
}
export async function cancelTask(options) {
    return transition(options, "cancel", (task) => {
        requireState(task, ["todo", "doing", "review", "blocked"]);
        if (task.owner !== "none") {
            requireOwner(task, options.owner);
        }
        return appendReason({
            ...task,
            state: "canceled",
            owner: "none",
        }, "cancel", options.reason);
    });
}
export async function createStaleTaskLock(rootDirectory, taskDirectory) {
    await resolveContainedRepositoryPath(rootDirectory, taskDirectory, "directory");
    const lockPath = join(rootDirectory, taskDirectory, ".apk.lock");
    await mkdir(dirname(lockPath), { recursive: true });
    await writeFile(lockPath, "stale\n", {
        encoding: "utf8",
        flag: "wx",
    });
    return lockPath;
}
