# Task 0332 - Correct canonical workspace-governance contracts 0326-0328

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: docs
Scope: tasks,docs,workspaces,governance
Risk: high
Parallel: false
Depends on: 0329,0330,0331
Tags: p1-corrective,task-contracts,canonical-workspace,prepare,agent-policy

## Goal

Correct Tasks 0326-0328 against the independent audit and the implemented serialization/rebind primitives so the next strict sequence 0326 -> 0327 -> 0328 is implementable without repeating the confirmed contract defects.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/context-system.md
- docs/decisions.md
- docs/cli-commands.md
- /tmp/opencode/apk-audit-2026-11-28/REPORT.md
- .tasks/0326-resolve-workspace-base-and-repository-identity-from-the-canonical-primary-checko.md
- .tasks/0327-add-a-one-step-coordinator-workspace-prepare-that-claims-the-task-in-the-new-che.md
- .tasks/0328-document-the-canonical-workspace-base-and-coordinator-cwd-handoff-in-generated-a.md

## Files allowed to edit

- .tasks/0326-*
- .tasks/0327-*
- .tasks/0328-*
- .tasks/0332-*
- docs/decisions.md
- docs/task-system.md
- docs/cli-commands.md
- docs/progress.md
- docs/audits/2026-11-28-p1-corrective-sprint.md

## Files forbidden to edit

- src/**
- dist/**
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

## Steps

1. Reconcile the independent audit findings with the implemented common task lock and atomic reservation rebind, then rewrite Task 0326 so the primary-checkout resolver, separate-git-dir and bare-repository fail-closed behavior, canonical base, canonical record store, shared lock and identity, one-workspace-per-task invariant, cross-checkout reservation release, legacy migration and record-location acceptance are explicit and native-Git justified.
2. Rewrite Task 0327 so it depends on the implemented serialization/rebind primitives, distinguishes committed from uncommitted primary-checkout occupancy, specifies the exact reserve/create/rebind/claim/baseline order, atomic rebind, idempotent retry, fault-injection seam, interruption recovery, already-* states and report-orientated verification.
3. Rewrite Task 0328 so it replaces the vague separate-worktree policy, removes obsolete .codex/.opencode/.cursor adapter paths, keeps CLAUDE.md and GEMINI.md as thin imports from one neutral policy, distinguishes managed workspace, scratch, durable evidence and external paths, preserves explicit operator approval for external project paths, and does not claim filesystem isolation.
4. Record the superseding decision in docs/decisions.md, preserve 0326/0327/0328 dependency correctness, and verify every corrected contract parses and has a valid dependency graph.
5. Write the corrected-contract evidence in the P1 sprint report and update docs/progress.md without implementing 0326-0328.

## Acceptance criteria

- Task 0326 no longer assumes the first porcelain entry is always the primary checkout, and it specifies a native-Git-backed resolver with fail-closed bare/separate-git-dir behavior, canonical base and record storage, shared lock and identity, one-workspace-per-task, cross-checkout reservation release, legacy preservation and accurate record-location acceptance.
- Task 0327 specifies the exact prepare pipeline and lock order, atomic reservation rebind, idempotent retry, fault-injection seam, interruption recovery, committed-versus-uncommitted occupancy and baseline recovery, with dependencies on the implemented primitives.
- Task 0328 replaces the vague worktree rule, removes obsolete adapter paths, keeps adapters thin and the neutral policy single, clearly separates managed workspace from scratch/evidence/external paths, preserves operator approval and makes no filesystem-isolation claim.
- All three contracts parse, lint and have valid dependencies; no 0326-0328 implementation or production source change is included in this task.

## Required evidence

- Diff of corrected 0326-0328 contracts and dependency/parse output in docs/audits/2026-11-28-p1-corrective-sprint.md

## Review questions

- Is the resolver native-Git justified; are bare and separate-git-dir fail-closed; is the prepare order atomic and idempotent; does 0328 replace rather than append; is any isolation claim overstated

## Counterexample searches

- Separate-git-dir primary; bare repository; concurrent create from two checkouts; kill after worktree add; adapter regenerated without the rule

## Verification

- `{"id":"contract-parse","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm exec apk task deps 0326 && pnpm exec apk task deps 0327 && pnpm exec apk task deps 0328"}`
- `{"id":"contract-content","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"! grep -qi 'first porcelain worktree entry identifies the primary worktree' .tasks/0326-*.md && grep -q 'shared task coordination lock' .tasks/0327-*.md && grep -q 'canonical primary' .tasks/0326-*.md && grep -q 'no filesystem isolation\\|not filesystem isolation\\|advisory' .tasks/0328-*.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/2026-11-28-p1-corrective-sprint.md","artifact":"docs/audits/2026-11-28-p1-corrective-sprint.md","evidenceRef":"p1-updated-contracts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/task-system.md
- docs/cli-commands.md
- docs/progress.md
- docs/audits/2026-11-28-p1-corrective-sprint.md

## Notes

- Coordinator task for Phase 4 of the P1 corrective sprint; execute after the implementation corrections so the contracts describe the real primitives.
- Do not implement 0326-0328 in this sprint.
