# Inspect a checkout after interruption

Start with the reviewed APK build and the original Git common directory.
Keep all writers paused while identifying the operation. Preserve local
changes, ignored journals, receipts, locks, registrations and all linked
checkouts. Use one compatible writer build across the common directory.
A new boot, an empty process list or a clean Git status alone cannot show
which effects completed.

## Read before retrying

From a surviving, trusted checkout, substitute the real task ID for 0042.
Use the same installed CLI for each observation.

```sh
git rev-parse --show-toplevel --git-common-dir HEAD
git worktree list --porcelain
git --no-optional-locks status --short --branch
apk workspaces inventory --json
apk workspaces list
apk status --json
apk attention --json
apk task lock status --kind task --json
apk task lock status --kind evidence --json
apk task timeline 0042 --json
apk task provenance 0042 --json
apk task gate 0042 --json
```

Repeat the task checks in the issuing checkout if it is accessible and
trusted. Treat missing or changing input, diagnostics, an incomplete
inventory, a blocked gate or an uncertain owner as a reason to stop the
affected operation. Check capacity before opening another workspace.
Match the task, owner, run and resource IDs, branch, HEAD, workspace marker,
registration and recorded baseline. A managed prepare can already have
claimed the task. Reuse its exact binding and returned directory. Never
start a second claim or allocate another branch to bypass a partial result.
Check a pending creation against the original intent before any retry.

## Distinguish the interruption

