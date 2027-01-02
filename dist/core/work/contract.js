import { MAX_TASK_CONTRACT_UNITS, parseTaskContractSnapshot, taskContractSnapshot } from "../tasks/index.js";
import { assertReviewFindingsVerdict, parseReviewFindings, parseWorkerExecution } from "../tasks/evidence.js";
export const WORKER_PROTOCOL = "apk-worker-v1";
export const WORKER_ROLES = ["implement", "review", "fix", "verify"];
export const WORKER_STATUSES = ["completed", "failed", "changes_requested"];
export const SAFE_RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
export function isSafeRunId(value) {
    return SAFE_RUN_ID_PATTERN.test(value);
}
export const SELF_REPORT_PROTOCOL = "apk-self-report-v1";
export const SELF_REPORT_LISTS = ["criteria", "checks", "evidence", "risks", "doubts", "scope"];
export const SELF_REPORT_LIMITS = { items: 16, text: 320, total: 16_000 };
export class WorkerContractError extends Error {
    constructor(message) {
        super(message);
        this.name = "WorkerContractError";
    }
}
export function validateWorkerRunId(value) {
    if (!isSafeRunId(value)) {
        throw new WorkerContractError("worker run id must be a compact identifier.");
    }
    return value;
}
const WORKER_TEXT_LIMIT = 320;
function text(value, label, maxLength = WORKER_TEXT_LIMIT) {
    if (typeof value !== "string" || value.trim().length === 0) {
        throw new WorkerContractError(`${label} must be a non-empty string.`);
    }
    if (value.includes("\n") || value.includes("\r")) {
        throw new WorkerContractError(`${label} must be single-line.`);
    }
    if (value.length > maxLength) {
        throw new WorkerContractError(`${label} must be at most ${maxLength} characters.`);
    }
    return value;
}
function optionalText(value, label, maxLength = 320) {
    return value === undefined ? undefined : text(value, label, maxLength);
}
function boundedList(value, label, maxItems = 64, maxItemLength = 320) {
    if (!Array.isArray(value)) {
        throw new WorkerContractError(`${label} must be an array.`);
    }
    if (value.length > maxItems) {
        throw new WorkerContractError(`${label} must contain at most ${maxItems} items.`);
    }
    return value.map((item, index) => text(item, `${label}[${index}]`, maxItemLength));
}
/**
 * Authority-bearing constraints (file rules, acceptance criteria, verification
 * commands and instructions) are carried exactly as the task contract states
 * them: multiline text is allowed and nothing is shortened. Their only bound is
 * the lifecycle's task contract bound: every APK task contract must fit the
 * 100,000-character material-contract snapshot that verification and baselines
 * enforce, and these items are part of that snapshot. The combined UTF-16
 * length is measured, the unit of that bound, so decoding replacement
 * characters cannot inflate it. Presentation fields keep WORKER_TEXT_LIMIT.
 */
