import {
  LIFECYCLE_WORKTREE_WARNING,
  MAX_LIFECYCLE_RECOVERY_WORKTREES,
  MAX_LIFECYCLE_WORKTREES,
} from "../repository/lifecycle-sources.js";
import {
  classifyLifecycleRemoval,
  readLifecycleRemovalIntent,
  type LifecycleRemovalState,
} from "../repository/lifecycle-removal.js";

type Pending = LifecycleRemovalState | "unreadable" | "unknown" | null;

export async function pendingCleanup(commonDir: string | undefined): Promise<Pending> {
  if (!commonDir) return "unknown";
  try {
    const intent = await readLifecycleRemovalIntent(commonDir);
    return intent ? (await classifyLifecycleRemoval(intent)).state : null;
  } catch {
    // Avoid exposing journal contents, user-controlled identifiers or local paths.
    return "unreadable";
  }
}

/** Observed Git capacity only. No task eligibility or cleanup permission is inferred. */
export function projectCapacity(
  registrations: readonly { bare?: boolean; prunable?: string }[] | undefined,
  managedRecords: number,
  proved: number,
  pending: Pending,
) {
  const operatingLimit = MAX_LIFECYCLE_WORKTREES;
  const recoveryLimit = MAX_LIFECYCLE_RECOVERY_WORKTREES;
  const live = registrations?.filter(entry => !entry.bare && !entry.prunable).length || null;
  const prunable = registrations?.filter(entry => entry.prunable).length ?? null;
  const state = live === null ? "unknown"
    : live > recoveryLimit ? "over-recovery-limit"
    : live > operatingLimit ? "recovery-only"
    : live === operatingLimit ? "full"
    : live >= LIFECYCLE_WORKTREE_WARNING ? "near-limit"
    : "below-limit";
  let next: string;
  if (pending === "unreadable" || pending === "native-unverifiable") {
    next = "Retain the pending intent and receipt. Inspect the original removal before any further cleanup.";
  } else if (live === null || pending === "unknown") {
    next = "Resolve incomplete or conflicting inventory before planning cleanup.";
  } else if (live > recoveryLimit) {
    next = "Reduce live registrations through their owning workflows before APK recovery.";
  } else if (pending === "native-running") {
    next = "Wait for the pending removal to finish, then refresh inventory.";
  } else if (pending) {
    next = "Check apk workspaces list for the pending removal. Other cleanups must wait.";
  } else if (live >= operatingLimit && proved > 0) {
    next = "Preview apk workspaces cleanup --at-capacity --target <local-branch> from the primary checkout. Batch removal requires authorization.";
  } else if (live >= LIFECYCLE_WORKTREE_WARNING && proved > 0) {
    next = "Inspect apk workspaces list and preview an integrated workspace with apk workspaces cleanup <id>.";
  } else if (live >= LIFECYCLE_WORKTREE_WARNING) {
    next = "No proved managed registrations. Inspect the live worktrees with their owners.";
  } else if (prunable) {
    next = "Inspect prunable registrations with their owners. They consume no live slots.";
  } else {
    next = "No capacity action needed.";
  }
  return {
    state, live, operatingLimit, recoveryLimit,
    remaining: live === null ? null : Math.max(0, operatingLimit - live),
    prunable, managedRecords, provedManaged: proved, pendingCleanup: pending, next,
  };
}
