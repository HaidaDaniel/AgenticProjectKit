import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { devNull } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

import { observedExecFile } from "../perf/index.js";
import { resolveContainedAgenticPath } from "../config/paths.js";
import { PRESERVED_LIFECYCLE_DIRECTORY, readPreservedLifecycleSnapshots } from "./lifecycle-preservation.js";
import { classifyLifecycleRemoval, inspectLifecycleWriterProtocol, LIFECYCLE_REMOVAL_INTENT, readLifecycleRemovalIntent, type LifecycleRemovalIntent } from "./lifecycle-removal.js";
import { MAX_LIFECYCLE_FILE_BYTES, MAX_LIFECYCLE_TOTAL_BYTES, MAX_PRESERVED_PAYLOAD_BYTES } from "./lifecycle-limits.js";
export { MAX_LIFECYCLE_FILE_BYTES, MAX_LIFECYCLE_TOTAL_BYTES } from "./lifecycle-limits.js";

/** Normal operating bound for live lifecycle sources (unchanged since v0.6.5). */
export const MAX_LIFECYCLE_WORKTREES = 32;
/**
 * Hard bound for operations that reduce the worktree count (cleanup and
 * preservation). Exceeding the operating bound must not forbid its own
 * remedy; coverage stays complete and the byte budgets still apply.
 */
export const MAX_LIFECYCLE_RECOVERY_WORKTREES = 128;

const recoveryBudget = new AsyncLocalStorage<boolean>();

/** Run a count-reducing operation under the recovery source bound. */
export function withLifecycleRecoveryBudget<T>(run: () => Promise<T>): Promise<T> {
  return recoveryBudget.run(true, run);
}

function liveSourceBound(): number {
  return recoveryBudget.getStore() ? MAX_LIFECYCLE_RECOVERY_WORKTREES : MAX_LIFECYCLE_WORKTREES;
}

function sourceBoundDiagnostic(bound: number): string {
  return bound === MAX_LIFECYCLE_WORKTREES
    ? `Lifecycle metadata discovery stopped at the ${bound}-worktree bound. APK cleanup requires at most ${MAX_LIFECYCLE_RECOVERY_WORKTREES} live worktrees and complete authority. Reduce excess non-APK registrations through their owning workflows.`
    : `Lifecycle metadata discovery stopped at the ${bound}-worktree recovery bound; remove non-APK worktrees with git worktree remove before APK cleanup.`;
}

const MAX_LIFECYCLE_DIRECTORY_ENTRIES = 8192;

/** Read the checkout selected by APK, without inheriting a caller's alternate Git view. */
export function lifecycleGitEnvironment(probeNativeHistory = false, useCallerIndex = true): NodeJS.ProcessEnv {
  const userConfig = /^GIT_CONFIG_(GLOBAL|SYSTEM|NOSYSTEM)$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key) || userConfig.test(key)));
  return {
    ...env,
    ...(useCallerIndex && process.env.GIT_INDEX_FILE !== undefined ? { GIT_INDEX_FILE: process.env.GIT_INDEX_FILE } : {}),
    GIT_GRAFT_FILE: devNull,
    ...(probeNativeHistory ? {} : { GIT_SHALLOW_FILE: devNull }),
    GIT_NO_LAZY_FETCH: "1",
    GIT_OPTIONAL_LOCKS: "0",
  };
}

export function lifecycleGitArgs(args: readonly string[]): string[] {
  return [
    "--no-replace-objects", "-c", "advice.graftFileDeprecated=false", "-c", "core.fsmonitor=false",
    "-c", "core.trustctime=true", "-c", "core.checkStat=default", ...args,
  ];
}

export function rejectGitAuthorityOverrides(allowWitnessedIndex = false): void {
  const unsupported = /^GIT_(?:DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|GRAFT_FILE|SHALLOW_FILE|REPLACE_REF_BASE|QUARANTINE_PATH|CEILING_DIRECTORIES|DISCOVERY_ACROSS_FILESYSTEM|CONFIG(?:_COUNT|_PARAMETERS|_KEY_\d+|_VALUE_\d+)?)$/i;
  const key = Object.keys(process.env).find((name) => (
    unsupported.test(name) && process.env[name] !== undefined
    && !(allowWitnessedIndex && name.toUpperCase() === "GIT_INDEX_FILE")
  ));
  if (key) throw new Error(`APK cannot establish lifecycle authority while ${key} overrides the checkout's Git view.`);
}

