# Task 0523 - Distinguish moved checkouts from new authority

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: repository,workspaces,receipts
Risk: high
Parallel: false
Depends on: 0522
Tags: v0615,migration,provenance

## Goal

Diagnose a restored project at a different path without losing its history or transferring permission to a new checkout.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/guides/restart-inspection.md
- docs/guides/collaboration.md
- src/core/repository/lifecycle-sources.ts
- src/core/workspaces/index.ts
- src/core/tasks/receipt.ts
- src/core/tasks/provenance.ts

## Files allowed to edit

- src/core/repository/lifecycle-sources.ts
- src/core/repository/lifecycle-preservation.ts
- src/core/workspaces/index.ts
- src/core/tasks/provenance.ts
- src/core/tasks/receipt.ts
- src/core/tasks/diagnostics.ts
- src/core/doctor/upgrade.ts
- src/cli/commands/workspaces.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/guides/restart-inspection.md
- docs/guides/collaboration.md
- docs/decisions.md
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

1. Reproduce a move or restore using a temporary project with a completion receipt, a linked checkout, stale registration and a retained journal. Record what is still verifiable. Contrast a fresh clone, a different repository with the same basename and missing common metadata.
2. Separate project history from checkout identity in read-only diagnosis. Keep the original subject and path on every historical record. Describe precise recovery or stop conditions for unresolved claims and registrations.
3. Test an unchanged return to the original location and an isolated restore. Verify originals before and after inspection. Keep a full storage redesign and automatic rebinding out of scope.

## Acceptance criteria

- Known history stays verifiable under its original evidence rules or returns an explicit unverified reason. A copy with the same remote or contents cannot inherit active claims, enrollment or unrelated evidence.
- No rewriting receipts, automatic cleanup, lock deletion, extra launch or mutation during inspection. A blocked move names the next safe check and one compatible writer.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"focused","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/lifecycle-worktree.test.ts src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/guides/restart-inspection.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/guides/restart-inspection.md
- docs/guides/collaboration.md
- docs/decisions.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
