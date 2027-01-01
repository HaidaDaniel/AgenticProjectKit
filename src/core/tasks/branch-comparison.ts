import { TASK_INSPECTION_LIMITS } from "../config/compatibility.js";
import { DEFAULT_CONFIG } from "../config/defaults.js";
import { parseAgenticConfigJson } from "../config/schema.js";
import { localGit, pinnedRef, CollaborationError } from "../collaboration/git.js";
import { exactSource } from "../doctor/pnpm.js";
import { manifestObject } from "../doctor/installation.js";
import { parseTaskMarkdown, taskContractHash, type ProjectTask } from "./index.js";
import type { TaskOutcome } from "./outcomes.js";

export const BRANCH_COMPARISON_PROTOCOL = "apk-task-branch-compare-v1";
const MAX_TREE_OUTPUT_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_TASK_BYTES = 16 * 1024 * 1024;
const MAX_METADATA_BYTES = 64 * 1024;

export interface BranchComparisonInput {
  ref: string;
  expect: string;
}

export interface BranchComparisonLimits {
  maxTreeEntries: number;
  maxTaskFiles: number;
  maxTaskBytes: number;
  maxTotalTaskBytes: number;
}

export const DEFAULT_BRANCH_COMPARISON_LIMITS: BranchComparisonLimits = {
  maxTreeEntries: TASK_INSPECTION_LIMITS.directoryEntries,
  maxTaskFiles: TASK_INSPECTION_LIMITS.files,
  maxTaskBytes: TASK_INSPECTION_LIMITS.bytesPerFile,
  maxTotalTaskBytes: MAX_TOTAL_TASK_BYTES,
};

export interface BranchProjectIdentity {
  name: string | null;
  status: "present" | "missing" | "invalid" | "unavailable";
  taskDirectory: string | null;
  path: ".agentic/config.json";
}

export interface BranchApkPin {
  status: "pinned" | "unfixed" | "absent" | "source-checkout" | "unknown";
  value: string | null;
  path: "package.json";
}

export interface BranchTaskSnapshot {
  taskId: string;
  path: string;
  archived: boolean;
  state: string;
  title: string;
  contractHash: string;
  dependencies: string[];
  dependencyOutcomes?: Record<string, TaskOutcome>;
  declaredApkPin: string | null;
  projectName: string | null;
}

export interface BranchComparisonSource {
  ref: string;
  commit: string;
  committedAt: string;
  ageSeconds: number;
  remoteFreshness: "unknown";
  project: BranchProjectIdentity;
  declaredApkPin: BranchApkPin;
  taskCount: number;
  activeTaskCount: number;
  archivedTaskCount: number;
  taskBytes: number;
  tasks: BranchTaskSnapshot[];
}

export type BranchRelationKind = "same" | "left-ancestor" | "right-ancestor" | "diverged" | "unrelated";

export interface BranchRelation {
  left: string;
  right: string;
  leftCommit: string;
  rightCommit: string;
  base: string | null;
  relation: BranchRelationKind;
  leftOnlyCommits: number;
  rightOnlyCommits: number;
  ancestryLag: boolean;
}

export interface BranchTaskSide {
  ref: string;
  commit: string;
  path: string;
  archived: boolean;
  state: string;
  contractHash: string;
  dependencies: string[];
  dependencyOutcomes?: Record<string, TaskOutcome>;
  declaredApkPin: string | null;
  projectName: string | null;
}

export interface BranchTaskComparison {
  taskId: string;
  presentIn: string[];
  missingIn: string[];
  fieldsDiffering: string[];
  classification: "same" | "missing" | "ancestry-lag" | "collision";
  actionable: boolean;
  reasons: string[];
  sources: BranchTaskSide[];
}

export interface BranchComparisonResult {
  protocol: typeof BRANCH_COMPARISON_PROTOCOL;
  complete: boolean;
  sources: BranchComparisonSource[];
  relations: BranchRelation[];
  tasks: BranchTaskComparison[];
  collisions: BranchTaskComparison[];
  hasActionableCollisions: boolean;
  pinMismatch: boolean;
  projectMismatch: boolean;
  taskDirectoryMismatch: boolean;
  warnings: string[];
  diagnostics: string[];
}

