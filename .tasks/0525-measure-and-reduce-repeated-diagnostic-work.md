# Task 0525 - Measure repeated diagnostics and optimize verified bottlenecks

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: diagnostics,performance
Risk: high
Parallel: false
Depends on: 0524
Tags: v0615,diagnostics,provenance

## Goal

Reduce repeated inspection and verification costs where a paired measurement demonstrates waste.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/research/v0613-performance.md
- scripts/benchmarks/v0613.mjs
- src/core/tasks/diagnostics.ts
- src/core/tasks/inspect.ts
- src/core/perf/index.ts

## Files allowed to edit

- scripts/benchmarks/v0615.mjs
- scripts/benchmarks/v0615.test.mjs
- src/core/tasks/diagnostics.ts
- src/core/tasks/inspect.ts
- src/core/tasks/gate.ts
- src/core/tasks/index.ts
- src/core/perf/index.ts
- src/core/perf/index.test.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/research/v0615-performance.md
- dist/**
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- package.json
- README.md

## Steps

1. Select a fixed small and a several-hundred-task synthetic repository, controlled Git state and common hardware. Record the 0.6.14 control SHA, environment, warmup, repetitions and a decision threshold before comparing. Preserve the old benchmark.
2. Measure the actual status, attention, batch inspection, gate and unchanged verification resume workflows. Alternate order and capture elapsed median, tail, sample size, Git calls and peak memory where measurable. Include a dirty checkout and failing check.
3. Optimize a measured repeated read within a stable diagnostic snapshot only. Compare normalized decisions, invalidation after writes and calls avoided. If no gain survives the control, publish that result and leave the runtime unchanged.

## Acceptance criteria

- A reproducible paired report separates noise from a win, states any regressions and retains negative runs. No absolute speed claim from a single measurement.
- An edit, different head, epoch or evidence change cannot reuse stale success. No shared mutable cache across invocations or weaker checks.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"focused","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/perf/index.test.ts src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/research/v0615-performance.md"}`
- `{"id":"bench-test","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/benchmarks/v0615.test.mjs"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/research/v0615-performance.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
