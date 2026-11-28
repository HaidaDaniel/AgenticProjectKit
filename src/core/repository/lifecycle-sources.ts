import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

import { observedExecFile } from "../perf/index.js";

export const MAX_LIFECYCLE_WORKTREES = 32;
export const MAX_LIFECYCLE_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_LIFECYCLE_TOTAL_BYTES = 64 * 1024 * 1024;

export interface LifecycleSource {
  root: string;
  label: string;
  current: boolean;
}

export interface LifecycleTextFile {
  source: LifecycleSource;
  relativePath: string;
  content: string;
}

export interface LifecycleSourceDiscovery {
  sources: LifecycleSource[];
  diagnostics: string[];
}

export interface LifecycleSnapshot {
  readBytes(root: string, path: string): Promise<Buffer>;
}

function sourceLabel(path: string): string {
  return `worktree:${createHash("sha256").update(path).digest("hex").slice(0, 12)}`;
}

function parsePorcelainEntries(output: string, nul: boolean): string[][] {
  if (nul) {
    return output
      .split("\0\0")
      .map((entry) => entry.split("\0").filter((field) => field.length > 0))
      .filter((fields) => fields.length > 0);
  }
  return output
    .split(/\r?\n\r?\n/)
    .map((entry) => entry.split(/\r?\n/).filter((line) => line.length > 0))
    .filter((fields) => fields.length > 0);
}

async function readWorktreeRegistrations(
  rootDirectory: string,
): Promise<{ entries: string[][]; diagnostics: string[] }> {
  try {
    const result = await observedExecFile(
      "git",
      ["-C", rootDirectory, "worktree", "list", "--porcelain", "-z"],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    );
    return { entries: parsePorcelainEntries(String(result.stdout), true), diagnostics: [] };
  } catch (nulError: unknown) {
    try {
      const result = await observedExecFile(
        "git",
        ["-C", rootDirectory, "worktree", "list", "--porcelain"],
        { windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      );
      return { entries: parsePorcelainEntries(String(result.stdout), false), diagnostics: [] };
    } catch {
      const code = nulError && typeof nulError === "object" && "code" in nulError ? String(nulError.code) : "unknown";
      return {
        entries: [],
        diagnostics: [
          `Git worktree discovery is unavailable; lifecycle metadata is read from the current checkout only (${code}).`,
        ],
      };
    }
  }
}

export async function listLifecycleSources(rootDirectory: string): Promise<LifecycleSourceDiscovery> {
  const localRoot = resolve(rootDirectory);
  const diagnostics: string[] = [];
  const sources: LifecycleSource[] = [{ root: localRoot, label: "worktree:current", current: true }];
  const registrations = await readWorktreeRegistrations(localRoot);
  diagnostics.push(...registrations.diagnostics);
  if (registrations.entries.length === 0) {
    return { sources, diagnostics };
  }

  let currentReal: string;
  try {
    currentReal = await realpath(localRoot);
  } catch {
    currentReal = localRoot;
  }
  const seen = new Set<string>([currentReal]);

  for (const fields of registrations.entries) {
    const worktreeField = fields.find((field) => field.startsWith("worktree "));
    if (!worktreeField) continue;
    const declaredPath = worktreeField.slice("worktree ".length);
    if (!isAbsolute(declaredPath)) {
      diagnostics.push(`Skipped a Git worktree registration with a non-absolute path (${sourceLabel(declaredPath)}).`);
      continue;
    }
    let real: string;
    try {
      real = await realpath(declaredPath);
    } catch {
      diagnostics.push(`Skipped an unavailable Git worktree registration (${sourceLabel(declaredPath)}).`);
      continue;
    }
    if (seen.has(real)) continue;
    const agentic = join(real, ".agentic");
    try {
      const info = await lstat(agentic);
      if (info.isSymbolicLink()) {
        diagnostics.push(`Skipped linked worktree ${sourceLabel(real)}: its .agentic directory is a symbolic link.`);
        continue;
      }
      if (!info.isDirectory()) {
        diagnostics.push(`Skipped linked worktree ${sourceLabel(real)}: its .agentic path is not a directory.`);
        continue;
      }
    } catch {
      seen.add(real);
      if (sources.length >= MAX_LIFECYCLE_WORKTREES) {
        diagnostics.push(`Lifecycle metadata discovery stopped at the ${MAX_LIFECYCLE_WORKTREES}-worktree bound.`);
        break;
      }
      sources.push({ root: real, label: sourceLabel(real), current: false });
      continue;
    }
    seen.add(real);
    if (sources.length >= MAX_LIFECYCLE_WORKTREES) {
      diagnostics.push(`Lifecycle metadata discovery stopped at the ${MAX_LIFECYCLE_WORKTREES}-worktree bound.`);
      break;
    }
    sources.push({ root: real, label: sourceLabel(real), current: false });
  }

  return { sources, diagnostics };
}

async function readContainedText(
  root: string,
  relativePath: string,
): Promise<{ content?: string; diagnostic?: string }> {
  const path = join(root, relativePath);
  let info;
  try {
    info = await lstat(path);
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return {};
    }
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
    return { diagnostic: `Lifecycle metadata ${relativePath} is unreadable (${code}).` };
  }
  if (info.isSymbolicLink()) {
    return { diagnostic: `Lifecycle metadata ${relativePath} is a symbolic link and was refused.` };
  }
  if (!info.isFile()) {
    return { diagnostic: `Lifecycle metadata ${relativePath} is not a regular file and was refused.` };
  }
  if (info.size > MAX_LIFECYCLE_FILE_BYTES) {
    return { diagnostic: `Lifecycle metadata ${relativePath} exceeds the ${MAX_LIFECYCLE_FILE_BYTES}-byte safety bound.` };
  }
  try {
    return { content: await readFile(path, "utf8") };
  } catch (error: unknown) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
    return { diagnostic: `Lifecycle metadata ${relativePath} is unreadable (${code}).` };
  }
}

