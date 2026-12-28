# Task 0424 - Batch immutable merge tree lookups and qualify guarded workflows locally

State: doing
Owner: codex-0424-20261228
Mode: maintenance
Lane: implementation
Scope: performance,verification
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Reduce the measured merge attribution cost by grouping literal Git tree lookups within one proof. Qualify v0.6.8 locally against the 0422 build while preserving fail-closed attribution, verification, evidence and decision semantics.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/decisions.md
- docs/engineering/testing-strategy.md
- docs/research/v068-verification-cost.md
- docs/guides/verification-timeout-recovery.md
- scripts/benchmarks/verification-workflow.mjs
- scripts/benchmarks/verification-workflow.test.mjs
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/core/repository/lifecycle-sources.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- dist/core/tasks/index.js
- scripts/benchmarks/verification-workflow.test.mjs
- docs/research/v068-merge-comparison.json
- docs/research/v068-verification-cost.md
- docs/guides/verification-timeout-recovery.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Group paths per immutable revision in readGitCommitNode under existing path, command and output bounds. Keep single-path semantics for overlapping file and directory names. No cross-call cache.
2. Exercise clean merges, mode and conflict controls, unusual file names, missing paths, malformed or unavailable results and batching limits. Compare with individual Git reads.
3. Commit the product build, compare it with 5a5f50b using the paired local benchmark, record the observations and a local readiness decision, and verify that the final artifacts still match the measured CLI.

## Acceptance criteria

- No change to limits, scope rules, check selection, identity, trust requirements or historical proofs. No VMs, external consumer repositories, network tests, releases or caches.
- Preserve genuine evidence for both arms and report failures. Evaluate the prespecified targets separately from functional parity. An improvement on synthetic merges cannot establish overall productivity.
- Obtain independent review of the full diff and current local verification. Leave main and version metadata unchanged.
- Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"results","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test --test-name-pattern 'recorded guarded comparison' scripts/benchmarks/verification-workflow.test.mjs"}`
- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"mkdir -p tmp/apk/0424 && pnpm quality:ci >tmp/apk/0424/quality.log 2>&1"}`
- `{"id":"build","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check 21e5b6e HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/research/v068-verification-cost.md
- docs/guides/verification-timeout-recovery.md
- docs/progress.md

## Notes

- The probe in 0423 identified 2222 ls-tree children among 3258 Git starts on a completed 24-file merge. The aim is a local integration candidate. Release approval and real usage data are separate.
