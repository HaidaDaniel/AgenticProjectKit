import { createHash } from "node:crypto";
import { lstat, opendir, realpath } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { inspectApkInstallation, manifestObject, readRegular } from "./installation.js";
const ENTRY = "dist/cli/index.js";
const MARKERS = [
    ["core/tasks/gate.js", "TASK_GATE_JSON_PROTOCOL", "apk-task-gate-v1"],
    ["core/work/contract.js", "WORKER_PROTOCOL", "apk-worker-v1"],
    ["core/workspaces/index.js", "WORKSPACE_STATE_PROTOCOL", "apk-workspace-state-v1"],
    ["core/workspaces/index.js", "WORKTREE_INVENTORY_PROTOCOL", "apk-worktree-inventory-v1"],
];
function hash(bytes) {
    return createHash("sha256").update(bytes).digest("hex");
}
// Match the reviewed installed tree recipe. Any incomplete walk discards the
// entire fingerprint. Markers are observations, never execution or admission.
async function distribution(root) {
    let remaining = 16 * 1024 * 1024;
    let entries = 0;
    const files = new Map();
    const markers = [];
    async function visit(dir, prefix, depth) {
        if (depth > 16 || !(await lstat(dir)).isDirectory())
            throw new Error("Unsupported directory");
        for await (const entry of await opendir(dir)) {
            if (++entries > 2048 || !/^[a-zA-Z0-9_@.-]+$/.test(entry.name))
                throw new Error("Unsupported tree");
            const path = join(dir, entry.name);
            const name = prefix + entry.name;
            if (entry.isDirectory()) {
                await visit(path, name + "/", depth + 1);
                continue;
            }
            if (!entry.isFile() || files.has(name))
                throw new Error("Unsupported entry");
            const bytes = await readRegular(path, Math.min(remaining, 4 * 1024 * 1024));
            remaining -= bytes.length;
            files.set(name, hash(bytes));
            for (const [file, constant, protocol] of MARKERS) {
                if (name === file && bytes.toString().split(/\r?\n/).includes(`export const ${constant} = "${protocol}";`)) {
                    markers.push(protocol);
                }
            }
        }
    }
    await visit(join(root, "dist"), "", 0);
    if (!files.has("cli/index.js"))
        throw new Error("Missing entry point");
    const tree = createHash("sha256");
    for (const name of [...files.keys()].sort())
        tree.update(`${name}\0${files.get(name)}\n`);
    return { distSha256: tree.digest("hex"), fileCount: files.size, protocolMarkers: markers.sort() };
}
async function artifact(root) {
    try {
        const bytes = await readRegular(join(root, "package.json"), 65536);
        const manifest = manifestObject(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
        const bin = manifest?.bin;
        if (manifest?.name !== "agentic-project-kit" || manifest.main !== ENTRY ||
            !["apk", "apkit", "agentic-project-kit"].every(name => bin?.[name] === ENTRY) ||
            typeof manifest.version !== "string" || manifest.version.length > 128 ||
            !/^\d+\.\d+\.\d+(?:\+[a-d])?$/.test(manifest.version)) {
            return { status: "unknown", reason: "invalid-package-metadata" };
        }
        return {
            status: "observed", reason: "local-package-bytes", version: manifest.version,
            manifestSha256: hash(bytes), ...await distribution(root),
        };
    }
    catch {
        return { status: "unknown", reason: "missing-unsafe-or-oversize-payload" };
    }
}
async function localPackage(root) {
    const modules = join(await realpath(root), "node_modules");
    const path = await realpath(join(modules, "agentic-project-kit")).catch(() => undefined);
    if (!path?.startsWith(modules + sep) || !(await lstat(modules)).isDirectory())
        return undefined;
    return path;
}
export async function inspectInstallationIdentity(root, entrypoint = process.argv[1]) {
    const metadata = await inspectApkInstallation(root);
    const directory = await localPackage(root).catch(() => undefined);
    const entry = entrypoint && await realpath(entrypoint).catch(() => undefined);
    const running = entry && entry.endsWith(sep + ENTRY.split("/").join(sep))
        ? dirname(dirname(dirname(entry))) : undefined;
    const installed = directory ? await artifact(directory) : {
        status: metadata.present === "absent" ? "absent" : "unknown",
        reason: "no-contained-installation",
    };
    const launcher = !running ? { status: "unknown", reason: "unrecognized-entrypoint" }
        : running === directory ? installed : await artifact(running);
    const comparable = installed.status === "observed" && launcher.status === "observed";
    const sameBytes = comparable && installed.manifestSha256 === launcher.manifestSha256 &&
        installed.distSha256 === launcher.distSha256;
    const reasons = [];
    if (metadata.locked === "mismatch")
        reasons.push("lock-disagrees");
    const version = metadata.resolution?.version ?? metadata.source?.version;
    if (version && installed.status === "observed" && installed.version !== version)
        reasons.push("installed-version-disagrees");
    if (directory && running && directory !== running)
        reasons.push("different-launcher-location");
    if (comparable && !sameBytes)
        reasons.push("different-launcher-bytes");
    const result = reasons.length ? "mismatch" : comparable && metadata.locked === "matched" ? "observed" : "unknown";
    if (metadata.locked !== "matched" && metadata.locked !== "mismatch")
        reasons.push(metadata.resolution?.reason ?? "lock-unconfirmed");
    if (installed.status !== "observed")
        reasons.push("installation-unconfirmed");
    if (launcher.status !== "observed")
        reasons.push("launcher-unconfirmed");
    return {
        protocol: "apk-installation-v1", result, reasons,
        declared: { origin: "project-manifest", status: metadata.declared, source: metadata.source ?? null },
        locked: { origin: "pnpm-project", status: metadata.locked, reason: metadata.locked, ...metadata.resolution },
        installed: { origin: "project-node-modules", ...installed },
        launcher: { origin: "node-entrypoint", ...launcher },
        admission: { status: "unknown", reason: "requires-independent-consumer-profile" },
        diagnostics: metadata.findings.filter(finding => finding.level === "warn").map(finding => finding.code),
    };
}
