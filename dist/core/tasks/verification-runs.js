import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { resolveContainedAgenticPath } from "../config/paths.js";
import { PROCESS_START, defaultProcessLiveness, defaultProcessStartIdentity, sameProcessStart, withLocalMutationLock, } from "./lock.js";
import { TASK_EVIDENCE_REPOSITORIES } from "./evidence.js";
export const VERIFICATION_RUNS_PATH = ".agentic/verification-runs.jsonl";
export const VERIFICATION_RUNS_LOCK_PATH = ".agentic/verification-runs.append.lock";
export const VERIFICATION_RUN_EVENTS = ["started", "terminal"];
export const VERIFICATION_RUN_OUTCOMES = ["pass", "fail", "interrupted"];
export class TaskVerificationRunFormatError extends Error {
    issues;
    constructor(issues) {
        super(`Invalid verification run record:\n- ${issues.join("\n- ")}`);
        this.name = "TaskVerificationRunFormatError";
        this.issues = issues;
    }
}
function isRecord(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function textValue(value, label, issues, maxLength = 160) {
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
function optionalText(value, label, issues, maxLength = 240) {
    if (value === undefined) {
        return undefined;
    }
    return textValue(value, label, issues, maxLength);
}
function oneOf(value, allowed, label, issues) {
    if (allowed.includes(value)) {
        return value;
    }
    issues.push(`${label} must be one of: ${allowed.join(", ")}.`);
    return allowed[0];
}
function timestampValue(value, label, issues) {
    const text = textValue(value, label, issues, 40);
    if (typeof value === "string" && Number.isNaN(Date.parse(value))) {
        issues.push(`${label} must be a valid ISO timestamp.`);
    }
    return text;
}
function positiveIntegerValue(value, label, issues) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
        issues.push(`${label} must be a positive integer.`);
        return 0;
    }
    return value;
}
function normalizeAgent(value, label, issues) {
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
function normalizeCheckout(value, label, issues) {
    if (value === undefined) {
        return undefined;
    }
    if (!isRecord(value)) {
        issues.push(`${label} must be an object when provided.`);
        return undefined;
    }
    const checkout = {};
    if (value.repository !== undefined) {
        checkout.repository = oneOf(value.repository, TASK_EVIDENCE_REPOSITORIES, `${label}.repository`, issues);
    }
    const headSha = optionalText(value.headSha, `${label}.headSha`, issues, 64);
    if (headSha !== undefined)
        checkout.headSha = headSha;
    const baselineId = optionalText(value.baselineId, `${label}.baselineId`, issues, 120);
    if (baselineId !== undefined)
        checkout.baselineId = baselineId;
    const candidateId = optionalText(value.candidateId, `${label}.candidateId`, issues, 120);
    if (candidateId !== undefined)
        checkout.candidateId = candidateId;
    const worktreeId = optionalText(value.worktreeId, `${label}.worktreeId`, issues, 120);
    if (worktreeId !== undefined)
        checkout.worktreeId = worktreeId;
    return checkout;
}
function normalizeProcess(value, label, issues) {
    if (!isRecord(value)) {
        issues.push(`${label} must be an object.`);
        return { pid: 0, processStart: "" };
    }
    return {
        pid: positiveIntegerValue(value.pid, `${label}.pid`, issues),
        processStart: timestampValue(value.processStart, `${label}.processStart`, issues),
    };
}
function throwIfInvalid(record, issues) {
    if (issues.length > 0) {
        throw new TaskVerificationRunFormatError(issues);
    }
}
export function normalizeVerificationRunRecord(value, lineNumber) {
    const prefix = lineNumber === undefined ? "Verification run record" : `Verification run journal line ${lineNumber}`;
    const issues = [];
    if (!isRecord(value)) {
        throw new TaskVerificationRunFormatError([`${prefix} must be a JSON object.`]);
    }
    if (value.schema !== 1) {
        issues.push(`${prefix}.schema must be 1.`);
    }
    const event = oneOf(value.event, VERIFICATION_RUN_EVENTS, `${prefix}.event`, issues);
    const record = {
        schema: 1,
        event,
        time: timestampValue(value.time, `${prefix}.time`, issues),
        taskId: textValue(value.taskId, `${prefix}.taskId`, issues),
        runId: textValue(value.runId, `${prefix}.runId`, issues, 120),
        owner: textValue(value.owner, `${prefix}.owner`, issues),
        ...(value.agent !== undefined ? { agent: normalizeAgent(value.agent, `${prefix}.agent`, issues) } : {}),
        process: normalizeProcess(value.process, `${prefix}.process`, issues),
    };
    const checkout = normalizeCheckout(value.checkout, `${prefix}.checkout`, issues);
    if (checkout !== undefined)
        record.checkout = checkout;
    if (value.outcome !== undefined)
        record.outcome = oneOf(value.outcome, VERIFICATION_RUN_OUTCOMES, `${prefix}.outcome`, issues);
    if (value.endTime !== undefined)
        record.endTime = timestampValue(value.endTime, `${prefix}.endTime`, issues);
    const reason = optionalText(value.reason, `${prefix}.reason`, issues, 400);
    if (reason !== undefined)
        record.reason = reason;
    const settledByRunId = optionalText(value.settledByRunId, `${prefix}.settledByRunId`, issues, 120);
    if (settledByRunId !== undefined)
        record.settledByRunId = settledByRunId;
    if (event === "started") {
        if (record.outcome !== undefined)
            issues.push(`${prefix}.outcome is only valid for terminal records.`);
        if (record.endTime !== undefined)
            issues.push(`${prefix}.endTime is only valid for terminal records.`);
        if (record.settledByRunId !== undefined)
            issues.push(`${prefix}.settledByRunId is only valid for terminal records.`);
    }
    else {
        if (record.outcome === undefined)
            issues.push(`${prefix}.outcome is required for terminal records.`);
        if (record.endTime === undefined)
            issues.push(`${prefix}.endTime is required for terminal records.`);
        if (record.outcome === "interrupted" && record.settledByRunId === undefined) {
            issues.push(`${prefix}.settledByRunId is required for interrupted records.`);
        }
    }
    throwIfInvalid(record, issues);
    return record;
}
async function appendVerificationRunRecordUnlocked(rootDirectory, record) {
    const path = join(rootDirectory, VERIFICATION_RUNS_PATH);
    await mkdir(dirname(path), { recursive: true });
    await appendFile(path, `${JSON.stringify(record)}\n`, "utf8");
}
export async function appendVerificationRunRecord(rootDirectory, input) {
    const record = normalizeVerificationRunRecord({
        schema: 1,
        ...input,
        time: input.time ?? new Date().toISOString(),
    });
    await resolveContainedAgenticPath(rootDirectory, VERIFICATION_RUNS_LOCK_PATH, "file");
    const lockPath = join(rootDirectory, VERIFICATION_RUNS_LOCK_PATH);
    await withLocalMutationLock({
        path: lockPath,
        kind: "verification-runs-append",
        command: "task verify journal append",
        timeoutMs: 10_000,
    }, async () => {
        await appendVerificationRunRecordUnlocked(rootDirectory, record);
    });
    return record;
}
export async function readVerificationRunRecords(rootDirectory, taskId) {
    await resolveContainedAgenticPath(rootDirectory, VERIFICATION_RUNS_PATH, "file");
    const path = join(rootDirectory, VERIFICATION_RUNS_PATH);
    let content;
    try {
        content = await readFile(path, "utf8");
    }
    catch (error) {
        if (error.code === "ENOENT")
            return [];
        throw error;
    }
    const lines = content.split("\n");
    if (lines.length > 0 && lines[lines.length - 1] === "")
        lines.pop();
    const records = [];
    for (const [index, line] of lines.entries()) {
        if (line.trim() === "") {
            throw new TaskVerificationRunFormatError([`Verification run journal line ${index + 1} must be valid JSON.`]);
        }
        let value;
        try {
            value = JSON.parse(line);
        }
        catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            throw new TaskVerificationRunFormatError([`Verification run journal line ${index + 1} must be valid JSON (${detail}).`]);
        }
        records.push(normalizeVerificationRunRecord(value, index + 1));
    }
    return taskId === undefined ? records : records.filter((record) => record.taskId === taskId);
}
export async function settleInterruptedVerificationRuns(rootDirectory, taskId, recoveryRunId, runtime = {}) {
    const now = runtime.now ?? (() => new Date());
    const livenessOf = runtime.processLiveness ?? defaultProcessLiveness;
    const identityOf = runtime.processStartIdentity ?? defaultProcessStartIdentity;
    await resolveContainedAgenticPath(rootDirectory, VERIFICATION_RUNS_LOCK_PATH, "file");
    const lockPath = join(rootDirectory, VERIFICATION_RUNS_LOCK_PATH);
    return withLocalMutationLock({
        path: lockPath,
        kind: "verification-runs-append",
        command: "task verify journal settle",
        timeoutMs: 10_000,
    }, async () => {
        const records = await readVerificationRunRecords(rootDirectory, taskId);
        const settledByRunId = new Set(records.filter((record) => record.event === "terminal").map((record) => record.runId));
        const startedRecords = records.filter((record) => record.event === "started");
        const seenStarted = new Set();
        for (const record of startedRecords) {
            if (seenStarted.has(record.runId)) {
                throw new TaskVerificationRunFormatError([
                    `Verification run journal contains duplicate started records for run ${record.runId}; journal integrity cannot be proven.`,
                ]);
            }
            seenStarted.add(record.runId);
        }
        const candidates = startedRecords.filter((record) => !settledByRunId.has(record.runId));
        const settled = [];
        const unsettled = [];
        const diagnostics = [];
        for (const record of candidates) {
            let liveness = livenessOf(record.process.pid);
            let reason;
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
                }
                else if (sameProcessStart(record.process.processStart, observed)) {
                    unsettled.push({ runId: record.runId, reason: "recorded process is still running with a matching start identity" });
                    diagnostics.push(`Verification run ${record.runId} (PID ${record.process.pid}) is still in progress; left unsettled.`);
                    continue;
                }
                else {
                    reason = `recorded process PID ${record.process.pid} (start ${record.process.processStart}) no longer matches the running process (start ${observed}); PID reuse proves the recorded verification process ended`;
                }
            }
            if (liveness === "dead" && reason === undefined) {
                reason = `verification process PID ${record.process.pid} (start ${record.process.processStart}) is no longer running`;
            }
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
    });
}
