import { resolve } from "node:path";
import { inspectInstallationIdentity } from "../../core/doctor/identity.js";
import { renderDoctor, runDoctor } from "../../core/doctor/index.js";
const DOCTOR_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk doctor [--json]",
    "",
    "Run a read-only local workflow health check.",
    "--json reports installation identity only. Exit 0 means a report was produced.",
].join("\n");
function hasHelpFlag(argv) {
    return argv.includes("--help") || argv.includes("-h");
}
export async function runDoctorCommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(DOCTOR_HELP_TEXT);
        return 0;
    }
    if (argv.length === 1 && argv[0] === "--json") {
        try {
            console.log(JSON.stringify(await inspectInstallationIdentity(process.cwd()), null, 2));
            return 0;
        }
        catch {
            console.error("Installation inspection unavailable.");
            return 1;
        }
    }
    if (argv.length > 0) {
        console.error("Usage: apk doctor [--json]");
        return 1;
    }
    try {
        const result = await runDoctor(resolve(process.cwd()));
        console.log(renderDoctor(result));
        return result.ok ? 0 : 1;
    }
    catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
