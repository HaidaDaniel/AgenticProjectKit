# Performance benchmark report

## Environment and method

- Linux 6.8 x86_64, Node 24.22.3, pnpm 10.28.1 (except the canonical release
  check, which used the pinned Node 22.22.1).
- Wall time and max RSS from `/usr/bin/time -f '%e %M'`.
- Two warmups ignored; three timed runs; median reported unless stated.
- Git subprocess count from `strace -f -e trace=execve` counting
  `/usr/bin/git` executions.
- Disposable synthetic repositories; downstream repositories are read-only
  copies with their `.agentic` journals copied. No real downstream repository
  was modified.
- Raw data: `measurements/command-bench.json`,
  `measurements/worktree-scaling.json`, `measurements/verify-overhead.json`,
  `measurements/test-toolchain.json`, plus the corrective audit's F01/F05/F07
  measurements.

The fixtures are not a production benchmark. They are representative enough to
compare repeated operations and scaling within this host.

## Command latency and RSS

| Case | Median wall | Peak RSS | Git subprocesses |
| --- | ---: | ---: | ---: |
| self `status --json` | 3.17 s | ~200 MB | 267 |
| self `attention --json` | 2.97 s | ~200 MB | 267 |
| self `tasks --all --json` | 0.42 s | ~124 MB | n/a |
| self `task gate 0359` | 0.62 s | ~158 MB | n/a |
| self `task provenance 0359 --json` | 0.58 s | ~128 MB | n/a |
| self `workspaces list --json` | 0.20 s | ~76 MB | n/a |
| Nuts Garden `status` | 7.13 s | ~526 MB | 449 |
| Nuts Garden `attention` | 7.46 s | ~526 MB | 449 |
| Nuts Garden `tasks` | 0.39 s | ~90 MB | n/a |
| Nuts Garden `gate 0002` (legacy) | 0.29 s | ~91 MB | n/a |
| Nuts Garden `provenance 0002` | 0.51 s | ~95 MB | n/a |
| Translator Agent `status` | 2.78 s | ~208 MB | 258 |
| Translator Agent `tasks` | 0.50 s | ~116 MB | n/a |
| Media Core `status` | 0.44 s | ~87 MB | 38 |
| Media Core `tasks` | 0.24 s | ~84 MB | n/a |
| Release Watcher `status` | 0.69 s | ~92 MB | 130 |
| Release Watcher `tasks` | 0.22 s | ~77 MB | n/a |

Observations:

- `tasks` is relatively cheap (0.2–0.5 s), so task-file parsing alone is not the
  dominant cost.
- `status` and `attention` are 1.8–19× more expensive than `tasks` depending on
  history size, and scale with Git worktree/lifecycle discovery, not just task
  count.
- Nuts Garden has 224 tasks and 631 evidence lines; Translator has 588 records
  including archived tasks. Both are multi-second, high-RSS commands.
- Self `status` already costs 267 Git subprocesses with no managed workspaces.

## Worktree scaling

Synthetic repository with 211 task contracts and 0/8/16/31 detached worktrees:

| Worktrees | Median `status` | Peak RSS |
| ---: | ---: | ---: |
| 0 | 1.04 s | ~109 MB |
| 8 | 3.89 s | ~122 MB |
| 16 | 7.06 s | ~152 MB |
| 31 | 11.55 s | ~157 MB |

This is approximately linear in wall time for a read-only status command (fit ~1.21 + 0.34x, residuals <=0.41 s); the constant per-worktree cost is the problem, not a nonlinear blowup. The fixture has
no managed workspace records, so the cost is lifecycle-source/Git worktree
discovery, not cleanup classification.

## Verification overhead

Disposable claimed task with one `true` check:

| Run | Wall | RSS |
| ---: | ---: | ---: |
| 1 | 0.49 s | ~83 MB |
| 2 | 0.47 s | ~83 MB |
| 3 | 0.64 s | ~84 MB |

This includes scope checks, evidence/run-journal appends and the Linux guardian
path, but not a real check workload. The fixed per-verify overhead is small
relative to status; the cost of a real check dominates when tests run.

## Preserved-history scaling (F07)

From the corrective audit, a 3,473,487-byte evidence journal repeated in
0/8/16/24/31 receipts:

| Receipts | Sources | Discovery + evidence parse | RSS |
| ---: | ---: | ---: | ---: |
| 0 | 1 | 8 ms | 95 MB |
| 8 | 9 | 969 ms | 436 MB |
| 16 | 17 | 1,545 ms | 547 MB |
| 24 | 25 | 2,003 ms | 656 MB |
| 31 | 32 | 2,372 ms | 749 MB |

This isolates the effect of source count with the same unique evidence bytes.
It is not an empty-vs-full comparison: every receipt carries identical journal
content, so the growth is repeated discovery/validation/parsing and source
bookkeeping, not a different dataset.

## Repeated operations inside one command

`strace` shows 267 Git subprocesses for self `status` and 449 for Nuts Garden.
File-read tracing shows 12,799 `openat` calls (2,319 under `.agentic`) for self
status, and 22,507 (984 under `.agentic`) for Nuts Garden. The most-read single
lifecycle journal was `.agentic/task-reconciliations.jsonl`: 15 opens in one
self status and 32 opens in one Nuts Garden status. Raw data:
`measurements/file-reads.json`.

The task-file parse spans are small; the dominant repeated work is Git and
lifecycle-source discovery. Source inspection finds:

- 12 `listLifecycleSources` call sites in non-test source;
- repeated evidence/baseline reader calls across gate, provenance, recovery,
  verification and workspace paths (the exact count depends on which helper
  boundary is counted; no single global number is claimed);
- workspace status iterates records and can re-query branch/target/reservation
  facts (the v0.6.6 command-local snapshot reduced some of this; it did not
  eliminate repeated lifecycle discovery);
- gate and provenance re-read evidence/baselines independently.

Direct `JSON.parse` call counts were not instrumented because this research did
not modify production code. Journal line counts and the aggregate F07 timing are
the reproducible proxies; the limitation is recorded in
`measurements/README.md`.

## Toolchain/test performance

- Canonical release check on Node 22.22.1: 1,275/1,275 tests, ~507 s coverage
  run, coverage above thresholds.
- Node 24.22.3 c8 coverage OOMed at 4 GB and 6 GB heap on this host. The pinned
  Node 22 toolchain passed. This is a toolchain/host limitation to investigate;
  thresholds were not lowered.
- The test suite is 38,958 lines with a 19,841-line `task.test.ts`; feedback cost
  is dominated by the monolith and real Git fixtures.

## Limitations

- Host load from other agent processes varied; medians are reported, not
  best-case values.
- Downstream copies are clones with copied journals, not live installations.
- The Nuts Garden status can retry on the first run after copy because of the
  diagnostic snapshot; measured runs were warm.
- The worktree fixture uses detached empty worktrees; managed workspace records
  add different costs.
- No production benchmark is claimed. The measurements demonstrate repeated
  work and scaling trends, not universal latency.

## Conclusions for architecture work

1. The largest avoidable cost is repeated Git/lifecycle discovery, not task
   parsing.
2. A command-local immutable lifecycle snapshot is the highest benefit-to-risk
   optimization because it does not change storage or authority.
3. Batching Git queries is the next targeted step; ancestry semantics must be
   preserved.
4. Preserved receipts make the problem worse as history grows (F01/F07); storage
   architecture is Research C, not this task.
