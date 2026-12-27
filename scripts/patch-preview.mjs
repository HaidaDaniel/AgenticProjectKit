// Local inspection only. No worker session, execution, approval or patch application.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { requireAgent } from "../dist/core/agents/index.js";
import { resolveContainedRepositoryPath } from "../dist/core/config/paths.js";
import {
  lifecycleGitArgs, lifecycleGitEnvironment, requireLifecycleCheckoutRoot,
} from "../dist/core/repository/lifecycle-sources.js";
import { withDiagnosticSnapshot } from "../dist/core/tasks/diagnostics.js";
import {
  assessTaskContractPin, captureTaskEvidenceSubject, captureTaskScope, findTaskFile, loadTaskFile,
  readTaskBaseline, readTaskBaselineHistory, taskContractHash, verifyTaskFileScope,
} from "../dist/core/tasks/index.js";

const fileLimit = 16 * 1024;
const proposalLimit = 40 * 1024;
const lifetime = 15 * 60 * 1000;
const protocol = "apk-test-patch-preview-v1";
const digest = value => createHash("sha256").update(value).digest("hex");

class Refusal extends Error {}
function ensure(condition, message) {
  if (!condition) throw new Refusal(message);
}

function checkText(text) {
  ensure(typeof text === "string" && text.trim() && text.isWellFormed() &&
    Buffer.byteLength(text) <= fileLimit && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(text),
    "Expected small, nonempty UTF-8 test text without control sequences.");
}

async function sourceBytes(root, file, snapshot) {
  const path = await resolveContainedRepositoryPath(root, file, "file");
  const bytes = await snapshot.readBytes(root, path, async () => {
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await handle.stat();
      ensure(stat.isFile() && stat.nlink === 1 && !(stat.mode & 0o111) && stat.size <= fileLimit, "Expected one small regular file.");
      const buffer = Buffer.alloc(fileLimit + 1);
      const { bytesRead } = await handle.read(buffer);
      ensure(bytesRead === stat.size, "Source size changed during capture.");
      return buffer.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  });
  const git = (args, input) => execFileSync("git", lifecycleGitArgs(args), {
    cwd: root, input, encoding: "utf8", maxBuffer: 4096, env: lifecycleGitEnvironment(),
    stdio: ["pipe", "pipe", "pipe"],
  });
  const blob = git(["hash-object", "--stdin"], bytes).trim();
  ensure(git(["ls-tree", "-z", "HEAD", "--", file]) === "100644 blob " + blob + "\t" + file + "\0" &&
    git(["ls-files", "--stage", "-z", "--", file]) === "100644 " + blob + " 0\t" + file + "\0",
    "The test must match a regular file in HEAD and the index.");
  const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  checkText(source);
  return source;
}

