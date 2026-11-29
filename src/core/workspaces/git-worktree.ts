export interface GitWorktreeEntry {
  path: string;
  head?: string;
  branch?: string;
  detached: boolean;
  bare?: boolean;
  locked?: string;
  prunable?: string;
}

export function parseGitWorktreePorcelain(output: string, nulDelimited: boolean): GitWorktreeEntry[] {
  const fields = nulDelimited ? output.split("\0") : output.split(/\r?\n/);
  const entries: GitWorktreeEntry[] = [];
  let current: Partial<GitWorktreeEntry> | undefined;
  const push = (): void => {
    if (current?.path) {
      entries.push({
        path: current.path,
        ...(current.head ? { head: current.head } : {}),
        ...(current.branch ? { branch: current.branch } : {}),
        detached: current.detached ?? false,
        ...(current.bare ? { bare: true } : {}),
        ...(current.locked ? { locked: current.locked } : {}),
        ...(current.prunable ? { prunable: current.prunable } : {}),
      });
    }
    current = undefined;
  };
  for (const raw of fields) {
    const line = nulDelimited ? raw : raw.trim();
    if (!line) {
      if (nulDelimited) push();
      continue;
    }
    if (line.startsWith("worktree ")) {
      push();
      const rawPath = line.slice("worktree ".length);
      current = { path: nulDelimited ? rawPath : rawPath.trim() };
    } else if (line.startsWith("HEAD ") && current) {
      current.head = line.slice("HEAD ".length).trim();
    } else if (line.startsWith("branch ") && current) {
      current.branch = line.slice("branch ".length).trim();
    } else if (line === "detached" && current) {
      current.detached = true;
    } else if (line === "bare" && current) {
      current.bare = true;
    } else if (line.startsWith("locked") && current) {
      current.locked = line.slice("locked".length).trim() || "locked";
    } else if (line.startsWith("prunable") && current) {
      current.prunable = line.slice("prunable".length).trim() || "prunable";
    }
  }
  push();
  return entries;
}
