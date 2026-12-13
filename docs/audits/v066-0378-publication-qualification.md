# 0378 publication checkpoint

0378 is in progress. This report records focused Linux checks and the corrective evidence after the independent audit of `ada152b`. Formal qualification and the independent completion review are pending.

## Disposable fixture results

The pre-change F02 and F03 signals and fixture commands are recorded in the [0376 regression foundation](v066-0376-regression-foundation.md).
Both `publication-qualification.py` checks used built CLI digest `b2f6142f2f1066f53bb57a1298e5ed859bd4f51b4a3ad1803c256d82ef3bc8d0`.

- F02 `writer --expect protected`. Supported registration entered while cleanup was paused after receipt publication. Cleanup succeeded, and the competing writer exited 1 without acknowledgment. This covers the registration writer family on the Linux fixture.
- F03 `conflict --expect protected`. An existing third-source conflict blocked Gate and cleanup. Cleanup exited 1 and left the worktree available.
- The 27 lifecycle-worktree tests and 18 focused workspace/F08 task tests passed during the checkpoint. Both exact-artifact scripts passed again after establishing the workspace → common task → publication lock order.

## Independent checkpoint observations

The existing CLI test `workspace cleanup does not prune unrelated Git registrations` expects cleanup to succeed with an unavailable third-source worktree. The complete-source precondition now refuses removal. The fixture should demonstrate that both registrations remain when the global evidence cannot be checked. The CLI test file is outside the current contract allowlist. The source safety behavior and test scope need resolution before qualification.

Remaining coverage includes the other supported writer families, stable admission across same-path recreation, cross-source run conflicts, durable intent and settlement after interruption, Linux/Windows generation identity, exact old-artifact compatibility and version preflight, and guard-wait and recovery measurements. The existing runtime cleanup can precede the native effect. Resolve that ordering with the durable protocol before recording PASS.

## Writer-journal follow-up

Run-log append and migration, task evidence append, and verification-run publication now share the same short publication guard while retaining their existing local append checks. Registration reuses its admission for its nested log append. A test holds a guard open while a separate disposable Git repository successfully registers an agent. Typecheck and all 28 lifecycle-worktree tests passed. Both original process-barrier oracles passed on built CLI digest `a7316c4de564193ad8ac40a401ba6da3791f355fe184510101e68749b67712e6`. The process-barrier writer oracle still exercises registration specifically. The other writer families and durable settlement remain open.

## Approved CLI fixture and native proof checkpoint

APK reproduced the exact operator-approved preview and applied epoch `71805f8dc1725515b2eb3e9075727c586d0e58cd898e8c95924266893b7f8268`. Only the CLI test file entered the allowlist. The updated fixture asserts refusal, unchanged native inventory, unchanged stale admin pointer, and survival of the requested worktree. Ten focused CLI tests passed, including the existing positive preview scenarios.

The publication guard also covers task mutations, recovery journal appends, prepared-review creation, and issued worker session and activation writes. Preservation checks verification-run identity across registered and retained sources, permitting identical copies and refusing divergent identities. Successful Git exit now requires absence of both the checkout path and the native registration before retirement. On Node 22.22.1 and pnpm 10.28.1, build and all 29 lifecycle-worktree tests passed. The earlier source-bound checkpoint also passed 18 focused preservation and F08 tests.

This checkpoint still requires a durable removal intent with safe resume and rollback, generation admission at deferred command boundaries, a complete writer-family process matrix, and exact released-artifact F06 qualification before formal review.

## Deferred admission and legacy-history smoke

Verification and worker issuance pin their original checkout through deferred work. Publication rechecks the original filesystem identity and Git common directory under the short writer guard. The guard is released before checks or other deferred work. A disposable comparison moved the original directory aside, initialized a new Git checkout at the same path, and verified that the old admission could not publish. Build, typecheck, and all 30 lifecycle-worktree tests passed using Node 22.22.1 and pnpm 10.28.1.

