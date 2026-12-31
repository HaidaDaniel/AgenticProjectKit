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
  /** Historical done/canceled cards may contain v0.6.12 free-form dependency text. */
  allowLegacyTerminal?: boolean;
}

function looksLikeOutcomeAnnotation(token: string): boolean {
  const parts = token.split(":");
  if (parts.length !== 2) return false;
  const [id, outcome] = parts;
  return Boolean(id && !/\s/.test(id) && /^[A-Za-z][A-Za-z0-9_-]*$/.test(outcome ?? ""));
}

/**
 * Parse existing dependency-edge tokens. Legacy `id` tokens keep done-only
 * semantics; `id:qualified|rejected|inconclusive` adds an explicit outcome
 * requirement. Annotated duplicate edges are rejected rather than silently
 * overwritten or treated as two different requirements.
 */
export function parseDependencySpecs(
  tokens: readonly string[],
  options: ParseDependencySpecOptions = {},
): ParsedDependencySpecs {
  const dependsOn: string[] = [];
  const requirements: Record<string, TaskOutcome> = {};
  const issues: string[] = [];
  const annotated = new Map<string, TaskOutcome>();
  for (const token of tokens) {
    if (!token) continue;
    if (options.allowLegacyTerminal && !looksLikeOutcomeAnnotation(token)) {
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
    if (parts.length === 1) {
      if (annotated.has(id)) {
        issues.push(`Dependency ${id} is repeated with an incompatible outcome requirement; keep one edge per task.`);
        continue;
      }
      dependsOn.push(id);
      continue;
    }
    const rawOutcome = parts[1]!.trim();
    if (!(TASK_OUTCOMES as readonly string[]).includes(rawOutcome)) {
      issues.push(`Dependency ${id} has unknown outcome requirement ${JSON.stringify(rawOutcome)}; choose ${TASK_OUTCOMES.join(", ")}.`);
      continue;
    }
    if (annotated.has(id) || dependsOn.includes(id)) {
      issues.push(`Dependency ${id} has a duplicate or incompatible outcome requirement; keep one edge per task.`);
      continue;
    }
    const outcome = rawOutcome as TaskOutcome;
    annotated.set(id, outcome);
    requirements[id] = outcome;
    dependsOn.push(id);
  }
  return {
    dependsOn,
    ...(Object.keys(requirements).length > 0 ? { dependencyOutcomes: requirements } : {}),
    issues,
  };
}

export function renderDependencySpecs(
  dependsOn: readonly string[],
  dependencyOutcomes?: Readonly<Record<string, TaskOutcome>>,
): string[] {
  return dependsOn.map((id) => {
    const outcome = dependencyOutcomes?.[id];
    return outcome ? `${id}:${outcome}` : id;
  });
}

export function dependencyOutcomeRequirement(
  task: { dependsOn: readonly string[]; dependencyOutcomes?: Readonly<Record<string, TaskOutcome>> },
  dependencyId: string,
): TaskOutcome | undefined {
  return task.dependencyOutcomes?.[dependencyId];
}
