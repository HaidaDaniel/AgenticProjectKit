# Task 0474 - v0.6.13 Compare task identities across pinned branches

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: branches,inventory,tasks
Risk: high
Parallel: false
Depends on: 0465,0471
Tags: v0613,public-api,provenance

## Goal

Warn before reissuing an ID that is done on a different branch, names another contract, or refers to a different supervised build.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/guides/branch-policy.md
- src/core/collaboration/git.ts
- src/core/repository/lifecycle-sources.ts
- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/commands/tasks.ts
- src/core/workspaces/branch-plan.ts

## Files allowed to edit

- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/command.test.ts
- src/cli/commands/tasks.ts
- src/core/tasks/branch-comparison.ts
- src/core/tasks/inspect.ts
- src/core/collaboration/git.ts
- src/core/workspaces/branch-plan.ts
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- docs/cli-commands.md
- docs/guides/branch-policy.md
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

1. Add opt-in read-only comparison of explicitly selected local refs at expected full commits. Compare the project, branch, base, task ID, contract identity, state, dependencies and declared APK pin. Treat missing objects, shallow history, drift and partial publication as uncertainty.
2. Exercise one branch with a completed handoff and another with a stale todo, an old branch with a different pin, and equal IDs with independent contracts. Separate harmless ancestry lag from actionable collisions.
3. Show the minimal evidence to inspect before assigning work. No automatic fetch, checkout, claim, cancellation, cross-branch ownership transfer or update of the active build.
4. Compare an inventory with more than 128 cards and a nested archive using bounded task reads. Keep the existing knowledge collection limits. Report incomplete coverage when a task scan reaches its own bound.

## Acceptance criteria

- Comparison identifies both sources, differing fields and missing cards without equating an unpublished task with an unused ID. It never claims a remote branch is current.
- Stale input fails reliably. Existing local-only scheduling remains unchanged when the comparison is omitted.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0474-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0474' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0474[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0474-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0474' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0474[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/guides/branch-policy.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0474 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
