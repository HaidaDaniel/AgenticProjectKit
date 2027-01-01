# F05 blocks new work after a repository move

**2027-01-01 · P1 for affected repositories · APK v0.6.14**

The [original finding](2026-12-12-v066-corrective-findings/README.md#f05--repository-relocation-and-historical-data-portability)
covered historical proof. A single rejected receipt also prevents an unrelated
new task from running its verification commands. The data survived both tests.
The failure affects availability and the ability to establish ownership.

## Reproduction

The Image Agent report described a complete move between Ubuntu hosts with a
different absolute root. These results come from disposable Linux repositories.
No consumer files or private paths were used. The CLI and sources on stage at
`614209df52f2f73b3655cb1c4d7af24f66e7aedf` matched the pinned release
`aa78143ffb026042a0827e400c3bb5d463497039` (`git diff --exit-code` on
`dist` and `src`). Git was 2.43.0 and Node was 26.15.0.

1. Initialize Git and APK. Prepare three separate low-risk task workspaces in
   sequence. In each, commit a file, run a real file-existence check through
   `task verify`, run `done`, commit the card separately, fast-forward the
   primary branch and use APK cleanup to preserve the completed history.
2. Prepare 29 more tasks on distinct branches. Leave an uncommitted file in
   one checkout. Add two native linked trees under the root. Count the
   primary too. Collect `workspaces inventory --json`, receipt SHA-256 values
   and `task gate` for each completed task.
3. Rename the entire root with all Git and ignored state. Run
   `git worktree repair "$PWD"/.apk-workspaces/*` from the new primary.
   Repeat the observations and run `doctor`.
4. Create and claim an independent task in the primary. Commit its allowed
   file, then run `task verify`, `review --reviewer observer --prompt` and
   `task gate`. No review result is submitted.
5. Return the fixture to its exact original root, repair the native links
   again, recheck the inventory and historical gates and retry only the new
   task's verification and gate. Repeat at small scale with one completed
   task, one open managed workspace and the primary.

| Full fixture | Original | Moved and repaired | Returned and repaired |
| --- | --- | --- | --- |
| Live / prunable | 32 / 0 | 32 / 0 | 32 / 0 |
| Managed records / proved | 29 / 29 | 29 / 0 | 29 / 29 |
| Preserved receipt files | 3 | 3 unchanged | 3 unchanged |
| Historical Gate passes | 3 | 0 | 3, same evidence IDs |
| Task 0033 | Absent | Claim succeeds, verify and review preparation exit 1, Gate blocked | Same candidate passes verification and Gate |

At the moved path `doctor` reported zero failures and seven warnings.
Verification marked the required command `not-run`. The candidate ID remained
`candidate:3630d54cf43570c7083fa0056b3dda6fcea416f8c5d269280d168c46f9732428`.
The two-tree test produced the same historical and new verification failure
and recovery. Both tests changed the path on one machine. Cross-host restore
and migration at the destination still need qualification.

## Why Git repair cannot fix F05

- `src/core/workspaces/index.ts` hashes the real primary and workspace paths
  for different IDs. `detectRepositoryRelocation` infers an old root from
  a record. It can truncate nested paths at the first `.apk-workspaces`
  component, as observed in the small fixture. Treat that text as a hint.
- `src/core/workspaces/reservations.ts` separately binds the real Git common
  directory and the reserving checkout. Rebinding workspace records alone
  leaves task and branch reservations inconsistent.
- `src/core/repository/lifecycle-preservation.ts` compares a receipt's original
  repository ID with the hash of the parent of the canonical `.git`.
  A mismatch produces `Preserved lifecycle receipt belongs to another repository identity.`
  The reader reports incomplete discovery through `lifecycle-sources.ts`.
- The attribution scan in `src/core/tasks/index.ts` cannot rule out conflicting
  history. `review.ts` rejects the ambiguous candidate and `gate.ts` rejects
  incomplete evidence and baselines. This is the intended protection against
  ignoring a missing authority.

## Migration design to qualify

Follow [Research C](../research/v066-lifecycle/repository-identity-and-portability.md).
A preview should reconstruct the old layout from bounded records without
dereferencing arbitrary old paths. Compare it with the repaired native
inventory and independently trusted backup or source evidence. A remote,
shared history or a self-reported path cannot establish exclusive ownership.
A byte-identical copy cannot establish that its source stopped writing.
Document what the owner must validate offline, including for a legacy backup
without a pre-move export. Report gaps and leave ambiguous cases untouched.

Bind owner approval to an exact source inventory, destination and plan digest.
Keep an immutable record of origin for each admitted receipt. A blanket list
of accepted old repository IDs would also admit unrelated receipts. Preserve
the original bytes and publish only verified mappings and current bindings.
Revalidate under writer exclusion, persist recovery intent before the first
change and refuse mixed generations. Make retry idempotent and guard rollback
against subsequent work. Require the same historical evidence selection.

## Current recovery boundary

Follow [backup and restore](../task-system.md#repository-relocation-backup-and-restore).
Stop writers and preserve the complete current state including ignored files,
all linked trees and the Git common directory. The supported location for
existing history in v0.6.14 is its original absolute path. Avoid overwriting
any surviving copy. Keep receipts, reservations and the writer marker intact.
The [32-tree limit](../task-system.md#live-worktree-bound) separately prevents
creating a 33rd workspace. Freeing a slot cannot repair a receipt mismatch.
