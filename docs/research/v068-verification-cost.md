# Git cost in guarded verification

Task 0423 found a specific cost in a task resumed after a merge. On
`5a5f50b`, Git read the same four trees once per changed path for each
merge proof. This is a candidate for bounded, command-local batching.
Keep the checks of both parents, the merge base and the result. Keep
live HEAD, lifecycle and worktree witnesses fresh.

## Before optimization

Two runs of the same build on Linux with Node 26.15.0 and Git 2.43.0
used a completed guide task with 24 files and one task card. The
original task was released before the guide work and reclaimed after
the merge. A deliberate edit invalidated the first plan. Both runs
refused the stale check, executed one valid check, reused its evidence
on resume, passed Gate and integrated locally.

| Observation from reclaim through integration | First run | Second run |
|---|---:|---:|
| Elapsed ms | 14,419 | 16,133 |
| Direct Git children | 3,258 | 3,258 |
| Git interval union in ms | 10,050 | 11,532 |
| ls-tree children | 2,222 | 2,222 |
| ls-tree interval union in ms | 6,761 | 7,809 |
| rev-parse children | 299 | 299 |
| Other Git children | 737 | 737 |

The separate missing-hosted-proof control stayed blocked twice with
374 direct Git starts each and zero ls-tree calls. These two runs locate
a cost. They cannot estimate how often real projects incur it.

## Repeat locally

Run from the APK root with the installed dependencies. The probe below
executes the same trusted CLI twice. Use only trusted local APK commits
for the comparison because it runs their committed JavaScript.

```sh
node scripts/benchmarks/verification-workflow.mjs --probe 5a5f50b46e94db6aa5f38dbb05233699d187fe14
node scripts/benchmarks/verification-workflow.mjs --compare "$(git rev-parse HEAD)"
```

Both arms use `--expect-plan` in these modes. The earlier
[guard study](v068-local-workflows.md) keeps its original `--sample`
and `--smoke` modes and commits. All projects are disposable local Git
repositories. Setup, including a real side-task verification and merge,
precedes the idle status and timed claim. The harness checks the inherited
parent, attributed paths, prior journal records, check launches, evidence
selection, gate result and fast-forward. A missing external check must
remain missing.

The observer records monotonic intervals from Node's child process
notification through close. It merges overlapping intervals inside each
CLI process and sums sequential invocations, rounding to milliseconds
per invocation. Category unions overlap. This includes scheduling, pipe
and observer costs. It excludes commands launched by checks, the fixture
driver and Git itself. The benchmark exports aggregate counts and times
without Git arguments. An interval is elapsed time with a child in flight
and does not establish CPU usage or time saved by removing it.

## Comparison design

Before changing product code, fix ten pairs with guide sizes of 0, 24, 8,
32, 0, 48, 1, 12, 24 and 40 files. Zero selects a linear history.
Alternate batch order with one, two and four independent actors, inject
a stale edit on odd IDs and keep the held pair outside the distribution.
This deliberately overrepresents merges. Compare median within-pair
percentage savings in claim-to-integration time, p95 of the first plan
on merge cases and idle status p95 across all ten. Use the proposed local
targets of 10% median savings, 20% lower merge-plan p95 and at most 10%
higher idle p95, with identical proof outcomes. Report misses. With
ten samples the nearest-rank p95 is the maximum. These are local
observations, outside the CI pass criteria. No hosted latency, user time,
consumer activity, cache state or production workload mix was measured.

## Results for the batched reader

The [recorded observations](v068-merge-comparison.json) support keeping
the bounded merge optimization in the local v0.6.8 candidate. The
comparison uses `5a5f50b` and `d15fb5b` with Node 26.15.0 and Git 2.43.0.
Both builds used the same installed dependencies and the same guard.
Each of the ten pairs integrated, with exactly one successful check per
arm and no extra launch on resume. Each arm rejected five stale requests
before starting checks. The eleventh pair retained the missing hosted
result and stayed out of the timing summary.

| Prespecified measure | Observed | Local target |
|---|---:|---:|
| Median percentage saved per pair | 31.63% | at least 10% |
| First plan p95, eight merge cases | 2,947 to 1,144 ms (61.18% lower) | at least 20% lower |
| Idle status p95, ten cases | 982 to 1,073 ms (9.27% higher) | at most 10% higher |

Compute percentage savings for each pair as 100 times the difference
between baseline and candidate wall times divided by that baseline.
The median absolute time saved per pair was 4,483 ms. The median number
of ls-tree calls in the eight merge cases fell from 2,020 to 90.
Across all ten pairs, the change in Git starts was exactly the change
in ls-tree starts. Seven pairs improved. The two linear cases took
230 and 234 ms longer, and the one-file merge took 10 ms longer.

The idle result is close to the proposed limit. Idle median also rose
from 663.5 to 734.5 ms. Both versions launched 57 Git children and
zero ls-tree children in every idle observation. The measurements cannot
separate load or batch effects from other latency changes. Real workload
frequency, user wait and hosted execution remain open. These figures
support a local decision for this merge path only. Keep the preflight
guard optional and make no general speedup or publication claim.

The merge reader groups literal pathspecs by depth, then applies the
existing argument budget. Separate depths protect directory entries
during file-to-directory changes. Nothing survives the proof. Local
controls matched 169 individual tree queries per object format (SHA-1
and SHA-256), including missing paths, directories, symlinks, wildcard
characters and newlines. The source regression uses a real merged task,
crosses the argument budget and checks rejection of truncated or failed
listings.

To repeat the comparison and check the saved summary, run

```sh
node scripts/benchmarks/verification-workflow.mjs --compare d15fb5b0f5f629984adcdc50dcb4bd7402046ac7
node --test --test-name-pattern 'recorded guarded comparison' scripts/benchmarks/verification-workflow.test.mjs
```