interface TreeRecord {
  mode: string;
  type: string;
  oid: string;
  path: string;
}

function decodeUtf8(bytes: Buffer, label: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new CollaborationError(`Invalid UTF-8 in ${label}.`);
  }
}

function parseTreeRecords(output: Buffer): TreeRecord[] {
  const records: TreeRecord[] = [];
  for (const raw of output.toString("binary").split("\0")) {
    if (!raw) continue;
    const tab = raw.indexOf("\t");
    if (tab <= 0) throw new CollaborationError("Malformed Git tree listing.");
    const [mode, type, oid] = raw.slice(0, tab).split(" ");
    const pathBytes = Buffer.from(raw.slice(tab + 1), "binary");
    const path = decodeUtf8(pathBytes, "Git tree path");
    if (!mode || !type || !/^[0-9a-f]{40}$/.test(oid ?? "") || path.includes("\0")) {
      throw new CollaborationError("Malformed Git tree listing.");
    }
    records.push({ mode, type, oid: oid!, path });
  }
  return records;
}

function isTaskCardPath(path: string, taskDirectory: string): { accepted: boolean; archived: boolean } {
  const prefix = `${taskDirectory}/`;
  if (!path.startsWith(prefix) || !path.endsWith(".md")) return { accepted: false, archived: false };
  const rest = path.slice(prefix.length);
  if (rest.startsWith("archive/")) {
    const nested = rest.slice("archive/".length).split("/");
    if (nested.length > 8 || nested.some((part) => !part || part === "." || part === "..")) {
      return { accepted: false, archived: false };
    }
    return { accepted: true, archived: true };
  }
  if (rest.includes("/")) return { accepted: false, archived: false };
  return { accepted: true, archived: false };
}

function readOptionalBlob(
  git: ReturnType<typeof localGit>,
  commit: string,
  path: string,
  maxBytes: number,
): { status: "present"; text: string } | { status: "missing" | "unavailable" } {
  try {
    const listing = git(["ls-tree", "-z", commit, "--", path], undefined, 4096);
    const records = parseTreeRecords(listing);
    if (records.length === 0) return { status: "missing" };
    if (records.length !== 1 || records[0]!.type !== "blob" || records[0]!.path !== path
      || !["100644", "100755"].includes(records[0]!.mode)) return { status: "unavailable" };
    const size = Number(decodeUtf8(git(["cat-file", "-s", records[0]!.oid]), "blob size").trim());
    if (!Number.isInteger(size) || size < 0 || size > maxBytes) return { status: "unavailable" };
    const data = git(["cat-file", "blob", records[0]!.oid], undefined, maxBytes + 1024);
    return { status: "present", text: decodeUtf8(data, path) };
  } catch {
    return { status: "unavailable" };
  }
}

export function readCommittedProject(
  git: ReturnType<typeof localGit>,
  commit: string,
): BranchProjectIdentity {
  const blob = readOptionalBlob(git, commit, ".agentic/config.json", MAX_METADATA_BYTES);
  if (blob.status !== "present") {
    return {
      name: null,
      status: blob.status === "missing" ? "missing" : "unavailable",
      taskDirectory: blob.status === "missing" ? DEFAULT_CONFIG.taskDirectory : null,
      path: ".agentic/config.json",
    };
  }
  try {
    const value: unknown = JSON.parse(blob.text);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { name: null, status: "invalid", taskDirectory: null, path: ".agentic/config.json" };
    }
    const config = parseAgenticConfigJson(blob.text);
    const name = (value as Record<string, unknown>).projectName;
    return {
      name: typeof name === "string" && name.trim().length > 0 ? name.trim() : null,
      status: "present",
      taskDirectory: config.taskDirectory,
      path: ".agentic/config.json",
    };
  } catch {
    return { name: null, status: "invalid", taskDirectory: null, path: ".agentic/config.json" };
  }
}

