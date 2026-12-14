# v0.6.6 pre-tag qualification · 0388

**RELEASE_BLOCKED** on 2026-12-14. The [APK Gate](logs/gate.log) has four of five required checks and the independent implementation review. Both remaining diagnostics refer to the single missing hosted CI result. The candidate remains on hold.

| Binding | Value |
| --- | --- |
| [Release SHA](https://github.com/HaidaDaniel/AgenticProjectKit/commit/51019449393cf337a1e673926853df79176ae186) | `51019449393cf337a1e673926853df79176ae186` |
| Tree | `75f3c78b8488d06377386141f00f47592afd1e7d` |
| Branch | [release/v0.6.6 · draft PR 10](https://github.com/HaidaDaniel/AgenticProjectKit/pull/10) |
| [Claim](logs/authority.json) | `baseline:d8109f6fe24ec9e928024cb4fed8c102216d41193e4393508f383f36f59a0f8f` |
| Candidate | `candidate:db7b1a668a36fd90941222fb8ec6c0e1bee42f98633ba6f7a2fbb92d76a560c8` |
| Verification | `verify-1797255053044-birrja` |
| [Independent reviewer](independent-check/REVIEW.md) | `codex-0388-release-review` · `review-1797253806105-0pjvzk` · [PASS](independent-check/record.log) |

## Handoff

The [lineage ledger](LINEAGE.md) explains the blocked 0361 claim, two applied amendments, the 0221 ambiguity, the bounded 0387 correction, every intervening commit and the new claim. No historical record was repaired by inference. The [qualification matrix](MATRIX.md) records the operator decisions, limited legacy exceptions, current regressions, A–F, F01–F09, 0383–0387, C1/N1, downstream results, limitations and stress measurements. No new broad audit was commissioned. The independent APK review is distinct from the earlier Dots verdict.

| Required check | Outcome |
| --- | --- |
| release-check | [PASS](logs/attempt2/verify.log). [Transcript](logs/attempt2/release-check.log) includes typecheck, lint, documentation tests 38/38, consistency, source tests 1,322/1,322, coverage, build, APK lint, sync and audit. [Coverage](logs/attempt2/coverage.json) was 91.47% lines, 98.36% functions, 83.03% branches, 91.47% statements against 90/95/78/90. The 26 policy warnings from APK lint concern earlier cards. The [audit report](logs/attempt2/audit-report.md) flags a missing .env.example at INFO level. Quality policy passed. |
| dist-parity | [PASS](logs/attempt2/verify.log). Clean dist after rebuild including tracked, untracked and ignored paths. |
| candidate-install | [PASS](logs/candidate-install.log) on the exact public candidate, including the reproduction matrix. |
| independent-review | [PASS](logs/independent-review.log). The separate reviewer examined the sprint and candidate evidence, recorded no findings and explicitly retained the release hold. |
| hosted-quality | **Missing**. [Attempt 1](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49293781531/job/151667729570) and [attempt 2](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49293781531/job/151680754849) skipped Exact release candidate Quality. |

The [first local run](logs/attempt1/canonical.log) could not publish evidence. Upstream tracking was set by [push](logs/attempt1/push.txt) during the run. Git's common config changed at 13:09:41 UTC after the verification started at 13:09:27. APK refused publication. There is no retained inner transcript for that attempt. Its coverage file cannot establish a command PASS. APK --resume settled that run as interrupted and executed the checks again with [unchanged](logs/attempt2/before.json) [Git authority](logs/attempt2/after.json). The second invocation exited 1 with both automated checks passed and three external observations outstanding. Two were then recorded. The [current Gate](logs/gate.log) is authoritative for the remaining requirement. The candidate is still doing under its registered owner.

## Required operator action and release boundary

Set the Actions repository variable `APK_RELEASE_CANDIDATE_BRANCH` to `release/v0.6.6` for this same-repository pull request. The variable's actual value was unavailable here. The [workflow](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/.github/workflows/quality.yml) requires a matching nonempty value. Both [attempt 1](logs/hosted-attempt1.json) and [attempt 2](logs/hosted.json) list this candidate as head. The [successful ordinary job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49293781531/job/151667726713) checked [PR merge SHA](logs/pr-merge-excerpt.log) `a0b6d7be18a6cb1145f1397dd0081a7137883527`, confirmed by [remote refs](logs/remote-refs.txt). It does not qualify the release head.

Re-run the exact job after configuration, verify the checked-out head and job success, then record the external observation, re-evaluate Gate and publish a supplemental evidence commit. Any changed release SHA requires fresh qualification. Final release authorization remains separate. There has been no main merge, tag, release publication or post-tag qualification.

## Public verification

[Reproduction instructions](REPRODUCE.md) cover the scripts, original fixture sources and privacy limits. From the candidate checkout run `python3 "$E/scripts/check-public.py"` with E pointing to this directory in a full audit clone. The check uses the prior exchange's original public legacy lines. [SHA256SUMS](SHA256SUMS) covers every published file in this package except itself. The developer exchange leaves the auditor's review tree untouched.
