# Task 0365 - Harden the verification-run journal with containment bounds and structural lifecycle validation

State: todo
Owner: none
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: medium
Parallel: false
Depends on: 0354,0356
Tags: lifecycle-sprint,verification-journal

## Goal

The verification-run journal is hardened at its append and read boundaries: append validates journal containment exactly as read does (mirroring the evidence.ts precedent); reads and settle are bounded by generous explicit caps consistent with the lifecycle-sources precedent and fail closed on cap breach with no silent truncation or dropped records; structural started/terminal lifecycle validation (terminal-without-started, duplicate terminals for one runId, conflicting outcomes, endTime before start time, cross-task runId reuse, dangling settledByRunId) fails closed with explicit diagnostics; whole-file fail-closed parsing is preserved.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md
- docs/audits/2026-12-08-lifecycle-corrective.md

## Files allowed to edit

- src/core/tasks/**
- src/core/config/mutation-boundary.test.ts
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Establish failing signals before the fix: a minimal reproducer where a symlinked .agentic/verification-runs.jsonl lets append write through while read rejects (V3 containment asymmetry), and where an oversized journal imposes unbounded reads on gate evaluation (V4); plus fixtures for each structural inconsistency class; record the observations in the audit directory or task notes.
2. Validate the journal path on append exactly as the read path does, mirroring the evidence.ts precedent (lock path and journal path both containment-checked with resolveContainedAgenticPath).
3. Add bounded reads consistent with the lifecycle-sources caps (generous explicit file/record limits) in readVerificationRunRecords and settleInterruptedVerificationRuns; fail closed on cap breach with an explicit diagnostic; no silent truncation and no dropped records; preserve whole-file fail-closed parsing (audit invariant #3).
4. Add structural cross-record lifecycle validation to the read path: terminal-without-started, duplicate terminals for one runId, conflicting outcomes, endTime before start time, cross-task runId reuse, dangling settledByRunId; each fails closed with an explicit diagnostic naming the records.
5. Keep settle semantics unchanged except for the new validation (duplicate-started detection stays; TOCTOU and concurrency semantics are task 0367).
6. Add a sanctioned repair note for torn-write journals to docs/guides/verification-timeout-recovery.md (guide note only, no code change to the parsing contract).
7. Update src/core/config/mutation-boundary.test.ts inventory if new mutation sites are introduced.
8. Add tests: symlinked journal append fails closed; oversized journal fails closed with diagnostic and no truncation; each structural inconsistency fixture fails closed with the named diagnostic; normal journals parse and settle unchanged.

## Acceptance criteria

- append and read enforce identical journal containment (V3 fixed; symlink escape write impossible)
- journal reads are bounded with explicit fail-closed diagnostics; whole-file fail-closed parsing preserved (V4 fixed)
- structural started/terminal inconsistencies fail closed with named diagnostics
- pnpm quality passes
- an ADR entry records the containment, bounds, and structural-validation decisions

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits
- plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix
- and are hypotheses distinguished from proven root cause?

## Counterexample searches

- Search a UI-only defect
- an intermittent race
- an inaccessible provider
- a host without a test framework
- and an expensive reproducer.

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/task-system.md
- docs/guides/verification-timeout-recovery.md

## Notes

- Keep the fix narrow. Bounds must be generous; the goal is fail-closed protection, not aggressive truncation.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