* **Cleanup.** Read the [phase rules](../task-system.md#lifecycle-writer-compatibility-and-interrupted-workspace-cleanup).
  In `sealed`, the original journals are authoritative. In `preserved`,
  readers use the verified receipt. Retain both sources. Wait for
  `native-running`. For `native-unverifiable`, including a boot or PID
  namespace mismatch, retain the checkout, reservation, intent and
  receipt indefinitely if quiescence cannot be proved. There is no
  supported destructive recovery. Never edit a witness, kill a saved
  PID, prune a registration, force a lock or use a new directory at the
  old path to simulate success. For a proven `native-interrupted` state
  the original generation, seal, receipt, registration and residue must
  still pass the native protocol. A rollback before native deletion also
  requires APK's live-source checks. Escalate unresolved cases with the
  operation identity and redacted observations.
* **Verification.** Check the [interrupted-run procedure](verification-timeout-recovery.md).
  Planning and timeline leave runs unsettled. Wait for a live guardian.
  An unknown process identity requires investigation. For a provably dead
  run, the authorized owner uses real verification for settlement.
  After a confirmed local reboot, the original owner can use the
  [single-run procedure](verification-timeout-recovery.md#confirm-a-local-linux-reboot)
  on supported Linux hosts. For a disputed handoff inspect the
  [first epoch constraints](verification-timeout-recovery.md#first-epoch-after-handoff-drift)
  before changing the baseline. Preserve every receipt and verify again.
  When planning is available, run `apk task verify 0042 --owner agent-a --profile all --plan --resume --json`
  with the actual owner, then repeat with `--expect-plan <plan-id>`
  replacing `--plan` and omit `--json`. Keep `--resume` and the same
  profile. Replan on drift. Only current passes can be reused.
* **Implementation or review.** Compare the diff to the recorded baseline.
  Preserve unrelated edits. Find the last submitted result in provenance
  before issuing a package. Commit scoped changes before verification.
  Resolve missing checks or review on that candidate, require Gate, then
  use owner completion and a separate card-only commit. Retain the
  original candidate SHA.

After authorized integration verify that a clean named target contains
both the reviewed candidate and the completion tip, and check the actual
merged content. From the primary checkout use `apk workspaces cleanup <id> --target <local-branch>`
only as a preview. Supply the verified integration target explicitly. The
primary checkout can be on a different branch, such as main when this
campaign integrates to stage. Removal and branch retirement require separate
authorization and fresh checks. This inspection gives neither.

With a pending removal, read `pending.state`, its receipt and the sealed
digest before acting. Keep the named integration checkout available.
A changed target, unresolved merge, replaced registration or missing
evidence requires inspection. Keep older intents without a retention
witness. Before native removal, `--apply --rollback` requires proof that
the checkout, registration and original lifecycle bytes remain intact.
Once native removal starts, retain legacy or unverifiable attempts for
inspection. Never launch another native attempt to clear a fence.

Inventory warns at 28 live worktrees and ordinary capacity is full at 32.
At 33 through 128, use bounded recovery inspection and separately authorized
cleanup. Above 128, stop and inspect manually. No count authorizes deletion.

## Recover capacity in one batch

At 32 through 128 live registrations, run the following in the primary
checkout with the actual clean integration branch in place of `stage`.

```sh
apk workspaces cleanup --at-capacity --target stage --json
```

With prior authorization to retire old workspaces and no outstanding use,
an agent automatically adds `--apply` when capacity blocks work. This
performs its own preview for each removal. Without that authority, stop
at the read-only projection. Keep reservations and Git locks on work in
use. Inspect every hold. A shell, editor or external process may be
invisible to APK. Never move aside ignored files to make a preview pass.

The batch aims for 24 live worktrees. It considers APK-owned workspaces
at least 24 hours past both creation and the last commit, oldest first.
Only a verified completion on the named target with preserved lifecycle
evidence qualifies. An interruption or changed registration stops the pass.
Read the remaining inventory and any pending intent before resuming.
After successful recovery, refresh the plan before preparing a workspace.
If a command may have started, reconcile its recorded effects first.

Use `--local-reboot` only for a trusted continuous Linux history on this
machine. Exclude shared, restored, migrated and cloned histories.
It can establish the end of already terminal checks from a previous boot
with the local system journal and original receipts. It cannot settle
an open run, replace verification or resolve a pending Git operation.

## Test boundary

The 0429 Linux test induces a native cleanup error in a disposable project
and substitutes a different boot ID in that fixture. Two new CLI readers
report `native-unverifiable`. The test compares the directory generation,
a surviving file, Git registration, tip, records, reservation, intent and
receipt, including after a refused retry. It skips root and non-Linux
hosts. The [earlier permission trials](../research/v067-removal-baseline.md)
cover a known stopped process. Neither test cuts power or establishes
write durability, filesystem repair or recovery on a different host.
Keep physical interruption trials and the 0415 experiment separate.

## Returning to a paused task

Inspect the paused task's provenance and gate before reclaim. A mixed
completion identifies another task's terminal commit with extra changes.
Keep the original branch and journals. Inspect the complete diff and
follow [card-only recovery](dag-integration-recovery.md#mixed-completion-during-a-pause)
with operator approval. Settle unresolved conflicts first.

## Prove a restored progress note at completion

If verification and review pass but Gate reports different handoff
fingerprints, retain the journals and inspect each block, release and
claim. A new epoch by itself cannot prove ownership. One narrow recovery
applies when all of the following conditions hold.

- One owner kept the same material contract throughout. Independent review
  is mandatory and the contract permits `docs/progress.md`.
- Every snapshot has a complete Git inventory without diagnostics. The
  block had no material edits. Only the progress file was dirty at
  release and reclaim, with the same recorded fingerprint at both. The
  handoff HEAD stayed fixed through the first conservative epoch.
- The original regular, non-executable UTF-8 file received a single
  insertion of complete lines. Every original byte is retained.
- The first epoch carries every affected path. The Git history from the
  original claim through the candidate is complete, bounded and linear.

Compare the preserved note to the file at the block commit. After the
last claim and epoch, commit the exact recorded version by itself, clearly
identifying the historical snapshot in the commit message. In a separate
commit restore current progress and preserve the facts of the interruption.
Keep every commit. A second matching snapshot makes the proof ambiguous.

For this recovery a commit changes candidate identity even if file contents
return to a previous state. Verify all checks on the final commit, have a
separate reviewer inspect
the complete range including the note, then require the owner gate and
completion. Commit the lifecycle change separately. Recheck the historical
gate after integration. A missing or altered snapshot, an additional
discrepancy or an owner change requires investigation. Never modify the
audit trail or infer a pass from the existence of a snapshot.
