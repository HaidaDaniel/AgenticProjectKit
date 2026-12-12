import { randomUUID } from "node:crypto";
import { lstat, open, readFile, rename, unlink } from "node:fs/promises";

import { captureGuardianIdentity, inspectGuardianIdentities, spawnVerificationGuardian, type VerificationGuardianIdentity } from "../tasks/verification-processes.js";
import { resolveContainedRepositoryPath } from "../config/paths.js";

const pendingName = "apk-lifecycle-removal.json";

export interface LifecycleRemovalIntent {
  version: 1;
  workspaceId: string;
  binding: string;
  generation: string;
  head: string;
  receipt: string | null;
  nativeStarted: boolean;
  nativeAttempt?: { id: string; identity: VerificationGuardianIdentity };
}

export async function readLifecycleRemovalIntent(common: string): Promise<LifecycleRemovalIntent | undefined> {
  const path = await resolveContainedRepositoryPath(common, pendingName, "file");
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  if (!info) return undefined;
  if (!info.isFile() || info.size > 4096 || info.nlink !== 1
    || info.uid !== process.geteuid?.() || (info.mode & 0o7777) !== 0o600) {
    throw new Error("Lifecycle removal intent is not an owner-private bounded file.");
  }
  const value = JSON.parse(await readFile(path, "utf8")) as Partial<LifecycleRemovalIntent> | null;
  if (value?.version !== 1 || typeof value.nativeStarted !== "boolean" || typeof value.workspaceId !== "string" || !/^[a-zA-Z0-9_-]+$/.test(value.workspaceId)
    || typeof value.binding !== "string" || !/^[a-f0-9]{64}$/.test(value.binding)
    || typeof value.generation !== "string" || !/^\d+:\d+$/.test(value.generation)
    || typeof value.head !== "string" || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value.head)
    || (value.receipt !== null && (typeof value.receipt !== "string" || !/^[a-f0-9]{64}$/.test(value.receipt)))) {
    throw new Error("Lifecycle removal intent has unknown identity or format.");
  }
  if (value.nativeAttempt !== undefined) {
    const attempt = value.nativeAttempt;
    const identity = attempt?.identity;
    if (!value.nativeStarted || typeof attempt?.id !== "string" || !/^[a-f0-9-]{36}$/.test(attempt.id)
      || !Number.isSafeInteger(identity?.pid) || identity.pid < 2 || identity.pid > 0x7fffffff
      || typeof identity.ticks !== "string" || !/^\d+$/.test(identity.ticks)
      || typeof identity.boot !== "string" || !/^[a-f0-9-]{36}$/i.test(identity.boot)
      || typeof identity.namespace !== "string" || !/^pid:\[\d+\]$/.test(identity.namespace)) {
      throw new Error("Lifecycle removal intent has an invalid native supervisor identity.");
    }
  }
  return value as LifecycleRemovalIntent;
}

async function syncCommon(common: string): Promise<void> {
  const directory = await open(common, "r");
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

export async function publishLifecycleRemovalIntent(common: string, intent: LifecycleRemovalIntent): Promise<void> {
  await publishPrivateFile(common, pendingName, `${JSON.stringify(intent)}\n`);
}

async function publishPrivateFile(common: string, name: string, bytes: string): Promise<void> {
  const target = await resolveContainedRepositoryPath(common, name, "file");
  const stage = await resolveContainedRepositoryPath(common, `.apk-removal-${randomUUID()}.tmp`, "file");
  const fd = await open(stage, "wx", 0o600);
  try {
    try {
      await fd.writeFile(bytes);
      await fd.sync();
    } finally {
      await fd.close();
    }
    await rename(stage, target);
  } finally {
    await unlink(stage).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  await syncCommon(common);
}

export async function settleLifecycleRemovalIntent(common: string): Promise<void> {
  await unlink(await resolveContainedRepositoryPath(common, pendingName, "file"));
  await syncCommon(common);
}

const writerProtocol = "apk-lifecycle-writer-v1\n";

/** Marker-aware mutators must agree on the protocol before publishing. */
export async function requireLifecycleWriterProtocol(common: string): Promise<void> {
  const path = await resolveContainedRepositoryPath(common, "apk-lifecycle-writer", "file");
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  if (info && (!info.isFile() || info.nlink !== 1 || info.size !== Buffer.byteLength(writerProtocol)
    || await readFile(path, "utf8") !== writerProtocol)) {
    throw new Error("Unsupported lifecycle writer protocol; use the repository's selected APK version.");
  }
  if (!info) await publishPrivateFile(common, "apk-lifecycle-writer", writerProtocol);
}


export async function inspectNativeRemoval(intent: LifecycleRemovalIntent): Promise<string | undefined> {
  if (!intent.nativeStarted) return;
  if (!intent.nativeAttempt) return "native removal has no verifiable guardian identity";
  return inspectGuardianIdentities(intent.nativeAttempt.id, [intent.nativeAttempt.identity]);
}

/** Reuse the 0357 GO handshake, with an argv command and common-dir receipt. */
export async function runGuardedNativeRemoval(
  common: string, intent: LifecycleRemovalIntent, root: string, args: readonly string[], env: NodeJS.ProcessEnv,
): Promise<void> {
  const id = randomUUID();
  const guardian = spawnVerificationGuardian(["git", ...args], root, 1000, env, id);
  let output = "";
  let diagnostic = "";
  guardian.stdout?.resume();
  guardian.stderr?.on("data", (chunk: Buffer) => { diagnostic += chunk.toString().slice(0, 4096 - diagnostic.length); });
  guardian.stdio[3]?.on("data", (chunk: Buffer) => { output += chunk.toString().slice(0, 4096 - output.length); });
  guardian.stdin?.on("error", () => undefined);
  const closed = new Promise<void>((resolve, reject) => {
    guardian.once("error", reject);
    guardian.once("close", () => resolve());
  });
  // A spawn failure can arrive before intent publication finishes.
  void closed.catch(() => undefined);
  let deadline: NodeJS.Timeout | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      guardian.once("spawn", resolve);
      guardian.once("error", reject);
    });
    const identity = await captureGuardianIdentity(guardian.pid!);
    const admitted = { ...intent, nativeStarted: true, nativeAttempt: { id, identity } };
    await publishLifecycleRemovalIntent(common, admitted);
    guardian.stdin?.write("G");
    deadline = setTimeout(() => guardian.stdin?.end(), 30_000);
    await closed;
    const unsettled = await inspectNativeRemoval(admitted);
    if (unsettled) throw new Error(unsettled);
    const result = output ? JSON.parse(output) as { code?: number } : undefined;
    if (result?.code !== 0) throw new Error(diagnostic.trim() || "Guarded Git removal did not report success.");
  } finally {
    if (deadline) clearTimeout(deadline);
    guardian.stdin?.end();
  }
}
