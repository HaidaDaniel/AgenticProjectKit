# Task 0459 - v0.6.13 Check task content through the Markdown round trip

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: tasks,contracts,markdown
Risk: high
Parallel: false
Depends on: 0458
Tags: v0613,invariant,provenance

## Goal

Ensure task creation cannot publish a syntactically valid contract with different meaning from its normalized input.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/task.test.ts
- src/core/backlog/promote.ts
- src/core/tasks/index.ts
- src/cli/commands/task.ts
- src/core/backlog/promote.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/cli/commands/task.ts
- src/core/backlog/promote.ts
- src/core/tasks/task.test.ts
- src/core/backlog/promote.test.ts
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

1. Compare effective author input after defaults and required package checks with the parsed render before exclusive publication. Cover every list, correctness field, dependency and structured check including order and multiplicity.
2. Reproduce a two-line step becoming two steps and a comma inside a JSON scope entry becoming two entries. Preserve unambiguous prose and Unicode. Fail before publication with a field-specific error for values the existing grammar cannot represent.
3. Exercise both direct creation and backlog promotion. Document representable values and canonical normalization. Keep all historic bytes, hashes and evidence valid.

## Acceptance criteria

- Tests assert create and reread equality or an explicit refusal with no card, orphan backlink or mutated backlog. Include empty entries, quotes, CRLF, marker-like text, legacy CSV, mixed scripts and a comma inside a filename.
- An unchanged old task parses to the same contract identity before and after this patch. A rejected creation leaves the next ID free.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0459-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0459' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0459[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0459-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0459' src/core/backlog/promote.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0459[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0459 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
