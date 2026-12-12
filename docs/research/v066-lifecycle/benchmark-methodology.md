# Matched benchmark methodology

## Environment

- Linux 6.8 x86_64, Node 24.22.3 (prototype); `node:sqlite` also verified on
  pinned Node 22.22.1.
- Disposable OS temp directories; no production repository writes.
- One warm build/read per case; timings are single-run unless stated. RSS is
  process RSS after the operation; no GC tuning except `--expose-gc` where used.
- Prototype scripts: `prototypes/benchmark.mjs`, `f01-*.mjs`, `f04-*.mjs`,
  `f05-*.mjs`, `crash-consistency.mjs`.

## Workloads

- Unique-source matrix: 0/8/31/32/100 sources × 200 unique records/source.
- Duplicate-heavy: 8/31/100 sources carrying the same 200 unique records.
- Growing unique data: 100/1,000/5,000/10,000 records in one source.
- Conflict: two sources with same record ID and different bytes.
- F01: 100 receipts; 8 live worktrees + 24 receipts.
- F04: identical and changed snapshots, 105 total changed receipts.
- F05: rename, clone with rebound receipt, foreign receipt copy.
- Crash: partial JSONL line; SQLite commit/SIGKILL; segment before manifest;
  index delete/rebuild.

Each record is a valid evidence-shaped object with unique ID, task ID, candidate
subject and result. The production reader is `readTaskEvidenceWithSources` from
the built `dist`; prototypes use the same record bytes.

## Correctness comparison

For every non-conflict case, JSONL, index, segments and SQLite return the same
unique record count. The conflict fixture is detected by all four. A prototype
that returned fewer authoritative records would be rejected, regardless of
speed.

## Limitations

- Prototypes are simplified; the SQLite schema/index is not optimized for every
  workload. Unique-heavy SQLite insertion is intentionally shown, not tuned to
  win.
- Times exclude full CLI startup, Git discovery and workspace classification;
  those are measured in Research A.
- No multi-process concurrent read/write benchmark beyond the F02 writer probe.
- No power-loss/FS fault injection; only process SIGKILL and partial-file
  behavior.
- Downstream read-only snapshots were not re-run for this matrix; Research A/B
  provide those command-level numbers.
- The matrix is representative, not a Cartesian product.

## Reproduction from the managed checkout

Use the checked-in `dist` from the analyzed checkpoint. The commands below
write only disposable fixtures and their stdout. Use Python bytecode suppression
so the report directory stays clean.

```sh
for script in f01-source-count f01-live-preserved f04-receipt-accumulation f05-portability crash-consistency; do
  node "docs/research/v066-lifecycle/prototypes/$script.mjs"
done
node --expose-gc docs/research/v066-lifecycle/prototypes/benchmark.mjs
node docs/research/v066-lifecycle/prototypes/storage-phases.mjs
PYTHONDONTWRITEBYTECODE=1 python3 docs/research/v066-lifecycle/prototypes/profile-fixtures.py
PYTHONDONTWRITEBYTECODE=1 python3 docs/research/v066-lifecycle/prototypes/cleanup-regressions.py race
PYTHONDONTWRITEBYTECODE=1 python3 docs/research/v066-lifecycle/prototypes/cleanup-regressions.py conflict
```

For F06 extract tracked `dist` and `package.json` with `git archive v0.6.5 --
dist package.json` into a scratch directory with the CLI's runtime
dependencies available. Invoke `cleanup-regressions.py old <absolute
path-to-extracted-dist/cli/index.js>` with the same Python environment and
repeat for v0.6.3 and v0.6.4. Exact tag heads and stderr are in the F06
measurement. No package download is needed for those tag artifacts.

The phased comparison runs each engine/case/repetition in a fresh process.
Nine samples each use 200 synthetic records per source at 0/8/31/32/33/100
sources and repeat the 100-source workload with identical payloads. The
scoped workload is four records per source (one of 50 tasks).
It verifies the task projection by source and row, including identical
records contributed by separate sources,
after both queries and after deleting and rebuilding the sidecar. Times cover
logical initial writes including sidecar builds, first read after same-process
writes, second read and full index rebuild where applicable. OS cache is warm
and no cache flush is attempted. Peak RSS is for the entire worker including
fixture generation and oracle checks. Storage is final apparent bytes. SQLite
uses a transaction with its default durability, while file variants lack
explicit fsync. Therefore batch times do not measure equal durable commits or
incremental update cost. No production Gate checks run in this comparison.
The earlier prototype comparison separately checks conflict handling on real
evidence-shaped records. The phased run measures search only, with full-file
buffer reads even in the offset and independent-sidecar paths.

The synthetic CLI profile runs each of three commands three times per fixture.
It captures instrumented wall time, Git subprocess count, JSON.parse calls,
and process max RSS. It times disposable live-worktree scaling with small
journals. Research A and the corrective audit remain the archive/history-size
controls. A skipped scan when inventory is incomplete cannot count as a
performance improvement. The sampling is sufficient for descriptive medians,
with raw repeats for spread. It does not estimate a production p95.
