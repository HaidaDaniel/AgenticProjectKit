# Task 0428 - Resolve repository branch plans and enforce mutation policy

State: review
Owner: apk-policy-428
Mode: maintenance
Lane: consolidation
Scope: workspaces,policy,ownership
Risk: high
Parallel: true
Depends on: 0426,0427
Tags: containment,invariant,public-api

## Goal

Make deterministic branch choice and guarded execution available to every repository without an external coordinator.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/config/schema.ts
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/workflow.ts
- src/core/work/index.ts
- src/cli/commands/workspaces.ts
- docs/architecture.md

## Files allowed to edit

- src/core/config/types.ts
- src/core/config/schema.ts
- src/core/config/schema.test.ts
- src/core/workspaces/**
- src/core/tasks/workflow.ts
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/work/index.ts
- src/cli/commands/workspaces.ts
- src/cli/commands/work.ts
- src/cli/commands/task-state.ts
- src/cli/command-registry.ts
- src/cli/index.ts
- src/cli/cli.test.ts
- src/cli/command.test.ts
- docs/cli-commands.md
- docs/decisions.md
- docs/architecture.md
- docs/task-system.md
- docs/guides/branch-policy.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Validate optional policy roles, conventions, scoped exceptions and off/warn/enforce. Share a read-only versioned plan across CLI and consumers. Resolve intent, current ref, named local base, SHA, proposed branch, target, reasons, exceptions and next step.
2. Derive bounded ASCII names from exact wide IDs and titles. Check ref validity, folded and prefix collisions across heads, reservations, registrations, records and intents. Persist and reuse plan through retry despite title or actor changes.
3. Revalidate policy, planned SHA and free committed contract at base and checkout under existing locks before effects. Apply to create/prepare, direct claim and mutable work issuance. Retain existing workspaces, recovery, review and exclusions. Refuse stale observed plans.

## Acceptance criteria

- Exercise no-policy behavior, custom stable/integration refs, detached and stale refs, absent stage, direct protected writes, collisions and missing or dirty contracts. No fetch, claim, reservation, worktree or perf write during preview.
- Cover two parallel tasks and same-task races, changed policy/base, preexisting records, interrupted creation and cleanup. No renames, destructive action or automatic switch of profile.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"branch","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'branch policy|branch plan|branchPolicy|workspaces plan|command-handler help options' src/core/config/schema.test.ts src/core/tasks/task.test.ts src/cli/command.test.ts src/cli/cli.test.ts","evidenceRef":"docs/cli-commands.md"}`
- `{"id":"workflow","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern 'prepareWorkspace|prepare workspace|workspaces prepare|branch policy|branch plan' src/core/tasks/lifecycle-worktree.test.ts","evidenceRef":"docs/cli-commands.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/cli-commands.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/cli-commands.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/decisions.md
- docs/architecture.md
- docs/task-system.md
- docs/guides/branch-policy.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
