# Task 0416 - Detect changes after a verification plan and show outstanding external evidence

State: doing
Owner: codex-0416-20261227
Mode: maintenance
Lane: implementation
Scope: verification,cli
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Help the v0.6.8 owner avoid wasted verification after a changed checkout, branch setup or candidate, and distinguish local commands from still-required observations.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/engineering/testing-strategy.md
- docs/guides/verification-timeout-recovery.md
- docs/cli-commands.md
- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/gate.ts
- src/core/tasks/evidence.ts
- src/core/repository/lifecycle-publication.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/gate.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts
- dist/core/tasks/index.js
- dist/core/tasks/diagnostics.js
- dist/core/tasks/gate.js
- dist/cli/commands/task.js
- dist/cli/command-registry.js
- docs/guides/verification-timeout-recovery.md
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

1. Extend --plan with Git tracking diagnostics and a plan ID. Use canonical check eligibility and freshness for required observations, including profile exclusions, CI, manual and live. Keep real resume selection separate.
2. Add opt-in --expect-plan for the same registered owner, task, profile and resume choice. Refuse stale or blocked preflight before starting checks. Preserve normal verification, publication and gate authority.
3. Exercise successful and stale plans, upstream and config drift, conflicting flags, pending or failed external proof, actual same-owner reuse, no output leaks, no state changes on preflight refusal, and document the workflow.

## Acceptance criteria

- Keep the existing plan actions and explain remaining required work. Never turn a local run into hosted evidence, predict a private CI selector, or expose configuration contents, raw journal entries, paths or commands in plan output.
- Opt-in comparison must not grant evidence or weaken normal admission. The comparison is a preflight, not a lock. Preserve unguarded verification and existing completion rules. No live consumers, models, VM or remote probes.
- Obtain independent review of the committed candidate and current evidence. Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"plan","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-concurrency=1 --test-name-pattern 'verification plan|guarded verification|resume reuses|CLI task verify|command-handler help' src/core/tasks/task.test.ts src/cli/cli.test.ts src/cli/command.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check 0c2b359 HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/guides/verification-timeout-recovery.md
- docs/cli-commands.md
- docs/progress.md

## Notes

- The expected plan is a local input comparison only. The production gate remains authoritative for every result. No external service changes.
