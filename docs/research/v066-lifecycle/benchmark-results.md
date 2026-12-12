# Prototype benchmark results

Raw data: `measurements/prototype-benchmark.json`. Times are milliseconds for
one build/read operation on synthetic valid evidence records; not full CLI
latency. `unique` is the deduplicated record count.

## Unique-source matrix

| Sources | Records | JSONL | Index | Segments | SQLite | JSONL RSS | Index RSS |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 0 | 1 | 0 | 0 | 8 | 56 MB | 56 MB |
| 8 | 1,600 | 36 | 7 | 16 | 35 | 74 MB | 75 MB |
| 31 | 6,200 | 79 | 27 | 58 | 105 | 87 MB | 87 MB |
| 32 | 6,400 | 73 | 28 | 59 | 104 | 88 MB | 88 MB |
| 100 | 20,000 | 185 | 78 | 165 | 261 | 125 MB | 128 MB |

## Duplicate-heavy matrix

| Sources | Unique | JSONL | Index | Segments | SQLite |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 8 | 200 | 28 | 14 | 21 | 29 |
| 31 | 200 | 100 | 52 | 81 | 72 |
| 100 | 200 | 279 | 168 | 232 | 168 |

In the duplicate-heavy cases SQLite keeps one row per evidence ID and discards
repeat memberships. This is an identity-deduplication comparison, with no
scoped lookup timed or evidence-chain parity established.

## Growing unique data

| Records | JSONL | Index | Segments | SQLite |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 2 | 1 | 1 | 14 |
| 1,000 | 8 | 4 | 7 | 23 |
| 5,000 | 38 | 16 | 34 | 73 |
| 10,000 | 62 | 32 | 70 | 127 |

The production reader grows roughly with bytes in this series. The prototype
index parses each line once and uses a simpler merge. The elapsed-time gap
includes production validation costs. Command-local reuse was not timed.

## Storage footprint

| Workload | Segments | SQLite |
| --- | ---: | ---: |
| 8 unique / 1,600 records | 1,099,776 | 1,359,872 |
| 31 unique / 6,200 | 4,274,232 | 5,246,976 |
| 100 unique / 20,000 | 13,801,200 | 16,900,096 |
| 100 duplicate / 200 unique | 136,272 | 176,128 |
| 10,000 unique | 6,916,750 | 8,458,240 |

Segments deduplicate identical chunks. SQLite stores one row per unique ID plus
index/table overhead. At 100 duplicate sources both footprints are far smaller
than the replicated input. These sizes should be read alongside the phased
comparison below, which retains every source membership and measures lookups.

## Conflict detection

Two sources, same ID, different content:

- JSONL: `Lifecycle metadata conflict for same-id ... refusing ambiguous shared state.`
- Index/segments/SQLite prototypes: `conflict same-id`.

All detect the conflict. A reader that returns one variant is invalid.

## F01 source-count results

- 100 receipts → 1 source, `complete:false` (receipt inventory bound).
- 8 live worktrees + 24 receipts → 32 sources, `complete:false` (combined bound).
- Research A: 31 receipts complete, 32 incomplete, 33 discards preserved list.

## F04 accumulation

- Identical snapshot bytes: one receipt, reused.
- Changed snapshots: one new receipt per distinct digest.
- 105 changed snapshots: 105 receipts, 55,640 bytes.

## Interpretation

1. Repeated full-source parsing is an avoidable cost in the reader.
2. A command-local parsed snapshot can reuse parsed records across consumers.
   The prototype table measures a single merge/build and does not time reuse.
3. An index is necessary for addressable lookup and bounded source selection,
   especially with duplicate-heavy history.
4. SQLite is not automatically faster; it needs a tuned schema/insert strategy
   and packaging/portability review.
5. Segments are useful for storage dedup, but need a manifest for authority and
   completeness.
6. None of these prototypes resolves F01/F02/F03 without the selection and
   fencing model.

## Full CLI on disposable repositories

Medians of three instrumented child processes. Each cell lists wall ms, Git
invocations, JSON parse calls and peak RSS MiB. Raw samples and exit statuses
are in [cli-fixtures.json](measurements/cli-fixtures.json).

