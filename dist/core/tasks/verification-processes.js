import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { mkdir, open, opendir, readFile, readlink } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { confirmLocalReboot } from "./verification-reboot.js";
import { resolveContainedAgenticPath } from "../config/paths.js";
export const VERIFICATION_PROCESS_RECEIPTS = ".agentic/runs/verification-processes";
const MAX_RECEIPT_BYTES = 512 * 1024;
const MAX_PROCESS_SCAN = 32_768;
/**
 * Opaque environment marker inherited by the guarded shell and its descendants.
 * It lets recovery detect a descendant that left the recorded process group or
 * session (for example via setsid) while retaining the inherited environment.
 * A descendant re-executed with a cleared environment (`env -i`) or whose
 * environment is unreadable is indistinguishable from an unrelated process.
 * APK therefore makes no absolute orphan-free claim: that case can settle
 * while the process survives, and only out-of-band operator inspection covers
 * it. The marker is never signal authority.
 */
function verificationRunToken(runId) {
    return Buffer.from(`APK_VERIFICATION_RUN_TOKEN=${createHash("sha256").update(`guardian:${runId}`).digest("hex")}\0`);
}
function isMissing(error) {
    return error instanceof Error && "code" in error && error.code === "ENOENT";
}
async function linuxProcess(pid) {
    try {
        const input = await readFile(`/proc/${pid}/stat`, "utf8");
        const values = input.slice(input.lastIndexOf(")") + 2).trim().split(/\s+/);
        const group = Number(values[2]);
        const session = Number(values[3]);
        if (values.length < 20 || !Number.isSafeInteger(group) || !Number.isSafeInteger(session)
            || !values[0] || !/^\d+$/.test(values[19] ?? ""))
            throw new Error("Malformed Linux process identity.");
        return { group, session, state: values[0], ticks: values[19] };
    }
    catch (error) {
        // Procfs can return ESRCH if the process exits after open but before read.
        if (isMissing(error) || (error instanceof Error && "code" in error && error.code === "ESRCH"))
            return undefined;
        throw error;
    }
}
async function linuxHost() {
    const [boot, namespace] = await Promise.all([
        readFile("/proc/sys/kernel/random/boot_id", "utf8"),
        readlink("/proc/self/ns/pid"),
    ]);
    return { boot: boot.trim(), namespace };
}
function receiptPath(runId) {
    return `${VERIFICATION_PROCESS_RECEIPTS}/${createHash("sha256").update(runId).digest("hex")}.jsonl`;
}
async function syncReceiptDirectories(path) {
    for (const directory of [dirname(path), dirname(dirname(path)), dirname(dirname(dirname(path)))]) {
        const handle = await open(directory, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_DIRECTORY);
        try {
            await handle.sync();
        }
        finally {
            await handle.close();
        }
    }
}
export async function createVerificationGuardianJournal(rootDirectory, runId) {
    const relativePath = receiptPath(runId);
    const target = await resolveContainedAgenticPath(rootDirectory, relativePath);
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await resolveContainedAgenticPath(rootDirectory, relativePath);
    const handle = await open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try {
        await handle.writeFile(`${JSON.stringify({ schema: 1, runId })}\n`);
        await handle.sync();
    }
    finally {
        await handle.close();
    }
    await syncReceiptDirectories(target);
}
export async function captureGuardianIdentity(pid) {
    const [details, host] = await Promise.all([linuxProcess(pid), linuxHost()]);
    if (!details || details.state === "Z" || details.group !== pid || details.session !== pid) {
        throw new Error("Cannot prove the verification guardian owns a private Linux process group.");
    }
    return { pid, ticks: details.ticks, ...host };
}
export async function recordVerificationGuardian(rootDirectory, runId, pid) {
    const record = await captureGuardianIdentity(pid);
    const relativePath = receiptPath(runId);
    const target = await resolveContainedAgenticPath(rootDirectory, relativePath);
    const receipt = await open(target, constants.O_RDWR | constants.O_APPEND | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
        const info = await receipt.stat();
        const line = Buffer.from(`${JSON.stringify({ runId, ...record })}\n`);
        if (!info.isFile() || info.nlink !== 1 || info.size === 0 || info.size + line.length > MAX_RECEIPT_BYTES) {
            throw new Error("Verification-process receipt journal is not a bounded, regular, single-link file.");
        }
        const prefix = Buffer.alloc(Math.min(info.size, 512));
        const { bytesRead } = await receipt.read(prefix, 0, prefix.length, 0);
        const headerLine = prefix.subarray(0, bytesRead).toString("utf8").split("\n", 1)[0];
        if (headerLine !== JSON.stringify({ schema: 1, runId })) {
            throw new Error("Verification-process receipt is missing its expected run header.");
        }
        const { bytesWritten } = await receipt.write(line);
        if (bytesWritten !== line.length)
            throw new Error("Incomplete verification-process receipt write.");
        await receipt.sync();
    }
    finally {
        await receipt.close();
    }
    return record;
}
/** Parse bytes already obtained from a bounded, checkout-contained file. */
export function parseVerificationGuardianJournal(relativePath, content) {
    if (!content.endsWith("\n") || Buffer.byteLength(content) > MAX_RECEIPT_BYTES) {
        throw new Error("Incomplete or oversized verification-process receipt.");
    }
    const parseLine = (line) => {
        try {
            return JSON.parse(line);
        }
        catch {
            throw new Error("Invalid JSON in a verification-process receipt.");
        }
    };
    const [headerLine, ...entries] = content.split("\n").slice(0, -1);
    const header = parseLine(headerLine ?? "");
    if (!header || typeof header !== "object" || !("runId" in header)
        || typeof header.runId !== "string" || !/^[A-Za-z0-9-]{1,120}$/.test(header.runId)
        || relativePath !== receiptPath(header.runId)
        || headerLine !== JSON.stringify({ schema: 1, runId: header.runId })) {
        throw new Error("Verification-process receipt is missing its canonical run header or matching path.");
    }
    const runId = header.runId;
    const processes = entries.map((line) => {
        const parsed = parseLine(line);
        const entry = parsed && typeof parsed === "object" ? parsed : undefined;
        if (!entry || entry.runId !== runId || typeof entry.pid !== "number"
            || !Number.isInteger(entry.pid) || entry.pid < 2 || entry.pid > 0x7fffffff
            || typeof entry.ticks !== "string" || !/^\d+$/.test(entry.ticks)
            || typeof entry.boot !== "string" || !/^[a-f0-9-]{36}$/i.test(entry.boot)
            || typeof entry.namespace !== "string" || !/^pid:\[\d+\]$/.test(entry.namespace)) {
            throw new Error("Invalid verification-process receipt identity.");
        }
        return { pid: entry.pid, ticks: entry.ticks, boot: entry.boot, namespace: entry.namespace };
    });
    return { runId, processes };
}
async function readReceipt(rootDirectory, runId, expected, canonical = false) {
    const relativePath = receiptPath(runId);
    const path = await resolveContainedAgenticPath(rootDirectory, relativePath);
    try {
        const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
            const info = await handle.stat();
            if (!info.isFile() || info.nlink !== 1 || info.size > MAX_RECEIPT_BYTES)
                throw new Error("Invalid verification-process receipt file.");
            const bytes = Buffer.alloc(info.size + 1);
            const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
            if (bytesRead !== info.size)
                throw new Error("Verification-process receipt changed during inspection.");
            const content = bytes.subarray(0, bytesRead).toString("utf8");
            const { processes } = parseVerificationGuardianJournal(relativePath, content);
            if (canonical) {
                const lines = [JSON.stringify({ schema: 1, runId }), ...processes.map(entry => JSON.stringify({ runId, ...entry }))];
                if (lines.join("\n") + "\n" !== content)
                    throw new Error("Noncanonical guardian receipt.");
            }
            return processes;
        }
        finally {
            await handle.close();
        }
    }
    catch (error) {
        if (isMissing(error)) {
            if (expected)
                throw new Error("Expected guarded verification receipt is missing.");
            return [];
        }
        throw error;
    }
}
/** Mismatched boots stay unresolved on ordinary retry and single-workspace cleanup. */
export async function inspectVerificationReboot(rootDirectory, runId, started, supervisor, terminal) {
    try {
        const host = await linuxHost();
        const records = await readReceipt(rootDirectory, runId, true, true);
        const prior = records[0]?.boot;
        if (!prior || host.namespace !== "pid:[4026531836]"
            || new Set(records.map(entry => entry.pid)).size !== records.length
            || records.some((entry, index) => entry.namespace !== host.namespace || entry.boot !== prior
                || entry.pid === supervisor.pid || entry.pid >= 4194304
                || !/^[1-9]\d{0,15}$/.test(entry.ticks) || !Number.isSafeInteger(Number(entry.ticks))
                || (index > 0 && Number(records[index - 1].ticks) > Number(entry.ticks)))) {
            return "missing or mixed verification guardian identities or unsupported PID namespace";
        }
        if (!await confirmLocalReboot(prior, host.boot, started, supervisor.processStart, records.map(row => Number(row.ticks)), terminal)) {
            return "local system journal does not prove a reboot";
        }
        if (terminal !== undefined) {
            const active = await checkRunMarker(runId, new Set());
            if (active)
                return active;
        }
        const current = await linuxHost();
        if (current.boot !== host.boot || current.namespace !== host.namespace
            || JSON.stringify(await readReceipt(rootDirectory, runId, true, true)) !== JSON.stringify(records)) {
            return "host or verification receipt changed during reboot inspection";
        }
        return undefined;
    }
    catch {
        return "verification reboot identity could not be established";
    }
}
/** Inspect only: orphan recovery never signals a PID read from repository data. */
export async function inspectVerificationGuardians(rootDirectory, runId, expected = false) {
    try {
        return await inspectGuardianIdentities(runId, await readReceipt(rootDirectory, runId, expected));
    }
    catch (error) {
        return `guardian recovery could not establish process identity: ${error instanceof Error ? error.message : String(error)}`;
    }
}
// Node can lstat an entry of unknown type while iterating /proc. If that
// PID vanished, the iterator is incomplete. Reopen once from the start.
// The caller counts repeated entries against the same process budget.
async function* linuxProcessEntries() {
    for (let attempt = 0;; attempt++) {
        const directory = await opendir("/proc");
        try {
            yield* directory;
            return;
        }
        catch (error) {
            if (attempt !== 0 || !(error instanceof Error)
                || !("syscall" in error) || error.syscall !== "lstat"
                || !("code" in error) || (error.code !== "ENOENT" && error.code !== "ESRCH")
                || !("path" in error) || typeof error.path !== "string" || !/^\/proc\/\d+$/.test(error.path)) {
                throw error;
            }
        }
    }
}
export async function inspectGuardianIdentities(runId, records) {
    try {
        if (records.length === 0)
            return;
        if (process.platform !== "linux")
            return "Linux guardian identities cannot be inspected on this platform";
        const host = await linuxHost();
        const groups = new Set();
        for (const entry of records) {
            if (entry.boot !== host.boot || entry.namespace !== host.namespace)
                return "guardian host boot or PID namespace does not match";
            const leader = await linuxProcess(entry.pid);
            if (leader && (leader.ticks !== entry.ticks || leader.group !== entry.pid || leader.session !== entry.pid)) {
                // Linux keeps the group leader's numeric identity reserved while its
                // group/session exists. A replacement cannot authorize signals.
                continue;
            }
            if (leader && leader.state !== "Z" && leader.state !== "X")
                return `guardian PID ${entry.pid} is still running; waiting for control-pipe recovery`;
            groups.add(entry.pid);
        }
        return await checkRunMarker(runId, groups);
    }
    catch (error) {
        return `guardian recovery could not establish process identity: ${error instanceof Error ? error.message : String(error)}`;
    }
}
async function checkRunMarker(runId, groups) {
    const token = verificationRunToken(runId);
    let scanned = 0;
    for await (const process of linuxProcessEntries()) {
        if (!/^\d+$/.test(process.name))
            continue;
        if (++scanned > MAX_PROCESS_SCAN)
            return "guardian process-group inspection exceeded its process bound";
        const details = await linuxProcess(process.name);
        if (!details || details.state === "Z" || details.state === "X")
            continue;
        if (groups.has(details.session)) {
            return `PID ${process.name} still occupies a recorded verification session; no signals were sent`;
        }
        // A descendant may move to another group or session. Its inherited
        // environment marker still identifies it when the environment remains
        // readable. A cleared (`env -i`) or unreadable environment has the same
        // observable shape as "no descendant"; APK reports no survivor in that
        // case and never uses the marker as signal authority.
        const environment = await readFile(`/proc/${process.name}/environ`).catch(() => undefined);
        if (environment?.includes(token)) {
            return `PID ${process.name} still carries the recorded verification-run environment marker; no signals were sent`;
        }
    }
}
// The Node guardian is a separate process and a private session leader. It
// never runs user code before GO. Its stdin is a control pipe, not shell stdin.
const GUARDIAN_SOURCE = String.raw `
const { spawn } = require("node:child_process");
const { writeSync } = require("node:fs");
const [command, originalNodeOptions, grace, token] = JSON.parse(process.argv[1]);
let started = false, stopping = false, child, timer;
const killGroup = (signal) => process.kill(-process.pid, signal);
const stop = () => {
  if (stopping) return;
  stopping = true;
  if (!started) { process.exit(0); return; }
  // Keep the group ID anchored in this live process until the final signal.
  killGroup("SIGTERM");
  timer = setTimeout(() => killGroup("SIGKILL"), Number(grace));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
process.stdin.on("end", stop);
process.stdin.on("error", stop);
process.stdin.on("data", (bytes) => {
  if (stopping || started || bytes.length !== 1 || bytes[0] !== 71) { stop(); return; }
  started = true;
  const env = { ...process.env };
  if (originalNodeOptions !== null) env.NODE_OPTIONS = originalNodeOptions;
  env.APK_VERIFICATION_RUN_TOKEN = token;
  try {
    child = Array.isArray(command)
      ? spawn(command[0], command.slice(1), { stdio: ["ignore", "inherit", "inherit"], env })
      : spawn(command, { shell: true, stdio: ["ignore", "inherit", "inherit"], env });
  } catch (error) { result({ error: String(error) }); return; }
  child.once("error", error => result({ error: String(error) }));
  child.once("exit", (code, signal) => result({ code, signal }));
});
function result(value) {
  if (timer) clearTimeout(timer);
  try { writeSync(3, JSON.stringify(value)); }
  catch { /* APK may have died, but ownership of the group is unchanged. */ }
  killGroup("SIGKILL");
}
`;
export function spawnVerificationGuardian(command, cwd, graceMs, env, runId) {
    const guardianEnvironment = { ...env };
    const originalNodeOptions = guardianEnvironment.NODE_OPTIONS;
    delete guardianEnvironment.NODE_OPTIONS;
    // The marker belongs to the guarded tree only, never to the guardian itself.
    delete guardianEnvironment.APK_VERIFICATION_RUN_TOKEN;
    return spawn(process.execPath, [
        "--input-type=commonjs", "-e", GUARDIAN_SOURCE, "--",
        JSON.stringify([command, originalNodeOptions ?? null, graceMs, createHash("sha256").update(`guardian:${runId}`).digest("hex")]),
    ], {
        cwd, detached: true, stdio: ["pipe", "pipe", "pipe", "pipe"], env: guardianEnvironment,
    });
}
