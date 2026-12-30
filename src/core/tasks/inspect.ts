import { constants } from "node:fs";
import { open, opendir, realpath } from "node:fs/promises";
import { join, relative } from "node:path";
import { TASK_INSPECTION_LIMITS } from "../config/compatibility.js";
import { CONFIG_PATH, readAgenticConfigFile } from "../config/file.js";
import { resolveContainedRepositoryPath } from "../config/paths.js";
import { selectTaskContext, type ContextLevel, type TaskContextSelection } from "../docs/context.js";
import { TaskInventoryWitness } from "./diagnostics.js";
import {
  ACTIVE_TASK_STATES, parseTaskMarkdown, taskSortValue, indexTaskCycles,
  type DepEdge, type ProjectTaskFile, type TaskDepsResult,
} from "./index.js";
import { resolveTaskPolicy, type EffectiveTaskPolicy } from "./policy.js";

export const TASK_INSPECT_PROTOCOL = "apk-tasks-inspect-v1";
const fields = ["deps", "policy", "context"] as const;
type Field = typeof fields[number];
const limits = TASK_INSPECTION_LIMITS;
const maxOutput = 8 * 1024 * 1024;
const maxInputs = 16 * 1024 * 1024;
const maxEdges = 16384;

export interface TaskInspectionOptions {
  all?: true;
  ids?: readonly string[];
  open?: boolean;
  include?: readonly Field[];
  level?: ContextLevel;
}

type Card = ProjectTaskFile & { archived: boolean };
export interface TaskInspectionRow extends DepEdge {
  path: string;
  owner: string;
  lane: string;
  risk: Card["task"]["risk"];
  parallel: boolean;
  deps?: TaskDepsResult;
  policy?: EffectiveTaskPolicy;
  context?: TaskContextSelection;
}

type Issue = "invalid-options" | "config" | "inventory" | "invalid-card" | "duplicate-id"
  | "ambiguous-id" | "missing-id" | "changed" | "input-limit" | "output-limit";
export interface TaskInspection {
  protocol: typeof TASK_INSPECT_PROTOCOL;
  complete: boolean;
  inventory: { active: number; archived: number } | null;
  tasks: TaskInspectionRow[];
  diagnostics: Array<{ code: Issue; id?: string; path?: string }>;
}

class Refusal {
  constructor(readonly code: Issue, readonly detail: { path?: string; id?: string } = {}) {}
}

const validId = (id: unknown): id is string => typeof id === "string" && /^[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,127}$/u.test(id);

function selection(options: TaskInspectionOptions) {
  const fail = (): never => { throw new Refusal("invalid-options"); };
  if (!options || typeof options !== "object" || Array.isArray(options)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(options))
    || Object.keys(options).some(key => !["all", "ids", "include", "level", "open"].includes(key))) return fail();
  const { all, ids, include = fields, level = 3, open = false } = options;
  if ((all !== undefined && all !== true) || (all === true) === (ids !== undefined)
    || typeof open !== "boolean" || ![1, 2, 3].includes(level)
    || !Array.isArray(include) || !include.length || include.length > fields.length
    || new Set(include).size !== include.length || !Array.from(include).every(item => fields.includes(item))
    || (ids !== undefined && (!Array.isArray(ids) || !ids.length || ids.length > limits.files
      || new Set(ids).size !== ids.length || !Array.from(ids).every(validId)))) return fail();
  return { ids: ids && new Set(ids), include: new Set<Field>(include), level, open };
}

// A directory opened through a temporarily replaced ancestor can list
// different entries while leaving the original root and cards untouched.
async function* directoryEntries(path: string, witness: TaskInventoryWitness) {
  if (process.platform === "linux" || process.platform === "android") {
    const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      if (!witness.matches(path, await handle.stat({ bigint: true }))) throw new Refusal("changed");
      yield* await opendir(`/proc/self/fd/${handle.fd}`);
    } finally {
      await handle.close();
    }
  } else {
    const before = await witness.ancestors();
    yield* await opendir(path);
    if (await witness.ancestors() !== before) throw new Refusal("changed");
  }
}