export async function readLifecycleTextFiles(
  rootDirectory: string,
  relativePath: string,
  snapshot?: LifecycleSnapshot,
): Promise<{ files: LifecycleTextFile[]; sources: LifecycleSource[]; diagnostics: string[] }> {
  const discovery = await listLifecycleSources(rootDirectory);
  const files: LifecycleTextFile[] = [];
  const diagnostics = [...discovery.diagnostics];
  let totalBytes = 0;
  for (const source of discovery.sources) {
    if (source.current) {
      // The invoking checkout is normally trusted for writes, but a symlinked
      // .agentic directory or journal could inject external records. Refuse it
      // with the same containment rule used for linked worktrees.
      const agentic = join(source.root, ".agentic");
      const agenticInfo = await lstat(agentic).catch((error: unknown) => {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
        throw error;
      });
      if (agenticInfo && (agenticInfo.isSymbolicLink() || !agenticInfo.isDirectory())) {
        throw new Error(`Lifecycle metadata directory .agentic in the current checkout is a symbolic link or non-directory and was refused.`);
      }
      const path = join(source.root, relativePath);
      let info;
      try {
        info = await lstat(path);
      } catch (error: unknown) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") continue;
        const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
        throw new Error(`Lifecycle metadata ${relativePath} is unreadable in the current checkout (${code}).`);
      }
      if (info.isSymbolicLink()) {
        throw new Error(`Lifecycle metadata ${relativePath} is a symbolic link in the current checkout and was refused.`);
      }
      if (!info.isFile()) {
        throw new Error(`Lifecycle metadata ${relativePath} is not a regular file in the current checkout and was refused.`);
      }
    }
    let content: string | undefined;
    if (source.current && snapshot) {
      const path = join(source.root, relativePath);
      let buffer: Buffer;
      try {
        buffer = await snapshot.readBytes(source.root, path);
      } catch (error: unknown) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") continue;
        throw error;
      }
      if (buffer.byteLength > MAX_LIFECYCLE_FILE_BYTES) {
        throw new Error(`Lifecycle metadata ${relativePath} exceeds the ${MAX_LIFECYCLE_FILE_BYTES}-byte safety bound.`);
      }
      content = buffer.toString("utf8");
    } else if (source.current) {
      const path = join(source.root, relativePath);
      try {
        content = await readFile(path, "utf8");
      } catch (error: unknown) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") continue;
        throw error;
      }
      if (Buffer.byteLength(content, "utf8") > MAX_LIFECYCLE_FILE_BYTES) {
        throw new Error(`Lifecycle metadata ${relativePath} exceeds the ${MAX_LIFECYCLE_FILE_BYTES}-byte safety bound.`);
      }
    } else {
      const read = await readContainedText(source.root, relativePath);
      if (read.diagnostic) {
        diagnostics.push(`${source.label}: ${read.diagnostic}`);
        continue;
      }
      content = read.content;
    }
    if (content === undefined) continue;
    totalBytes += Buffer.byteLength(content, "utf8");
    if (totalBytes > MAX_LIFECYCLE_TOTAL_BYTES) {
      diagnostics.push(`Lifecycle metadata discovery exceeded the ${MAX_LIFECYCLE_TOTAL_BYTES}-byte total safety bound.`);
      break;
    }
    files.push({ source, relativePath, content });
  }
  return { files, sources: discovery.sources, diagnostics };
}

