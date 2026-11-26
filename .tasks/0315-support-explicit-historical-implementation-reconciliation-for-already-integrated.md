# Task 0315 - Support explicit historical implementation reconciliation for already-integrated tasks

State: done
Owner: apk-impl-2026
Mode: maintenance
Lane: workspace-governance
Type: feature
Scope: tasks,git,reconciliation,evidence,docs
Risk: high
Parallel: true
Depends on: 0314
Tags: reconciliation,history,operator,audit

## Goal

Support explicit historical implementation reconciliation for already-integrated tasks

## Context files

- AGENTS.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/workflow.ts

## Files allowed to edit

- src/core/tasks/**
- src/cli/commands/task.ts
- src/cli/cli.test.ts
- src/cli/command-registry.ts
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md
- .tasks/0315-*
- dist/**
- src/core/workspaces/reservations.ts
- .tasks/0316-*
- .tasks/0317-*

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**

## Steps

1. Design an explicit operator reconciliation workflow for work implemented and integrated outside the normal claim lifecycle. Validate an operator-supplied historical base/head range for ancestry
2. bounded linear or explicitly attributable history
3. task-contract compatibility
4. allowed/forbidden scope
5. and overlap with proven other-task commits. Record actor
6. reason
7. range
8. digest
9. and retrospective intent without fabricating an original claim
10. timestamp
11. review
12. or verification. Require fresh verification and independent review for the reconciled current candidate. Fail closed on squashed
13. cherry-picked
14. merge-dependent
15. ambiguous
16. or out-of-scope ranges. Document the distinction between original execution and retrospective validation.

## Acceptance criteria

- A validated historical range can resume lifecycle for already-integrated work without a false zero-diff claim. Invalid ancestry
- unrelated histories
- non-ancestor refs
- merge ambiguity
- scope violations
- and multi-task overlaps fail closed. Operator identity
- reason
- range
- and digest are auditable. Original evidence is preserved and fresh verification/review is required. No timestamp is backdated.

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"reconciliation-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts","evidenceRef":"0315-reconciliation-regression"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md

## Notes

- Avoid unrelated refactors.
- Scope amendment 2026-11-26: allowed the integrated workspace-governance files and sibling task contracts explicitly listed above so the combined corrective batch can be reconciled under one checkout. These are additive to the original scope and do not relax any safety or verification requirement.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- Implementation status 2026-11-26: code, tests, docs, and committed dist landed in candidate `d69ceec`. Formal per-task lifecycle completion is BLOCKED by a documented bootstrap condition: the implementation was written before the first claim in this checkout, so the claim baseline records it as pre-existing dirty content (`changedFiles: 0`), and historical reconciliation correctly refuses the combined 0315/0316/0317 commit as multi-task overlap. Completing 0315 requires a clean per-task candidate/baseline (separate worktree or split commit) rather than rewriting baseline history. The task remains open; do not mark it done by hand.
