# Task 0408 - Isolate status and attention churn tests from parent Git metadata

State: doing
Owner: codex-0408-20261227
Mode: maintenance
Lane: tooling
Type: bugfix
Scope: cli,tests
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Make the R07 regression deterministic under Git ancestors and preserve rejection of a mismatched checkout root for v0.6.7 preparation.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/engineering/testing-strategy.md
- src/cli/command.test.ts
- src/core/repository/lifecycle-sources.ts
- src/core/status/index.ts
- src/core/tasks/diagnostics.ts

## Files allowed to edit

- src/cli/command.test.ts
- docs/progress.md

## Files forbidden to edit

- src/core/**
- dist/**
- package.json
- pnpm-lock.yaml
- .agentic/**
- .github/**
- docs/releases/**

## Steps

1. Reproduce the failure on the unchanged command test with controlled parent Git metadata.
2. Give the journal churn fixture its own Git identity and a committed baseline. Exercise a conflicting parent independently.
3. Run the command scenarios with neutral, empty marker and repository parents. Check the adjacent diagnostics and record the results.

## Acceptance criteria

- Both status and attention recapture a single journal write, reject persistent changes without partial output and recover on a clean call in all three environments.
- A nested project with a different Git root refuses both projections. Never change a real parent repository.
- Preserve the production guards, runtime, install pins and release state. Independent review covers the complete candidate and evidence.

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

- `{"id":"diagnostics","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-concurrency=1 --test-name-pattern \"status and attention|status recapture discards stale bytes\" src/cli/command.test.ts src/core/tasks/task.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD~1 HEAD"}`

## Documentation updates

- docs/progress.md

## Notes

- The unmodified R07 test on e6cac35 and v0.6.6 code passed in a neutral temp parent. An empty .git at the parent produced inputs changed during capture (.agentic/evidence.jsonl). A parent Git repository caused rejection before the first journal read. A child git init alone did not suffice.
