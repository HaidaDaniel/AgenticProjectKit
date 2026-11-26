# Task 0310 - Reserve and claim APK parallel tasks in their managed worktrees

State: done
Owner: opencode-corrective-impl
Mode: maintenance
Lane: workspace-governance
Type: feature
Scope: workspaces,git,tests,docs
Risk: high
Parallel: false
Depends on: 0307,0308,0309,0312,0313
Tags: provenance,worker,invariant

## Goal

Current checkout-local ownership lets a creator claim in one checkout but write or claim the same logical task again in another. Workspace IDs do not equal candidate or runtime identity.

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

- src/cli/command-registry.ts
- docs/cli-commands.md
- src/core/config/mutation-boundary.test.ts
- src/core/workspaces/**
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- src/core/tasks/workflow.ts
- src/core/work/index.ts
- src/core/work/session.ts
- src/core/exporters/index.ts
- AGENTS.md
- docs/decisions.md
- docs/task-system.md
- docs/execution-profiles.md
- docs/audits/workspace-0310-verification.md
- .tasks/0310-*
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

1. Use common-Git task and ref reservations by exact authority with a documented common-reservation-before-checkout-task lock order. Create from a pinned SHA and use the existing target-checkout claim and baseline workflow. Coordinate ordinary claim with any managed reservation in the same Git scope.
2. Default new managed paths to the primary base plus safe task-id/agent-id name and retain stable opaque IDs. Preserve existing worktrees and low-friction single-checkout use.
3. Bind worker role, task, owner, resource, run and target location according to the canonical role contract. Link proof to cleanup without copying baseline, sessions, evidence or review journals across checkouts.
4. Update neutral policy and generated instructions using supported renderers. Document release, resume, verify, independent review and exact candidate/lifecycle integration handoff with preserved evidence.

## Acceptance criteria

- Same-task concurrent claims across linked checkouts result in one authorized owner, distinct tasks succeed, and a competing legacy or raw checkout cannot acquire the scoped APK claim. Distinct clones are explicitly separate coordination domains.
- Test wrong role/owner/location, unreadable or interrupted reservation/claim, committed and uncommitted task bookkeeping, custom task directories, cwd/branch disagreement, target issue/verify/review and an exact detached review sibling. Existing candidate freshness and gate semantics remain intact.
- Compare verified candidate and lifecycle SHAs against explicit integration target and keep a changed integration candidate subject to its own required checks. Recovery preserves reservations and evidence until ownership is resolved.

## Correctness assumptions

- Native Git is authoritative about registration and content observations within its supported inspection boundary.

## Invariants

- Claim baseline is created in the owning checkout
- Git common identity does not replace existing candidate or worktree evidence identity
- Policy governs APK calls without purporting to constrain arbitrary Git or OS writes

## Required evidence

- Durable report docs/audits/workspace-0310-verification.md with tested fixture and implementation snapshot identities and tool versions. Include the positive and negative fixture matrix, native Git oracle and downstream compatibility observations. Bind the final committed candidate SHA in canonical verification and review evidence.

## Review questions

- Does every failure or interrupted state preserve data and report uncertainty?
- Do tests prove both allowed and refused behavior against native Git with current candidate evidence?
- Do older APK records and downstream Git topology keep their intended meaning?

## Counterexample searches

- Two checkouts race for the same task / an independent reviewer is registered in a different worktree at the same SHA / an issued session belongs to a different owner or location / restart after target creation before claim

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"fixture-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'workspace claim|workspace run|CLI work rejects another mutable' src/cli/cli.test.ts","evidenceRef":"0310-workspace-fixture-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-0310-verification.md","artifact":"docs/audits/workspace-0310-verification.md","evidenceRef":"0310-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`
- `{"id":"generated-instructions","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"sync-check"}`

## Documentation updates

- docs/cli-commands.md
- docs/task-system.md
- docs/execution-profiles.md

## Notes

- Maintain single-checkout workflow and current v1 readability. Document report-only external operator workflows and local refs versus remote publication.
- Independent reviewer identity must differ from the implementation owner. Review the committed candidate and current evidence before gate and done.
- Preserve all unrelated work and operational state. All destructive and interruption checks run only in newly disposable Git fixtures.
