import { DEFAULT_CONFIG } from "./defaults.js";
import { ConfigValidationError } from "./errors.js";
import { canonicalRepositoryRelativeDirectory, repositoryRelativeDirectoryIssue } from "./paths.js";
import { parseResourceRegistry, ResourceRegistryValidationError } from "../resources/index.js";
import { parseExecutionOverride, parseExecutionProfile, ExecutionValidationError } from "../execution/index.js";
import { QUALITY_CAPABILITY_IDS, type QualityCapabilityId, type QualityPolicy } from "../quality/index.js";
import {
  AGENT_STYLES,
  BRANCH_COORDINATION,
  BRANCH_PREFIXES,
  type BranchPolicy,
  DOCUMENTATION_PROFILES,
  OPERATING_MODES,
  RUNTIME_MANIFEST_ROLES,
  type AgenticConfig,
  type ExecutionCalibration,
} from "./types.js";

export const LEGACY_CONFIG_SCHEMA_VERSION = 1 as const;
export const CURRENT_CONFIG_SCHEMA_VERSION = 2 as const;
export const CONFIG_SCHEMA_VERSIONS = [
  LEGACY_CONFIG_SCHEMA_VERSION,
  CURRENT_CONFIG_SCHEMA_VERSION,
] as const;

type PlainRecord = Record<string, unknown>;

function isPlainRecord(value: unknown): value is PlainRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function asOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | undefined {
  const text = asString(value);
  return text && (allowed as readonly string[]).includes(text) ? (text as T) : undefined;
}

function readString(
  value: unknown,
  fallback: string,
  issues: string[],
  issue: string,
): string {
  if (value === undefined) {
    return fallback;
  }

  const text = asString(value);
  if (!text) {
    issues.push(issue);
    return fallback;
  }

  return text;
}

function readDirectoryPath(
  value: unknown,
  field: "taskDirectory" | "docsDirectory",
  fallback: string,
  issues: string[],
): string {
  if (value === undefined) return fallback;
  const text = asString(value);
  if (!text) {
    issues.push(`${field} must be a non-empty repository-relative directory.`);
    return fallback;
  }
  const issue = repositoryRelativeDirectoryIssue(text);
  if (issue) {
    issues.push(`${field} ${issue}.`);
    return fallback;
  }
  return canonicalRepositoryRelativeDirectory(text);
}

const TASK_VERIFICATION_TIMEOUT_MIN_MS = 1_000;
const TASK_VERIFICATION_TIMEOUT_MAX_MS = 24 * 60 * 60 * 1000;
const TASK_VERIFICATION_OUTPUT_MIN_BYTES = 1024;
const TASK_VERIFICATION_OUTPUT_MAX_BYTES = 64 * 1024 * 1024;

