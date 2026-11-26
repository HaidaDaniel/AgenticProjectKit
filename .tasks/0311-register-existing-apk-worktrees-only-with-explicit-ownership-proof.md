# Task 0311 - Register existing APK worktrees only with explicit ownership proof

State: done
Owner: opencode-corrective-impl
Mode: maintenance
Lane: workspace-governance
Type: security
Scope: workspaces,git,tests,docs
Risk: high
Parallel: false
Depends on: 0310
Tags: security,authorization,provenance

## Goal

Worktree names and branch refs do not establish ownership. Operators need an explicit path for proven assignments without gaining implicit authority over existing Git data.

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
- docs/task-system.md
- docs/audits/workspace-0311-verification.md
- .tasks/0311-*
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

1. Provide preview and explicit registration with independently supplied operator authorization. Resolve common Git identity, exact live registration, admin path, attached branch, observed HEAD, owner and target-checkout claim/baseline or authorized existing epoch.
2. Use the managed reservation and recoverable publication flow. Refuse external or legacy uncertain mutation and offer observation-only path metadata.

## Acceptance criteria

- Positive exact in-base registration stays cleanup-ineligible until separately proven. Wrong owner, unrelated local clone, detached, locked, damaged, missing, path replacement, conflicting reservations, changed HEAD and uncertain markers fail closed.
- Recording failure or interruption leaves Git refs, branch, worktree content and prior journals intact and is resumable only with the original proof. No inferred candidate, approval or review history.

## Correctness assumptions

- Native Git is authoritative about registration and content observations within its supported inspection boundary.

## Invariants

- The only new effect is explicitly authorized registration of proven in-base ownership
- No existing checkout is relocated or auto-deleted

## Required evidence

- Durable report docs/audits/workspace-0311-verification.md with tested fixture and implementation snapshot identities and tool versions. Include the positive and negative fixture matrix, native Git oracle and downstream compatibility observations. Bind the final committed candidate SHA in canonical verification and review evidence.

## Review questions

- Does every failure or interrupted state preserve data and report uncertainty?
- Do tests prove both allowed and refused behavior against native Git with current candidate evidence?
- Do older APK records and downstream Git topology keep their intended meaning?

## Counterexample searches

- A branch looks task-owned but has another claim / an external path hashes similarly / the exact registered checkout changes HEAD before publication

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"fixture-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'workspace registration|workspace adoption' src/cli/cli.test.ts","evidenceRef":"0311-workspace-fixture-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-0311-verification.md","artifact":"docs/audits/workspace-0311-verification.md","evidenceRef":"0311-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/cli-commands.md
- docs/task-system.md

## Notes

- Exercise both downstream shapes in disposable replicas. Existing external raw linked worktrees and independent integration clones remain observe-only.
- Independent reviewer identity must differ from the implementation owner. Review the committed candidate and current evidence before gate and done.
- Preserve all unrelated work and operational state. All destructive and interruption checks run only in newly disposable Git fixtures.
