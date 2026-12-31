# Task 0491 - v0.6.13 Replace declared benchmark counters with measured values

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: benchmark,docs
Risk: medium
Parallel: false
Depends on: 0487,0488
Tags: v0613,corrective

## Goal

Make the v0.6.13 performance report contain only measured values for the final corrected dist, as contract 0479 requires.

## Context files

- AGENTS.md
- docs/research/v0613-performance.md
- docs/research/v0613-performance.json
- docs/research/v0613-git-work.md
- scripts/benchmarks/v0613.mjs
- scripts/benchmarks/v0613.test.mjs
- scripts/benchmarks/verification-workflow.mjs
- scripts/benchmarks/verification-observer.mjs

## Files allowed to edit

- scripts/benchmarks/v0613.mjs
- scripts/benchmarks/v0613.test.mjs
- scripts/benchmarks/verification-workflow.mjs
- scripts/benchmarks/verification-workflow.test.mjs
- scripts/benchmarks/verification-observer.mjs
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

## Steps

1. Read contract 0479. Note that staleRefusals, zeroValidReruns, decisionsEqual, filesRead, bytesDecoded and directGitChildren are constants in v0613.mjs, and that peak memory plus cold and warm latency are absent.
2. Measure those values or remove the claim. Exercise stale refusal and valid resume in both arms with the existing verification observer.
3. Correct the archive comparison. The v0.6.12 preview exits 0 but refuses files over 1048576 bytes, so derive support from its decision and skip reasons instead of the exit code.
4. Compare one complete bulk audit with the complete reference audit over repeated samples. The present median is a single bulk run compared with one projection, and wallMs is the slowest child rather than elapsed time.
5. Rerun after the last dist correction. The tracked dist hash 1843ca24 predates 0485 and differs from the frozen d50157b7.

## Acceptance criteria

- Every reported counter comes from an observation. A test proves that a changed observation changes the report.
- The tracked payload matches the corrected dist, the v0.6.12 archive refusal is recorded, and unmeasured metrics are named as gaps.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0491-1.tap && node --test --test-reporter=tap --test-name-pattern='^0613-0491' scripts/benchmarks/v0613.test.mjs >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0491[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"controls","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/benchmarks/v0613.test.mjs scripts/benchmarks/verification-workflow.test.mjs"}`
- `{"id":"comparison","type":"automated","required":true,"environment":"local","profile":"deterministic","evidenceType":"benchmark","command":"node scripts/benchmarks/v0613.mjs --prior-ref v0.6.12 --compare docs/research/v0613-performance.json --output tmp/apk/v0613-paired.json","evidenceRef":"docs/research/v0613-performance.json"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/research/v0613-performance.md
- docs/progress.md

## Notes

- Found by the 2026-12-31 review of stage 707ffb1af67acea130b96284e420d66770a77fbc. Corrective work for v0.6.13; keep the completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
