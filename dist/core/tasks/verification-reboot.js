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
    ], { cwd: "/", env: { LC_ALL: "C" }, timeout: 8000, killSignal: "SIGKILL", maxBuffer: 8192 });
    if (stderr || !stdout.trim())
        throw new Error("Missing system boot history.");
    const row = JSON.parse(stdout);
    if (row._BOOT_ID !== id || row._MACHINE_ID !== machine || row._TRANSPORT !== "journal"
        || row._COMM !== "systemd" || row._PID !== "1" || row._UID !== "0"
        || typeof row.__MONOTONIC_TIMESTAMP !== "string" || !/^[1-9]\d{0,15}$/.test(row.__MONOTONIC_TIMESTAMP)
        || !Number.isSafeInteger(Number(row.__MONOTONIC_TIMESTAMP))
        || typeof row.__REALTIME_TIMESTAMP !== "string" || !/^\d{16}$/.test(row.__REALTIME_TIMESTAMP)) {
        throw new Error("Unverified system boot history.");
    }
    return { wall: Number(row.__REALTIME_TIMESTAMP) / 1000, monotonic: Number(row.__MONOTONIC_TIMESTAMP) / 1000 };
}
/** For verification receipts only. Never use to settle an interrupted native Git removal. */
export async function confirmLocalReboot(previous, current, started, processStart, ticks, terminal) {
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
        const hz = await promisify(execFile)("/usr/bin/getconf", ["CLK_TCK"], {
            cwd: "/", env: { LC_ALL: "C" }, timeout: 3000, killSignal: "SIGKILL", maxBuffer: 128,
        });
        if (hz.stderr || !/^[1-9]\d{0,5}\n$/.test(hz.stdout))
            return false;
        // Only support continuous clocks. Allow one second for uptime resolution
        // and one kernel tick for quantization of process start times.
        const priorBoot = prior.wall - prior.monotonic;
        const tickMs = 1000 / Number(hz.stdout);
        if (terminal) {
            const end = Date.parse(terminal.endTime);
            const published = Date.parse(terminal.time);
            if (!(Date.parse(started) <= end && end <= published && published <= prior.wall))
                return false;
            // The start tick denotes an interval. Even its earliest possible
            // instant must not be later than the end of the completed run.
            if (ticks.some(value => priorBoot + value * tickMs > end))
                return false;
        }
        return priorBoot <= Date.parse(processStart) && Date.parse(processStart) <= Date.parse(started)
            && Date.parse(started) <= prior.wall
            && ticks.length > 0 && ticks.every(value => value * tickMs <= prior.monotonic
            && priorBoot + (value + 1) * tickMs >= Date.parse(started))
            && prior.wall < bootTime - 1000 && Math.abs(present.wall - present.monotonic - bootTime) <= 1000
            && bootTime + 1000 < present.wall && present.wall <= Date.now();
    }
    catch {
        return false;
    }
}
