import { checkUpgrade } from "../../core/doctor/upgrade.js";
export async function runUpgradeCommand(args) {
    const usage = "Usage: apk upgrade check --json";
    if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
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
