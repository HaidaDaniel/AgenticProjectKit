# Independent v0.6.6 pre-tag review

Reviewer `codex-0388-release-review` · role `review` · run `review-1797253806105-0pjvzk`

| Binding | Value |
| --- | --- |
| Release commit | `51019449393cf337a1e673926853df79176ae186` |
| Tree | `75f3c78b8488d06377386141f00f47592afd1e7d` |
| Baseline | `baseline:d8109f6fe24ec9e928024cb4fed8c102216d41193e4393508f383f36f59a0f8f` |
| Candidate | `candidate:db7b1a668a36fd90941222fb8ec6c0e1bee42f98633ba6f7a2fbb92d76a560c8` |
| Worktree | `worktree:45ae28c7a8308c5f3767b4291bbc87662332833f6d1c1e160715cb5d1550a608` |

**Overall implementation review — PASS.** I found no specification or engineering change required in the sprint implementation. APK recorded this decision as `evidence-1797256343280-3k8xnn` against `verify-1797255053044-birrja`.

**Release readiness — BLOCKED.** Both attempts of run 49293781531 skipped Exact release candidate Quality. [Job 151667729570](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49293781531/job/151667729570) and [job 151680754849](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49293781531/job/151680754849) list the candidate head but contain zero executed steps. The ordinary PR jobs succeeded. Only an executed, successful `release-candidate-head` job checking this precise SHA can supply the missing hosted evidence.

Immediately after the review, the Gate recognized the current independent review and still required the owner's separate manual review record and hosted Quality evidence. Keep qualification open. Require a green Gate and separate final operator authorization before merging, tagging or publishing. Any new SHA needs fresh qualification. Tag peel, install and consumer checks belong in a later record.

## Review scope

[File inventory](coverage.tsv) covers the two complete Git comparisons. From v0.6.5 there are 192 commits and 383 changed paths, including the prior post-tag bookkeeping and early sprint work on main. From `6fdfeba4` there are 147 commits and 350 changed paths. I compared all paths, paired the 33 production TypeScript changes with 33 distribution paths and traced the changed behavior through the CLI, agent journals, repository lifecycle, status, tasks, worker and workspace modules. I checked the workflow, pre-push hook, test changes, release documents, task contracts and audit evidence against the release criteria.

