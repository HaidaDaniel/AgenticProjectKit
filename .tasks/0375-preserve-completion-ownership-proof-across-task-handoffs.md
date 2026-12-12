# Task 0375 - Preserve completion ownership proof across task handoffs

State: done
Owner: codex-f08-0375
Mode: maintenance
Lane: bugfix
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: none
Tags: bugfix

## Goal

Prove the completing owner from authorized task handoffs while retaining the original Git attribution anchor and existing completion evidence.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md

## Files allowed to edit

- src/core/tasks/**
- dist/**
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- docs/audits/2026-12-12-v066-corrective-findings/f08-f09.md
- .tasks/backlog/f08-historical-completion-ownership-mismatch.md
- .tasks/backlog/f09-multiline-worker-goal.md

## Files forbidden to edit

- .agentic/**
- docs/research/**

## Steps

1. Reproduce supported handoff and historical Gate refusal
2. Validate ownership with the original attribution anchor retained
3. Re-prove existing completion without rewriting history

## Acceptance criteria

- Normal completion and authorized transfers re-prove
- Unsupported transfers fail before completion is published
- Existing transferred completion and preserved workspaces re-prove from retained evidence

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

- `{"id":"f08-regressions","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern=F08 src/core/tasks/task.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs && node scripts/check-docs-consistency.mjs"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Keep the fix narrow. Reproduction is best-effort, not a forced completion gate.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
