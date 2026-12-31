# Task 0498 - v0.6.13 Remeasure performance on the final dist

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: benchmark,docs
Risk: medium
Parallel: false
Depends on: 0494,0495,0496,0497
Tags: v0613,corrective

## Goal

Bind the tracked performance report to the dist produced by the last corrective source change.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/research/v0613-performance.md
- docs/research/v0613-performance.json
- scripts/benchmarks/v0613.mjs

## Files allowed to edit

- docs/research/v0613-performance.md
- docs/research/v0613-performance.json
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- docs/releases/**
- src/**
- dist/**
- scripts/**

## Steps

1. Start after 0494 through 0497. Their source changes invalidate the measured dist hash f79a8d37.
2. Use Node 22.24.0 and pnpm 12.31.0, the release toolchain. The current samples used Node 26.15.0. Rerun the benchmark and replace the tracked report and its prose numbers.
3. Explain any material regression against the previous samples. The 420-card inventory p95 and archive preview time were already slower than v0.6.12.

## Acceptance criteria

- The tracked payload hash equals the committed dist and every number in the document matches the JSON report.

## Verification

- `{"id":"controls","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/benchmarks/v0613.test.mjs scripts/benchmarks/verification-workflow.test.mjs"}`
- `{"id":"comparison","type":"automated","required":true,"environment":"local","profile":"deterministic","evidenceType":"benchmark","command":"node scripts/benchmarks/v0613.mjs --prior-ref v0.6.12 --compare docs/research/v0613-performance.json --output tmp/apk/v0613-paired.json","evidenceRef":"docs/research/v0613-performance.json"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/research/v0613-performance.md
- docs/progress.md

## Notes

- Found by the 0492 review of stage eae4adda76b7b1e18b0c74a8cd8183c50fa36fe5. Keep completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
