# 0385 requalification after independent review

The production revision is `3f2723d17456f7d393dff9b1d7b0d69a52d56cb3`, source tree `340f72bad9b3af9f58c30e82df7d9eb398d34d00`, dist tree `dc8430fda81e6ca5286cb87702e51e2603c61575`. The artifact digest under qualification_io.py is `abd6cf851b29fa2f364689f0a744476a338a182521fa44cd3d8c3dbb3618cbae`. The subsequent evidence and completion commits must preserve both trees. See [the integrated delta](delta-review.md) for the single disposition matrix.

## Final availability series

The [intermediate series](0385-final.md) predates the ownership correction. The [original comparison](0385-availability.md) includes the earlier implementation and the four comparison builds. Keep those measurements. The new series reruns the candidate side only using the same seeds, workloads, local toolchain, elapsed limits, synthetic histories and scoring. These runs occurred later on the same shared host, without interleaving the old builds. The observations are paired by input rather than simultaneous machine load. Keep each runtime separate. The seven refusals during typical polling were four changes in lifecycle ownership journals and three changes in .git during capture.

The [42 fresh trials](observations/owner-events.jsonl.gz) and [summary](observations/owner-summary.json) use [the original plan](0385-plan.md). Each row below includes five two-agent and five four-agent repositories. No ticks were missed. Successful latency includes recapture. The descriptive 95% intervals resample whole trials within each agent count. Zero observed errors cannot establish zero risk. No confidence interval here establishes a population guarantee.

| Archives | Command | Complete | Observed % | Second captures | Successful p50/p95 ms | Active interval | Failed trials | Trial range % | Cluster interval % |
| ---: | --- | ---: | ---: | ---: | --- | --- | ---: | --- | --- |
| 0 | status | 599/600 | 99.833 | 18 | 450/500 | 358/359 | 1 | 98.333–100.0 | 99.5–100.0 |
| 0 | attention | 599/600 | 99.833 | 17 | 449/508 | 360/361 | 1 | 98.333–100.0 | 99.5–100.0 |
| 24 | status | 600/600 | 100.0 | 21 | 469/538 | 359/359 | 0 | 100.0–100.0 | 100.0–100.0 |
| 24 | attention | 598/600 | 99.667 | 20 | 471/532 | 360/362 | 2 | 98.333–100.0 | 99.333–100.0 |
| 100 | status | 599/600 | 99.833 | 32 | 521/1565 | 366/367 | 1 | 98.333–100.0 | 99.5–100.0 |
| 100 | attention | 598/600 | 99.667 | 23 | 524/604 | 363/365 | 2 | 98.333–100.0 | 99.333–100.0 |

All six observed rates meet the 99% criterion. All 90 prepared tasks completed with an acknowledged verification, a single completion, no outstanding task reservation and a passing Historical Gate. Four first done attempts refused under churn. All four succeeded through the fixture's explicit owner, state, evidence and reservation checks and fresh Live Gate before done. The longest typical trial took 123.533 seconds. No mutation retry was added to APK. No lost acknowledged writes or false PASS were observed in the completed controls.

## Limits

Each cell below gives complete responses, exit-zero responses and total calls. These single-trial controls are separate from the typical workload. The 8 live workspace tasks are expected to retain their own reservations. Native indicates whether the simulated slow Git removal actually started. The [separate native-delay trials](observations/owner-admitted.jsonl.gz) and [summary](observations/owner-admitted.json) wait for native admission before starting concurrent updates.

| Profile | Archives | status | attention | Native | Primary cycles completed | Recovered |
| --- | ---: | --- | --- | --- | ---: | ---: |
| history | 0 | 20/20/20 | 20/20/20 | — | 0 | 0 |
| history | 24 | 0/20/20 | 0/20/20 | — | 0 | 0 |
| history | 100 | 0/20/20 | 0/20/20 | — | 0 | 0 |
| idle | 0 | 15/15/15 | 15/15/15 | — | 0 | 0 |
| idle | 24 | 15/15/15 | 15/15/15 | — | 0 | 0 |
| idle | 100 | 15/15/15 | 15/15/15 | — | 0 | 0 |
| pending | 0 | 0/7/14 | 0/6/14 | no | 4 | 0 |
| pending | 24 | 5/5/13 | 1/1/13 | no | 1 | 1 |
| pending | 100 | 2/2/11 | 2/2/12 | no | 3 | 1 |
| stress | 0 | 0/5/15 | 0/6/14 | — | 4 | 0 |
| stress | 24 | 0/5/15 | 0/4/14 | — | 4 | 0 |
| stress | 100 | 0/2/10 | 0/1/11 | — | 2 | 1 |
| pending-admitted | 0 | 7/7/15 | 6/6/14 | yes | 4 | 0 |
| pending-admitted | 24 | 7/7/15 | 5/5/13 | yes | 4 | 0 |
| pending-admitted | 100 | 2/2/11 | 1/1/12 | yes | 2 | 1 |

