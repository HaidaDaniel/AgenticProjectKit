import { continuation, continuationTasks, hasActiveContinuation, proveForeignContinuation } from "./review-continuation.js";
import { readVerifiedArchiveFile, scanArchiveReferences, verifyArchiveMovedFile, type ArchiveProgress, type ArchiveScanStats } from "./archive-references.js";
import { dependencyOutcomeRequirement, parseDependencySpecs, parseTaskOutcome, renderDependencySpecs, TASK_OUTCOMES, type TaskOutcome } from "./outcomes.js";
import { parseCheckIgnoreOutput, runCheckIgnore } from "../init/operational-paths.js";
import { MAX_TASK_ATTRIBUTION_COMMITS, MAX_TASK_ATTRIBUTION_FILES, renderScopeAttribution } from "./attribution.js";
import { withLifecycleAdmission, withLifecycleCheckoutAdmission } from "../repository/lifecycle-publication.js";
import type { HistoricalCompletionFormat } from "./completion-format.js";
import { readDiagnosticSnapshot, type TaskDiagnosticSnapshot } from "./diagnostics.js";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { appendFile, chmod, link, lstat, mkdir, open, opendir, readFile, readlink, readdir, realpath, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { constants as osConstants } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createInterface } from "node:readline";

import { appendRunLog, listAgents, readAuthoritativeRunLog, requireAgent } from "../agents/index.js";
import { resolveContainedAgenticPath, resolveContainedRepositoryPath, repositoryRelativeDirectoryIssue } from "../config/paths.js";
import { readAgenticConfigFile } from "../config/index.js";
import {
  appendTaskEvidence,
  validCompletionExclusions,
  compareTaskEvidenceFreshness,
  readTaskEvidence,
  readTaskEvidenceWithSources,
  type TaskEvidenceCandidateSubject,
  type TaskEvidenceRecord,
  type TaskEvidenceResult,
  type TaskEvidenceType,
  TASK_EVIDENCE_COMMAND_MAX_LENGTH,
  TASK_EVIDENCE_REFERENCE_MAX_LENGTH,
  TASK_EVIDENCE_SUMMARY_MAX_LENGTH,
} from "./evidence.js";
import {
  TASK_APK_OPERATIONS,
  currentApkIdentity,
  runTaskApkOperation,
  type TaskApkOperation,
  type TaskApkOperationRunner,
} from "./apk-verification.js";
import { captureTaskCompletionCandidate, evaluateTaskCompletionGate, validForeignCompletionEvidence } from "./gate.js";
import { resolveTaskPolicy, taskEvidenceCategoryBlockers, taskEvidenceCategoryRemediation } from "./policy.js";
import {
  LifecycleInputChanged, assertLifecycleCheckoutRoot, assertLifecycleSourceInventory, lifecycleGitArgs, lifecycleGitEnvironment,
  listLifecycleSources, readLifecycleTextFiles, rejectGitAuthorityOverrides, requireCompleteGitHistory,
  requireLifecycleCheckoutRoot, type LifecycleSourceDiscovery,
} from "../repository/lifecycle-sources.js";
import { PROCESS_START, withLocalMutationLock } from "./lock.js";
import {
  appendVerificationRunRecord,
  readVerificationRunRecords,
  startVerificationRun,
  VERIFICATION_RUNS_LOCK_PATH,
  VERIFICATION_RUNS_PATH,
  type VerificationRunCheckout,
  type VerificationRunRecord,
} from "./verification-runs.js";
import { inspectVerificationGuardians, recordVerificationGuardian, spawnVerificationGuardian } from "./verification-processes.js";
import { withCommonTaskLock } from "./common-lock.js";
import { inspectArchiveGitSafety } from "./archive-git-safety.js";
import { observedExecFile, withPerfSpan } from "../perf/index.js";

const DEFAULT_TASK_COMMAND_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_TASK_COMMAND_TIMEOUT_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TASK_OUTPUT_CAPTURE_BYTES = 2 * 1024 * 1024;
const MIN_TASK_OUTPUT_CAPTURE_BYTES = 1024;
const MAX_TASK_OUTPUT_CAPTURE_BYTES = 64 * 1024 * 1024;
const TASK_COMMAND_DRAIN_SETTLE_MS = 250;
const TASK_GUARDIAN_UNRESOLVED = "APK_GUARDIAN_UNRESOLVED";
const TASK_COMMAND_DETAIL_EXCERPT_BYTES = 512;
export const TASK_VERIFICATION_REFERENCE_MAX_LENGTH = TASK_EVIDENCE_REFERENCE_MAX_LENGTH;
export const TASK_VERIFICATION_SUMMARY_MAX_LENGTH = TASK_EVIDENCE_SUMMARY_MAX_LENGTH;
const MAX_TASK_EPOCH_COMMITS = 4096;
const MAX_MERGED_EPOCH_PROOFS = 16;
const MAX_LEGACY_EPOCH_CLOCK_DRIFT_MS = 1000;
export const MAX_TASK_CONTRACT_UNITS = 100_000;
const MAX_LEGACY_EPOCH_IDENTITY_BYTES = 100_000;
const MAX_LEGACY_EPOCH_HASH_ATTEMPTS = 10_000;

export const TASK_STATES = [
  "todo",
  "doing",
  "review",
  "done",
  "blocked",
  "canceled",
] as const;
export type TaskState = (typeof TASK_STATES)[number];

export const ACTIVE_TASK_STATES = [
  "todo",
  "doing",
  "review",
  "blocked",
] as const;
export type ActiveTaskState = (typeof ACTIVE_TASK_STATES)[number];

export type DependencyIssueKind = "missing" | "cycle" | "requirement";

export interface DependencyIssue {
  kind: DependencyIssueKind;
  taskId: string;
  message: string;
}

export const TASK_MODES = [
  "discovery",
  "mvp",
  "product",
  "production",
  "maintenance",
  "audit",
  "adopt",
] as const;
export type TaskMode = (typeof TASK_MODES)[number];

export const TASK_RISKS = ["low", "medium", "high", "critical"] as const;
export type TaskRisk = (typeof TASK_RISKS)[number];

export const TASK_BASELINES_PATH = ".agentic/task-baselines.jsonl";
const TASK_BASELINE_JOURNAL_LOCK = ".agentic/task-baselines.append.lock";

export const TASK_VERIFICATION_TYPES = ["automated", "manual"] as const;
export type TaskVerificationType = (typeof TASK_VERIFICATION_TYPES)[number];

export const TASK_VERIFICATION_ENVIRONMENTS = ["static", "ci", "local", "live"] as const;
export type TaskVerificationEnvironment = (typeof TASK_VERIFICATION_ENVIRONMENTS)[number];

export const TASK_VERIFICATION_PROFILES = ["deterministic", "integration", "trusted", "report"] as const;
export type TaskVerificationProfile = (typeof TASK_VERIFICATION_PROFILES)[number];

export interface TaskVerificationCheck {
  id: string;
  type: TaskVerificationType;
  required: boolean;
  environment: TaskVerificationEnvironment;
  profile: TaskVerificationProfile;
  /** Explicitly declares that this check measures a benchmark result. */
  evidenceType?: "benchmark";
  /** Read-only APK operation dispatched by the currently running APK process. */
  apkOperation?: TaskApkOperation;
  command?: string;
  instruction?: string;
  artifact?: string;
  evidence?: string;
  evidenceRef?: string;
  summary?: string;
}

export interface ProjectTask {
  id: string;
  title: string;
  state: TaskState;
  owner: string;
  mode: TaskMode;
  lane: string;
  type?: string;
  scope: string[];
  risk: TaskRisk;
  parallel: boolean;
  dependsOn: string[];
  /** Optional per-edge outcome requirements on existing dependency edges. */
  dependencyOutcomes?: Record<string, TaskOutcome>;
  tags: string[];
  goal: string;
  contextFiles: string[];
  externalEvidence?: string[];
  allowedFiles: string[];
  forbiddenFiles: string[];
  steps: string[];
  acceptanceCriteria: string[];
  correctnessAssumptions?: string[];
  invariants?: string[];
  requiredEvidence?: string[];
  reviewQuestions?: string[];
  counterexampleSearches?: string[];
  /** Structured checks; absent only on in-memory legacy task objects. */
  verification?: TaskVerificationCheck[];
  /** Backward-compatible automated command projection. */
  verificationCommands: string[];
  /** Optional opt-in outcome declaration for an investigation contract. */
  outcome?: TaskOutcome;
  documentationUpdates: string[];
  notes: string[];
}

export interface ProjectTaskFile {
  path: string;
  task: ProjectTask;
}

export interface NextTaskSelection {
  path: string;
  task: ProjectTask;
  contextCommand: string;
}

export class TaskFormatError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid task file:\n- ${issues.join("\n- ")}`);
    this.name = "TaskFormatError";
    this.issues = issues;
  }
}

type SectionKey =
  | "goal"
  | "contextFiles"
  | "externalEvidence"
  | "allowedFiles"
  | "forbiddenFiles"
  | "steps"
  | "acceptanceCriteria"
  | "correctnessAssumptions"
  | "invariants"
  | "requiredEvidence"
  | "reviewQuestions"
  | "counterexampleSearches"
  | "outcome"
  | "verification"
  | "verificationCommands"
  | "documentationUpdates"
  | "notes";

const SECTION_TITLES: Record<string, SectionKey> = {
  Goal: "goal",
  "Context files": "contextFiles",
  "External evidence": "externalEvidence",
  "Files allowed to edit": "allowedFiles",
  "Files forbidden to edit": "forbiddenFiles",
  Steps: "steps",
  "Acceptance criteria": "acceptanceCriteria",
  "Correctness assumptions": "correctnessAssumptions",
  Invariants: "invariants",
  "Required evidence": "requiredEvidence",
  "Review questions": "reviewQuestions",
  "Counterexample searches": "counterexampleSearches",
  Outcome: "outcome",
  Verification: "verification",
  "Verification commands": "verificationCommands",
  "Documentation updates": "documentationUpdates",
  Notes: "notes",
};

const SECTION_ORDER: readonly [SectionKey, string][] = [
  ["goal", "Goal"],
  ["contextFiles", "Context files"],
  ["externalEvidence", "External evidence"],
  ["allowedFiles", "Files allowed to edit"],
  ["forbiddenFiles", "Files forbidden to edit"],
  ["steps", "Steps"],
  ["acceptanceCriteria", "Acceptance criteria"],
  ["correctnessAssumptions", "Correctness assumptions"],
  ["invariants", "Invariants"],
  ["requiredEvidence", "Required evidence"],
  ["reviewQuestions", "Review questions"],
  ["counterexampleSearches", "Counterexample searches"],
  ["outcome", "Outcome"],
  ["verificationCommands", "Verification commands"],
  ["documentationUpdates", "Documentation updates"],
  ["notes", "Notes"],
];

function requireOneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  label: string,
  issues: string[],
): T {
  if ((allowed as readonly string[]).includes(value)) {
    return value as T;
  }

  issues.push(`${label} must be one of: ${allowed.join(", ")}.`);
  return allowed[0];
}

type ListParseMode = "prose" | "single-line";

function indentationColumns(value: string): number {
  let columns = 0;
  for (const character of value) {
    columns += character === "\t" ? 4 - (columns % 4) : 1;
  }
  return columns;
}

function removeIndentColumns(line: string, columnsToRemove: number): string {
  let columns = 0;
  let index = 0;
  while (index < line.length && columns < columnsToRemove) {
    const character = line[index];
    if (character !== " " && character !== "\t") {
      break;
    }
    columns += character === "\t" ? 4 - (columns % 4) : 1;
    index += 1;
  }

  return `${" ".repeat(Math.max(0, columns - columnsToRemove))}${line.slice(index)}`;
}

function parseList(
  text: string,
  section: string,
  mode: ListParseMode = "prose",
): string[] {
  const lines = text.split("\n");
  const marker = (line: string): { indent: number; content: string } | undefined => {
    const leading = /^[ \t]*/.exec(line)?.[0] ?? "";
    const match = /^(?:-\s+|\d+\.\s+)(.*)$/.exec(line.slice(leading.length));
    return match
      ? { indent: indentationColumns(leading), content: match[1].trim() }
      : undefined;
  };
  const markerIndents = lines
    .map((line) => marker(line)?.indent)
    .filter((indent): indent is number => indent !== undefined);
  if (mode === "prose" && markerIndents.length === 0) {
    const plainText = text.trim();
    return plainText.length > 0 ? [plainText] : [];
  }
  const baseIndent = markerIndents.length > 0 ? Math.min(...markerIndents) : 0;
  const items: string[] = [];
  let current: string[] | undefined;
  let pendingBlankLines = 0;

  const fail = (lineNumber: number, reason: string): never => {
    throw new TaskFormatError([`Section "${section}" line ${lineNumber} ${reason}`]);
  };
  const flush = (): void => {
    if (!current) {
      return;
    }
    const value = current.join("\n").trim();
    const normalized = value.replace(/^`(.+)`$/, "$1").trim();
    if (normalized.length > 0) {
      items.push(normalized);
    }
    current = undefined;
  };

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const parsedMarker = marker(line);
    if (line.trim().length === 0) {
      if (current) {
        pendingBlankLines += 1;
      }
      return;
    }

    if (parsedMarker && parsedMarker.indent <= baseIndent) {
      flush();
      current = [parsedMarker.content];
      pendingBlankLines = 0;
      return;
    }

    if (mode === "single-line") {
      fail(
        lineNumber,
        `must keep each ${section === "Verification" ? "JSON check" : "entry"} on a single physical list line; multiline continuation is unsupported.`,
      );
    }

    if (!current) {
      fail(lineNumber, "must start with a bullet or numbered list item.");
    }
    const currentItem = current!;

    const leading = /^[ \t]*/.exec(line)?.[0] ?? "";
    const indent = indentationColumns(leading);
    if (indent < baseIndent + 2) {
      fail(
        lineNumber,
        `has unsupported continuation indentation; indent continuation content at least two columns deeper than the shallowest list marker.`,
      );
    }
    if (pendingBlankLines > 1) {
      fail(lineNumber, "has more than one blank line before a continuation; use one blank line for a paragraph break.");
    }

    if (pendingBlankLines === 1) {
      currentItem.push("");
    }
    currentItem.push(removeIndentColumns(line, baseIndent + 2));
    pendingBlankLines = 0;
  });

  flush();
  return items;
}

function parseSteps(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .map((line) => line.replace(/^\d+\.\s+/, ""))
    .filter((line) => line.length > 0);
}

function parseCsv(text: string): string[] {
  if (text === "none") {
    return [];
  }

  return text
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function renderCsv(items: readonly string[]): string {
  return items.length === 0 ? "none" : items.join(",");
}

function renderList(
  items: readonly string[],
  section: string,
  mode: ListParseMode = "prose",
): string {
  return items.map((item) => {
    if (mode === "single-line" && /[\r\n]/.test(item)) {
      throw new TaskFormatError([`Section "${section}" must keep each entry on one physical list line.`]);
    }

    const lines = item.split(/\r\n|\n|\r/);
    return lines
      .map((line, index) => index === 0 ? `- ${line}` : line.length === 0 ? "" : `  ${line}`)
      .join("\n");
  }).join("\n");
}

function renderSteps(items: readonly string[]): string {
  return items.map((item, index) => `${index + 1}. ${item}`).join("\n");
}

function renderVerification(checks: readonly TaskVerificationCheck[]): string {
  return checks
    .map((check) => `- \`${JSON.stringify(check)}\``)
    .join("\n");
}

function addVerificationIssue(
  issues: string[],
  checkNumber: number,
  message: string,
): void {
  issues.push(`Verification check ${checkNumber} ${message}`);
}

function parseVerificationBoolean(
  value: unknown,
  checkNumber: number,
  issues: string[],
): boolean {
  if (typeof value === "boolean") {
    return value;
  }

  addVerificationIssue(issues, checkNumber, "required must be true or false.");
  return false;
}

function parseVerificationString(
  value: unknown,
  field: string,
  checkNumber: number,
  issues: string[],
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string" || value.trim().length === 0) {
    addVerificationIssue(issues, checkNumber, `${field} must be a non-empty string when provided.`);
    return undefined;
  }

  return value;
}

function validateVerificationReference(
  value: string | undefined,
  field: "artifact" | "evidence" | "evidenceRef",
  checkNumber: number,
  issues: string[],
): void {
  if (value === undefined) return;
  if (/[\r\n]/.test(value)) {
    addVerificationIssue(issues, checkNumber, `${field} must be a single-line short locator/reference; put narrative context in summary or Notes.`);
  }
  if (value.length > TASK_VERIFICATION_REFERENCE_MAX_LENGTH) {
    addVerificationIssue(issues, checkNumber, `${field} is a short locator/reference and must be at most ${TASK_VERIFICATION_REFERENCE_MAX_LENGTH} characters; put narrative context in summary or Notes.`);
  }
}

function validateVerificationSummary(
  value: string | undefined,
  checkNumber: number,
  issues: string[],
): void {
  if (value === undefined) return;
  if (/[\r\n]/.test(value)) {
    addVerificationIssue(issues, checkNumber, "summary must be single-line; use Notes for multiline narrative.");
  }
  if (value.length > TASK_VERIFICATION_SUMMARY_MAX_LENGTH) {
    addVerificationIssue(issues, checkNumber, `summary must be at most ${TASK_VERIFICATION_SUMMARY_MAX_LENGTH} characters.`);
  }
}

function parseVerificationCheck(
  value: unknown,
  checkNumber: number,
  issues: string[],
): TaskVerificationCheck | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    addVerificationIssue(issues, checkNumber, "must be a JSON object.");
    return undefined;
  }

  const raw = value as Record<string, unknown>;
  const id = parseVerificationString(raw.id, "id", checkNumber, issues) ?? `check-${checkNumber}`;
  const type = raw.type;
  const environment = raw.environment;
  const profile = raw.profile;

  if (!(TASK_VERIFICATION_TYPES as readonly unknown[]).includes(type)) {
    addVerificationIssue(issues, checkNumber, `type must be one of: ${TASK_VERIFICATION_TYPES.join(", ")}.`);
  }
  if (!(TASK_VERIFICATION_ENVIRONMENTS as readonly unknown[]).includes(environment)) {
    addVerificationIssue(issues, checkNumber, `environment must be one of: ${TASK_VERIFICATION_ENVIRONMENTS.join(", ")}.`);
  }
  if (!(TASK_VERIFICATION_PROFILES as readonly unknown[]).includes(profile)) {
    addVerificationIssue(issues, checkNumber, `profile must be one of: ${TASK_VERIFICATION_PROFILES.join(", ")}.`);
  }

  const command = parseVerificationString(raw.command, "command", checkNumber, issues);
  const instruction = parseVerificationString(raw.instruction, "instruction", checkNumber, issues);
  const artifact = parseVerificationString(raw.artifact, "artifact", checkNumber, issues);
  const evidence = parseVerificationString(raw.evidence, "evidence", checkNumber, issues);
  const evidenceRef = parseVerificationString(raw.evidenceRef, "evidenceRef", checkNumber, issues);
  const summary = parseVerificationString(raw.summary, "summary", checkNumber, issues);
  const evidenceType = parseVerificationString(raw.evidenceType, "evidenceType", checkNumber, issues);
  const apkOperation = parseVerificationString(raw.apkOperation, "apkOperation", checkNumber, issues);
  const validApkOperation = apkOperation !== undefined
    && (TASK_APK_OPERATIONS as readonly string[]).includes(apkOperation);

  if (apkOperation !== undefined && !validApkOperation) {
    addVerificationIssue(issues, checkNumber, `apkOperation must be one of: ${TASK_APK_OPERATIONS.join(", ")}.`);
  }

  validateVerificationReference(artifact, "artifact", checkNumber, issues);
  validateVerificationReference(evidence, "evidence", checkNumber, issues);
  validateVerificationReference(evidenceRef, "evidenceRef", checkNumber, issues);
  validateVerificationSummary(summary, checkNumber, issues);
  if (evidence !== undefined && evidenceRef !== undefined) {
    addVerificationIssue(
      issues,
      checkNumber,
      "evidence and evidenceRef are incompatible aliases; provide only evidenceRef (or legacy evidence), and put narrative context in summary or Notes.",
    );
  }

  if (evidenceType !== undefined && evidenceType !== "benchmark") {
    addVerificationIssue(issues, checkNumber, 'evidenceType must be "benchmark" when provided.');
  }
  if (evidenceType === "benchmark" && (type !== "automated" || (environment !== "local" && environment !== "static"))) {
    addVerificationIssue(issues, checkNumber, 'evidenceType "benchmark" requires an automated check in a local or static environment.');
  }

  if (type === "automated" && !command && !validApkOperation) {
    addVerificationIssue(issues, checkNumber, "automated checks require command or a valid apkOperation.");
  }
  if (type === "manual" && !instruction) {
    addVerificationIssue(issues, checkNumber, "manual checks require instruction.");
  }
  if (apkOperation && type !== "automated") {
    addVerificationIssue(issues, checkNumber, "apkOperation requires type automated.");
  }
  if (apkOperation && environment !== "local") {
    addVerificationIssue(issues, checkNumber, "apkOperation requires environment local.");
  }
  if (apkOperation && command) {
    addVerificationIssue(issues, checkNumber, "command and apkOperation are mutually exclusive.");
  }
  if (command && instruction) {
    addVerificationIssue(issues, checkNumber, "must define command or instruction, not both.");
  }

  return {
    id,
    type: type as TaskVerificationType,
    required: parseVerificationBoolean(raw.required, checkNumber, issues),
    environment: environment as TaskVerificationEnvironment,
    profile: profile as TaskVerificationProfile,
    ...(evidenceType === "benchmark" ? { evidenceType } : {}),
    ...(validApkOperation ? { apkOperation: apkOperation as TaskApkOperation } : {}),
    ...(command ? { command } : {}),
    ...(instruction ? { instruction } : {}),
    ...(artifact ? { artifact } : {}),
    ...(evidence ? { evidence } : {}),
    ...(evidenceRef ? { evidenceRef } : {}),
    ...(summary ? { summary } : {}),
  };
}

function parseStructuredVerification(
  text: string,
  issues: string[],
): TaskVerificationCheck[] {
  const entries = parseList(text, "Verification", "single-line");
  const checks: TaskVerificationCheck[] = [];
  const ids = new Set<string>();

  entries.forEach((entry, index) => {
    let value: unknown;
    try {
      value = JSON.parse(entry);
    } catch (error: unknown) {
      addVerificationIssue(
        issues,
        index + 1,
        `must be valid JSON (${error instanceof Error ? error.message : String(error)}).`,
      );
      return;
    }

    const check = parseVerificationCheck(value, index + 1, issues);
    if (!check) {
      return;
    }
    if (ids.has(check.id)) {
      addVerificationIssue(issues, index + 1, `id "${check.id}" must be unique.`);
    }
    ids.add(check.id);
    checks.push(check);
  });

  if (checks.length === 0) {
    issues.push("Verification must include at least one check.");
  }

  return checks;
}

export function normalizeVerificationCommands(
  commands: readonly string[],
): TaskVerificationCheck[] {
  return commands.map((command, index) => ({
    id: `check-${index + 1}`,
    type: "automated",
    required: true,
    environment: "local",
    profile: "deterministic",
    command,
  }));
}

export function getTaskVerification(task: ProjectTask): TaskVerificationCheck[] {
  return task.verification ?? normalizeVerificationCommands(task.verificationCommands);
}

// Keep old contracts parseable for history, release and amendment. Check the
// whole list before execution because evidence is published after the last check.
export function verificationCommandIssue(task: ProjectTask): string | undefined {
  for (const { id, command } of getTaskVerification(task)) {
    if (command === undefined) continue;
    if (command.length > TASK_EVIDENCE_COMMAND_MAX_LENGTH || /[\r\n]/.test(command)) {
      return `Task ${task.id} check ${JSON.stringify(id)} has a command of ${command.length} UTF-16 code units. `
        + `Evidence requires a single-line command of at most ${TASK_EVIDENCE_COMMAND_MAX_LENGTH} UTF-16 code units. `
        + "Shorten it or invoke a tracked script. For a claimed task, use an operator-approved amendment.";
    }
  }
  return undefined;
}

function verificationCommandsFromChecks(checks: readonly TaskVerificationCheck[]): string[] {
  return checks
    .filter((check) => check.type === "automated" && check.command)
    .map((check) => check.command!);
}

function readRequiredMetadata(
  lines: readonly string[],
  label: string,
  issues: string[],
): string {
  const prefix = `${label}:`;
  const line = lines.find((entry) => entry.startsWith(prefix));

  if (!line) {
    issues.push(`${label} is required.`);
    return "";
  }

  const value = line.slice(prefix.length).trim();
  if (value.length === 0) {
    issues.push(`${label} must not be empty.`);
  }

  return value;
}

function parseSections(lines: readonly string[], issues: string[]): Partial<Record<SectionKey, string>> {
  const sections: Partial<Record<SectionKey, string>> = {};
  const seenSections = new Set<SectionKey>();
  let current: SectionKey | undefined;
  let buffer: string[] = [];

  function flush(): void {
    if (current) {
      const sectionLines = [...buffer];
      while (sectionLines[0]?.trim().length === 0) {
        sectionLines.shift();
      }
      while (sectionLines.at(-1)?.trim().length === 0) {
        sectionLines.pop();
      }
      sections[current] = sectionLines.join("\n");
    }
  }

  function reportUnsupportedHeading(lineNumber: number, title: string): void {
    const boundedTitle = title.length > 80 ? `${title.slice(0, 77)}...` : title;
    issues.push(`Unsupported task section heading at line ${lineNumber}: ${JSON.stringify(boundedTitle)}.`);
  }

  for (const [index, line] of lines.entries()) {
    const markdownHeading = /^( {0,3})(#{1,6})(?:[ \t]+|$)(.*)$/.exec(line);
    if (line.startsWith("## ")) {
      flush();
      const title = line.slice(3).trim();
      const section = SECTION_TITLES[title];
      if (!section) {
        reportUnsupportedHeading(index + 1, title);
        current = undefined;
      } else if (seenSections.has(section)) {
        issues.push(`Duplicate task section heading at line ${index + 1}: ${JSON.stringify(title)}.`);
        current = undefined;
      } else {
        seenSections.add(section);
        current = section;
      }
      buffer = [];
      continue;
    }

    if (line.startsWith("##\t") || (!current && index > 0 && markdownHeading)) {
      reportUnsupportedHeading(index + 1, line.startsWith("##\t")
        ? line.slice(3).trim()
        : markdownHeading?.[3]?.trim() ?? "");
      current = undefined;
      buffer = [];
      continue;
    }

    if (current) {
      buffer.push(line);
    }
  }

  flush();
  return sections;
}

function requireSection(
  sections: Partial<Record<SectionKey, string>>,
  key: SectionKey,
  title: string,
  issues: string[],
): string {
  const section = sections[key];

  if (section === undefined) {
    issues.push(`Section "${title}" is required.`);
    return "";
  }

  return section;
}

function parseBoolean(value: string, issues: string[]): boolean {
  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  issues.push("Parallel must be true or false.");
  return false;
}

function defaultLane(mode: TaskMode): string {
  if (mode === "adopt") {
    return "adoption";
  }

  if (mode === "discovery") {
    return "planning";
  }

  return "implementation";
}

function normalizeLegacyState(value: string): string {
  return value === "in-progress" ? "doing" : value;
}

export function parseTaskMarkdown(markdown: string): ProjectTask {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const issues: string[] = [];
  const heading = lines[0]?.trim() ?? "";
  const headingMatch = /^# Task ([^\s]+) - (.+)$/.exec(heading);

  if (!headingMatch) {
    issues.push('Heading must match "# Task <id> - <title>".');
  }

  const stateValue = lines.some((line) => line.startsWith("State:"))
    ? readRequiredMetadata(lines, "State", issues)
    : normalizeLegacyState(readRequiredMetadata(lines, "Status", issues));
  const ownerValue = lines.some((line) => line.startsWith("Owner:"))
    ? readRequiredMetadata(lines, "Owner", issues)
    : "none";
  const modeValue = readRequiredMetadata(lines, "Mode", issues);
  const riskValue = readRequiredMetadata(lines, "Risk", issues);
  const dependsOnValue = readRequiredMetadata(lines, "Depends on", issues);
  const state = requireOneOf(stateValue, TASK_STATES, "State", issues);
  const parsedDependencies = parseDependencySpecs(parseCsv(dependsOnValue), {
    legacyText: state === "done" || state === "canceled" ? "terminal" : "active",
  });
  issues.push(...parsedDependencies.issues);
  const mode = requireOneOf(modeValue, TASK_MODES, "Mode", issues);
  const sections = parseSections(lines, issues);
  const scope = lines.some((line) => line.startsWith("Scope:"))
    ? parseCsv(readRequiredMetadata(lines, "Scope", issues))
    : [];
  const tags = lines.some((line) => line.startsWith("Tags:"))
    ? parseCsv(readRequiredMetadata(lines, "Tags", issues))
    : [];
  const hasStructuredVerification = sections.verification !== undefined;
  const hasLegacyVerification = sections.verificationCommands !== undefined;
  if (!hasStructuredVerification && !hasLegacyVerification) {
    issues.push('Section "Verification" or "Verification commands" is required.');
  }
  const verification = hasStructuredVerification
    ? parseStructuredVerification(sections.verification ?? "", issues)
    : normalizeVerificationCommands(parseList(sections.verificationCommands ?? "", "Verification commands"));
  const verificationCommands = verificationCommandsFromChecks(verification);
  const optionalLists = {
    externalEvidence: sections.externalEvidence === undefined
      ? undefined
      : parseList(sections.externalEvidence, "External evidence", "single-line"),
    correctnessAssumptions: sections.correctnessAssumptions === undefined
      ? undefined
      : parseList(sections.correctnessAssumptions, "Correctness assumptions"),
    invariants: sections.invariants === undefined ? undefined : parseList(sections.invariants, "Invariants"),
    requiredEvidence: sections.requiredEvidence === undefined ? undefined : parseList(sections.requiredEvidence, "Required evidence"),
    reviewQuestions: sections.reviewQuestions === undefined ? undefined : parseList(sections.reviewQuestions, "Review questions"),
    counterexampleSearches: sections.counterexampleSearches === undefined
      ? undefined
      : parseList(sections.counterexampleSearches, "Counterexample searches"),
  };

  const task: ProjectTask = {
    id: headingMatch?.[1] ?? "",
    title: headingMatch?.[2] ?? "",
    state,
    owner: ownerValue,
    mode,
    lane: lines.some((line) => line.startsWith("Lane:"))
      ? readRequiredMetadata(lines, "Lane", issues)
      : defaultLane(mode),
    ...(lines.some((line) => line.startsWith("Type:"))
      ? { type: readRequiredMetadata(lines, "Type", issues) }
      : {}),
    scope,
    risk: requireOneOf(riskValue, TASK_RISKS, "Risk", issues),
    parallel: lines.some((line) => line.startsWith("Parallel:"))
      ? parseBoolean(readRequiredMetadata(lines, "Parallel", issues), issues)
      : false,
    dependsOn: parsedDependencies.dependsOn,
    ...(parsedDependencies.dependencyOutcomes ? { dependencyOutcomes: parsedDependencies.dependencyOutcomes } : {}),
    tags,
    goal: requireSection(sections, "goal", "Goal", issues).trim(),
    contextFiles: parseList(
      requireSection(sections, "contextFiles", "Context files", issues),
      "Context files",
      "single-line",
    ),
    ...(optionalLists.externalEvidence && optionalLists.externalEvidence.length > 0
      ? { externalEvidence: optionalLists.externalEvidence } : {}),
    allowedFiles: parseList(
      requireSection(sections, "allowedFiles", "Files allowed to edit", issues),
      "Files allowed to edit",
      "single-line",
    ),
    forbiddenFiles: parseList(
      requireSection(
        sections,
        "forbiddenFiles",
        "Files forbidden to edit",
        issues,
      ),
      "Files forbidden to edit",
      "single-line",
    ),
    steps: parseSteps(requireSection(sections, "steps", "Steps", issues)),
    acceptanceCriteria: parseList(
      requireSection(sections, "acceptanceCriteria", "Acceptance criteria", issues),
      "Acceptance criteria",
    ),
    ...(optionalLists.correctnessAssumptions && optionalLists.correctnessAssumptions.length > 0
      ? { correctnessAssumptions: optionalLists.correctnessAssumptions } : {}),
    ...(optionalLists.invariants && optionalLists.invariants.length > 0
      ? { invariants: optionalLists.invariants } : {}),
    ...(optionalLists.requiredEvidence && optionalLists.requiredEvidence.length > 0
      ? { requiredEvidence: optionalLists.requiredEvidence } : {}),
    ...(optionalLists.reviewQuestions && optionalLists.reviewQuestions.length > 0
      ? { reviewQuestions: optionalLists.reviewQuestions } : {}),
    ...(optionalLists.counterexampleSearches && optionalLists.counterexampleSearches.length > 0
      ? { counterexampleSearches: optionalLists.counterexampleSearches } : {}),
    ...(sections.outcome === undefined ? {} : (() => {
      const items = parseList(sections.outcome, "Outcome", "single-line");
      if (items.length !== 1) {
        issues.push("Outcome must contain exactly one value: qualified, rejected, or inconclusive.");
        return {};
      }
      try {
        return { outcome: parseTaskOutcome(items[0]!) };
      } catch (error: unknown) {
        issues.push(error instanceof Error ? error.message : String(error));
        return {};
      }
    })()),
    ...(hasStructuredVerification ? { verification } : {}),
    verificationCommands,
    documentationUpdates: parseList(
      requireSection(
        sections,
        "documentationUpdates",
        "Documentation updates",
        issues,
      ),
      "Documentation updates",
    ),
    notes: parseList(requireSection(sections, "notes", "Notes", issues), "Notes"),
  };

  if (task.dependsOn.length === 0 && dependsOnValue !== "none") {
    issues.push('Depends on must be "none" or a comma-separated task id list.');
  }

  if (task.owner.length === 0) {
    issues.push("Owner must not be empty.");
  }

  if ((task.state === "doing" || task.state === "review") && task.owner === "none") {
    issues.push("Owner must be registered agent id for doing or review tasks.");
  }

  if (task.owner === "none" && !["todo", "blocked", "canceled"].includes(task.state)) {
    issues.push("Owner none is only allowed for todo, blocked, or canceled tasks.");
  }

  if (task.goal.length === 0) {
    issues.push("Goal must not be empty.");
  }

  if (task.lane.length === 0) {
    issues.push("Lane must not be empty.");
  }

  if (task.contextFiles.length === 0) {
    issues.push("Context files must include at least one item.");
  }

  if (verification.length === 0 && !hasStructuredVerification) {
    issues.push("Verification commands must include at least one item.");
  }

  if (issues.length > 0) {
    throw new TaskFormatError(issues);
  }

  return task;
}

export function renderTaskMarkdown(task: ProjectTask): string {
  const verification = getTaskVerification(task);
  const sectionOrder = SECTION_ORDER.filter(([key]) => (
    key !== "verification" &&
    key !== "verificationCommands" &&
    (!([
      "externalEvidence",
      "correctnessAssumptions",
      "invariants",
      "requiredEvidence",
      "reviewQuestions",
      "counterexampleSearches",
    ] as string[]).includes(key) || ((task[key] as string[] | undefined)?.length ?? 0) > 0)
    && (key !== "outcome" || Boolean(task.outcome))
  ));
  const verificationIndex = sectionOrder.findIndex(([key]) => key === "documentationUpdates");
  sectionOrder.splice(verificationIndex, 0, [
    task.verification === undefined ? "verificationCommands" : "verification",
    task.verification === undefined ? "Verification commands" : "Verification",
  ]);
  const sections = sectionOrder.map(([key, title]) => {
    const value = task[key];
    const content = key === "goal"
      ? task.goal
      : key === "steps"
        ? renderSteps(value as string[])
        : key === "outcome"
          ? `- ${task.outcome ?? ""}`
          : key === "verification"
            ? renderVerification(verification)
            : renderList(
            value as string[],
            title,
            (["contextFiles", "externalEvidence", "allowedFiles", "forbiddenFiles"] as SectionKey[]).includes(key)
              ? "single-line"
              : "prose",
          );

    return [`## ${title}`, "", content].join("\n");
  });

  return [
    `# Task ${task.id} - ${task.title}`,
    "",
    `State: ${task.state}`,
    `Owner: ${task.owner}`,
    `Mode: ${task.mode}`,
    `Lane: ${task.lane}`,
    ...(task.type ? [`Type: ${task.type}`] : []),
    `Scope: ${renderCsv(task.scope)}`,
    `Risk: ${task.risk}`,
    `Parallel: ${task.parallel ? "true" : "false"}`,
    `Depends on: ${renderDependencySpecs(task.dependsOn, task.dependencyOutcomes).join(",") || "none"}`,
    `Tags: ${renderCsv(task.tags)}`,
    "",
    sections.join("\n\n"),
    "",
  ].join("\n");
}

export function taskSortValue(task: ProjectTask): number {
  const numeric = Number.parseInt(task.id, 10);
  return Number.isNaN(numeric) ? Number.MAX_SAFE_INTEGER : numeric;
}

function isMissingPathError(error: unknown): boolean {
  return Boolean(
    error
    && typeof error === "object"
    && "code" in error
    && (error.code === "ENOENT" || error.code === "ENOTDIR"),
  );
}

/** Refuse task files that are symbolic links instead of following them. */
async function assertTaskFileNotSymlink(path: string): Promise<void> {
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink()) {
      throw new Error(`Refusing to follow symbolic link for task storage: ${path}.`);
    }
  } catch (error: unknown) {
    if (isMissingPathError(error)) return;
    throw error;
  }
}

/**
 * Read task Markdown without following a final symbolic link. `O_NOFOLLOW`
 * closes the common race on supported platforms; the prior lstat keeps the
 * diagnostic actionable and covers platforms without the flag. A replacement
 * between the check and open remains a documented residual TOCTOU limit.
 */
async function readTaskMarkdownNoFollow(path: string): Promise<string> {
  await assertTaskFileNotSymlink(path);
  const noFollow = typeof constants.O_NOFOLLOW === "number" ? constants.O_NOFOLLOW : 0;
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | noFollow);
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ELOOP") {
      throw new Error(`Refusing to follow symbolic link for task storage: ${path}.`);
    }
    throw error;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error(`Task storage path is not a regular file: ${path}.`);
    return await handle.readFile({ encoding: "utf8" });
  } finally {
    await handle.close();
  }
}

async function assertTaskStorageContained(rootDirectory: string, taskDirectory: string): Promise<void> {
  await resolveContainedRepositoryPath(rootDirectory, taskDirectory, "directory");
}

export async function loadTaskFile(path: string, diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<ProjectTaskFile> {
  const load = () => withPerfSpan("task-config", "task.parse", async () => {
    await assertTaskFileNotSymlink(path);
    const text = diagnosticSnapshot
      ? (await diagnosticSnapshot.readBytes(diagnosticSnapshot.rootDirectory, path)).toString("utf8")
      : await readTaskMarkdownNoFollow(path);
    return { path, task: parseTaskMarkdown(text) };
  });
  return diagnosticSnapshot ? diagnosticSnapshot.memo(diagnosticSnapshot.rootDirectory, `task-file:${resolve(path)}`, load) : load();
}

/**
 * Update an existing task through a same-directory temporary file and rename.
 * The temporary file is fully written before publication; a pre-publication
 * failure leaves the original Markdown untouched. This is atomic replacement,
 * not fsync-level crash durability, and Windows rename behavior follows the
 * platform's replace semantics.
 *
 * When `rootDirectory` is supplied, the target must be a contained,
 * non-symlinked repository path. Callers that hold an absolute task path from a
 * contained inventory still get the final-component symlink refusal.
 */
export async function writeTaskFile(path: string, task: ProjectTask, rootDirectory?: string): Promise<void> {
  if (rootDirectory) {
    const relativePath = relative(rootDirectory, path).replace(/\\/g, "/");
    await resolveContainedRepositoryPath(rootDirectory, relativePath, "file");
  } else {
    await assertTaskFileNotSymlink(path);
  }
  const directory = dirname(path);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `.${basename(path)}.${randomUUID()}.tmp`);
  let mode: number | undefined;
  try {
    mode = (await stat(path)).mode & 0o777;
  } catch (error: unknown) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
  }
  try {
    await writeFile(temporary, renderTaskMarkdown(task), { encoding: "utf8", flag: "wx" });
    if (mode !== undefined) await chmod(temporary, mode);
    await rename(temporary, path);
  } catch (error: unknown) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

const UNSUPPORTED_EXCLUSIVE_PUBLICATION_CODES = new Set(["EPERM", "EOPNOTSUPP", "ENOTSUP", "ENOSYS", "EXDEV"]);
const IGNORED_TEMPORARY_SYNC_CODES = new Set(["EINVAL", "EOPNOTSUPP", "ENOTSUP", "ENOSYS"]);

function errorCode(error: unknown): string | undefined {
  return error && typeof error === "object" && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

function taskCreateError(message: string): TaskCreateError {
  const err = new Error(message) as TaskCreateError;
  err.name = "TaskCreateError";
  return err;
}

async function writeExclusiveTaskTemporary(path: string, content: string): Promise<void> {
  const handle = await open(path, "wx");
  try {
    await handle.writeFile(content, { encoding: "utf8" });
    try {
      await handle.sync();
    } catch (error: unknown) {
      if (!IGNORED_TEMPORARY_SYNC_CODES.has(errorCode(error) ?? "")) throw error;
    }
  } finally {
    await handle.close();
  }
}

/**
 * Publish a brand-new task without ever replacing an existing target. The
 * Markdown is written and file-synced through a same-directory exclusive
 * temporary file, closed, then hard-linked into place. `link` fails with
 * EEXIST instead of replacing a target that appeared after the inventory
 * precheck. File sync improves crash visibility of the temporary contents but
 * this protocol does not fsync the directory entry and does not claim
 * directory-level crash durability.
 */
async function createTaskFileExclusive(
  path: string,
  rendered: string,
  runtime: TaskExclusivePublicationRuntime = {},
): Promise<void> {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `.${basename(path)}.${randomUUID()}.tmp`);
  const removeTemporary = runtime.removeTemporary ?? ((temporaryPath: string) => rm(temporaryPath, { force: true }));
  try {
    await (runtime.writeTemporary ?? writeExclusiveTaskTemporary)(temporary, rendered);
    await runtime.beforePublish?.(temporary, path);
    try {
      await (runtime.link ?? link)(temporary, path);
    } catch (error: unknown) {
      const code = errorCode(error);
      if (code === "EEXIST") {
        throw taskCreateError(`Task file appeared during creation: ${path}. Retry with a fresh task ID.`);
      }
      if (code && UNSUPPORTED_EXCLUSIVE_PUBLICATION_CODES.has(code)) {
        throw taskCreateError(
          `Exclusive task publication is not supported on this filesystem (${code}): ${path}. `
          + "Refusing to publish without an existing-target guarantee.",
        );
      }
      throw error;
    }
  } catch (error: unknown) {
    await removeTemporary(temporary).catch(() => undefined);
    throw error;
  }
  await removeTemporary(temporary).catch(() => undefined);
}

async function readTaskInventoryDirectory(
  rootDirectory: string,
  directory: string,
  snapshot?: TaskDiagnosticSnapshot,
): Promise<string[]> {
  // Resolve verified absence before memoization. A missing archive is an
  // empty inventory, whereas a dangling link or unreadable directory fails.
  const load = async () => {
    try {
      return await readdir(directory);
    } catch (error: unknown) {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "unknown";
      if (code === "ENOENT") {
        try {
          await lstat(directory);
        } catch (lstatError: unknown) {
          const lstatCode = lstatError && typeof lstatError === "object" && "code" in lstatError
            ? String(lstatError.code)
            : "unknown";
          if (lstatCode === "ENOENT") return [];
          throw new Error(`Task inventory unavailable (${directory}): ${lstatCode}.`, { cause: lstatError });
        }
        throw new Error(`Task inventory unavailable (${directory}): path exists but cannot be read as a directory.`, { cause: error });
      }
      throw new Error(`Task inventory unavailable (${directory}): ${code}.`, { cause: error });
    }
  };
  return snapshot ? snapshot.memo(rootDirectory, `directory:${directory}`, load) : load();
}

export async function listTaskFiles(
  rootDirectory: string,
  taskDirectory = ".tasks",
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<ProjectTaskFile[]> {
  assertTaskDirectoryInput(taskDirectory);
  return withPerfSpan("task-config", "task.list", async () => {
    const directory = join(rootDirectory, taskDirectory);
    const entries = await readTaskInventoryDirectory(rootDirectory, directory, diagnosticSnapshot);
    const files: ProjectTaskFile[] = [];

    for (const entry of entries.filter((name) => name.endsWith(".md")).sort()) {
      files.push(await loadTaskFile(join(directory, entry), diagnosticSnapshot));
    }

    return files.sort((left, right) => {
      const byId = taskSortValue(left.task) - taskSortValue(right.task);
      return byId === 0 ? left.path.localeCompare(right.path) : byId;
    });
  });
}

export async function listArchivedTaskFiles(
  rootDirectory: string,
  taskDirectory = ".tasks",
  excludedPaths: readonly string[] = [],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<ProjectTaskFile[]> {
  assertTaskDirectoryInput(taskDirectory);
  return withPerfSpan("task-config", "task.archive-list", async () => {
    const archiveDirectory = join(rootDirectory, taskDirectory, "archive");
    const excluded = new Set(excludedPaths.map((path) => normalizeRepoPath(path)));
    const entries = await readTaskInventoryDirectory(rootDirectory, archiveDirectory, diagnosticSnapshot);
    const files: ProjectTaskFile[] = [];

    for (const entry of entries.filter((name) => name.endsWith(".md")).sort()) {
      const path = join(archiveDirectory, entry);
      if (!excluded.has(normalizeRepoPath(path))) files.push(await loadTaskFile(path, diagnosticSnapshot));
    }

    return files.sort((left, right) => {
      const byId = taskSortValue(left.task) - taskSortValue(right.task);
      return byId === 0 ? left.path.localeCompare(right.path) : byId;
    });
  });
}

export async function allTaskFiles(
  rootDirectory: string,
  taskDirectory = ".tasks",
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<ProjectTaskFile[]> {
  assertTaskDirectoryInput(taskDirectory);
  diagnosticSnapshot?.assertLocation(rootDirectory, taskDirectory);
  const load = async () => {
    const [active, archived] = await Promise.all([
      listTaskFiles(rootDirectory, taskDirectory, diagnosticSnapshot),
      listArchivedTaskFiles(rootDirectory, taskDirectory, [], diagnosticSnapshot),
    ]);
    return [...active, ...archived].sort((left, right) => {
      const byId = taskSortValue(left.task) - taskSortValue(right.task);
      return byId === 0 ? left.path.localeCompare(right.path) : byId;
    });
  };
  return diagnosticSnapshot ? diagnosticSnapshot.memo(rootDirectory, "all-tasks", load) : load();
}

export interface TaskArchiveResult {
  taskId: string;
  sourcePath: string;
  archivePath: string;
}

export type TaskArchiveReferenceKind = "active-task" | "immutable-history" | "tracked-text";

export interface TaskArchiveReference {
  path: string;
  line: number;
  literal: string;
  kind: TaskArchiveReferenceKind;
}

export interface TaskArchivePlan {
  scan: ArchiveScanStats;
  taskId: string;
  state: TaskState;
  sourcePath: string;
  archivePath: string;
  dependents: DepEdge[];
  references: TaskArchiveReference[];
  blockers: string[];
  canArchive: boolean;
}

export interface TaskArchivePreviewResult {
  plans: TaskArchivePlan[];
}

export interface TaskArchiveAllResult {
  archived: TaskArchiveResult[];
  skipped: TaskArchivePlan[];
}

function isArchiveTerminalState(state: TaskState): boolean {
  return state === "done" || state === "canceled";
}

function archiveRelativePath(rootDirectory: string, path: string): string {
  return relative(rootDirectory, path).replace(/\\/g, "/");
}

function archiveErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const candidate = error as { message?: unknown; stderr?: unknown };
    const stderr = typeof candidate.stderr === "string" ? candidate.stderr.trim() : "";
    if (stderr) return stderr;
    if (typeof candidate.message === "string") return candidate.message;
  }
  return String(error);
}

function boundedArchiveDiagnostic(text: string, max = 320): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function archivePlanError(plan: TaskArchivePlan): Error {
  return new Error([
    `Task ${plan.taskId} cannot be archived safely.`,
    ...plan.blockers.map((blocker) => `- ${blocker}`),
  ].join("\n"));
}

const MAX_ARCHIVE_TASK_CARD_BYTES = 1024 * 1024;
const MAX_ARCHIVE_PREFLIGHT_BYTES = 64 * 1024 * 1024;
const MAX_ARCHIVE_TASK_CARD_COUNT = 65536;
const ARCHIVE_SCAN_TIMEOUT_MS = 120000;
interface ArchivePreflight {
  checkTime: () => void;
  count: number;
  bytes: number;
}

interface PathLinkIdentity {
  fingerprint: string;
  dev: string;
  ino: string;
  nlink: bigint;
}

async function pathIdentity(path: string): Promise<PathLinkIdentity | undefined> {
  try {
    const info = await lstat(path, { bigint: true });
    if (!info.isFile()) return undefined;
    return {
      fingerprint: [info.dev, info.ino, info.mode, info.size, info.mtimeNs, info.ctimeNs, info.nlink].join(":"),
      dev: String(info.dev),
      ino: String(info.ino),
      nlink: info.nlink,
    };
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function sameLinkedPathState(left: string, right: string): Promise<boolean> {
  const leftInfo = await pathIdentity(left);
  const rightInfo = leftInfo ? await pathIdentity(right) : undefined;
  const leftAgain = rightInfo ? await pathIdentity(left) : undefined;
  const rightAgain = leftAgain ? await pathIdentity(right) : undefined;
  return Boolean(leftInfo && rightInfo && leftAgain && rightAgain
    && leftInfo.nlink >= 2n && rightInfo.nlink >= 2n
    && leftInfo.fingerprint === rightInfo.fingerprint
    && leftAgain.fingerprint === leftInfo.fingerprint
    && rightAgain.fingerprint === leftInfo.fingerprint);
}

function archiveFileFingerprint(info: { dev: bigint; ino: bigint; mode: bigint; size: bigint; mtimeNs: bigint; ctimeNs: bigint }): string {
  return [info.dev, info.ino, info.mode, info.size, info.mtimeNs, info.ctimeNs].join(":");
}

async function readArchiveTaskFile(path: string, maxBytes: number, preflight: ArchivePreflight): Promise<ProjectTaskFile> {
  preflight.checkTime();
  if (++preflight.count > MAX_ARCHIVE_TASK_CARD_COUNT) {
    throw new Error(`Archive task card inventory exceeds the ${MAX_ARCHIVE_TASK_CARD_COUNT}-card safety limit.`);
  }
  const inspected = await lstat(path, { bigint: true });
  preflight.checkTime();
  if (inspected.isSymbolicLink()) throw new Error(`Refusing to follow symbolic link for task storage: ${path}.`);
  if (!inspected.isFile()) throw new Error(`Task storage path is not a regular file: ${path}.`);
  if (inspected.size > BigInt(maxBytes)) throw new Error(`Task file exceeds the ${maxBytes}-byte safety limit: ${path}.`);
  const nextBytes = preflight.bytes + Number(inspected.size);
  if (nextBytes > MAX_ARCHIVE_PREFLIGHT_BYTES) {
    throw new Error(`Archive task card preflight exceeds the ${MAX_ARCHIVE_PREFLIGHT_BYTES}-byte aggregate safety limit.`);
  }
  preflight.bytes = nextBytes;
  const noFollow = typeof constants.O_NOFOLLOW === "number" ? constants.O_NOFOLLOW : 0;
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | noFollow | constants.O_NONBLOCK);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "ELOOP") {
      throw new Error(`Refusing to follow symbolic link for task storage: ${path}.`);
    }
    throw error;
  }
  try {
    preflight.checkTime();
    const before = await handle.stat({ bigint: true });
    if (!before.isFile()) throw new Error(`Task storage path is not a regular file: ${path}.`);
    if (archiveFileFingerprint(before) !== archiveFileFingerprint(inspected)) {
      throw new Error(`Task file changed during archival preflight: ${path}.`);
    }
    const chunks: Buffer[] = [];
    const buffer = Buffer.alloc(64 * 1024);
    let total = 0;
    for (;;) {
      preflight.checkTime();
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) break;
      total += bytesRead;
      if (total > maxBytes) throw new Error(`Task file exceeds the ${maxBytes}-byte safety limit: ${path}.`);
      chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
    }
    const after = await handle.stat({ bigint: true });
    if (archiveFileFingerprint(after) !== archiveFileFingerprint(before) || total !== Number(before.size)) {
      throw new Error(`Task file changed during archival preflight: ${path}.`);
    }
    preflight.checkTime();
    return { path, task: parseTaskMarkdown(Buffer.concat(chunks).toString("utf8")) };
  } finally {
    await handle.close();
  }
}

async function listArchiveTaskFilesBounded(
  rootDirectory: string, taskDirectory: string, archived: boolean, excludedPaths: readonly string[],
  preflight: ArchivePreflight,
): Promise<ProjectTaskFile[]> {
  const directory = archived ? join(rootDirectory, taskDirectory, "archive") : join(rootDirectory, taskDirectory);
  const excluded = new Set(excludedPaths.map((path) => normalizeRepoPath(path)));
  const entries = await readTaskInventoryDirectory(rootDirectory, directory);
  preflight.checkTime();
  const files: ProjectTaskFile[] = [];
  for (const entry of entries.filter((name) => name.endsWith(".md")).sort()) {
    const path = join(directory, entry);
    if (archived && excluded.has(normalizeRepoPath(path))) continue;
    files.push(await readArchiveTaskFile(path, MAX_ARCHIVE_TASK_CARD_BYTES, preflight));
  }
  return files.sort((left, right) => {
    const byId = taskSortValue(left.task) - taskSortValue(right.task);
    return byId === 0 ? left.path.localeCompare(right.path) : byId;
  });
}

async function verifyLinkedArchivePair(
  root: string, sourcePath: string, destinationPath: string, identity: string, digest: string,
): Promise<string> {
  const destinationVersion = await verifyArchiveMovedFile(root, destinationPath, identity, digest);
  const sourceVersion = await verifyArchiveMovedFile(root, sourcePath, identity, digest);
  if (destinationVersion !== sourceVersion) throw new Error("Archive linked paths do not share the verified identity.");
  const [sourceInfo, destinationInfo] = await Promise.all([
    lstat(join(root, sourcePath), { bigint: true }),
    lstat(join(root, destinationPath), { bigint: true }),
  ]);
  if (!sourceInfo.isFile() || !destinationInfo.isFile()
    || sourceInfo.nlink < 2n || destinationInfo.nlink < 2n
    || archiveFileFingerprint(sourceInfo) !== destinationVersion
    || archiveFileFingerprint(destinationInfo) !== destinationVersion
    || archiveFileFingerprint(sourceInfo) !== archiveFileFingerprint(destinationInfo)) {
    throw new Error("Archive linked paths changed during verification.");
  }
  const expected = identity.split(":");
  const actual = [sourceInfo.dev, sourceInfo.ino, sourceInfo.mode, sourceInfo.size, sourceInfo.mtimeNs].map(String);
  if (expected.length !== 6 || actual.some((value, index) => value !== expected[index])) {
    throw new Error("Archive linked identity changed during verification.");
  }
  return destinationVersion;
}

interface ArchiveMoveHooks {
  onUnlinked?: () => void;
  assertTime?: () => void;
}

/**
 * Move without overwriting, verifying both paths before unlinking and preserving
 * any conflicting replacement instead of deleting or restoring unrelated bytes.
 */
async function moveArchiveFile(
  root: string, sourcePath: string, destinationPath: string, identity: string, digest: string,
  exactSourceVersion?: string, hooks: ArchiveMoveHooks = {},
): Promise<string> {
  const source = join(root, sourcePath);
  const destination = join(root, destinationPath);
  const initialVersion = await verifyArchiveMovedFile(root, sourcePath, identity, digest);
  if (exactSourceVersion !== undefined && initialVersion !== exactSourceVersion) {
    throw new Error(`Archive source changed before mutation: ${sourcePath}`);
  }
  hooks.assertTime?.();
  await link(source, destination);
  let sourceRemoved = false;
  try {
    await verifyLinkedArchivePair(root, sourcePath, destinationPath, identity, digest);
    hooks.assertTime?.();
    await unlink(source);
    sourceRemoved = true;
    hooks.onUnlinked?.();
  } catch (error: unknown) {
    if (!sourceRemoved) {
      let sourcePreserved = false;
      try {
        await verifyArchiveMovedFile(root, sourcePath, identity, digest);
        sourcePreserved = true;
      } catch {
        sourcePreserved = false;
      }
      let canRemoveDestination = false;
      let cleanupDetail = "";
      if (sourcePreserved) {
        try {
          await verifyLinkedArchivePair(root, sourcePath, destinationPath, identity, digest);
          canRemoveDestination = await sameLinkedPathState(source, destination);
        } catch (cleanupError: unknown) {
          cleanupDetail = archiveErrorMessage(cleanupError);
        }
      } else {
        canRemoveDestination = await sameLinkedPathState(source, destination);
      }
      if (canRemoveDestination) {
        try {
          await unlink(destination);
        } catch (cleanupError: unknown) {
          throw new Error(`${archiveErrorMessage(error)}; conflicting archive material preserved at ${destinationPath}: ${archiveErrorMessage(cleanupError)}`);
        }
        throw error;
      }
      throw new Error(`${archiveErrorMessage(error)}; original material is not preserved at ${sourcePath}; conflicting archive material preserved at ${destinationPath}${cleanupDetail ? `: ${cleanupDetail}` : ""}`);
    }
    throw error;
  }
  const finalVersion = await verifyArchiveMovedFile(root, destinationPath, identity, digest);
  hooks.assertTime?.();
  return finalVersion;
}


export async function previewArchiveTasks(
  rootDirectory: string,
  taskDirectory: string,
  taskIds?: readonly string[],
  progress?: ArchiveProgress,
): Promise<TaskArchivePreviewResult> {
  try {
    const { plans } = await inspectArchiveTasks(rootDirectory, taskDirectory, taskIds, progress, performance.now());
    return { plans };
  } catch (error: unknown) {
    const message = archiveErrorMessage(error);
    if (/check inputs and re-run preview/i.test(message)) throw new Error(message);
    throw new Error(`${message} Check inputs and re-run preview.`);
  }
}

async function inspectArchiveTasks(
  rootDirectory: string, taskDirectory: string, taskIds?: readonly string[], progress?: ArchiveProgress,
  startedAt?: number,
) {
  assertTaskDirectoryInput(taskDirectory);
  const started = startedAt ?? performance.now();
  const checkTime = () => {
    if (performance.now() - started > ARCHIVE_SCAN_TIMEOUT_MS) {
      throw new Error("Archive scan time limit exceeded. Check inputs and re-run preview.");
    }
  };
  const root = await realpath(rootDirectory);
  const preflight: ArchivePreflight = { checkTime, count: 0, bytes: 0 };
  let activeFiles: ProjectTaskFile[];
  try {
    activeFiles = await listArchiveTaskFilesBounded(root, taskDirectory, false, [], preflight);
  } catch (error: unknown) {
    throw new Error(`Archive task inventory cannot be read safely: ${boundedArchiveDiagnostic(archiveErrorMessage(error))} Check inputs and re-run preview.`);
  }
  const activeIdCounts = new Map<string, number>();
  for (const file of activeFiles) activeIdCounts.set(file.task.id, (activeIdCounts.get(file.task.id) ?? 0) + 1);
  const duplicateActiveIds = [...activeIdCounts].filter(([, count]) => count > 1).map(([taskId]) => taskId);
  if (duplicateActiveIds.length > 0) {
    const shown = duplicateActiveIds.slice(0, 8).join(", ");
    throw new Error(`Multiple active task files share ${duplicateActiveIds.length} task id(s): ${shown}${duplicateActiveIds.length > 8 ? ", ..." : ""}; archive preview cannot safely choose one.`);
  }
  const candidates = taskIds === undefined
    ? activeFiles.filter((file) => isArchiveTerminalState(file.task.state))
    : taskIds.map((taskId) => {
      const file = activeFiles.find((entry) => entry.task.id === taskId);
      if (!file) throw new Error(`Task file not found for id: ${taskId}`);
      return file;
    });
  const archivePathForFile = (file: ProjectTaskFile): string => {
    const sourcePath = archiveRelativePath(root, file.path);
    return `${normalizeRepoPath(taskDirectory).replace(/\/$/, "")}/archive/${sourcePath.split("/").pop()!}`;
  };
  const existingArchivePaths: string[] = [];
  for (const candidate of candidates) {
    const archivePath = archivePathForFile(candidate);
    if (await pathExists(join(root, archivePath))) existingArchivePaths.push(join(root, archivePath));
  }
  let archivedFiles: ProjectTaskFile[] = [];
  const archiveBlockers: string[] = [];
  try {
    archivedFiles = candidates.length === 0
      ? []
      : await listArchiveTaskFilesBounded(root, taskDirectory, true, existingArchivePaths, preflight);
  } catch (error: unknown) {
    archiveBlockers.push(`Archive preview cannot parse existing archive files: ${boundedArchiveDiagnostic(archiveErrorMessage(error))}; repair the archive before moving terminal tasks.`);
  }
  const name = (file: ProjectTaskFile) => archiveRelativePath(root, file.path);
  const scan = await scanArchiveReferences(root, normalizeRepoPath(taskDirectory).replace(/\/$/, ""),
    candidates.map(file => ({ taskId: file.task.id, source: name(file) })),
    activeFiles.map(name), archivedFiles.map(name), progress, started);
  const noteDeadline = () => {
    try {
      checkTime();
    } catch (error: unknown) {
      const message = archiveErrorMessage(error);
      if (!scan.blockers.includes(message)) scan.blockers.push(message);
      scan.stats.complete = false;
    }
  };
  noteDeadline();
  if (scan.stats.complete) {
    const parsedCards = new Set([...activeFiles, ...archivedFiles].map(name));
    for (const existing of existingArchivePaths) parsedCards.add(archiveRelativePath(root, existing));
    const scanCards = new Set(scan.paths().filter((path) => {
      const prefix = normalizeRepoPath(taskDirectory).replace(/\/$/, "") + "/";
      return path.startsWith(prefix) && path.endsWith(".md")
        && (!path.slice(prefix.length).includes("/") || (path.startsWith(prefix + "archive/") && !path.slice(prefix.length + "archive/".length).includes("/")));
    }));
    const added = [...scanCards].filter((path) => !parsedCards.has(path));
    if (added.length > 0) {
      scan.stats.complete = false;
      scan.blockers.push(`Archive task card inventory changed after parsing: ${added.slice(0, 8).join(", ")}${added.length > 8 ? ", ..." : ""}. Check inputs and re-run preview.`);
    }
  }
  const gitSafety = await inspectArchiveGitSafety(root, candidates.map(archivePathForFile));
  noteDeadline();
  const verifiedTasks = new Map<string, ProjectTask>();
  const sourceBlockers = new Map<string, string[]>();
  if (scan.stats.complete && candidates.length > 0) {
    try {
      const parsedFiles = [...activeFiles, ...archivedFiles];
      for (const file of parsedFiles) {
        checkTime();
        const sourcePath = archiveRelativePath(root, file.path);
        const expectedHash = scan.contents.get(sourcePath);
        if (!expectedHash) throw new Error("Scanned source digest is missing.");
        const identity = scan.fileIdentity(sourcePath);
        const size = Number(identity.split(":")[3]);
        if (!Number.isFinite(size) || size > MAX_ARCHIVE_TASK_CARD_BYTES) {
          throw new Error(`Task file exceeds the ${MAX_ARCHIVE_TASK_CARD_BYTES}-byte safety limit: ${sourcePath}.`);
        }
        const { version, bytes } = await readVerifiedArchiveFile(
          root, sourcePath, identity, expectedHash, MAX_ARCHIVE_TASK_CARD_BYTES,
        );
        checkTime();
        if (version !== identity) throw new Error("Scanned source metadata changed during verification.");
        const task = parseTaskMarkdown(bytes.toString("utf8"));
        if (task.id !== file.task.id) throw new Error(`Task id changed from ${file.task.id} to ${task.id}.`);
        if (JSON.stringify(task) !== JSON.stringify(file.task)) {
          throw new Error(`Archive task card changed between parsing and verified scan: ${sourcePath}.`);
        }
        verifiedTasks.set(file.path, task);
      }
      const verifiedActiveCounts = new Map<string, number>();
      for (const file of activeFiles) {
        const verified = verifiedTasks.get(file.path);
        if (!verified) throw new Error(`Verified task card is missing for ${file.path}.`);
        verifiedActiveCounts.set(verified.id, (verifiedActiveCounts.get(verified.id) ?? 0) + 1);
      }
      const verifiedDuplicates = [...verifiedActiveCounts].filter(([, count]) => count > 1).map(([taskId]) => taskId);
      if (verifiedDuplicates.length > 0) {
        const shown = verifiedDuplicates.slice(0, 8).join(", ");
        throw new Error(`Multiple active task files share ${verifiedDuplicates.length} task id(s) after verified scan: ${shown}${verifiedDuplicates.length > 8 ? ", ..." : ""}.`);
      }
      checkTime();
    } catch (error: unknown) {
      scan.stats.complete = false;
      scan.blockers.push(`Archive eligibility verification incomplete: ${archiveErrorMessage(error)} Check inputs and re-run preview.`);
    }
  }
  const plans = await Promise.all(candidates.map(async (file): Promise<TaskArchivePlan> => {
    const sourcePath = archiveRelativePath(root, file.path);
    const archivePath = archivePathForFile(file);
    const task = verifiedTasks.get(file.path) ?? file.task;
    const blockers: string[] = [];
    const gitBlocker = gitSafety.get(archivePath)?.blocker;
    if (gitBlocker) blockers.push(gitBlocker);
    if (!isArchiveTerminalState(task.state)) {
      blockers.push(`state is ${task.state}; only done or canceled tasks can be archived.`);
    }
    if (await pathExists(join(root, archivePath))) {
      blockers.push(`Archive path already exists: ${archivePath}`);
    }
    noteDeadline();
    if (scan.references.has(file.task.id)) {
      for (const reference of scan.references.get(file.task.id)!) {
        blockers.push(`literal reference ${reference.path}:${reference.line} (${reference.kind}) uses ${reference.literal}; retain the task or update the reference in a separate scoped task.`);
      }
    }
    blockers.push(...archiveBlockers);
    blockers.push(...scan.blockers);
    blockers.push(...(sourceBlockers.get(file.path) ?? []));
    const dependents = findTaskDependents(activeFiles, file.task.id, archivedFiles);
    return {
      scan: scan.stats,
      taskId: task.id,
      state: task.state,
      sourcePath,
      archivePath,
      dependents,
      references: scan.references.get(file.task.id) ?? [],
      blockers,
      canArchive: blockers.length === 0,
    };
  }));
  noteDeadline();
  for (const plan of plans) {
    for (const blocker of scan.blockers) {
      if (!plan.blockers.includes(blocker)) plan.blockers.push(blocker);
    }
    if (plan.blockers.length > 0) plan.canArchive = false;
  }
  return { plans, scan };
}

type ArchiveScan = Awaited<ReturnType<typeof scanArchiveReferences>>;

function archivePlansEquivalent(left: readonly TaskArchivePlan[], right: readonly TaskArchivePlan[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index]!;
    const b = right[index]!;
    if (a.taskId !== b.taskId || a.state !== b.state || a.sourcePath !== b.sourcePath
      || a.archivePath !== b.archivePath || a.canArchive !== b.canArchive
      || a.scan.complete !== b.scan.complete || a.scan.files !== b.scan.files
      || a.scan.bytes !== b.scan.bytes || a.scan.reused !== b.scan.reused) return false;
    if (a.blockers.length !== b.blockers.length || a.blockers.some((value, item) => value !== b.blockers[item])) return false;
    if (a.references.length !== b.references.length || a.references.some((reference, item) => {
      const other = b.references[item];
      return !other || reference.path !== other.path || reference.line !== other.line
        || reference.literal !== other.literal || reference.kind !== other.kind;
    })) return false;
    if (JSON.stringify(a.dependents) !== JSON.stringify(b.dependents)) return false;
  }
  return true;
}

function knownReferenceDiagnostics(plans: readonly TaskArchivePlan[]): string[] {
  return [...new Set(plans.flatMap((plan) => plan.references.map((reference) => (
    `literal reference ${reference.path}:${reference.line} (${reference.kind}) uses ${reference.literal}`
  ))))].slice(0, 16);
}

function requireSameArchiveInputs(expected: ArchiveScan, actual: ArchiveScan): void {
  if (!expected.stats.complete || !actual.stats.complete || actual.index !== expected.index
    || actual.contents.size !== expected.contents.size
    || [...expected.contents].some(([path, digest]) => actual.contents.get(path) !== digest)) {
    throw new Error("Archive inputs or Git index changed. Re-run preview and apply.");
  }
}

async function applyArchiveTasks(
  rootDirectory: string,
  taskDirectory: string,
  taskIds?: readonly string[],
  progress?: ArchiveProgress,
): Promise<TaskArchiveAllResult> {
  const root = await realpath(rootDirectory);
  const operationStarted = performance.now();
  return withTaskMutationLock(root, taskDirectory, "task archive", undefined, async () => {
    let previewDiagnostics: string[] = [];
    let previewReferences: string[] = [];
    const preflight = await (async () => {
      const preview = await inspectArchiveTasks(root, taskDirectory, taskIds, progress, operationStarted);
      previewDiagnostics = [...preview.scan.blockers];
      previewReferences = knownReferenceDiagnostics(preview.plans);
      const finalPreview = await inspectArchiveTasks(root, taskDirectory, taskIds, progress, operationStarted);
      const samePlans = archivePlansEquivalent(preview.plans, finalPreview.plans);
      if (!samePlans) {
        if (!preview.scan.stats.complete || !finalPreview.scan.stats.complete) {
          const blockers = [...new Set([...preview.scan.blockers, ...finalPreview.scan.blockers])];
          const references = knownReferenceDiagnostics([...preview.plans, ...finalPreview.plans]);
          throw new Error(`Archive preview or revalidation scan incomplete. ${blockers.join(" ")}${references.length ? ` Known references: ${references.join("; ")}` : ""}`);
        }
        const blockers = [...new Set([
          ...preview.plans.flatMap((plan) => plan.blockers),
          ...finalPreview.plans.flatMap((plan) => plan.blockers),
        ])];
        throw new Error(`Archive preview changed before mutation${blockers.length ? `: ${blockers.join(" ")}` : ""}; re-run the preview and apply the current plan.`);
      }
      if (preview.scan.stats.complete && finalPreview.scan.stats.complete) {
        requireSameArchiveInputs(preview.scan, finalPreview.scan);
      }
      const currentPreview = finalPreview;
      const skipped = currentPreview.plans.filter((plan) => !plan.canArchive);
      if (taskIds !== undefined && taskIds.length === 1 && skipped.length > 0) {
        throw archivePlanError(skipped[0]);
      }
      const candidates: Array<{ plan: TaskArchivePlan; expectedHash: string; sourceIdentity: string }> = [];
      for (const plan of currentPreview.plans.filter((candidate) => candidate.canArchive)) {
        const expectedHash = currentPreview.scan.contents.get(plan.sourcePath);
        if (!expectedHash) throw new Error(`Archive source digest is unavailable for task ${plan.taskId}.`);
        const sourceIdentity = currentPreview.scan.fileIdentity(plan.sourcePath);
        const verifiedVersion = await verifyArchiveMovedFile(root, plan.sourcePath, sourceIdentity, expectedHash);
        if (verifiedVersion !== sourceIdentity) {
          throw new Error(`Archive source changed during preview for task ${plan.taskId}; re-run the preview and apply the current plan.`);
        }
        candidates.push({ plan, expectedHash, sourceIdentity });
      }
      currentPreview.scan.assertTime();
      if (candidates.length > 0) {
        await resolveContainedRepositoryPath(root, `${taskDirectory}/archive`, "directory");
        await mkdir(join(root, taskDirectory, "archive"), { recursive: true });
        await currentPreview.scan.acceptDirectory(join(root, taskDirectory, "archive"));
      }
      return { currentPreview, skipped, candidates };
    })().catch((error: unknown) => {
      const details = [...new Set([...previewDiagnostics, ...previewReferences])].slice(0, 16);
      throw new Error(`${archiveErrorMessage(error)}${details.length ? ` Known diagnostics: ${details.join("; ")}` : ""} Re-run the preview and apply the current plan.`);
    });
    const { currentPreview, skipped, candidates } = preflight;
    const archived: TaskArchiveResult[] = [];
    const moved: Array<{
      result: TaskArchiveResult; expectedHash: string; sourceIdentity: string; destinationVersion?: string;
    }> = [];
    try {
      for (const candidate of candidates) {
        const { plan, expectedHash } = candidate;
        const destination = join(root, plan.archivePath);
        await resolveContainedRepositoryPath(root, plan.sourcePath, "file");
        await resolveContainedRepositoryPath(root, plan.archivePath, "file");
        await currentPreview.scan.validate();
        await resolveContainedRepositoryPath(root, plan.sourcePath, "file");
        await resolveContainedRepositoryPath(root, plan.archivePath, "file");
        const gitBlocker = (await inspectArchiveGitSafety(root, [plan.archivePath])).get(plan.archivePath)?.blocker;
        if (gitBlocker) throw new Error(gitBlocker);
        const currentIdentity = currentPreview.scan.fileIdentity(plan.sourcePath);
        const verifiedVersion = await verifyArchiveMovedFile(root, plan.sourcePath, currentIdentity, expectedHash);
        if (verifiedVersion !== currentIdentity) {
          throw new Error(`Archive source changed before mutation: ${plan.sourcePath}`);
        }
        if (await pathExists(destination)) {
          throw new Error(`Archive destination appeared before mutation: ${plan.archivePath}`);
        }
        currentPreview.scan.assertTime();
        const result = { taskId: plan.taskId, sourcePath: plan.sourcePath, archivePath: plan.archivePath };
        const entry = { result, expectedHash, sourceIdentity: currentIdentity, destinationVersion: undefined as string | undefined };
        const destinationVersion = await moveArchiveFile(root, plan.sourcePath, plan.archivePath, currentIdentity, expectedHash, currentIdentity, {
          onUnlinked: () => {
            moved.push(entry);
            archived.push(result);
          },
          assertTime: () => currentPreview.scan.assertTime(),
        });
        entry.destinationVersion = destinationVersion;
        entry.destinationVersion = await currentPreview.scan.advanceMove(plan.sourcePath, plan.archivePath, expectedHash);
      }
      const verifyCompletedBatch = async () => {
        await currentPreview.scan.validate();
        const initialSafety = await inspectArchiveGitSafety(root, archived.map((entry) => entry.archivePath));
        const initialBlocker = [...initialSafety.values()].find((entry) => entry.blocker)?.blocker;
        if (initialBlocker) throw new Error(initialBlocker);
        const verifyDestination = async (entry: typeof moved[number]) => {
          await resolveContainedRepositoryPath(root, entry.result.archivePath, "file");
          const currentVersion = await verifyArchiveMovedFile(
            root, entry.result.archivePath, entry.sourceIdentity, entry.expectedHash,
          );
          if (entry.destinationVersion && currentVersion !== entry.destinationVersion) {
            throw new Error(`Archive destination changed after move: ${entry.result.archivePath}`);
          }
        };
        for (const entry of moved) await verifyDestination(entry);
        for (const entry of [...moved].reverse()) await verifyDestination(entry);
        await currentPreview.scan.verifyContents();
        await currentPreview.scan.validate();
        await currentPreview.scan.verifyContents();
        await currentPreview.scan.validate();
        const closingSafety = await inspectArchiveGitSafety(root, archived.map((entry) => entry.archivePath));
        const closingBlocker = [...closingSafety.values()].find((entry) => entry.blocker)?.blocker;
        if (closingBlocker) throw new Error(closingBlocker);
        for (const entry of moved) await verifyDestination(entry);
        for (const entry of [...moved].reverse()) await verifyDestination(entry);
        await currentPreview.scan.validate();
        const finalSafety = await inspectArchiveGitSafety(root, archived.map((entry) => entry.archivePath));
        const finalBlocker = [...finalSafety.values()].find((entry) => entry.blocker)?.blocker;
        if (finalBlocker) throw new Error(finalBlocker);
        currentPreview.scan.assertTime();
      };
      if (moved.length > 0) {
        await verifyCompletedBatch();
      }
    } catch (error: unknown) {
      const rollbackErrors: string[] = [];
      for (const entry of [...moved].reverse()) {
        const { result } = entry;
        try {
          await resolveContainedRepositoryPath(root, result.sourcePath, "file");
          await resolveContainedRepositoryPath(root, result.archivePath, "file");
          if (await pathExists(join(root, result.sourcePath))) {
            throw new Error(`active path is occupied; conflicting archive material was preserved at ${result.archivePath}`);
          }
          const currentVersion = await verifyArchiveMovedFile(root, result.archivePath, entry.sourceIdentity, entry.expectedHash);
          if (entry.destinationVersion && currentVersion !== entry.destinationVersion) {
            throw new Error(`archive destination changed after move; conflicting material was preserved at ${result.archivePath}`);
          }
          await moveArchiveFile(root, result.archivePath, result.sourcePath, entry.sourceIdentity, entry.expectedHash);
        } catch (rollbackError: unknown) {
          rollbackErrors.push(`${result.taskId}: ${archiveErrorMessage(rollbackError)}`);
        }
      }
      if (rollbackErrors.length > 0) {
        throw new Error(`Archive mutation failed: ${archiveErrorMessage(error)}; rollback failed: ${rollbackErrors.join("; ")}`);
      }
      throw new Error(`${archiveErrorMessage(error)} Re-run the preview and apply the current plan.`);
    }
    return { archived, skipped };
  });
}

export async function previewArchiveTask(
  rootDirectory: string,
  taskDirectory: string,
  taskId: string,
  progress?: ArchiveProgress,
): Promise<TaskArchivePlan> {
  const result = await previewArchiveTasks(rootDirectory, taskDirectory, [taskId], progress);
  return result.plans[0];
}

export async function archiveTask(
  rootDirectory: string,
  taskDirectory: string,
  taskId: string,
  progress?: ArchiveProgress,
): Promise<TaskArchiveResult> {
  const result = await applyArchiveTasks(rootDirectory, taskDirectory, [taskId], progress);
  return result.archived[0];
}

export async function archiveAllTasks(
  rootDirectory: string,
  taskDirectory: string,
  progress?: ArchiveProgress,
): Promise<TaskArchiveAllResult> {
  return applyArchiveTasks(rootDirectory, taskDirectory, undefined, progress);
}

function assertTaskDirectoryInput(taskDirectory: string): void {
  const issue = repositoryRelativeDirectoryIssue(taskDirectory);
  if (issue) {
    throw new Error(`Invalid taskDirectory ${JSON.stringify(taskDirectory)}: ${issue}. Use a repository-relative directory such as ".tasks".`);
  }
}

export async function findTaskFile(
  rootDirectory: string,
  taskId: string,
  taskDirectory = ".tasks",
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<string> {
  assertTaskDirectoryInput(taskDirectory);
  diagnosticSnapshot?.assertLocation(rootDirectory, taskDirectory);
  const directory = join(rootDirectory, taskDirectory);
  const entries = await readTaskInventoryDirectory(rootDirectory, directory, diagnosticSnapshot);
  const match = entries.find((entry) => entry.startsWith(`${taskId}-`) && entry.endsWith(".md"));

  if (match) {
    return join(directory, match);
  }

  const archiveDirectory = join(directory, "archive");
  const archiveEntries = await readTaskInventoryDirectory(rootDirectory, archiveDirectory, diagnosticSnapshot);
  const archiveMatch = archiveEntries.find((entry) =>
    entry.startsWith(`${taskId}-`) && entry.endsWith(".md"),
  );

  if (archiveMatch) {
    return join(archiveDirectory, archiveMatch);
  }

  throw new Error(`Task file not found for id: ${taskId}`);
}

function completedTaskIds(files: readonly ProjectTaskFile[]): Set<string> {
  return new Set(files.filter((file) => file.task.state === "done").map((file) => file.task.id));
}

export function selectNextTask(
  files: readonly ProjectTaskFile[],
  archivedFiles: readonly ProjectTaskFile[] = [],
): NextTaskSelection | undefined {
  const completed = new Set([
    ...completedTaskIds(files),
    ...completedTaskIds(archivedFiles),
  ]);
  const next = [...files]
    .sort((left, right) => {
      const byId = taskSortValue(left.task) - taskSortValue(right.task);
      return byId === 0 ? left.path.localeCompare(right.path) : byId;
    })
    .find((file) => (
      file.task.state === "todo" &&
      !(file.task.dependencyOutcomes && Object.keys(file.task.dependencyOutcomes).length > 0) &&
      file.task.dependsOn.every((dependency) => completed.has(dependency))
    ));

  if (!next) {
    return undefined;
  }

  return {
    ...next,
    contextCommand: `pnpm exec apk context ${next.task.id} --level 2`,
  };
}

export function renderTasksTable(
  files: readonly ProjectTaskFile[],
  completionFormats?: ReadonlyMap<string, HistoricalCompletionFormat>,
): string {
  const rows = [
    "id    state     owner       lane            risk    par  title",
    ...files.map(({ task }) => [
      task.id.padEnd(5),
      task.state.padEnd(9),
      task.owner.padEnd(11),
      task.lane.padEnd(15),
      task.risk.padEnd(7),
      (task.parallel ? "yes" : "no").padEnd(4),
      task.title,
      ...(completionFormats?.has(task.id) ? [`[completion=${completionFormats.get(task.id)}]`] : []),
    ].join(" ")),
  ];

  return `${rows.join("\n")}\n`;
}

export function renderNextTask(selection: NextTaskSelection | undefined): string {
  if (!selection) {
    return "No actionable todo tasks found.\n";
  }

  return [
    `Task: ${selection.task.id}`,
    `Title: ${selection.task.title}`,
    `State: ${selection.task.state}`,
    `Owner: ${selection.task.owner}`,
    `Mode: ${selection.task.mode}`,
    `Lane: ${selection.task.lane}`,
    `Risk: ${selection.task.risk}`,
    `Path: ${selection.path}`,
    `Context: ${selection.contextCommand}`,
    "",
  ].join("\n");
}

export interface TaskDependencyAdmission {
  taskId: string;
  requiredOutcome?: TaskOutcome;
  state?: TaskState;
  satisfied: boolean;
  observedOutcome?: TaskOutcome | "missing" | "stale" | "unproved";
  reason: string;
  blocker?: string;
}

export interface TaskAdmissionResult {
  taskId: string;
  allowed: boolean;
  dependencies: TaskDependencyAdmission[];
  blockers: string[];
}

export async function evaluateTaskDependencyAdmission(options: {
  rootDirectory: string;
  taskDirectory: string;
  task: ProjectTask;
  files?: readonly ProjectTaskFile[];
  archivedFiles?: readonly ProjectTaskFile[];
  diagnosticSnapshot?: TaskDiagnosticSnapshot;
}): Promise<TaskAdmissionResult> {
  const { rootDirectory, taskDirectory, task, diagnosticSnapshot } = options;
  const files = options.files ?? await listTaskFiles(rootDirectory, taskDirectory, diagnosticSnapshot);
  const archivedFiles = options.archivedFiles ?? await listArchivedTaskFiles(rootDirectory, taskDirectory, [], diagnosticSnapshot);
  const all = [...files, ...archivedFiles];
  const dependencies: TaskDependencyAdmission[] = [];
  const blockers: string[] = [];
  for (const depId of [...new Set(task.dependsOn)]) {
    const requiredOutcome = dependencyOutcomeRequirement(task, depId);
    const parentFile = all.find((file) => file.task.id === depId);
    if (!parentFile) {
      const blocker = `Dependency ${depId} is missing.`;
      blockers.push(blocker);
      dependencies.push({ taskId: depId, ...(requiredOutcome ? { requiredOutcome } : {}), satisfied: false, reason: blocker, blocker });
      continue;
    }
    const parent = parentFile.task;
    if (!requiredOutcome) {
      if (parent.state === "done") {
        dependencies.push({ taskId: depId, state: parent.state, satisfied: true, reason: `Dependency ${depId} is done.` });
      } else {
        const blocker = `Dependency ${depId} is ${parent.state}, not done.`;
        blockers.push(blocker);
        dependencies.push({ taskId: depId, state: parent.state, satisfied: false, reason: blocker, blocker });
      }
      continue;
    }
    if (parent.state !== "done") {
      const blocker = `Dependency ${depId} is ${parent.state}, not done; requires outcome ${requiredOutcome}.`;
      blockers.push(blocker);
      dependencies.push({ taskId: depId, state: parent.state, requiredOutcome, satisfied: false, observedOutcome: "missing", reason: blocker, blocker });
      continue;
    }
    const parentGate = await evaluateTaskCompletionGate({
      rootDirectory,
      taskDirectory,
      taskId: depId,
      diagnosticSnapshot,
    });
    const evidenceRead = await readTaskEvidenceWithSources(rootDirectory, depId, diagnosticSnapshot);
    const completion = evidenceRead.records.find((record) => (
      record.type === "completion"
      && record.result === "pass"
      && record.gateEligible === true
      && record.subject.taskId === depId
      && record.subject.candidateId === parentGate.subject.candidateId
      && record.subject.baselineId === parentGate.subject.baselineId
      && record.subject.worktreeId === parentGate.subject.worktreeId
    ));
    const evidenceSet = new Set(completion?.evidenceSet ?? []);
    const outcomeRecords = evidenceRead.records.filter((record) => (
      record.type === "outcome"
      && record.subject.taskId === depId
      && evidenceSet.has(record.id)
      && record.result === "pass"
      && record.gateEligible === true
    ));
    const matchingOutcome = outcomeRecords.find((record) => (
      record.outcome === requiredOutcome
      && completion !== undefined
      && compareTaskEvidenceFreshness(record, completion.subject).freshness === "current"
      && (completion.completionTimeSnapshot === undefined
        || completion.completionTimeSnapshot.agentIds.includes(record.agent))
    ));
    let observedOutcome: TaskOutcome | "missing" | "stale" | "unproved" = "missing";
    if (outcomeRecords.length > 0) {
      const stale = outcomeRecords.some((record) => completion !== undefined
        && compareTaskEvidenceFreshness(record, completion.subject).freshness !== "current");
      observedOutcome = stale ? "stale" : (outcomeRecords.at(-1)?.outcome ?? "unproved");
    } else if (parentGate.blockers.some((blocker) => /Outcome evidence|outcome evidence/i.test(blocker))) {
      observedOutcome = "unproved";
    }
    if (parentGate.passed && completion && matchingOutcome) {
      dependencies.push({
        taskId: depId,
        state: parent.state,
        requiredOutcome,
        observedOutcome: matchingOutcome.outcome,
        satisfied: true,
        reason: `Dependency ${depId} is done with proven outcome ${requiredOutcome}.`,
      });
      continue;
    }
    const detail = parentGate.passed
      ? completion === undefined
        ? "completion proof is missing or unproved"
        : `completion evidence set does not contain a current ${requiredOutcome} outcome`
      : parentGate.blockers[0] ?? "parent completion gate is blocked";
    const blocker = `Dependency ${depId} requires outcome ${requiredOutcome}, observed ${observedOutcome}: ${detail}`;
    blockers.push(blocker);
    dependencies.push({
      taskId: depId,
      state: parent.state,
      requiredOutcome,
      observedOutcome,
      satisfied: false,
      reason: blocker,
      blocker,
    });
  }
  return { taskId: task.id, allowed: blockers.length === 0, dependencies, blockers };
}

export function conditionalDependencyBlockers(admission: TaskAdmissionResult): string[] {
  return admission.dependencies
    .filter((dependency) => dependency.requiredOutcome !== undefined && !dependency.satisfied)
    .map((dependency) => dependency.blocker ?? dependency.reason);
}

export async function selectNextTaskWithAdmission(
  rootDirectory: string,
  taskDirectory: string,
  files: readonly ProjectTaskFile[],
  archivedFiles: readonly ProjectTaskFile[],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<NextTaskSelection | undefined> {
  const completed = new Set([
    ...completedTaskIds(files),
    ...completedTaskIds(archivedFiles),
  ]);
  const candidates = [...files]
    .sort((left, right) => {
      const byId = taskSortValue(left.task) - taskSortValue(right.task);
      return byId === 0 ? left.path.localeCompare(right.path) : byId;
    })
    .filter((file) => file.task.state === "todo"
      && file.task.dependsOn.every((dependency) => completed.has(dependency)));
  for (const candidate of candidates) {
    const admission = await evaluateTaskDependencyAdmission({
      rootDirectory,
      taskDirectory,
      task: candidate.task,
      files,
      archivedFiles,
      ...(diagnosticSnapshot ? { diagnosticSnapshot } : {}),
    });
    if (admission.allowed) {
      return {
        path: candidate.path,
        task: candidate.task,
        contextCommand: `pnpm exec apk context ${candidate.task.id} --level 3`,
      };
    }
  }
  return undefined;
}

export function validateTaskDependencies(
  files: readonly ProjectTaskFile[],
  archivedFiles: readonly ProjectTaskFile[] = [],
  onCycle?: (issue: DependencyIssue, members: readonly string[]) => void,
): DependencyIssue[] {
  const issues: DependencyIssue[] = [];
  const allIds = new Set([
    ...files.map((file) => file.task.id),
    ...archivedFiles.map((file) => file.task.id),
  ]);

  for (const file of files) {
    const requirements = file.task.dependencyOutcomes ?? {};
    for (const depId of Object.keys(requirements)) {
      if (!file.task.dependsOn.includes(depId)) {
        issues.push({
          kind: "requirement",
          taskId: file.task.id,
          message: `Task ${file.task.id} declares an outcome requirement for ${depId}, which is not a dependency edge.`,
        });
      }
      if (!(TASK_OUTCOMES as readonly string[]).includes(requirements[depId]!)) {
        issues.push({
          kind: "requirement",
          taskId: file.task.id,
          message: `Task ${file.task.id} has an unknown outcome requirement ${String(requirements[depId])} for dependency ${depId}.`,
        });
      }
    }
    for (const depId of file.task.dependsOn) {
      if (!allIds.has(depId)) {
        issues.push({
          kind: "missing",
          taskId: file.task.id,
          message: `Task ${file.task.id} depends on ${depId}, which does not exist.`,
        });
      }
    }
  }

  const adjList = new Map<string, string[]>();
  for (const file of files) {
    adjList.set(file.task.id, file.task.dependsOn);
  }

  const visited = new Set<string>();
  const inStack = new Set<string>();

  function detectCycle(nodeId: string, path: string[]): boolean {
    if (inStack.has(nodeId)) {
      const cycleStart = path.indexOf(nodeId);
      const cyclePath = path.slice(cycleStart);
      const message = `Dependency cycle detected: ${[...cyclePath, nodeId].join(" -> ")}.`;
      const issue: DependencyIssue = { kind: "cycle", taskId: nodeId, message };
      onCycle?.(issue, cyclePath);
      issues.push(issue);
      return true;
    }

    if (visited.has(nodeId)) {
      return false;
    }

    visited.add(nodeId);
    inStack.add(nodeId);
    path.push(nodeId);

    const deps = adjList.get(nodeId) ?? [];
    for (const depId of deps) {
      if (allIds.has(depId)) {
        detectCycle(depId, path);
      }
    }

    inStack.delete(nodeId);
    path.pop();
    return false;
  }

  for (const file of files) {
    detectCycle(file.task.id, []);
  }

  return issues.sort((a, b) => {
    const byTaskId = a.taskId.localeCompare(b.taskId);
    if (byTaskId !== 0) return byTaskId;
    const kindOrder: Record<string, number> = { cycle: 0, missing: 1, requirement: 2 };
    const byKind = (kindOrder[a.kind] ?? 0) - (kindOrder[b.kind] ?? 0);
    if (byKind !== 0) return byKind;
    return a.message.localeCompare(b.message);
  });
}

/** Index actual members in the validator's stable order. Task IDs can be
 * substrings of other IDs, so diagnostic text cannot establish membership. */
export function indexTaskCycles(
  files: readonly ProjectTaskFile[], archived: readonly ProjectTaskFile[],
  account?: (message: string) => void,
): Map<string, string[]> {
  const members = new Map<DependencyIssue, readonly string[]>();
  const issues = validateTaskDependencies(files, archived, (issue, ids) => {
    account?.(issue.message);
    members.set(issue, ids);
  });
  const cycles = new Map<string, string[]>();
  for (const issue of issues) {
    for (const id of members.get(issue) ?? []) {
      const rows = cycles.get(id) ?? [];
      rows.push(issue.message);
      cycles.set(id, rows);
    }
  }
  return cycles;
}

export interface DepEdge {
  id: string;
  title: string;
  state: TaskState;
  archived: boolean;
  requiredOutcome?: TaskOutcome;
  observedOutcome?: TaskOutcome | "missing" | "stale" | "unproved";
  satisfied?: boolean;
  blocker?: string;
}

export interface TaskDepsResult {
  id: string;
  title: string;
  state: TaskState;
  path: string;
  prerequisites: DepEdge[];
  dependents: DepEdge[];
  missingDeps: string[];
  cycleIssues: string[];
  blockers?: string[];
}

export function findTaskDependents(
  files: readonly ProjectTaskFile[],
  taskId: string,
  archivedFiles: readonly ProjectTaskFile[] = [],
): DepEdge[] {
  return [...files, ...archivedFiles]
    .filter((file) => file.task.dependsOn.includes(taskId))
    .map((file) => ({
      id: file.task.id,
      title: file.task.title,
      state: file.task.state,
      archived: archivedFiles.some((a) => a.task.id === file.task.id),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function buildTaskDeps(
  files: readonly ProjectTaskFile[],
  taskId: string,
  filePath: string,
  archivedFiles: readonly ProjectTaskFile[] = [],
): TaskDepsResult | undefined {
  const file = files.find((f) => f.task.id === taskId)
    ?? archivedFiles.find((f) => f.task.id === taskId);
  if (!file) {
    return undefined;
  }

  const allIds = new Set([
    ...files.map((f) => f.task.id),
    ...archivedFiles.map((f) => f.task.id),
  ]);
  const prerequisites: DepEdge[] = file.task.dependsOn.map((depId) => {
    const depFile = files.find((f) => f.task.id === depId);
    const archivedDep = archivedFiles.find((f) => f.task.id === depId);
    const isArchived = depFile === undefined && archivedDep !== undefined;
    const requiredOutcome = dependencyOutcomeRequirement(file.task, depId);
    return {
      id: depId,
      title: (depFile ?? archivedDep)?.task.title ?? "(unknown)",
      state: (depFile ?? archivedDep)?.task.state ?? ("done" as TaskState),
      archived: isArchived,
      ...(requiredOutcome ? { requiredOutcome } : {}),
    };
  });

  const missingDeps = file.task.dependsOn.filter((depId) => !allIds.has(depId));
  const dependents = findTaskDependents(files, taskId, archivedFiles);

  const cycleIssues = indexTaskCycles(files, archivedFiles).get(taskId) ?? [];

  return {
    id: file.task.id,
    title: file.task.title,
    state: file.task.state,
    path: filePath,
    prerequisites,
    dependents,
    missingDeps,
    cycleIssues,
  };
}

export interface TaskCreateInput {
  title: string;
  mode: TaskMode;
  lane: string;
  type?: string;
  scope: string[];
  risk: TaskRisk;
  parallel: boolean;
  dependsOn: string[];
  /** Optional per-edge outcome requirements on existing dependency edges. */
  dependencyOutcomes?: Record<string, TaskOutcome>;
  tags: string[];
  goal: string;
  contextFiles: string[];
  allowedFiles: string[];
  forbiddenFiles: string[];
  steps: string[];
  acceptanceCriteria: string[];
  correctnessAssumptions?: string[];
  invariants?: string[];
  requiredEvidence?: string[];
  reviewQuestions?: string[];
  counterexampleSearches?: string[];
  outcome?: TaskOutcome;
  verification?: TaskVerificationCheck[];
  /** Backward-compatible input for flat command verification. */
  verificationCommands?: string[];
  documentationUpdates: string[];
  notes: string[];
}

export interface TaskCreateResult {
  id: string;
  path: string;
  task: ProjectTask;
}

export interface TaskCreateError extends Error {
  name: "TaskCreateError";
}

/** Injectable operations for exclusive task publication failure-path tests. */
export interface TaskExclusivePublicationRuntime {
  writeTemporary?: (path: string, content: string) => Promise<void>;
  beforePublish?: (temporary: string, target: string) => Promise<void>;
  link?: (temporary: string, target: string) => Promise<void>;
  removeTemporary?: (path: string) => Promise<void>;
}

export interface TaskFileScopeResult {
  changedFiles: string[];
  outOfScopeFiles: string[];
  forbiddenTouchedFiles: string[];
  attribution?: TaskScopeAttribution;
}

export interface TaskScopeSnapshot extends TaskFileScopeResult {
  comparisonKnown: boolean;
  diagnostics: string[];
}

export class TaskGitComparisonError extends Error {
  readonly args: string[];

  constructor(args: readonly string[], cause?: unknown) {
    const detail = (cause instanceof Error ? cause.message : String(cause ?? "unknown error"))
      .replace(/\s+/g, " ")
      .slice(0, 320);
    super(`Git comparison failed for ${args.join(" ")}: ${detail}`);
    this.name = "TaskGitComparisonError";
    this.args = [...args];
  }
}

export interface TaskScopeAttribution {
  baselineId: string;
  attributedFiles: string[];
  carriedForwardFiles: string[];
  preExistingFiles: string[];
  bookkeepingFiles: string[];
  excludedFiles: string[];
  excludedCommits: TaskCommitAttribution[];
  mergeCommits?: TaskMergeAttribution[];
  lineageStatus: TaskBaselineLineageStatus;
  diagnostics: string[];
}

export type TaskBaselinePhase = "claim" | "release" | "block" | "epoch";

export type TaskBaselineLineageStatus = "clean" | "attributed" | "intervening" | "unresolved";

export interface TaskCommitAttribution {
  sha: string;
  taskId: string;
  kind: "task-candidate" | "completion-bookkeeping";
  files: string[];
}

export interface TaskMergeAttribution {
  sha: string;
  parents: string[];
  files: string[];
  inheritedFrom: string[];
}

export interface TaskClaimBaseline {
  baselineId: string;
  taskId: string;
  owner: string;
  time: string;
  repository: "git" | "none";
  headSha?: string;
  taskFile: string;
  dirtyFiles: Record<string, string>;
  bookkeepingPaths: string[];
  diagnostics: string[];
  /** Lifecycle event that produced this record. Legacy records default to `claim`. */
  phase?: TaskBaselinePhase;
  /** Stable identity of the append-only verification epoch. Legacy records omit it. */
  epochId?: string;
  /** The baseline/epoch immediately preceding this epoch. */
  predecessorBaselineId?: string;
  predecessorEpochId?: string;
  /** Explicit operator/agent reason for starting an epoch. */
  epochReason?: string;
  /** Task-owned paths carried across an epoch boundary with their start fingerprints. */
  carriedForwardFiles?: Array<{ path: string; sha256: string }>;
  /** Candidate identity carried across an epoch boundary. */
  carriedForwardCandidateId?: string;
  /** Contract identity captured at the epoch boundary. */
  taskContractHash?: string;
  /** Canonical material contract snapshot captured at claim/epoch time. */
  taskContractSnapshot?: string;
  /** Exact operator-authorized contract transition recorded on an amendment epoch. */
  contractAmendment?: TaskContractAmendmentRecord;
  epochPublicationDigest?: string;
  mergedPredecessorDigest?: string;
  /** Authoritative baseline lineage result; only set by `readTaskBaseline`. */
  lineageStatus?: TaskBaselineLineageStatus;
  lineageDiagnostic?: string;
  /** Git HEAD against which `lineageStatus` and other-task proofs were resolved. */
  lineageHeadSha?: string;
  /** Committed changes proven to belong to another task's bounded candidate. */
  provenOtherTaskCommits?: TaskCommitAttribution[];
  /** Merge nodes whose changed paths were inherited from already-proven parents. */
  mergeCommits?: TaskMergeAttribution[];
}

export interface TaskContractAmendmentRecord {
  schemaVersion: 1;
  amendmentId: string;
  fromContractHash: string;
  toContractHash: string;
  fromSnapshot: string;
  toSnapshot: string;
  diffSha256: string;
  approvalDigest: string;
  actor: string;
  recorder: string;
  reason: string;
  time: string;
}

export class TaskBaselineFormatError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid task baseline:\n- ${issues.join("\n- ")}`);
    this.name = "TaskBaselineFormatError";
    this.issues = issues;
  }
}

export interface TaskVerifyCommandResult {
  command: string;
  exitCode: number;
  exitCodeObserved?: boolean;
  processOutcome?: TaskVerificationProcessOutcome;
  durationMs?: number;
  outputBytes?: number;
  outputTruncated?: boolean;
  outputLimitBytes?: number;
  apkOperation?: TaskApkOperation;
  resolvedApkIdentity?: string;
}

export type TaskVerificationProcessOutcome =
  | { kind: "exit"; exitCode: number; durationMs?: number; detail?: string }
  | { kind: "timeout"; signal?: string; timeoutMs?: number; durationMs?: number; detail?: string }
  | { kind: "output-overflow"; outputLimitBytes?: number; durationMs?: number; detail?: string }
  | { kind: "signal"; signal: string; timeoutUnconfirmed?: boolean; durationMs?: number; detail?: string }
  | { kind: "cancelled"; signal?: string; durationMs?: number; detail?: string }
  | { kind: "spawn-failure"; errorCode: string; path?: string; durationMs?: number; detail?: string }
  | { kind: "unknown"; durationMs?: number; detail?: string };

export type TaskVerifyCheckStatus = TaskEvidenceResult;

export interface TaskVerifyCheckResult {
  id: string;
  type: TaskVerificationType;
  evidenceType?: "benchmark";
  artifact?: string;
  apkOperation?: TaskApkOperation;
  resolvedApkIdentity?: string;
  required: boolean;
  status: TaskVerifyCheckStatus;
  command?: string;
  reason?: string;
  exitCodeObserved?: boolean;
  processOutcome?: TaskVerificationProcessOutcome;
  durationMs?: number;
  outputTruncated?: boolean;
  outputLimitBytes?: number;
  reusedFromEvidenceId?: string;
}

export interface TaskVerifyResult extends TaskFileScopeResult {
  taskId: string;
  runId: string;
  subject: TaskEvidenceCandidateSubject;
  checkResults: TaskVerifyCheckResult[];
  evidenceWritten: number;
  commandsRun: TaskVerifyCommandResult[];
  commandsSkipped: boolean;
  passed: boolean;
  nextStep: string;
  diagnostics: string[];
}

export interface TaskVerifyOptions {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  owner?: string;
  checkFilesOnly?: boolean;
  rebootRunId?: string;
  changedFiles?: string[];
  runCommand?: (command: string) => Promise<number>;
  runApkOperation?: TaskApkOperationRunner;
  profile?: TaskVerificationProfile | "all";
  commandTimeoutMs?: number;
  maxOutputBytes?: number;
  outputLogPath?: string;
  signal?: AbortSignal;
  expectedPlanId?: string;
  resume?: boolean;
}

const CYRILLIC_SLUG_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i",
  й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t",
  у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y",
  ь: "", э: "e", ю: "yu", я: "ya", і: "i", ї: "yi", є: "ye", ґ: "g",
};

function asciiSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/['']/g, "-")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Deterministic filename component; never empty and never path-like. */
export function slugifyTitle(text: string): string {
  const direct = asciiSlug(text);
  if (direct) return direct.slice(0, 80).replace(/-+$/g, "");
  const transliterated = asciiSlug(
    [...text.toLowerCase()].map((character) => CYRILLIC_SLUG_MAP[character] ?? character).join(""),
  );
  if (transliterated) return transliterated.slice(0, 80).replace(/-+$/g, "");
  const digest = createHash("sha256").update(text, "utf8").digest("hex").slice(0, 12);
  return `item-${digest}`;
}

function slugify(text: string): string {
  return slugifyTitle(text);
}

export function nextTaskId(
  files: readonly ProjectTaskFile[],
  archivedFiles: readonly ProjectTaskFile[] = [],
): string {
  const all = [...files, ...archivedFiles];
  const maxId = all.reduce((max, file) => {
    const num = Number.parseInt(file.task.id, 10);
    return !Number.isNaN(num) && num > max ? num : max;
  }, 0);
  return String(maxId + 1).padStart(4, "0");
}

export function buildTaskFileName(id: string, title: string): string {
  return `${id}-${slugify(title)}.md`;
}

export async function withTaskMutationLock<T>(
  rootDirectory: string,
  taskDirectory: string,
  command: string,
  taskId: string | undefined,
  run: () => Promise<T>,
  lockOptions: { timeoutMs?: number; retryMs?: number } = {},
): Promise<T> {
  // The checkout-local task lock is the operation boundary. Workspace removal
  // seals a checkout under this same lock, so the repository-wide publication
  // guard is taken only by the short journal writes inside `run`.
  return withLifecycleAdmission(rootDirectory, async () => {
    await assertTaskStorageContained(rootDirectory, taskDirectory);
    const lockPath = join(rootDirectory, taskDirectory, ".apk.lock");
    return withLocalMutationLock({
      path: lockPath,
      kind: "task-mutation",
      command,
      taskId,
      ...lockOptions,
    }, () => withLifecycleCheckoutAdmission(rootDirectory, run));
  });
}

/** Only authoring goes through this check. Existing task readers and hashes stay unchanged. */
function checkCreatedTaskRoundTrip(task: ProjectTask, parsed: ProjectTask): void {
  const prose = new Set<keyof ProjectTask>([
    "acceptanceCriteria", "correctnessAssumptions", "invariants", "requiredEvidence",
    "reviewQuestions", "counterexampleSearches", "documentationUpdates", "notes",
  ]);
  const keys = new Set([...Object.keys(task), ...Object.keys(parsed)] as (keyof ProjectTask)[]);
  for (const key of keys) {
    const value = task[key];
    // Only prose admits physical continuation lines. In particular, never
    // normalize whitespace in structured checks or turn one step into two.
    const expected = key === "goal" ? task.goal.replace(/\r\n/g, "\n")
      : prose.has(key) && Array.isArray(value)
        ? (value as string[]).map((item) => item.replace(/\r\n/g, "\n"))
        : value;
    if (!isDeepStrictEqual(expected, parsed[key])) {
      throw taskCreateError(
        `Markdown cannot preserve task field "${key}". Check empty entries, whitespace, list markers and metadata separators before retrying.`,
      );
    }
  }
}

/** Create a task while the caller already holds the task mutation lock. */
export async function createTaskUnderTaskLock(
  rootDirectory: string,
  taskDirectory: string,
  input: TaskCreateInput,
  runtime: TaskExclusivePublicationRuntime = {},
): Promise<TaskCreateResult> {
    await assertTaskStorageContained(rootDirectory, taskDirectory);
    const files = await listTaskFiles(rootDirectory, taskDirectory);
    const archived = await listArchivedTaskFiles(rootDirectory, taskDirectory);
    const id = nextTaskId(files, archived);
    const fileName = buildTaskFileName(id, input.title);
    const taskPath = join(rootDirectory, taskDirectory, fileName);

    if (await fileExists(taskPath)) {
      const err = new Error(`Task file already exists: ${fileName}`) as TaskCreateError;
      err.name = "TaskCreateError";
      throw err;
    }

    const newSlug = slugify(input.title);
    const existingSlug = files.find((file) => {
      const existingFile = file.path.split(/[\\/]/).pop()?.replace(/\.md$/, "");
      if (!existingFile) return false;
      const dashIndex = existingFile.indexOf("-");
      if (dashIndex === -1) return false;
      return existingFile.slice(dashIndex + 1) === newSlug;
    });
    if (existingSlug) {
      const err = new Error(`Task file already exists: ${existingSlug.path.split("/").pop()}`) as TaskCreateError;
      err.name = "TaskCreateError";
      throw err;
    }

    const verification = input.verification ?? normalizeVerificationCommands(input.verificationCommands ?? []);
    const parsedInputDependencies = parseDependencySpecs(input.dependsOn);
    if (parsedInputDependencies.issues.length > 0) {
      const err = new Error(`Dependency validation failed:\n- ${parsedInputDependencies.issues.join("\n- ")}`) as TaskCreateError;
      err.name = "TaskCreateError";
      throw err;
    }
    const task: ProjectTask = {
      id,
      title: input.title,
      state: "todo",
      owner: "none",
      mode: input.mode,
      lane: input.lane,
      ...(input.type ? { type: input.type } : {}),
      scope: input.scope,
      risk: input.risk,
      parallel: input.parallel,
      dependsOn: parsedInputDependencies.dependsOn,
      ...(parsedInputDependencies.dependencyOutcomes ? { dependencyOutcomes: parsedInputDependencies.dependencyOutcomes } : {}),
      tags: input.tags,
      goal: input.goal,
      contextFiles: input.contextFiles,
      allowedFiles: input.allowedFiles,
      forbiddenFiles: input.forbiddenFiles,
      steps: input.steps,
      acceptanceCriteria: input.acceptanceCriteria,
      ...(input.correctnessAssumptions && input.correctnessAssumptions.length > 0
        ? { correctnessAssumptions: input.correctnessAssumptions } : {}),
      ...(input.invariants && input.invariants.length > 0
        ? { invariants: input.invariants } : {}),
      ...(input.requiredEvidence && input.requiredEvidence.length > 0
        ? { requiredEvidence: input.requiredEvidence } : {}),
      ...(input.reviewQuestions && input.reviewQuestions.length > 0
        ? { reviewQuestions: input.reviewQuestions } : {}),
      ...(input.counterexampleSearches && input.counterexampleSearches.length > 0
        ? { counterexampleSearches: input.counterexampleSearches } : {}),
      ...(input.outcome ? { outcome: input.outcome } : {}),
      verification,
      verificationCommands: verificationCommandsFromChecks(verification),
      documentationUpdates: input.documentationUpdates,
      notes: input.notes,
    };

    const evidenceCategoryBlockers = taskEvidenceCategoryBlockers(task);
    if (evidenceCategoryBlockers.length > 0) {
      const err = new Error(`Task contract is not authoring-ready: ${taskEvidenceCategoryRemediation(evidenceCategoryBlockers)}`) as TaskCreateError;
      err.name = "TaskCreateError";
      throw err;
    }

    const invalidPathPatterns = [
      ...task.allowedFiles.map((pattern) => ({ kind: "allowed", pattern })),
      ...task.forbiddenFiles.map((pattern) => ({ kind: "forbidden", pattern })),
    ]
      .map(({ kind, pattern }) => ({ kind, pattern, issue: taskPathPatternIssue(pattern) }))
      .filter((entry): entry is { kind: string; pattern: string; issue: string } => entry.issue !== undefined);
    const pathOverlaps = findTaskPathContractOverlaps(task.allowedFiles, task.forbiddenFiles);
    if (invalidPathPatterns.length > 0 || pathOverlaps.length > 0) {
      const messages = [
        ...invalidPathPatterns.map((entry) => `${entry.kind} pattern ${JSON.stringify(entry.pattern)}: ${entry.issue}.`),
        ...pathOverlaps.map(renderTaskPathContractOverlap),
      ];
      const err = new Error(`Path contract validation failed before writing task:
- ${messages.join("\n- ")}`) as TaskCreateError;
      err.name = "TaskCreateError";
      throw err;
    }

    let rendered: string;
    try {
      // Decode the exact bytes publication will write, including replacement of unpaired surrogates.
      rendered = Buffer.from(renderTaskMarkdown(task), "utf8").toString("utf8");
    } catch (error: unknown) {
      const err = new Error(`Failed to render task: ${error instanceof Error ? error.message : String(error)}`) as TaskCreateError;
      err.name = "TaskCreateError";
      throw err;
    }

    try {
      const parsed = parseTaskMarkdown(rendered);
      checkCreatedTaskRoundTrip(task, parsed);
      const issue = verificationCommandIssue(parsed);
      if (issue) throw taskCreateError(issue);
    } catch (error: unknown) {
      if (error instanceof TaskFormatError) {
        const err = new Error(`Rendered task validation failed:\n- ${error.issues.join("\n- ")}`) as TaskCreateError;
        err.name = "TaskCreateError";
        throw err;
      }
      throw error;
    }

    const candidateFiles = [...files, { path: taskPath, task }];
    const depIssues = validateTaskDependencies(candidateFiles, archived).filter(
      (issue) => issue.taskId === id,
    );

    if (depIssues.length > 0) {
      const messages = depIssues.map((issue) => issue.message).join("\n- ");
      const err = new Error(`Dependency validation failed:\n- ${messages}`) as TaskCreateError;
      err.name = "TaskCreateError";
      throw err;
    }

    await createTaskFileExclusive(taskPath, rendered, runtime);

    return {
      id,
      path: relative(rootDirectory, taskPath).replace(/\\/g, "/"),
      task,
    };
}

export async function createTask(
  rootDirectory: string,
  taskDirectory: string,
  input: TaskCreateInput,
  runtime: TaskExclusivePublicationRuntime = {},
): Promise<TaskCreateResult> {
  return withTaskMutationLock(
    rootDirectory,
    taskDirectory,
    "task create",
    undefined,
    () => createTaskUnderTaskLock(rootDirectory, taskDirectory, input, runtime),
  );
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error: unknown) {
    const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw error;
  }
}

export function normalizeRepoPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "");
}

function escapeRegex(text: string): string {
  return text.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
}

function patternToRegex(pattern: string): RegExp {
  const normalized = normalizeRepoPath(pattern);
  let source = "";

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];
    const next = normalized[index + 1];

    if (char === "*" && next === "*") {
      source += ".*";
      index += 1;
      continue;
    }

    if (char === "*") {
      source += "[^/]*";
      continue;
    }

    source += escapeRegex(char);
  }

  return new RegExp(`^${source}$`);
}

function pathMatchesPattern(path: string, pattern: string): boolean {
  const normalizedPath = normalizeRepoPath(path);
  const normalizedPattern = normalizeRepoPath(pattern);

  if (!normalizedPattern.includes("*")) {
    return normalizedPath === normalizedPattern;
  }

  return patternToRegex(normalizedPattern).test(normalizedPath);
}

export interface TaskPathContractOverlap {
  allowed: string;
  forbidden: string;
  forbiddenParent: boolean;
}

export function taskPathPatternIssue(pattern: string): string | undefined {
  const slashNormalizedPattern = pattern.replace(/\\/g, "/");
  if (slashNormalizedPattern.includes("\n") || slashNormalizedPattern.includes("\r")) {
    return "path pattern must be single-line";
  }
  if (
    isAbsolute(pattern)
    || /^[A-Za-z]:\//.test(slashNormalizedPattern)
    || slashNormalizedPattern.startsWith("/")
  ) {
    return "absolute paths are not allowed";
  }
  if (pattern.length === 0 || slashNormalizedPattern === "./") return "path pattern must not be empty";
  // Inspect the original spelling before normalizeRepoPath removes its supported one-prefix alias.
  if (/^(?:\.\/){2,}/.test(slashNormalizedPattern)) {
    return "repeated leading ./ prefixes are not allowed; use a canonical repository-relative pattern";
  }
  const pathAfterSupportedPrefix = slashNormalizedPattern.startsWith("./")
    ? slashNormalizedPattern.slice(2)
    : slashNormalizedPattern;
  if (pathAfterSupportedPrefix.split("/").includes(".")) {
    return "dot path segments are not allowed; use a canonical repository-relative pattern";
  }
  const normalized = normalizeRepoPath(pattern);
  if (normalized.length === 0) return "path pattern must not be empty";
  if (normalized.split("/").includes("..")) return "parent traversal is not allowed";
  if (/[?\[\]{}]/.test(normalized)) return "only * and ** glob operators are supported";
  if (normalized.includes("//")) return "empty path segments are not allowed";
  return undefined;
}

function taskPathPatternsOverlap(left: string, right: string): boolean {
  const leftNormalized = normalizeRepoPath(left);
  const rightNormalized = normalizeRepoPath(right);
  const leftGlob = leftNormalized.includes("*");
  const rightGlob = rightNormalized.includes("*");
  if (!leftGlob && !rightGlob) return leftNormalized === rightNormalized;
  if (!leftGlob) return pathMatchesPattern(leftNormalized, rightNormalized);
  if (!rightGlob) return pathMatchesPattern(rightNormalized, leftNormalized);

  type GlobToken = { kind: "literal"; value: string }
    | { kind: "star" | "globstar" };
  const tokenize = (pattern: string): GlobToken[] => {
    const tokens: GlobToken[] = [];
    for (let index = 0; index < pattern.length; index += 1) {
      if (pattern[index] === "*" && pattern[index + 1] === "*") {
        tokens.push({ kind: "globstar" });
        index += 1;
      } else if (pattern[index] === "*") {
        tokens.push({ kind: "star" });
      } else {
        tokens.push({ kind: "literal", value: pattern[index] });
      }
    }
    return tokens;
  };
  const leftTokens = tokenize(leftNormalized);
  const rightTokens = tokenize(rightNormalized);
  const queue: Array<[number, number]> = [[0, 0]];
  const visited = new Set<string>();
  const enqueue = (leftIndex: number, rightIndex: number): void => {
    const key = `${leftIndex}:${rightIndex}`;
    if (!visited.has(key)) {
      visited.add(key);
      queue.push([leftIndex, rightIndex]);
    }
  };
  const closure = (leftIndex: number, rightIndex: number): void => {
    const leftToken = leftTokens[leftIndex];
    const rightToken = rightTokens[rightIndex];
    if (leftToken && (leftToken.kind === "star" || leftToken.kind === "globstar")) {
      enqueue(leftIndex + 1, rightIndex);
    }
    if (rightToken && (rightToken.kind === "star" || rightToken.kind === "globstar")) {
      enqueue(leftIndex, rightIndex + 1);
    }
  };
  const choices = (tokens: GlobToken[], index: number): Array<{ next: number; kind: "literal" | "non-slash" | "any"; value?: string }> => {
    const token = tokens[index];
    if (!token) return [];
    if (token.kind === "literal") return [{ next: index + 1, kind: "literal", value: token.value }];
    return [{ next: index, kind: token.kind === "star" ? "non-slash" : "any" }];
  };
  const intersects = (
    leftChoice: ReturnType<typeof choices>[number],
    rightChoice: ReturnType<typeof choices>[number],
  ): boolean => {
    if (leftChoice.kind === "literal" && rightChoice.kind === "literal") {
      return leftChoice.value === rightChoice.value;
    }
    if (leftChoice.kind === "literal") return rightChoice.kind === "any" || leftChoice.value !== "/";
    if (rightChoice.kind === "literal") return leftChoice.kind === "any" || rightChoice.value !== "/";
    return true;
  };

  while (queue.length > 0) {
    const [leftIndex, rightIndex] = queue.shift()!;
    if (leftIndex === leftTokens.length && rightIndex === rightTokens.length) return true;
    closure(leftIndex, rightIndex);
    for (const leftChoice of choices(leftTokens, leftIndex)) {
      for (const rightChoice of choices(rightTokens, rightIndex)) {
        if (intersects(leftChoice, rightChoice)) {
          enqueue(leftChoice.next, rightChoice.next);
        }
      }
    }
  }
  return false;
}

function forbiddenPatternIsParent(allowed: string, forbidden: string): boolean {
  const normalizedAllowed = normalizeRepoPath(allowed);
  const normalizedForbidden = normalizeRepoPath(forbidden);
  const parentPrefix = normalizedForbidden.endsWith("/**")
    ? normalizedForbidden.slice(0, -3).replace(/\/$/, "")
    : undefined;
  return parentPrefix !== undefined
    && normalizedAllowed.startsWith(`${parentPrefix}/`)
    && normalizedAllowed !== parentPrefix;
}

export function findTaskPathContractOverlaps(
  allowedFiles: readonly string[],
  forbiddenFiles: readonly string[],
): TaskPathContractOverlap[] {
  const overlaps: TaskPathContractOverlap[] = [];
  for (const allowed of allowedFiles) {
    for (const forbidden of forbiddenFiles) {
      if (
        !taskPathPatternIssue(allowed)
        && !taskPathPatternIssue(forbidden)
        && taskPathPatternsOverlap(allowed, forbidden)
      ) {
        overlaps.push({
          allowed,
          forbidden,
          forbiddenParent: forbiddenPatternIsParent(allowed, forbidden),
        });
      }
    }
  }
  return overlaps;
}

export function renderTaskPathContractOverlap(overlap: TaskPathContractOverlap): string {
  if (overlap.forbiddenParent) {
    return `Allowed child pattern ${JSON.stringify(overlap.allowed)} overlaps broad forbidden parent ${JSON.stringify(overlap.forbidden)}; positive allowedFiles already bounds edits, so remove or narrow the broad forbidden parent.`;
  }
  return `Allowed pattern ${JSON.stringify(overlap.allowed)} overlaps forbidden pattern ${JSON.stringify(overlap.forbidden)}; remove or narrow one of the overlapping patterns.`;
}

export function verifyTaskFileScope(
  task: ProjectTask,
  changedFiles: readonly string[],
): TaskFileScopeResult {
  const normalizedChanged = [...new Set(changedFiles.map(normalizeRepoPath))]
    .filter((file) => file.length > 0)
    .sort();
  const outOfScopeFiles = normalizedChanged.filter((file) => (
    !task.allowedFiles.some((pattern) => pathMatchesPattern(file, pattern))
  ));
  const forbiddenTouchedFiles = normalizedChanged.filter((file) => (
    task.forbiddenFiles.some((pattern) => pathMatchesPattern(file, pattern))
  ));

  return {
    changedFiles: normalizedChanged,
    outOfScopeFiles,
    forbiddenTouchedFiles,
  };
}

// Git 2.43 can refresh the real index during diff despite GIT_OPTIONAL_LOCKS=0.
// With auto-refresh off, raw M records can be stat-only. Only suppress one
// after comparing the worktree object with Git's original blob.
async function diagnosticDiffPaths(root: string, fields: string[], args: readonly string[]): Promise<string[]> {
  const changed: string[] = [];
  const compare: string[] = [];
  const base = await realpath(root);
  for (let i = 0; i < fields.length; i += 2) {
    const header = /^:(\d{6}) (\d{6}) ([0-9a-f]{40}|[0-9a-f]{64}) ([0-9a-f]{40}|[0-9a-f]{64}) ([ADMTUXB])$/.exec(fields[i]);
    const path = fields[i + 1];
    if (!header || !path) throw new Error("Git returned an invalid worktree diff record.");
    const [, before, after, object, current, status] = header;
    if (status !== "M" || before !== after || !/^0+$/.test(current) || before === "160000") {
      changed.push(path);
      continue;
    }
    // Git names are NUL-delimited and can include whitespace and newlines.
    // Validate the actual parent without treating the name as a config path.
    const absolute = join(base, path);
    if (isAbsolute(path) || path.includes("\\") || path.split("/").some(part => !part || part === "." || part === "..")
        || await realpath(dirname(absolute)) !== dirname(absolute)) {
      throw new Error("Unexpected Git worktree path.");
    }
    const info = await lstat(absolute);
    if (before === "120000") {
      // With core.symlinks=false Git stores the link text as a plain file.
      if (info.isSymbolicLink()) {
        const target = await readlink(absolute, { encoding: "buffer" });
        if (gitBlobObjectId(target, object) !== object) changed.push(path);
      } else if (!info.isFile() || (await gitOutput(root, ["hash-object", "--no-filters", "--", path])).trim() !== object) {
        changed.push(path);
      }
    } else if (info.isFile() && (before === "100644" || before === "100755")) {
      compare.push(path);
    } else {
      changed.push(path);
    }
  }
  if (!compare.length) return changed;
  // Read names only, once. An attribute name by itself does not establish
  // that Git has an external command to run.
  const drivers = new Set<string>();
  const keys = await gitOutput(root, ["config", "--null", "--name-only", "--list"]);
  for (const key of keys.split("\0")) {
    const driver = /^filter\.([\s\S]*)\.(?:clean|process|required)$/.exec(key);
    if (driver) drivers.add(driver[1]);
  }
  for (const batch of gitPathspecBatches(compare)) {
    const filtered = new Set<string>();
    if (drivers.size) {
      // --all omits missing attributes. Asking for "filter" explicitly
      // conflates a missing attribute with a literal filter=unspecified.
      const attrs = (await gitOutput(root, ["check-attr", "-z", "--all", "--", ...batch])).split("\0");
      if (attrs.pop() !== "" || attrs.length % 3) throw new Error("Incomplete Git filter inventory.");
      const paths = new Set(batch);
      for (let i = 0; i < attrs.length; i += 3) {
        if (!paths.has(attrs[i]) || !attrs[i + 1]) throw new Error("Invalid Git filter inventory.");
        if (attrs[i + 1] === "filter" && drivers.has(attrs[i + 2])) filtered.add(attrs[i]);
      }
    }
    changed.push(...filtered);
    const regular = batch.filter(path => !filtered.has(path));
    if (!regular.length) continue;
    // Unlike hash-object, diff consults the existing index when deciding
    // whether text=auto should preserve an already committed CRLF blob.
    const diff = (format: string, paths: string[]) => [
      "-c", "diff.autoRefreshIndex=false",
      ...args.flatMap(arg => arg === "--name-only" ? [format, "--no-color", "--no-textconv"] : [arg]),
      "--", ...paths.map(path => ":(literal)" + path),
    ];
    const expected = new Set(regular);
    for (const record of await gitPaths(root, diff("--numstat", regular))) {
      const entry = /^(?:(\d+)\t\d+|-\t-)\t([\s\S]+)$/.exec(record);
      if (!entry || !expected.delete(entry[2])) throw new Error("Unexpected Git worktree comparison.");
      // Git emits a binary numstat row even for identical bytes after a
      // timestamp change. A binary patch summary is empty for that case.
      if (entry[1] !== undefined || await gitOutput(root, diff("--patch", [entry[2]]))) changed.push(entry[2]);
    }
  }
  return changed;
}

async function gitPaths(rootDirectory: string, args: readonly string[], diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<string[]> {
  const load = async () => {
    const worktree = diagnosticSnapshot && args.includes("diff") && args.includes("--name-only") && !args.includes("--cached");
    const comparison = worktree
      ? ["-c", "diff.autoRefreshIndex=false", ...args.flatMap(arg => arg === "--name-only" ? ["--raw", "--no-abbrev"] : [arg])]
      : args;
    const result = await observedExecFile("git", lifecycleGitArgs(comparison), {
      cwd: rootDirectory, env: lifecycleGitEnvironment(),
      encoding: "buffer",
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    const output = result.stdout as unknown as Buffer;
    const paths: string[] = [];
    let start = 0;
    for (let index = 0; index < output.length; index += 1) {
      if (output[index] !== 0) continue;
      if (index === start) throw new Error("Git returned an empty path in NUL-delimited output.");
      const bytes = output.subarray(start, index);
      const path = bytes.toString("utf8");
      if (!Buffer.from(path, "utf8").equals(bytes)) {
        throw new Error("Git returned a path that is not valid UTF-8; attribution fails closed.");
      }
      paths.push(path);
      start = index + 1;
    }
    if (start !== output.length) {
      throw new Error("Git path output is not NUL-terminated; attribution fails closed.");
    }
    return worktree ? diagnosticDiffPaths(rootDirectory, paths, args) : paths;
  };
  return diagnosticSnapshot ? diagnosticSnapshot.memo(rootDirectory, `git-paths:${JSON.stringify(args)}`, load) : load();
}

/** Legacy baselines record worktree content but cannot establish when a staged entry changed. */
async function stagedPathsForAttribution(rootDirectory: string): Promise<Set<string>> {
  const stagedArgs = ["-c", "core.filemode=true", "-c", "core.fsmonitor=false", "diff", "--cached", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z"];
  const staged = await gitPaths(rootDirectory, stagedArgs);
  const stagedPaths = staged.map(normalizeGitPath);
  if (stagedPaths.length === 0) {
    if ((await gitPaths(rootDirectory, stagedArgs)).length !== 0) {
      throw new Error("Git index changed while staged paths were being evaluated; attribution fails closed.");
    }
    return new Set<string>();
  }
  const indexEntries = await gitIndexEntries(rootDirectory, stagedPaths);
  const indexFlags = await gitIndexFlags(rootDirectory, stagedPaths);
  const stagedAfter = (await gitPaths(rootDirectory, stagedArgs)).map(normalizeGitPath);
  if (
    JSON.stringify(stagedAfter) !== JSON.stringify(stagedPaths)
    || JSON.stringify(await gitIndexEntries(rootDirectory, stagedPaths)) !== JSON.stringify(indexEntries)
    || JSON.stringify(await gitIndexFlags(rootDirectory, stagedPaths)) !== JSON.stringify(indexFlags)
  ) throw new Error("Git index changed while staged paths were being evaluated; attribution fails closed.");
  return new Set(stagedPaths);
}

function gitPathspecBatches(paths: readonly string[]): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [];
  let chars = 0;
  for (const path of paths) {
    // Leave ample room for executable, Git options and Windows argument
    // quoting, which can double backslashes and quotes.
    const cost = path.length * 2 + 64;
    if (cost > 16000) throw new Error("Git pathspec exceeds the bounded command-line limit; attribution fails closed.");
    if (batch.length >= 128 || chars + cost > 16000) {
      batches.push(batch);
      batch = [];
      chars = 0;
    }
    batch.push(path);
    chars += cost;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

async function gitIndexFlags(rootDirectory: string, paths: readonly string[]): Promise<string[]> {
  const flags: string[] = [];
  let bytes = 0;
  for (const pathsBatch of gitPathspecBatches(paths)) {
    const entries = await gitPaths(rootDirectory, ["ls-files", "-v", "-z", "--", ...pathsBatch.map((path) => `:(literal)${path}`)]);
    bytes += entries.reduce((total, entry) => total + Buffer.byteLength(entry, "utf8") + 1, 0);
    if (bytes > 8 * 1024 * 1024) throw new Error("Git index flags exceed the bounded output limit; attribution fails closed.");
    flags.push(...entries);
  }
  const byPath = new Map<string, string>();
  for (const entry of flags) {
    if (entry.length < 3 || entry[1] !== " ") throw new Error("Git returned a malformed index flag entry; attribution fails closed.");
    const path = entry.slice(2);
    const previous = byPath.get(path);
    if (previous !== undefined && previous !== entry) throw new Error("Git index flags changed while batched paths were read; attribution fails closed.");
    byPath.set(path, entry);
  }
  return [...byPath.values()].sort((left, right) => left.slice(2) < right.slice(2) ? -1 : left.slice(2) > right.slice(2) ? 1 : 0);
}

interface GitIndexEntry {
  mode: string;
  objectSha: string;
  stage: number;
  path: string;
}

function gitBlobObjectId(content: Buffer, indexObject: string): string {
  const algorithm = indexObject.length === 40 ? "sha1" : indexObject.length === 64 ? "sha256" : undefined;
  if (!algorithm) throw new Error("Git index entry has an unsupported object ID; attribution fails closed.");
  return createHash(algorithm).update(`blob ${content.length}\0`).update(content).digest("hex");
}

async function gitIndexEntries(
  rootDirectory: string,
  paths: readonly string[],
): Promise<GitIndexEntry[]> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for (const batch of gitPathspecBatches(paths)) {
    const result = await observedExecFile("git", lifecycleGitArgs([
      "ls-files", "--stage", "-z", "--",
      ...batch.map((path) => `:(literal)${path}`),
    ]), {
      cwd: rootDirectory,
      env: lifecycleGitEnvironment(),
      encoding: "buffer",
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    const chunk = result.stdout as unknown as Buffer;
    bytes += chunk.length;
    if (bytes > 8 * 1024 * 1024) throw new Error("Git index entries exceed the bounded output limit; attribution fails closed.");
    chunks.push(chunk);
  }
  const output = Buffer.concat(chunks);
  const entries: GitIndexEntry[] = [];
  let start = 0;
  for (let index = 0; index < output.length; index += 1) {
    if (output[index] !== 0) continue;
    if (index === start) throw new Error("Git returned an empty index entry.");
    const record = output.subarray(start, index);
    start = index + 1;
    const separator = record.indexOf(0x09);
    if (separator < 0) throw new Error("Git returned a malformed index entry.");
    const metadata = record.subarray(0, separator).toString("ascii");
    const match = /^(\d{6}) ([0-9a-f]+) ([0-3])$/.exec(metadata);
    if (!match) throw new Error("Git returned a malformed index mode or stage.");
    const pathBytes = record.subarray(separator + 1);
    const path = pathBytes.toString("utf8");
    if (!Buffer.from(path, "utf8").equals(pathBytes)) {
      throw new Error("Git returned an index path that is not valid UTF-8; attribution fails closed.");
    }
    entries.push({ mode: match[1]!, objectSha: match[2]!, stage: Number(match[3]), path });
  }
  if (start !== output.length) throw new Error("Git index output is not NUL-terminated.");
  const byPathAndStage = new Map<string, GitIndexEntry>();
  for (const entry of entries) {
    const key = `${entry.path}\0${entry.stage}`;
    const previous = byPathAndStage.get(key);
    if (previous && (previous.mode !== entry.mode || previous.objectSha !== entry.objectSha)) {
      throw new Error("Git index entries changed while batched paths were read; attribution fails closed.");
    }
    byPathAndStage.set(key, entry);
  }
  return [...byPathAndStage.values()].sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : left.stage - right.stage);
}

/** Read only enough Git path output to establish that the attribution limit is exceeded. */
async function gitPathsBounded(
  rootDirectory: string,
  args: readonly string[],
  maxPaths: number,
  options: { recordPrefix?: Buffer; useCallerIndex?: boolean } = {},
): Promise<string[]> {
  return withPerfSpan("git", "git", () => new Promise((resolve, reject) => {
    const child = spawn("git", lifecycleGitArgs(args), {
      cwd: rootDirectory, env: lifecycleGitEnvironment(false, options.useCallerIndex),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const paths: string[] = [];
    let pending = Buffer.alloc(0);
    let stderr = "";
    let pathLimitExceeded = false;
    let outputLimitExceeded = false;
    let scannedBytes = 0;
    let settled = false;

    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(paths);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      if (settled || pathLimitExceeded || outputLimitExceeded) return;
      scannedBytes += chunk.length;
      pending = Buffer.concat([pending, chunk]);
      if (pending.length > 8 * 1024 * 1024 || scannedBytes > 128 * 1024 * 1024) {
        outputLimitExceeded = true;
        child.kill("SIGTERM");
        return;
      }
      let separator = pending.indexOf(0);
      while (separator >= 0) {
        if (separator === 0) {
          finish(new Error("Git returned an empty path in NUL-delimited output."));
          child.kill("SIGTERM");
          return;
        }
        const bytes = pending.subarray(0, separator);
        pending = pending.subarray(separator + 1);
        separator = pending.indexOf(0);
        if (options.recordPrefix && !bytes.subarray(0, options.recordPrefix.length).equals(options.recordPrefix)) continue;
        const path = bytes.toString("utf8");
        if (!Buffer.from(path, "utf8").equals(bytes)) {
          finish(new Error("Git returned a path that is not valid UTF-8; attribution fails closed."));
          child.kill("SIGTERM");
          return;
        }
        paths.push(path);
        if (paths.length > maxPaths) {
          pathLimitExceeded = true;
          child.kill("SIGTERM");
          return;
        }
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < 4096) stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => finish(error));
    child.on("close", (code, signal) => {
      if (settled) return;
      if (pathLimitExceeded) {
        finish(new Error(`Git path output exceeds the ${maxPaths}-file attribution limit.`));
      } else if (outputLimitExceeded) {
        finish(new Error("Git path output exceeds the bounded attribution safety limit."));
      } else if (code !== 0) {
        finish(new Error(`Git path command failed${signal ? ` with ${signal}` : ` with exit code ${code}`}${stderr ? `: ${stderr.trim()}` : ""}.`));
      } else if (pending.length > 0) {
        finish(new Error("Git path output is not NUL-terminated; attribution fails closed."));
      } else {
        finish();
      }
    });
  }), { spanKind: "subprocess" });
}

function normalizeGitPath(path: string): string {
  if (path.includes("\\")) {
    throw new Error("Git path contains a backslash and cannot be attributed safely.");
  }
  return path.replace(/^\.\//, "");
}

async function gitlinkOutput(directory: string, args: readonly string[]): Promise<string> {
  return (await observedExecFile("git", lifecycleGitArgs(args), {
    cwd: directory, env: lifecycleGitEnvironment(false, false), maxBuffer: 8 * 1024 * 1024, windowsHide: true,
  })).stdout;
}

async function checkedOutGitlinkStatus(directory: string): Promise<string> {
  const top = (await gitlinkOutput(directory, ["rev-parse", "--show-toplevel"])).replace(/\r?\n$/, "");
  await assertLifecycleCheckoutRoot(directory, top);
  const statConfig = await gitlinkOutput(directory, ["config", "--get-regexp", "^core\\.(checkstat|trustctime)$"]);
  if (/^core\.(?:checkstat\s+minimal|trustctime\s+(?:false|no|off|0))\s*$/im.test(statConfig)) {
    throw new Error("Git submodule configuration weakens index stat checks; attribution fails closed.");
  }
  const flags = await gitlinkOutput(directory, ["ls-files", "-v", "-z"]);
  if (/(?:^|\0)[a-zS] /.test(flags)) {
    throw new Error("Git submodule index contains assume-unchanged or skip-worktree entries; attribution fails closed.");
  }
  return gitlinkOutput(directory, [
    "-c", "core.filemode=true", "status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none",
  ]);
}

async function gitlinkState(directory: string, snapshot?: TaskDiagnosticSnapshot): Promise<{ sha: string; status: string }> {
  const read = async () => JSON.stringify({
    sha: (await gitlinkOutput(directory, ["rev-parse", "--verify", "HEAD"])).trim(),
    status: await checkedOutGitlinkStatus(directory),
  });
  return JSON.parse(snapshot ? await snapshot.witnessGitlink(directory, read) : await read()) as { sha: string; status: string };
}

/** Status can honor a nested checkout's ignore settings during recursion. Inspect each index independently. */
async function changedNestedGitlinkPaths(rootDirectory: string, snapshot?: TaskDiagnosticSnapshot): Promise<string[]> {
  let visitedGitlinks = 0;
  const scan = async (repository: string, depth: number): Promise<string[]> => {
    const changed = new Set<string>();
    const load = () => gitPathsBounded(repository, ["ls-files", "--stage", "-z"], 128, {
      recordPrefix: Buffer.from("160000 "), useCallerIndex: depth === 0,
    });
    const records = snapshot && repository === snapshot.rootDirectory
      ? await snapshot.memo(snapshot.rootDirectory, "gitlinks:root-index", load)
      : await load();
    for (const entry of records) {
      const separator = entry.indexOf("\t");
      if (separator < 0 || !/^160000 [0-9a-f]{40,64} [0-3]$/.test(entry.slice(0, separator))) {
        throw new Error("Invalid Git submodule index entry; attribution fails closed.");
      }
      const path = normalizeGitPath(entry.slice(separator + 1));
      if (++visitedGitlinks > 128 || depth > 8) {
        throw new Error("Git submodule inventory exceeds the supported traversal bounds; attribution fails closed.");
      }
      if (entry[separator - 1] !== "0") {
        changed.add(path);
        continue;
      }
      const directory = await resolveContainedRepositoryPath(repository, path, "directory");
      const marker = await lstat(join(directory, ".git")).catch((error: unknown) => {
        if (errorCode(error) === "ENOENT") return undefined;
        throw error;
      });
      if (!marker) {
        const emptyCheckout = await opendir(directory).catch((error: unknown) => {
          if (errorCode(error) === "ENOENT") return undefined;
          throw error;
        });
        if (!emptyCheckout) continue;
        try {
          if (await emptyCheckout.read()) {
            throw new Error(`Git submodule checkout ${path} has contents but no Git marker; attribution fails closed.`);
          }
        } finally {
          await emptyCheckout.close();
        }
        continue;
      }
      if (marker.isSymbolicLink() || (!marker.isDirectory() && !marker.isFile())) {
        throw new Error(`Invalid Git submodule marker for ${path}; attribution fails closed.`);
      }
      const { sha, status } = await gitlinkState(directory, snapshot);
      const expectedSha = entry.slice("160000 ".length, separator - 2);
      if (sha !== expectedSha || status || (await scan(directory, depth + 1)).length > 0) changed.add(path);
    }
    return [...changed];
  };
  return scan(rootDirectory, 0);
}

async function gitOutput(
  rootDirectory: string,
  args: readonly string[],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<string> {
  const load = async () => {
    try {
      const result = await observedExecFile("git", lifecycleGitArgs(args), { cwd: rootDirectory, env: lifecycleGitEnvironment(), maxBuffer: 8 * 1024 * 1024 });
      return result.stdout;
    } catch (error: unknown) {
      throw new TaskGitComparisonError(args, error);
    }
  };
  return diagnosticSnapshot ? diagnosticSnapshot.memo(rootDirectory, `git-output:${JSON.stringify(args)}`, load) : load();
}

async function requireTaskGitHistory(rootDirectory: string, snapshot?: TaskDiagnosticSnapshot): Promise<void> {
  if (snapshot) await snapshot.memo(rootDirectory, "complete-git-history", () => requireCompleteGitHistory(rootDirectory, true));
  else await requireCompleteGitHistory(rootDirectory);
}

export async function listGitChangedFiles(rootDirectory: string, diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<string[]> {
  if (diagnosticSnapshot) diagnosticSnapshot.assertLocation(rootDirectory);
  else await requireLifecycleCheckoutRoot(rootDirectory);
  const files = await Promise.all([
    gitPaths(rootDirectory, ["-c", "core.filemode=true", "diff", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z"], diagnosticSnapshot),
    gitPaths(rootDirectory, ["-c", "core.filemode=true", "diff", "--name-only", "--cached", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z"], diagnosticSnapshot),
    gitPaths(rootDirectory, ["ls-files", "--others", "--exclude-standard", "-z"], diagnosticSnapshot),
    changedNestedGitlinkPaths(rootDirectory, diagnosticSnapshot),
  ]);

  return [...new Set(files.flat().map(normalizeGitPath))].sort();
}

function hashCandidatePart(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

function taskContractAmendmentApprovalDigest(input: {
  taskId: string;
  taskFile: string;
  baselineId: string;
  fromContractHash: string;
  toContractHash: string;
  diffSha256: string;
  actor: string;
  reason: string;
}): string {
  return hashCandidatePart({ protocol: "apk-task-contract-amendment-v1", ...input });
}

async function fingerprintChangedFiles(
  rootDirectory: string,
  changedFiles: readonly string[],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<Array<{ path: string; sha256: string }>> {
  const fingerprints: Array<{ path: string; sha256: string }> = [];
  for (const path of changedFiles) {
    try {
      const absolutePath = join(rootDirectory, path);
      const metadata = await lstat(absolutePath);
      let material: unknown;
      if (metadata.isSymbolicLink()) {
        const target = await readlink(absolutePath, { encoding: "buffer" });
        material = { type: "symlink", targetBase64: target.toString("base64") };
      } else if (metadata.isFile()) {
        material = {
          type: "file",
          executable: (metadata.mode & 0o111) !== 0,
          contentSha256: createHash("sha256").update(await (diagnosticSnapshot?.readBytes(rootDirectory, absolutePath) ?? readFile(absolutePath))).digest("hex"),
        };
      } else if (metadata.isDirectory()) {
        const gitMarker = await lstat(join(absolutePath, ".git")).catch((error: unknown) => {
          if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
          throw error;
        });
        if (gitMarker) {
          const { sha: commitSha, status } = await gitlinkState(absolutePath, diagnosticSnapshot);
          if (!commitSha) throw new Error(`Git submodule has no checked-out commit: ${path}`);
          if (status || (await changedNestedGitlinkPaths(absolutePath, diagnosticSnapshot)).length > 0) {
            throw new Error(`Git submodule worktree has uncommitted changes: ${path}`);
          }
          material = { type: "nested-repository", commitSha };
        } else {
          material = { type: "directory" };
        }
      } else {
        material = { type: "other", mode: metadata.mode & 0o170000 };
      }
      fingerprints.push({
        path,
        sha256: hashCandidatePart(material),
      });
    } catch (error: unknown) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        fingerprints.push({ path, sha256: "missing" });
        continue;
      }
      throw error;
    }
  }
  return fingerprints;
}

const DEFAULT_BOOKKEEPING_PATHS = [
  ".tasks/.apk.lock",
  ".agentic/task-baselines.jsonl",
  TASK_BASELINE_JOURNAL_LOCK,
  ".agentic/task-reconciliations.jsonl",
  ".agentic/task-recoveries.jsonl",
  ".agentic/evidence.jsonl",
  ".agentic/evidence.append.lock",
  VERIFICATION_RUNS_PATH,
  VERIFICATION_RUNS_LOCK_PATH,
  ".agentic/runs.jsonl",
  ".agentic/runs/",
  ".agentic/agents.jsonl",
  ".agentic/agents/",
  ".agentic/sessions/",
  ".agentic/reviews/",
];

function matchesBookkeepingEntry(path: string, entry: string): boolean {
  if (path === entry) return true;
  if (entry.endsWith("/")) return path.startsWith(entry);
  if (!entry.endsWith(".lock")) return false;
  if (path === `${entry}.recovery`) return true;
  if (path.startsWith(`${entry}.owner-`) && path.endsWith(".tmp")) return true;
  if (path.startsWith(`${entry}.recovery.owner-`) && path.endsWith(".tmp")) return true;
  return false;
}

function isBookkeepingPath(path: string, baseline: TaskClaimBaseline): boolean {
  return [baseline.taskFile, ...baseline.bookkeepingPaths, ...DEFAULT_BOOKKEEPING_PATHS]
    .map(normalizeRepoPath)
    .some((entry) => matchesBookkeepingEntry(path, entry));
}

function isDefaultBookkeepingPath(path: string, taskFile: string): boolean {
  return [taskFile, ...DEFAULT_BOOKKEEPING_PATHS]
    .map(normalizeRepoPath)
    .some((entry) => matchesBookkeepingEntry(path, entry));
}

function normalizeBaseline(value: unknown, lineNumber: number): TaskClaimBaseline {
  const issues: string[] = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TaskBaselineFormatError([`Baseline line ${lineNumber} must be a JSON object.`]);
  }
  const raw = value as Record<string, unknown>;
  const text = (field: string, max = 200): string => {
    const fieldValue = raw[field];
    if (typeof fieldValue !== "string" || fieldValue.trim().length === 0) {
      issues.push(`Baseline line ${lineNumber}.${field} must be a non-empty string.`);
      return "";
    }
    if (fieldValue.length > max) {
      issues.push(`Baseline line ${lineNumber}.${field} must be at most ${max} characters.`);
    }
    return fieldValue;
  };
  const repository = raw.repository === "git" || raw.repository === "none"
    ? raw.repository
    : (issues.push(`Baseline line ${lineNumber}.repository must be git or none.`), "none");
  const dirtyFiles: Record<string, string> = {};
  if (!raw.dirtyFiles || typeof raw.dirtyFiles !== "object" || Array.isArray(raw.dirtyFiles)) {
    issues.push(`Baseline line ${lineNumber}.dirtyFiles must be an object.`);
  } else {
    for (const [path, fingerprint] of Object.entries(raw.dirtyFiles as Record<string, unknown>)) {
      if (raw.phase === "epoch" && path !== normalizeRepoPath(path)) {
        issues.push(`Baseline line ${lineNumber}.dirtyFiles paths must be canonical for epoch identity validation.`);
      }
      if (typeof fingerprint !== "string" || fingerprint.length === 0) {
        issues.push(`Baseline line ${lineNumber}.dirtyFiles.${path} must be a non-empty string.`);
      } else {
        dirtyFiles[normalizeRepoPath(path)] = fingerprint;
      }
    }
  }
  const bookkeepingPaths = Array.isArray(raw.bookkeepingPaths)
    ? raw.bookkeepingPaths.filter((path): path is string => typeof path === "string").map(normalizeRepoPath)
    : [];
  const diagnostics = Array.isArray(raw.diagnostics)
    ? raw.diagnostics.filter((item): item is string => typeof item === "string")
    : [];
  let phase: TaskBaselinePhase = "claim";
  if (raw.phase !== undefined) {
    if (raw.phase === "claim" || raw.phase === "release" || raw.phase === "block" || raw.phase === "epoch") {
      phase = raw.phase;
    } else {
      issues.push(`Baseline line ${lineNumber}.phase must be claim, release, block, or epoch.`);
    }
  }
  const optionalBaselineText = (field: string, max = 240): string | undefined => {
    if (raw[field] === undefined) return undefined;
    if (typeof raw[field] !== "string" || raw[field].trim().length === 0) {
      issues.push(`Baseline line ${lineNumber}.${field} must be a non-empty string when provided.`);
      return undefined;
    }
    if (raw[field].length > max) {
      issues.push(`Baseline line ${lineNumber}.${field} must be at most ${max} characters.`);
    }
    if (raw[field].includes("\n") || raw[field].includes("\r")) {
      issues.push(`Baseline line ${lineNumber}.${field} must be single-line.`);
    }
    return raw[field];
  };
  let carriedForwardFiles: Array<{ path: string; sha256: string }> | undefined;
  if (raw.carriedForwardFiles !== undefined) {
    if (!Array.isArray(raw.carriedForwardFiles)) {
      issues.push(`Baseline line ${lineNumber}.carriedForwardFiles must be an array when provided.`);
    } else {
      if (raw.carriedForwardFiles.length > MAX_TASK_ATTRIBUTION_FILES) {
        issues.push(`Baseline line ${lineNumber}.carriedForwardFiles must contain at most ${MAX_TASK_ATTRIBUTION_FILES} files.`);
      }
      carriedForwardFiles = [];
      for (const [index, item] of raw.carriedForwardFiles.entries()) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          issues.push(`Baseline line ${lineNumber}.carriedForwardFiles[${index}] must be an object.`);
          continue;
        }
        const entry = item as Record<string, unknown>;
        if (typeof entry.path !== "string" || entry.path.trim().length === 0) {
          issues.push(`Baseline line ${lineNumber}.carriedForwardFiles[${index}].path must be a non-empty string.`);
          continue;
        }
        if (typeof entry.sha256 !== "string" || entry.sha256.trim().length === 0) {
          issues.push(`Baseline line ${lineNumber}.carriedForwardFiles[${index}].sha256 must be a non-empty string.`);
          continue;
        }
        if (entry.path !== normalizeRepoPath(entry.path)) {
          issues.push(`Baseline line ${lineNumber}.carriedForwardFiles[${index}].path must be canonical.`);
        }
        const previousPath = carriedForwardFiles.at(-1)?.path;
        if (previousPath !== undefined && previousPath >= entry.path) {
          issues.push(`Baseline line ${lineNumber}.carriedForwardFiles must have unique paths in default JavaScript sort order.`);
        }
        carriedForwardFiles.push({ path: entry.path, sha256: entry.sha256 });
      }
    }
  }
  const epochId = optionalBaselineText("epochId");
  const predecessorBaselineId = optionalBaselineText("predecessorBaselineId");
  const predecessorEpochId = optionalBaselineText("predecessorEpochId");
  const epochReason = optionalBaselineText("epochReason", 2048);
  const carriedForwardCandidateId = optionalBaselineText("carriedForwardCandidateId");
  const taskContractHash = optionalBaselineText("taskContractHash");
  const taskContractSnapshot = typeof raw.taskContractSnapshot === "string"
    ? raw.taskContractSnapshot
    : undefined;
  if (raw.taskContractSnapshot !== undefined && taskContractSnapshot === undefined) {
    issues.push(`Baseline line ${lineNumber}.taskContractSnapshot must be a string when provided.`);
  }
  if (taskContractSnapshot !== undefined && taskContractSnapshot.length > MAX_TASK_CONTRACT_UNITS) {
    issues.push(`Baseline line ${lineNumber}.taskContractSnapshot must be at most 100000 characters.`);
  }
  if (taskContractSnapshot !== undefined && taskContractHash && hashCandidatePart(taskContractSnapshot) !== taskContractHash) {
    issues.push(`Baseline line ${lineNumber}.taskContractSnapshot does not match taskContractHash.`);
  }
  let contractAmendment: TaskContractAmendmentRecord | undefined;
  if (raw.contractAmendment !== undefined) {
    const value = raw.contractAmendment;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      issues.push(`Baseline line ${lineNumber}.contractAmendment must be an object when provided.`);
    } else {
      const amendment = value as Record<string, unknown>;
      const amendmentText = (field: string, max = 240): string => {
        const fieldValue = amendment[field];
        if (typeof fieldValue !== "string" || fieldValue.trim().length === 0 || fieldValue.length > max) {
          issues.push(`Baseline line ${lineNumber}.contractAmendment.${field} must be a non-empty string of at most ${max} characters.`);
          return "";
        }
        return fieldValue;
      };
      const schemaVersion = amendment.schemaVersion;
      if (schemaVersion !== 1) issues.push(`Baseline line ${lineNumber}.contractAmendment.schemaVersion must be 1.`);
      const fromSnapshot = amendment.fromSnapshot;
      const toSnapshot = amendment.toSnapshot;
      if (typeof fromSnapshot !== "string" || fromSnapshot.length > MAX_TASK_CONTRACT_UNITS) {
        issues.push(`Baseline line ${lineNumber}.contractAmendment.fromSnapshot must be a string of at most 100000 characters.`);
      }
      if (typeof toSnapshot !== "string" || toSnapshot.length > MAX_TASK_CONTRACT_UNITS) {
        issues.push(`Baseline line ${lineNumber}.contractAmendment.toSnapshot must be a string of at most 100000 characters.`);
      }
      if (typeof fromSnapshot === "string" && typeof toSnapshot === "string") {
        const fromContractHash = amendmentText("fromContractHash");
        const toContractHash = amendmentText("toContractHash");
        const diffSha256 = amendmentText("diffSha256");
        const approvalDigest = amendmentText("approvalDigest");
        const actor = amendmentText("actor", 120);
        const recorder = amendmentText("recorder", 200);
        const reason = amendmentText("reason", 2048);
        const time = amendmentText("time", 40);
        const amendmentId = amendmentText("amendmentId");
        if (hashCandidatePart(fromSnapshot) !== fromContractHash) {
          issues.push(`Baseline line ${lineNumber}.contractAmendment.fromSnapshot hash mismatch.`);
        }
        if (hashCandidatePart(toSnapshot) !== toContractHash || toContractHash !== taskContractHash) {
          issues.push(`Baseline line ${lineNumber}.contractAmendment.toSnapshot hash mismatch.`);
        }
        const expectedDiffHash = hashCandidatePart({ fromSnapshot, toSnapshot });
        if (expectedDiffHash !== diffSha256) {
          issues.push(`Baseline line ${lineNumber}.contractAmendment.diffSha256 mismatch.`);
        }
        const expectedApproval = taskContractAmendmentApprovalDigest({
          taskId: typeof raw.taskId === "string" ? raw.taskId : "",
          taskFile: typeof raw.taskFile === "string" ? normalizeRepoPath(raw.taskFile) : "",
          baselineId: typeof raw.predecessorBaselineId === "string" ? raw.predecessorBaselineId : "",
          fromContractHash,
          toContractHash,
          diffSha256,
          actor,
          reason,
        });
        if (expectedApproval !== approvalDigest) {
          issues.push(`Baseline line ${lineNumber}.contractAmendment.approvalDigest mismatch.`);
        }
        if (actor === recorder) issues.push(`Baseline line ${lineNumber}.contractAmendment.actor must differ from recorder.`);
        if (recorder !== raw.owner) issues.push(`Baseline line ${lineNumber}.contractAmendment.recorder must match baseline owner.`);
        if (reason !== epochReason) issues.push(`Baseline line ${lineNumber}.contractAmendment.reason must match epochReason.`);
        if (time !== raw.time) issues.push(`Baseline line ${lineNumber}.contractAmendment.time must match baseline time.`);
        const expectedId = hashCandidatePart({ approvalDigest, actor, recorder, reason, time });
        if (amendmentId !== expectedId) issues.push(`Baseline line ${lineNumber}.contractAmendment.amendmentId mismatch.`);
        contractAmendment = {
          schemaVersion: 1,
          amendmentId,
          fromContractHash,
          toContractHash,
          fromSnapshot,
          toSnapshot,
          diffSha256,
          approvalDigest,
          actor,
          recorder,
          reason,
          time,
        };
      }
    }
  }
  const epochPublicationDigest = typeof raw.epochPublicationDigest === "string" ? raw.epochPublicationDigest : undefined;
  if (raw.epochPublicationDigest !== undefined && (phase !== "epoch" || !/^[0-9a-f]{64}$/.test(epochPublicationDigest ?? ""))) {
    issues.push(`Baseline line ${lineNumber}.epochPublicationDigest must be a SHA-256 digest on an epoch.`);
  }
  const mergedPredecessorDigest = typeof raw.mergedPredecessorDigest === "string" ? raw.mergedPredecessorDigest : undefined;
  if (raw.mergedPredecessorDigest !== undefined && (phase !== "epoch" || !/^[0-9a-f]{64}$/.test(mergedPredecessorDigest ?? ""))) {
    issues.push(`Baseline line ${lineNumber}.mergedPredecessorDigest must be a SHA-256 digest on an epoch.`);
  }
  const baseline: TaskClaimBaseline = {
    ...(epochPublicationDigest ? { epochPublicationDigest } : {}),
    ...(mergedPredecessorDigest ? { mergedPredecessorDigest } : {}),
    baselineId: text("baselineId", 240),
    taskId: text("taskId"),
    owner: text("owner"),
    time: text("time", 40),
    repository,
    ...(typeof raw.headSha === "string" && raw.headSha.length > 0 ? { headSha: raw.headSha } : {}),
    taskFile: normalizeRepoPath(text("taskFile")),
    dirtyFiles,
    bookkeepingPaths,
    diagnostics,
    phase,
    ...(epochId ? { epochId } : {}),
    ...(predecessorBaselineId ? { predecessorBaselineId } : {}),
    ...(predecessorEpochId ? { predecessorEpochId } : {}),
    ...(epochReason ? { epochReason } : {}),
    ...(carriedForwardFiles ? { carriedForwardFiles } : {}),
    ...(carriedForwardCandidateId ? { carriedForwardCandidateId } : {}),
    ...(taskContractHash ? { taskContractHash } : {}),
    ...(taskContractSnapshot !== undefined ? { taskContractSnapshot } : {}),
    ...(contractAmendment ? { contractAmendment } : {}),
  };
  if (baseline.repository === "git" && !baseline.headSha) {
    issues.push(`Baseline line ${lineNumber}.headSha is required for git baselines.`);
  }
  if (phase === "epoch") {
    const epochTime = Date.parse(baseline.time);
    if (!Number.isFinite(epochTime) || new Date(epochTime).toISOString() !== baseline.time) {
      issues.push(`Baseline line ${lineNumber}.time must be a canonical ISO timestamp for epoch records.`);
    }
    if (!epochId) issues.push(`Baseline line ${lineNumber}.epochId is required for epoch records.`);
    if (!predecessorBaselineId) issues.push(`Baseline line ${lineNumber}.predecessorBaselineId is required for epoch records.`);
    if (!epochReason) issues.push(`Baseline line ${lineNumber}.epochReason is required for epoch records.`);
    if (!carriedForwardFiles) issues.push(`Baseline line ${lineNumber}.carriedForwardFiles is required for epoch records.`);
    if (!carriedForwardCandidateId) issues.push(`Baseline line ${lineNumber}.carriedForwardCandidateId is required for epoch records.`);
    if (!taskContractHash) issues.push(`Baseline line ${lineNumber}.taskContractHash is required for epoch records.`);
  }
  if (contractAmendment) {
    if (phase !== "epoch") issues.push(`Baseline line ${lineNumber}.contractAmendment is allowed only on an epoch record.`);
    if (!taskContractSnapshot || taskContractSnapshot !== contractAmendment.toSnapshot) {
      issues.push(`Baseline line ${lineNumber}.taskContractSnapshot must equal the amended target snapshot.`);
    }
    if (contractAmendment.fromContractHash === contractAmendment.toContractHash) {
      issues.push(`Baseline line ${lineNumber}.contractAmendment must change the material contract.`);
    }
  }
  if (issues.length > 0) {
    throw new TaskBaselineFormatError(issues);
  }
  return baseline;
}

function taskHashForEpochPublication(task: ProjectTask): string {
  return taskContractHash(task);
}

export async function captureTaskBaseline(
  rootDirectory: string,
  taskId: string,
  owner: string,
  taskFile: string,
  phase: TaskBaselinePhase = "claim",
  epoch?: Partial<Pick<TaskClaimBaseline, "time" | "epochId" | "predecessorBaselineId" | "predecessorEpochId" | "epochReason" | "carriedForwardFiles" | "carriedForwardCandidateId" | "taskContractHash" | "taskContractSnapshot" | "contractAmendment" | "epochPublicationDigest" | "mergedPredecessorDigest">>,
  validation?: {
    headSha: string;
    changedFiles: readonly string[];
    dirtyFiles: Readonly<Record<string, string>>;
    indexEntries?: readonly GitIndexEntry[];
    indexFlags?: readonly string[];
    revalidatePredecessor?: () => Promise<void>;
  },
  taskContractHash?: string,
  taskContractSnapshot?: string,
  additionalDiagnostics: readonly string[] = [],
): Promise<TaskClaimBaseline> {
  rejectGitAuthorityOverrides();
  let changedFiles: string[] = [];
  const diagnostics: string[] = [...additionalDiagnostics];
  try {
    changedFiles = (await listGitChangedFiles(rootDirectory)).filter((path) => path !== TASK_BASELINE_JOURNAL_LOCK);
  } catch (error: unknown) {
    diagnostics.push(error instanceof Error ? error.message : String(error));
  }
  const fingerprints = await fingerprintChangedFiles(rootDirectory, changedFiles);
  let headSha: string | undefined;
  try {
    headSha = (await gitOutput(rootDirectory, ["rev-parse", "HEAD"])).trim() || undefined;
  } catch (error: unknown) {
    diagnostics.push(error instanceof Error ? error.message : String(error));
  }
  const repository = headSha ? "git" : "none";
  if (repository !== "git") {
    diagnostics.push("Git HEAD unavailable; dirty-file attribution is limited to explicit current paths.");
  }
  if (validation) {
    const expectedChangedFiles = [...new Set(validation.changedFiles.map(normalizeRepoPath))].sort();
    const observedDirtyFiles = Object.fromEntries(fingerprints.map(({ path, sha256 }) => [path, sha256]));
    const observedIndexEntries = validation.indexEntries ? await gitIndexEntries(rootDirectory, changedFiles) : undefined;
    const observedIndexFlags = validation.indexFlags ? await gitIndexFlags(rootDirectory, changedFiles) : undefined;
    if (
      headSha !== validation.headSha
      || JSON.stringify(changedFiles) !== JSON.stringify(expectedChangedFiles)
      || JSON.stringify(observedDirtyFiles) !== JSON.stringify(validation.dirtyFiles)
      || (validation.indexEntries !== undefined && JSON.stringify(observedIndexEntries) !== JSON.stringify(validation.indexEntries))
      || (validation.indexFlags !== undefined && JSON.stringify(observedIndexFlags) !== JSON.stringify(validation.indexFlags))
    ) {
      throw new Error("Git HEAD, index, or working-tree paths changed while the verification epoch snapshot was being validated; retry.");
    }
  }
  const contractHash = epoch?.taskContractHash ?? taskContractHash;
  const contractSnapshot = epoch?.taskContractSnapshot ?? taskContractSnapshot;
  if (contractSnapshot !== undefined && contractSnapshot.length > MAX_TASK_CONTRACT_UNITS) {
    throw new Error("Task contract snapshot exceeds the 100000-character safety bound.");
  }
  if (contractSnapshot !== undefined && contractHash && hashCandidatePart(contractSnapshot) !== contractHash) {
    throw new Error("Task contract snapshot does not match its immutable contract hash.");
  }
  const time = phase === "epoch" && epoch?.time ? epoch.time : new Date().toISOString();
  const bookkeepingPaths = [...DEFAULT_BOOKKEEPING_PATHS];
  const mergedPredecessorDigest = phase === "epoch" ? epoch?.mergedPredecessorDigest : undefined;
  const baselineId = `baseline:${hashCandidatePart({
    taskId, owner, time, headSha, changedFiles, phase,
    ...(mergedPredecessorDigest ? { epochId: epoch?.epochId, mergedPredecessorDigest } : {}),
  })}`;
  const baseline: TaskClaimBaseline = {
    baselineId,
    taskId,
    owner,
    time,
    repository,
    ...(headSha ? { headSha } : {}),
    taskFile: normalizeRepoPath(taskFile),
    dirtyFiles: Object.fromEntries(fingerprints.map(({ path, sha256 }) => [path, sha256])),
    bookkeepingPaths,
    diagnostics,
    phase,
    ...(epoch?.epochId ? { epochId: epoch.epochId } : {}),
    ...(epoch?.predecessorBaselineId ? { predecessorBaselineId: epoch.predecessorBaselineId } : {}),
    ...(epoch?.predecessorEpochId ? { predecessorEpochId: epoch.predecessorEpochId } : {}),
    ...(epoch?.epochReason ? { epochReason: epoch.epochReason } : {}),
    ...(epoch?.carriedForwardFiles ? { carriedForwardFiles: epoch.carriedForwardFiles } : {}),
    ...(epoch?.carriedForwardCandidateId ? { carriedForwardCandidateId: epoch.carriedForwardCandidateId } : {}),
    ...(contractHash
      ? { taskContractHash: contractHash }
      : {}),
    ...(contractSnapshot !== undefined
      ? { taskContractSnapshot: contractSnapshot }
      : {}),
    ...(phase === "epoch" && epoch?.contractAmendment ? { contractAmendment: epoch.contractAmendment } : {}),
    ...(phase === "epoch" && epoch?.epochPublicationDigest ? { epochPublicationDigest: epoch.epochPublicationDigest } : {}),
    ...(mergedPredecessorDigest ? { mergedPredecessorDigest } : {}),
  };
  const lockPath = await resolveContainedAgenticPath(rootDirectory, TASK_BASELINE_JOURNAL_LOCK, "file");
  return withLocalMutationLock({ path: lockPath, kind: "task-baseline-journal", command: phase, taskId }, async () => {
    await resolveContainedAgenticPath(rootDirectory, TASK_BASELINES_PATH, "file");
    const path = join(rootDirectory, TASK_BASELINES_PATH);
    await mkdir(dirname(path), { recursive: true });
    const line = `${JSON.stringify(baseline)}\n`;
    if (phase === "epoch") {
      // One atomic journal record is both the baseline and the audit event.
      const previous = await readFile(path, "utf8");
      if (previous && !previous.endsWith("\n")) throw new Error("Baseline journal has an incomplete final record.");
      if (Buffer.byteLength(previous) + Buffer.byteLength(line) > 8 * 1024 * 1024) {
        throw new Error("Epoch publication exceeds the baseline journal size limit.");
      }
      parseTaskBaselineRecords(previous + line);
      const temporaryRelative = `.agentic/runs/.apk-epoch-${randomUUID()}.tmp`;
      const temporary = await resolveContainedAgenticPath(rootDirectory, temporaryRelative, "file");
      await mkdir(dirname(temporary), { recursive: true });
      try {
        const handle = await open(temporary, "wx", (await stat(path)).mode & 0o777);
        try {
          await handle.writeFile(previous + line, "utf8");
          await handle.sync();
        } finally {
          await handle.close();
        }
        await resolveContainedAgenticPath(rootDirectory, TASK_BASELINES_PATH, "file");
        if (await readFile(path, "utf8") !== previous) throw new Error("Baseline journal changed during epoch publication.");
        if (!validation) throw new Error("Epoch publication requires a validated Git candidate.");
        await withEpochGitLocks(rootDirectory, validation.headSha, async () => {
          await validation.revalidatePredecessor?.();
          const latestHead = (await gitOutput(rootDirectory, ["rev-parse", "HEAD"])).trim();
          const latestPaths = (await listGitChangedFiles(rootDirectory)).filter((file) => file !== temporaryRelative && file !== TASK_BASELINE_JOURNAL_LOCK);
          const latestDirty = Object.fromEntries((await fingerprintChangedFiles(rootDirectory, latestPaths)).map(({ path, sha256 }) => [path, sha256]));
          if (latestHead !== validation.headSha
            || JSON.stringify(latestPaths) !== JSON.stringify(validation.changedFiles)
            || JSON.stringify(latestDirty) !== JSON.stringify(validation.dirtyFiles)
            || JSON.stringify(await gitIndexEntries(rootDirectory, latestPaths)) !== JSON.stringify(validation.indexEntries)
            || JSON.stringify(await gitIndexFlags(rootDirectory, latestPaths)) !== JSON.stringify(validation.indexFlags)) {
            throw new Error("Git HEAD, index, or working tree changed before epoch publication.");
          }
          const currentTask = (await loadTaskFile(join(rootDirectory, taskFile))).task;
          if (taskHashForEpochPublication(currentTask) !== contractHash || currentTask.owner !== owner || !["doing", "review"].includes(currentTask.state)) {
            throw new Error("Task contract or owner changed before epoch publication.");
          }
          await rename(temporary, path);
          await syncEpochJournalDirectory(rootDirectory);
        });
      } finally {
        await rm(temporary, { force: true }).catch(() => undefined);
      }
    } else {
      await appendFile(path, line, "utf8");
    }
    return baseline;
  });
}

/**
 * Claim capture is append-only for lifecycle evidence, but the authoritative
 * scope baseline is always the earliest claim record for the task. A reclaim
 * appends a new claim marker so `readTaskBaseline` can detect the handoff; it
 * never rebases the authoritative baseline.
 */
export async function ensureTaskBaseline(
  rootDirectory: string,
  taskId: string,
  owner: string,
  taskFile: string,
  taskContractHash?: string,
  taskContractSnapshot?: string,
): Promise<TaskClaimBaseline> {
  const records = await readAllTaskBaselineRecords(rootDirectory);
  const epoch = latestTaskEpoch(records.filter((record) => record.taskId === taskId));
  const claimDiagnostics: string[] = [];
  try {
    const { task } = await loadTaskFile(join(rootDirectory, taskFile));
    const blockers = taskEvidenceCategoryBlockers(task);
    if (blockers.length > 0) {
      const warning = `Claim preflight: ${taskEvidenceCategoryRemediation(blockers)}`;
      claimDiagnostics.push(warning);
      console.warn(warning);
    }
  } catch {
    // Baseline capture still reports its own readability diagnostics.
  }
  return captureTaskBaseline(
    rootDirectory,
    taskId,
    owner,
    taskFile,
    "claim",
    epoch ?? (taskContractHash ? { taskContractHash } : undefined),
    undefined,
    taskContractHash,
    taskContractSnapshot,
    claimDiagnostics,
  );
}

/** Record a release/block handoff snapshot used to detect intervening work. */
export async function recordTaskHandoff(
  rootDirectory: string,
  taskId: string,
  owner: string,
  taskFile: string,
  phase: "release" | "block",
  taskContractHash?: string,
): Promise<TaskClaimBaseline> {
  const records = await readAllTaskBaselineRecords(rootDirectory);
  const epoch = latestTaskEpoch(records.filter((record) => record.taskId === taskId));
  return captureTaskBaseline(
    rootDirectory,
    taskId,
    owner,
    taskFile,
    phase,
    epoch ?? (taskContractHash ? { taskContractHash } : undefined),
    undefined,
    taskContractHash,
  );
}

function shortenSha(sha: string | undefined): string {
  return sha ? sha.slice(0, 12) : "none";
}

interface GitCommitNode {
  sha: string;
  parents: string[];
  files: string[];
  mergeResolutionFiles?: string[];
  mergeAmbiguity?: string;
  inheritedFrom?: string[];
}

type TaskCommitActivity = {
  status: "active" | "inactive" | "ambiguous";
  baseline?: TaskClaimBaseline;
};

interface ActiveTaskCompatibility {
  task?: ProjectTask;
  diagnostic?: string;
}

async function gitCommitIsAncestor(
  rootDirectory: string,
  ancestorSha: string,
  descendantSha: string,
): Promise<boolean> {
  if (ancestorSha === descendantSha) return true;
  try {
    await observedExecFile("git", lifecycleGitArgs(["merge-base", "--is-ancestor", ancestorSha, descendantSha]), {
      cwd: rootDirectory, env: lifecycleGitEnvironment(),
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

export interface PinnedCommitProvenance {
  currentHeadSha?: string;
  retained: boolean;
  ancestor: boolean;
  diagnostic?: string;
}

/**
 * Re-validate a completion record's pinned commit against the current
 * repository state without resolving live task lineage. The commit must still
 * exist as a commit object and must remain an ancestor of current HEAD;
 * rewritten, rebased, or garbage-collected history cannot re-prove a done
 * task, so callers treat a failed validation as fail-closed.
 */
export async function validatePinnedCommitProvenance(
  rootDirectory: string,
  pinnedHeadSha: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<PinnedCommitProvenance> {
  let currentHeadSha: string | undefined;
  try {
    currentHeadSha = (await gitOutput(rootDirectory, ["rev-parse", "--verify", "HEAD"], diagnosticSnapshot)).trim() || undefined;
  } catch {
    currentHeadSha = undefined;
  }
  if (!currentHeadSha) {
    return { retained: false, ancestor: false, diagnostic: "Current HEAD cannot be resolved; historical completion fails closed." };
  }
  try {
    await gitOutput(rootDirectory, ["cat-file", "-e", `${pinnedHeadSha}^{commit}`], diagnosticSnapshot);
  } catch {
    return {
      currentHeadSha,
      retained: false,
      ancestor: false,
      diagnostic: `Pinned completion commit ${shortenSha(pinnedHeadSha)} is not retained as a commit object in this repository; historical completion fails closed.`,
    };
  }
  const head = currentHeadSha;
  const ancestry = () => gitCommitIsAncestor(rootDirectory, pinnedHeadSha, head);
  const ancestor = await (diagnosticSnapshot?.memo(rootDirectory, `pinned-ancestor:${pinnedHeadSha}:${head}`, ancestry) ?? ancestry());
  return {
    currentHeadSha,
    retained: true,
    ancestor,
    ...(ancestor
      ? {}
      : {
          diagnostic: `Pinned completion commit ${shortenSha(pinnedHeadSha)} is not an ancestor of current HEAD ${shortenSha(currentHeadSha)}; history may have been rewritten or rebased and historical completion fails closed.`,
        }),
  };
}

/**
 * Resolve whether a currently mutable task was active when a historical
 * commit was made. A task can have an old claim baseline that is an ancestor
 * of later foreign work while being explicitly released during that interval;
 * the release boundary must therefore be checked before path compatibility.
 */
async function taskActivityAtCommit(
  rootDirectory: string,
  records: readonly TaskClaimBaseline[],
  commitSha: string,
): Promise<TaskCommitActivity> {
  const timeline = records.filter((record) => (
    (record.phase ?? "claim") === "claim"
    || record.phase === "epoch"
    || record.phase === "release"
    || record.phase === "block"
  ));
  const latest = timeline.at(-1);
  if (!latest || latest.phase === "release" || latest.phase === "block") {
    return { status: "ambiguous" };
  }

  const starts = timeline.filter((record) => (
    (record.phase ?? "claim") === "claim" || record.phase === "epoch"
  ));
  if (starts.length === 0 || starts.some((record) => !record.headSha)) {
    return { status: "ambiguous" };
  }

  for (const start of starts) {
    if (start.headSha === commitSha) continue;
    if (!(await gitCommitIsAncestor(rootDirectory, start.headSha!, commitSha))) continue;

    const startIndex = timeline.indexOf(start);
    const boundary = timeline.slice(startIndex + 1).find((record) => (
      record.phase === "release" || record.phase === "block"
    ));
    if (!boundary) return { status: "active", baseline: start };
    if (!boundary.headSha) return { status: "ambiguous" };
    if (boundary.headSha === commitSha) return { status: "active", baseline: start };
    if (await gitCommitIsAncestor(rootDirectory, boundary.headSha, commitSha)) continue;
    if (await gitCommitIsAncestor(rootDirectory, commitSha, boundary.headSha)) {
      return { status: "active", baseline: start };
    }
    return { status: "ambiguous" };
  }

  return { status: "inactive" };
}

async function boundedMergeBase(
  rootDirectory: string,
  parents: readonly string[],
): Promise<{ mergeBase?: string; diagnostic?: string }> {
  try {
    const { stdout } = await observedExecFile("git", lifecycleGitArgs(["merge-base", "--all", ...parents]), {
      cwd: rootDirectory, env: lifecycleGitEnvironment(), timeout: 3000, maxBuffer: 64 * 1024, windowsHide: true,
    });
    const bases = stdout.trimEnd().split(/\r?\n/).filter(Boolean);
    if (bases.length !== 1 || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(bases[0]!)) {
      return { diagnostic: `Merge parents ${parents.map(shortenSha).join(", ")} have ${bases.length} Git merge bases; attribution requires a unique base.` };
    }
    return { mergeBase: bases[0] };
  } catch (error: unknown) {
    return { diagnostic: `Git merge base is unreadable (${error instanceof Error ? error.message : String(error)}).` };
  }
}

interface ResolvedTaskCommitProof {
  attribution: TaskCommitAttribution;
  taskFile: string;
  completionAgent: string;
  completionProof: string;
  taskBaselineDirtyFiles: Record<string, string>;
}

type CompletionBookkeepingCandidate = Omit<ResolvedTaskCommitProof, "attribution"> & { taskId: string };

function lineageFailure(
  message: string,
  status: TaskBaselineLineageStatus = "intervening",
  provenOtherTaskCommits?: TaskCommitAttribution[],
  mergeCommits?: TaskMergeAttribution[],
): Pick<TaskClaimBaseline, "lineageStatus" | "lineageDiagnostic" | "provenOtherTaskCommits" | "mergeCommits"> {
  return {
    lineageStatus: status,
    lineageDiagnostic: message.slice(0, 480),
    ...(provenOtherTaskCommits ? { provenOtherTaskCommits } : {}),
    ...(mergeCommits && mergeCommits.length > 0 ? { mergeCommits } : {}),
  };
}

function parseTaskBaselineRecords(content: string): TaskClaimBaseline[] {
  const records: TaskClaimBaseline[] = [];
  for (const [index, line] of content.split("\n").entries()) {
    if (line.trim().length === 0) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch (error: unknown) {
      throw new TaskBaselineFormatError([
        `Baseline line ${index + 1} must be valid JSON (${error instanceof Error ? error.message : String(error)}).`,
      ]);
    }
    records.push(normalizeBaseline(value, index + 1));
  }
  validateTaskContractAmendmentHistory(records);
  return records;
}

async function readAllTaskBaselineRecords(rootDirectory: string, diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<TaskClaimBaseline[]> {
  if (diagnosticSnapshot) {
    return diagnosticSnapshot.memo(rootDirectory, "baseline-records", async () => {
      const path = join(rootDirectory, TASK_BASELINES_PATH);
      const agenticInfo = await lstat(join(rootDirectory, ".agentic")).catch((error: unknown) => {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
        throw error;
      });
      if (agenticInfo && (agenticInfo.isSymbolicLink() || !agenticInfo.isDirectory())) {
        throw new TaskBaselineFormatError([`Baseline directory .agentic is a symbolic link or non-directory and was refused.`]);
      }
      const info = await lstat(path).catch((error: unknown) => {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
        throw error;
      });
      if (info && (info.isSymbolicLink() || !info.isFile())) {
        throw new TaskBaselineFormatError([`Baseline journal ${TASK_BASELINES_PATH} is a symbolic link or non-regular file and was refused.`]);
      }
      let content: string;
      try {
        content = (await diagnosticSnapshot.readBytes(rootDirectory, path)).toString("utf8");
      } catch (error: unknown) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return [];
        throw error;
      }
      return parseTaskBaselineRecords(content);
    });
  }
  let content: string;
  const localPath = join(rootDirectory, TASK_BASELINES_PATH);
  const localAgenticInfo = await lstat(join(rootDirectory, ".agentic")).catch((error: unknown) => {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  });
  if (localAgenticInfo && (localAgenticInfo.isSymbolicLink() || !localAgenticInfo.isDirectory())) {
    throw new TaskBaselineFormatError([`Baseline directory .agentic is a symbolic link or non-directory and was refused.`]);
  }
  const localInfo = await lstat(localPath).catch((error: unknown) => {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  });
  if (localInfo && (localInfo.isSymbolicLink() || !localInfo.isFile())) {
    throw new TaskBaselineFormatError([`Baseline journal ${TASK_BASELINES_PATH} is a symbolic link or non-regular file and was refused.`]);
  }
  try {
    content = await readFile(localPath, "utf8");
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
  return parseTaskBaselineRecords(content);
}

async function readMergedTaskBaselineData(
  rootDirectory: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
  discovery?: LifecycleSourceDiscovery,
): Promise<{ records: TaskClaimBaseline[]; chains: TaskClaimBaseline[][]; complete: boolean; diagnostics: string[] }> {
  const load = async (): Promise<{ records: TaskClaimBaseline[]; chains: TaskClaimBaseline[][]; complete: boolean; diagnostics: string[] }> => {
    // Each checkout owns an independent baseline chain. Validate every source
    // file as its own chain, then merge identical records and reject only a
    // true same-id conflict. Validating the merged array as one chain falsely
    // rejected legitimate multi-worktree claim/epoch histories.
    const files = await readLifecycleTextFiles(rootDirectory, TASK_BASELINES_PATH, diagnosticSnapshot, discovery);
    const chains: TaskClaimBaseline[][] = [];
    const byId = new Map<string, { record: TaskClaimBaseline; source: string }>();
    const parsedArchives = new Map<string, TaskClaimBaseline[]>();
    for (const file of files.files) {
      let records: TaskClaimBaseline[];
      try {
        records = (file.source.preserved && parsedArchives.get(file.content)) || parseTaskBaselineRecords(file.content);
        if (file.source.preserved) parsedArchives.set(file.content, records);
      } catch (error: unknown) {
        if (error instanceof TaskBaselineFormatError) {
          throw new TaskBaselineFormatError(error.issues.map((issue) => `${file.source.label}: ${issue}`));
        }
        throw error;
      }
      chains.push(records);
      for (const record of records) {
        const existing = byId.get(record.baselineId);
        if (!existing) {
          byId.set(record.baselineId, { record, source: file.source.label });
          continue;
        }
        if (JSON.stringify(existing.record) === JSON.stringify(record)) continue;
        throw new Error(
          `Lifecycle metadata conflict for ${record.baselineId} between ${existing.source} and ${file.source.label}; refusing ambiguous shared state.`,
        );
      }
    }
    const records = [...byId.values()]
      .map((entry) => entry.record)
      .sort((left, right) => left.time.localeCompare(right.time) || left.baselineId.localeCompare(right.baselineId));
    return { records, chains, complete: files.complete, diagnostics: files.diagnostics };
  };
  return diagnosticSnapshot && (!discovery || discovery === await diagnosticSnapshot.lifecycleSources(rootDirectory))
    ? diagnosticSnapshot.memo(rootDirectory, "merged-baseline-data", load)
    : load();
}

async function readMergedTaskBaselineRecords(rootDirectory: string, diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<TaskClaimBaseline[]> {
  return (await readMergedTaskBaselineData(rootDirectory, diagnosticSnapshot)).records;
}

export async function readTaskBaselineDiagnostics(
  rootDirectory: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
  discovery?: LifecycleSourceDiscovery,
): Promise<string[]> {
  return (await readMergedTaskBaselineData(rootDirectory, diagnosticSnapshot, discovery)).diagnostics;
}

type TaskEpochIdentityFields = Pick<TaskClaimBaseline,
  "taskId" | "predecessorBaselineId" | "predecessorEpochId" | "owner" | "epochReason" | "time" | "headSha" | "carriedForwardFiles" | "epochPublicationDigest" | "mergedPredecessorDigest"
> & { contractAmendment?: Pick<TaskContractAmendmentRecord, "approvalDigest"> };

function taskEpochIdentity(record: TaskEpochIdentityFields, time = record.time): string {
  return `epoch:${hashCandidatePart({
    taskId: record.taskId,
    predecessorBaselineId: record.predecessorBaselineId,
    predecessorEpochId: record.predecessorEpochId,
    owner: record.owner,
    reason: record.epochReason,
    time,
    headSha: record.headSha,
    carriedForwardFiles: record.carriedForwardFiles,
    ...(record.epochPublicationDigest ? { epochPublicationDigest: record.epochPublicationDigest } : {}),
    ...(record.mergedPredecessorDigest ? { mergedPredecessorDigest: record.mergedPredecessorDigest } : {}),
    ...(record.contractAmendment
      ? { contractAmendmentApprovalDigest: record.contractAmendment.approvalDigest }
      : {}),
  })}`;
}

async function syncEpochJournalDirectory(rootDirectory: string): Promise<void> {
  if (process.platform === "win32") return;
  const directory = await open(dirname(join(rootDirectory, TASK_BASELINES_PATH)), "r");
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

/** Hold Git's native HEAD/ref and index locks across the final check and rename. */
async function withEpochGitLocks<T>(rootDirectory: string, headSha: string, publish: () => Promise<T>): Promise<T> {
  await requireCompleteGitHistory(rootDirectory);
  const gitDirectory = (await gitOutput(rootDirectory, ["rev-parse", "--absolute-git-dir"])).replace(/\r?\n$/, "");
  if (!isAbsolute(gitDirectory) || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(headSha)) {
    throw new Error("Epoch publication cannot establish Git locking coordinates.");
  }
  return withLocalMutationLock({ path: join(gitDirectory, "index.lock"), kind: "epoch-index", command: "epoch" }, async () => {
    const child = spawn("git", lifecycleGitArgs(["update-ref", "--stdin"]), {
      cwd: rootDirectory, env: lifecycleGitEnvironment(), windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    });
    const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
    const replies = output[Symbol.asyncIterator]();
    let details = "";
    const exited = new Promise<number | null>((resolveExit) => {
      child.once("error", (error) => { details = error.message; });
      child.once("close", resolveExit);
    });
    child.stdin.on("error", (error) => { details ||= error.message; });
    child.stderr.on("data", (chunk: Buffer) => { if (details.length < 4096) details += chunk.toString("utf8"); });
    const timeout = setTimeout(() => child.kill(), 10_000);
    timeout.unref();
    try {
      const expect = async (operation: string) => {
        const reply = await replies.next();
        if (reply.done || reply.value !== `${operation}: ok`) {
          throw new Error(`Git could not lock the epoch's exact HEAD for publication (${details.trim() || operation}).`);
        }
      };
      child.stdin.write(`start\nverify HEAD ${headSha}\nprepare\n`);
      await expect("start");
      await expect("prepare");
      clearTimeout(timeout);
      const result = await publish();
      if (child.exitCode !== null || child.signalCode !== null) throw new Error("Git lost the epoch's HEAD lock during publication.");
      return result;
    } finally {
      child.stdin.end("abort\n");
      await exited;
      clearTimeout(timeout);
      output.close();
    }
  });
}

function matchesHistoricalTaskEpochIdentity(
  record: TaskClaimBaseline,
  predecessor: TaskClaimBaseline,
  budget: { attempts: number },
): boolean {
  // The original writer hashed one clock reading, then captured another after
  // Git I/O. Its snapshot-free format never stored the first timestamp. Recover
  // only an exact digest preimage; never replace either persisted time or ID.
  if (record.taskContractSnapshot !== undefined || record.contractAmendment
    || predecessor.taskContractSnapshot !== undefined || predecessor.contractAmendment) return false;
  if (Buffer.byteLength(JSON.stringify(record), "utf8") > MAX_LEGACY_EPOCH_IDENTITY_BYTES) return false;
  const storedTime = Date.parse(record.time);
  const expectedBaselineId = `baseline:${hashCandidatePart({
    taskId: record.taskId,
    owner: record.owner,
    time: record.time,
    headSha: record.headSha,
    changedFiles: Object.keys(record.dirtyFiles).sort(),
    phase: "epoch",
  })}`;
  if (record.baselineId !== expectedBaselineId) return false;
  for (let deltaMs = 1; deltaMs <= MAX_LEGACY_EPOCH_CLOCK_DRIFT_MS; deltaMs += 1) {
    budget.attempts += 1;
    if (budget.attempts > MAX_LEGACY_EPOCH_HASH_ATTEMPTS) {
      throw new TaskBaselineFormatError(["Historical epoch identity recovery exceeds the bounded hash-attempt budget; history remains unchanged."]);
    }
    if (record.epochId === taskEpochIdentity(record, new Date(storedTime - deltaMs).toISOString())) return true;
  }
  return false;
}

function validateTaskContractAmendmentHistory(records: readonly TaskClaimBaseline[]): void {
  const legacyRecoveryBudget = { attempts: 0 };
  const byTask = new Map<string, Map<string, Array<{ record: TaskClaimBaseline; index: number }>>>();
  const amendmentIds = new Set<string>();
  const epochIds = new Map<string, Set<string>>();
  const epochBaselineIds = new Map<string, Set<string>>();
  const firstClaimByTask = new Map<string, TaskClaimBaseline>();
  const firstRecordByTask = new Map<string, TaskClaimBaseline>();
  const latestEpochByTask = new Map<string, TaskClaimBaseline>();
  for (const [index, record] of records.entries()) {
    let history = byTask.get(record.taskId);
    if (!history) {
      history = new Map();
      byTask.set(record.taskId, history);
      firstRecordByTask.set(record.taskId, record);
    }
    if ((record.phase ?? "claim") === "claim" && !firstClaimByTask.has(record.taskId)) {
      firstClaimByTask.set(record.taskId, record);
    }
    const sameIdRecords = history.get(record.baselineId) ?? [];
    if (record.phase === "epoch") {
      const taskEpochIds = epochIds.get(record.taskId) ?? new Set<string>();
      const taskEpochBaselineIds = epochBaselineIds.get(record.taskId) ?? new Set<string>();
      if (record.contractAmendment && (sameIdRecords.length > 0 || amendmentIds.has(record.contractAmendment.amendmentId))) {
        throw new TaskBaselineFormatError([`Task ${record.taskId} has a duplicate contract amendment record.`]);
      }
      if (taskEpochIds.has(record.epochId!) || taskEpochBaselineIds.has(record.baselineId)) {
        throw new TaskBaselineFormatError([`Task ${record.taskId} has a duplicate verification epoch record.`]);
      }
      const predecessorId = record.predecessorBaselineId;
      const predecessors = predecessorId ? history.get(predecessorId) : undefined;
      if (!predecessors || predecessors.length !== 1 || predecessors[0]!.index >= index) {
        throw new TaskBaselineFormatError([`Task ${record.taskId} epoch does not follow its recorded predecessor baseline.`]);
      }
      const predecessor = predecessors[0]!;
      const expectedPredecessor = latestEpochByTask.get(record.taskId)
        ?? firstClaimByTask.get(record.taskId)
        ?? firstRecordByTask.get(record.taskId);
      if (!expectedPredecessor
        || record.predecessorBaselineId !== expectedPredecessor.baselineId
        || record.predecessorEpochId !== expectedPredecessor.epochId) {
        throw new TaskBaselineFormatError([`Task ${record.taskId} epoch does not extend the latest verification epoch chain.`]);
      }
      const predecessorHash = predecessor.record.taskContractHash
        ?? predecessor.record.contractAmendment?.toContractHash;
      if (record.contractAmendment) {
        amendmentIds.add(record.contractAmendment.amendmentId);
        if (predecessorHash && predecessorHash !== record.contractAmendment.fromContractHash) {
          throw new TaskBaselineFormatError([`Task ${record.taskId} contract amendment does not continue the predecessor contract hash.`]);
        }
        if (predecessor.record.taskContractSnapshot
          && predecessor.record.taskContractSnapshot !== record.contractAmendment.fromSnapshot) {
          throw new TaskBaselineFormatError([`Task ${record.taskId} contract amendment does not continue the predecessor snapshot.`]);
        }
      } else if (predecessorHash && record.taskContractHash !== predecessorHash) {
        throw new TaskBaselineFormatError([`Task ${record.taskId} epoch changes the contract without an exact amendment record.`]);
      }
      if (record.epochId !== taskEpochIdentity(record)
        && !matchesHistoricalTaskEpochIdentity(record, predecessor.record, legacyRecoveryBudget)) {
        throw new TaskBaselineFormatError([`Task ${record.taskId} epoch ID does not match its recorded identity and carried paths.`]);
      }
      if (record.mergedPredecessorDigest && record.baselineId !== `baseline:${hashCandidatePart({
        taskId: record.taskId, owner: record.owner, time: record.time, headSha: record.headSha,
        changedFiles: Object.keys(record.dirtyFiles).sort(), phase: "epoch", epochId: record.epochId,
        mergedPredecessorDigest: record.mergedPredecessorDigest,
      })}`) {
        throw new TaskBaselineFormatError([`Task ${record.taskId} baseline ID does not bind the merged predecessor proof.`]);
      }
      taskEpochIds.add(record.epochId!);
      taskEpochBaselineIds.add(record.baselineId);
      epochIds.set(record.taskId, taskEpochIds);
      epochBaselineIds.set(record.taskId, taskEpochBaselineIds);
      latestEpochByTask.set(record.taskId, record);
    }
    history.set(record.baselineId, [...sameIdRecords, { record, index }]);
  }
}

function latestTaskEpoch(records: readonly TaskClaimBaseline[]): TaskClaimBaseline | undefined {
  return [...records]
    .reverse()
    .find((record) => record.phase === "epoch" && record.epochId);
}

export async function readTaskBaselineLocations(
  rootDirectory: string,
  taskId: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<{ local: number; linked: number }> {
  const local = (await readAllTaskBaselineRecords(rootDirectory, diagnosticSnapshot)).filter((record) => record.taskId === taskId).length;
  const merged = (await readMergedTaskBaselineRecords(rootDirectory, diagnosticSnapshot)).filter((record) => record.taskId === taskId).length;
  return { local, linked: Math.max(0, merged - local) };
}

export async function readTaskBaselineHistory(
  rootDirectory: string,
  taskId?: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<TaskClaimBaseline[]> {
  const records = await readAllTaskBaselineRecords(rootDirectory, diagnosticSnapshot);
  return taskId === undefined ? records : records.filter((record) => record.taskId === taskId);
}

/**
 * Historical re-proof may read a claim/epoch baseline from another checkout or
 * from an immutable preserved lifecycle receipt. Each source file is still
 * validated as its own chain; identical records deduplicate and conflicts fail
 * closed inside the merged reader.
 */
export async function readMergedTaskBaselineHistory(
  rootDirectory: string,
  taskId?: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<{ records: TaskClaimBaseline[]; chains: TaskClaimBaseline[][]; complete: boolean; diagnostics: string[] }> {
  const merged = await readMergedTaskBaselineData(rootDirectory, diagnosticSnapshot);
  return {
    ...merged,
    records: taskId === undefined ? merged.records : merged.records.filter((record) => record.taskId === taskId),
    chains: taskId === undefined ? merged.chains : merged.chains.map((chain) => chain.filter((record) => record.taskId === taskId)),
  };
}

export interface StartTaskVerificationEpochOptions {
  rootDirectory: string;
  task: ProjectTask;
  taskPath: string;
  owner: string;
  reason: string;
  contractAmendment?: {
    priorSnapshot?: string;
    actor?: string;
    approvalDigest?: string;
  };
}

export interface TaskContractAmendmentPreview {
  taskId: string;
  taskFile: string;
  baselineId: string;
  actor: string;
  reason: string;
  fromContractHash: string;
  toContractHash: string;
  fromSnapshot: string;
  toSnapshot: string;
  diffSha256: string;
  approvalDigest: string;
}

function epochPublicationDigest(
  predecessor: TaskClaimBaseline, contractHash: string, headSha: string,
  dirty: Record<string, string>, entries: readonly GitIndexEntry[], flags: readonly string[],
): string {
  const effective = (path: string): boolean => !isBookkeepingPath(path, predecessor);
  return hashCandidatePart({
    headSha,
    contractHash,
    dirty: Object.entries(dirty).filter(([path]) => effective(path)).sort(),
    index: entries.filter(({ path }) => effective(path) || path === predecessor.taskFile),
    flags: flags.filter((flag) => effective(flag.slice(2)) || flag.slice(2) === predecessor.taskFile),
  });
}

/**
 * Append a fresh scope anchor without replacing the original claim history.
 *
 * A stale predecessor is recoverable only by carrying every discoverable
 * non-bookkeeping path forward. This is deliberately conservative: an
 * unrelated path may remain a scope violation, but it can never disappear by
 * omission at the epoch boundary.
 */
export async function startTaskVerificationEpoch(
  options: StartTaskVerificationEpochOptions,
): Promise<TaskClaimBaseline> {
  const reason = options.reason.replace(/\s+/g, " ").trim();
  if (reason.length === 0) throw new Error("Epoch start requires an explicit reason.");
  if (reason.length > 2048) throw new Error("Epoch reason must be at most 2048 characters.");
  if (options.task.owner !== options.owner) {
    throw new Error(`Task ${options.task.id} is owned by ${options.task.owner}, not ${options.owner}.`);
  }
  if (options.task.state !== "doing" && options.task.state !== "review") {
    throw new Error(`Task ${options.task.id} is ${options.task.state}; an epoch can only start for doing or review.`);
  }

  const records = await readAllTaskBaselineRecords(options.rootDirectory);
  const taskRecords = records.filter((record) => record.taskId === options.task.id);
  const predecessor = latestTaskEpoch(taskRecords)
    ?? taskRecords.find((record) => (record.phase ?? "claim") === "claim")
    ?? taskRecords[0];
  if (!predecessor) {
    throw new Error(`Task ${options.task.id} has no claim baseline to recover.`);
  }
  if (predecessor.phase === "release" || predecessor.phase === "block") {
    throw new Error(`Task ${options.task.id} has no active baseline; claim it before starting an epoch.`);
  }
  if (predecessor.taskFile !== normalizeRepoPath(relative(options.rootDirectory, options.taskPath))) {
    throw new Error("Task contract path changed; epoch continuity cannot be proven.");
  }
  await validateMergedEpochPredecessors(options.rootDirectory, taskRecords);

  const contractHash = taskContractHash(options.task);
  const assertStagedContract = async (stagedPaths: ReadonlySet<string>): Promise<void> => {
    if (!stagedPaths.has(predecessor.taskFile)) return;
    const indexContract = parseTaskMarkdown(await gitOutput(options.rootDirectory, ["show", `:${predecessor.taskFile}`]));
    if (taskContractHash(indexContract) !== contractHash) {
      throw new Error(`Staged task contract differs from the worktree task contract: ${predecessor.taskFile}`);
    }
  };
  const latest = taskRecords.at(-1);
  if (latest?.epochPublicationDigest && latest.owner === options.owner && latest.epochReason === reason
    && latest.taskContractHash === contractHash
    && latest.contractAmendment?.approvalDigest === options.contractAmendment?.approvalDigest
    && latest.contractAmendment?.actor === options.contractAmendment?.actor) {
    await requireCompleteGitHistory(options.rootDirectory);
    const head = (await gitOutput(options.rootDirectory, ["rev-parse", "HEAD"])).trim();
    const matches = await withEpochGitLocks(options.rootDirectory, head, async () => {
      const paths = (await listGitChangedFiles(options.rootDirectory)).filter((path) => path !== TASK_BASELINE_JOURNAL_LOCK);
      const dirty = Object.fromEntries((await fingerprintChangedFiles(options.rootDirectory, paths)).map(({ path, sha256 }) => [path, sha256]));
      const entries = await gitIndexEntries(options.rootDirectory, paths);
      const flags = await gitIndexFlags(options.rootDirectory, paths);
      await assertStagedContract(await stagedPathsForAttribution(options.rootDirectory));
      if (latest.epochPublicationDigest !== epochPublicationDigest(predecessor, contractHash, head, dirty, entries, flags)) return false;
      await syncEpochJournalDirectory(options.rootDirectory);
      return true;
    });
    if (matches) return latest;
  }
  const contractSnapshot = taskContractSnapshot(options.task);
  let predecessorContractHash = predecessor.taskContractHash;
  let historicalContractSnapshot: string | undefined;
  if (!predecessor.taskContractSnapshot && predecessor.headSha) {
    let historicalMarkdown: string | undefined;
    try {
      historicalMarkdown = await gitOutput(
        options.rootDirectory,
        ["show", `${predecessor.headSha}:${predecessor.taskFile}`],
      );
    } catch {
      // A legacy untracked task may have no Git snapshot; an exact supplied
      // snapshot can still be checked against the stored taskContractHash.
    }
    if (historicalMarkdown !== undefined) {
      const historical = parseTaskMarkdown(historicalMarkdown);
      historicalContractSnapshot = taskContractSnapshot(historical);
      const historicalContractHash = taskContractHash(historical);
      if (predecessorContractHash && historicalContractHash !== predecessorContractHash) {
        throw new Error("Git task contract does not match the contract hash stored in the predecessor baseline.");
      }
      predecessorContractHash ??= historicalContractHash;
    }
  }
  if (!predecessorContractHash) {
    throw new Error("Task contract at predecessor baseline is unavailable; epoch recovery fails closed.");
  }
  const contractChanged = predecessorContractHash !== contractHash;
  let amendmentPreview: TaskContractAmendmentPreview | undefined;
  let amendmentActor: string | undefined;
  if (contractChanged) {
    const requested = options.contractAmendment;
    if (!requested) {
      throw new Error("Task contract changed since the predecessor epoch; epoch recovery fails closed without an exact operator-authorized amendment.");
    }
    amendmentActor = requested.actor?.replace(/\s+/g, " ").trim();
    if (!amendmentActor || amendmentActor.length > 120) {
      throw new Error("A distinct explicit operator actor (1-120 characters) is required for a task-contract amendment.");
    }
    if (amendmentActor === options.owner) {
      throw new Error("Task-contract amendment actor must differ from the recording task owner.");
    }
    const sourceSnapshot = requested.priorSnapshot ?? predecessor.taskContractSnapshot ?? historicalContractSnapshot;
    if (!sourceSnapshot) {
      throw new Error("The predecessor contract snapshot is unavailable; provide an exact --prior-snapshot whose normalized hash matches the original baseline.");
    }
    let fromSnapshot: string;
    try {
      fromSnapshot = taskContractSnapshot(parseTaskContractSnapshot(sourceSnapshot));
    } catch (error: unknown) {
      throw new Error(`Prior contract snapshot is not valid task Markdown: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (predecessor.taskContractSnapshot && fromSnapshot !== predecessor.taskContractSnapshot) {
      throw new Error("Supplied prior snapshot differs from the immutable snapshot stored at claim/epoch.");
    }
    if (hashCandidatePart(fromSnapshot) !== predecessorContractHash) {
      throw new Error("Prior snapshot does not match the predecessor contract hash; amendment fails closed.");
    }
    const diffSha256 = hashCandidatePart({ fromSnapshot, toSnapshot: contractSnapshot });
    amendmentPreview = {
      taskId: options.task.id,
      taskFile: predecessor.taskFile,
      baselineId: predecessor.baselineId,
      actor: amendmentActor,
      reason,
      fromContractHash: predecessorContractHash,
      toContractHash: contractHash,
      fromSnapshot,
      toSnapshot: contractSnapshot,
      diffSha256,
      approvalDigest: taskContractAmendmentApprovalDigest({
        taskId: options.task.id,
        taskFile: predecessor.taskFile,
        baselineId: predecessor.baselineId,
        fromContractHash: predecessorContractHash,
        toContractHash: contractHash,
        diffSha256,
        actor: amendmentActor,
        reason,
      }),
    };
    if (requested.approvalDigest !== amendmentPreview.approvalDigest) {
      throw new Error(`Exact task-contract amendment approval is required. Preview digest: ${amendmentPreview.approvalDigest}`);
    }
  } else if (options.contractAmendment) {
    throw new Error("An amendment approval was supplied, but the task contract has no material change.");
  }

  const current = await readTaskBaseline(options.rootDirectory, options.task.id);
  if (!current || current.baselineId !== predecessor.baselineId) {
    throw new Error("Task baseline changed while epoch eligibility was evaluated; retry from the current epoch.");
  }
  if (current.repository !== "git" || !current.headSha) {
    throw new Error("Epoch recovery requires a Git HEAD so the carried-forward path set can be proven.");
  }
  let currentHeadSha: string;
  try {
    await requireCompleteGitHistory(options.rootDirectory);
    currentHeadSha = (await gitOutput(options.rootDirectory, ["rev-parse", "HEAD"])).trim();
  } catch (error: unknown) {
    throw new Error(`Epoch recovery cannot read the current Git HEAD: ${error instanceof Error ? error.message : String(error)}`);
  }

  let predecessorDelta: { all: string[]; historical: string[]; workingTree: string[] };
  let mergedProof: Awaited<ReturnType<typeof proveMergedEpochPredecessor>> | undefined;
  try {
    predecessorDelta = await listTaskEpochChangedFilesSinceBaseline(options.rootDirectory, current, async (target) => {
      if (taskRecords.filter(({ mergedPredecessorDigest }) => mergedPredecessorDigest).length >= MAX_MERGED_EPOCH_PROOFS) {
        throw new Error(`The task has reached the ${MAX_MERGED_EPOCH_PROOFS}-proof merged epoch replay limit.`);
      }
      mergedProof = await proveMergedEpochPredecessor(options.rootDirectory, predecessor,
        taskRecords, target,
        await listGitChangedFiles(options.rootDirectory), options.task);
      return mergedProof.historicalPaths;
    });
  } catch (error: unknown) {
    throw new Error(`Epoch recovery cannot enumerate the predecessor delta: ${error instanceof Error ? error.message : String(error)}`);
  }
  const historicalNonBookkeeping = [...new Set([
    ...predecessorDelta.historical.map(normalizeRepoPath),
    ...(current.carriedForwardFiles ?? []).map(({ path }) => normalizeRepoPath(path)),
  ].filter((path) => !isBookkeepingPath(path, current)))].sort();
  const workingTreeNonBookkeeping = predecessorDelta.workingTree
    .map(normalizeRepoPath)
    .filter((path) => !isBookkeepingPath(path, current));

  let carriedForwardFiles = [
    ...historicalNonBookkeeping,
    ...(mergedProof || current.lineageStatus === "clean" || current.lineageStatus === "attributed"
      ? []
      : workingTreeNonBookkeeping),
  ].sort();
  let predecessorCandidateId: string | undefined;
  if (!mergedProof && (current.lineageStatus === "clean" || current.lineageStatus === "attributed")) {
    const scope = await captureTaskScope({
      rootDirectory: options.rootDirectory,
      task: options.task,
      taskPath: options.taskPath,
      baseline: current,
    });
    if (scope.comparisonKnown && scope.attribution) {
      carriedForwardFiles = [...new Set([
        ...carriedForwardFiles,
        ...scope.attribution.attributedFiles,
      ])].sort();
      try {
        predecessorCandidateId = (await captureTaskEvidenceSubject(
          options.rootDirectory,
          options.task,
          scope.changedFiles,
          current,
          { taskPath: options.taskPath },
        )).candidateId;
      } catch {
        // The conservative path-set carry remains valid even if candidate
        // identity cannot be recaptured during this diagnostic pass.
      }
    }
  }
  if (carriedForwardFiles.length > MAX_TASK_ATTRIBUTION_FILES) {
    throw new Error(`Epoch recovery path set exceeds the ${MAX_TASK_ATTRIBUTION_FILES}-file safety bound.`);
  }

  const validationChangedFiles = (await listGitChangedFiles(options.rootDirectory)).filter((path) => path !== TASK_BASELINE_JOURNAL_LOCK);
  const validationDirtyFiles = Object.fromEntries(
    (await fingerprintChangedFiles(options.rootDirectory, validationChangedFiles))
      .map(({ path, sha256 }) => [path, sha256]),
  );
  const validationIndexEntries = await gitIndexEntries(options.rootDirectory, validationChangedFiles);
  const validationIndexFlags = await gitIndexFlags(options.rootDirectory, validationChangedFiles);
  const validationStagedPaths = await stagedPathsForAttribution(options.rootDirectory);
  await assertStagedContract(validationStagedPaths);
  if (
    JSON.stringify(await gitIndexEntries(options.rootDirectory, validationChangedFiles)) !== JSON.stringify(validationIndexEntries)
    || JSON.stringify(await gitIndexFlags(options.rootDirectory, validationChangedFiles)) !== JSON.stringify(validationIndexFlags)
  ) {
    throw new Error("Git index changed while the verification epoch snapshot was being prepared; retry.");
  }
  const validationNonBookkeeping = validationChangedFiles
    .map(normalizeRepoPath)
    .filter((path) => !isBookkeepingPath(path, current));
  carriedForwardFiles = [...new Set([
    ...carriedForwardFiles,
    ...validationNonBookkeeping.filter((path) => (
      current.dirtyFiles[path] === undefined
      || current.dirtyFiles[path] !== validationDirtyFiles[path]
      || validationStagedPaths.has(path)
    )),
  ])].sort();
  if (carriedForwardFiles.length > MAX_TASK_ATTRIBUTION_FILES) {
    throw new Error(`Epoch recovery path set exceeds the ${MAX_TASK_ATTRIBUTION_FILES}-file safety bound.`);
  }

  const carriedFingerprints = await fingerprintChangedFiles(options.rootDirectory, carriedForwardFiles);
  const time = new Date().toISOString();
  const carriedForwardCandidateId = predecessorCandidateId
    ?? `candidate:carried:${hashCandidatePart({
      taskId: options.task.id,
      predecessorBaselineId: predecessor.baselineId,
      carriedForwardFiles: carriedFingerprints,
    })}`;
  const epochId = taskEpochIdentity({
    taskId: options.task.id,
    predecessorBaselineId: predecessor.baselineId,
    predecessorEpochId: predecessor.epochId,
    owner: options.owner,
    epochReason: reason,
    time,
    headSha: currentHeadSha,
    carriedForwardFiles: carriedFingerprints,
    epochPublicationDigest: epochPublicationDigest(predecessor, contractHash, currentHeadSha, validationDirtyFiles, validationIndexEntries, validationIndexFlags),
    ...(mergedProof ? { mergedPredecessorDigest: mergedProof.digest } : {}),
    ...(amendmentPreview ? { contractAmendment: { approvalDigest: amendmentPreview.approvalDigest } } : {}),
  });
  const validationHeadSha = (await gitOutput(options.rootDirectory, ["rev-parse", "HEAD"])).trim();
  if (validationHeadSha !== currentHeadSha) {
    throw new Error("Git HEAD changed while the verification epoch snapshot was being prepared; retry.");
  }
  const next = await captureTaskBaseline(
    options.rootDirectory,
    options.task.id,
    options.owner,
    predecessor.taskFile,
    "epoch",
    {
      time,
      epochId,
      predecessorBaselineId: predecessor.baselineId,
      ...(predecessor.epochId ? { predecessorEpochId: predecessor.epochId } : {}),
      epochReason: reason,
      epochPublicationDigest: epochPublicationDigest(predecessor, contractHash, currentHeadSha, validationDirtyFiles, validationIndexEntries, validationIndexFlags),
      ...(mergedProof ? { mergedPredecessorDigest: mergedProof.digest } : {}),
      carriedForwardFiles: carriedFingerprints,
      carriedForwardCandidateId,
      taskContractHash: contractHash,
      taskContractSnapshot: contractSnapshot,
      ...(amendmentPreview && amendmentActor ? {
        contractAmendment: {
          schemaVersion: 1,
          amendmentId: hashCandidatePart({
            approvalDigest: amendmentPreview.approvalDigest,
            actor: amendmentActor,
            recorder: options.owner,
            reason,
            time,
          }),
          fromContractHash: amendmentPreview.fromContractHash,
          toContractHash: amendmentPreview.toContractHash,
          fromSnapshot: amendmentPreview.fromSnapshot,
          toSnapshot: amendmentPreview.toSnapshot,
          diffSha256: amendmentPreview.diffSha256,
          approvalDigest: amendmentPreview.approvalDigest,
          actor: amendmentActor,
          recorder: options.owner,
          reason,
          time,
        },
      } : {}),
    },
    {
      headSha: validationHeadSha,
      changedFiles: validationChangedFiles,
      dirtyFiles: validationDirtyFiles,
      indexEntries: validationIndexEntries,
      indexFlags: validationIndexFlags,
      ...(mergedProof ? {
        revalidatePredecessor: async () => {
          const refreshed = await proveMergedEpochPredecessor(options.rootDirectory, predecessor,
            taskRecords, validationHeadSha,
            Object.keys(validationDirtyFiles), options.task);
          if (refreshed.digest !== mergedProof?.digest) throw new Error("Merged predecessor proof changed before epoch publication.");
        },
      } : {}),
    },
  );
  return next;
}

// Never ask ls-tree for a directory and one of its descendants together.
// Git may then expand the directory and omit its own tree entry. A merge
// that changes a file into a directory needs both fingerprints.
function mergeTreeBatches(paths: readonly string[]): string[][] {
  const levels = new Map<number, string[]>();
  for (const path of paths) {
    const depth = path.split("/").length;
    const level = levels.get(depth) ?? [];
    level.push(path);
    levels.set(depth, level);
  }
  try {
    return [...levels.values()].flatMap(gitPathspecBatches);
  } catch {
    // Preserve the individual lookup for paths longer than the batch budget.
    return paths.map(path => [path]);
  }
}

async function mergeTreeEntries(
  rootDirectory: string,
  revision: string,
  batches: readonly string[][],
): Promise<Map<string, string>> {
  const entries = new Map<string, string>();
  for (const batch of batches) {
    try {
      const pending = new Set(batch);
      const records = await gitPaths(rootDirectory, [
        "ls-tree", "-z", revision, "--", ...batch.map(path => `:(literal)${path}`),
      ]);
      for (const record of records) {
        const tab = record.indexOf("\t");
        const header = record.slice(0, tab);
        const path = record.slice(tab + 1);
        if (tab < 0 || !pending.delete(path)
          || !/^(?:(?:100644|100755|120000) blob|040000 tree|160000 commit) (?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(header)) {
          throw new Error("Invalid Git tree entry.");
        }
        entries.set(path, `entry:${header}`);
      }
      for (const path of pending) entries.set(path, "missing");
    } catch {
      // A failed or malformed listing cannot prove that any path is absent.
      for (const path of batch) entries.set(path, "unreadable");
    }
  }
  return entries;
}

async function readGitCommitNode(
  rootDirectory: string,
  sha: string,
  parents: readonly string[],
): Promise<GitCommitNode> {
  if (parents.length > 2) {
    throw new Error(`Octopus merge ${shortenSha(sha)} has ${parents.length} parents; bounded DAG attribution supports at most two.`);
  }
  let mergeBase: string | undefined;
  if (parents.length === 2) {
    const boundedBase = await boundedMergeBase(rootDirectory, parents);
    if (!boundedBase.mergeBase) {
      return {
        sha,
        parents: [...parents],
        files: [],
        mergeResolutionFiles: [],
        mergeAmbiguity: `Merge commit ${shortenSha(sha)} (parents ${parents.map(shortenSha).join(", ")}) cannot establish a unique bounded merge base: ${boundedBase.diagnostic ?? "unknown ancestry error"}`,
      };
    }
    mergeBase = boundedBase.mergeBase;
  }
  let files: string[] = [];
  if (parents.length === 0) {
    files = await gitPathsBounded(rootDirectory, ["diff-tree", "--root", "--no-commit-id", "--name-only", "--no-renames", "--ignore-submodules=none", "-r", "-z", sha], MAX_TASK_ATTRIBUTION_FILES);
  } else if (parents.length === 1) {
    files = await gitPathsBounded(rootDirectory, ["diff-tree", "--no-commit-id", "--name-only", "--no-renames", "--ignore-submodules=none", "-r", "-z", sha], MAX_TASK_ATTRIBUTION_FILES);
  } else {
    const parentPaths = await Promise.all(parents.map((parent) => gitPathsBounded(rootDirectory, [
      "diff", "--name-only", "--no-renames", "--ignore-submodules=none", "-z", parent, sha,
    ], MAX_TASK_ATTRIBUTION_FILES)));
    files = [...new Set(parentPaths.flat().map(normalizeGitPath))].sort();
  }
  if (files.length > MAX_TASK_ATTRIBUTION_FILES) {
    throw new Error(`Commit ${shortenSha(sha)} exceeds the ${MAX_TASK_ATTRIBUTION_FILES}-file attribution limit.`);
  }
  const normalizedFiles = [...new Set(files.map(normalizeGitPath))].sort();
  if (parents.length < 2) {
    return { sha, parents: [...parents], files: normalizedFiles };
  }

  const mergeResolutionFiles: string[] = [];
  const inheritedFrom = new Set<string>();
  const mergeBaseSha = mergeBase;
  if (!mergeBaseSha) throw new Error(`Merge commit ${shortenSha(sha)} has no bounded merge base.`);
  const parentChangedPaths = await Promise.all(parents.map((parent) => gitPathsBounded(rootDirectory, [
    "diff", "--name-only", "--no-renames", "--ignore-submodules=none", "-z", mergeBaseSha, parent,
  ], MAX_TASK_ATTRIBUTION_FILES)));
  const mergePaths = [...new Set([
    ...normalizedFiles,
    ...parentChangedPaths.flat().map(normalizeGitPath),
  ])].sort();
  if (mergePaths.length > MAX_TASK_ATTRIBUTION_FILES) {
    throw new Error(`Merge commit ${shortenSha(sha)} exceeds the ${MAX_TASK_ATTRIBUTION_FILES}-file attribution limit.`);
  }
  const batches = mergeTreeBatches(mergePaths);
  const resultEntries = await mergeTreeEntries(rootDirectory, sha, batches);
  const baseEntries = await mergeTreeEntries(rootDirectory, mergeBaseSha, batches);
  const parentEntries = await Promise.all(parents.map(parent => mergeTreeEntries(rootDirectory, parent, batches)));
  for (const path of mergePaths) {
    const attribution = resolveMergePathAttribution(
      resultEntries.get(path) ?? "unreadable",
      baseEntries.get(path) ?? "unreadable",
      parentEntries.map(entries => entries.get(path) ?? "unreadable"),
      parents,
    );
    if (attribution.mergeResolution) {
      mergeResolutionFiles.push(path);
      continue;
    }
    for (const parent of attribution.inheritedFrom) inheritedFrom.add(parent);
  }
  return {
    sha,
    parents: [...parents],
    files: mergePaths,
    ...(mergeResolutionFiles.length > 0 ? { mergeResolutionFiles: mergeResolutionFiles.sort() } : {}),
    ...(inheritedFrom.size > 0 ? { inheritedFrom: [...inheritedFrom].sort() } : {}),
  };
}

async function listGitDagCommits(
  rootDirectory: string,
  fromSha: string,
  toSha: string,
): Promise<{ commits?: GitCommitNode[]; diagnostic?: string }> {
  if (fromSha === toSha) return { commits: [] };
  let ancestryPathLines: string[];
  try {
    await gitOutput(rootDirectory, ["merge-base", "--is-ancestor", fromSha, toSha]);
    ancestryPathLines = (await gitOutput(rootDirectory, [
      "rev-list",
      "--topo-order",
      "--ancestry-path",
      `--max-count=${MAX_TASK_ATTRIBUTION_COMMITS + 1}`,
      "--parents",
      `${fromSha}..${toSha}`,
    ])).split(/\r?\n/).filter((line) => line.length > 0);
  } catch (error: unknown) {
    return { diagnostic: `Git comparison failed while proving history from ${shortenSha(fromSha)} to ${shortenSha(toSha)} (${error instanceof Error ? error.message : String(error)}).` };
  }
  if (ancestryPathLines.length > MAX_TASK_ATTRIBUTION_COMMITS) {
    return { diagnostic: `Git commit range exceeds the ${MAX_TASK_ATTRIBUTION_COMMITS}-commit attribution limit.` };
  }
  if (!ancestryPathLines.some((line) => line.split(" ")[0] === toSha)) {
    return {
      diagnostic: `Git comparison failed: history from ${shortenSha(fromSha)} to ${shortenSha(toSha)} is not a proven descendant chain within the bounded attribution graph.`,
    };
  }

  let lines: string[];
  try {
    lines = (await gitOutput(rootDirectory, ["rev-list", "--reverse", "--topo-order", `--max-count=${MAX_TASK_ATTRIBUTION_COMMITS + 1}`, "--parents", `${fromSha}..${toSha}`]))
      .split(/\r?\n/)
      .filter((line) => line.length > 0);
  } catch (error: unknown) {
    return { diagnostic: `Git commit range is unreadable (${error instanceof Error ? error.message : String(error)}).` };
  }
  if (lines.length > MAX_TASK_ATTRIBUTION_COMMITS) {
    return { diagnostic: `Git commit range exceeds the ${MAX_TASK_ATTRIBUTION_COMMITS}-commit attribution limit.` };
  }

  const commits: GitCommitNode[] = [];
  for (const line of lines) {
    const [sha, ...parents] = line.split(" ");
    if (!sha || parents.length === 0 || parents.length > 2) {
      return {
        diagnostic: `Unsupported Git DAG node ${shortenSha(sha)} between ${shortenSha(fromSha)} and ${shortenSha(toSha)}; octopus/root traversal is outside the bounded attribution contract.`,
      };
    }
    try {
      commits.push(await readGitCommitNode(rootDirectory, sha, parents));
    } catch (error: unknown) {
      return {
        diagnostic: `Changed paths for commit ${shortenSha(sha)} are unreadable (${error instanceof Error ? error.message : String(error)}).`,
      };
    }
  }
  const commitIndexBySha = new Map(commits.map((commit, index) => [commit.sha, index]));
  for (const [index, commit] of commits.entries()) {
    for (const parent of commit.parents) {
      const parentIndex = commitIndexBySha.get(parent);
      if (parentIndex !== undefined && parentIndex >= index) {
        return { diagnostic: `Git DAG ordering is not parent-before-child at ${shortenSha(commit.sha)} (${shortenSha(parent)}); scope fails closed.` };
      }
    }
  }
  if (!commits.some((commit) => commit.sha === toSha)) {
    return { diagnostic: `Git did not produce a complete DAG ending at ${shortenSha(toSha)}.` };
  }
  return { commits };
}

export function sameEvidenceCandidate(
  left: TaskEvidenceRecord["subject"],
  right: TaskEvidenceRecord["subject"],
): boolean {
  return left.taskId === right.taskId
    && left.repository === right.repository
    && left.baselineId === right.baselineId
    && left.candidateId === right.candidateId
    && left.worktreeId === right.worktreeId;
}

export function taskContractSnapshot(task: ProjectTask): string {
  // Notes are narrative lifecycle context. They may be added while a task is
  // completed without changing the material contract used for scope proof.
  return renderTaskMarkdown({ ...task, state: "doing", owner: "none", notes: [] });
}

export function parseTaskContractSnapshot(snapshot: string): ProjectTask {
  if (snapshot.length > MAX_TASK_CONTRACT_UNITS) {
    throw new Error("Task contract snapshot exceeds the 100000-character safety bound.");
  }
  const task = parseTaskMarkdown(snapshot.replace(/^State: doing$/m, "State: todo"));
  if (taskContractSnapshot(task) !== snapshot) {
    throw new Error("Task contract snapshot is not in canonical material-contract form.");
  }
  return task;
}

function comparableTaskContract(task: ProjectTask): string {
  return taskContractSnapshot(task);
}

export function taskContractHash(task: ProjectTask): string {
  return hashCandidatePart(taskContractSnapshot(task));
}

export interface TaskContractPinAssessment {
  mismatch?: string;
  diagnostic?: string;
}

/**
 * Compare the current material task contract with the authoritative claim or
 * latest epoch. A proven mismatch requires an explicit operator-authorized
 * amendment epoch; an unprovable legacy baseline stays recoverable with a
 * diagnostic instead of blocking every historical task forever.
 */
export async function assessTaskContractPin(
  rootDirectory: string,
  task: ProjectTask,
  baseline: TaskClaimBaseline | undefined,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<TaskContractPinAssessment> {
  if (!baseline) return {};
  const currentHash = taskContractHash(task);
  const expectedHash = baseline.taskContractHash
    ?? (baseline.taskContractSnapshot ? hashCandidatePart(baseline.taskContractSnapshot) : undefined);
  if (expectedHash) {
    if (expectedHash === currentHash) return {};
    return {
      mismatch: "Task contract changed since the authoritative claim or latest epoch; start an operator-approved amendment epoch before verifying or completing this task.",
    };
  }
  if (baseline.repository === "git" && baseline.headSha && baseline.taskFile) {
    try {
      const historicalMarkdown = await gitOutput(rootDirectory, ["show", `${baseline.headSha}:${baseline.taskFile}`], diagnosticSnapshot);
      const historicalHash = taskContractHash(parseTaskMarkdown(historicalMarkdown));
      if (historicalHash === currentHash) return {};
      return {
        mismatch: "Task contract changed since the authoritative Git claim baseline; start an operator-approved amendment epoch before verifying or completing this task.",
      };
    } catch {
      return {
        diagnostic: "Task contract pinning is unavailable for this legacy baseline because its historical contract cannot be read; claim the task with current metadata before relying on new evidence.",
      };
    }
  }
  return {
    diagnostic: "Task contract pinning is unavailable for this legacy baseline; claim the task with current metadata before relying on new evidence.",
  };
}

export async function recordTaskOutcome(options: {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  owner: string;
  outcome: TaskOutcome;
  evidenceIds: readonly string[];
  summary?: string;
}): Promise<TaskEvidenceRecord> {
  return withLifecycleAdmission(options.rootDirectory, () =>
    withCommonTaskLock(options.rootDirectory, options.taskId, "task outcome", () =>
      recordTaskOutcomeAdmitted(options)));
}

async function recordTaskOutcomeAdmitted(options: {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  owner: string;
  outcome: TaskOutcome;
  evidenceIds: readonly string[];
  summary?: string;
}): Promise<TaskEvidenceRecord> {
  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  const owner = await requireAgent(options.rootDirectory, options.owner);
  if (task.state !== "doing" && task.state !== "review") {
    throw new Error(`Task ${task.id} is ${task.state}; outcome evidence can only be recorded while doing or review.`);
  }
  if (task.owner !== owner.id) {
    throw new Error(`Task ${task.id} is owned by ${task.owner}, not ${owner.id}; only the task owner can record outcome evidence.`);
  }
  if (!task.outcome) throw new Error(`Task ${task.id} does not declare an Outcome section.`);
  const outcome = parseTaskOutcome(options.outcome);
  if (task.outcome !== outcome) {
    throw new Error(`Task ${task.id} declares outcome ${task.outcome}; recorded result ${outcome} does not match.`);
  }
  if (options.evidenceIds.length === 0) throw new Error("Outcome recording requires at least one accepted evidence id.");
  if (new Set(options.evidenceIds).size !== options.evidenceIds.length) {
    throw new Error("Outcome evidence ids must be unique.");
  }
  if (options.summary !== undefined && (/[\r\n]/.test(options.summary) || options.summary.length > TASK_EVIDENCE_SUMMARY_MAX_LENGTH)) {
    throw new Error(`--summary must be single-line and at most ${TASK_EVIDENCE_SUMMARY_MAX_LENGTH} characters.`);
  }
  const candidate = await captureTaskCompletionCandidate({
    rootDirectory: options.rootDirectory,
    taskDirectory: options.taskDirectory,
    taskId: task.id,
  });
  const scopeEligible = candidate.comparisonKnown
    && candidate.scope.outOfScopeFiles.length === 0
    && candidate.scope.forbiddenTouchedFiles.length === 0;
  const attributionApproved = !scopeEligible && (await currentTaskAttributionApproval({
    rootDirectory: options.rootDirectory,
    task,
    baseline: candidate.baseline,
    subject: candidate.subject,
    changedFiles: candidate.changedFiles,
    outOfScopeFiles: candidate.scope.outOfScopeFiles,
    forbiddenTouchedFiles: candidate.scope.forbiddenTouchedFiles,
  }))?.valid === true;
  if (!scopeEligible && !attributionApproved) {
    throw new Error(`Task ${task.id} has an unproven or out-of-scope candidate; outcome evidence must bind an accepted candidate.`);
  }
  const records = await readTaskEvidence(options.rootDirectory, task.id);
  const registeredAgents = new Set((await listAgents(options.rootDirectory)).map((agent) => agent.id));
  const selected = options.evidenceIds.map((id) => {
    const record = records.find((entry) => entry.id === id);
    if (!record) throw new Error(`Unknown evidence id for outcome: ${id}.`);
    if (record.taskId !== task.id) throw new Error(`Outcome evidence ${id} belongs to another task.`);
    if (record.result !== "pass") throw new Error(`Outcome evidence ${id} is not a passing record.`);
    if (record.gateEligible !== true || !registeredAgents.has(record.agent)) {
      throw new Error(`Outcome evidence ${id} is not gate-eligible accepted evidence.`);
    }
    if (record.type === "outcome" || record.type === "completion" || record.type === "human-decision") {
      throw new Error(`Outcome evidence ${id} cannot cite ${record.type} records.`);
    }
    if (compareTaskEvidenceFreshness(record, candidate.subject).freshness !== "current") {
      throw new Error(`Outcome evidence ${id} is not current for the evaluated candidate.`);
    }
    return record.id;
  });
  const currentOutcomes = records.filter((record) => (
    record.type === "outcome"
    && compareTaskEvidenceFreshness(record, candidate.subject).freshness === "current"
  ));
  if (currentOutcomes.length > 0) {
    const conflict = currentOutcomes.find((record) => record.outcome !== task.outcome);
    if (conflict) {
      throw new Error(`Conflicting outcome evidence ${conflict.id} records ${conflict.outcome ?? "unknown"}; task ${task.id} declares ${task.outcome}.`);
    }
    throw new Error(`A current outcome is already recorded for task ${task.id}: ${currentOutcomes[0]!.id}.`);
  }
  const final = await loadTaskFile(taskPath);
  if (final.task.owner !== owner.id || (final.task.state !== "doing" && final.task.state !== "review")
    || final.task.outcome !== outcome) {
    throw new Error(`Task ${task.id} changed while recording outcome evidence.`);
  }
  return appendTaskEvidence(options.rootDirectory, {
    taskId: task.id,
    runId: `outcome-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    agent: owner.id,
    gateEligible: true,
    type: "outcome",
    result: "pass",
    outcome,
    evidenceSet: selected,
    subject: candidate.subject,
    ...(options.summary ? { summary: options.summary } : {}),
  });
}

export async function previewTaskContractAmendment(options: {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  actor: string;
  reason: string;
  priorSnapshot?: string;
}): Promise<TaskContractAmendmentPreview> {
  const taskPath = await findTaskFile(options.rootDirectory, options.taskId, options.taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  if (task.state !== "doing" && task.state !== "review") {
    throw new Error(`Task ${task.id} is ${task.state}; contract amendment preview requires an active task.`);
  }
  const actor = options.actor.replace(/\s+/g, " ").trim();
  if (!actor || actor.length > 120) throw new Error("Amendment preview requires an explicit actor of 1-120 characters.");
  if (actor === task.owner) throw new Error("Task-contract amendment actor must differ from the recording task owner.");
  const reason = options.reason.replace(/\s+/g, " ").trim();
  if (!reason || reason.length > 2048) throw new Error("Amendment preview requires a reason of 1-2048 characters.");
  const predecessor = await readTaskBaseline(options.rootDirectory, task.id);
  if (!predecessor) throw new Error(`Task ${task.id} has no claim baseline to amend.`);
  const baselineContractHash = predecessor.taskContractHash;
  if (!baselineContractHash) {
    if (!predecessor.headSha) throw new Error("Legacy baseline has no contract hash or Git anchor; amendment preview fails closed.");
  }
  let historicalSnapshot: string | undefined;
  if (!predecessor.taskContractSnapshot && predecessor.headSha) {
    let historicalMarkdown: string | undefined;
    try {
      historicalMarkdown = await gitOutput(
        options.rootDirectory,
        ["show", `${predecessor.headSha}:${predecessor.taskFile}`],
      );
    } catch {
      if (!options.priorSnapshot) {
        throw new Error("Legacy task contract at the predecessor Git baseline is unreadable; provide a prior snapshot whose hash matches the claim or fail closed.");
      }
    }
    if (historicalMarkdown !== undefined) {
      const historical = parseTaskMarkdown(historicalMarkdown);
      historicalSnapshot = taskContractSnapshot(historical);
      const historicalHash = taskContractHash(historical);
      if (baselineContractHash && historicalHash !== baselineContractHash) {
        throw new Error("Git task contract does not match the contract hash stored in the predecessor baseline; amendment preview fails closed.");
      }
    }
  }
  const sourceSnapshot = options.priorSnapshot ?? predecessor.taskContractSnapshot ?? historicalSnapshot;
  if (!sourceSnapshot) {
    throw new Error("No immutable prior snapshot is stored; provide --prior-snapshot and bind it to the original contract hash.");
  }
  let fromSnapshot: string;
  try {
    fromSnapshot = taskContractSnapshot(parseTaskContractSnapshot(sourceSnapshot));
  } catch (error: unknown) {
    throw new Error(`Prior contract snapshot is not valid task Markdown: ${error instanceof Error ? error.message : String(error)}`);
  }
  const fromContractHash = hashCandidatePart(fromSnapshot);
  if (baselineContractHash && baselineContractHash !== fromContractHash) {
    throw new Error("Prior snapshot does not match the immutable predecessor contract hash.");
  }
  if (predecessor.taskContractSnapshot && fromSnapshot !== predecessor.taskContractSnapshot) {
    throw new Error("Supplied prior snapshot differs from the immutable claim/epoch snapshot.");
  }
  const toSnapshot = taskContractSnapshot(task);
  const toContractHash = hashCandidatePart(toSnapshot);
  if (fromContractHash === toContractHash) {
    throw new Error("Task contract has no material change; amendment preview is unnecessary.");
  }
  const diffSha256 = hashCandidatePart({ fromSnapshot, toSnapshot });
  return {
    taskId: task.id,
    taskFile: predecessor.taskFile,
    baselineId: predecessor.baselineId,
    actor,
    reason,
    fromContractHash,
    toContractHash,
    fromSnapshot,
    toSnapshot,
    diffSha256,
    approvalDigest: taskContractAmendmentApprovalDigest({
      taskId: task.id,
      taskFile: predecessor.taskFile,
      baselineId: predecessor.baselineId,
      fromContractHash,
      toContractHash,
      diffSha256,
      actor,
      reason,
    }),
  };
}

async function gitFileFingerprint(
  rootDirectory: string,
  revision: string,
  path: string,
): Promise<string> {
  try {
    const result = await observedExecFile("git", lifecycleGitArgs(["show", `${revision}:${path}`]), {
      cwd: rootDirectory, env: lifecycleGitEnvironment(),
      encoding: "buffer",
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    return createHash("sha256").update(result.stdout as unknown as Buffer).digest("hex");
  } catch {
    try {
      const treePaths = await gitPaths(rootDirectory, ["ls-tree", "-r", "--name-only", "-z", revision, "--", path]);
      return treePaths.includes(path) ? "unreadable" : "missing";
    } catch {
      return "unreadable";
    }
  }
}

async function gitRevisionBlob(
  rootDirectory: string,
  revision: string,
  path: string,
): Promise<Buffer | undefined> {
  try {
    const result = await observedExecFile("git", lifecycleGitArgs(["show", `${revision}:${path}`]), {
      cwd: rootDirectory, env: lifecycleGitEnvironment(),
      encoding: "buffer",
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    return result.stdout as unknown as Buffer;
  } catch {
    return undefined;
  }
}

async function gitTreeEntryFingerprint(
  rootDirectory: string,
  revision: string,
  path: string,
): Promise<string> {
  try {
    const result = await observedExecFile("git", lifecycleGitArgs(["ls-tree", "-z", revision, "--", `:(literal)${path}`]), {
      cwd: rootDirectory, env: lifecycleGitEnvironment(),
      encoding: "buffer",
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    const output = result.stdout as unknown as Buffer;
    let start = 0;
    for (let index = 0; index < output.length; index += 1) {
      if (output[index] !== 0) continue;
      const record = output.subarray(start, index);
      const separator = record.indexOf(9);
      if (separator < 0) return "unreadable";
      const entryPath = record.subarray(separator + 1).toString("utf8");
      if (!Buffer.from(entryPath, "utf8").equals(record.subarray(separator + 1))) return "unreadable";
      if (entryPath === path) return `entry:${record.subarray(0, separator).toString("utf8")}`;
      start = index + 1;
    }
    if (start !== output.length) return "unreadable";
    return "missing";
  } catch {
    return "unreadable";
  }
}

export function resolveMergePathAttribution(
  resultFingerprint: string,
  baseFingerprint: string,
  parentFingerprints: readonly string[],
  parents: readonly string[],
): { mergeResolution: boolean; inheritedFrom: string[] } {
  const changedParents = parentFingerprints.filter((fingerprint) => fingerprint !== baseFingerprint);
  const resultMatchesParent = parentFingerprints
    .map((fingerprint, index) => fingerprint === resultFingerprint ? parents[index] : undefined)
    .filter((parent): parent is string => parent !== undefined);
  if (
    resultFingerprint === "unreadable"
    || baseFingerprint === "unreadable"
    || parentFingerprints.some((fingerprint) => fingerprint === "unreadable")
    || changedParents.length === parents.length
    || resultMatchesParent.length === 0
    || (changedParents.length === 1 && resultFingerprint !== changedParents[0])
  ) {
    return { mergeResolution: true, inheritedFrom: [] };
  }
  return { mergeResolution: false, inheritedFrom: resultMatchesParent };
}

export interface TaskPredecessorDagEdgeChange {
  path: string;
  status: string;
  beforeMode: string;
  afterMode: string;
  beforeObject: string;
  afterObject: string;
}

export interface TaskPredecessorDagNode {
  sha: string;
  parents: string[];
  edges: Array<{ parent: string; changes: TaskPredecessorDagEdgeChange[] }>;
  mergeBase?: string;
  parentNetChangesFromBase?: Array<{ parent: string; changes: TaskPredecessorDagEdgeChange[] }>;
  bothParentNetChangedPaths: string[];
  novelMergePaths: string[];
}

/**
 * Read-only graph inspection. This does not prove task ownership, validate a
 * claim, or authorize an epoch. The target is explicit and never follows HEAD.
 */
export async function inspectTaskPredecessorDag(
  rootDirectory: string,
  anchor: string,
  target: string,
): Promise<{ protocol: "apk-predecessor-dag-inspection-v1"; anchor: string; target: string; ownership: "unproven"; nodes: TaskPredecessorDagNode[]; digest: string }> {
  const isObjectId = (value: string): boolean => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
  if (!isObjectId(anchor) || !isObjectId(target) || anchor.length !== target.length) {
    throw new Error("Predecessor DAG inspection requires full lowercase commit object IDs of the same format.");
  }
  if (process.env.GIT_GRAFT_FILE || process.env.GIT_SHALLOW_FILE) throw new Error("Predecessor DAG inspection refuses configured Git graft or shallow overrides.");
  const deadline = performance.now() + 30000;
  let commandCount = 0;
  let outputBytes = 0;
  const run = async (args: readonly string[]): Promise<Buffer> => {
    commandCount += 1;
    const remaining = Math.floor(deadline - performance.now());
    if (commandCount > 4096 || remaining <= 0) throw new Error("Predecessor DAG inspection exceeded its aggregate work limit.");
    const result = await observedExecFile("git", lifecycleGitArgs(args), {
      cwd: rootDirectory,
      env: lifecycleGitEnvironment(),
      encoding: "buffer",
      maxBuffer: 8 * 1024 * 1024,
      timeout: remaining,
      windowsHide: true,
    });
    const output = result.stdout as unknown as Buffer;
    outputBytes += output.length + (result.stderr as unknown as Buffer).length;
    if (outputBytes > 32 * 1024 * 1024) throw new Error("Predecessor DAG inspection exceeded its aggregate output limit.");
    return output;
  };
  const gitText = async (args: readonly string[]): Promise<string> => (await run(args)).toString("utf8").trim();
  const validateRepository = (): Promise<void> => requireCompleteGitHistory(rootDirectory);
  await validateRepository();
  const requiredObjects = new Map<string, "blob" | "tree">();
  for (const sha of [anchor, target]) {
    if (await gitText(["rev-parse", "--verify", `${sha}^{commit}`]) !== sha) {
      throw new Error(`Predecessor DAG object ${shortenSha(sha)} is not the requested commit.`);
    }
    const tree = await gitText(["rev-parse", "--verify", `${sha}^{tree}`]);
    if (!isObjectId(tree) || tree.length !== sha.length) throw new Error("Predecessor DAG endpoint tree is unreadable.");
    requiredObjects.set(tree, "tree");
  }
  // Bound the complete target ancestry, not just the emitted interval: merge
  // bases and boundary checks may need ancestors older than the epoch anchor.
  const targetAncestors = (await gitText(["rev-list", `--max-count=${MAX_TASK_EPOCH_COMMITS + 1}`, target])).split(/\r?\n/).filter(Boolean);
  if (targetAncestors.length > MAX_TASK_EPOCH_COMMITS) throw new Error("Predecessor DAG exceeds the bounded total ancestry limit.");
  if (targetAncestors.some((sha) => !isObjectId(sha) || sha.length !== target.length) || new Set(targetAncestors).size !== targetAncestors.length) {
    throw new Error("Predecessor DAG total ancestry contains malformed or duplicate objects.");
  }
  try {
    await run(["merge-base", "--is-ancestor", anchor, target]);
  } catch {
    throw new Error("Predecessor DAG anchor is not a proven ancestor of the target.");
  }
  const lines = anchor === target ? [] : (await gitText([
    "rev-list", "--reverse", "--topo-order", `--max-count=${MAX_TASK_EPOCH_COMMITS + 1}`, "--parents", `${anchor}..${target}`,
  ])).split(/\r?\n/).filter(Boolean);
  if (lines.length > MAX_TASK_EPOCH_COMMITS) throw new Error("Predecessor DAG exceeds the bounded commit limit.");
  const rawNodes = lines.map((line) => {
    const [sha, ...parents] = line.split(" ");
    if (!sha || !isObjectId(sha) || parents.length < 1 || parents.length > 2
      || parents.some((parent) => !isObjectId(parent) || parent.length !== sha.length)
      || new Set(parents).size !== parents.length) {
      throw new Error("Predecessor DAG contains an unsupported or malformed commit node.");
    }
    return { sha, parents };
  });
  if (rawNodes.filter(({ parents }) => parents.length === 2).length > 128) {
    throw new Error("Predecessor DAG exceeds the bounded merge count.");
  }
  const indexes = new Map(rawNodes.map((node, index) => [node.sha, index]));
  if (indexes.size !== rawNodes.length || (anchor !== target && !indexes.has(target))) {
    throw new Error("Predecessor DAG is incomplete or contains duplicate commits.");
  }
  const validatedBoundary = new Set<string>([anchor]);
  for (const [index, node] of rawNodes.entries()) {
    for (const parent of node.parents) {
      const parentIndex = indexes.get(parent);
      if (parentIndex !== undefined) {
        if (parentIndex >= index) throw new Error("Predecessor DAG is not in parent-before-child order.");
      } else if (!validatedBoundary.has(parent)) {
        try {
          await run(["merge-base", "--is-ancestor", parent, anchor]);
        } catch {
          throw new Error(`Predecessor DAG boundary ${shortenSha(parent)} is not a proven ancestor of the anchor.`);
        }
        validatedBoundary.add(parent);
      }
    }
  }
  let totalChanges = 0;
  const inspectEdge = async (parent: string, sha: string): Promise<TaskPredecessorDagEdgeChange[]> => {
    const output = await run(["diff-tree", "--no-commit-id", "--raw", "--no-abbrev", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-r", "-z", parent, sha]);
    const fields: Buffer[] = [];
    let start = 0;
    for (let index = 0; index < output.length; index += 1) {
      if (output[index] !== 0) continue;
      fields.push(output.subarray(start, index));
      start = index + 1;
    }
    if (start !== output.length || fields.length % 2 !== 0) throw new Error("Predecessor DAG raw Git output is malformed.");
    const changes: TaskPredecessorDagEdgeChange[] = [];
    for (let index = 0; index < fields.length; index += 2) {
      const metadata = fields[index]!.toString("ascii");
      const match = /^:(\d{6}) (\d{6}) ([a-f0-9]+) ([a-f0-9]+) ([ADMT])$/.exec(metadata);
      const bytes = fields[index + 1]!;
      const path = bytes.toString("utf8");
      if (!match || !path || !Buffer.from(path, "utf8").equals(bytes)
        || normalizeGitPath(path) !== path || match[3]!.length !== anchor.length || match[4]!.length !== anchor.length) {
        throw new Error("Predecessor DAG contains an unsupported raw change or path.");
      }
      for (const [mode, objectId] of [[match[1]!, match[3]!], [match[2]!, match[4]!]]) {
        if (mode === "000000" && /^0+$/.test(objectId)) continue;
        if (["100644", "100755", "120000"].includes(mode) && !/^0+$/.test(objectId)) {
          if (requiredObjects.get(objectId) === "tree") throw new Error("Predecessor DAG object has conflicting types.");
          requiredObjects.set(objectId, "blob");
        } else if (mode !== "160000" || /^0+$/.test(objectId)) {
          throw new Error("Predecessor DAG contains an unsupported or malformed Git tree entry.");
        }
      }
      changes.push({ path, status: match[5]!, beforeMode: match[1]!, afterMode: match[2]!, beforeObject: match[3]!, afterObject: match[4]! });
    }
    changes.sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
    totalChanges += changes.length;
    if (changes.length > MAX_TASK_ATTRIBUTION_FILES || totalChanges > 16384) throw new Error("Predecessor DAG exceeds the bounded changed-path limit.");
    return changes;
  };
  const nodes: TaskPredecessorDagNode[] = [];
  for (const node of rawNodes) {
    const edges: TaskPredecessorDagNode["edges"] = [];
    for (const parent of node.parents) {
      edges.push({ parent, changes: await inspectEdge(parent, node.sha) });
    }
    let mergeBase: string | undefined;
    let parentNetChangesFromBase: TaskPredecessorDagNode["parentNetChangesFromBase"];
    let bothParentNetChangedPaths: string[] = [];
    let novelMergePaths: string[] = [];
    if (node.parents.length === 2) {
      const ancestors = (await gitText(["rev-list", `--max-count=${MAX_TASK_EPOCH_COMMITS + 1}`, ...node.parents])).split(/\r?\n/).filter(Boolean);
      if (ancestors.length > MAX_TASK_EPOCH_COMMITS) throw new Error("Predecessor DAG merge-base search exceeds the bounded ancestry limit.");
      const bases = (await gitText(["merge-base", "--all", ...node.parents])).split(/\r?\n/).filter(Boolean);
      if (bases.length !== 1 || !isObjectId(bases[0]!)) throw new Error("Predecessor DAG merge has no unique merge base.");
      mergeBase = bases[0];
      parentNetChangesFromBase = [
        { parent: node.parents[0]!, changes: await inspectEdge(mergeBase!, node.parents[0]!) },
        { parent: node.parents[1]!, changes: await inspectEdge(mergeBase!, node.parents[1]!) },
      ];
      const secondBranchPaths = new Set(parentNetChangesFromBase[1]!.changes.map(({ path }) => path));
      bothParentNetChangedPaths = parentNetChangesFromBase[0]!.changes.map(({ path }) => path).filter((path) => secondBranchPaths.has(path)).sort();
      const secondPaths = new Set(edges[1]!.changes.map(({ path }) => path));
      novelMergePaths = edges[0]!.changes.map(({ path }) => path).filter((path) => secondPaths.has(path)).sort();
    }
    nodes.push({ sha: node.sha, parents: node.parents, edges, ...(mergeBase ? { mergeBase, parentNetChangesFromBase } : {}), bothParentNetChangedPaths, novelMergePaths });
  }
  if (requiredObjects.size > 0) {
    commandCount += 1;
    const remaining = Math.floor(deadline - performance.now());
    if (commandCount > 4096 || remaining <= 0) throw new Error("Predecessor DAG inspection exceeded its aggregate work limit.");
    const objectIds = [...requiredObjects.keys()].sort();
    const output = await new Promise<string>((resolveOutput, rejectOutput) => {
      const child = spawn("git", lifecycleGitArgs(["cat-file", "--batch-check=%(objectname) %(objecttype)"]), {
        cwd: rootDirectory,
        env: lifecycleGitEnvironment(),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      const chunks: Buffer[] = [];
      let bytes = 0;
      let timedOut = false;
      let overflow = false;
      const timeout = setTimeout(() => { timedOut = true; child.kill(); }, remaining);
      child.stdout.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > 8 * 1024 * 1024) { overflow = true; child.kill(); }
        else chunks.push(chunk);
      });
      child.stderr.on("data", (chunk: Buffer) => { bytes += chunk.length; if (bytes > 8 * 1024 * 1024) { overflow = true; child.kill(); } });
      child.stdin.on("error", () => { /* close/error below reports the failed batch */ });
      child.once("error", (error) => { clearTimeout(timeout); rejectOutput(error); });
      child.once("close", (code) => {
        clearTimeout(timeout);
        outputBytes += bytes;
        if (timedOut || overflow || outputBytes > 32 * 1024 * 1024 || code !== 0) {
          rejectOutput(new Error("Predecessor DAG object validation failed or exceeded its aggregate limit."));
        } else {
          resolveOutput(Buffer.concat(chunks).toString("utf8"));
        }
      });
      child.stdin.end(`${objectIds.join("\n")}\n`);
    });
    const lines = output.trim().split(/\r?\n/);
    if (lines.length !== objectIds.length || lines.some((line, index) => line !== `${objectIds[index]} ${requiredObjects.get(objectIds[index]!)}`)) {
      throw new Error("Predecessor DAG contains a missing or invalid endpoint tree or changed object.");
    }
  }
  await validateRepository();
  nodes.sort((left, right) => left.sha < right.sha ? -1 : left.sha > right.sha ? 1 : 0);
  const protocol = "apk-predecessor-dag-inspection-v1";
  return { protocol, anchor, target, ownership: "unproven", nodes, digest: `dag:${hashCandidatePart({ protocol, anchor, target, nodes })}` };
}

async function resolveTaskCandidateCommit(
  rootDirectory: string,
  taskFiles: readonly ProjectTaskFile[],
  baselineRecords: readonly TaskClaimBaseline[],
  evidenceRecords: readonly TaskEvidenceRecord[],
  runEvents: Awaited<ReturnType<typeof readAuthoritativeRunLog>>,
  trails: ReadonlySet<string>,
  activeTaskId: string,
  commit: GitCommitNode,
  requireCommittedCandidate = false,
): Promise<ResolvedTaskCommitProof | undefined> {
  if (commit.parents.length !== 1) return undefined;
  const parentSha = commit.parents[0];
  const matches: ResolvedTaskCommitProof[] = [];

  for (const taskFile of taskFiles) {
    const task = taskFile.task;
    if (task.id === activeTaskId || task.state !== "done") continue;
    const relativeTaskFile = normalizeRepoPath(relative(rootDirectory, taskFile.path));
    const taskBaselines = baselineRecords.filter((record) => record.taskId === task.id);
    // The caller may prove the current task's merged epoch. Foreign tasks with
    // merged epochs need a separate replay before their evidence can exclude paths.
    if (taskBaselines.some(({ mergedPredecessorDigest }) => mergedPredecessorDigest)) continue;
    const authoritative = [...taskBaselines]
      .filter((record) => (
        record.repository === "git"
        && record.headSha === parentSha
        && ((record.phase ?? "claim") === "claim" || record.phase === "epoch")
      ))
      .at(-1);
    if (
      !authoritative
      || authoritative.repository !== "git"
      || authoritative.taskFile !== relativeTaskFile
    ) continue;

    const taskEvidence = evidenceRecords.filter((record) => record.taskId === task.id);
    const completions = taskEvidence.filter((record) => (
      record.type === "completion"
      && record.result === "pass"
      && record.gateEligible === true
      && record.subject.repository === "git"
      && record.subject.headSha === commit.sha
      && record.subject.baselineId === authoritative.baselineId
      && record.subject.taskId === task.id
    ));
    if (completions.length !== 1) continue;
    const completion = completions[0];
    if (!validForeignCompletionEvidence(task, completion, taskEvidence)
      || !await proveForeignContinuation(rootDirectory, task, completion, taskEvidence, trails)) continue;
    if (requireCommittedCandidate && !(await completionMatchesGitTree(rootDirectory, task, authoritative, completion))) continue;
    const doneEvents = runEvents.filter((event) => (
      event.event === "done"
      && event.outcome === "ok"
      && event.state === "done"
      && event.task === task.id
      && event.runId === completion.runId
      && event.agent === completion.agent
    ));
    if (doneEvents.length !== 1) continue;

    try {
      const baselineContract = parseTaskMarkdown(
        await gitOutput(rootDirectory, ["show", `${parentSha}:${relativeTaskFile}`]),
      );
      const historicalContract = parseTaskMarkdown(
        await gitOutput(rootDirectory, ["show", `${commit.sha}:${relativeTaskFile}`]),
      );
      const candidateContract = comparableTaskContract(historicalContract);
      if (
        comparableTaskContract(baselineContract) !== candidateContract
        || candidateContract !== comparableTaskContract(task)
      ) continue;
    } catch {
      continue;
    }

    const scopeFiles: string[] = [];
    for (const path of commit.files) {
      if (isBookkeepingPath(path, authoritative)) continue;
      const originalFingerprint = authoritative.dirtyFiles[path];
      if (originalFingerprint && originalFingerprint === await gitFileFingerprint(rootDirectory, commit.sha, path)) {
        continue;
      }
      scopeFiles.push(path);
    }
    const scope = verifyTaskFileScope(task, scopeFiles);
    if (scope.outOfScopeFiles.length > 0 || scope.forbiddenTouchedFiles.length > 0) continue;

    matches.push({
      attribution: {
        sha: commit.sha,
        taskId: task.id,
        kind: "task-candidate",
        files: commit.files,
      },
      taskFile: relativeTaskFile,
      completionAgent: completion.agent,
      completionProof: hashCandidatePart({ completion, done: doneEvents[0] }),
      taskBaselineDirtyFiles: authoritative.dirtyFiles,
    });
  }

  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Walk the single-parent commit chain from a task's claim/epoch baseline
 * (exclusive) to its completion-bound final commit (inclusive). Every
 * intermediate commit must be a single-parent node inside the bounded DAG.
 */
function walkSingleParentTaskChain(
  commitBySha: Map<string, GitCommitNode>,
  baseSha: string,
  headSha: string,
): GitCommitNode[] | undefined {
  if (headSha === baseSha) return undefined;
  if (!commitBySha.has(headSha)) return undefined;
  const chain: GitCommitNode[] = [];
  let sha: string | undefined = headSha;
  while (sha !== baseSha) {
    if (!sha) return undefined;
    const node = commitBySha.get(sha);
    if (!node || node.parents.length !== 1) return undefined;
    chain.push(node);
    sha = node.parents[0];
    if (chain.length > MAX_TASK_ATTRIBUTION_COMMITS) return undefined;
  }
  return chain.reverse();
}

async function gitCandidateFingerprint(rootDirectory: string, headSha: string, path: string): Promise<string | undefined> {
  const entry = await gitTreeEntryFingerprint(rootDirectory, headSha, path);
  if (entry === "missing") return entry;
  const mode = /^entry:(100644|100755) blob /.exec(entry)?.[1];
  if (mode) {
    const contentSha256 = await gitFileFingerprint(rootDirectory, headSha, path);
    if (!/^[a-f0-9]{64}$/.test(contentSha256)) return undefined;
    return hashCandidatePart({ type: "file", executable: mode === "100755", contentSha256 });
  }
  // Historical replay must reproduce the live capture shapes from
  // fingerprintChangedFiles exactly (0369): symlinks hash their committed
  // target bytes and gitlinks hash their recorded commit. The committed blob
  // is the canonical replay material; when configured EOL or clean filters
  // make worktree bytes diverge from it, the fingerprints mismatch and the
  // re-proof fails closed instead of re-proving against smudged content.
  if (/^entry:120000 blob /.test(entry)) {
    const blob = await gitRevisionBlob(rootDirectory, headSha, path);
    if (blob === undefined) return undefined;
    return hashCandidatePart({ type: "symlink", targetBase64: blob.toString("base64") });
  }
  const gitlink = /^entry:160000 commit ([0-9a-f]{40}|[0-9a-f]{64})$/.exec(entry);
  if (gitlink) {
    return hashCandidatePart({ type: "nested-repository", commitSha: gitlink[1] });
  }
  return undefined;
}

export interface CompletionGitTreeAssessment {
  matches: boolean;
  changedFiles: string[];
}

async function completionReplayPaths(
  rootDirectory: string,
  baseline: string,
  head: string,
  carry: NonNullable<TaskClaimBaseline["carriedForwardFiles"]>,
): Promise<string[]> {
  const delta = await gitPathsBounded(rootDirectory, [
    "diff", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z", baseline, head,
  ], MAX_TASK_ATTRIBUTION_FILES);
  const paths = [...new Set([...delta.map(normalizeGitPath), ...carry.map(({ path }) => path)])].sort();
  if (paths.length > MAX_TASK_ATTRIBUTION_FILES) throw new Error("Completion replay exceeds the attribution file limit.");
  return paths;
}

/**
 * Historic evidence must describe the committed tree, rather than a dirty
 * candidate at that HEAD. Returns undefined when the committed tree cannot be
 * assessed (unresolvable HEADs, bounded-path limits, or Git errors); callers
 * that need a plain boolean use completionMatchesGitTree.
 */
export async function assessCompletionGitTree(
  rootDirectory: string,
  task: ProjectTask,
  baseline: TaskClaimBaseline,
  evidence: TaskEvidenceRecord,
): Promise<CompletionGitTreeAssessment | undefined> {
  const head = evidence.subject.headSha;
  if (!head || !baseline.headSha) return undefined;
  if (!validCompletionExclusions(evidence)) return { matches: false, changedFiles: [] };
  try {
    const carried = new Set(baseline.carriedForwardFiles?.map(({ path }) => path));
    // Replay the persisted live-capture exclusion set (0362): files excluded by
    // proven other-task attribution at capture time must be subtracted before
    // fingerprinting, or interleaved completions cannot be re-proven.
    const recordedExclusions = new Set(evidence.subject.excludedFiles ?? []);
    const paths = await completionReplayPaths(rootDirectory, baseline.headSha, head, baseline.carriedForwardFiles ?? []);
    const fingerprints: Array<{ path: string; sha256: string }> = [];
    for (const path of paths) {
      if (recordedExclusions.has(path)) continue;
      if (path === "docs/progress.md" || isBookkeepingPath(path, baseline)) continue;
      const sha256 = await gitCandidateFingerprint(rootDirectory, head, path);
      if (!sha256) return undefined;
      if (!carried.has(path) && baseline.dirtyFiles[path] === sha256) continue;
      fingerprints.push({ path, sha256 });
    }
    const changedFiles = fingerprints.map(({ path }) => path);
    const binding = await progressHistoryBinding(rootDirectory, baseline, head, true);
    return {
      matches: evidence.subject.worktreeId === `worktree:${hashCandidatePart({ changedFiles, fingerprints })}`
        && evidence.subject.candidateId === `candidate:${hashCandidatePart({ taskContract: comparableTaskContract(task), changedFiles, fingerprints, ...binding })}`,
      changedFiles,
    };
  } catch {
    return undefined;
  }
}

async function completionMatchesGitTree(
  rootDirectory: string,
  task: ProjectTask,
  baseline: TaskClaimBaseline,
  evidence: TaskEvidenceRecord,
): Promise<boolean> {
  return (await assessCompletionGitTree(rootDirectory, task, baseline, evidence))?.matches ?? false;
}

/** Find another validated completion whose proven chain also contains these source commits. */
async function competingCompletedTaskClaim(
  rootDirectory: string,
  taskId: string,
  sourceNodes: readonly GitCommitNode[],
  sourceBaseline: TaskClaimBaseline,
  baselines: readonly TaskClaimBaseline[],
  evidence: readonly TaskEvidenceRecord[],
  runEvents: Awaited<ReturnType<typeof readAuthoritativeRunLog>>,
  trails: ReadonlySet<string>,
): Promise<string | undefined> {
  const sourceBySha = new Map(sourceNodes.map((node) => [node.sha, node]));
  const completions = evidence.filter((record) => (
    record.type === "completion"
    && record.result === "pass"
    && record.gateEligible === true
    && record.subject.repository === "git"
    && record.subject.taskId === record.taskId
    && record.taskId !== taskId
    && record.subject.headSha
  ));
  if (completions.length > 4096) return "Competing completed-task evidence exceeds the bounded ownership scan; source ownership is ambiguous.";

  for (const completion of completions) {
    const head = completion.subject.headSha!;
    const matchingBaselines = baselines.filter((baseline) => (
      baseline.taskId === completion.taskId
      && baseline.baselineId === completion.subject.baselineId
      && baseline.repository === "git"
      && baseline.headSha
      && baseline.owner === completion.agent
      && ((baseline.phase ?? "claim") === "claim" || baseline.phase === "epoch")
    ));
    if (matchingBaselines.length !== 1) continue;
    const baseline = matchingBaselines[0]!;
    if (!(await gitCommitIsAncestor(rootDirectory, baseline.headSha!, head))) continue;
    const range = await listGitDagCommits(rootDirectory, baseline.headSha!, head);
    if (!range.commits) {
      // The range can exceed bounds or include an unsupported graph. If its
      // endpoints still bracket one of our source commits, do not ignore the
      // completion merely because its own proof is harder to replay.
      const sourceInRange = await Promise.all([...sourceBySha.keys()].map(async (sha) => (
        await gitCommitIsAncestor(rootDirectory, baseline.headSha!, sha)
        && await gitCommitIsAncestor(rootDirectory, sha, head)
      )));
      if (sourceInRange.some(Boolean)) {
        return `Completed task ${completion.taskId} has an unsupported candidate history that may claim shared source ownership.`;
      }
      continue;
    }
    const sharedNodes = range.commits.filter(({ sha }) => sourceBySha.has(sha));
    if (sharedNodes.length === 0) continue;

    let candidateTask: ProjectTask;
    try {
      candidateTask = baseline.taskContractSnapshot
        ? parseTaskContractSnapshot(baseline.taskContractSnapshot)
        : parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${baseline.headSha}:${baseline.taskFile}`]));
      if (candidateTask.id !== completion.taskId) continue;
    } catch {
      return `Cannot establish the contract for completed task ${completion.taskId} sharing source history; ownership is ambiguous.`;
    }
    if (!(await completionMatchesGitTree(rootDirectory, candidateTask, baseline, completion))) continue;

    const doneEvents = runEvents.filter((event) => (
      event.event === "done"
      && event.outcome === "ok"
      && event.state === "done"
      && event.task === completion.taskId
      && event.runId === completion.runId
      && event.agent === completion.agent
    ));
    if (doneEvents.length !== 1) continue;
    const taskEvidence = evidence.filter(({ taskId: id }) => id === completion.taskId);
    // The baseline contract omits lifecycle ownership. The matching baseline
    // and done event above bind the owner used for local automated checks.
    const foreign = { ...candidateTask, owner: completion.agent };
    if (!validForeignCompletionEvidence(foreign, completion, taskEvidence)
      || !await proveForeignContinuation(rootDirectory, foreign, completion, taskEvidence, trails)) {
      return `Completed task ${completion.taskId} has inconsistent evidence on shared source history; ownership is ambiguous.`;
    }
    if (!(await taskChainContractStable(rootDirectory, baseline.taskFile, baseline.headSha!, range.commits, candidateTask))) {
      return `Completed task ${completion.taskId} has an unstable contract on shared source history; ownership is ambiguous.`;
    }

    let candidateScopeValid = true;
    for (const node of range.commits) {
      const scopeFiles: string[] = [];
      for (const path of node.files) {
        if (isBookkeepingPath(path, baseline)) continue;
        const original = baseline.dirtyFiles[path];
        if (original && original === await gitFileFingerprint(rootDirectory, node.sha, path)) continue;
        scopeFiles.push(path);
      }
      const scope = verifyTaskFileScope(candidateTask, scopeFiles);
      if (scope.outOfScopeFiles.length > 0 || scope.forbiddenTouchedFiles.length > 0) {
        candidateScopeValid = false;
        break;
      }
    }
    if (!candidateScopeValid) continue;

    for (const shared of sharedNodes) {
      const ownedSource = sourceBySha.get(shared.sha)!;
      const sharedPaths = shared.files.filter((path) => !isBookkeepingPath(path, sourceBaseline));
      if (sharedPaths.length > 0) {
        return `Completed task ${completion.taskId} also claims source commit ${shortenSha(ownedSource.sha)}; task ownership is ambiguous.`;
      }
    }
  }
  return undefined;
}

/** Recover exact source commits carried through a contract-only owner handoff. */
async function proveCarriedDependencyChain(
  rootDirectory: string,
  task: ProjectTask,
  records: readonly TaskClaimBaseline[],
  completedEpoch: TaskClaimBaseline,
  commits: Map<string, GitCommitNode>,
): Promise<{ initial: TaskClaimBaseline; nodes: GitCommitNode[]; proof: string } | undefined> {
  const boundary = records.indexOf(completedEpoch);
  const predecessor = records.findIndex((record) => record.baselineId === completedEpoch.predecessorBaselineId);
  if (!completedEpoch.contractAmendment || !completedEpoch.headSha || predecessor < 0 || boundary !== predecessor + 3) return undefined;
  const [initial] = records;
  const previous = records[predecessor];
  const released = records[predecessor + 1];
  const reclaimed = records[predecessor + 2];
  if (!initial?.headSha || (initial.phase ?? "claim") !== "claim" || !previous?.taskContractSnapshot
    || !released?.headSha || released.phase !== "release" || reclaimed?.phase !== "claim"
    || released.owner !== initial.owner || reclaimed.owner !== completedEpoch.owner
    || reclaimed.headSha !== completedEpoch.headSha || snapshotDirtyDifference(released, reclaimed)) return undefined;
  const taskFile = completedEpoch.taskFile;
  const relevantRecords = records.slice(0, boundary + 1);
  if (relevantRecords.some((record) => record.taskFile !== taskFile || record.mergedPredecessorDigest)
    || records.slice(1, predecessor + 1).some((record) => record.phase !== "epoch" || record.headSha !== initial.headSha || record.owner !== initial.owner)
    || [released, reclaimed, completedEpoch].some((record) => Object.keys(record.dirtyFiles).some((path) => !isBookkeepingPath(path, record)))) return undefined;

  const contractCommit = commits.get(completedEpoch.headSha);
  const source = walkSingleParentTaskChain(commits, initial.headSha, released.headSha);
  if (!contractCommit || !source || contractCommit.parents.length !== 1 || contractCommit.parents[0] !== released.headSha
    || contractCommit.files.length !== 1 || contractCommit.files[0] !== taskFile
    || source.some((commit) => commit.files.includes(taskFile))) return undefined;
  if (!(await taskChainContractStable(rootDirectory, taskFile, completedEpoch.headSha, [], task))) return undefined;
  const entries = await Promise.all([released.headSha, completedEpoch.headSha].map((sha) => gitTreeEntryFingerprint(rootDirectory, sha, taskFile)));
  if (!entries.every((entry) => entry.startsWith("entry:100644 blob "))) return undefined;

  const carried = new Map(completedEpoch.carriedForwardFiles?.map(({ path, sha256 }) => [path, sha256]));
  const paths = [...new Set(source.flatMap(({ files }) => files))];
  const earlierTask = parseTaskContractSnapshot(previous.taskContractSnapshot);
  for (const scopeTask of [earlierTask, task]) {
    const scope = verifyTaskFileScope(scopeTask, paths);
    if (scope.outOfScopeFiles.length || scope.forbiddenTouchedFiles.length) return undefined;
  }
  for (const path of paths) {
    if (initial.dirtyFiles[path] !== undefined || !carried.has(path)) return undefined;
    const fingerprint = await gitCandidateFingerprint(rootDirectory, completedEpoch.headSha, path);
    if (!fingerprint || fingerprint === "missing" || carried.get(path) !== fingerprint) return undefined;
  }
  return { initial, nodes: [...source, contractCommit], proof: hashCandidatePart(relevantRecords) };
}

/**
 * The chain contract is stable when the task file's normalized contract is
 * identical from its anchor through every chain commit and to the current task
 * file. When the task file is absent at the baseline, the first chain commit
 * must introduce it; a later introduction cannot prove the earlier commit.
 */
async function taskChainContractStable(
  rootDirectory: string,
  taskFile: string,
  baseSha: string,
  chain: readonly GitCommitNode[],
  currentTask: ProjectTask,
): Promise<boolean> {
  const comparableAt = async (revision: string): Promise<string> => {
    try {
      const markdown = await gitOutput(rootDirectory, ["show", `${revision}:${taskFile}`]);
      return comparableTaskContract(parseTaskMarkdown(markdown));
    } catch {
      return "missing";
    }
  };
  let anchor: string;
  const baseContract = await comparableAt(baseSha);
  if (baseContract !== "missing") {
    anchor = baseContract;
  } else {
    const first = chain[0];
    if (!first) return false;
    anchor = await comparableAt(first.sha);
    if (anchor === "missing") return false;
  }
  for (const node of chain) {
    if (await comparableAt(node.sha) !== anchor) return false;
  }
  return anchor === comparableTaskContract(currentTask);
}

async function resolveCompletionBookkeepingCommit(
  rootDirectory: string,
  commit: GitCommitNode,
  proofForCandidate: (sha: string, taskFile: string) => Promise<CompletionBookkeepingCandidate | undefined>,
): Promise<ResolvedTaskCommitProof | undefined> {
  if (commit.parents.length !== 1 || commit.files.length !== 1) return undefined;
  const parentSha = commit.parents[0];
  const candidate = await proofForCandidate(parentSha, commit.files[0]);
  if (!candidate) return undefined;
  try {
    const [beforeEntry, afterEntry] = await Promise.all([parentSha, commit.sha]
      .map((sha) => gitTreeEntryFingerprint(rootDirectory, sha, candidate.taskFile)));
    const beforeMode = /^entry:(100644|100755) blob /.exec(beforeEntry)?.[1];
    if (!beforeMode || !afterEntry.startsWith(`entry:${beforeMode} blob `)) return undefined;
    const before = parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${parentSha}:${candidate.taskFile}`]));
    const after = parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${commit.sha}:${candidate.taskFile}`]));
    if (
      !["todo", "doing", "review"].includes(before.state)
      || after.state !== "done"
      || after.owner !== candidate.completionAgent
      || comparableTaskContract(before) !== comparableTaskContract(after)
    ) return undefined;
    return {
      attribution: {
        sha: commit.sha,
        taskId: candidate.taskId,
        kind: "completion-bookkeeping",
        files: [candidate.taskFile],
      },
      taskFile: candidate.taskFile,
      completionAgent: candidate.completionAgent,
      completionProof: candidate.completionProof,
      taskBaselineDirtyFiles: candidate.taskBaselineDirtyFiles,
    };
  } catch {
    return undefined;
  }
}

function snapshotDirtyDifference(
  before: TaskClaimBaseline,
  after: TaskClaimBaseline,
  materialContractProven = false,
): string | undefined {
  const taskDirectory = normalizeRepoPath(dirname(before.taskFile));
  const isTaskLifecycleFile = (path: string): boolean => (
    taskDirectory !== "."
    && path.startsWith(`${taskDirectory}/`)
    && path.endsWith(".md")
  );
  const beforeFiles = Object.fromEntries(Object.entries(before.dirtyFiles)
    .filter(([path]) => !isBookkeepingPath(path, before) && !isTaskLifecycleFile(path)));
  const afterFiles = Object.fromEntries(Object.entries(after.dirtyFiles)
    .filter(([path]) => !isBookkeepingPath(path, before) && !isTaskLifecycleFile(path)));
  for (const path of [...new Set([...Object.keys(beforeFiles), ...Object.keys(afterFiles)])].sort()) {
    if (beforeFiles[path] !== afterFiles[path]) return path;
  }
  if (materialContractProven) return undefined;
  if (before.taskContractHash && after.taskContractHash) {
    if (before.taskContractHash !== after.taskContractHash) return before.taskFile;
  } else if (before.dirtyFiles[before.taskFile] !== after.dirtyFiles[after.taskFile]) {
    // Legacy baselines did not persist a material-contract hash. A changed
    // task-file fingerprint cannot be classified as narrative lifecycle
    // bookkeeping without the missing contract snapshot.
    return before.taskFile;
  }
  return undefined;
}

// Progress is normally excluded from candidate identity. When ownership
// needs a committed handoff snapshot, even identical final bytes must not
// let an earlier verification or review authorize a different history.
async function progressHistoryBinding(
  rootDirectory: string, baseline: TaskClaimBaseline | undefined, head: string | undefined,
  historical: boolean, snapshot?: TaskDiagnosticSnapshot,
): Promise<{ progressHandoffHead?: string }> {
  const path = "docs/progress.md";
  if (!head || baseline?.phase !== "epoch" || !baseline.carriedForwardFiles?.some(entry => entry.path === path)) return {};
  const history = historical
    ? await readMergedTaskBaselineHistory(rootDirectory, baseline.taskId, snapshot)
    : { complete: true, chains: [await readTaskBaselineHistory(rootDirectory, baseline.taskId, snapshot)] };
  if (!history.complete) throw new Error("Incomplete progress handoff history.");
  const bindings = new Set<boolean>();
  for (const chain of history.chains) {
    const index = chain.findIndex(row => row.baselineId === baseline.baselineId);
    if (index < 0) continue;
    bindings.add(chain.slice(0, index).some((row, i) => row.phase === "block"
      && chain[i + 1]?.phase === "release" && chain[i + 2]?.phase === "claim"
      && row.dirtyFiles[path] !== chain[i + 2].dirtyFiles[path]));
  }
  if (bindings.size !== 1) throw new Error("Missing or ambiguous progress handoff history.");
  return bindings.has(true) ? { progressHandoffHead: head } : {};
}

// The recovered note must be one whole-line insertion, with all original
// bytes preserved. Compare against the handoff tree, never a mutable file.
function singleProgressInsertion(before: Buffer, after: Buffer): boolean {
  if (!before.length || after.length <= before.length || before.includes(0) || after.includes(0)
    || !Buffer.from(after.toString("utf8")).equals(after) || !Buffer.from(before.toString("utf8")).equals(before)) return false;
  let prefix = 0;
  while (prefix < before.length && before[prefix] === after[prefix]) prefix++;
  const offset = prefix === 0 ? 0 : before.lastIndexOf(10, prefix - 1) + 1;
  const end = offset + after.length - before.length;
  return after[end - 1] === 10 && !!after.subarray(offset, end).toString("utf8").trim()
    && after.subarray(end).equals(before.subarray(offset));
}

/** ADR-0181. A single restored progress note may be proved by the pinned
 * candidate's linear history. No stash, live file or post-completion ref
 * participates in this proof. All remaining ownership checks still run.
 */
async function provesProgressHandoff(
  rootDirectory: string, trail: readonly TaskClaimBaseline[], handoffs: readonly TaskClaimBaseline[],
  reclaim: TaskClaimBaseline, head: string | undefined,
): Promise<boolean> {
  const path = "docs/progress.md";
  const [claim] = trail;
  const [block, release] = handoffs;
  const epochs = trail.filter(row => row.phase === "epoch");
  const [epoch] = epochs;
  if (!head || !claim.headSha || claim.phase !== "claim" || claim.repository !== "git"
    || !claim.taskContractSnapshot || !claim.taskContractHash || handoffs.length !== 2
    || block.phase !== "block" || release.phase !== "release" || reclaim.phase !== "claim"
    || !block.headSha || block.headSha !== release.headSha || block.headSha !== reclaim.headSha
    || epochs.length !== 1 || epoch.headSha !== block.headSha || trail.indexOf(epoch) <= trail.indexOf(reclaim)
    || !epoch.epochPublicationDigest || epoch.predecessorBaselineId !== claim.baselineId
    || epoch.predecessorEpochId || epoch.epochId !== taskEpochIdentity(epoch)
    || epoch.carriedForwardFiles?.filter(entry => entry.path === path).length !== 1) return false;
  const task = parseTaskContractSnapshot(claim.taskContractSnapshot);
  const scope = verifyTaskFileScope(task, [path]);
  if (task.id !== claim.taskId || taskContractHash(task) !== claim.taskContractHash
    || scope.outOfScopeFiles.length || scope.forbiddenTouchedFiles.length
    || !resolveTaskPolicy(task).requirements.independentReview) return false;

  // Match the full dirty set, apart from the card itself and native locks.
  // Do not allow a second path, even when another difference sorts later.
  const edits = (row: TaskClaimBaseline) => Object.keys(row.dirtyFiles)
    .filter(file => !isDefaultBookkeepingPath(file, claim.taskFile));
  const expected = reclaim.dirtyFiles[path];
  if (edits(block).length || edits(release).length !== 1 || edits(reclaim).length !== 1
    || !expected || release.dirtyFiles[path] !== expected) return false;
  for (const row of trail) {
    const { taskId, owner, time, headSha, phase } = row;
    // Failed Git enumeration can leave an empty dirty set with a diagnostic.
    // That snapshot cannot prove the absence of other edits.
    if (row.diagnostics.length || owner !== claim.owner || taskId !== claim.taskId || row.contractAmendment || row.mergedPredecessorDigest
      || row.taskContractHash !== claim.taskContractHash || !phase || !headSha
      || (row.taskContractSnapshot !== undefined && row.taskContractSnapshot !== claim.taskContractSnapshot)
      || !Number.isFinite(Date.parse(time)) || time.length !== 24 || new Date(time).toISOString() !== time
      || ((phase === "claim" || phase === "epoch") && row.taskContractSnapshot !== claim.taskContractSnapshot)
      || row.baselineId !== `baseline:${hashCandidatePart({
        taskId, owner, time, headSha, changedFiles: Object.keys(row.dirtyFiles).sort(), phase,
      })}`) return false;
  }

  await requireCompleteGitHistory(rootDirectory);
  const { commits } = await listGitDagCommits(rootDirectory, claim.headSha, head);
  if (!commits || commits.some(commit => commit.parents.length !== 1)
    || await materialContractChangeInInterval(rootDirectory, claim, commits)) return false;
  const heads = [claim.headSha, ...commits.map(commit => commit.sha)];
  const positions = trail.map(row => heads.indexOf(row.headSha!));
  if (positions.some((position, i) => position < 0 || (i > 0 && position < positions[i - 1]))) return false;
  const carried = new Set(epoch.carriedForwardFiles.map(entry => entry.path));
  const historical = commits.slice(0, heads.indexOf(epoch.headSha)).flatMap(commit => commit.files);
  if ([...historical, ...edits(epoch)].some(file => !isDefaultBookkeepingPath(file, claim.taskFile) && !carried.has(file))) return false;
  const regular = async (sha: string) => (await gitTreeEntryFingerprint(rootDirectory, sha, path)).startsWith("entry:100644 blob ");
  if (!await regular(block.headSha)) return false;
  const before = await gitRevisionBlob(rootDirectory, block.headSha, path);
  if (!before) return false;
  const witnesses: string[] = [];
  for (const commit of commits.slice(positions.at(-1)!)) {
    if (commit.files.length !== 1 || commit.files[0] !== path || !await regular(commit.sha)) continue;
    if (await gitCandidateFingerprint(rootDirectory, commit.sha, path) === expected) witnesses.push(commit.sha);
  }
  if (witnesses.length !== 1) return false;
  const after = await gitRevisionBlob(rootDirectory, witnesses[0], path);
  return !!after && singleProgressInsertion(before, after);
}

/** Re-prove ownership from one source-local append-only trail rooted at the
 * attribution anchor. Distinct source snapshots may contain shorter prefixes.
 */
export async function proveTaskCompletionOwner(options: {
  rootDirectory: string;
  taskId: string;
  taskFile: string;
  baselineId: string;
  owner: string;
  headSha?: string;
  time: string;
  chains: readonly TaskClaimBaseline[][];
  pinnedDigest?: string;
  diagnosticSnapshot?: TaskDiagnosticSnapshot;
}): Promise<string> {
  const { taskId, baselineId, owner, time, rootDirectory } = options;
  const refuse = (reason: string): never => {
    throw new Error(`Task ${taskId} completion ownership cannot be proven: ${reason}.`);
  };
  const trails = options.chains.map((chain) => {
    const anchor = chain.findIndex((record) => record.baselineId === baselineId);
    const firstClaim = chain.findIndex((record) => (record.phase ?? "claim") === "claim");
    if (anchor < 0) return [];
    const end = chain.findIndex((record, index) => index >= anchor && record.time > time);
    return chain.slice(firstClaim < 0 ? anchor : firstClaim, end < 0 ? undefined : end);
  }).filter((trail) => trail.length > 0);
  const trail = trails.reduce<TaskClaimBaseline[]>((longest, next) => (
    next.length > longest.length ? next : longest
  ), []);
  const ids = trail.map((record) => record.baselineId);
  const anchor = trail[0];
  if (!anchor || !ids.includes(baselineId) || new Set(ids).size !== ids.length
    || trails.some((other) => other.some((record, index) => record.baselineId !== ids[index]))) {
    return refuse("ownership history is missing or ambiguous");
  }
  const digest = hashCandidatePart(trail);
  if (options.pinnedDigest && options.pinnedDigest !== digest) {
    return refuse("ownership history disagrees with the completion snapshot");
  }
  if (trail.some((record, index) => (
    record.taskFile !== options.taskFile || record.repository !== anchor.repository
    || record.time < (trail[index - 1]?.time ?? anchor.time)
  ))) {
    return refuse("ownership history does not follow the bound attribution epoch");
  }

  // A later epoch is an attribution decision, not a way to mint ownership.
  const latestEpoch = latestTaskEpoch(trail);
  if ((latestEpoch ?? anchor).baselineId !== baselineId) {
    return refuse("the bound baseline is not the authoritative attribution anchor");
  }

  let current = anchor;
  let progressHandoffProven = false;
  let handoffs: TaskClaimBaseline[] = [];
  const transfers: Array<{ from: TaskClaimBaseline; handoffs: TaskClaimBaseline[]; to: TaskClaimBaseline }> = [];
  for (const record of trail.slice(1)) {
    if (record.phase === "epoch") {
      if (handoffs.length > 0 || record.owner !== current.owner) {
        return refuse("an epoch does not establish a change of owner");
      }
      continue;
    }
    if (record.phase === "release" || record.phase === "block") {
      const previous = handoffs.at(-1);
      // The first transition relinquishes the active claim. Afterwards an
      // unowned todo and blocked task may alternate block and release.
      if (previous ? previous.phase === record.phase : record.owner !== current.owner) {
        return refuse("the relinquishment does not match the active owner");
      }
      handoffs.push(record);
      continue;
    }
    if (handoffs.length === 0) {
      if (record.owner !== current.owner || record.headSha !== current.headSha) {
        return refuse("a claim changed owner or Git anchor without a release or block");
      }
    } else {
      if (handoffs.some((handoff) => snapshotDirtyDifference(handoff, record) !== undefined)) {
        if (progressHandoffProven || trails.some(other => other.some((entry, i) => hashCandidatePart(entry) !== hashCandidatePart(trail[i])))
          || !await provesProgressHandoff(rootDirectory, trail, handoffs, record, options.headSha)) {
          return refuse("working-tree or contract fingerprints changed across a handoff");
        }
        progressHandoffProven = true;
      }
      transfers.push({ from: current, handoffs, to: record });
    }
    current = record;
    handoffs = [];
  }
  if (handoffs.length > 0 || current.owner !== owner) {
    return refuse(`the final active claim does not name ${owner}`);
  }
  const { readTaskRecoveries } = await import("./claim-recovery.js");
  const recoveries = await readTaskRecoveries(rootDirectory, undefined, options.diagnosticSnapshot);
  if (!recoveries.complete) return refuse("recovery history is incomplete");
  const records = recoveries.records.filter((record) => record.taskId === taskId && record.time <= time
    && record.previousState !== "done" && record.previousState !== "canceled");
  const settledIntents = new Map<string, string>();
  for (const intent of records.filter((record) => record.status === "intent")) {
    const settlements = records.filter((record) => record.transactionId === intent.transactionId
      && record.status !== "intent");
    const settled = settlements[0];
    if (settlements.length !== 1 || settled.time < intent.time
      || settled.fromOwner !== intent.fromOwner || settled.toOwner !== intent.toOwner
      || settled.actor !== intent.actor
      || settled.previousState !== intent.previousState || settled.nextState !== intent.nextState) {
      return refuse("an operator recovery intent is unsettled or ambiguous");
    }
    if (settled.status === "abandoned") continue;
    if (settled.reason !== intent.reason || settledIntents.has(settled.id)) {
      return refuse("a recovery settlement disagrees with its intent");
    }
    settledIntents.set(settled.id, intent.time);
  }
  if (transfers.length === 0) return digest;

  // Validate the observed order against the pinned candidate, including
  // when the trail was read from archived evidence.
  let priorHead = anchor.headSha;
  for (const { headSha } of trail.slice(1)) {
    if (options.headSha && (!priorHead || !headSha
      || !await gitCommitIsAncestor(rootDirectory, priorHead, headSha))) {
      return refuse("handoff commits are outside the candidate history");
    }
    priorHead = headSha;
  }
  if (options.headSha && (!priorHead || !await gitCommitIsAncestor(rootDirectory, priorHead, options.headSha))) {
    return refuse("the final claim is outside the candidate history");
  }

  let runLog: Awaited<ReturnType<typeof readAuthoritativeRunLog>> | undefined;
  for (const [index, { from, handoffs: releases, to }] of transfers.entries()) {
    const linked = records.filter((record) => record.status === "committed"
      && (record.claimedBaselineId === to.baselineId
        || releases.some((release) => release.baselineId === record.releasedBaselineId)));
    for (const settled of linked) {
      const intentTime = settledIntents.get(settled.id);
      const release = releases.find((entry) => entry.baselineId === settled.releasedBaselineId);
      if (!intentTime || intentTime > to.time
        || settled.nextState !== (settled.toOwner === null ? "todo" : "doing")
        || (release ? release.phase !== "release" || intentTime > release.time || settled.time < release.time
          || (settled.previousState !== "blocked" && settled.fromOwner !== release.owner)
          : settled.releasedBaselineId !== undefined || settled.previousState !== "todo")
        || (settled.toOwner === null ? settled.claimedBaselineId !== undefined
          : settled.toOwner !== to.owner || settled.claimedBaselineId !== to.baselineId || settled.time < to.time)) {
        return refuse("a recovery settlement does not bind the observed handoff");
      }
    }
    if (from.owner === to.owner) continue;
    const release = releases[0];
    const releaseRecovered = linked.some((record) => record.releasedBaselineId === release.baselineId);
    const claimRecovered = linked.some((record) => record.claimedBaselineId === to.baselineId);
    if (releaseRecovered && claimRecovered) continue;

    // An orphan/blocked recovery can confirm a later transition. It cannot
    // stand in for an earlier owner's unrecorded relinquishment.
    runLog ??= await readAuthoritativeRunLog(rootDirectory, await options.diagnosticSnapshot?.lifecycleSources(rootDirectory));
    const taskEvents = runLog.filter((event) => event.task === taskId && event.outcome === "ok");
    const claimUpperBound = transfers[index + 1]?.handoffs[0]?.time ?? time;
    const releaseUpperBound = releases[1]?.time ?? to.time;
    const claimLogged = taskEvents.some((event) => event.event === "claim" && event.agent === to.owner
      && event.state === "doing" && event.time >= to.time && event.time <= claimUpperBound);
    const releaseLogged = taskEvents.some((event) => event.event === release.phase && event.agent === from.owner
      && event.state === (release.phase === "release" ? "todo" : "blocked")
      && event.time >= release.time && event.time <= releaseUpperBound);
    if ((!claimRecovered && !claimLogged) || (!releaseRecovered && !releaseLogged)) {
      return refuse("an owner change is missing its relinquishment or claim audit evidence");
    }
  }
  return digest;
}

async function materialContractChangeInInterval(
  rootDirectory: string,
  before: TaskClaimBaseline,
  commits: readonly GitCommitNode[],
  approvedHandoffHash?: string,
): Promise<string | undefined> {
  let anchor = approvedHandoffHash ?? before.taskContractHash;
  if (!anchor && before.headSha) {
    try {
      const historical = parseTaskMarkdown(await gitOutput(
        rootDirectory,
        ["show", `${before.headSha}:${before.taskFile}`],
      ));
      anchor = taskContractHash(historical);
    } catch {
      return before.taskFile;
    }
  }
  if (!anchor) return before.taskFile;
  for (const commit of commits) {
    if (!commit.files.includes(before.taskFile)) continue;
    try {
      const historical = parseTaskMarkdown(await gitOutput(
        rootDirectory,
        ["show", `${commit.sha}:${before.taskFile}`],
      ));
      if (taskContractHash(historical) !== anchor) return commit.sha;
    } catch {
      return commit.sha;
    }
  }
  return undefined;
}

/**
 * Completed contracts may move to the canonical archive without changing their
 * historical claim path. Resolve only a single, committed, byte-identical move
 * inside the already bounded DAG; archive commits still need their own proof.
 */
async function taskFilesForHistoricalProof(
  rootDirectory: string,
  taskFiles: readonly ProjectTaskFile[],
  baselineRecords: readonly TaskClaimBaseline[],
  commits: readonly GitCommitNode[],
  currentHead: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<ProjectTaskFile[]> {
  const resolved: ProjectTaskFile[] = [];
  for (const taskFile of taskFiles) {
    resolved.push(taskFile);
    if (taskFile.task.state !== "done") continue;
    const currentPath = normalizeRepoPath(relative(rootDirectory, taskFile.path));
    const historicalPaths = [...new Set(baselineRecords
      .filter((record) => record.taskId === taskFile.task.id)
      .map((record) => record.taskFile))];
    if (historicalPaths.length !== 1) continue;
    const historicalPath = historicalPaths[0];
    if (currentPath === historicalPath) continue;
    const fileName = historicalPath.split("/").at(-1)!;
    const expectedArchive = normalizeRepoPath(join(dirname(historicalPath), "archive", fileName));
    if (currentPath !== expectedArchive) continue;
    const archiveChanges = commits.filter((commit) => commit.files.includes(currentPath));
    if (archiveChanges.length !== 1) continue;
    const move = archiveChanges[0];
    if (move.parents.length !== 1 || !move.files.includes(historicalPath)) continue;
    try {
      const parent = move.parents[0];
      const before = await gitFileFingerprint(rootDirectory, parent, historicalPath);
      if (before === "missing" || before === "unreadable") continue;
      if (await gitFileFingerprint(rootDirectory, parent, currentPath) !== "missing") continue;
      if (await gitFileFingerprint(rootDirectory, move.sha, historicalPath) !== "missing") continue;
      if (await gitFileFingerprint(rootDirectory, currentHead, historicalPath) !== "missing") continue;
      if (commits.some((commit) => (
        commit.sha !== move.sha
        && commit.files.includes(historicalPath)
        && commits.indexOf(commit) > commits.indexOf(move)
      ))) continue;
      if (await gitFileFingerprint(rootDirectory, move.sha, currentPath) !== before) continue;
      if (await gitFileFingerprint(rootDirectory, currentHead, currentPath) !== before) continue;
      if (!(await lstat(taskFile.path)).isFile()) continue;
      if (createHash("sha256").update(await (diagnosticSnapshot?.readBytes(rootDirectory, taskFile.path) ?? readFile(taskFile.path))).digest("hex") !== before) continue;
      const terminal = parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${parent}:${historicalPath}`]));
      if (terminal.id !== taskFile.task.id || terminal.state !== "done" || terminal.owner !== taskFile.task.owner) continue;
      resolved[resolved.length - 1] = { ...taskFile, path: join(rootDirectory, historicalPath) };
    } catch {
      // Missing, modified, unreadable, or noncanonical archive history is not
      // evidence of the historical task identity.
    }
  }
  return resolved;
}

/** Read terminal dependency contracts from the exact target of a persisted proof. */
async function taskFilesAtEpochTarget(
  rootDirectory: string,
  target: string,
  commits: readonly GitCommitNode[],
  baselines: readonly TaskClaimBaseline[],
  evidence: readonly TaskEvidenceRecord[],
): Promise<ProjectTaskFile[]> {
  const possibleHeads = new Set(commits.flatMap(({ sha, parents }) => [sha, ...parents]));
  const completedTasks = new Set(evidence.filter(({ type, result, gateEligible, subject }) => (
    type === "completion" && result === "pass" && gateEligible && subject.headSha && possibleHeads.has(subject.headSha)
  )).map(({ taskId }) => taskId));
  const resolved: ProjectTaskFile[] = [];
  for (const id of completedTasks) {
    const paths = [...new Set(baselines.filter((baseline) => baseline.taskId === id).map(({ taskFile }) => taskFile))];
    if (paths.length !== 1) continue;
    const path = paths[0]!;
    const entry = await gitTreeEntryFingerprint(rootDirectory, target, path);
    if (!entry.startsWith("entry:100644 blob ")) continue;
    try {
      const task = parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${target}:${path}`]));
      if (task.id === id && task.state === "done") resolved.push({ task, path: join(rootDirectory, path) });
    } catch {
      // An invalid or missing task blob cannot support an ownership proof.
    }
  }
  return resolved;
}

/** Match a task-file-only copy of approvals already bound to the retained epoch. */
async function proveMirroredEpochAmendment(
  rootDirectory: string,
  baseline: TaskClaimBaseline,
  approvals: readonly TaskClaimBaseline[],
  merge: GitCommitNode,
  incoming: GitCommitNode | undefined,
): Promise<string | undefined> {
  const path = baseline.taskFile;
  if (!baseline.headSha || !baseline.taskContractHash || !baseline.contractAmendment
    || !merge.parents.includes(baseline.headSha) || merge.mergeResolutionFiles?.length !== 1
    || merge.mergeResolutionFiles[0] !== path || incoming?.parents.length !== 1
    || !merge.parents.includes(incoming.sha) || incoming.files.length !== 1 || incoming.files[0] !== path) return undefined;
  const before = incoming.parents[0]!;
  const revisions = [baseline.headSha, incoming.sha, before, merge.sha];
  const entries = await Promise.all(revisions.map((sha) => gitTreeEntryFingerprint(rootDirectory, sha, path)));
  if (!entries.every((entry) => entry.startsWith("entry:100644 blob ")) || entries[0] !== entries[3]) return undefined;
  const readContract = async (sha: string) => parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${sha}:${path}`]));
  try {
    const [retained, copied, original] = await Promise.all(revisions.slice(0, 3).map(readContract));
    if (!retained || !copied || !original || retained.id !== baseline.taskId || original.id !== baseline.taskId
      || copied.state !== original.state || copied.owner !== original.owner
      || JSON.stringify(copied.notes) !== JSON.stringify(original.notes)
      || taskContractHash(retained) !== baseline.taskContractHash || taskContractHash(copied) !== baseline.taskContractHash) return undefined;
    const originalHash = taskContractHash(original);
    const amendments: string[] = [];
    const byId = new Map(approvals.map((record) => [record.baselineId, record]));
    let epoch: TaskClaimBaseline | undefined = baseline;
    while (epoch?.contractAmendment && epoch.taskFile === path && epoch.taskId === baseline.taskId) {
      amendments.push(epoch.contractAmendment.approvalDigest);
      if (epoch.contractAmendment.fromContractHash === originalHash) {
        return hashCandidatePart({ incoming: incoming.sha, retained: baseline.headSha, merge: merge.sha, amendments });
      }
      epoch = byId.get(epoch.predecessorBaselineId ?? "");
    }
  } catch {
    return undefined;
  }
  return undefined;
}

// A legacy claim can predate the first commit of its task file. A pinned
// material contract suffices to test competing scope, never to end the claim.
async function historicalCompetingContract(
  rootDirectory: string,
  claim: TaskClaimBaseline,
  target: string,
  baselines: readonly TaskClaimBaseline[],
  recoveredPins: string[],
): Promise<ProjectTask> {
  if (claim.taskContractSnapshot !== undefined) return parseTaskContractSnapshot(claim.taskContractSnapshot);
  const { headSha, taskFile, taskContractHash: pin } = claim;
  if (claim.repository !== "git" || !headSha || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(headSha)
    || headSha.length !== target.length) throw new Error("Missing immutable Git claim anchor.");
  const entry = await gitTreeEntryFingerprint(rootDirectory, headSha, taskFile);
  if (entry === "unreadable") throw new Error("Unreadable claim tree.");
  if (entry !== "missing") return parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${headSha}:${taskFile}`]));

  const { taskId, owner, time, phase } = claim;
  const expectedId = `baseline:${hashCandidatePart({
    taskId, owner, time, headSha, changedFiles: Object.keys(claim.dirtyFiles).sort(), phase,
  })}`;
  if (phase !== "claim" || claim.baselineId !== expectedId || !pin || !/^[0-9a-f]{64}$/.test(claim.dirtyFiles[taskFile] ?? "")
    || (await gitOutput(rootDirectory, ["cat-file", "-t", headSha])).trim() !== "commit"
    || baselines.some((record) => record.taskId === claim.taskId && record !== claim)
    || !(await gitCommitIsAncestor(rootDirectory, headSha, target))
    || !(await gitTreeEntryFingerprint(rootDirectory, target, taskFile)).startsWith("entry:100644 blob ")) {
    throw new Error("Missing claim card without a verifiable pinned target contract.");
  }
  const task = parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${target}:${taskFile}`]));
  if (task.id !== claim.taskId || task.state !== "blocked" || task.owner !== "none" || taskContractHash(task) !== pin) {
    throw new Error("Blocked target contract does not match the legacy claim.");
  }
  recoveredPins.push(hashCandidatePart({ claim, target }));
  return task;
}

type TaskBaselineLineage = Pick<TaskClaimBaseline, "lineageStatus" | "lineageDiagnostic" | "lineageHeadSha" | "provenOtherTaskCommits" | "mergeCommits"> & {
  foreignProofDigest?: string;
};

const LINEAGE_READ_ATTEMPTS = 4;

/**
 * The ownership read is read-only and witnessed: an attempt that observes a
 * concurrent journal append is discarded and repeated (bounded). A returned
 * result is always one whose own inputs stayed unchanged for its whole read,
 * exactly as for a single attempt; persistent churn still fails closed.
 */
async function resolveTaskBaselineLineage(
  rootDirectory: string,
  authoritative: TaskClaimBaseline,
  taskRecords: readonly TaskClaimBaseline[],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
  historical?: { headSha: string; dirtyPaths: string[]; task: ProjectTask; targetTask: ProjectTask; approvals: readonly TaskClaimBaseline[] },
): Promise<TaskBaselineLineage> {
  // Only repeat this witnessed read, never a mutating command. Diagnostic
  // snapshots manage their own capture and cannot reuse a failed attempt.
  for (let attempt = 1; ; attempt++) {
    try {
      return await resolveTaskBaselineLineageOnce(rootDirectory, authoritative, taskRecords, diagnosticSnapshot, historical);
    } catch (error) {
      if (!(error instanceof LifecycleInputChanged)) throw error;
      if (diagnosticSnapshot || attempt >= LINEAGE_READ_ATTEMPTS) return lineageFailure(error.message, "unresolved");
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 100 * 2 ** (attempt - 1) + Math.floor(Math.random() * 100)));
    }
  }
}

/** Merged baseline discovery has already rejected conflicting contents
 * under one ID. For a given task, a preserved journal may duplicate the
 * live one or end earlier. Keep a single complete source per prefix family.
 * Never splice overlapping fragments or choose between divergent tails. */
export function linkedClaimHistories(
  chains: readonly TaskClaimBaseline[][], taskId: string,
): TaskClaimBaseline[][] | undefined {
  const histories = chains.map(chain => chain.filter(row => row.taskId === taskId))
    .filter(chain => chain.length).sort((a, b) => b.length - a.length);
  const kept = new Map<string, TaskClaimBaseline[]>();
  const seen = new Set<string>();
  for (const chain of histories) {
    const first = chain[0].baselineId;
    const longer = kept.get(first);
    if (longer) {
      if (!chain.every((row, index) => row.baselineId === longer[index].baselineId)) return undefined;
      continue;
    }
    for (const row of chain) {
      if (seen.has(row.baselineId)) return undefined;
      seen.add(row.baselineId);
    }
    kept.set(first, chain);
  }
  return [...kept.values()];
}

/** Validate source-local transitions for both attribution and review.
 * Block clears the owner. A registered actor may release a blocked task. */
export function validLinkedClaimTransition(
  previous: TaskClaimBaseline | undefined, row: TaskClaimBaseline,
): boolean {
  const active = previous?.phase === "claim" || previous?.phase === "epoch";
  if (active && previous.owner !== row.owner) return false;
  const todo = !previous || previous.phase === "release";
  if (row.phase === "claim") return todo;
  if (row.phase === "epoch") return active;
  if (row.phase === "block") return todo || active;
  return row.phase === "release" && (active || previous?.phase === "block");
}

/** A release on a divergent branch is not an interval in the current
 * checkout. Limit this proof to complete, disjoint source histories which
 * finished before the destination opened. Do not infer foreign exclusions. */
async function priorReleasedSources(
  rootDirectory: string, chains: readonly TaskClaimBaseline[][], authoritative: TaskClaimBaseline,
): Promise<boolean> {
  const histories = linkedClaimHistories(chains, authoritative.taskId);
  if (!histories) return false;
  const local = histories.filter(chain => chain.some(row => row.baselineId === authoritative.baselineId));
  if (local.length !== 1 || histories.length < 2) return false;
  const firstClaim = local[0].find(row => row.phase === "claim");
  if (!firstClaim) return false;
  const opened = Date.parse(firstClaim.time);
  const ids = new Set<string>();
  for (const chain of histories) {
    const destination = chain === local[0];
    let time = -Infinity;
    for (const [index, row] of chain.entries()) {
      const stamp = Date.parse(row.time);
      if (ids.has(row.baselineId) || row.repository !== "git" || !row.headSha
        || row.taskFile !== authoritative.taskFile || !row.taskContractHash
        || row.taskContractHash !== authoritative.taskContractHash
        || !(time <= stamp && (destination || stamp < opened))) return false;
      if (index === 0 && row.phase === "release") {
        // A checkout can start from an unowned blocked card. Require
        // the original committed card before accepting a leading release.
        if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(row.headSha)) return false;
        const bytes = await gitRevisionBlob(rootDirectory, row.headSha, row.taskFile);
        if (!bytes) return false;
        try {
          const task = parseTaskMarkdown(bytes.toString("utf8"));
          if (task.id !== row.taskId || task.state !== "blocked" || task.owner !== "none"
            || taskContractHash(task) !== row.taskContractHash) return false;
        } catch {
          return false;
        }
      } else if (!validLinkedClaimTransition(chain[index - 1], row)) return false;
      ids.add(row.baselineId);
      time = stamp;
    }
    const last = chain.at(-1)?.phase;
    if (destination ? last !== "claim" && last !== "epoch" : last !== "release") return false;
  }
  return true;
}

async function resolveTaskBaselineLineageOnce(
  rootDirectory: string,
  authoritative: TaskClaimBaseline,
  taskRecords: readonly TaskClaimBaseline[],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
  historical?: { headSha: string; dirtyPaths: string[]; task: ProjectTask; targetTask: ProjectTask; approvals: readonly TaskClaimBaseline[] },
): Promise<TaskBaselineLineage> {
  if (authoritative.repository !== "git" || !authoritative.headSha) {
    return {
      lineageStatus: "unresolved",
      lineageDiagnostic: "Task baseline has no Git HEAD; commit ownership and scope lineage cannot be re-verified.",
    };
  }
  const authoritativeHeadSha = authoritative.headSha;
  let liveHead: string;
  try {
    await requireTaskGitHistory(rootDirectory, diagnosticSnapshot);
    liveHead = (await gitOutput(rootDirectory, ["rev-parse", "HEAD"], diagnosticSnapshot)).trim();
  } catch (error: unknown) {
    return lineageFailure(`Current Git HEAD is unreadable (${error instanceof Error ? error.message : String(error)}).`, "unresolved");
  }
  const currentHead = historical?.headSha ?? liveHead;
  if (historical && !(await gitCommitIsAncestor(rootDirectory, currentHead, liveHead))) {
    return lineageFailure("The recorded epoch anchor is no longer an ancestor of current HEAD.");
  }
  const range = await listGitDagCommits(rootDirectory, authoritativeHeadSha, currentHead);
  if (!range.commits) return lineageFailure(range.diagnostic ?? "Git lineage cannot be established.");
  const dagCommits = range.commits;

  let baselineRecords: TaskClaimBaseline[];
  let baselineChains: TaskClaimBaseline[][];
  let taskFiles: ProjectTaskFile[];
  let evidenceRecords: TaskEvidenceRecord[];
  let runEvents: Awaited<ReturnType<typeof readAuthoritativeRunLog>>;
  let trails: ReadonlySet<string>;
  let discovery: LifecycleSourceDiscovery | undefined;
  try {
    const loadAuthority = async () => {
      const inventory = dagCommits.length > 0
        ? await (diagnosticSnapshot?.lifecycleSources(rootDirectory) ?? listLifecycleSources(rootDirectory, true))
        : undefined;
      const baselines = await readMergedTaskBaselineData(rootDirectory, diagnosticSnapshot, inventory);
      if (!baselines.complete) throw new Error(`Incomplete lifecycle baseline discovery: ${baselines.diagnostics.join(" ")}`);
      const evidence = await readTaskEvidenceWithSources(rootDirectory, undefined, diagnosticSnapshot, inventory);
      if (inventory && !evidence.complete) throw new Error(`Incomplete lifecycle evidence discovery: ${evidence.diagnostics.join(" ")}`);
      const runs = inventory ? await readAuthoritativeRunLog(rootDirectory, inventory) : [];
      const trails = inventory ? await continuationTasks(rootDirectory, runs, inventory, diagnosticSnapshot) : new Set<string>();
      return { inventory, baselines: baselines.records, chains: baselines.chains, evidence: evidence.records, runs, trails };
    };
    const authority = diagnosticSnapshot && dagCommits.length > 0
      ? await diagnosticSnapshot.memo(rootDirectory, "canonical-task-ownership-evidence", loadAuthority)
      : await loadAuthority();
    discovery = authority.inventory;
    baselineRecords = authority.baselines;
    baselineChains = authority.chains;
    evidenceRecords = authority.evidence;
    runEvents = authority.runs;
    trails = authority.trails;
    taskFiles = await allTaskFiles(rootDirectory, dirname(authoritative.taskFile), diagnosticSnapshot);
    if (historical) {
      const historicalTask = { task: historical.task, path: join(rootDirectory, authoritative.taskFile) };
      taskFiles = taskFiles.map((entry) => entry.task.id === authoritative.taskId ? { ...entry, ...historicalTask } : entry);
    }
  } catch (error: unknown) {
    if (error instanceof LifecycleInputChanged) throw error;
    return lineageFailure(`Canonical task attribution evidence is unreadable (${error instanceof Error ? error.message : String(error)}).`, "unresolved");
  }

  const historicalTaskFiles = historical
    ? await taskFilesAtEpochTarget(rootDirectory, currentHead, dagCommits, baselineRecords, evidenceRecords)
    : await taskFilesForHistoricalProof(rootDirectory, taskFiles, baselineRecords, dagCommits, currentHead, diagnosticSnapshot);

  const commitBySha = new Map(dagCommits.map((commit) => [commit.sha, commit]));
  const reconciledCommitIds = new Set<string>();
  let reconciliationDigest: string | undefined;
  if (historical && discovery) {
    try {
      const { readTaskReconciliation, validateTaskReconciliationForGate } = await import("./reconciliation.js");
      const { record } = await readTaskReconciliation(rootDirectory, authoritative.taskId, discovery);
      if (record?.binding === "operator-asserted" && record.commits.every((commit) => commitBySha.has(commit.sha))) {
        const verification = await validateTaskReconciliationForGate({
          rootDirectory, task: historical.task, reconciliation: record, currentHeadSha: currentHead,
          taskDirectory: dirname(authoritative.taskFile),
        });
        if (verification.blockers.length > 0) return lineageFailure(verification.blockers.join(" "));
        for (const commit of record.commits) reconciledCommitIds.add(commit.sha);
        reconciliationDigest = hashCandidatePart(record);
      }
    } catch (error: unknown) {
      return lineageFailure(`Historical reconciliation cannot be proven (${error instanceof Error ? error.message : String(error)}).`, "unresolved");
    }
  }

  const recoveredPins: string[] = [];
  const activeTasks = taskFiles
    .filter(({ task }) => task.state === "doing" || task.state === "review");
  if (historical) {
    const visible = new Set(activeTasks.map(({ task }) => task.id));
    const latestByTask = new Map(baselineRecords.map((baseline) => [baseline.taskId, baseline]));
    const terminalEvidence = new Set(evidenceRecords.filter(({ type, result, gateEligible }) => (
      type === "completion" && result === "pass" && gateEligible
    )).map(({ taskId, agent, runId }) => JSON.stringify([taskId, agent, runId])));
    for (const [taskId, last] of latestByTask) {
      if (visible.has(taskId) || last.phase === "release" || last.phase === "block") continue;
      const terminal = runEvents.some(({ event, outcome, state, task, agent, runId, time }) => (
        task === taskId && agent === last.owner && outcome === "ok" && time >= last.time
        && ((event === "cancel" && state === "canceled") || (
          event === "done" && state === "done" && terminalEvidence.has(JSON.stringify([task, agent, runId]))
        ))
      ));
      if (terminal) continue;
      try {
        const task = await historicalCompetingContract(rootDirectory, last, currentHead, baselineRecords, recoveredPins);
        if (task.id !== taskId) throw new Error("The task contract does not match the lifecycle record.");
        activeTasks.push({ task: { ...task, state: "doing", owner: last.owner }, path: join(rootDirectory, last.taskFile) });
      } catch (error: unknown) {
        return lineageFailure(`Cannot establish the scope of active task ${taskId} (${error instanceof Error ? error.message : String(error)}).`, "unresolved");
      }
    }
  }
  const activeTaskRecords = new Map(
    activeTasks.map(({ task }) => [
      task.id,
      baselineRecords.filter((record) => record.taskId === task.id),
    ]),
  );
  if (historical) activeTaskRecords.set(authoritative.taskId, [...taskRecords]);
  let releasedSources: Promise<boolean> | undefined;
  const activeCompatibilityCache = new Map<string, Promise<ActiveTaskCompatibility>>();
  const activeTaskCompatibleWith = (
    commit: GitCommitNode,
    includeAuthoritativeTask = false,
  ): Promise<ActiveTaskCompatibility> => {
    const cacheKey = `${commit.sha}:${includeAuthoritativeTask ? "all" : "foreign"}`;
    const existing = activeCompatibilityCache.get(cacheKey);
    if (existing) return existing;
    const operation = (async () => {
      for (const { task } of activeTasks) {
        if (!includeAuthoritativeTask && task.id === authoritative.taskId) continue;
        const records = activeTaskRecords.get(task.id) ?? [];
        const activity = await taskActivityAtCommit(rootDirectory, records, commit.sha);
        if (activity.status === "ambiguous") {
          // A cherry-picked repair may descend from the original claim
          // without descending from its release. Positive local activity
          // still counts *against* any attempt to exclude this commit.
          if (!historical && task.id === authoritative.taskId
            && await (releasedSources ??= priorReleasedSources(rootDirectory, baselineChains, authoritative))
            && (await taskActivityAtCommit(rootDirectory, taskRecords, commit.sha)).status === "active") {
            return { task };
          }
          return {
            diagnostic: `Active task ${task.id} has ambiguous lifecycle evidence for commit ${shortenSha(commit.sha)}; ownership fails closed.`,
          };
        }
        if (activity.status === "inactive") continue;
        const baseline = activity.baseline;
        if (!baseline) {
          return {
            diagnostic: `Active task ${task.id} has no usable lifecycle baseline for commit ${shortenSha(commit.sha)}; ownership fails closed.`,
          };
        }
        const scopeFiles: string[] = [];
        for (const path of commit.files) {
          if (isBookkeepingPath(path, baseline)) continue;
          const originalFingerprint = baseline.dirtyFiles[path];
          if (originalFingerprint && originalFingerprint === await gitFileFingerprint(rootDirectory, commit.sha, path)) {
            continue;
          }
          scopeFiles.push(path);
        }
        if (scopeFiles.length === 0) continue;
        const scope = verifyTaskFileScope(task, scopeFiles);
        if (scope.outOfScopeFiles.length === 0 && scope.forbiddenTouchedFiles.length === 0) return { task };
      }
      return {};
    })();
    activeCompatibilityCache.set(cacheKey, operation);
    return operation;
  };

  const competingOwnershipUnresolved = async (commit: GitCommitNode): Promise<boolean> => {
    const compatibility = await activeTaskCompatibleWith(commit, true);
    return compatibility.task !== undefined || compatibility.diagnostic !== undefined;
  };

  // A completed task whose work spans more than one commit is proven as a
  // whole bounded chain from its claim/epoch baseline to the commit its
  // completion record is bound to. Every chain commit must fit the task's
  // current scope, and the chain contract must be stable (a task file may be
  // introduced by the chain itself when it is absent at the baseline).
  const chainProofsByTask = new Map<string, ResolvedTaskCommitProof[]>();
  const epochCompletionCandidates = new Map<string, CompletionBookkeepingCandidate[]>();
  for (const taskFile of historicalTaskFiles) {
    const task = taskFile.task;
    if (task.id === authoritative.taskId || task.state !== "done") continue;
    const relativeTaskFile = normalizeRepoPath(relative(rootDirectory, taskFile.path));
    const taskBaselines = baselineRecords.filter((record) => record.taskId === task.id);
    if (taskBaselines.some(({ mergedPredecessorDigest }) => mergedPredecessorDigest)) continue;
    const taskEvidence = evidenceRecords.filter((record) => record.taskId === task.id);
    const completions = taskEvidence.filter((record) => (
      record.type === "completion"
      && record.result === "pass"
      && record.gateEligible === true
      && record.subject.repository === "git"
      && record.subject.taskId === task.id
    ));
    if (completions.length !== 1) continue;
    const completion = completions[0];
    const taskBaseline = [...taskBaselines]
      .filter((record) => (
        record.repository === "git"
        && record.baselineId === completion.subject.baselineId
        && ((record.phase ?? "claim") === "claim" || record.phase === "epoch")
      ))
      .at(-1);
    if (!taskBaseline || !taskBaseline.headSha || taskBaseline.taskFile !== relativeTaskFile) continue;
    if (!validForeignCompletionEvidence(task, completion, taskEvidence)
      || !await proveForeignContinuation(rootDirectory, task, completion, taskEvidence, trails)) continue;
    if (historical && !(await completionMatchesGitTree(rootDirectory, task, taskBaseline, completion))) continue;
    const doneEvents = runEvents.filter((event) => (
      event.event === "done"
      && event.outcome === "ok"
      && event.state === "done"
      && event.task === task.id
      && event.runId === completion.runId
      && event.agent === completion.agent
    ));
    if (doneEvents.length !== 1) continue;

    const chainHead = completion.subject.headSha;
    const completionProof = hashCandidatePart({ completion, done: doneEvents[0] });
    if (!chainHead) continue;
    if (chainHead === taskBaseline.headSha && taskBaseline.phase === "epoch") {
      // Completion can occur at the epoch anchor itself. This proves only
      // the following terminal task-file transition. It does not attribute
      // the anchor commit or any work carried into the epoch.
      // The non-historical shortcut never walks the interval between the
      // predecessor baseline and the epoch anchor, so it may only attribute
      // the terminal bookkeeping commit when no unproven work can hide in
      // that interval. A clean epoch (predecessor head equals the anchor)
      // introduces no commits of its own. Otherwise attribution requires a
      // declared dependency lineage from the reader task to the completing
      // task, mirroring the historical exclusion filter that only excludes
      // bookkeeping commits for tasks the target formally depends on.
      // A predecessor without a recorded Git HEAD cannot prove a clean
      // epoch, so it requires the dependency lineage as well.
      if (!historical) {
        const predecessorHead = taskBaselines
          .find((record) => record.baselineId === taskBaseline.predecessorBaselineId)?.headSha;
        if (predecessorHead !== taskBaseline.headSha) {
          const readerTask = taskFiles.find(({ task: reader }) => reader.id === authoritative.taskId)?.task;
          if (!readerTask || !readerTask.dependsOn.includes(task.id)) continue;
        }
      }
      if (taskBaseline.owner !== completion.agent || taskBaseline.taskContractHash !== taskContractHash(task)
        || !(await taskChainContractStable(rootDirectory, relativeTaskFile, chainHead, [], task))) continue;
      const candidates = epochCompletionCandidates.get(chainHead) ?? [];
      candidates.push({
        taskId: task.id,
        taskFile: relativeTaskFile,
        completionAgent: completion.agent,
        completionProof,
        taskBaselineDirtyFiles: taskBaseline.dirtyFiles,
      });
      epochCompletionCandidates.set(chainHead, candidates);
      if (!historical) continue;
      const carried = await proveCarriedDependencyChain(rootDirectory, task, taskBaselines, taskBaseline, commitBySha);
      if (!carried) continue;
      if ((await Promise.all(carried.nodes.map(competingOwnershipUnresolved))).some(Boolean)) continue;
      const competingCompletion = await competingCompletedTaskClaim(
        rootDirectory, task.id, carried.nodes, carried.initial, baselineRecords, evidenceRecords, runEvents, trails,
      );
      if (competingCompletion) return lineageFailure(competingCompletion, "unresolved");
      chainProofsByTask.set(task.id, carried.nodes.map((node) => ({
        attribution: { sha: node.sha, taskId: task.id, kind: "task-candidate", files: node.files },
        taskFile: relativeTaskFile,
        completionAgent: completion.agent,
        completionProof: hashCandidatePart({ completionProof, carried: carried.proof }),
        taskBaselineDirtyFiles: carried.initial.dirtyFiles,
      })));
      continue;
    }
    const chain = walkSingleParentTaskChain(commitBySha, taskBaseline.headSha, chainHead);
    if (!chain) continue;
    if (!(await taskChainContractStable(rootDirectory, relativeTaskFile, taskBaseline.headSha, chain, task))) continue;

    let chainOwnershipAmbiguous = false;
    for (const node of chain) {
      if (await competingOwnershipUnresolved(node)) {
        chainOwnershipAmbiguous = true;
        break;
      }
    }
    if (chainOwnershipAmbiguous) continue;

    let chainScopeValid = true;
    for (const node of chain) {
      const scopeFiles: string[] = [];
      for (const path of node.files) {
        if (isBookkeepingPath(path, taskBaseline)) continue;
        const originalFingerprint = taskBaseline.dirtyFiles[path];
        if (originalFingerprint && originalFingerprint === await gitFileFingerprint(rootDirectory, node.sha, path)) {
          continue;
        }
        scopeFiles.push(path);
      }
      const scope = verifyTaskFileScope(task, scopeFiles);
      if (scope.outOfScopeFiles.length > 0 || scope.forbiddenTouchedFiles.length > 0) {
        chainScopeValid = false;
        break;
      }
    }
    if (!chainScopeValid) continue;

    const competingCompletion = await competingCompletedTaskClaim(
      rootDirectory, task.id, chain, taskBaseline, baselineRecords, evidenceRecords, runEvents, trails,
    );
    if (competingCompletion) return lineageFailure(competingCompletion, "unresolved");

    chainProofsByTask.set(task.id, chain.map((node) => ({
      attribution: {
        sha: node.sha,
        taskId: task.id,
        kind: "task-candidate",
        files: node.files,
      },
      taskFile: relativeTaskFile,
      completionAgent: completion.agent,
      completionProof,
      taskBaselineDirtyFiles: taskBaseline.dirtyFiles,
    })));
  }

  const proofCache = new Map<string, Promise<ResolvedTaskCommitProof | undefined>>();
  const proofForCandidate = (sha: string): Promise<ResolvedTaskCommitProof | undefined> => {
    const existing = proofCache.get(sha);
    if (existing) return existing;
    const operation = (async () => {
      let commit = dagCommits.find((entry) => entry.sha === sha);
      if (!commit) {
        try {
          const line = (await gitOutput(rootDirectory, ["rev-list", "--parents", "-n", "1", sha])).trim();
          const [commitSha, ...parents] = line.split(" ");
          if (!commitSha) return undefined;
          commit = await readGitCommitNode(rootDirectory, commitSha, parents);
        } catch {
          return undefined;
        }
      }
      return resolveTaskCandidateCommit(
        rootDirectory,
        historicalTaskFiles,
        baselineRecords,
        evidenceRecords,
        runEvents,
        trails,
        authoritative.taskId,
        commit,
        historical !== undefined,
      );
    })();
    proofCache.set(sha, operation);
    return operation;
  };

  const proofAtCache = new Map<string, Promise<ResolvedTaskCommitProof | undefined>>();
  const proofAt = (sha: string): Promise<ResolvedTaskCommitProof | undefined> => {
    const existing = proofAtCache.get(sha);
    if (existing) return existing;
    const operation = (async () => {
      const candidateProof = await proofForCandidate(sha);
      const coveringChains = [...chainProofsByTask.entries()]
        .filter(([, chain]) => chain.some((entry) => entry.attribution.sha === sha));
      if (coveringChains.length > 1) return undefined;
      const chainProof = coveringChains.length === 1
        ? coveringChains[0][1].find((entry) => entry.attribution.sha === sha)
        : undefined;
      const proofs = [candidateProof, chainProof].filter(
        (proof): proof is ResolvedTaskCommitProof => proof !== undefined,
      );
      if (new Set(proofs.map((proof) => proof.attribution.taskId)).size > 1) return undefined;
      const commit = dagCommits.find((entry) => entry.sha === sha);
      if (commit && await competingOwnershipUnresolved(commit)) return undefined;
      return proofs[0];
    })();
    proofAtCache.set(sha, operation);
    return operation;
  };

  const proofByCommit = new Map<string, ResolvedTaskCommitProof>();
  for (const commit of dagCommits) {
    if (reconciledCommitIds.has(commit.sha)) continue;
    const candidateProof = await proofAt(commit.sha);
    if (candidateProof) {
      proofByCommit.set(commit.sha, candidateProof);
      continue;
    }
    const bookkeepingProof = await resolveCompletionBookkeepingCommit(rootDirectory, commit, async (sha, taskFile) => {
      const ordinary = await proofAt(sha);
      const epochs = (epochCompletionCandidates.get(sha) ?? []).filter((candidate) => candidate.taskFile === taskFile);
      if (ordinary?.taskFile === taskFile) {
        if (epochs.some(({ taskId }) => taskId !== ordinary.attribution.taskId)) return undefined;
        return { ...ordinary, taskId: ordinary.attribution.taskId };
      }
      return epochs.length === 1 ? epochs[0] : undefined;
    });
    if (bookkeepingProof) proofByCommit.set(commit.sha, bookkeepingProof);
  }

  const proven = [...proofByCommit.values()].map((proof) => proof.attribution);
  const provenPathCount = proven.reduce((count, proof) => count + proof.files.length, 0);
  if (
    proven.length > MAX_TASK_ATTRIBUTION_COMMITS
    || provenPathCount > MAX_TASK_ATTRIBUTION_FILES
  ) {
    return lineageFailure(
      `Proven task attribution (${proven.length} commits / ${provenPathCount} file entries) exceeds the bounded proof limit (${MAX_TASK_ATTRIBUTION_COMMITS} commits / ${MAX_TASK_ATTRIBUTION_FILES} files); scope fails closed.`,
      "intervening",
    );
  }

  // An otherwise valid foreign proof can leave too many paths for the
  // historical tree reader once this task adds its own changes. Only pay for
  // an endpoint diff if a cheap upper bound could exceed the replay budget.
  const carry = authoritative.carriedForwardFiles ?? [];
  if (!historical && proven.length && dagCommits.reduce((count, node) => count + node.files.length, carry.length) > MAX_TASK_ATTRIBUTION_FILES) {
    try {
      await completionReplayPaths(rootDirectory, authoritativeHeadSha, currentHead, carry);
    } catch (error) {
      return lineageFailure(`Cannot prove completion replay paths: ${error instanceof Error ? error.message : String(error)}`, "unresolved");
    }
  }

  for (const commit of dagCommits) {
    const ownership = await activeTaskCompatibleWith(commit, true);
    if (ownership.diagnostic) {
      return lineageFailure(ownership.diagnostic, "intervening", proven);
    }
    const compatibility = await activeTaskCompatibleWith(commit);
    const activeTask = compatibility.task;
    if (!activeTask) continue;
    const nonBookkeepingFiles = commit.files.filter((path) => !isBookkeepingPath(path, authoritative));
    if (nonBookkeepingFiles.length === 0) continue;
    return lineageFailure(
      `Commit ${shortenSha(commit.sha)} (${nonBookkeepingFiles[0]}) is compatible with active task ${activeTask.id} as well as another task; ownership is ambiguous and scope fails closed.`,
      "intervening",
      proven,
    );
  }
  const acceptedMergeCommits = new Set<string>();
  const approvedMirrors = new Map<string, string>();
  const mergeAttributions: TaskMergeAttribution[] = [];
  const anchorSideParentByMerge = new Map<string, string>();
  const descendsFromAnchor = new Set<string>([authoritativeHeadSha]);
  for (const commit of dagCommits) {
    const anchorSide = commit.parents.find((parent) => descendsFromAnchor.has(parent));
    if (!anchorSide) continue;
    descendsFromAnchor.add(commit.sha);
    if (commit.parents.length === 2) anchorSideParentByMerge.set(commit.sha, anchorSide);
  }
  const branchAncestors = (parent: string): Set<string> => {
    const ancestors = new Set<string>();
    const pending = [parent];
    while (pending.length > 0) {
      const sha = pending.pop();
      if (!sha || ancestors.has(sha)) continue;
      ancestors.add(sha);
      const commit = commitBySha.get(sha);
      if (commit) pending.push(...commit.parents);
    }
    return ancestors;
  };
  const ambiguousMerge = dagCommits.find((commit) => commit.parents.length === 2 && commit.mergeAmbiguity);
  if (ambiguousMerge?.mergeAmbiguity) {
    return lineageFailure(
      `${ambiguousMerge.mergeAmbiguity} Changed paths: ${ambiguousMerge.mergeResolutionFiles?.join(", ") || "unknown"}; scope fails closed.`,
      "intervening",
      proven,
      mergeAttributions,
    );
  }
  for (const merge of dagCommits.filter((commit) => commit.parents.length === 2)) {
    const anchorParent = anchorSideParentByMerge.get(merge.sha);
    const incomingParents = merge.parents.filter((parent) => parent !== anchorParent);
    if (merge.mergeResolutionFiles && merge.mergeResolutionFiles.length > 0) {
      const incoming = incomingParents.length === 1 ? commitBySha.get(incomingParents[0]!) : undefined;
      const mirror = historical && await proveMirroredEpochAmendment(rootDirectory, authoritative, historical.approvals, merge, incoming);
      if (!mirror || !incoming) {
        return lineageFailure(
          `Merge commit ${shortenSha(merge.sha)} (parents ${merge.parents.map(shortenSha).join(", ")}) contains unresolved merge-resolution paths: ${merge.mergeResolutionFiles.join(", ")}; scope fails closed.`,
          "intervening",
          proven,
          mergeAttributions,
        );
      }
      approvedMirrors.set(incoming.sha, mirror);
    }
    const retainedAncestors = anchorParent ? branchAncestors(anchorParent) : new Set<string>();
    // A nested merge can be wholly on the incoming side. In that case every
    // ancestor in the interval is incoming and needs independent proof.
    const ancestors = new Set(incomingParents.flatMap((parent) => [...branchAncestors(parent)]));
    const unproven = dagCommits.find((commit) => (
      ancestors.has(commit.sha)
      && !retainedAncestors.has(commit.sha)
      && (
        (commit.parents.length === 2 && !acceptedMergeCommits.has(commit.sha))
        || (
          commit.parents.length === 1
          && commit.files.length > 0
          && !proofByCommit.has(commit.sha)
          && !approvedMirrors.has(commit.sha)
          && !reconciledCommitIds.has(commit.sha)
        )
      )
    ));
    if (unproven) {
      const path = unproven.files[0] ?? "unproven merge";
      return lineageFailure(
        `Merge commit ${shortenSha(merge.sha)} (parents ${merge.parents.map(shortenSha).join(", ")}) includes unproven branch commit ${shortenSha(unproven.sha)} (${path}); merge attribution fails closed.`,
        "intervening",
        proven,
        mergeAttributions,
      );
    }
    const mergeFileCount = mergeAttributions.reduce((count, attribution) => count + attribution.files.length, 0) + merge.files.length;
    if (
      mergeAttributions.length + 1 > MAX_TASK_ATTRIBUTION_COMMITS
      || mergeFileCount > MAX_TASK_ATTRIBUTION_FILES
    ) {
      return lineageFailure(
        `Merge attribution for ${shortenSha(merge.sha)} (parents ${merge.parents.map(shortenSha).join(", ")}) exceeds the bounded proof limit (${MAX_TASK_ATTRIBUTION_COMMITS} merge commits / ${MAX_TASK_ATTRIBUTION_FILES} files); scope fails closed.`,
        "intervening",
        proven,
        mergeAttributions,
      );
    }
    acceptedMergeCommits.add(merge.sha);
    mergeAttributions.push({
      sha: merge.sha,
      parents: [...merge.parents],
      files: [...merge.files],
      inheritedFrom: [...(merge.inheritedFrom ?? [])],
    });
  }

  // A merge must not make a forbidden or out-of-scope anchor-side change
  // disappear merely because a later commit reverted its tree effect. Proven
  // task commits are excluded by their canonical proof; all other historical
  // anchor-side paths remain part of the merge safety decision.
  if (mergeAttributions.length > 0) {
    const activeTask = historical?.targetTask ?? taskFiles.find(({ task }) => task.id === authoritative.taskId)?.task;
    if (!activeTask) {
      return lineageFailure(
        `Active task ${authoritative.taskId} is missing from canonical task files; anchor-side merge scope cannot be proven.`,
        "unresolved",
        proven,
        mergeAttributions,
      );
    }
    let anchorSideSha = currentHead;
    while (anchorSideSha !== authoritative.headSha) {
      const anchorSideCommit = commitBySha.get(anchorSideSha);
      const nextParent = anchorSideCommit && (anchorSideCommit.parents.length === 2
        ? anchorSideParentByMerge.get(anchorSideSha)
        : anchorSideCommit.parents[0]);
      if (!anchorSideCommit || !nextParent) {
        return lineageFailure(
          `Merge anchor-side history from ${shortenSha(currentHead)} does not reach baseline ${shortenSha(authoritative.headSha)} inside the bounded DAG; scope fails closed.`,
          "intervening",
          proven,
          mergeAttributions,
        );
      }
      if (anchorSideCommit.parents.length === 1 && !proofByCommit.has(anchorSideCommit.sha)) {
        const historicalFiles = anchorSideCommit.files.filter((path) => !isBookkeepingPath(path, authoritative));
        const historicalScope = verifyTaskFileScope(activeTask, historicalFiles);
        const problematicPath = historicalScope.forbiddenTouchedFiles[0] ?? historicalScope.outOfScopeFiles[0];
        if (problematicPath) {
          return lineageFailure(
            `Merge anchor-side history includes commit ${shortenSha(anchorSideCommit.sha)} with forbidden or out-of-scope path ${problematicPath}; merge scope fails closed.`,
            "intervening",
            proven,
            mergeAttributions,
          );
        }
      }
      anchorSideSha = nextParent;
    }
  }

  const taskTimeline = taskRecords.filter((record) => record.taskId === authoritative.taskId);
  const claims = taskTimeline.filter((record) => (record.phase ?? "claim") === "claim");
  for (let index = 1; index < claims.length; index += 1) {
    const previousIndex = taskTimeline.indexOf(claims[index - 1]);
    const claimIndex = taskTimeline.indexOf(claims[index]);
    const hasHandoff = taskTimeline.slice(previousIndex + 1, claimIndex)
      .some((record) => record.phase === "release" || record.phase === "block");
    if (
      !hasHandoff
      && claims[index - 1].headSha
      && claims[index].headSha
      && claims[index - 1].headSha !== claims[index].headSha
    ) {
      return lineageFailure(
        `Claim baseline advanced from ${shortenSha(claims[index - 1].headSha)} to ${shortenSha(claims[index].headSha)} without a recorded release/block handoff; legacy lineage fails closed.`,
        "intervening",
        proven,
      );
    }
  }

  for (let index = 0; index < taskTimeline.length; index += 1) {
    const record = taskTimeline[index];
    if (record.phase !== "release" && record.phase !== "block") continue;
    const nextClaim = taskTimeline.slice(index + 1).find((entry) => (entry.phase ?? "claim") === "claim");
    if (!nextClaim) continue;
    if (!record.headSha || !nextClaim.headSha) {
      return lineageFailure("Release/reclaim records do not contain Git HEAD; scope lineage fails closed.", "intervening", proven);
    }
    const interval = await listGitDagCommits(rootDirectory, record.headSha, nextClaim.headSha);
    if (!interval.commits) {
      return lineageFailure(`Release/reclaim range ${shortenSha(record.headSha)}..${shortenSha(nextClaim.headSha)} cannot be traversed as a bounded DAG: ${interval.diagnostic ?? "unknown history error"}`, "intervening", proven, mergeAttributions);
    }
    let approvedHandoffHash: string | undefined;
    if (historical) {
      const targetHash = taskContractHash(historical.targetTask);
      try {
        const [before, after] = await Promise.all([record.headSha, nextClaim.headSha].map(async (sha) => (
          taskContractHash(parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `${sha}:${record.taskFile}`])))
        )));
        // The amendment still needs exact approval. Its committed contract may
        // precede the handoff while both claim records retain the old pin.
        if (before === targetHash && after === targetHash) approvedHandoffHash = targetHash;
      } catch {
        // Without both Git snapshots the original pinned handoff checks apply.
      }
    }
    const dirtyFile = snapshotDirtyDifference(record, nextClaim, approvedHandoffHash !== undefined);
    if (dirtyFile) {
      return lineageFailure(`Working-tree file ${dirtyFile} changed while the task was released; ownership is ambiguous and scope fails closed.`, "intervening", proven);
    }
    const materialContractCommit = await materialContractChangeInInterval(rootDirectory, record, interval.commits, approvedHandoffHash);
    if (materialContractCommit) {
      return lineageFailure(
        `Task contract changed in release/reclaim interval at ${shortenSha(materialContractCommit)}; task-file bookkeeping is not allowed to launder a material contract change.`,
        "intervening",
        proven,
        mergeAttributions,
      );
    }
    for (const commit of interval.commits) {
      if (commit.parents.length === 2 && acceptedMergeCommits.has(commit.sha)) continue;
      const taskDirectory = normalizeRepoPath(dirname(record.taskFile));
      const taskOnlyLifecycle = commit.files.length > 0 && commit.files.every((path) => (
        path.endsWith(".md")
        && (taskDirectory === "." || path.startsWith(`${taskDirectory}/`))
      ));
      if (taskOnlyLifecycle) continue;
      // Operator binding identifies the task's historical work, but it does
      // not authorize source changes between an actual release and reclaim.
      if (!proofByCommit.has(commit.sha)) {
        const nonBookkeepingFiles = commit.files.filter((path) => !isBookkeepingPath(path, authoritative));
        if (nonBookkeepingFiles.length === 0) continue;
        const file = nonBookkeepingFiles[0] ?? "no changed path";
        return lineageFailure(`Intervening commit ${shortenSha(commit.sha)} (${file}) has no canonical completed-task provenance in the merge DAG; scope fails closed.`, "intervening", proven, mergeAttributions);
      }
    }
  }

  const taskOwnedCommitFiles = new Set<string>();
  for (const commit of dagCommits) {
    if (proofByCommit.has(commit.sha)) continue;
    if (commit.parents.length === 2 && acceptedMergeCommits.has(commit.sha)) continue;
    for (const path of commit.files) {
      if (!isBookkeepingPath(path, authoritative)) taskOwnedCommitFiles.add(path);
    }
  }
  for (const proof of proofByCommit.values()) {
    for (const path of proof.attribution.files) {
      const otherTaskDirtyFingerprint = proof.taskBaselineDirtyFiles[path];
      if (
        otherTaskDirtyFingerprint !== undefined
        && path !== proof.taskFile
        && !isBookkeepingPath(path, authoritative)
        && authoritative.dirtyFiles[path] !== otherTaskDirtyFingerprint
      ) {
        return {
          lineageStatus: "intervening",
          lineageDiagnostic: `Task ${proof.attribution.taskId} commit ${shortenSha(proof.attribution.sha)} includes ${path}, which was already dirty at that task's baseline but is not the same pre-existing content at this task's baseline; ownership is ambiguous and scope fails closed.`,
          provenOtherTaskCommits: proven,
        };
      }
      if (
        (taskOwnedCommitFiles.has(path) && (!historical || proof.attribution.kind === "completion-bookkeeping"))
        || (authoritative.dirtyFiles[path] !== undefined && path !== proof.taskFile)
        || taskTimeline.some((record) => (
          (record.phase === "release" || record.phase === "block")
          && record.dirtyFiles[path] !== undefined
          && path !== proof.taskFile
        ))
      ) {
        return {
          lineageStatus: "intervening",
          lineageDiagnostic: `Task ${proof.attribution.taskId} commit ${shortenSha(proof.attribution.sha)} overlaps task-owned or pre-existing file ${path}; same-file attribution is ambiguous and scope fails closed.`,
          provenOtherTaskCommits: proven,
        };
      }
    }
  }

  let currentDirty: string[];
  try {
    currentDirty = (historical?.dirtyPaths ?? await listGitChangedFiles(rootDirectory, diagnosticSnapshot))
      .filter((path) => !isBookkeepingPath(path, authoritative));
  } catch (error: unknown) {
    return lineageFailure(`Current working-tree attribution is unreadable (${error instanceof Error ? error.message : String(error)}).`, "unresolved", proven);
  }
  for (const proof of proofByCommit.values()) {
    const overlap = currentDirty.find((path) => proof.attribution.files.includes(path));
    if (overlap) {
      return {
        lineageStatus: "intervening",
        lineageDiagnostic: `Task ${proof.attribution.taskId} commit ${shortenSha(proof.attribution.sha)} overlaps current working-tree file ${overlap}; same-file attribution is ambiguous and scope fails closed.`,
        provenOtherTaskCommits: proven,
      };
    }
  }

  let finalHead: string;
  try {
    finalHead = (await gitOutput(rootDirectory, ["rev-parse", "HEAD"])).trim();
  } catch (error: unknown) {
    return lineageFailure(`Current Git HEAD became unreadable during lineage evaluation (${error instanceof Error ? error.message : String(error)}).`, "unresolved", proven);
  }
  if (finalHead !== liveHead) {
    return lineageFailure(
      `Git HEAD changed from ${shortenSha(liveHead)} to ${shortenSha(finalHead)} while task lineage was evaluated; scope fails closed.`,
      "intervening",
      proven,
    );
  }

  if (discovery) {
    try {
      if (diagnosticSnapshot) diagnosticSnapshot.witnessLifecycleInventory(discovery);
      else await assertLifecycleSourceInventory(rootDirectory, discovery);
    } catch (error: unknown) {
      if (error instanceof LifecycleInputChanged) throw error;
      return lineageFailure(error instanceof Error ? error.message : String(error), "unresolved");
    }
  }
  return {
    lineageStatus: proven.length > 0 ? "attributed" : "clean",
    lineageHeadSha: currentHead,
    ...(proven.length > 0 ? { provenOtherTaskCommits: proven } : {}),
    ...(mergeAttributions.length > 0 ? { mergeCommits: mergeAttributions } : {}),
    ...(historical ? { foreignProofDigest: hashCandidatePart({
      completions: [...proofByCommit].map(([sha, proof]) => [sha, proof.completionProof]),
      mirroredAmendments: [...approvedMirrors],
      reconciliationDigest,
      ...(recoveredPins.length ? { recoveredPins: recoveredPins.sort() } : {}),
    }) } : {}),
  };
}

async function proveMergedEpochPredecessor(
  rootDirectory: string,
  predecessor: TaskClaimBaseline,
  records: readonly TaskClaimBaseline[],
  target: string,
  dirtyPaths: string[],
  targetTask: ProjectTask,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<{ digest: string; historicalPaths: string[] }> {
  if (!predecessor.headSha || !predecessor.taskContractSnapshot) {
    throw new Error("Merged epoch recovery requires a pinned Git predecessor contract.");
  }
  const graph = await inspectTaskPredecessorDag(rootDirectory, predecessor.headSha, target);
  const merges = graph.nodes.filter(({ parents }) => parents.length === 2);
  if (merges.length === 0) throw new Error("The recorded merged predecessor has no merge commits.");
  const pinnedTask = { ...parseTaskContractSnapshot(predecessor.taskContractSnapshot), state: "doing" as const, owner: predecessor.owner };
  const lineage = await resolveTaskBaselineLineage(rootDirectory, predecessor, records.slice(records.indexOf(predecessor)), diagnosticSnapshot, {
    headSha: target, dirtyPaths, task: pinnedTask, targetTask, approvals: records,
  });
  const provenMerges = new Set(lineage.mergeCommits?.map(({ sha }) => sha));
  const unprovenMerge = merges.find(({ sha }) => !provenMerges.has(sha));
  if ((lineage.lineageStatus !== "clean" && lineage.lineageStatus !== "attributed") || unprovenMerge) {
    const subject = unprovenMerge ? `Merge ${shortenSha(unprovenMerge.sha)}` : "Merged predecessor ownership";
    throw new Error(`${subject} remains unproven. Read-only inspection found ${graph.nodes.length} commits, ${merges.length} merges. ${lineage.lineageDiagnostic ?? "Canonical merge attribution is incomplete."}`);
  }

  const touched = new Map<string, Set<string>>();
  for (const node of graph.nodes) {
    for (const { changes } of node.edges) {
      for (const { path } of changes) {
        const commits = touched.get(path) ?? new Set<string>();
        if (node.parents.length === 1) commits.add(node.sha);
        touched.set(path, commits);
      }
    }
  }
  const dependencies = new Set(targetTask.dependsOn);
  const priorCarry = new Set(predecessor.carriedForwardFiles?.map(({ path }) => path));
  const dirty = new Set(dirtyPaths);
  const exclusions = (lineage.provenOtherTaskCommits ?? []).filter(({ sha, taskId, kind, files }) => (
    kind === "completion-bookkeeping" && dependencies.has(taskId) && files.length === 1
    && !priorCarry.has(files[0]!) && !dirty.has(files[0]!)
    && touched.get(files[0]!)?.size === 1 && touched.get(files[0]!)?.has(sha)
  ));
  const excludedPaths = new Set(exclusions.flatMap(({ files }) => files));
  const historicalPaths = [...touched.keys()].filter((path) => !excludedPaths.has(path)).sort();
  const digest = hashCandidatePart({
    protocol: "apk-merged-epoch-v1", graph: graph.digest, predecessor: predecessor.baselineId,
    targetContract: taskContractHash(targetTask), provenance: lineage.provenOtherTaskCommits ?? [],
    evidence: lineage.foreignProofDigest, exclusions, historicalPaths,
  });
  return { digest, historicalPaths };
}

async function validateMergedEpochPredecessors(
  rootDirectory: string,
  records: readonly TaskClaimBaseline[],
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<void> {
  if (records.filter(({ mergedPredecessorDigest }) => mergedPredecessorDigest).length > MAX_MERGED_EPOCH_PROOFS) {
    throw new Error(`The task exceeds the ${MAX_MERGED_EPOCH_PROOFS}-proof merged epoch replay limit.`);
  }
  const indexes = new Map(records.map(({ baselineId }, index) => [baselineId, index]));
  for (const [index, epoch] of records.entries()) {
    if (epoch.phase !== "epoch") continue;
    const predecessorIndex = indexes.get(epoch.predecessorBaselineId ?? "");
    const predecessor = predecessorIndex === undefined ? undefined : records[predecessorIndex];
    if (!predecessor?.headSha || !epoch.headSha || predecessor.headSha === epoch.headSha) {
      if (epoch.mergedPredecessorDigest) throw new Error("Merged epoch requires distinct Git predecessor and target anchors.");
      continue;
    }
    const objectIdPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
    if (!objectIdPattern.test(predecessor.headSha) || !objectIdPattern.test(epoch.headSha)) {
      throw new Error("An epoch predecessor or target is not a canonical Git commit ID.");
    }
    if (!epoch.mergedPredecessorDigest) {
      const merge = await gitOutput(rootDirectory, ["rev-list", "--merges", "--max-count=1", `${predecessor.headSha}..${epoch.headSha}`]);
      if (merge.trim()) throw new Error("Merged predecessor history requires a persisted ownership proof.");
      continue;
    }
    if (!epoch.taskContractSnapshot) throw new Error("Merged epoch is missing its pinned task contract.");
    const proof = await proveMergedEpochPredecessor(rootDirectory, predecessor, records.slice(0, index),
      epoch.headSha, Object.keys(epoch.dirtyFiles), parseTaskContractSnapshot(epoch.taskContractSnapshot), diagnosticSnapshot);
    const carried = new Set(epoch.carriedForwardFiles?.map(({ path }) => path));
    const requiredPaths = [...proof.historicalPaths, ...(predecessor.carriedForwardFiles ?? []).map(({ path }) => path)];
    if (proof.digest !== epoch.mergedPredecessorDigest
      || requiredPaths.some((path) => !isBookkeepingPath(path, predecessor) && !carried.has(path))) {
      throw new Error("Merged predecessor proof or carried scope does not match the recorded epoch.");
    }
  }
}

// Diagnose a mixed terminal commit while the interrupted task still has no
// owner. This is a refusal only. The positive proof for bookkeeping remains
// the single-parent, single-card transition in resolveCompletionBookkeepingCommit.
export async function pausedCompletionIssue(
  rootDirectory: string,
  records: readonly TaskClaimBaseline[],
  snapshot?: TaskDiagnosticSnapshot,
): Promise<string | undefined> {
  // A block can be followed by a release without another claim. Inspect
  // the whole unowned suffix, including commits before that last release.
  let start = records.length;
  while (start && ["block", "release"].includes(records[start - 1].phase ?? "")) start--;
  const pause = records[start];
  if (!pause?.headSha || pause.repository !== "git") return undefined;
  const directory = normalizeRepoPath(dirname(pause.taskFile));
  try {
    await requireTaskGitHistory(rootDirectory, snapshot);
    const head = (await gitOutput(rootDirectory, ["rev-parse", "HEAD"], snapshot)).trim();
    const conflicts = await gitPathsBounded(rootDirectory, [
      "diff", "--name-only", "-z", "--no-ext-diff", "--diff-filter=U", "--ignore-submodules=none",
    ], MAX_TASK_ATTRIBUTION_FILES);
    if (conflicts.length) return `Unresolved conflict at ${JSON.stringify(conflicts[0].slice(0, 180))}. Preserve the index and resolve the integration before reclaim.`;
    const range = await listGitDagCommits(rootDirectory, pause.headSha, head);
    if (!range.commits) return `Cannot inspect the paused interval before reclaim. ${range.diagnostic}`;
    const terminalCards = new Set<string>();
    for (const commit of range.commits) {
      // A merge's files include ordinary inherited differences against
      // both parents. Inspect incoming commits themselves and only actual
      // merge resolutions here.
      const merge = commit.parents.length === 2;
      if (commit.mergeAmbiguity) return commit.mergeAmbiguity;
      const paths = merge ? commit.mergeResolutionFiles ?? [] : commit.files;
      for (const path of paths) {
        const folder = normalizeRepoPath(dirname(path));
        const archived = folder === directory + "/archive";
        if (!path.endsWith(".md") || (!archived && folder !== directory) || path === pause.taskFile) continue;
        const read = async (sha: string, file = path) => {
          const bytes = await gitRevisionBlob(rootDirectory, sha, file);
          if (!bytes) return undefined;
          try { return parseTaskMarkdown(bytes.toString("utf8")); }
          catch { return undefined; } // Invalid contracts remain subject to ordinary scope and lint.
        };
        const after = await read(commit.sha);
        if (!after || after.id === pause.taskId || after.state !== "done") continue;
        const parents = await Promise.all(commit.parents.map(async sha =>
          await read(sha) ?? (archived ? read(sha, directory + path.slice(folder.length)) : undefined)));
        if (parents.every(task => task?.id === after.id && task.state === "done")) continue;
        terminalCards.add(path);
        if (!merge && commit.files.length === 1 && !archived) continue;
        const extras = commit.files.filter(file => file !== path);
        const sample = [path, ...extras.slice(0, 3)].map(file => JSON.stringify(file.slice(0, 65))).join(", ");
        return `Mixed completion ${commit.sha} for task ${after.id} during pause of ${pause.taskId}. `
          + `Preserve both tips. Inspect git show and obtain approval for card-only recovery before reclaim. `
          + `Paths: ${sample}${extras.length > 3 ? " (truncated)" : ""}`;
      }
    }
    if (terminalCards.size) {
      // Limit candidate comparisons to work under the current epoch.
      // Earlier foreign work between two handoffs is not A's own work.
      const epoch = latestTaskEpoch(records);
      const suffix = records.slice(epoch ? records.lastIndexOf(epoch) : 0, start + 1);
      const shared = new Set<string>(epoch?.carriedForwardFiles?.map(file => file.path));
      let active: string | undefined;
      let inspected = 0;
      for (const record of suffix) {
        // A dirty terminal card can be B's earlier block/release note.
        // Committed and epoch-carried touches still count independently.
        for (const path of Object.keys(record.dirtyFiles)) {
          if (!terminalCards.has(path)) shared.add(path);
        }
        if (record.phase !== "block" && record.phase !== "release") {
          active ??= record.headSha;
        } else if (active && record.headSha) {
          const prior = await listGitDagCommits(rootDirectory, active, record.headSha);
          inspected += prior.commits?.length ?? 0;
          if (!prior.commits || inspected > MAX_TASK_ATTRIBUTION_COMMITS) {
            return "Cannot bound earlier task changes before reclaim. Inspect the preserved handoffs.";
          }
          for (const node of prior.commits) {
            for (const path of node.mergeResolutionFiles ?? node.files) shared.add(path);
          }
          active = undefined;
        }
      }
      // Restoring a patch while paused can overlap B even if both
      // recorded handoffs were clean. Include staged and unstaged work.
      for (const path of await listGitChangedFiles(rootDirectory, snapshot)) shared.add(path);
      for (const node of range.commits) {
        const overlap = (node.mergeResolutionFiles ?? node.files).find(path => shared.has(path) && !isBookkeepingPath(path, pause));
        if (overlap) return `Commit ${node.sha} overlaps paused task ${pause.taskId} at ${JSON.stringify(overlap.slice(0, 175))}. `
          + "Preserve both tips. Resolve ownership and reverify in an approved recovery. A card-only commit cannot split shared edits.";
      }
    }
    if ((await gitOutput(rootDirectory, ["rev-parse", "HEAD"])).trim() !== head) {
      return "HEAD changed during paused interval inspection. Retry before reclaim.";
    }
  } catch {
    return "Cannot inspect complete Git history for the paused interval. Restore the original history before reclaim.";
  }
  return undefined;
}

export async function readTaskBaseline(
  rootDirectory: string,
  taskId: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<TaskClaimBaseline | undefined> {
  const load = async (): Promise<TaskClaimBaseline | undefined> => {
    const allRecords = await readAllTaskBaselineRecords(rootDirectory, diagnosticSnapshot);
    const records = allRecords.filter((record) => record.taskId === taskId);
    if (records.length === 0) {
      return undefined;
    }

    const epoch = latestTaskEpoch(records);
    const epochIndex = epoch ? records.lastIndexOf(epoch) : -1;
    // Once an epoch exists, only its append-only suffix is current. Older
    // evidence remains readable history, but cannot affect current attribution.
    const currentRecords = epoch ? records.slice(epochIndex) : records;
    const claims = currentRecords.filter((record) => (record.phase ?? "claim") === "claim");
    const authoritative = epoch ?? claims[0] ?? currentRecords[0] ?? records[0];
    try {
      await validateMergedEpochPredecessors(rootDirectory, records, diagnosticSnapshot);
    } catch (error: unknown) {
      return { ...authoritative, ...lineageFailure(`Verification epoch predecessor is unproven: ${error instanceof Error ? error.message : String(error)}`) };
    }
    const lastRecord = currentRecords[currentRecords.length - 1];
    // A task still released has no active candidate to attribute. Its next claim
    // will validate the complete release interval against the recorded handoff.
    if (lastRecord.phase === "release" || lastRecord.phase === "block") {
      let state: TaskState | undefined;
      try {
        const config = await readAgenticConfigFile(rootDirectory);
        const taskPath = await findTaskFile(rootDirectory, taskId, config.taskDirectory);
        state = (await loadTaskFile(taskPath)).task.state;
      } catch {
        state = undefined;
      }
      if (state === undefined) {
        return {
          ...authoritative,
          lineageStatus: "unresolved",
          lineageDiagnostic: `Trailing ${lastRecord.phase} handoff exists but the current task state is unreadable; lineage cannot be proven.`,
        };
      }
      const expectedState = lastRecord.phase === "release" ? "todo" : "blocked";
      if (state !== expectedState) {
        return {
          ...authoritative,
          lineageStatus: "intervening",
          lineageDiagnostic: `Trailing ${lastRecord.phase} handoff exists while task ${taskId} is ${state}; expected ${expectedState}.`,
        };
      }
      const issue = await pausedCompletionIssue(rootDirectory, currentRecords, diagnosticSnapshot);
      if (issue) return { ...authoritative, ...lineageFailure(issue) };
      return { ...authoritative, lineageStatus: "clean" };
    }
    const lineage = await resolveTaskBaselineLineage(rootDirectory, authoritative, currentRecords, diagnosticSnapshot);
    return { ...authoritative, ...lineage };
  };
  return diagnosticSnapshot ? diagnosticSnapshot.memo(rootDirectory, `baseline:${taskId}`, load) : load();
}

export async function listTaskChangedFilesSinceBaseline(
  rootDirectory: string,
  baseline: TaskClaimBaseline,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<string[]> {
  if (baseline.repository === "git" && baseline.headSha) {
    if (diagnosticSnapshot) diagnosticSnapshot.assertLocation(rootDirectory);
    else await requireLifecycleCheckoutRoot(rootDirectory);
    const committedAndWorking = await gitPaths(rootDirectory, [
      "-c",
      "core.filemode=true",
      "diff",
      "--name-only",
      "--no-renames",
      "--no-ext-diff",
      "--ignore-submodules=none",
      "-z",
      baseline.headSha,
    ], diagnosticSnapshot);
    // A staged edit can diverge from the worktree while the worktree itself is
    // restored to the claim baseline. The baseline-to-worktree diff then hides
    // that path, so include the index inventory before validating equality.
    const staged = await gitPaths(rootDirectory, [
      "-c",
      "core.filemode=true",
      "diff",
      "--cached",
      "--name-only",
      "--no-renames",
      "--ignore-submodules=none",
      "-z",
    ], diagnosticSnapshot);
    const untracked = await gitPaths(rootDirectory, ["ls-files", "--others", "--exclude-standard", "-z"], diagnosticSnapshot);
    const nested = await changedNestedGitlinkPaths(rootDirectory, diagnosticSnapshot);
    return [...new Set([...committedAndWorking, ...staged, ...untracked, ...nested].map(normalizeGitPath))].sort();
  }

  throw new TaskGitComparisonError(
    ["baseline"],
    new Error("task baseline has no resolvable Git HEAD; current paths must be supplied explicitly"),
  );
}

/**
 * Epoch recovery must inspect history, not only the endpoint tree. A path that
 * was created and deleted (or modified and restored) still belongs to the
 * predecessor interval and must remain visible at the new anchor.
 */
async function listTaskEpochChangedFilesSinceBaseline(
  rootDirectory: string,
  baseline: TaskClaimBaseline,
  proveMerged: (target: string) => Promise<string[]>,
): Promise<{ all: string[]; historical: string[]; workingTree: string[] }> {
  if (baseline.repository !== "git" || !baseline.headSha) {
    throw new TaskGitComparisonError(
      ["baseline"],
      new Error("epoch recovery requires a resolvable Git HEAD"),
    );
  }

  const currentHead = (await gitOutput(rootDirectory, ["rev-parse", "HEAD"])).trim();
  const historicalPaths = new Set<string>();
  if (currentHead !== baseline.headSha) {
    try {
      await gitOutput(rootDirectory, ["merge-base", "--is-ancestor", baseline.headSha, currentHead]);
    } catch (error: unknown) {
      throw new Error(`Epoch recovery requires the predecessor HEAD to be an ancestor of current HEAD; unsupported history fails closed (${error instanceof Error ? error.message : String(error)}).`);
    }

    const lines = (await gitOutput(rootDirectory, [
      "rev-list", "--reverse", "--topo-order", "--parents", `${baseline.headSha}..${currentHead}`,
    ])).split(/\r?\n/).filter((line) => line.length > 0);
    if (lines.length > MAX_TASK_EPOCH_COMMITS) {
      throw new Error(`Epoch recovery history exceeds the ${MAX_TASK_EPOCH_COMMITS}-commit safety bound.`);
    }

    // A topological walk of a DAG does not put every commit immediately
    // after its parent. Find an actual merge before reporting unsupported
    // history; a one-parent side-branch commit does not prove a rewrite.
    if (lines.some((line) => line.split(" ").length > 2)) {
      for (const path of await proveMerged(currentHead)) historicalPaths.add(path);
    } else {
      let previous = baseline.headSha;
      for (const line of lines) {
        const [sha, ...parents] = line.split(" ");
        if (!sha || parents.length !== 1 || parents[0] !== previous) {
          throw new Error(`Epoch recovery cannot establish a complete single-parent predecessor history at ${shortenSha(sha)}; unsupported history fails closed.`);
        }
        const commitFiles = await gitPaths(rootDirectory, [
          "diff-tree", "--no-commit-id", "--name-only", "--no-renames", "--ignore-submodules=none", "-r", "-z", sha,
        ]);
        if (commitFiles.length > MAX_TASK_ATTRIBUTION_FILES) {
          throw new Error(`Epoch recovery commit ${shortenSha(sha)} exceeds the ${MAX_TASK_ATTRIBUTION_FILES}-file safety bound.`);
        }
        for (const path of commitFiles) historicalPaths.add(normalizeGitPath(path));
        previous = sha;
      }
      if (previous !== currentHead) {
        throw new Error("Epoch recovery could not prove a complete linear predecessor history; scope fails closed.");
      }
    }
  }

  const workingTreePaths = await gitPaths(rootDirectory, [
    "-c", "core.filemode=true", "diff", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z", baseline.headSha,
  ]);
  const untracked = await gitPaths(rootDirectory, ["ls-files", "--others", "--exclude-standard", "-z"]);
  const workingTree = [...new Set([...workingTreePaths, ...untracked].map(normalizeGitPath))].sort();
  return {
    all: [...new Set([...historicalPaths, ...workingTree])].sort(),
    historical: [...historicalPaths].sort(),
    workingTree,
  };
}

/** Check the first native linear epoch while the task and run locks are held.
 * This authorizes only interruption of a prior run, never reuse of its evidence.
 */
export async function provesRebootPredecessor(
  rootDirectory: string, prior: VerificationRunRecord, recovery: VerificationRunRecord,
): Promise<boolean> {
  const rows = await readTaskBaselineHistory(rootDirectory, prior.taskId);
  const claim = rows[0];
  const epoch = rows.at(-1);
  if (claim?.phase !== "claim" || epoch?.phase !== "epoch" || !claim.taskContractSnapshot
    || !epoch.epochPublicationDigest || epoch.predecessorEpochId || epoch.mergedPredecessorDigest
    || epoch.predecessorBaselineId !== claim.baselineId || prior.checkout?.baselineId !== claim.baselineId
    || recovery.checkout?.baselineId !== epoch.baselineId || recovery.checkout.headSha !== epoch.headSha
    || !claim.headSha || !epoch.headSha || !prior.checkout.headSha
    || !claim.taskContractHash || epoch.taskContractSnapshot !== claim.taskContractSnapshot
    || !epoch.carriedForwardFiles || !epoch.epochId || epoch.epochId !== taskEpochIdentity(epoch)) return false;

  const taskPath = await findTaskFile(rootDirectory, prior.taskId, (await readAgenticConfigFile(rootDirectory)).taskDirectory);
  const { task } = await loadTaskFile(taskPath);
  if (task.owner !== prior.owner || !["doing", "review"].includes(task.state)
    || normalizeRepoPath(relative(rootDirectory, taskPath)) !== claim.taskFile
    || taskContractHash(task) !== claim.taskContractHash) return false;

  // Recompute native IDs and require one uninterrupted owner and contract.
  const seen = new Set<string>();
  let active = false;
  let previousTime = -Infinity;
  let activeAtStart = false;
  let previousPhase: TaskBaselinePhase | undefined;
  for (const row of rows) {
    const { taskId, owner, time, headSha, phase } = row;
    const timestamp = Date.parse(time);
    if (row.repository !== "git" || !headSha || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(headSha)
      || owner !== prior.owner || row.taskFile !== claim.taskFile || row.taskContractHash !== claim.taskContractHash
      || row.contractAmendment || row.mergedPredecessorDigest || !phase || seen.has(row.baselineId)
      || !Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== time || timestamp <= previousTime
      || row.baselineId !== `baseline:${hashCandidatePart({
        taskId, owner, time, headSha, changedFiles: Object.keys(row.dirtyFiles).sort(), phase,
      })}`) return false;
    seen.add(row.baselineId);
    previousTime = timestamp;
    if (phase === "epoch") {
      if (!active || row !== epoch || timestamp <= Date.parse(prior.time)) return false;
    } else {
      if (phase === "claim" && (active || (row !== claim && previousPhase !== "release")
        || row.taskContractSnapshot !== claim.taskContractSnapshot)) return false;
      if (phase === "block" && !active) return false;
      if (phase === "release" && !active && previousPhase !== "block") return false;
      active = phase === "claim";
      if (timestamp <= Date.parse(prior.time)) activeAtStart = active;
    }
    previousPhase = phase;
  }
  if (!activeAtStart || previousTime > Date.parse(recovery.time)) return false;
  await requireCompleteGitHistory(rootDirectory);
  const { commits } = await listGitDagCommits(rootDirectory, claim.headSha, epoch.headSha);
  if (!commits || commits.some(commit => commit.parents.length !== 1)
    || await materialContractChangeInInterval(rootDirectory, claim, commits)) return false;
  const heads = [claim.headSha, ...commits.map(commit => commit.sha)];
  const runIndex = heads.indexOf(prior.checkout.headSha);
  if (runIndex < 0 || rows.some((row, index) => {
    const position = heads.indexOf(row.headSha!);
    return position < 0 || (index > 0 && position < heads.indexOf(rows[index - 1].headSha!))
      || (Date.parse(row.time) <= Date.parse(prior.time) ? position > runIndex : position < runIndex);
  })) return false;

  // Every committed touch, including a subsequent revert, and every live
  // material edit must be present with its current fingerprint at this epoch.
  const carried = epoch.carriedForwardFiles;
  const paths = new Set(carried.map(entry => entry.path));
  const changed = (await listGitChangedFiles(rootDirectory)).filter(path => path !== TASK_BASELINE_JOURNAL_LOCK);
  const dirty = Object.fromEntries((await fingerprintChangedFiles(rootDirectory, changed)).map(row => [row.path, row.sha256]));
  if (epoch.epochPublicationDigest !== epochPublicationDigest(claim, claim.taskContractHash, epoch.headSha, dirty,
    await gitIndexEntries(rootDirectory, changed), await gitIndexFlags(rootDirectory, changed))) return false;
  const required = [...commits.flatMap(commit => commit.files), ...Object.keys(epoch.dirtyFiles), ...changed];
  if (paths.size !== carried.length || required.some(path => !isDefaultBookkeepingPath(path, claim.taskFile) && !paths.has(path))) return false;
  const fingerprints = await fingerprintChangedFiles(rootDirectory, [...paths]);
  return fingerprints.every((entry, i) => entry.sha256 === carried[i].sha256)
    && (await gitOutput(rootDirectory, ["rev-parse", "HEAD"])).trim() === epoch.headSha;
}

async function taskBaselineSnapshotDiagnostic(
  rootDirectory: string,
  baseline: TaskClaimBaseline | undefined,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<string | undefined> {
  if (
    !baseline
    || baseline.repository !== "git"
    || !baseline.lineageHeadSha
    || (baseline.lineageStatus !== "clean" && baseline.lineageStatus !== "attributed")
  ) return undefined;

  let currentHead: string;
  try {
    currentHead = (await gitOutput(rootDirectory, ["rev-parse", "HEAD"])).trim();
  } catch (error: unknown) {
    return `Current Git HEAD is unreadable after lineage evaluation (${error instanceof Error ? error.message : String(error)}); scope fails closed.`;
  }
  if (currentHead !== baseline.lineageHeadSha) {
    return `Git HEAD changed from ${shortenSha(baseline.lineageHeadSha)} to ${shortenSha(currentHead)} after lineage evaluation; scope fails closed.`;
  }

  const excludedPaths = new Set((baseline.provenOtherTaskCommits ?? []).flatMap((commit) => commit.files));
  if (excludedPaths.size > 0) {
    let dirtyFiles: string[];
    try {
      dirtyFiles = await listGitChangedFiles(rootDirectory, diagnosticSnapshot);
    } catch (error: unknown) {
      return `Current working-tree attribution is unreadable after lineage evaluation (${error instanceof Error ? error.message : String(error)}); scope fails closed.`;
    }
    const overlap = dirtyFiles.find((path) => excludedPaths.has(path));
    if (overlap) {
      return `Task-attributed working-tree file ${overlap} overlaps an excluded task commit after lineage evaluation; scope fails closed.`;
    }
  }

  try {
    currentHead = (await gitOutput(rootDirectory, ["rev-parse", "HEAD"])).trim();
  } catch (error: unknown) {
    return `Current Git HEAD became unreadable during candidate capture (${error instanceof Error ? error.message : String(error)}); scope fails closed.`;
  }
  if (currentHead !== baseline.lineageHeadSha) {
    return `Git HEAD changed to ${shortenSha(currentHead)} during candidate capture; scope fails closed.`;
  }
  return undefined;
}

export async function captureTaskScope(options: {
  rootDirectory: string;
  task: ProjectTask;
  taskPath?: string;
  baseline?: TaskClaimBaseline;
  changedFiles?: readonly string[];
  diagnosticSnapshot?: TaskDiagnosticSnapshot;
}): Promise<TaskScopeSnapshot> {
  const diagnostics: string[] = [];
  let comparisonKnown = true;
  let rawChangedFiles: readonly string[] = options.changedFiles ?? [];

  const beforeLineageCheck = await taskBaselineSnapshotDiagnostic(options.rootDirectory, options.baseline, options.diagnosticSnapshot);
  if (beforeLineageCheck) {
    comparisonKnown = false;
    diagnostics.push(beforeLineageCheck);
  }

  if (options.changedFiles === undefined) {
    try {
      rawChangedFiles = options.baseline
        ? await listTaskChangedFilesSinceBaseline(options.rootDirectory, options.baseline, options.diagnosticSnapshot)
        : await listGitChangedFiles(options.rootDirectory, options.diagnosticSnapshot);
    } catch (error: unknown) {
      comparisonKnown = false;
      diagnostics.push(error instanceof Error ? error.message : String(error));
      rawChangedFiles = [];
      if (options.baseline?.repository === "none") {
        diagnostics.push("Non-Git task baseline has no explicit candidate paths; repository-wide change discovery is unavailable.");
      }
    }
  }

  const afterLineageCheck = await taskBaselineSnapshotDiagnostic(options.rootDirectory, options.baseline, options.diagnosticSnapshot);
  if (afterLineageCheck) {
    comparisonKnown = false;
    diagnostics.push(afterLineageCheck);
  }

  const normalizedTaskPath = options.taskPath
    ? normalizeRepoPath(options.taskPath)
    : undefined;
  const scope = options.baseline
    ? await verifyTaskFileScopeSinceBaseline(
      options.rootDirectory,
      options.task,
      rawChangedFiles,
      comparisonKnown ? options.baseline : { ...options.baseline, provenOtherTaskCommits: undefined, mergeCommits: undefined },
      options.diagnosticSnapshot,
    )
    : verifyTaskFileScope(
      options.task,
      normalizedTaskPath
        ? rawChangedFiles.filter((path) => !isDefaultBookkeepingPath(normalizeRepoPath(path), normalizedTaskPath))
        : rawChangedFiles,
  );
  if (scope.attribution?.diagnostics.some((diagnostic) => diagnostic.startsWith("Carried-forward path "))) {
    comparisonKnown = false;
    diagnostics.push("A carried-forward path overlaps another task's excluded commit; ownership is ambiguous and scope fails closed.");
  }

  const lineage = options.baseline?.lineageStatus;
  if (
    options.baseline?.repository === "git"
    && lineage !== undefined
    && lineage !== "clean"
    && lineage !== "attributed"
  ) {
    comparisonKnown = false;
    diagnostics.push(
      options.baseline.lineageDiagnostic
        ?? `Task baseline lineage is ${lineage}; scope comparison fails closed.`,
    );
  }

  return {
    ...scope,
    comparisonKnown,
    diagnostics: [...new Set([
      ...(scope.attribution?.diagnostics ?? []),
      ...diagnostics,
    ])],
  };
}

export async function verifyTaskFileScopeSinceBaseline(
  rootDirectory: string,
  task: ProjectTask,
  changedFiles: readonly string[],
  baseline: TaskClaimBaseline,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<TaskFileScopeResult> {
  const carriedForwardPaths = (baseline.carriedForwardFiles ?? []).map(({ path }) => normalizeRepoPath(path));
  const allNormalizedChanged = [...new Set([
    ...changedFiles.map(normalizeRepoPath),
    ...carriedForwardPaths,
  ])]
    .filter((file) => file.length > 0)
    .sort();
  // Failed lineage can include observations from before a conflict. None of
  // those observations can hide a path from scope or authorize an exclusion.
  const excludedCommits = baseline.provenOtherTaskCommits ?? [];
  const proven = baseline.lineageStatus === "attributed" ? excludedCommits : [];
  const carriedForwardSet = new Set(carriedForwardPaths);
  const allExcludedFileSet = new Set(proven.flatMap((commit) => commit.files.map(normalizeRepoPath)));
  const ambiguousCarriedFiles = allNormalizedChanged.filter((file) => (
    carriedForwardSet.has(file) && allExcludedFileSet.has(file)
  ));
  const excludedFileSet = new Set([...allExcludedFileSet].filter((file) => !carriedForwardSet.has(file)));
  const excludedFiles = allNormalizedChanged.filter((file) => excludedFileSet.has(file));
  const normalizedChanged = allNormalizedChanged.filter((file) => !excludedFileSet.has(file));
  const fingerprints = Object.fromEntries(
    (await fingerprintChangedFiles(rootDirectory, normalizedChanged, diagnosticSnapshot))
      .map(({ path, sha256 }) => [path, sha256]),
  );
  const hasPotentialPreExisting = normalizedChanged.some((file) => (
    !isBookkeepingPath(file, baseline)
    && !carriedForwardSet.has(file)
    && baseline.dirtyFiles[file] !== undefined
    && baseline.dirtyFiles[file] === fingerprints[file]
  ));
  const stagedPaths = baseline.repository === "git" && hasPotentialPreExisting
    ? await stagedPathsForAttribution(rootDirectory)
    : new Set<string>();
  if (baseline.repository === "git" && hasPotentialPreExisting) {
    const observed = Object.fromEntries(
      (await fingerprintChangedFiles(rootDirectory, normalizedChanged)).map(({ path, sha256 }) => [path, sha256]),
    );
    if (JSON.stringify(observed) !== JSON.stringify(fingerprints)) {
      throw new TaskGitComparisonError(["scope snapshot"], new Error("Working-tree paths changed during staged attribution; scope fails closed."));
    }
  }
  const attributedFiles: string[] = [];
  const preExistingFiles: string[] = [];
  const bookkeepingFiles: string[] = [];
  for (const file of normalizedChanged) {
    if (isBookkeepingPath(file, baseline)) {
      bookkeepingFiles.push(file);
    } else if (carriedForwardSet.has(file)) {
      // A carried path is deliberately never reclassified as pre-existing at
      // the new anchor. Its current content remains part of task scope.
      attributedFiles.push(file);
    } else if (baseline.dirtyFiles[file] !== undefined && baseline.dirtyFiles[file] === fingerprints[file] && !stagedPaths.has(file)) {
      preExistingFiles.push(file);
    } else {
      attributedFiles.push(file);
    }
  }
  const scope = verifyTaskFileScope(task, attributedFiles);
  return {
    ...scope,
    attribution: {
      baselineId: baseline.baselineId,
      attributedFiles,
      carriedForwardFiles: carriedForwardPaths.filter((file) => !excludedFileSet.has(file)).sort(),
      preExistingFiles,
      bookkeepingFiles,
      excludedFiles,
      excludedCommits,
      lineageStatus: baseline.lineageStatus ?? "clean",
      ...(baseline.mergeCommits && baseline.mergeCommits.length > 0 ? { mergeCommits: baseline.mergeCommits } : {}),
      diagnostics: [
        ...baseline.diagnostics,
        ...(baseline.lineageDiagnostic ? [baseline.lineageDiagnostic] : []),
        ...ambiguousCarriedFiles.map((file) => (
          `Carried-forward path ${file} overlaps another task's excluded commit; ownership is ambiguous and scope fails closed.`
        )),
      ],
    },
  };
}

export interface TaskAttributionApprovalResult {
  valid: boolean;
  evidenceId?: string;
  acceptedCommits: string[];
  acceptedFiles: string[];
  diagnostics: string[];
}

/**
 * Validate an explicit operator approval for an interrupted task's disputed
 * history. The approval covers complete, named commits only; it never turns a
 * current working-tree edit into pre-existing work.
 */
export async function validateTaskAttributionApproval(options: {
  rootDirectory: string;
  task: ProjectTask;
  baseline?: TaskClaimBaseline;
  changedFiles: readonly string[];
  outOfScopeFiles: readonly string[];
  forbiddenTouchedFiles: readonly string[];
  acceptedCommits: readonly string[];
  // 0369: Historical re-proof validates the approval against the head pinned
  // by the completion record instead of the live HEAD, and skips the live
  // working-tree overlap check because current edits are outside the
  // completion candidate. Live callers omit this and keep live semantics.
  pinnedHeadSha?: string;
  diagnosticSnapshot?: TaskDiagnosticSnapshot;
}): Promise<TaskAttributionApprovalResult> {
  const diagnostics: string[] = [];
  const acceptedCommits = [...new Set(options.acceptedCommits.map((commit) => commit.trim()).filter(Boolean))];
  if (acceptedCommits.length === 0) {
    diagnostics.push("Attribution approval requires at least one commit SHA.");
  }
  if (acceptedCommits.length > MAX_TASK_ATTRIBUTION_COMMITS) {
    diagnostics.push(`Attribution approval names more than ${MAX_TASK_ATTRIBUTION_COMMITS} commits.`);
  }
  if (acceptedCommits.some((commit) => !/^[0-9a-f]{40}$/i.test(commit))) {
    diagnostics.push("Attribution approval requires full 40-character commit SHAs.");
  }
  const baseline = options.baseline;
  if (!baseline || baseline.repository !== "git" || !baseline.headSha) {
    diagnostics.push("Attribution approval requires a Git task baseline.");
  }
  let currentHead = "";
  let chain: GitCommitNode[] = [];
  let firstParentChain = new Set<string>();
  if (baseline?.headSha) {
    try {
      const pinnedHeadSha = options.pinnedHeadSha?.trim();
      currentHead = pinnedHeadSha ?? (await gitOutput(options.rootDirectory, ["rev-parse", "HEAD"])).trim();
      if (currentHead === baseline.headSha) {
        diagnostics.push("Attribution approval requires committed history after the task baseline.");
      }
      const result = await listGitDagCommits(options.rootDirectory, baseline.headSha, currentHead);
      if (!result.commits) {
        diagnostics.push(result.diagnostic ?? "The intervening Git history cannot be proven.");
      } else {
        chain = result.commits;
      }
      const firstParentLines = (await gitOutput(options.rootDirectory, [
        "rev-list",
        "--first-parent",
        "--ancestry-path",
        `--max-count=${MAX_TASK_ATTRIBUTION_COMMITS + 1}`,
        "--parents",
        `${baseline.headSha}..${currentHead}`,
      ])).split(/\r?\n/).filter((line) => line.length > 0);
      if (firstParentLines.length > MAX_TASK_ATTRIBUTION_COMMITS) {
        diagnostics.push(`Git first-parent history exceeds the ${MAX_TASK_ATTRIBUTION_COMMITS}-commit attribution limit.`);
      } else {
        firstParentChain = new Set(firstParentLines.map((line) => line.split(" ")[0]));
      }
    } catch (error: unknown) {
      diagnostics.push(`The intervening Git history cannot be read (${error instanceof Error ? error.message : String(error)}).`);
    }
  }

  const chainBySha = new Map(chain.map((commit) => [commit.sha, commit]));
  const acceptedNodes = acceptedCommits.map((sha) => chainBySha.get(sha));
  if (acceptedNodes.some((commit) => commit === undefined)) {
    diagnostics.push("Attribution approval names a commit outside the task's bounded baseline-to-HEAD history.");
  }
  if (acceptedNodes.some((commit) => commit !== undefined && commit.parents.length !== 1)) {
    diagnostics.push("Attribution approval cannot name merge commits; approve their linear task commits separately.");
  }
  if (acceptedNodes.some((commit) => commit !== undefined && !firstParentChain.has(commit.sha))) {
    diagnostics.push("Attribution approval can name only commits on the task baseline's first-parent history; side-branch commits fail closed.");
  }
  if (chain.some((commit) => !firstParentChain.has(commit.sha))) {
    diagnostics.push("Attribution approval cannot bypass unapproved side-branch history, even when its paths overlap approved commits.");
  }
  if (chain.some((commit) => commit.parents.length > 1)) {
    diagnostics.push("Attribution approval cannot bypass merge history or merge-resolution changes; resolve merges before approval.");
  }

  const acceptedFiles = [...new Set((acceptedNodes.filter((commit): commit is GitCommitNode => commit !== undefined)
    .flatMap((commit) => commit.files.map(normalizeRepoPath))))].sort();
  const approvedShaSet = new Set(acceptedCommits);
  const approvedByFile = new Map<string, Set<string>>();
  const unapprovedByFile = new Map<string, Set<string>>();
  for (const commit of chain) {
    const target = approvedShaSet.has(commit.sha) ? approvedByFile : unapprovedByFile;
    for (const path of commit.files.map(normalizeRepoPath)) {
      if (isDefaultBookkeepingPath(path, baseline?.taskFile ?? "")) continue;
      const shas = target.get(path) ?? new Set<string>();
      shas.add(commit.sha);
      target.set(path, shas);
    }
  }
  for (const [path, approved] of approvedByFile) {
    if (unapprovedByFile.has(path)) {
      diagnostics.push(
        "Attribution approval cannot divide ownership of "
        + path
        + " between approved commit(s) "
        + [...approved].map(shortenSha).join(", ")
        + " and unapproved commit(s) "
        + [...(unapprovedByFile.get(path) ?? [])].map(shortenSha).join(", ")
        + ".",
      );
    }
  }
  for (const commit of chain) {
    if (approvedShaSet.has(commit.sha)) continue;
    const nonBookkeepingFiles = commit.files
      .map(normalizeRepoPath)
      .filter((path) => !isDefaultBookkeepingPath(path, baseline?.taskFile ?? ""));
    const scope = verifyTaskFileScope(options.task, nonBookkeepingFiles);
    if (scope.outOfScopeFiles.length > 0 || scope.forbiddenTouchedFiles.length > 0) {
      const paths = [...new Set([
        ...scope.outOfScopeFiles,
        ...scope.forbiddenTouchedFiles,
      ])].sort();
      diagnostics.push(
        "Unapproved commit "
        + commit.sha
        + " changes forbidden or out-of-scope paths: "
        + paths.join(", ")
        + ". Approve that exact commit or repair the history; approval of another commit cannot cover it.",
      );
    }
  }
  const disputedFiles = [...new Set([
    ...options.outOfScopeFiles,
    ...options.forbiddenTouchedFiles,
  ].map(normalizeRepoPath))].filter(Boolean).sort();
  const uncoveredFiles = disputedFiles.filter((file) => !acceptedFiles.includes(file));
  if (uncoveredFiles.length > 0) {
    diagnostics.push(`Attribution approval does not cover disputed paths: ${uncoveredFiles.join(", ")}.`);
  }

  // 0369: The live working-tree overlap check only applies to live
  // validation; a historical re-proof must not let current edits influence an
  // approval that was already recorded against the pinned history.
  if (currentHead && options.pinnedHeadSha === undefined) {
    const workingTreeFiles = (await listGitChangedFiles(options.rootDirectory, options.diagnosticSnapshot))
      .map(normalizeRepoPath)
      .filter((file) => !isDefaultBookkeepingPath(file, baseline?.taskFile ?? ""));
    const acceptedWorkingTreeOverlap = workingTreeFiles.filter((file) => acceptedFiles.includes(file));
    if (acceptedWorkingTreeOverlap.length > 0) {
      diagnostics.push(`Attribution approval cannot cover current working-tree edits: ${acceptedWorkingTreeOverlap.join(", ")}.`);
    }
  }

  return {
    valid: diagnostics.length === 0,
    acceptedCommits,
    acceptedFiles,
    diagnostics,
  };
}

export async function currentTaskAttributionApproval(options: {
  rootDirectory: string;
  task: ProjectTask;
  baseline?: TaskClaimBaseline;
  subject: TaskEvidenceCandidateSubject;
  changedFiles: readonly string[];
  outOfScopeFiles: readonly string[];
  forbiddenTouchedFiles: readonly string[];
  // 0369: Historical re-proof selects only the attribution decisions pinned
  // by the completion-time snapshot and validates them against the pinned
  // completion head. Live callers omit both and keep live selection.
  decisionIds?: readonly string[];
  pinnedHeadSha?: string;
  diagnosticSnapshot?: TaskDiagnosticSnapshot;
}): Promise<TaskAttributionApprovalResult | undefined> {
  const records = (await readTaskEvidence(options.rootDirectory, options.task.id, options.diagnosticSnapshot))
    .filter((record) => (
      record.type === "human-decision"
      && record.decision === "accept-attribution"
      && record.gateEligible === true
      && Array.isArray(record.acceptedCommits)
      && (options.decisionIds === undefined || options.decisionIds.includes(record.id))
      && compareTaskEvidenceFreshness(record, options.subject).freshness === "current"
    ))
    .sort((left, right) => left.time.localeCompare(right.time) || left.id.localeCompare(right.id));
  const eligibleRecords: TaskEvidenceRecord[] = [];
  for (const record of records) {
    if (record.actor === record.agent) continue;
    try {
      await requireAgent(options.rootDirectory, record.agent, options.diagnosticSnapshot);
    } catch {
      continue;
    }
    eligibleRecords.push(record);
  }
  const record = eligibleRecords.at(-1);
  if (!record) return undefined;
  return validateTaskAttributionApproval({
    rootDirectory: options.rootDirectory,
    task: options.task,
    baseline: options.baseline,
    changedFiles: options.changedFiles,
    outOfScopeFiles: options.outOfScopeFiles,
    forbiddenTouchedFiles: options.forbiddenTouchedFiles,
    acceptedCommits: record.acceptedCommits ?? [],
    ...(options.pinnedHeadSha !== undefined ? { pinnedHeadSha: options.pinnedHeadSha } : {}),
    diagnosticSnapshot: options.diagnosticSnapshot,
  }).then((approval) => ({ ...approval, evidenceId: record.id }));
}

const MAX_NAMED_LOCAL_INPUTS = 5;

function nameLocalInputs(paths: readonly string[]): string {
  const more = paths.length - MAX_NAMED_LOCAL_INPUTS;
  return paths.slice(0, MAX_NAMED_LOCAL_INPUTS).map((path) => JSON.stringify(path)).join(", ")
    + (more > 0 ? ` and ${more} more` : "");
}

/** A local file can satisfy a check while being absent from the commit.
 * Dependencies and build output do so routinely, so name these files
 * without blocking or changing ownership (ADR-0175). Never throws. */
export async function localTaskInputWarnings(
  root: string,
  task: ProjectTask,
  baseline: TaskClaimBaseline | undefined,
  attributed: readonly string[],
  snapshot?: TaskDiagnosticSnapshot,
): Promise<string[]> {
  if (baseline?.repository !== "git" || (task.state !== "doing" && task.state !== "review")) return [];
  const patterns = task.allowedFiles.map(patternToRegex);
  const allowed = (path: string) => path !== "docs/progress.md"
    && patterns.some((pattern) => pattern.test(path)) && !isBookkeepingPath(path, baseline);
  const warnings: string[] = [];
  try {
    const included = new Set(attributed);
    const inherited = new Set(Object.keys(baseline.dirtyFiles).filter((path) => !included.has(path) && allowed(path)));
    // Matching the pre-claim fingerprint alone is insufficient. The owner
    // may already have committed those exact bytes.
    const dirty = inherited.size
      ? (await listGitChangedFiles(root, snapshot)).filter((path) => inherited.has(path))
      : [];
    if (dirty.length) {
      warnings.push(`Warning: the commit does not include ${dirty.length} allowed path(s) changed before the claim and still uncommitted: ${nameLocalInputs(dirty)}. Commit any that belong to this task and verify again; leave unrelated work alone.`);
    }

    // "matching" reports a directory such as node_modules once and avoids
    // walking it. Optional locks would refresh the index inside a snapshot.
    const ignored = (await gitPaths(root, [
      "--no-optional-locks", "status", "--porcelain=v1", "-z", "--no-renames",
      "--ignore-submodules=all", "--untracked-files=all", "--ignored=matching",
    ])).filter((entry) => entry.startsWith("!! ")).map((entry) => entry.slice(3));
    // Contents of an ignored directory are unknown, so compare it by overlap.
    const hidden = ignored.filter((path) => path.endsWith("/")
      ? !isBookkeepingPath(path, baseline)
        && task.allowedFiles.some((pattern) => taskPathPatternsOverlap(pattern, `${path}**`))
      : allowed(path));
    if (hidden.length) {
      warnings.push(`Warning: Git ignores ${hidden.length} path(s) overlapping the allowed files, so the commit does not include them: ${nameLocalInputs(hidden)}. This is normal for dependencies and build output. If one is a deliverable, track it and verify again.`);
    }
  } catch {
    warnings.push("Warning: local files missing from the commit could not be listed. Inspect git status --ignored before relying on this result.");
  }
  return warnings;
}

export async function captureTaskEvidenceSubject(
  rootDirectory: string,
  task: ProjectTask,
  changedFiles: readonly string[],
  baseline?: TaskClaimBaseline,
  options: { allowUnresolvedLineage?: boolean; taskPath?: string; diagnosticSnapshot?: TaskDiagnosticSnapshot } = {},
): Promise<TaskEvidenceCandidateSubject> {
  rejectGitAuthorityOverrides(options.diagnosticSnapshot !== undefined);
  const beforeLineageCheck = options.allowUnresolvedLineage
    ? undefined
    : await taskBaselineSnapshotDiagnostic(rootDirectory, baseline, options.diagnosticSnapshot);
  if (beforeLineageCheck) {
    throw new TaskGitComparisonError(["baseline lineage"], new Error(beforeLineageCheck));
  }
  const normalizedChangedFiles = [...new Set(changedFiles.map(normalizeRepoPath))]
    .filter((path) => path.length > 0)
    .sort();
  const explicitTaskFile = options.taskPath
    ? normalizeRepoPath(isAbsolute(options.taskPath) ? relative(rootDirectory, options.taskPath) : options.taskPath)
    : undefined;
  if (baseline?.taskFile && explicitTaskFile && baseline.taskFile !== explicitTaskFile) {
    throw new TaskGitComparisonError(["task path"], new Error("Task path differs from the claimed baseline task file."));
  }
  const inferredTaskFile = normalizedChangedFiles.find((path) => path.startsWith(`.tasks/${task.id}-`) && path.endsWith(".md"));
  const discoveredTaskFile = explicitTaskFile || baseline?.taskFile || inferredTaskFile
    ? undefined
    : await findTaskFile(rootDirectory, task.id).then((absolutePath) => normalizeRepoPath(relative(rootDirectory, absolutePath))).catch(() => undefined);
  const taskFile = baseline?.taskFile ?? explicitTaskFile ?? inferredTaskFile ?? discoveredTaskFile ?? `.tasks/${task.id}.md`;
  const candidateFiles = normalizedChangedFiles.filter((path) => (
    path !== "docs/progress.md"
    && !(baseline ? isBookkeepingPath(path, baseline) : isDefaultBookkeepingPath(path, taskFile))
  ));
  let stagedSubjectSnapshot: {
    stagedPaths: string[];
    paths: string[];
    indexEntries: GitIndexEntry[];
    indexFlags: string[];
    fingerprints: Array<{ path: string; sha256: string }>;
  } | undefined;
  let isGit = false;
  try {
    isGit = (await gitOutput(rootDirectory, ["rev-parse", "--is-inside-work-tree"], options.diagnosticSnapshot)).trim() === "true";
  } catch {
    isGit = false;
  }
  if (isGit) await requireTaskGitHistory(rootDirectory, options.diagnosticSnapshot);
  const rejectHiddenStagedPath = async (): Promise<void> => {
    if (!isGit || !baseline || !Object.keys(baseline.dirtyFiles).some((path) => !isBookkeepingPath(path, baseline))) return;
    const staged = await stagedPathsForAttribution(rootDirectory);
    const hidden = [...staged].find((path) => (
      baseline.dirtyFiles[path] !== undefined
      && !candidateFiles.includes(path)
      && !isBookkeepingPath(path, baseline)
    ));
    if (hidden) {
      throw new TaskGitComparisonError(
        ["diff", "--cached"],
        new Error(`Staged file ${hidden} was excluded as pre-existing without an index baseline; attribution fails closed.`),
      );
    }
  };
  await rejectHiddenStagedPath();
  if (isGit && (candidateFiles.length > 0 || taskFile.length > 0)) {
    let stagedPaths: string[];
    try {
      stagedPaths = [];
      for (const batch of gitPathspecBatches([...candidateFiles, taskFile])) {
        stagedPaths.push(...await gitPaths(rootDirectory, [
          "-c", "core.filemode=true", "diff", "--cached", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z", "--",
          ...batch.map((path) => `:(literal)${path}`),
        ], options.diagnosticSnapshot));
      }
      stagedPaths = [...new Set(stagedPaths)].sort();
      const stagedCandidatePaths = stagedPaths.filter((path) => candidateFiles.includes(path));
      const stagedSubjectPaths = [...new Set(stagedPaths)].sort();
      const stagedIndexEntries = await gitIndexEntries(rootDirectory, stagedSubjectPaths);
      const stagedIndexFlags = await gitIndexFlags(rootDirectory, stagedSubjectPaths);
      const stagedFingerprints = await fingerprintChangedFiles(rootDirectory, stagedSubjectPaths);
      const stagedTaskContract = stagedPaths.includes(taskFile)
        ? comparableTaskContract(parseTaskMarkdown(await gitOutput(rootDirectory, ["show", `:${taskFile}`], options.diagnosticSnapshot)))
        : comparableTaskContract(task);
      if (stagedTaskContract !== comparableTaskContract(task)) {
        throw new Error(`Staged task contract differs from the worktree task contract: ${taskFile}`);
      }

      const indexEntries = await gitIndexEntries(rootDirectory, candidateFiles);
      const entriesByPath = new Map<string, GitIndexEntry[]>();
      for (const entry of indexEntries) {
        const entries = entriesByPath.get(entry.path) ?? [];
        entries.push(entry);
        entriesByPath.set(entry.path, entries);
      }
      for (const path of candidateFiles) {
        const entries = entriesByPath.get(path) ?? [];
        if (!entries.some((entry) => entry.mode === "160000")) continue;
        if (entries.length !== 1 || entries[0]!.stage !== 0) {
          throw new Error(`Git submodule path has unmerged index entries: ${path}`);
        }
        const metadata = await lstat(join(rootDirectory, path)).catch((error: unknown) => {
          if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
          throw error;
        });
        const gitMarker = await lstat(join(rootDirectory, path, ".git")).catch((error: unknown) => {
          if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
          throw error;
        });
        if (!metadata?.isDirectory() || !gitMarker) {
          throw new Error(`Git submodule worktree is not initialized: ${path}`);
        }
      }
      for (const path of stagedCandidatePaths) {
        const entries = entriesByPath.get(path) ?? [];
        let metadata: Awaited<ReturnType<typeof lstat>> | undefined;
        try {
          metadata = await lstat(join(rootDirectory, path));
        } catch (error: unknown) {
          if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) {
            throw error;
          }
        }
        if (entries.length === 0) {
          if (metadata) throw new Error(`Staged deletion has a worktree path: ${path}`);
          continue;
        }
        if (entries.length !== 1 || entries[0]!.stage !== 0 || !metadata) {
          throw new Error(`Staged path has an unmerged or missing index/worktree entry: ${path}`);
        }
        const mode = entries[0]!.mode;
        const worktreeMode = Number(metadata.mode);
        const modeMatches = mode === "100644"
          ? metadata.isFile() && (worktreeMode & 0o111) === 0
          : mode === "100755"
            ? metadata.isFile() && (worktreeMode & 0o111) !== 0
            : mode === "120000"
              ? metadata.isSymbolicLink()
              : mode === "160000"
                ? metadata.isDirectory()
                : false;
        if (!modeMatches) throw new Error(`Staged Git mode differs from the worktree entry: ${path}`);
        if (mode === "100644" || mode === "100755") {
          // `git diff` can trust an unchanged stat cache even when bytes differ.
          // Compare actual bytes without running repository-configured filters.
          // Conversions such as EOL normalization conservatively require a
          // committed candidate because a legacy baseline cannot prove them.
          const content = await readFile(join(rootDirectory, path));
          const worktreeObject = gitBlobObjectId(content, entries[0]!.objectSha);
          if (entries[0]!.objectSha !== worktreeObject) {
            throw new Error(`Staged scoped files differ between Git index and worktree: ${path}`);
          }
        } else if (mode === "120000") {
          const target = await readlink(join(rootDirectory, path), { encoding: "buffer" });
          const worktreeObject = gitBlobObjectId(target, entries[0]!.objectSha);
          if (entries[0]!.objectSha !== worktreeObject) {
            throw new Error(`Staged scoped files differ between Git index and worktree: ${path}`);
          }
        } else if (mode === "160000") {
          const worktreeCommit = (await gitOutput(rootDirectory, ["-C", join(rootDirectory, path), "rev-parse", "--verify", "HEAD"])).trim();
          if (entries[0]!.objectSha !== worktreeCommit) {
            throw new Error(`Staged Git submodule revision differs from the worktree: ${path}`);
          }
        }
      }
      stagedSubjectSnapshot = {
        stagedPaths: [...new Set(stagedPaths)].sort(),
        paths: stagedSubjectPaths,
        indexEntries: stagedIndexEntries,
        indexFlags: stagedIndexFlags,
        fingerprints: stagedFingerprints,
      };
    } catch (error: unknown) {
      throw new TaskGitComparisonError(["diff", "--cached/--name-only", "--no-ext-diff", "-z"], error);
    }
  }
  const fingerprints = await fingerprintChangedFiles(rootDirectory, candidateFiles, options.diagnosticSnapshot);
  const headSha = isGit
    ? (await gitOutput(rootDirectory, ["rev-parse", "HEAD"], options.diagnosticSnapshot)).trim() || undefined
    : undefined;
  if (baseline?.lineageHeadSha && headSha !== baseline.lineageHeadSha) {
    throw new TaskGitComparisonError(
      ["rev-parse", "HEAD"],
      new Error(`Git HEAD changed from ${shortenSha(baseline.lineageHeadSha)} to ${shortenSha(headSha)} during candidate capture.`),
    );
  }
  const repository = headSha ? "git" : "none";
  const candidateId = `candidate:${hashCandidatePart({
    // Ordinary candidates retain content identity. ADR-0181 also binds
    // the reviewed history when the progress handoff requires proof.
    taskContract: comparableTaskContract(task),
    changedFiles: candidateFiles,
    fingerprints,
    ...await progressHistoryBinding(rootDirectory, baseline, headSha, false, options.diagnosticSnapshot),
  })}`;
  const worktreeId = `worktree:${hashCandidatePart({
    changedFiles: candidateFiles,
    fingerprints,
  })}`;

  const afterLineageCheck = options.allowUnresolvedLineage
    ? undefined
    : await taskBaselineSnapshotDiagnostic(rootDirectory, baseline, options.diagnosticSnapshot);
  if (afterLineageCheck) {
    throw new TaskGitComparisonError(["baseline lineage"], new Error(afterLineageCheck));
  }
  await rejectHiddenStagedPath();
  if (stagedSubjectSnapshot) {
    const finalStagedPaths: string[] = [];
    for (const batch of gitPathspecBatches([...candidateFiles, taskFile])) {
      finalStagedPaths.push(...await gitPaths(rootDirectory, [
        "-c", "core.filemode=true", "diff", "--cached", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z", "--",
        ...batch.map((path) => `:(literal)${path}`),
      ]));
    }
    if (
      JSON.stringify([...new Set(finalStagedPaths)].sort()) !== JSON.stringify(stagedSubjectSnapshot.stagedPaths)
      || JSON.stringify(await gitIndexEntries(rootDirectory, stagedSubjectSnapshot.paths)) !== JSON.stringify(stagedSubjectSnapshot.indexEntries)
      || JSON.stringify(await gitIndexFlags(rootDirectory, stagedSubjectSnapshot.paths)) !== JSON.stringify(stagedSubjectSnapshot.indexFlags)
      || JSON.stringify(await fingerprintChangedFiles(rootDirectory, stagedSubjectSnapshot.paths)) !== JSON.stringify(stagedSubjectSnapshot.fingerprints)
    ) {
      throw new TaskGitComparisonError(["candidate snapshot"], new Error("Git index or staged worktree paths changed during candidate capture; attribution fails closed."));
    }
  }

  return {
    taskId: task.id,
    repository,
    ...(headSha ? { headSha } : {}),
    baselineId: `unclaimed:${headSha ?? "none"}`,
    candidateId,
    worktreeId,
  };
}

interface TaskCommandExecution {
  exitCode: number;
  durationMs: number;
  outputBytes: number;
  outputTruncated: boolean;
  outputLogPath?: string;
  outputLogBytes?: number;
  outputLogError?: string;
}

interface TaskCommandRunOptions {
  runId: string;
  timeoutMs: number;
  maxOutputBytes: number;
  outputLogPath?: string;
  signal?: AbortSignal;
}

function taskCommandKillGraceMs(timeoutMs: number): number {
  return Math.min(2_000, Math.max(100, Math.floor(timeoutMs / 2)));
}

function taskCommandError(message: string, fields: Record<string, unknown>): Error {
  return Object.assign(new Error(message), fields);
}

function terminateTaskProcessTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) return;
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    } catch {
      // Best effort only; the verification result still reports the termination reason.
    }
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // The process tree may already be gone.
    }
  }
}

function taskCommandDetail(sample: Buffer): string | undefined {
  const text = sample.toString("utf8").replace(/\s+/g, " ").trim();
  return text ? text.slice(-TASK_COMMAND_DETAIL_EXCERPT_BYTES) : undefined;
}

async function runTaskCommand(
  rootDirectory: string,
  command: string,
  options: TaskCommandRunOptions,
): Promise<TaskCommandExecution> {
  const timeoutMs = options.timeoutMs;
  const captureLimit = options.maxOutputBytes;
  const startedAt = Date.now();
  let logHandle: Awaited<ReturnType<typeof open>> | undefined;
  let logRemaining = captureLimit;
  let logBytes = 0;
  let logMarkerWritten = false;
  let logChain: Promise<void> = Promise.resolve();
  let outputLogError: string | undefined;

  if (options.outputLogPath) {
    await mkdir(dirname(options.outputLogPath), { recursive: true });
    logHandle = await open(
      options.outputLogPath,
      constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW,
      0o600,
    );
    const logStat = await logHandle.stat();
    if (!logStat.isFile() || logStat.nlink > 1) {
      await logHandle.close().catch(() => undefined);
      logHandle = undefined;
      throw new Error("outputLogPath must resolve to a regular single-link file under .agentic/verify/; lifecycle journals and hardlink aliases are refused.");
    }
    await logHandle.truncate(0);
    await logHandle.chmod(0o600).catch(() => undefined);
  }

  if (options.signal?.aborted) {
    if (logHandle) await logHandle.close().catch(() => undefined);
    throw taskCommandError("Command was cancelled before it started.", {
      code: "APK_CANCELLED",
      cancelled: true,
      durationMs: 0,
    });
  }

  return new Promise<TaskCommandExecution>((resolve, reject) => {
    const env = { ...process.env, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" };
    const guarded = process.platform === "linux";
    const child = guarded
      ? spawnVerificationGuardian(command, rootDirectory, taskCommandKillGraceMs(timeoutMs), env, options.runId)
      : spawn(command, {
      cwd: rootDirectory,
      shell: true,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
      env,
    });

    let settled = false;
    let timedOut = false;
    let cancelled = false;
    let spawnError: unknown;
    let capturedBytes = 0;
    let outputBytes = 0;
    let outputTruncated = false;
    let sample = Buffer.alloc(0);
    let exitCode: number | null = null;
    let exitSignal: NodeJS.Signals | null = null;
    let exitSettleTimer: NodeJS.Timeout | undefined;
    let hardKillTimer: NodeJS.Timeout | undefined;
    let guardianResult = "";
    let guardianAdmitted = false;
    if (guarded) {
      child.stdin?.on("error", () => { /* The guardian may already have exited. */ });
      child.stdio[3]?.on("data", (chunk: Buffer) => {
        if (guardianResult.length < 4096) guardianResult += chunk.toString("utf8").slice(0, 4096 - guardianResult.length);
      });
      child.once("spawn", () => {
        void recordVerificationGuardian(rootDirectory, options.runId, child.pid!).then(() => {
          if (!settled && !timedOut && !cancelled) {
            guardianAdmitted = true;
            child.stdin?.write("G");
          }
        }, (error: unknown) => {
          spawnError = error;
          child.stdin?.end();
        });
      });
    }

    const appendLog = (chunk: Buffer) => {
      if (!logHandle) return;
      if (logRemaining > 0) {
        const slice = chunk.subarray(0, logRemaining);
        logRemaining -= slice.length;
        logBytes += slice.length;
        logChain = logChain
          .then(() => logHandle!.write(slice))
          .then(() => undefined)
          .catch((error: unknown) => {
            outputLogError ??= error instanceof Error ? error.message : String(error);
          });
      }
      if (logRemaining === 0 && !logMarkerWritten) {
        logMarkerWritten = true;
        const marker = Buffer.from("\n[apk: output log truncated at the configured capture limit]\n");
        logChain = logChain
          .then(() => logHandle!.write(marker))
          .then(() => undefined)
          .catch((error: unknown) => {
            outputLogError ??= error instanceof Error ? error.message : String(error);
          });
      }
    };

    const record = (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (capturedBytes < captureLimit) {
        const slice = chunk.subarray(0, captureLimit - capturedBytes);
        sample = Buffer.concat([sample, slice]);
        capturedBytes += slice.length;
        if (slice.length < chunk.length) outputTruncated = true;
      } else {
        outputTruncated = true;
      }
      appendLog(chunk);
    };

    child.stdout?.on("data", record);
    child.stderr?.on("data", record);

    const terminate = (signal: NodeJS.Signals) => {
      if (guarded) child.stdin?.end();
      else terminateTaskProcessTree(child, signal);
    };

    const scheduleHardKill = () => {
      if (hardKillTimer) return;
      hardKillTimer = setTimeout(() => {
        if (settled) return;
        if (!guarded) {
          terminate("SIGKILL");
          return;
        }
        child.unref();
        spawnError = taskCommandError("Verification process containment unresolved: the Linux guardian did not exit after the control pipe closed.", {
          code: TASK_GUARDIAN_UNRESOLVED,
        });
        finish(null, null);
      }, taskCommandKillGraceMs(timeoutMs) + (guarded ? TASK_COMMAND_DRAIN_SETTLE_MS : 0));
      hardKillTimer.unref?.();
    };

    const onAbort = () => {
      if (settled || cancelled) return;
      cancelled = true;
      terminate("SIGTERM");
      scheduleHardKill();
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    const timeoutTimer = setTimeout(() => {
      if (settled || timedOut) return;
      timedOut = true;
      terminate("SIGTERM");
      scheduleHardKill();
    }, timeoutMs);
    timeoutTimer.unref?.();

    const finish = (code: number | null, signal: NodeJS.Signals | null) => {
      if (settled) return;
      settled = true;
      if (guarded && !timedOut && !cancelled && !spawnError) {
        try {
          if (signal !== "SIGKILL") throw new Error("guardian did not complete its group-stop protocol");
          const result: unknown = JSON.parse(guardianResult);
          if (isRecord(result) && typeof result.error === "string") {
            spawnError = new Error(result.error);
          } else if (isRecord(result) && typeof result.code === "number" && result.signal === null) {
            code = result.code;
            signal = null;
          } else if (isRecord(result) && result.code === null && typeof result.signal === "string"
            && Object.hasOwn(osConstants.signals, result.signal)) {
            code = null;
            signal = result.signal as NodeJS.Signals;
          } else throw new Error("invalid shell outcome from guardian");
        } catch (error) {
          spawnError = taskCommandError(`Verification process containment unresolved: ${error instanceof Error ? error.message : String(error)}`, {
            ...(guardianAdmitted ? { code: TASK_GUARDIAN_UNRESOLVED } : {}),
          });
        }
      }
      if (timedOut || cancelled) {
        // The direct child may already be gone while a SIGTERM-ignoring
        // descendant remains in the process group. Escalate unconditionally
        // before considering the command settled.
        terminate("SIGKILL");
      }
      clearTimeout(timeoutTimer);
      if (hardKillTimer) clearTimeout(hardKillTimer);
      if (exitSettleTimer) clearTimeout(exitSettleTimer);
      options.signal?.removeEventListener("abort", onAbort);

      const durationMs = Date.now() - startedAt;
      const detail = taskCommandDetail(sample);
      const logError = outputLogError ? ` Output log error: ${outputLogError}` : "";
      const base = {
        durationMs,
        ...(detail ? { detail: `${detail}${logError}`.slice(0, 500) } : logError ? { detail: logError.trim().slice(0, 500) } : {}),
      };

      child.stdin?.destroy();
      child.stdout?.destroy();
      child.stderr?.destroy();
      if (guarded) child.stdio[3]?.destroy();
      void (async () => {
        if (guarded && guardianAdmitted) {
          // A signal to a group cannot stop a member that moved to another
          // group inside this session. Detect, report, and leave it to the
          // operator rather than authorizing any numeric signal.
          let remaining: string | undefined;
          for (let attempt = 0; attempt < 4; attempt += 1) {
            remaining = await inspectVerificationGuardians(rootDirectory, options.runId, true);
            if (!remaining) break;
            if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 35));
          }
          if (remaining) {
            spawnError = taskCommandError(`Verification process containment unresolved: ${remaining}`, {
              code: TASK_GUARDIAN_UNRESOLVED,
            });
          }
        }
        await logChain.catch(() => undefined);
        if (logHandle) await logHandle.close().catch(() => undefined);
        if (spawnError) {
          const fields = isRecord(spawnError) ? spawnError : {};
          const message = spawnError instanceof Error ? spawnError.message : String(spawnError);
          reject(taskCommandError(message, {
            ...fields,
            ...base,
            ...(fields.code === TASK_GUARDIAN_UNRESOLVED ? { detail: message } : {}),
          }));
          return;
        }
        if (timedOut) {
          reject(taskCommandError(`Command timed out after ${timeoutMs} ms.`, {
            code: "ETIMEDOUT",
            timedOut: true,
            timeoutMs,
            signal: "SIGTERM",
            killed: true,
            ...base,
          }));
          return;
        }
        if (cancelled) {
          reject(taskCommandError("Command was cancelled.", {
            code: "APK_CANCELLED",
            cancelled: true,
            signal: "SIGTERM",
            ...base,
          }));
          return;
        }
        if (signal) {
          reject(taskCommandError(`Command was terminated by ${signal}.`, {
            code: null,
            signal,
            killed: false,
            ...base,
          }));
          return;
        }
        if (typeof code === "number") {
          resolve({
            exitCode: code,
            durationMs,
            outputBytes,
            outputTruncated,
            ...(options.outputLogPath ? { outputLogPath: options.outputLogPath } : {}),
            ...(logHandle ? { outputLogBytes: logBytes } : {}),
            ...(outputLogError ? { outputLogError } : {}),
          });
          return;
        }
        reject(taskCommandError("Command finished without an observable exit code or signal.", {
          ...base,
        }));
      })();
    };

    child.once("error", (error) => {
      spawnError = error;
      finish(null, null);
    });
    child.once("exit", (code, signal) => {
      exitCode = code;
      exitSignal = signal;
      if (exitSettleTimer) return;
      exitSettleTimer = setTimeout(() => finish(code, signal), TASK_COMMAND_DRAIN_SETTLE_MS);
      exitSettleTimer.unref?.();
    });
    child.once("close", (code, signal) => {
      finish(code ?? exitCode, signal ?? exitSignal);
    });
  });
}

function processErrorDetail(error: unknown): string | undefined {
  const fields = isRecord(error) ? error : {};
  const explicit = typeof fields.detail === "string" && fields.detail.trim().length > 0
    ? fields.detail
    : undefined;
  const message = explicit ?? (error instanceof Error ? error.message : String(error));
  const normalized = message.replace(/\s+/g, " ").trim();
  return normalized ? normalized.slice(0, 500) : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeProcessSignal(value: unknown): string | undefined {
  return typeof value === "string"
    && Object.prototype.hasOwnProperty.call(osConstants.signals, value)
    ? value
    : undefined;
}

function taskVerificationProcessOutcome(error: unknown): TaskVerificationProcessOutcome {
  const fields = isRecord(error) ? error : {};
  const code = fields.code;
  const signal = normalizeProcessSignal(fields.signal);
  const detail = processErrorDetail(error);
  const timeoutMs = typeof fields.timeoutMs === "number"
    && Number.isFinite(fields.timeoutMs)
    && fields.timeoutMs > 0
    ? fields.timeoutMs
    : undefined;
  const durationMs = typeof fields.durationMs === "number"
    && Number.isFinite(fields.durationMs)
    && fields.durationMs >= 0
    ? fields.durationMs
    : undefined;
  const outputLimitBytes = typeof fields.outputLimitBytes === "number"
    && Number.isFinite(fields.outputLimitBytes)
    && fields.outputLimitBytes > 0
    ? fields.outputLimitBytes
    : undefined;
  const timeoutCode = code === "ETIMEDOUT";
  const timeoutFlag = fields.timedOut === true;
  const hasSpawnCode = typeof code === "string"
    && /^E[A-Z0-9]+$/.test(code)
    && (typeof fields.path === "string"
      || (typeof fields.syscall === "string" && fields.syscall.startsWith("spawn")));
  const outputOverflow = code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
    || (typeof code === "string" && /MAXBUFFER/i.test(code));

  if (fields.cancelled === true || code === "APK_CANCELLED") {
    return {
      kind: "cancelled",
      ...(signal ? { signal } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(detail ? { detail } : {}),
    };
  }
  if (outputOverflow) {
    return {
      kind: "output-overflow",
      ...(outputLimitBytes ? { outputLimitBytes } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(detail ? { detail } : {}),
    };
  }
  if ((fields.timedOut === false && timeoutCode)
    || ((timeoutFlag || timeoutCode)
      && (typeof code === "number" || hasSpawnCode))) {
    return { kind: "unknown", ...(durationMs !== undefined ? { durationMs } : {}), ...(detail ? { detail } : {}) };
  }
  if (timeoutFlag || timeoutCode) {
    return {
      kind: "timeout",
      ...(signal ? { signal } : {}),
      ...(timeoutMs ? { timeoutMs } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(detail ? { detail } : {}),
    };
  }
  if (typeof code === "number" && Number.isInteger(code) && code > 0
    && !signal && fields.killed !== true) {
    return { kind: "exit", exitCode: code, ...(durationMs !== undefined ? { durationMs } : {}), ...(detail ? { detail } : {}) };
  }
  if (hasSpawnCode && typeof code === "string" && !signal && fields.killed !== true) {
    return {
      kind: "spawn-failure",
      errorCode: code,
      ...(typeof fields.path === "string" ? { path: fields.path.slice(0, 300) } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(detail ? { detail } : {}),
    };
  }
  if (signal && (code === null || code === undefined)) {
    return {
      kind: "signal",
      signal,
      ...(fields.killed === true && fields.timedOut !== true ? { timeoutUnconfirmed: true } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(detail ? { detail } : {}),
    };
  }
  return { kind: "unknown", ...(durationMs !== undefined ? { durationMs } : {}), ...(detail ? { detail } : {}) };
}

function processOutcomeReason(outcome: TaskVerificationProcessOutcome): string {
  switch (outcome.kind) {
    case "exit":
      return `command exited with code ${outcome.exitCode}`;
    case "timeout":
      return `command timed out${outcome.timeoutMs ? ` after ${outcome.timeoutMs} ms` : ""}${outcome.signal ? ` (terminated with ${outcome.signal})` : ""}; increase --command-timeout-ms or taskVerification.commandTimeoutMs if this check is legitimately longer`;
    case "output-overflow":
      return `command output exceeded the ${outcome.outputLimitBytes ? `${outcome.outputLimitBytes} byte ` : ""}capture limit; redirect verbose output inside the command or raise --max-output-bytes`;
    case "signal":
      return `command was terminated by ${outcome.signal}${outcome.timeoutUnconfirmed ? "; the runner did not identify the cause as a timeout" : ""}${outcome.timeoutUnconfirmed ? "; if this was a timeout, set --command-timeout-ms or taskVerification.commandTimeoutMs" : ""}`;
    case "cancelled":
      return `command was cancelled${outcome.signal ? ` with ${outcome.signal}` : ""}; rerun verification when ready`;
    case "spawn-failure":
      return `command failed to start (${outcome.errorCode})${outcome.path ? `: ${outcome.path}` : ""}`;
    case "unknown":
      return `command failed with unknown process outcome${outcome.detail ? `: ${outcome.detail}` : ""}`;
  }
}

function verifyNextStep(result: {
  passed: boolean;
  owner?: string;
  taskId: string;
  continuing?: boolean;
}): string {
  // A continued claim is already in review. Blocking or resubmitting it
  // would strand the single authorized repair.
  if (result.continuing) {
    const inspect = `pnpm exec apk task continuation ${result.taskId}`;
    return result.passed ? inspect
      : `inspect ${inspect}; resolve only environmental failures on the same commit, then rerun verify with --profile all`;
  }

  if (!result.passed) {
    const owner = result.owner ? ` --owner ${result.owner}` : " --owner <agent-id>";
    return `fix failures and rerun verify; if the failure is environmental or repeats, inspect pnpm exec apk task gate ${result.taskId} and record a blocker with pnpm exec apk block ${result.taskId}${owner} --reason "<reason>"`;
  }

  if (result.owner) {
    return `pnpm exec apk review ${result.taskId} --owner ${result.owner}`;
  }

  return "move task to review or done with a registered owner";
}

export function verificationEvidenceType(check: TaskVerificationCheck, externallyObserved = false): TaskEvidenceType {
  if (check.evidenceType === "benchmark") {
    return "benchmark";
  }
  if (check.environment === "ci") {
    // CI is an observation boundary regardless of manual type or report profile.
    // Local runs remain diagnostic; only external recording emits hosted proof.
    return externallyObserved ? "ci" : "automated-test";
  }
  if (check.profile === "report") {
    return "report";
  }
  if (check.environment === "live") {
    return "live";
  }
  if (check.type === "manual") {
    return "manual";
  }
  return "automated-test";
}

/** Every CI declaration requires an externally observed result. */
function isHostedCiCheck(check: TaskVerificationCheck): boolean {
  return check.environment === "ci";
}

function verificationRunId(): string {
  return `verify-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function verificationRunCheckoutIdentity(subject: TaskEvidenceCandidateSubject): VerificationRunCheckout {
  return {
    repository: subject.repository,
    ...(subject.headSha ? { headSha: subject.headSha } : {}),
    ...(subject.baselineId ? { baselineId: subject.baselineId } : {}),
    ...(subject.candidateId ? { candidateId: subject.candidateId } : {}),
    ...(subject.worktreeId ? { worktreeId: subject.worktreeId } : {}),
  };
}

function findReusableVerificationEvidence(options: {
  check: TaskVerificationCheck;
  records: readonly TaskEvidenceRecord[];
  subject: TaskEvidenceCandidateSubject;
  task: ProjectTask;
  reconciliationTime?: string;
}): TaskEvidenceRecord | undefined {
  const { check, task } = options;
  if (task.owner === "none") return undefined;
  if (check.type !== "automated" || check.environment !== "local" || check.evidenceType === "benchmark") {
    return undefined;
  }
  if (check.apkOperation || !check.command) return undefined;
  const expectedType = verificationEvidenceType(check);
  const current = options.records.filter((record) => (
    record.taskId === task.id
    && record.checkId === check.id
    && record.gateEligible === true
    && record.agent === task.owner
    && compareTaskEvidenceFreshness(record, options.subject).freshness === "current"
    && (!options.reconciliationTime || record.time > options.reconciliationTime)
  ));
  const latest = current.sort((left, right) => (
    right.time.localeCompare(left.time) || right.id.localeCompare(left.id)
  ))[0];
  if (!latest || latest.result !== "pass") return undefined;
  if (latest.type !== expectedType || latest.command !== check.command) return undefined;
  if (check.artifact && latest.artifact !== check.artifact) return undefined;
  return latest;
}

function isSelectedVerificationProfile(
  check: TaskVerificationCheck,
  profile: TaskVerificationProfile | "all" | undefined,
): boolean {
  return profile === undefined || profile === "all" || check.profile === profile;
}

function sameTaskEvidenceSubject(
  left: TaskEvidenceCandidateSubject,
  right: TaskEvidenceCandidateSubject,
): boolean {
  return left.taskId === right.taskId
    && left.repository === right.repository
    && left.headSha === right.headSha
    && left.baselineId === right.baselineId
    && left.candidateId === right.candidateId
    && left.worktreeId === right.worktreeId;
}

function unknownTaskEvidenceSubject(
  task: ProjectTask,
  baseline: TaskClaimBaseline | undefined,
): TaskEvidenceCandidateSubject {
  return {
    taskId: task.id,
    repository: "none",
    baselineId: baseline?.baselineId ?? "unknown",
    candidateId: "candidate:unknown",
    worktreeId: "worktree:unknown",
  };
}

// Match resolveContainedAgenticPath before asking Git about this destination.
function verificationLogName(path: string): string {
  return path.replace(/\\/g, "/");
}

async function resolveValidatedOutputLogPath(
  options: Pick<TaskVerifyOptions, "rootDirectory" | "outputLogPath">,
  snapshot?: TaskDiagnosticSnapshot,
): Promise<string | undefined> {
  const { rootDirectory, outputLogPath } = options;
  if (outputLogPath === undefined) return undefined;
  const path = verificationLogName(outputLogPath);
  if (!path.startsWith(".agentic/verify/") || path.split("/").some(part => /^\.git(?:ignore|attributes)?$/i.test(part))) {
    throw new Error("outputLogPath must be a repository-relative path under .agentic/verify/; lifecycle journals and Git control files are never valid command logs.");
  }
  const resolved = await resolveContainedAgenticPath(rootDirectory, path, "file");
  const existingLog = await lstat(resolved).catch((error: unknown) => {
    if (isMissingPathError(error)) return undefined;
    throw error;
  });
  if (existingLog && (!existingLog.isFile() || existingLog.nlink !== 1)) {
    throw new Error("outputLogPath must resolve to a regular single-link file under .agentic/verify/; lifecycle journals and hardlink aliases are refused.");
  }
  if (!(await requireLifecycleCheckoutRoot(rootDirectory, { allowNonGit: true }))) return resolved;

  // Literal matching prevents a filename containing glob characters from
  // matching a different index entry. An ignore rule alone cannot untrack it.
  const components = path.split("/");
  let directory = rootDirectory;
  for (const part of components.slice(0, -1)) {
    directory = join(directory, part);
    const nested = await lstat(join(directory, ".git")).catch((error: unknown) => {
      if (isMissingPathError(error)) return undefined;
      throw error;
    });
    if (nested) throw new Error("Refusing a nested checkout for outputLogPath.");
    if (snapshot) await snapshot.watchInput(rootDirectory, join(directory, ".gitignore"));
  }
  const tracked = await gitOutput(rootDirectory, ["ls-files", "--stage", "-z", "--", `:(literal)${path}`]);
  if (tracked) throw new Error("Tracked outputLogPath. Keep the existing file and choose an untracked, ignored .agentic/verify/ path.");
  const response = await runCheckIgnore(rootDirectory, [path]);
  const match = parseCheckIgnoreOutput(response.stdout, [path])?.get(path);
  if (response.code !== 0 || !match || match.pattern.startsWith("!")) {
    throw new Error("outputLogPath must be effectively ignored by Git. Preview apk adopt, check nested ignore rules and negations, or omit --output-log.");
  }
  return resolved;
}

class VerificationPlanError extends Error {}

/** A read-only observation. Verification still performs admission and rechecks each result. */
export async function planTaskVerification(options: Pick<TaskVerifyOptions,
  "rootDirectory" | "taskDirectory" | "taskId" | "profile" | "resume" | "outputLogPath"
> & { owner: string }) {
  const { rootDirectory, taskDirectory, taskId, owner } = options;
  rejectGitAuthorityOverrides();
  return readDiagnosticSnapshot(rootDirectory, taskDirectory, async (snapshot) => {
    const taskPath = await findTaskFile(rootDirectory, taskId, taskDirectory, snapshot);
    const { task } = await loadTaskFile(taskPath, snapshot);
    if ((task.state !== "doing" && task.state !== "review") || task.owner === "none" || task.owner !== owner) {
      throw new VerificationPlanError("Verification planning requires the registered owner of a doing or review task.");
    }
    await requireAgent(rootDirectory, owner, snapshot);
    const issue = verificationCommandIssue(task);
    if (issue) throw new VerificationPlanError("Verification planning requires valid check commands.");
    if (options.outputLogPath !== undefined) {
      try {
        await resolveValidatedOutputLogPath(options, snapshot);
      } catch {
        throw new VerificationPlanError("Unsafe --output-log. Choose a contained single-link file under .agentic/verify/ that is untracked and ignored by Git. Inspect apk doctor or omit the option.");
      }
    }
    const baseline = await readTaskBaseline(rootDirectory, task.id, snapshot);
    if (!baseline) throw new VerificationPlanError("Verification planning requires a claim baseline.");
    const pin = await assessTaskContractPin(rootDirectory, task, baseline);
    if (pin.mismatch) throw new VerificationPlanError("The current task contract differs from the claim.");

    const scope = await captureTaskScope({ rootDirectory, task, taskPath, baseline, diagnosticSnapshot: snapshot });
    const captured = await captureTaskEvidenceSubject(rootDirectory, task, scope.changedFiles, baseline, {
      allowUnresolvedLineage: true, taskPath: relative(rootDirectory, taskPath), diagnosticSnapshot: snapshot,
    });
    const subject = { ...captured, baselineId: baseline.baselineId };
    snapshot.bindCandidate(subject);
    const blockers: string[] = [];
    if (task.dependsOn.length > 0) {
      const admission = await evaluateTaskDependencyAdmission({
        rootDirectory, taskDirectory, task, diagnosticSnapshot: snapshot,
      });
      blockers.push(...conditionalDependencyBlockers(admission));
    }
    if (subject.candidateId === "candidate:unknown") blockers.push("unknown-candidate");
    if (!scope.comparisonKnown || scope.outOfScopeFiles.length || scope.forbiddenTouchedFiles.length) {
      const approval = await currentTaskAttributionApproval({
        rootDirectory, task, baseline, subject, diagnosticSnapshot: snapshot,
        changedFiles: scope.changedFiles, outOfScopeFiles: scope.outOfScopeFiles,
        forbiddenTouchedFiles: scope.forbiddenTouchedFiles,
      });
      if (!approval?.valid) blockers.push("unresolved-file-scope");
    }

    // Never settle a previous attempt in a preview, even if it looks dead.
    await snapshot.watchInput(rootDirectory, join(rootDirectory, VERIFICATION_RUNS_PATH));
    const runs = await readVerificationRunRecords(rootDirectory, task.id);
    // Settlement rejects duplicate starts even if a matching terminal exists.
    const starts = runs.filter(r => r.event === "started").map(r => r.runId);
    if (new Set(starts).size !== starts.length) {
      throw new VerificationPlanError("Ambiguous verification starts. Check the local run journal.");
    }
    const finished = new Set(runs.filter(r => r.event === "terminal").map(r => r.runId));
    if (starts.some(id => !finished.has(id))) blockers.push("unsettled-verification");

    const { selectVerificationObservation } = await import("./gate.js");
    const { records, complete } = await readTaskEvidenceWithSources(rootDirectory, task.id, snapshot);
    if (!complete) blockers.push("incomplete-evidence");
    const registered = new Set((await listAgents(rootDirectory, snapshot)).map(agent => agent.id));
    const reconciliation = (await (await import("./reconciliation.js")).readTaskReconciliation(
      rootDirectory, task.id, undefined, snapshot,
    )).record;
    const reconciliationTime = reconciliation?.time;
    const reuse = options.resume && !blockers.length;
    const checks = getTaskVerification(task).map(check => {
      const { selected } = selectVerificationObservation(task, check, records, registered, subject);
      const observed = selected.record;
      const predates = observed && reconciliationTime && Date.parse(observed.time) < Date.parse(reconciliationTime);
      const observation = predates ? "stale" : observed?.result ?? selected.freshness;
      const external = isHostedCiCheck(check) ? "ci" : check.environment === "live" ? "live"
        : check.type === "manual" ? "manual" : null;
      const row = {
        id: check.id, required: check.required, profile: check.profile, environment: check.environment,
        external, observation, ...(observed && !predates ? { observationId: observed.id } : {}),
      };
      if (!isSelectedVerificationProfile(check, options.profile)) return { ...row, action: "skip", reason: "profile" };
      if (check.type === "manual") return { ...row, action: "external", reason: "manual" };
      if (check.environment === "live") return { ...row, action: "external", reason: "live" };
      if (blockers.length) return { ...row, action: "blocked", reason: blockers[0] };
      if (!check.command && !check.apkOperation) return { ...row, action: "blocked", reason: "missing-runner" };
      const evidence = reuse && findReusableVerificationEvidence({ task, check, records, subject, reconciliationTime });
      if (evidence) return { ...row, action: "reuse", reason: "current-local-pass", evidenceId: evidence.id };
      return { ...row, action: "run", reason: options.resume ? "no-reusable-pass" : "resume-disabled" };
    });
    const { identity, ...checkout } = await snapshot.verificationCheckout();
    const outstanding = checks.filter(c => c.required && c.observation !== "pass");
    const summary = {
      run: checks.filter(c => c.action === "run").length,
      reusable: checks.filter(c => c.action === "reuse").length,
      missingExternal: outstanding.filter(c => c.external).map(c => c.id),
      missingExcluded: outstanding.filter(c => c.action === "skip").map(c => c.id),
    };
    const plan = {
      protocol: "apk-verification-plan-v1" as const, taskId: task.id, candidateId: subject.candidateId,
      owner, resume: Boolean(options.resume), profile: options.profile ?? "all", blockers, checks, checkout, summary,
    };
    const latestClaim = (await readTaskBaselineHistory(rootDirectory, task.id, snapshot)).at(-1);
    const planId = "plan:" + hashCandidatePart([
      plan, subject, identity, task.state, latestClaim?.baselineId, latestClaim?.time,
      ...(options.outputLogPath === undefined ? [] : [hashCandidatePart(verificationLogName(options.outputLogPath))]),
      reconciliation?.id, runs.map(run => [run.runId, run.event]),
    ]);
    return { ...plan, planId };
  }).catch((error: unknown) => {
    // Parser and filesystem diagnostics can contain excerpts of private input.
    if (error instanceof VerificationPlanError) throw error;
    throw new VerificationPlanError("Cannot plan verification. Check the task, claim, journals and checkout for invalid or changing inputs.");
  });
}

export async function verifyTask(options: TaskVerifyOptions): Promise<TaskVerifyResult> {
  return withLifecycleAdmission(options.rootDirectory, async () => {
    if (options.expectedPlanId !== undefined) {
      if (!options.owner || options.checkFilesOnly || options.changedFiles !== undefined || !/^plan:[a-f0-9]{64}$/.test(options.expectedPlanId)) {
        throw new VerificationPlanError("Expected a valid plan ID and owner for ordinary verification.");
      }
      const current = await planTaskVerification({ ...options, owner: options.owner });
      if (current.planId !== options.expectedPlanId || current.blockers.length || current.checks.some(c => c.action === "blocked")) {
        throw new VerificationPlanError("Verification plan changed or blocked. No checks started. Inspect a fresh --plan before retrying.");
      }
    }
    // A matching observation is not authority. Recompute the normal admission and evidence.
    return verifyAdmittedTask(options);
  });
}

async function verifyAdmittedTask(options: TaskVerifyOptions): Promise<TaskVerifyResult> {
  const prepared = await readDiagnosticSnapshot(options.rootDirectory, options.taskDirectory, async (snapshot) => {
    const taskPath = await findTaskFile(
      options.rootDirectory,
      options.taskId,
      options.taskDirectory,
      snapshot,
    );
    const { task } = await loadTaskFile(taskPath, snapshot);
    const issue = verificationCommandIssue(task);
    if (issue) {
      throw new Error(`${issue} No checks started. Inspect prior runs for side effects before retrying.`);
    }
    const baseline = await readTaskBaseline(options.rootDirectory, task.id, snapshot);
    const ownerAgent = options.owner
      ? await requireAgent(options.rootDirectory, options.owner, snapshot)
      : undefined;
    const contractPin = await assessTaskContractPin(options.rootDirectory, task, baseline, snapshot);
    if (contractPin.mismatch) {
      throw new Error(contractPin.mismatch);
    }
    if (task.dependsOn.length > 0) {
      const admission = await evaluateTaskDependencyAdmission({
        rootDirectory: options.rootDirectory,
        taskDirectory: options.taskDirectory,
        task,
        diagnosticSnapshot: snapshot,
      });
      const blockers = conditionalDependencyBlockers(admission);
      if (blockers.length > 0) {
        throw new Error(`Task ${task.id} cannot be verified: ${blockers.join("; ")} No checks started.`);
      }
    }
    const ownerMismatch = Boolean(ownerAgent) && task.owner !== "none" && task.owner !== ownerAgent!.id;
    const ownerlessTask = task.owner === "none";
    const beforeSnapshot = await captureTaskScope({
      rootDirectory: options.rootDirectory,
      task,
      taskPath,
      baseline,
      changedFiles: options.changedFiles,
      diagnosticSnapshot: snapshot,
    });
    let capturedSubject: TaskEvidenceCandidateSubject | undefined;
    let captureError: string | undefined;
    try {
      capturedSubject = await captureTaskEvidenceSubject(
        options.rootDirectory,
        task,
        beforeSnapshot.changedFiles,
        baseline,
        {
          allowUnresolvedLineage: true,
          taskPath: relative(options.rootDirectory, taskPath),
          diagnosticSnapshot: snapshot,
        },
      );
    } catch (error: unknown) {
      captureError = error instanceof Error ? error.message : String(error);
    }
    const attributionApproval = await currentTaskAttributionApproval({
      rootDirectory: options.rootDirectory,
      task,
      baseline,
      subject: baseline && capturedSubject ? { ...capturedSubject, baselineId: baseline.baselineId } : capturedSubject
        ?? unknownTaskEvidenceSubject(task, baseline),
      changedFiles: beforeSnapshot.changedFiles,
      outOfScopeFiles: beforeSnapshot.outOfScopeFiles,
      forbiddenTouchedFiles: beforeSnapshot.forbiddenTouchedFiles,
      diagnosticSnapshot: snapshot,
    });
    const reusableChecks = new Map<string, TaskEvidenceRecord>();
    if (options.resume && ownerAgent && !ownerMismatch) {
      const records = await readTaskEvidence(options.rootDirectory, task.id, snapshot);
      const { readTaskReconciliation } = await import("./reconciliation.js");
      const reconciliation = (await readTaskReconciliation(options.rootDirectory, task.id, undefined, snapshot)).record;
      const subjectForReuse: TaskEvidenceCandidateSubject = baseline && capturedSubject
        ? { ...capturedSubject, baselineId: baseline.baselineId }
        : capturedSubject ?? unknownTaskEvidenceSubject(task, baseline);
      for (const check of getTaskVerification(task)) {
        const reusable = findReusableVerificationEvidence({
          check,
          records,
          subject: subjectForReuse,
          task,
          ...(reconciliation?.time ? { reconciliationTime: reconciliation.time } : {}),
        });
        if (reusable) reusableChecks.set(check.id, reusable);
      }
    }
    return {
      taskPath,
      task,
      baseline,
      ownerAgent,
      contractPin,
      ownerMismatch,
      ownerlessTask,
      beforeSnapshot,
      capturedSubject,
      captureError,
      attributionApproval,
      reusableChecks,
    };
  });
  const {
    taskPath, task, baseline, ownerAgent, contractPin, ownerMismatch, ownerlessTask,
    beforeSnapshot, captureError, attributionApproval, reusableChecks,
  } = prepared;
  const runId = verificationRunId();
  const diagnostics = [...beforeSnapshot.diagnostics];
  if (contractPin.diagnostic) diagnostics.push(contractPin.diagnostic);
  if (ownerMismatch) {
    diagnostics.push(`Owner ${options.owner} cannot emit gate-eligible automated verification evidence for task ${task.id} owned by ${task.owner}; rerun verification as the task owner.`);
  }
  if (ownerlessTask && ownerAgent) {
    diagnostics.push(`Task ${task.id} has no owner; automated verification evidence is diagnostic-only. Claim the task with a registered owner before recording gate-eligible evidence.`);
  }
  let capturedSubject: TaskEvidenceCandidateSubject;
  if (captureError || !prepared.capturedSubject) {
    diagnostics.push(captureError ?? "Task evidence subject capture failed.");
    beforeSnapshot.comparisonKnown = false;
    capturedSubject = unknownTaskEvidenceSubject(task, baseline);
  } else {
    capturedSubject = prepared.capturedSubject;
  }
  const subject: TaskEvidenceCandidateSubject = baseline
    ? { ...capturedSubject, baselineId: baseline.baselineId }
    : capturedSubject;
  const runProcess = { pid: process.pid, processStart: PROCESS_START };
  const runCheckout = verificationRunCheckoutIdentity(subject);
  const runAgentIdentity = ownerAgent
    ? { id: ownerAgent.id, developer: ownerAgent.developer, platform: ownerAgent.platform, model: ownerAgent.model }
    : undefined;
  const checks = getTaskVerification(task);
  const linuxGuarded = process.platform === "linux" && !options.runCommand && !options.checkFilesOnly
    && checks.some((check) => check.type === "automated" && check.environment !== "live"
      && !!check.command && !check.apkOperation && isSelectedVerificationProfile(check, options.profile));
  await resolveValidatedOutputLogPath(options);
  const verificationLock = { timeoutMs: 60_000 } as const;
  let continuing = false;
  const settlement = await withCommonTaskLock(options.rootDirectory, task.id, "verification-admission", async () => {
    if (task.state === "review") {
      continuing = await hasActiveContinuation(options.rootDirectory, task.id);
      if (continuing) {
        const current = await evaluateTaskCompletionGate({
          rootDirectory: options.rootDirectory, taskDirectory: options.taskDirectory, taskId: task.id,
        });
        if (options.checkFilesOnly || current[continuation]?.phase !== "verify" || !subject || current.subject.headSha !== subject.headSha
          || current.subject.candidateId !== subject.candidateId || current.subject.worktreeId !== subject.worktreeId
          || options.owner !== task.owner || options.profile !== "all" || options.resume || options.changedFiles) {
          throw new Error("Review continuation requires fresh --profile all verification by the owner on the frozen repair.");
        }
      }
    }
    if (options.rebootRunId !== undefined) {
      const { currentTaskCheckoutId, readTaskReservation } = await import("../workspaces/reservations.js");
      const reservation = await readTaskReservation(options.rootDirectory, task.id);
      const { task: current } = await loadTaskFile(taskPath);
      if (!/^verify-[0-9]+-[a-z0-9]+$/.test(options.rebootRunId) || !options.checkFilesOnly || options.resume
        || options.runCommand || options.runApkOperation || options.changedFiles || options.outputLogPath || options.profile
        || options.expectedPlanId || beforeSnapshot.outOfScopeFiles.length || beforeSnapshot.forbiddenTouchedFiles.length
        || !baseline || !beforeSnapshot.comparisonKnown || !ownerAgent || ownerlessTask || ownerMismatch
        || current.owner !== ownerAgent.id || !["doing", "review"].includes(current.state)
        || !reservation || reservation.owner !== current.owner
        || reservation.checkoutId !== await currentTaskCheckoutId(options.rootDirectory)
        || (await readTaskBaseline(options.rootDirectory, task.id))?.baselineId !== baseline.baselineId) {
        throw new Error("Reboot recovery requires file-only verification by the active owner in the reserved checkout.");
      }
    }
    return startVerificationRun(options.rootDirectory, {
      taskId: task.id,
      runId,
      owner: task.owner,
      ...(runAgentIdentity ? { agent: runAgentIdentity } : {}),
      process: runProcess,
      checkout: runCheckout,
      ...(linuxGuarded ? { linuxGuarded: true } : {}),
      rebootRunId: options.rebootRunId,
    });
  }, verificationLock);
  diagnostics.push(...settlement.diagnostics);
  const priorContainmentUnresolved = !options.checkFilesOnly
    && settlement.unsettled.some((entry) => entry.linuxContainmentUnresolved);
  if (priorContainmentUnresolved) {
    diagnostics.push("New checks were not launched: a dead verification run has unresolved Linux process containment. Rerun file-only verification after inspecting the originating host.");
  }
  const attributionApproved = attributionApproval?.valid === true;
  if (attributionApproval && !attributionApproved) {
    diagnostics.push(...attributionApproval.diagnostics);
  }
  let containmentUnresolved = false;
  const commandsRun: TaskVerifyCommandResult[] = [];
  const checkResults: TaskVerifyCheckResult[] = [];
  const recovered = !options.rebootRunId || settlement.settled.some(row => row.runId === options.rebootRunId);
  let passed = recovered && !priorContainmentUnresolved && (beforeSnapshot.comparisonKnown || attributionApproved)
    && (attributionApproved
      || (beforeSnapshot.outOfScopeFiles.length === 0 && beforeSnapshot.forbiddenTouchedFiles.length === 0));

  const commandTimeoutMs = options.commandTimeoutMs ?? DEFAULT_TASK_COMMAND_TIMEOUT_MS;
  if (!Number.isInteger(commandTimeoutMs) || commandTimeoutMs <= 0 || commandTimeoutMs > MAX_TASK_COMMAND_TIMEOUT_MS) {
    throw new Error(`commandTimeoutMs must be a positive finite integer of at most ${MAX_TASK_COMMAND_TIMEOUT_MS}; set --command-timeout-ms or taskVerification.commandTimeoutMs.`);
  }
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_TASK_OUTPUT_CAPTURE_BYTES;
  if (!Number.isInteger(maxOutputBytes) || maxOutputBytes < MIN_TASK_OUTPUT_CAPTURE_BYTES || maxOutputBytes > MAX_TASK_OUTPUT_CAPTURE_BYTES) {
    throw new Error(`maxOutputBytes must be an integer between ${MIN_TASK_OUTPUT_CAPTURE_BYTES} and ${MAX_TASK_OUTPUT_CAPTURE_BYTES}; set --max-output-bytes.`);
  }
  let runApkIdentity: Promise<string> | undefined;
  const resolveRunApkIdentity = () => (runApkIdentity ??= currentApkIdentity());
  for (const check of checks) {
    // Revalidate immediately before each command: a prior check can replace the
    // .agentic/verify directory or the log with a symlink or hardlink alias.
    const outputLogPath = options.outputLogPath === undefined ? undefined : await resolveValidatedOutputLogPath(options);
    let status: TaskVerifyCheckStatus = "not-run";
    let reason: string | undefined;
    let exitCode: number | undefined;
    let exitCodeObserved: boolean | undefined;
    let processOutcome: TaskVerificationProcessOutcome | undefined;
    let resolvedApkIdentity: string | undefined;
    let durationMs: number | undefined;
    let outputBytes: number | undefined;
    let outputTruncated: boolean | undefined;
    let usedDefaultRunner = false;
    let reusedFromEvidenceId: string | undefined;

    if (!recovered || containmentUnresolved || priorContainmentUnresolved) {
      reason = "verification process containment unresolved";
    } else if (!passed) {
      reason = "file scope failed";
    } else if (options.checkFilesOnly) {
      reason = "file-only verification requested";
    } else if (!isSelectedVerificationProfile(check, options.profile)) {
      reason = `profile ${check.profile} not selected`;
    } else if (check.type === "manual") {
      status = "unavailable";
      reason = "manual check requires an external reviewer or operator";
    } else if (check.environment === "live") {
      status = "unavailable";
      reason = "live environment check is not executed by local verifier";
    } else if (!check.command && !check.apkOperation) {
      status = "unavailable";
      reason = "automated check has no command or apkOperation";
    } else if (options.resume && reusableChecks.has(check.id)) {
      const reused = reusableChecks.get(check.id)!;
      status = "pass";
      reason = `reused current candidate evidence ${reused.id}`;
      exitCode = 0;
      exitCodeObserved = true;
      reusedFromEvidenceId = reused.id;
    } else {
      try {
        if (check.apkOperation) {
          const operationResult = options.runApkOperation
            ? await options.runApkOperation(options.rootDirectory, check.apkOperation)
            : await runTaskApkOperation(options.rootDirectory, check.apkOperation, await resolveRunApkIdentity());
          exitCode = operationResult.exitCode;
          resolvedApkIdentity = operationResult.resolvedApkIdentity;
        } else if (options.runCommand) {
          resolvedApkIdentity = await resolveRunApkIdentity();
          exitCode = await options.runCommand(check.command!);
        } else {
          resolvedApkIdentity = await resolveRunApkIdentity();
          usedDefaultRunner = true;
          const execution = await runTaskCommand(options.rootDirectory, check.command!, {
            runId,
            timeoutMs: commandTimeoutMs,
            maxOutputBytes,
            ...(outputLogPath ? { outputLogPath } : {}),
            ...(options.signal ? { signal: options.signal } : {}),
          });
          exitCode = execution.exitCode;
          exitCodeObserved = true;
          durationMs = execution.durationMs;
          outputBytes = execution.outputBytes;
          outputTruncated = execution.outputTruncated;
          if (execution.exitCode !== 0) {
            processOutcome = { kind: "exit", exitCode: execution.exitCode, durationMs: execution.durationMs };
          }
          if (execution.outputTruncated) {
            diagnostics.push(`Check ${check.id} output exceeded the ${maxOutputBytes}-byte capture limit; output was drained and truncated for diagnostics.`);
          }
          if (execution.outputLogError) {
            diagnostics.push(`Check ${check.id} output log error: ${execution.outputLogError}`);
          }
        }
      } catch (error: unknown) {
        if (usedDefaultRunner && isRecord(error) && error.code === TASK_GUARDIAN_UNRESOLVED) {
          containmentUnresolved = true;
          passed = false;
          diagnostics.push(`Run ${runId} left unsettled so a later verify can recheck unresolved Linux verification processes.`);
        }
        processOutcome = taskVerificationProcessOutcome(error);
        durationMs = processOutcome.durationMs;
        if (processOutcome.kind === "exit") {
          exitCode = processOutcome.exitCode;
          exitCodeObserved = true;
        } else {
          // TaskVerifyCommandResult keeps its historical numeric field. The
          // explicit metadata marks this compatibility projection as synthetic.
          exitCode = 1;
          exitCodeObserved = false;
        }
        reason = processOutcomeReason(processOutcome);
      }
      if (exitCode === undefined) {
        exitCode = 1;
        exitCodeObserved = false;
        reason ??= "command execution failed without an observable exit code";
      }
      status = exitCode === 0 ? "pass" : "fail";
      commandsRun.push({
        command: check.apkOperation ? `builtin:apk/${check.apkOperation}` : check.command!,
        exitCode,
        ...(exitCodeObserved !== undefined ? { exitCodeObserved } : {}),
        ...(processOutcome ? { processOutcome } : {}),
        ...(usedDefaultRunner && durationMs !== undefined ? { durationMs } : {}),
        ...(usedDefaultRunner && outputBytes !== undefined ? { outputBytes } : {}),
        ...(usedDefaultRunner && outputTruncated !== undefined ? { outputTruncated } : {}),
        ...(usedDefaultRunner ? { outputLimitBytes: maxOutputBytes } : {}),
        ...(check.apkOperation ? { apkOperation: check.apkOperation } : {}),
        ...(resolvedApkIdentity ? { resolvedApkIdentity } : {}),
      });
      if (status === "fail" && !reason) {
        reason = `command exited with code ${exitCode}`;
      }
    }

    checkResults.push({
      id: check.id,
      type: check.type,
      ...(check.evidenceType ? { evidenceType: check.evidenceType } : {}),
      ...(check.artifact ? { artifact: check.artifact } : {}),
      ...(check.apkOperation ? { apkOperation: check.apkOperation } : {}),
      required: check.required,
      status,
      ...(check.command ? { command: check.command } : {}),
      ...(resolvedApkIdentity ? { resolvedApkIdentity } : {}),
      ...(reason ? { reason } : {}),
      ...(exitCodeObserved !== undefined ? { exitCodeObserved } : {}),
      ...(processOutcome ? { processOutcome } : {}),
      ...(usedDefaultRunner && durationMs !== undefined ? { durationMs } : {}),
      ...(usedDefaultRunner && outputTruncated !== undefined ? { outputTruncated } : {}),
      ...(usedDefaultRunner ? { outputLimitBytes: maxOutputBytes } : {}),
      ...(reusedFromEvidenceId ? { reusedFromEvidenceId } : {}),
    });
  }

  const afterCapture = await readDiagnosticSnapshot(options.rootDirectory, options.taskDirectory, async (snapshot) => {
    let scope = await captureTaskScope({
      rootDirectory: options.rootDirectory,
      task,
      taskPath,
      baseline,
      changedFiles: baseline?.repository === "none" ? options.changedFiles : undefined,
      diagnosticSnapshot: snapshot,
    });
    if (!scope.comparisonKnown && options.changedFiles !== undefined && baseline === undefined) {
      scope = beforeSnapshot;
    }
    let subjectAfter: TaskEvidenceCandidateSubject | undefined;
    let errorMessage: string | undefined;
    try {
      subjectAfter = await captureTaskEvidenceSubject(
        options.rootDirectory,
        task,
        scope.changedFiles,
        baseline,
        { allowUnresolvedLineage: true, taskPath: relative(options.rootDirectory, taskPath), diagnosticSnapshot: snapshot },
      );
    } catch (error: unknown) {
      errorMessage = error instanceof Error ? error.message : String(error);
    }
    const localInputs = await localTaskInputWarnings(options.rootDirectory, task, baseline, scope.changedFiles, snapshot);
    return { scope, subjectAfter, errorMessage, localInputs };
  });
  const afterSnapshot = afterCapture.scope;
  diagnostics.push(...afterSnapshot.diagnostics, ...afterCapture.localInputs);

  let afterSubject: TaskEvidenceCandidateSubject;
  if (afterCapture.errorMessage || !afterCapture.subjectAfter) {
    diagnostics.push(afterCapture.errorMessage ?? "Task evidence subject capture failed.");
    afterSnapshot.comparisonKnown = false;
    afterSubject = unknownTaskEvidenceSubject(task, baseline);
  } else {
    afterSubject = afterCapture.subjectAfter;
  }

  if (!afterSnapshot.comparisonKnown && !attributionApproved) {
    for (const check of checkResults) {
      if (check.status === "pass") {
        check.status = "fail";
        check.reason = "baseline-aware candidate comparison unavailable; result is mixed-revision";
      }
    }
    passed = false;
  }
  const normalizedAfterSubject = baseline
    ? { ...afterSubject, baselineId: baseline.baselineId }
    : afterSubject;
  if (!sameTaskEvidenceSubject(subject, normalizedAfterSubject)) {
    for (const check of checkResults) {
      if (check.status === "pass") {
        check.status = "fail";
        check.reason = "candidate changed during verification; result is mixed-revision";
      }
    }
    passed = false;
  }

  if (!attributionApproved && (afterSnapshot.outOfScopeFiles.length > 0 || afterSnapshot.forbiddenTouchedFiles.length > 0)) {
    passed = false;
  }

  if (!options.checkFilesOnly && checkResults.some((check) => check.required && check.status !== "pass")) {
    passed = false;
  }

  const candidateStable = (beforeSnapshot.comparisonKnown || attributionApproved)
    && (afterSnapshot.comparisonKnown || attributionApproved)
    && sameTaskEvidenceSubject(subject, normalizedAfterSubject)
    && (attributionApproved
      || (afterSnapshot.outOfScopeFiles.length === 0 && afterSnapshot.forbiddenTouchedFiles.length === 0));

  let evidenceWritten = 0;
  for (const [index, check] of checks.entries()) {
    const result = checkResults[index];
    if (options.rebootRunId || result.reusedFromEvidenceId) {
      continue;
    }
    if (result.status === "not-run" && (
      result.reason === "file-only verification requested"
      || result.reason === "verification process containment unresolved"
      || (result.reason?.startsWith("profile ") && result.reason.endsWith(" not selected"))
    )) {
      // A partial run must not shadow a current pass for an intentionally
      // unselected check.
      continue;
    }
    const hostedCheck = isHostedCiCheck(check);
    const localSummary = hostedCheck
      ? `${result.reason ? `${result.reason}; ` : ""}local diagnostic only; hosted ci evidence must be recorded externally`
      : result.reason;
    await appendTaskEvidence(options.rootDirectory, {
      taskId: task.id,
      runId,
      agent: options.owner ?? "unknown",
      // A local run can never manufacture gate-eligible hosted CI proof, and
      // only the task owner can emit gate-eligible automated evidence.
      gateEligible: Boolean(ownerAgent) && !ownerlessTask && !ownerMismatch && candidateStable && !hostedCheck,
      type: verificationEvidenceType(check),
      result: result.status,
      subject,
      checkId: check.id,
      profile: check.profile,
      ...(check.command ? { command: check.command } : {}),
      ...(check.apkOperation ? { apkOperation: check.apkOperation } : {}),
      ...(result.resolvedApkIdentity ? { resolvedApkIdentity: result.resolvedApkIdentity } : {}),
      ...(check.artifact ? { artifact: check.artifact } : {}),
      ...((check.evidenceRef ?? check.evidence) ? { evidence: check.evidenceRef ?? check.evidence } : {}),
      ...((check.summary ?? localSummary) ? { summary: check.summary ?? localSummary } : {}),
    });
    evidenceWritten += 1;
  }

  if (!containmentUnresolved) {
    await withCommonTaskLock(options.rootDirectory, task.id, "verification-terminal", () => appendVerificationRunRecord(options.rootDirectory, {
      event: "terminal",
      taskId: task.id,
      runId,
      owner: task.owner,
      ...(runAgentIdentity ? { agent: runAgentIdentity } : {}),
      process: runProcess,
      checkout: runCheckout,
      outcome: passed ? "pass" : "fail",
      endTime: new Date().toISOString(),
      reason: `${passed ? "verify passed" : "verify failed"} (${runId})`,
    }), verificationLock);
  }

  if (options.owner) {
    await appendRunLog(options.rootDirectory, {
      event: "verify",
      agent: ownerAgent!,
      task: task.id,
      runId,
      state: task.state,
      outcome: passed ? "ok" : "error",
      reason: `${passed ? "verify passed" : "verify failed"} (${runId})`,
    });
  }

  return {
    taskId: task.id,
    attribution: afterSnapshot.attribution,
    runId,
    subject,
    checkResults,
    evidenceWritten,
    changedFiles: afterSnapshot.changedFiles,
    outOfScopeFiles: afterSnapshot.outOfScopeFiles,
    forbiddenTouchedFiles: afterSnapshot.forbiddenTouchedFiles,
    commandsRun,
    commandsSkipped: options.checkFilesOnly ?? false,
    passed,
    diagnostics: [...new Set(diagnostics)],
    nextStep: options.rebootRunId
      ? (passed ? `apk task verify ${task.id} --owner ${options.owner} --profile all` : "Inspect the unresolved run and retain the checkout.")
      : verifyNextStep({
      passed,
      owner: options.owner,
      taskId: task.id,
      continuing,
    }),
  };
}

export function renderTaskVerifyResult(result: TaskVerifyResult): string {
  const lines: string[] = [
    `Task: ${result.taskId}`,
    `Run: ${result.runId}`,
    `Changed files: ${result.changedFiles.length}`,
    `File scope: ${result.outOfScopeFiles.length === 0 && result.forbiddenTouchedFiles.length === 0 ? "pass" : "fail"}`,
  ];

  lines.push(...renderScopeAttribution(result.attribution));

  if (result.outOfScopeFiles.length > 0) {
    lines.push("Out of allowed files:");
    for (const file of result.outOfScopeFiles) {
      lines.push(`  - ${file}`);
    }
  }

  if (result.forbiddenTouchedFiles.length > 0) {
    lines.push("Forbidden files touched:");
    for (const file of result.forbiddenTouchedFiles) {
      lines.push(`  - ${file}`);
    }
  }

  if (result.diagnostics.length > 0) {
    lines.push("Diagnostics:", ...result.diagnostics.map((diagnostic) => `  - ${diagnostic}`));
  }

  if (result.commandsSkipped) {
    lines.push("Commands: skipped");
  } else if (result.commandsRun.length === 0) {
    lines.push("Commands: none");
  } else {
    lines.push("Commands:");
    for (const command of result.commandsRun) {
      const outcome = command.processOutcome ? ` outcome=${command.processOutcome.kind}` : "";
      const projected = command.exitCodeObserved === false
        ? ` (compatibility exit code ${command.exitCode}; not observed)`
        : "";
      const timing = command.durationMs !== undefined ? ` duration=${command.durationMs}ms` : "";
      const output = command.outputTruncated ? " output=truncated" : "";
      lines.push(`  - ${command.exitCode === 0 ? "pass" : "fail"} ${command.command}${outcome}${projected}${timing}${output}${command.apkOperation && command.resolvedApkIdentity ? ` (${command.resolvedApkIdentity})` : ""}`);
    }
  }

  lines.push("Checks:");
  for (const check of result.checkResults) {
    lines.push(`  - ${check.status} ${check.id}${check.required ? " (required)" : " (optional)"}${check.evidenceType ? ` evidence=${check.evidenceType}` : ""}${check.apkOperation ? ` apkOperation=${check.apkOperation}` : ""}${check.apkOperation && check.resolvedApkIdentity ? ` resolved=${check.resolvedApkIdentity}` : ""}${check.artifact ? ` artifact=${check.artifact}` : ""}${check.reason ? `: ${check.reason}` : ""}`);
  }
  lines.push(`Evidence: ${result.evidenceWritten} record(s)`);

  lines.push(`Result: ${result.passed ? "pass" : "fail"}`);
  lines.push(`Next: ${result.nextStep}`);
  lines.push("");

  return lines.join("\n");
}

export interface RecordManualVerificationOptions {
  rootDirectory: string;
  taskDirectory: string;
  taskId: string;
  owner: string;
  checkId: string;
  result: "pass" | "fail";
  evidence: string;
  summary?: string;
}

export interface RecordManualVerificationResult {
  taskId: string;
  checkId: string;
  type: TaskEvidenceType;
  profile: TaskVerificationProfile;
  result: "pass" | "fail";
  runId: string;
  gateEligible: boolean;
  subject: TaskEvidenceCandidateSubject;
  record: TaskEvidenceRecord;
}

const MANUAL_EVIDENCE_REFERENCE_MAX_LENGTH = TASK_VERIFICATION_REFERENCE_MAX_LENGTH;

export async function recordManualVerification(
  options: RecordManualVerificationOptions,
): Promise<RecordManualVerificationResult> {
  return withLifecycleAdmission(options.rootDirectory, () =>
    withCommonTaskLock(options.rootDirectory, options.taskId, "manual verification", () =>
      recordManualVerificationAdmitted(options)));
}

async function recordManualVerificationAdmitted(options: Parameters<typeof recordManualVerification>[0]): Promise<RecordManualVerificationResult> {
  const taskPath = await findTaskFile(
    options.rootDirectory,
    options.taskId,
    options.taskDirectory,
  );
  const { task } = await loadTaskFile(taskPath);
  const ownerAgent = await requireAgent(options.rootDirectory, options.owner);
  if (task.state !== "doing" && task.state !== "review") {
    throw new Error(`Task ${task.id} is ${task.state}; external verification evidence can only be recorded while doing or review.`);
  }
  if (task.owner !== ownerAgent.id) {
    throw new Error(
      `Task ${task.id} is owned by ${task.owner}, not ${ownerAgent.id}; only the task owner can record verification evidence.`,
    );
  }

  if (await hasActiveContinuation(options.rootDirectory, task.id)) {
    throw new Error("Review continuation accepts only the local verification run of the repair; external evidence was not recorded.");
  }

  const checkId = options.checkId.trim();
  if (checkId.length === 0) {
    throw new Error("A verification check id is required.");
  }
  const check = getTaskVerification(task).find((candidate) => candidate.id === checkId);
  if (!check) {
    throw new Error(`Task ${task.id} has no verification check ${checkId}.`);
  }
  const externallyObservable = check.type === "manual"
    || check.environment === "live"
    || check.environment === "ci"
    || check.evidenceType === "benchmark";
  if (!externallyObservable) {
    throw new Error(
      `Verification check ${checkId} is a local automated check and cannot be recorded externally; run apk task verify.`,
    );
  }
  if (options.result !== "pass" && options.result !== "fail") {
    throw new Error("External verification result must be pass or fail.");
  }
  const evidence = options.evidence.trim();
  if (evidence.length === 0) {
    throw new Error("A non-empty externally-observed evidence reference is required.");
  }
  if (/[\r\n]/.test(evidence)) {
    throw new Error(
      "Evidence reference must be a single-line short locator/reference; put narrative context in --summary or Notes.",
    );
  }
  if (evidence.length > MANUAL_EVIDENCE_REFERENCE_MAX_LENGTH) {
    throw new Error(
      `Evidence reference is a short locator/reference and must be at most ${MANUAL_EVIDENCE_REFERENCE_MAX_LENGTH} characters; put narrative context in --summary or Notes.`,
    );
  }
  if (options.summary !== undefined) {
    if (/[\r\n]/.test(options.summary)) {
      throw new Error("--summary must be single-line; put longer guidance in Notes.");
    }
    if (options.summary.length > TASK_EVIDENCE_SUMMARY_MAX_LENGTH) {
      throw new Error(
        `--summary must be at most ${TASK_EVIDENCE_SUMMARY_MAX_LENGTH} characters; put longer guidance in Notes.`,
      );
    }
  }

  const baseline = await readTaskBaseline(options.rootDirectory, task.id);
  const snapshot = await captureTaskScope({
    rootDirectory: options.rootDirectory,
    task,
    taskPath,
    baseline,
  });
  const captured = await captureTaskEvidenceSubject(
    options.rootDirectory,
    task,
    snapshot.changedFiles,
    baseline,
  );
  const subject: TaskEvidenceCandidateSubject = baseline
    ? { ...captured, baselineId: baseline.baselineId }
    : captured;
  const scopeEligible = snapshot.comparisonKnown
    && snapshot.outOfScopeFiles.length === 0
    && snapshot.forbiddenTouchedFiles.length === 0;
  const attributionApproved = !scopeEligible && (await currentTaskAttributionApproval({
    rootDirectory: options.rootDirectory,
    task,
    baseline,
    subject,
    changedFiles: snapshot.changedFiles,
    outOfScopeFiles: snapshot.outOfScopeFiles,
    forbiddenTouchedFiles: snapshot.forbiddenTouchedFiles,
  }))?.valid === true;
  let gateEligible = scopeEligible || attributionApproved;
  if (attributionApproved || check.evidenceType === "benchmark" || check.artifact) {
    const { task: finalTask } = await loadTaskFile(taskPath);
    const finalSnapshot = await captureTaskScope({
      rootDirectory: options.rootDirectory,
      task: finalTask,
      taskPath,
      baseline,
    });
    const finalCaptured = await captureTaskEvidenceSubject(
      options.rootDirectory,
      finalTask,
      finalSnapshot.changedFiles,
      baseline,
    );
    const finalSubject = baseline
      ? { ...finalCaptured, baselineId: baseline.baselineId }
      : finalCaptured;
    gateEligible = gateEligible
      && finalTask.owner === ownerAgent.id
      && (finalTask.state === "doing" || finalTask.state === "review")
      && (attributionApproved || (finalSnapshot.comparisonKnown
        && finalSnapshot.outOfScopeFiles.length === 0
        && finalSnapshot.forbiddenTouchedFiles.length === 0))
      && sameTaskEvidenceSubject(subject, finalSubject);
  }
  const runId = `record-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const record = await appendTaskEvidence(options.rootDirectory, {
    taskId: task.id,
    runId,
    agent: ownerAgent.id,
    gateEligible,
    type: verificationEvidenceType(check, true),
    result: options.result,
    subject,
    checkId: check.id,
    profile: check.profile,
    ...(check.artifact ? { artifact: check.artifact } : {}),
    evidence,
    ...((options.summary ?? check.summary) ? { summary: options.summary ?? check.summary } : {}),
  });
  await appendRunLog(options.rootDirectory, {
    event: "verify",
    agent: ownerAgent,
    task: task.id,
    runId,
    state: task.state,
    outcome: options.result === "pass" ? "ok" : "error",
    reason: `external verification ${options.result} for ${check.id} (${runId})`,
  });

  return {
    taskId: task.id,
    checkId: check.id,
    type: verificationEvidenceType(check, true),
    profile: check.profile,
    result: options.result,
    runId,
    gateEligible,
    subject,
    record,
  };
}

export function renderRecordManualVerificationResult(
  result: RecordManualVerificationResult,
): string {
  return [
    `Task: ${result.taskId}`,
    `Check: ${result.checkId}`,
    `Result: ${result.result}`,
    `Type: ${result.type}; profile: ${result.profile}`,
    ...(result.record.artifact ? [`Artifact reference: ${result.record.artifact}`] : []),
    ...(result.record.evidence ? [`Evidence reference: ${result.record.evidence}`] : []),
    `Gate-eligible: ${result.gateEligible ? "yes" : "no"}`,
    `Candidate: ${result.subject.candidateId}`,
    `Evidence: ${result.record.id}`,
    "",
  ].join("\n");
}

export function renderTaskDeps(result: TaskDepsResult): string {
  const lines: string[] = [];

  lines.push(`Task: ${result.id}`);
  lines.push(`Title: ${result.title}`);
  lines.push(`State: ${result.state}`);
  lines.push(`Path: ${result.path}`);
  lines.push("");

  if (result.prerequisites.length === 0) {
    lines.push("Prerequisites: none");
  } else {
    lines.push("Prerequisites:");
    for (const prereq of result.prerequisites) {
      const archiveTag = prereq.archived ? " (archived)" : "";
      const status = prereq.state === "done" ? "[done]"
        : prereq.state === "canceled" || prereq.state === "blocked" ? `[${prereq.state}]`
        : `[${prereq.state}]`;
      const requirement = prereq.requiredOutcome
        ? ` requires=${prereq.requiredOutcome}${prereq.observedOutcome ? ` observed=${prereq.observedOutcome}` : ""}${prereq.satisfied === false ? " blocked" : ""}`
        : "";
      lines.push(`  - ${prereq.id} ${status}${archiveTag} ${prereq.title}${requirement}`);
      if (prereq.blocker) lines.push(`    ${prereq.blocker}`);
    }
  }
  lines.push("");

  if (result.dependents.length === 0) {
    lines.push("Dependents: none");
  } else {
    lines.push("Dependents:");
    for (const dep of result.dependents) {
      const archiveTag = dep.archived ? " (archived)" : "";
      lines.push(`  - ${dep.id} [${dep.state}]${archiveTag} ${dep.title}`);
    }
  }
  lines.push("");

  if (result.missingDeps.length > 0) {
    lines.push("Missing dependencies:");
    for (const m of result.missingDeps) {
      lines.push(`  - ${m}`);
    }
    lines.push("");
  }

  if (result.cycleIssues.length > 0) {
    lines.push("Cycle issues:");
    for (const c of result.cycleIssues) {
      lines.push(`  - ${c}`);
    }
    lines.push("");
  }

  if (result.blockers && result.blockers.length > 0) {
    lines.push("Admission blockers:");
    for (const blocker of result.blockers) {
      lines.push(`  - ${blocker}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

export * from "./evidence.js";
export * from "./outcomes.js";
export * from "./lock.js";
export * from "./verification-runs.js";
export * from "./package-contract.js";
export * from "./policy.js";
export * from "./review.js";
export * from "./gate.js";
export * from "./dogfood.js";
export * from "./provenance.js";
export * from "./workflow.js";
