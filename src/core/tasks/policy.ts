import type {
  ProjectTask,
  TaskRisk,
  TaskVerificationCheck,
} from "./index.js";
import { TASK_APK_OPERATIONS } from "./apk-verification.js";

export type TaskPolicyReviewLevel = "none" | "lightweight" | "independent";
export const ASSURANCE_LEVELS = ["none", "self-check", "fresh-context", "independent", "diverse"] as const;
export type AssuranceLevel = (typeof ASSURANCE_LEVELS)[number];

export interface AssuranceTrigger {
  id: string;
  reason: string;
  raisesTo: AssuranceLevel;
}

export interface ReviewBudget {
  maxReviewPasses: number;
  maxFrontierReviewPasses: number;
  maxFrontierRuns: number;
  paidEscalation: boolean;
}

export interface TaskPolicyRequirements {
  automatedVerification: boolean;
  scope: boolean;
  independentReview: boolean;
  reviewLevel: TaskPolicyReviewLevel;
  evidenceRequired: boolean;
  evidenceCategories: string[];
  /** Canonical minimum assurance; legacy review fields remain compatibility projections. */
  assurance?: AssuranceLevel;
  assuranceTriggers?: AssuranceTrigger[];
  reviewBudget?: ReviewBudget;
}

export interface TaskPolicyTagRule {
  tag: string;
  evidenceCategories?: string[];
  independentReview?: boolean;
  reviewLevel?: TaskPolicyReviewLevel;
}

export interface TaskPolicyOptions {
  tagRules?: readonly TaskPolicyTagRule[];
}

export interface EffectiveTaskPolicy {
  taskId: string;
  risk: TaskRisk;
  classifications: string[];
  requirements: TaskPolicyRequirements;
  declaredEvidenceCategories: string[];
  blockers: string[];
  diagnostics: string[];
  reasons: string[];
  legacyCompatible: boolean;
}

export const DEFAULT_TASK_POLICY_TAG_RULES: readonly TaskPolicyTagRule[] = [
  { tag: "migration", evidenceCategories: ["report"] },
  { tag: "async", evidenceCategories: ["report"] },
  { tag: "worker", evidenceCategories: ["report"] },
  { tag: "deployment", evidenceCategories: ["live"] },
  { tag: "benchmark", evidenceCategories: ["benchmark"] },
  { tag: "evaluation", evidenceCategories: ["benchmark", "report"] },
  { tag: "security", evidenceCategories: ["report"] },
  { tag: "provider", evidenceCategories: ["report"] },
  { tag: "integration", evidenceCategories: ["report"] },
  { tag: "release", evidenceCategories: ["live", "report"] },
];

const TASK_TYPE_POLICY_TAGS: Record<string, readonly string[]> = {
  migration: ["migration"],
  "async-worker": ["async", "worker"],
  "provider-integration": ["provider", "integration"],
  deployment: ["deployment"],
  benchmark: ["benchmark"],
  security: ["security"],
  release: ["release"],
};

const ASSURANCE_RANK: Record<AssuranceLevel, number> = {
  none: 0,
  "self-check": 1,
  "fresh-context": 2,
  independent: 3,
  diverse: 4,
};

/**
 * Canonical bounded review budgets. Task policy and execution routing both
 * consume these definitions so the defaults cannot drift apart. The total
 * review headroom is deliberately larger than the scarce/frontier budgets:
 * ordinary fix -> re-review loops should run on local or cheap reviewers,
 * while frontier cost stays independently bounded.
 */
export const DEFAULT_REVIEW_BUDGET: ReviewBudget = {
  maxReviewPasses: 8,
  maxFrontierReviewPasses: 1,
  maxFrontierRuns: 1,
  paidEscalation: false,
};

export const CRITICAL_REVIEW_BUDGET: ReviewBudget = {
  maxReviewPasses: 10,
  maxFrontierReviewPasses: 2,
  maxFrontierRuns: 2,
  paidEscalation: true,
};

/** Hard cap on the effective total review budget (base passes + operator grants). */
export const MAX_EFFECTIVE_REVIEW_PASSES = 10;

function maxAssurance(current: AssuranceLevel, next: AssuranceLevel): AssuranceLevel {
  return ASSURANCE_RANK[next] > ASSURANCE_RANK[current] ? next : current;
}

function assuranceForRisk(risk: TaskRisk): AssuranceLevel {
  if (risk === "critical") return "independent";
  if (risk === "high") return "fresh-context";
  if (risk === "medium") return "self-check";
  return "none";
}

