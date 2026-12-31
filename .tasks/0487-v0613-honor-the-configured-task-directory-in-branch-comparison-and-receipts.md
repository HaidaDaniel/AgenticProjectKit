# Task 0487 - v0.6.13 Honor the configured task directory in branch comparison and receipts

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: tasks,cli
Risk: medium
Parallel: false
Depends on: none
Tags: v0613,corrective

## Goal

Make apk tasks compare and apk task receipt check read taskDirectory from the project configuration instead of the hardcoded .tasks path.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/branch-comparison.ts
- src/core/tasks/receipt.ts
- src/cli/commands/tasks.ts
- src/cli/commands/task.ts

## Files allowed to edit

- src/core/tasks/branch-comparison.ts
- src/core/tasks/receipt.ts
- src/cli/commands/tasks.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- docs/releases/**

## Steps

1. Reproduce with taskDirectory set to work/tasks and one committed card. Current compare prints complete with tasks=0 and exits 0; receipt check reports the card as missing.
2. Resolve the task directory from the configuration committed at each compared commit, and at the selected revision for receipts. Validate the path before use.
3. Report a missing or invalid configuration, or a task directory that differs between refs, explicitly. Never turn an unread inventory into a complete result.
4. Add 0613-0487 tests in both listed test files for default, custom, archived and differing directories.

## Acceptance criteria

- Both commands find active and archived cards in a custom task directory. Default .tasks output is unchanged.
- An unread or unresolved inventory yields complete=false and a nonzero exit.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0487-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0487' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0487[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0487-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0487' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0487[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/progress.md

## Notes

- Found by the 2026-12-31 review of stage 707ffb1af67acea130b96284e420d66770a77fbc. Corrective work for v0.6.13; keep the completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
