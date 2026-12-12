# Architecture decision matrix

All options require the publication and recovery protocol in the
[consistency model](concurrency-model.md). Ratings describe the work needed
to implement each option for APK's existing proof rules.

| Criterion | JSONL + snapshot | JSONL + offset index | Immutable segments + manifest | SQLite authority | Hybrid with independent index |
| --- | --- | --- | --- | --- | --- |
| Correctness | Full scans preserve conflict semantics | Verify offsets and generation against sources | Verify manifest and physical hashes | Enforce conflicts across source memberships | Shared validation above adapters |
| Crash consistency | Handle partial journal tail and intent | Rebuild interrupted index | Publish manifest only after payloads | DB transaction plus external Git intent | Rebuild index and recover Git separately |
| Concurrency | Checkout admission plus shared publication | Same, with generation invalidation | Shared manifest update | DB writer serialization plus checkout admission | Short cross-source publication boundary |
| Provenance | Existing source chains | Existing source chains | Carry source lineage in manifest | Preserve raw record bytes and lineage on import | Existing source chains by default |
| Read performance | Parse source bytes once per command | Scoped lookup plus index parse | Requires a lookup structure for scoped reads | Efficient indexed projection in fixture | Scoped lookup, source verification still required |
| Write performance | Lowest batch setup cost | Additional offset build | Hash and write payloads, publish manifest | Import and transaction overhead | Write sources, then derive index |
| Growth | Full source bytes | JSONL plus offset references | Good on duplicate source bytes | Payload plus table/index overhead | JSONL plus compact index, optional packing |
| Portability | Existing path-bound limitation | Discard location-dependent offsets on import | Verify manifests and identities on import | Add DB format/runtime/backup envelope | Same canonical export whether index travels or rebuilds |
| Compatibility | No format change | Legacy path remains available | Dual reader required | Migration and separate legacy reader | Existing readers during shadow phase |
| Implementation complexity | Low | Medium | High | High | Medium with one adapter, higher if packing is added |
| Operational complexity | Low until scans exceed bounds | Rebuild and diagnose stale index | Manage manifest, reachability and recovery | Schema, backup and restore | Rebuildable sidecar plus existing recovery |
| Migration risk | Low | Low with shadow comparison | High on authority cutover | High on authority cutover | Low for additive index, defer packing |
| Agent context cost | One proof path, explain full reads | Add coverage and offset validation | Add publication and retention protocol | Add schema and migration semantics | One validated snapshot interface with actionable diagnostics |
| Maintenance | Low additional code | Maintain format and rebuild | Maintain packing, lineage and repair | Maintain DB schema and old-format replay | Keep one index backend and one proof evaluator |

Prefer hybrid as the target boundary, with JSONL and receipts remaining the
authority. The offset implementation is an initial candidate backend for this
boundary. Start with a command-local snapshot as the conservative alternative.
See [measured tradeoffs](benchmark-results.md) and [rejected alternatives](rejected-alternatives.md).
