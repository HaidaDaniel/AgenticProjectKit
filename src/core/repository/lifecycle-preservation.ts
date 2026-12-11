import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, opendir, link, unlink } from "node:fs/promises";
import { resolveContainedAgenticPath, resolveContainedRepositoryPath } from "../config/paths.js";
import { MAX_LIFECYCLE_FILE_BYTES } from "./lifecycle-sources.js";

export const PRESERVED_LIFECYCLE_DIRECTORY = "apk-lifecycle-preservation";
export const PRESERVED_LIFECYCLE_PROTOCOL = "apk-lifecycle-preservation-v1";
const MAX_PRESERVATION_BYTES = 16 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_PRESERVATION_FILES = 2048;
const JOURNALS = [
  "evidence.jsonl", "task-baselines.jsonl", "task-recoveries.jsonl",
  "task-reconciliations.jsonl", "agents.jsonl", "runs.jsonl", "verification-runs.jsonl",
] as const;

export interface PreservedLifecycleFile {
  path: string;
  bytes: number;
  sha256: string;
  /** Original UTF-8 bytes, including line boundaries; never reserialize records. */
  content: string;
}

export interface LifecyclePreservationSource {
  repositoryId: string;
  workspaceId: string;
  worktreeId: string;
  taskId: string;
  branch: string;
  registrationHead: string;
}

export interface LifecyclePreservationSnapshot {
  protocol: typeof PRESERVED_LIFECYCLE_PROTOCOL;
  source: LifecyclePreservationSource;
  files: PreservedLifecycleFile[];
}

