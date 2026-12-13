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
All runs below used disposable repositories and a frozen copy of the CLI built from `5b0cc7b` (built CLI digest `27826d5b7b855a6a0ff6f1f3102a70e1d1edbde4b825c3cd53a73ab833d288f3`). The fixture logs print the same digest. Raw logs live in the corrective handoff package outside the repository.

| Scenario | `ada152b` | Corrective candidate |
| --- | --- | --- |
| Partial native removal (chmod 555 tracked directory) | Repository-wide seal; registration and claim in unrelated checkouts refused; rollback refused; no supported exit | Only the target checkout is fenced; unrelated register and claim succeed; attention shows P1 `native-interrupted`; retry while the cause persists gives an actionable refusal; after the cause is removed, cleanup resumes from proof, keeps the original historical proof and clears the intent |
| Resume against a different directory at the sealed path | Not applicable | Refused (generation mismatch) |
| Slow native removal (41 s) | Killed at the 30 s guardian deadline | Completes; the guardian lifetime is bound to the APK process |
| Register or claim during a 12 s removal | Failed after about 5.2 s | 0.2–0.3 s |
| Register during a slow `done` | Failed after about 5.9 s | 0.2 s |
| Writer races during cleanup (R7b five seeds, R7c three seeds) | Not measured | 0 acknowledged writes lost; 96 of 96 cleanups completed; writers in the target checkout were refused while it was sealed; 0 seals left behind |
| F02 `writer --expect protected` | Protected | Protected: the writer was refused and cleanup succeeded |
| F03 `conflict --expect protected` | Protected | Protected: cleanup refused and the worktree stayed |
| 31, 32, 33, 62 and 127 worktrees | Cleanup refused above 32; no exit | Cleanup preview and apply work up to the 128-source recovery bound; `prepare` refuses past 32; status warns from 28; `verify` and `done` still fail closed above 32 |
| Relocated repository or unknown writer marker | Generic refusal | Status and refusals name the original path or the marker and the supported action |

8 live worktrees plus the primary checkout, 100 archived receipts, registration every second across the live checkouts, `status` every 2 s and four claim/verify/done cycles in the primary checkout, measured for 30 s each:

| Measurement | `ada152b`, no cleanup | `ada152b`, pending 60 s removal | Candidate, no cleanup | Candidate, pending 60 s removal |
| --- | --- | --- | --- | --- |
| Guard wait p50 / p95 / max | not instrumented | not instrumented | 10.7 / 14.1 / 16.3 ms | 10.2 / 15.1 / 16.4 ms |
| Guard hold p50 / p95 / max | not instrumented | not instrumented | 5.7 / 62.8 / 69.9 ms | 6.8 / 66.4 / 86.6 ms |
| `register` in live checkouts | 25 runs, 0 failed, p50 195 ms | 6 runs, 5 failed after about 5.2 s | 26 runs, 0 failed, p50 197 ms | 25 runs, 0 failed, p50 202 ms |
| `claim` | 3 of 4 failed | 4 of 4 failed after about 5.2 s | 0 of 4 failed, p50 384 ms | 0 of 4 failed, p50 376 ms |
| `verify` | 0 of 4 failed, p50 574 ms | 4 of 4 failed after about 5.3 s | 0 of 4 failed, p50 1,260 ms | 0 of 4 failed, p50 1,233 ms |
| `done` | 4 of 4 failed | 4 of 4 failed | 0 of 4 failed, p50 2,133 ms | 0 of 4 failed, p50 2,220 ms |
| Pending cleanup | n/a | Failed (30 s deadline) | n/a | Completed |

On `ada152b`, the failed `claim` and `done` runs mean their successful latencies are not comparable; the candidate's `verify` and `done` now complete the full ownership and Gate work they previously abandoned.

Publication guard on the small contention fixture (three concurrent writers every 2 s, 40 s): wait p50 10.2 ms, p95 36.3 ms, max 144.6 ms; hold p50 4.4 ms, p95 106.6 ms, max 147.7 ms.
`ada152b` held the guard for whole task mutations, so it had no comparable span.
Small-repository medians (seven runs) changed from 237 to 244 ms for `claim`, 507 to 504 ms for `verify` and 609 to 623 ms for `done`; `status` and `attention` stayed between 429 and 461 ms.

Under sustained churn some snapshot-owned reads still refuse with "inputs changed during capture": with three writers every 2 s, about half of `status` runs and occasionally historical `done` and cleanup; with registration every second on the 100-receipt workload, 8 of 11 `status` runs on the candidate and 6 of 10 on `ada152b`.
This is the pre-existing A18 class, which the operator deferred to v0.6.7. Each refusal fails closed and names the retry.
One `register` exited non-zero once in about 150 paced invocations with no diagnostic line, and did not reproduce in about 84 more.

Canonical verification notes. With the default Node heap on a 7 GB Linux host, `pnpm test:coverage` passes all 1,300 tests and then aborts with exit 134 while c8 merges about 3.5 GB of V8 coverage data (peak resident size about 5 GB).
The canonical run therefore used `NODE_OPTIONS=--max-old-space-size=6144`. Tests, thresholds and coverage inputs are unchanged, and the thresholds pass with margin (statements 91.43%, branches 82.75%, functions 98.19%, lines 91.43%).
The heap setting belongs in repository tooling outside this task's allowlist and is recorded as a follow-up.
Inside `apk task verify`, the pre-existing test "CLI SIGINT aborts the active verification process group" twice missed its 10 s window for the nested command to start under full coverage load. `task verify` start-up itself is unchanged from `ada152b` (0.44 s in a fresh fixture on both builds). The start window is now 30 s; the signal and process-group assertions are unchanged.

