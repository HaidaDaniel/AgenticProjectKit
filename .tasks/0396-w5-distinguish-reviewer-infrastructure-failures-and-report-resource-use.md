# Task 0396 - W5 Distinguish reviewer infrastructure failures and report resource use

State: review
Owner: claude-615-owner
Mode: maintenance
Lane: implementation
Scope: review,budget
Risk: high
Parallel: false
Depends on: 0395
Tags: orchestration,invariant,v0615,provenance

## Goal

Using the 0521 cycle and 0395 typed handoff, separate technical failure from content verdict and expose requested and observed resource identity with unknowns. Account for actual activation separately.

## Context files

- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/releases/intermediate.md
- docs/architecture.md
- AGENTS.md
- docs/assurance-campaign.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/gate.ts
- src/core/tasks/review.ts
- src/core/work/index.ts
- src/core/work/contract.ts

## Files allowed to edit

- docs/api-v1.md
- docs/decisions.md
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- src/core/tasks/gate.ts
- src/core/tasks/review.ts
- src/core/work/index.ts
- src/core/work/contract.ts
- src/core/tasks/evidence.ts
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

1. Using the 0521 cycle and 0395 typed handoff, separate technical failure from content verdict and expose requested and observed resource identity with unknowns. Account for actual activation separately.
2. Add regression controls and update the campaign handoff with actual evidence.

## Acceptance criteria

- Demonstrate a lost reply after activation, timeout, quota wait and a real content rejection. Reconciliation preserves the actual budget and never converts infrastructure events into a passing review.
- Use synthetic events from callers only. Do not invoke clients, detect providers, choose models, manage sessions or retry. Missing observations stay unknown. Technical failure cannot grant review credit or a free attempt.
- Include standalone and legacy regression cases. Check old and new v1 readers and writers, version any new mandatory semantics and preserve historical evidence. Release requires the standalone matrix. No publication in this task.
- No false pass, free retry loop or fabricated zero cost. Retain existing ceilings and grants. Test interrupted provider calls, unknown resources, scarce limits and restart.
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

- Use task verify --profile all --command-timeout-ms 1800000 for full source tests. Implement and fix in the original task. Escalate repeated failures or scope expansion. Could a technical failure reset a scarce run limit or consume an unrelated verdict?
