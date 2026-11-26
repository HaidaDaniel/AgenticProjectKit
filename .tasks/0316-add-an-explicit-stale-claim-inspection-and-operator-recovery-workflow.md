# Task 0316 - Add an explicit stale-claim inspection and operator recovery workflow

State: done
Owner: apk-impl-2026
Mode: maintenance
Lane: workspace-governance
Type: feature
Scope: tasks,ownership,recovery,docs
Risk: high
Parallel: true
Depends on: 0314
Tags: ownership,recovery,operator,audit

## Goal

Add an explicit stale-claim inspection and operator recovery workflow

## Context files

- AGENTS.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/workflow.ts
- src/core/tasks/lock.ts

## Files allowed to edit

- src/core/tasks/**
- src/core/workspaces/reservations.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md
- .tasks/0316-*
- dist/**
- .tasks/0315-*
- .tasks/0317-*

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**

## Steps

1. Add a read-only stale-claim inspection projection covering owner
2. worktree identity
3. registered agent
4. lifecycle segment
5. last evidence/run time
6. and uncertainty. Add an operator recovery command with a reason
7. actor
8. audit record
9. dry-run preview
10. and explicit apply. Support safe release or ownership transfer under the existing repository locks. Never infer a dead process from missing local processes and never steal a claim automatically. Coordinate with linked-worktree reservations when available.

## Acceptance criteria

- Operators can inspect and recover an orphaned claim without guessing. Preview and apply are separate
- reasons and actors are recorded
- conflicting or active ownership remains blocked
- and recovery never fabricates verification
- review
- or done state. Worktree and Git roots cannot be deleted by recovery. Existing release/block/claim behavior stays compatible.

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"recovery-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"0316-recovery-regression"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md

## Notes

- Avoid unrelated refactors.
- Scope amendment 2026-11-26: allowed the integrated workspace-governance files and sibling task contracts explicitly listed above so the combined corrective batch can be reconciled under one checkout. These are additive to the original scope and do not relax any safety or verification requirement.
- Scope amendment 2026-11-26: `src/core/workspaces/reservations.ts` is allowed solely for an operator-authorized `forceReleaseTaskReservation` helper needed to reconcile the shared `apk-task-reservation-v1` record; no other reservation behavior changes.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- Implementation status 2026-11-26: code, tests, docs, and committed dist landed in candidate `d69ceec`. Formal per-task lifecycle completion is BLOCKED by a documented bootstrap condition: the implementation was written before the first claim in this checkout, so the claim baseline records it as pre-existing dirty content (`changedFiles: 0`), and historical reconciliation correctly refuses the combined 0315/0316/0317 commit as multi-task overlap. Completing 0316 requires a clean per-task candidate/baseline (separate worktree or split commit) rather than rewriting baseline history. The task remains open; do not mark it done by hand.
