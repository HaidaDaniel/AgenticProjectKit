# v0.6.6 published Git release · 0388

**PUBLISHED** on 2026-12-14. The operator authorized publication after all five checks and the independent review passed. [PR 10](https://github.com/HaidaDaniel/AgenticProjectKit/pull/10) merged into main with an identical tree. Annotated tag [v0.6.6](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.6) peels to the exact release SHA. [Post-tag validation](post-tag/README.md) passed, APK completed task 0388 and its [Historical Gate](post-tag/historical.log) selected the original evidence. The [pre-tag handoff](https://github.com/HaidaDaniel/AgenticProjectKit/tree/6f26ccc31bbfa557e0e31afca62860920fd60584/audits/v0.6.6/51019449/development) remains available at its own commit.

| Binding | Value |
| --- | --- |
| [Release SHA](https://github.com/HaidaDaniel/AgenticProjectKit/commit/51019449393cf337a1e673926853df79176ae186) | `51019449393cf337a1e673926853df79176ae186` |
| Tree | `75f3c78b8488d06377386141f00f47592afd1e7d` |
| Branch | [release/v0.6.6 · merged PR 10](https://github.com/HaidaDaniel/AgenticProjectKit/pull/10) |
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
| hosted-quality | **PASS**. [Attempt 3, job 151817323009](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49293781531/job/151817323009) ran all 13 steps against the release head. [Recorded CI observation](hosted-final/record.log) · [GitHub metadata](hosted-final/github.json) · [checkout and test log excerpt](hosted-final/job-excerpt.log). |

The [first local run](logs/attempt1/canonical.log) could not publish evidence. Upstream tracking was set by [push](logs/attempt1/push.txt) during the run. Git's common config changed at 13:09:41 UTC after the verification started at 13:09:27. APK refused publication. There is no retained inner transcript for that attempt. Its coverage file cannot establish a command PASS. APK --resume settled that run as interrupted and executed the checks again with [unchanged](logs/attempt2/before.json) [Git authority](logs/attempt2/after.json). The second invocation exited 1 with both automated checks passed and three external observations outstanding. Two were then recorded in the original handoff. The third is the hosted CI observation below.

## Final hosted evidence and release boundary

The operator reported setting the Actions repository variable `APK_RELEASE_CANDIDATE_BRANCH` to `release/v0.6.6`. The [third attempt](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49293781531/attempts/3) ran Exact release candidate Quality from 16:31:36 to 16:44:55 UTC. Both the checkout log and the SHA assertion confirm `51019449393cf337a1e673926853df79176ae186`. The [release branch and PR head](hosted-final/remote-refs.txt) matched. All 1,322 source tests and 38 documentation tests passed with no skips. Hosted coverage reached 91.45% lines, 98.36% functions, 83.09% branches and 91.45% statements. The build, generated files, quality policy, dist and drift checks passed. The audit warning and previously accepted coverage semantics remain disclosed above and in the matrix.

The [original qualification](https://github.com/HaidaDaniel/AgenticProjectKit/tree/c27473a1d1428e10ac381951d63694c4a99884c1/audits/v0.6.6/51019449/development) had manifest SHA-256 `109422dccb4d6a572960905e0a0e69443d0584d868c7d87fa05dc99512e5bffe`. [Attempt 1](logs/hosted-attempt1.json) and [attempt 2](logs/hosted.json) skipped the release job. The ordinary [merge check](logs/pr-merge-excerpt.log) tested a different commit. The [earlier Gate](logs/gate.log) and independent review correctly report the hold at that time. All those observations are preserved. Only the CI observation `evidence-1797266759030-bqqa04` was added to the [authority ledger](hosted-final/authority.json). The original local results and independent review remain bound to the same release SHA, baseline, candidate and worktree. No new local suite or review was needed.

The 0361 block, unresolved historical ownership of 0221, four legacy Historical Gate refusals and the accepted deployment limits remain in force.

## Public verification

[Reproduction instructions](REPRODUCE.md) cover the scripts, original fixture sources and privacy limits. From the candidate checkout run `python3 "$E/scripts/check-public.py"` with E pointing to this directory in a full audit clone. The check uses the prior exchange's original public legacy lines. [SHA256SUMS](SHA256SUMS) covers every published file in this package except itself. The developer exchange leaves the auditor's review tree untouched.

From this directory run `sha256sum -c SHA256SUMS` and `python3 -B hosted-final/verify.py`. The latter verifies the final CI result and compares the live Gate with the original evidence ledger. For a fresh public metadata lookup run `python3 hosted-final/github.py 49293781531 3 151817323009`. The included job log is a selected excerpt with timestamps, checkout SHA, test counts, coverage and final policy output. The scripts compare published records and cannot reconstruct private journals.
