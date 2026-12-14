import type { TaskEvidenceRecord } from "./evidence.js";

export type HistoricalCompletionFormat =
  | "legacy/unknown"
  | "snapshot-present"
  | "evidence-unavailable";

/**
 * Inspect representation only. A snapshot can exist on an invalid or
 * inconsistent completion; only the historical Gate may return proof.
 */
export function historicalCompletionFormats(
  doneTaskIds: readonly string[],
  records: readonly TaskEvidenceRecord[],
  complete: boolean,
): ReadonlyMap<string, HistoricalCompletionFormat> {
  const withSnapshot = new Set(complete ? records
    .filter((record) => record.type === "completion"
      && record.subject.taskId === record.taskId
      && record.completionTimeSnapshot !== undefined)
    .map((record) => record.taskId) : []);
  return new Map(doneTaskIds.map((id) => [
    id,
    !complete ? "evidence-unavailable" : withSnapshot.has(id) ? "snapshot-present" : "legacy/unknown",
  ]));
}
