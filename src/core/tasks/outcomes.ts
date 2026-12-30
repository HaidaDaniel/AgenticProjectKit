export const TASK_OUTCOMES = ["qualified", "rejected", "inconclusive"] as const;
export type TaskOutcome = (typeof TASK_OUTCOMES)[number];

export function parseTaskOutcome(value: string): TaskOutcome {
  if ((TASK_OUTCOMES as readonly string[]).includes(value)) return value as TaskOutcome;
  throw new Error(`Outcome must be one of: ${TASK_OUTCOMES.join(", ")}.`);
}
