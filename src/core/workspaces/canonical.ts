import { createHash } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, resolve } from "node:path";

import { observedExecFile } from "../perf/index.js";
import { parseGitWorktreePorcelain, type GitWorktreeEntry } from "./git-worktree.js";

export class UnsupportedWorkspaceLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedWorkspaceLayoutError";
  }
}

export interface CanonicalWorkspaceContext {
  /** Real path of the canonical primary checkout. */
  primaryRoot: string;
  /** Native registration path of the primary checkout (may be a symlinked form). */
  primaryRegisteredPath: string;
  commonDir: string;
  repositoryId: string;
  /** Canonical identity plus accepted legacy lexical identities for existing records. */
  repositoryIds: string[];
  worktrees: GitWorktreeEntry[];
}

function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizePathCase(value: string): string {
  return process.platform === "win32" ? value.toLowerCase() : value;
}

async function gitText(rootDirectory: string, args: readonly string[]): Promise<string> {
  return (await observedExecFile("git", [...args], {
    cwd: rootDirectory,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
  })).stdout.trim();
}

async function listWorktrees(rootDirectory: string): Promise<GitWorktreeEntry[]> {
  try {
    return parseGitWorktreePorcelain(
      await gitText(rootDirectory, ["worktree", "list", "--porcelain", "-z"]),
      true,
    );
  } catch {
    return parseGitWorktreePorcelain(
      await gitText(rootDirectory, ["worktree", "list", "--porcelain"]),
      false,
    );
  }
}

async function registeredEntry(
  worktrees: readonly GitWorktreeEntry[],
  primaryRoot: string,
): Promise<GitWorktreeEntry | undefined> {
  const target = normalizePathCase(primaryRoot);
  for (const entry of worktrees) {
    if (normalizePathCase(resolve(entry.path)) === target) return entry;
    try {
      if (normalizePathCase(await realpath(entry.path)) === target) return entry;
    } catch {
      // A missing registration cannot prove the primary checkout.
    }
  }
  return undefined;
}

/**
 * Resolve the one canonical primary checkout for a shared Git common store.
 *
 * The primary is the real parent directory of a common `.git` store whose
 * `--git-dir` equals `--git-common-dir`, whose `--show-toplevel` is itself, and
 * which is a live native worktree registration. Bare repositories, separate
 * git directories and ambiguous registrations fail closed; the first porcelain
 * entry is never assumed to be the primary checkout.
 */
export async function resolveCanonicalWorkspaceContext(
  rootDirectory: string,
): Promise<CanonicalWorkspaceContext> {
  let top: string;
  try {
    top = await realpath((await gitText(rootDirectory, ["rev-parse", "--show-toplevel"])));
  } catch {
    throw new UnsupportedWorkspaceLayoutError(
      "No worktree checkout is available (bare repository or outside Git).",
    );
  }

  let commonRaw: string;
  try {
    commonRaw = await gitText(rootDirectory, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  } catch {
    commonRaw = await gitText(rootDirectory, ["rev-parse", "--git-common-dir"]);
    if (!isAbsolute(commonRaw)) commonRaw = resolve(top, commonRaw);
  }
  const commonDir = await realpath(commonRaw).catch(() => {
    throw new UnsupportedWorkspaceLayoutError("The Git common directory is unreadable.");
  });
  if (basename(commonDir) !== ".git") {
    throw new UnsupportedWorkspaceLayoutError(
      `The Git common directory is not a primary .git store (${basename(commonDir)}); separate-git-dir layouts are unsupported.`,
    );
  }

  const primaryRoot = await realpath(dirname(commonDir)).catch(() => {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout directory is unreadable.");
  });
  let primaryStat;
  try {
    primaryStat = await stat(primaryRoot);
  } catch {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout directory is unreadable.");
  }
  if (!primaryStat.isDirectory()) {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout is not a directory.");
  }

  let primaryGitDir: string;
  let primaryCommon: string;
  let primaryTop: string;
  try {
    primaryGitDir = await realpath(await gitText(primaryRoot, ["rev-parse", "--path-format=absolute", "--git-dir"]));
    primaryCommon = await realpath(await gitText(primaryRoot, ["rev-parse", "--path-format=absolute", "--git-common-dir"]));
    primaryTop = await realpath(await gitText(primaryRoot, ["rev-parse", "--show-toplevel"]));
  } catch {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout Git identity is unreadable.");
  }
  if (normalizePathCase(primaryGitDir) !== normalizePathCase(commonDir)) {
    throw new UnsupportedWorkspaceLayoutError(
      "The resolved primary directory is a linked worktree or a separate Git directory, not the primary checkout.",
    );
  }
  if (normalizePathCase(primaryCommon) !== normalizePathCase(commonDir)) {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout common identity is inconsistent.");
  }
  if (normalizePathCase(primaryTop) !== normalizePathCase(primaryRoot)) {
    throw new UnsupportedWorkspaceLayoutError("The primary checkout top-level does not resolve to itself.");
  }

  const worktrees = await listWorktrees(primaryRoot);
  const entry = await registeredEntry(worktrees, primaryRoot);
  if (!entry) {
    throw new UnsupportedWorkspaceLayoutError(
      "The primary checkout has no native worktree registration; ownership cannot be proved.",
    );
  }
  if (entry.bare) {
    throw new UnsupportedWorkspaceLayoutError("The primary registration is bare.");
  }
  if (entry.prunable) {
    throw new UnsupportedWorkspaceLayoutError("The primary registration is prunable.");
  }

  const repositoryId = `repository:${hashText(normalizePathCase(primaryRoot))}`;
  const repositoryIds = new Set<string>([repositoryId]);
  repositoryIds.add(`repository:${hashText(normalizePathCase(resolve(entry.path)))}`);
  repositoryIds.add(`repository:${hashText(normalizePathCase(top))}`);

  return {
    primaryRoot,
    primaryRegisteredPath: entry.path,
    commonDir,
    repositoryId,
    repositoryIds: [...repositoryIds],
    worktrees,
  };
}
