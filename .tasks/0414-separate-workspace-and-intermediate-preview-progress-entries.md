# Task 0414 - Separate workspace and intermediate preview progress entries

State: doing
Owner: codex-0414-20261227
Mode: maintenance
Lane: implementation
Scope: docs
Risk: low
Parallel: false
Depends on: none
Tags: docs

## Goal

Prevent the v0.6.7 progress notes from conflicting with the v0.6.6a preview when combined by an operator.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/engineering/documentation-maintenance.md
- docs/progress.md
- docs/research/v067-removal-baseline.md

## Files allowed to edit

- docs/progress.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Move the existing fixture note to the workspace section, retaining findings and limitations.
2. Confirm documentation consistency and a conflict-free simulated merge with the published intermediate candidate.

## Acceptance criteria

- Preserve prior findings, keep unrelated changes out and retain separate version histories. No real merge or tag.
- Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"merge","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git merge-tree --write-tree HEAD a0e1620ba6cc3f1257b2d046e36400bcb07cfd0b"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD~1 HEAD"}`

## Documentation updates

- docs/progress.md
- docs/progress.md

## Notes

- A merge simulation computes a tree only. The check uses an immutable integration partner and neither writes to its worktree nor moves a ref.
