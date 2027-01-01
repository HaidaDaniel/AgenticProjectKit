export const TASK_OUTCOMES = ["qualified", "rejected", "inconclusive"] as const;
export type TaskOutcome = (typeof TASK_OUTCOMES)[number];

export function parseTaskOutcome(value: string): TaskOutcome {
  if ((TASK_OUTCOMES as readonly string[]).includes(value)) return value as TaskOutcome;
  throw new Error(`Outcome must be one of: ${TASK_OUTCOMES.join(", ")}.`);
}

export interface ParsedDependencySpecs {
  dependsOn: string[];
  dependencyOutcomes?: Record<string, TaskOutcome>;
  issues: string[];
}

export interface ParseDependencySpecOptions {
  /**
   * How to read free-form dependency text that v0.6.12 accepted on existing cards.
   * `terminal` keeps everything except an unambiguous outcome annotation. `active` also
   * refuses text that may be a mistyped outcome. Omit it for new input.
   */
  legacyText?: "active" | "terminal";
}

function isOutcome(value: string): value is TaskOutcome {
  return (TASK_OUTCOMES as readonly string[]).includes(value);
}

function isLegacyDependencyText(token: string, mode: "active" | "terminal"): boolean {
  const [id = "", ...suffixes] = token.split(":").map((part) => part.trim());
  const cleanId = id.length > 0 && !/\s/.test(id);
  // An ordinary id has one reading in every mode, including duplicate checks.
  if (suffixes.length === 0) return !cleanId;
  if (mode === "terminal") return !(cleanId && suffixes.length === 1 && isOutcome(suffixes[0]!));
  // An active requirement must never degrade into an ordinary dependency.
  const mayBeOutcome = /^\d+$/.test(id)
    || suffixes.some((suffix) => suffix.length === 0 || TASK_OUTCOMES.some((outcome) => suffix.toLowerCase().includes(outcome)))
    || (suffixes.length === 1 && /^[A-Za-z][A-Za-z0-9_-]*$/.test(suffixes[0]!));
  return !mayBeOutcome;
}

// Keep formatting local to parsed Markdown. A symbol cannot collide with an
// id or become a dependency in the public JSON projection.
const originalSpelling = Symbol("legacy dependency spelling");
type OutcomeMap = Readonly<Record<string, TaskOutcome>> & {
  [originalSpelling]?: Map<string, { token: string; outcome: TaskOutcome }>;
};

// Closed cards may predate outcome syntax. Count only plain ids and valid
// annotations, so a legacy note such as "0001:maybe" cannot hide a separate
// valid edge. Decide before consuming the first token to preserve both orders.
function repeatedTerminalIds(tokens: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const token of tokens) {
    if (isLegacyDependencyText(token, "terminal")) continue;
    const id = token.split(":", 1)[0]!.trim();
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  return repeated;
}

/**
 * Parse existing dependency-edge tokens. Legacy `id` tokens keep done-only
 * semantics; `id:qualified|rejected|inconclusive` adds an explicit outcome
 * requirement. New and active cards reject duplicate annotations.
 * Closed cards retain the original tokens for the ambiguous id only.
 */
export function parseDependencySpecs(
  tokens: readonly string[],
  options: ParseDependencySpecOptions = {},
): ParsedDependencySpecs {
  const dependsOn: string[] = [];
  const repeated = options.legacyText === "terminal" && tokens.length > 1 && tokens.some(token => token.includes(":"))
    ? repeatedTerminalIds(tokens) : undefined;
  const issues: string[] = [];
  const annotated = new Map<string, TaskOutcome>();
  let ambiguous = false;
  const spellings = repeated?.size ? new Map<string, { token: string; outcome: TaskOutcome }>() : undefined;
  for (const token of tokens) {
    if (!token) continue;
    if (options.legacyText && isLegacyDependencyText(token, options.legacyText)) {
      dependsOn.push(token);
      continue;
    }
    const parts = token.split(":");
    if (parts.length > 2) {
      issues.push(`Dependency edge ${JSON.stringify(token)} is malformed; use <task-id> or <task-id>:<qualified|rejected|inconclusive>.`);
      continue;
    }
    const id = parts[0]!.trim();
    if (id.length === 0 || /\s/.test(id)) {
      issues.push(`Dependency edge ${JSON.stringify(token)} must name a non-empty task id without whitespace.`);
      continue;
    }
    if (repeated?.has(id)) {
      if (parts.length === 2) ambiguous = true;
      dependsOn.push(token);
      continue;
    }
    if (parts.length === 1) {
      if (annotated.has(id)) {
        issues.push(`Dependency ${id} is repeated with an incompatible outcome requirement; keep one edge per task.`);
        continue;
      }
      dependsOn.push(id);
      continue;
    }
    const rawOutcome = parts[1]!.trim();
    if (!isOutcome(rawOutcome)) {
      issues.push(`Dependency ${id} has unknown outcome requirement ${JSON.stringify(rawOutcome)}; choose ${TASK_OUTCOMES.join(", ")}.`);
      continue;
    }
    if (annotated.has(id) || dependsOn.includes(id)) {
      issues.push(`Dependency ${id} has a duplicate or incompatible outcome requirement; keep one edge per task.`);
      continue;
    }
    if (spellings && token !== `${id}:${rawOutcome}`) spellings.set(id, { token, outcome: rawOutcome });
    annotated.set(id, rawOutcome);
    dependsOn.push(id);
  }
  if (!annotated.size) return { dependsOn, issues };
  const dependencyOutcomes: OutcomeMap = Object.fromEntries(annotated);
  // Only newly readable lists need legacy spelling. Keep the canonical
  // rendering and contract hashes of already readable v0.6.13 cards.
  if (ambiguous && spellings?.size) Object.defineProperty(dependencyOutcomes, originalSpelling, { value: spellings });
  return { dependsOn, dependencyOutcomes, issues };
}

export function renderDependencySpecs(
  dependsOn: readonly string[],
  dependencyOutcomes?: OutcomeMap,
): string[] {
  return dependsOn.map((id) => {
    const outcome = dependencyOutcomeRequirement({ dependsOn, dependencyOutcomes }, id);
    const original = dependencyOutcomes?.[originalSpelling]?.get(id);
    if (original && original.outcome === outcome) return original.token;
    return outcome ? `${id}:${outcome}` : id;
  });
}

export function dependencyOutcomeRequirement(
  task: { dependsOn: readonly string[]; dependencyOutcomes?: Readonly<Record<string, TaskOutcome>> },
  dependencyId: string,
): TaskOutcome | undefined {
  const requirements = task.dependencyOutcomes;
  return requirements && Object.hasOwn(requirements, dependencyId) ? requirements[dependencyId] : undefined;
}
