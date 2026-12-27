# Task 0407 - Keep the SIGINT verification fixture within the command limit

State: doing
Owner: codex-0407-20261227
Mode: maintenance
Lane: tooling
Type: bugfix
Scope: cli,tests
Risk: medium
Parallel: false
Depends on: 0406
Tags: invariant,bugfix

## Goal

Repair the 248-unit SIGINT fixture exposed by Quality run 52094258702. Preserve actual process group cancellation and the evidence boundary.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/engineering/testing-strategy.md
- src/cli/cli.test.ts

## Files allowed to edit

- src/cli/cli.test.ts
- docs/progress.md

## Files forbidden to edit

- dist/**
- package.json
- pnpm-lock.yaml
- .github/**
- .agentic/**

## Steps

1. Move the inline child program to a script in the test repository
2. Preserve a real verified process and descendant with all existing cancellation checks
3. Run the failing scenario and command boundary coverage

## Acceptance criteria

- Command length does not depend on temporary paths
- Process group cancellation stays under test
- No runtime or release changes
- Independent review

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

- `{"id":"signal","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern \"CLI SIGINT|CLI verification command limits\" src/cli/cli.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD~1 HEAD"}`

## Documentation updates

- docs/progress.md

## Notes

- Keep the fix narrow. Reproduction is best-effort, not a forced completion gate.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