export { MAX_TASK_CONTRACT_UNITS as WORKER_AUTHORITY_CHARACTERS };
const LEGACY_AUTHORITY_ITEMS = 1024;
function authorityList(value, label, limit) {
    if (!Array.isArray(value)) {
        throw new WorkerContractError(`${label} must be an array.`);
    }
    if (value.length > limit) {
        throw new WorkerContractError(`${label} must contain at most ${limit} items.`);
    }
    return value.map((item, index) => {
        if (typeof item !== "string" || item.trim().length === 0) {
            throw new WorkerContractError(`${label}[${index}] must be a non-empty string.`);
        }
        return item;
    });
}
function assertAuthoritySize(constraints) {
    const characters = Object.values(constraints).flat().reduce((total, item) => total + item.length, 0);
    if (characters > MAX_TASK_CONTRACT_UNITS) {
        throw new WorkerContractError(`worker package.constraints must total at most ${MAX_TASK_CONTRACT_UNITS} characters (the task contract snapshot bound); found ${characters}.`);
    }
}
function authorityConstraints(constraints, material) {
    // Each nonempty item costs at least one UTF-16 unit. For new sessions
    // the canonical snapshot below also bounds list framing and metadata.
    const limit = material ? MAX_TASK_CONTRACT_UNITS : LEGACY_AUTHORITY_ITEMS;
    const parsed = {
        allowedFiles: authorityList(constraints.allowedFiles, "worker package.constraints.allowedFiles", limit),
        forbiddenFiles: authorityList(constraints.forbiddenFiles, "worker package.constraints.forbiddenFiles", limit),
        acceptanceCriteria: authorityList(constraints.acceptanceCriteria, "worker package.constraints.acceptanceCriteria", limit),
        verification: authorityList(constraints.verification, "worker package.constraints.verification", limit),
    };
    assertAuthoritySize(parsed);
    return parsed;
}
function taskConstraints(task) {
    return {
        allowedFiles: task.allowedFiles,
        forbiddenFiles: task.forbiddenFiles,
        acceptanceCriteria: task.acceptanceCriteria,
        verification: task.verification
            ? task.verification.map((check) => check.command ?? check.instruction ?? check.apkOperation ?? check.id)
            : task.verificationCommands,
    };
}
function packageContextFiles(value, label) {
    // A task may select all its material paths plus generated project context.
    const files = boundedList(value, label, MAX_TASK_CONTRACT_UNITS, MAX_TASK_CONTRACT_UNITS);
    if (files.reduce((total, file) => total + file.length, 0) > 2 * MAX_TASK_CONTRACT_UNITS) {
        throw new WorkerContractError(`${label} exceeds the path budget.`);
    }
    return files;
}
function optionalBoundedList(value, label, maxItems = 64, maxItemLength = 320) {
    return value === undefined ? undefined : boundedList(value, label, maxItems, maxItemLength);
}
function objectValue(value, label) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new WorkerContractError(`${label} must be an object.`);
    }
    return value;
}
function workerRole(value, label) {
    if (WORKER_ROLES.includes(value)) {
        return value;
    }
    throw new WorkerContractError(`${label} must be one of: ${WORKER_ROLES.join(", ")}.`);
}
function workerStatus(value, label) {
    if (WORKER_STATUSES.includes(value)) {
        return value;
    }
    throw new WorkerContractError(`${label} must be one of: ${WORKER_STATUSES.join(", ")}.`);
}
function requiredNumber(value, label, max = 1_000_000) {
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > max) {
        throw new WorkerContractError(`${label} must be a positive integer at most ${max}.`);
    }
    return value;
}
function optionalNumber(value, label, max = 1_000_000) {
    return value === undefined ? undefined : requiredNumber(value, label, max);
}
function parsePackage(value) {
    const raw = objectValue(value, "worker package");
    if (raw.protocol !== WORKER_PROTOCOL) {
        throw new WorkerContractError(`worker package.protocol must be ${WORKER_PROTOCOL}.`);
    }
    const task = objectValue(raw.task, "worker package.task");
    const context = objectValue(raw.context, "worker package.context");
    const constraints = objectValue(raw.constraints, "worker package.constraints");
    const expectations = objectValue(raw.outputExpectations, "worker package.outputExpectations");
    const provenance = objectValue(raw.provenance, "worker package.provenance");
    const diagnostics = optionalBoundedList(context.diagnostics, "worker package.context.diagnostics", 16);
    const snapshot = raw.contractSnapshot;
    if (snapshot !== undefined && typeof snapshot !== "string") {
        throw new WorkerContractError("worker package.contractSnapshot must be a canonical material snapshot.");
    }
    const packageValue = {
        protocol: WORKER_PROTOCOL,
        ...(snapshot === undefined ? {} : { contractSnapshot: snapshot }),
        task: {
            id: text(task.id, "worker package.task.id", 120),
            title: text(task.title, "worker package.task.title"),
            goal: text(task.goal, "worker package.task.goal"),
        },
        role: workerRole(raw.role, "worker package.role"),
        context: {
            level: context.level === 1 || context.level === 2 || context.level === 3
                ? context.level
                : (() => { throw new WorkerContractError("worker package.context.level must be 1, 2, or 3."); })(),
            files: snapshot === undefined ? boundedList(context.files, "worker package.context.files")
                : packageContextFiles(context.files, "worker package.context.files"),
            ...(optionalNumber(context.budget, "worker package.context.budget") === undefined ? {} : { budget: context.budget }),
            ...(optionalNumber(context.estimatedUnits, "worker package.context.estimatedUnits") === undefined ? {} : { estimatedUnits: context.estimatedUnits }),
            ...(diagnostics === undefined ? {} : { diagnostics }),
        },
        constraints: authorityConstraints(constraints, snapshot !== undefined),
        outputExpectations: {
            requiredFields: boundedList(expectations.requiredFields, "worker package.outputExpectations.requiredFields", 16, 120),
            evidence: boundedList(expectations.evidence, "worker package.outputExpectations.evidence", 16),
            reviewFindings: expectations.reviewFindings === true,
            reason: expectations.reason === true,
        },
        ...(raw.review === undefined ? {} : { review: parseReviewBinding(raw.review) }),
        ...(raw.handoff === undefined ? {} : { handoff: parseHandoff(raw.handoff) }),
        provenance: {
            runId: validateWorkerRunId(text(provenance.runId, "worker package.provenance.runId", 120)),
            ...(optionalText(provenance.resourceId, "worker package.provenance.resourceId", 160) ? { resourceId: provenance.resourceId } : {}),
            ...(snapshot !== undefined && optionalText(provenance.resourceFamily, "worker package.provenance.resourceFamily", 160)
                ? { resourceFamily: provenance.resourceFamily } : {}),
            ...(provenance.resourceCostClass === "local-free"
                || provenance.resourceCostClass === "cheap"
                || provenance.resourceCostClass === "standard"
                || provenance.resourceCostClass === "scarce-frontier"
                ? { resourceCostClass: provenance.resourceCostClass }
                : {}),
            ...(provenance.repository === "git" || provenance.repository === "none" ? { repository: provenance.repository } : {}),
            ...(optionalText(provenance.headSha, "worker package.provenance.headSha", 160) ? { headSha: provenance.headSha } : {}),
            ...(optionalText(provenance.baselineId, "worker package.provenance.baselineId", 240) ? { baselineId: provenance.baselineId } : {}),
            ...(optionalText(provenance.candidateId, "worker package.provenance.candidateId", 240) ? { candidateId: provenance.candidateId } : {}),
            ...(optionalText(provenance.worktreeId, "worker package.provenance.worktreeId", 240) ? { worktreeId: provenance.worktreeId } : {}),
        },
    };
    if (snapshot !== undefined) {
        const material = parseTaskContractSnapshot(snapshot);
        if (material.id !== packageValue.task.id || workerSummary(material.title, "title") !== packageValue.task.title
            || workerSummary(material.goal, "goal") !== packageValue.task.goal
            || JSON.stringify(taskConstraints(material)) !== JSON.stringify(packageValue.constraints)) {
            throw new WorkerContractError("Worker package projection conflicts with its material contract.");
        }
    }
    return packageValue;
}
function parseEvidence(value, index) {
    const raw = objectValue(value, `worker result.evidence[${index}]`);
    return {
        id: text(raw.id, `worker result.evidence[${index}].id`, 120),
        type: text(raw.type, `worker result.evidence[${index}].type`, 120),
        result: text(raw.result, `worker result.evidence[${index}].result`, 80),
        ...(optionalText(raw.reference, `worker result.evidence[${index}].reference`) ? { reference: raw.reference } : {}),
    };
}
function parseEvidenceList(value) {
    if (!Array.isArray(value)) {
        throw new WorkerContractError("worker result.evidence must be an array.");
    }
    if (value.length > 64) {
        throw new WorkerContractError("worker result.evidence must contain at most 64 items.");
    }
    return value.map(parseEvidence);
}
function parseHandoff(value) {
    const raw = objectValue(value, "worker package.handoff");
    return {
        fromRunId: validateWorkerRunId(text(raw.fromRunId, "worker package.handoff.fromRunId", 120)),
        fromRole: workerRole(raw.fromRole, "worker package.handoff.fromRole"),
        status: workerStatus(raw.status, "worker package.handoff.status"),
        findings: boundedList(raw.findings, "worker package.handoff.findings", 32),
        ...(optionalText(raw.reason, "worker package.handoff.reason") ? { reason: raw.reason } : {}),
    };
}
function parseReviewBinding(value) {
    const raw = objectValue(value, "worker package.review");
    return {
        reviewRunId: validateWorkerRunId(text(raw.reviewRunId, "worker package.review.reviewRunId", 120)),
        taskId: text(raw.taskId, "worker package.review.taskId", 120),
        reviewer: text(raw.reviewer, "worker package.review.reviewer", 120),
        baselineId: text(raw.baselineId, "worker package.review.baselineId", 240),
        repository: raw.repository === "git" || raw.repository === "none"
            ? raw.repository
            : (() => { throw new WorkerContractError("worker package.review.repository must be git or none."); })(),
        ...(optionalText(raw.headSha, "worker package.review.headSha", 160) ? { headSha: raw.headSha } : {}),
        candidateId: text(raw.candidateId, "worker package.review.candidateId", 240),
        worktreeId: text(raw.worktreeId, "worker package.review.worktreeId", 240),
        changedFiles: packageContextFiles(raw.changedFiles, "worker package.review.changedFiles"),
    };
}
/** v1 has no severity field. Never infer reviewer intent from free text. */
export function assertAdvisoryNotes(notes) {
    if (notes.some((note) => !/^advisory: +\S/u.test(note.trim()) || /[\r\n\u0085\u2028\u2029]/u.test(note))) {
        throw new WorkerContractError("A passing review requires each finding and reason to start with 'advisory: ' on one line. For defects submit changes_requested with a reason.");
    }
}
function parseSelfReport(value, role) {
    const label = "worker result.selfReport";
    if (role !== "implement" && role !== "fix") {
        throw new WorkerContractError(`${label} is only accepted for implement and fix; it cannot express a review verdict.`);
    }
    const raw = objectValue(value, label);
    if (raw.protocol !== SELF_REPORT_PROTOCOL) {
        throw new WorkerContractError(`${label}.protocol must be ${SELF_REPORT_PROTOCOL}.`);
    }
    const unknown = Object.keys(raw).filter((key) => key !== "protocol" && !SELF_REPORT_LISTS.includes(key));
    if (unknown.length > 0) {
        throw new WorkerContractError(`${label} supports only: ${SELF_REPORT_LISTS.join(", ")}.`);
    }
    const report = { protocol: SELF_REPORT_PROTOCOL };
    let total = 0;
    for (const key of SELF_REPORT_LISTS) {
        if (raw[key] === undefined)
            continue;
        const items = boundedList(raw[key], `${label}.${key}`, SELF_REPORT_LIMITS.items, SELF_REPORT_LIMITS.text);
        // The report is printed to a terminal, so control and line separators stay out.
        if (items.some((item) => /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(item))) {
            throw new WorkerContractError(`${label}.${key} must not contain control characters.`);
        }
        total += items.reduce((sum, item) => sum + item.length, 0);
        if (items.length > 0)
            report[key] = items;
    }
    if (total === 0) {
        throw new WorkerContractError(`${label} must contain at least one entry; omit it when there is nothing to report.`);
    }
    if (total > SELF_REPORT_LIMITS.total) {
        throw new WorkerContractError(`${label} must total at most ${SELF_REPORT_LIMITS.total} characters.`);
    }
    return report;
}
function parseResult(value) {
    const raw = objectValue(value, "worker result");
    if (raw.protocol !== WORKER_PROTOCOL) {
        throw new WorkerContractError(`worker result.protocol must be ${WORKER_PROTOCOL}.`);
    }
    const status = workerStatus(raw.status, "worker result.status");
    const result = {
        protocol: WORKER_PROTOCOL,
        taskId: text(raw.taskId, "worker result.taskId", 120),
        role: workerRole(raw.role, "worker result.role"),
        runId: validateWorkerRunId(text(raw.runId, "worker result.runId", 120)),
        status,
        ...(optionalBoundedList(raw.commitIds, "worker result.commitIds", 64, 160) ? { commitIds: raw.commitIds } : {}),
        ...(optionalText(raw.diffId, "worker result.diffId", 160) ? { diffId: raw.diffId } : {}),
        ...(raw.evidence === undefined ? {} : { evidence: parseEvidenceList(raw.evidence) }),
        ...(optionalBoundedList(raw.reviewFindings, "worker result.reviewFindings", 32) ? { reviewFindings: raw.reviewFindings } : {}),
        ...(optionalText(raw.reason, "worker result.reason") ? { reason: raw.reason } : {}),
    };
    if (raw.typedFindings !== undefined) {
        if (result.role !== "review" || result.reviewFindings?.length) {
            throw new WorkerContractError("worker result.typedFindings is only accepted for review and replaces reviewFindings.");
        }
        try {
            result.typedFindings = parseReviewFindings(raw.typedFindings, "worker result.typedFindings");
            assertReviewFindingsVerdict(result.typedFindings, status === "completed" ? "pass" : status, "worker result.typedFindings");
        }
        catch (error) {
            throw new WorkerContractError(error instanceof Error ? error.message : String(error));
        }
    }
    if (raw.execution !== undefined) {
        try {
            result.execution = parseWorkerExecution(raw.execution, status, "worker result.execution");
        }
        catch (error) {
            throw new WorkerContractError(error instanceof Error ? error.message : String(error));
        }
        if (result.execution.failure && (result.typedFindings || result.reviewFindings?.length
            || result.evidence?.some((item) => item.type === "review"))) {
            throw new WorkerContractError("worker result.execution.failure means no verdict was reached and cannot carry findings. Submit findings as changes_requested.");
        }
    }
    if (result.role === "review" && status === "completed") {
        const fields = new Set([
            "protocol", "taskId", "role", "runId", "status", "commitIds", "diffId", "evidence", "reviewFindings", "typedFindings", "execution", "reason", "provenance",
        ]);
        if (Object.keys(raw).some((field) => !fields.has(field))
            || result.evidence?.some((item) => item.type === "review" && item.result !== "pass")) {
            throw new WorkerContractError("Use v1 reviewFindings and status. Conflicting or unsupported review verdict.");
        }
        assertAdvisoryNotes([...(result.reviewFindings ?? []), ...(result.reason ? [result.reason] : [])]);
    }
    if (raw.selfReport !== undefined)
        result.selfReport = parseSelfReport(raw.selfReport, result.role);
    if (status !== "completed" && !result.reason) {
        throw new WorkerContractError(`worker result.reason is required when status is ${status}.`);
    }
    if (raw.provenance !== undefined) {
        const provenance = objectValue(raw.provenance, "worker result.provenance");
        result.provenance = {
            ...(optionalText(provenance.resourceId, "worker result.provenance.resourceId", 160) ? { resourceId: provenance.resourceId } : {}),
            ...(provenance.resourceCostClass === "local-free"
                || provenance.resourceCostClass === "cheap"
                || provenance.resourceCostClass === "standard"
                || provenance.resourceCostClass === "scarce-frontier"
                ? { resourceCostClass: provenance.resourceCostClass }
                : {}),
            ...(provenance.repository === "git" || provenance.repository === "none" ? { repository: provenance.repository } : {}),
            ...(optionalText(provenance.headSha, "worker result.provenance.headSha", 160) ? { headSha: provenance.headSha } : {}),
            ...(optionalText(provenance.baselineId, "worker result.provenance.baselineId", 240) ? { baselineId: provenance.baselineId } : {}),
            ...(optionalText(provenance.candidateId, "worker result.provenance.candidateId", 240) ? { candidateId: provenance.candidateId } : {}),
            ...(optionalText(provenance.worktreeId, "worker result.provenance.worktreeId", 240) ? { worktreeId: provenance.worktreeId } : {}),
        };
    }
    return result;
}
export function parseWorkerRole(value) {
    return workerRole(value, "worker role");
}
export function parseWorkerStatus(value) {
    return workerStatus(value, "worker status");
}
/** The package carries a bounded summary; the task file and prompt remain
 * authoritative and retain the complete goal. External parser limits stay strict. */
