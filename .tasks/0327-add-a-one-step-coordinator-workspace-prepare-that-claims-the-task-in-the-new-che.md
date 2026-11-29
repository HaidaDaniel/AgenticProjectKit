# Task 0327 - Add a one-step coordinator workspace prepare that claims the task in the new checkout

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: feature
Scope: workspaces,cli,lifecycle,tasks,git,tests,docs
Risk: high
Parallel: false
Depends on: 0326,0330,0331
Tags: workspace-prepare,claim,reservation,crash-consistency,coordinator

## Goal

Let a coordinator turn an unclaimed todo task into a ready managed checkout in one crash-consistent operation from any checkout, using the canonical primary base and the shared coordination lock. The primary checkout may continue to hold another mutable task when that state is uncommitted; a mutably owned task committed in the pinned snapshot is a separate, explicitly detected condition. Prepare must never create two owners or two worktrees.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/audits/2026-11-28-p1-corrective-sprint.md
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/workflow.ts
- src/core/tasks/common-lock.ts
- src/core/tasks/lock.ts
- src/cli/commands/workspaces.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/config/mutation-boundary.test.ts

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/cli/commands/workspaces.ts
- src/cli/command-registry.ts
- src/core/tasks/workflow.ts
- src/core/tasks/common-lock.ts
- src/core/tasks/lock.ts
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/config/mutation-boundary.test.ts
- scripts/workspace-prepare-0327-report.mjs
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/audits/workspace-prepare-0327-verification.md
- docs/progress.md
- .tasks/0327-*
- dist/**

## Files forbidden to edit

- .agentic/** (no tracked edits; runtime writes to ignored APK state are expected)
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- package.json
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**
- docs/adoption-report.md
- docs/reviews/**
- src/core/work/**
- .tasks/0326-*
- .tasks/0328-*

## Steps

1. Define an explicit prepare pipeline and one lock order. Acquire the canonical workspace mutation lock first, then the shared task coordination lock; validate the todo/unreserved (or own interrupted) task; reserve the logical task in the coordinator checkout; create the managed worktree from an explicitly pinned commit in the canonical primary base; atomically rebind the reservation to the new checkout; publish the claim and claim baseline in the target checkout; publish the workspace marker/record; clear the durable prepare intent. Re-read the task, reservation and target snapshot after acquiring both locks. The documented order is: canonical workspace mutation lock, shared task coordination lock, task reservation, checkout-local task mutation lock. Do not call `workspaces create` or `cleanup` while holding the shared task lock in the opposite order; those commands must use the same workspace-lock-first order after 0326.
2. Validate the pinned snapshot explicitly. The target task contract must exist at the pinned commit; no other mutably owned task may be committed in that snapshot. Distinguish a foreign/other-owner reservation or foreign workspace (fail closed with a named diagnostic) from the coordinator's own interrupted prepare intent, same-owner orphan reservation and existing workspace (resume/adopt, never duplicate). Distinguish committed occupancy from an uncommitted active task in the coordinator checkout, which prepare may coexist with.
3. Make retry idempotent and recoverable. Use deterministic task-derived identity where needed; preflight target branch/path collisions; publish a durable prepare intent with phases before mutation; resume an interrupted prepare by adopting the existing worktree rather than creating a second; define recovery for failure after worktree add, after rebind, after claim, and after record publication. Never leave two owners, two worktrees, an orphan reservation or a lost/duplicated claim baseline.
4. Add a fault-injection seam (env- or callback-controlled crash points) so tests can stop at each phase deterministically. Add fixtures for success, occupied committed snapshot, occupied uncommitted primary, concurrent prepare, both interruption orders, foreign/other-owner reservation or workspace, another owner's claim, blocked/review tasks, existing path/branch, the coordinator's own interrupted intent/orphan reservation/prepared workspace, independent clone, and retry.
5. Keep `workspaces create` semantics for already-claimed tasks unchanged, reuse the atomic reservation rebind and shared lock rather than adding a second ownership store, and preserve the same-checkout mutable claim guard. Prepare must compose lower-level primitives that do not reacquire the shared task coordination lock; do not call `claimTask` or `createWorkspace` while holding it. If a reentrant seam is unavoidable, define and test it explicitly.
6. Update CLI help, `docs/cli-commands.md` and `docs/task-system.md`; add a report script that runs the prepare matrix and writes the declared durable evidence.

## Acceptance criteria

- One documented command prepares a task from any checkout and returns the exact target cwd; it succeeds while the coordinator checkout holds an uncommitted mutable task and fails closed, naming the blocker, when the pinned snapshot contains a committed mutable task.
- After success the target checkout owns the task and claim baseline, the shared reservation is bound to the target checkout, and the canonical inventory proves the workspace managed.
- Interruption or failure at any phase yields an actionable recoverable intent with at most one owner, at most one worktree and no lost or duplicated baseline; concurrent prepares cannot both win; retry adopts the same worktree.
- A foreign/other-owner reservation or workspace, already-claimed by another owner, blocked or review task, or foreign existing branch fails closed with a named diagnostic; the coordinator's own interrupted prepare intent, same-owner orphan reservation and existing prepared workspace resume or adopt without a duplicate. Independent clones remain separate domains.
- Existing create, claim, release, review and cleanup behavior remains compatible; no scheduler, PTY, remote execution or second ownership store is introduced.

## Correctness assumptions

- Task Markdown is checkout-local; linked-worktree lifecycle merge provides visibility and attribution, not ownership. The shared reservation plus the shared coordination lock remain the ownership authority.
- "Occupied primary" means an uncommitted doing/review task in the coordinator checkout; a committed doing/review task in the pinned snapshot blocks the target claim and must be detected before mutation.
- Prepare composes the implemented common lock, atomic reservation rebind, workspace creation and claim primitives; it does not add a parallel ownership ledger.
- A durable prepare intent is advisory recovery state and never overrides the reservation or the task file.
- Same-owner orphan reservations and prepare intents from an interrupted prepare may be resumed; a different owner, a foreign workspace, or a changed task state fails closed.

## Invariants

- At most one owner exists per task across the shared common store; a failed prepare never leaves a doing task without a reservation or a reservation without an actionable owner.
- At most one worktree/record exists per prepared task; retry adopts rather than duplicates.
- A committed mutable task in the pinned snapshot cannot be silently overridden; independent clones are separate coordination domains.
- Surviving worktrees, branches and journals are never destructively cleaned; owner/checkout fencing is never weakened.

## Required evidence

- Durable report `docs/audits/workspace-prepare-0327-verification.md` with fixture identities and tool versions; success, committed/uncommitted occupancy, concurrent and phase-interruption matrices; reservation/claim-baseline observations; retry/idempotency and independent-clone results.

## Review questions

- Can concurrent or retried prepare create two worktrees or two owners; does failure after `git worktree add` leave a recoverable intent; can prepare bypass the claim baseline or write it in the wrong checkout; does it respect committed occupancy and independent clones; can it steal blocked or review tasks.

## Counterexample searches

- Prepare while the primary has an uncommitted doing task; prepare while the pinned snapshot has a committed doing task; two coordinators race; kill after reservation, after worktree add, after rebind, after claim baseline, after task state, after record; task becomes owned mid-flight; target branch/path exists; task already has a managed workspace; independent clone with the same commit; retry after each interruption.

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/workspace-prepare-0327-report.mjs","artifact":"docs/audits/workspace-prepare-0327-verification.md","evidenceRef":"0327-prepare-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md
- docs/architecture.md

## Notes

- Follow-up to the independent P1 audit and the implemented shared-lock/rebind primitives (0330/0331). Avoid unrelated refactors.
- The durable-evidence command must run the prepare matrix and write the declared artifact in one host command; the implementer adds `scripts/workspace-prepare-0327-report.mjs`.
- Do not implement 0326 or 0328 behavior here; stop at the prepare command and its recovery.
