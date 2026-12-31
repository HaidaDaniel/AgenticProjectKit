# v0.6.13 paired performance qualification

This report is a local, disposable-fixture comparison of the pinned v0.6.12
tag (`fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8`, manifest SHA-256
`91e6c736f89473b4e8255e6094a99b14211b42b13b6ead310883fbae0c3cac97`,
distribution SHA-256
`637c7abd07ccc180236c205b2c34204f0a45e26150c481f542100055b7b04c63`)
with the corrected v0.6.13 distribution (measured at commit
`53b9f5a8f886cc23333119e45827923417e061e9`, manifest SHA-256
`ccd1d8e8946778ad51d1a60830c7661e8da2d0323936b6c4564b667b22e80e63`,
distribution SHA-256
`f79a8d373df8e0e566c203ebd79cffa10035289738fcfecf79e25660a1b903aa`).
The machine-readable report is [v0613-performance.json](v0613-performance.json).
Timings are illustrative local observations, not a universal speedup claim.

## Method

- Workload seed `613`, Linux host, Node `v26.15.0`, pnpm `12.31.0`, Git
  `2.43.0`. Both arms use committed CLI artifacts extracted from Git; no
  source rebuild is inserted into the measurement.
- **164-task ordinary graph:** three alternating samples each run one complete
  candidate bulk `tasks inspect --all --include deps,policy,context --level 3
  --json` audit and one complete reference audit of 328 single-task
  projections at concurrency four (full `deps,policy,context` plus summary
  `deps` per task), 329 launches per sample. All 328 reference projections
  match the bulk rows in every sample; decisions and selected fields agree.
  Complete reference wall time is elapsed wall time for the whole concurrent
  audit, not the slowest child. Median bulk audit time is 214.17 ms compared
  with median complete reference wall time 28,575.96 ms; all raw samples are
  retained in the JSON report.
- **Measured counters:** the existing verification observer records child Git
  children, files read and bytes decoded for both arms. Per complete reference
  audit the observed median is 17,384 files read, 496,287,616 bytes decoded
  and 0 direct Git children; for one bulk audit the observed median is 53
  files, 1,513,072 bytes and 0 direct Git children. The observed peak child
  process `maxRSS` is 85,928 KiB (87,990,272 bytes). First complete bulk launch
  took 215.71 ms and later complete bulk launches had median 211.37 ms; these
  are first-versus-later observations on one host without flushing OS caches.
- **Verification stale refusal and valid resume:** both v0.6.12 and the
  candidate ran the same disposable task under the verification observer. A
  stale plan was refused in both arms (2 observed stale refusals, zero check
  launches before refusal), a fresh plan passed in both arms, and `--resume`
  reused current evidence with action `reuse`, no new check launches and zero
  valid reruns in both arms.
- **420 active/archived cards:** five alternating-order paired samples
  compare v0.6.12 and candidate `tasks --all --json` decisions and latency.
  Card IDs, states and owners match in every sample. Median/p95 inventory
  times are baseline 273.45/278.01 ms and candidate 279.83/298.42 ms; the
  small candidate difference is retained as a caveat rather than hidden.
- **Large binary-heavy archive:** 17 binary files of 1.1 MB each (18.7 MB)
  plus a done card exercise archive preview beyond the former scanner bounds.
  The v0.6.12 preview exits zero but records 17 skip reasons for files over
  the 1,048,576-byte safety limit, so its support is derived from the decision
  and skip reasons (`skipped`, unsupported). The candidate decides `archive`
  with no skip reasons and is supported (279.65 ms in this run).
- **Mixed Git history:** the 164-task fixture includes a side branch and merge
  commit; inspection completes deterministically.

## Results

| Check | Result |
| --- | --- |
| Reference launches / bulk launches | 329 / 1 per sample; 3 alternating samples |
| Reference projections matching | 328 / 328 in every sample |
| Bulk vs complete reference median wall | 214.17 ms vs 28,575.96 ms |
| Protected task decisions | identical across projections and samples |
| 420-card inventory decisions | identical across 5 paired samples |
| Stale refusals / valid-evidence reruns | 2 observed refusals / 0 reruns in both arms |
| Binary archive beyond former bounds | candidate `archive`; baseline `skipped` with 17 skip reasons over 1,048,576 bytes |
| Observed peak child `maxRSS` | 85,928 KiB (87,990,272 bytes) |
| Unsupported baseline cases | v0.6.12 lacks bulk `tasks inspect`; per-task reference projections use the candidate CLI |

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
