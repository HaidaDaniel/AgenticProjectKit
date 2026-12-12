# Accepted v0.6.6 implementation scope

The operator accepted the architecture in Research D checkpoint `467ad44`.
This record incorporates the explicit implementation decisions provided after
that checkpoint. The reviewed Research D files remain the original proposal
and evidence.

| Contract | Mandatory release scope |
| --- | --- |
| [0376 Regression foundation](../../../.tasks/0376-establish-v066-lifecycle-regression-foundation.md) | Disposable proof and race oracles plus the F08 regression set |
| [0377 Complete bounded history](../../../.tasks/0377-read-complete-resource-bounded-lifecycle-histories.md) | F01, joint F04/F07 architecture, one validated command-local view |
| [0378 Publication and removal](../../../.tasks/0378-fence-lifecycle-publication-and-settle-workspace-removal.md) | F02/F03, durable intent and recovery, qualified F06 boundary |
| [0379 Multiline worker goal](../../../.tasks/0379-normalize-multiline-goals-in-worker-packages.md) | Separate mandatory F09 correction |

JSONL journals and preservation receipts retain authority. Base any
persistent index and backend choice on measured end-to-end read and Gate
behavior. The 100 archived sources and eight live worktrees fixture is a
minimum, within declared byte limits. Add defensively bounded 256- and
1,000-source stress runs with controlled total bytes and an optional 5,000-
source exploratory case. Source count 100 is neither a format ceiling nor a
replacement for coverage checks, pagination or read-amplification control.

## Refactoring boundary

| When | Scope |
| --- | --- |
| Mandatory before v0.6.6 | R7 focused disposable fixtures and barriers (0376); R1 checked in-command reuse and R9 source coverage/storage boundary (0377); R6 durable cleanup intent and read-only recovery outcomes (0378); the F09 producer correction (0379). |
| Directly needed by the architecture | Unify redundant reads and source validation behind one explicit view; keep local attribution separate from merged proof. Apply the R2 equivalent in-command Git reuse needed to meet the performance envelope. Route all relevant writers, preservation and cleanup through common admission/publication checks. Extract the R3–R5 leaf types, pure helpers or dependencies required to enforce these seams and prevent new cycles; preserve public contracts. R8 contributes actionable recovery diagnostics at the new guard. |
| Safe to defer | General Git batching and new cache strategy; an unproven persistent backend; broad facade/workspace decomposition and cycle cleanup outside the changed seams; generalized recovery, broad fixture moves, context-pack redesign and agent workflow infrastructure; packing, pruning and explicit relocation. |

This approval authorizes the four task contracts and their implementation.
Task 0361 still requires an independently approved amendment digest, exact-SHA
hosted Quality CI and separate publication authorization.
