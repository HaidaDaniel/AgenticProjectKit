import { spawnSync } from "node:child_process";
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
      env: { ...lifecycleGitEnvironment(true, false), GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0" },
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
      "--format=%(refname)%00%(objectname)%00%(objecttype)%00%(symref)%00%(committerdate:unix)", ref])).split("\0");
    requireValid(fields.length === 5 && fields[0] === ref && fields[1] === expected &&
      fields[2] === "commit" && !fields[3] && /^\d+\n$/.test(fields[4]),
    "Missing, symbolic or changed ref. Inspect its exact local tip.");
    return Number(fields[4]) * 1000;
  }
  const timestamp = checkTip();
  requireValid(Number.isFinite(new Date(timestamp).getTime()), "Invalid Git timestamp.");
  const source = {
    ref, commit: expected, committedAt: new Date(timestamp).toISOString(),
    ageSeconds: Math.floor((Date.now() - timestamp) / 1000), remoteFreshness: "unknown",
  };
  return { git, source, checkTip };
}

// Walk the directory chain explicitly. A link in place of a parent must not
// look like an empty search result.
export function directoryEntries(git: Reader, commit: string, directory: string): BlobEntry[] {
  const parts = directory.split("/");
  requireValid(parts.length <= 12 && directory.length <= 240 && parts.every(part =>
    /^[a-zA-Z0-9_.-]+$/.test(part) && ![".", "..", ".git"].includes(part.toLowerCase())),
  "Unsupported collaboration directory.");
  let tree = commit;
  for (const part of parts) {
    const entry = decode(git(["ls-tree", "-z", tree, "--", part]));
    if (!entry) return [];
    const match = /^040000 tree ([a-f0-9]{40})\t([^\0]+)\0$/.exec(entry);
    requireValid(match && match[2] === part, "Expected a regular Git tree.");
    tree = match[1];
  }
  const entries = decode(git(["ls-tree", "-zl", tree])).split("\0");
  requireValid(entries.pop() === "" && entries.length <= 128, "Incomplete or oversized directory.");
  return entries.map(entry => {
    const match = /^100644 blob ([a-f0-9]{40}) +(\d+)\t([a-z0-9][a-z0-9.-]{0,95})$/.exec(entry);
    requireValid(match, "Unexpected file, link or nested tree in collaboration directory.");
    return { path: directory + "/" + match[3], oid: match[1], bytes: Number(match[2]) };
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
