# F01–F07 classification after Research C

Evidence levels: **measured** (prototype/command), **reproduced** (fixture),
**source-confirmed**, **externally documented**, **hypothesis**, **unknown**.

## Summary

| ID | Final classification | Severity | Required capability | v0.6.6 relevance |
| --- | --- | --- | --- | --- |
| F01 | CONFIRMED DEFECT | High | separate live/archive budgets + addressable selection + completeness proof | likely release blocker for long-lived repos |
| F02 | CONFIRMED DEFECT | High | checkout-scoped admission + durable deletion intent for all supported writers | release blocker |
| F03 | CONFIRMED DESIGN GAP | High | global conflict/completeness validation before removal | release blocker |
| F04 | CONFIRMED DESIGN GAP | Medium-high | retention/supersession/index without deleting provenance | tied to F01 |
| F05 | CONFIRMED LIMITATION | Medium | stable identity or explicit export/relocation | operator scope decision |
| F06 | CONFIRMED LIMITATION | High operational | enforceable storage/version boundary + honest residual policy | release decision |
| F07 | CONFIRMED PERFORMANCE DEFECT | Medium-high | command-local snapshot/index/scoped reads | required if large histories are in scope |

## F01 — Lifecycle source exhaustion

**Evidence (reproduced):**

- 100 empty valid receipts: `listLifecycleSources` returns 1 source and
  `complete:false` because the receipt inventory bound is exceeded
  (`measurements/f01-100-sources.json`).
- 8 live detached worktrees + 24 receipts: 32 sources, `complete:false`
  (`measurements/f01-live-preserved.json`).
- Research A: 31 receipts complete; 32 incomplete; 33 discards the preserved
  list.

**Root cause:** one `MAX_LIFECYCLE_WORKTREES=32` is used for the combined live +
preserved source list; preserved inventory has a second all-or-nothing 32
bound. There is no task/source index or scoped selection.

**Minimal safe solution:** separate live and archived bounds; select only
sources relevant to the requested task/generation; if completeness cannot be
proven, fail closed with a typed diagnostic and a recovery action. A simple
larger constant is not sufficient.

**Long-term:** rebuildable index or segmented source catalog with a
generation/completeness proof.

**Residual if deferred:** repositories with many removed workspaces lose
historical/status availability even though receipts are intact. This is
fail-closed, not silent corruption, but it is a scalability blocker.

## F02 — Incomplete writer fencing

**Evidence (reproduced):** a supported `apk agent register` was run while a
supported cleanup was paused after the real preservation receipt was published;
10 registrations were acknowledged and their files existed, cleanup resumed and
removed the workspace, and none of those IDs appear in the receipt
(`measurements/f02-writer-race.json`). The same mechanism applies to review,
decision, external record, run-log and work/dogfood writers that do not take the
common task lock.

**Root cause:** cleanup holds a per-task lock but removes a whole checkout.
Several supported writers write into that checkout without taking the lock.

**Minimal safe solution:** a short checkout-scoped admission fence acquired by
every supported lifecycle writer and held by cleanup across seal + removal;
durable deletion intent; generation/token comparison at publication. Long tests
must not hold the fence.

**Long-term:** one supported writer pipeline with explicit transition results,
while keeping independent task/evidence authority.

**Residual if deferred:** acknowledged lifecycle writes can be lost during
cleanup. This is a real supported-writer race, not only an external-writer
limitation.

## F03 — Cross-source preservation conflicts

**Evidence (reproduced):** primary and selected workspace contained identical
record `evidence-conflict`; a third live worktree contained a different record
with the same ID. Preservation scoped to primary+selected succeeded, cleanup
removed the workspace, then the global reader failed closed with a same-ID
conflict (`measurements/f03-three-source-conflict.json`).

**Root cause:** preservation validates a scoped source pair; the global reader
merges other worktrees and receipts. A repeat Gate detected the same conflict
before and after cleanup. Cleanup bypasses that existing global refusal.

**Minimal safe solution:** validate the candidate receipt against a global
conflict index/generation over all available sources and prior receipts before
publication/removal. If an unrelated source is unavailable, mark completeness
unverified and fail closed for removal and diagnose the unavailable source.

**Long-term:** generation-bound source catalog with conflict keys and
completeness proof; source-local chain validation remains separate.

**Residual if deferred:** cleanup can remove the selected checkout even though
historical proof already fails closed on the globally visible conflict.

## F04 — Receipt accumulation and retention

**Evidence (reproduced):** identical snapshot bytes reused one receipt; four
changed snapshots produced four receipts; 100 further changed snapshots
produced 105 receipts / 55,640 bytes (`measurements/f04-accumulation.json`).
No consolidation/supersession path exists.

