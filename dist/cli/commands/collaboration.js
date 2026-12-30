import { exportSnapshot, inspectSnapshot } from "../../core/collaboration/snapshot.js";
import { readAgenticConfigFile } from "../../core/config/index.js";
import { CollaborationError, requireValid } from "../../core/collaboration/git.js";
import { discoverKnowledge } from "../../core/collaboration/knowledge.js";
export const collaborationVariants = [
    { usage: "collaboration knowledge --ref <full-ref> --expect <commit> [--query <text>|--id <id>] [--json]",
        description: "search committed ideas and proposals offline or read one untrusted card by ID." },
    { usage: "collaboration snapshot --repository <owner/project> --baseline <commit> --tasks <id[:label[:area]],...> [--pending <ids>] [--json]",
        description: "print a manually selected public summary for review without writing or publishing." },
    { usage: "collaboration status --ref <full-ref> --expect <commit> --repository <owner/project> --baseline <commit> [--json]",
        description: "inspect an advisory snapshot and compare its declared baseline with local history." },
];
function options(args, required, optional = []) {
    const values = Object.create(null);
    for (let i = 0; i < args.length; i++) {
        const key = args[i].slice(2);
        requireValid(args[i].startsWith("--") && [...required, ...optional, "json"].includes(key) &&
            !(key in values), "Unknown or repeated option.");
        const value = key === "json" ? "true" : args[++i];
        requireValid(value?.trim() && !value.startsWith("--"), `Missing value for --${key}.`);
        values[key] = value;
    }
    for (const key of required)
        requireValid(key in values, `Missing --${key}.`);
    return values;
}
async function inspect(root, command, args) {
    if (command === "knowledge") {
        const { ref, expect, query, id } = options(args, ["ref", "expect"], ["query", "id"]);
        return discoverKnowledge(root, await readAgenticConfigFile(root), ref, expect, query, id);
    }
    if (command === "snapshot") {
        const flags = options(args, ["repository", "baseline", "tasks"], ["pending"]);
        return exportSnapshot(root, (await readAgenticConfigFile(root)).taskDirectory, flags.repository, flags.baseline, flags.tasks, flags.pending);
    }
    if (command === "status") {
        const flags = options(args, ["ref", "expect", "repository", "baseline"]);
        return inspectSnapshot(root, (await readAgenticConfigFile(root)).docsDirectory, flags.ref, flags.expect, flags.repository, flags.baseline);
    }
    throw new CollaborationError("Unknown collaboration command.");
}
export async function runCollaborationCommand(argv) {
    if (!argv.length || argv.includes("--help") || argv.includes("-h")) {
        console.log(collaborationVariants.map(item => "  apkit " + item.usage).join("\n"));
        return 0;
    }
    try {
        const result = await inspect(process.cwd(), argv[0], argv.slice(1));
        console.log(JSON.stringify(result, null, 2));
        return 0;
    }
    catch (error) {
        console.error(error instanceof CollaborationError ? error.message : "Cannot inspect local collaboration data.");
        return 1;
    }
}
