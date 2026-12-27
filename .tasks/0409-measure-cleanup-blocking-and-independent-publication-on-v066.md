# Task 0409 - Measure cleanup blocking and independent publication on v0.6.6

State: doing
Owner: codex-0409-20261227
Mode: maintenance
Lane: research
Type: benchmark
Scope: research,workspaces
Risk: medium
Parallel: false
Depends on: 0408
Tags: benchmark,invariant

## Goal

Establish a repeatable R02 and R03 baseline for v0.6.7 preparation in disposable fixtures. Distinguish a held cleanup from independent writer availability.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/engineering/testing-strategy.md
- scripts/benchmarks/lifecycle-benchmark.mjs
- src/core/tasks/task.test.ts
- src/core/workspaces/index.ts
- src/core/repository/lifecycle-sources.ts

## Files allowed to edit

- scripts/benchmarks/workspace-removal.mjs
- docs/research/v067-removal-baseline.md
- docs/progress.md

## Files forbidden to edit

- src/**
- dist/**
- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Use the pinned v0.6.6 distribution at 51019449393cf337a1e673926853df79176ae186. Use only synthetic Linux fixtures and real CLI lifecycle transitions.
2. Predeclare five independent trials with two eligible workspaces sharing one Git common directory. Induce a permissions failure on A. Measure a B cleanup request and independent publication during the hold. Restore permission, recover A and retry B.
3. Capture all outcome counts, raw timings, median and nearest-rank p95 of the observed operations. Keep an explicit separate protocol for unknown outcomes and VM-only reboot and power-cut checks.

## Acceptance criteria

- A normal cleanup preview must succeed for both workspaces before injection. A must retain its pending intent throughout a refused B cleanup and a verified independent write. B stays intact until a successful retry.
- Do not operate on any real checkout, accept arbitrary removal paths, bypass checks, fabricate approvals, or alter production logic. Reject unsupported execution conditions.
- Report failed runs and limits. Distinguish controlled operation time from downtime or estimated real incident frequency. Independent review covers scope, evidence, failure cases and isolation.

## Correctness assumptions

- The fixture represents the decision boundary and remains stable across runs.

## Invariants

- Baseline and candidate use identical measurement semantics.

## Required evidence

- Baseline, comparability, fixture, metric, leakage, holdout, and budget report.

## Review questions

- Could the apparent improvement come from leakage, fixture drift, or a changed budget?

## Counterexample searches

- Search holdout leakage, fixture edge cases, metric gaming, and production-budget overruns.

## Verification

- `{"id":"baseline","type":"automated","required":true,"environment":"local","profile":"deterministic","evidenceType":"benchmark","command":"node scripts/benchmarks/workspace-removal.mjs","evidenceRef":"docs/research/v067-removal-baseline.md"}`
- `{"id":"controls","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern \"C1 an unverifiable native|C1 a failed native|N1 recovery accepts|guardian identity from another boot\" src/core/tasks/task.test.ts"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs && git diff --check HEAD~1 HEAD"}`

## Documentation updates

- docs/research/v067-removal-baseline.md
- docs/progress.md

## Notes

- Preparation only. No recovery policy, protocol, live host interruption, release or adoption changes.
