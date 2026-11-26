# Task 0318 - Support safe pre-claim attribution for already-written working tree changes

State: todo
Owner: none
Mode: maintenance
Lane: workspace-governance
Type: feature
Scope: tasks,git,reconciliation,evidence
Risk: high
Parallel: true
Depends on: 0315
Tags: self-hosting,bootstrap,provenance,operator

## Goal

Close the self-hosting bootstrap gap observed while integrating tasks 0315/0316: when implementation exists in the working tree before the first claim, the claim baseline records it as pre-existing dirty content and the candidate has zero attributed files. Provide an explicit, auditable way to attribute that pre-claim working-tree change to a single task, or document and enforce claim-before-implement with an actionable diagnostic.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/reconciliation.ts
- src/core/tasks/gate.ts

## Files allowed to edit

- src/core/tasks/**
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md
- .tasks/0318-*
- dist/**

## Files forbidden to edit



## Steps

1. Implement the smallest useful feature slice.
2. Add focused tests.
3. Run verification.

## Acceptance criteria

- No baseline
- timestamp
- verification
- or review is fabricated; existing histories are never rewritten; multi-task or cross-scope pre-claim content fails closed; the resulting candidate is bound to current HEAD and content; tests cover single-task success
- multi-task refusal
- interrupted apply
- and idempotent retry.

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"bootstrap-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Root cause observed 2026-11-26: claim captured the already-written implementation in baseline.dirtyFiles
- so the gate attributed zero changed files; historical reconciliation failed closed because the same commit touched multiple task contracts. Prefer an explicit operator attribution record over baseline rewrites. Do not relax the multi-task reconciliation guard.
- Disposition 2026-11-26: not required for this cycle. Tasks 0315 and 0316 were completed with the supported `accept-attribution` operator decision applied to an explicitly claimed historical baseline; no pre-claim attribution bypass was added. This remains an optional follow-up for the narrower case where no usable historical baseline exists.