export interface MergedLifecycleRecord<T> {
  record: T;
  source: LifecycleSource;
}

export async function readMergedLifecycleJsonl<T>(options: {
  rootDirectory: string;
  relativePath: string;
  parse: (value: unknown, lineNumber: number) => T;
  key: (record: T) => string;
  order: (record: T) => readonly [string, string];
  onConflict?: "error" | "prefer-current";
  jsonError?: (lineNumber: number, detail: string, current: boolean) => Error;
  snapshot?: LifecycleSnapshot;
  preserveSingleFileOrder?: boolean;
}): Promise<{ records: T[]; sources: LifecycleSource[]; diagnostics: string[] }> {
  const merged = await readLifecycleTextFiles(options.rootDirectory, options.relativePath, options.snapshot);
  const byKey = new Map<string, MergedLifecycleRecord<T>[]>();
  const diagnostics = [...merged.diagnostics];
  for (const file of merged.files) {
    for (const [index, line] of file.content.split("\n").entries()) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      let value: unknown;
      try {
        value = JSON.parse(trimmed);
      } catch (error: unknown) {
        const detail = error instanceof Error ? error.message : String(error);
        if (options.jsonError) throw options.jsonError(index + 1, detail, file.source.current);
        throw new Error(`${options.relativePath} line ${index + 1} in ${file.source.label} must be valid JSON (${detail}).`);
      }
      const record = options.parse(value, index + 1);
      const key = options.key(record);
      const group = byKey.get(key);
      if (!group) {
        byKey.set(key, [{ record, source: file.source }]);
        continue;
      }
      const sameSourceDuplicate = group.some((entry) => (
        entry.source.label === file.source.label && JSON.stringify(entry.record) === JSON.stringify(record)
      ));
      if (sameSourceDuplicate) {
        group.push({ record, source: file.source });
        continue;
      }
      const identicalAcrossSources = group.some((entry) => (
        entry.source.label !== file.source.label && JSON.stringify(entry.record) === JSON.stringify(record)
      ));
      if (identicalAcrossSources) continue;
      if (options.onConflict === "prefer-current") {
        const existingCurrent = group.some((entry) => entry.source.current);
        if (existingCurrent && !file.source.current) continue;
        if (file.source.current) {
          byKey.set(key, [{ record, source: file.source }]);
          continue;
        }
        group.push({ record, source: file.source });
        continue;
      }
      const first = group[0]!;
      throw new Error(
        `Lifecycle metadata conflict for ${key} between ${first.source.label} and ${file.source.label}; refusing ambiguous shared state.`,
      );
    }
  }
  const entries = [...byKey.values()].flat();
  if (!(options.preserveSingleFileOrder && merged.files.length <= 1)) {
    entries.sort((left, right) => {
      const leftOrder = options.order(left.record);
      const rightOrder = options.order(right.record);
      return leftOrder[0].localeCompare(rightOrder[0]) || leftOrder[1].localeCompare(rightOrder[1]);
    });
  }
  return { records: entries.map((entry) => entry.record), sources: merged.sources, diagnostics };
}

export async function readLifecycleDirectoryFiles(
  rootDirectory: string,
  relativeDirectory: string,
  extension: string,
): Promise<{ files: LifecycleTextFile[]; sources: LifecycleSource[]; diagnostics: string[] }> {
  const discovery = await listLifecycleSources(rootDirectory);
  const files: LifecycleTextFile[] = [];
  const diagnostics = [...discovery.diagnostics];
  for (const source of discovery.sources) {
    const directory = join(source.root, relativeDirectory);
    let entries;
    try {
      const info = await lstat(directory);
      if (info.isSymbolicLink()) {
        diagnostics.push(`${source.label}: lifecycle directory ${relativeDirectory} is a symbolic link and was refused.`);
        continue;
      }
      if (!info.isDirectory()) continue;
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error: unknown) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") continue;
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
      diagnostics.push(`${source.label}: lifecycle directory ${relativeDirectory} is unreadable (${code}).`);
      continue;
    }
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      if (!entry.isFile() || !entry.name.endsWith(extension)) continue;
      const relativePath = `${relativeDirectory}/${entry.name}`;
      const read = await readContainedText(source.root, relativePath);
      if (read.diagnostic) {
        diagnostics.push(`${source.label}: ${read.diagnostic}`);
        continue;
      }
      if (read.content === undefined) continue;
      files.push({ source, relativePath, content: read.content });
    }
  }
  return { files, sources: discovery.sources, diagnostics };
}
