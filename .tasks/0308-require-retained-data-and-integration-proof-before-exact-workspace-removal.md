# Task 0308 - Require retained data and integration proof before exact workspace removal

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

Workspace cleanup trusts configurable Git status and removes ignored or hidden untracked data. It lacks integration and lifecycle proof and prunes unrelated Git registrations.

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
- docs/task-system.md
- docs/execution-profiles.md
- docs/audits/workspace-0308-verification.md
- .tasks/0308-*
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

1. Make preview read-only and classify exact checkout removal separately from stale metadata retirement. Validate requested ID, filename, embedded ID, schema, marker and common Git registration before any write.
2. Inspect the current worktree using explicit complete Git status flags and independent filesystem coverage of ignored, untracked, nested, special and uninspectable data. Treat unreadable state and in-flight Git operations as hold conditions.
3. Require authoritative target-checkout lifecycle/session or operator-recorded quiescence proof and retained candidate/evidence plus frozen named target and actual branch-tip reachability. Keep the first implementation ancestry-based and hold non-ancestral or unverifiable cases.
4. Recheck target/ref and path/admin identity immediately before exact unforced removal. Never call global prune, branch deletion or unconditional stale metadata unlink. Distinguish failure before native removal and uncertain partial success after it.

## Acceptance criteria

- With visible or hidden untracked, ignored, nested, sparse/skip-worktree or unreadable data, detached or corrupt HEAD, possible live/review/blocked work, cancellation with unsettled work, lock, branch drift or missing provenance, report a hold. Terminal task alone grants no authority.
- Clear Git config-dependent status blind spots and test late writers, retained evidence outside the checkout, target moved after preview, unintegrated or ahead tip, unrelated stale/detached registration, malformed/duplicated IDs, missing markers and changed .git metadata.
- A positive fixture proves integrated candidate and lifecycle tip with named local target, authoritative settlement and retained evidence. Apply touches only the intended path and registration and leaves branch refs and all unrelated admin bytes intact.
- Document trust assumptions for an exclusive maintenance window and residual external race. On insufficient legacy proof the safe outcome is an actionable hold.

## Correctness assumptions

- Native Git is authoritative about registration and content observations within its supported inspection boundary.

## Invariants

- No workspace or journal with unretained material is removed
- Cleanup preserves branch refs and all unrelated registrations
- Remote tracking refs and terminal task state alone confer no disposal authority

## Required evidence

- Durable report docs/audits/workspace-0308-verification.md with tested fixture and implementation snapshot identities and tool versions. Include the positive and negative fixture matrix, native Git oracle and downstream compatibility observations. Bind the final committed candidate SHA in canonical verification and review evidence.

## Review questions

- Does every failure or interrupted state preserve data and report uncertainty?
- Do tests prove both allowed and refused behavior against native Git with current candidate evidence?
- Do older APK records and downstream Git topology keep their intended meaning?

## Counterexample searches

- Git hides an ordinary untracked file via configuration / an ignored nested repo holds the only copy of a commit / a stale unrelated registration and a mismatched receipt survive / a cancellation occurs while a writer is unresolved

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"fixture-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'workspace cleanup|workspace safety|workspace stale|workspace run lifecycle' src/cli/cli.test.ts","evidenceRef":"0308-workspace-fixture-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-0308-verification.md","artifact":"docs/audits/workspace-0308-verification.md","evidenceRef":"0308-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/execution-profiles.md

## Notes

- Preserve stale Translator entries and Nuts Garden integration and alternative branches. Test legacy v1 records without inventing approvals or archived evidence.
- Independent reviewer identity must differ from the implementation owner. Review the committed candidate and current evidence before gate and done.
- Preserve all unrelated work and operational state. All destructive and interruption checks run only in newly disposable Git fixtures.
