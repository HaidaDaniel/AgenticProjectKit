# Task 0322 - Fix final reservation-release, cross-worktree baseline merge, and operational-context regressions

State: doing
Owner: apk-impl-2026
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,workspaces,evidence,context,reconciliation
Risk: critical
Parallel: true
Depends on: 0321
Tags: integration,reservation,baseline,context,bugfix

## Goal

Fix the final review regressions: a failed duplicate claim must not delete an active idempotent reservation; merged cross-worktree baselines must validate each source as its own chain instead of rejecting a valid local epoch; and reconciliation/recovery journals must be treated as operational non-context state.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/workflow.ts
- src/core/tasks/index.ts
- src/core/docs/context.ts
- src/core/workspaces/reservations.ts

## Files allowed to edit

- .gitignore
- src/core/tasks/**
- src/core/workspaces/**
- src/core/docs/**
- src/cli/**
- docs/context-system.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- .tasks/0322-*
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

- A failed duplicate claim leaves the active reservation intact and checkout fencing remains effective; valid per-worktree baseline chains merge without a false TaskBaselineFormatError while true conflicts still fail closed; task context and docs exclude reconciliation/recovery journals as operational state; focused regressions cover duplicate claim
- multi-source baselines
- and context filtering.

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
- `{"id":"final-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/core/docs/context.test.ts src/cli/cli.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Final adversarial review findings: workflow.ts releases an idempotent existing reservation when the duplicate claim transition fails; readMergedTaskBaselineData validates merged records as one chain and throws on valid multi-worktree epochs; docs/context operational list omits the new journals.
