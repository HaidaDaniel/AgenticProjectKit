# Progress

## Technical review failures for v0.6.15

0395 passed independent review at `c9d999f` and reached stage at `bbbc22c`.
0396 separates a [technical failure](api-v1.md#technical-failures-and-resource-use)
from a review verdict and keeps its budget cost. Unreported resource values
stay unknown.

## Typed review findings for v0.6.15

0394 passed independent review at `1112217` and reached stage at `7b535ad`.
0395 adds optional [typed findings](api-v1.md#typed-review-findings) with a
stable key and a repeat link. String findings keep working.

## Optional self-report for v0.6.15

0538 passed independent review at `7546c7d` and reached stage at
`423fbb5`. 0394 adds an [optional author report](api-v1.md#optional-author-self-report)
to implement and fix results. It carries no credit and leaves packages,
evidence and handoffs unchanged.

## Synthetic review exhaustion qualification

0538 reproduced the 10/10 stop at the exact 0392 pin. A single reserved
repair and independent pass replayed after completion, later history and
integration in the disposable consumer. [The report](delivery/review-continuation.md)
records the old reader refusal and the remaining live prerequisites.
Orchestrator 0253 and its pin were left untouched.

## Review continuation before the v0.6.15 freeze

0521 passed independent review and gate at `f577921` and reached stage
at `ec0f0e3`. The owner approved [0538](handoff/review-continuation.md)
on the main development line with synthetic qualification at the exact
0392 pin. Live consumer operations remain outside this task.

## Public worker cycle for v0.6.15

0536 passed at `e32c9e3` and reached stage at `00e07d3`. The 0521
[consumer exercise](assurance-campaign.md#standalone-evidence-for-0521)
checks the current CLI and the earlier 0392 format. The two 0.6.6
installations differed on gate JSON as expected. The cycle needs no
change to v1 responses.

## Standalone qualification for v0.6.15

0535 passed independent review at `16b4e6d`. Its completion replayed
on stage `e198f71` with the resolving verdict and ten recorded attempts.
0536 extends the [standalone regression](delivery/v0.6.15.md) to the
explicit tag and a prepared checkout. All four cases passed on that
build. Installed v0.6.14 failed three cases and kept the invariant control.

## Linked review history for v0.6.15

On stage `bdbf0a6`, both audit cases lost an objection after release.
A prepared checkout and a cherry-pick followed by a new epoch both
returned a null verdict and allowed completion. The 0535 correction
[retains the review obligation](guides/collaboration.md) and tests the
resolving pass through completion replay and receipt export. A committed
repair on the divergent branch also exposed an ambiguous ownership
interval. Its regression checks the original release and the new scope.

Independent reviewers reproduced loss of source journals, the destination
claim and individual fields in evidence or audit events. Both CLI fixtures
now exercise those omissions, including pairs of missing fields. The gate
uses claim and worker issuance records to distinguish an owner's transition
from a reviewer's result. Quoting a verdict in a transition reason leaves
self-check behavior intact. A transfer through task recovery writes a new
claim without a claim audit event. Regressions cover this transfer before
a move and before the resolving pass in the destination.

The same lifecycle checks cover repeated claims and pauses before or
after the first claim. An initial release in a divergent repair requires
the matching unowned blocked card at the recorded commit. The regression
also substitutes a todo commit and checks that verification refuses it.
A preserved snapshot used to count as another active claim or a
duplicate release. Native preservation tests now cover both snapshots
through verification, completion, replay and receipt export.

## Workspace capacity before v0.6.15

0520 passed independent review at `670425f` and reached stage through
`22d6fd1` and `ea90031`. All five completed release and recovery gates
replayed on stage. The audit tasks 0535 and 0536 remain required.
0537 adds [batch recovery](guides/restart-inspection.md#recover-capacity-in-one-batch)
after an extra planning checkout took the live count above 32. A disposable
33-worktree test retained a dirty checkout and replayed both completed
tasks after removal. Review of `d9cf64e` found a guardian timestamp later
than the run end and valid publication delays excluded by strict equality.
Regression cases check both boundaries. Fresh review and completion
passed at `81b4bcb` and `bdbf0a6`. The authorized batch retired 0380
and 0492, reducing live worktrees from 32 to 30. Both retained branches,
candidate identities and historical evidence sets matched after replay.
Other checkouts were held, including those with ignored artifacts.

## Local recovery for 0520

0532 adds [explicit settlement after a proven Linux reboot](guides/verification-timeout-recovery.md#confirm-a-local-linux-reboot)
for the original owner. Independent review and completion reached stage
at `74c1dba`. A progress note restored before reclaim changed a recorded
handoff fingerprint for 0520. APK refused recovery on that lineage.
0533 tests the [first epoch procedure](guides/verification-timeout-recovery.md#first-epoch-after-handoff-drift)
with a conservative carry of the original changes. Independent review and gate passed for 0533 at
`c6b834f`. Completion reached stage at `3a8910f`. All 14 paths were
carried forward and the original run was settled as interrupted.

The original 0520 candidate `5ae23f1` passed verification and independent
review. Gate required proof of the restored progress note. Task 0534
added [committed progress evidence](guides/restart-inspection.md#prove-a-restored-progress-note-at-completion).
After separate review and completion of 0534, the 0520 owner committed
the exact note, restored current progress and ran every check again.
Fresh independent review and owner completion passed on that candidate.

## Review and recovery for v0.6.15

[The v0.6.15 plan](delivery/v0.6.15.md) starts at 0519. A disposable test on v0.6.14 and v0.6.9 reproduced a current optional objection followed by a passing gate and successful completion. The required-review control refused completion. 0519 reproduced exit 1 on the unchanged v0.6.14 CLI at integration commit `580edae`. The self-check gate passed with a null verdict and done exited 0. The required control returned fix and done exited 1. Both now refuse completion in the unchanged regression. Independent review also reproduced a lost objection when its author took ownership. The correction retains that objection across release and reclaim. A second counterexample with unchanged content across verification epochs now requires a fresh pass. See [the repair rule](task-system.md#independent-review). ADR-0176 supersedes the former external W3 prerequisite.

0519 passed independent review and the owner gate at `d1ada80`, followed
by lifecycle commit `2b1d84d`. 0520 adds the explicit
[`review-independent` requirement](task-system.md#independent-review)
and a medium-risk worker cycle with an untagged control. The compatibility
check requires the exact trigger even when `provenance` already raises
assurance on an older build.

0520 resumed on its original branch with the same owner. The local
reboot interrupted `verify-1798842784294-faevc0`. A progress note restored
before reclaim invalidated the handoff comparison. The first native epoch
carried all 14 implementation paths. After 0532 and 0533 passed independent
review and reached stage, the reviewed `c6b834f` build recorded exactly one
interrupted outcome in `verify-1798847402107-52bss7`. The original journal
prefix, process receipts and prior evidence were unchanged. Recovery ran
no checks and provided no review credit. All checks and independent review
must bind the new candidate.

The checks and independent review of `5ae23f1` passed, but completion
required proof of the progress note restored between block and release.
The exact note is retained in a separate commit for ownership replay.
The final candidate passed fresh checks and independent review.

## P1 · Repository relocation after v0.6.14

[0531](../.tasks/0531-migrate-repository-identity-after-a-full-move-f05.md)
remains unclaimed outside the release. Its former local ID 0519 collided
with the approved release plan. See the [roadmap](roadmap.md#next-development-priority). The [Linux reproduction](audits/f05-relocation.md)
confirmed that a move can block new verification and review even with
zero doctor failures. Returning the fixture to the original path restored
all three historical gates. Migration to a new path remains unimplemented.

## Publication of v0.6.14

0516 records the [hosted checks, published tag and rollback](delivery/workflow-v0.6.14-post-release.md).
PR 19 preserved the reviewed commit. The published installation matched
the full-SHA installation. Independent review and the owner gate passed.

0517 promotes v0.6.14 in the release index and installation examples.
The tested upgrade and rollback use v0.6.13.

0518 links the [local execution guide](guides/constrained-local-execution.md#pin-and-acquire-apk-while-connected)
to the maintained Quickstart so its installation example stays current.

## Final local review of v0.6.14

Task 0515 prepared the [local candidate](releases/v0.6.14.md) with 0514. It
replaces the unpublished 0512 candidate `d7b49e8`, whose records stay in the
Git common directory.

The [updated plan](handoff/v0614-capture.md) covers diagnostic recapture (0513),
completion scope (0511), receipt guidance and renewed local qualification (0512).
The four 0506–0509 receipts verified on stage at `8e7378b`. All four
0506–0508 regression tests passed again on that checkout.

0510 was canceled after contract lint rejected the shortened build command
on `aba16a0`. Its draft is outside stage. Task 0513 repeats the work with
the full clean build and the status deadline check from preliminary review.

### 0513 · Home directory activity

An unrelated file created in a disposable home directory reproduced the
0509 failure. The focused verification now passes with one command execution
and one evidence record. A disturbed read is discarded before recapture.
Status and attention stop at the existing five-second retry deadline.

### 0511 · Hidden local inputs

Two fixtures verified a receipt even though the implementation existed
only in the checkout. One file was dirty at claim and the other ignored.
Active candidate capture rejected both cases within allowed scope (replaced by 0514).
The regression covers pre-existing edits, deletions and new files, ignored
files, recovery after commit and historical replay. Independent review also
found a collapsed ignored repository and false positives for progress notes
and unrelated names containing a backslash. The regression covers all three.

### 0514 · Warnings instead of the 0511 refusal

A recheck found that the 0511 refusal blocked tasks with `node_modules`,
`dist` or `.env` inside allowed paths, and any check that writes ignored
output there. All of these completed in v0.6.13. The operator approved a
warning instead. Verification, the live gate and `done` now name such files
without blocking. The regression covers ignored, generated, untracked,
modified and deleted files.

### 0512 · Local qualification

The previous local candidate was `da77e82`. At integrated stage `ccd7585`,
all ten completion receipts for 0502–0509, 0513 and 0511 verified against
identities computed from their committed manifests and distributions.
The canceled 0510 attempt has no completion receipt. The [candidate note](releases/v0.6.14.md)
records the changes and remaining limits. The [receipt guide](guides/collaboration.md#export-and-check-a-minimal-completion-receipt)
now identifies the completion commit and explains when to export again.
Keep final results and review evidence outside the payload.

## Corrections before v0.6.14

Tasks 0506 and 0507 cover superseded optional reviews in receipts and APK pin
noise in branch comparison. See the [handoff](handoff/v0614-corrections.md).
Task 0508 binds receipts to the completion commit. Task 0509 replaces the
earlier local freeze, which does not contain these fixes.

### 0508 · Completion commit in receipts

Verification and review before the commit let a receipt verify an earlier
commit without the implementation, also for high-risk tasks. The candidate now
comes from the completion record only. The new regression failed before the fix
and passed afterward. Receipts bound to review evidence need a new export.
The first review requested changes: after a detour through other content, the
receipt named the newer review of that content. It now names the review that
matches the completion, with a regression test.

The core test "0613-0475 completion receipts" failed once on integrated stage
`ae4b853` without a saved error. It then passed 36 repeats there. Twenty runs of
the receipt and comparison group, four at a time, also passed with this fix.
The cause of the single failure is unknown.

### 0507 · APK pin differences

A different declared APK pin no longer turns equal cards into collisions. The
result still reports the difference for the whole source. The new regression
failed before the fix and passed afterward. It covers related and diverged
refs, three sources, a real contract conflict and different projects.

### 0506 · Superseded optional reviews

A completed task now verifies when its optional review covers an earlier
candidate. The new regression failed before the fix and passed afterward. It
also covers a current optional review, a stale required review and an explicit
candidate that matches only the superseded review.

## Local v0.6.14 freeze

Task 0509 prepared the [local candidate](releases/v0.6.14.md) from 0502–0504
and 0506–0508. It replaces the unpublished 0505 candidate `3663261`, whose
qualification records stay in the Git common directory.

Task 0505 prepared the first candidate from 0502–0504.
The two focused receipt tests and documentation consistency check passed
with package version 0.6.14. The full verification and review records belong
to the exact candidate outside the package. At that point v0.6.13 remained the
installation reference pending publication and post-tag validation.

## Post-release corrections

Tasks 0502–0504 cover receipt verification, hosted job identity and reading
closed legacy dependencies. See the [handoff](handoff/v0613-corrections.md).

### 0504 · Closed legacy dependencies

The reader preserves repeated annotated ids on done and canceled cards.
All ten comparisons against the v0.6.12 reader matched the original contract
hashes. The focused CLI and parser tests passed with legacy archive entries,
strict active-card validation and a separate valid outcome on the same card.
Review added two more hash comparisons for a spaced, unique edge beside a
repeated annotation. Markdown rendering retains its spelling on the parsed
card. The JSON graph carries the semantic requirement only.
The first combined regression command on `59a7b75` exited 1 without a
per-test log. All 31 tests passed on the unchanged diagnostic rerun.
The cause of that first failure is unknown.

### 0503 · Hosted job identity

The proof checker requires the exact workflow names, distinct positive job
IDs and positive attempts. Both new focused tests failed before the fix and
passed afterward. The CLI rejected similar names and missing or repeated IDs
in local fixtures. Review extended the checks to conflicting job names on
additional records, run aliases and inaccessible named selectors. No hosted
job was launched.

### 0502 · Completion receipts

The checker requires observed completion, the contract's required checks and
consistent review evidence. A second ref must resolve to the requested commit.
The focused core and CLI identity tests passed with the new pre-completion
and mismatched-ref controls. The original 0493 receipt verified at v0.6.13.
Review found that empty option values could silently remove an assertion.
The CLI now rejects those values and multiple receipt paths. The checker also
requires typed baseline and lifecycle fields and a commit object for the candidate.

## Audit fixes for v0.6.13

The [implementation handoff](handoff/v0.6.13.md) covers 0458–0483.
The v0.6.13 release used v0.6.12 for rollback.

### 0483 · Promote the v0.6.13 installation guidance

The install commands, release index, support policy and rollback guidance named
v0.6.13. They stated the limits found by the reviews: `sync --write` after a
version change, no v0.6.12 reader for projects with an `Outcome`, and no hosted
CI run of the tagged commit. The archive SHA-512 in the records applies to the
download by full commit.

### 0482 · Publish the v0.6.13 tag

The annotated tag points to the approved 0493 commit. The
[post-tag record](delivery/workflow-v0.6.13-post-release.md) covers installation
by tag, controls and the v0.6.12 rollback.

### 0481 · Qualify the v0.6.13 remote installation

The [pre-tag record](delivery/v0613-remote-qualification.md) covers the package
installed from GitHub by its full commit. The operator waived the pull request
and hosted CI, so no hosted run qualified the candidate.

### 0493 · Freeze the corrected v0.6.13 candidate

The new freeze replaces the 0480 candidate and contains every correction from
the independent review. It is qualified locally on Node 22.24.0 and pnpm
12.31.0 against v0.6.12. No tag, publication or promotion is part of it.

### 0492 · Independent review of the v0.6.13 implementation

The [independent review](delivery/v0613-independent-review.md) passes after
three rounds and an audit. Seven blocking findings were closed by 0494–0498,
0500 and 0501. The implementer of 0500 and 0501 also led this review, so
separate reviewers checked those tasks.

### 0488 · Shell-check verification identity and receipt revision resolution

`apkit task verify` now records the loaded APK package identity on executed
shell verification evidence as well as builtin APK operations, resolved by the
APK process that runs the checks rather than from a launcher or later
invocation. Receipt build identity therefore becomes observed for a completed
task with only shell checks; the same identity reaches verified and a
different identity is refused, while evidence without a recorded identity
stays unavailable. v0.6.12 evidence readers accept the optional field on any
record independent of `apkOperation`, as confirmed from its parser. Receipt
checks resolve `HEAD` and unambiguous abbreviated commits in addition to full
commits and local refs, and reject ambiguous or unsupported forms with the
accepted forms named. Named `0613-0488` core and CLI regressions exercise the
full verify, review, done, receipt and receipt-check path.

### 0501 · Require checkout evidence in the hosted release proof check

The proof check accepted a clean-checkout job without a checkout SHA and a merge
payload other than the expected one. It now requires the expected and observed
merge SHA, and the checkout, run id and event of both jobs on every attempt.

### 0500 · Certify legacy dependency text compatibility

Done and canceled cards keep any v0.6.12 dependency text that is not a valid
outcome annotation. Active cards keep text that cannot be an outcome; it acts
as an ordinary missing dependency. Text that may be a mistyped outcome still
makes an active card invalid. A closed card that repeats an annotated id is no
longer rewritten into an unreadable card. The benchmark was repeated for the
changed dist. The code was committed under 0499. That task was canceled because its
owner edited files while it was released; 0500 certifies the same change.

### 0498 · Remeasure performance on the final v0.6.13 dist

Reran `scripts/benchmarks/v0613.mjs` on the release toolchain Node `v22.24.0`
and pnpm `12.31.0` against v0.6.12 and the final post-0494–0497 dist at commit
`7cae9f375efa08feefc3b2d2b59b132ba513b18c` (manifest SHA-256
`ccd1d8e8946778ad51d1a60830c7661e8da2d0323936b6c4564b667b22e80e63`,
distribution SHA-256
`ecb00fe3fea87d7cc2f7e485d6e619d27451518e80214a072447de90c5ee0f1c`).
Updated the tracked JSON and prose report: 329 launches per audit sample with
328 matching projections, median bulk audit 244.19 ms versus 30,367.96 ms
complete reference, 420-card inventory baseline 290.62/301.3 ms versus
candidate 331.3/343.57 ms median/p95, stale/resume observations unchanged,
and binary archive preview baseline skipped over 1,048,576 bytes while the
candidate archived in 314.67 ms. The prose records the release-toolchain
absolute slowdowns, the candidate inventory median/p95 regression against
v0.6.12 (continuing the previously slower p95), and the archive preview
regression including that the baseline skip is not like-for-like work.

### 0497 · Report real collision and rollback results in the consumer matrix

Updated `scripts/qualify-consumers.mjs` so scenario 11 uses the real `773b69a`
and `e6cac35` packages from Git, reports the target upgrade check's actual
`local-checks-passed` verdict unchanged, and records a version-collision refusal
only when the separately executed installed-package expected manifest and dist
comparison exits nonzero with the expected hashes and refusal reason. Scenario
01 now depends on missing ignore rules alone without a writer-lock fallback.
Rollback lets the target create a rollback-probe task, then in local mode runs
pinned v0.6.12 from Git on the same fixture and records readable task IDs and
whether it read the target-written task; installed mode records prior-reader
rollback as `not-run`, and scenario 13 records v0.6.12's refusal of its
intentional Outcome fixture as a named gap. Named `0613-0497` tests cover the
real package refusal, rollback observations and removal of every scenario's
defining condition; the consumer matrix document and migration guide describe
the executed checks and gaps.

### 0496 · Bind receipt identity to actual package content and resolve annotated tags

APK verification identities now include a content digest of the loaded
`package.json` and `dist/**` bytes (`<name>@<version>:content-<32 hex>`), fitted
within the 120-character v0.6.12 reader limit and computed once per
verification run. Receipts refuse a receipt from a different build with the
same version and leave old version-only `:current-process` evidence unverified
without inferring an identity from the current launcher. Receipt revision
checks peel annotated tags to their commit for `--rev` and `--branch` while
rejecting tags that do not point to a commit. Shell check lines keep their
pre-0488 printed format, and the unchanged manual artifact CLI test plus named
`0613-0496` core and CLI regressions cover both content-bound builds, legacy
evidence, annotated and non-commit tags.

### 0495 · Report absent task directories as incomplete comparisons

`apk tasks compare` now checks that the resolved task directory exists as a tree in each compared commit. A missing or non-tree directory at either side produces `complete=false`, a diagnostic naming the ref and directory, and a nonzero exit; an existing directory containing only non-card files remains a complete empty inventory, and a default `.tasks` directory works without a configuration file when it exists. Named `0613-0495` core and CLI regressions use a readable APK pin and cover custom, default, missing, mismatched and non-card-only directories on both sides.

### 0494 · Keep legacy dependency text readable on terminal cards

Historical done and canceled cards whose `Depends on` metadata contains v0.6.12 free-form text such as `0001 (see notes)` or `ext:9` now remain readable instead of failing every task command with an invalid task file. Their tokens, rendering and contract hashes match v0.6.12. Active cards, task creation and recognizable malformed outcome annotations remain strict, and active annotations such as `<id>:maybe` still fail parsing and cannot be claimed. Named `0613-0494` core and CLI tests cover both reproduction cards, the matching v0.6.12 hashes, a plain card, and strict active-card refusal.

### 0491 · Measured v0.6.13 performance counters and archive decisions

Replaced declared benchmark counters in `scripts/benchmarks/v0613.mjs` with
observations derived from the existing verification observer and executed
fixtures. Three alternating complete bulk-versus-reference audit samples
record elapsed wall time, matching projections, files read, bytes decoded and
direct Git children; both v0.6.12 and candidate verification arms measure
stale refusal and valid resume (2 stale refusals, zero valid reruns). The
v0.6.12 archive preview is classified as `skipped` with 17 over-limit skip
reasons even though it exits zero; the candidate decides `archive`. Child
peak memory and first-versus-later bulk latency are measured, remaining
host-wide and hosted gaps are named explicitly, and the tracked JSON payload
now binds the corrected dist hash and manifest identity. Named `0613-0491`
tests prove changed observations and archive decisions change tracked
comparison outcomes.

### 0490 · Executed consumer qualification scenarios and control

`scripts/qualify-consumers.mjs` now builds a separate disposable Git fixture
for each of the thirteen consumer scenarios with its own lock shape, integrity
record, ignore rules, hooks, task history, exports and archived card. Each
fixture executes the supplied package's upgrade check, identity inspection,
bulk CLI JSON, exported API and preview parity, archived replay and create ->
restore rollback; all reported statuses, pass/refusal values, counts and byte
comparisons derive from exit codes, parsed output or file hashes. The v0.6.12
control executes its active and legacy instruction exports, custom-variant
byte preservation, two missing-integrity fixtures, historical replay and
rollback restore. The older-reader check now requires a passing ordinary lint
control and a refusal attributable to the outcome or conditional edge, and the
negative `0613-0490` test breaks one fixture and requires the report to fail.

### 0489 · Explicit expectations in hosted release proof checks

`scripts/check-release-head.mjs` no longer derives the expected SHA or
repository from observed proof fields. Missing expected SHA, branch and
repository each produce an explicit rejection reason, and observed selector,
head ref, repository and checkout fields are compared only with supplied
expectations. A selector or head ref for another branch is rejected, while the
valid same-payload retry remains accepted. The release preflight and
`--proof` examples now name the `release/v0.6.13` candidate branch. Named
`0613-0489` regressions cover omitted expectations, wrong branch inputs and
the CLI exit codes without changing the existing PR 17 cases.

### 0487 · Configured task directories in branch comparison and receipts

`apk tasks compare` now resolves the task directory from the configuration
committed at each compared ref and validates it with the normal config schema;
active and archived cards are read from that configured directory. Ref
comparison reports missing configuration explicitly, warns on differing task
directories, and refuses to report a complete comparison when a configuration
is invalid or unavailable. `apk task receipt check` resolves and validates the
task directory from the selected revision's committed configuration, reports
missing configuration without changing default `.tasks` behavior, and rejects a
receipt when the configuration is invalid or the card cannot be found at that
revision. Named `0613-0487` core and CLI regressions cover default, custom,
archived, differing, missing and invalid directory cases.

### 0486 · Corrective residual release-check test fixes

Operator-authorized scoped corrective task for the four residual full-suite
failures found during 0480 qualification. Fixed stale test expectations to
compare the doctor's separate `tracked-operational-artifacts` and
`verification-paths` checks with the shared ignore snapshot and to check only
the warning segment before `Proven:` in the oracle agreement test. The epoch
anchor mode-change fixture now applies the executable mode to the working tree
as well as the index so the terminal commit is clean and verification rejects
the mode change as intended. The report-profile SIGKILL window test now uses a
selected report check that remains running until the injected kill, removing
the schedule race while still leaving zero evidence for resume. No production
behavior was weakened; all focused tests and `quality:static` pass.

### 0485 · Corrective 0470 diagnostic snapshot and verification fixes

Operator-authorized scoped corrective task after 0480 qualification exposed
regressions from 0470. Diagnostic snapshots now accept `GIT_CONFIG_NOSYSTEM=1`
when Git omits `GIT_CONFIG_SYSTEM`, while still requiring the global config
location; verification after-capture now applies the same `changedFiles`
fallback as before-snapshot capture when no baseline exists, preserving
file-only candidate identity. Named `0613-0485` regression and the previously
failing file-only/merged-epoch focused tests pass. The freeze 0480 must be
repeated after integration; remaining unrelated full-suite failures stay
visible rather than being bypassed.

### 0480 · Freeze and locally qualify v0.6.13 candidate

Froze package version `0.6.13` with pre-tag note `docs/releases/v0.6.13.md`,
keeping the validated-release sentinel on v0.6.12 and the supervised 0392 pin
unchanged. Reconciled the 0458–0479 implementation, review, gate, consumer
matrix and paired-performance records and included the separately scoped 0485
diagnostic/verification fix and 0486 release-check test corrections. This
repeated freeze candidate from the updated integration tip covers the
Node.js 22.24.0 / pnpm 12.31.0 frozen install, standalone local qualification
against `--prior-ref v0.6.12`, `pnpm release:check`, collaboration
qualification, consumer matrix and contracts, with completion subject to fresh
review and the native gate. Receipts stay outside the payload. No tag, hosted
mutation, stable promotion or supervised pin change occurred; publication,
tagging and promotion remain separate decisions in 0481–0483.

### 0479 · Paired v0.6.13 performance qualification

Added `scripts/benchmarks/v0613.mjs` and `scripts/benchmarks/v0613.test.mjs`
plus sanitized tracked `docs/research/v0613-performance.json` and
`docs/research/v0613-performance.md`. On seed 613 with Node v26.15.0, pnpm
12.31.0 and Git 2.43.0, the 164-task ordinary graph used one candidate bulk
`tasks inspect` launch versus 328 single-task reference projections at
concurrency four (329 total launches); all 328 projections matched and
protected decisions were identical. Five alternating paired samples on 420
active/archived cards matched IDs/states/owners every time (baseline median/p95
252.71/281.81 ms, candidate 268.37/268.51 ms, disclosed as small-sample
startup-sensitive variance). The 17x1.1 MB binary archive preview completed in
both arms (candidate 265.87 ms), and mixed side-branch/merge history was
exercised. The baseline v0.6.12 lacks the bulk inspect command and is recorded
as unsupported for that path; per-task projections use the candidate CLI.
The repeat command verifies payload identities and deterministic projections
against the tracked JSON while allowing timing variance and writes a private
attempt output. No remote archive, hosted CI, enrollment or deployment is
qualified by this local report.

### 0478 · Consumer upgrade and supervised-profile qualification

Added `scripts/qualify-consumers.mjs` and `scripts/qualify-consumers.test.mjs`
with a repeatable `apk-consumer-matrix-v1` report. `--local` records thirteen
scenarios (four tag-pinned 0.6.6 installations, six 0392 supervised consumers,
one distinct same-banner intermediate, one 0.6.9 installation and one legacy
0.5.0 reader) plus a separate v0.6.12 control with two missing-integrity cases,
eleven generated instruction exports and two customized variants. Every
scenario carries checks, failure control, required action, retest, rollback and
status. The local probe exercises launcher version, bulk `tasks inspect` JSON,
`dist/api/v1.js` substitution, preview parity, archived-card historical replay
and upgrade-check output on disposable fixtures. Full-history older readers
(0392 `773b69a`, pre-0471 `1fff11c` and v0.5.0) are actually run against
ordinary, outcome and conditional fixtures; observed refusal is distinguished
from a missing reader.

`--installed <package-directory>` verifies the supplied raw manifest and
distribution identity against the expected build (or explicit expectations),
exercises its launcher/API/matrix without repacking or local-dist fallback, and
rejects a different build with the same banner. The adoption checklist and
per-scenario remedies for locks, integrity, hooks, journals, owner amendments,
closed-task history, cross-branch drift, private receipts, exports, pinned 0392
operations and rollback are documented in
`docs/delivery/v0613-consumer-matrix.md` and the consumer migration guide.
Legacy consumer-compatibility checks remain unchanged and hosted tests stay
independent of historical refs.

### 0477 · Hosted release-head preflight and proof check

Added read-only `scripts/check-release-head.mjs` with two explicit JSON modes.
The local `apk-release-head-preflight-v1` compares expected release ref/SHA,
explicit `APK_RELEASE_CANDIDATE_BRANCH`/accessibility, canonical repository,
PR head repository/ref and exact head SHA; it reports unset, wrong,
inaccessible, forked, stale, event and input errors with repair actions and
always carries `authority: "none"`, `localPreview: true` and
`hostedProof: false`. The `apk-release-proof-check-v1` validates run id/attempt,
pull_request event, same-repository PR head, selector, exact reviewed SHA and
both clean-checkout and exact-head job successes, rejecting skipped, failed,
canceled, merge-only, forked, stale and mismatched attempts while accepting a
reused clean-checkout job only on the same merge payload. PR 17 attempts 1/2
skipped exact-job fixtures are rejected and the attempt-3 same-payload retry
passes. No selector mutation, fetch, push, secret/admin input or extra hosted
run is introduced; `docs/releases/intermediate.md` documents the local command
and external observation fixture procedure.

Named `0613-0477` tests in `scripts/check-release-head.test.mjs` cover correct
selection, unset/wrong/inaccessible selectors, skipped/failed/canceled and
merge-only jobs, forked head, stale SHA, exact checkout/attempt mismatch,
successful same-payload retry, reused job payload drift and read-only CLI JSON
behavior.

### 0476 · Shared knowledge validation preflight

Added read-only `apk collaboration knowledge --ref <full-ref> --expect <commit> --validate`
(alias `apk collaboration validate`) returning `apk-knowledge-validation-v1`
with distinct `empty`, `valid`, `incompatible` and `incomplete` states,
counts, bounded path/reason diagnostics and a curated-flat-cards/dedicated-ref
remedy. It shares the reader's traversal and 128-card/1 MiB/per-card limits,
reports nested directories, unsupported modes/filenames, non-schema Markdown,
duplicate IDs, missing successors and size/count overflow, never returns card
bodies or a partial index, and rechecks the ref before returning. Stale
`--expect` commits and changed refs/missing objects remain refusals. The
existing all-or-nothing reader, snapshot and packet behaviors are unchanged.

Named `0613-0476` tests in `src/cli/backlog-integration.test.ts` and
`src/cli/cli.test.ts` cover seven synthetic collections (five valid including
empty/backlog/proposal/mixed/successor and two incompatible nested-project and
free-form research note), duplicate/missing-successor/mode/size/count
diagnostics, untrusted-body redaction, stale refs, CLI alias and read-only
state. `scripts/qualify-collaboration.mjs` exercises positive and negative
installed-command validation.

### 0475 · Minimal completion receipts

Added stdout-only `apk task receipt <task-id> [--candidate <full-sha>]`
(`apk-task-completion-receipt-v1`) and read-only
`apk task receipt check <file> --rev <revision> --identity <identity>`.
Receipts use a canonical SHA-256 digest and allowlisted fields only: task id,
contract hash, epoch/baseline, reviewed SHA, build identity, required check
summaries, review level/status, gate status, lifecycle tip and known omissions,
with observed/unverified/unavailable statuses. Reviewed SHA comes from passing
review evidence when available (otherwise completion subject); build identity
comes only from verification evidence, so a later HEAD with unchanged task
content keeps the reviewed SHA historical and reports historical build identity
unavailable rather than trusting the current launcher. Redaction tests keep
private paths, owners, reviewers, prompts, commands/arguments, tokens, logs and
summaries out of the receipt. Check verifies digest, explicit local revision,
contract, candidate ancestry, review freshness, check/gate proof and supplied
identity, reporting changed digest, missing source/card, ambiguous branch,
stale review and unavailable proof. It writes no journals or refs and cannot
create gate evidence, ownership or publisher identity.

Named `0613-0475` regressions in `src/core/tasks/task.test.ts` and
`src/cli/cli.test.ts` cover progress-only claims, real current evidence,
previous epochs, later HEAD/unchanged content, reviewed-SHA provenance,
unavailable historical build identity, redaction, changed digest, missing
source/card, ambiguous branch, stale review, identity mismatch and read-only
stdout behavior.

### 0474 · Cross-branch task identity comparison

Added opt-in read-only `apk tasks compare` (`apk-task-branch-compare-v1`),
which compares explicitly selected full local refs pinned to expected full
commits. It reports source refs/commits, project name, declared APK pin,
merge-base relations, task presence, contract hashes, states, dependencies and
outcome requirements. Strict ancestor/descendant differences are classified as
harmless ancestry lag; diverged/unrelated contract, state or dependency
differences, project mismatch and declared-pin mismatch are actionable
collisions; missing cards are reported as missing rather than unused IDs.
Shallow history, missing objects, ref drift during the scan, invalid/duplicate
cards and task-scan bounds mark the result incomplete/uncertain and exit
nonzero; stale `--expect` commits fail reliably. The bounded task scan handles
more than 128 cards and nested `.tasks/archive/` paths within the existing
task-inspection limits while leaving collaboration collection limits unchanged.
No fetch, checkout, claim, cancellation, ownership transfer or active-build
update occurs.

Named `0613-0474` regressions in `src/core/tasks/task.test.ts` and
`src/cli/cli.test.ts` cover completed handoff versus stale todo ancestry lag,
equal IDs with independent contracts, old pin mismatch, missing cards,
more-than-128 nested archive inventory, bounded incomplete coverage, shallow
history, stale input and unchanged refs/status after comparison.

### 0473 · Operational acceptance advisory

Production and deployment-lane contracts with only local/CI required checks
now receive a warning-only `operational-acceptance-advisory` when acceptance
criteria or required evidence mention concrete live signals (live/operational
acceptance, deployed service, rollout, real users, production traffic, and
similar phrases). The advisory names the signals, explains that local/CI
checks, CI records, optional live checks, prose and titles never grant a live
pass, and gives repair paths: add a required live check or deployment/release
classification for unclaimed todo cards, or use contract-amendment preview and
an epoch for owned cards while preserving provenance. Offline-only production
contracts that explicitly exclude deployment/live acceptance produce no
advisory; the advisory never changes blockers, gate results or files.

Named `0613-0473` regressions in `src/core/audit/lint.test.ts` and
`src/core/tasks/task.test.ts` cover three local checks with explicit live
acceptance, offline-only production work, a deployment contract with required
live proof, CI-only evidence, optional live checks, warning-only behavior,
unchanged card bytes, pending live gate status after local success, and gate
success only after a typed live observation. The task-author skill now teaches
the distinction between deployment, observed behavior, local proof, and
pending external work.

### 0472 · Conditional outcome admission

Dependency edges support opt-in `id:qualified|rejected|inconclusive` syntax
while ordinary edges retain legacy done-only behavior. Parsing, creation and
lint reject malformed IDs, duplicate or incompatible requirements, unknown
results, missing parents and cycles; the requirement is part of the material
contract hash. One shared evaluator resolves edges for next-task/status,
API/CLI graph inspection, workspace planning and preparation, claim, work,
dogfood, standalone review, verification planning/execution, gate, recovery to
a new owner and historical replay. It reports the parent, required outcome and
observed result, rechecks freshness at mutation boundaries, and includes
admission state in branch plan IDs so changed parents invalidate positive
plans. Release-only recovery remains available.

Named `0613-0472` regressions in `src/core/tasks/task.test.ts` and
`src/cli/cli.test.ts` cover the qualified three-task chain, rejected,
inconclusive, missing, stale, canceled, ordinary done and archived parents,
epoch-amended evidence, edited archived replacement refusal, blocked
claim/workspace/work/verification/review/dogfood/recovery paths, plan
invalidation, legacy ordinary edges, API `requiredOutcome` output, CLI
`task deps` blockers and create/lint validation. Archived parent completion
replay now accepts the active baseline card path while still checking the
pinned contract. Older-reader downgrade limits are documented in task-system guidance
and ADR-0167; the older-reader matrix is repeated in 0478.

### 0471 · Explicit investigation outcomes

Opt-in `Outcome` task sections declare exactly one of `qualified`, `rejected`,
or `inconclusive`; unannotated cards keep their previous rendering and
material contract hashes. Owners record the matching result with
`apk task outcome` against current accepted evidence. The new `outcome`
evidence record binds the task, contract epoch/baseline, candidate, worktree,
and cited evidence set. The gate independently requires one current matching
outcome, validates its citations, pins both in the completion evidence set,
and still enforces verification and review. Missing, conflicting, duplicate,
stale, wrong-candidate, mismatched, and non-accepted citations are covered by
the named `0613-0471` regressions in `src/core/tasks/task.test.ts` and
`src/cli/cli.test.ts`; positive, negative, and inconclusive lifecycles,
inspection, provenance, archive retention, and historical replay pass.

Older-reader demonstration: the pre-0471 reader at
`1fff11c9cc3984ecb2aa3dd58ceed97a2ddc31fa` (`dist/cli/index.js`) accepted an
ordinary fixture with exit 0, while the same fixture with `## Outcome` failed
with exit 1 and `Unsupported task section heading at line 37: "Outcome"`.
The current source reader accepted that outcome fixture with exit 0. Hosted
tests are self-contained; the older-reader matrix will be repeated in 0478.
Downgrade limits are documented: old writers refuse the card, and older
evidence readers reject the additive `outcome` record rather than ignoring it.

### 0470 · Shared immutable Git lookups

On the paired local probe (Node 26.15.0, Git 2.43.0), the stale workflow
at `37aedb9` used 1,174 direct Git children (303 resolve, 114 tree,
757 other, 2,237 ms Git) and the candidate at `a164024` used 953 (289
resolve, 43 tree, 621 other, 1,802 ms): 18.8% fewer Git children and
62.3% fewer tree queries with identical workflow assertions and
decisions. The held control stayed effectively unchanged (376 to 380
children). These are two local observations, not a distribution.

A bounded 512-entry invocation-local lookup cache now reuses only
successful exact full-object Git queries inside the perf invocation
scope; mutable observations, errors and out-of-scope calls are never
shared and no persistent cache exists. Verification read phases reuse
diagnostic snapshots, and status/provenance share workspace and worktree
inventory reads. Focused tests confirm a valid resume launches zero
proven commands and a changed candidate cannot inherit an earlier pass.
Self-review passed; no model or remote service ran.

### 0469 · Streaming archive reference scanning

The original scanner refused three separate fixtures containing one
1,048,577-byte file, seventeen 1 MiB files and 4,097 one-byte files.
The streaming implementation previewed and archived each fixture with
identical task bytes. Including the card, the previews read 1,052,959,
17,830,174 and 8,479 bytes respectively. The first mutation check read
4,096 duplicate one-byte inputs once and reused their search result
after checking each file's bytes. The processes peaked at 67,688,
69,556 and 102,872 KiB RSS through apply on Linux with Node 22.24.0.

The first implementation still scanned every repository file once per
moved task during `--all` apply. A 1,024-file fixture with 1,10 and 100
terminal tasks measured 3,12 and 102 full content-scan progress events
(times 0.71, 2.39 and 21.93 s; peak RSS 163,100, 167,632 and 193,580
KiB on Node 26.15.0). The corrected batch apply keeps four content
passes (two streamed scan events plus two final content-verification
passes) for all three batch sizes: 2,2 and 2 scan events, 4,4 and 4
full content passes, 4.57, 3.38 and 10.95 s, peak RSS 196,272, 197,632
and 206,340 KiB. Per-move checks revalidate inventory including ignored
cards, metadata, Git index, destination ignore rules and exact source
bytes after the metadata walk without rereading every repository file,
verify the moved destination before accepting it, and verify rollback
conflicts before restoring. These local timings are illustrative; no
large fixture is checked into Git.

Five independent Codex review rounds found and corrected: unverified
moved destinations, final checks preceding long metadata walks,
rollback conflict deletion, missed ignored cards, self-reference
counting, relative-root mixing, second-scan diagnostics, link/unlink
cleanup deleting the last original, post-unlink rollback registration,
reverse-witness ordering, preflight task-card bounds and FIFO blocking,
duplicate hard-linked active cards, shared deadlines, partial-reference
retention on interruption, read-boundary eligibility mutation coverage,
cleanup source/destination re-verification, closing post-content
inventory/metadata/destination/index checks, scanned card inventory
binding, and bounded duplicate diagnostics. The final implementation
verifies linked pairs and both names before cleanup deletion, preserves
surviving material on cleanup uncertainty, re-validates destinations
after source checks and path lstat checks, adds closing validation after
the final content pass, binds parsed card inventory to scanned paths,
shares one operation deadline across preview/apply and post-scan checks,
searches retained bytes including overlap tails before publishing
partial hits on interruption, and collapses duplicate-ID diagnostics.
A sixth independent review found cleanup deletion after a source removal
on a later destination open, a third unlink call site changing the
mutation-boundary pin, pre-existing archive collisions counted as new
cards, duplicate-ID plan amplification, canArchive true with incomplete
scan blockers after a late deadline, and dropped known reference
diagnostics on revalidation failure. Cleanup now re-verifies both names
through one deletion site and preserves surviving material, collision
paths join the expected inventory, duplicate ids are rejected before
reference expansion, scan blockers propagate to every plan, incomplete
apply errors retain bounded known reference locations, and the
mutation-boundary pin matches again. Further counterexamples addressed cleanup same-inode nlink/ctime checks,
binding every parsed active and archived card to verified scanned bytes,
bounded parser diagnostics and plan comparison without whole-array JSON,
and retaining preview diagnostics when revalidation throws before
returning a plan. Named core and CLI regressions
cover all legacy thresholds,
cross-chunk binary and separator matches, last-file references,
unreadable/interrupted reads, changed indexes, modified/untracked/
duplicate blobs, non-Git fallback, stale previews, concurrent edits,
Git ignore changes, destination/source replacement and removal,
rollback conflicts, ignored late cards, mid-validation and final-phase
edits, self references, relative roots, card growth, duplicate cards,
preflight bounds/FIFO/EIO, shared deadlines, partial hits, real
read-boundary eligibility changes, progress output and incomplete
previews. All existing archive tests passed. After the operator
prohibited further Codex reviews and requested self-review only, this
candidate received local self-review and canonical verification; no
independent review pass was fabricated, so APK review and gate remain
blocked pending an operator decision or an authorized independent
reviewer. No model, remote service or release mutation ran.

### 0468 · Worker preview and guarded issuance

In the original fixture, the default prompt at budget 1,000 estimated
136 units. Level-three work included a further 45,679-byte decisions
file and an absent edit target, and rejected the budget option.
The preview charges 11,420 units for the file, marks the target as
an output and refuses insufficient capacity before a claim.

Focused tests matched the API and CLI preview against issued and
persisted worker inputs. Preview left the index, card, trace and path
inventory unchanged. Replacing content under the task lock prevented
reservation for a new claim and session publication for an owned task.
The review transition and subsequent fix handoff matched the preview.
Existing CLI reference, help, session and refusal checks also passed.
Review found that a reclaim was incorrectly compared with the first
claim and that long path lists could pass preview but exceed the
worker-v1 bound. Both new cases failed before correction. All six
focused cases passed after binding the actual new marker, retaining
the original attribution baseline and checking the 200,000-character
path budget before claiming. The long-path fixture used 1,000 files.
Estimates cover selected files only. No model or remote service ran.

### 0467 · Budgeted context

The initial paired fixture used 512 binary assets of 64 KiB, 512 source
files, multibyte text, CRLF, one excluded asset and an operational log.
For both context and prompt, successful content reads for selection fell
from 1,033 (33,624,042 bytes) to one (31 bytes of configuration).
Media reads fell from 512 to zero. Observed metadata calls rose from
2,063 to 2,080. On this host one run fell from 774 to 121 ms for context
and 716 to 103 ms for prompt. All 57 entries, order and 12,999 units
matched. Unbudgeted and batch views agreed on all 17 paths. These local
timings are illustrative. See 0479 for the paired measurement contract.

The existing explicit child-source test failed before the change.
A further review reproduced a child source lost under src/build.
The new case failed before separating discovery skips from protected
child paths. All 28 context and prompt tests passed after that change.
Five related CLI, lint and selector checks also passed after
the fix, including overflow, missing inputs, changed files, operational
exclusions and bounded section reads. No atomic filesystem snapshot
or tokenizer accuracy is assumed.

### 0466 · Installed task API

The prior offline installation resolved the private parser with and
without its extension. It had no v1 module. The first candidate's
exports map broke legacy directory resolution with a trailing slash.
Removing the map restored both the package root and all distribution
directories with and without a slash in the installed probe. A new
isolated install and frozen reinstall passed with the same lockfile,
all three launchers, 140 exact distribution files and no source tree
in the package. The client resolved v1 inside its own installation.
API and CLI matched on success, missing IDs, unknown options, unknown
fields and malformed cards. The project hashes stayed unchanged.
Focused contract and manifest tests also passed, including a reordered
conditional export refusal. These observations concern a local tarball.
Remote identity and live enrollment still require their own evidence.

### 0484 · Upgrade help correction

The registry test failed because the command accepted top-level help
but rejected `upgrade check --help` with exit 1. Both help spellings
now exit 0 at either level. Four invalid combinations still exit 1.
The invalid-config fixture preserved the live perf trace. The new
regression, the original 0462 CLI case and the unchanged registry-wide
help test all passed. The inspection invocation remains `upgrade check --json`.

### 0465 · Queue inspection

On the 164-card fixture the individual list, dependency, policy and
context commands worked. The prior CLI rejected `--include`.
One inspection now matches all 328 dependency and policy projections
and 164 level-three path selections. The same comparison matched
1,434 projections on 319 active-directory and 159 archived APK cards.
The 410-card fixture observed one config read, one read per card and
one enumeration per directory. Ten focused checks passed, including
overlapping IDs, concurrent input replacement, malformed and oversized
data, archive edges and unchanged Git and perf files.
Independent review reproduced a temporary loss of the config at open.
Four focused core cases passed after requiring observed absence before
using defaults. Both the 478-card and 164-card comparisons still matched.
A further review substituted a different checkout only for the open
call. All five core tests passed after checking root metadata and the
actual file descriptor. The reviewer fixture refused all four races
with zero rows and returned both original cards in each stable control.
A parent swap during directory enumeration exposed an additional race.
All six core regressions passed on Linux, including the shorter listing
control. The descriptor-based enumeration retained both original cards.
The fallback on other platforms still needs testing there.
These are correctness checks. The paired timing study belongs to 0479.
A separate registry-wide check found `upgrade check --help` returns
an error. Track the correction separately before qualification.

### 0464 · Workspace retirement

In four earlier dry runs the creation revision was the starting point.
Only the historical gates identified the verified candidates. A live
performance session also appended a trace on a refused preview.
The operator approved the CLI contract correction through task epoch.
Three focused Linux cases and seven earlier cleanup controls passed,
including a byte comparison across preview, a completed historical
gate replay, journal loss, conflicting recoveries, registration replacement,
merge state, target drift and a stopped native attempt with a simulated
boot mismatch. Two CLI cases and one earlier CLI control passed, including
an unchanged active trace and capacity boundaries at 28, 32, 33 and
128 live entries. Changes to integrated files still need human inspection.
Two additional regressions from independent review passed alongside
the earlier native recovery controls. A single duplicate-completion
classification survived replay. Resuming a preserved cleanup with a
clean status and an unfinished merge kept the checkout and receipt.
Removal succeeded after the fixture aborted the merge.
The next review found inconsistent verification checkout identities
and staged target deletion. Four focused checks passed after binding
both run events to each selected check and requiring a clean tracked
target at preview, apply and resume. The interrupted-run control kept
its previously recorded evidence. A separate comparison matched all
40 check records then present across 0462–0464 to their run identities.
These disposable fixtures establish no physical power-loss guarantee.

### 0463 · Interrupted task recovery

Six isolated interruptions reproduced three unsafe reclaims on v0.6.12.
The new reader accepted the card-only and early progress controls.
With an extra path, mixed progress or prior work by A on progress,
it identified B's commit and preserved A's card and baseline. All six
historical B gates passed. The four named tests cover recovery on a
preserved branch, merges, conflict resolution and a block followed by
release. Another 25 attribution and compatibility tests passed. Recovery
is manual and limited to the proved history described in the guide.
Review found two additional cases. A fifth regression distinguishes
shared candidate edits and direct archival at closure from independent
progress and later archive movement. Both existing same-file and
epoch-carry controls still reject already published ambiguous claims.
A sixth regression covers a prior block note on B’s card, both with
and without that card in B’s candidate. Both checks passed alongside
the shared-file refusal. Dirty lifecycle notes alone do not prove
ownership by the interrupted task.
The guard now checks both staged and unstaged edits restored during
a pause. Four focused controls passed, including unrelated dirty work
and an already published ambiguous claim. Of 101 wider compatibility
cases, 100 passed under tsx. The crash child imports compiled JavaScript
and passed separately after compilation.

### 0462 · Upgrade preflight

v0.6.12 rejected the upgrade command. Its lint accepted 240 UTF-16 units
and rejected 241 and a blocked 466-unit check. Terminal 466-unit controls
passed. The four focused regressions passed with the target reader,
including a clean installation, conflicting bytes, missing integrity,
custom instructions, prior-reader limits and a running trace. Help and
registry checks passed. Five additional uninstalled fixture runs preserved
all file hashes and remained blocked because the installation was absent.
Review reproduced a live lock missed under a custom task directory.
A fifth regression passed for held locks, effective ignores and the
Git index with the configured path and the default path.
Archive provenance, actual manager version and rollback replay still need
separate evidence.

### 0461 · Verification log admission

Three disposable one-file repositories exercised planning, command launch,
gate and resume. Both the no-log control and fresh init with an ignored
log passed with one launch each. An old checkout missing the rule stopped
before launch on both attempts. Six existing compatibility tests passed.
The `0613-0461` cases cover guarded path choices, untracked and tracked
destinations, aliases, negations, resume and a real unrelated edit.
Review found that a mixed separator path could name a tracked file while
Git inspected another spelling. Planning, Git checks and writing now use
the same separators. The output option leaves task scope unchanged.

### 0460 · Verification paths

The initial fixture exposed both verification logs and the append lock to Git.
With the shared path definitions, a fresh repository kept config visible and
the logged and unlogged checks both passed gate. Resume kept one host launch.
All 21 focused compatibility checks passed. The `0613-0460` cases also cover
adoption, late negations, lock age and indexed metadata. Doctor samples
representative names. Review reproduced a leading slash and a Git-quoted
Unicode path bypassing the context filter. Context now consumes NUL-delimited
Git records, normalizes the prefix and checks containment before reading.
Task 0461 covers the exact requested destination.

### 0459 · Markdown round trips

Before the fix, one two-line step became two steps and one JSON scope
entry containing a comma became two entries. Both probes now fail on
the affected field before publication. All 478 existing contract hashes
matched the v0.6.12 reader. The `0613-0459` cases cover direct creation,
legacy verification, ordered structured checks and promotion without
orphaned backlinks. Review exposed a lone surrogate changing to U+FFFD on
disk. The guard now checks the exact UTF-8 text supplied to publication
and rejects that change. This guard does not rewrite existing Markdown.

### 0458 · Task creation arguments

The v0.6.12 CLI accepted six acceptance flags and kept only the first.
In 17 disposable command probes the revised parser rejected every repeated
option, orphan or conflicting verification input before writing a card.
The `0613-0458` cases check the next available ID, templates, ordered lists
and checks. Two controls still showed Markdown changes to a multiline
step and a comma in a scope name. Task 0459 covers that separate boundary.

## Stable installation guidance

The latest validated, installable release is [v0.6.14](releases/v0.6.14.md).
After the [publication checks](delivery/workflow-v0.6.14-post-release.md)
and independent review of 0516, task 0517 updates the [release index](releases/index.md)
and [installation guide](getting-started.md) with operator approval.
Keep v0.6.13 available for rollback. Consumer upgrades and changes to the
[supervised pin](releases/orchestration-pin.md) remain separate decisions.

## Published v0.6.12 tag

0456 published the annotated [v0.6.12 tag](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.12)
on `fc1ea77`. The [post-tag checks](delivery/workflow-v0.6.12-post-release.md)
confirmed the published object, all 222 expected command outcomes,
the installed package and rollback to v0.6.9 on a disposable copy.
The independent expert and task reviewer confirmed the results.

## Hosted qualification of v0.6.12

0454 passed local qualification, independent review and gate on
`fc1ea77`. [Task 0455](delivery/v0612-remote-qualification.md) verified
installation by full SHA, including cold and offline installs and
rollback to v0.6.9. On [PR 17](https://github.com/HaidaDaniel/AgenticProjectKit/pull/17)
the first two attempts skipped the exact candidate job. After the
selector update, [attempt 3](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/attempts/3)
passed on the frozen SHA. The ordinary job passed on the test merge
with the same tree. The stable instructions stayed on v0.6.9
through post-tag qualification.

## Unified v0.6.12 candidate

0454 combines 0445–0446 and 0450–0453 in the [new candidate](releases/v0.6.12.md).
The [updated plan](roadmap.md#targets-through-v0612) requires one
upgrade and rollback cycle from v0.6.9, fresh remote qualification,
explicit tag approval, post-tag checks and separate stable promotion.

The first run at `f98bd99` failed the public CLI help test and was
interrupted before qualification finished. The corrected candidate
restores the `Usage:` heading for all five collaboration forms and
requires a clean rebuild and fresh qualification under 0454.

## Linux process inspection

0453 addresses two workspace cleanup failures in
[main Quality attempt 1](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52720338478/attempts/1).
If a numeric PID disappears during directory entry lookup, APK starts
one fresh scan within the original process limit. A surviving process,
another interruption or uncertain identity still prevents cleanup.
This change retries only the inspection. It leaves the frozen v0.6.10
candidate and recorded removal operations unchanged.

## Manual contribution interface

0452 adds [packet drafting and inspection](guides/collaboration.md#inspect-a-proposed-external-contribution)
for the v0.6.12 target. No automatic dispatch or import is enabled.
The independent reader and advisory summary remain optional.
Qualification now covers the combined package.

## Advisory development status

0451 adds a [manual summary](guides/collaboration.md#publish-a-development-snapshot-manually)
for v0.6.12 development. Its time and history comparison are advisory.
Readers must recheck the canonical checkout before accepting work.

## Shared knowledge development

0450 adds [offline discovery](guides/collaboration.md) following
the [two-repository study](research/git-collaboration.md).
The former v0.6.11 milestone is included in v0.6.12.

## Historical v0.6.10 candidate

0446 froze the [patch candidate](releases/v0.6.10.md) at
`8c0967ab74584954f86ebce11063e5891e174764`. Task 0447 stopped when
the [first](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52722521019/job/163171576313)
and [second](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52722521019/job/163179813033)
exact checkouts were skipped. Tasks 0447–0449 were canceled under
the unified plan. Preserve the original draft, branch and checks.

## Workspace diagnostics

0445 extends the [bounded reader](guides/installation-identity.md#supported-workspace-metadata).
Four unchanged generated v0.6.9 locks were replayed with the tagged
payload reconstructed from Git. The previous reader matched three and
returned unknown for a deprecation warning. The rebuilt external CLI
matched all four commits and integrity values, reported launcher mismatch
in every case and kept admission unknown. This exercise covers lock
diagnosis only. Consumer installation and release qualification are separate.

## Historical v0.6.9 installation guidance

0443 promoted [v0.6.9](releases/v0.6.9.md) after separate operator
approval. The original release note and published tag remain unchanged.

## Published v0.6.9 tag

0442 published the annotated tag `7e21115352a6c6300d96af5a92d64963bcf86f76`
on the qualified 0440 commit. The [post-tag record](delivery/workflow-v0.6.9-post-release.md)
covers all 222 expected results, workspace diagnostics, offline reinstall
and read-only rollback to v0.6.8. The independent review and gate passed
for `47889e1` before completion `2656b3d`.

0440 completed local qualification at
`d269bd06b674861f04fa33e8ba886b03fee93159`. Its owner committed the
task state separately at `f13a85c`. In 0441 the
[installation by SHA and workspace controls](delivery/v069-remote-qualification.md)
passed. The first hosted run skipped the exact checkout job. After
the operator updated the branch selector, the targeted retry passed
all 13 steps on the frozen commit. The independent release expert
accepted the combined evidence. The 0441 gate and separate operator
decision preceded publication. The validated installation remained
on v0.6.8 through post-tag qualification.

0440 pairs the 0439 reader fix with pnpm 12.31.0 in the source checkout,
CI and public example. The project dependency document of the regenerated
lock is byte-identical to its predecessor. See the [patch scope](releases/v0.6.9.md)
and [collaboration plan](roadmap.md#patch-and-collaboration-planning).
The validated tag and the supervised pin remain separate.

The first local upgrade check omitted the v0.6.8 workspace overrides
while extracting its lockfile. The frozen install refused the snapshot.
The [prior workspace check](releases/intermediate.md#preparing-a-prior-workspace)
now verifies the configuration against its Git blob. The v0.6.6 control
still exercises a tag without workspace configuration.

## Development after v0.6.8

0439 reproduced a workspace lock refusal in the v0.6.8 reader.
The same synthetic lock matched without lists. Either bundled package
names or transitive peers alone produced `unknown`. The [v0.6.9
reader](guides/installation-identity.md#supported-workspace-metadata)
now matches both forms and the combined fixture.

A read-only comparison on an independently checked workspace with 29
lists resolved the exact published commit and archive integrity. The
rebuilt external CLI still reported a different launcher location and
bytes. Adding an alias to each list separately produced 29 refusals.
Removing integrity yielded `unknown` and changing the tarball yielded
`mismatch`. That comparison left the release tag, installed consumer and
admission decision unchanged.

## Historical v0.6.8 installation guidance

0435 updated the [release index](releases/index.md) and [installation guide](getting-started.md)
after independent review and gate for the 0434 [post-tag record](delivery/workflow-v0.6.8-post-release.md)
at `f85cd3d` and separate completion `ee22278`. The quickstart in an empty
consumer resolved the published commit. The frozen reinstall preserved
the lockfile and `doctor --json` matched the post-tag observation.
The previous rollback target at that point was v0.6.6.

## Published v0.6.8 tag

0434 published the annotated tag v0.6.8 on the exact 0431 commit
`8bd938b57f8d7bed5888a3f21a178d9b1735ee40`. The [post-tag record](delivery/workflow-v0.6.8-post-release.md)
covers the GitHub object and peel, fresh tag installs, offline frozen
controls, migration and rollback. All 220 expected exits matched.
At publication the stable marker remained on v0.6.6 pending 0435.

## Remote v0.6.8 qualification

0433 records the [exact hosted checkout](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52472593161/job/162327591806)
at `8bd938b57f8d7bed5888a3f21a178d9b1735ee40`. The job passed all
1,443 tests. The [remote qualification record](delivery/v068-remote-qualification.md)
preserves the rejected attempts, separate 0438 tooling, fresh pre-tag
SHA matrix, independent archive controls and expert assessment.
The 0433 review and gate passed before publication. The release ref stays frozen.

## Qualification tooling after the freeze

0438 reproduces a missing dependency and host shadowing in the remote
pnpm harness. The [separate qualification tool](releases/intermediate.md#remote-pnpm-installs-after-the-0431-freeze)
checks installed dependencies from their physical parents within each
consumer. 0433 used fresh observations at the unchanged release commit
and excluded the diagnostic run.

0431 completed with a passing historical gate. The
[local freeze receipt](delivery/consolidation-v068.md#local-freeze-receipt)
preserves the selected commit and evidence available at that stage.

0437 corrects the stage harness observation of v0.6.6 work help.
The original report and the frozen package stay unchanged.

## Local v0.6.8 candidate

0431 prepared the [numeric pre-tag note](releases/v0.6.8.md). The
[campaign record](delivery/consolidation-v068.md) lists integrated
candidates and separate completions.

The first freeze failed its full suite. The 0431 amendment aligns the
merged-epoch fixture and guide with ADR-0152. The CLI must disclose both
scope violations and leave failed proof out of the candidate subject.
The package payload stayed unchanged. Verification continued on the replacement commit.

## Post-tag source verification

0436 reproduced a false clean report with a modified file and with a
different commit that contained the exact same tree. A disposable local
fixture now requires the actual tag object, peeled commit, matching HEAD
and clean status for both numeric and letter forms. Independent probes
caught a nested tag name and a local replacement object that previously
passed. Exact ref lookup and replacement-free inspection reject both.
Remote qualification
and origin confirmation remain separate.

## Branch guidance and adapter checks

0430 shares [Git workflow](guides/branch-policy.md) guidance across agent
exports, initialization and adoption. A fresh reader selected stage and
identified the occupied task. The guide now distinguishes off-mode retries
from active plans. Five [synthetic compatibility checks](guides/consumer-migration.md)
exercise real CLI paths and modeled profile transitions. The existing
supervised pin and consumer repositories remain unchanged.
Independent review exposed two missing counterexamples. Both CLI fixtures
now require the reviewed subject and distinct current evidence in the live
and historical gates. An unknown inventory state stops assignment.

## Numeric release decision

0432 records operator acceptance of ADR-0150. The two letter cards were
canceled on the consolidation line. The blocked 0402 history remains on
its original branch. 0394 now requires 0393, 0434 and external W3 acceptance.
Remote qualification, publication, stable guidance and adoption are pending.

## Branch planning

0428 adds the [local branch planner](guides/branch-policy.md), optional repository roles, a guarded workspace path and direct implementation checks. Focused tests exercise stale decisions, collisions, parallel work, interrupted preparation, old records and read-only previews with performance tracing active. Review exposed a direct claim regression for separate Git directories and a missing collision check during interrupted reservation. The corrected checks distinguish managed checkouts and preserve reserved branch prefixes before a worktree exists.

## Installation identity

0426 adds the offline [installation report](guides/installation-identity.md). A sanitized reproduction exposed both a rejected pnpm manager preface and a false match with a conflicting tarball. The new reader binds one project document. Four isolated installs shared a version banner and produced four different distribution hashes. Review identified false matches caused by non-ASCII whitespace, sequence markers and missing block values. Regression fixtures now cover these cases.

## Consolidation

0425 prepares the [execution and dependency plan](delivery/consolidation-v068.md). A focused reproduction triggered two false absolute-path findings on a redacted fixture. Both paths through validation now distinguish fixture components from a separate real argument. Review caught a token after an escaped newline. Validation now examines decoded keys and strings before escaping. Operation tests compare the exact loaded manifest version, including letter metadata. Publication remains on hold.

## Workspace capacity

0411 adds live counts, limits, pending cleanup state and a read-only next step to `apk workspaces inventory`. The operating limit, recovery protocol and authorization checks are unchanged. See [workspace inventory](task-system.md).

## Workspace cleanup measurements

0409 reproduced a blocked second cleanup in five disposable v0.6.6
repositories. An independent agent registration succeeded during every
hold. Both workspaces were removed after restoring access and retrying.
The [R02 and R03 baseline](research/v067-removal-baseline.md) records the
timings, dependency controls and limits of these trials. They
cover a permission error with a known stopped process. Recovery after
power loss remains untested.

## Restart inspection and verification costs

0429 exercises a simulated boot change after a failed native removal. Two
fresh readers retained the reservation, receipt, intent and checkout.
Follow the [inspection guide](guides/restart-inspection.md) before resuming.
Ten guarded pairs through 0427 preserved proof and Git counts. Elapsed
times missed the local targets in the [measurements](research/v068-consolidation.md).

## Workspace diagnostic tests

0408 isolates the R07 journal test in a temporary Git repository with a
committed task and an ignored runtime journal. On the original fixture,
an empty parent `.git` prevented recapture and a parent repository caused
a root mismatch before the first journal read. Both command tests passed
under neutral, empty-marker and Git parents after isolation. They cover
one journal change, persistent writes, recovery and refusal to use another
checkout's root. Production diagnostics and retry limits are unchanged.

0414 groups the workspace test results here so the intermediate build and
workspace previews can be combined without competing edits to Test tooling.

## Verification command length

0427 separates attribution proof from the length of the report. On 996bd85 the live reader refused both 17 proven commits with 17 path entries and two commits with 129 entries. The [task system](task-system.md) describes bounded replay and rollback. In disposable projects, v0.6.6 and 773b69a both revalidated an 18-commit, 93-path completion and refused the 129-path journal without changing it. Independent review found that a shortened evidence list on the other task still allowed exclusions. Regression tests now require both tasks to refuse incomplete selections in the 2-commit, 129-entry and 18-commit, 93-entry cases. These fixtures leave 0221 and 0361 untouched.

Task 0406 applies the existing 240 UTF-16 code unit, single-line evidence
limit to task creation, lint and verification before any check runs.
An older CLI repeated both the offending command and a later check on
`--resume`. Regression tests cover both input formats, pinned tasks, the
240/241 boundary, the 293-unit incident and unchanged prior evidence.
The [recovery guide](guides/verification-timeout-recovery.md#command-length-and-missing-evidence)
explains how to inspect prior effects and correct a claimed task.
The evidence format and consumer pins are unchanged.

Task 0407 moves the SIGINT test program into the fixture repository.
[Quality run 52094258702](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52094258702)
reported a 248-unit inline command. The fixed command `node signal.cjs`
keeps the temporary path out of the task and still exercises cancellation
of a live descendant.

## Test tooling

The source runner omits inline source text and compiler coverage. Each task fixture cleans up its linked checkouts. Only old compiler workspaces whose owner process is missing on the same host are eligible for automatic cleanup. Local quality:ci passed 1330 source tests with 91.45% line coverage.

0404 runs the largest source test files as parallel shards. RAM-backed fixtures, named in the task goal, were tried and dropped because they made a test unstable. See the [testing strategy](engineering/testing-strategy.md#apk-local-quality-guardrails).

## Verification planning

0412 introduces [read-only verification planning](guides/verification-timeout-recovery.md)
on the v0.6.8 preview. The registered owner can inspect check selection,
scope holds and current resume evidence before starting a run.
0413 adds matching usage to both help screens and the [CLI reference](cli-commands.md).

0416 adds `--expect-plan` to stop a stale verification request before
starting checks. Plans show local tracking state, required observations
outside the chosen profile and outstanding external proof. The guard
contacts no remote and preserves the ordinary verification and gate rules.

0417 adds a [task timeline](guides/verification-timeout-recovery.md#inspect-a-task-timeline).
It groups existing lifecycle events and measures verification time in
the current checkout without counting overlapping intervals twice.
0419 registers the timing and output tests in the canonical source suite.
The CLI fixture checks that reading a timeline leaves the journals intact.

0418 makes planning and the optional guard refuse duplicate starts for
a single run ID, consistent with settlement and timeline reporting.

0420 compares [ten local workflow pairs](research/v068-local-workflows.md)
and one held hosted-check simulation. The guard prevented five deliberate
stale launches. It added time for these short checks and remains optional.

0421 keeps [diagnostic worktree comparisons](guides/verification-timeout-recovery.md#restoring-tracked-content)
from refreshing the Git index after a file is restored. The regression
tests cover link targets stored as files, working-tree encoding, unusual
filenames and genuine changes after planning. The paired measurements
above predate this fix.

0422 tests the retry deadline for `status --detail` and `attention --json`
with a controlled clock and real journal changes. A slow read reproduced
the earlier assertion failure. The new test checks one retry at 4,999 ms
and none at 5,000 ms, independent of host load. The production limit is unchanged.

0423 [measured Git cost](research/v068-verification-cost.md) after a
24-file merge. Two guarded runs each launched 2,222 ls-tree processes.
The benchmark can now compare two guarded builds on matched histories.

0424 batches Git tree lookups within each merge proof. The
[guarded comparison](research/v068-verification-cost.md#results-for-the-batched-reader)
measured 31.63% median paired time savings on ten local scenarios,
eight with merges. Idle p95 increased 9.27%. Both builds kept the
missing hosted result blocked. The local candidate includes the v0.6.7
work. Consumer checks, power loss and publication remain separate.

## W3 planning

0399 records ADR-0149 and the [standalone release policy](releases/intermediate.md). 0400 and 0401 implemented the tooling. The original 0402 and 0403 schedule is retired. Publication still requires explicit approval per tag. See the [handoff](assurance-campaign.md).

0400 implements intermediate build checks in the documentation consistency tooling: explicit tag/build/note index rows for letters a through d, numeric stable sentinel separation, candidate/validated/failed state validation, and fixtures for invalid letters, mismatches, duplicates, missing notes, accidental stable promotion, earlier numeric candidates, next stable candidates, build-only ordering, and premature validation. Failed qualification recovery is documented; the package version and stable install guidance remain unchanged and no build is published.

0401 implements the standalone release qualification harness and worker v1/CLI help migration guidance. `scripts/standalone-qualification.mjs` installs local, pre-tag SHA and post-tag ref modes into isolated pnpm stores, exercises every policy matrix row with disposable Git fixtures, replays old/current v1 packages and results in both directions, covers the prior stable upgrade and rollback-copy reading, enforces network denial during local operation, records redacted `apk-standalone-qualification-v1` evidence and fails closed on missing evidence or stale `dist`. CLI help adds migration notes without changing normal statuses, historical reading or submission refusals; tests and docs define invocations and actual toolchain limits. No tag or package version is changed by this task.

## Orchestration campaign W2

0391 resolves fix-worker handoffs from current canonical candidate evidence. Stale worker failures are excluded, a newer current review pass clears older failures, run IDs and omission markers are preserved, and missing provenance or ambiguous ordering holds issuance. Regression coverage exercises stale failure/current standalone rejection/newer pass and malformed sources. 0392 adds the versioned `apk task gate --json` (`apk-task-gate-v1`) projection reusing canonical gate facts plus state and next role without changing text output or exit codes; explicit null next role never implies done. 0393 qualifies the reviewed full-SHA pin `773b69aee32ba1882299dcc8db797da3dbfa6eaa` for Orchestrator: cold install, lockfile resolution, installed aliases, source/dist hashes, review rejection, advisory acceptance, fix handoff, JSON gate and v0.6.6 rollback comparison are recorded in [the orchestration pin report](releases/orchestration-pin.md). No tag or consumer pin changed; Orchestrator 0248 remains the consumer update.

## Orchestration campaign W1.2

0398 adds CLI input checks for duplicate verdicts and mixed JSON submissions. 0390 reproduces and guards against ambiguous review completion. See [evidence, submission rules and next tasks](assurance-campaign.md). APK lifecycle state and review evidence establish completion. No consumer pin changed.

## v0.6.6 publication

Task 0388 completed at `91b225d` after the operator authorized publication, the annotated tag
resolved to `51019449393cf337a1e673926853df79176ae186` and the consumer checks passed.
Historical Gate reselected the original evidence. Task 0389 updates the stable installation
guidance and records [post-tag validation](delivery/workflow-v0.6.6-post-release.md).
The release hold is lifted. Task 0361 remains blocked and no ownership decision was inferred for 0221.

## Earlier qualification history

Task 0361 is blocked at integration `cb6bec25`. Its owner recorded the handoff in `1ba5bf1`. The two approved amendments and the original attribution refusals remain in force. Task 0387 passed both Gates on candidate `2562db52`, with completion in `479f4ecc`. The operator authorized Task 0388 to qualify the integrated tree on a separate claim. The hold remained in force during that qualification.

Task 0387 checks pinned competing scope for the 0361 integration at `cb6bec25`. Live attribution found 18 proven commits and 93 file entries, exceeding the 16-commit bound. Merged recovery inspected 79 commits and two merges. The 0221 task file was absent at its claim anchor `cc58a395`. Its blocked card at the integration target matches the recorded contract hash. The journal has no closing handoff, so all three files in `904482cc3d37` remain compatible with that claim. Recovery refuses ambiguous ownership. Task 0221 stays blocked and the 0361 release hold continues.

Task 0386 completed on reviewed candidate `7f4d9b1` for Dots N1/C1 on `4220006`. The [recovery qualification](audits/v066-n1/README.md) covers the sealed Git pointer after partial removal. The release hold remains in force.

Tasks 0383–0385 define the final v0.6.6 corrective sprint against Dots subject
`13de98a`. Task 0383 completed on `2e6e02e` with independent review and both gates passing. The [findings ledger](audits/v066-final-corrective/findings.md)
maps the independent and local evidence to the task contracts. Task 0384 completed on `06bca32` with independent review and both gates passing. Task 0385 completed on `62a1487` with independent review and both gates passing. The [delta review handoff](audits/v066-final-corrective/delta-review.md) records the remaining limits. Release hold continues pending independent approval and an operator decision.

Task 0380 adds the same-repository exact candidate head job to Quality for
the v0.6.6 feature branch. The existing PR merge job and main push job still
run the same checks. All jobs share pins, checks and read-only permissions.
The job summary records the checked full SHA, event SHA, run and attempt.
Local fixtures passed the original event revision, exact PR head, mismatched
SHA, malformed SHA and missing head SHA cases. The actual hosted run for the
integrated candidate belongs to 0361.

Task 0382 selects the exact release-candidate Quality job by the repository variable `APK_RELEASE_CANDIDATE_BRANCH`, merges coverage incrementally so `pnpm quality:ci` fits the default Node heap, and raises the Quality job timeout to 45 minutes (canonical runs took 19 to 26 minutes locally). The hosted run on the integrated candidate stays with 0361 and needs the operator to set the variable. See the [C6 qualification](audits/v066-c6-hosted-quality-qualification.md).

Task 0381 carries complete acceptance criteria, verification entries and file rules in worker packages (audit A06). Before the fix, 38 of 381 APK task contracts could not issue a package because one of those items was longer than 320 characters or multiline; after it, all 381 issue packages whose constraints equal the parsed task. See the [C5 qualification](audits/v066-c5-worker-package-qualification.md).

Task 0378 is done under the operator-approved corrective amendment after the independent audit of `ada152b`. Removal now seals only its target checkout, preserved receipts replace a removed checkout's live journals for readers, interrupted native removals resume from proof, the repository-wide publication guard covers only individual writes, and cleanup stays available past the 32-worktree operating bound. See the [publication qualification](audits/v066-0378-publication-qualification.md).

Task 0377 is done. It separates live and archived source budgets and shares validated archive inputs during read-only commands. See the [coverage and measurement report](audits/v066-0377-authority-qualification.md).

Task 0379 is done and corrects F09 by flattening line breaks in the worker goal summary while retaining the full goal in task metadata and the generated prompt.

Task 0376 is done under the accepted v0.6.6 roadmap. Its disposable archive and publication fixtures establish checkpoint outcomes for the authority and writer coordination contracts.

Task 0375 is done at candidate `c929d58`. The corrected historical Gate re-proves the original Research C completion for 0373 after the supported owner transfer. See the [F08/F09 follow-up](audits/2026-12-12-v066-corrective-findings/f08-f09.md).

Tasks 0350 and 0351 are done: merged verification epochs bind and replay a bounded predecessor DAG, blocked integrations can recover through an operator-approved amendment epoch, and coverage is restored with unchanged thresholds. Candidate `8d7ede6` passed canonical verification, hosted Quality 47554460769 and independent review. The latest validated release is v0.6.5, which ships this recovery. The live Nuts Garden 0210 task remains unchanged.

## Current state

Task 0328 is done: the single neutral agent policy replaces the vague separate-worktree rule with the canonical coordinator contract (`apk workspaces prepare`, managed worktrees under the canonical primary `.apk-workspaces/` base, execution in the provided cwd, cwd-local `tmp/apk/` scratch, durable evidence in its declared location, explicit operator approval for sibling copies/independent clones/external paths, one mutable task per checkout, and a cooperative-not-OS-isolation boundary). Generated `AGENTS.md` matches, `CLAUDE.md`/`GEMINI.md` remain thin imports, retired adapters are not recreated, and renderer tests reject the old sentence. ADR-0119 records the decision.

Task 0327 is done: `apk workspaces prepare` is a one-step coordinator pipeline over the canonical workspace lock and shared task lock. It validates an unclaimed todo task at a pinned snapshot, refuses committed mutable occupancy, creates the canonical worktree, atomically rebinds the reservation, claims and publishes the baseline in the target, resumes same-owner interruptions, refuses foreign records/intents, and returns the exact cwd. ADR-0118 records the decision.

Task 0326 is done: workspace creation, status, inventory, adoption and cleanup resolve one canonical primary checkout (fail-closed for bare/separate-git-dir), use the primary `.apk-workspaces` base and `.agentic/workspaces` record store under a common-scope lock, enforce one workspace per task, report legacy side-checkout workspaces read-only, and release branch reservations from any checkout (WS-8). ADR-0117 records the decision.

Task 0332 is done: Tasks 0326-0328 are corrected against the independent audit and the implemented shared-lock/rebind primitives. 0326 now requires a fail-closed canonical primary-checkout resolver (bare and separate-git-dir rejected), one canonical base/record store/identity/lock, one workspace per task, cross-checkout branch-reservation release and legacy preservation. 0327 now distinguishes committed from uncommitted primary occupancy, specifies the workspace-lock-first prepare pipeline and atomic rebind, idempotent interruption recovery and a fault-injection seam. 0328 now replaces the vague worktree rule, retires obsolete adapters, keeps CLAUDE/GEMINI thin, requires negative assertions and states the no-isolation boundary. ADR-0116 records the decision; no 0326-0328 implementation was added.

Task 0331 is done: managed workspace creation now atomically rebinds an existing shared task reservation to the new checkout under the shared coordination lock, so the workspace can claim, epoch, review, release, or complete its own task while the creator is fenced out. A pre-publication failure restores the creator binding and leaves the worktree and marker intact for inspection; a handoff is refused unless the invoking checkout owns the reservation, and legacy claims without a reservation are unchanged. A native linked-worktree test covers claim, epoch, release, and creator fencing. See ADR-0115 and the [P1 sprint report](audits/2026-11-28-p1-corrective-sprint.md).

Task 0330 is done: recovery and claim now share one per-task coordination lock in the Git common directory (`apk-task-locks/<task>.lock`, fallback `.agentic/task-locks/`) under a shared-lock-first protocol where claim takes the reservation before the checkout-local lock, recovery holds the local lock while rebinding, and adoption takes the shared lock; every ownership mutation revalidates state, owner and reservation after locking. Because task Markdown is checkout-local, recovery also resolves the reservation checkout against live worktrees and refuses to clear a live claim from a sibling checkout, while still clearing a reservation whose owning checkout is no longer present or is prunable. Adoption now takes the same shared lock. Deterministic barrier tests cover claim-first, recovery-first, sibling-refusal, deleted-owner and malformed-lock cases with a real linked worktree and prove at most one owner; recovery keeps its intent/commit journal and independent clones stay separate. See ADR-0114 and the [P1 sprint report](audits/2026-11-28-p1-corrective-sprint.md).

Task 0329 is done: the canonical release gate now executes the four previously excluded safety suites (`mutation-boundary`, `verdict-oracle`, `audit/lint`, `perf/index`), the mutation-boundary inventory records explicit decisions and per-site boundaries for claim recovery, reconciliation, workspace adoption and reservations, and `scripts/check-test-discovery.test.mjs` fails verification when any tracked `src/**/*.test.ts` is neither selected nor explicitly excluded. Pre-fix evidence: `mutation-boundary` failed and the four suites were absent from `test:source`; post-fix all 34 focused tests pass and `pnpm test:docs` reports 34/34.

The combined corrective candidate at `03649b2` (Tasks 0286-0288) was dogfooded in disposable copies of translator-agent `architecture/canonical-v3-plan` (`3efa338`) and media-core `main` (`7682926`). All seven read-only commands passed in both copies, all six artificial-symlink write-safety cases refused with unchanged outside markers, and `NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check` passed at the exact checkout. No release was published and no production downstream repository was changed. See the [downstream dogfood report](delivery/downstream-v060-corrective-dogfood.md) for identities, the command matrix, limitations, and the default-heap OOM observation.

Task 0311 is done: `apk workspaces adopt` registers exact in-base worktrees only with an operator-computed SHA-256 authorization digest over the observed common identity, registration, branch, HEAD, owner, task, actor and reservation facts. Preview is read-only; uncertain, detached, locked, damaged, conflicting or externally registered targets fail closed, and publication failures leave Git data and prior journals intact with same-proof retry. Final candidate `2f62f65` passed all five canonical checks with a registered owner and fresh independent review `evidence-1795441933119-g9c7je`; the gate passed. Evidence is in [the 0311 verification report](audits/workspace-0311-verification.md).

Task 0310 is done: shared Git-scope reservations coordinate task claims across linked checkouts with a documented common-reservation-before-task-lock order; creation pins a baseline, reserves the exact branch and proves the canonical worker role and owner. Terminal transitions clear reservations, release failures are recorded, and independent clones remain separate domains. ADR-0106 records the decision. Final candidate `c75dbbd` passed all six canonical checks including generated-instruction sync with a registered owner and fresh independent review `evidence-1795440648462-ebx139`; the gate passed. Evidence is in [the 0310 verification report](audits/workspace-0310-verification.md).

Task 0313 is done: broad runtime scanning, Go test discovery and context enumeration now exclude the canonical `.apk-workspaces/` subtree by exact path segment, including Git-unavailable fallback, while normal nested packages and explicitly required task context stay available. Downstream tool exclusions are documented as separate project-specific decisions with no host or downstream config changes. Final candidate `cd660dd` passed all five canonical checks with a registered owner and fresh independent review `evidence-1795438548704-dqcn84`; the gate passed. Evidence is in [the 0313 verification report](audits/workspace-0313-verification.md).

Task 0312 is done: workspace CLI usage is now one contract across root help, subcommand help, the command registry and generated docs; unsupported `--base` and unexpected positionals fail before mutation, and successful creation prints the usable checkout path while failures print no success receipt. Final candidate `53814d9` passed all five canonical checks with a registered owner and fresh independent review `evidence-1795438193009-wxyfxu`; the gate passed. Evidence is in [the 0312 verification report](audits/workspace-0312-verification.md).

Task 0309 is done: `apk workspaces inventory` is a read-only view of the native Git common store that resolves primary/common identity from any linked cwd, parses NUL-delimited porcelain with newline/whitespace-safe paths, and joins exact records, marker proof and creation intents. It distinguishes managed, unmanaged, stale, locked, detached, damaged and ambiguous registrations with explicit ownership/binding confidence, never infers ownership from names or commits, and reports failed enumeration separately from an empty inventory. Final candidate `ded6962` passed all five canonical checks with a registered owner and fresh independent review `evidence-1795437645079-rhyjz7`; the gate passed. Evidence is in [the 0309 verification report](audits/workspace-0309-verification.md).

Task 0308 is done: workspace cleanup now requires terminal task lifecycle proof, a retained candidate commit and ancestry of the candidate and managed branch tip from a named local target branch (`--target`), with complete explicit status flags plus an independent content inventory that holds on hidden untracked files, ignored nested repositories, sparse/assume-unchanged index flags, symlinks and in-flight Git state. Preview is read-only; apply re-verifies immediately before one exact native removal and never prunes, deletes branches or touches unrelated registrations. Final candidate `d264e2c` passed all five canonical checks with a registered owner and fresh independent review `evidence-1795436785656-95zkej`; the gate passed. Evidence is in [the 0308 verification report](audits/workspace-0308-verification.md).

Task 0307 is done: managed workspace creation now publishes an exclusive pre-Git intent, verifies exact path and Git administration before writing an ownership marker, and never force-removes a checkout, deletes a branch or prunes on failure. Surviving state is reported with a bounded tri-state diagnostic and appears read-only in the inventory; dead intents retire for a safe retry. Final candidate `c0015df` passed all five canonical checks with a registered owner and fresh independent review `evidence-1795435517315-s62r5j`; the gate passed. Evidence is in [the 0307 verification report](audits/workspace-0307-verification.md).

The correctness and reliability milestone is complete. 0252 was canceled when its allowed files omitted config consumers; completed successor 0261 enforces fail-closed invalid-config behavior in compatibility and adoption. 0253-0260 are done: fail-closed task inventory, exclusive task creation, atomic task updates, configured adoption directories, Unicode-safe slugs, strict backlog reads, JSON list CLI arguments, and five-digit task IDs. All source changes have candidate commits, canonical verification evidence, and required independent reviews for high-risk tasks.

Task 0275 completes the `.agentic` runtime-containment correction. Predecessor 0268 was canceled because its claim baseline predated the milestone planning commit and its Allowed Files omitted `src/core/work/session.ts`; implementation remains in `cc290a9` and the successor carries a complete contract. Shared containment now covers evidence, evidence locks, task baselines, agents/runs, config, review/dogfood/work sessions, worker review locks, workspace records, perf runtime, init, and `execution calibrate --apply`. Two independent-review rounds found real dogfood-final-file and calibrate config-write escapes; both were fixed and regression-tested. Final candidate `3f8f283` passed all seven canonical checks and independent review evidence `evidence-1794147511058-vgj2qr`; the gate passed and the task is done.

Task 0269 adds the document-proposal storage layer at `<docsDirectory>/proposals/<slug>.md`: opaque stable `Proposal-Id`, bounded strict UTF-8 parsing, safe Unicode slugs, exclusive creation, duplicate detection, symlink and containment refusal, and differentiated optional sections without importing the task engine or scanning proposals on ordinary commands. Its dependency was corrected from canceled 0268 to completed successor 0275 through the audited amendment/epoch flow. Candidate evidence passed all six canonical checks and the gate; no task or backlog item is created by the storage layer.

Task 0270 adds `apk proposal add|list|show|validate|accept|reject|supersede`. Add creates only a proposal and performs no Git operation or task allocation; list, show, and validate are read-only. Lifecycle decisions require an explicit actor and reason, bind to the verified proposal revision, preserve prior decision history, and fail closed on stale revisions or invalid transitions. Accepted remains an operator assertion, not implementation or canonical truth. All six canonical checks passed at candidate evidence `verify-1794148291136-*` and the gate passed.

Task 0271 adds `apk proposal commit`: an explicit local commit of exactly one validated proposal through an isolated Git index, a pinned-parent diff-tree allowlist, `commit-tree`, and compare-and-swap `update-ref`. It preserves unrelated staged, unstaged, and untracked state, synchronizes only the committed proposal path in the real index, and never pushes, force-pushes, merges, or rewrites history. ADR-0101 records the provenance boundary and protected-main handoff. Three independent-review rounds found and resolved opaque-ID/slug ambiguity plus missing concurrency coverage. Final candidate `00e29d4` passed all seven checks and independent review `evidence-1794151509020-95utqx`; the gate passed and the task is done.

Task 0272 adds `apk proposal link`: a proposal may record a canonical-document path or backlog slug only when the destination already exists inside the repository and already contains a verifiable reference to the proposal. Linking never edits canonical documentation, creates a backlog card or task, or promotes the proposal automatically. Rejected and superseded proposals remain readable and linkable. All six canonical checks passed and the gate passed.

Task 0273 updates the neutral agent policy and packaged planning skills so agents distinguish a short thought, engineering note, experiment result, document proposal, backlog item, executable task, accepted ADR, and canonical runbook. Proposals are created only on explicit human request, never accepted automatically, and never treated as canonical fact; discovery is bounded to named or filtered entries and ordinary work does not scan the inventory. Generated AGENTS/CLAUDE/GEMINI instructions stayed in sync and all seven checks passed.

The next minor release candidate is `0.6.0` (not tagged or published). Tasks 0268-0275 delivered the final `.agentic` containment correction and the complete document-proposal layer: bounded Markdown storage and validation, explicit operator lifecycle, validated canonical/backlog linkage, isolated proposal-only commits, and planning guidance. The [readiness record](delivery/document-proposals-readiness.md) contains regression and performance evidence, including zero proposal-specific work on `next-task`, `workers`, and `tasks`, and control comparisons showing the remaining `status`/`gate` cost is the existing tracked-file snapshot witness. Publication is blocked pending explicit operator decisions on historical Tasks 0256 and 0260 and acknowledgment of documented cross-task attribution limitations; the validated release sentinel remains `v0.5.2`.

Task 0274 is done at candidate `8a1bdda`: the integrated proposal regression, downstream-shaped Go/Python/Node fixtures, strace performance comparison, `v0.6.0` candidate note, and readiness record are committed. The authoritative `NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check` run passed 862/862 source tests, 30/30 documentation tests, coverage gates, build, APK lint, sync, and audit; focused proposal/CLI checks, diff check, task lint, and dist currency also passed. Publication remains blocked pending the historical Task 0256/0260 operator decisions and attribution acknowledgment.

Task 0276 corrects four material issues found by the final milestone review: proposal lifecycle transitions are now serialized across processes with the existing local mutation lock and a post-lock re-read; supersede resolves and stores the stable successor ID and rejects self-reference by slug or ID; decision reasons escape pipe/backslash delimiters and round-trip through re-rendering; and accept/reject/supersede failures use the normal human/JSON CLI error handler. `show --json` exposes the revision for `--expect-revision`, and validation reports dangling supersede references and contradictory status/history. Candidate `b942482` passed all seven canonical checks and independent review `evidence-1794156389769-thg5ew`; the gate passed and the task is done.

Task 0277 fixes proposal commit identity integrity: the prospective commit tree is listed with `git ls-tree -z` and each proposal blob is parsed with the canonical parser, so unstaged renames, colon-named paths, NUL bodies, lone-CR content, and duplicate IDs already in HEAD fail closed before `commit-tree`/`update-ref`. Normal new/update commits, unrelated staged/untracked preservation, two worktrees, custom docs directories, and the isolated-index/CAS/no-push behavior remain. Final candidate `06a3d2e` passed all seven checks and independent review `evidence-1794162621643-88on53`; the gate passed and the task is done.

Task 0279 records the current-milestone provenance limit for canceled Task 0268 and successor 0275: `cc290a9` contains retained `.agentic` containment implementation but predates the 0275 epoch baseline, so it is not part of 0275 candidate-bound evidence even though 0275's notes retain it as predecessor work. The note is recorded in the corrective provenance audit and readiness record without rewriting tasks, baselines, evidence, or commits.

Task 0278 replaces direct proposal creation with same-directory exclusive temporary preparation and hard-link publication: complete Markdown is validated first, existing targets are never replaced, unsupported hard links fail closed, write/publication/collision failures leave no partial final file, and cleanup failure after successful publication is surfaced. Final candidate `7c7832d` passed all seven checks and independent review `evidence-1794163499781-2p2jjv`; the gate passed and the task is done.

Task 0280 aligns proposal documentation with implementation: the prospective identity check is a bounded tree listing plus per-proposal blob reads (not one Git search); pre-publication cleanup failure can leave a temporary file alongside the original error; and a malformed unrelated committed proposal fails the commit closed because every proposal blob must parse. No runtime behavior changed.

Task 0281 records the operator explicit provenance decisions for v0.6.0: `ACCEPT_WITH_DOCUMENTED_LIMITATION` for historical Tasks 0256 and 0260, and `ACKNOWLEDGE` for the cross-task and 0268/0275 attribution limitations. The exact source (`2026-11-08T19:05:50Z` release-session operator answers), commit SHAs, material hashes, and limitations are documented in the corrective provenance audit. This is not a fabricated APK decision event, does not create epochs, and does not claim clean provenance. Release readiness is `READY_WITH_DOCUMENTED_LIMITATIONS`; the sentinel remains `v0.5.2` until post-tag validation.

Task 0282 records publication of annotated tag `v0.6.0` (tag object `d83d069f5309ca2b963f8939a2626d771265979a`, peeled candidate `88fc21e0b6523808cb627d2707354f1d8d2128db`) after exact-SHA hosted CI run 42514163588 passed. Post-tag validation covered cold installation from the actual GitHub tag, all three CLI aliases, proposal add/list/show/validate and proposal-only commit, init/task/backlog/sync, self-adoption, and Go/Python/Node fixtures. The [post-tag record](delivery/workflow-v0.6.0-post-release.md) records toolchain and compatibility limits; the tagged release note was not backfilled. The validated-release sentinel and stable install guidance now point to v0.6.0. No GitHub Release or npm registry publication is claimed.

Task 0283 corrects the v0.6.0 scope latest-release reference and removes incompatible anchors from the compatibility matrix, pointing to the immutable release note and the actual post-tag cold-install heading. No tagged artifact changed.

The correctness milestone started with config path safety: 0252 was canceled after implementation because its allowed files omitted compatibility/adoption consumers; successor 0261 is done at candidate `4382336`. Config `taskDirectory`/`docsDirectory` now reject absolute, traversal, dot-segment, backslash, UNC and whitespace-ambiguous forms; invalid configs are not used for compatibility inspection and adoption refuses mutation. Independent review passed `evidence-1793988647262-q9yl6i`.

A direct corrective pass after the Tasks 0244-0251 review fixed backlog promotion semantics (promotion criteria are no longer copied into task steps/acceptance), bound confirmations to a criteria fingerprint, detected concurrent Markdown edits, added bounded short-read handling, excluded the backlog subtree from diagnostic filesystem witnesses and Git worktree status, and removed contradictory backlog/task-ID planning wording. Git status uses a top-relative pathspec for the configured backlog directory; staged backlog entries still change the global Git index and fail closed. Focused tests cover stale confirmations, missing acceptance, concurrent edits, tracked/untracked/renamed backlog entries, real task create/delete/rename, HEAD/index changes, custom task directories, linked worktrees, and 0/1/100/1000-card hot-path operation parity. Full verification is recorded below after the corrective candidate is frozen.

Task 0251 is done at candidate `f117de2`: the integrated regression exercises greenfield init to backlog promotion, verify, done, and archive; existing-repository adoption; deferred versus blocked tasks; valid and invalid promotion; scratch ignore; generated instructions; provenance; Go/Python/Node fixtures; and hot-path operation counts. At task completion readiness was planning-ready rather than integrated-release-ready because the diagnostic snapshot performed per-card `lstat`/`stat` metadata I/O over backlog cards. The subsequent direct corrective pass excludes the backlog subtree from that witness, restores zero backlog operations in the integration fixture, and updates the readiness record back to a minor-release candidate. Canonical verification `verify-1793890685257-cs6e9v` passed `release:check`, dist currency, readiness report, and diff check; independent review `evidence-1793891208783-s0ha8l` passed and the gate passed. No tag or publication was created.

Task 0250 is done at candidate `0e8adf5`: downstream upgrade guidance now separates pinned-tag upgrades, legacy config/task-contract migrations, and unpinned external installations; reuses doctor/adopt/compatibility/lint diagnostics; and records a bounded safe walkthrough with stop, rollback, evidence-revalidation, and private-repository limits. The new fixture test covers pinned, legacy, and unpinned shapes. Canonical verification `verify-1793889195481-6hdrab` passed quality, contract lint, diff check, committed-dist currency, and the acceptance-report artifact check; independent review `evidence-1793889841716-89rcnp` passed and the gate passed. Limitations: synthetic fixtures only, no live private downstream repositories, remote tag resolution, other-OS launchers, or end-to-end downstream upgrade.

Task 0249 is done at candidate `6eb2384`: planning skills now distinguish durable backlog ideas from executable tasks, require explicit permission before creating backlog cards, avoid duplicating existing contracts, keep promotion proposal-only, treat blocked tasks as tasks rather than backlog items, and avoid backlog scans or model memory during ordinary work. The generated agent policy, roadmap, task-system, and decision records are updated. Canonical verification `verify-1793888839233-32ppyo` passed quality, contract lint, diff check, and committed-dist currency; the medium-risk gate passed without independent review.

Task 0248 is done at candidate `4ace147`: `apk backlog promote --preview|--apply` reuses the canonical task creator under one serialized task lock, bounds and records operator-asserted confirmations, creates a normal `todo` task with bidirectional Backlog-Id traceability, recovers interrupted card writes, refuses malformed or ambiguous identities, and keeps archive-after-promotion safe. Canonical verification `verify-1793888230392-141awu` passed quality, contract lint, diff check, and committed-dist currency; independent review `evidence-1793888720985-gwgiqk` passed after a corrective round and the gate passed. Residual low-risk note: `Promoted-Task` currently accepts exactly four digits while `nextTaskId` could eventually emit five; this is latent beyond 9999 tasks and does not affect the current 4-digit range.

Task 0247 is done at candidate `6a20821`: a Git-tracked `.tasks/backlog/<slug>.md` layer now supports immutable opaque `Backlog-Id`, stable criterion IDs, `add/list/show/validate` CLI with JSON, bounded parsing, symlink and custom-task-directory escape refusal, and explicit exclusion from task inventories and hot paths. Canonical verification `verify-1793886878755-5cafxy` passed quality, contract lint, diff check, and committed-dist currency; independent review `evidence-1793887358140-94her6` passed after two corrective rounds and the gate passed. Reviewer limits: Linux-only, no TOCTOU symlink-swap or Windows junction matrix; inventory I/O is instrumented for readdir/open/readFile/opendir.

Task 0246 is done at candidate `0ea0c94`: planning skills, generated agent policy, mode/testing/task-system/maturity docs, and an accepted ADR now make CI stage-appropriate instead of automatic for discovery or MVP. `quality.required` and approved contracts remain authoritative, `quality.recommended` stays recommended, and Task 0223 remains a separate opt-in feature. Canonical verification `verify-1793885043781-2uw81b` passed quality, contract lint, diff check, and committed-dist currency; the gate passed without independent review under the medium-risk policy.

Task 0245 is done at candidate `21e51f6`: `apk init` and idempotent `apk adopt` prepare `<worktree>/tmp/apk/`, the root-anchored `/tmp/apk/` ignore entry is generated without ignoring the rest of `tmp/`, symlinked or non-directory paths are refused, and ignored scratch is excluded from task scope discovery. Canonical verification `verify-1793884169057-y3dwr0` passed quality, contract lint, diff check, and current committed-dist build; independent review `evidence-1793884877502-i9n3g7` passed and the gate passed. Coverage limits recorded by the reviewer: no TOCTOU symlink-race, Windows junction/case-insensitive, or permission-failure matrix.

Task 0244 is done at candidate `6a69b42`: `docs/getting-started.md` now pins the validated install tag, the documentation checker validates both README and getting-started install commands against the validated-release sentinel, and historical walkthrough versions remain exempt. Canonical verification `verify-1793883440656-0577z0` passed docs tests, docs consistency, contract lint, and diff check; the gate passed without independent review under the low-risk docs policy.

Task 0243 is done at documentation candidate `a676596`: canonical docs/diff checks, actual published-tag validation `evidence-1793139122623-8ntb30`, exact-SHA hosted [Quality 40592978175](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/40592978175), and gate passed. Independent review is not required by this low-risk docs policy; pre-tag release review remains recorded under 0242. The fresh-store tag install, all aliases/assets, actual-tag downstream smoke and disposable self-adoption passed without source/package/lock/dist drift. Immutable v0.5.2 object `e5b93b3e7e0c4991fb97d342b5eb31266c0c85a6` peels to reviewed `c4fa572`; v0.5.1 is unchanged. Stable guidance now names 0.5.2, with results in the separate [post-release report](delivery/workflow-v0.5.2-post-release.md).

Task 0242 is done at frozen `c4fa572`: all eight current checks, independent PASS `evidence-1793138784833-uaerur`, and gate passed before tagging. Canonical `verify-1793138239501-e3sgce` passed frozen install and full release checks (744 source tests, 25 docs tests; 92.37% lines, 98.42% functions, 82.88% branches), dist currency and diff check. Exact-SHA hosted [Quality 40591140148](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/40591140148), packed payload, fresh Git-SHA install and downstream audit passed with the documented pre-existing context-forge lint exception and unavailable llama-ops. The approved publication targets this exact candidate; actual-tag validation and stable-document promotion follow separately.

Task 0241 is done at amended candidate `bc4acc0` (source fix `f750377`): seven current canonical automated checks including 59 command tests, report `evidence-1793137959310-vxb31o`, independent PASS `evidence-1793138095302-miz2qr`, and gate passed. The operator approved only the exact clean-build command correction, applied via epoch `08a00dfa85e481a4acc185af4753933470635d690c68f2bb5dd5f32ffd733a02`; scope and acceptance were unchanged. The same valid 810-character source now issues a marked 320-character handoff without changing canonical bytes. Twenty-two producer fixtures and six fresh independent counterexamples cover Unicode, absent text, fallback and strict parser bounds.

The read-only corrective audit at `f750377` used disposable clones: resledger `616e92c`, translator-agent `7d6ff46`, and context-forge `68ece46`. All instrumented/plain outputs matched and clones stayed clean. Workers task reads versus v0.5.1 were 395→0, 4344→309 and 2379→0; all worker evidence/run-log/Git/status/gate/provenance operations were zero. Status detail task reads were 264→131, 4035→309 and 2142→237; evidence reads were 5→1, 54→1 and 30→1. Snapshot metadata overhead remains explicit, so these counts do not claim universal timing improvement. All requested commands passed except context-forge lint, which also fails on v0.5.1 with the existing Task 0232 contract conflict; v0.5.1 lacks --version. llama-ops was unavailable. Raw report: `/tmp/apk-v052-corrective-downstream-audit/report.json`. At that pre-tag audit, v0.5.1 identities were unchanged and v0.5.2 was unpublished; the current release validation is recorded above.


Task 0230 is done at candidate `5af3fef`: seven canonical automated checks and all 138 CLI tests passed (`verify-1793137005321-2mgasb`), including twenty operator-boundary scenarios. Gate passed; independent review is not required by this medium-risk policy. Missing/stale review and changes_requested stay agent actions; genuine exhausted budgets, overruns and policy approvals require the operator. Unknown evidence/session usage requests inspection. Current grants/acceptance and truncated blockers are covered. The disposable pre-fix sole-review-blocker fixture and actual post-fix JSON are retained in `/tmp/apk-0230-before.json` and `/tmp/apk-0230-canonical-command-output.log`.

Task 0229 is done at candidate `7764ac3`: seven current canonical automated checks (383 tests), operation report `evidence-1793082726477-8c0e81`, fresh independent PASS `evidence-1793103119816-0nrimv`, and gate passed. Exact-SHA hosted [Quality 40501231410](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/40501231410) passed. Earlier review findings and one unreproduced canonical test failure remain recorded; both the separate full-suite rerun and observed canonical rerun passed without changing the candidate. Six-task counts are task reads 63/69→6, evidence 21→1, baselines 10→1, registry 22→2, run logs 8→2, Git 53→39 and metadata 4→252. The current 240-contract repository also completed workers/status/attention: workers used no task/evidence/Git diagnostics; status and attention read each task once and each shared journal once. The separate overlong fix-handoff summary defect requires a bounded follow-up after 0230.

Task 0240 is done at candidate `570b8bd`: all seven canonical automated checks (311 task tests), observed attribution report `evidence-1792871369436-ijd42x`, fresh independent review `evidence-1792871403125-62ew6f`, and completion gate passed. External evidence now uses the existing current attribution validator and recaptures task identity, ownership and candidate. The first review caught a Goal-mutation race; the fix passes a 20-case mutation matrix plus 15 independent contract probes. Implementation commits are `0287654` and `570b8bd`; exact-SHA hosted [Quality 40127074620](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/40127074620) passed.

Task 0238 is done at candidate `12a712b`: the exact approved category-only amendment created epoch `f3150681ded30cc35adfbf07b1fa7dc0bd83311d916e656bf5caa9e2fa0eca85`, carrying all five predecessor paths. Seven canonical automated checks, observed failure-report `evidence-1792911586021-5ret2g`, fresh independent review `evidence-1792911669598-pvpk25`, and gate passed. Source candidate `8104578` propagates discovered session-directory failures; EACCES, ENOENT, ENOTDIR, actual removal, canonical binding, terminal and orphan counterexamples pass. No scope, acceptance or historical evidence was rewritten.

The operator approved both the exact 11-commit Task 0228 attribution request and the category-only Task 0238 amendment (digest `2d93b22da2b679ba4c1be5bac29900c917ecbc0cac8c60047d361e8306342f24`). Both decisions have been applied through their canonical mechanisms. Task 0228 subsequently completed on its approved candidate.

Task 0228 is done at the exact operator-approved candidate `6f153fc`: seven current automated checks, corrected operation report `evidence-1792911152396-t28it8`, fresh independent review `evidence-1792911332961-488yra`, and gate passed. The reviewer independently reproduced all four corrected operation reports and counterexamples. Closure used a separate branch at the approved candidate and the reviewed CLI from Task 0240 to record external evidence; the approval and Git history were not rewritten. Task 0238 subsequently completed its approved amendment and lifecycle closure.

The corrected downstream audit of `46be644` used disposable clones (ignored local evidence/session state excluded), and all instrumented command outputs were checked byte-for-byte against uninstrumented output. Resledger `e4fb298`, translator-agent `342a1be`, and context-forge `68ece46` remained clean. All requested commands succeeded except context-forge lint, whose same pre-existing contract contradictions fail on v0.5.1 too; llama-ops was unavailable. Workers task reads changed 527→0, 9976→292, and 2379→0 respectively, with zero evidence/run-log/Git/gate/provenance operations after the fix. This older audit preceded the completed 0229 snapshot fix; Task 0230 was still unfinished at that point and has since completed.

The initial temporary operation probe failed to preserve `execFile`'s custom promisified result and is superseded. Corrected 0228 fixture counts (100 contracts; 32 doing; unchanged instrumented/plain output) are task reads 9800→100 with registry or 9800→0 without; evidence 128→0; run log 33→0; Git 546→0; status/gate/provenance 1/32/32→0/0/0. The earlier 3464/321 table in task-system documentation is corrected under resumed Task 0228; its original report evidence was superseded by the corrected current report before closure. Corrected 0229 pre-fix fixture counts are status/attention task reads 63/69, baseline reads 10, registry file reads 22, evidence reads 21, run-log file reads 8 and Git calls 53. Raw corrected reports remain under `/tmp/apk-v052-downstream-audit/` and `/tmp/apk-*-corrected-*.json`; the later 0229 report above supersedes the pre-fix snapshot observation.

Task 0232 is done at candidate `46be644`: the operator approved exact attribution of commits `90a88d1`, `0f6a308`, `298f25c`, and `46be644` (decision `evidence-1792848119229-x6gctg`), after which all seven canonical checks and gate passed. All three aliases passed cold install from a disposable local Git tag; source, packaged, relocated and symlinked entrypoints report installed package metadata before diagnostic imports. Full local release checks passed 702 tests with 92.06% line, 98.36% function, and 82.05% branch coverage; exact-SHA hosted [Quality 40072828529](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/40072828529) passed. Policy requires no independent review for this low-risk task. At that closure the package was 0.5.1; later Tasks 0242/0243 record v0.5.2 validation. The approved 0238 amendment is now applied.

Task 0239 is done at candidate `0f6a308`: seven automated checks, the observed long-goal report, fresh independent review `evidence-1792824910132-r40epr`, and completion gate passed. The producer emits a marked bounded goal summary while retaining the full contract and prompt; 56 command tests and 14 reviewer counterexamples cover boundaries, Unicode and strict external parsing. Short multiline rejection is unchanged; grapheme clusters were not assessed. Task 0232 can now issue its worker package without amending its contract.

Agentic Project Kit remains the current product identity. The previous release was [v0.6.6](releases/v0.6.6.md). Its [post-release validation record](delivery/workflow-v0.6.6-post-release.md) covers the Git tag, hosted CI, pinned installation, CLI checks and upgrade from v0.6.5.

Task 0306 published v0.6.1 as an immutable annotated tag (object `afc6f0f82058af1235918a9a1f2926736655aa2b`, peeled candidate `2892d70c646a4cb2a5fc00967733b7f2993eab3a`) after clean-checkout `pnpm release:check`, exact-SHA hosted [Quality 44892547471](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/44892547471), independent review by `release-reviewer-0306`, and a passing APK gate. Post-tag validation installed the actual tag in a fresh store, exercised all three aliases and the CLI smoke matrix, confirmed fail-closed write containment, and installed into disposable clones of translator-agent (`3efa338`), media-core (`7682926`) and context-forge (`9ff7c12`) without modifying production downstream trees. The tagged note was not backfilled; this bookkeeping change promotes the validated sentinel and stable install guidance.

Task 0325 published v0.6.2 as an immutable annotated tag (object `bedff6e5b8b83794e8614b0dca1c0ca674adc2ed`, peeled candidate `b4df405205e6ea66ae88c1093ea9bd6ae28080a0`) after a clean-checkout `pnpm release:check` (1006 source tests, 31 docs tests), exact-SHA hosted [Quality 46094922012](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/46094922012), independent release review, package payload inspection, cold install of the exact pushed SHA, and a passing APK gate. Post-tag validation installed the actual tag with a fresh store, exercised all aliases and the CLI smoke matrix, completed a task lifecycle, created and inspected a managed worktree, applied and re-applied historical reconciliation, and inspected/released a stale claim. The tagged note was not backfilled; this bookkeeping change promotes the validated sentinel and stable install guidance.

Public readiness is the current milestone. Its workstreams and ordering are maintained in the [roadmap](roadmap.md#public-readiness-current-work), with task contracts as the source of lifecycle state.

The downstream backlog preflight added three contracts with no task dependencies: [0218](../.tasks/0218-design-safe-historical-task-provenance-recovery.md) researches safe recovery for mixed historical provenance; [0219](../.tasks/0219-preserve-verification-process-termination-reasons.md) preserves verification process termination diagnostics; [0220](../.tasks/0220-reject-misleading-noncanonical-task-scope-patterns.md) rejects noncanonical scope dot segments. Tasks 0219 and 0220 are done. Tasks 0219 and 0220 share task-path and verification source/build paths and are marked nonparallel. Task 0218 uses a separate recovery-artifact path outside Task 0216's `docs/research/**` scope. The validated v0.5.0 release is unchanged.

A bounded v0.5.1 corrective backlog now records the confirmed downstream defects: [0227](../.tasks/0227-prioritize-actionable-task-states-in-status-and-attention.md) prioritizes actionable tasks in status/attention; [0228](../.tasks/0228-use-a-lightweight-worker-projection-for-apk-workers.md) removes the full diagnostic pipeline from `workers`; [0229](../.tasks/0229-reuse-one-invocation-local-diagnostic-snapshot-for-task-evidence-and-scope-reads.md) reuses one invocation-local evidence snapshot; [0230](../.tasks/0230-classify-pending-independent-review-without-false-needshuman.md) separates pending review from operator-only `needsHuman`; [0231](../.tasks/0231-detect-python-application-stack-in-doctor-and-quality-build-capability.md) detects Python application/build-system evidence; and [0232](../.tasks/0232-add-package-metadata-cli-version-output-for-all-public-aliases.md) adds package-metadata `--version` output. Dependencies are 0227 -> 0228 -> 0229/0230, and 0232 -> 0227 so both tasks edit `src/cli/cli.test.ts` sequentially; 0231 is independent. Tasks 0228, 0229, 0230, and 0232 share CLI test or command-registry files with todo Task 0223 and require explicit sequencing. Task 0218 now includes a synthetic mode-only carried-path scenario for the translator-agent Task 0225 shape; it does not authorize recovery or weaken scope proof.

## Active work

Task 0237 is done: synthetic doing/review clone fixtures reproduce loss of ignored local records, missing verification evidence and unregistered-owner transitions. Read-only counterexamples distinguish freshness from authentication and preserve mode identity; the report explicitly records the clean legacy missing-baseline fallback. All five canonical checks, fresh-context independent review and gate passed at `bf86cca`. The [research and bounded follow-up contract](handoff/portable-task-context.md) recommend untrusted context export/inspection; trusted continuation remains a separate no-go pending proof. ADR-0089 is proposed and no runtime importer is implemented.

Task 0236 is done: doctor/init/adopt share bounded NUL-safe index discovery, category counts, indexed blob sizes, and explicit incomplete/unknown outcomes. Seven targeted fixtures covered unusual names, symlinks, staged deletion, worktree/index divergence, linked worktrees, missing objects, merge stages, Git failures and limits. All seven canonical checks and gate passed at `fad1f86`; existing files and index remain untouched by inspection.

Task 0235 is done: compatibility and lint share bounded canonical task parsing, explicit partial coverage, and a manual migration plan that preserves historical bytes and evidence trust. Mixed active/archive, unreadable, size/count bounds, supported legacy, idempotent preview, and byte/index preservation fixtures passed. All seven canonical checks and the completion gate passed at `3e436f7`; independent review was not required by its medium-risk policy.

Task 0227 is done as the prerequisite for 0235: status and attention prioritize doing/review/blocked before todo within the existing 32-task budget, expose exact omission counts, and preserve healthy parsed tasks with unavailable gates on incomplete inventories. Paired disposable fixtures reproduced and resolved the hidden-task defect; all seven automated checks, the observed report, independent fresh-context review (including FIFO, malformed archive, state-change and directory-limit counterexamples), and gate passed at `2d361d6`.

Task 0234 is done: doctor and adoption preview share bounded installation/launcher diagnostics with separate declared, locked, and present facts. Synthetic pinned/stale/missing/external/dynamic fixtures passed; canonical verification and gate passed at `c970fcd`. No dependency, launcher, or downstream repository was modified.

Task 0231 is done as the prerequisite for 0234: doctor reuses canonical application ownership, preserves nested Node checks, and quality detects declared Python build backends with bounded conservative TOML inventory. The disposable pre-fix fixture reproduced four false Node-script warnings and missing setuptools build capability. All seven canonical checks and the completion gate passed at `1cbfca5` (implementation `34dfa3f`); no independent review was required by its medium-risk policy.

Task 0233 is done: shared Git-native destination inspection now protects archive preview/apply and supplies advisory lint diagnostics. Before the fix, a disposable committed task archived successfully but ordinary staging contained only its source deletion; the prior commit retained all 7848 task bytes. Focused fixtures now prove repository/local/global/nested ignore refusal, valid and ineffective negations, mixed `--all` behavior, index preservation, custom Unicode paths and fresh-clone byte preservation, changed-rule rollback, linked worktrees, unavailable Git, unreadable excludes, damaged Git metadata, and filesystem-only behavior. All seven automated checks, the observed fixture report, fresh-context independent review, and the completion gate passed at candidate `136e0d2`. The subsequent follow-up chain and its declared prerequisites are now complete.

The operator-requested downstream follow-up backlog added five contracts after the 2026-10-20 read-only audit of APK commit `5891ca5`: [0233](../.tasks/0233-prevent-task-archives-from-disappearing-from-future-git-snapshots.md) is P1 protection against ignored archive destinations disappearing from future Git snapshots; [0234](../.tasks/0234-diagnose-unreproducible-apk-installations-and-launcher-mismatches.md) adds P2 read-only installation and launcher diagnostics; [0235](../.tasks/0235-report-legacy-task-incompatibilities-and-a-safe-manual-migration-plan.md) extends existing compatibility/lint reporting with P2 manual migration guidance; [0236](../.tasks/0236-expose-tracked-apk-operational-artifacts-in-doctor-with-migration-guidance.md) brings existing init/adopt tracking detection into doctor with P2 bounded counts and indexed sizes; and [0237](../.tasks/0237-design-an-opt-in-portable-handoff-for-unfinished-tasks.md) researches an opt-in portable handoff without automatically trusting imported evidence. All five follow-up tasks 0233–0237 are complete, along with prerequisite corrections 0227 and 0231. Task 0237 delivers research and a proposed follow-up contract; no handoff implementation is claimed.

The implementation order is 0233 and 0231 before 0234; 0234 and 0227 before 0235; then 0234/0235 before 0236. Task 0237 has no task dependency and uses `docs/handoff/` plus `experiments/task-handoff/` to avoid the broad research/recovery scopes of 0216/0218; shared progress/decision files still require sequential integration. All five tasks are nonparallel in one checkout. Existing 0227 remains responsible for malformed-task resilience in status/attention, while 0235 does not edit status or relax the parser. Tasks 0223/0224/0230 also share source or test files with this backlog and require sequencing or isolated worktrees. Downstream installation repairs remain separate repository work; unavailable ai-bench/InfoWarden/RigOps observations are not promoted to verified findings. No new APK production-readiness task is created: tele-agent Task 0119 owns its reconciliation, and APK already supports required live evidence for deployment/release contracts.

Task 0219 is done on candidate `637eb69` after canonical verification run `verify-1792337095415-1szrpm` passed all five required checks and the completion gate passed. Its pre-fix injected observations showed that numeric exit `7` remained visible, but timeout-like, signal, spawn `ENOENT`, and unknown runner errors all projected to exit `1` with generic execution-failed reasons. On pinned Node 22.22.1, an actual `exec` timeout exposed `code: null`, `signal: SIGTERM`, and `killed: true`, without authoritative timeout metadata; the fix reports the observed signal and leaves its cause unconfirmed. The task preserves numeric `runCommand` compatibility and the existing ten-minute timeout.

Task 0220 is done from main baseline `1398266`. The operator-approved build-current amendment and append-only epoch passed all five canonical checks and the APK completion gate at candidate `a60b856`; independent review is not required by its low-risk policy. Before source changes, the active/archive preflight parsed 224 contracts and found no malformed dot-segment scope patterns; the task-template source had no scope pattern examples. Temporary Node 22.22.1 fixtures showed `task create` accepted interior and repeated leading dot segments, wrote the task files, and lint reported no `path-pattern-invalid` findings. Scope evaluation then treated the apparent target file as out of scope. The documented compatibility decision preserves exactly one leading `./` as an alias for its canonical path.

Task 0221 is blocked. Its immutable claim baseline is `cc58a39`; current main includes Task 0222 and Task 0223 contract changes from `e012972` and `126dea1` outside its scope. The gate rejects those two paths, while its verification and review evidence are stale. Do not grant attribution or replace the baseline. Task 0224 is the bounded successor for the remaining epoch-identity compatibility work, with a fresh baseline; Task 0223 now depends on 0224 instead of the blocked 0221.

Task 0222 is complete. Candidate `990b7c3` fixes the regression fixture only: the pre-fix reproduction showed the same `candidateId` (`candidate:5658b3f...`) for two different candidate revisions (`2d29edc...` and `9895429...`) because the test changed `README.md` while declaring no candidate files. The correction declares that file as candidate input and adds the revision-only case. Canonical release checks, the completion gate, hosted PR Quality run `39133487042` on `b431647`, and hosted main Quality run `39138072696` on merge SHA `181decc` passed; policy did not require an independent review for this low-risk task.

Task 0206 is complete: the opt-in local profiler has bounded session/report
primitives, central CLI/subprocess instrumentation, safe local JSONL storage,
privacy-preserving records, concurrency-aware attribution, and deterministic
tests. Task 0207 is complete: its LLM-free disposable-fixture benchmark harness
and AgenticProjectKit self-dogfood baseline separate child sum from wall-clock
union. Task 0208 has passed release validation and published v0.4.9 with the profiler
available from the installed package. Task 0209's v0.4.9 report is retained as
preliminary historical evidence, not a final Go decision. Task 0210 corrected
legacy profiler storage/session-reporting gaps. The operator-directed v0.5.0
corrective milestone is now tracked by Tasks 0211–0215: v2 full-process
attribution, stronger OFF/ON and verification-heavy benchmarking, release, then
final downstream evidence from the released v0.5.0 profiler.
Task 0214 has now published v0.5.0 with exact-SHA Quality and separate actual-tag
v2/v1 smoke; Task 0215 is now complete and records the released-v0.5.0
downstream evidence used for the Node-versus-Go decision.
Task 0213's v2 self baseline now measures identical profiling OFF/ON groups,
parent spawn-to-exit versus Node-observed lifetime, short-command startup, real
AgenticProjectKit test/lint/typecheck/build commands, and a disposable claimed
task-verification fixture. Its self numbers are not a downstream Go verdict.
Task 0215 has now collected released-v0.5.0 evidence from AgenticProjectKit,
resledger, and translator-agent in disposable clones. The downstream report
shows repository verification dominates the representative workflows; no full
Go rewrite was started. Fast startup-heavy paths crossed the bounded prototype
guidance, so Task 0216 was created to compare one measured hotspot without
starting migration work. `llama-ops` was unavailable and is reported as such.

Task 0199 is complete: direct and chain foreign proofs share a fail-closed ownership predicate. Candidate `27d4c1a` passed canonical release checks, fresh independent review, and gate; lifecycle closeout is `2eef5d8`. Task 0198 is complete at `b44f904` (closeout `fa611ca`): neutral generated policy now requires release-before-claim in one checkout and separate Git worktrees for true parallel mutable work. Renderer equivalence and canonical static/build checks passed. Task 0170 is complete: the operator verified GitHub Private Vulnerability Reporting as an external non-maintainer, and the truthful `SECURITY.md` policy plus minimal README/docs navigation passed all four declared checks and the completion gate.

Task 0201 is complete: bounded proof now survives a canonical byte-identical task archive move, while changed/restored contracts, duplicate copies, and ambiguous moves fail closed. Candidate `040440f` passed canonical release checks, fresh independent review, and gate; lifecycle closeout is `3951560`.

Task 0202 records fresh validation of already-implemented lifecycle reasons, skill materialization, and explicit interrupted-task attribution. Its contract and candidate-bound APK evidence supply the completion state. After current canonical rechecks still failed historical scope, the operator explicitly selected option 2: cancel Tasks 0120, 0133, 0191, and 0197 and validate their existing behavior without retroactive completion or renewed attribution approvals. Their contracts and evidence remain intact. The [bounded reassessment record](delivery/backlog-reassessment-2026-10-07.md) contains exact baselines, obstructing commits, current behavior checks, and independent development-candidate packaging/adoption smoke. Eligible terminal contracts are archived through APK; literal-reference-protected history remains in place.

Task 0196 is complete: completed-task chain attribution now ignores narrative completion Notes when comparing the material contract, while retaining fail-closed scope and contract checks. Its candidate passed all five canonical checks, independent review, and the completion gate.

Task 0195 completed the bounded single-parent chain attribution change, but its first-commit proof did not account for completion notes appended after the candidate. Task 0191's subsequent current recheck still rejected the historical Task 0193 contract changes; its original contract is now operator-canceled, with existing feature validation continued by Task 0202.

Task 0194 is complete: 44 existing CLI behavior scenarios now run in an isolated command layer; all 148 original test bodies and real-process boundary, concurrency, source/dist parity, and environment coverage are preserved. The selected 30-test group took 23.63 seconds before and 7.71 seconds after; observed fresh CLI processes in coverage fell from 382 to 287. Candidate `3215f99` passed all four canonical checks in 123.77 seconds, independent fresh-context review, and the completion gate ([research](research/cli-test-layering.md)). These are local observations, not controlled hosted-CI benchmarks; Task 0193 also required a separate build-current check.

Task 0193 is complete: overlapping full quality runs are removed, fresh-source CLI tests share one compilation, and proportional verification/review guidance is exported. Candidate `dbe5173` passed all five canonical checks in 148.5 seconds, independent fresh-context review, and the completion gate; observed prior canonical runs took 471-502 seconds ([research](research/fast-proportional-verification.md)). This is local evidence, not a hosted-CI timing claim. Task 0191's implementation is complete (commits `0415c97`..`02373d6`, fully in-scope) and passed all five canonical checks plus a review round at candidate `02373d6`, but historical scope attribution prevented completion. Its original contract is now operator-canceled; no feature implementation was discarded.

Task 0192 is complete: local pre-push feedback now runs fast deterministic checks while full CI and release validation remain authoritative.

Task 0183 is complete: append-only verification epochs now let a long-lived task recover a stale baseline without laundering prior paths or invalidating historical evidence. Task 0184 is complete: bounded two-parent Git DAG traversal now attributes clean merges from proven task branches and fails closed on ambiguous or conflict-resolved paths. Task 0185 is complete: scanner, audit, and adoption semantics now distinguish application runtimes from APK/repository tooling while preserving mixed Node components. Task 0186 is complete: task-contract authoring now uses bounded evidence references, narrative summaries, prompt-visible structured evidence, and actionable path preflight. Task 0187 is complete: research recommends keeping tracked Markdown lifecycle state because alternative stores move rather than remove the shared publication boundary or weaken fresh-clone truth. Task 0188 is complete: structured read-only APK verification operations now run in-process with deterministic identity evidence, bounded operation validation, shell-command compatibility, and launcher-path-independent portability coverage. Task 0189 is complete: terminal task archiving now supports canceled tasks, previews exact moves and dependents, scans bounded tracked/untracked references fail-closed, preserves bytes and ID dependencies, and safely handles deterministic `--all` moves. Task 0190 is complete: the optional portable `apk-task-author` skill now turns bounded repository truth into one approved canonical task contract, detects overlap, hands multi-slice work to `apk-task-split`, validates lint/dependencies, and stops before implementation. Task 0203 is complete: adoption allocation now separates active adoption-task lookup from the all-used active/archive ID set, with regression coverage for archived Task 0196 and archived adoption-task slugs. Task 0173 is complete: exact PRE-TAG checks, hosted Quality run 37637281949 on c0d1e27, independent review, immutable v0.4.8 tag peel, and POST-TAG cold-install/self-adoption all passed. Task 0204 separately promoted the validated-release sentinel on main. The next milestone is the bounded performance observability chain: Task 0205 defines measurement semantics, Task 0206 implements the opt-in profiler, Task 0207 builds deterministic attribution benchmarks, Task 0208 releases the profiler, and Task 0209 measures real downstream workflows before any Go decision.

Tasks 0178, 0179, and [0181](../.tasks/0181-prefer-current-operator-decisions-over-stale-candidate-history.md) are complete after exact-candidate verification, successful hosted CI, and independent review. Task 0181 now selects the latest current operator decision before stale history; stale decisions cannot change grants or blockers. Tasks 0170, 0173, and 0204 are complete; v0.4.8 post-release evidence and stable-documentation promotion are recorded separately from the immutable tag.

Repository maintenance is tracked by [Task 0180](../.tasks/0180-archive-completed-task-history-and-clarify-apk-self-update-validation.md), whose contract supplies its lifecycle state. Its archive pass moved 149 byte-identical done contracts and retained 21 completed contracts required by unfinished task context or source fixtures. The later Task 0202 archive pass retains reference-protected terminal contracts and moves only currently eligible contracts. The [APK upgrade guide](engineering/apk-upgrade-workflow.md#updating-apk-in-its-own-repository) distinguishes development builds, candidate self-adoption, and actual-tag post-release checks.

## Known blockers

- Tasks 0149 and 0150 remain deferred pending a new explicit human decision about reconsidering the product identity; they are not prerequisites for public readiness ([roadmap](roadmap.md#deep-backlog--deferred-product-identity)).

## Next milestone

The operator's required order is: define and implement opt-in local performance observability, benchmark APK overhead, release it in the next free SemVer tag, then collect downstream evidence before deciding whether a bounded Go prototype is justified. Task 0170's truthful `SECURITY.md` and minimal navigation are complete; no security email, SLA, bounty, deadlines, or alternative external contact is being invented. Product identity work remains separate, and blocked Tasks 0149/0150 must not be reopened.

Task 0178 was created after preflight confirmed HEAD `8b21762a1feccec11db1225fd7c723889a3f4a1b` and successful exact-HEAD hosted Quality run [36339811645](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/36339811645). Local quality, coverage, and build passed at that baseline. Its failing candidate-state fixture showed the checker requiring current release claims, the release-index tag row, and the README install pin to advance with `package.json.version` from `0.4.7` to `0.5.0`, even while the validated release remained `0.4.7`.

## Recently completed

- Task 0324 preserves the v0.6.2 performance and downstream evidence: a reproducible cross-worktree benchmark script under `scripts/benchmarks/`, a compact report with the measured `be15a0a` → `618d5d4` scaling/pathological results and limitations ([report](benchmarks/2026-11-28-lifecycle-performance.md)), and a read-only Nuts Garden / Translator Agent / Media Core validation report ([report](audits/2026-11-28-downstream-validation.md)).

- Task 0323 closes the independent v0.6.2 release-audit findings: claim failure keeps a consistent reservation; adoption restores the prior reservation on publication failure and agrees between preview/apply for same-checkout and legacy identities; current-checkout lifecycle/baseline journals refuse symlinks and non-regular files; aborted workspace preparation releases its branch reservation; and Windows admin path comparisons normalize separators. ADR-0113 records the invariants.

- Task 0322 fixes the final review regressions: a failed duplicate claim no longer releases an active idempotent reservation; merged cross-worktree baseline chains validate per source and only same-id conflicts fail closed; and reconciliation/recovery journals are excluded from task context as operational state. ADR-0112 records the decisions.

- Task 0321 closes the final integration-review regressions: reconciliation and recovery journals are canonical ignored bookkeeping, shared reservation fencing binds the invoking checkout (not just the owner), an orphan reservation on a todo task can be cleared by audited recovery without inventing a claim, reconciliation honors custom task directories and multi-digit ids, and non-Git fallback locks honor `.agentic` containment. ADR-0111 records the invariants.

- The 2026-11-26 corrective cycle now closes workspace safety 0307-0313, cross-worktree visibility 0314, historical reconciliation 0315, stale-claim recovery 0316, bounded lifecycle projections 0319, and crash-consistent recovery 0320. 0315/0316 were completed without a bootstrap bypass by claiming an explicit historical baseline and recording the supported operator `accept-attribution` decision for the named linear commits, then running fresh verification, independent review, gate, and done. 0317 remains an architectural follow-up for repository-scoped storage; 0318 is not required because the supported attribution path sufficed. Downstream read-only audits covered Nuts Garden, Translator Agent, and Media Core; performance measurement identified and 0319 fixed quadratic provenance and silent bound omissions; the clean-checkout release root cause is a symlinked `node_modules` and the 0.6.x coverage run requires a 4 GB Node heap.

- Task 0320 makes stale-claim recovery crash-consistent: a deterministic two-record transaction appends a durable intent before mutation and a committed completion after the state, reservation, and baselines settle; inspection reports pending intents, and re-applying the same recovery completes an interrupted intent only when the intended state matches. Divergent state or a different pending intent fails closed. ADR-0108 records the transaction identity and recovery semantics.

- Task 0319 bounds lifecycle projections: provenance keeps the most recent 512 evidence records and computes supersession with a bounded per-key window, compact status promotes lifecycle bound/truncation/conflict diagnostics into warnings, and stale-claim inspection fails closed on unreadable evidence or run/agent/session metadata. This addresses the measured quadratic provenance blowup and silent bound omissions. ADR-0110 records the decision.

- The workspace-governance batch now integrates tasks 0307–0313 (safe creation/retrieval, read-only common-Git inventory, shared-scope reservations, explicit adoption, CLI alignment, and parent-scan exclusion) with task 0314 read-only cross-worktree lifecycle visibility. Tasks 0315 and 0316 add an explicit historical-reconciliation workflow and an explicit stale-claim inspection/recovery workflow. Reconciliation records a linear, ancestry- and scope-checked historical range without fabricating lifecycle state; the gate still requires fresh verification and independent review, and a zero-diff candidate without a baseline or reconciliation is blocked. Recovery is read-only by default, serializes through a shared recovery lock, records an operator audit entry, and either releases or transfers the claim while preserving release/claim lineage. ADR-0105 through ADR-0109 record the decisions; ADR-0109 keeps journals checkout-local and requires cleanup to refuse deletion of unretained metadata, with repository-scoped storage tracked as task 0317. Implementation candidate `d69ceec` passes the integrated source tests. Formal per-task lifecycle completion for 0315 and 0316 is still open: a self-hosting bootstrap condition (implementation written before the first claim) records the work as pre-existing, and reconciliation correctly refuses the combined multi-task commit. Task 0318 tracks a safe pre-claim attribution workflow. The candidate is not yet merged to `main`.

- Task 0314 made linked-worktree lifecycle metadata visible without copying or relocating journals. APK now discovers registered worktrees through native Git inventory and merges identical baseline, evidence, agent, run, and worker-session records while retaining checkout-local claim authority. Baseline or evidence identity conflicts fail closed; unavailable registrations become bounded diagnostics; a missing local baseline explicitly names a linked claim. Linked worktree regressions cover evidence visibility, newest applicable selection, identity conflict, agent/run visibility, and unavailable or symlinked journals. Candidate commits `4706089`, `71f2f09`, `b775970`, `5498fc3`; canonical verification, independent review, and gate passed at `5498fc3`. Tasks 0315 (historical reconciliation) and 0316 (stale-claim recovery) remain todo.
- Task 0217 fixed candidate freshness so lifecycle-only task/progress commits preserve evidence while exact HEAD remains provenance. Material task/source/plan content, symlink targets, executable modes, staged-only index paths, and submodule revisions remain identity-bearing or fail closed on index/worktree divergence. Canonical verification, independent review, and the completion gate passed at candidate `a4c1606`; candidate commits: `3079a6f`, `2264000`, `389f38e`, `60aca1c`, `1962e1e`, `eb26ff6`, `821e282`, `db1b43d`, `a4c1606` ([task](../.tasks/0217-preserve-candidate-freshness-across-lifecycle-only-commits.md)).

- Task 0170 published the GitHub Private Vulnerability Reporting route, discouraged public disclosure of exploit details, aligned supported-version wording with the maturity policy, and made no unapproved contact, SLA, bounty, or deadline claim ([security policy](../SECURITY.md), [task](../.tasks/0170-publish-a-truthful-security-reporting-policy.md)).

- Task 0190 added the portable planning-only `apk-task-author` asset with source/dist parity, bounded repository inspection, duplicate/overlap checks, explicit approval before canonical creation, stop-on-blocker validation, and a task-split handoff for multi-slice work. Candidate commits: `d1d93e8`, `c6b21c8`, `9791b09`; lifecycle closeout is committed separately ([contract](../.tasks/0190-add-portable-apk-task-author-skill-for-non-coding-planning-agents.md)).
- Task 0189 finished terminal task archiving and reference safety: canceled tasks are supported, preview/apply protects live and immutable literal references, ID-only dependencies remain resolvable, archive bytes stay identical, and `--all` skips unsafe plans with actionable reasons across Git and no-Git repositories. Candidate commits: `42790e3`, `b614972`, `57c9a5b`, `fdec13a`; final lifecycle closeout is committed separately ([contract](../.tasks/0189-finish-terminal-task-archiving-and-reference-safety.md)).
- Task 0188 added bounded in-process APK verification operations for lint, doctor, sync-check, and status; builtin checks record the current APK identity, fail closed on unsupported operations, preserve legacy shell commands, and exclude mutating audit. Candidate commits: `8dc5af4`, `d301eed`, `353835e`, `a7d6c1f`, `959ab0a`; lifecycle closeout is committed separately ([task](../.tasks/0188-add-stable-self-apk-verification-checks-without-shell-path-coupling.md)).
- Task 0187 researched lower-noise lifecycle designs against APK, translator-agent, and ResLedger history. It compared tracked Markdown, journals, notes/refs, derived state, local runtime snapshots, and combined candidate/completion commits; the recommendation is to keep tracked lifecycle state and report the bounded bookkeeping commit separately. Candidate commits: `5ab5774`, `b233060`, `4951e2a`, `1f801fa`, `8d19b3b`, `c2c1aef`; final lifecycle closeout is committed separately ([research](research/task-lifecycle-state-and-git-noise.md), [contract](../.tasks/0187-design-a-lower-noise-task-lifecycle-without-losing-distributed-state.md)).
- Task 0183 added append-only verification epochs with historical path carry-forward, linear-ancestry eligibility, forbidden/out-of-scope anti-laundering, epoch-bound evidence freshness, epoch-parent completion attribution, CLI recovery, legacy compatibility, and committed dist. Full quality, coverage, lint, build, diff verification, independent review, and completion gate passed at candidate `5f4b6e1` after fixes in `86c8f27` ([contract](../.tasks/0183-add-append-only-verification-epochs-for-stale-task-baselines.md)).
- Task 0182 raised ordinary/critical total review headroom to 8/10 with a hard effective cap of 10, while task-bound frontier review/run accounting remains independently capped and fails closed on malformed activated sessions. All 523 source tests and 21 documentation tests, quality, coverage, lint, build, and diff checks passed; fresh independent review and completion gate passed at candidate `cdb4c0b` ([contract](../.tasks/0182-raise-bounded-review-loop-headroom-without-increasing-frontier-spend.md)).
- Task 0181 selects current operator decisions before stale history, preserves timestamp/ID ordering and bounded grants, and makes stale-only decisions non-resolving. Before the fix, four of seven valid reproducer fixtures failed; all 13 decision regressions now pass. Canonical quality (515 source tests and 21 docs tests), coverage, lint, diff, and committed-dist checks passed; exact-SHA hosted Quality [37138038931](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/37138038931), independent review, and completion gate passed at candidate `a67640b` ([contract](../.tasks/0181-prefer-current-operator-decisions-over-stale-candidate-history.md)).
- Task 0179 makes every required CI declaration need a current externally recorded `ci` result for its exact check ID. Local CI diagnostics, historical report/manual records, and unrelated hosted passes cannot substitute; hosted report/profile and artifact semantics stay coherent. All 507 source tests and 21 docs tests, coverage, contract lint, and committed-dist checks passed; exact-SHA hosted Quality [37136149345](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/37136149345) and independent review passed at `b35e713`. Candidate commits: `5798fe7`, `9d8d8e3`, `b35e713` ([contract](../.tasks/0179-require-externally-observed-ci-for-every-declared-ci-verification-check.md)).
- Task 0178 separated package candidates from the validated-release sentinel and bounded publication-claim checks for conditional prose, Markdown wrappers, and numeric version subjects. All 497 source tests and 21 documentation tests passed, with quality, coverage, build, and diagnostics; exact-candidate hosted Quality [37111306632](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/37111306632) and fresh independent review passed at `f9a567c`. Four of the five additional operator-authorized reviews were used. Candidate fix commits: `395de69`, `5c40477`, `f9a567c`; lifecycle closeout: `23c2db6`. The published v0.4.7 tag remained unchanged ([contract](../.tasks/0178-separate-release-candidate-version-from-latest-validated-release.md)).
- Task 0177 corrected hosted Quality run [36316706652](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/36316706652): source coverage now runs the 497 TypeScript tests separately from the nine documentation tests, which remain in fast quality; Node 22.22.1 coverage is 92.44% lines/statements, 98.33% functions, and 82.19% branches. Pre-push now runs release checks, built CLI lint, committed-dist currency, and clean-checkout drift checks. `pnpm setup:dev` repairs generated Husky hook permissions; the checkout had non-executable `0644` stubs. Candidate commits: `db00102`, `7fabe09`.
- Task 0158 added the canonical documentation home; all 20 destinations and the README install anchor passed the recorded per-link check ([index](index.md), [task](../.tasks/archive/0158-add-a-documentation-home.md)). Candidate commit: `1903e8e`.
- Task 0163 replaced the oversized README with a concise public entrypoint, preserved the install anchor, and checked all 15 local Markdown links. Candidate commit: `de37d4d`. Its public-claim audit maps product identity and boundaries to `docs/product/requirements.md` and `docs/architecture.md`; init/adopt and task/context/evidence capabilities to their CLI and core implementations plus `docs/task-system.md`; instruction generation, lint, reports, and quality inventory to exporter/audit/quality sources; installation and CLI use to `docs/getting-started.md`, `docs/cli-commands.md`, and distribution research; release limits to the maturity policy, v0.4.7 notes, package metadata, and CI; and navigation/open-source links to the documentation index, roadmap, contributor guide, and license.
- Task 0168 added a deterministic docs checker, nine drift/link/task-state fixtures, local quality and hosted CI integration, and maintainer guidance; it also corrected two broken README-related anchors and synchronized roadmap task states. The four declared checks and gate passed on candidate `a51ccd8`; Task 0170 already requires the exact checker command. See [maintenance rules](engineering/documentation-maintenance.md) and [task](../.tasks/archive/0168-add-deterministic-documentation-consistency-checks.md).
- Task 0176 bounded the remaining public-readiness task scopes, aligned Task 0173 with Task 0175, and made the documentation evidence and Task 0170 handoff explicit ([task](../.tasks/archive/0176-make-remaining-public-readiness-task-contracts-internally-satisfiable.md)). Candidate commit: `fc4873e`.
- Task 0175 restored committed package parity and added a clean-build guard for packaged source and copied templates; its exact-SHA Quality run and fresh independent review passed ([task](../.tasks/archive/0175-restore-committed-dist-currency-and-prevent-source-task-dist-divergence.md)). Candidate commit: `f95570f`.
- Task 0172 added isolated, repeatable greenfield, brownfield, and local-first showcase workflows; all three smoke outputs passed on Node `22.22.1` and pnpm `10.28.1`, including brownfield preservation and offline-capable reruns ([examples](examples.md), [task](../.tasks/archive/0172-add-runnable-greenfield-brownfield-and-local-first-showcases.md)). Candidate commit: `4ef89da`.
- Task 0171 added a concise changelog entrypoint and a release index that links all 12 local/remote tags observed at the time, seven retained versioned notes, four post-tag workflow records, and the gated-workflow evidence. At that snapshot, package version and the `v0.4.7` tag agreed ([changelog](../CHANGELOG.md), [index](releases/index.md), [task](../.tasks/archive/0171-establish-a-release-changelog-and-index-strategy.md)). Candidate commit: `f96b377`.
- Task 0169 added a contributor quickstart, three GitHub issue forms, a concise pull-request template, and a bounded `good first issue` label convention ([guide](../CONTRIBUTING.md), [task](../.tasks/archive/0169-add-contributor-docs-and-lightweight-github-contribution-ux.md)). A fresh clone at candidate `abef1a8` passed frozen install, source CLI help/lint, form parsing, and local-link checks. Candidate commits: `4673665`, `abef1a8`.
- Task 0167 made one command registry drive CLI dispatch and help, generated the public command synopsis, and added tests for stale references and handler-help options ([CLI reference](cli-commands.md), [task](../.tasks/archive/0167-keep-cli-reference-aligned-with-the-command-registry.md)). Candidate commits: `18f1002`, `05d4fec`.
- Task 0159 documented the exact-pin install and one complete package-local task workflow, including generated-instruction inspection and the conditional review path ([guide](getting-started.md), [task](../.tasks/archive/0159-write-a-canonical-getting-started-guide.md)). Candidate commit: `7bf395f`.
- Task 0166 simplified first-run acquisition around an exact repository-local Git tag and lockfile, with tested local command resolution and recovery guidance ([install guide](../README.md#install-apk-in-another-repository), [task](../.tasks/archive/0166-simplify-first-run-acquisition-while-keeping-exact-pins.md)). Candidate commit: `9c6b077`.
- Task 0161 documented a safe brownfield adoption sequence with preview, file review, migration, sync, validation, and recovery boundaries ([guide](guides/brownfield-adoption.md), [task](../.tasks/archive/0161-document-safe-brownfield-adoption.md)). Candidate commit: `e307bc7`; lifecycle closeout is committed separately.
- Task 0165 established `apkit` as the canonical public CLI invocation while preserving aliases ([CLI reference](cli-commands.md), [task](../.tasks/archive/0165-establish-one-canonical-public-cli-name.md)). Candidate commit: `c868703`; lifecycle closeout is committed separately.
- Task 0164 explained when APK fits and compared adjacent tools from dated public sources ([guide](why-apk.md), [task](../.tasks/archive/0164-explain-when-to-use-apk-and-compare-alternatives.md)). Candidate commit: `f353b6e`; lifecycle closeout is committed separately.
- Task 0162 documented constrained and local-first execution, including network and platform limits ([guide](guides/constrained-local-execution.md), [task](../.tasks/archive/0162-document-constrained-and-local-first-execution.md)). Candidate commit: `1b3749a`; lifecycle closeout is committed separately.
- Task 0160 documented APK workflow concepts and actor trust boundaries ([concepts](concepts.md), [task](../.tasks/archive/0160-explain-apk-core-concepts-and-trust-boundaries.md)). Candidate commit: `ccdb161`; lifecycle closeout is committed separately.
- Task 0155 reframed the roadmap around released capabilities, current readiness work, deferred items, and exclusions ([roadmap](roadmap.md), [task](../.tasks/archive/0155-reframe-roadmapmd-as-shipped-current-planned-and-deferred.md)). Candidate commit: `cdd3cab`; lifecycle closeout is committed separately.
- Task 0157 clarified current architecture boundaries and indexed ADR lifecycle status ([architecture](architecture.md), [decisions](decisions.md)). Candidate commit: `eeba8b7`; lifecycle closeout is committed separately.
- Task 0156 marked completed delivery plans as historical and linked their release evidence ([milestones](delivery/milestones.md), [task](../.tasks/archive/0156-mark-old-delivery-milestones-as-historical.md)). Candidate commit: `7ba7cd3`; lifecycle closeout is committed separately.
- Task 0154 clarified current capabilities, exclusions, and historical scope in [scope](scope.md). Candidate commit: `7607aac`; lifecycle closeout is committed separately.
- Task 0153 reduced this page to current context and mapped historical entries to canonical records ([history map](history/progress-history.md), [task](../.tasks/archive/0153-make-progressmd-a-concise-current-state-document.md)). Candidate commit: `236b438`; lifecycle closeout is committed separately.
- Task 0152 published the evidence-based public maturity and compatibility policy ([document](product/maturity-and-compatibility.md), [task](../.tasks/archive/0152-define-public-maturity-and-compatibility-policy.md)).
- Task 0151 separated APK-owned requirements from the generic `apk init` starter ([requirements](product/requirements.md), [task](../.tasks/archive/0151-separate-apk-requirements-from-downstream-project-templates.md)).
- Tasks 0145-0148 completed the v0.4.7 correctness foundation, published by Task 0174 ([release](releases/v0.4.7.md), [task](../.tasks/archive/0174-release-v047-correctness-foundation.md)).

The [progress-history map](history/progress-history.md) identifies the release, task, and planning records that now hold details removed from this page.

Task 0224 is done on fresh main baseline `8f7f1fd`. Candidate `2253cbf` passed canonical verification, hosted Quality run 39143874835, fresh independent review, and the APK completion gate. Before implementation, disposable copies of the preserved 273-record journal reproduced both boundaries: main accepted a changed carried hash; the strict pre-hotfix reader rejected historical Task 0170. All six historical epochs remain unchanged (journal SHA-256 `427519f0d8209a02222fa19f36485abaa8982c83b8a29470631534abae743ceb`). The demonstrated cause is two writer clock readings separated by Git I/O (11–13 ms) plus reader locale sorting instead of writer default string ordering. The bounded successor imports only epoch identity/predecessor validation and the reader repair, preserving all existing task attribution checks. Its unclaimed verification contract was corrected to explicitly clean dist before build; no scope or acceptance changed.

Task 0225 is done: immutable v0.5.1 tags candidate `e45760b` after full pinned local checks and exact-SHA hosted Quality run 39162049879 success. Actual-tag cold install exposes APK 0.5.1, all aliases and CLI smoke passed, and independent release review plus APK gate passed. Stable documentation promotion follows separately. The integrated main baseline was `6910e5b`, whose hosted Quality run 39161457906 passed. Required correction Tasks 0217, 0219, 0220, 0222, and 0224 are done. Task 0223 remains todo after this patch: its new config, CLI, isolated multi-ref worktrees, process/environment controls, failure matrix, and timing evidence require a separate substantial feature candidate. Release policy does not require it. Tasks 0216 and 0218 remain todo research; Task 0221 remains blocked historical attribution. Release packaging excludes old unfinished branches.

Task 0226 is done: the separate v0.5.1 post-tag report and validated-release installation guidance passed canonical documentation checks, observed release proof, fresh independent review, and APK gate. Review caught and the successor candidate `cc8c3ea` corrected an omitted ignored self-adoption output. Tagged notes, package metadata, lockfile, source, dist, and existing tags remain unchanged.

Task 0229 candidate `5295af4` passed six canonical automated checks but its combined task/command suite found a filesystem-only status regression when Git is absent from PATH. The follow-up preserves that supported case while refusing existing or concurrently created Git metadata; eight targeted groups pass. This historical pre-fix result was superseded by the current verification and independent review recorded above.

Task 0265 is done: configured task and docs mutations now fail closed on symlinked directories, ancestors, archive destinations, task Markdown, adoption destinations, analytics output, and CLI lock recovery. A shared `lstat` containment walk preserves missing-directory creation, normal nested/linked-worktree behavior, and documented TOCTOU limits. Candidate `77b27ea` passed canonical verification, independent re-review, and the APK gate; operator-approved scope expansion covered CLI lock recovery.

Task 0266 is done: new task files are written to a same-directory exclusive temporary file, file-synced where supported, closed, and published by hard link so an existing target is never replaced and no partial final Markdown remains after a failed write or publication. Unsupported hard-link publication fails closed, collisions preserve target bytes with `TaskCreateError`, and temp cleanup covers write, publication, and collision failures. Candidate `0bbe41a` passed canonical verification, independent review, and the APK gate.

Task 0267 is done: `docs/delivery/corrective-provenance-audit.md` records the claim, contract, candidate, completion, evidence, and epoch facts for tasks 0252, 0256, 0260, and 0261. It classifies 0252/0261 as correct history with cross-task provenance-exclusion limitations, and 0256/0260 as requiring explicit operator acceptance for post-claim material contract edits. Candidate `b66760d` passed documentation verification, independent re-review, and the APK gate.

Tasks 0290–0301 are done: the independent audit's three release blockers were corrected (contained legacy cleanup deletions, contained audit report writes, and per-entry doctor ignore probing with an independent Git oracle), together with state-aware attention actions, general safety-verdict assurance, an exhaustive filesystem mutation-boundary inventory, an independent security-verdict regression suite, and the downstream/performance/DX follow-ups. The doctor false pass recorded in the corrective dogfood report was corrected against real downstream data. Each task passed its candidate-bound verification and APK gate; security-relevant tasks passed fresh independent review. Final candidate `1407a79` passed `pnpm release:check` (924 source tests, 30 documentation tests, coverage thresholds, build, built-CLI lint, read-only sync, audit). Findings and the corrective backlog are in [the 2026-11-19 audit](audits/2026-11-19-e1e1c44-independent-audit.md) and [planning record](audits/2026-11-19-e1e1c44-corrective-planning.md). One residual flake was observed once under c8 instrumentation in `diagnostic snapshots guard configuration before its first content read`; repeated runs and the final canonical check passed. Release readiness is proven only by a clean-checkout `pnpm release:check` at the exact candidate SHA; success in a dirty checkout is not authoritative because untracked files can satisfy documentation links.

Task 0340 published v0.6.3 as an immutable annotated tag (object `7a10aa937c8419a1a1ea8bf1bbe74b057533fcc2`, peeled candidate `aee63e91a1decd57598e376bfd94ba4fb7f21b55`) after main-tree and clean-clone `pnpm release:check` (1086 source tests, 36 docs tests), exact-SHA hosted [Quality 46290144420](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/46290144420), independent release review, actual-tag cold install with all aliases, packaged-payload consumer smoke, workspace prepare and cleanup refusal, terminal recovery tests, and a v0.6.2-to-v0.6.3 upgrade smoke. The GitHub release object remains an operator step because this environment has no `gh`/API token; the tag is published and validated. The tagged note was not backfilled; this bookkeeping change promotes the validated sentinel and stable install guidance.

Task 0341 is done: task verification now runs each command through a bounded spawn-based runner that distinguishes timeout, output overflow/truncation, external signal, cancellation, spawn failure, and observed exit; drains stdout/stderr; terminates the child process group with SIGKILL escalation; exposes validated `--command-timeout-ms`, `--max-output-bytes`, and `.agentic/verify/` output logs; and keeps a successful verbose command passing. Candidate commits `626266c`, `2ce1f89`, `bafcf4f`, and `fe155f3` passed canonical verification, two rounds of focused independent re-review, and the APK gate.

Task 0342 is done: verification and the completion gate now pin the current material task contract to the authoritative claim or latest epoch, automated evidence is gate-eligible only for the registered task owner, `apk task verify --resume` safely reuses only the latest matching current owner PASS (never a newer failure or another agent's evidence), partial profile/file-only runs no longer shadow current passes, and absolute or traversal task directories fail with actionable validation. Candidate commits `aa935d9`, `eccb775`, and `acc742c` passed canonical verification, two focused independent re-review rounds, and the APK gate.

Task 0343 is done: the canonical [verification timeout and interrupted-run recovery guide](guides/verification-timeout-recovery.md) documents process outcomes, bounded timeout/output controls, safe owner-scoped resume, blocked/stale claim recovery, operator-approved amendment epochs, and fresh successor fallback, including an executable Nuts Garden task 0195 sequence. Candidate commits `b423011`, `0186383`, `022df24`, and `4f97a16` passed documentation verification, fresh independent review, and the APK gate.

Task 0345 is done: high-risk and evidence-requiring-tag task contracts are now rejected at creation when the policy has no declared evidence category, lint reports the deficiency as a read-only warning, and legacy claim prints and records a visible `Claim preflight:` warning while still allowing the owner to apply an operator-approved amendment epoch. Candidate commits `6792443` and `cea5338` passed canonical verification, fresh independent review, and the APK gate.

Task 0344 is done: v0.6.4 is prepared as a validated pre-tag release candidate at `3da5a17` with package version 0.6.4, a pre-publication note, the validated release sentinel retained on v0.6.3, a full `pnpm release:check` pass, dist parity, an exact-candidate cold install (fresh pack, fresh cache, all aliases, init/sync/lint), and fresh independent release review. Publication, tagging, hosted CI, actual-tag install, and post-tag validation remain separate operator steps.
- Task 0346 is done: the bounded v0.6.4 regression review reproduced and corrected three verification boundary defects. Ownerless and previous-owner automated evidence is now diagnostic-only for the completion gate, `apk task verify` forwards `SIGINT`/`SIGTERM` to abort the active process group, and the output-log target is revalidated before each check so a prior command cannot truncate a lifecycle journal through a symlink or hardlink. Candidate `78014ae` passed the full source-test command set, typecheck, lint, dist parity, and fresh independent review; ADR-0127 records the invariants.
- Task 0347 is done: v0.6.4 was published as an immutable annotated tag (object `2e8785fb2961b6c9565c80f1b038cada6337cc5f`, peeled candidate `f52d3d63afef8f54eaafe8b488e6ad298a30861a`) after exact-SHA hosted Quality 46925985684, independent release review, and a passing pre-tag `pnpm release:check`. Actual-tag validation installed from the published tag with a fresh store/cache, confirmed all three CLI aliases and `dist` parity, ran init/sync/lint/doctor, upgraded v0.6.3 to v0.6.4, and passed a ten-scenario verification boundary matrix plus SIGINT process-group cancellation and Nuts Garden 0195 recovery syntax on disposable fixtures. The tagged note was not backfilled; the GitHub Release object remains an operator step because no `gh`/API token is available. Corrective task 0346 closed the reproduced owner-binding, CLI cancellation, and output-log revalidation defects before tagging.
- Task 0349 was canceled in favor of [0350](../.tasks/0350-recover-merged-task-lineage-for-nuts-garden-integration.md) with operator authorization. Its verification epoch carried five out-of-scope paths already present at the first claim. Its task file, journals, and integrated source checkpoint remain available. The read-only gate for Nuts Garden `0210` reported contract and dependency scope blockers. See [the investigation](guides/dag-integration-recovery.md).
- Task 0350 is done: merged verification epochs bind and replay a bounded predecessor DAG, and blocked integrations can recover through release, reclaim and an operator-approved amendment epoch. The final review made the epoch-anchor bookkeeping guard fail closed for a predecessor without a Git HEAD and corrected a test that corrupted merged coverage maps. That defect had caused the apparent coverage deficit and the hosted Quality failures on `main` since `9b3508f`. A disposable replica of the real Nuts Garden topology proved the `0210` recovery path from its block anchor. The real task and journals remain unchanged; see the [recovery procedure](guides/dag-integration-recovery.md#recovering-the-real-nuts-garden-0210).
- Task 0351 is done: behavioral tests for merged lineage, DAG bounds, release handoffs, journal validation, lifecycle source discovery, claim recovery, reconciliation and accept-attribution. Final coverage on candidate `851550a` is 91.83% lines/statements, 98.42% functions and 82.73% branches, with thresholds unchanged. Its commits are attributed to 0351 when 0350 is evaluated.
- Task 0352 is done: release candidate `6b38ac3` bumps the package to 0.6.5 and adds the pre-tag [v0.6.5 note](releases/v0.6.5.md) with exact mixed-version and downgrade limits. A first independent release review requested a narrower-scope correction to the downgrade section; the corrected candidate passed `pnpm release:check`, dist parity, a fresh-store cold install with a merged-lineage recovery smoke, exact-SHA hosted Quality 47558827674 and a fresh independent review. The validated-release sentinel remains v0.6.4 until post-tag validation.
- Task 0353 is done: v0.6.5 was published as an immutable annotated tag (object `69cdbdfd4478181b6ac0210954e5b15cbc9c4166`, peeled `6b38ac307ddd8f067558b1d0700720c4be3c5604`) and promoted after actual-tag validation: a fresh-store GitHub tag install, byte-identical `dist/`, init/sync/lint/doctor, a v0.6.4 upgrade, and a merged-lineage recovery smoke that v0.6.4 refuses. A read-only v0.6.5 gate on the real Nuts Garden 0210 left all lifecycle files unchanged. See the [post-tag validation record](delivery/workflow-v0.6.5-post-release.md).