export async function assertLifecycleCheckoutRoot(rootDirectory: string, topLevel: string): Promise<void> {
  if (!topLevel || await realpath(topLevel) !== await realpath(rootDirectory)) {
    throw new Error("Git worktree root differs from the checkout selected by APK; lifecycle authority fails closed.");
  }
}

export async function requireLifecycleCheckoutRoot(
  rootDirectory: string,
  { allowNonGit = false, allowWitnessedIndex = false } = {},
): Promise<boolean> {
  rejectGitAuthorityOverrides(allowWitnessedIndex);
  const { stdout } = await observedExecFile("git", lifecycleGitArgs(["rev-parse", "--show-toplevel"]), {
    cwd: rootDirectory, env: lifecycleGitEnvironment(), windowsHide: true,
  }).catch(async (error: unknown) => {
    const stderr = (error as { stderr?: string })?.stderr;
    const noRepository = (typeof stderr === "string" && /not a git repository/i.test(stderr))
      || (error as NodeJS.ErrnoException)?.code === "ENOENT";
    if (allowNonGit && noRepository && !(await gitMetadataExists(rootDirectory))) {
      return { stdout: undefined };
    }
    throw error;
  });
  if (stdout === undefined) return false;
  await assertLifecycleCheckoutRoot(rootDirectory, stdout.replace(/\r?\n$/, ""));
  return true;
}

export async function requireCompleteGitHistory(rootDirectory: string, allowWitnessedIndex = false): Promise<void> {
  rejectGitAuthorityOverrides(allowWitnessedIndex);
  const { stdout } = await observedExecFile("git", lifecycleGitArgs([
    "rev-parse", "--is-shallow-repository", "--git-common-dir", "--show-toplevel",
  ]), { cwd: rootDirectory, env: lifecycleGitEnvironment(true), windowsHide: true });
  const [shallow, commonDir, topLevel] = stdout.replace(/\r?\n$/, "").split(/\r?\n/);
  if (shallow === "true") throw new Error("APK refuses lifecycle attribution in a shallow Git repository.");
  if (shallow !== "false" || !commonDir) throw new Error("APK requires complete Git history for lifecycle attribution.");
  await assertLifecycleCheckoutRoot(rootDirectory, topLevel);
  const graft = await lstat(resolve(rootDirectory, commonDir, "info/grafts")).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return undefined;
    throw error;
  });
  if (graft) throw new Error("APK refuses lifecycle attribution in a repository with Git grafts.");
}

export interface PreservedLifecycleSource {
  digest: string;
  files: ReadonlyMap<string, string>;
}

export interface LifecycleSource {
  root: string;
  label: string;
  current: boolean;
  /**
   * Immutable, content-addressed historical bytes. Preserved sources are read
   * for evidence only and can never authorize signals or workspace removal.
   */
  preserved?: PreservedLifecycleSource;
}

export interface LifecycleTextFile {
  source: LifecycleSource;
  relativePath: string;
  content: string;
}

export interface LifecycleSourceDiscovery {
  sources: LifecycleSource[];
  complete: boolean;
  diagnostics: string[];
  inputVersions?: Map<string, string>;
  commonDirectory?: string;
}

