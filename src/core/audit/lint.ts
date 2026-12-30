import { resolveContainedRepositoryPath } from "../config/paths.js";
import { isOperationalContextPath, inspectVerificationPaths } from "../init/operational-paths.js";
import { inspectTrackedApkOperationalArtifacts } from "../init/index.js";
import { lstat, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";

import { listAgents } from "../agents/index.js";
import { readAgenticConfigFile } from "../config/index.js";
import { inspectTaskContracts, renderTaskContractInspection, TASK_MANUAL_MIGRATION, type TaskContractInspection } from "../config/compatibility.js";
import { contextByteUnits, selectTaskContext } from "../docs/context.js";
import { classifyLegacyAgentExports } from "../exporters/index.js";
import { syncAgentExports } from "../sync/index.js";
import { inspectArchiveGitSafety } from "../tasks/archive-git-safety.js";
import {
  packagedDistTaskContractBlockers,
  repositoryPackagedDistContract,
  resolveTaskPolicy,
  findTaskPathContractOverlaps,
  renderTaskPathContractOverlap,
  taskPathPatternIssue,
  validateTaskDependencies,
  verificationCommandIssue,
  type ProjectTask,
  type ProjectTaskFile,
} from "../tasks/index.js";

export type TaskLintFindingLevel = "error" | "warning" | "info";

export interface TaskLintFinding {
  level: TaskLintFindingLevel;
  code: string;
  area: string;
  message: string;
  path?: string;
  taskId?: string;
}

export interface TaskLintSyncSummary {
  checked: string[];
  current: string[];
  missing: string[];
  stale: string[];
}

export type TaskLintContextCategory =
  | "canonical-instructions"
  | "task-contract"
  | "required-context"
  | "selected-context";

export interface TaskLintContextEstimate {
  category: TaskLintContextCategory;
  files: string[];
  units: number;
}

export interface TaskLintContextHygiene {
  estimates: TaskLintContextEstimate[];
  uniqueFiles: number;
  initialLoadUnits: number;
  overlap: string[];
  missing: string[];
  unavailable: string[];
}

export interface TaskLintResult {
  taskInspection: TaskContractInspection;
  taskCount: number;
  checkedTaskFiles: string[];
  findings: TaskLintFinding[];
  sync: TaskLintSyncSummary;
  contextHygiene: TaskLintContextHygiene;
  hasErrors: boolean;
}

interface TaskDocument {
  path: string;
  task?: ProjectTask;
  rawId?: string;
}

function normalizeRepoPath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "");
}

function isMissingFileError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

function addFinding(
  findings: TaskLintFinding[],
  finding: TaskLintFinding,
): void {
  findings.push(finding);
}

async function readTaskDocuments(
  rootDirectory: string,
  taskDirectory: string,
  findings: TaskLintFinding[],
): Promise<{ active: ProjectTaskFile[]; archived: ProjectTaskFile[]; documents: TaskDocument[]; paths: string[]; inspection: TaskContractInspection }> {
  const { inspection, parsed } = await inspectTaskContracts(rootDirectory, taskDirectory);
  const byPath = new Map(parsed.map((file) => [file.path, file.task]));
  const documents: TaskDocument[] = inspection.entries.map((entry) => ({
    path: entry.path, rawId: entry.rawId, task: byPath.get(entry.path),
  }));
  for (const entry of inspection.entries) {
    if (entry.status === "parseable") continue;
    addFinding(findings, {
      level: "error", code: entry.status === "incompatible" ? "task-malformed" : `task-${entry.status}`,
      area: "tasks", path: entry.path, ...(entry.rawId ? { taskId: entry.rawId } : {}),
      message: `${entry.issues.join("; ")}${entry.omittedIssues > 0 ? `; ${entry.omittedIssues} more issues omitted` : ""}`,
    });
  }
  for (const diagnostic of inspection.diagnostics) {
    addFinding(findings, { level: "error", code: "task-inspection-incomplete", area: "tasks", message: diagnostic });
  }
  if (inspection.coverage.incompatible > 0 || !inspection.coverage.complete) {
    addFinding(findings, {
      level: "info", code: "task-manual-migration", area: "tasks",
      message: TASK_MANUAL_MIGRATION.map((step, index) => `${index + 1}. ${step}`).join(" "),
    });
  }
  return {
    inspection,
    active: parsed.filter((file) => !file.archived).map(({ path, task }) => ({ path: join(rootDirectory, path), task })),
    archived: parsed.filter((file) => file.archived).map(({ path, task }) => ({ path: join(rootDirectory, path), task })),
    documents,
    paths: inspection.entries.filter((entry) => ["parseable", "incompatible"].includes(entry.status)).map((entry) => entry.path),
  };
}

