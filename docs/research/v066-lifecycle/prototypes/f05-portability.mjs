import { createHash } from "node:crypto";
import { cp, mkdtemp, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { listLifecycleSources } from "../../../../dist/core/repository/lifecycle-sources.js";

const run = promisify(execFile);
const root = await mkdtemp(join(tmpdir(), "apk-c-f05-"));
const moved = `${root}-moved`;
const clone = `${root}-clone`;
const makeReceipt = async (repo) => {
  const repositoryId = `repository:${createHash("sha256").update(repo).digest("hex")}`;
  const dir = join(repo, ".git", "apk-lifecycle-preservation");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const snapshot = {
    protocol: "apk-lifecycle-preservation-v1",
    source: { repositoryId, workspaceId: "ws-f05", worktreeId: `worktree:${"a".repeat(64)}`, taskId: "0001", branch: "f05", registrationHead: "0123456789abcdef0123456789abcdef01234567" },
    files: [],
  };
  const bytes = Buffer.from(`${JSON.stringify(snapshot)}\n`);
  await writeFile(join(dir, `${createHash("sha256").update(bytes).digest("hex")}.json`), bytes, { mode: 0o600 });
};
try {
  await run("git", ["init", "--quiet"], { cwd: root });
  await makeReceipt(root);
  const before = await listLifecycleSources(root);
  await rename(root, moved);
  const afterMove = await listLifecycleSources(moved);
  await run("git", ["clone", "--quiet", "--no-hardlinks", moved, clone]);
  await makeReceipt(clone); // deliberately re-bind a receipt to the clone's path
  const cloneResult = await listLifecycleSources(clone);
  // Copy the original receipt into the clone without rebinding.
  await cp(join(moved, ".git", "apk-lifecycle-preservation"), join(clone, ".git", "apk-lifecycle-preservation"), { recursive: true, force: true });
  const foreignCopy = await listLifecycleSources(clone);
  console.log(JSON.stringify({
    before: { complete: before.complete, sources: before.sources.length },
    afterMove: { complete: afterMove.complete, sources: afterMove.sources.length, diagnostics: afterMove.diagnostics },
    clone: { complete: cloneResult.complete, sources: cloneResult.sources.length, diagnostics: cloneResult.diagnostics },
    foreignCopy: { complete: foreignCopy.complete, sources: foreignCopy.sources.length, diagnostics: foreignCopy.diagnostics },
  }, null, 2));
} finally {
  await rm(root, { recursive: true, force: true });
  await rm(moved, { recursive: true, force: true });
  await rm(clone, { recursive: true, force: true });
}