export interface LifecycleSnapshot {
  readBytes(root: string, path: string): Promise<Buffer>;
  lifecycleSources?(root: string): Promise<LifecycleSourceDiscovery>;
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

async function gitMetadataExists(rootDirectory: string): Promise<boolean> {
  let directory = await realpath(rootDirectory);
  for (;;) {
    try {
      await lstat(join(directory, ".git"));
      return true;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") return true;
    }
    const parent = dirname(directory);
    if (parent === directory) return false;
    directory = parent;
  }
}

async function readWorktreeRegistrations(
  rootDirectory: string,
): Promise<{ entries: string[][]; complete: boolean; diagnostics: string[] }> {
  try {
    const result = await observedExecFile(
      "git",
      lifecycleGitArgs(["-C", rootDirectory, "worktree", "list", "--porcelain", "-z"]),
      { env: lifecycleGitEnvironment(), windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    );
    return { entries: parsePorcelainEntries(String(result.stdout), true), complete: true, diagnostics: [] };
  } catch (nulError: unknown) {
    try {
      const result = await observedExecFile(
        "git",
        lifecycleGitArgs(["-C", rootDirectory, "worktree", "list", "--porcelain"]),
        { env: lifecycleGitEnvironment(), windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      );
      return { entries: parsePorcelainEntries(String(result.stdout), false), complete: true, diagnostics: [] };
    } catch (plainError: unknown) {
      const stderr = (plainError as { stderr?: string })?.stderr;
      if (typeof stderr === "string" && /not a git repository/i.test(stderr) && !(await gitMetadataExists(rootDirectory))) {
        return { entries: [], complete: true, diagnostics: [] };
      }
      const code = nulError && typeof nulError === "object" && "code" in nulError ? String(nulError.code) : "unknown";
      return {
        entries: [],
        complete: false,
        diagnostics: [
          `Git worktree discovery is unavailable; lifecycle metadata is read from the current checkout only (${code}).`,
        ],
      };
    }
  }
}

async function preservedLifecycleSources(
  commonDirectory: string,
  diagnostics: string[],
  inputVersions?: Map<string, string>,
): Promise<{ sources: LifecycleSource[]; complete: boolean }> {
  const preserved = await readPreservedLifecycleSnapshots(commonDirectory, inputVersions
    ? (path) => observeLifecycleInput({ inputVersions }, path) : undefined);
  diagnostics.push(...preserved.diagnostics);
  return {
    sources: preserved.snapshots.map((snapshot) => ({
      root: `preserved:${snapshot.digest}`,
      label: snapshot.label,
      current: false,
      preserved: { digest: snapshot.digest, files: snapshot.files },
    })),
    complete: preserved.complete,
  };
}

export async function listLifecycleSources(rootDirectory: string, observeInputs = false): Promise<LifecycleSourceDiscovery> {
  return discoverLifecycleSources(rootDirectory, observeInputs);
}

async function discoverLifecycleSources(
  rootDirectory: string,
  observeInputs: boolean,
  validatedArchives?: LifecycleSourceDiscovery,
): Promise<LifecycleSourceDiscovery> {
  const localRoot = resolve(rootDirectory);
  const diagnostics: string[] = [];
  const sources: LifecycleSource[] = [{ root: localRoot, label: "worktree:current", current: true }];
  const inputVersions = observeInputs ? new Map<string, string>() : undefined;
  await observeLifecycleInput({ inputVersions }, join(localRoot, ".git"));
  const registrations = await readWorktreeRegistrations(localRoot);
  diagnostics.push(...registrations.diagnostics);
  if (registrations.entries.length === 0) {
    return { sources, complete: registrations.complete, diagnostics, inputVersions };
  }

  let commonDirectory: string;
  try {
    if (inputVersions) {
      const { stdout } = await observedExecFile("git", lifecycleGitArgs(["rev-parse", "--absolute-git-dir"]), {
        cwd: localRoot, env: lifecycleGitEnvironment(), windowsHide: true, maxBuffer: 64 * 1024,
      });
      const admin = await realpath(stdout.replace(/\r?\n$/, ""));
      const pointer = join(admin, "commondir");
      await observeLifecycleInput({ inputVersions }, admin, pointer);
      const info = await lstat(pointer).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      });
      if (info && !info.isFile()) throw new Error("Git common directory pointer is not a regular file.");
    }
    commonDirectory = await gitLifecycleCommonDirectory(localRoot);
    await observeLifecycleInput({ inputVersions }, join(commonDirectory, "worktrees"));
  } catch {
    diagnostics.push("Git common-directory identity is unavailable; preserved lifecycle authority cannot be proven.");
    return { sources, complete: false, diagnostics, inputVersions };
  }
  if (validatedArchives && validatedArchives.commonDirectory !== commonDirectory) {
    diagnostics.push("Git common-directory identity changed while revalidating preserved sources.");
    return { sources, complete: false, diagnostics, inputVersions, commonDirectory };
  }
  const preserved = validatedArchives
    ? { sources: validatedArchives.sources.filter((source) => source.preserved), complete: true }
    : await preservedLifecycleSources(commonDirectory, diagnostics, inputVersions);
  let complete = registrations.complete && preserved.complete;
  // A preserved removal intent makes its verified receipt the only authority
  // for the target checkout: its live journals may be mid-deletion.
  let superseded: LifecycleRemovalIntent | undefined;
  try {
    await observeLifecycleInput({ inputVersions }, join(commonDirectory, LIFECYCLE_REMOVAL_INTENT));
    const pending = await readLifecycleRemovalIntent(commonDirectory);
    if (pending?.phase === "preserved") {
      superseded = pending;
      if (pending.receipt && !preserved.sources.some((source) => source.preserved?.digest === pending.receipt)) {
        complete = false;
        diagnostics.push(`Pending removal of ${pending.workspaceId} names a receipt that is not in the verified archive.`);
      }
    }
  } catch (error: unknown) {
    if (error instanceof LifecycleInputChanged) throw error;
    complete = false;
    diagnostics.push("Pending workspace removal intent is unreadable; lifecycle source coverage cannot be proven.");
  }

  let currentReal: string;
  try {
    currentReal = await realpath(localRoot);
  } catch {
    currentReal = localRoot;
  }
  const seen = new Set<string>([currentReal]);
  const bound = liveSourceBound();

  for (const fields of registrations.entries) {
    const worktreeField = fields.find((field) => field.startsWith("worktree "));
    if (!worktreeField) {
      complete = false;
      diagnostics.push("Git returned a worktree registration without a path.");
      continue;
    }
    const declaredPath = worktreeField.slice("worktree ".length);
    if (!isAbsolute(declaredPath)) {
      complete = false;
      diagnostics.push(`Skipped a Git worktree registration with a non-absolute path (${sourceLabel(declaredPath)}).`);
      continue;
    }
    if (superseded && (resolve(declaredPath) === superseded.worktreePath
      || join(await realpath(dirname(declaredPath)).catch(() => dirname(declaredPath)), basename(declaredPath)) === superseded.worktreePath)) continue;
    let real: string;
    try {
      real = await realpath(declaredPath);
    } catch {
      complete = false;
      diagnostics.push(`Skipped an unavailable Git worktree registration (${sourceLabel(declaredPath)}).`);
      continue;
    }
    if (seen.has(real) || real === superseded?.worktreePath) continue;
    try {
      if (fields.some((field) => field === "bare" || field.startsWith("prunable"))) throw new Error("inactive registration");
      await assertLifecycleSourceCheckout(real, commonDirectory, { inputVersions });
    } catch {
      complete = false;
      diagnostics.push(`Skipped linked worktree ${sourceLabel(real)}: its Git registration does not prove checkout ownership.`);
      continue;
    }
    const agentic = join(real, ".agentic");
    try {
      const info = await lstat(agentic);
      if (info.isSymbolicLink()) {
        complete = false;
        diagnostics.push(`Skipped linked worktree ${sourceLabel(real)}: its .agentic directory is a symbolic link.`);
        continue;
      }
      if (!info.isDirectory()) {
        complete = false;
        diagnostics.push(`Skipped linked worktree ${sourceLabel(real)}: its .agentic path is not a directory.`);
        continue;
      }
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
        complete = false;
        diagnostics.push(`Skipped unreadable lifecycle directory in ${sourceLabel(real)}.`);
        continue;
      }
      seen.add(real);
      if (sources.length >= bound) {
        complete = false;
        diagnostics.push(sourceBoundDiagnostic(bound));
        break;
      }
      sources.push({ root: real, label: sourceLabel(real), current: false });
      continue;
    }
    seen.add(real);
    if (sources.length >= bound) {
      complete = false;
      diagnostics.push(sourceBoundDiagnostic(bound));
      break;
    }
    sources.push({ root: real, label: sourceLabel(real), current: false });
  }
  sources.push(...preserved.sources);