async function inventory(root: string, witness: TaskInventoryWitness) {
  let bytes = 0;
  let edges = 0;
  const read = async (path: string) => {
    if (!await witness.observe(path)) throw new Refusal("changed");
    const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    try {
      const info = await handle.stat({ bigint: true });
      if (!witness.matches(path, info)) throw new Refusal("changed");
      if (!info.isFile()) throw new Refusal("inventory");
      const size = Number(info.size);
      if (size > limits.bytesPerFile || (bytes += size) > maxInputs) throw new Refusal("input-limit");
      const data = Buffer.alloc(size + 1);
      let offset = 0;
      while (offset < data.length) {
        const { bytesRead } = await handle.read(data, offset, data.length - offset, null);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset !== size || !witness.matches(path, await handle.stat({ bigint: true }))) throw new Refusal("changed");
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data.subarray(0, offset));
    } finally {
      await handle.close();
    }
  };
  let config: Awaited<ReturnType<typeof readAgenticConfigFile>>;
  try {
    const path = await resolveContainedRepositoryPath(root, CONFIG_PATH, "file");
    const present = await witness.observe(path);
    config = await readAgenticConfigFile(root, async file => {
      // The config reader treats ENOENT as an unconfigured project. Only
      // witnessed absence can select that fallback for this snapshot.
      if (!present) return "{}";
      try { return await read(file); }
      catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === "ENOENT") throw new Refusal("changed");
        throw error;
      }
    });
  } catch (error) {
    throw error instanceof Refusal ? error : new Refusal("config");
  }
  const seen = new Set<string>();
  const load = async (archived: boolean) => {
    const name = config.taskDirectory.replace(/\/$/, "") + (archived ? "/archive" : "");
    const directory = await resolveContainedRepositoryPath(root, name);
    if (!await witness.observe(directory)) return [];
    const cards: Card[] = [];
    const names: string[] = [];
    let count = 0;
    for await (const entry of directoryEntries(directory, witness)) {
      if (++count > limits.directoryEntries) throw new Refusal("input-limit");
      if (!entry.name.endsWith(".md")) continue;
      if (seen.size + names.length >= limits.files) throw new Refusal("input-limit");
      if (!entry.isFile() || /[\\\ufffd]/.test(entry.name)) throw new Refusal("inventory");
      names.push(entry.name);
    }
    for (const filename of names.sort()) {
      const absolute = join(directory, filename);
      const path = relative(root, absolute).replace(/\\/g, "/");
      try {
        const task = parseTaskMarkdown(await read(absolute));
        if (!validId(task.id) || !filename.startsWith(task.id + "-")) throw new Refusal("invalid-card", { path });
        if (seen.has(task.id)) throw new Refusal("duplicate-id", { id: task.id });
        if ((edges += task.dependsOn.length) > maxEdges) throw new Refusal("input-limit");
        seen.add(task.id);
        cards.push({ task, path, archived });
      } catch (error) {
        throw error instanceof Refusal ? error : new Refusal("invalid-card", { path });
      }
    }
    return cards.sort((a, b) => taskSortValue(a.task) - taskSortValue(b.task) || a.path.localeCompare(b.path));
  };
  const active = await load(false);
  const archived = await load(true);
  // findTaskFile matches an ID followed by a dash. An ID which is also
  // the prefix of another ID can therefore resolve to the wrong card.
  for (const id of seen) {
    for (let i = id.indexOf("-"); i !== -1; i = id.indexOf("-", i + 1)) {
      if (seen.has(id.slice(0, i))) throw new Refusal("ambiguous-id", { id });
    }
  }
  return { config, active, archived, seen };
}

function edge({ task: { id, state, title }, archived }: Card): DepEdge {
  return { id, title, state, archived };
}

