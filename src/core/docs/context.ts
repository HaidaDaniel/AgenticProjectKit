import { createHash } from "node:crypto";
import { repositoryRelativePathIssue } from "../config/paths.js";
import { isOperationalContextPath } from "../init/operational-paths.js";
import { constants, type BigIntStats } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { basename, join, posix } from "node:path";

import { readAgenticConfigFile } from "../config/index.js";
import { observedExecFile } from "../perf/index.js";
import type { RepositoryScan } from "../scanners/index.js";
import type { ProjectTask, TaskMode } from "../tasks/index.js";

export type ContextLevel = 1 | 2 | 3;
export type ContextTier = "required" | "relevant" | "optional";

export interface ContextPackEntry {
  path: string;
  tier: ContextTier;
  units: number;
  reason: string;
}

export interface ContextBudgetDiagnostic {
  code: "required-over-budget";
  message: string;
  requiredUnits: number;
  budget: number;
}

export interface TaskContextSelection {
  taskId: string;
  level: ContextLevel;
  files: string[];
  modeGuidance?: string[];
  budget?: number;
  estimatedUnits?: number;
  entries?: ContextPackEntry[];
  diagnostics?: ContextBudgetDiagnostic[];
  sections?: Record<string, string>;
  sectionWarning?: string;
}

export interface TaskContextOptions {
  section?: string;
  docsDirectory?: string;
  taskDirectory?: string;
  taskFile?: string;
  budget?: number;
  availableFiles?: string[];
  includeModeGuidance?: boolean;
  fileSizes?: Readonly<Record<string, number>>;
  changedFiles?: string[];
  dependencyFiles?: string[];
  recentFiles?: string[];
  /** Additive configured exclusions; Git-native ignore semantics remain authoritative. */
  excludePaths?: string[];
  repositoryScan?: Pick<RepositoryScan, "agentExports" | "kitDocs" | "taskFiles">;
}

const DEFAULT_DOCS_DIRECTORY = "docs";
const DEFAULT_TASK_DIRECTORY = ".tasks";

function docsPath(docsDirectory: string, fileName: string): string {
  return `${docsDirectory.replace(/\\/g, "/").replace(/\/$/, "")}/${fileName}`;
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/");
}

function level1BaseFiles(docsDirectory: string): string[] {
  return [
    "AGENTS.md",
    docsPath(docsDirectory, "project.md"),
    docsPath(docsDirectory, "scope.md"),
    docsPath(docsDirectory, "architecture.md"),
  ];
}

function level2BaseFiles(docsDirectory: string): string[] {
  return [docsPath(docsDirectory, "decisions.md")];
}

function uniqueFiles(files: readonly string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const file of files) {
    if (!seen.has(file)) {
      seen.add(file);
      output.push(file);
    }
  }

  return output;
}

function availableFileSet(options: TaskContextOptions): Set<string> | undefined {
  const files = [
    ...(options.availableFiles ?? []),
    ...(options.repositoryScan?.kitDocs.present ?? []),
    ...(options.repositoryScan?.agentExports.present ?? []),
    ...(options.repositoryScan?.taskFiles ?? []),
  ].map(normalizePath);

  return files.length === 0 ? undefined : new Set(files);
}

function includeIfAvailable(
  files: readonly string[],
  available: Set<string> | undefined,
): string[] {
  return available ? files.filter((file) => available.has(file)) : [];
}

function taskMetadataTokens(task: ProjectTask): Set<string> {
  return new Set([
    task.mode,
    task.lane,
    ...task.scope,
    ...task.tags,
  ].map((token) => token.toLowerCase()));
}

function metadataDocs(task: ProjectTask, docsDirectory: string): string[] {
  const tokens = taskMetadataTokens(task);
  const docs: string[] = [];

  function addWhen(matches: readonly string[], files: readonly string[]): void {
    if (matches.some((match) => tokens.has(match))) {
      docs.push(...files.map((file) => docsPath(docsDirectory, file)));
    }
  }

  addWhen(["product", "requirements"], [
    "product/requirements.md",
    "product/use-cases.md",
    "product/workflows.md",
  ]);
  addWhen(["adopt", "adoption"], ["adoption-flow.md"]);
  addWhen(["audit", "scanner", "context"], [
    "engineering/scanner-system.md",
    "context-system.md",
  ]);
  addWhen(["sync", "exporters"], ["agent-exporters.md"]);
  addWhen(["cli", "tests", "testing"], ["engineering/testing-strategy.md"]);
  addWhen(["load"], ["engineering/load-profile.md"]);
  addWhen(["tech", "architecture"], [
    "engineering/tech-options.md",
    "engineering/tech-stack.md",
  ]);
  addWhen(["delivery", "production"], [
    "delivery/milestones.md",
    "delivery/risks.md",
  ]);

  return uniqueFiles(docs);
}

