# Task 0398 - W1.2 Reject conflicting CLI review submissions

State: doing
Owner: codex-kit-w12
Mode: maintenance
Lane: implementation
Scope: review,cli
Risk: high
Parallel: false
Depends on: 0390
Tags: none

## Goal

Ensure a positive CLI submission never silently drops a second conflicting verdict or a finding supplied beside JSON.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/assurance-campaign.md
- src/cli/commands/work.ts
- src/cli/commands/task-state.ts
- src/core/work/contract.ts

## Files allowed to edit

- src/cli/commands/work.ts
- src/cli/commands/task-state.ts
- src/cli/cli.test.ts
- src/cli/command-registry.ts
- dist/**
- docs/cli-commands.md
- docs/progress.md
- docs/assurance-campaign.md

## Files forbidden to edit

- .agentic/**
- package.json
- pnpm-lock.yaml

## Steps

1. Exercise review parser ambiguity and verify journal invariance
2. Reject conflicting options before parsing and synchronize reference
3. Rebuild tracked dist

## Acceptance criteria

- Reject conflicting JSON and discrete flags or duplicate singleton review options before evidence
- Preserve repeatable findings and valid standalone and JSON input
- Obtain independent inspection and pass canonical gate

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"cli","type":"automated","required":true,"environment":"local","profile":"integration","command":"pnpm exec tsx --test --test-name-pattern \"CLI work coordinates implementation|CLI work explains the lifecycle|CLI command registry|v1 review completion\" src/cli/cli.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates



## Notes


