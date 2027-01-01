# Task 0532 - Recover verification after a proven Linux reboot

State: review
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: verification,recovery
Risk: high
Parallel: false
Depends on: 0519
Tags: v0615,provenance,recovery

## Goal

Allow the original owner to settle a dead Linux verification after a proven local reboot, then verify 0520 normally. Keep ambiguous cases blocked.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/handoff/v0.6.15.md
- docs/guides/verification-timeout-recovery.md
- docs/guides/restart-inspection.md
- src/core/tasks/verification-processes.ts
- src/core/tasks/verification-runs.ts
- src/core/tasks/index.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/tasks/verification-processes.ts
- src/core/tasks/verification-runs.ts
- src/core/tasks/verification-reboot.ts
- src/core/tasks/index.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/guides/verification-timeout-recovery.md
- docs/guides/restart-inspection.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .tasks/**
- .agentic/**
- .github/**
- src/core/repository/**
- src/core/workspaces/**
- src/core/tasks/gate.ts
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Inspect interrupted run verify-1798842784294-faevc0 and preserve the original supervisor journal and receipts. Use disposable fixtures for tests.
2. Add explicit file-only recovery bound to one local guarded run, registered owner and baseline. Require a validated local system boot history and unchanged initial PID namespace. Keep the normal liveness checks and journal lock.
3. Exercise failure paths, settlement, repeat recovery and normal checks. Document the trust boundary. Rebuild dist. Obtain independent review, then gate and complete with separate lifecycle bookkeeping before any use for 0520.

## Acceptance criteria

- A changed boot ID alone is insufficient. Reject missing, mixed, foreign, malformed, ambiguous or inconsistent observations. Refuse a changed namespace and live or uncertain supervisor. Retain existing behavior without explicit recovery. Never signal saved PIDs or change workspace cleanup.
- Append at most one interrupted outcome to the original started record through native settlement. Preserve prior evidence. No verification commands, synthetic pass, history rewrite, owner change or review credit from recovery.
- Include positive and adverse tests with documented limits on host and journal trust. Recheck actual 0520 through the reviewed build after completion. Keep the same checkout, owner and original branch, then run all its checks.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"recovery","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern '0532|guardian|^guarded verification|^verification detects|^C1 .*native|^N1 recovery|verification run journal|interrupted verification' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/guides/verification-timeout-recovery.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync"}`

## Documentation updates

- docs/guides/verification-timeout-recovery.md
- docs/guides/restart-inspection.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md

## Notes

- Separate operator-approved corrective task for the paused 0520 in v0.6.15. ADR-0140 remains in force for all ordinary retries and all workspace operations.
