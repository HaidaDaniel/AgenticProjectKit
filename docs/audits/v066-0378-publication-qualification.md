# 0378 publication checkpoint

0378 is in progress. This report records focused Linux checks. Formal qualification and the independent completion review are pending.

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