function readDeclaredPin(git: ReturnType<typeof localGit>, commit: string): BranchApkPin {
  const blob = readOptionalBlob(git, commit, "package.json", MAX_METADATA_BYTES);
  if (blob.status !== "present") return { status: "unknown", value: null, path: "package.json" };
  const manifest = manifestObject(blob.text);
  if (!manifest) return { status: "unknown", value: null, path: "package.json" };
  const declarations: string[] = [];
  for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    const group = manifest[field];
    if (group && typeof group === "object" && !Array.isArray(group) && "agentic-project-kit" in group) {
      const value = (group as Record<string, unknown>)["agentic-project-kit"];
      if (typeof value !== "string") return { status: "unknown", value: null, path: "package.json" };
      declarations.push(value);
    }
  }
  if (declarations.length === 1) {
    const value = declarations[0]!;
    return { status: exactSource(value) ? "pinned" : "unfixed", value, path: "package.json" };
  }
  if (declarations.length > 1) return { status: "unknown", value: null, path: "package.json" };
  if (manifest.name === "agentic-project-kit") {
    const version = typeof manifest.version === "string" ? manifest.version : "unknown";
    return { status: "source-checkout", value: `${manifest.name}@${version}`, path: "package.json" };
  }
  return { status: "absent", value: null, path: "package.json" };
}

