# Intermediate requalification before ownership review

The production revision is `37feb6878872141e46a698343ba65f4596579496`, source tree `45f7cea0cbcec4e0151dfa982f941ba320587587`, dist tree `0e2ca604d0c0ebd15e5311d9b472fb75ea232637`. The artifact digest under qualification_io.py is `70df101f793bd964e3f07a4569561566f18be472644097e5af4f9f5df2d68659`. Review of 4a81106 found incomplete live ownership checks. The [replacement series](0385-owner.md) supersedes these results. See [the integrated delta](delta-review.md) for the single disposition matrix.

## Final availability series

The [original comparison](0385-availability.md) includes the earlier implementation and the four comparison builds. Keep those measurements. The new series reruns the candidate side only using the same seeds, workloads, local toolchain, elapsed limits, synthetic histories and scoring. These runs occurred later on the same shared host, without interleaving the old builds. The observations are paired by input rather than simultaneous machine load. Do not pool the two candidate samples.

The [42 fresh trials](observations/final-events.jsonl.gz) and [summary](observations/final-summary.json) use [the original plan](0385-plan.md). Each row below includes five two-agent and five four-agent repositories. No ticks were missed. Successful latency includes recapture. The descriptive 95% intervals resample whole trials within each agent count. Zero observed errors cannot establish zero risk. No confidence interval here establishes a population guarantee.

| Archives | Command | Complete | Observed % | Second captures | Successful p50/p95 ms | Active interval | Failed trials | Trial range % | Cluster interval % |
| ---: | --- | ---: | ---: | ---: | --- | --- | ---: | --- | --- |
| 0 | status | 600/600 | 100.0 | 19 | 455/503 | 359/359 | 0 | 100.0–100.0 | 100.0–100.0 |
| 0 | attention | 599/600 | 99.833 | 19 | 459/514 | 360/361 | 1 | 98.333–100.0 | 99.5–100.0 |
| 24 | status | 600/600 | 100.0 | 20 | 474/531 | 360/360 | 0 | 100.0–100.0 | 100.0–100.0 |
| 24 | attention | 598/600 | 99.667 | 20 | 481/536 | 360/362 | 2 | 98.333–100.0 | 99.333–100.0 |
| 100 | status | 599/600 | 99.833 | 28 | 527/625 | 364/365 | 1 | 98.333–100.0 | 99.5–100.0 |
| 100 | attention | 598/600 | 99.667 | 23 | 534/609 | 363/365 | 2 | 98.333–100.0 | 99.333–100.0 |

All six observed rates meet the 99% criterion. All 90 prepared tasks completed with an acknowledged verification, a single completion, no outstanding task reservation and a passing Historical Gate. Five first done attempts refused under churn. All five succeeded through the fixture's explicit owner, state, evidence and reservation checks and fresh Live Gate before done. The longest typical trial took 123.279 seconds. No mutation retry was added to APK. No lost acknowledged writes or false PASS were observed in the completed controls.

## Limits

Each cell below gives complete responses, exit-zero responses and total calls. These single-trial controls are separate from the typical workload. The 8 live workspace tasks are expected to retain their own reservations. Native indicates whether the simulated slow Git removal actually started. The [separate native-delay trials](observations/final-admitted.jsonl.gz) and [summary](observations/final-admitted.json) wait for native admission before starting concurrent updates.

| Profile | Archives | status | attention | Native | Primary cycles completed | Recovered |
| --- | ---: | --- | --- | --- | ---: | ---: |
| history | 0 | 20/20/20 | 20/20/20 | — | 0 | 0 |
| history | 24 | 0/20/20 | 0/20/20 | — | 0 | 0 |
| history | 100 | 0/20/20 | 0/20/20 | — | 0 | 0 |
| idle | 0 | 15/15/15 | 15/15/15 | — | 0 | 0 |
| idle | 24 | 15/15/15 | 15/15/15 | — | 0 | 0 |
| idle | 100 | 15/15/15 | 15/15/15 | — | 0 | 0 |
| pending | 0 | 6/6/15 | 3/3/15 | yes | 1 | 1 |
| pending | 24 | 1/1/12 | 4/4/12 | no | 1 | 1 |
| pending | 100 | 2/3/11 | 2/2/11 | no | 1 | 1 |
| stress | 0 | 0/6/15 | 0/5/14 | — | 4 | 0 |
| stress | 24 | 0/5/13 | 0/6/14 | — | 4 | 0 |
| stress | 100 | 0/2/11 | 0/1/11 | — | 2 | 1 |
| pending-admitted | 0 | 7/7/15 | 6/6/14 | yes | 4 | 0 |
| pending-admitted | 24 | 7/7/14 | 9/9/13 | yes | 4 | 0 |
| pending-admitted | 100 | 1/1/13 | 5/5/12 | yes | 2 | 1 |