  return { sources, complete, diagnostics, inputVersions, commonDirectory };
}

/** Warn before the operating bound so admission refuses only as a last resort. */
export const LIFECYCLE_WORKTREE_WARNING = MAX_LIFECYCLE_WORKTREES - 4;

/** Count live (non-bare, non-prunable) Git registrations, including the primary. */
export async function countLiveWorktreeRegistrations(rootDirectory: string): Promise<number | undefined> {
  const registrations = await readWorktreeRegistrations(resolve(rootDirectory));
  if (!registrations.complete) return undefined;
  return registrations.entries.filter((fields) => !fields.some((field) => field === "bare" || field.startsWith("prunable"))).length;
}

export interface PendingLifecycleRemovalView {
  workspaceId: string;
  state: string;
  detail: string;
  next: string;
}

/** Read-only writer-protocol check for status diagnostics. */
export async function readLifecycleWriterProtocolWarning(rootDirectory: string): Promise<string | undefined> {
  try {
    return await inspectLifecycleWriterProtocol(await gitLifecycleCommonDirectory(rootDirectory));
  } catch {
    return undefined;
  }
}

/** Read-only projection of a pending removal for status and attention. */
export async function readPendingLifecycleRemoval(rootDirectory: string, liveCount?: number): Promise<PendingLifecycleRemovalView | undefined> {
  let common: string;
  try {
    common = await gitLifecycleCommonDirectory(rootDirectory);
  } catch {
    return undefined;
  }
  try {
    const intent = await readLifecycleRemovalIntent(common);
    if (!intent) return undefined;
    const { state, detail, next } = await classifyLifecycleRemoval(intent);
    const count = liveCount ?? await countLiveWorktreeRegistrations(rootDirectory).catch(() => undefined);
    return { workspaceId: intent.workspaceId, state, detail,
      next: count !== undefined && count > MAX_LIFECYCLE_RECOVERY_WORKTREES && next.startsWith("apk workspaces cleanup")
        ? `retain the intent and receipt; reduce live registrations to at most ${MAX_LIFECYCLE_RECOVERY_WORKTREES} through their owning workflows before retrying APK cleanup`
        : next };
  } catch (error: unknown) {
    return {
      workspaceId: "unknown",
      state: "unreadable",
      detail: error instanceof Error ? error.message : String(error),
      next: `retain and inspect ${LIFECYCLE_REMOVAL_INTENT} in the Git common directory; cleanup requires a readable supported intent`,
    };
  }
}

