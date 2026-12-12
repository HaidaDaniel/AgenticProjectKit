import { randomUUID } from "node:crypto";
import { lstat, open, readFile, rename, unlink } from "node:fs/promises";
import { resolveContainedRepositoryPath } from "../config/paths.js";
const pendingName = "apk-lifecycle-removal.json";
export async function readLifecycleRemovalIntent(common) {
    const path = await resolveContainedRepositoryPath(common, pendingName, "file");
    const info = await lstat(path).catch((error) => {
        if (error.code === "ENOENT")
            return undefined;
        throw error;
    });
    if (!info)
        return undefined;
    if (!info.isFile() || info.size > 4096 || info.nlink !== 1
        || info.uid !== process.geteuid?.() || (info.mode & 0o7777) !== 0o600) {
        throw new Error("Lifecycle removal intent is not an owner-private bounded file.");
    }
    const value = JSON.parse(await readFile(path, "utf8"));
    if (value?.version !== 1 || typeof value.nativeStarted !== "boolean" || typeof value.workspaceId !== "string" || !/^[a-zA-Z0-9_-]+$/.test(value.workspaceId)
        || typeof value.binding !== "string" || !/^[a-f0-9]{64}$/.test(value.binding)
        || typeof value.generation !== "string" || !/^\d+:\d+$/.test(value.generation)
        || typeof value.head !== "string" || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value.head)
        || (value.receipt !== null && (typeof value.receipt !== "string" || !/^[a-f0-9]{64}$/.test(value.receipt)))) {
        throw new Error("Lifecycle removal intent has unknown identity or format.");
    }
    return value;
}
async function syncCommon(common) {
    const directory = await open(common, "r");
    try {
        await directory.sync();
    }
    finally {
        await directory.close();
    }
}
export async function publishLifecycleRemovalIntent(common, intent) {
    await publishPrivateFile(common, pendingName, `${JSON.stringify(intent)}\n`);
}
async function publishPrivateFile(common, name, bytes) {
    const target = await resolveContainedRepositoryPath(common, name, "file");
    const stage = await resolveContainedRepositoryPath(common, `.apk-removal-${randomUUID()}.tmp`, "file");
    const fd = await open(stage, "wx", 0o600);
    try {
        try {
            await fd.writeFile(bytes);
            await fd.sync();
        }
        finally {
            await fd.close();
        }
        await rename(stage, target);
    }
    finally {
        await unlink(stage).catch((error) => {
            if (error.code !== "ENOENT")
                throw error;
        });
    }
    await syncCommon(common);
}
export async function settleLifecycleRemovalIntent(common) {
    await unlink(await resolveContainedRepositoryPath(common, pendingName, "file"));
    await syncCommon(common);
}
const writerProtocol = "apk-lifecycle-writer-v1\n";
/** Marker-aware mutators must agree on the protocol before publishing. */
export async function requireLifecycleWriterProtocol(common) {
    const path = await resolveContainedRepositoryPath(common, "apk-lifecycle-writer", "file");
    const info = await lstat(path).catch((error) => {
        if (error.code === "ENOENT")
            return undefined;
        throw error;
    });
    if (info && (!info.isFile() || info.nlink !== 1 || info.size !== Buffer.byteLength(writerProtocol)
        || await readFile(path, "utf8") !== writerProtocol)) {
        throw new Error("Unsupported lifecycle writer protocol; use the repository's selected APK version.");
    }
    if (!info)
        await publishPrivateFile(common, "apk-lifecycle-writer", writerProtocol);
}