// Preserve repeated prerequisites and one reverse edge per dependent, including
// archived consumers. Cycle reporting follows the single-task active graph.
function dependencies(active: Card[], archived: Card[]) {
  const all = [...active, ...archived];
  const forward = new Map(all.map(card => [card.task.id, edge(card)]));
  const reverse = new Map<string, DepEdge[]>();
  for (const { task } of all) {
    for (const id of new Set(task.dependsOn)) {
      const rows = reverse.get(id) ?? [];
      rows.push(forward.get(task.id)!);
      reverse.set(id, rows);
    }
  }
  for (const rows of reverse.values()) rows.sort((a, b) => a.id.localeCompare(b.id));
  let cycleBytes = 0;
  const cycles = indexTaskCycles(active, archived, message => {
    if ((cycleBytes += Buffer.byteLength(message)) > maxOutput) throw new Refusal("output-limit");
  });
  return ({ task, path }: Card): TaskDepsResult => {
    const prerequisites = task.dependsOn.map(id => {
      const edge = forward.get(id) ?? { id, title: "(unknown)", state: "done" as const, archived: false };
      const requiredOutcome = task.dependencyOutcomes?.[id];
      return requiredOutcome ? { ...edge, requiredOutcome } : edge;
    });
    const cycleIssues = cycles.get(task.id) ?? [];
    // Check expansion before serializing potentially repeated large titles.
    let size = 0;
    for (const row of prerequisites) if ((size += row.title.length) > maxOutput) throw new Refusal("output-limit");
    return {
      id: task.id, title: task.title, state: task.state, path, prerequisites,
      dependents: reverse.get(task.id) ?? [], missingDeps: task.dependsOn.filter(id => !forward.has(id)), cycleIssues,
    };
  };
}

/** One invocation, no Git, lifecycle journals, persisted cache or authority to claim. */
export async function inspectTasks(rootDirectory: string, options: TaskInspectionOptions): Promise<TaskInspection> {
  const protocol = TASK_INSPECT_PROTOCOL;
  try {
    const { ids, include, level, open } = selection(options);
    const root = await realpath(rootDirectory);
    const witness = new TaskInventoryWitness(root);
    if (!await witness.observe(root)) throw new Refusal("inventory");
    const { active, archived, config, seen } = await inventory(root, witness);
    for (const id of ids ?? []) if (!seen.has(id)) throw new Refusal("missing-id", { id });
    const deps = include.has("deps") ? dependencies(active, archived) : undefined;
    const tasks: TaskInspectionRow[] = [];
    let size = 256;
    for (const card of [...active, ...archived]) {
      const { task, path } = card;
      if (ids && !ids.has(task.id)) continue;
      if (open && (card.archived || !ACTIVE_TASK_STATES.some(state => state === task.state))) continue;
      const row: TaskInspectionRow = {
        ...edge(card), owner: task.owner, risk: task.risk, lane: task.lane, parallel: task.parallel, path,
        ...(deps ? { deps: deps(card) } : {}),
        ...(include.has("policy") ? { policy: resolveTaskPolicy(task) } : {}),
        ...(include.has("context") ? { context: selectTaskContext(task, level, {
          taskFile: path, taskDirectory: config.taskDirectory, docsDirectory: config.docsDirectory,
        }) } : {}),
      };
      if ((size += Buffer.byteLength(JSON.stringify(row)) + 1) > maxOutput) throw new Refusal("output-limit");
      tasks.push(row);
    }
    if (!await witness.current()) throw new Refusal("changed");
    return { protocol, complete: true, inventory: { active: active.length, archived: archived.length }, tasks, diagnostics: [] };
  } catch (error) {
    const refusal = error instanceof Refusal ? error : new Refusal("inventory");
    return { protocol, complete: false, inventory: null, tasks: [], diagnostics: [{ code: refusal.code, ...refusal.detail }] };
  }
}
