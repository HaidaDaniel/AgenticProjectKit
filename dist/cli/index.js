#!/usr/bin/env node
import { readCliVersion } from "./version.js";
const argv = process.argv.slice(2);
async function main() {
    if (argv[0] === "--version") {
        if (argv.length !== 1) {
            console.error("Use --version as a standalone argument.");
            return 1;
        }
        try {
            console.log(await readCliVersion());
            return 0;
        }
        catch (error) {
            console.error(`Cannot determine APK version: ${String(error instanceof Error ? error.message : error).slice(0, 512)}`);
            return 1;
        }
    }
    // The installation projection must not append a trace, even with a live
    // performance session in the project being inspected.
    if (argv[0] === "doctor" && argv.includes("--json")) {
        const { runDoctorCommand } = await import("./commands/doctor.js");
        return runDoctorCommand(argv.slice(1));
    }
    if (argv[0] === "upgrade") {
        const { runUpgradeCommand } = await import("./commands/upgrade.js");
        return runUpgradeCommand(argv.slice(1));
    }
    if (argv[0] === "collaboration") {
        const { runCollaborationCommand } = await import("./commands/collaboration.js");
        return runCollaborationCommand(argv.slice(1));
    }
    if (argv[0] === "work" && (argv[1] === "preview" || argv.includes("--budget") || argv.includes("--expect-input"))) {
        const { runWorkCommand } = await import("./commands/work.js");
        return runWorkCommand(argv.slice(1));
    }
    if (argv[0] === "tasks" && argv[1] === "inspect") {
        const { runTasksCommand } = await import("./commands/tasks.js");
        return runTasksCommand(argv.slice(1));
    }
    if (argv[0] === "workspaces" && (argv[1] === "plan" || argv[1] === "cleanup")) {
        const { runWorkspacesCommand } = await import("./commands/workspaces.js");
        return runWorkspacesCommand(argv.slice(1));
    }
    // Version lookup must not load project commands or performance diagnostics.
    const { dispatchPublicCommand, renderCliHelp } = await import("./command-registry.js");
    const { runWithPerfInvocation, withPerfSpan } = await import("../core/perf/index.js");
    if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
        console.log(renderCliHelp());
        return 0;
    }
    const [command, ...commandArgs] = argv;
    if (!command) {
        console.log(renderCliHelp());
        return 0;
    }
    const result = await runWithPerfInvocation(process.cwd(), command, () => withPerfSpan("apk-bootstrap", "cli.dispatch", () => dispatchPublicCommand(command, commandArgs)));
    if (result !== undefined) {
        return result;
    }
    console.error(`Unknown command: ${command}`);
    console.error("Run `apkit --help` for available commands.");
    return 1;
}
process.exitCode = await main();
