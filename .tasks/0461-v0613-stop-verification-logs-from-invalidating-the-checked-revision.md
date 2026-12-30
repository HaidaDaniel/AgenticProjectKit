# Task 0461 - v0.6.13 Stop verification logs from invalidating the checked revision

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: verification,scope,logs
Risk: high
Parallel: false
Depends on: 0459,0460
Tags: v0613,containment,provenance

## Goal

Fix the case where a passing check creates its own output log and verify then reports a scope violation or mixed revision.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/verification-runs.ts
- src/core/tasks/task.test.ts
- src/core/config/paths.ts
- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/cli/commands/task.ts
- docs/guides/verification-timeout-recovery.md
- src/cli/command-registry.ts
- src/cli/command.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/cli/command.test.ts
- src/cli/command-registry.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/verification-runs.ts
- src/cli/commands/task.ts
- src/core/init/operational-paths.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/guides/verification-timeout-recovery.md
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

1. Replay the same one-file task in three disposable Git fixtures with no log, a fresh init log and an older unignored log. Compare command launches, status, evidence, scope, gate and retry.
2. Validate the exact optional output path in plan and execution before spawning checks. Require a contained, untracked, effectively ignored file in Git. Explain the safe remedy and preserve non-Git behavior. Revalidate at use.
3. Keep existing regular-file, link, bounded-output and journal isolation rules. Never exempt all verify paths from scope checks. Verify drift from a real source edit is still reported.

## Acceptance criteria

- No-log and properly ignored logs pass on a clean candidate. Tracked, negated, unignored and aliased destinations fail with zero host launches and no misleading success record.
- A command that changes an unrelated source still blocks. Planning and resume agree with execution. Neither mode adds log paths to the task scope.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0461-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0461' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0461[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0461-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0461' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0461[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/guides/verification-timeout-recovery.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0461 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
