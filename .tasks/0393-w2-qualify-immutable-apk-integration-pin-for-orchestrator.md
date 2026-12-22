# Task 0393 - W2 Qualify immutable APK integration pin for Orchestrator

State: doing
Owner: opencode-w2-impl
Mode: maintenance
Lane: implementation
Scope: integration,qualification
Risk: high
Parallel: false
Depends on: 0392
Tags: orchestration,invariant

## Goal

Freeze the approved source SHA from 0392. Cold install its full 40-character git SHA via github:HaidaDaniel/AgenticProjectKit in a disposable pnpm consumer. Verify the lockfile resolution and CLI against the Orchestrator pin contract. Replay review rejection, advisory acceptance, fix handoff and JSON gate through installed aliases. Compare v0.6.6 migration.

## Context files

- AGENTS.md
- docs/assurance-campaign.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/v0.6.6-compatibility-matrix.md
- package.json
- src/core/work/contract.ts

## Files allowed to edit

- docs/releases/orchestration-pin.md
- docs/assurance-campaign.md
- docs/progress.md
- docs/task-system.md

## Files forbidden to edit

- .agentic/**
- pnpm-lock.yaml
- package.json
- .github/**

## Steps

1. Freeze the approved source SHA from 0392. Cold install its full 40-character git SHA via github:HaidaDaniel/AgenticProjectKit in a disposable pnpm consumer. Verify the lockfile resolution and CLI against the Orchestrator pin contract. Replay review rejection, advisory acceptance, fix handoff and JSON gate through installed aliases. Compare v0.6.6 migration.
2. Add regression controls and update the campaign handoff with actual evidence.

## Acceptance criteria

- Record exact SHA, cold installation commands, observed outputs, rollback pin and compatibility limits. Verify source and packaged dist. Preserve old evidence. No tag, publication or consumer edits.
- A distinct read-only reviewer must inspect the candidate and current checks before owner gate.

## Verification

- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"report","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Record exact SHA, cold installation commands, observed outputs, rollback pin and compatibility limits. Verify source and packaged dist. Preserve old evidence. No tag, publication or consumer edits.","evidenceRef":"docs/releases/orchestration-pin.md"}`

## Documentation updates

- docs/assurance-campaign.md
- docs/progress.md
- docs/task-system.md

## Notes

- Use task verify --profile all --command-timeout-ms 1800000 for full source tests. OpenCode implements and fixes in the original task. Escalate repeated failures or scope expansion. Could a stale cache or wrong SHA make installation look successful?