function isDocsFile(path: string, docsDirectory: string): boolean {
  const normalizedDocsDirectory = docsDirectory.replace(/\\/g, "/").replace(/\/$/, "");
  const normalizedPath = normalizePath(path);
  return normalizedPath === "AGENTS.md" || normalizedPath.startsWith(`${normalizedDocsDirectory}/`);
}

function isOperationalFile(path: string, directory = DEFAULT_TASK_DIRECTORY): boolean {
  const normalized = posix.normalize(normalizePath(path)).replace(/^\/+/, "");
  const tasks = normalizePath(directory).replace(/\/$/, "");
  return isOperationalContextPath(normalized)
    || normalized.startsWith(".tasks/archive/")
    || normalized.startsWith(tasks + "/archive/")
    || normalized === tasks + "/.apk.lock"
    || normalized.startsWith(".agentic/task-locks/");
}

// Only an explicit reference may name ordinary content inside a child.
// The child's own operational files and nested workspaces stay private.
function explicitChildFile(path: string, taskDirectory: string): boolean {
  const child = /^\.apk-workspaces\/[^/]+\/(.+)$/.exec(path)?.[1];
  return !!child && !repositoryRelativePathIssue(path, "file") && !path.includes("*")
    && !path.split("/").slice(1).some(segment => segment === ".git" || segment === ".apk-workspaces")
    && !isOperationalFile(child, taskDirectory)
    && !child.startsWith(".agentic/") && !child.endsWith("/.apk.lock");
}

function taskPath(task: ProjectTask, taskDirectory: string): string {
  const normalizedTaskDirectory = taskDirectory.replace(/\\/g, "/").replace(/\/$/, "");
  return `${normalizedTaskDirectory}/${task.id}-${task.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.md`;
}

function globRegex(pattern: string): RegExp {
  let source = "";
  const normalized = normalizePath(pattern);
  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];
    const next = normalized[index + 1];
    if (char === "*" && next === "*") {
      source += ".*";
      index += 1;
    } else if (char === "*") {
      source += "[^/]*";
    } else {
      source += char.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
    }
  }
  return new RegExp(`^${source}$`);
}

function pathMatchesPattern(path: string, pattern: string): boolean {
  const normalizedPath = normalizePath(path);
  const normalizedPattern = normalizePath(pattern);
  return normalizedPattern.includes("*")
    ? globRegex(normalizedPattern).test(normalizedPath)
    : normalizedPath === normalizedPattern;
}

function contextSignalTokens(task: ProjectTask): Set<string> {
  return new Set([
    task.title,
    task.goal,
    task.mode,
    task.lane,
    ...task.scope,
    ...task.tags,
  ].join(" ").toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 2));
}

function pathSignalScore(path: string, task: ProjectTask): number {
  const tokens = contextSignalTokens(task);
  const lower = path.toLowerCase();
  const filename = basename(lower);
  let score = 0;

  for (const token of tokens) {
    if (filename.includes(token)) score += 12;
    else if (lower.includes(token)) score += 5;
  }

  if (/\.(test|spec)\.[a-z]+$/.test(lower)) score += 5;
  if (lower === "docs/decisions.md") score += 35;
  if (lower.startsWith("docs/") && tokens.has("docs")) score += 4;
  return score;
}

interface BudgetCandidate {
  path: string;
  tier: ContextTier;
  reason: string;
  score: number;
  order: number;
}

export function contextByteUnits(bytes: number): number {
  return Math.max(1, Math.ceil(bytes / 4));
}

function suppliedUnits(options: TaskContextOptions): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const [path, size] of Object.entries(options.fileSizes ?? {})) {
    const key = normalizePath(path);
    if (!sizes.has(key)) sizes.set(key, size);
  }
  return sizes;
}

