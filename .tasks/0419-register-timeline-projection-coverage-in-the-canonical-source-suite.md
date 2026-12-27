# Task 0419 - Register timeline projection coverage in the canonical source suite

State: doing
Owner: codex-0419-20261227
Mode: maintenance
Lane: implementation
Scope: tests
Risk: low
Parallel: false
Depends on: none
Tags: tests

## Goal

Keep all v0.6.8 timing assertions in the standard source suite and the focused selector. Verify the combined branch locally with the canonical quality workflow.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/engineering/testing-strategy.md
- src/cli/cli.test.ts
- src/core/tasks/timeline.ts
- scripts/check-test-discovery.test.mjs
- scripts/test-source.mjs
- package.json

## Files allowed to edit

- src/core/tasks/timeline.test.ts
- src/cli/cli.test.ts
- package.json
- docs/engineering/testing-strategy.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Move only the pure timeline cases to the dedicated source test module. Preserve the separate CLI smoke and add the new suite to test:source exactly once.
2. Run full uninstrumented local quality including the discovery guard, with no changes to tooling dependencies or release metadata.

## Acceptance criteria

- All timeline controls run under the canonical runner. No new runtime behavior, dependencies, exclusions, release-marker changes or coverage reductions.
- Keep product and consumer repositories outside the test fixtures. No VM or external CI.
- Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"mkdir -p tmp/apk/0419 && pnpm quality >tmp/apk/0419/quality.log 2>&1"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check 0c2b359 HEAD"}`

## Documentation updates

- docs/engineering/testing-strategy.md
- docs/progress.md

## Notes

- Only scripts.test:source may change in package.json. No version or published API changes.
