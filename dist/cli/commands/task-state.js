import { resolve } from "node:path";
import { readAgenticConfigFile } from "../../core/config/index.js";
import { blockTask, cancelTask, claimTask, doneTask, releaseTask, reviewTask, } from "../../core/tasks/workflow.js";
import { TASK_REVIEW_OUTCOMES, prepareTaskReview, recordTaskReview, renderTaskReviewResult, } from "../../core/tasks/index.js";
function hasHelpFlag(argv) {
    return argv.includes("--help") || argv.includes("-h");
}
function readFlagValue(argv, flag) {
    const index = argv.indexOf(flag);
    return index === -1 ? undefined : argv[index + 1];
}
function readFlagValues(argv, flag) {
    const values = [];
    for (let index = 0; index < argv.length; index += 1) {
        if (argv[index] === flag && argv[index + 1] !== undefined) {
            values.push(argv[index + 1]);
            index += 1;
        }
    }
    return values;
}
function readTaskId(argv, valueFlags = ["--owner", "--reason"]) {
    const positional = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (valueFlags.includes(arg)) {
            index += 1;
            continue;
        }
        if (!arg.startsWith("-")) {
            positional.push(arg);
        }
    }
    return positional.length === 1 ? positional[0] : undefined;
}
function rejectUnknownOptions(argv, allowedFlags = []) {
    const allowed = new Set(["--owner", "--reason", ...allowedFlags]);
    for (const arg of argv) {
        if (arg.startsWith("-") && !allowed.has(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
}
const REVIEW_MIGRATION_TEXT = [
    "",
    "Review v1 migration (after v0.6.6):",
    "  Historical review and completion evidence remains readable.",
    "  Prepare with --prompt, then pass its exact review run ID to --review-run when recording a result.",
    "  On --result pass every optional --finding must be one line starting with `advisory: `.",
    "  Report defects with --result changes_requested and a finding; never relabel a blocker as advisory.",
].join("\n");
function helpText(command, includeMigration = false) {
    const reason = command === "block" || command === "cancel" ? " [--reason <text>]" : "";
    if (command === "review") {
        const lines = [
            "Usage: apk review <task-id> --owner <agent-id>",
            "Usage: apk review <task-id> --reviewer <reviewer-id> --prompt",
            "Usage: apk review <task-id> --reviewer <reviewer-id> --review-run <review-run-id> --result <pass|changes_requested|fail> [--finding <text> | --findings-json <json>] [--implementation-run <run-id>]",
        ];
        if (includeMigration)
            lines.push(REVIEW_MIGRATION_TEXT);
        return lines.join("\n");
    }
    return `Usage: apk ${command} <task-id> --owner <agent-id>${reason}`;
}
function renderTransition(task) {
    return [
        `Task: ${task.id}`,
        `State: ${task.state}`,
        `Owner: ${task.owner}`,
    ].join("\n");
}
export async function runTaskStateCommand(command, argv) {
    if (hasHelpFlag(argv)) {
        console.log(helpText(command, true));
        return 0;
    }
    try {
        if (command === "review" && (argv.includes("--reviewer") ||
            argv.includes("--result") ||
            argv.includes("--prompt"))) {
            const allowedReviewFlags = ["--reviewer", "--result", "--review-run", "--finding", "--findings-json", "--implementation-run", "--prompt"];
            rejectUnknownOptions(argv, allowedReviewFlags);
            for (const [index, flag] of argv.entries()) {
                if (!flag.startsWith("-"))
                    continue;
                if (!allowedReviewFlags.includes(flag))
                    throw new Error(`Unknown review option: ${flag}`);
                if (flag !== "--finding" && argv.indexOf(flag) !== index)
                    throw new Error(`Duplicate review option: ${flag}`);
                if (flag !== "--prompt" && (!argv[index + 1]?.trim() || argv[index + 1].startsWith("-"))) {
                    throw new Error(`${flag} requires a value.`);
                }
            }
            const taskId = readTaskId(argv, ["--reviewer", "--result", "--review-run", "--finding", "--findings-json", "--implementation-run"]);
            const reviewer = readFlagValue(argv, "--reviewer");
            if (!taskId || !reviewer) {
                throw new Error(helpText(command));
            }
            const rootDirectory = resolve(process.cwd());
            const config = await readAgenticConfigFile(rootDirectory);
            if (hasHelpFlag(argv)) {
                console.log(helpText(command, true));
                return 0;
            }
            if (argv.includes("--prompt")) {
                if (readFlagValue(argv, "--result") !== undefined || readFlagValues(argv, "--finding").length > 0 || argv.includes("--findings-json")) {
                    throw new Error("--prompt cannot be combined with --result, --finding or --findings-json.");
                }
                const prepared = await prepareTaskReview({
                    rootDirectory,
                    taskDirectory: config.taskDirectory,
                    taskId,
                    reviewer,
                });
                console.log(prepared.prompt);
                return 0;
            }
            const outcome = readFlagValue(argv, "--result");
            const reviewRunId = readFlagValue(argv, "--review-run");
            if (!reviewRunId) {
                throw new Error("--review-run is required when recording a review result; run --prompt first.");
            }
            if (!outcome || !TASK_REVIEW_OUTCOMES.includes(outcome)) {
                throw new Error(`--result must be one of: ${TASK_REVIEW_OUTCOMES.join(", ")}.`);
            }
            if (argv.includes("--prompt")) {
                throw new Error("--prompt cannot be combined with a review result.");
            }
            const findingsJson = readFlagValue(argv, "--findings-json");
            let typedFindings;
            try {
                typedFindings = findingsJson === undefined ? undefined : JSON.parse(findingsJson);
            }
            catch {
                throw new Error("--findings-json must be valid JSON.");
            }
            const result = await recordTaskReview({
                rootDirectory,
                taskDirectory: config.taskDirectory,
                taskId,
                reviewer,
                reviewRunId,
                outcome: outcome,
                findings: readFlagValues(argv, "--finding"),
                typedFindings,
                implementationRunId: readFlagValue(argv, "--implementation-run"),
            });
            console.log(renderTaskReviewResult(result));
            return result.outcome === "pass" ? 0 : 1;
        }
        rejectUnknownOptions(argv);
        const taskId = readTaskId(argv);
        const owner = readFlagValue(argv, "--owner");
        if (!taskId || !owner) {
            throw new Error(helpText(command));
        }
        const rootDirectory = resolve(process.cwd());
        const config = await readAgenticConfigFile(rootDirectory);
        const options = {
            rootDirectory,
            taskDirectory: config.taskDirectory,
            taskId,
            owner,
            reason: readFlagValue(argv, "--reason"),
        };
        const task = command === "claim"
            ? await claimTask({ ...options, onBranchWarning: (message) => console.error(message) })
            : command === "release"
                ? await releaseTask(options)
                : command === "block"
                    ? await blockTask(options)
                    : command === "review"
                        ? await reviewTask(options)
                        : command === "done"
                            ? await doneTask({ ...options, onCompletionWarning: (message) => console.error(message) })
                            : await cancelTask(options);
        console.log(renderTransition(task));
        return 0;
    }
    catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
