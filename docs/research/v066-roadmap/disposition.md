# Consolidated dispositions

Classification inputs are the [corrective audit](../../audits/2026-12-12-v066-corrective-findings/README.md),
[Research A debt register](../v066-internal/technical-debt-register.md) and
[candidate list](../v066-internal/refactoring-candidates.md), and the
[Research C classification](../v066-lifecycle/f01-f07-classification.md).
The labels refer to the [proposed work](implementation.md).
“Include” means one existing work item absorbs the finding. It does not allocate a task ID.

## Findings F01–F09

| ID | Disposition | Rationale and destination |
| --- | --- | --- |
| [F01](../../../.tasks/backlog/f01-lifecycle-source-exhaustion.md) | Fix before v0.6.6 | Archive growth disables proof within a routine repository lifetime. Authority task separates budgets and proves coverage, including mixed live/archive and exact boundaries. |
| [F02](../../../.tasks/backlog/f02-incomplete-lifecycle-writer-fencing.md) | Fix before v0.6.6 | A supported acknowledged write was lost. Publication task fences all supported writer classes or makes affected operations refuse. |
| [F03](../../../.tasks/backlog/f03-cross-source-preservation-conflicts.md) | Fix before v0.6.6 | Cleanup bypasses an already observable global conflict. Publication task checks generation-bound complete scope and refuses removals on uncertainty. |
| [F04](../../../.tasks/backlog/f04-preservation-receipt-accumulation.md) | Include in Authority | Bound inventory and per-command growth while keeping proof roots and exact-byte reuse. Defer packing and pruning. |
| [F05](../../../.tasks/backlog/f05-repository-relocation-portability.md) | Deferred | Keep and qualify the documented same-instance/path boundary in Publication. Separate explicit relocation/export after release. |
| [F06](../../../.tasks/backlog/f06-mixed-version-mutation-safety.md) | Fix before v0.6.6 | Define and enforce the boundary for new mutators and qualify a single-version operational policy in Publication. Existing binaries require retirement or process-level controls to exclude their writes. |
| [F07](../../../.tasks/backlog/f07-lifecycle-discovery-overhead.md) | Include in Authority | Command-local reuse and proof-inclusive scale checks are required. Defer broader Git batching and throughput tuning if correctness and the release envelope pass. |
| [F08](../../../.tasks/backlog/f08-historical-completion-ownership-mismatch.md) | Superseded by completed 0375 | Separate owner authority from Git attribution. Keep original candidate/evidence identity and carry replay fixtures into Foundation and 0361. |
| [F09](../../../.tasks/backlog/f09-multiline-worker-goal.md) | Separate corrective task, after v0.6.6 by default | Normalize a short multiline goal at the existing worker summary boundary. Isolated tests are cheap, and supported task-level commands provide a workaround. Coordinate with DX but keep this correction independently reviewable if pulled forward. |

## Technical debt D01–D20

| ID | Disposition | Rationale |
| --- | --- | --- |
| D01 runtime cycles | Deferred | Decomposition follows proof parity. Scope a leaf dependency change only if a release patch needs it. |
| D02 task facade breadth | Deferred | Keep the facade; extract by responsibilities in Decomposition. |
| D03 repeated lifecycle reads | Include in Authority | Share one checked snapshot per command. |
| D04 Git subprocess cost | Include in Performance | Trace and batch equivalent calls; Authority may reuse pinned facts without rewriting attribution. |
| D05 source exhaustion | Include in Authority, mandatory | Same underlying defect as F01. |
| D06 writer gaps | Include in Publication, mandatory | Same demonstrated hazard as F02. |
| D07 cross-source conflicts | Include in Publication, mandatory | Bind removal to the same completeness/conflict model as Gate. |
| D08 receipt growth | Include in Authority | Bound discovery cost; defer physical retention policy. |
| D09 path-bound identity | Deferred | Set release boundary; verified relocation is later. |
| D10 mixed versions | Include in Publication, mandatory | Actual tool/refusal tests and operational exclusion. |
| D11 monolithic tests and coverage OOM | Include in Foundation | Extract only the minimum reusable fixtures and process barriers. Defer broader split and alternative runtimes to Testing and DX. |
| D12 CLI naming friction | Include in Testing and DX | Preserve aliases. Publication adds recovery-specific reasons only. |
| D13 context size | Include in Testing and DX | Measure role packs before pruning repetition. Maintain required policy. |
| D14 distributed recovery | Include in Publication | Add intent/recovery for this boundary with typed inspection. Defer unification of unrelated recovery kinds. |
| D15 local vs merged baselines | Include in Authority | Explicit view and separate source-local lineage proof. |
| D16 workspace breadth | Deferred | Decomposition after safety fixtures; no role split as release prerequisite. |
| D17 repeated revalidation | Invalid as a defect | Revalidation at distinct trust boundaries is required. Share pure computations only with equivalent inputs. |
| D18 diagnostic inconsistency | Deferred hypothesis | Paired usability and bounded-output tests decide further work. Publication adds only necessary diagnostics. |
| D19 distributed event model | Include in Publication | Share the publication boundary for the affected writers. A generic workflow engine is deferred. |
| D20 full receipt parsing | Include in Authority | Coverage and validated snapshot reuse first. Backend choice needs additional evidence. |

## Refactor candidates R1–R9

| ID | Disposition | Rationale |
| --- | --- | --- |
| R1 command-local snapshot | Include in Authority, mandatory | Shared source/parse facts with input validation and fresh mutation check. |
| R2 batched Git | Include in Performance | Land eligible local facts reuse with Authority. Further batching requires exact proof parity and measured gain. |
| R3 contract/baseline extraction | Deferred | Decomposition via pure parser, then isolated proof seams. |
| R4 import cycle reduction | Deferred | Decomposition starts with leaf dependencies and stable exports. |
| R5 workspace split | Deferred | Decomposition only after Publication fixes and current destructive-path tests. |
| R6 recovery coordinator | Include in Publication | Model this intent and read-only recovery reasons. Defer a cross-domain coordinator. |
| R7 test fixtures and split | Include in Foundation | Common barrier/fixture for safety regressions. Defer bulk suite moves. |
| R8 context and diagnostics | Include in Testing and DX | Small read-only diagnostic changes can ship in Publication. Context packaging is measured follow-up. |
| R9 storage/index direction | Include in Authority | Preserve JSONL and receipts. Stage an index behind the same interface if evidence triggers it. |
