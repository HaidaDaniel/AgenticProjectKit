# Task 0521 - Prove a complete review and fix cycle through public interfaces

State: review
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: work,protocol,compatibility
Risk: high
Parallel: false
Depends on: 0520
Tags: v0615,provenance

## Goal

Lock down a model-neutral adapter contract on a disposable consumer before extending the worker reports.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- src/api/v1.ts
- src/core/work/contract.ts
- src/core/work/index.ts
- src/core/tasks/gate.ts
- src/cli/commands/work.ts
- docs/api-v1.md
- docs/guides/consumer-migration.md
- docs/releases/orchestration-pin.md
- scripts/apk-review-regression.mjs

## Files allowed to edit

- src/api/v1.ts
- src/core/work/contract.ts
- src/core/work/index.ts
- src/core/tasks/gate.ts
- src/cli/commands/work.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- docs/api-v1.md
- docs/cli-commands.md
- docs/guides/consumer-migration.md
- docs/assurance-campaign.md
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

1. Map existing public commands, exit codes and JSON for inspection, work preview and issuance, results, verification, gate, fix, completion and restart. Keep existing v1 envelopes stable. Document how strict consumers tell availability from permission.
2. Rehearse implement → verify → changes_requested → fix → new commit → verify → fresh review → gate → done on a fresh fixture using public entrypoints. Assert actual subject and evidence IDs after each transition. Commit new automated cases using the existing test entrypoints.
3. Replay registered v1 examples with a strict reader. Include null role with unresolved blockers, malformed and truncated replies, an unknown mandatory field, stale run and candidate drift. Fail explicitly on incompatible required capabilities.

## Acceptance criteria

- The fixture recovers the current finding after a fresh process, binds exactly one result per run and makes no successful completion inference from null alone.
- Both supported current v1 and earlier contracts are tested. Keep new optional reports out of strict legacy responses unless negotiated. Document any versioned extension and its refusal path.
- No private imports in consumer examples, runtime scheduler, live project, provider or subscription required. 0394 can use this local proof without waiting for an external pilot.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"focused","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/api-v1.md"}`
- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/api-v1.md
- docs/cli-commands.md
- docs/guides/consumer-migration.md
- docs/assurance-campaign.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
