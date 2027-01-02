import {
  AGENT_EXPORT_TARGETS,
  type AgentExportTarget,
} from "../exporters/index.js";
import type { ProjectTask } from "../tasks/index.js";
import { SELF_REPORT_LIMITS, SELF_REPORT_LISTS, SELF_REPORT_PROTOCOL } from "../work/contract.js";
import {
  buildTaskContextPack,
  selectTaskContext,
  type ContextLevel,
  type TaskContextOptions,
  type TaskContextSelection,
} from "./context.js";
import { getTaskVerification } from "../tasks/index.js";

export const PROMPT_AGENTS = AGENT_EXPORT_TARGETS;
export type PromptAgent = AgentExportTarget;

export interface TaskPromptInput {
  agent: PromptAgent;
  task: ProjectTask;
  context: TaskContextSelection;
  /**
   * Resolved developer-local human communication language. Absent preserves the
   * legacy prompt shape used by compatible callers and tests.
   */
  communicationLanguage?: string;
  /** Describe the optional author report. Set only for issued implement and fix runs. */
  selfReport?: boolean;
}

export class PromptAgentError extends Error {
  constructor(agent: string) {
    super(`Unsupported prompt agent: ${agent}. Expected one of: ${PROMPT_AGENTS.join(", ")}.`);
    this.name = "PromptAgentError";
  }
}

function renderList(items: readonly string[]): string[] {
  return items.map((item) => `- ${item}`);
}

function renderCorrectnessRequirements(task: ProjectTask): string[] {
  const groups: Array<[string, string[] | undefined]> = [
    ["Assumptions", task.correctnessAssumptions],
    ["Invariants", task.invariants],
    ["Required evidence", task.requiredEvidence],
    ["Review questions", task.reviewQuestions],
    ["Counterexample searches", task.counterexampleSearches],
  ];
  const populated = groups.filter(([, items]) => items && items.length > 0);
  if (populated.length === 0) {
    return [];
  }

  return [
    "Correctness requirements:",
    ...populated.flatMap(([label, items]) => [
      `${label}:`,
      ...renderList(items!),
    ]),
    "",
  ];
}

function renderVerificationRequirement(
  check: ReturnType<typeof getTaskVerification>[number],
): string {
  const requirement = check.required ? "required" : "optional";
  const subject = check.type === "automated"
    ? check.apkOperation
      ? `apkOperation=${check.apkOperation} (read-only, current APK process)`
      : `command=${check.command}`
    : `instruction=${check.instruction}`;
  const extras = [
    check.artifact ? `artifact=${check.artifact}` : undefined,
    check.evidenceRef
      ? `evidenceRef=${check.evidenceRef}`
      : check.evidence
        ? `evidence=${check.evidence}`
        : undefined,
    check.summary ? `summary=${check.summary}` : undefined,
  ].filter((value): value is string => value !== undefined);

  return `- ${check.id} [${requirement}] type=${check.type}; environment=${check.environment}; profile=${check.profile}; ${subject}${extras.length > 0 ? `; ${extras.join("; ")}` : ""}`;
}

export function parsePromptAgent(agent: string): PromptAgent {
  if ((PROMPT_AGENTS as readonly string[]).includes(agent)) {
    return agent as PromptAgent;
  }

  throw new PromptAgentError(agent);
}

export function buildTaskPromptInput(
  agent: string,
  task: ProjectTask,
  level: ContextLevel,
  options: TaskContextOptions = {},
): TaskPromptInput {
  return {
    agent: parsePromptAgent(agent),
    task,
    context: selectTaskContext(task, level, {
      ...options,
      includeModeGuidance: true,
    }),
  };
}

export async function buildTaskPromptInputFromRepository(
  rootDirectory: string,
  agent: string,
  task: ProjectTask,
  level: ContextLevel,
  options: TaskContextOptions = {},
): Promise<TaskPromptInput> {
  return {
    agent: parsePromptAgent(agent),
    task,
    context: await buildTaskContextPack(rootDirectory, task, level, {
      ...options,
      includeModeGuidance: true,
    }),
  };
}

export function renderTaskPrompt(input: TaskPromptInput): string {
  const { agent, task, context } = input;

  return [
    `Agent: ${agent}`,
    `Task: ${task.id} - ${task.title}`,
    `State: ${task.state}`,
    `Owner: ${task.owner}`,
    `Mode: ${task.mode}`,
    `Lane: ${task.lane}`,
    `Scope: ${task.scope.length > 0 ? task.scope.join(",") : "none"}`,
    `Risk: ${task.risk}`,
    `Parallel: ${task.parallel ? "true" : "false"}`,
    `Tags: ${task.tags.length > 0 ? task.tags.join(",") : "none"}`,
    "",
    "Goal:",
    task.goal,
    "",
    `Context level: ${context.level}`,
    ...(context.budget === undefined ? [] : [
      `Context budget: ${context.budget} units`,
      `Context estimated units: ${context.estimatedUnits ?? 0}`,
    ]),
    "Context files:",
    ...renderList(context.files),
    ...(context.diagnostics && context.diagnostics.length > 0
      ? [
        "",
        "Context diagnostics:",
        ...context.diagnostics.map((diagnostic) => `- ${diagnostic.message}`),
      ]
      : []),
    "",
    "Allowed files:",
    ...renderList(task.allowedFiles),
    "",
    "Forbidden files:",
    ...renderList(task.forbiddenFiles),
    "",
    "Acceptance criteria:",
    ...renderList(task.acceptanceCriteria),
    "",
    ...renderCorrectnessRequirements(task),
    ...(task.verification !== undefined ? [
      "Verification requirements:",
      ...getTaskVerification(task).map(renderVerificationRequirement),
      "",
    ] : []),
    "Verification commands:",
    ...renderList(task.verificationCommands),
    "",
    ...(input.communicationLanguage ? [
      "Human communication language:",
      `- Write human-facing prose (questions, clarifications, explanations, summaries) in "${input.communicationLanguage}".`,
      "- Keep code, identifiers, paths, commands, config keys, quoted repository facts, and machine-readable output exactly as written; never translate or localize them.",
      "- This is a developer-local preference carried by APK guidance; it does not change tracked repository artifacts.",
      "",
    ] : []),
    ...(input.selfReport ? [
      "Optional self-report:",
      `- You may add selfReport to --result-json with protocol "${SELF_REPORT_PROTOCOL}" and any of: ${SELF_REPORT_LISTS.join(", ")}.`,
      `- Each is a list of at most ${SELF_REPORT_LIMITS.items} single-line strings of at most ${SELF_REPORT_LIMITS.text} characters. State doubts and unchecked criteria plainly.`,
      "- It is informational. Omitting it changes nothing, and it replaces neither verification nor an independent review.",
      "",
    ] : []),
    "Rules:",
    ...(context.modeGuidance ? renderList(context.modeGuidance) : []),
    "- Read context files first.",
    "- Work only inside allowed files.",
    "- Do not touch forbidden files.",
    "- Run verification before done.",
    "- Use focused checks during edits, then canonical task verification once on the committed final candidate. Do not separately repeat its aggregate checks; changes, failures, or missing evidence require fresh verification.",
    "",
  ].join("\n");
}
