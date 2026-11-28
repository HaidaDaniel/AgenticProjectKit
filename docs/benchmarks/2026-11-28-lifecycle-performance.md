# Cross-worktree lifecycle performance — 2026-11-28

Status: measured benchmark evidence for the v0.6.2 candidate line.

## Provenance

| Item | Value |
| --- | --- |
| Baseline | `be15a0a00e0c18703bab1427a7d59b8463b969fb` (before the Task 0319 projection fix) |
| Measured candidate | `618d5d4473e67ada8bba29ae26ca392d7d47bdc9` (Task 0319 final implementation) |
| Release candidate lineage | later tasks 0321–0323 change ownership, adoption, containment, and context paths; the projection hot path measured here is unchanged except for one `lstat` per current lifecycle journal |
| Benchmark script | [`scripts/benchmarks/lifecycle-benchmark.mjs`](../../scripts/benchmarks/lifecycle-benchmark.mjs) |

The measured candidate is intentionally the commit where the bounded-projection work settled, not the final release SHA. The later release-audit fixes did not alter the evidence/provenance projection algorithms except for current-journal type checks.

## Environment

Linux 6.8.0-151-generic x86_64; Node v24.22.3; pnpm 10.30.3; Git 2.43.0; 4 vCPU AMD Ryzen 3 3200G; 7.64 GiB RAM; `/usr/bin/time` and `strace` available. Wall times include Node startup. No network, LLM, or downstream workload is included.

## Method

Disposable Git fixtures with 1/2/5/13/32 total worktrees, 3 tasks, and 100 evidence records per task per linked worktree. Three repetitions per command; median and p95 (nearest-rank; with n=3 p95 = max). CPU is user+sys; RSS is GNU time maximum RSS. Commands: `status --detail`, `status --json`, `task provenance 0002 --json`, `task gate 0002`.

### `status --detail`

| Worktrees | Baseline wall ms (median/p95) | Candidate wall ms | Baseline CPU ms | Candidate CPU ms | Baseline RSS MiB | Candidate RSS MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 310/310 | 320/320 | 370 | 380 | 81 | 81 |
| 2 | 370/390 | 320/320 | 450 | 390 | 81 | 82 |
| 5 | 440/440 | 360/380 | 520 | 440 | 91 | 89 |
| 13 | 710/720 | 430/430 | 830 | 530 | 117 | 101 |
| 32 | 2110/2130 | 590/590 | 2320 | 740 | 251 | 124 |

### `task provenance`

| Worktrees | Baseline wall ms (median/p95) | Candidate wall ms | Baseline CPU ms | Candidate CPU ms | Baseline RSS MiB | Candidate RSS MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 230/230 | 230/240 | 270 | 270 | 78 | 78 |
| 2 | 310/350 | 240/250 | 350 | 300 | 80 | 80 |
| 5 | 310/370 | 280/280 | 370 | 340 | 99 | 87 |
| 13 | 670/700 | 340/340 | 760 | 430 | 201 | 104 |
| 32 | output-cap | 470/470 | — | 610 | — | 150 |

At 32 worktrees the baseline provenance run exceeded the 64 MiB stdout safety cap (`ENOBUFS`, about 67.2 MB captured); the candidate stayed at 470 ms and about 150 MiB RSS. `status --json` followed the same shape: at 32 worktrees, baseline 2110/2230 ms vs candidate 580/610 ms, RSS 251 vs 124 MiB; `task gate` was 600/620 ms vs 580/590 ms, RSS 165 vs 165 MiB.

## Pathological 77 MiB-class / 3-task fixture

13 linked worktrees plus current, 3 tasks, 79,327,230 bytes (75.7 MiB) aggregate evidence; one run per command, 60 s timeout.

| Command | Baseline | Candidate |
| --- | --- | --- |
| `status --detail` | timed out at 60 s | 1500 ms / 1880 ms CPU / 362 MiB RSS |
| `task provenance` | timed out at 60 s | 1760 ms / 2190 ms CPU / 467 MiB RSS |
| `task gate` | 3020 ms / 3860 ms CPU / 630 MiB RSS | 3390 ms / 3880 ms CPU / 630 MiB RSS |

The historical audit also observed a 77 MiB journal taking about 14 minutes and 1.7 GB before the fix; that exact reproduction was not repeated in this retained run. The measurement here is the conservative 60 s timeout comparison.

## Resource limits

- 32-worktree bound: the candidate exits successfully and reports the bound explicitly; the omitted linked worktree is named in the diagnostic.
- 8 MiB per lifecycle file: oversized files are skipped with a diagnostic; compact status/provenance promote the diagnostic to warnings.
- 64 MiB total: discovery stops with a diagnostic; the projection does not silently treat incomplete data as complete.
- Provenance evidence projection is bounded to the most recent 512 records; a truncation diagnostic is emitted.
- Supersession uses a bounded per-evidence-key recent window with its own diagnostic when the window is hit.

## Measured operation counts

`strace -f -c -e trace=execve,openat` on `status --detail`:

- Git `execve` spans: 50 / 51 / 54 / 62 / 81 for 1 / 2 / 5 / 13 / 32 worktrees.
- `openat`: 1332 (1) → 4343 (32); `read`: 2055 → 6678; `newfstatat`: 2221 → 7398 (counts include Node startup).

## Limitations

- Synthetic fixture only; not a downstream production workload.
- Three repetitions: p95 equals the maximum sample; no p99 or cache-warming control.
- Baseline CPU/RSS are unavailable for the pathological timeout cases.
- Baseline Git/FS counts were not captured; only candidate syscall counts are reported.
- The exact release SHA `9f0d51e` was not re-benchmarked end-to-end; later changes are ownership/containment only.
