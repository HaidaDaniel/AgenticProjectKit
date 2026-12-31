export const TASK_OUTCOMES = ["qualified", "rejected", "inconclusive"];
export function parseTaskOutcome(value) {
    if (TASK_OUTCOMES.includes(value))
        return value;
    throw new Error(`Outcome must be one of: ${TASK_OUTCOMES.join(", ")}.`);
}
function isOutcome(value) {
    return TASK_OUTCOMES.includes(value);
}
function isLegacyDependencyText(token, mode) {
    const [id = "", ...suffixes] = token.split(":").map((part) => part.trim());
    const cleanId = id.length > 0 && !/\s/.test(id);
    // An ordinary id has one reading in every mode, including duplicate checks.
    if (suffixes.length === 0)
        return !cleanId;
    if (mode === "terminal")
        return !(cleanId && suffixes.length === 1 && isOutcome(suffixes[0]));
    // An active requirement must never degrade into an ordinary dependency.
    const mayBeOutcome = /^\d+$/.test(id)
        || suffixes.some((suffix) => suffix.length === 0 || TASK_OUTCOMES.some((outcome) => suffix.toLowerCase().includes(outcome)))
        || (suffixes.length === 1 && /^[A-Za-z][A-Za-z0-9_-]*$/.test(suffixes[0]));
    return !mayBeOutcome;
}
/**
 * Parse existing dependency-edge tokens. Legacy `id` tokens keep done-only
 * semantics; `id:qualified|rejected|inconclusive` adds an explicit outcome
 * requirement. Annotated duplicate edges are rejected rather than silently
 * overwritten or treated as two different requirements.
 */
export function parseDependencySpecs(tokens, options = {}) {
    const dependsOn = [];
    const requirements = {};
    const issues = [];
    const annotated = new Map();
    for (const token of tokens) {
        if (!token)
            continue;
        if (options.legacyText && isLegacyDependencyText(token, options.legacyText)) {
            dependsOn.push(token);
            continue;
        }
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
        if (!isOutcome(rawOutcome)) {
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