Exact tagged CLI artifacts `aee63e91a1decd57598e376bfd94ba4fb7f21b55` (v0.6.3), `f52d3d63afef8f54eaafe8b488e6ad298a30861a` (v0.6.4), and `6b38ac307ddd8f067558b1d0700720c4be3c5604` (v0.6.5) each claimed, verified, and completed the ordinary disposable task. Their own Gate passed. Current Gate explicitly refused each old completion because its completion-time policy snapshot is absent. Research D checkpoint `467ad44` gave the same refusal on the v0.6.5 fixture. This is a pre-existing proof-format boundary. The run did not test mixed concurrent writers or the new-version preflight, which remain open for F06.

## Interruption and mixed-version checkpoint

The cleanup intent binds the canonical record, native generation, registered
HEAD, and original receipt. It is published durably before destructive work.
A marker-aware writer refuses while the common intent is pending. Once Git
has removed both native witnesses, fresh complete-source validation precedes
reservation and metadata retirement on both the ordinary and resumed paths.

A disposable process-barrier fixture killed APK immediately after intent
publication, after recording that native removal was about to start, or after
the native effect and before settlement. The first and last cases resumed and
re-proved the original completion. A second cleanup did no work and reported
the missing record. The middle case preserved the checkout and refused
another native call because the former Git child might outlive its parent.
This is a release-blocking recovery gap. A native execution witness must
resolve the live/dead child and original effect before an automatic retry or
rollback can be safe. The fixture is in
`tmp/apk/0378-intent-crash.py` with its adjacent preload hook in the working
checkout. It uses only disposable repositories.

On an unknown writer marker, the current CLI refused registration before
publishing a shard. Exact v0.6.3, v0.6.4, and v0.6.5 artifacts each admitted
registration through that same marker in the disposable test. This verifies
the operational single-writer-version boundary and the need to retire
marker-blind writers before upgrade. It does not establish exhaustive
publication coverage for current writer families.

## Legacy history and upgrade impact

For each exact v0.6.3–v0.6.5 artifact, the disposable history contained a
completed task lacking the policy snapshot and a separately claimed active
task. The upgraded CLI reported status and attention, verified and completed
the active task, claimed and completed a fresh task, and passed Gate on a new
task declaring the legacy completion as a dependency. The old completion
itself continued to fail direct Historical Gate and preview recovery did not
recover it. In separate disposable managed checkouts, old binaries verified
and completed work, and the upgraded CLI preserved and cleaned up the
integrated worktree. The old completion still refused Historical Gate after
preservation. These exact tested workflows support classifying the missing
snapshot as a direct proof limitation, with no change required to original
evidence. Real downstream histories and more complex recovery layouts still
require integrated read-only qualification.

## Guarded native Git recovery

The Linux cleanup path now reuses the 0357 guardian and captures its native
identity in the durable intent before sending GO. Recovery checks the same
boot/PID namespace, start ticks, session, and attempt token. Once the
supervised operation is quiescent, exact live identity or proven absence
selects retry or settlement respectively. Partial effects and unknown
inspection contexts remain fenced.

The disposable process barriers passed for death before the native attempt,
after identity publication but before GO, during an actual spawned native
command held by a fixture Git launcher, and after witnessed removal before
settlement. Recovery retained the original historical proof in all four
cases, then allowed normal registration. A second cleanup made no change.
The earlier unresolved pre-GO gap is covered on the Linux guardian path.

The guarded build also passed the explicit rollback fixture before native
effect. Rollback required the unchanged original generation, registration,
and live lifecycle bytes, retained the original proof, and reopened
publication. A direct TS invocation of the older guardian subprocess test
could not resolve its compiled import. The test passed when rerun against
compiled sources under the pinned toolchain.

This checkpoint is **NOT_RELEASE_READY**. Exhaustive current writer-family
process qualification, partial-effect operator settlement, guard-wait
measurements, and final APK qualification remain open.

## Corrective checkpoint after the independent audit

