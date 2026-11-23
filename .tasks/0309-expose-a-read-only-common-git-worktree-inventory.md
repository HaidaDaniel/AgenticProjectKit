# Task 0309 - Expose a read-only common Git worktree inventory

State: done
Owner: opencode-corrective-impl
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: workspaces,git,tests,docs
Risk: high
Parallel: false
Depends on: 0307,0308
Tags: diagnostics,provenance

## Goal

APK lists only local record files and ignores unmatched Git entries, while the current parser drops locked and prunable data and cannot safely parse all native path names.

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
- src/core/status/index.ts
- src/core/tasks/provenance.ts
- docs/task-system.md
- docs/audits/workspace-0309-verification.md
- .tasks/0309-*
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

1. Resolve the primary and common Git identity separately. Parse NUL-delimited Git porcelain and join exact records, marker/admin proof and creation intents.
2. Report primary, managed, unmanaged internal/external, stale, locked, detached, damaged and ambiguous with bounded current ref or HEAD and binding confidence. Keep existing JSON compatibility through an additive or explicit versioned view.
3. Connect status and task provenance to proved ownership only. Present explicit local paths on request and preserve diagnostic uncertainty. Quoted branch hints and observed remote-tracking refs are not ownership or live publication proof.

## Acceptance criteria

- From primary and linked cwd show the same registrations without nesting a new base. Include whitespace/newlines, stale/unmounted paths, broken common administration, corrupt HEAD, duplicate or unmatched records and pending intents.
- An independent clone at the same HEAD/origin is a separate input. Inventory never reads untrusted external checkout config to launch code and does not change files, refs, indexes, locks or Git registration. Preserve unrelated records byte-for-byte.
- Use native Git output as an independent oracle on disposable fixtures. Fall back explicitly on unsupported Git rather than reporting an empty healthy repository.

## Correctness assumptions

- Native Git is authoritative about registration and content observations within its supported inspection boundary.

## Invariants

- Discovery is read-only
- Names or equal commits do not prove ownership
- Unknown and empty inventories remain distinguishable

## Required evidence

- Durable report docs/audits/workspace-0309-verification.md with tested fixture and implementation snapshot identities and tool versions. Include the positive and negative fixture matrix, native Git oracle and downstream compatibility observations. Bind the final committed candidate SHA in canonical verification and review evidence.

## Review questions

- Does every failure or interrupted state preserve data and report uncertainty?
- Do tests prove both allowed and refused behavior against native Git with current candidate evidence?
- Do older APK records and downstream Git topology keep their intended meaning?

## Counterexample searches

- Native Git reports a newline path / locked or stale detached registration / or corrupt HEAD / APK is invoked from linked cwd / a matching branch name lives in a different clone

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"fixture-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'workspace inventory|CLI workspaces' src/cli/cli.test.ts","evidenceRef":"0309-workspace-fixture-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-0309-verification.md","artifact":"docs/audits/workspace-0309-verification.md","evidenceRef":"0309-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md

## Notes

- Use snapshots or disposable replicas of the downstream topology. Translator recovery and Nuts Garden clone groups remain separate and observe-only.
- Independent reviewer identity must differ from the implementation owner. Review the committed candidate and current evidence before gate and done.
- Preserve all unrelated work and operational state. All destructive and interruption checks run only in newly disposable Git fixtures.
