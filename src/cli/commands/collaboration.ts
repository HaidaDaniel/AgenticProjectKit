import { readAgenticConfigFile } from "../../core/config/index.js";
import { CollaborationError, requireValid } from "../../core/collaboration/git.js";
import { discoverKnowledge } from "../../core/collaboration/knowledge.js";

export const collaborationVariants = [
  { usage: "collaboration knowledge --ref <full-ref> --expect <commit> [--query <text>|--id <id>] [--json]",
    description: "search committed ideas and proposals offline or read one untrusted card by ID." },
];

function options(args: string[], required: string[], optional: string[] = []) {
  const values: Record<string, string> = Object.create(null);
  for (let i = 0; i < args.length; i++) {
    const key = args[i].slice(2);
    requireValid(args[i].startsWith("--") && [...required, ...optional, "json"].includes(key) &&
      !(key in values), "Unknown or repeated option.");
    const value = key === "json" ? "true" : args[++i];
    requireValid(value?.trim() && !value.startsWith("--"), `Missing value for --${key}.`);
    values[key] = value;
  }
  for (const key of required) requireValid(key in values, `Missing --${key}.`);
  return values;
}

async function inspect(root: string, command: string, args: string[]) {
  if (command === "knowledge") {
    const { ref, expect, query, id } = options(args, ["ref", "expect"], ["query", "id"]);
    return discoverKnowledge(root, await readAgenticConfigFile(root), ref, expect, query, id);
  }
  throw new CollaborationError("Unknown collaboration command.");
}

export async function runCollaborationCommand(argv: string[]): Promise<number> {
  if (!argv.length || argv.includes("--help") || argv.includes("-h")) {
    console.log(collaborationVariants.map(item => "  apkit " + item.usage).join("\n"));
    return 0;
  }
  try {
    const result = await inspect(process.cwd(), argv[0], argv.slice(1));
    console.log(JSON.stringify(result, null, 2));
    return 0;
  } catch (error) {
    console.error(error instanceof CollaborationError ? error.message : "Cannot inspect local collaboration data.");
    return 1;
  }
}
