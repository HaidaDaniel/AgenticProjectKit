# Task 0319 - Eliminate quadratic provenance supersession and surface lifecycle bound diagnostics

State: doing
Owner: apk-impl-2026
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,status,evidence,reporting
Risk: high
Parallel: true
Depends on: 0314
Tags: performance,diagnostics,provenance,reliability

## Goal

Fix the measured O(records^2) provenance supersession scan and unbounded evidence projection, and ensure lifecycle discovery bound/truncation/unreadable diagnostics are never silently dropped by compact status, task provenance, or recovery inspection.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/provenance.ts
- src/core/status/index.ts
- src/core/tasks/claim-recovery.ts

## Files allowed to edit

- src/core/tasks/**
- src/core/status/**
- src/cli/**
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- .tasks/0319-*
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

- Provenance work is bounded by an explicit evidence limit with a diagnostic; supersession lookup is not a full remainder scan for every record; compact status
- provenance
- and recovery inspection surface lifecycle bound/limit/conflict/truncation diagnostics; recovery fails closed when critical lifecycle metadata is unreadable; focused regression tests cover large journals
- >32 worktree omission
- >8 MiB file skip
- and unreadable evidence.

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
- `{"id":"perf-diagnostics-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Evidence: downstream/performance audit found 77 MiB aggregate journals produce 14 min / 1.7 GB status and provenance errors
- compact status/provenance omit 32-worktree and size-bound diagnostics
- and task recover swallows evidence read errors. Keep output bounded; never silently omit a bound/conflict diagnostic.
