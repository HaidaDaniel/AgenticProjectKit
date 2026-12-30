# Task 0479 - v0.6.13 Measure paired audit context and verification performance

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: benchmarks,performance,qualification
Risk: high
Parallel: false
Depends on: 0465,0467,0468,0469,0470,0472,0478
Tags: v0613,evaluation,integration

## Goal

Establish reproducible performance and correctness evidence for the packaged changes before freezing one v0.6.13 payload.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/research/v068-consolidation.md
- docs/benchmarks/apk-performance-harness.md
- scripts/benchmarks/verification-workflow.mjs
- scripts/benchmarks/verification-observer.mjs
- scripts/benchmarks/verification-workflow.test.mjs

## Files allowed to edit

- scripts/benchmarks/v0613.mjs
- scripts/benchmarks/v0613.test.mjs
- scripts/benchmarks/verification-workflow.mjs
- scripts/benchmarks/verification-workflow.test.mjs
- docs/research/v0613-performance.md
- docs/research/v0613-performance.json
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- src/**
- dist/**
- docs/releases/**

## Steps

1. Compare the v0.6.12 tag with the integrated candidate on the same host. Use generated fixtures for 164 tasks with a 329-process reference at concurrency four, 400-plus active and archived cards, a large binary-heavy repository, archive beyond the former bounds and mixed Git histories.
2. Check exact dependency and policy parity, selected paths, required budgets, stale refusals, process count, files read, bytes decoded, peak memory, cold and warm latency, direct Git children and zero reruns of valid current evidence. Record toolchain, workload seed, ordering and sample sizes.
3. Repeat paired runs with alternating order. Report median and tail with raw data and caveats. Use deterministic counters for CI. Inspect regressions against the earlier study and fix them in the owning task or a scoped successor before freeze. Do not promise a universal speedup.
4. Commit sanitized samples for the pinned baseline and integrated source before verification. Bind the repeat run to the verification commit, compare measured payload identities and deterministic decisions with the tracked report, and retain each attempt including failures under a unique private qualification path outside scratch. Allow measured timings to vary.

## Acceptance criteria

- All 328 reference projections match on the ordinary graph. The new bulk path uses one CLI launch and one inventory pass. Median audit time improves, skipped assets avoid reads and repeated identical Git lookups fall on the measured hot path.
- Require identical protected decisions and no unexplained material regression. Retain failed comparisons and distinguish unsupported baseline cases. Publish sanitized measurements tied to both actual revisions.

## Verification

- `{"id":"controls","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/benchmarks/v0613.test.mjs scripts/benchmarks/verification-workflow.test.mjs","evidenceRef":"docs/research/v0613-performance.md"}`
- `{"id":"comparison","type":"automated","required":true,"environment":"local","profile":"deterministic","evidenceType":"benchmark","command":"node scripts/benchmarks/v0613.mjs --prior-ref v0.6.12 --compare docs/research/v0613-performance.json --output tmp/apk/v0613-paired.json","evidenceRef":"docs/research/v0613-performance.json"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/research/v0613-performance.md
- docs/research/v0613-performance.json
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
