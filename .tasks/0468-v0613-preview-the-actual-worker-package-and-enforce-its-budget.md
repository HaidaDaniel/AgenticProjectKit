# Task 0468 - v0.6.13 Preview the actual worker package and enforce its budget

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: work,context,budget,cli
Risk: high
Parallel: false
Depends on: 0466,0467
Tags: v0613,worker,public-api

## Goal

Allow a coordinator to see the actual worker inputs and cost before claiming a task. Eliminate unexplained differences between a budgeted prompt and level-3 work.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/work/session.ts
- src/core/tasks/workflow.ts
- src/core/docs/context.ts
- src/core/docs/prompt.ts
- docs/guides/constrained-local-execution.md
- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/commands/work.ts
- src/core/work/index.ts
- src/core/work/contract.ts
- src/core/docs/context.test.ts
- docs/context-system.md

## Files allowed to edit

- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/command.test.ts
- src/cli/commands/work.ts
- src/core/work/index.ts
- src/core/work/contract.ts
- src/core/docs/context.ts
- src/core/docs/prompt.ts
- src/core/tasks/workflow.ts
- src/core/tasks/inspect.ts
- src/api/v1.ts
- src/cli/cli.test.ts
- src/core/docs/context.test.ts
- docs/cli-commands.md
- docs/decisions.md
- docs/context-system.md
- docs/api-v1.md
- docs/guides/constrained-local-execution.md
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

1. Implement work preview with task, target, role, level, budget and JSON. Expose the same projection through the supported API. Resolve required paths, dependencies, governance docs, optional reads and write-only outputs using the same builder as work.
2. Support an explicit budget on real issuance. Return per-file units, totals, reasons and an input identity. Recheck changed task, baseline, config, files and owner before effects. Account for the planned state transition. Explain over-budget required inputs before claim.
3. Test the additional 45679-byte decisions file, absent new outputs, repeated paths, role changes and stale previews. Verify a successful preview can be compared with the actual packet without supplying an active run or fabricating authority.
4. Change a required input between the initial projection and auto-claim. Recheck the budget and input identity under the task lock before reserving the task. Test already-owned issuance separately before publishing a session.

## Acceptance criteria

- The extra file costs exactly 11420 estimated units when newly required. Preview and issuance agree on the same inputs. Explicit insufficient budget never drops required context or starts work.
- Preview creates no claim, reservation, run, session or journal. Legacy unbudgeted issuance and worker-v1 result handling remain compatible.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0468-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0468' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0468[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0468-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0468' src/core/docs/context.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0468[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/decisions.md
- docs/context-system.md
- docs/api-v1.md
- docs/guides/constrained-local-execution.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0468 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