Under one registration per second plus eight workspaces and primary lifecycle operations, the candidate gave no warning-free responses in the stress profile without removal. Some calls exited zero with a workspace cleanup refusal. On large synthetic histories the compact output truncated repeated informational diagnostics as in the earlier detail controls. Keep these controls adverse. The observed normal-load target does not extend to saturation. Stress throughput and deeper Git optimization are deferred to the v0.6.7 decision.

With simultaneous startup, cleanup refused before Git started at 24 and 100 archives. All three delayed native controls reached Git and finished cleanup. The [pre-GO control](observations/37feb68/removal-retry.json) independently injected a journal change before native authorization. The intent remained present, nativeStarted stayed false and original task content survived. A supported explicit cleanup retry retired the intent with the same proof. This is separate from the stress runs. No operator override or manual repair of APK metadata was used.

## Review findings and counterexamples

| Review subject | Finding | Regression evidence |
| --- | --- | --- |
| 0383 d431f9a | Hashing worker packages and parsing existing migration shards held the shared lock. The guide promised unprovable recovery. | [Review replay](0383-review-replay.json) measures independent publication during a stalled shard read and checks hashing boundaries. Guardian loss remains fenced and the operator override was removed. |
| 0383 8dbbbcd and ab8b879 | A replacement destination could escape journal witnesses. Worker result races could return a misleading ownership error. The 33-source boundary and staging interruption tests needed correction. | [Destination replacements](0383-destination-proof.json) cover quarantine, move, pre-GO target and administration, and settlement. [Result pairs](0383-result-order.json) require one durable result and a duplicate refusal. See [publication report](0383-publication.md) for earlier corrections, mutation inventory and lock matrix. |
| 0384 ca0c5b9 | Owner sentinel, changed material following release, empty resource and unresolved activation during reclaim. | [Recovery oracles](worker-recovery.json) verify pre-claim refusal and stable claim, baseline and activation counts. |
| 0384 4f0b485 | Dogfood evidence ID and review family boundaries at 160/161 units. | [Review corrections](worker-issuance.md) and the CLI tests check rejection before issuance, family binding, old sessions and one-time review spend. |
| 0385 8eff86f | An incomplete diagnostic could be discarded during independent lock churn. The harness missed some unavailable projections and lacked watchdog and retry counts. | The source tests combine corrupted evidence, invalid receipt and malformed removal intent with lock churn. Typed transient changes use one entirely fresh capture. The measured streams retain warnings, failures, timing and actual capture counts. |
| 0385 d1eaeaf | Incomplete linked evidence gave a false Live PASS and attention recommended completion. The local hook could accept two failing Git status calls. Generated command expectations were stale. | [Independent refusal and correction](0385-regressions.md), [paired Gate experiment](observations/gate-integrity.json) and the source test introducing damage after the first projection. The hook and workflow tests inject Git exit 73 with empty stdout. CLI tests compare the full typed build-current command for both package managers. |

## Reproduction

Run the commands in [the regression instructions](0385-regressions.md) with these runtime trees. In addition, run `python3 -B docs/audits/v066-final-corrective/replay/removal-retry.py` from the repository root. The [final replay](observations/37feb68/) passed the unmodified 77 barrier assertions, 23 worker boundaries, ten activation/claim interruption paths, four review-budget scenarios, conflict, stale registration and 31/32/33/100 archive controls. The first F02 invocation stopped on an unlisted refusal message, “repository root is unavailable for containment check”. It did not reach its final historical assertion and receives no credit. The next invocation reached the barrier, refused the late writer, completed removal and rechecked the original proof with the unchanged oracle. Across 64 successful publication links in the final matrix, link latency p50/p95/max was 0.042/0.141/0.895 ms and hold 2.418/5.966/9.189 ms. These link latencies exclude failed lock attempts. Whole-operation wait estimates remain in the 0383 report.

For the full matched experiment run `bash docs/audits/v066-final-corrective/a18-run.sh 37feb68`. For candidate-only measurements extract `git archive 37feb68 dist package.json` into an empty scratch directory and export APK_CLI as its absolute dist/cli/index.js path. Run a18.py with arguments `37feb68 ARCHIVES SEED PROFILE`, one fresh repository per invocation. Iterate seeds 38500–38509 in order with 0/24/100 archives per seed for typical. Use seed 38511 for idle, stress, pending and history, then pending-admitted separately. Concatenate each series of JSON lines, gzip and pass it to a18-summary.py. Host paths, lock PIDs and hostnames in exported messages are redacted. All performance observations are local synthetic workloads. They cannot establish availability in an arbitrary downstream repository.
