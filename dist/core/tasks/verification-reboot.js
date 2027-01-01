import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { uptime } from "node:os";
import { promisify } from "node:util";
const bootPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Only the local system journal is admissible. Never consult the user journal,
// an arbitrary search path, inherited journal options or repository data.
async function lastSystemEvent(machine, boot) {
    const id = boot.replaceAll("-", "");
    const { stdout, stderr } = await promisify(execFile)("/usr/bin/journalctl", [
        `--directory=/var/log/journal/${machine}`, "--no-pager", "--quiet", "--lines=1",
        "--output=json", "--output-fields=_PID,_COMM,_BOOT_ID,_MACHINE_ID,_TRANSPORT,_UID",
        `_BOOT_ID=${id}`, "_PID=1", "_COMM=systemd", "_TRANSPORT=journal", "_UID=0",
    ], { cwd: "/", env: { LC_ALL: "C" }, timeout: 3000, killSignal: "SIGKILL", maxBuffer: 8192 });
    if (stderr || !stdout.trim())
        throw new Error("Missing system boot history.");
    const row = JSON.parse(stdout);
    if (row._BOOT_ID !== id || row._MACHINE_ID !== machine || row._TRANSPORT !== "journal"
        || row._COMM !== "systemd" || row._PID !== "1" || row._UID !== "0"
        || typeof row.__REALTIME_TIMESTAMP !== "string" || !/^\d{16}$/.test(row.__REALTIME_TIMESTAMP)) {
        throw new Error("Unverified system boot history.");
    }
    return Number(row.__REALTIME_TIMESTAMP) / 1000;
}
/** Only for explicit owner recovery of interrupted verification, never native removal. */
export async function confirmLocalReboot(previous, current, started) {
    if (process.platform !== "linux" || !bootPattern.test(previous) || !bootPattern.test(current)
        || previous === current || !Number.isFinite(Date.parse(started)))
        return false;
    try {
        const machine = (await readFile("/etc/machine-id", "utf8")).trim();
        if (!/^[0-9a-f]{32}$/.test(machine) || /^0+$/.test(machine))
            return false;
        const bootTime = Date.now() - uptime() * 1000;
        const prior = await lastSystemEvent(machine, previous);
        const present = await lastSystemEvent(machine, current);
        // Allow one second for the host's uptime resolution. Refuse overlapping
        // histories or a journal which stops before the interrupted run began.
        return Date.parse(started) <= prior && prior < bootTime - 1000
            && bootTime + 1000 < present && present <= Date.now();
    }
    catch {
        return false;
    }
}
