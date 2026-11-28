# Task 0323 - Close release-audit ownership, adoption, symlink, and workspace-reservation findings

State: doing
Owner: apk-impl-2026
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,workspaces,containment,compatibility,recovery
Risk: critical
Parallel: true
Depends on: 0322
Tags: release-audit,ownership,adoption,containment,compatibility

## Goal

Fix the independent release-audit P1/P2 findings: a post-write claim failure must not leave a doing task without its reservation; adoption must not leave a rebound reservation when record publication fails; current-checkout lifecycle journals must refuse symlinked/non-regular files; workspace creation must not leak branch reservations on post-reservation failures; adoption preview/apply must agree for same-checkout and legacy reservations; and Windows worktree administration paths must compare normalized separators.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/workflow.ts
- src/core/workspaces/adoption.ts
- src/core/workspaces/index.ts
- src/core/repository/lifecycle-sources.ts

## Files allowed to edit

- src/core/tasks/**
- src/core/workspaces/**
- src/core/repository/**
- src/cli/**
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- .tasks/0323-*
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

- A failed claim either keeps a consistent doing-task reservation or leaves the task unclaimed with no reservation; adoption failure restores the prior reservation and publishes neither marker nor record; current-checkout symlinked journals are refused with a diagnostic; failed workspace creation releases only self-created branch reservations; adoption accepts a same-owner same-checkout reservation and rebinds it consistently
- including legacy checkout IDs (fail-closed with actionable guidance where native Windows cannot be proven); Windows admin path comparison normalizes separators; focused regressions cover each case.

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
- `{"id":"release-audit-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts src/core/docs/adopt.test.ts src/core/tasks/lifecycle-worktree.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- From the independent v0.6.2 release audit. Fix only confirmed findings; do not rework 0315/0316 provenance. Document Windows native execution as unverified.
