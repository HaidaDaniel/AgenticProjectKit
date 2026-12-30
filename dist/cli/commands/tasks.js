import { relative, resolve } from "node:path";
import { historicalCompletionFormats } from "../../core/tasks/completion-format.js";
import { readTaskEvidenceWithSources } from "../../core/tasks/evidence.js";
import { readAgenticConfigFile } from "../../core/config/index.js";
import { ACTIVE_TASK_STATES, listArchivedTaskFiles, listTaskFiles, renderTasksTable, TASK_STATES, } from "../../core/tasks/index.js";
const TASKS_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk tasks [--all] [--state <state>] [--owner <agent-id>] [--json]",
    "",
    "  apk tasks inspect <--all|--ids ids> [--include <deps,policy,context>] [--level 1|2|3] [--open] [--json]",
    "Select --all or comma-separated --ids. Inspection always emits JSON.",
    "",
    "  apk tasks compare --ref <local-ref> --expect <full-commit> --ref <local-ref> --expect <full-commit> [--json]",
    "Compare task identities across explicitly selected local refs pinned to full commits (read-only; no fetch).",
    "",
    "By default only active tasks (todo, doing, review, blocked) are shown.",
    "Use --all to include done, canceled, and archived tasks.",
    "Done tasks show their completion evidence format, not a historical Gate verdict.",
    "Use --json for a deterministic machine-readable projection.",
].join("\n");
function hasHelpFlag(argv) {
    return argv.includes("--help") || argv.includes("-h");
}
function hasAllFlag(argv) {
    return argv.includes("--all");
}
function hasJsonFlag(argv) {
    return argv.includes("--json");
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
function parseState(value) {
    if (value === undefined) {
        return undefined;
    }
    if (TASK_STATES.includes(value)) {
        return value;
    }
    throw new Error(`State must be one of: ${TASK_STATES.join(", ")}.`);
}
function rejectUnknownOptions(argv) {
    for (const arg of argv) {
        if (arg.startsWith("-") && arg !== "--state" && arg !== "--owner" && arg !== "--all" && arg !== "--json" && arg !== "--help" && arg !== "-h") {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
}
function withRelativePaths(rootDirectory, files) {
    return files.map((file) => ({
        ...file,
        path: relative(rootDirectory, file.path).replace(/\\/g, "/"),
    }));
}
export async function runTasksCommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASKS_HELP_TEXT);
        return 0;
    }
    if (argv[0] === "inspect")
        return runInspection(argv.slice(1));
    if (argv[0] === "compare")
        return runComparison(argv.slice(1));
    try {
        rejectUnknownOptions(argv);
        const showAll = hasAllFlag(argv);
        const state = parseState(readFlagValue(argv, "--state"));
        const owner = readFlagValue(argv, "--owner");
        const rootDirectory = resolve(process.cwd());
        const config = await readAgenticConfigFile(rootDirectory);
        let files;
        if (showAll) {
            const [active, archived] = await Promise.all([
                listTaskFiles(rootDirectory, config.taskDirectory),
                listArchivedTaskFiles(rootDirectory, config.taskDirectory),
            ]);
            files = withRelativePaths(rootDirectory, [...active, ...archived]);
        }
        else {
            files = withRelativePaths(rootDirectory, await listTaskFiles(rootDirectory, config.taskDirectory));
        }
        const filtered = files.filter((file) => {
            if (state !== undefined) {
                return file.task.state === state && (owner === undefined || file.task.owner === owner);
            }
            if (showAll) {
                return owner === undefined || file.task.owner === owner;
            }
            return (ACTIVE_TASK_STATES.includes(file.task.state) &&
                (owner === undefined || file.task.owner === owner));
        });
        const doneTaskIds = filtered.filter(({ task }) => task.state === "done").map(({ task }) => task.id);
        let completionFormats;
        if (doneTaskIds.length > 0) {
            try {
                const evidence = await readTaskEvidenceWithSources(rootDirectory);
                completionFormats = historicalCompletionFormats(doneTaskIds, evidence.records, evidence.complete);
            }
            catch {
                // Format diagnostics must not hide the task inventory or turn an
                // unreadable journal into a claim that history is legacy.
                completionFormats = historicalCompletionFormats(doneTaskIds, [], false);
            }
        }
        if (hasJsonFlag(argv)) {
            console.log(JSON.stringify(filtered.map((file) => ({
                id: file.task.id,
                state: file.task.state,
                owner: file.task.owner,
                lane: file.task.lane,
                risk: file.task.risk,
                parallel: file.task.parallel,
                title: file.task.title,
                path: file.path,
                ...(completionFormats?.has(file.task.id)
                    ? { completionFormat: completionFormats.get(file.task.id) } : {}),
            })), null, 2));
            return 0;
        }
        console.log(renderTasksTable(filtered, completionFormats));
        return 0;
    }
    catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
async function runInspection(args) {
    const { inspectTasks } = await import("../../core/tasks/inspect.js");
    const flags = new Set();
    const options = {};
    let valid = true;
    for (let i = 0; i < args.length; i++) {
        const flag = args[i];
        if (flags.has(flag)) {
            valid = false;
            break;
        }
        flags.add(flag);
        if (flag === "--all")
            options.all = true;
        else if (flag === "--open")
            options.open = true;
        else if (flag === "--json")
            continue;
        else if (flag === "--ids" || flag === "--include" || flag === "--level") {
            const value = args[++i];
            if (!value || value.startsWith("-")) {
                valid = false;
                break;
            }
            if (flag === "--ids")
                options.ids = value.split(",");
            else if (flag === "--include")
                options.include = value.split(",");
            else if (/^[123]$/.test(value))
                options.level = Number(value);
            else {
                valid = false;
                break;
            }
        }
        else {
            valid = false;
            break;
        }
    }
    const result = await inspectTasks(process.cwd(), valid ? options : {});
    console.log(JSON.stringify(result));
    return result.complete ? 0 : result.diagnostics[0]?.code === "invalid-options" ? 2 : 1;
}
async function runComparison(args) {
    const { compareTaskBranches, renderBranchComparison } = await import("../../core/tasks/branch-comparison.js");
    const refs = [];
    const expects = [];
    let json = false;
    try {
        for (let index = 0; index < args.length; index += 1) {
            const flag = args[index];
            if (flag === "--json") {
                json = true;
                continue;
            }
            if (flag === "--ref" || flag === "--branch") {
                const value = args[++index];
                if (!value || value.startsWith("-"))
                    throw new Error(`${flag} requires a value.`);
                if (value.includes("=")) {
                    const separator = value.lastIndexOf("=");
                    const ref = value.slice(0, separator);
                    const expect = value.slice(separator + 1);
                    if (!ref || !expect)
                        throw new Error(`${flag} requires <ref>=<full-commit> or a separate --expect value.`);
                    refs.push(ref);
                    expects.push(expect);
                }
                else {
                    refs.push(value);
                }
                continue;
            }
            if (flag === "--expect") {
                const value = args[++index];
                if (!value || value.startsWith("-"))
                    throw new Error("--expect requires a full commit.");
                expects.push(value);
                continue;
            }
            throw new Error(`Unknown option: ${flag ?? ""}`);
        }
        if (refs.length < 2 || refs.length !== expects.length) {
            throw new Error("Usage: apk tasks compare --ref <local-ref> --expect <full-commit> --ref <local-ref> --expect <full-commit> [--json]");
        }
        const result = compareTaskBranches(process.cwd(), refs.map((ref, index) => ({ ref, expect: expects[index] })));
        console.log(json ? JSON.stringify(result, null, 2) : renderBranchComparison(result));
        return result.complete ? 0 : 1;
    }
    catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
