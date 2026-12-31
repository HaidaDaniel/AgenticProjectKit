# Task 0499 - v0.6.13 Finish legacy dependency text compatibility

State: canceled
Owner: none
Mode: maintenance
Lane: maintenance
Scope: tasks,compatibility
Risk: high
Parallel: false
Depends on: 0494,0498
Tags: v0613,corrective

## Goal

Close the part of review finding F1 that remains after 0494, so upgrading from v0.6.12 never disables task commands because of legacy dependency text.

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
- docs/guides/consumer-migration.md
- docs/research/v0613-performance.json
- docs/research/v0613-performance.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- docs/releases/**

## Steps

1. Reproduce two cases where v0.6.12 runs tasks --all and next-task with exit 0 and stage b309ba8 exits 1 with Invalid task file. First, a done, canceled or archived card with `Depends on: jira:ABC-12`. Second, a todo or doing card with `0001 (see notes)`, `ext:9` or `a:b:c`.
2. On done, canceled and archived cards, keep every token other than a valid outcome annotation as v0.6.12 text with its contract hash. Valid annotations keep their current meaning.
3. On active cards, read tokens that do not look like an outcome annotation as ordinary dependency text. They behave as an ordinary missing dependency does in v0.6.12: lint reports dependency-missing and next-task skips the card. An explicit claim keeps its existing behavior. Other cards stay usable.
4. Keep refusing a token such as `0001:maybe` on an active card, including any text after a numeric task id and a colon. A word after a colon cannot be told apart from a mistyped outcome, so `jira:ABC-12` stays refused there too. Name this case and its remedy in the migration guide. Task creation stays strict.
5. Update the existing 0613-0494 assertions that expect the old refusal. Add 0613-0499 tests in both listed test files for every case above, with hashes compared to v0.6.12.
6. Rebuild dist and commit it. Then rerun the benchmark on Node 22.24.0 and pnpm 12.31.0 and replace the tracked report and its prose numbers, because the dist hash changes.

## Acceptance criteria

- All reproduction cards leave tasks --all and next-task working, and their contract hashes match v0.6.12.
- next-task never selects an active card with an unresolved legacy token. An unknown outcome requirement on an active card never becomes an ordinary dependency.
- The tracked benchmark hash equals the committed dist and every number in its document matches the JSON report.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0499-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0499' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0499[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0499-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0499' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0499[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"comparison","type":"automated","required":true,"environment":"local","profile":"deterministic","evidenceType":"benchmark","command":"node scripts/benchmarks/v0613.mjs --prior-ref v0.6.12 --compare docs/research/v0613-performance.json --output tmp/apk/v0613-paired.json","evidenceRef":"docs/research/v0613-performance.json"}`
- `{"id":"suite","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/guides/consumer-migration.md
- docs/research/v0613-performance.md
- docs/progress.md

## Notes

- Found by the 0492 review of stage b309ba82aecb38b866204a7755615634f043b2ab. Keep the completed 0494 card and its evidence unchanged.
- Amended on 2026-12-31 before review: the first text required claim and prepare to refuse unresolved legacy tokens. v0.6.12 allows an explicit claim beside an ordinary missing dependency, and changing that for every project is outside this task.
- Require review by an agent that did not implement the change.
- cancel: Files were edited while the task was released for a contract amendment, so completion ownership cannot be proven. Task 0500 replaces it.
