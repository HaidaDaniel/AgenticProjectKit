import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, opendir, link, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { resolveContainedAgenticPath, resolveContainedRepositoryPath } from "../config/paths.js";
import { MAX_LIFECYCLE_FILE_BYTES, MAX_PRESERVED_PAYLOAD_BYTES } from "./lifecycle-limits.js";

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
export async function captureLifecycleSource(
  root: string,
  source: LifecyclePreservationSource,
  witness?: (path: string) => Promise<void>,
): Promise<LifecyclePreservationSnapshot> {
  for (const path of [".agentic", ".agentic/agents", ".agentic/runs", ".agentic/runs/verification-processes"]) {
    await witness?.(join(root, path));
  }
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
    await witness?.(path);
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

// Bound inventory work independently of the live worktree budget. Charge
// both the path bytes and a fixed cost for each directory entry.
const MAX_ARCHIVE_INVENTORY_BYTES = 1024 * 1024;
const MAX_PRESERVED_ENCODED_BYTES = 256 * 1024 * 1024;
const PRESERVED_FILE_PATTERNS = [
  /^\.agentic\/(?:evidence|task-baselines|task-recoveries|task-reconciliations|agents|runs|verification-runs)\.jsonl$/,
  /^\.agentic\/agents\/[a-z0-9][a-z0-9._-]*\.json$/i,
  /^\.agentic\/runs\/[a-z0-9][a-z0-9._-]*\.jsonl$/i,
  /^\.agentic\/runs\/verification-processes\/[a-f0-9]{64}\.jsonl$/,
] as const;
const HEX_DIGEST = /^[a-f0-9]{64}$/;

export interface PreservedLifecycleSnapshotSource {
  digest: string;
  label: string;
  source: LifecyclePreservationSource;
  /** Exact original UTF-8 lifecycle bytes keyed by contained relative path. */
  files: ReadonlyMap<string, string>;
}

function isSafePreservationText(value: unknown, pattern: RegExp, max = 200): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && pattern.test(value);
}

function validPreservationSource(value: unknown): value is LifecyclePreservationSource {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const source = value as Partial<LifecyclePreservationSource>;
  return isSafePreservationText(source.repositoryId, /^repository:[a-f0-9]{64}$/)
    && isSafePreservationText(source.workspaceId, /^[A-Za-z0-9][A-Za-z0-9._-]*$/)
    && isSafePreservationText(source.worktreeId, /^worktree:[a-f0-9]{64}$/)
    && isSafePreservationText(source.taskId, /^[A-Za-z0-9][A-Za-z0-9._-]*$/)
    && isSafePreservationText(source.branch, /^[^\s~^:?*[\\\]]{1,240}$/)
    && isSafePreservationText(source.registrationHead, /^[a-f0-9]{40,64}$/i);
}

/**
 * Validate one content-addressed preservation receipt. Returns only bytes that
 * match both their recorded size and SHA-256; invalid receipts are diagnosed
 * and excluded so a damaged archive cannot silently masquerade as evidence.
 */
/**
 * Normal layouts store the common directory as `<primary>/.git`, so the
 * path-derived repository identity used by workspace records can be checked.
 * An archive copied from another repository path is refused rather than
 * admitted as local authority.
 */
function repositoryIdentityForCommonDirectory(commonDirectory: string): string | undefined {
  if (basename(commonDirectory) !== ".git") return undefined;
  const root = dirname(commonDirectory);
  return `repository:${sha256(process.platform === "win32" ? root.toLowerCase() : root)}`;
}

