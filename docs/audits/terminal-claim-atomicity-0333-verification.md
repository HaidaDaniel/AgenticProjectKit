# Task 0333 — Claim Baseline and Terminal Reservation Atomicity Verification

Status: verified at the Task 0333 candidate.

## Scope

- WS-6: a failed claim could append an authoritative baseline before the task state published, so a later owner could inherit the failed claim's baseline.
- WS-7: a failed run-log append during done/cancel/release could leave a terminal task with an unrecoverable shared reservation.

## Pre-fix failure modes

- Claim published the baseline before the task file. A baseline append followed by a task publish failure left `todo/none` with a `claim` baseline; the next owner's `readTaskBaseline` selected the earliest (failed) claim.
- Done/cancel/release wrote the terminal/todo state, then appended the run log, then released the reservation. A run-log failure (for example a non-directory `.agentic/runs`) threw before the release and left the task terminal with the shared reservation still present.

## Correction

- Claim now writes the task state first, appends the baseline from the original contract snapshot, and on baseline failure restores the original todo task. The claim failure path then releases the self-created reservation; no baseline outlives a claim that did not publish.
- Release/block/cancel and done capture a run-log failure, still release the shared reservation (falling back to a force release only when the reservation is still bound to the invoking checkout), and then surface the combined run-log and/or reservation-release error. Owner and checkout fencing are unchanged: a sibling checkout cannot force-release a reservation through cancel, block or release, and an OS-level unlink failure is reported with the exact reservation to inspect.

## Regression evidence

```text
$ node --import tsx --test --test-name-pattern 'baseline|run-log|terminal|claim failure' src/core/tasks/task.test.ts
# includes:
#   a failed claim baseline leaves no reservation or authoritative baseline
#   terminal transitions clear the reservation even when the run log fails
```

Both tests pass. The failed-claim test asserts `todo/none`, no reservation and no baseline after a forced baseline-directory failure. The terminal test forces a non-directory `.agentic/runs` and asserts `todo/none` (release) and `canceled/none` (cancel) with no reservation.

## Limits

- The run-log failure is surfaced after the state and reservation are settled; the command still reports the run-log error.
- The fix does not change successful claim/terminal ordering, run-log content, or gate evidence.
