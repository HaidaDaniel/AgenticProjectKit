# Task 0470 - v0.6.13 Reduce redundant Git work in guarded verification

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: performance,verification,git
Risk: high
Parallel: false
Depends on: 0463,0464
Tags: v0613,invariant,provenance

## Goal

Reduce repeated child processes on the plan, verify, resume and status paths using evidence from the earlier paired study.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/research/v068-consolidation.md
- src/core/tasks/attribution.ts
- src/core/repository/lifecycle-sources.ts
- scripts/benchmarks/verification-workflow.mjs
- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/provenance.ts
- src/core/tasks/gate.ts
- src/core/status/index.ts
- src/core/perf/index.ts
- scripts/benchmarks/verification-observer.mjs
- scripts/benchmarks/verification-workflow.test.mjs
- src/core/perf/index.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/attribution.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/provenance.ts
- src/core/tasks/gate.ts
- src/core/status/index.ts
- src/core/repository/lifecycle-sources.ts
- src/core/perf/index.ts
- scripts/benchmarks/verification-observer.mjs
- scripts/benchmarks/verification-workflow.test.mjs
- src/core/tasks/task.test.ts
- src/core/perf/index.test.ts
- docs/research/v0613-git-work.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- docs/releases/**

## Steps

1. Profile current Git child counts on linear and merged histories. Identify duplicate object queries and lifecycle discovery within a single read phase. Keep a reference path for comparison.
2. Batch immutable lookups and share proven results only inside their valid inspection boundary. Key reuse by repository, object and options. Revalidate mutable observations at admission and before effects. Never reuse an earlier authority verdict.
3. Compare current passes, stale guards, dirty files, moved refs, interrupted runs, history with more than 64 commits and over 128 paths, changed journals, merge conflicts and missing objects.

## Acceptance criteria

- Show a measured drop in duplicate Git work on the identified path and identical decisions, scope, attribution totals and diagnostics. No new persistent cache or weaker lifetime checks.
- A valid resume launches zero already-proven commands. Changed candidates and incomplete history cannot inherit a prior pass. Keep paired controls for the integrated measurement.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0470-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0470' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0470[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0470-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0470' src/core/perf/index.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0470[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"observer","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/benchmarks/verification-workflow.test.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/research/v0613-git-work.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0470 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