function workerSummary(goal, field) {
    const singleLine = goal.replace(/\r\n?|\n/g, " ");
    if (singleLine.length <= WORKER_TEXT_LIMIT)
        return singleLine;
    const suffix = `… [full ${field}: task contract]`;
    let prefix = "";
    for (const character of singleLine) {
        if (prefix.length + character.length > WORKER_TEXT_LIMIT - suffix.length)
            break;
        prefix += character;
    }
    return `${prefix.trimEnd()}${suffix}`;
}
/** Check the bounded worker-v1 inputs before issuance without creating
 * a run id or inferring authority from a prospective review. */
export function validateWorkerInputs(task, context, reviewPaths, handoff) {
    const material = parseTaskContractSnapshot(taskContractSnapshot(task));
    text(material.id, "worker package.task.id", 120);
    text(workerSummary(material.title, "title"), "worker package.task.title");
    text(workerSummary(material.goal, "goal"), "worker package.task.goal");
    authorityConstraints(taskConstraints(material), true);
    packageContextFiles(context.files, "worker package.context.files");
    if (reviewPaths)
        packageContextFiles(reviewPaths, "worker package.review.changedFiles");
    if (handoff)
        parseHandoff(handoff);
}
export function createWorkerPackage(task, context, options) {
    return parsePackage({
        protocol: WORKER_PROTOCOL,
        contractSnapshot: taskContractSnapshot(task),
        task: {
            id: task.id,
            title: workerSummary(task.title, "title"),
            goal: workerSummary(task.goal, "goal"),
        },
        role: options.role,
        context: {
            level: context.level,
            files: context.files,
            ...(context.budget === undefined ? {} : { budget: context.budget }),
            ...(context.estimatedUnits === undefined ? {} : { estimatedUnits: context.estimatedUnits }),
            ...(context.diagnostics && context.diagnostics.length > 0
                ? { diagnostics: context.diagnostics.map((diagnostic) => diagnostic.message) }
                : {}),
        },
        constraints: taskConstraints(task),
        outputExpectations: {
            requiredFields: ["taskId", "role", "runId", "status"],
            evidence: ["evidence references", "subject/provenance identity when available"],
            reviewFindings: options.role === "review",
            reason: true,
        },
        ...(options.review === undefined ? {} : { review: options.review }),
        ...(options.handoff === undefined ? {} : { handoff: options.handoff }),
        provenance: {
            runId: options.runId,
            ...(options.resourceId !== undefined ? { resourceId: options.resourceId } : {}),
            ...(options.resourceFamily !== undefined ? { resourceFamily: options.resourceFamily } : {}),
            ...(options.resourceCostClass ? { resourceCostClass: options.resourceCostClass } : {}),
            ...(options.repository ? { repository: options.repository } : {}),
            ...(options.headSha ? { headSha: options.headSha } : {}),
            ...(options.baselineId ? { baselineId: options.baselineId } : {}),
            ...(options.candidateId ? { candidateId: options.candidateId } : {}),
            ...(options.worktreeId ? { worktreeId: options.worktreeId } : {}),
        },
    });
}
export function parseWorkerPackage(value) {
    let parsed = value;
    if (typeof value === "string") {
        try {
            parsed = JSON.parse(value);
        }
        catch (error) {
            throw new WorkerContractError(`worker package must be valid JSON: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    return parsePackage(parsed);
}
export function serializeWorkerPackage(value) {
    return JSON.stringify(parsePackage(value));
}
export function parseWorkerResult(value) {
    let parsed = value;
    if (typeof value === "string") {
        try {
            parsed = JSON.parse(value);
        }
        catch (error) {
            throw new WorkerContractError(`worker result must be valid JSON: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    return parseResult(parsed);
}
export function serializeWorkerResult(value) {
    return JSON.stringify(parseResult(value));
}