The operator approved the 0378 amendment (digest `d934841589194465ecf156c9c4666230f2cbeaf262b0e81204315d1859c81460`, recomputed in this checkout) for audit findings A01–A05, A07–A10, A12 and A13.
All runs below used disposable repositories and a frozen copy of the CLI built from `5031e16` (built CLI digest `f7c0a07335ca9ff19edba48cb6c6f7e98c2da6e8b5bd53aa6bbd1496060e950e`). The fixture logs print the same digest. Raw logs live in the corrective handoff package outside the repository.
`5031e16` includes the changes requested by the first independent review (review run `review-1797128203792-j7ifq5`) and the two corrections noted by the second (`review-1797132902192-jary0w`).

| Scenario | `ada152b` | Corrective candidate |
| --- | --- | --- |
| Partial native removal (chmod 555 tracked directory) | Repository-wide seal; registration and claim in unrelated checkouts refused; rollback refused; no supported exit | Only the target checkout is fenced; unrelated register and claim succeed; attention shows P1 `native-interrupted`; retry while the cause persists gives an actionable refusal and leaves the residue at the checkout path; after the cause is removed, cleanup resumes from proof, keeps the original historical proof and clears the intent |
| Removal whose native process cannot be proven stopped (lost boot ID, or no Linux guardian) | Not applicable | Stays fenced, and other cleanups wait, until an operator passes `--attest-native-stopped`; resume then still requires the receipt, generation and residue proof, the blocked cleanup completes afterwards, and the historical Gate passes |
| `--rollback` after native removal started (directory and registration may survive while tracked files are gone) | Not measured | Refused; resume is the supported exit |
| Resume against a different directory at the sealed path | Not applicable | Refused (generation mismatch) |
| Residue that is not tracked content or receipt bytes | Not applicable | Listed and refused; residue is verified and deleted inside a contained `.removing-<id>` directory and moved back when refused |
| Archived-task writer holding its lock when the seal is attempted | Not applicable | The seal waits for that lock and times out without publishing (test "C1 the removal seal waits for an archived-task writer") |
| Slow native removal (41 s) | Killed at the 30 s guardian deadline | Completes; the guardian lifetime is bound to the APK process |
| Register or claim during a 12 s removal | Failed after about 5.2 s | 0.2–0.3 s |
| Register during a slow `done` | Failed after about 5.9 s | 0.2 s |
| Writer races during cleanup (R7b five seeds, R7c three seeds) | Not measured | 0 acknowledged writes lost; 96 of 96 cleanups completed; writers in the target checkout were refused while it was sealed; 0 seals left behind |
| F02 `writer --expect protected` | Protected | Protected: the writer was refused and cleanup succeeded |
| F03 `conflict --expect protected` | Protected | Protected: cleanup refused and the worktree stayed |
| 31, 32, 33, 62 and 127 worktrees | Cleanup refused above 32; no exit | Cleanup preview and apply work up to the 128-source recovery bound; `prepare` refuses past 32; status warns from 28; `verify` and `done` still fail closed above 32 |
| Relocated repository or unknown writer marker | Generic refusal | Status and refusals name the original path or the marker and the supported action |

### Comparison with v0.6.5, `467ad44` and `ada152b`

Each build ran the same harness on its own fixture: 8 live worktrees plus the primary checkout, registration every second across the live checkouts, `status` every 2 s and four claim/verify/done cycles in the primary checkout, 30 s per phase.
A refused `done` releases its task, so each cycle is measured independently. The p50 covers all runs, refused ones included.
v0.6.5 cannot build an archive (it refuses to remove a workspace that holds lifecycle files), so it appears only at 0 receipts.

No cleanup running:

