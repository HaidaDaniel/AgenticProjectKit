# Task 0420 - Measure paired local v0.6.8 verification workflows

State: doing
Owner: codex-0420-20261227
Mode: maintenance
Lane: implementation
Scope: performance,tests
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Compare the unguarded integration baseline to opt-in guarded verification in isolated Git fixtures. Quantify prevented stale runs, normal overhead and observed workflow phases without changing product or consumer repos.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/engineering/testing-strategy.md
- docs/guides/verification-timeout-recovery.md
- scripts/benchmarks/workspace-removal.mjs
- scripts/benchmarks/perf-harness.mjs
- src/core/perf/index.ts
- src/core/tasks/index.ts
- src/core/tasks/timeline.ts

## Files allowed to edit

- scripts/benchmarks/verification-workflow.mjs
- scripts/benchmarks/verification-workflow.test.mjs
- scripts/benchmarks/verification-observer.mjs
- docs/research/v068-local-workflows.md
- docs/research/v068-local-workflows.json
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Build an offline fixture with a fixed baseline package from local Git and the committed branch CLI. Measure claim through verified completion and local fast-forward, including preparation for expensive verification, ordinary success and deliberate stale edits.
2. Run ten paired synthetic scenarios using batches of one, two and four independent local actors, plus a held external-proof release simulation. Preserve failures, identities, timing, counters and missing data. Keep results bounded and public-safe.
3. Report medians and p95, phase-level costs, duplicate attempts, absence of real operator or hosted data, and which improvements the observations can justify. Test the report and a smoke pair.

## Acceptance criteria

- Only create new synthetic test projects under this managed checkout's tmp/apk. No network, VMs, model calls, release activity, existing consumers or modifications to source task authority. No durable cache or timing threshold on the normal suite.
- Require actual check markers and current gate proof for both arms, held external cases, no false pass or unobserved outcomes, and no wall-clock claims about real user effort. Separate performance from guard efficacy.
- Obtain independent review of the committed candidate and current evidence. Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"controls","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/benchmarks/verification-workflow.test.mjs"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check 0c2b359 HEAD"}`

## Documentation updates

- docs/research/v068-local-workflows.md
- docs/research/v068-local-workflows.json
- docs/progress.md

## Notes

- Use controlled local data only. The study does not measure real power loss, remote CI latency, external approvals or model cost. Regressions are reported as data, not hidden.
