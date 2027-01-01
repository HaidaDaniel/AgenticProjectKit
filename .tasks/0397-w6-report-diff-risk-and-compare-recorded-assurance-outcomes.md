# Task 0397 - W6 Report diff risk and compare recorded assurance outcomes

State: todo
Owner: none
Mode: maintenance
Lane: implementation
Scope: policy,report
Risk: high
Parallel: false
Depends on: 0396,0530
Tags: orchestration,invariant

## Goal

Use a read-only report on actual candidate diff and project-sensitive paths including removed tests, instructions and dependencies. Compare 30 to 50 consented observations from two pilots with assurance, failures and model usage. Label missing evidence.

## Context files

- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/releases/intermediate.md
- docs/architecture.md
- AGENTS.md
- docs/assurance-campaign.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/policy.ts
- src/core/tasks/gate.ts
- src/core/work/index.ts

## Files allowed to edit

- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- src/core/tasks/policy.ts
- src/core/tasks/assurance-report.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- docs/cli-commands.md
- docs/assurance-observations.md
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

1. Use a read-only report on actual candidate diff and project-sensitive paths including removed tests, instructions and dependencies. Compare 30 to 50 consented observations from two pilots with assurance, failures and model usage. Label missing evidence.
2. Add regression controls and update the campaign handoff with actual evidence.

## Acceptance criteria

- Run the local report offline with no pilot data, model or service. Separate consented comparison evidence from runtime inputs. Keep the evidence target for campaign qualification. No gate or scheduling change.
- Include standalone and legacy regression cases. Check old and new v1 readers and writers, version any new mandatory semantics and preserve historical evidence. Release requires the standalone matrix. No publication in this task.
- Exercise renames, tiny sensitive changes, oversized inputs and unavailable baselines. Publish sanitized denominators, false positives, missed findings and uncertainty. No gate changes, model calls or auto-enforcement.
- A distinct read-only reviewer must inspect the candidate and current checks before owner gate.

## Verification

- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"check-1","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"report","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Exercise renames, tiny sensitive changes, oversized inputs and unavailable baselines. Publish sanitized denominators, false positives, missed findings and uncertainty. No gate changes, model calls or auto-enforcement.","evidenceRef":"docs/assurance-observations.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/assurance-campaign.md
- docs/progress.md
- docs/task-system.md

## Notes

- Deferred beyond v0.6.15. Require separate approval and 30–50 consented observations across two pilots before claim. This work never blocks release.
- Use task verify --profile all --command-timeout-ms 1800000 for full source tests. Implement and fix in the original task. Escalate repeated failures or scope expansion. Could selection bias or unavailable evidence be counted as savings or lower the floor?
