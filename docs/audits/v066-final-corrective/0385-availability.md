# A18 diagnostic availability

The [predeclared plan](0385-plan.md) defines the sample and criterion. Use [the serial driver](a18-run.sh) from the repository root with argument `c2abc26` to run the fixtures. The [171 raw records](observations/events.jsonl.gz) contain 120 typical trials, three incompatible setups and 48 controls. Raw records retain synthetic IDs. The local home, host and lock PIDs are redacted. Run `python3 -B docs/audits/v066-final-corrective/a18-summary.py docs/audits/v066-final-corrective/observations/events.jsonl.gz` to regenerate the [tables and per-trial counts](observations/summary.json).

## Typical workload

Each cell gives successful invocations over observed invocations and successful p50/p95 in milliseconds. A failed capture, incomplete response or timeout counts against the command. Missed ticks are shown separately. The three unsupported cells have no valid denominator. v0.6.5 refused ignored runtime files before preservation. Research D refused 100 receipts at its 32-receipt bound.

| Build | Archived | status | attention |
| --- | ---: | --- | --- |
| v0.6.5 | 0 | 593/600 (98.833%) 492/819 | 593/600 (98.833%) 500/791 |
| v0.6.5 | 24 | unsupported | unsupported |
| v0.6.5 | 100 | unsupported | unsupported |
| 467ad44 | 0 | 589/600 (98.167%) 516/679 | 596/600 (99.333%) 522/687 |
| 467ad44 | 24 | 586/600 (97.667%) 622/996 | 588/600 (98.0%) 632/970 |
| 467ad44 | 100 | unsupported | unsupported |
| ada152b | 0 | 578/600 (96.333%) 448/527 | 573/600 (95.5%) 449/517 |
| ada152b | 24 | 570/599 (95.159%) 474/645 | 566/600 (94.333%) 475/654 |
| ada152b | 100 | 569/600 (94.833%) 491/613 | 574/600 (95.667%) 492/601 |
| 13de98a | 0 | 577/600 (96.167%) 489/681 | 575/600 (95.833%) 491/688 |
| 13de98a | 24 | 575/600 (95.833%) 504/621 | 577/600 (96.167%) 511/602 |
| 13de98a | 100 | 570/599 (95.159%) 541/718 | 572/598 (95.652%) 554/760 |
| c2abc26 | 0 | 582/582 (100.0%) 493/1189 | 582/585 (99.487%) 496/852 |
| c2abc26 | 24 | 595/598 (99.498%) 506/614 | 593/597 (99.33%) 512/631 |
| c2abc26 | 100 | 599/600 (99.833%) 554/895 | 599/600 (99.833%) 563/839 |

## Candidate detail

The active interval runs from first prepare to the end of the last writer invocation started before the 120 s cutoff. It includes gaps between writers. Intervals resample ten whole trials within two agent-count strata. The 99% threshold applies to the observed rate over the full window in each cell. A lower bound below 99% and a degenerate interval both limit inference.

| Archived | Command | Missed ticks | Second captures | Active successes | Trials with failures | Trial range % | Cluster 95% interval % |
| ---: | --- | ---: | ---: | ---: | ---: | --- | --- |
| 0 | status | 18 | 27 | 353/353 | 0 | 100.0–100.0 | 100.0–100.0 |
| 0 | attention | 15 | 22 | 354/357 | 3 | 97.778–100.0 | 98.947–99.833 |
| 24 | status | 2 | 20 | 362/365 | 2 | 96.552–100.0 | 98.822–100.0 |
| 24 | attention | 3 | 26 | 363/367 | 2 | 94.737–100.0 | 98.308–100.0 |
| 100 | status | 0 | 31 | 367/368 | 1 | 98.333–100.0 | 99.5–100.0 |
| 100 | attention | 0 | 29 | 368/369 | 1 | 98.333–100.0 | 99.5–100.0 |

The candidate met the observed target in all six cells. Active-only attention at 24 archives was 363/367 (98.91%). At zero archives one trial missed 18 status and 15 attention ticks during long calls. Even timing all successful invocations, the candidate p95 sometimes exceeds 13de98a. The rate does not describe missed scheduled observations, saturated writers or population reliability.

