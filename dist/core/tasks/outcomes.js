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
// Keep formatting local to parsed Markdown. A symbol cannot collide with an
// id or become a dependency in the public JSON projection.
const originalSpelling = Symbol("legacy dependency spelling");
// Closed cards may predate outcome syntax. Count only plain ids and valid
// annotations, so a legacy note such as "0001:maybe" cannot hide a separate
// valid edge. Decide before consuming the first token to preserve both orders.
function repeatedTerminalIds(tokens) {
    const seen = new Set();
    const repeated = new Set();
    for (const token of tokens) {
        if (isLegacyDependencyText(token, "terminal"))
            continue;
        const id = token.split(":", 1)[0].trim();
        if (seen.has(id))
            repeated.add(id);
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
export function parseDependencySpecs(tokens, options = {}) {
    const dependsOn = [];
    const repeated = options.legacyText === "terminal" && tokens.length > 1 && tokens.some(token => token.includes(":"))
        ? repeatedTerminalIds(tokens) : undefined;
    const issues = [];
    const annotated = new Map();
    let ambiguous = false;
    const spellings = repeated?.size ? new Map() : undefined;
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
        if (repeated?.has(id)) {
            if (parts.length === 2)
                ambiguous = true;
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
        const rawOutcome = parts[1].trim();
        if (!isOutcome(rawOutcome)) {
            issues.push(`Dependency ${id} has unknown outcome requirement ${JSON.stringify(rawOutcome)}; choose ${TASK_OUTCOMES.join(", ")}.`);
            continue;
        }
        if (annotated.has(id) || dependsOn.includes(id)) {
            issues.push(`Dependency ${id} has a duplicate or incompatible outcome requirement; keep one edge per task.`);
            continue;
        }
        if (spellings && token !== `${id}:${rawOutcome}`)
            spellings.set(id, { token, outcome: rawOutcome });
        annotated.set(id, rawOutcome);
        dependsOn.push(id);
    }
    if (!annotated.size)
        return { dependsOn, issues };
    const dependencyOutcomes = Object.fromEntries(annotated);
    // Only newly readable lists need legacy spelling. Keep the canonical
    // rendering and contract hashes of already readable v0.6.13 cards.
    if (ambiguous && spellings?.size)
        Object.defineProperty(dependencyOutcomes, originalSpelling, { value: spellings });
    return { dependsOn, dependencyOutcomes, issues };
}
export function renderDependencySpecs(dependsOn, dependencyOutcomes) {
    return dependsOn.map((id) => {
        const outcome = dependencyOutcomeRequirement({ dependsOn, dependencyOutcomes }, id);
        const original = dependencyOutcomes?.[originalSpelling]?.get(id);
        if (original && original.outcome === outcome)
            return original.token;
        return outcome ? `${id}:${outcome}` : id;
    });
}
export function dependencyOutcomeRequirement(task, dependencyId) {
    const requirements = task.dependencyOutcomes;
    return requirements && Object.hasOwn(requirements, dependencyId) ? requirements[dependencyId] : undefined;
}
