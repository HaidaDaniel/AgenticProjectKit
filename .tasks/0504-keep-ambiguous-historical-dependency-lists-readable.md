# Task 0504 - Keep ambiguous historical dependency lists readable

State: doing
Owner: codex-0614-fix
Mode: maintenance
Lane: maintenance
Scope: tasks,compatibility
Risk: high
Parallel: false
Depends on: 0503
Tags: corrective

## Goal

Read closed legacy cards with repeated annotated ids without losing their original contract.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/outcomes.ts
- docs/guides/consumer-migration.md

## Files allowed to edit

- src/core/tasks/outcomes.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/guides/consumer-migration.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- package.json
- pnpm-lock.yaml
- .github/**

## Steps

1. Compare archived done and canceled cards with v0.6.12 including both orders, duplicate annotations and conflicting results.
2. Preserve ambiguous historical text and hashes without relaxing validation of new or active cards. Keep unambiguous conditional edges enforced.
3. Rebuild dist and check the combined corrections.

## Acceptance criteria

- tasks --all and next-task remain usable with those archived cards. Ordinary, conditional and legacy text round-trip correctly.
- Invalid new or active declarations still fail. Recheck the receipt and CI regressions together.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern='^0613-04(71|72|75|87|88|94|96|99)|^05(02|03|04)|^0613-0(477|489|501)' src/core/tasks/task.test.ts src/cli/cli.test.ts scripts/check-release-head.test.mjs","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/guides/consumer-migration.md
- docs/progress.md

## Notes

- Use the pinned handoff in docs/handoff/v0613-corrections.md. Require a separate reviewer. Preserve published release evidence.
