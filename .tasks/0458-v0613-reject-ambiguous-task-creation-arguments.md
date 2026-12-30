# Task 0458 - v0.6.13 Reject ambiguous task creation arguments

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: tasks,cli,authoring
Risk: high
Parallel: false
Depends on: 0457
Tags: v0613,invariant,public-api

## Goal

Prevent silent loss of required work and scope when a caller repeats flags. The current first-match parser can turn six supplied criteria into one and still return success.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/index.ts
- src/cli/cli.test.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/core/templates/skills/apk-task-author/SKILL.md.hbs

## Files allowed to edit

- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/core/templates/skills/apk-task-author/SKILL.md.hbs
- src/cli/cli.test.ts
- docs/cli-commands.md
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

1. Reproduce repeated steps, acceptance, context, dependency, allowed and forbidden paths, checks and scalar flags in an empty project. Include repeated JSON flags and mixed verification forms in both orders.
2. Validate the entire argument stream before creation. Reject repeated value options, orphan arguments and conflicting CSV and JSON inputs with actionable diagnostics. Preserve documented compatible aliases and valid single flags.
3. Update create help, the authoring template and examples. Prefer one lists-json object and one verification-json array for compound inputs.

## Acceptance criteria

- Every rejected case exits nonzero before writing a card or consuming an ID. No second forbidden path or required check can disappear silently.
- Valid legacy CSV and JSON commands produce their expected ordered fields. Existing templates and a single documented alias still work.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0458-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0458' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0458[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/task-system.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0458 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
