# Task 0518 - Link local execution to the maintained installation command

State: doing
Owner: codex-v0614-publication
Mode: maintenance
Lane: maintenance
Scope: docs
Risk: medium
Parallel: false
Depends on: 0517
Tags: documentation

## Goal

Link local execution to the maintained installation command

## Context files

- AGENTS.md
- docs/task-system.md
- README.md
- docs/getting-started.md
- docs/guides/constrained-local-execution.md

## Files allowed to edit

- docs/guides/constrained-local-execution.md
- docs/progress.md

## Files forbidden to edit

- src/**
- dist/**
- .tasks/**
- .agentic/**
- docs/releases/**
- README.md
- package.json
- pnpm-lock.yaml

## Steps

1. Replace the old example and obsolete anchor with the canonical Quickstart link
2. Keep the frozen and offline installation limits explicit

## Acceptance criteria

- The current command is reachable from the guide with no duplicate version pin
- The updated links resolve and the frozen release stays unchanged

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs && git diff --check HEAD^ HEAD"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync"}`

## Documentation updates

- docs/guides/constrained-local-execution.md
- docs/progress.md

## Notes


