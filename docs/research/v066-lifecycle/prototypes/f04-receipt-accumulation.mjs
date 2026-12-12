import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureLifecycleSource, publishLifecycleSnapshot, serializePreservedLifecycle } from "../../../../dist/core/repository/lifecycle-preservation.js";

const root = await mkdtemp(join(tmpdir(), "apk-c-f04-"));
try {
  await mkdir(join(root, ".git"), { recursive: true });
  const source = {
    repositoryId: `repository:${createHash("sha256").update(root).digest("hex")}`,
    workspaceId: "ws-f04", worktreeId: `worktree:${"a".repeat(64)}`,
    taskId: "0001", branch: "f04", registrationHead: "0123456789abcdef0123456789abcdef01234567",
  };
  await mkdir(join(root, ".agentic"), { recursive: true });
  const publish = async (content) => {
    await writeFile(join(root, ".agentic", "evidence.jsonl"), content);
    const snapshot = await captureLifecycleSource(root, source);
    return publishLifecycleSnapshot(join(root, ".git"), serializePreservedLifecycle(snapshot));
  };
  const results = [];
  for (const variant of [0, 0, 1, 2, 3, 4]) {
    const outcome = await publish(`${JSON.stringify({ id: `ev-${variant}`, variant })}\n`);
    const receipts = (await readdir(join(root, ".git", "apk-lifecycle-preservation"))).filter((name) => name.endsWith(".json"));
    let bytes = 0;
    for (const name of receipts) bytes += (await stat(join(root, ".git", "apk-lifecycle-preservation", name))).size;
    results.push({ variant, reused: outcome.reused, receipts: receipts.length, bytes });
  }
  // Many changed snapshots, as repeated cleanup/manual preserve would produce.
  for (let i = 0; i < 100; i += 1) await publish(`${JSON.stringify({ id: `bulk-${i}`, i })}\n`);
  const receipts = (await readdir(join(root, ".git", "apk-lifecycle-preservation"))).filter((name) => name.endsWith(".json"));
  let bytes = 0;
  for (const name of receipts) bytes += (await stat(join(root, ".git", "apk-lifecycle-preservation", name))).size;
  console.log(JSON.stringify({ results, finalReceipts: receipts.length, finalBytes: bytes }, null, 2));
} finally {
  await rm(root, { recursive: true, force: true });
}
