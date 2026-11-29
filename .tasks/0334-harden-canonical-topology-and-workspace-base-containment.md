# Task 0334 - Harden canonical topology and workspace base containment

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: workspaces,git,containment,topology,tests,docs
Risk: critical
Parallel: false
Depends on: 0333
Tags: final-stabilization,canonical-topology,containment,p1

## Goal

Resolve the separate-git-dir identity P1 and the symlinked workspace-base containment P1 with one canonical topology/containment contract used by every workspace operation.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/workspaces/index.ts
- src/core/workspaces/adoption.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/workspaces/adoption.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/final-stabilization-evidence.md
- .tasks/0334-*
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
- docs/reviews/**
- .tasks/0326-*
- .tasks/0327-*
- .tasks/0328-*
- .tasks/0333-*

## Steps

1. Reproduce the separate-git-dir admin/.git acceptance and the symlinked .apk-workspaces adoption/cleanup escape with native Git fixtures and outside sentinels; record pre-fix evidence.
2. Harden resolveCanonicalWorkspaceContext: validate invoking top, invoking git dir, common dir, primary candidate and registration relationship; reject separate-git-dir where the invoking checkout is not the registered primary or a real linked worktree; fail closed before mutation.
3. Add one shared canonical base-containment gate used by create, prepare, adopt, cleanup, status, inventory and intent reconciliation: lexical base inside repo, every ancestor lstat (no symlink/junction), realpath base inside repo, destination realpath equality, registration/admin identity; revalidate immediately before destructive work.
4. Bind adoption authorization and cleanup preview/apply to the same canonical facts and revalidate base/target/registration/admin/marker under the lock before mutation; preserve outside sentinels.
5. Add regression tests for normal, linked, separate-git-dir admin.git and admin/.git, bare, moved, symlink, damaged registration, independent clone, symlinked base adoption/cleanup, ancestor symlink, preview/apply replacement, and unchanged outside Git metadata; update docs/evidence.

## Acceptance criteria

- The canonical resolver rejects separate-git-dir where the invoking checkout is not the registered primary or a real linked worktree; no create/inventory/adoption/cleanup uses the administrative directory as the base.
- Every workspace operation that resolves the canonical base rejects a symlinked/junction base or destination before mutation; outside sentinel files, refs, registrations and admin metadata remain unchanged.
- Adoption and cleanup revalidate canonical identity, base containment, registration, admin identity and marker under the lock immediately before writing/removing; preview/apply replacement fails closed.
- Normal/linked/independent-clone behavior and existing workspace tests remain compatible; new native Git topology and outside-containment regressions pass.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre/post native Git topology and outside-sentinel evidence in docs/audits/final-stabilization-evidence.md

## Review questions

- Can an admin directory be canonical; can a symlink base authorize outside adoption/cleanup; does every operation use the same gate; is mutation fail-closed

## Counterexample searches

- admin/.git separate-git-dir; symlink base adoption/cleanup; ancestor symlink; preview/apply base swap; bare; moved; damaged registration; independent clone

## Verification

- `{"id":"topology-containment","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'canonical|separate-git-dir|legacy|symlink|containment|outside|linked checkout creates' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"0334-topology-containment"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/final-stabilization-evidence.md","artifact":"docs/audits/final-stabilization-evidence.md","evidenceRef":"final-stabilization-evidence"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/final-stabilization-evidence.md

## Notes

- Final stabilization Phase 1+2. Do not modify historical task evidence or add a second ownership store.
