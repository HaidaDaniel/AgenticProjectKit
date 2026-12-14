import type { TaskDiagnosticSnapshot } from "../tasks/diagnostics.js";
import { lstat, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import { resolveContainedAgenticPath } from "../config/paths.js";
import { observedExecFile } from "../perf/index.js";
import { assertLifecycleSourceInventory, listLifecycleSources, readLifecycleDirectoryFiles, readLifecycleTextFiles, type LifecycleSourceDiscovery } from "../repository/lifecycle-sources.js";
import { withLifecycleAdmission, withLifecyclePublication } from "../repository/lifecycle-publication.js";
import type { TaskState } from "../tasks/index.js";

export const AGENTS_PATH = ".agentic/agents.jsonl";
export const RUNS_PATH = ".agentic/runs.jsonl";
export const AGENTS_DIRECTORY = ".agentic/agents";
export const RUNS_DIRECTORY = ".agentic/runs";

export const RUN_EVENTS = [
  "register",
  "claim",
  "release",
  "block",
  "review",
  "done",
  "cancel",
  "verify",
  "work",
] as const;
export type RunEventType = (typeof RUN_EVENTS)[number];

export interface RegisteredAgent {
  id: string;
  developer: string;
  platform: string;
  model: string;
  label: string;
  created: string;
}

export interface RegisterAgentInput {
  id: string;
  developer?: string;
  platform: string;
  model: string;
  label?: string;
  created?: string;
}

export interface RunLogEvent {
  time: string;
  event: RunEventType;
  task?: string;
  runId?: string;
  agent: string;
  developer: string;
  platform: string;
  model: string;
  state?: TaskState;
  durationSec?: number;
  outcome: "ok" | "error";
  reason?: string;
}

export interface MigrateLogsResult {
  agentsWritten: string[];
  agentsSkipped: string[];
  runEventsWritten: number;
  runEventsSkipped: number;
  removedLegacy: boolean;
}

const COMPACT_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

function isMissingFileError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

async function readJsonlFile<T>(path: string): Promise<T[]> {
  try {
    const text = await readFile(path, "utf8");
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as T);
  } catch (error: unknown) {
    if (isMissingFileError(error)) {
      return [];
    }

    throw error;
  }
}

async function readDirectoryFiles(directory: string, suffix: string): Promise<string[]> {
  try {
    return (await readdir(directory))
      .filter((entry) => entry.endsWith(suffix))
      .sort();
  } catch (error: unknown) {
    if (isMissingFileError(error)) {
      return [];
    }

    throw error;
  }
}

function validateCompactValue(label: string, value: string): void {
  if (!COMPACT_ID_PATTERN.test(value)) {
    throw new Error(`${label} must be a compact id using lowercase letters, numbers, and dashes.`);
  }
}