async function gitLifecycleCommonDirectory(rootDirectory: string): Promise<string> {
  const { stdout } = await observedExecFile("git", lifecycleGitArgs(["rev-parse", "--git-common-dir"]), {
    cwd: rootDirectory, env: lifecycleGitEnvironment(), windowsHide: true, maxBuffer: 64 * 1024,
  });
  const path = stdout.replace(/\r?\n$/, "");
  if (!path) throw new Error("Git common directory is missing.");
  return realpath(resolve(rootDirectory, path));
}

async function readGitPointer(path: string): Promise<string> {
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const file = await handle.stat();
    const named = await lstat(path);
    if (!file.isFile() || !named.isFile() || file.dev !== named.dev || file.ino !== named.ino || file.size > 4096) {
      throw new Error("Git pointer is not a bounded regular file.");
    }
    const buffer = Buffer.alloc(4097);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead !== file.size) throw new Error("Git pointer changed while reading.");
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytesRead)).replace(/\r?\n$/, "");
  } finally {
    await handle.close();
  }
}

async function assertLifecycleSourceCheckout(
  root: string,
  commonDirectory: string,
  witness: Pick<LifecycleSourceDiscovery, "inputVersions">,
): Promise<void> {
  const marker = join(root, ".git");
  await observeLifecycleInput(witness, marker);
  const markerInfo = await lstat(marker);
  if (markerInfo.isDirectory() && await realpath(marker) === commonDirectory) return;
  if (!markerInfo.isFile()) throw new Error("Linked checkout has no Git pointer file.");
  const match = /^gitdir: ([^\r\n]+)$/.exec(await readGitPointer(marker));
  if (!match) throw new Error("Linked checkout has an invalid Git pointer.");
  const administration = await realpath(resolve(root, match[1]!));
  if (dirname(administration) !== join(commonDirectory, "worktrees")) throw new Error("Git pointer belongs to another common store.");
  const reversePointer = join(administration, "gitdir");
  const commonPointer = join(administration, "commondir");
  await observeLifecycleInput(witness, reversePointer, commonPointer);
  if (await realpath(resolve(administration, await readGitPointer(reversePointer))) !== marker
    || await realpath(resolve(administration, await readGitPointer(commonPointer))) !== commonDirectory) {
    throw new Error("Linked checkout Git registration is inconsistent.");
  }
}

async function lifecycleInputVersion(path: string): Promise<string> {
  try {
    const { dev, ino, mode, size, mtimeNs, ctimeNs } = await lstat(path, { bigint: true });
    return [dev, ino, mode, size, mtimeNs, ctimeNs].join(":");
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return "missing";
    throw error;
  }
}

/** A changed version is distinct from unreadable or conflicting authority. */
export class LifecycleInputChanged extends Error {}

