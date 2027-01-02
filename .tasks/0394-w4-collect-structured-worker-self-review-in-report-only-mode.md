# Task 0394 - W4 Collect structured worker self review in report-only mode

State: doing
Owner: claude-615-owner
Mode: maintenance
Lane: implementation
Scope: work,self-review
Risk: high
Parallel: false
Depends on: 0393,0434,0521
Tags: orchestration,invariant,v0615,provenance

## Goal

After the 0521 standalone cycle passes, extend result parsing and worker instructions with optional bounded criteria, checks, evidence, risks, doubts and scope. Preserve v1 and render the report.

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
- src/core/docs/prompt.ts
- src/core/work/index.ts

## Files allowed to edit

- docs/api-v1.md
- docs/decisions.md
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- src/core/work/contract.ts
- src/core/docs/prompt.ts
- src/core/work/index.ts
- src/core/docs/prompt.test.ts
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

1. After the 0521 standalone cycle passes, extend result parsing and worker instructions with optional bounded criteria, checks, evidence, risks, doubts and scope. Preserve v1 and render the report.
2. Add regression controls and update the campaign handoff with actual evidence.

## Acceptance criteria

- Prove that old readers receive only their supported form and can still implement and fix without a self-report. Exercise the public contract from 0521.
- Exercise direct human and local agent workflows without a coordinator. Self-review is optional for implement and fix. Missing reports never change eligibility. No independent credit or additional agent invocation.
- Include standalone and legacy regression cases. Check old and new v1 readers and writers, version any new mandatory semantics and preserve historical evidence. Release requires the standalone matrix. No publication in this task.
- Test missing, malformed, oversized and valid blocks. No extra reviewer invocation, assurance change or independent credit. Preserve historical results.
- A distinct read-only reviewer must inspect the candidate and current checks before owner gate.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"check-1","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts src/core/docs/prompt.test.ts","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js"}`
- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/assurance-campaign.md"}`

## Documentation updates

- docs/api-v1.md
- docs/decisions.md
- docs/assurance-campaign.md
- docs/progress.md
- docs/task-system.md

## Notes

- Use task verify --profile all --command-timeout-ms 1800000 for full source tests. Implement and fix in the original task. Escalate repeated failures or scope expansion. Can the author gain pass credit or bypass a required reviewer?
