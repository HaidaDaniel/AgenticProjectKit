# Task 0366 - Prove or fix crash-consistent verification evidence publication

State: todo
Owner: none
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: medium
Parallel: false
Depends on: 0354,0356,0365
Tags: lifecycle-sprint,evidence-publication

## Goal

The evidence-to-terminal publication window of apk task verify is proven or fixed with crash-injection tests: the behavior of the gate and verify --resume when gate-eligible evidence is partially written without a terminal run event is established (orphan-evidence gate eligibility, unambiguous recovery, repeatability, handling of partial results of required checks); the CLI help claim that an abnormally killed run writes no evidence is corrected to match the proven behavior before release; an orphan-evidence diagnostic is added to settle/recovery; if the current architecture is proven correct the proof plus documentation fix is the deliverable, otherwise a minimal crash-consistent publication/recovery protocol is implemented; no synthetic PASS.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md
- docs/audits/2026-12-08-lifecycle-corrective.md

## Files allowed to edit

- src/core/tasks/**
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Establish a failing signal before the fix: a crash-injection reproducer (real process termination, no mocks for the crash) that SIGKILLs apk task verify in the window between the gate-eligible evidence append and the terminal run-event append (src/core/tasks/index.ts verifyTask path); record the resulting orphan evidence and unsettled run state in the audit directory or task notes.
2. Prove the behavior questions with tests: is the orphan evidence gate-eligible; does verify --resume recover it; is recovery unambiguous and repeatable; how are partial results of required checks handled; does a second crash in the window compound the state.
3. Assess whether the current architecture is correct for the proven behavior, including the nested-lock inversion risk (evidence append holds evidence.append.lock; the run journal holds verification-runs.append.lock) before any protocol change; record the assessment in an ADR.
4. If the architecture is proven correct: keep it, and make the documentation match the proven behavior. Otherwise implement a minimal crash-consistent publication/recovery protocol (no complex distributed transaction).
5. Correct the CLI help text (src/cli/commands/task.ts TASK_VERIFY_HELP_TEXT) so the killed-run claim matches the proven behavior; the false claim must not ship in v0.6.6.
6. Add an orphan-evidence diagnostic to settle/recovery (apk task recover / verify --resume) that names evidence records without a terminal run event and states the supported resolution.
7. Add tests: crash-injection in the window leaves the proven state; resume recovers or fails closed per the proven semantics; recovery is repeatable; help text matches behavior; orphan diagnostic names the records.
8. Record the proof outcome and the publication/recovery design in an ADR (docs/decisions.md) and update docs/guides/verification-timeout-recovery.md.

## Acceptance criteria

- crash-injection tests prove the gate and verify --resume behavior for partially written evidence without a terminal event (no mocks for the crash)
- the CLI help claim matches the proven behavior; the false no-evidence claim does not ship
- an orphan-evidence diagnostic exists in the supported recovery path
- if a protocol change was made it is minimal and assessed against the nested-lock inversion risk; no synthetic PASS in any outcome
- pnpm quality passes; an ADR records the proof outcome and design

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

- Keep the fix narrow. The proof itself is a deliverable: document what was proven, how, and the limits.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
