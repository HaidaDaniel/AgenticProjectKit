# Task 0471 - v0.6.13 Record explicit outcomes for completed investigations

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: tasks,outcomes,contracts
Risk: high
Parallel: false
Depends on: 0459
Tags: v0613,provenance,public-api

## Goal

Represent a completed experiment with a negative or inconclusive result without claiming a successful adoption decision.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/completion-format.ts
- src/core/tasks/evidence.ts
- src/core/tasks/task.test.ts
- docs/decisions.md
- src/core/tasks/index.ts
- src/core/tasks/workflow.ts
- src/core/tasks/provenance.ts
- src/cli/commands/task-state.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/core/config/compatibility.ts
- docs/guides/consumer-migration.md
- src/core/tasks/gate.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/outcomes.ts
- src/core/tasks/completion-format.ts
- src/core/tasks/workflow.ts
- src/core/tasks/evidence.ts
- src/core/tasks/provenance.ts
- src/cli/commands/task-state.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/core/config/compatibility.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/guides/consumer-migration.md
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

1. Specify an opt-in outcome vocabulary and a backward-compatible representation for declaring and recording qualified, rejected and inconclusive results. Preserve existing task states. Decide how older readers refuse unsupported conditional work before it can be dispatched.
2. Bind the result to the correct task, contract epoch, reviewed candidate and accepted evidence. Validate it with the completion path and preserve it across inspection, archive and replay. Never infer eligibility from free prose, stdout or done alone.
3. Exercise positive, negative, inconclusive, missing, conflicting and stale outcomes. Include a recorded result on the wrong candidate and an old task without outcome fields.
4. Demonstrate that a pre-feature reader rejects the opt-in format before dispatch while it still accepts ordinary tasks. Record the reader revision and command results. Keep the hosted tests self-contained and repeat the older-reader matrix in 0478.

## Acceptance criteria

- An investigation with no winner can complete honestly. A result cannot substitute for verification or review, change a historical pass, or be silently reassigned.
- Existing unannotated task semantics and hashes are unchanged. Unsupported older writers cannot silently treat conditional prerequisites as unconditional. Document downgrade constraints before enabling the feature.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0471-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0471' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0471[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0471-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0471' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0471[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/guides/consumer-migration.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0471 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
