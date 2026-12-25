import { lstat, readdir, rm } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";

const prefix = `apk-source-tests-${Buffer.from(hostname()).toString("base64url")}-`;
export const workspacePrefix = `${prefix}${process.pid}-`;

// Never infer abandonment from mtime alone. Old unlabelled directories,
// other hosts and inaccessible processes do not provide enough evidence.
export async function removeStaleWorkspaces(cache, probe = process.kill) {
  for (const name of await readdir(cache)) {
    if (!name.startsWith(prefix)) continue;
    const match = /^([1-9]\d*)-[a-zA-Z0-9]{6}$/.exec(name.slice(prefix.length));
    if (!match) continue;
    const path = join(cache, name);
    const info = await lstat(path).catch(() => undefined);
    if (!info?.isDirectory() || Date.now() - info.mtimeMs < 86_400_000) continue;
    try {
      probe(Number(match[1]), 0);
    } catch (error) {
      if (error.code !== "ESRCH") continue;
      await rm(path, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}
