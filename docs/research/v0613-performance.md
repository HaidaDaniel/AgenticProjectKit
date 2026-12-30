# v0.6.13 paired performance qualification

This report is a local, disposable-fixture comparison of the pinned v0.6.12
tag (`fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8`, manifest SHA-256
`91e6c736f89473b4e8255e6094a99b14211b42b13b6ead310883fbae0c3cac97`,
distribution SHA-256
`637c7abd07ccc180236c205b2c34204f0a45e26150c481f542100055b7b04c63`)
with the integrated v0.6.13 candidate payload (manifest SHA-256
`91e6c736f89473b4e8255e6094a99b14211b42b13b6ead310883fbae0c3cac97`,
distribution SHA-256
`1843ca240035d24d93538ce1a2f3b75d78991a94e30507a844e71c1c3a314f21`).
The machine-readable report is [v0613-performance.json](v0613-performance.json).
Timings are illustrative local observations, not a universal speedup claim.

## Method

- Workload seed `613`, Linux host, Node `v26.15.0`, pnpm `12.31.0`, Git
  `2.43.0`. Both arms use committed CLI artifacts extracted from Git; no
  source rebuild is inserted into the measurement.
- **164-task ordinary graph:** candidate bulk `tasks inspect --all --include
  deps,policy,context --level 3 --json` is one CLI launch and one inventory
  pass. The reference runs 328 single-task projections at concurrency four
  (full `deps,policy,context` plus summary `deps` projection per task), for
  329 total reference/bulk launches. All 328 reference projections match the
  bulk rows; decisions and selected fields agree.
- **420 active/archived cards:** five alternating-order paired samples
  compare v0.6.12 and candidate `tasks --all --json` decisions and latency.
  The card IDs, states and owners match in every sample. Median/p95 inventory
  times are baseline 252.71/281.81 ms and candidate 268.37/268.51 ms; the
  small median difference is retained as a caveat (baseline p95 is higher and
  this is a five-sample startup-sensitive observation), not hidden.
- **Large binary-heavy archive:** 17 binary files of 1.1 MB each (18.7 MB)
  plus a done card exercise archive preview beyond the former scanner
  bounds. Both arms completed preview; the candidate completed in 265.87 ms
  in this run.
- **Mixed Git history:** the 164-task fixture includes a side branch and merge
  commit; inspection completes deterministically.
- **Direct Git children and valid-evidence reruns:** inspection uses no Git
  children; the guarded verification controls in
  `verification-workflow.test.mjs` retain zero reruns of valid current
  evidence. The 0470 paired report separately records immutable Git lookup
  reuse on the verification hot path.

## Results

| Check | Result |
| --- | --- |
| Reference launches / bulk launches | 329 / 1 |
| Reference projections matching | 328 / 328 |
| Protected task decisions | identical |
| 420-card inventory decisions | identical across 5 paired samples |
| Bulk audit median vs reference per-projection median | 194.31 ms vs 259.34 ms |
| Binary archive beyond former bounds | candidate completed (265.87 ms); baseline completed on this fixture |
| Unsupported baseline cases | v0.6.12 lacks bulk `tasks inspect`; per-task reference projections use the candidate CLI |

## Reproduction and limits

```sh
node --test scripts/benchmarks/v0613.test.mjs scripts/benchmarks/verification-workflow.test.mjs
node scripts/benchmarks/v0613.mjs --prior-ref v0.6.12 \
  --compare docs/research/v0613-performance.json \
  --output tmp/apk/v0613-paired.json
```

The repeat command binds the measured baseline/candidate payload hashes and
deterministic projection/decision counts to the tracked report while allowing
timings to vary. A mismatch exits nonzero; each attempt output can be retained
under a private qualification path. These fixtures do not qualify remote
archive identity, hosted CI, live enrollment or deployment. No regression in
protected decisions or projection parity was observed; the small paired
inventory timing difference is disclosed above rather than explained away.
