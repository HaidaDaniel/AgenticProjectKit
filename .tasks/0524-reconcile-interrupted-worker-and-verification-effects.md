# Task 0524 - Reconcile interrupted work before retrying an effect

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: workspaces,worker,recovery
Risk: high
Parallel: false
Depends on: 0523
Tags: v0615,worker,provenance

## Goal

Make recovery decisions reproducible at every point where a caller could have lost a successful response.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/guides/restart-inspection.md
- docs/guides/branch-policy.md
- src/core/workspaces/branch-plan.ts
- src/core/work/session.ts
- src/core/tasks/verification-runs.ts
- src/core/work/index.ts
- src/core/tasks/gate.ts

## Files allowed to edit

- src/core/workspaces/branch-plan.ts
- src/core/workspaces/index.ts
- src/core/work/session.ts
- src/core/work/index.ts
- src/core/tasks/claim-recovery.ts
- src/core/tasks/index.ts
- src/core/tasks/review.ts
- src/core/tasks/verification-runs.ts
- src/core/tasks/inspect.ts
- src/core/tasks/gate.ts
- src/cli/commands/workspaces.ts
- src/cli/commands/work.ts
- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/cli/cli.test.ts
- docs/guides/restart-inspection.md
- docs/guides/verification-timeout-recovery.md
- docs/guides/consumer-migration.md
- dist/**
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- package.json
- README.md

## Steps

1. Use deterministic fault injection at guarded preparation, worker activation, result, verification settlement, review and completion. Start a new CLI process after discarding each reply. Distinguish a completed effect, proven absence and unresolved intent.
2. Reconcile plan, assignment, owner, run, workspace, base, candidate and evidence before allowing a continuation. Test a stale --expect-plan and a changed head, an active writer, an interrupted run and a repeated response.
3. Demonstrate reuse of current checks with --resume and re-verification after a content change. Document the separate consumer duty to observe actual remote state.

## Acceptance criteria

- No duplicate claim, worker activation, verdict, completed verification or completion. A lost reply never triggers blind replay. Unknown or conflicting records produce an actionable hold.
- No synthetic receipt proves remote publication. Prove a clean continuation after a safe stop and compare the final evidence to an uninterrupted run.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"focused","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/lifecycle-worktree.test.ts src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/guides/restart-inspection.md"}`
- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/guides/restart-inspection.md
- docs/guides/verification-timeout-recovery.md
- docs/guides/consumer-migration.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
