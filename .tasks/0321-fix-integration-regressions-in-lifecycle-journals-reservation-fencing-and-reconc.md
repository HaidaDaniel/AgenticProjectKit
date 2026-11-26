# Task 0321 - Fix integration regressions in lifecycle journals, reservation fencing, and reconciliation identity

State: doing
Owner: apk-impl-2026
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,workspaces,reconciliation,recovery,containment
Risk: critical
Parallel: true
Depends on: 0315,0316,0320
Tags: integration,containment,reservation,reconciliation,bugfix

## Goal

Fix final-review integration regressions: new lifecycle journals must be ignored bookkeeping, reservation fencing must bind owner and checkout, orphan reservations on todo tasks must be recoverable, reconciliation attribution must honor custom task directories and multi-digit ids, and non-Git fallback locks must stay inside the contained .agentic boundary.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/reconciliation.ts
- src/core/tasks/claim-recovery.ts
- src/core/tasks/workflow.ts
- src/core/workspaces/reservations.ts
- src/core/init/index.ts

## Files allowed to edit

- .gitignore
- src/core/init/**
- src/core/tasks/**
- src/core/workspaces/**
- src/cli/**
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- .tasks/0321-*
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

- Reconcile/recover journals never appear as scope violations or candidate changes; a same-owner sibling checkout cannot release/review/done; an orphan reservation on a todo task can be cleared by an explicit recovery without inventing a claim; custom task directories and 5+ digit ids are handled by reconciliation overlap and own-contract checks; non-Git recovery/reconciliation locks refuse symlinked/escaping .agentic paths; focused regressions cover each case.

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
- `{"id":"integration-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/core/doctor/doctor.test.ts src/cli/cli.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Findings from the final adversarial review: (1) .agentic/task-reconciliations.jsonl and task-recoveries.jsonl are not ignored/bookkeeping
- so apply poisons scope; (2) reservation fencing checks only owner
- not checkoutId
- and todo+orphan reservation has no CLI recovery; (3) reconciliation hardcodes .tasks and 4-digit ids; (4) non-Git fallback locks bypass .agentic containment.
