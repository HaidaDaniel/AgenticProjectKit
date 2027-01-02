# A single repair after ten rejected candidates

[Contract](../../.tasks/0538-authorize-one-repair-after-review-exhaustion.md) ·
[Diagnosis](../handoff/review-continuation.md) ·
[Decision](../decisions.md#adr-0184---bind-one-post-exhaustion-review-to-one-repaired-commit) ·
[Procedure](../task-system.md#one-repair-after-ten-objections)

## Decision for Orchestrator 0253

**Hold the live claim.** Synthetic qualification establishes a route for
a compatible writer and readers before 0265. It does not establish that
the live coordinator, dependency checks or recovery readers can all use
that route. The consumer still pins APK 0.6.6 at
`773b69aee32ba1882299dcc8db797da3dbfa6eaa`. A tag with the same version
identifies different bytes. The pinned executable cannot attest the
continuation. Keep 0254 blocked. No consumer file, pin, checkout or
journal was changed.

A read-only inspection found the original active linked checkout in
review. The stage card is still todo. The historical claim has five
owner handoffs, three recordings of the same two-pass authorization,
ten rejected commits and a prior implementation activation without a
terminal result under a previous owner. Confirm process settlement
separately. Do not claim stage or transfer ownership. The tenth review
identified a stop after worker exit with input still pending. A manual
review could reuse an obsolete file seal if the reader retires too early.

Before any live write, require all of the following.

- Obtain separate authority in the consumer. Establish exclusive access
  to the common Git directory. Preserve the original checkout, history,
  pins, lock, binaries and private evidence. Verify all prior workers
  and verification processes have stopped, including the unmatched run.
- On an authorized offline copy, qualify a single exact APK installation
  from the main development line. Record its immutable source SHA, archive
  integrity, installed file comparison and content identity. Rehearse
  every operation below and all required adapter reads, dependent gates,
  normal recovery and post-completion replay. No permanent fork or pin
  change is part of 0538. If an old client must read or write the shared
  evidence journal, stop before authorization.
- Refresh the read-only plan in the original checkout. Compare owner,
  checkout, contract, baseline, last rejected commit and review evidence,
  count, grant history and build with the reviewed observations. Require
  a new explicit authorization from the human project owner covering
  that plan. Approval to develop APK does not authorize this operation.
- Reproduce the real pending-input defect with a failing behavioral test.
  Stop automatic effects immediately. Drain or account for buffered input,
  invalidate stale seals and keep manual review closed until reconciliation.
  Commit one direct repair and run the entire real contract, including
  the required race-enabled check. Obtain a new independent pass. Recheck
  gate, completion, lifecycle commit, receipt and dependency admission.
  A failed attempt or disputed record leaves the claim blocked.

## Synthetic evidence

Run from an admitted source checkout with the exact Git object available,
Node 22.24.0, pnpm 12.31.0 and its populated offline cache.

```sh
node scripts/review-continuation.mjs --legacy-commit 773b69aee32ba1882299dcc8db797da3dbfa6eaa --cli ./dist/cli/index.js
```

[The fixture](../../scripts/review-continuation.mjs) creates a disposable
Git repository under kit scratch and a real linked checkout. It installs
the predecessor offline from the pinned Git archive and compares the
manifest and all distribution files with that commit. The synthetic test
uses the current built CLI for the continuation. The script prints the
loaded content identity, reviewed commit, lifecycle tip and evidence IDs
for each run. These identities are local to the disposable repository.
The source tests include independent current-build cycles covering
a pass, failure, request for changes and a lost failed repair result.

| Observation | Result |
|---|---|
| Exact legacy install | 125 manifest and distribution files matched. |
| Active history | Five release and claim handoffs, an earlier open implementation, ten independently rejected verified commits and three recordings of the allowance for nine and ten. Both the eleventh ordinary issuance and completion refused. |
| Behavior | A syntax check passed while the late-stop check failed. The repair accounted for pending input and invalidated the old seal. The behavioral check then passed. This model does not exercise live Go concurrency. |
| Preflight | Losing an older grant, the earlier open worker or a settled repair session prevented activation. An ineligible ninth grant, a grant tied to the wrong commit, a substituted worker output, a changed verification actor and a conflicting failure terminal were refused. |
| Authorization | Wrong actor, owner, digest, build and incomplete flags refused. Concurrent authorization admitted one decision. Completion and ordinary grants stayed closed. |
| Repair | The budgeted preview and guarded issuance agreed on the inferred role and returned one reserved run. Unchanged output and a mismatched commit ID refused. The original check gave no credit for the new SHA. Only a fresh successful verification run admitted review. An unavailable optional manual check neither blocked nor credited the repair, and its external recording was refused. A failed run that left the tree dirty could be rerun after cleanup on the same commit. A substituted command, duplicate result or contradictory audit blocked admission. |
| Verdict | Owner, previous owner and extra standalone preparation refused. Two competing issuances produced one activated package. Both `status --detail` and `attention` directed recovery of that reservation. Both result entrypoints refused drift. After restoring the identical candidate, racing submissions recorded one verdict. |
| Replay | The ten objections stayed intact. One resolving pass covered the new SHA. Gate and receipt agreed after the lifecycle commit and a later file-only verification. Gate evidence replayed after unrelated history and integration into the disposable primary checkout with the source retained. |
| Rollback | Legacy gate rejected the new evidence type at authorization, fix issuance, repair, verification, review issuance, verdict and completion. Legacy review issuance also failed throughout. Legacy policy inspection still succeeded. |

The [source controls](../../src/core/tasks/task.test.ts) exercise failed
verification, frontier exhaustion, negative results, duplicate and missing
records, actor substitution and completion integrity. Preflight also checks
the actual worker handoff and reconciles ownership transitions with the
run log. Removing a claim and its release leaves a detectable gap.
The fix and review audits bind the submitted reports before completion. An extra verification run without check rows,
including a file-only check after objection ten, prevents authorization.
A later diagnostic with its own run ID after completion preserves proof.
A critical task with
a lost authorization suffix refuses ordinary acceptance, even before
the repair starts. A failed verification cannot disappear from a later
successful run's history. The resolving verdict must retain independent
assurance and match the resource recorded at issuance. A surviving failure
audit prevents a second result even if the failed repair evidence is
lost along with the reservation and worker session. A conflicting result for the reserved run invalidates replay even
when appended after completion. A reservation with
no proven activation blocks. With a proven activation, a lost reply is
recoverable by its existing run ID. Reissuing another run is never recovery.

Before activation, rollback means retaining the untouched legacy history.
After activation, use the exact compatible build and preserve every record.
The shared journal affects readers of other tasks as well. A successful
policy query on the old client gives no assurance about gate compatibility.
Never truncate the journal, remove an objection or substitute an older
binary for a failed verification. Migration 0265 retains its own admission
and rollback requirements.
