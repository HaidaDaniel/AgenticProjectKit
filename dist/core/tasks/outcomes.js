export const TASK_OUTCOMES = ["qualified", "rejected", "inconclusive"];
export function parseTaskOutcome(value) {
    if (TASK_OUTCOMES.includes(value))
        return value;
    throw new Error(`Outcome must be one of: ${TASK_OUTCOMES.join(", ")}.`);
}
/**
 * Parse existing dependency-edge tokens. Legacy `id` tokens keep done-only
 * semantics; `id:qualified|rejected|inconclusive` adds an explicit outcome
 * requirement. Annotated duplicate edges are rejected rather than silently
 * overwritten or treated as two different requirements.
 */
export function parseDependencySpecs(tokens) {
    const dependsOn = [];
    const requirements = {};
    const issues = [];
    const annotated = new Map();
    for (const token of tokens) {
        if (!token)
            continue;
        const parts = token.split(":");
        if (parts.length > 2) {
            issues.push(`Dependency edge ${JSON.stringify(token)} is malformed; use <task-id> or <task-id>:<qualified|rejected|inconclusive>.`);
            continue;
        }
        const id = parts[0].trim();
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
        const rawOutcome = parts[1].trim();
        if (!TASK_OUTCOMES.includes(rawOutcome)) {
            issues.push(`Dependency ${id} has unknown outcome requirement ${JSON.stringify(rawOutcome)}; choose ${TASK_OUTCOMES.join(", ")}.`);
            continue;
        }
        if (annotated.has(id) || dependsOn.includes(id)) {
            issues.push(`Dependency ${id} has a duplicate or incompatible outcome requirement; keep one edge per task.`);
            continue;
        }
        const outcome = rawOutcome;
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
export function renderDependencySpecs(dependsOn, dependencyOutcomes) {
    return dependsOn.map((id) => {
        const outcome = dependencyOutcomes?.[id];
        return outcome ? `${id}:${outcome}` : id;
    });
}
export function dependencyOutcomeRequirement(task, dependencyId) {
    return task.dependencyOutcomes?.[dependencyId];
}