I read the full post-freeze production delta and the full 0388 diff. Review of the larger earlier sprint was risk-based. I relied on the [accepted Dots review](https://github.com/HaidaDaniel/AgenticProjectKit/blob/7f149335e17311e369043fcfedd37b319180539a/audits/v0.6.6/66bbdda5/review/FINAL-VERDICT.md) only for frozen `66bbdda5` and on the [0387 ledger](https://github.com/HaidaDaniel/AgenticProjectKit/blob/93ee7f237a91db05d441b38740725a39124b129b/audits/v0.6.6/2562db52/development/verification.md) for the correction. I did not independently repeat the aggregate suite or inspect every line of research, fixture data, generated JavaScript or logs.

## Spec findings

* The 0361 claim, both applied amendments (`7f3d7b66`, `49e2a7f4`) and APK block at `1ba5bf1` remain distinct. I checked the local journal against Git, recomputed both approval digests and tested wrong task and predecessor inputs. The original live refusal stands at 18 proven commits and 93 file entries against limits of 16 and 128. The historical scan of 79 commits and two merges originally lacked the 0221 card at `cc58a395`. All three paths in `904482cc` fit the pinned blocked card. The lone 0221 claim has no closing handoff. Neither 0221 nor 0361 gains a completion or ownership decision.
* I matched all 16 ledger hashes for 0387 to local evidence. The candidate CLI re-proved completion `evidence-1797252836802-rtwi5i` on `2562db52` with the same five selected records as the live and historical logs. I checked every parent and tree from frozen through `cb6bec25`, `479f4ecc` and `0aaf1bbc`. The merge differs from completed 0387 only in the 0361 card.
* The separate claim starts at `4a6deea7`. The only changes are 0388 state and owner, `CHANGELOG.md`, `docs/progress.md`, `docs/releases/index.md`, `docs/releases/v0.6.6.md` and `package.json`. I checked scope with counterexamples for source, distribution, evidence, predecessor and additional documentation. The three aliases target the same entry point. The v0.6.5 local tag still peels to `6b38ac30`. The stable sentinel and install guidance remain there. The candidate makes no publication or post-tag claims.
* Historical Gates 0354, 0355, 0356 and 0362 remain **BLOCKED** solely for missing completion-time policy snapshots. I checked one completion per task, the original JSON line hashes excluding LF, all 16 referenced IDs and completed Markdown from `1a77d42b`, `0e07256e`, `9109a98e` and `d59fda04`. The preceding subject commits have different card bytes. The four current regression checks are separate from these historical refusals.

## Engineering findings

* The reviewed 0387 source and dist trees are byte-identical to this release. The narrow change in `src/core/tasks/index.ts` reconstructs competing scope only on a pinned missing-card path and includes the recovered pin in replay. The limits stay in effect. I traced the overlap, shifted and symbolic anchor, changed contract, absent pin, overflow and replay controls in `src/core/tasks/lifecycle-worktree.test.ts`.
* I followed the historical ownership trail and evidence selection, verification start and settlement, guardian admission, archive completeness, publication fences, native removal and residue checks, worker preflight and activation, and bounded diagnostic retry. The release introduces no dependencies. The hosted job checks the PR head independently of the merge job. APK candidate IDs are content-based, so exact release evidence also requires separate SHA checks.

## Limits

The support boundary is a single writer version, local Linux/POSIX and path-bound repository authority. Older tools may ignore receipts. The guardian gives bounded detection. An unverifiable native operation can fence cleanup indefinitely. Paced A18 observations give no saturation guarantee. Coverage keeps the 90/95/78/90 line, function, branch and statement thresholds. Async and batch branch totals may differ. Redacted archives and stopped logs do not establish private ZIP authenticity, signal sender, cancellation cause or serial execution.

## Candidate evidence inspected

The first verification (`verify-1797253767024-ttq466`) encountered changed Git authority and was settled as interrupted. I used only the resumed run and the separate install record. I checked authority and evidence line hashes, Gate selection, full subject and HEAD, and matching before/after Git witnesses.

* Local `release:check` passed (`evidence-1797256265580-7xqygi`). All 1,322 source tests and 38 documentation tests passed without skips. Coverage was 91.47% lines, 98.36% functions, 83.03% branches and 91.47% statements. The audit reported a warning and quality policy passed.
* Dist parity passed (`evidence-1797256265602-wvi3gj`). Cold installation and A–F were recorded separately (`evidence-1797256278415-ms4ukm`). The aggregate APK verification exited 1 because external checks were unavailable at verification time.
* The suite and focused probes cover claim ownership, epochs, amendments, baseline scope, candidate identity, review independence, approvals, workspace and integration recovery, rollback and ambiguous ancestry. I used the prior accepted paced A18 measurements only for their original workload. This release's diagnostic controls cover recapture and refusal during churn.

I checked the parent-by-parent file lists in `lineage.json` and recomputed the fixture digest across 124 dist files as `6a503e7a547ea607e0375645156fc5799ba139c0e85651727b285f3cac8b37bd`.

| Evidence | Observation |
| --- | --- |
| Cold install and A–F | Fresh pnpm store, SHA in the lockfile, 0.6.6 on all aliases, init, explicit sync write, clean sync and lint. A1–A4 retained proof. Focused signal logs showed each child before interruption and no survivor afterward. Journals distinguished graceful failure from interrupted recovery. Listing and preview refused unrelated artifacts. Deliberate journal deletion left Gate blocked. The positive cleanup control retained exact evidence, proof and sibling data. |
| `focused.log`, `original-0373.json`, `f08-preserved.jsonl` | 29/29 focused checks including 0387, short and long F09 and historical controls. Original 0373 proof agreed across sources with eight unchanged hashes. Multi-hop and recovery fixtures retained equal journal bytes, subject and selected evidence after removal. |
| `n1/` and removal retry | Original C1 and permanent N1 each passed all four Git 2.47.3/2.56.1 and ext4/tmpfs pairs. Native Git left the pointer after losing administration. Sixteen CLI helper runs after correcting an import setup failure covered altered pointers, damaged proof, registration and residue refusal, continued EACCES and eventual recovery with receipt and proof intact. |
| `controls/`, `gate-integrity.json`, `archives.csv` | 77 writer controls, 23 worker boundaries, ten interrupted issuances and four review-budget cases. Late publication and conflicting authority were refused. Twelve invalid-source cases blocked live or historical proof, with proof restored after repair. Gate, status and attention all returned success for 31/32/33, 100 plus eight live, 256 and 1,000 archives. The 1,000-archive Gate sample took 2,366.89 ms, 146,124 KiB peak RSS, 23 Git calls and 1.8616 times archive bytes parsed. |
| `downstream.jsonl` | Four disposable downstream copies retained task and metadata hashes. The Nuts Garden fixture listed 224 tasks, including 161 legacy completions. Missing record and missing snapshot both refused. Older readers ignored receipts. Foreign and unknown receipts made current evidence unavailable. I did not access or modify downstream repositories. |
| `corrective/` | 0362–0364 passed 3/11/3 cases and verification windows passed 21/21. Standalone 0365 and 0367 logs were checked after an in-tree fixture hit a Git-root mismatch. The low-level G2 probe deliberately creates an unreadable dangling reference. The CLI start-order test and actual resume journal showed the recovery start before settlement. |
