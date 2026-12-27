# Task 0417 - Show observed task phases and verification wall time locally

State: doing
Owner: codex-0417-20261227
Mode: maintenance
Lane: implementation
Scope: cli,analytics
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Provide a bounded read-only timeline of actual verification attempts, task transitions, external evidence, reviews and operator decisions. Explain unknown time without charging calendar gaps as work.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/engineering/testing-strategy.md
- docs/cli-commands.md
- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/verification-runs.ts
- src/core/tasks/evidence.ts
- src/core/tasks/provenance.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/tasks/timeline.ts
- src/core/tasks/timeline.test.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts
- dist/core/tasks/timeline.js
- dist/cli/commands/task.js
- dist/cli/command-registry.js
- docs/cli-commands.md
- docs/guides/verification-timeout-recovery.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Expose apk task timeline <task-id> [--json] as an opt-in projection of existing APK records with no new durable state.
2. Keep checkout-local verification attempts separate from merged evidence. Deduplicate overlapping durations, show missingness, distinct human decisions, reviews and interruptions. Bound output and protect private input.
3. Test mixed and empty histories, overlapping runs, time anomalies, late interrupted settlement, partial data and CLI no-write behavior.

## Acceptance criteria

- No execution, settlement, new dependencies, external services or changes to verification, gate or review semantics. Omit commands, paths, raw reasons, free text and actor details.
- State limitations for timestamps, scope, CI, human wait, completion and integration. Never infer missing execution time or external approval.
- Obtain independent review of the committed candidate and current evidence. Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"timeline","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-concurrency=1 --test-name-pattern 'task timeline|command-handler help' src/core/tasks/timeline.test.ts src/cli/cli.test.ts src/cli/command.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check 0c2b359 HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/guides/verification-timeout-recovery.md
- docs/progress.md

## Notes

- Scope is local task observation. No attempt is made to classify unseen approvals, model costs or real user labor.
