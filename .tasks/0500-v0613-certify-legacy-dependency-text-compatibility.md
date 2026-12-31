# Task 0500 - v0.6.13 Certify legacy dependency text compatibility

State: done
Owner: claude-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: tasks,compatibility
Risk: high
Parallel: false
Depends on: 0494,0498
Tags: v0613,corrective

## Goal

Certify the legacy dependency text correction from canceled task 0499 with clean ownership history and close its documentation gaps.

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

1. Keep the source, tests, dist and benchmark committed under 0499 in a51cd92 and 6ce37de. That task was canceled because its owner edited files while it was released, so its completion ownership cannot be proven.
2. Name every refused form in the migration guide, including any text after a numeric task id and a colon, and say how to find the invalid card.
3. Link the parser description in docs/task-system.md to the legacy dependency text section.
4. Run every check below on the committed candidate and review the complete range from 5ccee8d090adc2c5c505f4795f40402c8fada0e0. A source change requires a new benchmark on Node 22.24.0 and pnpm 12.31.0.

## Acceptance criteria

- A done, canceled or archived card with `jira:ABC-12`, and a todo or doing card with `0001 (see notes)`, `ext:9` or `a:b:c`, leave tasks --all and next-task working, with contract hashes equal to v0.6.12.
- next-task never selects an active card with an unresolved legacy token. On an active card, text after a numeric task id and a colon is refused unless it is a valid outcome.
- The guides name what is refused and how to correct it. The tracked benchmark hash equals the committed dist.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0500-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0499' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0499[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0500-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0499' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0499[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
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

- Replaces canceled task 0499. Its journal and commits stay unchanged.
- Accepted limit: a punctuated typo on a hand-written non-numeric id, such as `T-1:qualfied.`, is read as an ordinary missing dependency. APK creates only numeric ids and lint reports an error.
- Require review by an agent that did not implement the change.
