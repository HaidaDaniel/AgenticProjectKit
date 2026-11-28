# Task 0327 - Add a one-step coordinator workspace prepare that claims the task in the new checkout

State: todo
Owner: none
Mode: maintenance
Lane: workspace-governance
Type: feature
Scope: workspaces,cli,lifecycle,tasks,git,tests,docs
Risk: high
Parallel: false
Depends on: 0326
Tags: workspace-prepare,claim,reservation,crash-consistency,coordinator

## Goal

Let a coordinator turn an unclaimed todo task into a ready managed checkout in one crash-consistent operation, even when the primary checkout is already occupied by another mutable task.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/workspaces/adoption.ts
- src/core/tasks/workflow.ts
- src/cli/commands/workspaces.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts
- src/core/tasks/lifecycle-worktree.test.ts

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/workspaces/adoption.ts
- src/cli/commands/workspaces.ts
- src/cli/command-registry.ts
- src/core/tasks/workflow.ts
- src/core/tasks/claim-recovery.ts
- src/cli/cli.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/audits/workspace-prepare-0327-verification.md
- .tasks/0327-*
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- package.json
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**
- docs/adoption-report.md
- .tasks/0285-document-adopted-repository.md
- docs/reviews/**
- src/core/work/**
- .tasks/0326-*

## Steps

1. Define an explicit one-step coordinator prepare contract that validates the task is todo and unreserved, acquires the shared task reservation before mutation, creates the managed worktree in the canonical primary base, then binds the claim and claim baseline in the new checkout and prints the usable Checkout path.
2. Make the reservation rebind atomic and crash-consistent: a failure after worktree creation but before the claim leaves an actionable intent or recovery record, never two owners, never a duplicate worktree, and never a reservation silently bound to the wrong checkout.
3. Keep workspaces create semantics for already-claimed tasks unchanged and preserve the current same-checkout claim guard, while prepare works when the primary checkout holds another doing or review task.
4. Add fixture tests for success, occupied primary checkout, concurrent prepare, interruption at each phase, already-owned or reserved task, existing workspace, and independent clone; update CLI help, docs/cli-commands.md, and docs/task-system.md.

## Acceptance criteria

- One documented command lets a coordinator prepare a task from any checkout while the primary checkout holds another mutable task, and returns the exact target cwd.
- After success the target checkout owns the task and claim baseline, the shared reservation is bound to the target checkout, and inventory proves the workspace managed.
- Interruption or failure at any phase yields an actionable recoverable state with at most one owner, at most one worktree, and no lost or duplicated baseline; concurrent prepares cannot both win.
- Existing create, claim, and cleanup behavior and unrelated tasks remain unchanged; no PTY, scheduler, or remote execution is introduced.

## Correctness assumptions

- Task Markdown is checkout-local and linked-worktree lifecycle merge already provides foreign-active-task attribution; prepare composes existing claim and workspace primitives instead of adding a second ownership store; the same-checkout mutable claim guard remains in force

## Invariants

- At most one owner exists per task across the shared common store; a failed prepare never leaves a doing task without a reservation or a reservation without an actionable owner; surviving worktrees and journals are never destructively cleaned

## Required evidence

- Durable report docs/audits/workspace-prepare-0327-verification.md with fixture identities and tool versions; positive and interruption matrix; reservation and claim baseline observations; concurrent and occupied-primary cases

## Review questions

- Can concurrent or retried prepare create two worktrees or two owners; does failure after Git worktree add leave a recoverable intent; can prepare bypass the claim baseline or write it in the wrong checkout; does it respect independent clones; can it steal a blocked or review task

## Counterexample searches

- prepare while primary has a doing task; two coordinators race; kill after reservation; kill after worktree add; task becomes owned mid-flight; target branch exists; workspace path exists; task already has a managed workspace; independent clone with the same commit

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"prepare-fixtures","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'prepare|workspace|Workspace|claim' src/cli/cli.test.ts src/core/tasks/lifecycle-worktree.test.ts","evidenceRef":"0327-prepare-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-prepare-0327-verification.md","artifact":"docs/audits/workspace-prepare-0327-verification.md","evidenceRef":"0327-prepare-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md

## Notes

- Avoid unrelated refactors.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
