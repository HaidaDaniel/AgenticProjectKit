# Task 0335 - Make release/block handoff and terminal reservation recovery atomic

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,lifecycle,recovery,atomicity,tests,docs
Risk: critical
Parallel: false
Depends on: 0334
Tags: final-stabilization,atomicity,terminal-recovery,p1

## Goal

Resolve the premature release/block handoff P1 and the SIGKILL terminal-reservation P1 with state-first atomicity and a fenced idempotent terminal recovery path.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/workflow.ts
- src/core/tasks/claim-recovery.ts
- src/core/tasks/index.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- src/core/tasks/workflow.ts
- src/core/tasks/claim-recovery.ts
- src/core/tasks/index.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/task.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/audits/final-stabilization-evidence.md
- .tasks/0335-*
- dist/**

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- package.json
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**
- docs/adoption-report.md
- docs/reviews/**
- .tasks/0334-*

## Steps

1. Reproduce the orphan release/block handoff and the SIGKILL terminal-reservation window with deterministic fault injection and a real child process kill; record pre-fix evidence.
2. Make release/block handoff publication state-first with rollback, and make baseline readers refuse a clean lineage when a trailing handoff disagrees with the published task state or a pending intent.
3. Add a fenced, idempotent terminal orphan-reservation recovery mode to task recover: full reservation identity proof, no task-state change, no invented claim, no resurrection, intent/committed journal, shared-lock serialization.
4. Add deterministic fault injection before/after each durable write and real subprocess termination tests for done/cancel; verify idempotent retry and concurrent mutation fencing.
5. Document the ordering and recovery contract; update evidence.

## Acceptance criteria

- No release/block handoff can exist without the corresponding published task state; a failed/interrupted operation cannot make lineage falsely clean.
- A terminal done/canceled task with an orphan reservation can be recovered through a fenced idempotent command that preserves terminal evidence, never resurrects the task, and never removes a replacement reservation.
- Claim, done, cancel, release, block, recovery and adoption share compatible ordering/failure guarantees; owner/checkout fencing is unchanged.
- Real SIGKILL and deterministic fault tests cover both terminal states and the handoff boundary.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre/post interruption and real SIGKILL evidence in docs/audits/final-stabilization-evidence.md

## Review questions

- Can an orphan handoff make lineage clean; can a terminal reservation be stranded; can recovery resurrect or steal; is ordering consistent

## Counterexample searches

- Handoff append then state failure; state then handoff crash; done/cancel SIGKILL; concurrent recovery/claim; reservation replacement

## Verification

- `{"id":"atomicity-terminal","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'handoff|terminal|recovery|baseline|run-log' src/core/tasks/task.test.ts","evidenceRef":"0335-atomicity-terminal"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/final-stabilization-evidence.md","artifact":"docs/audits/final-stabilization-evidence.md","evidenceRef":"final-stabilization-evidence"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/audits/final-stabilization-evidence.md

## Notes

- Final stabilization Phase 3+4. Do not add a second ownership store.