| Build | Archived receipts | `register` | `claim` | `verify` | `done` | `status` refused | Guard wait; hold (p50 / p95 / max) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| v0.6.5 | 0 | 0/26 refused, p50 174 ms | 0/4 refused, p50 275 ms | 0/4 refused, p50 424 ms | 1/4 refused, p50 641 ms | 2/11 | not instrumented |
| `467ad44` | 0 | 0/26 refused, p50 177 ms | 0/4 refused, p50 240 ms | 0/4 refused, p50 478 ms | 0/4 refused, p50 634 ms | 2/11 | not instrumented |
| `ada152b` | 0 | 0/25 refused, p50 203 ms | 0/4 refused, p50 257 ms | 0/4 refused, p50 512 ms | 2/4 refused, p50 665 ms | 7/12 | not instrumented |
| candidate | 0 | 0/25 refused, p50 205 ms | 0/4 refused, p50 271 ms | 0/4 refused, p50 515 ms | 0/4 refused, p50 737 ms | 6/12 | 7.1 / 11.4 / 18.3 ms; 4.7 / 17.8 / 21.6 ms |
| `467ad44` | 24 | 0/26 refused, p50 177 ms | 0/4 refused, p50 263 ms | 4/4 refused, p50 391 ms | 4/4 refused, p50 444 ms | 2/11 | not instrumented |
| `ada152b` | 24 | 0/25 refused, p50 202 ms | 0/4 refused, p50 282 ms | 0/4 refused, p50 572 ms | 2/4 refused, p50 885 ms | 6/12 | not instrumented |
| candidate | 24 | 0/25 refused, p50 204 ms | 0/4 refused, p50 307 ms | 0/4 refused, p50 616 ms | 0/4 refused, p50 958 ms | 6/12 | 7.8 / 11.4 / 46.0 ms; 4.5 / 26.8 / 84.9 ms |
| `ada152b` | 100 | 0/23 refused, p50 214 ms | 0/4 refused, p50 316 ms | 0/4 refused, p50 871 ms | 4/4 refused, p50 1,442 ms | 8/11 | not instrumented |
| candidate | 100 | 0/25 refused, p50 206 ms | 0/4 refused, p50 398 ms | 1/4 refused, p50 829 ms | 1/4 refused, p50 1,859 ms | 7/11 | 9.2 / 14.0 / 27.5 ms; 4.8 / 56.8 / 108.9 ms |

Pending 60 s removal:

| Build | Archived receipts | `register` | `claim` | `verify` | `done` | `status` refused | Guard wait; hold (p50 / p95 / max) | Pending cleanup |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| v0.6.5 | 0 | 0/26 refused, p50 172 ms | 0/4 refused, p50 258 ms | 0/4 refused, p50 436 ms | 0/4 refused, p50 658 ms | 2/11 | not instrumented | exit 1 |
| `467ad44` | 0 | 0/26 refused, p50 179 ms | 0/4 refused, p50 260 ms | 1/4 refused, p50 520 ms | 1/4 refused, p50 750 ms | 3/11 | not instrumented | completed |
| `ada152b` | 0 | 5/6 refused, p50 5,186 ms | 4/4 refused, p50 5,215 ms | 4/4 refused, p50 2,811 ms | 4/4 refused, p50 183 ms | 12/12 | not instrumented | exit 1 |
| candidate | 0 | 0/25 refused, p50 205 ms | 0/4 refused, p50 284 ms | 0/4 refused, p50 808 ms | 0/4 refused, p50 844 ms | 7/12 | 8.1 / 11.9 / 13.2 ms; 5.3 / 21.4 / 26.1 ms | completed |
| `467ad44` | 24 | 0/26 refused, p50 180 ms | 0/4 refused, p50 278 ms | 4/4 refused, p50 434 ms | 4/4 refused, p50 532 ms | 2/10 | not instrumented | completed |
| `ada152b` | 24 | 5/6 refused, p50 5,187 ms | 4/4 refused, p50 5,212 ms | 4/4 refused, p50 2,912 ms | 4/4 refused, p50 183 ms | 12/12 | not instrumented | exit 1 |
| candidate | 24 | 0/25 refused, p50 205 ms | 0/4 refused, p50 307 ms | 0/4 refused, p50 663 ms | 3/4 refused, p50 933 ms | 6/12 | 8.5 / 16.6 / 31.4 ms; 5.1 / 31.1 / 37.3 ms | completed |
| `ada152b` | 100 | 5/6 refused, p50 5,183 ms | 4/4 refused, p50 5,224 ms | 4/4 refused, p50 3,180 ms | 4/4 refused, p50 185 ms | 11/11 | not instrumented | exit 1 |
| candidate | 100 | 0/25 refused, p50 210 ms | 0/4 refused, p50 413 ms | 0/4 refused, p50 1,161 ms | 0/4 refused, p50 1,987 ms | 8/11 | 9.8 / 16.7 / 46.5 ms; 5.2 / 64.4 / 79.0 ms | completed |

