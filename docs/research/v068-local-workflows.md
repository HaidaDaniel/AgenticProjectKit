# Local verification workflows for v0.6.8

Keep `--expect-plan` optional. Across ten synthetic pairs it prevented all
five deliberately stale check launches. The median **paired** change in
claim-to-integration time was **+614.5 ms**. These short checks do not
establish a throughput gain. Real drift frequency remains unknown.

[Recorded observations and summary](v068-local-workflows.json) compare
`0c2b359` (plan plus ordinary resume) with `e8f56bb` (plan plus guarded
resume). The comparison includes all intervening branch changes. Neither
arm uses a result cache. Both use the same installed dependencies and
the commits have identical lockfiles.

## Observations

All ten tasks per arm reached a current local pass and a verified local
fast-forward. A second resume selected the same evidence and launched
zero further commands. The baseline ran 15 checks, including five failures
on stale input. The guarded arm ran 10 checks. Its five refusals left the
run journal empty. The baseline spent 397 ms inside the five failing
commands in total. Refusal still incurs CLI and snapshot costs.

| Measured interval in ms | Baseline median | Baseline p95 | Guarded median | Guarded p95 |
|---|---:|---:|---:|---:|
| Idle status before claim | 543.5 | 704 | 595 | 841 |
| First plan | 449.5 | 652 | 505 | 551 |
| Stale attempt, five pairs | 623 | 900 | 564 | 586 |
| Valid verification | 714.5 | 1172 | 1080.5 | 1212 |
| Resume after success | 614 | 894 | 921 | 1250 |
| Gate | 431.5 | 679 | 544 | 647 |
| Claim through local integration | 4751 | 6237 | 5259.5 | 6081 |

Median within-pair wall differences were +692 ms for unchanged inputs
and +594 ms for changed inputs. A difference of independently pooled
medians gives a different statistic. The measured batches including idle
status averaged 1425 and 1230 completions per hour respectively when
extrapolated from just 25.258 and 29.257 seconds of baseline and guarded
batch time. This rate measures the fixture alone.

Idle p95 rose 19.5%, exceeding the proposed 10% margin, even with 57 Git
starts in every idle invocation. At ten observations the nearest-rank
p95 is the maximum. Variable host load, instrumentation and arm order
limit attribution. The guarded first plan stayed under the proposed 2 s
budget here. These results do not qualify a general performance change
or justify a speculative cache.

## Reproduce locally

Use Linux, the recorded Node and Git versions, tar, both commit objects
and the repository's installed dependencies. From the APK checkout run

```sh
node --test scripts/benchmarks/verification-workflow.test.mjs
node scripts/benchmarks/verification-workflow.mjs --sample
```

The test validates the recorded summary and exercises two live local pairs.
The sample prints fresh JSON. Timings vary. Each arm uses its fixed
`dist` and package metadata from a local Git archive. Synthetic projects
are created under a unique directory in `tmp/apk` and removed on exit.
No remote, hosted service, real consumer, VM or model is involved.

- Batches of 1, 1, 2, 2 and 4 actors alternate which arm goes first.
  Actors use independent repositories, so there is no shared-writer
  contention. Task number n writes 500 × n sorted records. The check
  validates ordering and a derived field. These are variations of one
  workload, with no representative sample of engineering or human work.
- Odd IDs change a value after planning. Each arm restores the bytes
  and runs `git update-index --refresh` before replanning. This explicit
  fixture step is timed. During setup, reading the restored tree without
  a refresh exposed an index rewrite and a refused snapshot. That trial
  was discarded before collecting the paired sample.
- A separate eleventh pair requires hosted evidence outside the selected
  profile. Local verification and reuse both report overall failure.
  Both gates show a current local pass and a missing hosted result.
  Neither project is integrated. Wall time ends at the gate for this pair,
  excluded from all performance aggregates. No actual CI wait, operator
  time, blocked wait, power failure, token cost or cache state was measured.
- Monotonic wall times include CLI launches. Batch times include the idle
  probe and exclude repository setup. Individual workflow wall times start
  after that probe. `commandMs` comes from the verifier. `checkBodyMs`
  measures the fixture's read and computation inside the child process.
  Local command times are nested within verification. Never sum them
  into the workflow total.
- An in-process Node observer counts direct Git children, async
  `FSREQPROMISE` resources and V8 calls to the synchronous functions
  `parseTaskMarkdown` and `hashCandidatePart`. The last metric includes
  contract and plan hashing. It cannot count whole candidate proofs.
  The gate checks the selected evidence ID and candidate in every run.
  These counters exclude the driver's own Git operations and check
  subprocess internals. Profiling adds overhead in both arms.
