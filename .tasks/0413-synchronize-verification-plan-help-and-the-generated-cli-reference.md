# Task 0413 - Synchronize verification plan help and the generated CLI reference

State: doing
Owner: codex-0413-20261227
Mode: maintenance
Lane: implementation
Scope: docs,cli
Risk: low
Parallel: false
Depends on: none
Tags: docs

## Goal

Make the shipped help and canonical reference discoverable for the already implemented verification plan on this preview.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/engineering/documentation-maintenance.md
- docs/cli-commands.md
- docs/guides/verification-timeout-recovery.md
- src/cli/command-registry.ts
- src/cli/commands/task.ts
- src/cli/command.test.ts

## Files allowed to edit

- src/cli/commands/task.ts
- src/cli/command-registry.ts
- dist/cli/commands/task.js
- dist/cli/command-registry.js
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Add usage text and register the existing flag. Regenerate the matching CLI reference block and compiled strings.
2. Check the handler help matrix, the CLI docs and the build.

## Acceptance criteria

- No execution behavior changes. Both task and verify help advertise the same flags and generated CLI reference matches the source registry.
- Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"help","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern 'command-handler help options' src/cli/command.test.ts"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD~1 HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/progress.md

## Notes

- Only usage text, compiled equivalents and docs for the implementation of 0412.
