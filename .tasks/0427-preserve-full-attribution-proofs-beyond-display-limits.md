# Task 0427 - Preserve full attribution proofs beyond display limits

State: review
Owner: apk-attribution-427
Mode: maintenance
Lane: consolidation
Scope: tasks,attribution
Risk: high
Parallel: true
Depends on: 0425
Tags: provenance,invariant

## Goal

Keep bounded complete ownership and DAG proofs through live verification, persistence and historical replay. Shorten presentation only.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/evidence.ts
- src/core/tasks/provenance.ts
- src/core/tasks/lifecycle-worktree.test.ts
- docs/research/v068-verification-cost.md

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/evidence.ts
- src/core/tasks/provenance.ts
- src/core/tasks/attribution.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Reproduce 17 commits and 129 paths before changing logic. Keep technical limits and batch optimizations. Use full bounded sets for authorization, overlap, freshness, merge proof and historical gate.
2. Test 16/17 commits, 128/129 paths, 18/18 and 18/93. Add totals and explicit truncation to diagnostic views. Keep strict gate v1 top level and subject.
3. Exercise done and fresh process historical replay including hidden overlap, missing ownership, reordered or incomplete evidence, old readers, hard caps and ambiguity. Document rollback limits.

## Acceptance criteria

- No candidate identity changes, acceptance of partial proofs, reopening 0221/0361, cache or change to verification requirements. Existing evidence must remain readable.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"attribution","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'attribution|R04|exclusion|excluded|interleav|merge proof|historical gate' src/core/tasks/lifecycle-worktree.test.ts src/core/tasks/task.test.ts","evidenceRef":"docs/task-system.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/task-system.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/task-system.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