/**
 * Legacy review fields are a projection of canonical assurance, not a second
 * policy engine. `none`/`self-check` need no separate semantic reviewer;
 * `fresh-context` needs a separate isolated context; `independent`/`diverse`
 * need independent (and possibly diverse) review.
 */
function reviewProjection(assurance: AssuranceLevel): {
  independentReview: boolean;
  reviewLevel: TaskPolicyReviewLevel;
} {
  if (assurance === "none" || assurance === "self-check") {
    return { independentReview: false, reviewLevel: "none" };
  }
  if (assurance === "fresh-context") {
    return { independentReview: true, reviewLevel: "lightweight" };
  }
  return { independentReview: true, reviewLevel: "independent" };
}

/**
 * An explicit custom tag rule may raise assurance. It can never lower the
 * canonical requirement; callers take the maximum against the trigger result.
 */
function assuranceFloorForRule(rule: TaskPolicyTagRule): AssuranceLevel | undefined {
  if (rule.independentReview === true) {
    return rule.reviewLevel === "independent" ? "independent" : "fresh-context";
  }
  if (rule.reviewLevel === "independent") return "independent";
  if (rule.reviewLevel === "lightweight") return "fresh-context";
  return undefined;
}

export const INDEPENDENT_REVIEW_TAG = "review-independent";

/** A pre-tag reader may have recorded self-check on the same task text. */
export function reviewMeetsExplicitFloor(task: ProjectTask, level: string | undefined): boolean {
  return !task.tags.includes(INDEPENDENT_REVIEW_TAG) || level === "independent" || level === "diverse";
}