export async function observeLifecycleInput(discovery: Pick<LifecycleSourceDiscovery, "inputVersions">, ...paths: string[]): Promise<void> {
  const versions = discovery.inputVersions;
  if (!versions) return;
  for (const path of paths) {
    if (versions.has(path)) continue;
    const version = await lifecycleInputVersion(path);
    const previous = versions.get(path);
    if (previous !== undefined && previous !== version) throw new LifecycleInputChanged("Lifecycle journal inputs changed during discovery.");
    versions.set(path, version);
  }
}

function lifecycleSourceIdentity(discovery: LifecycleSourceDiscovery): string[] {
  return discovery.sources.map((source) => [
    source.root, source.label, source.current ? "current" : "linked", source.preserved?.digest ?? "",
  ].join("|"));
}

export async function assertLifecycleSourceInventory(
  rootDirectory: string,
  original: LifecycleSourceDiscovery,
  reuseValidatedArchives = false,
): Promise<void> {
  // Only the command snapshot has a complete version witness for every
  // admitted archive and its directory. Mutators still reread raw receipts.
  const current = reuseValidatedArchives && original.inputVersions
    ? await discoverLifecycleSources(rootDirectory, false, original)
    : await listLifecycleSources(rootDirectory);
  if (!original.complete || !current.complete) {
    throw new Error("Lifecycle journal source inventory is incomplete.");
  }
  await assertLifecycleInputVersions(original);
  if (JSON.stringify(lifecycleSourceIdentity(current)) !== JSON.stringify(lifecycleSourceIdentity(original))) {
    throw new LifecycleInputChanged("Lifecycle journal source membership changed.");
  }
}

export async function assertLifecycleInputVersions(discovery: LifecycleSourceDiscovery, publicationHeld = false): Promise<void> {
  let changed = false;
  for (const [path, version] of discovery.inputVersions ?? []) {
    const current = await lifecycleInputVersion(path);
    // Acquiring publication creates a lock in the common directory. Its
    // membership and journals have individual witnesses in this snapshot.
    const unchanged = publicationHeld && path === discovery.commonDirectory
      ? current.split(":").slice(0, 3).join(":") === version.split(":").slice(0, 3).join(":")
      : current === version;
    if (!unchanged) {
      const common = discovery.commonDirectory;
      if (common && (path === join(common, LIFECYCLE_REMOVAL_INTENT)
        || path === join(common, PRESERVED_LIFECYCLE_DIRECTORY)
        || dirname(path) === join(common, PRESERVED_LIFECYCLE_DIRECTORY))) {
        throw new Error("Lifecycle journal inputs changed during the ownership read. Revalidate preservation and removal authority.");
      }
      if (publicationHeld) throw new LifecycleInputChanged("Lifecycle journal inputs changed during the ownership read.");
      changed = true;
    }
  }
  if (changed) throw new LifecycleInputChanged("Lifecycle journal inputs changed during the ownership read.");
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
    await resolveContainedAgenticPath(root, relativePath, "file");
    const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.dev !== info.dev || opened.ino !== info.ino || opened.size > MAX_LIFECYCLE_FILE_BYTES) {
        return { diagnostic: `Lifecycle metadata ${relativePath} changed while opening and was refused.` };
      }
      const bytes = Buffer.alloc(opened.size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      const after = await handle.stat();
      await resolveContainedAgenticPath(root, relativePath, "file");
      const named = await lstat(path);
      if (offset !== opened.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs
        || after.ctimeMs !== opened.ctimeMs || !named.isFile() || named.dev !== opened.dev || named.ino !== opened.ino
        || named.size !== opened.size || named.mtimeMs !== opened.mtimeMs || named.ctimeMs !== opened.ctimeMs) {
        return { diagnostic: `Lifecycle metadata ${relativePath} changed while reading and was refused.` };
      }
      return { content: new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)) };
    } finally {
      await handle.close();
    }
  } catch (error: unknown) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
    return { diagnostic: `Lifecycle metadata ${relativePath} is unreadable (${code}).` };
  }
}

