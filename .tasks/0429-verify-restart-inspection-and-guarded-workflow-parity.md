# Task 0429 - Verify restart inspection and guarded workflow parity

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: workspaces,recovery,verification
Risk: high
Parallel: true
Depends on: 0427,0426
Tags: provenance,invariant

## Goal

Qualify bounded post-restart inspection without inferring quiescence and measure representative local verification costs.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/research/v067-removal-baseline.md
- docs/research/v068-local-workflows.md
- docs/research/v068-verification-cost.md
- scripts/benchmarks/verification-workflow.mjs
- src/core/workspaces/capacity.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- docs/guides/restart-inspection.md
- docs/research/v068-consolidation.md
- docs/research/v068-consolidation.json
- scripts/benchmarks/verification-workflow.test.mjs
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Exercise repeated read-only inspection of an interrupted operation with unverifiable guardian. Assert the receipt, reservation, checkout generation, registration and intent survive. Document restart checks and stop conditions.
2. Compare linear and merged guarded verification against de1c6cc using the existing harness. Record proof and timings, including stale rejection, sample size and limitations.

## Acceptance criteria

- Keep capacity and pending cleanup diagnostics, --expect-plan, timeline, resume, batched Git and hard limits. No destructive recovery, physical power loss claims, persistent caches or extrapolation.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"restart","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'restart inspection|native-unverifiable|post-restart' src/core/tasks/task.test.ts src/core/tasks/lifecycle-worktree.test.ts","evidenceRef":"docs/guides/restart-inspection.md"}`
- `{"id":"bench","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/benchmarks/verification-workflow.test.mjs","evidenceRef":"docs/guides/restart-inspection.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/guides/restart-inspection.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/guides/restart-inspection.md"}`

## Documentation updates

- docs/guides/restart-inspection.md
- docs/research/v068-consolidation.md
- docs/research/v068-consolidation.json
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
