# Task 0507 - Report APK pin differences once in branch comparison

State: doing
Owner: claude-0614-fix
Mode: maintenance
Lane: maintenance
Scope: tasks,comparison
Risk: high
Parallel: false
Depends on: 0506
Tags: corrective

## Goal

Keep a source-wide APK pin difference from marking every shared task as a collision.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/branch-comparison.ts
- docs/cli-commands.md
- docs/guides/branch-policy.md

## Files allowed to edit

- src/core/tasks/branch-comparison.ts
- src/core/tasks/task.test.ts
- docs/cli-commands.md
- docs/guides/branch-policy.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- package.json
- pnpm-lock.yaml
- .github/**

## Steps

1. Reproduce two related refs with equal cards and different declared APK pins. Every shared card is an actionable collision.
2. Report the pin through pinMismatch, the warning and the per-task differing fields. Exclude it from task collision classification. Keep project, contract, state and dependency rules.
3. Document the rule and rebuild dist.

## Acceptance criteria

- Equal cards under different pins are same and not actionable on related or diverged refs. State lag stays ancestry-lag. A divergent contract stays a collision beside a pin difference.
- pinMismatch, its warning and hasActionableCollisions still report the source-wide difference. The output protocol keeps its fields.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern='^0507|^0613-04(74|87|95|97)' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/guides/branch-policy.md
- docs/progress.md

## Notes

- Use the handoff in docs/handoff/v0614-corrections.md. Require a separate reviewer. Keep release/v0.6.14 and published evidence unchanged.
