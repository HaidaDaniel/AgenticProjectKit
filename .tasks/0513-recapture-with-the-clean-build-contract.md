# Task 0513 - Recapture diagnostics under the clean build contract

State: doing
Owner: codex-0614-final
Mode: maintenance
Lane: maintenance
Scope: tasks,diagnostics
Risk: high
Parallel: false
Depends on: 0509
Tags: corrective

## Goal

Recover from the intermittent diagnostic failure in 0509 without trusting a changed snapshot or replaying verification commands.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0614-final.md
- docs/handoff/v0614-capture.md
- docs/engineering/testing-strategy.md
- docs/releases/v0.6.14.md
- src/core/tasks/diagnostics.ts
- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/timeline.ts
- src/core/status/index.ts
- src/core/work/index.ts

## Files allowed to edit

- src/core/tasks/diagnostics.ts
- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/timeline.ts
- src/core/status/index.ts
- src/core/work/index.ts
- src/core/tasks/task.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- package.json
- pnpm-lock.yaml
- .github/**

## Steps

1. - Reproduce an unrelated write with a disposable HOME outside the checkout.
2. - Allow one fresh capture of built-in read-only projections after isolated ordinary home directory metadata churn. Preserve raw snapshot semantics and Git configuration witnesses.
3. - Keep the five-second retry deadline for status and attention. Exercise simultaneous real changes and repeated churn. Rebuild dist.

## Acceptance criteria

- An unrelated one-off home entry change no longer aborts verification. Commands and journal writes never run twice.
- The first projection is discarded. Actual witnessed file changes, incomplete observations and continuing churn still fail closed.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern='^0513|^diagnostic snapshots|^0613-0485|^anonymous verification|^status.*(snapshot|retry|replay|recapture)' src/core/tasks/task.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/progress.md

## Notes

- Use independent review and a separate lifecycle commit. Preserve existing evidence.
