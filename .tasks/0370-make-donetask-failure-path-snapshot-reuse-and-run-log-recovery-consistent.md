# Task 0370 - Make doneTask failure-path snapshot, reuse, and run-log recovery consistent

State: doing
Owner: opencode-lifecycle-sprint-2
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: none
Tags: lifecycle-sprint,done-task,corrective

## Goal

Make the doneTask completion path crash- and fault-consistent: the completion snapshot must equal the gate-evaluated inputs so a changes-required decision cannot be pinned without being gate-evaluated (H9); the completion-record reuse path must validate baselineId (H11); a run-log append failure must leave a resumable state instead of releasing the reservation and orphaning a missing done event (H12); and fault-injection coverage must prove these paths (H13); additive optional fields only, no identity-hash input mutation, never synthesize PASS.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/2026-12-08-lifecycle-corrective.md

## Files allowed to edit

- src/core/tasks/**
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Establish failing signals before the fix: minimal reproducers or fault injections where a changes-required decision appended between gate evaluation and snapshot read is pinned without being gate-evaluated (H9), a reused completion record after a crash skips baselineId validation (H11), and a doneTask run-log append failure releases the reservation leaving an unrecoverable missing done event (H12); record the observations in the audit directory or task notes.
2. Make the completion snapshot reflect the gate inputs (src/core/tasks/workflow.ts): read the snapshot inputs before gate evaluation and/or pass them into the gate, or re-verify after the gate that the decision set is unchanged and fail closed if it moved.
3. Add baselineId validation to the completion-record reuse path (src/core/tasks/workflow.ts): require existing.subject.baselineId to equal gate.subject.baselineId and otherwise fail closed with the existing candidate-changed blocker.
4. Keep run-log append failure recoverable (src/core/tasks/workflow.ts): when runLogError is set, skip releaseTerminalReservation so the reservation stays held and resumeDoneTask can complete the sequence, or write a committed terminal recovery record on the failure-path release so requireResumableDoneReservation accepts the resume.
5. Add fault-injection tests (src/core/tasks/task.test.ts): a doneTask run-log append failure leaves a resumable state (H12); a concurrent changes-required during doneTask cannot diverge the snapshot from the gate input (H9); stale-baseline reuse fails closed (H11); a snapshot read failure aborts without a record.
6. Additive optional fields only; do not mutate identity-hash inputs; never synthesize PASS.

## Acceptance criteria

- The completion snapshot equals the gate-evaluated inputs; a changes-required appended during doneTask cannot diverge from the historical verdict (H9 fixed).
- The reuse path validates baselineId; stale-baseline reuse fails closed (H11 fixed).
- A doneTask run-log append failure leaves a resumable state; the missing done event can be completed through supported commands (H12 fixed).
- Fault-injection coverage proves the above paths (H13 fixed).
- Additive optional fields only; no identity-hash input mutation; pnpm quality passes.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits, plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix, and are hypotheses distinguished from proven root cause?
- Does the fix address the root cause rather than only the symptom?

## Counterexample searches

- Search a UI-only defect, an intermittent race, an inaccessible provider, a host without a test framework, and an expensive reproducer.
- Search adjacent inputs, error paths, and repeated execution.

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/task-system.md

## Notes

- Derived from second corrective pass findings H9, H11, H12, and H13 in docs/audits/2026-12-08-lifecycle-corrective.md; operator confirmed 2026-12-09 as release-blocking and bundled; H11 is a cheap defense-in-depth fix.
- Keep the fix narrow. Reproduce in a throwaway repo or test fixture, not by mutating real task state.
- Use the established real-process/SIGKILL and lock-contention patterns from the 0364 crash-window tests.
- No implementation patch precedes a documented failing-signal attempt (repository invariant).
- Failing-signal attempt 2026-12-09 (Linux, uid 1000, node test runner via apk-fast-dist build; logs tmp/apk/0370-red-run-1.log, 0370-red-run-2.log, 0370-h9-run-{1..12}.log, 0370-h9-prefix-relaxed-{1..4}.log, 0370-green-run-1.log, 0370-h9-postfix-{1..8}.log):
  - H12 deterministic pre-fix RED: with the run-log shards removed and `.agentic/runs` chmod 0o500 (read-only directory; appending to an existing shard still succeeds, so shard removal is required to force EACCES on the done append), doneTask rejected but released the terminal reservation — assertion "the run-log failure must keep the terminal reservation held" failed with actual undefined. The orphaned done task then needed operator recovery instead of a done re-run.
  - H11 deterministic pre-fix RED: a seeded reusable completion record bound to a superseded baselineId was reused successfully ("Missing expected rejection"); candidateId does not incorporate baselineId, so the reuse checks missed it.
  - H9 best-effort non-deterministic: 12 pre-fix runs of the concurrent changes-required probe test produced 6 divergent outcomes — doneTask aborted fail-closed with "Lifecycle metadata .agentic/evidence.jsonl changed while reading and was refused." (probe append racing an in-flight journal read), demonstrating that the done outcome depends on concurrent decision-append timing. The narrower pin divergence (append completing cleanly between the gate's decision read and the post-gate snapshot read) was not observed in 12 runs; the window is smaller than the read-race window and doneTask has no injectable seam between those reads. The added test asserts the interleaving invariants (success ⇒ pinned snapshot excludes probe decisions and the historical re-proof passes; failure ⇒ no completion record, task stays doing) and is stable post-fix (0/8 failures). The post-fix revalidation closes the divergence window by construction: an unchanged append-only decision set between the pre-gate read and the pre-append re-read proves the gate evaluated exactly the pinned set.
  - H13 characterization: the unreadable-reconciliation-journal test (journal path replaced by a directory) rejects pre-fix and post-fix with no completion record, task doing, and the reservation held; the abort-without-record property is provided by the existing 0363 all-or-nothing snapshot write plus the gate's unreadable-reconciliation blocker, and is now covered.
  - Post-fix: all four added tests pass (tmp/apk/0370-green-run-1.log).
- Fix summary: H9 pre-gate decision read pinned into the snapshot plus pre-append revalidation fail-closed (workflow.ts doneTask); H11 baselineId equality added to the reuse checks reusing the candidate-changed blocker; H12 run-log failure skips releaseTerminalReservation and throws an error naming the kept reservation so a done re-run resumes via the existing Window B path; the doneTask combined run-log-and-release error branch became unreachable and was removed (transition path unchanged).
- Docs: ADR-0136 and the task-system.md done-sequence/reservation/decision-pinning updates.