Refusal reasons recorded by the harness:

- Every `done` refusal on the candidate, and the attributed ones on v0.6.5 and `ada152b`, is the A18 class: "Lifecycle journal inputs changed during the ownership read", including from historical reconciliation, while other checkouts register every second. The bounded re-read of 0378 covers only direct ownership reads, not command snapshots. The operator deferred A18 to v0.6.7.
- `467ad44` refuses `verify` and `done` at 24 receipts: "Baseline-aware Git comparison could not be established".
- With a pending removal, `ada152b` refuses every writer after about 5.2 s (seal and guard wait), and its removal exits 1. In the separate slow-removal fixture, `ada152b`'s guardian killed a 41 s removal at its 30 s deadline.
- v0.6.5 refuses the pending removal itself, because it cannot remove a workspace that holds lifecycle files.

With a pending removal, the candidate is the only build whose removal completed and whose writers kept working at every archive size.
Its successful mutating commands are slower: at 0 receipts and no cleanup, `verify` p50 515 ms against 424 ms on v0.6.5 and 478 ms on `467ad44`, and `done` 737 ms against 641 ms and 634 ms; at 100 receipts, `done` is 1,859 ms against 1,442 ms on `ada152b`.
With no cleanup running, `status` refuses more often under this churn on `ada152b` and the candidate (6–8 of 11–12) than on v0.6.5 and `467ad44` (2 of 11).
These are the A10 and A18 classes, for which the operator approved diagnostics only or deferral.

A first run of the same harness on `efe03a2` did not release a task after a refused `done`, so one A18 refusal turned every later claim in that checkout into a refusal; those files are kept under `efe03a2/` in the handoff package and are not used here.

Small-repository medians (seven runs, no concurrency) for v0.6.5, `467ad44`, `ada152b` and the 0378 candidate at `3ee93b8`: `claim` 195, 205, 237 and 244 ms; `verify` 331, 436, 507 and 504 ms; `done` 484, 551, 609 and 623 ms; `status` 495, 539, 432 and 459 ms.

Publication guard on the small contention fixture (three concurrent writers every 2 s, 40 s, build `5b0cc7b`): wait p50 10.2 ms, p95 36.3 ms, max 144.6 ms; hold p50 4.4 ms, p95 106.6 ms, max 147.7 ms.
`ada152b` held the guard for whole task mutations, so it had no comparable span.

Under sustained churn some snapshot-owned reads still refuse with "inputs changed during capture" or "changed during the ownership read": with three writers every 2 s, about half of `status` runs and occasionally historical `done` and cleanup; with registration every second, see the comparison tables.
This is the pre-existing A18 class, which the operator deferred to v0.6.7. Each refusal fails closed and names the retry.
One `register` exited non-zero once in about 150 paced invocations with no diagnostic line, and did not reproduce in about 84 more.

Canonical verification notes. With the default Node heap on a 7 GB Linux host, `pnpm test:coverage` passes all 1,300 tests and then aborts with exit 134 while c8 merges about 3.5 GB of V8 coverage data (peak resident size about 5 GB).
The canonical run therefore used `NODE_OPTIONS=--max-old-space-size=6144`. Tests, thresholds and coverage inputs are unchanged, and the thresholds pass with margin (statements 91.43%, branches 82.75%, functions 98.19%, lines 91.43%).
The heap setting belongs in repository tooling outside this task's allowlist and is recorded as a follow-up.
Inside `apk task verify`, the pre-existing test "CLI SIGINT aborts the active verification process group" twice missed its 10 s window for the nested command to start under full coverage load. `task verify` start-up itself is unchanged from `ada152b` (0.44 s in a fresh fixture on both builds). The start window is now 30 s; the signal and process-group assertions are unchanged.

