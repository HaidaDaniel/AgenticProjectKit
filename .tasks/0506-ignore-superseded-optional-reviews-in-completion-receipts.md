# Task 0506 - Ignore superseded optional reviews in completion receipts

State: doing
Owner: claude-0614-fix
Mode: maintenance
Lane: maintenance
Scope: tasks,receipts
Risk: high
Parallel: false
Depends on: 0505
Tags: corrective

## Goal

Verify a correctly completed task whose optional review covers an earlier candidate.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/receipt.ts
- docs/cli-commands.md

## Files allowed to edit

- src/core/tasks/receipt.ts
- src/core/tasks/task.test.ts
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- package.json
- pnpm-lock.yaml
- .github/**

## Steps

1. Reproduce an optional passing review followed by another commit, verification and done. The gate passes but the receipt reports a stale review.
2. When policy does not require independent review, bind the receipt to the completion subject unless the review is current for it. Keep required review checks unchanged.
3. Document the rule and rebuild dist.

## Acceptance criteria

- The reproduced task verifies at its completion candidate and a later unchanged revision. An explicit candidate equal to the completion commit also verifies.
- A current optional review still identifies the candidate. Missing or stale required reviews and unrelated explicit candidates still fail.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern='^0506|^0613-04(75|87|88|96)' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/progress.md

## Notes

- Use the handoff in docs/handoff/v0614-corrections.md. Require a separate reviewer. Keep release/v0.6.14 and published evidence unchanged.
