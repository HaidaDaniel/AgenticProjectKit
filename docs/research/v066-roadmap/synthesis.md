# Evidence synthesis

Research A profiled APK at the lifecycle checkpoint, mapped the runtime import
cycles and identified work done repeatedly inside one invocation. Research B
compared external mechanisms and set a local-first boundary. Research C
reproduced the ownership-window and visibility failures on disposable
repositories and separated whole-command measurements from storage kernels.
0375 subsequently corrected an independent completion-ownership bug.

| Question | Synthesis and evidence strength |
| --- | --- |
| What is failing? | F01 exhausts combined live/archive discovery and a separate receipt inventory cap. At 31 receipts plus primary, admission can still complete. At 32 it becomes incomplete and at 33 it can discard the preserved list. C also observed 100 receipts returning incomplete with one source, and a mixed live/archive exhaustion case. F02 lost ten acknowledged registrations in C's supported-writer race. F03 cleanup bypassed a globally detectable conflict. These are reproduced defects, beyond the source-derived warnings in A and B. |
| What did F03 change? | The same global Gate conflict was observable **before and after** removal. The defect is cleanup authorizing a narrower source set than Gate. Avoid attributing the conflict itself to removal. |
| Is the bound an apparent speedup? | C's instrumented CLI sometimes performed fewer Git calls at 32/33 extra worktrees as work was skipped. A's slower 211-task sweep and C's 32-task sweep are different workloads. Match task set, authority coverage and verdicts before interpreting latency. |
| Does indexing solve everything? | A isolates Git discovery and journal parsing as distinct costs. C's 100-source task projection favored SQLite authority for lookup (~2.24 ms in the final series), while final medians for a JSONL scan, offset sidecar and SQLite sidecar were 31.33, 13.79 and 15.26 ms. The sidecar comparison retained source and row membership. These are kernels, with different write durability, and prove neither full Gate speed nor a backend choice. A command-local snapshot removes redundant reads but cannot make an incomplete catalog authoritative. |
| How far should coordination extend? | A's existing task-lock map and C's proposed checkout fence address different resources. The F02 repro covers one real supported writer; the writer inventory identifies the broader surface for testing. C's third-source counterexample also requires a short shared final publication boundary. ADR-0141's observation about coordinated writers was narrower than the later F02 writer inventory and cannot support a checkout-wide guarantee. Long tests and reviewers can remain independently concurrent. |
| What does compatibility evidence actually show? | C observed v0.6.3–v0.6.5 refusing one ignored-runtime cleanup fixture. Older paths do not participate in new coordination. That refusal does not establish a mixed-writer guarantee. F05's rename/foreign-copy refusal is reproduced; supported export/import, network filesystems and power-loss durability remain unqualified. |
| What does decomposition achieve? | A's 26-file runtime cycle and duplicated helpers identify change-cost seams. B's external comparisons reinforce modular interfaces over an external workflow engine. Neither establishes a required file count, a benefit from an agent runtime, or an end-to-end gain from a wholesale split. |
| Which agent/test conclusions are measured? | A measured context size and a Node 24 coverage OOM on its host, while pinned Node 22 completed coverage. D18 and a general context-reduction benefit remain hypotheses until paired tests. F09 is a distinct confirmed producer bug. Fixing it requires neither a new worker envelope nor context redesign. |
| What did 0375 settle? | Historical re-proof needs both original Git attribution and the lawful completing owner. Existing 0373 evidence re-proved after a read-only corrected Gate, with source journals unchanged. Keep the scenario, normal and multi-hop handoffs, abandoned and unsettled recoveries, invalid linkage and preserved-source replay in qualification. |

## Evidence boundaries

Use the measured workload when making a claim about scale. C's phased storage
work retained exact source/row/payload projections and checked rebuild identity.
The earlier merge prototype compared unique outcomes and sometimes collapsed
memberships. Neither measured power-loss safety. Regression evidence from
disposable fixtures is meaningful for the tested topology; host-wide process
containment and operating-system portability are separate claims.

- [A conclusions](../v066-internal/research-d-conclusions.md) · [A performance](../v066-internal/performance.md)
- [B handoff](../v066-harness/research-d-handoff.md) · [B applicability matrix](../v066-harness/applicability-matrix.md)
- [C handoff](../v066-lifecycle/research-d-handoff.md) · [C final measurements](../v066-lifecycle/benchmark-results.md)
- [0375 findings and existing 0373 replay](../../audits/2026-12-12-v066-corrective-findings/f08-f09.md)
