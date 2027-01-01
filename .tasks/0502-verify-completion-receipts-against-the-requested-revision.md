# Task 0502 - Verify completion receipts against the requested revision

State: doing
Owner: codex-0614-fix
Mode: maintenance
Lane: maintenance
Scope: tasks,receipts
Risk: high
Parallel: false
Depends on: 0483
Tags: corrective

## Goal

Keep unfinished work unverified and honor the explicit revision even when a branch is supplied.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/receipt.ts
- src/cli/commands/task.ts
- docs/cli-commands.md

## Files allowed to edit

- src/core/tasks/receipt.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- package.json
- pnpm-lock.yaml
- .github/**

## Steps

1. Reproduce a passing gate before done with an explicit candidate and the conflicting revision and branch case.
2. Require observed completion and consistent candidate, review and required check proof. Resolve the optional branch independently as a same-commit assertion.
3. Test real CLI exports and document the contract. Rebuild dist.

## Acceptance criteria

- An open task cannot verify. Missing or inconsistent proof cannot pass. A completed task still verifies at its candidate and a later unchanged revision.
- Missing or different revisions fail with a branch. Equivalent refs including annotated tags work. Reject conflicting revision aliases.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern='^0613-04(75|87|88|96)|^0502' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/progress.md

## Notes

- Use the pinned handoff in docs/handoff/v0613-corrections.md. Require a separate reviewer. Preserve published release evidence.
