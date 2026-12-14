# Task 0387 - Resolve pinned legacy scope during merged release attribution

State: doing
Owner: codex-0387-attribution
Mode: maintenance
Lane: implementation
Scope: tasks,attribution
Risk: high
Parallel: false
Depends on: 0386
Tags: none

## Goal

Address the reproduced 0361 attribution refusal only where canonical proof exists. Preserve all bounds and reject unresolved history.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/progress.md
- docs/decisions.md
- src/core/tasks/index.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- dist/core/tasks/index.js
- docs/task-system.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/0221*
- .tasks/0361*
- package.json

## Steps



## Acceptance criteria

- Reproduce both refusals at cb6bec25 and distinguish proof limits from missing evidence
- Recover only an exact hash-pinned legacy competing scope without changing lifecycle authority or historical records
- Exercise overflow and missing or conflicting proof with positive and negative regression controls
- Recheck the unchanged 0361 subject and report any remaining blockers without broadening scope
- Require source and dist parity and independent narrow review

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"attribution","type":"automated","required":true,"environment":"local","profile":"integration","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/core/tasks/lifecycle-worktree.test.ts"}`
- `{"id":"replay","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Compare the two refusals against the unchanged 0361 DAG and check that competing claims and limits still apply.","evidenceRef":"docs/progress.md","summary":"Verify 0361 attribution and epoch replay."}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates



## Notes