async function capture(taskId, owner, file, nonce) {
  ensure(/^\d{4}$/.test(taskId) && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(owner), "Invalid task or owner.");
  ensure(file.length <= 240 && /^(?:src|test|tests)\/(?:[\w-]+\/)*[\w.-]+\.test\.(?:ts|js|mjs)$/.test(file) &&
    !file.split("/").some(part => part.startsWith(".") || part === "node_modules"), "Expected a single test path.");
  const root = await realpath(process.cwd());
  await requireLifecycleCheckoutRoot(root);
  return withDiagnosticSnapshot(root, undefined, async snapshot => {
    const path = await findTaskFile(root, taskId, snapshot.taskDirectory, snapshot);
    const { task } = await loadTaskFile(path, snapshot);
    ensure(task.id === taskId && task.state === "doing" && owner !== "none" && task.owner === owner,
      "Only the current implementing owner can prepare or inspect a proposal.");
    await requireAgent(root, owner, snapshot);
    const target = verifyTaskFileScope(task, [file]);
    ensure(!target.outOfScopeFiles.length && !target.forbiddenTouchedFiles.length, "File outside task scope.");
    const baseline = await readTaskBaseline(root, taskId, snapshot);
    const latest = (await readTaskBaselineHistory(root, taskId, snapshot)).at(-1);
    ensure(baseline?.repository === "git" && latest?.owner === owner &&
      ["claim", "epoch"].includes(latest.phase) && baseline.taskContractHash === taskContractHash(task),
      "Missing a current pinned Git claim.");
    const pin = await assessTaskContractPin(root, task, baseline);
    ensure(!pin.mismatch && !pin.diagnostic, "Task contract cannot be confirmed.");
    const source = await sourceBytes(root, file, snapshot);
    const scope = await captureTaskScope({ rootDirectory: root, task, taskPath: path, baseline, diagnosticSnapshot: snapshot });
    ensure(scope.comparisonKnown && !scope.outOfScopeFiles.length && !scope.forbiddenTouchedFiles.length,
      "The current file scope is unresolved.");
    const subject = await captureTaskEvidenceSubject(root, task, scope.changedFiles, baseline,
      { taskPath: path, diagnosticSnapshot: snapshot });
    ensure(subject.repository === "git" && subject.headSha && subject.candidateId !== "candidate:unknown",
      "The candidate cannot be identified.");
    snapshot.bindCandidate({ ...subject, baselineId: baseline.baselineId });
    // Expose no absolute paths, journal records, verification commands or other file contents.
    const binding = [protocol, nonce, root, taskId, owner, baseline.baselineId, latest.baselineId,
      latest.time, taskContractHash(task), subject, file, digest(source)];
    return { protocol, attemptId: nonce + "." + digest(JSON.stringify(binding)), file, source, maxBytes: fileLimit };
  });
}

async function readProposal(attemptId) {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    ensure(size <= proposalLimit, "Proposal exceeds the byte limit.");
    chunks.push(chunk);
  }
  // Parse the exact input first. Trimming ahead of parsing would silently
  // accept padding outside the JSON whitespace grammar.
  const raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
  const data = JSON.parse(raw);
  ensure(data && Object.keys(data).sort().join(",") === "attemptId,replacement" &&
    JSON.stringify(data) === raw.trim() && data.attemptId === attemptId, "Expected a compact proposal for this attempt.");
  checkText(data.replacement);
  return data.replacement;
}

// Preserve line endings and final newlines in one literal before/after range.
function change(before, after) {
  ensure(before !== after, "Proposal makes no change.");
  const a = before.split(/(?<=\n)/);
  const b = after.split(/(?<=\n)/);
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (a.length > start && b.length > start && a.at(-1) === b.at(-1)) {
    a.pop();
    b.pop();
  }
  return { line: start + 1, remove: a.slice(start).join(""), insert: b.slice(start).join("") };
}

async function main([mode, taskId, owner, file, expected, ...extra]) {
  ensure(file && !extra.length && ((mode === "packet" && expected === undefined) || (mode === "inspect" && expected)),
    "Usage: node scripts/patch-preview.mjs packet TASK OWNER FILE | inspect TASK OWNER FILE TRUSTED_ATTEMPT_ID");
  if (mode === "packet") {
    const issued = Date.now();
    const packet = await capture(taskId, owner, file, issued + "." + randomUUID());
    return { ...packet, expiresAt: new Date(issued + lifetime).toISOString() };
  }
  ensure(/^\d{13}\.[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[0-9a-f]{64}$/.test(expected),
    "Invalid local attempt ID.");
  const [time, uuid] = expected.split(".");
  const live = () => Date.now() >= Number(time) && Date.now() < Number(time) + lifetime;
  ensure(live(), "Attempt outside its review window.");
  const proposed = await readProposal(expected);
  const current = await capture(taskId, owner, file, time + "." + uuid);
  ensure(current.attemptId === expected && live(), "Stale or mismatched attempt.");
  return { protocol, status: "review-required", attemptId: expected, file, proposedSha256: digest(proposed),
    change: change(current.source, proposed) };
}

try {
  console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error(error instanceof Refusal ? error.message : "Cannot inspect this input. Check the JSON, claim and checkout.");
  process.exitCode = 1;
}
