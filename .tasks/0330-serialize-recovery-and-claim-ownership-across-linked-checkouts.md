# Task 0330 - Serialize recovery and claim ownership across linked checkouts

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,workspaces,concurrency,recovery,lifecycle
Risk: critical
Parallel: false
Depends on: 0329
Tags: p1-corrective,concurrency,ownership,recovery,locking

## Goal

Eliminate the confirmed recovery-vs-claim two-owner race by sharing one common-scope coordination lock, one documented lock order and post-lock revalidation while preserving recoverability and independent-clone isolation.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/workflow.ts
- src/core/tasks/claim-recovery.ts
- src/core/tasks/lock.ts
- src/core/tasks/index.ts
- src/core/workspaces/reservations.ts
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- src/core/tasks/**
- src/core/workspaces/reservations.ts
- src/core/workspaces/adoption.ts
- src/cli/cli.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- docs/audits/2026-11-28-p1-corrective-sprint.md
- .tasks/0330-*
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
- .tasks/0326-*
- .tasks/0327-*
- .tasks/0328-*
- docs/adoption-report.md
- docs/reviews/**

## Steps

1. Reproduce the audit's orphan-reservation claim/recovery race before changing code: the task is todo with a reservation for owner A, then claim and operator recovery run concurrently from different checkouts; record the pre-fix owner/reservation outcome and iterate enough times to show it is not a one-off.
2. Introduce one common-scope per-task coordination lock in the shared Git common directory with a contained fallback outside Git, and document one lock order: common task lock, then task reservation, then checkout-local task mutation lock.
3. Make claim, release, review, block, cancel, done, epoch and recovery acquire the common task lock; re-read task state, owner and reservation only after the complete lock set is held, and fail closed if ownership or reservation changed.
4. Make reservation release and recovery force-release compare-and-unlink under the common lock; retain the existing recovery intent/commit records so interrupted operations remain recoverable and stale intents fail closed.
5. Add deterministic barrier-based concurrency tests plus real linked-worktree process tests; update the mutation-boundary inventory for new mutation sites, document the lock order, and preserve independent-clone isolation.

## Acceptance criteria

- Concurrent claim and recovery across checkouts converge to exactly one valid owner or a safe refusal; no doing task survives without its reservation and no reservation survives without an actionable owner.
- One documented lock order is applied consistently and every ownership mutation revalidates task state, owner and reservation after acquiring all locks; a stale read cannot authorize a competing owner.
- Interrupted claim/recovery operations remain recoverable and stale recovery intents fail closed; independent clones remain separate coordination domains.
- The pre-fix race is demonstrated and the corrected behavior is demonstrated under equivalent concurrency without weakening owner or checkout fencing.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre-fix race reproduction and post-fix concurrency matrix with exact commands and outputs in docs/audits/2026-11-28-p1-corrective-sprint.md

## Review questions

- Can any interleaving leave two owners; is the lock order deadlock-free; does every ownership mutation revalidate after locking; are interrupted operations still recoverable

## Counterexample searches

- Orphan reservation plus simultaneous claim/recovery; recovery from a sibling while the owner transitions; kill after reservation; stale recovery lock; independent clone with equal SHA

## Verification

- `{"id":"recovery-claim-concurrency","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'recovery|claim|concurrent' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"p1-recovery-claim-concurrency"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/2026-11-28-p1-corrective-sprint.md","artifact":"docs/audits/2026-11-28-p1-corrective-sprint.md","evidenceRef":"p1-sprint-report"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- docs/audits/2026-11-28-p1-corrective-sprint.md

## Notes

- Coordinator task for Phase 2 of the P1 corrective sprint; depends on the restored release gate.
- Do not add a second ownership store: the common lock serializes, while the shared reservation remains the ownership authority.
