# Task 0326 - Resolve workspace base and repository identity from the canonical primary checkout

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: workspaces,git,lifecycle,cli,tests,docs,governance
Risk: high
Parallel: false
Depends on: 0330,0331
Tags: workspace-base,canonical-root,safety,repro-first,primary-checkout

## Goal

Resolve one canonical primary-checkout root, workspace base, record store, repository identity and mutation lock from the shared Git common store, and use them for creation, inventory, status, adoption, cleanup and reservations. A workspace created from any linked checkout of the same common store is proved managed from every checkout; bare or separate-git-dir layouts fail closed instead of guessing. Legacy side-checkout workspaces are preserved and reported, never silently reclassified or deleted.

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
- src/core/workspaces/adoption.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/common-lock.ts
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/status/index.ts
- src/core/tasks/provenance.ts
- src/core/repository/lifecycle-sources.ts
- src/core/tasks/task.test.ts
- src/core/config/mutation-boundary.test.ts

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/workspaces/adoption.ts
- src/core/workspaces/reservations.ts
- src/cli/commands/workspaces.ts
- src/core/status/index.ts
- src/core/tasks/provenance.ts
- src/core/repository/lifecycle-sources.ts
- src/cli/cli.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/config/mutation-boundary.test.ts
- src/core/tasks/task.test.ts
- scripts/workspace-canonical-base-report.mjs
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/audits/workspace-canonical-base-0326-verification.md
- docs/progress.md
- .tasks/0326-*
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
- src/core/tasks/workflow.ts
- src/core/work/**
- .tasks/0327-*
- .tasks/0328-*

## Steps

1. Define one canonical repository-root resolver from the shared Git common store and the native worktree registrations, and pin the repository identity as `repository:${sha256(normalizePathCase(realpath(canonical primary checkout path)))}` so existing primary-checkout records stay valid. Legacy checkout-local records whose `repositoryId` hashed a linked checkout remain readable as legacy side-checkout records and are never rewritten automatically. In a conventional repository the primary checkout is the non-bare, non-prunable registered worktree whose path contains the invoking checkout's common store; do not treat the first porcelain entry as universally primary. If the primary checkout cannot be proven (bare repository, separate-git-dir, ambiguous or unreadable registrations), fail closed with an actionable `unsupported-layout` diagnostic and never use the Git administration directory as a workspace base.
2. Define the canonical workspace record store as the primary checkout's contained `.agentic/workspaces` directory, with one common-scope workspace mutation lock, and use them for create, inventory, status, adoption, cleanup and intent reconciliation. Keep compatibility with existing records: read legacy checkout-local records read-only, report them as legacy side-checkout workspaces with bounded migration guidance, and never silently treat them as canonical or cleanup-eligible.
3. Enforce one managed workspace per task across the common store, including concurrent creation from two checkouts. Serialize create/adopt/cleanup/intent reconciliation with the canonical workspace mutation lock and re-read the canonical records after locking. Use one documented order: canonical workspace mutation lock first, then the shared task coordination lock, then the task reservation, then the checkout-local task mutation lock; never acquire the workspace lock while holding the shared task lock.
4. Define cross-checkout branch-reservation release: cleanup invoked from any checkout either releases the branch reservation with the canonical owner/checkout identity or fails closed with a bounded diagnostic; never leave a silently wedged branch reservation.
5. Define authoritative lifecycle/baseline semantics: creation and cleanup resolve the task Markdown and claim baseline from an explicitly named checkout, and `--baseline HEAD` is resolved in a documented checkout (the invoking checkout unless the operator supplies an explicit ref).
6. Add two-worktree and native-Git fixture tests for create/status/inventory/cleanup from primary, linked, managed workspace and a third linked checkout; duplicate and concurrent create; legacy side-checkout records; separate-git-dir and bare fail-closed; symlinked base; missing/unreadable primary; linked deleted mid-inventory. Update the canonical-base docs and record native Git oracle observations.

## Acceptance criteria

- `workspaces create` invoked in any linked checkout creates the worktree under the canonical primary checkout's `.apk-workspaces` base and writes the record to the canonical record store; inventory, status and cleanup prove it managed from every checkout of the same common store, including from the managed workspace itself.
- Repository identity, base containment, record, marker and lock checks all use the same canonical root; independent clones remain separate coordination domains; bare and separate-git-dir layouts fail closed with an actionable diagnostic and never place the base inside the Git administration directory.
- At most one managed workspace exists per task across the common store, including under concurrent creation from two checkouts.
- The canonical workspace mutation lock is acquired first and is never acquired while holding the shared task coordination lock; create, adoption, cleanup and intent reconciliation use the same order.
- Repository identity is `repository:${sha256(normalizePathCase(realpath(canonical primary path)))}`; existing primary records keep that identity and legacy linked-checkout records remain read-only.
- Legacy workspaces created under a linked checkout's own `.apk-workspaces` directory are reported with bounded actionable migration guidance and are never silently deleted, reclassified as canonical, or made cleanup-eligible.
- Cross-checkout cleanup releases the branch reservation or fails closed with a bounded diagnostic; it never silently leaves the reservation.
- Existing single-checkout workflows, managed records, adoption, status and same-checkout cleanup keep passing.

## Correctness assumptions

- `git worktree list --porcelain` is a native oracle for registrations, but the first entry is not universally the user's primary checkout; bare and separate-git-dir layouts require an explicit fail-closed path.
- The shared Git common store (`git rev-parse --path-format=absolute --git-common-dir`) is stable across linked worktrees and is the correct identity for "same repository" coordination.
- Workspace records are APK-owned operational state; the canonical record store may be the primary checkout's `.agentic/workspaces` and must be read/written with containment and a common-scope lock.
- Existing checkout-local records and side-checkout `.apk-workspaces` data are operator-owned history and must be preserved even when they cannot be migrated automatically.

## Invariants

- Same common store implies the same canonical primary root, repository identity and workspace record view from every checkout, including the managed workspace.
- No workspace path may escape the canonical `.apk-workspaces` base, point at a repository root, or use the Git administration directory as its base.
- One managed workspace per task across the common store; concurrent creation cannot produce two.
- Legacy side-checkout workspaces are preserved, bounded-reported and not cleanup-eligible until explicit migration.
- Cleanup never deletes an unproved, foreign, dirty or ambiguous worktree; it never prunes unrelated registrations or deletes branches.

## Required evidence

- Durable report `docs/audits/workspace-canonical-base-0326-verification.md` with tested fixture identities and tool versions; the two-worktree positive and negative matrix; separate-git-dir and bare fail-closed observations; legacy side-checkout preservation; native `git worktree list` oracle output; and concurrent/duplicate create results.

## Review questions

- Does every operation resolve the same canonical root and record store; can a stale or unreadable registration redirect the base; are bare and separate-git-dir layouts fail-closed; are legacy side-checkout workspaces preserved and actionable rather than silently reclassified; can two checkouts create two workspaces for one task.

## Counterexample searches

- Create from a linked checkout; inventory/status/cleanup from primary, linked and the managed workspace; duplicate and concurrent create; separate-git-dir and bare layouts; legacy side `.apk-workspaces` with missing registration; symlinked base; detached, locked, prunable and damaged worktrees; linked checkout deleted during inventory; independent clone with equal SHA.

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/workspace-canonical-base-report.mjs","artifact":"docs/audits/workspace-canonical-base-0326-verification.md","evidenceRef":"0326-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/architecture.md
- docs/progress.md

## Notes

- Follow-up to the independent P1 audit. Keep the fix narrow; do not implement coordinator prepare (0327) or generated-policy changes (0328) here.
- The durable-evidence command must run the matrix and write the declared artifact in one host command; the implementer adds `scripts/workspace-canonical-base-report.mjs`.
- Select runnable host-repository checks with `--verification-json`; do not repeat the full suite through overlapping aggregates.