function assuranceTriggers(task: ProjectTask): AssuranceTrigger[] {
  const tags = new Set(policyTags(task));
  const triggers: AssuranceTrigger[] = [];
  if (tags.has(INDEPENDENT_REVIEW_TAG)) triggers.push({
    id: INDEPENDENT_REVIEW_TAG,
    reason: "The task explicitly requires a current independent review pass.",
    raisesTo: "independent",
  });
  if (tags.has("security") || tags.has("auth") || tags.has("authorization")) triggers.push({ id: "security-auth", reason: "Security or authentication changes require independent assurance.", raisesTo: "independent" });
  const safetyVerdictTags = ["containment", "provenance", "security-verdict", "safety-diagnostic", "security-diagnostic"];
  const reportsSafetyVerdict = tags.has("diagnostics") && (
    tags.has("gitignore") || tags.has("gate") || tags.has("verdict") || tags.has("safety")
  );
  if (safetyVerdictTags.some((tag) => tags.has(tag)) || reportsSafetyVerdict) {
    triggers.push({
      id: "safety-verdict",
      reason: "Changes to containment, provenance, security verdicts, or safety-reporting diagnostics require independent assurance.",
      raisesTo: "independent",
    });
  }
  if (tags.has("migration")) triggers.push({ id: "schema-migration", reason: "Schema or data migration changes require fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("async") || tags.has("worker")) triggers.push({ id: "concurrency-async", reason: "Concurrency or worker lifecycle changes require fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("api") || tags.has("public-api")) triggers.push({ id: "public-api", reason: "Public API compatibility changes require fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("large") || tags.has("large-diff") || tags.has("semantic-diff") || tags.has("broad-scope") || task.scope.length >= 8) triggers.push({ id: "large-semantic-diff", reason: "Large semantic or broad-scope changes require fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("weak-tests") || tags.has("missing-tests")) triggers.push({ id: "weak-tests", reason: "Weak or unexpectedly missing tests require fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("invariant") || tags.has("invariants")) triggers.push({ id: "invariant-change", reason: "Important invariant changes require fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("uncertain") || tags.has("review-uncertain") || tags.has("worker-uncertain")) triggers.push({ id: "worker-reviewer-uncertainty", reason: "Worker or reviewer uncertainty requires fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("scope-expansion")) triggers.push({ id: "unexpected-scope", reason: "Unexpected scope expansion requires fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("deterministic-failure") || tags.has("repeated-failure")) triggers.push({ id: "repeated-deterministic-failures", reason: "Repeated deterministic verification failures require fresh semantic context.", raisesTo: "fresh-context" });
  if (tags.has("release") || tags.has("integration") || task.type === "release") triggers.push({ id: "critical-release", reason: "Critical release or integration work requires independent assurance.", raisesTo: "independent" });
  if (task.risk === "critical") triggers.push({ id: "critical-risk", reason: "Critical risk requires independent assurance with diverse preference.", raisesTo: "independent" });
  return triggers;
}

function policyTags(task: ProjectTask): string[] {
  return [...new Set([
    ...task.tags,
    ...(task.type ? TASK_TYPE_POLICY_TAGS[task.type] ?? [] : []),
  ])];
}

function verificationChecks(task: ProjectTask): TaskVerificationCheck[] {
  return task.verification ?? task.verificationCommands.map((command, index) => ({
    id: `check-${index + 1}`,
    type: "automated",
    required: true,
    environment: "local",
    profile: "deterministic",
    command,
  }));
}

function declaredEvidenceCategories(task: ProjectTask, requiredOnly = false): string[] {
  const categories = new Set<string>();
  for (const check of verificationChecks(task)) {
    if (requiredOnly && !check.required) continue;
    // An explicit evidence type is the check's canonical result category and
    // overrides profile/environment defaults. Otherwise a single check
    // declares the type its verifier emits (ci > report > live > manual).
    // Artifact and evidence references add their own categories independently
    // of that result type.
    if (check.evidenceType) categories.add(check.evidenceType);
    else if (check.environment === "ci") {
      categories.add("ci");
      // Hosted report records retain their profile and satisfy both categories.
      if (check.profile === "report") categories.add("report");
    }
    else if (check.profile === "report") categories.add("report");
    else if (check.environment === "live") categories.add("live");
    else if (check.type === "manual") categories.add("manual");
    if (check.artifact) categories.add("artifact");
    if (check.evidenceRef ?? check.evidence) categories.add("evidence");
  }
  return [...categories].sort();
}

const LIVE_ACCEPTANCE_SIGNAL_PATTERNS: readonly RegExp[] = [
  /\blive\s+(?:acceptance|smoke|verification|proof|check|validation)\b/i,
  /\boperational\s+acceptance\b/i,
  /\bproduction\s+(?:acceptance|readiness|smoke|verification|environment|deployment|rollout)\b/i,
  /\b(?:deployed|live)\s+(?:service|environment|system|instance|build|app|application|endpoint)\b/i,
  /\bpost[- ]?deploy(?:ment)?\b/i,
  /\bafter\s+deploy(?:ment)?\b/i,
  /\bdeployed\s+(?:and|is|works|responds|healthy|ready)\b/i,
  /\breal\s+users?\b/i,
  /\bproduction\s+traffic\b/i,
  /\brollout\b/i,
];

/**
 * Advisory-only prose signal for production contracts that describe live
 * acceptance but declare no required live observation. It never contributes
 * a gate blocker, evidence requirement or task rewrite.
 */
export function operationalAcceptanceAdvisory(
  task: ProjectTask,
  requirements: Pick<TaskPolicyRequirements, "evidenceCategories"> = { evidenceCategories: [] },
): string | undefined {
  if (task.mode !== "production" && task.lane !== "deployment") return undefined;
  const checks = verificationChecks(task);
  if (checks.some((check) => check.required && (check.environment === "live"))) {
    return undefined;
  }
  if (requirements.evidenceCategories.includes("live")) return undefined;
  const items = [...task.acceptanceCriteria, ...(task.requiredEvidence ?? [])];
  const signals: string[] = [];
  for (const item of items) {
    if (/\b(?:no|not|without|never|offline[- ]only|skip(?:ping)?)\b[^.]{0,40}\b(?:deploy(?:ment)?|live|production|rollout|acceptance)\b/i.test(item)) continue;
    for (const pattern of LIVE_ACCEPTANCE_SIGNAL_PATTERNS) {
      const match = pattern.exec(item);
      if (match) {
        const signal = match[0].toLowerCase();
        if (!signals.includes(signal)) signals.push(signal);
        break;
      }
    }
    if (signals.length >= 3) break;
  }
  if (signals.length === 0) return undefined;
  const optionalLive = checks.some((check) => !check.required && (check.environment === "live"));
  const ciOnly = checks.some((check) => check.required && check.environment === "ci");
  const checkSummary = optionalLive
    ? "an optional live check does not create a required live requirement"
    : ciOnly
      ? "CI and local checks prove local readiness, not live acceptance"
      : "local checks prove local readiness, not live acceptance";
  return `Operational acceptance advisory: production contract ${task.id} has no required live check but acceptance criteria or required evidence mention ${signals.map((signal) => JSON.stringify(signal)).join(", ")}; ${checkSummary}. For an unclaimed todo task add a required live check (type manual, environment live, profile trusted, instruction/evidenceRef) or a deployment/release tag/type before claim; for an owned doing/review task use task amendment preview and task epoch to record an approved contract amendment and preserve original provenance. CI records, optional live checks, prose and task titles never grant a live pass; this advisory never changes the gate or rewrites task files.`;
}


export function resolveTaskPolicy(
  task: ProjectTask,
  options: TaskPolicyOptions = {},
): EffectiveTaskPolicy {
  const tags = policyTags(task);
  const requirements: TaskPolicyRequirements = {
    automatedVerification: true,
    scope: task.risk !== "low",
    independentReview: false,
    reviewLevel: "none",
    evidenceRequired: task.risk === "high",
    evidenceCategories: [],
  };
  const triggers = assuranceTriggers(task);
  let assurance = assuranceForRisk(task.risk);
  for (const trigger of triggers) assurance = maxAssurance(assurance, trigger.raisesTo);
  const reviewBudget: ReviewBudget = {
    ...(task.risk === "critical" ? CRITICAL_REVIEW_BUDGET : DEFAULT_REVIEW_BUDGET),
  };
  requirements.assuranceTriggers = triggers;
  requirements.reviewBudget = reviewBudget;
  const reasons = [`risk=${task.risk} defaults applied`];
  const diagnostics: string[] = [];
  const blockers: string[] = [];
  const classifications = [...new Set(tags)].sort();
  const rules = [...DEFAULT_TASK_POLICY_TAG_RULES, ...(options.tagRules ?? [])];
  const matchedRules = new Map<string, TaskPolicyTagRule[]>();

  let explicitAssuranceFloor: AssuranceLevel | undefined;
  for (const rule of rules) {
    if (!tags.includes(rule.tag)) continue;
    const matches = matchedRules.get(rule.tag) ?? [];
    matches.push(rule);
    matchedRules.set(rule.tag, matches);
    reasons.push(`tag=${rule.tag} requirements applied`);
    if (rule.evidenceCategories) {
      requirements.evidenceRequired = true;
      requirements.evidenceCategories.push(...rule.evidenceCategories);
    }
    const floor = assuranceFloorForRule(rule);
    if (floor) {
      explicitAssuranceFloor = explicitAssuranceFloor === undefined
        ? floor
        : maxAssurance(explicitAssuranceFloor, floor);
    }
  }

  if (explicitAssuranceFloor) {
    assurance = maxAssurance(assurance, explicitAssuranceFloor);
  }
  const review = reviewProjection(assurance);
  requirements.assurance = assurance;
  requirements.independentReview = review.independentReview;
  requirements.reviewLevel = review.reviewLevel;

  for (const [tag, matches] of matchedRules) {
    const reviewValues = new Set(matches
      .map((rule) => rule.independentReview)
      .filter((value): value is boolean => value !== undefined));
    if (reviewValues.size > 1) {
      diagnostics.push(`Conflicting policy rules for tag ${tag}: independentReview values disagree.`);
      blockers.push(`Resolve conflicting policy rules for tag ${tag}.`);
    }
  }

  const declared = declaredEvidenceCategories(task, true);
  for (const check of verificationChecks(task)) {
    if (check.required) {
      if (check.evidenceType === "benchmark") {
        reasons.push(`verification check ${check.id} explicitly declares benchmark evidence`);
      }
      if (check.artifact) {
        reasons.push(`verification check ${check.id} declares artifact reference ${check.artifact}; a current passing record must retain that reference`);
      }
    }
  }
  const optionalOnly = new Set(
    declaredEvidenceCategories(task).filter((category) => !declared.includes(category)),
  );
  requirements.evidenceCategories = [...new Set(requirements.evidenceCategories)].sort();
  requirements.evidenceRequired = task.risk === "high" || requirements.evidenceCategories.length > 0;
  for (const category of optionalOnly) {
    reasons.push(`optional-only evidence category ${category} creates no requirement and never cancels a risk, type, or tag requirement`);
  }
  if (requirements.evidenceRequired && declared.length === 0) {
    blockers.push("Declare at least one evidence category in verification checks.");
  }
  for (const category of requirements.evidenceCategories) {
    if (!declared.includes(category)) {
      blockers.push(`Evidence category ${category} is required but not declared.`);
    }
  }

  const checks = verificationChecks(task);
  const hasRequiredAutomated = checks.some((check) => check.required && check.type === "automated"
    && (check.command || (check.apkOperation && (TASK_APK_OPERATIONS as readonly string[]).includes(check.apkOperation))));
  if (requirements.automatedVerification && !hasRequiredAutomated) {
    blockers.push("Declare at least one required automated verification check.");
  }

  if (tags.includes("no-verification")) {
    diagnostics.push("Tag no-verification conflicts with the risk verification requirement.");
    blockers.push("Remove no-verification or declare required automated verification.");
  }
  if (tags.includes("no-review") && requirements.independentReview) {
    diagnostics.push("Tag no-review conflicts with the risk or classification review requirement.");
    blockers.push("Remove no-review or satisfy the required independent review.");
  }
  if (tags.includes("local-only") && requirements.evidenceCategories.includes("live")) {
    diagnostics.push("Tag local-only conflicts with a live evidence requirement.");
    blockers.push("Remove local-only or remove the live policy requirement.");
  }
  const liveAdvisory = operationalAcceptanceAdvisory(task, requirements);
  if (liveAdvisory) diagnostics.push(liveAdvisory);

  return {
    taskId: task.id,
    risk: task.risk,
    classifications,
    requirements,
    declaredEvidenceCategories: declared,
    blockers: [...new Set(blockers)],
    diagnostics: [...new Set(diagnostics)],
    reasons,
    legacyCompatible: task.verification === undefined,
  };
}

const TASK_EVIDENCE_CATEGORY_AUTHORING_BLOCKER = "Declare at least one evidence category in verification checks.";

/**
 * Authoring-time blockers that can be fixed by declaring a real report,
 * manual, live, CI, benchmark, artifact, or evidence reference in the task
 * contract. Completion policy remains authoritative; this helper only lets
 * creation and claim surface the deficiency before implementation.
 */
export function taskEvidenceCategoryBlockers(task: ProjectTask): string[] {
  return resolveTaskPolicy(task).blockers.filter((blocker) => (
    blocker === TASK_EVIDENCE_CATEGORY_AUTHORING_BLOCKER
    || /^Evidence category .+ is required but not declared\.$/.test(blocker)
  ));
}

export function taskEvidenceCategoryRemediation(blockers: readonly string[]): string {
  return `${blockers.join(" ")} Declare a real required check with environment "ci" or "live", profile "report", type "manual", evidenceType "benchmark", or an artifact/evidence reference before implementation; do not weaken the completion policy.`;
}

export function renderTaskPolicy(policy: EffectiveTaskPolicy): string {
  const lines = [
    `Task: ${policy.taskId}`,
    `Risk: ${policy.risk}`,
    `Classifications: ${policy.classifications.length > 0 ? policy.classifications.join(",") : "none"}`,
    `Legacy compatible: ${policy.legacyCompatible ? "yes" : "no"}`,
    "",
    "Requirements:",
    `  - automated verification: ${policy.requirements.automatedVerification ? "required" : "optional"}`,
    `  - scope: ${policy.requirements.scope ? "required" : "not required"}`,
    `  - independent review: ${policy.requirements.independentReview ? policy.requirements.reviewLevel : "not required"}`,
    `  - evidence: ${policy.requirements.evidenceRequired ? "required" : "not required"}`,
    `  - evidence categories: ${policy.requirements.evidenceCategories.length > 0 ? policy.requirements.evidenceCategories.join(",") : "none"}`,
    `  - minimum assurance: ${policy.requirements.assurance ?? "legacy-compatible"}`,
    `  - assurance triggers: ${policy.requirements.assuranceTriggers?.map((trigger) => trigger.id).join(",") || "none"}`,
    `  - review budget: ${policy.requirements.reviewBudget ? `${policy.requirements.reviewBudget.maxReviewPasses} passes/${policy.requirements.reviewBudget.maxFrontierReviewPasses} frontier` : "legacy-compatible"}`,
    `Declared evidence: ${policy.declaredEvidenceCategories.length > 0 ? policy.declaredEvidenceCategories.join(",") : "none"}`,
  ];

  if (policy.blockers.length > 0) {
    lines.push("Blockers:", ...policy.blockers.map((blocker) => `  - ${blocker}`));
  }
  if (policy.diagnostics.length > 0) {
    lines.push("Diagnostics:", ...policy.diagnostics.map((diagnostic) => `  - ${diagnostic}`));
  }
  lines.push("Reasons:", ...policy.reasons.map((reason) => `  - ${reason}`), "");
  return lines.join("\n");
}