// Both the in-memory selector and repository reader feed the same ordered
// admission policy. The latter can stop measuring as soon as the pack fills.
function budgetPlan(task: ProjectTask, level: ContextLevel, options: TaskContextOptions) {
  const docsDirectory = options.docsDirectory ?? DEFAULT_DOCS_DIRECTORY;
  const taskDirectory = options.taskDirectory ?? DEFAULT_TASK_DIRECTORY;
  const budget = options.budget!;
  if (!Number.isInteger(budget) || budget <= 0) {
    throw new Error("Context budget must be a positive integer.");
  }

  const available = availableFileSet(options) ?? new Set<string>();
  const taskFile = normalizePath(options.taskFile ?? taskPath(task, taskDirectory));
  const required = new Map<string, BudgetCandidate>();
  let order = 0;
  const addRequired = (file: string, reason: string, explicit = false): void => {
    const path = normalizePath(file);
    if (isOperationalFile(path, taskDirectory) && !(explicit && explicitChildFile(path, taskDirectory))) return;
    required.set(path, { path, tier: "required", reason, score: Number.MAX_SAFE_INTEGER, order: order++ });
  };

  for (const path of level1BaseFiles(docsDirectory)) addRequired(path, "base contract");
  addRequired(taskFile, "active task contract");
  if (level >= 2) {
    addRequired(docsPath(docsDirectory, "decisions.md"), "architecture decisions");
    for (const path of metadataDocs(task, docsDirectory)) {
      if (available.has(normalizePath(path))) addRequired(path, "metadata-relevant design contract");
    }
  }
  for (const path of task.contextFiles) addRequired(path, "explicit task context", true);

  const changed = new Set((options.changedFiles ?? []).map(normalizePath));
  const dependencies = new Set((options.dependencyFiles ?? []).map(normalizePath));
  const recent = new Set((options.recentFiles ?? []).map(normalizePath));
  const metadata = new Set(metadataDocs(task, docsDirectory).map(normalizePath));
  const relevant = new Map<string, BudgetCandidate>();
  const optional = new Map<string, BudgetCandidate>();

  for (const path of [...available].sort()) {
    if (required.has(path) || isOperationalFile(path, taskDirectory)) continue;
    const allowed = task.allowedFiles.some((pattern) => pathMatchesPattern(path, pattern));
    const changedMatch = changed.has(path);
    const dependencyMatch = dependencies.has(path);
    const recentMatch = recent.has(path);
    const score = pathSignalScore(path, task)
      + (allowed ? 80 : 0)
      + (changedMatch ? 100 : 0)
      + (dependencyMatch ? 90 : 0)
      + (recentMatch ? 40 : 0)
      + (metadata.has(path) ? 30 : 0);
    const reason = changedMatch ? "changed file"
      : dependencyMatch ? "declared dependency"
      : allowed ? "allowed task path"
      : recentMatch ? "recent relevant file"
      : metadata.has(path) ? "metadata-relevant design contract"
      : "lexical task/path signal";
    const candidate = {
      path,
      tier: score > 0 ? "relevant" as const : "optional" as const,
      reason,
      score,
      order: order++,
    };
    (candidate.tier === "relevant" ? relevant : optional).set(path, candidate);
  }

  const sortCandidates = (candidates: Iterable<BudgetCandidate>): BudgetCandidate[] => [...candidates].sort(
    (left, right) => right.score - left.score || left.order - right.order || left.path.localeCompare(right.path),
  );
  const selected: ContextPackEntry[] = [];
  let estimatedUnits = 0;
  const candidates = [...required.values(), ...sortCandidates(relevant.values()), ...sortCandidates(optional.values())];
  function needed(candidate: BudgetCandidate): boolean {
    return candidate.tier === "required" || estimatedUnits < budget;
  }
  function admit({ path, tier, reason }: BudgetCandidate, size?: number): void {
    const units = typeof size === "number" && Number.isFinite(size) && size >= 0
      ? Math.max(1, Math.ceil(size)) : Math.max(1, Math.ceil(path.length / 4));
    if (tier !== "required" && estimatedUnits + units > budget) return;
    selected.push({ path, tier, units, reason });
    estimatedUnits += units;
  }
  function result(): TaskContextSelection {
    const diagnostics: ContextBudgetDiagnostic[] = [];
    if (estimatedUnits > budget) {
      diagnostics.push({
        code: "required-over-budget",
        message: `Required context uses ${estimatedUnits} units, exceeding budget ${budget}; no required file was dropped.`,
        requiredUnits: estimatedUnits,
        budget,
      });
    }
    return {
      taskId: task.id,
      level,
      files: selected.map((entry) => entry.path),
      budget,
      estimatedUnits,
      entries: selected,
      ...(diagnostics.length > 0 ? { diagnostics } : {}),
      ...(options.includeModeGuidance ? { modeGuidance: modeGuidanceFor(task.mode) } : {}),
    };
  }
  return { candidates, needed, admit, result };
}

