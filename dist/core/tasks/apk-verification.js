import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
export const TASK_APK_OPERATIONS = ["lint", "doctor", "sync-check", "status"];
const MAX_APK_IDENTITY_LENGTH = 120;
async function readPackageFiles(directory, prefix, files) {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
    for (const entry of entries) {
        const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
        const absolutePath = join(directory, entry.name);
        if (entry.isDirectory()) {
            await readPackageFiles(absolutePath, relativePath, files);
        }
        else if (entry.isFile()) {
            files.set(relativePath, await readFile(absolutePath));
        }
        else {
            throw new Error(`Unsupported package content entry ${relativePath}.`);
        }
    }
}
export async function apkIdentityForPackage(packageDirectory) {
    const manifestBytes = await readFile(join(packageDirectory, "package.json"));
    let packageValue;
    try {
        packageValue = JSON.parse(manifestBytes.toString("utf8"));
    }
    catch (error) {
        throw new Error(`Invalid package metadata: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!packageValue || typeof packageValue !== "object" || Array.isArray(packageValue)) {
        throw new Error("Package metadata is not an object.");
    }
    const metadata = packageValue;
    if (typeof metadata.name !== "string" || typeof metadata.version !== "string") {
        throw new Error("Package metadata name/version are missing.");
    }
    const files = new Map();
    files.set("package.json", manifestBytes);
    await readPackageFiles(join(packageDirectory, "dist"), "dist", files);
    const contentDigest = createHash("sha256");
    for (const path of [...files.keys()].sort()) {
        const fileHash = createHash("sha256").update(files.get(path)).digest("hex");
        contentDigest.update(`${path}\0${fileHash}\n`);
    }
    const prefix = `${metadata.name}@${metadata.version}:content-`;
    const available = MAX_APK_IDENTITY_LENGTH - prefix.length;
    if (available < 16) {
        throw new Error("Package name/version leave too little space for a content-bound APK identity.");
    }
    return `${prefix}${contentDigest.digest("hex").slice(0, Math.min(32, available))}`;
}
export async function currentApkIdentity() {
    const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
    try {
        return await apkIdentityForPackage(packageDirectory);
    }
    catch (error) {
        throw new Error(`Cannot resolve the running APK package identity from ${join(packageDirectory, "package.json")}: ${error instanceof Error ? error.message : String(error)}`);
    }
}
/**
 * Execute only the read-only APK operations allowed in task verification.
 * Dynamic imports keep the task parser independent from the command modules;
 * no global executable or PATH lookup is used.
 */
export async function runTaskApkOperation(rootDirectory, operation, resolvedIdentity) {
    if (!TASK_APK_OPERATIONS.includes(operation)) {
        throw new Error(`Unsupported APK task operation: ${String(operation)}.`);
    }
    const cwd = resolve(rootDirectory);
    let exitCode = 0;
    switch (operation) {
        case "lint": {
            const { lintRepositoryContracts } = await import("../audit/lint.js");
            const result = await lintRepositoryContracts(cwd);
            exitCode = result.hasErrors ? 1 : 0;
            break;
        }
        case "doctor": {
            const { runDoctor } = await import("../doctor/index.js");
            const result = await runDoctor(cwd);
            exitCode = result.ok ? 0 : 1;
            break;
        }
        case "sync-check": {
            const { syncAgentExports } = await import("../sync/index.js");
            const result = await syncAgentExports(cwd);
            exitCode = result.hasDrift ? 1 : 0;
            break;
        }
        case "status": {
            const { summarizeStatus } = await import("../status/index.js");
            await summarizeStatus(cwd);
            break;
        }
        default: {
            throw new Error(`Unsupported APK task operation: ${String(operation)}.`);
        }
    }
    return {
        exitCode,
        resolvedApkIdentity: resolvedIdentity ?? await currentApkIdentity(),
    };
}
