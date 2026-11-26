# Task 0307 - Prevent destructive rollback during APK workspace creation

State: done
Owner: opencode-corrective-impl
Mode: maintenance
Lane: workspace-governance
Type: security
Scope: workspaces,git,tests,docs
Risk: critical
Parallel: false
Depends on: none
Tags: security,containment,provenance

## Goal

Workspace creation can force-remove a populated checkout and delete the sole ref to a new commit after ownership publication fails. Git errors can also leave unreported partial state.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/context-system.md
- docs/decisions.md
- docs/task-system.md
- docs/audits/2026-11-23-v0.6.1-workspace-governance.md
- docs/audits/2026-11-23-v0.6.1-workspace-governance-tasks.md
- src/core/workspaces/index.ts
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/workspaces/**
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/execution-profiles.md
- docs/audits/workspace-0307-verification.md
- .tasks/0307-*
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

## Steps

1. Publish an exclusive contained creation intent before invoking Git and bind exact task, expected branch, initial SHA and destination under the invoking authority.
2. Verify resolved destination and linked Git administration against the expected common directory before an exclusive marker write. Reject unexpected symlinks and file types and keep record publication atomic.
3. Reconcile native add/checkout failures and receipt/marker failures with a bounded diagnostic showing surviving intent, registration, branch and path. A dead local lock is separate from transaction state.
4. Implement idempotent inspection and resume guidance for exact surviving state. Expose unresolved intent to the future inventory without depending on an inventory rewrite.

## Acceptance criteria

- Failure and recovery never invoke forced worktree removal, branch deletion, global prune or an implicit reset. Preserve tracked, ignored, untracked and newly committed data even after a failing checkout hook.
- Test pre-add failure, successful add with failing hook, kill while Git finishes, failure before and after marker publication, EACCES, stale/foreign-host lock and duplicate intent. Show safe retry when nothing materialized and safe refusal on ambiguity.
- Test reused branch, branch movement, path replacement, admin directory/marker mismatch, symlinked ancestor/base/destination, traversal and the valid missing-base case. Existing Git refs, independent clones and unrelated admin bytes survive.

## Correctness assumptions

- Native Git is authoritative about registration and content observations within its supported inspection boundary.

## Invariants

- Failed preparation never destroys data or refs created by the user or agent
- Only verified workspace administrative state receives an APK ownership marker
- Crash recovery converges without changing existing Git history

## Required evidence

- Durable report docs/audits/workspace-0307-verification.md with tested fixture and implementation snapshot identities and tool versions. Include the positive and negative fixture matrix, native Git oracle and downstream compatibility observations. Bind the final committed candidate SHA in canonical verification and review evidence.

## Review questions

- Does every failure or interrupted state preserve data and report uncertainty?
- Do tests prove both allowed and refused behavior against native Git with current candidate evidence?
- Do older APK records and downstream Git topology keep their intended meaning?

## Counterexample searches

- A hook creates tracked or ignored content and a unique commit before record persistence fails / Git add itself returns a failure after registration / a new checkout occupies the failed path before retry

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"fixture-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'workspace create|workspace creation' src/cli/cli.test.ts","evidenceRef":"0307-workspace-fixture-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-0307-verification.md","artifact":"docs/audits/workspace-0307-verification.md","evidenceRef":"0307-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/execution-profiles.md

## Notes

- Use disposable downstream-style sibling and nested worktrees. Legacy unmarked registrations remain preserved and no historical provenance is synthesized.
- Independent reviewer identity must differ from the implementation owner. Review the committed candidate and current evidence before gate and done.
- Preserve all unrelated work and operational state. All destructive and interruption checks run only in newly disposable Git fixtures.