The command uses directory activity as a scheduling hint before a single fresh diagnostic read. It retains directory versions for absent inputs and create/remove cycles. The early 341abf1 and 904482c development trials exposed a cached absent archive refusal and repeated collisions during multi-stage publication. Neither runtime is pooled with the five measured builds. The current reader distinguishes typed churn from incomplete authority and discards every result of the failed capture. See [initial controls](0385-observations.md) and [counterexamples](0385-regressions.md).

All 30 candidate trials retained their initial proof and receipt set. The slowest drained in 122.44 s. All 90 preparations were acknowledged. Of 89 completed tasks, each had one completion, an intact acknowledgement trail, no task reservation and a passing Historical Gate. Three done refusals recovered through fresh state inspection, Live Gate and explicit done. Two verification attempts timed out acquiring the publication lock. One had durable evidence and completed after a fresh Gate. The other remained doing with its valid owner and reservation and no evidence when the fixture ended. The [supplemental lock timeout](0385-regressions.md) exercises that state through settlement. It is excluded from the 89. No acknowledged verification loss, duplicate completion, false positive or orphaned reservation was observed. This is bounded observational evidence.

## Matched controls

Each entry gives complete responses, exit-zero responses and all calls in that order. The pending column records whether the timed native effect was actually reached. See the JSON for latencies of both successful and exit-zero calls. Setup or proof errors flag incomparable measurements.

| Profile | Build | Archived | status | attention | Native observed | Setup or proof error |
| --- | --- | ---: | --- | --- | --- | --- |
| history | 13de98a | 0 | 20/20/20 | 20/20/20 | — | — |
| history | 13de98a | 24 | 0/20/20 | 0/20/20 | — | — |
| history | 13de98a | 100 | 0/20/20 | 0/20/20 | — | — |
| history | 467ad44 | 0 | 20/20/20 | 20/20/20 | — | — |
| history | 467ad44 | 24 | 0/20/20 | 0/20/20 | — | — |
| history | ada152b | 0 | 20/20/20 | 20/20/20 | — | — |
| history | ada152b | 24 | 0/20/20 | 0/20/20 | — | — |
| history | ada152b | 100 | 0/20/20 | 0/20/20 | — | — |
| history | c2abc26 | 0 | 20/20/20 | 20/20/20 | — | — |
| history | c2abc26 | 24 | 0/20/20 | 0/20/20 | — | — |
| history | c2abc26 | 100 | 0/20/20 | 0/20/20 | — | — |
| history | v0.6.5 | 0 | 20/20/20 | 20/20/20 | — | — |
| idle | 13de98a | 0 | 15/15/15 | 15/15/15 | — | — |
| idle | 13de98a | 24 | 15/15/15 | 15/15/15 | — | — |
| idle | 13de98a | 100 | 15/15/15 | 15/15/15 | — | — |
| idle | 467ad44 | 0 | 15/15/15 | 15/15/15 | — | — |
| idle | 467ad44 | 24 | 15/15/15 | 15/15/15 | — | — |
| idle | ada152b | 0 | 15/15/15 | 15/15/15 | — | — |
| idle | ada152b | 24 | 15/15/15 | 15/15/15 | — | — |
| idle | ada152b | 100 | 15/15/15 | 15/15/15 | — | — |
| idle | c2abc26 | 0 | 15/15/15 | 15/15/15 | — | — |
| idle | c2abc26 | 24 | 15/15/15 | 15/15/15 | — | — |
| idle | c2abc26 | 100 | 15/15/15 | 15/15/15 | — | — |
| idle | v0.6.5 | 0 | 15/15/15 | 15/15/15 | — | — |
| pending | 13de98a | 0 | 2/2/15 | 4/4/15 | yes | — |
| pending | 13de98a | 24 | 3/3/15 | 6/6/15 | yes | — |
| pending | 13de98a | 100 | 3/3/15 | 5/5/15 | yes | — |
| pending | 467ad44 | 0 | 0/11/15 | 0/11/15 | yes | — |
| pending | 467ad44 | 24 | 0/14/15 | 0/14/15 | yes | yes |
| pending | ada152b | 0 | 0/7/15 | 0/10/15 | no | — |
| pending | ada152b | 24 | 0/7/15 | 0/7/15 | no | — |
| pending | ada152b | 100 | 0/7/15 | 0/9/15 | no | — |
| pending | c2abc26 | 0 | 2/2/11 | 4/4/14 | yes | — |
| pending | c2abc26 | 24 | 2/2/11 | 3/3/11 | yes | — |
| pending | c2abc26 | 100 | 4/4/12 | 4/4/11 | no | — |
| pending | v0.6.5 | 0 | 12/12/15 | 12/12/15 | no | yes |
| stress | 13de98a | 0 | 0/7/15 | 0/6/15 | — | — |
| stress | 13de98a | 24 | 0/4/15 | 0/4/15 | — | — |
| stress | 13de98a | 100 | 0/7/15 | 0/3/15 | — | — |
| stress | 467ad44 | 0 | 0/14/15 | 0/14/15 | — | — |
| stress | 467ad44 | 24 | 0/14/15 | 0/14/15 | — | yes |
| stress | ada152b | 0 | 0/10/15 | 0/7/15 | — | — |
| stress | ada152b | 24 | 0/6/15 | 0/8/15 | — | — |
| stress | ada152b | 100 | 0/6/15 | 0/5/15 | — | — |
| stress | c2abc26 | 0 | 0/5/15 | 0/5/14 | — | — |
| stress | c2abc26 | 24 | 0/2/11 | 0/3/11 | — | — |
| stress | c2abc26 | 100 | 0/1/10 | 0/3/12 | — | — |
| stress | v0.6.5 | 0 | 14/14/15 | 14/14/15 | — | yes |
| pending-admitted | 13de98a | 0 | 2/2/15 | 9/9/15 | yes | — |
| pending-admitted | 13de98a | 24 | 4/4/15 | 1/1/15 | yes | — |
| pending-admitted | 13de98a | 100 | 3/3/15 | 7/7/15 | yes | — |
| pending-admitted | ada152b | 0 | 0/0/15 | 0/0/15 | yes | — |
| pending-admitted | ada152b | 24 | 0/0/15 | 0/0/15 | yes | — |
| pending-admitted | ada152b | 100 | 0/0/15 | 0/0/15 | yes | — |
| pending-admitted | c2abc26 | 0 | 8/8/14 | 9/9/14 | yes | — |
| pending-admitted | c2abc26 | 24 | 7/7/14 | 7/7/14 | yes | — |
| pending-admitted | c2abc26 | 100 | 2/2/10 | 3/3/11 | yes | — |

