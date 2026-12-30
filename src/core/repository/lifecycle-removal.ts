import { randomUUID } from "node:crypto";
import { lstat, open, readFile, rename, unlink } from "node:fs/promises";
import { isAbsolute } from "node:path";

import { captureGuardianIdentity, inspectGuardianIdentities, spawnVerificationGuardian, type VerificationGuardianIdentity } from "../tasks/verification-processes.js";
import { resolveContainedRepositoryPath } from "../config/paths.js";

const pendingName = "apk-lifecycle-removal.json";

/**
 * One durable removal intent per repository. It fences only writers in the
 * target checkout (identified by path and directory generation). In phase
 * "sealed" the target's live journals stay authoritative; from phase
 * "preserved" on, the verified receipt replaces them for every reader.
 */
export interface LifecycleRemovalIntent {
  version: 1;
  workspaceId: string;
  worktreePath: string;
  binding: string;
  generation: string;
  registration?: { path: string; generation: string };
  retention?: { ref: string; tip: string; mode: "verified" | "canceled" | "external-card"; digest: string };
  head: string;
  phase: "sealed" | "preserved";
  receipt: string | null;
  nativeStarted: boolean;
  nativeAttempt?: { id: string; identity: VerificationGuardianIdentity };
}

export const LIFECYCLE_REMOVAL_INTENT = pendingName;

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
    || typeof value.worktreePath !== "string" || !isAbsolute(value.worktreePath) || value.worktreePath.length > 4096 || value.worktreePath.includes("\0")
    || (value.phase !== "sealed" && value.phase !== "preserved")
    || (value.phase === "sealed" && (value.receipt !== null || value.nativeStarted))
    || (value.receipt !== null && (typeof value.receipt !== "string" || !/^[a-f0-9]{64}$/.test(value.receipt)))) {
    throw new Error("Lifecycle removal intent has unknown identity or format.");
  }
  if (value.retention !== undefined) {
    const r = value.retention;
    if (!r || typeof r.ref !== "string" || r.ref.length > 512 || !r.ref || r.ref.startsWith("-")
      || r.ref.split("/").some(segment => !segment || segment.startsWith(".") || segment.includes("\\"))
      || typeof r.tip !== "string" || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(r.tip)
      || !["verified", "canceled", "external-card"].includes(r.mode)
      || typeof r.digest !== "string" || !/^[a-f0-9]{64}$/.test(r.digest)) {
      throw new Error("Invalid cleanup retention witness.");
    }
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
  if (value.registration !== undefined && (typeof value.registration?.path !== "string"
    || !isAbsolute(value.registration.path) || value.registration.path.includes("\0")
    || typeof value.registration.generation !== "string" || !/^\d+:\d+:\d+$/.test(value.registration.generation))) {
    throw new Error("Lifecycle removal intent has an invalid registration witness.");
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
  const bytes = `${JSON.stringify(intent)}\n`;
  if (Buffer.byteLength(bytes) > 4096) throw new Error("Lifecycle removal intent exceeds its byte bound.");
  await publishPrivateFile(common, pendingName, bytes);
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

/** Read-only marker check for status: undefined when absent or current. */
export async function inspectLifecycleWriterProtocol(common: string): Promise<string | undefined> {
  try {
    const path = await resolveContainedRepositoryPath(common, "apk-lifecycle-writer", "file");
    const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!info) return undefined;
    if (info.isFile() && info.nlink === 1 && info.size === Buffer.byteLength(writerProtocol) && await readFile(path, "utf8") === writerProtocol) return undefined;
    return `Lifecycle writer protocol marker is not ${writerProtocol.trim()}, so lifecycle writes are refused. Use the APK version selected for this repository and keep the marker.`;
  } catch (error: unknown) {
    return `Lifecycle writer protocol marker is unreadable (${error instanceof Error ? error.message : String(error)}).`;
  }
}

/** Marker-aware mutators must agree on the protocol before publishing. */
export async function requireLifecycleWriterProtocol(common: string): Promise<void> {
  const path = await resolveContainedRepositoryPath(common, "apk-lifecycle-writer", "file");
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  if (info && (!info.isFile() || info.nlink !== 1 || info.size !== Buffer.byteLength(writerProtocol)
    || await readFile(path, "utf8") !== writerProtocol)) {
    throw new Error(`Unsupported lifecycle writer protocol marker ${path} (${info.isFile() ? `${info.size} bytes` : "not a regular file"}). Retain the marker and use the APK build matching this repository's writer protocol. Older APK builds can ignore the marker and must be kept out of this repository.`);
  }
  if (!info) await publishPrivateFile(common, "apk-lifecycle-writer", writerProtocol);
}


export async function inspectNativeRemoval(intent: LifecycleRemovalIntent): Promise<string | undefined> {
  if (!intent.nativeStarted) return;
  if (!intent.nativeAttempt) return "native removal has no verifiable guardian identity";
  return inspectGuardianIdentities(intent.nativeAttempt.id, [intent.nativeAttempt.identity]);
}

export type LifecycleRemovalState =
  | "sealed" | "preserved" | "native-running" | "native-interrupted" | "native-unverifiable";

export interface LifecycleRemovalClassification {
  intent: LifecycleRemovalIntent;
  state: LifecycleRemovalState;
  detail: string;
  next: string;
}

/** Read-only classification shared by cleanup, status and attention. */
export async function classifyLifecycleRemoval(intent: LifecycleRemovalIntent): Promise<LifecycleRemovalClassification> {
  const resume = `apk workspaces cleanup ${intent.workspaceId} --apply`;
  if (!intent.nativeStarted) {
    return {
      intent, state: intent.phase,
      detail: intent.phase === "sealed"
        ? "writers in the target checkout are fenced; no lifecycle bytes were preserved yet"
        : "lifecycle bytes are preserved; native Git removal has not started",
      next: !intent.registration ? `the original registration witness is missing; ${resume} --rollback is available only if the original checkout, registration and lifecycle bytes remain intact`
        : !intent.retention ? `the retention witness is missing; inspect the checkout and use ${resume} --rollback only if intact`
        : intent.phase === "sealed" ? `${resume} (resume) or ${resume} --rollback if the original checkout and registration remain intact`
        : `${resume} (resume); rollback requires intact original checkout, registration and lifecycle bytes`,
    };
  }
  const uncertainty = await inspectNativeRemoval(intent);
  if (!uncertainty) {
    return { intent, state: "native-interrupted", detail: "the supervised native removal is no longer running",
      next: !intent.retention && intent.registration ? "retain the intent, receipt and residue for inspection. The retention witness is missing"
        : intent.registration ? `${resume} (verifies residue, then completes)`
        : "retain the intent, receipt and any residue; destructive recovery requires the original registration witness" };
  }
  if (/still (running|occupies|carries)/.test(uncertainty)) {
    return { intent, state: "native-running", detail: uncertainty, next: "wait for the running removal to finish, then inspect again" };
  }
  return { intent, state: "native-unverifiable", detail: uncertainty, next: "retain the checkout, intent and receipt. Cleanup stays fenced until the original guardian can be verified; an unverifiable attempt has no supported destructive recovery" };
}

/**
 * Reuse the 0357 GO handshake, with an argv command and common-dir receipt.
 * The guardian's lifetime is bound to this process through its control pipe:
 * an interrupted APK process ends the removal, and a running one is never cut
 * short by a wall-clock deadline (large or slow checkouts are legitimate).
 */
export async function runGuardedNativeRemoval(
  common: string, intent: LifecycleRemovalIntent, root: string, args: readonly string[], env: NodeJS.ProcessEnv,
  authorize: (admitted: LifecycleRemovalIntent, start: () => void) => Promise<void>,
): Promise<LifecycleRemovalIntent> {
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
  try {
    await new Promise<void>((resolve, reject) => {
      guardian.once("spawn", resolve);
      guardian.once("error", reject);
    });
    const identity = await captureGuardianIdentity(guardian.pid!);
    const admitted = { ...intent, nativeStarted: true, nativeAttempt: { id, identity } };
    await publishLifecycleRemovalIntent(common, admitted);
    // The guardian cannot start Git until this final check passes. Publishing
    // the attempt first also prevents an intervening journal publication from
    // hiding behind the intent write.
    let permitted = false;
    try {
      await authorize(admitted, () => {
        permitted = true;
        guardian.stdin?.write("G");
      });
    } catch (error: unknown) {
      if (!permitted) {
        guardian.stdin?.end();
        await closed;
        const current = await readLifecycleRemovalIntent(common);
        if (JSON.stringify(current) === JSON.stringify(admitted) && !await inspectNativeRemoval(admitted)) {
          await publishLifecycleRemovalIntent(common, intent);
        }
      }
      throw error;
    }
    await closed;
    const unsettled = await inspectNativeRemoval(admitted);
    if (unsettled) throw new Error(unsettled);
    const result = output ? JSON.parse(output) as { code?: number } : undefined;
    if (result?.code !== 0) throw new Error(diagnostic.trim() || "Guarded Git removal did not report success.");
    return admitted;
  } finally {
    guardian.stdin?.end();
  }
}
