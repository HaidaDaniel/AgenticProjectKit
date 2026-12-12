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

The current reader is roughly linear in bytes; the index halves the parse work
by reusing a single parsed snapshot. SQLite insertion is the slowest part in
this naive prototype.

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
| 8 / unique | jsonl | 1.81 | 2.94 | 2.20 | — | 1,075,370 | 59.3 |
| 8 / unique | offset-index | 6.42 | 1.48 | 1.16 | 3.87 | 1,098,366 | 62.8 |
| 8 / unique | segments | 3.38 | 3.62 | 2.40 | — | 1,075,907 | 59.7 |
| 8 / unique | sqlite | 32.05 | 0.55 | 0.38 | — | 1,363,968 | 60.1 |
| 8 / unique | hybrid | 29.93 | 1.62 | 1.32 | 25.97 | 1,157,290 | 64.9 |
| 31 / unique | jsonl | 5.87 | 9.41 | 10.19 | — | 4,170,250 | 72.7 |
| 31 / unique | offset-index | 20.52 | 3.95 | 3.53 | 12.38 | 4,262,582 | 90.1 |
| 31 / unique | segments | 10.38 | 9.59 | 10.38 | — | 4,172,328 | 72.9 |
| 31 / unique | sqlite | 67.33 | 0.97 | 0.73 | — | 5,255,168 | 73.1 |
| 31 / unique | hybrid | 52.51 | 4.10 | 3.84 | 39.56 | 4,436,490 | 87.4 |
| 100 / unique | jsonl | 23.85 | 34.76 | 33.61 | — | 13,464,890 | 135.8 |
| 100 / unique | offset-index | 70.08 | 14.84 | 12.92 | 46.41 | 13,766,430 | 172.0 |
| 100 / unique | segments | 46.30 | 32.56 | 32.50 | — | 13,471,591 | 136.0 |
| 100 / unique | sqlite | 944.78 | 2.29 | 2.28 | — | 16,891,904 | 111.5 |
| 100 / unique | hybrid | 228.57 | 15.39 | 16.93 | 185.88 | 14,267,706 | 151.8 |
| 100 / duplicate | jsonl | 33.40 | 36.70 | 35.36 | — | 13,425,000 | 135.3 |
| 100 / duplicate | offset-index | 75.19 | 14.49 | 15.49 | 49.13 | 13,726,441 | 171.6 |
| 100 / duplicate | segments | 23.06 | 35.47 | 34.09 | — | 140,951 | 136.2 |
| 100 / duplicate | sqlite | 988.31 | 2.44 | 2.09 | — | 16,891,904 | 111.5 |
| 100 / duplicate | hybrid | 221.14 | 17.07 | 18.47 | 176.07 | 14,215,528 | 152.2 |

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
