# Task 0336 - Require independent identity proof before prepare resume

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: workspaces,prepare,identity,reservations,tests,docs
Risk: high
Parallel: false
Depends on: 0334
Tags: final-stabilization,prepare-resume,identity,p1

## Goal

Resolve the prepare resume P1 by validating the workspace record against canonical repository, registration, admin, marker, path, task, reservation and baseline witnesses before rebinding or claiming.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/task.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/final-stabilization-evidence.md
- .tasks/0336-*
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
- .tasks/0335-*

## Steps

1. Reproduce the copied/foreign workspace record resume with two independent repositories; record the false claimed result and cross-bound reservation.
2. Before any reservation rebind or claim, independently validate canonical repository id, common store, base containment, exact path, native registration, branch, admin identity, marker, task id/state, claim baseline and pending intent; do not trust the JSON record.
3. Reorder resume so validation precedes rebind/claim and failures leave the invoking reservation unchanged or restored; reject foreign/ambiguous records without changing either repository.
4. Add copied-record, equal-SHA/branch, relocated worktree, stale marker, path replacement, mismatched task id and foreign reservation tests; update docs/evidence.

## Acceptance criteria

- Prepare resume accepts only a record whose canonical repository identity, registration, admin, marker, path, branch, task, reservation and baseline all agree.
- Foreign/copied/ambiguous records fail closed before rebind or claim; neither repository's task, reservation or worktree is modified.
- Valid same-repository resume and retry remain idempotent; owner/checkout fences unchanged.
- Regression tests cover the foreign-record matrix.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Copied/foreign record pre/post evidence in docs/audits/final-stabilization-evidence.md

## Review questions

- Can a copied record bind another repo; is validation before rebind; is the foreign repo untouched

## Counterexample searches

- Copied record; equal SHA/branch; relocated worktree; stale marker; path replacement; mismatched task id; foreign reservation

## Verification

- `{"id":"prepare-resume-identity","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'prepare.*resume|foreign|copied|prepare refuses' src/core/tasks/task.test.ts","evidenceRef":"0336-prepare-resume"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/final-stabilization-evidence.md","artifact":"docs/audits/final-stabilization-evidence.md","evidenceRef":"final-stabilization-evidence"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/final-stabilization-evidence.md

## Notes

- Final stabilization Phase 5. Reuse assessWorkspaceSafety/registration/marker helpers; no new ownership store.
