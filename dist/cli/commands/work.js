import { resolve } from "node:path";
import { parseWorkerRole, parseWorkerResult, parseWorkerStatus, recordWorkerResult, renderWorkResult, renderWorkerRunResult, startWork, previewWork, renderWorkPreview, WORKER_PROTOCOL, WORKER_ROLES, } from "../../core/work/index.js";
import { readAgenticConfigFile } from "../../core/config/index.js";
const WORK_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    `  apk work <task-id> --owner <agent-id> --target <agent> [--resource <worker-id>] [--role ${WORKER_ROLES.join("|")}] [--level 1|2|3|auto] [--budget <units>] [--expect-input <digest>] [--write-session] [--json]`,
    `  apk work preview <task-id> --owner <agent-id> --target <agent> [--resource <worker-id>] [--role ${WORKER_ROLES.join("|")}] [--level 1|2|3|auto] [--budget <units>] [--json]`,
    "  apk work result <task-id> --owner <agent-id> --run-id <run-id> --role <role> --status <status> [--finding <text> | --findings-json <json>] [--reason <text>] [--json]",
    "  apk work result <task-id> --owner <agent-id> --result-json <json> [--json]",
    "",
    "Claim or continue a task, render its prompt, or record a result from an external worker.",
    "Does not launch external AI agents.",
].join("\n");
const WORK_MIGRATION_TEXT = [
    "",
    "Worker v1 migration (after v0.6.6):",
    "  Existing apk-worker-v1 packages, results, and historical evidence remain readable.",
    "  For a completed review pass, each optional --finding and --reason must be one line starting with `advisory: `.",
    "  Report defects with --status changes_requested and --reason; never relabel a blocker as advisory.",
    "  Submit either --result-json or individual result fields; duplicate or conflicting options are rejected without a verdict.",
].join("\n");
function renderWorkHelp() {
    return `${WORK_HELP_TEXT}\n${WORK_MIGRATION_TEXT}`;
}
const WORK_VALUE_FLAGS = new Set(["--owner", "--target", "--resource", "--role", "--level", "--budget", "--expect-input"]);
const RESULT_VALUE_FLAGS = new Set([
    "--owner", "--run-id", "--role", "--status", "--result-json", "--diff-id", "--evidence-json",
    "--commit-id", "--finding", "--findings-json", "--reason",
]);
function hasHelpFlag(argv) {
    return argv.includes("--help") || argv.includes("-h");
}
function readFlagValue(argv, flag) {
    const index = argv.indexOf(flag);
    if (index === -1) {
        return undefined;
    }
    if (index === argv.length - 1 || argv[index + 1].startsWith("-")) {
        throw new Error(`${flag} requires a value.`);
    }
    return argv[index + 1];
}
function readFlagValues(argv, flag) {
    const values = [];
    for (let index = 0; index < argv.length; index += 1) {
        if (argv[index] !== flag)
            continue;
        if (index === argv.length - 1 || argv[index + 1].startsWith("-")) {
            throw new Error(`${flag} requires a value.`);
        }
        values.push(argv[index + 1]);
        index += 1;
    }
    return values;
}
function positionalArgs(argv, valueFlags) {
    return argv.filter((arg, index) => (!arg.startsWith("-") && !valueFlags.has(argv[index - 1] ?? "")));
}
function parseJsonFlag(value, label) {
    if (value === undefined)
        return undefined;
    try {
        return JSON.parse(value);
    }
    catch (error) {
        throw new Error(`${label} must be valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
}
function parseLevel(value) {
    if (value === undefined || value === "auto") {
        return "auto";
    }
    if (value === "1" || value === "2" || value === "3") {
        return Number(value);
    }
    throw new Error("--level must be 1, 2, 3, or auto.");
}
export async function runWorkCommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(renderWorkHelp());
        return 0;
    }
    try {
        if (argv[0] === "result") {
            return await runWorkResultCommand(argv.slice(1));
        }
        const preview = argv[0] === "preview";
        if (preview)
            argv = argv.slice(1);
        const knownFlags = new Set([...WORK_VALUE_FLAGS, "--write-session", "--json"]);
        if (preview) {
            knownFlags.delete("--write-session");
            knownFlags.delete("--expect-input");
        }
        for (const arg of argv) {
            if (arg.startsWith("-") && !knownFlags.has(arg)) {
                throw new Error(`Unknown option: ${arg}`);
            }
        }
        for (const flag of knownFlags) {
            if (argv.indexOf(flag) !== argv.lastIndexOf(flag))
                throw new Error(`Duplicate work option: ${flag}`);
        }
        const positional = positionalArgs(argv, WORK_VALUE_FLAGS);
        if (positional.length !== 1) {
            throw new Error(WORK_HELP_TEXT);
        }
        const owner = readFlagValue(argv, "--owner");
        const target = readFlagValue(argv, "--target");
        const resourceId = readFlagValue(argv, "--resource");
        if (!owner) {
            throw new Error("--owner is required.");
        }
        if (!target) {
            throw new Error("--target is required.");
        }
        const roleValue = readFlagValue(argv, "--role");
        const rawBudget = readFlagValue(argv, "--budget");
        if (rawBudget !== undefined && (!/^[1-9][0-9]*$/.test(rawBudget) || Number(rawBudget) > 1_000_000)) {
            throw new Error("--budget must be an integer between 1 and 1000000.");
        }
        const options = {
            ...(rawBudget === undefined ? {} : { budget: Number(rawBudget) }),
            rootDirectory: resolve(process.cwd()),
            taskId: positional[0],
            owner,
            target,
            ...(resourceId === undefined ? {} : { resourceId }),
            ...(roleValue === undefined ? {} : { role: parseWorkerRole(roleValue) }),
            level: parseLevel(readFlagValue(argv, "--level")),
        };
        if (preview) {
            const view = await previewWork(options);
            console.log(argv.includes("--json") ? JSON.stringify(view, null, 2) : renderWorkPreview(view));
            return view.diagnostics.length ? 1 : 0;
        }
        const result = await startWork({
            ...options, expectInput: readFlagValue(argv, "--expect-input"),
            onBranchWarning: (message) => console.error(message),
            writeSession: argv.includes("--write-session"),
        });
        if (argv.includes("--json")) {
            console.log(JSON.stringify({
                task: result.task.id,
                runId: result.runId,
                workerPackage: result.workerPackage,
                ...(result.preview ? { preview: result.preview } : {}),
                session: {
                    package: result.packagePath,
                    metadata: result.metadataPath,
                    activation: result.activationPath,
                    ...(result.sessionPath ? { prompt: result.sessionPath } : {}),
                },
                nextRole: result.nextRole ?? (result.workerPackage.role === "review" ? "pending review result" : null),
                next: result.next,
                warnings: result.warnings,
            }, null, 2));
        }
        else {
            console.log(renderWorkResult(result));
        }
        return 0;
    }
    catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
async function runWorkResultCommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(renderWorkHelp());
        return 0;
    }
    for (const arg of argv) {
        if (arg.startsWith("-") && arg !== "--json" && !RESULT_VALUE_FLAGS.has(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
    for (const flag of RESULT_VALUE_FLAGS) {
        if (flag !== "--finding" && flag !== "--commit-id" && argv.indexOf(flag) !== argv.lastIndexOf(flag)) {
            throw new Error(`Duplicate result option: ${flag}`);
        }
        if (argv.includes("--result-json") && flag !== "--owner" && flag !== "--result-json" && argv.includes(flag)) {
            throw new Error(`--result-json cannot be combined with ${flag}.`);
        }
    }
    const positional = positionalArgs(argv, RESULT_VALUE_FLAGS);
    if (positional.length !== 1) {
        throw new Error(WORK_HELP_TEXT);
    }
    const owner = readFlagValue(argv, "--owner");
    if (!owner) {
        throw new Error("--owner is required.");
    }
    const resultJson = readFlagValue(argv, "--result-json");
    let result;
    if (resultJson !== undefined) {
        result = parseWorkerResult(resultJson);
    }
    else {
        const runId = readFlagValue(argv, "--run-id");
        const role = readFlagValue(argv, "--role");
        const status = readFlagValue(argv, "--status");
        if (!runId || !role || !status) {
            throw new Error("--run-id, --role, and --status are required unless --result-json is provided.");
        }
        const evidence = parseJsonFlag(readFlagValue(argv, "--evidence-json"), "--evidence-json");
        const typedFindings = parseJsonFlag(readFlagValue(argv, "--findings-json"), "--findings-json");
        result = parseWorkerResult({
            protocol: WORKER_PROTOCOL,
            taskId: positional[0],
            role: parseWorkerRole(role),
            runId,
            status: parseWorkerStatus(status),
            ...(readFlagValues(argv, "--commit-id").length > 0 ? { commitIds: readFlagValues(argv, "--commit-id") } : {}),
            ...(readFlagValue(argv, "--diff-id") ? { diffId: readFlagValue(argv, "--diff-id") } : {}),
            ...(evidence === undefined ? {} : { evidence }),
            ...(readFlagValues(argv, "--finding").length > 0 ? { reviewFindings: readFlagValues(argv, "--finding") } : {}),
            ...(typedFindings === undefined ? {} : { typedFindings }),
            ...(readFlagValue(argv, "--reason") ? { reason: readFlagValue(argv, "--reason") } : {}),
        });
    }
    if (result.taskId !== positional[0]) {
        throw new Error(`Worker result taskId ${result.taskId} does not match task ${positional[0]}.`);
    }
    const coordination = await recordWorkerResult({
        rootDirectory: resolve(process.cwd()),
        taskDirectory: (await readAgenticConfigFile(resolve(process.cwd()))).taskDirectory,
        owner,
        result,
    });
    if (argv.includes("--json")) {
        console.log(JSON.stringify({
            result: coordination.result,
            evidence: coordination.evidence,
            nextRole: coordination.nextRole ?? null,
            nextAction: coordination.nextAction,
        }, null, 2));
    }
    else {
        console.log(renderWorkerRunResult(coordination));
    }
    return result.status === "completed" ? 0 : 1;
}
