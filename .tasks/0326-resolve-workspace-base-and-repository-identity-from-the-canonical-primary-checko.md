# Task 0326 - Resolve workspace base and repository identity from the canonical primary checkout

State: todo
Owner: none
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: workspaces,git,lifecycle,cli,tests,docs
Risk: high
Parallel: false
Depends on: none
Tags: workspace-base,canonical-root,safety,repro-first

## Goal

Workspace creation and inventory must use the same canonical primary-checkout root so a workspace created from a linked checkout is proven managed and never appears as an unrelated external directory.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- src/core/workspaces/index.ts
- src/core/workspaces/adoption.ts
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- src/core/tasks/lifecycle-worktree.test.ts

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/workspaces/adoption.ts
- src/cli/commands/workspaces.ts
- src/core/status/index.ts
- src/core/tasks/provenance.ts
- src/cli/cli.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/audits/workspace-canonical-base-0326-verification.md
- .tasks/0326-*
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
- src/core/tasks/workflow.ts
- src/core/work/**

## Steps

1. Add one canonical repository-root resolver based on the shared Git common store and primary worktree rather than the invoking linked checkout, and use it for the workspace base, repository identity, records, status, cleanup, adoption, and inventory.
2. Keep same-checkout behavior and existing records compatible: prove canonical managed workspaces from any checkout, and surface a bounded diagnostic for legacy non-canonical .apk-workspaces directories inside a linked checkout without deleting them.
3. Add two-worktree fixture tests: creation from a linked checkout lands under the primary base and inventory, status, and cleanup agree from both checkouts; a legacy side-checkout workspace is reported actionably; path escapes, foreign worktrees, and independent clones still fail closed.
4. Update docs/task-system.md and docs/cli-commands.md to state the single canonical workspace base and the operator migration path for existing side-checkout workspaces.

## Acceptance criteria

- workspaces create invoked in any linked checkout creates the worktree and record inside the primary checkout's .apk-workspaces base, and inventory, status, and cleanup prove it managed from any checkout of the same common store.
- Repository identity, base containment, record, and marker checks all use the same canonical root; independent clones remain separate coordination domains.
- Legacy workspaces created under a linked checkout's own .apk-workspaces directory are reported with bounded actionable guidance and are never silently deleted or silently treated as canonical.
- Existing single-checkout workflows, managed records, and same-checkout cleanup keep passing.

## Correctness assumptions

- The first porcelain worktree entry identifies the primary worktree for a shared common store; git-common-dir is stable for linked worktrees of one repository; worktrees may be added or removed concurrently

## Invariants

- No workspace path may escape the canonical base or point at a repository root; cleanup never deletes an unproved foreign dirty or ambiguous worktree; a linked checkout and an independent clone remain distinct coordination domains

## Required evidence

- Durable report docs/audits/workspace-canonical-base-0326-verification.md with tested fixture identities and tool versions; two-worktree positive and negative matrix; native Git oracle observations

## Review questions

- Does every operation resolve the same canonical root; can a stale or unreadable registration redirect the base; are legacy side-checkout workspaces preserved and actionable rather than silently reclassified

## Counterexample searches

- create from a linked checkout; inventory from primary and side; linked checkout removed while inventory runs; independent clone with equal SHA; legacy side .apk-workspaces with missing registration; symlinked base; detached and locked worktrees

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"workspace-two-worktree","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'workspace|Workspace' src/cli/cli.test.ts src/core/tasks/lifecycle-worktree.test.ts","evidenceRef":"0326-two-worktree-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-canonical-base-0326-verification.md","artifact":"docs/audits/workspace-canonical-base-0326-verification.md","evidenceRef":"0326-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md

## Notes

- Keep the fix narrow. Reproduction is best-effort, not a forced completion gate.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
