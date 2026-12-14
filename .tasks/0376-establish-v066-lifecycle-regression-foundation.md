# Task 0376 - Establish v0.6.6 lifecycle regression foundation

State: done
Owner: codex-v066-foundation
Mode: maintenance
Lane: bugfix
Type: bugfix
Scope: tests,docs
Risk: high
Parallel: false
Depends on: 0374,0375
Tags: v066-corrective,lifecycle

## Goal

Supply reusable disposable fixtures, observed checkpoint oracles and qualification procedures for F01–F03/F06 and fixed F08; address D11/R7 and enable R1/R6/R9.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/research/v066-roadmap/implementation.md
- docs/research/v066-roadmap/operator-acceptance.md
- src/core/tasks/lifecycle-worktree.test.ts
- docs/research/v066-lifecycle/writer-inventory.md
- docs/research/v066-roadmap/performance-targets.md

## Files allowed to edit

- src/core/tasks/lifecycle-worktree.test.ts
- docs/research/v066-roadmap/repro/**
- docs/audits/v066-0376-regression-foundation.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- docs/releases/**
- dist/**

## Steps

1. Reuse real disposable Git fixtures and barrier processes; encode prior 31/32/33 receipt outcomes alongside 100+8 and mixed-origin conflict controls.
2. Preserve existing ownership proof, source identity, real test discovery and coverage. Qualify version fixtures with exact source tag or artifact identity; disclose artifact and platform limits.
3. Package repeatable F02/F03 barriers and cases for stale generation reuse and unresolved intent; use checkpoint witnesses for known regressions and define the future paired oracles without production changes.

## Acceptance criteria

- Deterministic fixtures assert both valid historical proof and fail-closed incomplete, corrupt and ambiguous authority; retain all 0375 F08 tests.
- Exercise late supported registration and third-source conflicts using disposable repositories; expose barrier steps for later same-path recreation and interrupted settlement tests.
- Parameterize archive stress as 100 plus 8 live worktrees and standalone 256 and 1,000 memberships under controlled bytes; record fixture size and methodology. Treat 5,000 as exploratory.
- Qualify the fixtures in the selected suites without relaxing coverage, and document checkpoint outcomes, paired measurement inputs and limitations.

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

- `{"id":"lifecycle-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test src/core/tasks/lifecycle-worktree.test.ts"}`
- `{"id":"ownership-replay","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern=F08 src/core/tasks/task.test.ts"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`

## Documentation updates

- Record focused verified outcomes in the allowed documentation.

## Notes

- Separate registered reviewer must inspect the exact committed diff, evidence and negative cases; record current PASS before Gate and done.
- Formal release dependency pending separate operator approval of the 0361 amendment digest. Release hold and exact-SHA hosted Quality CI are unchanged.
