# Task 0391 - W2 Select current fix handoff across worker and standalone reviews

State: doing
Owner: opencode-w2-impl
Mode: maintenance
Lane: implementation
Scope: work,review
Risk: high
Parallel: false
Depends on: 0390,0398
Tags: orchestration,invariant

## Goal

Require completed W1.2 tasks 0390 and 0398 before execution. Replay a stale worker failure followed by a current standalone rejection and a later pass. Resolve the handoff from canonical candidate evidence before bounding text.

## Context files

- AGENTS.md
- docs/assurance-campaign.md
- docs/task-system.md
- docs/decisions.md
- src/core/work/index.ts
- src/core/tasks/review.ts
- src/core/tasks/gate.ts

## Files allowed to edit

- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- src/core/work/index.ts
- src/core/tasks/review.ts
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

1. Require completed W1.2 tasks 0390 and 0398 before execution. Replay a stale worker failure followed by a current standalone rejection and a later pass. Resolve the handoff from canonical candidate evidence before bounding text.
2. Add regression controls and update the campaign handoff with actual evidence.

## Acceptance criteria

- Only actionable current findings reach fix. Preserve run IDs and omission markers. A newer pass clears old failures. Reject or hold on missing provenance or ambiguous ordering.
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

- Use task verify --profile all --command-timeout-ms 1800000 for full source tests. OpenCode implements and fixes in the original task. Escalate repeated failures or scope expansion. Can old worker evidence mask a newer standalone finding or send the wrong candidate to a fixer?
