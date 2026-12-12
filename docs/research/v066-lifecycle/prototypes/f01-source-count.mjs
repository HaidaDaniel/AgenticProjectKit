import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { listLifecycleSources } from "../../../../dist/core/repository/lifecycle-sources.js";

const run = promisify(execFile);
const dir = await mkdtemp(join(tmpdir(), "apk-c-f01-"));
try {
  await run("git", ["init", "--quiet"], { cwd: dir });
  const repositoryId = `repository:${createHash("sha256").update(dir).digest("hex")}`;
  const receipts = join(dir, ".git", "apk-lifecycle-preservation");
  await mkdir(receipts, { recursive: true, mode: 0o700 });
  for (let i = 0; i < 100; i += 1) {
    const snapshot = {
      protocol: "apk-lifecycle-preservation-v1",
      source: {
        repositoryId, workspaceId: `ws-${i}`, worktreeId: `worktree:${String(i).padStart(64, "0")}`,
        taskId: String(i + 1).padStart(4, "0"), branch: `preserved-${i}`,
        registrationHead: "0123456789abcdef0123456789abcdef01234567",
      },
      files: [],
    };
    const bytes = Buffer.from(`${JSON.stringify(snapshot)}\n`);
    await writeFile(join(receipts, `${createHash("sha256").update(bytes).digest("hex")}.json`), bytes, { mode: 0o600 });
  }
  const result = await listLifecycleSources(dir);
  console.log(JSON.stringify({
    receipts: 100,
    sources: result.sources.length,
    complete: result.complete,
    diagnostics: result.diagnostics,
  }, null, 2));
} finally {
  await rm(dir, { recursive: true, force: true });
}