function readTaskVerification(
  value: unknown,
  issues: string[],
): AgenticConfig["taskVerification"] | undefined {
  if (value === undefined) return undefined;
  if (!isPlainRecord(value)) {
    issues.push("taskVerification must be an object.");
    return undefined;
  }
  const result: NonNullable<AgenticConfig["taskVerification"]> = {};
  if (value.commandTimeoutMs !== undefined) {
    if (
      typeof value.commandTimeoutMs !== "number"
      || !Number.isInteger(value.commandTimeoutMs)
      || value.commandTimeoutMs < TASK_VERIFICATION_TIMEOUT_MIN_MS
      || value.commandTimeoutMs > TASK_VERIFICATION_TIMEOUT_MAX_MS
    ) {
      issues.push(`taskVerification.commandTimeoutMs must be an integer between ${TASK_VERIFICATION_TIMEOUT_MIN_MS} and ${TASK_VERIFICATION_TIMEOUT_MAX_MS}.`);
    } else {
      result.commandTimeoutMs = value.commandTimeoutMs;
    }
  }
  if (value.maxOutputBytes !== undefined) {
    if (
      typeof value.maxOutputBytes !== "number"
      || !Number.isInteger(value.maxOutputBytes)
      || value.maxOutputBytes < TASK_VERIFICATION_OUTPUT_MIN_BYTES
      || value.maxOutputBytes > TASK_VERIFICATION_OUTPUT_MAX_BYTES
    ) {
      issues.push(`taskVerification.maxOutputBytes must be an integer between ${TASK_VERIFICATION_OUTPUT_MIN_BYTES} and ${TASK_VERIFICATION_OUTPUT_MAX_BYTES}.`);
    } else {
      result.maxOutputBytes = value.maxOutputBytes;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function readOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
  issues: string[],
  issue: string,
): T {
  if (value === undefined) {
    return fallback;
  }

  const text = asOneOf(value, allowed);
  if (!text) {
    issues.push(issue);
    return fallback;
  }

  return text;
}

function readSchemaVersion(value: unknown, issues: string[]): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (
    typeof value !== "number"
    || !Number.isInteger(value)
    || !(CONFIG_SCHEMA_VERSIONS as readonly number[]).includes(value)
  ) {
    issues.push(`schemaVersion must be one of: ${CONFIG_SCHEMA_VERSIONS.join(", ")}.`);
    return undefined;
  }

  return value;
}

function readBranchPolicy(value: unknown, issues: string[]): BranchPolicy | undefined {
  if (value === undefined) return undefined;
  if (!isPlainRecord(value)) {
    issues.push("branchPolicy must be an object.");
    return undefined;
  }
  for (const key of Object.keys(value)) {
    if (!["mode", "stable", "integration", "prefixes", "coordination"].includes(key)) {
      issues.push(`Unknown branchPolicy field: ${key}.`);
    }
  }
  const mode = value.mode;
  if (mode !== "off" && mode !== "warn" && mode !== "enforce") {
    issues.push("branchPolicy.mode must be off, warn or enforce.");
    return undefined;
  }
  const names: string[] = [];
  function name(raw: unknown, fallback: string): string {
    const text = raw === undefined ? fallback : raw;
    if (typeof text !== "string" || text.length > 100 || /^refs\//i.test(text)
      || text.toLowerCase() === "head" || text.includes("..")
      || text.split("/").some((part) => !/^[a-z0-9_][a-z0-9._-]*$/i.test(part) || /(?:\.|\.lock)$/i.test(part))) {
      issues.push(`Invalid branchPolicy local branch or prefix for ${fallback}.`);
      return fallback;
    }
    const folded = text.toLowerCase();
    if (names.some((other) => other === folded || other.startsWith(folded + "/") || folded.startsWith(other + "/"))) {
      issues.push(`Overlapping branchPolicy roles or prefixes: ${text}.`);
    }
    names.push(folded);
    return text;
  }
  const stable = name(value.stable, "main");
  const integration = name(value.integration, "stage");
  const raw = isPlainRecord(value.prefixes) ? value.prefixes : {};
  if ((value.prefixes !== undefined && raw !== value.prefixes)
    || Object.keys(raw).some((key) => !BRANCH_PREFIXES.some((role) => role === key))) {
    issues.push("Unknown or invalid branchPolicy.prefixes.");
  }
  const prefixes = Object.fromEntries(BRANCH_PREFIXES.map((role) => [role, name(raw[role], role)])) as BranchPolicy["prefixes"];
  const coordination = value.coordination === undefined ? [...BRANCH_COORDINATION] : value.coordination;
  if (!Array.isArray(coordination) || new Set(coordination).size !== coordination.length
    || coordination.some((item) => !BRANCH_COORDINATION.includes(item))) {
    issues.push("branchPolicy.coordination must list distinct contracts, integration or recovery actions.");
    return undefined;
  }
  return { mode, stable, integration, prefixes, coordination: [...coordination].sort() };
}

function readQualityPolicy(value: unknown, issues: string[]): QualityPolicy | undefined {
  if (value === undefined) return undefined;
  if (!isPlainRecord(value)) {
    issues.push("quality must be an object.");
    return undefined;
  }

  const readIds = (field: "required" | "recommended"): QualityCapabilityId[] => {
    const raw = value[field];
    if (raw === undefined) return [];
    if (!Array.isArray(raw)) {
      issues.push(`quality.${field} must be an array of capability IDs.`);
      return [];
    }
    const result: QualityCapabilityId[] = [];
    for (const item of raw) {
      if (typeof item !== "string" || !(QUALITY_CAPABILITY_IDS as readonly string[]).includes(item)) {
        issues.push(`quality.${field} contains an unknown capability ID: ${String(item)}.`);
        continue;
      }
      if (!result.includes(item as QualityCapabilityId)) result.push(item as QualityCapabilityId);
    }
    return result.sort();
  };

  const required = readIds("required");
  const requiredSet = new Set(required);
  return {
    required,
    recommended: readIds("recommended").filter((id) => !requiredSet.has(id)),
  };
}

// Same canonical assurance vocabulary as the execution policy; duplicated here
// only to keep the config parser free of a runtime cycle with calibrate.ts.
const CALIBRATION_ASSURANCE_LEVELS = ["none", "self-check", "fresh-context", "independent", "diverse"] as const;

function readExecutionCalibration(
  value: unknown,
  issues: string[],
): ExecutionCalibration | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isPlainRecord(value)) {
    issues.push("executionCalibration must be an object.");
    return undefined;
  }

  let profile: ExecutionCalibration["profile"] | undefined;
  try {
    profile = parseExecutionProfile(value.profile);
  } catch (error: unknown) {
    if (error instanceof ExecutionValidationError) issues.push(...error.issues);
    else issues.push("executionCalibration.profile is invalid.");
  }
  const inventoryFingerprint = asString(value.inventoryFingerprint);
  if (!inventoryFingerprint) issues.push("executionCalibration.inventoryFingerprint must be a non-empty string.");
  const generatedAt = asString(value.generatedAt);
  if (!generatedAt) issues.push("executionCalibration.generatedAt must be a non-empty string.");
  const planner = asString(value.planner);
  if (!planner) issues.push("executionCalibration.planner must be a non-empty string.");

  const routes: Record<string, string> = {};
  if (value.routes !== undefined) {
    if (!isPlainRecord(value.routes)) {
      issues.push("executionCalibration.routes must be an object.");
    } else {
      for (const [key, entry] of Object.entries(value.routes)) {
        const text = asString(entry);
        if (!text) issues.push(`executionCalibration.routes.${key} must be a non-empty string.`);
        else routes[key] = text;
      }
    }
  }

  let assuranceMinimum: string | undefined;
  if (value.assuranceMinimum !== undefined) {
    const level = asString(value.assuranceMinimum);
    if (!level || !(CALIBRATION_ASSURANCE_LEVELS as readonly string[]).includes(level)) {
      issues.push(`executionCalibration.assuranceMinimum must be one of: ${CALIBRATION_ASSURANCE_LEVELS.join(", ")}.`);
    } else {
      assuranceMinimum = level;
    }
  }

  let budget: ExecutionCalibration["budget"];
  if (value.budget !== undefined) {
    if (!isPlainRecord(value.budget)) {
      issues.push("executionCalibration.budget must be an object.");
    } else {
      const parsed: NonNullable<ExecutionCalibration["budget"]> = {};
      for (const field of ["maxReviewPasses", "maxFrontierRuns"] as const) {
        const raw = value.budget[field];
        if (raw === undefined) continue;
        if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0) {
          issues.push(`executionCalibration.budget.${field} must be a non-negative integer.`);
        } else if (field === "maxReviewPasses" && raw < 1) {
          issues.push("executionCalibration.budget.maxReviewPasses must be at least 1.");
        } else {
          parsed[field] = raw;
        }
      }
      budget = parsed;
    }
  }

  if (!profile || !inventoryFingerprint || !generatedAt || !planner) {
    return undefined;
  }
  return {
    profile,
    inventoryFingerprint,
    generatedAt,
    planner,
    routes,
    ...(assuranceMinimum ? { assuranceMinimum } : {}),
    ...(budget ? { budget } : {}),
  };
}