| Tasks / extra worktrees | status | attention | tasks --all |
| --- | --- | --- | --- |
| 2 / 0 | 497 / 52 / 12 / 79 | 444 / 52 / 11 / 79 | 176 / 0 / 3 / 73 |
| 32 / 0 | 737 / 172 / 70 / 86 | 911 / 172 / 71 / 86 | 185 / 0 / 33 / 75 |
| 32 / 8 | 1412 / 249 / 70 / 91 | 2003 / 249 / 73 / 91 | 228 / 0 / 33 / 75 |
| 32 / 31 | 2965 / 272 / 70 / 106 | 4392 / 272 / 71 / 107 | 249 / 0 / 33 / 75 |
| 32 / 32 | 2974 / 209 / 72 / 94 | 2186 / 209 / 73 / 93 | 235 / 0 / 33 / 75 |
| 32 / 33 | 3429 / 210 / 72 / 94 | 2398 / 210 / 73 / 93 | 252 / 0 / 33 / 75 |

At 31 extra worktrees, status had about 1.6× the Git invocations and 4× the
wall time of the same task set with no extra worktrees. JSON parse calls were
stable in this small-history fixture. Research A's larger preserved journals
separately demonstrate parse pressure. The drop in Git calls at the inventory
boundary cannot be credited as equivalent work because source completeness can
change. Timings include probe overhead and were collected on a shared machine.

## Matched storage phases

Median of nine isolated processes per cell on Linux 6.8.0-155-generic, Node v24.22.3, SQLite 3.54.1. Raw samples and methodologies are linked below.

| Sources / distribution | Engine | Batch write ms | First lookup ms | Repeat lookup ms | Sidecar rebuild ms | Apparent bytes | Peak RSS MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 8 / unique | jsonl | 1.95 | 2.71 | 2.20 | — | 1,075,370 | 59.7 |
| 8 / unique | offset-index | 5.83 | 1.59 | 1.13 | 3.32 | 1,103,886 | 63.2 |
| 8 / unique | segments | 3.04 | 2.72 | 2.14 | — | 1,075,907 | 60.0 |
| 8 / unique | sqlite | 28.51 | 0.61 | 0.33 | — | 1,363,968 | 59.9 |
| 8 / unique | hybrid | 27.27 | 1.45 | 1.19 | 24.59 | 1,157,290 | 64.2 |
| 31 / unique | jsonl | 5.68 | 9.11 | 9.51 | — | 4,170,250 | 77.7 |
| 31 / unique | offset-index | 21.40 | 4.11 | 3.80 | 11.73 | 4,283,972 | 90.2 |
| 31 / unique | segments | 9.21 | 9.40 | 7.75 | — | 4,172,328 | 78.1 |
| 31 / unique | sqlite | 61.96 | 1.06 | 0.71 | — | 5,255,168 | 73.7 |
| 31 / unique | hybrid | 49.53 | 4.12 | 3.63 | 40.30 | 4,436,490 | 87.2 |
| 100 / unique | jsonl | 21.56 | 31.33 | 30.53 | — | 13,464,890 | 137.2 |
| 100 / unique | offset-index | 64.19 | 13.79 | 12.96 | 41.78 | 13,835,430 | 172.0 |
| 100 / unique | segments | 33.59 | 31.06 | 30.44 | — | 13,471,591 | 138.0 |
| 100 / unique | sqlite | 687.25 | 2.24 | 2.01 | — | 16,891,904 | 111.9 |
| 100 / unique | hybrid | 181.53 | 15.26 | 13.52 | 101.34 | 14,267,706 | 166.6 |
| 100 / duplicate | jsonl | 21.00 | 31.44 | 30.40 | — | 13,425,000 | 137.3 |
| 100 / duplicate | offset-index | 63.99 | 13.38 | 12.74 | 41.72 | 13,795,441 | 171.9 |
| 100 / duplicate | segments | 19.67 | 30.80 | 30.32 | — | 140,951 | 137.5 |
| 100 / duplicate | sqlite | 1050.68 | 2.30 | 2.00 | — | 16,891,904 | 112.2 |
| 100 / duplicate | hybrid | 190.67 | 15.29 | 13.17 | 164.91 | 14,215,528 | 166.5 |

The full series includes the 0/32/33-source controls. The JSONL row scans
payloads for this projection, while the offset index and hybrid first select
candidate rows. The SQLite authority prototype stores each source membership
and payload. The segment prototype deduplicates physical bytes and retains
all source memberships, then scans each membership on lookup. The hybrid
kernel uses a separate SQLite row index over unchanged JSONL sources and
buffers each matched file. A production reader still needs generation
validation, conflict and proof replay checks. The fast SQLite lookup only
bounds that one kernel, and full authority brings import and rollback cost.
File and SQLite batch writes use different durability semantics.

[Raw storage samples](measurements/storage-phases.json) · [Methodology](benchmark-methodology.md)
