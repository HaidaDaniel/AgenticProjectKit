# Recommended architecture

Keep each journal and preservation receipt as a distinct proof source. Add
one rebuildable index that routes queries to source generations. Start with
command-local discovery and parsed snapshots. Introduce a persistent index
only when measured complete CLI runs justify its maintenance cost. Expose one
reader boundary to task status, historical Gate, and preservation.

| Boundary | Owns |
| --- | --- |
| Source catalog | Native checkout inventory, receipt membership, complete/unavailable state, source descriptors and generations |
| Journal reader | Exact format and digest validation, legacy decoding, independent baseline/epoch replay |
| Index | Lookup by task, evidence key and source, plus coverage metadata for a published generation |
| Proof evaluator | Conflict refusal, candidate attribution, historical completion and pinned policy replay |
| Publication coordinator | Checkout admission, stale generation refusal, durable intent, native operation and settlement |

A cache generation is usable for negative lookups only when coverage is
verified against the admitted source catalog, including mutable checkout
revisions. An index cannot certify its own completeness. Rebuild from
authoritative bytes when coverage cannot be demonstrated. Preserve current
same-key equality semantics, including each store's normalization rules, and
keep physical content digests independent of logical record identities.

The matched workload in [benchmark results](benchmark-results.md) bounds the expected storage-layer improvement.
End-to-end wins also require batching Git discovery and avoiding repeated
projections. Peak RSS must be measured for real proof operations. Latency
targets and a persistent backend decision need representative histories,
platform validation, and generation checks included in measured cost.

The conservative option keeps the same validation and write protocol, with
command-local snapshots and scoped inventory scans. It keeps operational
dependencies small while leaving more work per process and requiring explicit
bounds on historical availability.