**Root cause:** content-addressed publication is idempotent for identical
bytes, but there is no logical-source supersession or retention policy.

**Minimal safe solution:** retain every receipt that is reachable from a
logical source's proof chain; deduplicate identical bytes; index logical source
→ latest/retained generations; never delete an older receipt merely because a
newer one exists.

**Long-term:** immutable segments with manifests and reachability-based
retention; rebuildable index.

**Residual if deferred:** storage and discovery growth accelerate F01/F07.

## F05 — Repository identity and portability

**Evidence (reproduced):** a valid receipt is admitted before a directory
rename and refused after it; a clone with a receipt rebound to the clone path is
admitted, while copying the original receipt into the clone is refused
(`measurements/f05-portability.json`).

**Root cause:** repository identity is `sha256(dirname(git-common-dir))`, i.e.
the absolute primary path. It intentionally rejects foreign copies but cannot
distinguish a legitimate move/restore from a foreign copy.

**Minimal safe solution:** either document a strict no-relocation boundary, or
add an explicit supported relocation/export/import operation that validates
logical identity and provenance. A bare clone/fork must not inherit authority
merely from ancestry or remote URL.

**Long-term:** stable logical repository ID plus physical instance identity and
explicit export/import.

**Residual if deferred:** backup/restore or mount changes can make historical
proof unavailable; this is fail-closed but operationally significant.

## F06 — Mixed-version mutation safety

**Evidence:** v0.6.3/v0.6.4/v0.6.5 cleanup refused the ignored-content fixture
(`measurements/f06-old-cleanup.json`), so no loss was observed there. Source
inspection shows old binaries have no v0.6.6 admission fence or preservation
protocol; old readers ignore additive fields/receipts.

**Root cause:** already-released binaries cannot be changed to honor a new
marker. A repository-level protocol marker can make new binaries refuse unsafe
states, but cannot stop an old binary that does not read it.

**Minimal safe solution:** explicit storage/protocol version preflight in new
binaries; upgrade-first guidance; a durable marker/read-only mode where
technically enforceable; test exact old binaries on exact mutation paths.
Residual risk for old writers must be accepted by the operator, not hidden in
docs.

**Long-term:** migration intent/commit protocol and a versioned storage
boundary; no impossible retroactive enforcement claim.

## F07 — Discovery and parsing overhead

**Evidence:**

- Research A: 267 Git subprocesses for self status, 449 for Nuts Garden;
  7.13 s/~526 MB on Nuts Garden; 0→31 worktrees 1.04→11.55 s.
- Prototype: production JSONL reader 36/79/185 ms for 8/31/100 unique sources;
  command-local index 7/27/78 ms; duplicate-heavy 31/100 sources 100/279 ms
  JSONL vs 52/168 ms index (`measurements/prototype-benchmark.json`).
- JSON parse/dedup is a major cost; Git discovery is a separate dominant cost.

**Root cause:** full source discovery and whole-file parsing on every read;
repeated readers per command; no task/source index.

**Minimal safe solution:** command-local immutable snapshot; separate live and
archive discovery; index for task/source lookup; batch Git queries. Keep
freshness/mutation checks and fail closed on incomplete discovery.

**Long-term:** rebuildable index/segments as in the recommended architecture.

**Residual if deferred:** large histories remain slow/high-RSS; F01 may fail
before performance becomes the only limit.

## Release recommendation

| Finding | Ordinary operation | Before v0.6.6 |
| --- | --- | --- |
| F01 | Historical status and Gate can become unavailable after routine cleanup accumulates receipts | Fix for long-lived histories. A deliberately bounded release needs an explicit operating envelope and operator decision |
| F02 | Acknowledged supported writes can be lost during managed cleanup | Fix or make the affected destructive operation refuse |
| F03 | A successful cleanup can precede a reproducible historical conflict | Fix or make the affected destructive operation refuse |
| F04 | Repeated changed snapshots grow the inventory and accelerate F01/F07 | Bound discovery with F01. Physical pruning can wait |
| F05 | Moved and restored instances can lose access to proof | Document the boundary. Implement controlled relocation first only if it is a release requirement |
| F06 | An older writer can operate outside the new protocol | Define and qualify the supported version boundary, with explicit operator handling of residual risk |
| F07 | Status/attention grow with worktrees and history reads even where proof remains available | Qualify the supported scale. Apply snapshot/batching before release if needed to meet that envelope |

The repeat F02/F03 fixtures complete and commit a real APK task before cleanup.
F06 repeats use the checked-in CLI artifacts from exact v0.6.3–v0.6.5 tag
heads against the same verified fixture. They reproduce refusal for ignored
runtime content. Published tarball equivalence and other old mutation paths
remain unqualified.