const CONTEXT_IGNORED_DIRECTORIES = new Set([
  ".apk-workspaces",
  ".git",
  "node_modules",
  "dist",
  "build",
  ".next",
  ".turbo",
  ".cache",
  "coverage",
]);

function hasIgnoredContextSegment(path: string): boolean {
  return normalizePath(path).split("/").some((segment) => CONTEXT_IGNORED_DIRECTORIES.has(segment));
}

function normalizeRepositoryFiles(files: readonly string[]): string[] {
  return [...new Set(
    files
      .map((file) => normalizePath(file))
      .filter((file) => file.length > 0)
      .filter((file) => !hasIgnoredContextSegment(file)),
  )].sort();
}

async function listFilesystemRepositoryFiles(
  rootDirectory: string,
  relativeDirectory = "",
): Promise<string[]> {
  const directory = join(rootDirectory, relativeDirectory);
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const files: string[] = [];
  for (const entry of entries) {
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    if (isOperationalFile(relativePath)) continue;
    if (entry.isDirectory()) {
      if (!CONTEXT_IGNORED_DIRECTORIES.has(entry.name)) {
        files.push(...await listFilesystemRepositoryFiles(rootDirectory, relativePath));
      }
    } else if (entry.isFile()) {
      files.push(normalizePath(relativePath));
    }
  }
  return files.sort();
}

/**
 * Prefer Git's canonical repository view so `.gitignore` semantics (root and
 * nested rules, negation, CRLF) are honored without a custom parser. Falls back
 * to the bounded filesystem walk when Git is unavailable.
 */
async function listRepositoryFiles(rootDirectory: string): Promise<string[]> {
  try {
    const { stdout } = await observedExecFile(
      "git",
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      { cwd: rootDirectory, maxBuffer: 8 * 1024 * 1024 },
    );
    return normalizeRepositoryFiles(stdout.split("\0"));
  } catch {
    return normalizeRepositoryFiles(await listFilesystemRepositoryFiles(rootDirectory));
  }
}

function matchesConfiguredExclude(path: string, entry: string): boolean {
  const normalizedPath = normalizePath(path);
  const normalizedEntry = normalizePath(entry).replace(/\/$/, "");
  if (normalizedEntry.length === 0) return false;
  return normalizedPath === normalizedEntry
    || normalizedPath.startsWith(`${normalizedEntry}/`)
    || pathMatchesPattern(normalizedPath, normalizedEntry);
}

function applyConfiguredExcludes(
  files: readonly string[],
  excludes: readonly string[],
): string[] {
  if (excludes.length === 0) return [...files];
  return files.filter((file) => !excludes.some((entry) => matchesConfiguredExclude(file, entry)));
}