function readContextExcludes(value: unknown, issues: string[]): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    issues.push("contextExcludes must be an array of non-empty path strings.");
    return undefined;
  }
  const result: string[] = [];
  for (const item of value) {
    const text = asString(item);
    if (!text) {
      issues.push("contextExcludes must contain only non-empty path strings.");
      continue;
    }
    if (!result.includes(text)) result.push(text);
  }
  return result;
}

export function parseAgenticConfig(raw: unknown): AgenticConfig {
  if (raw === undefined || raw === null) {
    return { ...DEFAULT_CONFIG };
  }

  if (!isPlainRecord(raw)) {
    throw new ConfigValidationError(["Config must be a JSON object."]);
  }

  const issues: string[] = [];
  const schemaVersion = readSchemaVersion(raw.schemaVersion, issues);

  const projectName = readString(
    raw.projectName,
    DEFAULT_CONFIG.projectName,
    issues,
    "projectName must be a non-empty string.",
  );

  const defaultMode = readOneOf(
    raw.defaultMode,
    OPERATING_MODES,
    DEFAULT_CONFIG.defaultMode,
    issues,
    `defaultMode must be one of: ${OPERATING_MODES.join(", ")}.`,
  );

  const documentationProfile = readOneOf(
    raw.documentationProfile,
    DOCUMENTATION_PROFILES,
    DEFAULT_CONFIG.documentationProfile,
    issues,
    `documentationProfile must be one of: ${DOCUMENTATION_PROFILES.join(", ")}.`,
  );

  const agentStyle = readOneOf(
    raw.agentStyle,
    AGENT_STYLES,
    DEFAULT_CONFIG.agentStyle,
    issues,
    `agentStyle must be one of: ${AGENT_STYLES.join(", ")}.`,
  );

  const taskDirectory = readDirectoryPath(
    raw.taskDirectory,
    "taskDirectory",
    DEFAULT_CONFIG.taskDirectory,
    issues,
  );

  const docsDirectory = readDirectoryPath(
    raw.docsDirectory,
    "docsDirectory",
    DEFAULT_CONFIG.docsDirectory,
    issues,
  );

  const branchPolicy = readBranchPolicy(raw.branchPolicy, issues);
  const quality = readQualityPolicy(raw.quality, issues);

  let resources: AgenticConfig["resources"];
  if (raw.resources !== undefined) {
    try {
      resources = parseResourceRegistry(raw.resources);
    } catch (error: unknown) {
      if (error instanceof ResourceRegistryValidationError) {
        issues.push(...error.issues);
      } else {
        issues.push(`resources is invalid: ${error instanceof Error ? error.message : String(error)}.`);
      }
    }
  }

  let executionProfile: AgenticConfig["executionProfile"];
  if (raw.executionProfile !== undefined) {
    try {
      executionProfile = parseExecutionProfile(raw.executionProfile);
    } catch (error: unknown) {
      if (error instanceof ExecutionValidationError) issues.push(...error.issues);
      else issues.push(`executionProfile is invalid: ${error instanceof Error ? error.message : String(error)}.`);
    }
  }

  let executionOverrides: AgenticConfig["executionOverrides"];
  if (raw.executionOverrides !== undefined) {
    try {
      executionOverrides = parseExecutionOverride(raw.executionOverrides);
    } catch (error: unknown) {
      if (error instanceof ExecutionValidationError) issues.push(...error.issues);
      else issues.push(`executionOverrides is invalid: ${error instanceof Error ? error.message : String(error)}.`);
    }
  }

  const executionCalibration = readExecutionCalibration(raw.executionCalibration, issues);

  const contextExcludes = readContextExcludes(raw.contextExcludes, issues);

  const taskVerification = readTaskVerification(raw.taskVerification, issues);

  let runtimeManifestRole: AgenticConfig["runtimeManifestRole"];
  if (raw.runtimeManifestRole !== undefined) {
    runtimeManifestRole = asOneOf(raw.runtimeManifestRole, RUNTIME_MANIFEST_ROLES);
    if (!runtimeManifestRole) {
      issues.push(`runtimeManifestRole must be one of: ${RUNTIME_MANIFEST_ROLES.join(", ")}.`);
    }
  }

  if (issues.length > 0) {
    throw new ConfigValidationError(issues);
  }

  return {
    ...(schemaVersion === undefined ? {} : { schemaVersion }),
    projectName,
    defaultMode,
    documentationProfile,
    agentStyle,
    taskDirectory,
    docsDirectory,
    ...(taskVerification === undefined ? {} : { taskVerification }),
    ...(resources === undefined ? {} : { resources }),
    ...(executionProfile === undefined ? {} : { executionProfile }),
    ...(executionOverrides === undefined ? {} : { executionOverrides }),
    ...(executionCalibration === undefined ? {} : { executionCalibration }),
    ...(branchPolicy === undefined ? {} : { branchPolicy }),
    ...(quality === undefined ? {} : { quality }),
    ...(runtimeManifestRole === undefined ? {} : { runtimeManifestRole }),
    ...(contextExcludes === undefined ? {} : { contextExcludes }),
  };
}

export function parseAgenticConfigJson(text: string): AgenticConfig {
  const parsed = JSON.parse(text) as unknown;
  return parseAgenticConfig(parsed);
}

export function serializeAgenticConfig(config: AgenticConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}
