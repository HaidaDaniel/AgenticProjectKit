import { createHash, randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";

import { resolveContainedRepositoryPath } from "../config/paths.js";
import { listTaskFiles, taskContractHash, verifyTaskFileScope } from "../tasks/index.js";
import { COMMIT, decode, localGit, requireValid } from "./git.js";

const MAX_BYTES = 128 * 1024;
const DIGEST = /^[a-f0-9]{64}$/;
const schema = "apk-contribution-v1";

interface Selection {
  repository: string;
  baseline: string;
  parent: string;
  files: string[];
  excluded: string[];
  checks: string[];
}

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function checkFiles(files: string[], excluded: string[]) {
  requireValid(Array.isArray(files) && files.length > 0 && files.length <= 16 &&
    Array.isArray(excluded) && excluded.length <= 16, "Choose 1–16 files and at most 16 exclusions.");
  const paths: string[] = [];
  for (const entry of [...files, ...excluded]) {
    requireValid(typeof entry === "string" && entry.length <= 160 && entry.split("/").every(part =>
      /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(part) && !part.endsWith(".") &&
      !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part)), "Use exact portable relative paths.");
    const path = entry.toLowerCase();
    requireValid(paths.every(p => p !== path && !p.startsWith(path + "/") && !path.startsWith(p + "/")),
      "Duplicate, excluded or conflicting path.");
    paths.push(path);
  }
}

async function packetFor(root: string, taskDirectory: string, selection: Selection, id: string) {
  const { repository, baseline, parent, files, excluded, checks } = selection;
  requireValid(typeof repository === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(repository)
    && typeof baseline === "string" && COMMIT.test(baseline) && typeof parent === "string" && /^\d{4,12}$/.test(parent)
    && typeof id === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id),
  "Invalid packet identity.");
  checkFiles(files, excluded);
  requireValid(Array.isArray(checks) && checks.length > 0 && checks.length <= 16 && new Set(checks).size === checks.length &&
    checks.every(key => typeof key === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(key)), "Invalid check labels.");
  const git = localGit(root);
  const current = () => decode(git(["rev-parse", "--verify", "HEAD^{commit}"])) === baseline + "\n";
  requireValid(decode(git(["rev-parse", "--show-toplevel"])) === realpathSync(root) + "\n" && current(),
    "Expected the selected repository root and baseline at HEAD.");
  await resolveContainedRepositoryPath(root, taskDirectory);
  const matches = (await listTaskFiles(root, taskDirectory)).filter(file => file.task.id === parent);
  requireValid(matches.length === 1 && matches[0].task.state === "doing", "Expected one active implementation task.");
  const task = matches[0].task;
  const scope = verifyTaskFileScope(task, files);
  requireValid(!scope.outOfScopeFiles.length && !scope.forbiddenTouchedFiles.length &&
    checks.every(key => task.verification?.some(check => check.id === key)), "Files or check labels outside the current task.");
  requireValid(current(), "Baseline changed during inspection.");
  return { schema, id, repository, parent, baseline, contract: taskContractHash(task),
    files, excluded, checks, deliverable: "full-text-per-file" };
}

// The local maintainer retains the original digest out of band. There is no
// persistent issuance record, claim, authority transfer or replay ledger.
export async function draftContribution(root: string, taskDirectory: string, selection: Selection) {
  const packet = await packetFor(root, taskDirectory, selection, randomUUID());
  return { packet, packetSha256: digest(packet), result: null };
}

export async function inspectContribution(root: string, taskDirectory: string, repository: string,
  baseline: string, expected: string, input: AsyncIterable<Buffer>) {
  requireValid(DIGEST.test(expected), "Supply the retained packet digest.");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of input) {
    size += chunk.length;
    requireValid(size <= MAX_BYTES, "Contribution exceeds 128 KiB.");
    chunks.push(chunk);
  }
  const text = decode(Buffer.concat(chunks));
  const raw = JSON.parse(text);
  requireValid(raw?.packet?.repository === repository && raw.packet.baseline === baseline &&
    raw.packetSha256 === expected && digest(raw.packet) === expected, "Foreign, stale or changed packet.");
  const packet = await packetFor(root, taskDirectory, raw.packet, raw.packet.id);
  requireValid(digest(packet) === expected, "Packet differs from the current task contract.");
  let result = null;
  if (raw.result !== null) {
    const proposed = raw.result;
    requireValid(proposed?.id === packet.id && proposed.packetSha256 === expected &&
      typeof proposed.contributor === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(proposed.contributor) &&
      Array.isArray(proposed.edits) && proposed.edits.length === packet.files.length, "Unexpected contribution result.");
    const edits = packet.files.map((path, index) => {
      const edit = proposed.edits[index];
      requireValid(edit?.path === path && typeof edit.text === "string" && !edit.text.includes("\0") &&
        Buffer.from(edit.text).toString("utf8") === edit.text && Buffer.byteLength(edit.text) <= 32768,
      "Expected one bounded text replacement per selected path, in order.");
      return { path, text: edit.text as string };
    });
    const patchSha256 = digest(edits);
    requireValid(proposed.patchSha256 === patchSha256, "Patch digest mismatch.");
    result = { id: packet.id, packetSha256: expected, contributor: proposed.contributor as string, edits, patchSha256 };
  }
  // Canonical byte equality rejects duplicate keys and unrecognized fields
  // at every level, including purported approvals, commands and sessions.
  requireValid(JSON.stringify({ packet, packetSha256: expected, result }, null, 2) + "\n" === text,
    "Supply only the canonical contribution envelope.");
  return { protocol: "apk-contribution-inspection-v1", structure: "matched", authority: "none",
    replay: "unknown", id: packet.id, parent: packet.parent, packetSha256: expected,
    patchSha256: result?.patchSha256 ?? null, files: packet.files };
}