Under one registration per second plus eight workspaces and primary lifecycle operations, the candidate gave no warning-free responses in the stress profile without removal. Some calls exited zero with a workspace cleanup refusal. On large synthetic histories the compact output truncated repeated informational diagnostics as in the earlier detail controls. Keep these controls adverse. The observed normal-load target does not extend to saturation. Stress throughput and deeper Git optimization are deferred to the v0.6.7 decision.

With simultaneous startup, cleanup refused before Git started at all three archive counts. All three delayed native controls reached Git and finished cleanup. The [pre-GO control](observations/3f2723d/removal-retry.json) independently injected a journal change before native authorization. The intent remained present, nativeStarted stayed false and original task content survived. A supported explicit cleanup retry retired the intent with the same proof. This is separate from the stress runs. No operator override or manual repair of APK metadata was used.

## Review findings and counterexamples

| Review subject | Finding | Regression evidence |
| --- | --- | --- |
| 0383 d431f9a | Hashing worker packages and parsing existing migration shards held the shared lock. The guide promised unprovable recovery. | [Review replay](0383-review-replay.json) measures independent publication during a stalled shard read and checks hashing boundaries. Guardian loss remains fenced and the operator override was removed. |
| 0383 8dbbbcd and ab8b879 | A replacement destination could escape journal witnesses. Worker result races could return a misleading ownership error. The 33-source boundary and staging interruption tests needed correction. | [Destination replacements](0383-destination-proof.json) cover quarantine, move, pre-GO target and administration, and settlement. [Result pairs](0383-result-order.json) require one durable result and a duplicate refusal. See [publication report](0383-publication.md) for earlier corrections, mutation inventory and lock matrix. |
| 0384 ca0c5b9 | Owner sentinel, changed material following release, empty resource and unresolved activation during reclaim. | [Recovery oracles](worker-recovery.json) verify pre-claim refusal and stable claim, baseline and activation counts. |
| 0384 4f0b485 | Dogfood evidence ID and review family boundaries at 160/161 units. | [Review corrections](worker-issuance.md) and the CLI tests check rejection before issuance, family binding, old sessions and one-time review spend. |
| 0385 8eff86f | An incomplete diagnostic could be discarded during independent lock churn. The harness missed some unavailable projections and lacked watchdog and retry counts. | The source tests combine corrupted evidence, invalid receipt and malformed removal intent with lock churn. Typed transient changes use one entirely fresh capture. The measured streams retain warnings, failures, timing and actual capture counts. |
| 0385 d1eaeaf | Incomplete linked evidence gave a false Live PASS and attention recommended completion. The local hook could accept two failing Git status calls. Generated command expectations were stale. | [Independent refusal and correction](0385-regressions.md), [paired Gate experiment](observations/gate-integrity.json) and the source test introducing damage after the first projection. The hook and workflow tests inject Git exit 73 with empty stdout. CLI tests compare the full typed build-current command for both package managers. |
| 0385 4a81106 | Unreadable linked recovery history still allowed Live PASS on both clean committed and dirty inputs. Six F08 cases expected a live pass before refusal by done. | [Ownership proof](0385-regressions.md) and [paired controls](observations/gate-ownership.json) exercise both Gate stages and restored proof identity. The independent two-capture probe blocks the second read. The F08 tests require refusal at both Live Gate and done and preserve positive histories. |

## Reproduction

Run the commands in [the regression instructions](0385-regressions.md) with these runtime trees. In addition, run `python3 -B docs/audits/v066-final-corrective/replay/removal-retry.py` from the repository root. The [final replay](observations/3f2723d/) passed the unmodified 77 barrier assertions, 23 worker boundaries, ten activation/claim interruption paths, four review-budget scenarios, conflict, stale registration and 31/32/33/100 archive controls. Across 64 successful publication links, nearest-rank p50/p95/max link latency was 0.041/0.137/0.882 ms and hold 2.426/5.563/8.178 ms. These link latencies exclude failed lock attempts. Whole-operation wait estimates remain in the 0383 report.

For the full matched experiment run `bash docs/audits/v066-final-corrective/a18-run.sh 3f2723d`. For candidate-only measurements extract `git archive 3f2723d dist package.json` into an empty scratch directory and export APK_CLI as its absolute dist/cli/index.js path. Run a18.py with arguments `3f2723d ARCHIVES SEED PROFILE`, one fresh repository per invocation. Iterate seeds 38500–38509 in order with 0/24/100 archives per seed for typical. Use seed 38511 for idle, stress, pending and history, then pending-admitted separately. Concatenate each series of JSON lines, gzip and pass it to a18-summary.py. Host paths, lock PIDs and hostnames in exported messages are redacted. All performance observations are local synthetic workloads. They cannot establish availability in an arbitrary downstream repository.
