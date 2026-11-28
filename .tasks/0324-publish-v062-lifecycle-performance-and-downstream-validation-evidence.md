# Task 0324 - Publish v0.6.2 lifecycle performance and downstream validation evidence

State: done
Owner: apk-impl-2026
Mode: maintenance
Lane: workspace-governance
Type: docs
Scope: docs,performance,downstream,evidence
Risk: medium
Parallel: true
Depends on: 0323
Tags: performance,benchmark,downstream,evidence

## Goal

Preserve a reproducible cross-worktree lifecycle benchmark script and a compact report with measured before/after results, plus a downstream validation report for Nuts Garden, Translator Agent, and Media Core, without committing large fixtures or private paths.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/engineering/testing-strategy.md

## Files allowed to edit

- docs/benchmarks/**
- docs/audits/**
- scripts/benchmarks/**
- docs/progress.md
- .tasks/0324-*

## Files forbidden to edit



## Steps

1. Read relevant docs.
2. Update documentation.
3. Run verification.

## Acceptance criteria

- The benchmark script generates fixtures under a temp directory and accepts baseline/candidate refs; the report states exact measured SHAs
- environment
- worktree sizes 1/2/5/13/32
- median/p95 where measured
- wall/CPU/RSS
- pathological 77 MiB-class behavior
- resource limits
- and limitations; the downstream report separates observed
- reproduced
- inferred
- and not-verified results and does not claim production fixes; docs consistency passes.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"benchmark-syntax","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --check scripts/benchmarks/lifecycle-benchmark.mjs"}`
- `{"id":"benchmark-report","type":"automated","required":true,"environment":"local","profile":"report","evidenceType":"benchmark","command":"test -s docs/benchmarks/2026-11-28-lifecycle-performance.md && node --check scripts/benchmarks/lifecycle-benchmark.mjs","artifact":"docs/benchmarks/2026-11-28-lifecycle-performance.md"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Use /tmp/opencode/apk-perf measurements as the source. Do not commit fixtures
- absolute private paths
- or invented metrics. The measured pair is be15a0a vs 618d5d4; the release candidate differs only by later ownership/containment fixes
- which must be stated.