export async function readLifecycleTextFiles(
  rootDirectory: string,
  relativePath: string,
  snapshot?: LifecycleSnapshot,
  discovery?: LifecycleSourceDiscovery,
): Promise<{ files: LifecycleTextFile[]; sources: LifecycleSource[]; complete: boolean; diagnostics: string[] }> {
  discovery ??= await (snapshot?.lifecycleSources?.(rootDirectory) ?? listLifecycleSources(rootDirectory));
  const files: LifecycleTextFile[] = [];
  const diagnostics = [...discovery.diagnostics];
  let complete = discovery.complete;
  let totalBytes = 0;
  let archiveBytes = 0;
  for (const source of discovery.sources) {
    if (source.preserved) {
      const content = source.preserved.files.get(relativePath);
      if (content === undefined) continue;
      const bytes = Buffer.byteLength(content, "utf8");
      if (bytes > MAX_LIFECYCLE_FILE_BYTES) {
        complete = false;
        diagnostics.push(`${source.label}: preserved lifecycle metadata ${relativePath} exceeds the ${MAX_LIFECYCLE_FILE_BYTES}-byte safety bound.`);
        continue;
      }
      archiveBytes += bytes;
      if (archiveBytes > MAX_PRESERVED_PAYLOAD_BYTES) {
        complete = false;
        diagnostics.push("Preserved store read exceeds its archive payload bound.");
        break;
      }
      files.push({ source, relativePath, content });
      continue;
    }
    await observeLifecycleInput(discovery, join(source.root, ".agentic"), join(source.root, relativePath));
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
      if (info.size > MAX_LIFECYCLE_FILE_BYTES) {
        throw new Error(`Lifecycle metadata ${relativePath} exceeds the ${MAX_LIFECYCLE_FILE_BYTES}-byte safety bound.`);
      }
    }
    let content: string | undefined;
    if (source.current && snapshot) {
      const path = join(source.root, relativePath);
      let buffer: Buffer;
      try {
        buffer = await snapshot.readBytes(source.root, path);
      } catch (error: unknown) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
          throw new Error(`Lifecycle metadata ${relativePath} disappeared while reading the current checkout.`);
        }
        throw error;
      }
      if (buffer.byteLength > MAX_LIFECYCLE_FILE_BYTES) {
        throw new Error(`Lifecycle metadata ${relativePath} exceeds the ${MAX_LIFECYCLE_FILE_BYTES}-byte safety bound.`);
      }
      content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } else {
      const read = await readContainedText(source.root, relativePath);
      if (source.current && read.content === undefined) {
        throw new Error(read.diagnostic ?? `Lifecycle metadata ${relativePath} disappeared while reading the current checkout.`);
      }
      if (read.diagnostic) {
        complete = false;
        diagnostics.push(`${source.label}: ${read.diagnostic}`);
        continue;
      }
      content = read.content;
    }
    if (content === undefined) continue;
    totalBytes += Buffer.byteLength(content, "utf8");
    if (totalBytes > MAX_LIFECYCLE_TOTAL_BYTES) {
      complete = false;
      diagnostics.push(`Lifecycle metadata discovery exceeded the ${MAX_LIFECYCLE_TOTAL_BYTES}-byte total safety bound.`);
      break;
    }
    files.push({ source, relativePath, content });
  }
  return { files, sources: discovery.sources, complete, diagnostics };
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
  discovery?: LifecycleSourceDiscovery;
  preserveSingleFileOrder?: boolean;
}): Promise<{ records: T[]; sources: LifecycleSource[]; complete: boolean; diagnostics: string[] }> {
  const merged = await readLifecycleTextFiles(options.rootDirectory, options.relativePath, options.snapshot, options.discovery);
  const byKey = new Map<string, MergedLifecycleRecord<T>[]>();
  const diagnostics = [...merged.diagnostics];
  const immutableRecords = new Map<string, T[]>();
  for (const file of merged.files) {
    let parsed = file.source.preserved ? immutableRecords.get(file.content) : undefined;
    if (!parsed) {
      parsed = [];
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
        parsed.push(options.parse(value, index + 1));
      }
      if (file.source.preserved) immutableRecords.set(file.content, parsed);
    }
    for (const record of parsed) {
      const key = options.key(record);
      const group = byKey.get(key);
      if (!group) {
        byKey.set(key, [{ record, source: file.source }]);
        continue;
      }
      const sameSourceDuplicate = group.some((entry) => (
        entry.source.label === file.source.label && (entry.record === record || JSON.stringify(entry.record) === JSON.stringify(record))
      ));
      if (sameSourceDuplicate) {
        group.push({ record, source: file.source });
        continue;
      }
      const identicalAcrossSources = group.some((entry) => (
        entry.source.label !== file.source.label && (entry.record === record || JSON.stringify(entry.record) === JSON.stringify(record))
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
  return { records: entries.map((entry) => entry.record), sources: merged.sources, complete: merged.complete, diagnostics };
}

export async function readLifecycleDirectoryFiles(
  rootDirectory: string,
  relativeDirectory: string,
  extension: string,
  discovery?: LifecycleSourceDiscovery,
): Promise<{ files: LifecycleTextFile[]; sources: LifecycleSource[]; complete: boolean; diagnostics: string[] }> {
  discovery ??= await listLifecycleSources(rootDirectory);
  let totalBytes = 0;
  let archiveBytes = 0;
  let archiveEntries = 0;
  let totalEntries = 0;
  const files: LifecycleTextFile[] = [];
  const diagnostics = [...discovery.diagnostics];
  let complete = discovery.complete;
  for (const source of discovery.sources) {
    if (source.preserved) {
      const prefix = `${relativeDirectory}/`;
      const names = [...source.preserved.files.keys()]
        .filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/") && path.endsWith(extension))
        .sort();
      for (const relativePath of names) {
        const content = source.preserved.files.get(relativePath)!;
        const bytes = Buffer.byteLength(content, "utf8");
        archiveEntries += 1;
        archiveBytes += bytes;
        if (archiveEntries > MAX_LIFECYCLE_DIRECTORY_ENTRIES || archiveBytes > MAX_PRESERVED_PAYLOAD_BYTES) {
          diagnostics.push("Lifecycle directory metadata exceeds its preserved-read bound.");
          return { files, sources: discovery.sources, complete: false, diagnostics };
        }
        files.push({ source, relativePath, content });
      }
      continue;
    }
    const directory = join(source.root, relativeDirectory);
    await observeLifecycleInput(discovery, join(source.root, ".agentic"), directory);
    let directoryVersion;
    const names: string[] = [];
    try {
      await resolveContainedAgenticPath(source.root, relativeDirectory, "directory");
      directoryVersion = await lstat(directory);
      if (!directoryVersion.isDirectory()) {
        complete = false;
        diagnostics.push(`${source.label}: lifecycle directory ${relativeDirectory} is a symbolic link and was refused.`);
        continue;
      }
      for await (const entry of await opendir(directory)) {
        if (++totalEntries > MAX_LIFECYCLE_DIRECTORY_ENTRIES) {
          diagnostics.push("Lifecycle directory metadata exceeds the total entry bound.");
          return { files, sources: discovery.sources, complete: false, diagnostics };
        }
        if (entry.name.endsWith(extension)) names.push(entry.name);
      }
    } catch (error: unknown) {
      if (!directoryVersion && error && typeof error === "object" && "code" in error && error.code === "ENOENT") continue;
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
      complete = false;
      diagnostics.push(`${source.label}: lifecycle directory ${relativeDirectory} is unreadable (${code}).`);
      continue;
    }
    for (const name of names.sort()) {
      const relativePath = `${relativeDirectory}/${name}`;
      await observeLifecycleInput(discovery, join(source.root, relativePath));
      const read = await readContainedText(source.root, relativePath);
      if (read.diagnostic) {
        complete = false;
        diagnostics.push(`${source.label}: ${read.diagnostic}`);
        continue;
      }
      if (read.content === undefined) {
        complete = false;
        diagnostics.push(`${source.label}: lifecycle shard ${relativePath} disappeared during discovery.`);
        continue;
      }
      totalBytes += Buffer.byteLength(read.content, "utf8");
      if (totalBytes > MAX_LIFECYCLE_TOTAL_BYTES) {
        diagnostics.push("Lifecycle directory metadata exceeds the total byte bound.");
        return { files, sources: discovery.sources, complete: false, diagnostics };
      }
      files.push({ source, relativePath, content: read.content });
    }
    const closingVersion = await lstat(directory).catch(() => undefined);
    if (!closingVersion?.isDirectory() || closingVersion.dev !== directoryVersion.dev
      || closingVersion.ino !== directoryVersion.ino || closingVersion.mtimeMs !== directoryVersion.mtimeMs
      || closingVersion.ctimeMs !== directoryVersion.ctimeMs) {
      complete = false;
      diagnostics.push(`${source.label}: lifecycle directory ${relativeDirectory} changed during discovery.`);
    }
  }
  return { files, sources: discovery.sources, complete, diagnostics };
}
