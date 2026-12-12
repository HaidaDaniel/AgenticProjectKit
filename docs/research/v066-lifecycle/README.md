# APK lifecycle storage, concurrency, provenance and scalability (Research C)

**Task:** 0373. **Production checkpoint:** `ff8e161a70257168254bae4ab5ec19fa97e75734`.
**Research A:** `396b7c3`; **Research B:** `049c720` (integrated at `8c79323`).
**Output scope:** `docs/research/v066-lifecycle/`. No production code, dist,
other research outputs, release hold, downstream repository or task contract was
changed.

## Executive summary

**Recommended direction: existing proof sources, a rebuildable index and
checkout-scoped admission.**

- Keep existing append-only JSONL journals and content-addressed preservation
  receipts as the **source of truth**. Do not rewrite historical bytes.
- Add a **rebuildable index** for task/evidence/source lookup, conflict keys,
  completeness generations and retention. The index is derived and never
  authorizes PASS or removal by itself.
- Add a short **checkout-scoped admission fence** (not a global scheduler) for
  every supported lifecycle writer, plus a durable deletion intent. Long tests
  never hold the fence.
- Separate **live checkout** and **archived receipt** budgets; use the index to
  select sources rather than scanning all history. Keep fail-closed behavior
  when completeness cannot be proven.
- Use **command-local immutable snapshots** to remove repeated discovery and
  parsing. No cross-command verdict cache.

Start with command-local snapshots and batched discovery. At 100 sources the
JSON offset index and SQLite sidecar cut the synthetic first lookup from
34.76 ms to 14.84 and 15.39 ms respectively. The JSON offset index also rebuilt
faster in this prototype (46.41 ms versus 185.88 ms). This supports trialing the
simpler backend first. Complete CLI wins and the persistent backend depend
on proof-inclusive measurement, packaging and portability.

## What was reproduced on disposable fixtures

| Finding | Classification | Evidence |
| --- | --- | --- |
| F01 source exhaustion | CONFIRMED DEFECT | 100 receipts → 1 source, incomplete; 8 live worktrees + 24 receipts → 32 sources, incomplete |
| F02 writer fence | CONFIRMED DEFECT (supported writer) | 10 acknowledged agent registrations lost when cleanup was paused after receipt publication and then removed the workspace |
| F03 cross-source conflict | CONFIRMED DESIGN GAP | preservation+removal succeeded; global reader then found a third-source same-ID conflict |
| F04 receipt accumulation | CONFIRMED DESIGN GAP | 105 changed snapshots → 105 receipts; identical bytes reused |
| F05 portability | CONFIRMED LIMITATION | move/foreign-copy refused; clone with rebound receipt admitted |
| F06 mixed-version | CONFIRMED LIMITATION | v0.6.3–v0.6.5 cleanup refused the ignored-content fixture; no old-binary fence exists |
| F07 read overhead | CONFIRMED PERFORMANCE DEFECT | Research A measurements plus prototype read/parse comparison |

The F02/F03 experiments exercise supported commands in disposable fixtures.
The F06 refusal covers one cleanup path with ignored metadata. Older writers
remain outside the proposed admission protocol.

## Prototype results (summary)

Synthetic evidence journals, 200 records per source unless noted; Node 24.22.3,
Linux. Times are one warm build/read operation, not full CLI latency. Raw:
`measurements/prototype-benchmark.json`.

| Workload | JSONL production reader | Command-local index | Content-addressed segments | SQLite index |
| --- | ---: | ---: | ---: | ---: |
| 8 sources, unique (1,600 records) | 36 ms | 7 ms | 16 ms | 35 ms |
| 31 sources, unique (6,200) | 79 ms | 27 ms | 58 ms | 105 ms |
| 100 sources, unique (20,000) | 185 ms | 78 ms | 165 ms | 261 ms |
| 31 sources, duplicate (200 unique) | 100 ms | 52 ms | 81 ms | 72 ms |
| 100 sources, duplicate (200 unique) | 279 ms | 168 ms | 232 ms | 168 ms |
| 10,000 unique records, one source | 62 ms | 32 ms | 70 ms | 127 ms |

Interpretation:

- Parsing/merging every source dominates; an index removes most repeated work.
- SQLite is not automatically faster: naive insertion and file I/O can lose to
  an in-memory index. It becomes attractive for duplicate-heavy data and
  indexed lookup, not as a blanket replacement.
- Segments reduce storage through deduplication but still parse their payload;
  a manifest/index is required for addressable lookup.
- A faster reader that skips validation is not an improvement. All prototypes
  return the same unique IDs and detect the same conflict in the fixture.

## Deliverables

- [F01–F07 classification](f01-f07-classification.md)
- [Writer inventory](writer-inventory.md)
- [Concurrency model](concurrency-model.md)
- [Historical source authority](historical-source-authority.md)
- [Storage alternatives](storage-alternatives.md)
- [Benchmark methodology](benchmark-methodology.md)
- [Benchmark results](benchmark-results.md)
- [Crash consistency](crash-consistency.md)
- [Retention and compaction](retention-and-compaction.md)
- [Repository identity and portability](repository-identity-and-portability.md)
- [Compatibility and migration](compatibility-and-migration.md)
- [Architecture decision matrix](architecture-decision-matrix.md)
- [Recommended architecture](recommended-architecture.md)
- [Rejected alternatives](rejected-alternatives.md)
- [Incremental migration roadmap](incremental-migration-roadmap.md)
- [Research D handoff](research-d-handoff.md)
- Reproducers: `prototypes/`; raw data: `measurements/`

## Hard constraints

- Historical bytes and record IDs are immutable.
- Missing/unavailable/conflicting history is never a PASS.
- Index/cache is derived; it cannot authorize a destructive operation.
- Native Git/remove effects are outside a database transaction and need durable
  intent + settlement.
- Independent checkouts remain concurrent; no global lock across model/test work.
- Old binaries cannot be retroactively fenced; the residual boundary must be
  explicit.
- APK remains a local-first CLI; no mandatory server or broker.

## Open decisions for Research D

- Is F01 a v0.6.6 blocker, or is a bounded-history release acceptable with an
  explicit operator policy?
- Is the checkout admission fence a v0.6.6 mandatory fix or an architecture
  phase before release?
- Which index implementation passes packaging/portability tests (JSON manifest
  vs SQLite derived index vs hybrid)?
- Is F05 a documented boundary or a supported relocation/export feature?
- Which F06 residual risks require explicit operator acceptance?

## Qualification notes

`apk work 0373 --owner codex-v066-0373 --target codex --role implement
--write-session --json` refused the existing multiline goal with
`worker package.task.goal must be single-line.` The task contract remains
as found. Candidate verification and independent review use the documented
task-level commands, which do not require that worker package.
