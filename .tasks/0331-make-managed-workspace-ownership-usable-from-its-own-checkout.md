# Task 0331 - Make managed workspace ownership usable from its own checkout

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: workspaces,tasks,lifecycle,git,tests
Risk: critical
Parallel: false
Depends on: 0330
Tags: p1-corrective,workspace-handoff,reservation-rebind,ownership,lifecycle

## Goal

Fix the confirmed handoff defect so a created managed workspace can claim and transition its own task from its own checkout through an atomic reservation rebind, without weakening owner or checkout fencing.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/workflow.ts
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- src/core/tasks/lifecycle-worktree.test.ts

## Files allowed to edit

- src/core/workspaces/**
- src/core/tasks/**
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md
- docs/audits/2026-11-28-p1-corrective-sprint.md
- .tasks/0331-*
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

1. Reproduce the failure: claim a task in a checkout, create a managed workspace, then attempt claim, epoch, review, release and done from the workspace itself; record the reservation-checkout mismatch for each transition.
2. Add an atomic task-reservation rebind primitive that, under the common task lock from the recovery-exclusivity task, validates the expected owner and current binding and atomically moves the reservation checkout identity, branch and workspace id to the new managed checkout.
3. Wire the rebind into managed workspace creation after the native git worktree add; a rebind failure must leave the prior binding or a documented recoverable state, never two owners, a lost baseline or an orphan reservation.
4. Add native linked-worktree end-to-end tests for create, claim, epoch, review, release and done from the workspace, including primary-checkout observation, existing same-checkout workflows and concurrent/failed handoff cases.
5. Update the mutation-boundary inventory for new mutation sites, document the handoff semantics and update progress/evidence.

## Acceptance criteria

- A workspace created by the current create flow can claim and transition its own task from its own checkout, and the reservation checkout identity matches that workspace checkout.
- The primary checkout observes the shared ownership but is correctly fenced out of transitions after handoff; owner and checkout checks are not weakened.
- A failed or interrupted handoff leaves no orphan reservation, no duplicate owner and no lost claim baseline; existing same-checkout create/claim/cleanup behavior remains compatible.
- User-facing help and docs describe that workspace creation hands ownership to the new checkout, and native linked-worktree E2E tests cover the full lifecycle.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre-fix transition failures and post-fix native linked-worktree lifecycle matrix in docs/audits/2026-11-28-p1-corrective-sprint.md

## Review questions

- Is the rebind atomic under the shared lock; can a failure leave two owners or an orphan reservation; is the primary checkout correctly fenced out; are existing same-checkout workflows unchanged

## Counterexample searches

- Rebind failure after worktree add; concurrent rebind; primary transition after handoff; workspace transition after handoff; independent clone with the same SHA

## Verification

- `{"id":"workspace-handoff-e2e","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'workspace|Workspace|handoff|reservation' src/cli/cli.test.ts src/core/tasks/lifecycle-worktree.test.ts src/core/tasks/task.test.ts","evidenceRef":"p1-workspace-handoff-e2e"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/2026-11-28-p1-corrective-sprint.md","artifact":"docs/audits/2026-11-28-p1-corrective-sprint.md","evidenceRef":"p1-sprint-report"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md
- docs/audits/2026-11-28-p1-corrective-sprint.md

## Notes

- Coordinator task for Phase 3 of the P1 corrective sprint; depends on the shared common lock and post-lock revalidation from the recovery-exclusivity task.
- Do not solve this by weakening owner or checkout fencing; move the reservation to the checkout that will own the work.