function duplicateIds(documents: readonly TaskDocument[]): string[] {
  const counts = new Map<string, number>();
  for (const document of documents) {
    const id = document.task?.id ?? document.rawId;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([id]) => id)
    .sort();
}

function lintPathContracts(
  task: ProjectTask,
  findings: TaskLintFinding[],
  path: string,
): void {
  const patterns = [
    ...task.allowedFiles.map((pattern) => ({ pattern, kind: "allowed" })),
    ...task.forbiddenFiles.map((pattern) => ({ pattern, kind: "forbidden" })),
  ];
  for (const { pattern, kind } of patterns) {
    const issue = taskPathPatternIssue(pattern);
    if (issue) {
      addFinding(findings, {
        level: "error",
        code: "path-pattern-invalid",
        area: "paths",
        message: `${kind} pattern ${JSON.stringify(pattern)}: ${issue}.`,
        path,
        taskId: task.id,
      });
    }
  }

  for (const overlap of findTaskPathContractOverlaps(task.allowedFiles, task.forbiddenFiles)) {
    addFinding(findings, {
      level: "error",
      code: "path-contract-contradiction",
      area: "paths",
      message: renderTaskPathContractOverlap(overlap),
      path,
      taskId: task.id,
    });
  }
}

function lintTaskPolicy(
  task: ProjectTask,
  findings: TaskLintFinding[],
  path: string,
): void {
  const policy = resolveTaskPolicy(task);
  for (const blocker of policy.blockers) {
    const hard = blocker.includes("conflicting policy rules")
      || blocker.includes("no-verification")
      || blocker.includes("no-review")
      || blocker.includes("local-only")
      || blocker.startsWith("packaged-source:");
    addFinding(findings, {
      level: hard ? "error" : "warning",
      code: "policy-blocker",
      area: "policy",
      message: blocker,
      path,
      taskId: task.id,
    });
  }
  for (const diagnostic of policy.diagnostics) {
    const operational = diagnostic.startsWith("Operational acceptance advisory:");
    addFinding(findings, {
      level: diagnostic.includes("Conflicting") ? "error" : "warning",
      code: operational ? "operational-acceptance-advisory" : "policy-diagnostic",
      area: operational ? "evidence" : "policy",
      message: diagnostic,
      path,
      taskId: task.id,
    });
  }
}

function lintTaskStateOwner(
  task: ProjectTask,
  registeredAgents: ReadonlySet<string>,
  agentRegistryAvailable: boolean,
  findings: TaskLintFinding[],
  path: string,
): void {
  if (["todo", "blocked", "canceled"].includes(task.state) && task.owner !== "none") {
    addFinding(findings, {
      level: "error",
      code: "state-owner-mismatch",
      area: "workflow",
      message: `${task.state} task must have Owner: none; found ${task.owner}.`,
      path,
      taskId: task.id,
    });
  }
  if (["doing", "review"].includes(task.state) && !registeredAgents.has(task.owner)) {
    // Agent registry state is intentionally untracked runtime state. A clean
    // checkout has no local registry, so ownership cannot be verified there;
    // only treat a missing owner as a hard error when a local registry exists.
    addFinding(findings, {
      level: agentRegistryAvailable ? "error" : "warning",
      code: agentRegistryAvailable ? "owner-unregistered" : "owner-unverified",
      area: "workflow",
      message: agentRegistryAvailable
        ? `Owner ${task.owner} is not registered for ${task.state} task.`
        : `Owner ${task.owner} cannot be verified locally because no agent registry is present for ${task.state} task.`,
      path,
      taskId: task.id,
    });
  }
}

