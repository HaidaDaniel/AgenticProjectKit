import type { ResourceRegistry } from "../resources/index.js";
import type { ExecutionOverride, ExecutionProfile } from "../execution/index.js";
import type { QualityPolicy } from "../quality/index.js";

export const OPERATING_MODES = [
  "discovery",
  "mvp",
  "product",
  "production",
  "maintenance",
  "audit",
  "adopt",
] as const;

export type OperatingMode = (typeof OPERATING_MODES)[number];

export const DOCUMENTATION_PROFILES = [
  "minimal",
  "standard",
  "production",
] as const;

export type DocumentationProfile = (typeof DOCUMENTATION_PROFILES)[number];

export const AGENT_STYLES = ["caveman", "normal"] as const;

export type AgentStyle = (typeof AGENT_STYLES)[number];

export const RUNTIME_MANIFEST_ROLES = ["application", "tooling", "mixed"] as const;

export type RuntimeManifestRole = (typeof RUNTIME_MANIFEST_ROLES)[number];

export interface ExecutionCalibrationBudget {
  maxReviewPasses?: number;
  maxFrontierRuns?: number;
}

export interface ExecutionCalibration {
  /** Generated recommendation written by explicit calibration apply. */
  profile: ExecutionProfile;
  inventoryFingerprint: string;
  generatedAt: string;
  planner: string;
  routes: Record<string, string>;
  assuranceMinimum?: string;
  budget?: ExecutionCalibrationBudget;
}

export const BRANCH_PREFIXES = ["task", "hotfix", "planning", "research", "sprint", "release"] as const;
export const BRANCH_COORDINATION = ["contracts", "integration", "recovery"] as const;

export interface BranchPolicy {
  mode: "off" | "warn" | "enforce";
  stable: string;
  integration: string;
  prefixes: Record<(typeof BRANCH_PREFIXES)[number], string>;
  coordination: (typeof BRANCH_COORDINATION)[number][];
}

export interface AgenticConfig {
  branchPolicy?: BranchPolicy;
  /** Explicitly present in newly generated configs; absent means legacy config. */
  schemaVersion?: number;
  projectName: string;
  defaultMode: OperatingMode;
  documentationProfile: DocumentationProfile;
  agentStyle: AgentStyle;
  taskDirectory: string;
  docsDirectory: string;
  /** Optional bounded task-verification command execution limits. */
  taskVerification?: {
    commandTimeoutMs?: number;
    maxOutputBytes?: number;
  };
  resources?: ResourceRegistry;
  executionProfile?: ExecutionProfile;
  executionOverrides?: ExecutionOverride;
  executionCalibration?: ExecutionCalibration;
  quality?: QualityPolicy;
  /** Optional bounded ownership override for the root package manifest. */
  runtimeManifestRole?: RuntimeManifestRole;
  /**
   * Optional additive exclusions for repository file discovery. Git-native
   * `.gitignore` semantics are authoritative; these entries remove additional
   * candidate paths without dropping required or explicitly named context.
   */
  contextExcludes?: string[];
}
