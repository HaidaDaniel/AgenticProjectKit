# Task 0395 - W4 Preserve typed findings and repeat keys through fix

State: doing
Owner: claude-615-owner
Mode: maintenance
Lane: implementation
Scope: work,review
Risk: high
Parallel: false
Depends on: 0394
Tags: orchestration,invariant,v0615,provenance

## Goal

Define a bounded compatible schema for severity, scope, stable key, claim, location, evidence, detector and repeat link. Map only current in-scope blocking items into actionable handoff.

## Context files

- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/releases/intermediate.md
- docs/architecture.md
- AGENTS.md
- docs/assurance-campaign.md
- docs/task-system.md
- docs/decisions.md
- src/core/work/contract.ts
- src/core/work/index.ts
- src/core/tasks/review.ts
- src/core/tasks/evidence.ts

## Files allowed to edit

- docs/api-v1.md
- docs/decisions.md
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- src/cli/command-registry.ts
- docs/cli-commands.md
- src/core/work/contract.ts
- src/core/work/index.ts
- src/core/tasks/review.ts
- src/core/tasks/evidence.ts
- src/cli/commands/work.ts
- src/cli/commands/task-state.ts
- docs/assurance-campaign.md
- docs/progress.md
- docs/task-system.md
- dist/**

## Files forbidden to edit

- .tasks/**
- .agentic/**
- pnpm-lock.yaml
- package.json
- .github/**

## Steps

1. Define a bounded compatible schema for severity, scope, stable key, claim, location, evidence, detector and repeat link. Map only current in-scope blocking items into actionable handoff.
2. Add regression controls and update the campaign handoff with actual evidence.

## Acceptance criteria

- Round-trip a repeated blocker across two candidate SHAs and a process restart. The old finding key is a link, never a verdict or automatic scope expansion.
- Round-trip legacy string findings and typed notes without losing blockers. Keep severity and scope explicit. Hold unsupported lossy conversions. No scheduler or client dependencies.
- Include standalone and legacy regression cases. Check old and new v1 readers and writers, version any new mandatory semantics and preserve historical evidence. Release requires the standalone matrix. No publication in this task.
- Reject pass with blockers on every path. Preserve advisory and pre-existing notes without expanding scope. Test repeated findings across candidates, truncation and legacy reading.
- A distinct read-only reviewer must inspect the candidate and current checks before owner gate.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"check-1","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js"}`
- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/assurance-campaign.md"}`

## Documentation updates

- docs/api-v1.md
- docs/decisions.md
- docs/assurance-campaign.md
- docs/progress.md
- docs/task-system.md

## Notes

- Use task verify --profile all --command-timeout-ms 1800000 for full source tests. Implement and fix in the original task. Escalate repeated failures or scope expansion. Can incompatible severity or stale repeat links be treated as a valid pass?
