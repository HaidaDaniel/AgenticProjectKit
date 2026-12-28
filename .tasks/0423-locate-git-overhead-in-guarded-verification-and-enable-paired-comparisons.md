# Task 0423 - Locate Git overhead in guarded verification and enable paired comparisons

State: doing
Owner: codex-0423-20261228
Mode: maintenance
Lane: implementation
Scope: performance,tests
Risk: medium
Parallel: false
Depends on: none
Tags: tests

## Goal

Identify the largest source of repeated work in the v0.6.8 local guarded path before attempting an optimization. Make guarded to guarded measurements reproducible against fixed APK artifacts.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/decisions.md
- docs/research/v068-local-workflows.md
- scripts/benchmarks/verification-workflow.mjs
- scripts/benchmarks/verification-workflow.test.mjs
- scripts/benchmarks/verification-observer.mjs
- src/core/perf/index.ts

## Files allowed to edit

- scripts/benchmarks/verification-workflow.mjs
- scripts/benchmarks/verification-workflow.test.mjs
- scripts/benchmarks/verification-observer.mjs
- docs/research/v068-verification-cost.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Measure Git time without double counting overlapping direct child intervals. Group counts by fixed operation categories without exporting arguments or paths.
2. Keep the historical study reproducible. Support matched guarded workflows against local committed CLI builds with the same controls, including real stale attempts, reuse, gate and held external evidence.
3. Record a baseline and identify a bounded optimization only if supported by the observations.

## Acceptance criteria

- No product behavior changes, VMs, external repos, network tests, release markers, public private data or timing assertions in CI.
- Test the measurements and retain the earlier workflow checks. Document what the measurements cannot prove. Require independent review.
- Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"controls","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/benchmarks/verification-workflow.test.mjs"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check 5a5f50b HEAD"}`

## Documentation updates

- docs/research/v068-verification-cost.md
- docs/progress.md

## Notes

- The throughput study is local. Real-world incident frequency, hosted CI cost and operator time remain unknown.