export function normalizeDeveloperId(value: string | undefined): string {
  const normalized = (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return normalized.length > 0 ? normalized : "unknown";
}

async function readGitConfig(rootDirectory: string, key: string): Promise<string | undefined> {
  try {
    const result = await observedExecFile("git", ["config", "--get", key], {
      cwd: rootDirectory,
    });
    const value = result.stdout.trim();
    return value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

async function detectDeveloperId(rootDirectory: string, override: string | undefined): Promise<string> {
  if (override !== undefined) {
    const developer = normalizeDeveloperId(override);
    validateCompactValue("Developer", developer);
    return developer;
  }

  const gitEmail = await readGitConfig(rootDirectory, "user.email");
  const gitName = gitEmail ? undefined : await readGitConfig(rootDirectory, "user.name");
  const developer = normalizeDeveloperId(gitEmail ?? gitName);

  validateCompactValue("Developer", developer);
  return developer;
}

/**
 * Authoritative lifecycle reason storage is bounded but must stay actionable.
 * Presentation summaries are deliberately smaller than storage so a compact
 * view never becomes the reason the full blocker text was lost.
 */
export const REASON_STORAGE_LIMIT = 2048;
export const REASON_DISPLAY_LIMIT = 160;

function truncateCodeUnitsSafely(value: string, maxLength: number): string {
  if (maxLength <= 0) {
    return "";
  }
  if (value.length <= maxLength) {
    return value;
  }
  let end = maxLength;
  const last = value.charCodeAt(end - 1);
  // Never split a surrogate pair; a lone surrogate serializes to a broken character.
  if (last >= 0xd800 && last <= 0xdbff) {
    end -= 1;
  }
  return value.slice(0, end);
}

export function normalizeReasonText(value: string, maxLength = REASON_STORAGE_LIMIT): string {
  return truncateCodeUnitsSafely(value.replace(/\s+/g, " ").trim(), maxLength);
}

export function summarizeReasonText(value: string, maxLength = REASON_DISPLAY_LIMIT): string {
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  return `${truncateCodeUnitsSafely(collapsed, maxLength - 1)}…`;
}

function storeReason(reason: string | undefined): string | undefined {
  if (!reason) {
    return undefined;
  }

  return normalizeReasonText(reason, REASON_STORAGE_LIMIT);
}

function canonicalAgent(raw: Partial<RegisteredAgent>): RegisteredAgent {
  return {
    id: raw.id ?? "",
    developer: raw.developer ?? "unknown",
    platform: raw.platform ?? "",
    model: raw.model ?? "",
    label: raw.label ?? raw.id ?? "",
    created: raw.created ?? "",
  };
}

function canonicalRunEvent(
  raw: Partial<RunLogEvent>,
  agentsById: ReadonlyMap<string, RegisteredAgent>,
): RunLogEvent {
  const agent = raw.agent ? agentsById.get(raw.agent) : undefined;

  return {
    time: raw.time ?? new Date(0).toISOString(),
    event: raw.event ?? "register",
    task: raw.task,
    runId: raw.runId,
    agent: raw.agent ?? "",
    developer: raw.developer ?? agent?.developer ?? "unknown",
    platform: raw.platform ?? agent?.platform ?? "",
    model: raw.model ?? agent?.model ?? "",
    state: raw.state,
    durationSec: raw.durationSec,
    outcome: raw.outcome ?? "ok",
    reason: raw.reason,
  };
}

function agentPath(rootDirectory: string, id: string): string {
  return join(rootDirectory, AGENTS_DIRECTORY, `${id}.json`);
}

function runShardPath(rootDirectory: string, event: RunLogEvent): string {
  const date = event.time.slice(0, 10);
  return join(rootDirectory, RUNS_DIRECTORY, `${date}_${event.developer}_${event.agent}.jsonl`);
}

function stableAgentJson(agent: RegisteredAgent): string {
  return `${JSON.stringify(agent, null, 2)}\n`;
}

function stableEventJson(event: RunLogEvent): string {
  return JSON.stringify(event);
}

async function readShardedAgents(rootDirectory: string): Promise<RegisteredAgent[]> {
  const directory = join(rootDirectory, AGENTS_DIRECTORY);
  const files = await readDirectoryFiles(directory, ".json");
  const agents: RegisteredAgent[] = [];

  for (const file of files) {
    agents.push(canonicalAgent(JSON.parse(await readFile(join(directory, file), "utf8")) as Partial<RegisteredAgent>));
  }

  return agents;
}

async function readLegacyAgents(rootDirectory: string): Promise<RegisteredAgent[]> {
  return (await readJsonlFile<Partial<RegisteredAgent>>(join(rootDirectory, AGENTS_PATH)))
    .map((agent) => canonicalAgent(agent));
}

async function writeAgentShard(rootDirectory: string, id: string, content: string): Promise<void> {
  const path = agentPath(rootDirectory, id);
  await resolveContainedAgenticPath(rootDirectory, relative(rootDirectory, path).replace(/\\/g, "/"), "file");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, { encoding: "utf8", flag: "wx" });
}

export async function listAgents(rootDirectory: string, diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<RegisteredAgent[]> {
  const load = async (): Promise<RegisteredAgent[]> => {
    const discovery = await (diagnosticSnapshot?.lifecycleSources(rootDirectory) ?? listLifecycleSources(rootDirectory));
    const byId = new Map<string, RegisteredAgent>();
    for (const source of discovery.sources) {
      const sharded = await readShardedAgents(source.root);
      const shardedIds = new Set(sharded.map((agent) => agent.id));
      const legacy = (await readLegacyAgents(source.root))
        .filter((agent) => !shardedIds.has(agent.id));
      for (const agent of [...sharded, ...legacy]) {
        if (source.current || !byId.has(agent.id)) byId.set(agent.id, agent);
      }
    }
    return [...byId.values()].sort((left, right) => left.id.localeCompare(right.id));
  };
  return diagnosticSnapshot ? diagnosticSnapshot.memo(rootDirectory, "agents", load) : load();
}

export async function findAgent(
  rootDirectory: string,
  id: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<RegisteredAgent | undefined> {
  return (await listAgents(rootDirectory, diagnosticSnapshot)).find((agent) => agent.id === id);
}

export async function requireAgent(
  rootDirectory: string,
  id: string,
  diagnosticSnapshot?: TaskDiagnosticSnapshot,
): Promise<RegisteredAgent> {
  const agent = await findAgent(rootDirectory, id, diagnosticSnapshot);

  if (!agent) {
    throw new Error(`Agent is not registered: ${id}. Run pnpm exec apk agent register --id ${id} --platform <platform> --model <model>.`);
  }

  return agent;
}

export async function registerAgent(
  rootDirectory: string,
  input: RegisterAgentInput,
): Promise<RegisteredAgent> {
  validateCompactValue("Agent id", input.id);
  validateCompactValue("Platform", input.platform);

  if (input.model.trim().length === 0) {
    throw new Error("Model must not be empty.");
  }

  return withLifecycleAdmission(rootDirectory, async () => {
    const agent: RegisteredAgent = {
      id: input.id,
      developer: await detectDeveloperId(rootDirectory, input.developer),
      platform: input.platform,
      model: input.model.trim(),
      label: input.label?.trim() || input.id,
      created: input.created ?? new Date().toISOString(),
    };
    const content = stableAgentJson(agent);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const legacy = await logFileWitness(rootDirectory, AGENTS_PATH);
      const directory = await agentShardDirectoryVersion(rootDirectory);
      const [sharded, records] = await Promise.all([readShardedAgents(rootDirectory), readLegacyAgents(rootDirectory)]);
      if ([...sharded, ...records].some((record) => record.id === input.id)) {
        throw new Error(`Agent already registered: ${input.id}`);
      }
      const published = await withLifecyclePublication(rootDirectory, "agent register", async () => {
        if (await logFileWitness(rootDirectory, AGENTS_PATH) !== legacy
          || await agentShardDirectoryVersion(rootDirectory) !== directory) return false;
        await writeAgentShard(rootDirectory, agent.id, content);
        await appendRunLog(rootDirectory, { event: "register", agent, outcome: "ok" });
        return true;
      });
      if (published) return agent;
    }
    throw new Error("Agent registration inventory kept changing before publication. Retry registration.");
  });
}

async function agentShardDirectoryVersion(rootDirectory: string): Promise<string | undefined> {
  const path = await resolveContainedAgenticPath(rootDirectory, AGENTS_DIRECTORY, "directory");
  const info = await lstat(path, { bigint: true }).catch((error: unknown) => {
    if (isMissingFileError(error)) return undefined;
    throw error;
  });
  return info && `${info.dev}:${info.ino}:${info.mtimeNs}:${info.ctimeNs}`;
}

async function readShardedRunLog(
  rootDirectory: string,
  agentsById: ReadonlyMap<string, RegisteredAgent>,
): Promise<RunLogEvent[]> {
  const directory = join(rootDirectory, RUNS_DIRECTORY);
  const files = await readDirectoryFiles(directory, ".jsonl");
  const events: RunLogEvent[] = [];

  for (const file of files) {
    events.push(
      ...(await readJsonlFile<Partial<RunLogEvent>>(join(directory, file)))
        .map((event) => canonicalRunEvent(event, agentsById)),
    );
  }

  return events;
}

async function readLegacyRunLog(
  rootDirectory: string,
  agentsById: ReadonlyMap<string, RegisteredAgent>,
): Promise<RunLogEvent[]> {
  return (await readJsonlFile<Partial<RunLogEvent>>(join(rootDirectory, RUNS_PATH)))
    .map((event) => canonicalRunEvent(event, agentsById));
}

export async function readRunLog(rootDirectory: string, diagnosticSnapshot?: TaskDiagnosticSnapshot): Promise<RunLogEvent[]> {
  const load = async () => {
    const discovery = await (diagnosticSnapshot?.lifecycleSources(rootDirectory) ?? listLifecycleSources(rootDirectory));
    const agents = await listAgents(rootDirectory, diagnosticSnapshot);
    const agentsById = new Map(agents.map((agent) => [agent.id, agent]));
    const events: RunLogEvent[] = [];
    const seen = new Set<string>();
    for (const source of discovery.sources) {
      const sourceEvents = [
        ...(await readShardedRunLog(source.root, agentsById)),
        ...(await readLegacyRunLog(source.root, agentsById)),
      ];
      for (const event of sourceEvents) {
        const identity = JSON.stringify(event);
        if (seen.has(identity)) continue;
        seen.add(identity);
        events.push(event);
      }
    }

    return events.sort((left, right) => (
      left.time.localeCompare(right.time) || JSON.stringify(left).localeCompare(JSON.stringify(right))
    ));
  };
  return diagnosticSnapshot ? diagnosticSnapshot.memo(rootDirectory, "run-log", load) : load();
}

/** Complete, bounded read for ownership proofs. Display readers may return a partial inventory. */
export async function readAuthoritativeRunLog(rootDirectory: string, knownSources?: LifecycleSourceDiscovery): Promise<RunLogEvent[]> {
  const discovery = knownSources ?? await listLifecycleSources(rootDirectory, true);
  const [runShards, legacyRuns, agentShards, legacyAgents] = await Promise.all([
    readLifecycleDirectoryFiles(rootDirectory, RUNS_DIRECTORY, ".jsonl", discovery),
    readLifecycleTextFiles(rootDirectory, RUNS_PATH, undefined, discovery),
    readLifecycleDirectoryFiles(rootDirectory, AGENTS_DIRECTORY, ".json", discovery),
    readLifecycleTextFiles(rootDirectory, AGENTS_PATH, undefined, discovery),
  ]);
  for (const result of [runShards, legacyRuns, agentShards, legacyAgents]) {
    if (!result.complete) throw new Error(`Incomplete lifecycle journal discovery: ${result.diagnostics.join(" ")}`);
  }
  if (!knownSources) await assertLifecycleSourceInventory(rootDirectory, discovery);
  const lines = (content: string): string[] => content.split("\n").filter((line) => line.trim() !== "");
  const agentsById = new Map<string, RegisteredAgent>();
  const ambiguousAgents = new Set<string>();
  for (const raw of [...agentShards.files.map(({ content }) => content), ...legacyAgents.files.flatMap(({ content }) => lines(content))]) {
    const agent = canonicalAgent(JSON.parse(raw) as Partial<RegisteredAgent>);
    const existing = agentsById.get(agent.id);
    if (!agent.id) throw new Error("An invalid agent record cannot establish ownership.");
    if (existing && (
      existing.developer !== agent.developer || existing.platform !== agent.platform || existing.model !== agent.model
    )) ambiguousAgents.add(agent.id);
    if (!existing) agentsById.set(agent.id, agent);
  }
  const events = new Map<string, RunLogEvent>();
  const doneByRunId = new Map<string, string>();
  for (const file of [...runShards.files, ...legacyRuns.files]) {
    for (const line of lines(file.content)) {
      const raw = JSON.parse(line) as Partial<RunLogEvent>;
      const event = canonicalRunEvent(raw, agentsById);
      const identity = stableEventJson(event);
      if (event.event === "done") {
        if (!event.runId) continue; // An older unbound event cannot prove ownership.
        if (!raw.task || !raw.agent || !raw.time || !raw.outcome || !agentsById.has(raw.agent)) {
          throw new Error("Incomplete or unregistered done event cannot establish ownership.");
        }
        if (ambiguousAgents.has(raw.agent)) throw new Error(`Conflicting agent records for completed task owner ${raw.agent}.`);
        const prior = doneByRunId.get(event.runId);
        if (prior !== undefined && prior !== identity) throw new Error(`Conflicting done events for ${event.runId}.`);
        doneByRunId.set(event.runId, identity);
      }
      events.set(identity, event);
    }
  }
  return [...events.values()].sort((left, right) => left.time.localeCompare(right.time) || stableEventJson(left).localeCompare(stableEventJson(right)));
}

async function writeRunEvent(
  rootDirectory: string,
  event: RunLogEvent,
  dedupe: boolean,
): Promise<"written" | "skipped"> {
  const path = runShardPath(rootDirectory, event);
  const relativePath = relative(rootDirectory, path).replace(/\\/g, "/");
  const line = stableEventJson(event);
  const witness = dedupe ? await logFileWitness(rootDirectory, relativePath) : undefined;
  const alreadyCopied = dedupe && (await readJsonlFile<RunLogEvent>(path))
    .some((entry) => stableEventJson(entry) === line);
  return withLifecyclePublication(rootDirectory, "run log append", async () => {
    await resolveContainedAgenticPath(rootDirectory, relativePath, "file");
    if (dedupe && await logFileWitness(rootDirectory, relativePath) !== witness) {
      throw new Error("Run shard changed during migration; legacy journals are retained. Retry migration.");
    }
    if (alreadyCopied) return "skipped";
    await mkdir(dirname(path), { recursive: true });

    await writeFile(path, `${line}\n`, {
      encoding: "utf8",
      flag: "a",
    });
    return "written";
  });
}

export async function appendRunLog(
  rootDirectory: string,
  input: {
    event: RunEventType;
    agent: RegisteredAgent;
    task?: string;
    runId?: string;
    state?: TaskState;
    outcome: "ok" | "error";
    reason?: string;
    time?: string;
    durationSec?: number;
  },
): Promise<RunLogEvent> {
  const event: RunLogEvent = {
    time: input.time ?? new Date().toISOString(),
    event: input.event,
    task: input.task,
    runId: input.runId,
    agent: input.agent.id,
    developer: input.agent.developer,
    platform: input.agent.platform,
    model: input.agent.model,
    state: input.state,
    durationSec: input.durationSec,
    outcome: input.outcome,
    reason: storeReason(input.reason),
  };

  await writeRunEvent(rootDirectory, event, false);
  return event;
}

export async function durationSinceLastClaim(
  rootDirectory: string,
  taskId: string,
  agentId: string,
  now = new Date(),
): Promise<number | undefined> {
  const events = await readRunLog(rootDirectory);
  const claim = [...events]
    .reverse()
    .find((event) => (
      event.event === "claim" &&
      event.task === taskId &&
      event.agent === agentId &&
      event.outcome === "ok"
    ));

  if (!claim) {
    return undefined;
  }

  const claimTime = Date.parse(claim.time);
  if (Number.isNaN(claimTime)) {
    return undefined;
  }

  return Math.max(0, Math.round((now.getTime() - claimTime) / 1000));
}

export async function migrateAgentLogs(
  rootDirectory: string,
  options: { removeLegacy?: boolean } = {},
): Promise<MigrateLogsResult> {
  return withLifecycleAdmission(rootDirectory, () => migrateAdmittedAgentLogs(rootDirectory, options.removeLegacy ?? false));
}

async function logFileWitness(rootDirectory: string, relativePath: string): Promise<string | undefined> {
  const path = await resolveContainedAgenticPath(rootDirectory, relativePath, "file");
  const info = await lstat(path, { bigint: true }).catch((error: unknown) => {
    if (isMissingFileError(error)) return undefined;
    throw error;
  });
  if (!info) return undefined;
  if (!info.isFile() || info.nlink !== 1n) throw new Error(`Unsafe log file: ${relativePath}`);
  return `${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`;
}

async function migrateAdmittedAgentLogs(rootDirectory: string, removeLegacy: boolean): Promise<MigrateLogsResult> {
  const inputPaths = [RUNS_PATH, AGENTS_PATH];
  const witnesses = await withLifecyclePublication(rootDirectory, "agent migrate-logs admission", () =>
    Promise.all(inputPaths.map((path) => logFileWitness(rootDirectory, path))));
  const legacyAgents = await readLegacyAgents(rootDirectory);
  const agentsById = new Map(legacyAgents.map((agent) => [agent.id, agent]));
  const legacyEvents = await readLegacyRunLog(rootDirectory, agentsById);
  const agentsWritten: string[] = [];
  const agentsSkipped: string[] = [];
  let runEventsWritten = 0;
  let runEventsSkipped = 0;

  for (const agent of legacyAgents) {
    const path = agentPath(rootDirectory, agent.id);
    const relativePath = relative(rootDirectory, path).replace(/\\/g, "/");
    const content = stableAgentJson(agent);
    const witness = await logFileWitness(rootDirectory, relativePath);
    if (witness) {
      const existing = canonicalAgent(JSON.parse(await readFile(path, "utf8")) as Partial<RegisteredAgent>);
      if (stableAgentJson(existing) !== content) throw new Error(`Agent shard conflict: ${agent.id}`);
    }
    await withLifecyclePublication(rootDirectory, "agent migrate-logs registration", async () => {
      if (await logFileWitness(rootDirectory, relativePath) !== witness) {
        throw new Error("Agent shard changed during migration; legacy journals are retained. Retry migration.");
      }
      if (!witness) await writeAgentShard(rootDirectory, agent.id, content);
    });
    (witness ? agentsSkipped : agentsWritten).push(agent.id);
  }

  for (const event of legacyEvents) {
    const result = await writeRunEvent(rootDirectory, event, true);
    if (result === "written") {
      runEventsWritten += 1;
    } else {
      runEventsSkipped += 1;
    }
  }

  if (removeLegacy) {
    await withLifecyclePublication(rootDirectory, "agent migrate-logs retirement", async () => {
      const current = await Promise.all(inputPaths.map((path) => logFileWitness(rootDirectory, path)));
      if (current.some((witness, index) => witness !== witnesses[index])) {
        throw new Error("Legacy logs changed during migration; copied shards are retained. Retry migration.");
      }
      // Remove the run journal first. It can still need the legacy agent
      // metadata for canonicalization if migration stops between deletions.
      for (const path of inputPaths) await rm(join(rootDirectory, path), { force: true });
    });
  }

  return {
    agentsWritten,
    agentsSkipped,
    runEventsWritten,
    runEventsSkipped,
    removedLegacy: removeLegacy,
  };
}

export function renderAgentsTable(agents: readonly RegisteredAgent[]): string {
  const rows = [
    "id        developer       platform   model       label",
    ...agents.map((agent) => [
      agent.id.padEnd(9),
      agent.developer.padEnd(15),
      agent.platform.padEnd(10),
      agent.model.padEnd(11),
      agent.label,
    ].join(" ")),
  ];

  return `${rows.join("\n")}\n`;
}

export function renderMigrationSummary(result: MigrateLogsResult): string {
  return [
    `Agents written: ${result.agentsWritten.length}`,
    `Agents skipped: ${result.agentsSkipped.length}`,
    `Run events written: ${result.runEventsWritten}`,
    `Run events skipped: ${result.runEventsSkipped}`,
    `Removed legacy: ${result.removedLegacy ? "yes" : "no"}`,
    "",
  ].join("\n");
}

export const VALID_PROMPT_AGENTS = [
  "agents",
  "claude",
  "codex",
  "gemini",
  "opencode",
  "cursor",
] as const;

export type ValidPromptAgent = (typeof VALID_PROMPT_AGENTS)[number];

export function renderAgentSetupPrompt(platform: string): string {
  validateCompactValue("Platform", platform);

  if (!(VALID_PROMPT_AGENTS as readonly string[]).includes(platform)) {
    throw new Error(`Unsupported platform: ${platform}. Supported platforms: ${VALID_PROMPT_AGENTS.join(", ")}.`);
  }

  return [
    "Register before task work:",
    `pnpm exec apk agent register --id ${platform}-a --platform ${platform} --model <model>`,
    "",
    "Then:",
    "pnpm exec apk claim <task-id> --owner <agent-id>",
    "pnpm exec apk context <task-id> --level 2",
    `pnpm exec apk prompt ${platform} --task <task-id> --level 2`,
    "run verification",
    "pnpm exec apk review <task-id> --owner <agent-id>",
    "pnpm exec apk done <task-id> --owner <agent-id>",
    "",
  ].join("\n");
}
