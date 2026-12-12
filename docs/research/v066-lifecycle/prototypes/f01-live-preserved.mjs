import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { listLifecycleSources } from "../../../../dist/core/repository/lifecycle-sources.js";

const run = promisify(execFile);
const root = await mkdtemp(join(tmpdir(), "apk-c-f01-mix-"));
try {
  await run("git", ["init", "--quiet"], { cwd: root });
  await run("git", ["config", "user.email", "b@e.test"], { cwd: root });
  await run("git", ["config", "user.name", "B"], { cwd: root });
  await writeFile(join(root, "seed"), "x");
  await run("git", ["add", "."], { cwd: root });
  await run("git", ["commit", "--quiet", "-m", "init"], { cwd: root });
  for (let i = 0; i < 8; i += 1) {
    await run("git", ["worktree", "add", "--quiet", "--detach", join(root, `.apk-workspaces/w${i}`), "HEAD"], { cwd: root });
  }
  const repositoryId = `repository:${createHash("sha256").update(root).digest("hex")}`;
  const dir = join(root, ".git", "apk-lifecycle-preservation");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  for (let i = 0; i < 24; i += 1) {
    const snapshot = { protocol: "apk-lifecycle-preservation-v1", source: { repositoryId, workspaceId: `ws-${i}`, worktreeId: `worktree:${String(i).padStart(64, "0")}`, taskId: String(i + 1).padStart(4, "0"), branch: `b-${i}`, registrationHead: "0123456789abcdef0123456789abcdef01234567" }, files: [] };
    const bytes = Buffer.from(`${JSON.stringify(snapshot)}\n`);
    await writeFile(join(dir, `${createHash("sha256").update(bytes).digest("hex")}.json`), bytes, { mode: 0o600 });
  }
  const result = await listLifecycleSources(root);
  console.log(JSON.stringify({ liveWorktrees: 8, receipts: 24, sources: result.sources.length, complete: result.complete, diagnostics: result.diagnostics }, null, 2));
} finally {
  await rm(root, { recursive: true, force: true });
}
