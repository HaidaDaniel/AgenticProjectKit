# Task 0494 - v0.6.13 Keep legacy dependency text readable

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: tasks,compatibility
Risk: high
Parallel: false
Depends on: none
Tags: v0613,corrective

## Goal

Stop one historical card with free-form dependency text from making every task command fail after an upgrade.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/outcomes.ts
- src/core/tasks/index.ts

## Files allowed to edit

- src/core/tasks/outcomes.ts
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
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

1. Reproduce with an archived done card that has `Depends on: 0001 (see notes)` and another with `ext:9`. v0.6.12 runs tasks --all and next-task with exit 0. The current build exits 1 for both with Invalid task file.
2. Keep the v0.6.12 reading of tokens that are not an outcome annotation on done, canceled and archived cards. Preserve their text and contract hash. An active card keeps the ordinary missing-dependency finding.
3. Keep refusing a recognizable but wrong outcome annotation on an active card. Task creation stays strict.
4. Add 0613-0494 tests in both listed test files, including a hash comparison with the v0.6.12 value and a card without annotations.

## Acceptance criteria

- Both reproduction cards leave tasks --all and next-task working and their contract hashes match v0.6.12.
- An unknown or malformed outcome requirement on an active card never becomes an ordinary dependency and cannot be claimed.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0494-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0494' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0494[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0494-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0494' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0494[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/progress.md

## Notes

- Found by the 0492 review of stage eae4adda76b7b1e18b0c74a8cd8183c50fa36fe5. Keep completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
