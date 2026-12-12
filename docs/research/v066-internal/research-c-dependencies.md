# Dependencies and questions for Research C

Research C owns the storage/concurrency/performance architecture decision. This
report supplies internal causes and constraints; it does not choose a storage
technology.

## Mapping

| Finding | Internal causes identified here | What C must decide |
| --- | --- | --- |
| F01 source exhaustion | one `MAX_LIFECYCLE_WORKTREES=32` for live + preserved sources; no task/source index; all-or-nothing 32-receipt enumeration | index/scoped selection/consolidation or an explicit bounded recovery path |
| F02 writer fence | cleanup deletes a checkout under a per-task lock; review/decision/record/registration/post-terminal run-log writers do not share it | checkout-scoped admission model, lock order, writer inventory, external-writer boundary |
| F03 cross-source conflicts | preservation validates primary+selected only; global reader later merges other sources/receipts | source-local vs global authority/conflict validation and post-removal proof |
| F04 receipt accumulation | content-addressed reuse but no supersession/retention; every changed cleanup can add a receipt | retention/index/consolidation without deleting provenance |
| F05 relocation | repository identity = hash(primary path); receipt refused after move | stable identity or explicit verified export/import |
| F06 mixed-version | old binaries do not take the fence or publish receipts; no storage-version handshake | enforceable marker/refusal vs operator-only boundary |
| F07 read cost | full receipt/journal revalidation and parsing on every discovery; no index/scoped reader | index/segments/scoped reader/command-local snapshot and cache invalidation |

## Questions C must answer

1. Can a source-preserving index avoid reading every preserved journal while
   retaining independent baseline chains and exact provenance?
2. What is the stable repository identity if the primary path changes? What
   migration/export operation is safe and verifiable?
3. What checkout-scoped admission primitive covers all supported writers
   without serializing independent workspaces or holding a lock across checks?
4. How should source-local preservation validation and global conflict
   validation be separated so removal cannot destroy the only authority?
5. Can receipts be consolidated/superseded without deleting bytes or rewriting
   historical provenance?
6. What can actually be enforced against old binaries? What must remain an
   operator boundary?
7. What cache/index invalidation rule prevents a stale verdict before a
   destructive operation?
8. Which read paths can share one command-local snapshot without changing
   authority semantics?
9. What migration phases preserve backward read compatibility and dist parity?
10. Which alternatives fail the correctness/provenance constraints outright?

## Constraints supplied to C

- No global cache may authorize a destructive operation.
- Independent claim/epoch chains must not be flattened.
- Preserved bytes and source binding must remain verifiable.
- External writers remain outside OS-level containment claims.
- Fail-closed behavior on malformed/ambiguous history is mandatory.
- The existing task/evidence/review/approval semantics must not be weakened.
- Any solution must be testable with disposable fixtures and real crash/race
  injection where applicable.

## Internal candidates compatible with multiple C directions

- R1 command-local lifecycle snapshot.
- R2 batched Git attribution.
- R4/R3/R5 module seams.
- R7 test fixture library.
These reduce duplicated reads/coupling without committing to a storage engine.
