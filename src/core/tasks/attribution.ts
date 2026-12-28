import type { TaskScopeAttribution } from "./index.js";

// The DAG, ownership checks and persisted replay use the same technical bounds.
export const MAX_TASK_ATTRIBUTION_COMMITS = 128;
export const MAX_TASK_ATTRIBUTION_FILES = 512;

// Only renderers may consume this projection. Keep every proof array intact.
const MAX_DISPLAY_COMMITS = 16;
const MAX_DISPLAY_FILES = 128;

export function renderScopeAttribution(scope?: TaskScopeAttribution): string[] {
  if (!scope) return [];
  const lines = [`Scope attribution: baseline=${scope.baselineId} lineage=${scope.lineageStatus}`];
  const rows = [...scope.excludedCommits, ...(scope.mergeCommits ?? [])];
  const totalFiles = rows.reduce((sum, row) => sum + row.files.length, 0);
  const short = (sha: string) => sha.slice(0, 12);
  const label = scope.lineageStatus === "attributed" ? "excluded" : "observed";
  let shown = 0;
  let filesShown = 0;
  for (const row of rows) {
    if (shown === MAX_DISPLAY_COMMITS || filesShown === MAX_DISPLAY_FILES) break;
    const files = row.files.slice(0, MAX_DISPLAY_FILES - filesShown);
    const description = "taskId" in row
      ? `${label} commit ${short(row.sha)} task=${row.taskId} kind=${row.kind}`
      : `merge ${short(row.sha)} parents=${row.parents.map(short).join(",")} inherited-from=${row.inheritedFrom.map(short).join(",") || "none"}`;
    lines.push(`  - ${description} files=${files.join(",") || "none"}`);
    filesShown += files.length;
    shown++;
  }
  if (rows.length) {
    const truncated = shown < rows.length || filesShown < totalFiles;
    lines.push(`  Attribution display: ${shown}/${rows.length} commits, ${filesShown}/${totalFiles} file entries, truncated=${truncated}`);
  }
  return lines;
}
