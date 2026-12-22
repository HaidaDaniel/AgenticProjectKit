# Task 0392 - W2 Expose machine readable gate and next role

State: doing
Owner: opencode-w2-impl
Mode: maintenance
Lane: implementation
Scope: cli,gate
Risk: high
Parallel: false
Depends on: 0391
Tags: orchestration,invariant

## Goal

Inventory work JSON and provenance first. Reuse existing projections and expose missing gate facts as a versioned JSON option without changing text defaults.

## Context files

- AGENTS.md
- docs/assurance-campaign.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/gate.ts
- src/core/work/index.ts
- src/cli/commands/task.ts

## Files allowed to edit

- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- src/core/tasks/gate.ts
- src/core/work/index.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- docs/cli-commands.md
- docs/assurance-campaign.md
- docs/progress.md
- docs/task-system.md
- dist/**

## Files forbidden to edit

- .agentic/**
- pnpm-lock.yaml
- package.json
- .github/**

## Steps

1. Inventory work JSON and provenance first. Reuse existing projections and expose missing gate facts as a versioned JSON option without changing text defaults.
2. Add regression controls and update the campaign handoff with actual evidence.

## Acceptance criteria

- Exercise five assurance levels and stale evidence. Include candidate identity, verification, blockers, review verdict, evidence IDs and next role. Preserve exit codes. No role never implies done.
- A distinct read-only reviewer must inspect the candidate and current checks before owner gate.

## Verification

- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"check-1","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/assurance-campaign.md
- docs/progress.md
- docs/task-system.md

## Notes

- Use task verify --profile all --command-timeout-ms 1800000 for full source tests. OpenCode implements and fixes in the original task. Escalate repeated failures or scope expansion. Do contradictory facts or a stale candidate allow the coordinator to infer completion?
