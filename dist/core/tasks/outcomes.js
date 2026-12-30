export const TASK_OUTCOMES = ["qualified", "rejected", "inconclusive"];
export function parseTaskOutcome(value) {
    if (TASK_OUTCOMES.includes(value))
        return value;
    throw new Error(`Outcome must be one of: ${TASK_OUTCOMES.join(", ")}.`);
}