// Inspect each component once per pass without following links. Recheck
// both absence and the versions that influenced ranking before returning.
async function metadata(path: string): Promise<BigIntStats | undefined> {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function sameVersion(a?: BigIntStats, b?: BigIntStats): boolean {
  return a && b ? a.dev === b.dev && a.ino === b.ino && a.mode === b.mode
    && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs : a === b;
}

class ContextMetadata {
  private readonly versions = new Map<string, BigIntStats | undefined>();
  constructor(private readonly root: string) {}

  private async observe(path: string) {
    if (!this.versions.has(path)) this.versions.set(path, await metadata(path));
    return this.versions.get(path);
  }

  async file(path: string) {
    // Undefined preserves path fallback for missing files. Null marks a
    // known non-regular or unsafe candidate that discovery cannot select.
    if (repositoryRelativePathIssue(path, "file")) return null;
    let current = this.root;
    let entry = await this.observe(current);
    for (const segment of path.split("/")) {
      if (!entry) return undefined;
      if (!entry.isDirectory()) return null;
      current = join(current, segment);
      entry = await this.observe(current);
    }
    return entry && !entry.isFile() ? null : entry;
  }

  async validate(directory: string) {
    if (await realpath(directory) !== this.root) throw new Error("Context root changed. Retry selection.");
    for (const [path, version] of this.versions) {
      if (!sameVersion(version, await metadata(path))) throw new Error("Context inputs changed. Retry selection.");
    }
  }
}

function dependencyTaskFiles(
  task: ProjectTask,
  taskDirectory: string,
  availableFiles: readonly string[],
): string[] {
  const prefix = `${taskDirectory.replace(/\\/g, "/").replace(/\/$/, "")}/`;
  return availableFiles.filter((path) => {
    const normalized = normalizePath(path);
    return task.dependsOn.some((dependency) => (
      normalized.startsWith(`${prefix}${dependency}-`) && normalized.endsWith(".md")
    ));
  });
}

const MAX_SECTION_FILE_BYTES = 1024 * 1024;

function extractMarkdownSection(content: string, section: string): string | undefined {
  const lines = content.split(/\r?\n/);
  const heading = new RegExp(`^##\\s+${section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i");
  const start = lines.findIndex((line) => heading.test(line));
  if (start === -1) return undefined;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s+/.test(line)) break;
    body.push(line);
  }
  return body.join("\n").trim() || "(empty section)";
}

async function withSectionSelection(
  rootDirectory: string,
  selection: TaskContextSelection,
  section: string,
): Promise<TaskContextSelection> {
  const root = await realpath(rootDirectory);
  const observed = new ContextMetadata(root);
  const sections: Record<string, string> = {};
  for (const file of selection.files) {
    let content: string;
    try {
      const prior = await observed.file(file);
      if (!prior || prior.size > MAX_SECTION_FILE_BYTES) continue;
      const handle = await open(join(root, file), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        if (!sameVersion(prior, await handle.stat({ bigint: true }))) continue;
        const data = Buffer.alloc(Number(prior.size) + 1);
        let offset = 0;
        while (offset < data.length) {
          const { bytesRead } = await handle.read(data, offset, data.length - offset, null);
          if (!bytesRead) break;
          offset += bytesRead;
        }
        if (offset !== Number(prior.size) || !sameVersion(prior, await handle.stat({ bigint: true }))) continue;
        const bytes = data.subarray(0, offset);
        if (bytes.includes(0)) continue;
        content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      } finally {
        await handle.close();
      }
    } catch {
      continue;
    }
    const excerpt = extractMarkdownSection(content, section);
    if (excerpt !== undefined) sections[file] = excerpt;
  }
  await observed.validate(rootDirectory);
  const files = Object.keys(sections).sort();
  return {
    ...selection,
    files,
    sections,
    ...(files.length > 0
      ? {}
      : { sectionWarning: `No selected file contains a '## ${section}' section.` }),
  };
}

export async function buildTaskContextPack(
  rootDirectory: string,
  task: ProjectTask,
  level: ContextLevel,
  options: TaskContextOptions = {},
  plannedTaskUnits?: number,
): Promise<TaskContextSelection> {
  if (options.section !== undefined) {
    return withSectionSelection(rootDirectory, selectTaskContext(task, level, options), options.section);
  }
  if (options.budget === undefined) return selectTaskContext(task, level, options);
  const root = await realpath(rootDirectory);
  const observed = new ContextMetadata(root);
  const config = await observed.file(".agentic/config.json")
    ? await readAgenticConfigFile(root) : undefined;
  const excludes = [...(config?.contextExcludes ?? []), ...(options.excludePaths ?? [])];
  const taskDirectory = options.taskDirectory ?? config?.taskDirectory ?? DEFAULT_TASK_DIRECTORY;
  const discovered = options.availableFiles ?? await listRepositoryFiles(root);
  const paths = availableFileSet({ ...options, availableFiles: discovered }) ?? new Set<string>();
  const availableFiles = applyConfiguredExcludes([...paths], excludes)
    .filter(path => !isOperationalFile(path, taskDirectory));
  const inputs = {
    ...options, taskDirectory, availableFiles, repositoryScan: undefined,
    dependencyFiles: [...(options.dependencyFiles ?? []), ...dependencyTaskFiles(task, taskDirectory, availableFiles)],
  };
  const plan = budgetPlan(task, level, inputs);
  const supplied = options.fileSizes && suppliedUnits(options);
  for (const candidate of plan.candidates) {
    if (!plan.needed(candidate)) break;
    if (candidate.path === options.taskFile && plannedTaskUnits !== undefined) {
      plan.admit(candidate, plannedTaskUnits);
      continue;
    }
    if (supplied) {
      plan.admit(candidate, supplied.get(candidate.path));
      continue;
    }
    const entry = await observed.file(candidate.path);
    if (entry === null && candidate.tier !== "required") continue;
    plan.admit(candidate, entry ? contextByteUnits(Number(entry.size)) : undefined);
  }
  await observed.validate(rootDirectory);
  return plan.result();
}

export interface WorkerContextInputs {
  context: TaskContextSelection;
  entries: Array<ContextPackEntry & { source: "file" | "planned" | "missing" | "pattern" | "output" }>;
  outputs: string[];
  estimatedUnits: number;
  digest: string;
}

/** Describe the files the worker will see. Never turn a missing output into
 * a required read. The task may be rewritten before activation. */
export async function workerContextInputs(
  directory: string,
  task: ProjectTask,
  level: ContextLevel,
  options: Pick<TaskContextOptions, "budget" | "taskDirectory" | "docsDirectory"> & {
    taskFile: string;
    plannedTask: string;
    reviewPaths?: string[];
  },
): Promise<WorkerContextInputs> {
  const root = await realpath(directory);
  const observed = new ContextMetadata(root);
  const { plannedTask, taskFile, reviewPaths, ...rest } = options;
  const selection = { ...rest, taskFile, includeModeGuidance: true };
  const required = new Set(task.contextFiles.map(normalizePath));
  const missingOutputs: string[] = [];
  const outputCandidates = new Set(task.allowedFiles.map(normalizePath));
  for (const path of outputCandidates) {
    if (path.includes("*") || required.has(path) || isOperationalFile(path, options.taskDirectory)) continue;
    if (await observed.file(path) === undefined) missingOutputs.push(path);
  }
  const context = options.budget === undefined
    ? selectTaskContext(task, level, selection)
    : await buildTaskContextPack(root, { ...task, contextFiles: [...task.contextFiles, ...reviewPaths ?? []] },
        level, { ...selection, excludePaths: missingOutputs }, contextByteUnits(Buffer.byteLength(plannedTask)));
  const outputs = missingOutputs.filter(path => !context.entries?.some(row => row.path === path && row.tier === "required"));
  const entries: WorkerContextInputs["entries"] = [];
  const digest = createHash("sha256");
  const room = !context.diagnostics?.length;
  let bytes = 0;
  const sources = context.entries ?? uniqueFiles(context.files.map(normalizePath)).map(path => ({
    path, tier: "required" as const, reason: "unbudgeted level selection",
  }));
  for (const candidate of sources) {
    const { path } = candidate;
    let source: WorkerContextInputs["entries"][number]["source"];
    let units: number;
    if (path === taskFile) {
      source = "planned";
      units = contextByteUnits(Buffer.byteLength(plannedTask));
      digest.update(plannedTask);
    } else if (path.includes("*")) {
      source = "pattern";
      units = Math.max(1, Math.ceil(path.length / 4));
    } else {
      const entry = await observed.file(path);
      if (entry === null) throw new Error(`Unsafe or non-regular worker input: ${path}.`);
      if (entry === undefined) {
        source = outputs.includes(path) ? "output" : "missing";
        units = source === "output" ? 0 : Math.max(1, Math.ceil(path.length / 4));
      } else {
        source = "file";
        units = contextByteUnits(Number(entry.size));
        if (room) {
          if ((bytes += Number(entry.size)) > 32 * 1024 * 1024) {
            throw new Error("Worker input inspection exceeds 32 MiB. Choose a narrower context or supply a budget.");
          }
          const handle = await open(join(root, path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
          try {
            if (!sameVersion(entry, await handle.stat({ bigint: true }))) throw new Error("Worker input changed before reading.");
            const data = Buffer.alloc(Number(entry.size) + 1);
            let offset = 0;
            while (offset < data.length) {
              const { bytesRead } = await handle.read(data, offset, data.length - offset, null);
              if (!bytesRead) break;
              offset += bytesRead;
            }
            if (offset !== Number(entry.size) || !sameVersion(entry, await handle.stat({ bigint: true }))) {
              throw new Error("Worker input changed while reading.");
            }
            digest.update(createHash("sha256").update(data.subarray(0, offset)).digest());
          } finally {
            await handle.close();
          }
        }
      }
    }
    if ("units" in candidate && units !== candidate.units) throw new Error("Worker input changed after sizing.");
    entries.push({ ...candidate, units, source });
  }
  await observed.validate(directory);
  return { context, entries, outputs, estimatedUnits: entries.reduce((sum, row) => sum + row.units, 0), digest: digest.digest("hex") };
}

export function modeGuidanceFor(mode: TaskMode): string[] {
  const guidance: Record<TaskMode, string[]> = {
    discovery: [
      "Clarify requirements before implementation.",
      "Record open risks and constraints.",
    ],
    mvp: [
      "Prefer smallest useful vertical slice.",
      "Avoid premature abstractions.",
    ],
    product: [
      "Improve maintainability and tests.",
      "Preserve validated behavior.",
    ],
    production: [
      "Prefer safer changes and stronger verification.",
      "Document operational risks.",
    ],
    maintenance: [
      "Preserve behavior.",
      "Keep diffs small and regression-focused.",
    ],
    audit: [
      "Inspect repository state without source rewrites.",
      "Report gaps as findings.",
    ],
    adopt: [
      "Preserve existing code and conventions.",
      "Prefer documentation cleanup before code changes.",
    ],
  };

  return guidance[mode];
}

export function selectTaskContext(
  task: ProjectTask,
  level: ContextLevel = 1,
  options: TaskContextOptions = {},
): TaskContextSelection {
  const docsDirectory = options.docsDirectory ?? DEFAULT_DOCS_DIRECTORY;
  const taskDirectory = options.taskDirectory ?? DEFAULT_TASK_DIRECTORY;
  if (options.budget !== undefined) {
    const plan = budgetPlan(task, level, options);
    const sizes = suppliedUnits(options);
    for (const candidate of plan.candidates) {
      if (!plan.needed(candidate)) break;
      plan.admit(candidate, sizes.get(candidate.path));
    }
    return plan.result();
  }
  const available = availableFileSet(options);
  const files = [
    ...level1BaseFiles(docsDirectory),
    options.taskFile?.replace(/\\/g, "/") ?? taskPath(task, taskDirectory),
  ];

  if (level >= 2) {
    files.push(...level2BaseFiles(docsDirectory));
    files.push(...includeIfAvailable(metadataDocs(task, docsDirectory), available));
    files.push(...task.contextFiles.filter((file) => isDocsFile(file, docsDirectory)));
  }

  if (level >= 3) {
    files.push(...task.contextFiles.filter((file) => !isDocsFile(file, docsDirectory) && !isOperationalFile(file)));
    files.push(...task.allowedFiles.filter((file) => !isOperationalFile(file)));
  }

  return {
    taskId: task.id,
    level,
    files: uniqueFiles(files).filter((path) => !isOperationalContextPath(path)),
    ...(options.includeModeGuidance ? { modeGuidance: modeGuidanceFor(task.mode) } : {}),
  };
}

export function renderTaskContext(selection: TaskContextSelection): string {
  const budgetLines = selection.budget === undefined
    ? []
    : [
      `Budget: ${selection.budget} units`,
      `Estimated units: ${selection.estimatedUnits ?? 0}`,
      "",
    ];
  const fileLines = selection.entries
    ? selection.entries.map((entry) => `- ${entry.path} [${entry.tier}; ${entry.units} units; ${entry.reason}]`)
    : selection.files.map((file) => `- ${file}`);
  return [
    `Task: ${selection.taskId}`,
    `Context level: ${selection.level}`,
    "",
    ...budgetLines,
    "Files:",
    ...fileLines,
    ...(selection.sections
      ? Object.entries(selection.sections).flatMap(([file, excerpt]) => [
          "",
          `### ${file}`,
          excerpt,
        ])
      : []),
    ...(selection.sectionWarning ? ["", `Section warning: ${selection.sectionWarning}`] : []),
    ...(selection.diagnostics && selection.diagnostics.length > 0
      ? ["", "Diagnostics:", ...selection.diagnostics.map((diagnostic) => `- ${diagnostic.message}`)]
      : []),
    ...(selection.modeGuidance
      ? [
          "",
          "Mode guidance:",
          ...selection.modeGuidance.map((rule) => `- ${rule}`),
        ]
      : []),
    "",
  ].join("\n");
}