function readTasks(
  git: ReturnType<typeof localGit>,
  commit: string,
  taskDirectory: string,
  projectName: string | null,
  pin: string | null,
  limits: BranchComparisonLimits,
): { tasks: BranchTaskSnapshot[]; bytes: number; diagnostics: string[]; complete: boolean } {
  const diagnostics: string[] = [];
  let complete = true;
  const tree = parseTreeRecords(git(["ls-tree", "-r", "-z", commit, "--", taskDirectory], undefined, MAX_TREE_OUTPUT_BYTES));
  if (tree.length > limits.maxTreeEntries) {
    return {
      tasks: [], bytes: 0,
      diagnostics: [`Task scan reached tree entry limit ${limits.maxTreeEntries} at ${commit}; comparison coverage is incomplete.`],
      complete: false,
    };
  }
  const selected = tree
    .map((record) => ({ record, ...isTaskCardPath(record.path, taskDirectory) }))
    .filter((entry) => entry.accepted);
  if (selected.length > limits.maxTaskFiles) {
    return {
      tasks: [], bytes: 0,
      diagnostics: [`Task scan reached file limit ${limits.maxTaskFiles} at ${commit}; comparison coverage is incomplete.`],
      complete: false,
    };
  }
  if (selected.length === 0) return { tasks: [], bytes: 0, diagnostics, complete };
  const checks = decodeUtf8(
    git(["cat-file", "--batch-check"], selected.map(({ record }) => record.oid).join("\n") + "\n", 512 * 1024),
    "blob sizes",
  ).trimEnd().split("\n");
  if (checks.length !== selected.length) throw new CollaborationError("Incomplete task object list.");
  const sizes = checks.map((line, index) => {
    const fields = line.split(" ");
    if (fields.length !== 3 || fields[0] !== selected[index]!.record.oid || fields[1] !== "blob" || !/^\d+$/.test(fields[2]!)) {
      throw new CollaborationError("Malformed task object metadata.");
    }
    return Number(fields[2]);
  });
  let totalBytes = 0;
  for (const [index, size] of sizes.entries()) {
    if (size > limits.maxTaskBytes) {
      diagnostics.push(`Task card ${selected[index]!.record.path} exceeds ${limits.maxTaskBytes} bytes at ${commit}; comparison coverage is incomplete.`);
      return { tasks: [], bytes: totalBytes, diagnostics, complete: false };
    }
    totalBytes += size;
    if (totalBytes > limits.maxTotalTaskBytes) {
      diagnostics.push(`Task scan exceeded aggregate task byte budget ${limits.maxTotalTaskBytes} at ${commit}; comparison coverage is incomplete.`);
      return { tasks: [], bytes: totalBytes, diagnostics, complete: false };
    }
  }
  const batch = git(
    ["cat-file", "--batch"],
    selected.map(({ record }) => record.oid).join("\n") + "\n",
    totalBytes + selected.length * 160 + 1024,
  );
  let offset = 0;
  const tasks: BranchTaskSnapshot[] = [];
  const seen = new Map<string, string>();
  for (const [index, entry] of selected.entries()) {
    const size = sizes[index]!;
    const header = Buffer.from(`${entry.record.oid} blob ${size}\n`);
    if (!batch.subarray(offset, offset + header.length).equals(header)) {
      throw new CollaborationError("Unexpected task blob response.");
    }
    offset += header.length;
    const content = decodeUtf8(batch.subarray(offset, offset + size), entry.record.path);
    offset += size;
    if (batch[offset++] !== 10) throw new CollaborationError("Truncated task blob response.");
    let task: ProjectTask;
    try {
      task = parseTaskMarkdown(content);
    } catch (error: unknown) {
      diagnostics.push(`Task card ${entry.record.path} at ${commit} is invalid: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
      complete = false;
      continue;
    }
    if (seen.has(task.id)) {
      diagnostics.push(`Duplicate task id ${task.id} at ${commit}: ${seen.get(task.id)} and ${entry.record.path}; comparison coverage is uncertain.`);
      complete = false;
      continue;
    }
    seen.set(task.id, entry.record.path);
    tasks.push({
      taskId: task.id,
      path: entry.record.path,
      archived: entry.archived,
      state: task.state,
      title: task.title,
      contractHash: taskContractHash(task),
      dependencies: [...task.dependsOn],
      ...(task.dependencyOutcomes && Object.keys(task.dependencyOutcomes).length > 0
        ? { dependencyOutcomes: { ...task.dependencyOutcomes } } : {}),
      declaredApkPin: pin,
      projectName,
    });
  }
  if (offset !== batch.length) throw new CollaborationError("Unexpected trailing task blob data.");
  tasks.sort((left, right) => left.taskId.localeCompare(right.taskId) || left.path.localeCompare(right.path));
  return { tasks, bytes: totalBytes, diagnostics, complete };
}

function relationFor(
  git: ReturnType<typeof localGit>,
  leftRef: string, leftCommit: string,
  rightRef: string, rightCommit: string,
): BranchRelation {
  const counts = decodeUtf8(git(["rev-list", "--left-right", "--count", `${leftCommit}...${rightCommit}`]), "branch relation").trim().split(/\s+/);
  const leftOnly = Number(counts[0]);
  const rightOnly = Number(counts[1]);
  if (!Number.isInteger(leftOnly) || !Number.isInteger(rightOnly)) throw new CollaborationError("Invalid branch relation counts.");
  let base: string | null = null;
  try {
    base = decodeUtf8(git(["merge-base", leftCommit, rightCommit]), "merge base").trim() || null;
  } catch {
    base = null;
  }
  let relation: BranchRelationKind;
  if (leftCommit === rightCommit) relation = "same";
  else if (leftOnly === 0 && rightOnly > 0) relation = "left-ancestor";
  else if (rightOnly === 0 && leftOnly > 0) relation = "right-ancestor";
  else if (base) relation = "diverged";
  else relation = "unrelated";
  return {
    left: leftRef, right: rightRef, leftCommit, rightCommit, base, relation,
    leftOnlyCommits: leftOnly, rightOnlyCommits: rightOnly,
    ancestryLag: relation === "left-ancestor" || relation === "right-ancestor" || relation === "same",
  };
}

export function compareTaskBranches(
  rootDirectory: string,
  inputs: readonly BranchComparisonInput[],
  options: { limits?: Partial<BranchComparisonLimits> } = {},
): BranchComparisonResult {
  if (inputs.length < 2) throw new CollaborationError("Select at least two local refs with expected full commits.");
  const seenRefs = new Set<string>();
  for (const input of inputs) {
    if (seenRefs.has(input.ref)) throw new CollaborationError(`Duplicate comparison ref ${input.ref}.`);
    seenRefs.add(input.ref);
  }
  const limits: BranchComparisonLimits = { ...DEFAULT_BRANCH_COMPARISON_LIMITS, ...(options.limits ?? {}) };
  const pinned = inputs.map((input) => pinnedRef(rootDirectory, input.ref, input.expect));
  const git = pinned[0]!.git;
  const diagnostics: string[] = [];
  let complete = true;
  const shallow = decodeUtf8(git(["rev-parse", "--is-shallow-repository"]), "shallow state").trim();
  if (shallow !== "false") {
    complete = false;
    diagnostics.push("Repository history is shallow; branch ancestry and task identity comparison is uncertain.");
  }
  const sources: BranchComparisonSource[] = [];
  for (const [index, input] of inputs.entries()) {
    const item = pinned[index]!;
    const project = readCommittedProject(git, item.source.commit);
    if (project.status === "missing") {
      diagnostics.push(`Project configuration at ${input.ref} is missing; default taskDirectory ${project.taskDirectory ?? DEFAULT_CONFIG.taskDirectory} is used.`);
    } else if (project.status === "invalid" || project.status === "unavailable") {
      complete = false;
      diagnostics.push(`Project configuration at ${input.ref} is ${project.status}; task inventory is unresolved and comparison coverage is uncertain.`);
    }
    const pin = readDeclaredPin(git, item.source.commit);
    if (pin.status === "unknown") {
      complete = false;
      diagnostics.push(`Declared APK pin at ${input.ref} is unreadable or ambiguous.`);
    }
    let taskRead: ReturnType<typeof readTasks>;
    if (project.taskDirectory === null) {
      taskRead = { tasks: [], bytes: 0, diagnostics: [], complete: false };
    } else {
      let directoryEntry: TreeRecord | undefined;
      let unreadable = false;
      try {
        const root = parseTreeRecords(git(["ls-tree", "-z", item.source.commit, "--", project.taskDirectory], undefined, 256 * 1024));
        directoryEntry = root.find((record) => record.path === project.taskDirectory);
      } catch (error: unknown) {
        unreadable = true;
        complete = false;
        diagnostics.push(`Task directory ${project.taskDirectory} at ${input.ref} is unreadable: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (unreadable) {
        taskRead = { tasks: [], bytes: 0, diagnostics: [], complete: false };
      } else if (!directoryEntry) {
        complete = false;
        diagnostics.push(`Task directory ${project.taskDirectory} is missing at ${input.ref} (${item.source.commit}); comparison coverage is incomplete.`);
        taskRead = { tasks: [], bytes: 0, diagnostics: [], complete: false };
      } else if (directoryEntry.type !== "tree" || directoryEntry.mode !== "040000") {
        complete = false;
        diagnostics.push(`Task directory ${project.taskDirectory} is not a directory tree at ${input.ref} (${item.source.commit}); comparison coverage is incomplete.`);
        taskRead = { tasks: [], bytes: 0, diagnostics: [], complete: false };
      } else {
        try {
          taskRead = readTasks(git, item.source.commit, project.taskDirectory, project.name, pin.value, limits);
        } catch (error: unknown) {
          complete = false;
          diagnostics.push(`Task inventory at ${input.ref} is unavailable or incomplete: ${error instanceof Error ? error.message : String(error)}`);
          taskRead = { tasks: [], bytes: 0, diagnostics: [], complete: false };
        }
      }
    }
    if (!taskRead.complete) complete = false;
    diagnostics.push(...taskRead.diagnostics);
    sources.push({
      ref: input.ref,
      commit: input.expect,
      committedAt: item.source.committedAt,
      ageSeconds: item.source.ageSeconds,
      remoteFreshness: "unknown",
      project,
      declaredApkPin: pin,
      taskCount: taskRead.tasks.length,
      activeTaskCount: taskRead.tasks.filter((task) => !task.archived).length,
      archivedTaskCount: taskRead.tasks.filter((task) => task.archived).length,
      taskBytes: taskRead.bytes,
      tasks: taskRead.tasks,
    });
  }
  try {
    for (const item of pinned) item.checkTip();
  } catch {
    complete = false;
    diagnostics.push("A selected ref changed during comparison; results are stale and uncertain.");
  }
  const relations: BranchRelation[] = [];
  for (let left = 0; left < sources.length; left += 1) {
    for (let right = left + 1; right < sources.length; right += 1) {
      try {
        relations.push(relationFor(git, sources[left]!.ref, sources[left]!.commit, sources[right]!.ref, sources[right]!.commit));
      } catch (error: unknown) {
        complete = false;
        diagnostics.push(`Cannot prove branch relation for ${sources[left]!.ref} and ${sources[right]!.ref}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  const relationForPair = (leftRef: string, rightRef: string): BranchRelation | undefined => (
    relations.find((relation) => (relation.left === leftRef && relation.right === rightRef)
      || (relation.left === rightRef && relation.right === leftRef))
  );
  const pinMismatch = new Set(sources.map((source) => source.declaredApkPin.value ?? `<${source.declaredApkPin.status}>`)).size > 1;
  const projectMismatch = new Set(sources.map((source) => source.project.name ?? `<${source.project.status}>`)).size > 1;
  const taskDirectoryMismatch = new Set(sources.map((source) => source.project.taskDirectory ?? `<${source.project.status}>`)).size > 1;
  const warnings: string[] = [];
  if (pinMismatch) {
    warnings.push(`Declared APK pin differs across sources: ${sources.map((source) => `${source.ref}=${source.declaredApkPin.value ?? source.declaredApkPin.status}`).join(", ")}.`);
  }
  if (projectMismatch) {
    warnings.push(`Project identity differs across sources: ${sources.map((source) => `${source.ref}=${source.project.name ?? source.project.status}`).join(", ")}.`);
  }
  if (taskDirectoryMismatch) {
    warnings.push(`Task directory differs across sources: ${sources.map((source) => `${source.ref}=${source.project.taskDirectory ?? source.project.status}`).join(", ")}.`);
  }
  const allTaskIds = [...new Set(sources.flatMap((source) => source.tasks.map((task) => task.taskId)))].sort();
  const tasks: BranchTaskComparison[] = [];
  for (const taskId of allTaskIds) {
    const sides: BranchTaskSide[] = [];
    const missingIn: string[] = [];
    for (const source of sources) {
      const task = source.tasks.find((entry) => entry.taskId === taskId);
      if (!task) {
        missingIn.push(source.ref);
        continue;
      }
      sides.push({
        ref: source.ref,
        commit: source.commit,
        path: task.path,
        archived: task.archived,
        state: task.state,
        contractHash: task.contractHash,
        dependencies: task.dependencies,
        ...(task.dependencyOutcomes ? { dependencyOutcomes: task.dependencyOutcomes } : {}),
        declaredApkPin: task.declaredApkPin,
        projectName: task.projectName,
      });
    }
    const fieldsDiffering: string[] = [];
    const reasons: string[] = [];
    const fieldChecks: Array<[string, (side: BranchTaskSide) => string]> = [
      ["contract", (side) => side.contractHash],
      ["state", (side) => side.state],
      ["dependencies", (side) => JSON.stringify([side.dependencies, side.dependencyOutcomes ?? {}])],
      ["project", (side) => side.projectName ?? "<unknown>"],
      ["declaredApkPin", (side) => side.declaredApkPin ?? "<none>"],
    ];
    for (const [field, value] of fieldChecks) {
      if (new Set(sides.map(value)).size > 1) fieldsDiffering.push(field);
    }
    if (missingIn.length > 0) reasons.push(`Card present in ${sides.map((side) => side.ref).join(", ")}; missing in ${missingIn.join(", ")} (missing card, not an unused ID).`);
    let actionable = false;
    for (let left = 0; left < sides.length; left += 1) {
      for (let right = left + 1; right < sides.length; right += 1) {
        const a = sides[left]!, b = sides[right]!;
        const differing = fieldChecks.filter(([, value]) => value(a) !== value(b)).map(([field]) => field);
        if (differing.length === 0) continue;
        const relation = relationForPair(a.ref, b.ref);
        const lag = relation?.relation === "left-ancestor" || relation?.relation === "right-ancestor" || relation?.relation === "same";
        // The pin belongs to the source, not the card. Report it once through
        // pinMismatch so real card conflicts stay visible after a version bump.
        const projectDiffers = differing.includes("project");
        const soft = differing.filter((field) => field !== "declaredApkPin" && field !== "project");
        if (projectDiffers || (!lag && soft.length > 0)) {
          actionable = true;
          reasons.push(`${a.ref} vs ${b.ref} (${relation?.relation ?? "unknown"}): ${differing.join(", ")} differ.`);
        } else if (soft.length > 0) {
          reasons.push(`${a.ref} vs ${b.ref} (${relation?.relation ?? "unknown"}): ${soft.join(", ")} differ only along ancestry lag.`);
        }
      }
    }
    const classification: BranchTaskComparison["classification"] = actionable
      ? "collision"
      : fieldsDiffering.some((field) => field !== "declaredApkPin")
        ? "ancestry-lag"
        : missingIn.length > 0
          ? "missing"
          : "same";
    if (actionable) reasons.unshift(`Actionable collision for task ${taskId}: ${fieldsDiffering.join(", ") || "presence"} differs.`);
    tasks.push({
      taskId, presentIn: sides.map((side) => side.ref), missingIn, fieldsDiffering,
      classification, actionable, reasons, sources: sides,
    });
  }
  const collisions = tasks.filter((task) => task.actionable);
  const hasActionableCollisions = collisions.length > 0 || pinMismatch || projectMismatch || taskDirectoryMismatch;
  return {
    protocol: BRANCH_COMPARISON_PROTOCOL,
    complete,
    sources,
    relations,
    tasks,
    collisions,
    hasActionableCollisions,
    pinMismatch,
    projectMismatch,
    taskDirectoryMismatch,
    warnings,
    diagnostics: [...new Set(diagnostics)],
  };
}

export function renderBranchComparison(result: BranchComparisonResult): string {
  const lines = [
    `Task branch comparison: ${result.complete ? "complete" : "incomplete/uncertain"}`,
    `Sources: ${result.sources.length}`,
    ...result.sources.map((source) => `  - ${source.ref} @ ${source.commit} project=${source.project.name ?? source.project.status} apkPin=${source.declaredApkPin.value ?? source.declaredApkPin.status} tasks=${source.taskCount} (archived=${source.archivedTaskCount}) remoteFreshness=${source.remoteFreshness}`),
    "Relations:",
    ...(result.relations.length > 0
      ? result.relations.map((relation) => `  - ${relation.left} <-> ${relation.right}: ${relation.relation} base=${relation.base ?? "none"} leftOnly=${relation.leftOnlyCommits} rightOnly=${relation.rightOnlyCommits} ancestryLag=${relation.ancestryLag}`)
      : ["  - none"]),
    `Actionable collisions: ${result.collisions.length}${result.pinMismatch ? " (declared APK pin differs)" : ""}${result.projectMismatch ? " (project differs)" : ""}${result.taskDirectoryMismatch ? " (task directory differs)" : ""}`,
    "Minimal evidence to inspect before assigning work:",
    ...result.tasks.map((task) => {
      const fields = task.fieldsDiffering.length > 0 ? ` fields=${task.fieldsDiffering.join(",")}` : "";
      const missing = task.missingIn.length > 0 ? ` missingIn=${task.missingIn.join(",")}` : "";
      return `  - ${task.taskId} [${task.classification}${task.actionable ? ", actionable" : ""}${fields}${missing}]`;
    }),
    ...result.tasks.flatMap((task) => task.sources.map((side) => `      ${side.ref}@${side.commit}:${side.path} state=${side.state} contract=${side.contractHash} deps=${side.dependencies.join(",") || "none"} pin=${side.declaredApkPin ?? "none"}`)),
    ...(result.warnings.length > 0 ? ["Warnings:", ...result.warnings.map((warning) => `  - ${warning}`)] : []),
    ...(result.diagnostics.length > 0 ? ["Diagnostics:", ...result.diagnostics.map((diagnostic) => `  - ${diagnostic}`)] : []),
    "",
  ];
  return lines.join("\n");
}
