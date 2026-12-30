import { checkUpgrade } from "../../core/doctor/upgrade.js";
export async function runUpgradeCommand(args) {
    const usage = "Usage: apk upgrade check --json";
    const help = args.at(-1);
    if ((help === "--help" || help === "-h")
        && (args.length === 1 || (args.length === 2 && args[0] === "check"))) {
        console.log(usage);
        return 0;
    }
    if (args.length !== 2 || args[0] !== "check" || args[1] !== "--json") {
        console.error(usage);
        return 1;
    }
    try {
        const report = await checkUpgrade(process.cwd());
        console.log(JSON.stringify(report));
        return report.blockers ? 2 : 0;
    }
    catch {
        console.error("Upgrade inspection unavailable.");
        return 1;
    }
}
