import { draftContribution, inspectContribution } from "../../core/collaboration/contribution.js";
import { exportSnapshot, inspectSnapshot } from "../../core/collaboration/snapshot.js";
import { readAgenticConfigFile } from "../../core/config/index.js";
import { CollaborationError, requireValid } from "../../core/collaboration/git.js";
import { discoverKnowledge, validateKnowledge } from "../../core/collaboration/knowledge.js";
export const collaborationVariants = [
    { usage: "collaboration knowledge --ref <full-ref> --expect <commit> [--query <text>|--id <id>] [--json]",
        description: "search committed ideas and proposals offline or read one untrusted card by ID." },
    { usage: "collaboration knowledge --ref <full-ref> --expect <commit> --validate [--json]",
        description: "validate a shared knowledge collection read-only and report empty, valid, incompatible or incomplete states with bounded diagnostics." },
    { usage: "collaboration validate --ref <full-ref> --expect <commit> [--json]",
        description: "alias for collaboration knowledge --validate." },
    { usage: "collaboration snapshot --repository <owner/project> --baseline <commit> --tasks <id[:label[:area]],...> [--pending <ids>] [--json]",
        description: "print a manually selected public summary for review without writing or publishing." },
    { usage: "collaboration status --ref <full-ref> --expect <commit> --repository <owner/project> --baseline <commit> [--json]",
        description: "inspect an advisory snapshot and compare its declared baseline with local history." },
    { usage: "collaboration packet --repository <owner/project> --baseline <commit> --task <id> --files <csv> --checks <csv> [--exclude <csv>] [--json]",
        description: "draft a manual contribution packet for selected files and inert check names." },
    { usage: "collaboration inspect --repository <owner/project> --baseline <commit> --expect <packet-sha256> [--json]",
        description: "inspect one bounded contribution envelope on stdin without applying or verifying any edit." },
];
function options(args, required, optional = [], flags = ["json"]) {
    const values = Object.create(null);
    for (let i = 0; i < args.length; i++) {
        const key = args[i].slice(2);
        requireValid(args[i].startsWith("--") && [...required, ...optional, ...flags].includes(key) &&
            !(key in values), "Unknown or repeated option.");
        const value = flags.includes(key) ? "true" : args[++i];
        requireValid(value?.trim() && !value.startsWith("--"), `Missing value for --${key}.`);
        values[key] = value;
    }
    for (const key of required)
        requireValid(key in values, `Missing --${key}.`);
    return values;
}
async function inspect(root, command, args) {
    if (command === "knowledge") {
        const { ref, expect, query, id, validate } = options(args, ["ref", "expect"], ["query", "id"], ["json", "validate"]);
        if (validate === "true") {
            requireValid(!query && !id, "Validation cannot be combined with --query or --id.");
            return validateKnowledge(root, await readAgenticConfigFile(root), ref, expect);
        }
        return discoverKnowledge(root, await readAgenticConfigFile(root), ref, expect, query, id);
    }
    if (command === "validate") {
        const { ref, expect } = options(args, ["ref", "expect"]);
        return validateKnowledge(root, await readAgenticConfigFile(root), ref, expect);
    }
    if (command === "snapshot") {
        const flags = options(args, ["repository", "baseline", "tasks"], ["pending"]);
        return exportSnapshot(root, (await readAgenticConfigFile(root)).taskDirectory, flags.repository, flags.baseline, flags.tasks, flags.pending);
    }
    if (command === "status") {
        const flags = options(args, ["ref", "expect", "repository", "baseline"]);
        return inspectSnapshot(root, (await readAgenticConfigFile(root)).docsDirectory, flags.ref, flags.expect, flags.repository, flags.baseline);
    }
    if (command === "packet") {
        const flags = options(args, ["repository", "baseline", "task", "files", "checks"], ["exclude"]);
        return draftContribution(root, (await readAgenticConfigFile(root)).taskDirectory, {
            repository: flags.repository, baseline: flags.baseline, parent: flags.task, files: flags.files.split(","),
            checks: flags.checks.split(","), excluded: flags.exclude?.split(",") ?? [],
        });
    }
    if (command === "inspect") {
        const flags = options(args, ["repository", "baseline", "expect"]);
        requireValid(!process.stdin.isTTY, "Redirect one canonical contribution envelope to stdin.");
        return inspectContribution(root, (await readAgenticConfigFile(root)).taskDirectory, flags.repository, flags.baseline, flags.expect, process.stdin);
    }
    throw new CollaborationError("Unknown collaboration command.");
}
export async function runCollaborationCommand(argv) {
    if (!argv.length || argv.includes("--help") || argv.includes("-h")) {
        console.log(["Usage:", ...collaborationVariants.map(item => "  apkit " + item.usage)].join("\n"));
        return 0;
    }
    try {
        const result = await inspect(process.cwd(), argv[0], argv.slice(1));
        console.log(JSON.stringify(result, null, 2));
        if (result && typeof result === "object" && "protocol" in result
            && result.protocol === "apk-knowledge-validation-v1"
            && "state" in result && (result.state === "incompatible" || result.state === "incomplete"))
            return 1;
        return 0;
    }
    catch (error) {
        console.error(error instanceof CollaborationError ? error.message : "Cannot inspect local collaboration data.");
        return 1;
    }
}
