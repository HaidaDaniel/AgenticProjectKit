# Task 0485 - Fix 0470 diagnostic snapshot and verification regressions

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: tasks,diagnostics,verification
Risk: medium
Parallel: false
Depends on: none
Tags: none

## Goal

Fix 0470 diagnostic snapshot and verification regressions

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/diagnostics.ts
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- src/core/tasks/diagnostics.ts
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/progress.md
- dist/**

## Files forbidden to edit

- .tasks/**
- .agentic/**
- package.json
- pnpm-lock.yaml
- .github/**

## Steps

1. Reproduce and fix snapshot config failure and verifyTask after-capture regression; add named 0613-0485 regression; run focused tests
2. static checks
3. build and canonical verification.

## Acceptance criteria

- Diagnostic snapshots handle GIT_CONFIG_NOSYSTEM=1 and verifyTask preserves file-only candidate identity; named regressions pass; quality:static passes; committed dist current.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0485-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern=\"^0613-0485\" src/core/tasks/task.test.ts >\"$t\" && grep -Eq \"^ok [0-9]+ - 0613-0485[^#]*$\" \"$t\""}`
- `{"id":"focused","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern=\"verifyTask supports file-only checks|CLI refuses a merged epoch\" src/core/tasks/task.test.ts src/cli/cli.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/progress.md

## Notes

- Scoped corrective task authorized by operator to fix 0470 regressions before repeating 0480 freeze.
