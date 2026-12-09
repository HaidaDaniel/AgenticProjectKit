# Task 0370 - Make doneTask failure-path snapshot, reuse, and run-log recovery consistent

State: todo
Owner: none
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
