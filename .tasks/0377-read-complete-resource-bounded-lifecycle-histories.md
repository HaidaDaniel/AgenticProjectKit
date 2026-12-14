# Task 0377 - Read complete resource-bounded lifecycle histories

State: done
Owner: codex-v066-authority
Mode: maintenance
Lane: bugfix
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0376
Tags: v066-corrective,lifecycle

## Goal

Fix F01 and address F04/F07, D03–D05/D08/D15/D20 and R1/R2/R9 with one validated command-local authority view and bounded archive reads.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/research/v066-roadmap/implementation.md
- docs/research/v066-roadmap/operator-acceptance.md
- docs/research/v066-roadmap/architecture.md
- docs/research/v066-roadmap/performance-targets.md
- docs/audits/v066-0376-regression-foundation.md

## Files allowed to edit

- src/core/repository/lifecycle-*.ts
- src/core/tasks/**
- src/core/status/**
- src/core/attention/**
- src/core/agents/index.ts
- src/core/work/session.ts
- src/core/workspaces/index.ts
- dist/**
- docs/task-system.md
- docs/progress.md
- docs/audits/v066-0377-authority-qualification.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- docs/releases/**

## Steps

1. Keep existing JSONL journals and receipts authoritative; separate live/archive budgets, verify complete key/source coverage, and preserve source-local chains and physical byte identities.
2. Unify overlapping discovery and validation through the existing command-local snapshot boundary; reuse equivalent Git facts and keep fresh pre-mutation checks.
3. Compare a streaming validated reader against the checkpoint. If needed, trial a rebuildable derived catalog behind that interface. Validate coverage, rebuild and stale or corrupt fallback; retain old journal bytes and format.
4. Measure complete CLI and historical Gate on the exact paired workloads; preserve old/new task and conflict oracles including 0375.

## Acceptance criteria

- Pass 31/32/33 receipts and 100 archived memberships plus 8 live worktrees with at least 20,000 records and at most 128 MiB encoded archive bytes in that fixture; no new hard count ceiling at 100.
- Measure 256 and 1,000 sources with controlled equal total volume and a unique-history control; report p50/p95, RSS, bytes, Git starts, per-store parses, incomplete results and rebuild cost where applicable.
- On matched fixtures aim for at least 20% fewer Git calls on self status/attention, at least 25% lower RSS on the repeated-byte F07 fixture and one discovery/normalized parse per immutable source version per command attempt. Heavy median and p95 regression limits are 10% and 20%.
- Prove complete bounded positive and negative coverage, independent chains, old history compatibility, unknown formats, stale indexes and mutation detection. A target miss requires transparent diagnostics and scope review, never weaker proof.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits, plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix, and are hypotheses distinguished from proven root cause?
- Does the fix address the root cause rather than only the symptom?

## Counterexample searches

- Search a UI-only defect, an intermittent race, an inaccessible provider, a host without a test framework, and an expensive reproducer.
- Search adjacent inputs, error paths, and repeated execution.

## Verification

- `{"id":"lifecycle-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test src/core/tasks/lifecycle-worktree.test.ts"}`
- `{"id":"ownership-replay","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern=F08 src/core/tasks/task.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"qualification-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Inspect exact-candidate fixtures, checked disposition, migration and performance evidence against the task acceptance criteria. Record live observation after final automated verification.","evidence":"docs/audits/v066-0377-authority-qualification.md"}`

## Documentation updates

- Record focused verified outcomes in the allowed documentation.

## Notes

- Separate registered reviewer must inspect the exact committed diff, evidence and negative cases; record current PASS before Gate and done.
- Formal release dependency pending separate operator approval of the 0361 amendment digest. Release hold and exact-SHA hosted Quality CI are unchanged.
