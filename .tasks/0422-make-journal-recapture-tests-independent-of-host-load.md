# Task 0422 - Make journal recapture tests independent of host load

State: doing
Owner: codex-0422-20261228
Mode: maintenance
Lane: implementation
Scope: tests
Risk: low
Parallel: false
Depends on: none
Tags: tests

## Goal

Keep the status and attention journal tests deterministic on slow machines while testing the documented five-second retry boundary. The 0421 suite previously failed the count assertion under load and a delayed local journal read reproduced it.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/decisions.md
- docs/engineering/testing-strategy.md
- src/cli/command.test.ts
- src/core/status/index.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/task.test.ts
- scripts/test-source.mjs

## Files allowed to edit

- src/cli/command.test.ts
- docs/engineering/testing-strategy.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Use a test-scoped clock for the CLI journal fixture. Retain real temporary Git and journal reads, writes, CLI handlers and snapshot validation.
2. Exercise a stable second read, persistent churn and the exact retry time boundary on both status and attention. Confirm failure output has no partial data and subsequent healthy invocations recover.

## Acceptance criteria

- No production changes, broadened time budget, weakened assertions, excluded tests, changes to dependencies or release metadata. No VM or external project.
- Simulate a delay beyond the real wall-clock budget in an isolated test and confirm that the deterministic cases still enforce the boundary. Retain the existing real-clock snapshot controls.
- Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"recapture","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-concurrency=1 --test-name-pattern 'status and attention recapture|status recapture discards|status and attention report incomplete' src/cli/command.test.ts src/core/tasks/task.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check aeb607f HEAD"}`

## Documentation updates

- docs/engineering/testing-strategy.md
- docs/progress.md

## Notes

- The original test expected a retry even when the elapsed time exceeded the admission deadline. The previous host timing was not recorded.
