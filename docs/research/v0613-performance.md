# v0.6.13 paired performance qualification

This report is a local, disposable-fixture comparison of the pinned v0.6.12
tag (`fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8`, manifest SHA-256
`91e6c736f89473b4e8255e6094a99b14211b42b13b6ead310883fbae0c3cac97`,
distribution SHA-256
`637c7abd07ccc180236c205b2c34204f0a45e26150c481f542100055b7b04c63`)
with the final corrective v0.6.13 distribution (measured at commit
`a51cd921138ac08f1bfcb388b1aa319c336490dc`, manifest SHA-256
`ccd1d8e8946778ad51d1a60830c7661e8da2d0323936b6c4564b667b22e80e63`,
distribution SHA-256
`75c318a7b54262323fd0bd24d845b7daca4800211aa63242a7e92bcd4841bcfb`).
The machine-readable report is [v0613-performance.json](v0613-performance.json).
Timings are illustrative local observations, not a universal speedup claim.

## Method

- Workload seed `613`, Linux host, Node `v22.24.0`, pnpm `12.31.0`, Git
  `2.43.0`. Both arms use committed CLI artifacts extracted from Git; no
  source rebuild is inserted into the measurement. This rerun uses the
  required release toolchain instead of the earlier non-release Node sample
  and measures the dist after the final corrective source changes.
- **164-task ordinary graph:** three alternating samples each run one complete
  candidate bulk `tasks inspect --all --include deps,policy,context --level 3
  --json` audit and one complete reference audit of 328 single-task
  projections at concurrency four (full `deps,policy,context` plus summary
  `deps` per task), 329 launches per sample. All 328 reference projections
  match the bulk rows in every sample; decisions and selected fields agree.
  Complete reference wall time is elapsed wall time for the whole concurrent
  audit, not the slowest child. Median bulk audit time is 235.44 ms compared
  with median complete reference wall time 30,826.49 ms; all raw samples are
  retained in the JSON report.
- **Measured counters:** the existing verification observer records child Git
  children, files read and bytes decoded for both arms. Per complete reference
  audit the observed median is 71,504 files read, 524,859,696 bytes decoded
  and 0 direct Git children; for one bulk audit the observed median is 218
  files, 1,600,182 bytes and 0 direct Git children. The observed peak child
  process `maxRSS` is 81,932 KiB (83,898,368 bytes). First complete bulk launch
  took 266.75 ms and later complete bulk launches had median 235.44 ms; these
  are first-versus-later observations on one host without flushing OS caches.
- **Verification stale refusal and valid resume:** both v0.6.12 and the
  candidate ran the same disposable task under the verification observer. A
  stale plan was refused in both arms (2 observed stale refusals, no check
  launches before refusal), a fresh plan passed in both arms, and `--resume`
  reused current evidence with action `reuse`, no new check launches and zero
  valid reruns in both arms.
- **420 active/archived cards:** five alternating-order paired samples
  compare v0.6.12 and candidate `tasks --all --json` decisions and latency.
  Card IDs, states and owners match in every sample. Median/p95 inventory
  times are baseline 294.04/311.34 ms and candidate 325.5/366.41 ms; the
  candidate is slower than v0.6.12 in this run and the small paired sample is
  retained as a caveat rather than hidden.
- **Large binary-heavy archive:** 17 binary files of 1.1 MB each (18.7 MB)
  plus a done card exercise archive preview beyond the former scanner bounds.
  The v0.6.12 preview exits zero but records 17 skip reasons for files over
  the 1,048,576-byte safety limit, so its support is derived from the decision
  and skip reasons (`skipped`, unsupported). The candidate decides `archive`
  with no skip reasons and is supported (312.93 ms in this run).
- **Mixed Git history:** the 164-task fixture includes a side branch and merge
  commit; inspection completes deterministically.

## Results

| Check | Result |
| --- | --- |
| Reference launches / bulk launches | 329 / 1 per sample; 3 alternating samples |
| Reference projections matching | 328 / 328 in every sample |
| Bulk vs complete reference median wall | 235.44 ms vs 30,826.49 ms |
| Protected task decisions | identical across projections and samples |
| 420-card inventory decisions | identical across 5 paired samples |
| Stale refusals / valid-evidence reruns | 2 observed refusals / 0 reruns in both arms |
| Binary archive beyond former bounds | candidate `archive`; baseline `skipped` with 17 skip reasons over 1,048,576 bytes |
| Observed peak child `maxRSS` | 81,932 KiB (83,898,368 bytes) |
| Unsupported baseline cases | v0.6.12 lacks bulk `tasks inspect`; per-task reference projections use the candidate CLI |

## Material regressions and previous samples

The release-toolchain samples are slower in absolute wall time than the earlier
non-release Node sample: the median bulk audit is 235.44 ms and the complete
reference audit is 30,826.49 ms. Both arms changed toolchain version together,
so the paired same-run comparison remains the basis for the roughly maintained
bulk advantage; the absolute increase is disclosed rather than attributed to
the bulk command alone. The candidate payload also contains the small dist
changes from 0494 through 0496 and 0499.

The 420-card inventory median and p95 are both slower for the candidate than
for v0.6.12 in this run (325.5/366.41 ms versus 294.04/311.34 ms). The candidate
p95 was already slower than v0.6.12 in the previous samples; the median
regressed in this release-toolchain run. The five alternating paired samples
show every candidate observation above its paired baseline observation, so
the regression is retained as an observed caveat rather than averaged away;
small sample size, Node version and the small candidate dist change prevent a
causal claim.

The archive preview remains slower than v0.6.12 (312.93 ms versus 190.41 ms),
and its absolute time increased against the earlier non-release Node sample. That comparison
is not like-for-like work: v0.6.12 exits zero only after skipping all 17 files
over 1,048,576 bytes, while the candidate actually archives them. The
regression was already present in the previous samples and the candidate
decision remains `archive` with no skip reasons.

## Unmeasured gaps

- Host-wide memory and OS file-cache memory are not measured; the reported
  peak is the maximum child-process `maxRSS` reported by the observer only.
- Cold and warm latency use the first versus later complete bulk launches on
  one prepared fixture without flushing OS caches; they are not strict
  cold-cache or long-run measurements.
- Hosted CI, network filesystems and multi-host variance are outside these
  local fixture measurements. No remote archive, hosted CI, enrollment or
  deployment is qualified by this report.

## Reproduction and limits

```sh
node --test scripts/benchmarks/v0613.test.mjs scripts/benchmarks/verification-workflow.test.mjs
node scripts/benchmarks/v0613.mjs --prior-ref v0.6.12 \
  --compare docs/research/v0613-performance.json \
  --output tmp/apk/v0613-paired.json
```

The repeat command binds measured baseline/candidate payload hashes,
deterministic projection/decision counts, measured counters, verification
observations and archive decisions/skip reasons to the tracked report while
allowing timings to vary. A mismatch exits nonzero; each attempt output can be
retained under a private qualification path.
