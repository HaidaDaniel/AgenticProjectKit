import { realpathSync } from "node:fs";
import { resolveContainedRepositoryPath } from "../config/paths.js";
import { listTaskFiles } from "../tasks/index.js";
import { COMMIT, decode, directoryEntries, localGit, pinnedRef, readBlobs, requireValid } from "./git.js";

const schema = "apk-development-snapshot-v1";
const taskId = /^\d{4,12}$/;
const token = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const day = 86400;
const limit = 32 * 1024;

function checkIdentity(repo: string, baseline: string) {
  requireValid(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(repo)
    && COMMIT.test(baseline), "Use a public owner/project identifier and a full baseline SHA.");
}

function publicTask(id: string, state: string, label: string | null, area: string | null,
  amendment: string, dependencies: string[], selected: Set<string>) {
  requireValid(typeof id === "string" && taskId.test(id) && ["doing", "review", "blocked"].includes(state),
    "Choose active or blocked task IDs.");
  requireValid(label === null || (typeof label === "string" && token.test(label)), "Invalid public label.");
  requireValid(area === null || (typeof area === "string" && area.length <= 120 && area.split("/").every(part =>
    /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,47}$/.test(part))), "Use an approved relative public area.");
  requireValid(["reported", "unknown"].includes(amendment) && Array.isArray(dependencies) &&
    new Set(dependencies).size === dependencies.length &&
    dependencies.every(other => selected.has(other) && other !== id), "Invalid public dependencies or amendment.");
  return { id, state, label, area, amendment, dependencies };
}

type Git = ReturnType<typeof localGit>;

function isCommit(git: Git, oid: string) {
  return decode(git(["cat-file", "--batch-check=%(objectname) %(objecttype)"], oid + "\n")) === oid + " commit\n";
}

function relation(git: Git, reported: string, comparison: string) {
  try {
    if (!isCommit(git, comparison) || !isCommit(git, reported)) return "unknown";
    if (reported === comparison) return "same";
    if (decode(git(["rev-parse", "--is-shallow-repository"])) !== "false\n") return "unknown";
    const counts = decode(git(["rev-list", "--left-right", "--count", reported + "..." + comparison]));
    const pair = /^(\d+)\t(\d+)\n$/.exec(counts);
    if (!pair) return "unknown";
    if (pair[1] === "0") return "behind";
    if (pair[2] === "0") return "ahead";
    return "diverged";
  } catch {
    return "unknown";
  }
}

export async function exportSnapshot(root: string, taskDirectory: string, repo: string, baseline: string,
  selection: string, pending?: string) {
  checkIdentity(repo, baseline);
  const git = localGit(root);
  requireValid(decode(git(["rev-parse", "--show-toplevel"])) === realpathSync(root) + "\n" && isCommit(git, baseline),
    "Choose an existing local commit from the repository root.");
  requireValid(selection.length <= 6144 && (pending?.length ?? 0) <= 416, "Oversized selection.");
  const choices = selection.split(",").map(value => value.split(":"));
  const selected = new Set(choices.map(([id]) => id));
  const amendments = pending?.split(",") ?? [];
  requireValid(choices.length <= 32 && choices.length === selected.size &&
    choices.every(parts => parts.length <= 3 && taskId.test(parts[0])) &&
    amendments.every(id => selected.has(id)) && new Set(amendments).size === amendments.length,
  "Choose 1 to 32 unique tasks and only mark selected amendments.");
  await resolveContainedRepositoryPath(root, taskDirectory);
  const inventory = await listTaskFiles(root, taskDirectory);
  const tasks = choices.map(([id, label = null, area = null]) => {
    const matches = inventory.filter(file => file.task.id === id);
    requireValid(matches.length === 1, "Missing or ambiguous selected task.");
    const { state, dependsOn } = matches[0].task;
    return publicTask(id, state, label, area, amendments.includes(id) ? "reported" : "unknown",
      dependsOn.filter(other => selected.has(other)), selected);
  });
  const snapshot = { schema, repository: repo, baseline, generatedAt: new Date().toISOString(), tasks };
  requireValid(Buffer.byteLength(JSON.stringify(snapshot, null, 2) + "\n") <= limit, "Snapshot exceeds 32 KiB.");
  return snapshot;
}

// Reconstruct the closed wire format. Byte equality also rejects duplicate
// keys that JSON.parse alone would silently collapse.
function parseSnapshot(text: string, repository: string) {
  const raw = JSON.parse(text);
  requireValid(raw?.schema === schema && raw.repository === repository && typeof raw.baseline === "string" &&
    COMMIT.test(raw.baseline) && Array.isArray(raw.tasks) && raw.tasks.length > 0 && raw.tasks.length <= 32,
  "Invalid or foreign snapshot.");
  const generatedAt = raw.generatedAt;
  requireValid(typeof generatedAt === "string" && /^\d{4}-/.test(generatedAt) &&
    Number.isFinite(Date.parse(generatedAt)) && new Date(generatedAt).toISOString() === generatedAt,
  "Invalid snapshot time.");
  const records: ReturnType<typeof publicTask>[] = raw.tasks;
  const selected = new Set(records.map(task => task.id));
  requireValid(selected.size === records.length, "Duplicate task in snapshot.");
  const tasks = records.map(t => publicTask(t.id, t.state, t.label, t.area, t.amendment, t.dependencies, selected));
  const snapshot = { schema, repository, baseline: raw.baseline as string, generatedAt, tasks };
  requireValid(JSON.stringify(snapshot, null, 2) + "\n" === text, "Use the original snapshot export without edits.");
  return snapshot;
}

export function inspectSnapshot(root: string, docsDirectory: string, ref: string, expected: string,
  repository: string, baseline: string) {
  checkIdentity(repository, baseline);
  const { source, git, rootTree, checkTip } = pinnedRef(root, ref, expected);
  const directory = docsDirectory.replace(/\/+$/, "") + "/collaboration";
  const entries = directoryEntries(git, rootTree, directory);
  requireValid(entries.length === 1 && entries[0].path === directory + "/status.json" && entries[0].bytes <= limit,
    "Expected one bounded status.json in the collaboration directory.");
  const snapshot = parseSnapshot(readBlobs(git, entries)[0], repository);
  const ageSeconds = Math.floor((Date.now() - Date.parse(snapshot.generatedAt)) / 1000);
  const baselineRelation = relation(git, snapshot.baseline, baseline);
  checkTip();
  return {
    protocol: "apk-advisory-status-v1", advisory: true, authority: "none", source,
    comparison: baseline, baselineRelation, ageSeconds,
    freshness: ageSeconds < 0 ? "future" : ageSeconds >= day ? "expired" : "recent",
    snapshot,
  };
}
