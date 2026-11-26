# Task 0317 - Move lifecycle metadata to a repository-scoped durable store

State: todo
Owner: none
Mode: maintenance
Lane: workspace-governance
Type: migration
Scope: tasks,worktrees,metadata,storage
Risk: high
Parallel: true
Depends on: 0308,0314
Tags: durability,storage,migration,metadata

## Goal

Design and implement a backward-compatible, transactional repository-scoped lifecycle store (or a proven archival consolidation) so that baselines, evidence, runs, reviews, sessions, reconciliations, and recoveries survive worktree deletion without silent data loss.

## Context files

- AGENTS.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md

## Files allowed to edit

- src/core/**
- dist/**

## Files forbidden to edit



## Steps

1. Define compatibility boundaries and the migration precondition.
2. Implement data integrity checks and an idempotent migration path.
3. Exercise failure handling and rollback/recovery.
4. Run verification against representative old and new data.

## Acceptance criteria

- Journals survive removal of the originating worktree under an explicit migration; backward-compatible read of legacy checkout-local journals; concurrent writers cannot corrupt or lose records; interrupted migration is idempotent and resumable; Windows/Linux path behavior is covered.

## Correctness assumptions

- Input data may contain older valid representations and partial prior work.

## Invariants

- No source record is silently lost, duplicated, or made unreadable.

## Required evidence

- Compatibility matrix, integrity report, failure result, and rollback/recovery evidence.

## Review questions

- What happens if the process stops after a partial commit?

## Counterexample searches

- Search mixed-version data, duplicate reruns, malformed records, and interrupted batches.

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/architecture.md
- docs/decisions.md
- docs/task-system.md

## Notes

- Follow-up from ADR-0109. Current cleanup refuses to delete unretained metadata; this task makes retention durable and migration safe. Do not implement until the current workspace-governance batch is integrated.
- Disposition 2026-11-26: remains an open architectural follow-up. This cycle proves the minimal protection: `apk workspaces cleanup` holds when unretained `.agentic` lifecycle metadata is present, and ADR-0109 defines the retention boundary. A repository-scoped transactional store is still required before cleanup can archive metadata automatically.
