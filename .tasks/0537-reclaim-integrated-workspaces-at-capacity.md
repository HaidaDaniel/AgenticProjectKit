# Task 0537 - Reclaim integrated workspaces in batches at capacity

State: review
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: workspaces,recovery
Risk: high
Parallel: false
Depends on: 0520
Tags: v0615,provenance,recovery

## Goal

When live Git registrations block work, let an authorized agent automatically recover several slots in one operation. Preserve every candidate, branch and lifecycle record. Restrict destructive operations to proven APK workspaces.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/handoff/v0.6.15.md
- docs/guides/restart-inspection.md
- src/core/workspaces/index.ts
- src/core/workspaces/capacity.ts
- src/core/tasks/verification-processes.ts
- src/core/tasks/verification-reboot.ts
- src/core/repository/lifecycle-removal.ts
- src/cli/commands/workspaces.ts
- src/core/exporters/index.ts
- src/core/tasks/lifecycle-worktree.test.ts

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/workspaces/capacity.ts
- src/core/workspaces/reclaim.ts
- src/core/tasks/verification-processes.ts
- src/core/tasks/verification-reboot.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/tasks/task.test.ts
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- src/core/exporters/index.ts
- AGENTS.md
- docs/task-system.md
- docs/cli-commands.md
- docs/guides/restart-inspection.md
- docs/decisions.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .tasks/**
- .agentic/**
- .github/**
- src/core/repository/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Inspect managed registrations and reproduce the full capacity refusal. Provide a read-only projection and explicit authorized batch application from the primary checkout against a named integration target.
2. At full or recovery-only capacity, consider older completed workspaces first. Aim for eight free slots. Use fresh native proofs, admission fences, preservation receipts and ordinary removal for each. Stop on drift, ambiguous effects or pending removal.
3. Support completed local verification after reboot only when the trusted system journal, run and exact guarded receipt establish prior boot and termination. Preserve all ordinary retry, active run and native removal fences.
4. Update generated agent instructions and recovery guidance. Test in disposable repositories and independently review before using the committed tool for the operator-authorized cleanup.

## Acceptance criteria

- Authorized agents handle a capacity blocker automatically and report remaining capacity and holds. No deletion on diagnostics, normal capacity, unknown authority or without explicit application. No global prune, forced removal, unowned workspace or ref deletion.
- Preserve every existing integration, content, lifecycle and process check. Skip ineligible work including active, unintegrated, dirty, ambiguous, locked or unverifiable sources. Only settled verification with positive local reboot proof qualifies across boots. No boot mismatch alone can authorize deletion.
- Test multiple retirements, order and stopping, protected workspaces, refusal and partial progress, recovery evidence and historical replay. Keep the ordinary proof limits intact. Recheck native inventory before resuming the blocked operation.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"reclaim","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern '0537|0532|0533|cleanup|retirement|capacity|guardian receipt' src/core/tasks/lifecycle-worktree.test.ts src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/guides/restart-inspection.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync"}`

## Documentation updates

- docs/guides/restart-inspection.md
- docs/decisions.md
- docs/task-system.md
- docs/cli-commands.md
- docs/progress.md
- AGENTS.md

## Notes

- Operator requested batch reclamation at capacity before v0.6.15. No downstream changes.
