# Task 0465 - v0.6.13 Inspect task dependencies policy and context in one process

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: tasks,cli,performance
Risk: high
Parallel: false
Depends on: 0459,0462
Tags: v0613,public-api,invariant

## Goal

Replace a list followed by two or three CLI starts per task with a consistent machine-readable snapshot for queue audits.

## Context files

- AGENTS.md
- docs/task-system.md
- src/cli/commands/task.ts
- src/core/tasks/policy.ts
- src/core/docs/context.ts
- src/core/config/compatibility.ts
- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/commands/tasks.ts
- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- docs/architecture.md

## Files allowed to edit

- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/command.test.ts
- src/cli/commands/tasks.ts
- src/core/tasks/inspect.ts
- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/core/docs/context.ts
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- docs/cli-commands.md
- docs/decisions.md
- docs/task-system.md
- docs/architecture.md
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

1. Provide tasks inspect --all or --ids with --include deps,policy,context and versioned JSON. Support level 3 and filtering to open work. Document ordering, archived dependencies, absent IDs, diagnostics, exit codes and bounded output.
2. Load config and active and archived cards once per invocation. Build both edge directions once. Reuse canonical policy and context logic. Detect partial inventories and concurrent changes rather than mixing generations or presenting incomplete results as ready.
3. Exercise 164 tasks, a 400-plus inventory, duplicate IDs, cycles, blocked and canceled parents, archived prerequisites and missing input. Compare every result to the single-item implementations.

## Acceptance criteria

- A 164-card audit needs one process with one inventory pass. All 328 dependency and policy projections plus chosen context paths match their individual equivalents after defined normalization.
- No parsing of display text, persisted authority cache, claim, session, journal write or index refresh. Existing single-item output stays compatible.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0465-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0465' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0465[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0465-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0465' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0465[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/decisions.md
- docs/task-system.md
- docs/architecture.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0465 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