The seed-38511 controls are single trials. A stress worker registers an agent every second in addition to the primary cycles. This is outside the typical target. The candidate made no warning-free diagnostic responses under the stress control without native removal. Some commands exited zero but reported automatic cleanup refusal for task 0014, whose proof had not been inspected by inventory. Other calls refused on witness changes. High-rate concurrent read availability remains a limitation. The 8 reservations numbered 0006–0013 are the deliberately live workspaces. Count those separately from branch reservations and from the primary cycles. All 14 primary tasks claimed by the candidate in the six original stress and pending controls completed with single historical proof. Some other claim attempts refused while an earlier task still owned the checkout.

The large history has 200 tasks and 100 additional commits. With 24 and 100 archives all 40 queries per stratum exited zero but carried a compact truncation warning. They remain excluded from complete successes. In the [24](observations/0385-detail-24.json) and [100](observations/0385-detail-100.json) detail controls all 32 selected tasks repeated the informational message that task identity remained bound. The compact safety filter matches the word “bound” and limits these messages to 16. The inventory was complete. The active list omitted 167 todo tasks, zero actionable. Historical proof was stable. This reporting limitation is distinct from incomplete source discovery.

The original pending control starts cleanup concurrently with writers. At 100 archives on the candidate it refused before native admission because ownership inputs changed. On ada152b all three cleanup attempts refused before the native effect. A [separate matched control](observations/admitted.jsonl.gz) starts writers and polls only after the native wrapper enters its 60-second delay. The [supplemental summary](observations/admitted.json) retains the same scoring. All three candidate and 13de98a cleanups completed. The ten primary claims on the candidate completed with Historical Gate proof. All three ada152b cleanups reported guarded removal failure. The old v0.6.5 stress trials failed the final historical proof check. Research D with 24 archives and extra live checkouts exceeded its combined source limit. Incomparable controls are retained for diagnosis.