function sha256(bytes: string | Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

/** Inspect via the same FD used to read, and reject link/rename/append races. */
async function readExact(path: string, max: number, assertPath: () => Promise<unknown>, privateOwner?: bigint): Promise<Buffer | undefined> {
  await assertPath();
  const named = await lstat(path, { bigint: true }).catch((error: unknown) => {
    if (missing(error)) return undefined;
    throw error;
  });
  if (!named) return undefined;
  if (!named.isFile() || named.nlink !== 1n || named.size > BigInt(max)) {
    throw new Error("Lifecycle snapshot input is not a bounded, regular, single-link file.");
  }
  if (privateOwner !== undefined && (named.uid !== privateOwner || (named.mode & 0o7777n) !== 0o600n)) {
    throw new Error("Preservation receipt must be an owner-private (0600) file owned by the invoking user.");
  }
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  const fingerprint = (info: typeof named) => [info.dev, info.ino, info.nlink, info.mode, info.uid, info.gid, info.size, info.mtimeNs, info.ctimeNs].join(":");
  try {
    const opened = await file.stat({ bigint: true });
    if (fingerprint(opened) !== fingerprint(named)) throw new Error("Lifecycle snapshot input changed while opening.");
    const result = Buffer.alloc(Number(opened.size) + 1);
    let offset = 0;
    while (offset < result.length) {
      const { bytesRead } = await file.read(result, offset, result.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    await assertPath();
    if (BigInt(offset) !== named.size
      || fingerprint(await file.stat({ bigint: true })) !== fingerprint(named)
      || fingerprint(await lstat(path, { bigint: true })) !== fingerprint(named)) {
      throw new Error("Lifecycle snapshot input changed while reading.");
    }
    return result.subarray(0, offset);
  } finally {
    await file.close();
  }
}

async function shardNames(root: string, relativePath: string, accept: RegExp, allowedOther: Set<string>): Promise<string[]> {
  const directory = await resolveContainedAgenticPath(root, relativePath, "directory");
  const info = await lstat(directory, { bigint: true }).catch((error: unknown) => {
    if (missing(error)) return undefined;
    throw error;
  });
  if (!info) return [];
  const names: string[] = [];
  let visited = 0;
  for await (const entry of await opendir(directory)) {
    if (++visited > MAX_PRESERVATION_FILES) throw new Error(`Lifecycle shard inventory at ${relativePath} exceeds its bound.`);
    if (allowedOther.has(entry.name)) {
      if (entry.name === "verification-processes" ? !entry.isDirectory() : !entry.isFile()) {
        throw new Error(`Unexpected entry type at ${relativePath}/${entry.name}.`);
      }
      continue;
    }
    if (!entry.isFile() || !accept.test(entry.name)) throw new Error(`Unknown lifecycle shard at ${relativePath}/${JSON.stringify(entry.name)}.`);
    names.push(`${relativePath}/${entry.name}`);
  }
  const closing = await lstat(directory, { bigint: true });
  if (closing.dev !== info.dev || closing.ino !== info.ino || closing.mtimeNs !== info.mtimeNs || closing.ctimeNs !== info.ctimeNs) {
    throw new Error(`Lifecycle shard inventory at ${relativePath} changed while reading.`);
  }
  return names;
}

/** Capture one virtual source; historical readers must retain this boundary. */
export async function captureLifecycleSource(root: string, source: LifecyclePreservationSource): Promise<LifecyclePreservationSnapshot> {
  const names = [
    ...JOURNALS.map((name) => `.agentic/${name}`),
    ...await shardNames(root, ".agentic/agents", /^[a-z0-9][a-z0-9._-]*\.json$/i, new Set([".gitkeep"])),
    ...await shardNames(root, ".agentic/runs", /^[a-z0-9][a-z0-9._-]*\.jsonl$/i, new Set([".gitkeep", "verification-processes"])),
    ...await shardNames(root, ".agentic/runs/verification-processes", /^[a-f0-9]{64}\.jsonl$/, new Set()),
  ].sort();
  if (names.length > MAX_PRESERVATION_FILES) throw new Error("Lifecycle snapshot has too many files.");
  const files: PreservedLifecycleFile[] = [];
  let total = 0;
  for (const name of names) {
    const validate = () => resolveContainedAgenticPath(root, name);
    const path = await validate();
    const data = await readExact(path, MAX_LIFECYCLE_FILE_BYTES, validate);
    if (!data) {
      if (name.startsWith(".agentic/agents/") || name.startsWith(".agentic/runs/")) throw new Error("Lifecycle shard disappeared during capture.");
      continue;
    }
    total += data.length;
    if (total > MAX_PRESERVATION_BYTES) throw new Error("Lifecycle snapshot exceeds the total byte bound.");
    // Fatal decoding plus an explicit round trip preserves BOM and all raw bytes.
    const content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
    files.push({ path: name, bytes: data.length, sha256: sha256(data), content });
  }
  return { protocol: PRESERVED_LIFECYCLE_PROTOCOL, source, files };
}

export function serializePreservedLifecycle(snapshot: LifecyclePreservationSnapshot): Buffer {
  const bytes = Buffer.from(`${JSON.stringify(snapshot)}\n`);
  if (bytes.length > MAX_ARCHIVE_BYTES) throw new Error("Serialized lifecycle snapshot exceeds the archive byte bound.");
  return bytes;
}

/** One receipt is the immutable, content-addressed source and its manifest. */
export function lifecycleSnapshotDigest(bytes: Buffer): string {
  return sha256(bytes);
}

async function syncDirectory(path: string): Promise<void> {
  if (process.platform === "win32") return;
  const fd = await open(path, constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | (constants.O_NOFOLLOW ?? 0));
  try { await fd.sync(); } finally { await fd.close(); }
}

export async function publishLifecycleSnapshot(commonDirectory: string, bytes: Buffer): Promise<{ path: string; reused: boolean }> {
  if (typeof process.geteuid !== "function" || process.platform === "win32") {
    throw new Error("Preservation apply is unavailable where APK cannot prove POSIX owner-private storage.");
  }
  const owner = BigInt(process.geteuid());
  const digest = lifecycleSnapshotDigest(bytes);
  const relativePath = `${PRESERVED_LIFECYCLE_DIRECTORY}/${digest}.json`;
  const directory = await resolveContainedRepositoryPath(commonDirectory, PRESERVED_LIFECYCLE_DIRECTORY);
  await mkdir(directory, { mode: 0o700 }).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  });
  const inspectDirectory = async () => {
    await resolveContainedRepositoryPath(commonDirectory, PRESERVED_LIFECYCLE_DIRECTORY);
    const info = await lstat(directory, { bigint: true });
    if (!info.isDirectory() || info.uid !== owner || (info.mode & 0o7777n) !== 0o700n) {
      throw new Error("Preservation storage must be an owner-private (0700) directory owned by the invoking user.");
    }
    return info;
  };
  const bound = await inspectDirectory();
  const validate = async (relative = relativePath) => {
    const path = await resolveContainedRepositoryPath(commonDirectory, relative, "file");
    const current = await inspectDirectory();
    if (bound.dev !== current.dev || bound.ino !== current.ino) throw new Error("Preservation storage identity changed.");
    return path;
  };
  const path = await validate();
  let existing = await readExact(path, MAX_ARCHIVE_BYTES, validate, owner);
  let reused = existing !== undefined;
  if (!existing) {
    const stageRelative = `${PRESERVED_LIFECYCLE_DIRECTORY}/.snapshot-${randomUUID()}.tmp`;
    const stage = await validate(stageRelative);
    const fd = await open(stage, "wx", 0o600);
    try {
      try {
        const info = await fd.stat({ bigint: true });
        if (!info.isFile() || info.nlink !== 1n || info.uid !== owner || (info.mode & 0o7777n) !== 0o600n) {
          throw new Error("Preservation staging file is not a private regular file owned by the invoking user.");
        }
        await fd.writeFile(bytes);
        await fd.sync();
      } finally {
        await fd.close();
      }
      await validate();
      await validate(stageRelative);
      // Same-directory exclusive hard link: no replacement of an existing receipt.
      // The final receipt is never accepted while an unknown alias remains.
      await link(stage, path).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        reused = true;
      });
    } finally {
      await validate(stageRelative);
      await unlink(stage);
    }
    existing = await readExact(path, MAX_ARCHIVE_BYTES, validate, owner);
  }
  if (!existing?.equals(bytes)) throw new Error("Published lifecycle snapshot bytes do not match; existing data was not replaced.");
  await validate();
  await syncDirectory(directory);
  await syncDirectory(commonDirectory);
  await validate();
  return { path, reused };
}