async function readPreservedLifecycleSnapshot(
  commonDirectory: string,
  name: string,
  budget: { bytes: number; encoded: number; payloads: Map<string, string> },
  expectedRepositoryId?: string,
  witness?: (path: string) => Promise<void>,
): Promise<PreservedLifecycleSnapshotSource | undefined> {
  if (!HEX_DIGEST.test(name.replace(/\.json$/, ""))) throw new Error("Preserved lifecycle receipt has a non-canonical name.");
  const relativePath = `${PRESERVED_LIFECYCLE_DIRECTORY}/${name}`;
  const path = await resolveContainedRepositoryPath(commonDirectory, relativePath, "file");
  await witness?.(path);
  const named = await lstat(path, { bigint: true });
  if (!named.isFile() || named.nlink !== 1n || named.size > BigInt(MAX_ARCHIVE_BYTES)) {
    throw new Error("Preserved lifecycle receipt is not a bounded, regular, single-link file.");
  }
  if (typeof process.geteuid === "function" && (named.uid !== BigInt(process.geteuid()) || (named.mode & 0o7777n) !== 0o600n)) {
    throw new Error("Preserved lifecycle receipt is not an owner-private (0600) file owned by the invoking user.");
  }
  budget.encoded += Number(named.size);
  if (budget.encoded > MAX_PRESERVED_ENCODED_BYTES) {
    throw new Error("Preserved lifecycle receipts exceed the encoded byte bound.");
  }
  const fingerprint = (info: typeof named) => [info.dev, info.ino, info.mode, info.nlink,
    info.uid, info.size, info.mtimeNs, info.ctimeNs].join(":");
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  let raw: Buffer;
  try {
    const opened = await handle.stat({ bigint: true });
    if (fingerprint(opened) !== fingerprint(named)) {
      throw new Error("Preserved lifecycle receipt changed while opening.");
    }
    raw = Buffer.alloc(Number(opened.size) + 1);
    let offset = 0;
    while (offset < raw.length) {
      const { bytesRead } = await handle.read(raw, offset, raw.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (BigInt(offset) !== named.size || fingerprint(await handle.stat({ bigint: true })) !== fingerprint(named)
      || fingerprint(await lstat(path, { bigint: true })) !== fingerprint(named)) {
      throw new Error("Preserved lifecycle receipt changed while reading.");
    }
    raw = raw.subarray(0, offset);
  } finally {
    await handle.close();
  }
  const digest = basename(name, ".json");
  if (sha256(raw) !== digest) throw new Error("Preserved lifecycle receipt bytes do not match their content address.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw));
  } catch {
    throw new Error("Preserved lifecycle receipt is not valid UTF-8 JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Preserved lifecycle receipt is not an object.");
  const snapshot = parsed as Partial<LifecyclePreservationSnapshot>;
  if (snapshot.protocol !== PRESERVED_LIFECYCLE_PROTOCOL) throw new Error("Preserved lifecycle receipt uses an unsupported protocol version.");
  if (!validPreservationSource(snapshot.source)) throw new Error("Preserved lifecycle receipt has an invalid or missing source binding.");
  if (expectedRepositoryId !== undefined && snapshot.source.repositoryId !== expectedRepositoryId) {
    throw new Error("Preserved lifecycle receipt belongs to another repository identity.");
  }
  if (!Array.isArray(snapshot.files) || snapshot.files.length > MAX_PRESERVATION_FILES) {
    throw new Error("Preserved lifecycle receipt has an invalid file manifest.");
  }
  const files = new Map<string, string>();
  const newPayloads = new Map<string, string>();
  let total = 0;
  for (const entry of snapshot.files as unknown[]) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Preserved lifecycle receipt has an invalid file entry.");
    const file = entry as Partial<PreservedLifecycleFile>;
    if (typeof file.path !== "string" || files.has(file.path) || !PRESERVED_FILE_PATTERNS.some((pattern) => pattern.test(file.path!))) {
      throw new Error("Preserved lifecycle receipt contains an unexpected or duplicate path.");
    }
    if (typeof file.content !== "string" || typeof file.bytes !== "number" || !Number.isSafeInteger(file.bytes)
      || file.bytes < 0 || file.bytes > MAX_LIFECYCLE_FILE_BYTES || typeof file.sha256 !== "string" || !HEX_DIGEST.test(file.sha256)) {
      throw new Error("Preserved lifecycle receipt contains an invalid file identity.");
    }
    const bytes = Buffer.from(file.content, "utf8");
    if (bytes.length !== file.bytes || sha256(bytes) !== file.sha256) {
      throw new Error("Preserved lifecycle receipt file bytes do not match their recorded identity.");
    }
    total += bytes.length;
    if (total > MAX_PRESERVATION_BYTES || budget.bytes + total > MAX_PRESERVED_PAYLOAD_BYTES) {
      throw new Error("Preserved lifecycle receipts exceed the total byte bound.");
    }
    // Share validated equal payloads, never source membership. Require
    // exact equality even when a second receipt carries the same digest.
    const existing = budget.payloads.get(file.sha256) ?? newPayloads.get(file.sha256);
    if (existing !== undefined && existing !== file.content) {
      throw new Error("Preserved lifecycle content address is ambiguous.");
    }
    if (existing === undefined) newPayloads.set(file.sha256, file.content);
    files.set(file.path, existing ?? file.content);
  }
  for (const [hash, payload] of newPayloads) budget.payloads.set(hash, payload);
  budget.bytes += total;
  return {
    digest,
    label: `preserved:${digest.slice(0, 12)}`,
    source: snapshot.source,
    files,
  };
}

/**
 * Enumerate immutable preservation receipts under the Git common directory.
 * The caller must treat `complete: false` as missing authority, never as an
 * empty source set. Receipts are historical only: they can never authorize
 * signal delivery or cleanup.
 */
export async function readPreservedLifecycleSnapshots(
  commonDirectory: string,
  witness?: (path: string) => Promise<void>,
): Promise<{
  snapshots: PreservedLifecycleSnapshotSource[];
  complete: boolean;
  diagnostics: string[];
}> {
  const diagnostics: string[] = [];
  const directory = await resolveContainedRepositoryPath(commonDirectory, PRESERVED_LIFECYCLE_DIRECTORY);
  await witness?.(directory);
  const info = await lstat(directory, { bigint: true }).catch((error: unknown) => {
    if (missing(error)) return undefined;
    throw error;
  });
  if (!info) return { snapshots: [], complete: true, diagnostics };
  if (!info.isDirectory()) return { snapshots: [], complete: false, diagnostics: ["Preserved lifecycle storage is not a directory."] };
  const names: string[] = [];
  let inventoryBytes = 0;
  for await (const entry of await opendir(directory)) {
    inventoryBytes += 64 + Buffer.byteLength(entry.name);
    if (inventoryBytes > MAX_ARCHIVE_INVENTORY_BYTES) {
      return { snapshots: [], complete: false, diagnostics: ["Preserved lifecycle receipt inventory exceeds its byte and entry-work budget."] };
    }
    if (entry.name.startsWith(".")) continue;
    if (!entry.name.endsWith(".json")) {
      diagnostics.push("Preserved lifecycle storage contains an unexpected entry; it was not read.");
      continue;
    }
    names.push(entry.name);
  }
  names.sort();
  const snapshots: PreservedLifecycleSnapshotSource[] = [];
  const budget = { bytes: 0, encoded: 0, payloads: new Map<string, string>() };
  const expectedRepositoryId = repositoryIdentityForCommonDirectory(commonDirectory);
  for (const name of names) {
    if (budget.encoded > MAX_PRESERVED_ENCODED_BYTES) break;
    try {
      const snapshot = await readPreservedLifecycleSnapshot(commonDirectory, name, budget, expectedRepositoryId, witness);
      if (snapshot) snapshots.push(snapshot);
    } catch (error: unknown) {
      diagnostics.push(`Preserved lifecycle receipt ${name.slice(0, 64)} was refused: ${error instanceof Error ? error.message : String(error)}.`);
    }
  }
  const after = await lstat(directory, { bigint: true }).catch(() => undefined);
  if (!after || after.dev !== info.dev || after.ino !== info.ino
    || after.mtimeNs !== info.mtimeNs || after.ctimeNs !== info.ctimeNs) {
    diagnostics.push("Preservation receipt inventory changed while reading.");
  }
  // A damaged receipt is a missing authority, not an ignorable file.
  return { snapshots, complete: diagnostics.length === 0, diagnostics };
}

export async function publishLifecycleSnapshot(
  commonDirectory: string,
  bytes: Buffer,
  commit: (publish: () => Promise<void>) => Promise<void> = (publish) => publish(),
): Promise<{ path: string; reused: boolean }> {
  if (typeof process.geteuid !== "function" || process.platform === "win32") {
    throw new Error("Preservation apply is unavailable where APK cannot prove POSIX owner-private storage.");
  }
  const owner = BigInt(process.geteuid());
  const digest = lifecycleSnapshotDigest(bytes);
  const relativePath = `${PRESERVED_LIFECYCLE_DIRECTORY}/${digest}.json`;
  const directory = await resolveContainedRepositoryPath(commonDirectory, PRESERVED_LIFECYCLE_DIRECTORY);
  const inspectDirectory = async () => {
    await resolveContainedRepositoryPath(commonDirectory, PRESERVED_LIFECYCLE_DIRECTORY);
    const info = await lstat(directory, { bigint: true }).catch((error: unknown) => {
      if (missing(error)) return undefined;
      throw error;
    });
    if (!info) return undefined;
    if (!info.isDirectory() || info.uid !== owner || (info.mode & 0o7777n) !== 0o700n) {
      throw new Error("Preservation storage must be an owner-private (0700) directory owned by the invoking user.");
    }
    return info;
  };
  let bound = await inspectDirectory();
  const validate = async () => {
    const path = await resolveContainedRepositoryPath(commonDirectory, relativePath, "file");
    const current = await inspectDirectory();
    if (bound?.dev !== current?.dev || bound?.ino !== current?.ino) throw new Error("Preservation storage identity changed.");
    return path;
  };
  const path = await validate();
  let existing = await readExact(path, MAX_ARCHIVE_BYTES, validate, owner);
  let reused = existing !== undefined;
  if (!existing) {
    // Stage outside the archive inventory so staging cannot invalidate the
    // archive witness that authorizes publication.
    const stageRelative = `.apk-lifecycle-snapshot-${randomUUID()}.tmp`;
    const stage = await resolveContainedRepositoryPath(commonDirectory, stageRelative, "file");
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
      await commit(async () => {
        await validate();
        if (!bound) {
          await mkdir(directory, { mode: 0o700 });
          bound = await inspectDirectory();
          if (!bound) throw new Error("Preservation storage disappeared during publication.");
        }
        await resolveContainedRepositoryPath(commonDirectory, stageRelative, "file");
        await link(stage, path).catch((error: unknown) => {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
          reused = true;
        });
        // Readers only accept a single link at the final name.
        await unlink(stage);
      });
    } finally {
      await resolveContainedRepositoryPath(commonDirectory, stageRelative, "file");
      await unlink(stage).catch((error: unknown) => { if (!missing(error)) throw error; });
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
