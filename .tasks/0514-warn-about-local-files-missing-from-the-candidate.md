# Task 0514 - Warn about local files missing from the candidate instead of refusing

State: doing
Owner: claude-0614-warn
Mode: maintenance
Lane: maintenance
Scope: tasks,completion
Risk: high
Parallel: false
Depends on: 0513,0511
Tags: corrective

## Goal

Let tasks complete in checkouts with ordinary ignored files such as node_modules or build output, while naming local files that the commit does not contain.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/v0.6.14.md
- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/workflow.ts
- src/cli/commands/task-state.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/workflow.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task-state.ts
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

1. Reproduce the 0511 refusal for ignored node_modules, build output, a check that generates ignored output and unrelated pre-claim edits.
2. Report both cases as warnings from verify, the live gate and done. Keep ignored directories collapsed and the message bounded.
3. Update the 0511 regressions, document the tradeoff and rebuild dist.

## Acceptance criteria

- Ignored files and unchanged pre-claim edits within allowed paths do not block verify, the gate or done. Each of them names the files in a bounded warning.
- A failure to list ignored files produces a warning and does not block. Candidate identity, attribution, scope violations and historical replay are unchanged.
- The warning does not claim that the implementation is present in the commit.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern='^051[14]|^claim baseline attributes|^release and reclaim keeps|^done task gate fails closed when the committed tree|^050[68]|^0613-04(75|87|88|96)' src/core/tasks/task.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/progress.md

## Notes

- Operator approved replacing the 0511 refusal with a warning on 2027-01-01. Local work only. Use independent review and a separate lifecycle commit.
