import { spawnSync } from "node:child_process";
import { devNull } from "node:os";
import { realpathSync } from "node:fs";
import { performance } from "node:perf_hooks";

import { lifecycleGitArgs, lifecycleGitEnvironment } from "../repository/lifecycle-sources.js";

export class CollaborationError extends Error {}

export function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new CollaborationError(message);
}

export function decode(bytes: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new CollaborationError("Invalid UTF-8 in collaboration data.");
  }
}

export const COMMIT = /^[0-9a-f]{40}$/;
export interface BlobEntry { path: string; oid: string; bytes: number }

// Only local object reads. All Git parameters are separate arguments and all
// paths are literal. Disable partial clone transport even on older Git.
export function localGit(root: string) {
  const deadline = performance.now() + 10_000;
  return (args: string[], input?: string, maxBuffer = 256 * 1024): Buffer => {
    const timeout = Math.ceil(deadline - performance.now());
    requireValid(timeout > 0, "Collaboration read timed out.");
    const result = spawnSync("git", lifecycleGitArgs(["--literal-pathspecs", ...args]), {
      cwd: root, input, timeout: Math.min(3000, timeout), maxBuffer, windowsHide: true,
      env: { ...lifecycleGitEnvironment(true, false), GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_SYSTEM: devNull,
        GIT_CONFIG_NOSYSTEM: "1", GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0" },
    });
    requireValid(!result.error && result.status === 0 && !result.stderr.length,
      "Local Git data unavailable, incomplete or over budget.");
    return result.stdout;
  };
}

type Reader = ReturnType<typeof localGit>;

export function pinnedRef(root: string, ref: string, expected: string) {
  const git = localGit(root);
  requireValid(ref.length <= 200 && /^refs\/(?:heads|remotes)\/[A-Za-z0-9._/-]+$/.test(ref)
    && COMMIT.test(expected), "Use a full local branch or tracking ref and expected 40-character commit.");
  git(["check-ref-format", ref]);
  requireValid(decode(git(["rev-parse", "--show-toplevel"])) === realpathSync(root) + "\n",
    "Run from the repository root.");
  function checkTip() {
    const fields = decode(git(["for-each-ref", "--count=2",
      "--format=%(refname)%00%(objectname)%00%(objecttype)%00%(symref)%00%(tree)%00%(committerdate:unix)", ref])).split("\0");
    requireValid(fields.length === 6 && fields[0] === ref && fields[1] === expected &&
      fields[2] === "commit" && !fields[3] && COMMIT.test(fields[4]) && /^\d+\n$/.test(fields[5]),
    "Missing, symbolic or changed ref. Inspect its exact local tip.");
    return { rootTree: fields[4], timestamp: Number(fields[5]) * 1000 };
  }
  const { rootTree, timestamp } = checkTip();
  requireValid(Number.isFinite(new Date(timestamp).getTime()), "Invalid Git timestamp.");
  const source = {
    ref, commit: expected, committedAt: new Date(timestamp).toISOString(),
    ageSeconds: Math.floor((Date.now() - timestamp) / 1000), remoteFreshness: "unknown",
  };
  return { git, rootTree, source, checkTip };
}

// ls-tree normalizes modes and may descend into a commit referenced as a
// directory. Inspect the actual tree object and preserve its exact modes.
function treeEntries(git: Reader, oid: string) {
  const data = git(["cat-file", "--batch"], oid + "\n");
  const start = data.indexOf(10) + 1;
  requireValid(start > 0 && data.at(-1) === 10 &&
    data.subarray(0, start).equals(Buffer.from(`${oid} tree ${data.length - start - 1}\n`)), "Expected a regular Git tree.");
  const entries = new Map<string, { mode: string; oid: string }>();
  let previous: Buffer | undefined;
  for (let pos = start; pos < data.length - 1;) {
    const end = data.indexOf(0, pos);
    requireValid(end > pos && end + 21 < data.length && end - pos <= 263 && entries.size < 4096, "Malformed Git tree.");
    const raw = decode(data.subarray(pos, end));
    const match = /^(40000|100644|100755|120000|160000) ([^/]+)$/.exec(raw);
    requireValid(match && ![".", "..", ".git"].includes(match[2].toLowerCase()) && !entries.has(match[2]),
      "Unsafe or duplicate Git tree entry.");
    const [, mode, name] = match;
    const order = Buffer.from(mode === "40000" ? name + "/" : name);
    requireValid(!previous || previous.compare(order) < 0, "Unordered Git tree.");
    previous = order;
    entries.set(name, { mode, oid: data.subarray(end + 1, end + 21).toString("hex") });
    pos = end + 21;
  }
  return entries;
}

export const COLLABORATION_DIRECTORY_ENTRY_LIMIT = 128;
export const COLLABORATION_BLOB_LIMIT = 128;
export const COLLABORATION_BYTE_LIMIT = 1024 * 1024;

export interface CollaborationDirectoryDiagnostic {
  code: "unsupported-directory" | "malformed-tree" | "count-limit" | "nested-directory" | "unsupported-file-mode" | "unsupported-filename" | "object-unavailable" | "invalid-utf8";
  path: string;
  reason: string;
}

export function inspectDirectoryEntries(
  git: Reader,
  rootTree: string,
  directory: string,
): { entries: BlobEntry[]; diagnostics: CollaborationDirectoryDiagnostic[]; complete: boolean } {
  const diagnostics: CollaborationDirectoryDiagnostic[] = [];
  const parts = directory.split("/");
  if (parts.length > 12 || directory.length > 240 || parts.some(part =>
    !/^[a-zA-Z0-9_.-]+$/.test(part) && ![".", "..", ".git"].includes(part.toLowerCase()))) {
    return { entries: [], diagnostics: [{ code: "unsupported-directory", path: directory.slice(0, 240), reason: "Unsupported collaboration directory." }], complete: false };
  }
  if (parts.some((part) => !/^[a-zA-Z0-9_.-]+$/.test(part) || [".", "..", ".git"].includes(part.toLowerCase()))) {
    return { entries: [], diagnostics: [{ code: "unsupported-directory", path: directory.slice(0, 240), reason: "Unsupported collaboration directory." }], complete: false };
  }
  let tree = rootTree;
  try {
    for (const part of parts) {
      const entry = treeEntries(git, tree).get(part);
      if (!entry) return { entries: [], diagnostics, complete: true };
      if (entry.mode !== "40000") {
        return { entries: [], diagnostics: [{ code: "nested-directory", path: directory.slice(0, 240), reason: "Expected a directory at this collection path." }], complete: false };
      }
      tree = entry.oid;
    }
    const entries = [...treeEntries(git, tree)];
    if (entries.length > COLLABORATION_DIRECTORY_ENTRY_LIMIT) {
      diagnostics.push({ code: "count-limit", path: directory.slice(0, 240), reason: `Collection directory exceeds ${COLLABORATION_DIRECTORY_ENTRY_LIMIT} entries.` });
      return { entries: [], diagnostics, complete: false };
    }
    if (entries.length === 0) return { entries: [], diagnostics, complete: true };
    const blobs: BlobEntry[] = [];
    for (const [name, entry] of entries) {
      const path = `${directory}/${name}`;
      if (entry.mode === "40000") {
        diagnostics.push({ code: "nested-directory", path: path.slice(0, 240), reason: "Nested directories are unsupported; use flat curated cards." });
        continue;
      }
      if (entry.mode !== "100644") {
        diagnostics.push({ code: "unsupported-file-mode", path: path.slice(0, 240), reason: "Only regular non-executable Markdown files are supported." });
        continue;
      }
      if (!/^[a-z0-9][a-z0-9.-]{0,95}$/.test(name)) {
        diagnostics.push({ code: "unsupported-filename", path: path.slice(0, 240), reason: "Unsupported card filename; use a lowercase flat filename." });
        continue;
      }
      blobs.push({ path, oid: entry.oid, bytes: 0 });
    }
    if (blobs.length === 0) return { entries: [], diagnostics, complete: diagnostics.every((entry) => entry.code !== "object-unavailable") };
    let sizes: string[];
    try {
      sizes = decode(git(["cat-file", "--batch-check"], blobs.map((entry) => entry.oid + "\n").join(""))).split("\n");
    } catch {
      diagnostics.push({ code: "object-unavailable", path: directory.slice(0, 240), reason: "Local Git object data is unavailable or incomplete." });
      return { entries: [], diagnostics, complete: false };
    }
    if (sizes.pop() !== "" || sizes.length !== blobs.length) {
      diagnostics.push({ code: "object-unavailable", path: directory.slice(0, 240), reason: "Incomplete object list." });
      return { entries: [], diagnostics, complete: false };
    }
    for (const [index, blob] of blobs.entries()) {
      const header = sizes[index]?.split(" ") ?? [];
      if (header.length !== 3 || header[0] !== blob.oid || header[1] !== "blob" || !/^\d+$/.test(header[2] ?? "")) {
        diagnostics.push({ code: "object-unavailable", path: blob.path.slice(0, 240), reason: "Expected a local regular-file blob." });
        return { entries: [], diagnostics, complete: false };
      }
      blob.bytes = Number(header[2]);
    }
    return { entries: blobs, diagnostics, complete: true };
  } catch (error: unknown) {
    const message = error instanceof Error && /UTF-8/.test(error.message) ? "Invalid UTF-8 in Git tree entry." : "Malformed, oversized or unavailable Git tree.";
    diagnostics.push({ code: /UTF-8/.test(message) ? "invalid-utf8" : "malformed-tree", path: directory.slice(0, 240), reason: message });
    return { entries: [], diagnostics, complete: false };
  }
}

export function directoryEntries(git: Reader, rootTree: string, directory: string): BlobEntry[] {
  const parts = directory.split("/");
  requireValid(parts.length <= 12 && directory.length <= 240 && parts.every(part =>
    /^[a-zA-Z0-9_.-]+$/.test(part) && ![".", "..", ".git"].includes(part.toLowerCase())),
  "Unsupported collaboration directory.");
  let tree = rootTree;
  for (const part of parts) {
    const entry = treeEntries(git, tree).get(part);
    if (!entry) return [];
    requireValid(entry.mode === "40000", "Expected a directory.");
    tree = entry.oid;
  }
  const entries = [...treeEntries(git, tree)];
  requireValid(entries.length <= 128, "Oversized directory.");
  if (!entries.length) return [];
  for (const [name, entry] of entries) {
    requireValid(entry.mode === "100644" && /^[a-z0-9][a-z0-9.-]{0,95}$/.test(name),
      "Unexpected file, link or nested tree in collaboration directory.");
  }
  const sizes = decode(git(["cat-file", "--batch-check"], entries.map(([, e]) => e.oid + "\n").join(""))).split("\n");
  requireValid(sizes.pop() === "" && sizes.length === entries.length, "Incomplete object list.");
  return entries.map(([name, { oid }], i) => {
    const header = sizes[i].split(" ");
    requireValid(header.length === 3 && header[0] === oid && header[1] === "blob" && /^\d+$/.test(header[2]),
      "Expected a local blob.");
    return { path: directory + "/" + name, oid, bytes: Number(header[2]) };
  });
}

export function readBlobs(git: Reader, entries: BlobEntry[]): string[] {
  if (!entries.length) return [];
  const bytes = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  requireValid(entries.length <= 128 && bytes <= 1024 * 1024, "Collaboration input exceeds the shared budget.");
  const data = git(["cat-file", "--batch"], entries.map(entry => entry.oid + "\n").join(""), bytes + entries.length * 96);
  let offset = 0;
  const values = entries.map(({ oid, bytes: size }) => {
    const header = Buffer.from(`${oid} blob ${size}\n`);
    requireValid(data.subarray(offset, offset + header.length).equals(header), "Unexpected Git object.");
    offset += header.length;
    const text = decode(data.subarray(offset, offset + size));
    offset += size;
    requireValid(data[offset++] === 10, "Truncated Git blob.");
    return text;
  });
  requireValid(offset === data.length, "Unexpected Git batch response.");
  return values;
}
