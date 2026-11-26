# Task 0320 - Make stale-claim recovery crash-consistent with durable intent and completion records

State: doing
Owner: apk-impl-2026
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,ownership,recovery,audit
Risk: high
Parallel: true
Depends on: 0316
Tags: recovery,crash-consistency,audit,ownership

## Goal

Remove the recovery crash window where the task state/reservation change succeeds but the recovery audit record is missing, and make interrupted recovery detectable, idempotent, and explicitly completable without fabricating evidence or stealing a newer reservation.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/claim-recovery.ts
- src/core/tasks/workflow.ts
- src/core/workspaces/reservations.ts

## Files allowed to edit

- src/core/tasks/**
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- .tasks/0320-*
- dist/**

## Files forbidden to edit



## Steps

1. Capture a failing signal first: reproduce the old behavior and record the exact failing observation before changing implementation.
2. Minimize the reproducer when it is economical; otherwise record why full reproduction is impractical and what was attempted.
3. List competing hypotheses and let evidence from the failing signal choose among them; do not treat the first hypothesis as proven root cause.
4. Add bounded instrumentation only where it distinguishes hypotheses, then remove or justify it.
5. Implement the smallest safe fix; do not refactor unrelated code.
6. Show the failing signal now passes, or state the explicit best-effort limit, and add practical regression protection.

## Acceptance criteria

- Every recovery appends a durable intent record before mutation and a committed completion record after it; inspection reports pending intents; re-applying the same actor/reason/from-owner/to-owner completes an interrupted intent only when the intended state already matches; a divergent or third-party state fails closed; the old owner still cannot transition; tests cover normal
- interrupted
- repeated
- and conflicting recovery.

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

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"recovery-crash-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Previous severity was P3; fault analysis shows the task/reservation can be changed without its actor/reason audit record. Fix with an append-only intent + committed transaction
- never by rewriting baselines or stealing a replaced reservation.