function sortFindings(findings: readonly TaskLintFinding[]): TaskLintFinding[] {
  const levelOrder: Record<TaskLintFindingLevel, number> = { error: 0, warning: 1, info: 2 };
  return [...findings].sort((left, right) => (
    levelOrder[left.level] - levelOrder[right.level]
    || left.area.localeCompare(right.area)
    || left.code.localeCompare(right.code)
    || (left.taskId ?? "").localeCompare(right.taskId ?? "")
    || (left.path ?? "").localeCompare(right.path ?? "")
    || left.message.localeCompare(right.message)
  ));
}

const ALWAYS_LOADED_INSTRUCTION_FILES = ["AGENTS.md", "CLAUDE.md", "GEMINI.md"] as const;

/** A command-like line a reviewer could repeat across instructions/contracts. Intentionally conservative. */
const COMMAND_LINE = /^(?:[-*]\s+|\d+\.\s+)?`?(?:pnpm|npm|npx|node|git|apk|apkit)\b/;

async function fileExists(rootDirectory: string, path: string): Promise<boolean> {
  try {
    await stat(join(rootDirectory, path));
    return true;
  } catch (error: unknown) {
    if (isMissingFileError(error)) return false;
    throw error;
  }
}

async function estimateFileUnits(
  rootDirectory: string,
  path: string,
  unavailable: Set<string>,
): Promise<number> {
  try {
    const entry = await lstat(await resolveContainedRepositoryPath(rootDirectory, path, "file"));
    if (!entry.isFile()) throw new Error("Unavailable context file.");
    return contextByteUnits(entry.size);
  } catch (error: unknown) {
    if (!isMissingFileError(error)) unavailable.add(path);
    return 0;
  }
}

function normalizedCommandLine(line: string): string | undefined {
  const trimmed = line.replace(/\s+$/, "").trim();
  if (trimmed.length === 0 || !COMMAND_LINE.test(trimmed)) return undefined;
  return trimmed.replace(/\s+/g, " ");
}

/**
 * Advisory, read-only context-hygiene estimates and exact-repetition findings.
 * Uses canonical APK units (ceil(UTF-8 bytes / 4)), counts each selected source
 * once for the initial-load total, and never emits error-level findings or
 * mutates files. Missing explicit references stay advisory because a path may be
 * a planned output.
 */
async function evaluateContextHygiene(
  rootDirectory: string,
  taskDirectory: string,
  documents: { active: ProjectTaskFile[]; documents: TaskDocument[] },
  findings: TaskLintFinding[],
): Promise<TaskLintContextHygiene> {
  const unavailable = new Set<string>();
  const sizes = new Map<string, number>();
  const sizeOf = async (path: string): Promise<number> => {
    if (!sizes.has(path)) sizes.set(path, await estimateFileUnits(rootDirectory, path, unavailable));
    return sizes.get(path) ?? 0;
  };

  const instructionSet = new Set<string>();
  for (const path of ALWAYS_LOADED_INSTRUCTION_FILES) {
    if (await fileExists(rootDirectory, path)) instructionSet.add(path);
  }

  const taskContractSet = new Set(
    documents.active.map((file) => normalizeRepoPath(relative(rootDirectory, file.path))),
  );

  const required = new Set<string>();
  const missing = new Set<string>();
  const declaredExternal = new Set<string>();
  for (const file of documents.active) {
    for (const reference of file.task.externalEvidence ?? []) {
      declaredExternal.add(normalizeRepoPath(reference));
    }
  }
  for (const file of documents.active) {
    for (const reference of file.task.contextFiles) {
      if (isOperationalContextPath(reference) || declaredExternal.has(normalizeRepoPath(reference))) continue;
      const path = normalizeRepoPath(reference);
      if (path.includes("*")) continue;
      if (await fileExists(rootDirectory, path)) required.add(path);
      else missing.add(path);
    }
  }

  const selectedExtra = new Set<string>();
  for (const file of documents.active) {
    const selection = selectTaskContext(file.task, 3, {
      taskDirectory,
      taskFile: normalizeRepoPath(relative(rootDirectory, file.path)),
    });
    for (const reference of selection.files) {
      const path = normalizeRepoPath(reference);
      if (
        !required.has(path)
        && !instructionSet.has(path)
        && !taskContractSet.has(path)
        && await fileExists(rootDirectory, path)
      ) {
        selectedExtra.add(path);
      }
    }
  }

  const categories: Array<{ category: TaskLintContextCategory; files: string[] }> = [
    { category: "canonical-instructions", files: [...instructionSet].sort() },
    { category: "task-contract", files: [...taskContractSet].sort() },
    { category: "required-context", files: [...required].sort() },
    { category: "selected-context", files: [...selectedExtra].sort() },
  ];

  const estimates: TaskLintContextEstimate[] = [];
  const union = new Set<string>();
  for (const { category, files } of categories) {
    let units = 0;
    for (const file of files) {
      units += await sizeOf(file);
      union.add(file);
    }
    estimates.push({ category, files, units });
  }
  const initialLoadUnits = [...union].reduce((sum, file) => sum + (sizes.get(file) ?? 0), 0);
  const overlap = [...union]
    .filter((file) => categories.filter((category) => category.files.includes(file)).length > 1)
    .sort();

  for (const file of documents.active) {
    const references = new Map<string, number>();
    for (const reference of file.task.contextFiles) {
      const path = normalizeRepoPath(reference);
      references.set(path, (references.get(path) ?? 0) + 1);
    }
    for (const [path, count] of [...references].filter(([, count]) => count > 1).sort()) {
      addFinding(findings, {
        level: "info",
        code: "context-reference-repeated",
        area: "context-hygiene",
        message: `Task ${file.task.id} lists context ${path} ${count} times; remove the duplicate reference.`,
        path,
        taskId: file.task.id,
      });
    }
  }

  for (const path of [...instructionSet].sort()) {
    let content: string;
    try {
      content = await readFile(join(rootDirectory, path), "utf8");
    } catch {
      continue;
    }
    const locations = new Map<string, number[]>();
    content.split(/\r?\n/).forEach((line, index) => {
      const normalized = normalizedCommandLine(line);
      if (!normalized) return;
      const lines = locations.get(normalized) ?? [];
      lines.push(index + 1);
      locations.set(normalized, lines);
    });
    for (const [, lines] of [...locations].filter(([, lines]) => lines.length > 1).sort()) {
      addFinding(findings, {
        level: "info",
        code: "context-duplicate-command",
        area: "context-hygiene",
        message: `Command line repeated ${lines.length} times at ${path}:${lines.join(", ")}; deliberate repetition may be valid.`,
        path,
      });
    }
  }

  try {
    for (const legacy of await classifyLegacyAgentExports(rootDirectory)) {
      if (legacy.status !== "generated") continue;
      addFinding(findings, {
        level: "info",
        code: "context-legacy-duplicate",
        area: "context-hygiene",
        message: `Legacy generated policy copy ${legacy.outputPath} is present; prefer the canonical AGENTS.md import.`,
        path: legacy.outputPath,
      });
    }
  } catch {
    // Legacy classification is advisory; a failure must not fail lint.
  }

  for (const path of [...missing].sort()) {
    addFinding(findings, {
      level: "info",
      code: "context-reference-missing",
      area: "context-hygiene",
      message: `Context reference ${path} is not present; verify it is not a planned output.`,
      path,
    });
  }

  return {
    estimates,
    uniqueFiles: union.size,
    initialLoadUnits,
    overlap,
    missing: [...missing].sort(),
    unavailable: [...unavailable].sort(),
  };
}

export async function lintRepositoryContracts(rootDirectory: string): Promise<TaskLintResult> {
  const findings: TaskLintFinding[] = [];
  let taskDirectory = ".tasks";
  try {
    taskDirectory = (await readAgenticConfigFile(rootDirectory)).taskDirectory;
  } catch (error: unknown) {
    addFinding(findings, {
      level: "error",
      code: "config-invalid",
      area: "config",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  const inventory = await inspectTrackedApkOperationalArtifacts(rootDirectory);
  if (inventory.count || inventory.status === "unknown" || inventory.status === "incomplete") {
    addFinding(findings, {
      level: "warning", area: "operational", code: "operational-index",
      message: inventory.count ? `${inventory.count} tracked APK operational artifacts. Preserve evidence and inspect apk doctor before changing the index.`
        : "Operational index inspection incomplete. Check apk doctor.",
    });
  }
  for (const message of await inspectVerificationPaths(rootDirectory, inventory.status !== "not-applicable")) {
    addFinding(findings, { level: "warning", area: "operational", code: "verification-paths", message });
  }

  const documents = await readTaskDocuments(rootDirectory, taskDirectory, findings);
  for (const { task, path } of documents.active) {
    if (task.state === "done" || task.state === "canceled") continue;
    const issue = verificationCommandIssue(task);
    if (issue) addFinding(findings, {
      level: "error",
      code: "verification-command-invalid",
      area: "verification",
      message: issue,
      path: normalizeRepoPath(relative(rootDirectory, path)),
      taskId: task.id,
    });
  }
  const ids = duplicateIds(documents.documents);
  for (const id of ids) {
    addFinding(findings, {
      level: "error",
      code: "duplicate-task-id",
      area: "tasks",
      message: `Task id ${id} is used by multiple task files.`,
      taskId: id,
    });
  }

  const dependencyIssues = validateTaskDependencies(documents.active, documents.archived);
  for (const issue of dependencyIssues) {
    addFinding(findings, {
      level: "error",
      code: issue.kind === "cycle" ? "dependency-cycle" : issue.kind === "requirement" ? "dependency-requirement-invalid" : "dependency-missing",
      area: "dependencies",
      message: issue.message,
      taskId: issue.taskId,
    });
  }

  const registeredAgents = new Set((await listAgents(rootDirectory)).map((agent) => agent.id));
  const archiveTargets = [
    ...documents.active.filter((file) => ["done", "canceled"].includes(file.task.state)).map((file) => ({
      file, destination: `${taskDirectory.replace(/\/$/, "")}/archive/${file.path.split(/[\\/]/).pop()!}`,
    })),
    ...documents.archived.map((file) => ({ file, destination: normalizeRepoPath(relative(rootDirectory, file.path)) })),
  ];
  const archiveSafety = await inspectArchiveGitSafety(rootDirectory, archiveTargets.map((target) => target.destination));
  for (const { file, destination } of archiveTargets) {
    const safety = archiveSafety.get(destination);
    if (safety?.blocker) addFinding(findings, {
      level: "warning",
      code: safety.status === "ignored" ? "archive-destination-ignored" : "archive-git-inspection-failed",
      area: "archive",
      message: `${destination}: ${safety.blocker}`,
      path: normalizeRepoPath(relative(rootDirectory, file.path)),
      taskId: file.task.id,
    });
  }
  const packagedDistContract = await repositoryPackagedDistContract(rootDirectory);
  for (const file of [...documents.active, ...documents.archived]) {
    const path = normalizeRepoPath(relative(rootDirectory, file.path));
    if (file.task.dependsOn.includes(file.task.id)) {
      addFinding(findings, {
        level: "error",
        code: "self-dependency",
        area: "dependencies",
        message: `Task ${file.task.id} depends on itself.`,
        path,
        taskId: file.task.id,
      });
    }
    lintPathContracts(file.task, findings, path);
    lintTaskPolicy(file.task, findings, path);
    if (packagedDistContract.shipsCommittedDist) {
      for (const message of packagedDistTaskContractBlockers(file.task, {
        buildScriptAvailable: packagedDistContract.buildScriptAvailable,
        checkCommand: packagedDistContract.checkCommand,
      })) {
        addFinding(findings, {
          level: "error",
          code: "packaged-dist-contract",
          area: "packaging",
          message,
          path,
          taskId: file.task.id,
        });
      }
    }
    lintTaskStateOwner(file.task, registeredAgents, registeredAgents.size > 0, findings, path);
  }

  let sync: TaskLintSyncSummary = { checked: [], current: [], missing: [], stale: [] };
  try {
    const syncResult = await syncAgentExports(rootDirectory);
    sync = {
      checked: syncResult.checked,
      current: syncResult.current,
      missing: syncResult.missing,
      stale: syncResult.stale,
    };
    for (const path of sync.missing) {
      addFinding(findings, {
        level: "error",
        code: "generated-file-missing",
        area: "exports",
        message: `Generated file ${path} is missing.`,
        path,
      });
    }
    for (const path of sync.stale) {
      addFinding(findings, {
        level: "error",
        code: "generated-file-stale",
        area: "exports",
        message: `Generated file ${path} is stale.`,
        path,
      });
    }
  } catch (error: unknown) {
    addFinding(findings, {
      level: "error",
      code: "exports-check-failed",
      area: "exports",
      message: error instanceof Error ? error.message : String(error),
    });
  }

  const contextHygiene = await evaluateContextHygiene(rootDirectory, taskDirectory, documents, findings);

  const sortedFindings = sortFindings(findings);
  return {
    taskInspection: documents.inspection,
    taskCount: documents.paths.length,
    checkedTaskFiles: documents.paths,
    findings: sortedFindings,
    sync,
    contextHygiene,
    hasErrors: sortedFindings.some((finding) => finding.level === "error"),
  };
}

export function renderTaskLintResult(
  result: TaskLintResult,
  json = false,
): string {
  if (json) return `${JSON.stringify(result, null, 2)}\n`;
  return [
    `Task lint: ${result.hasErrors ? "fail" : result.findings.length > 0 ? "warning" : "pass"}`,
    `Task files checked: ${result.taskCount}`,
    ...renderTaskContractInspection(result.taskInspection).slice(0, 2),
    `Generated files checked: ${result.sync.checked.length}`,
    `Findings: ${result.findings.length}`,
    ...(result.findings.length > 0
      ? result.findings.map((finding) => [
        `- ${finding.level.toUpperCase()} ${finding.code} ${finding.area}: ${finding.message}`,
        finding.taskId ? `  task: ${finding.taskId}` : undefined,
        finding.path ? `  path: ${finding.path}` : undefined,
      ].filter((line): line is string => line !== undefined).join("\n"))
      : ["- none"]),
    `Context estimate (advisory): ${result.contextHygiene.initialLoadUnits} units across ${result.contextHygiene.uniqueFiles} unique file(s)`,
    ...result.contextHygiene.estimates.map(
      (estimate) => `  - ${estimate.category}: ${estimate.units} units / ${estimate.files.length} file(s)`,
    ),
    ...(result.contextHygiene.overlap.length > 0
      ? [`  overlap: ${result.contextHygiene.overlap.join(", ")}`]
      : []),
    ...(result.contextHygiene.missing.length > 0
      ? [`  missing: ${result.contextHygiene.missing.join(", ")}`]
      : []),
    ...(result.contextHygiene.unavailable.length > 0
      ? [`  unavailable: ${result.contextHygiene.unavailable.join(", ")}`]
      : []),
    "",
  ].join("\n");
}
