# Task 0378 - Fence lifecycle publication and settle workspace removal

State: doing
Owner: codex-v066-publication
Mode: maintenance
Lane: bugfix
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0377
Tags: v066-corrective,lifecycle

## Goal

Fix F02, F03 and F06; address D06/D07/D10/D14/D19/R6 with unified checkout admission, exact conflict authority and durable recovery. Keep the F05 path-bound compatibility scope.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/research/v066-roadmap/implementation.md
- docs/research/v066-roadmap/operator-acceptance.md
- docs/research/v066-roadmap/architecture.md
- docs/research/v066-lifecycle/writer-inventory.md
- docs/audits/v066-0376-regression-foundation.md
- docs/audits/v066-0377-authority-qualification.md

## Files allowed to edit

- src/core/repository/lifecycle-*.ts
- src/core/tasks/**
- src/core/agents/index.ts
- src/core/work/**
- src/core/workspaces/**
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- dist/**
- docs/task-system.md
- docs/progress.md
- docs/audits/v066-0378-publication-qualification.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- docs/releases/**

## Steps

1. Enumerate supported writers and move their admission and publication to one checkout-generation guard. Acquire non-reused tokens before deferred work and recheck every publication boundary.
2. Seal target with durable intent. Under a common final guard validate full global conflict and membership authority, publish exact source bytes, observe native effects and settle. Every relevant participant checks unresolved intents across process exit.
3. Keep task and local append authorization, validate lock order, qualify actual old-tool behavior and single-writer-version preflight. Unknown, foreign and unsupported effects fail closed.
4. Document idempotent resume and safe rollback before effect; after native removal retain receipts and recovery readers. Confirm original F08 evidence after preservation.

## Acceptance criteria

- No acknowledged supported write is lost; barriers cover each writer family, same-path checkout recreation, late third-source writes, crash and third-source publication before settlement, uncertainty and two recovery attempts.
- Removal resolves exact Git effect and uses complete conflict proof; private exact-byte receipts and independent histories still re-prove original completion from primary.
- Report p50/p95/max guard wait on disposable 8-live/100-archive workload with and without pending cleanup; verify no guard spans a test, network call or review, unrelated work progresses where isolation is proved and timeout gives safe refusal.
- Test exact v0.6.3–v0.6.5 isolated artifacts and label fixture limitations. Qualify new preflight and explicit one-version policy; older marker-blind binaries are outside the writer guarantee.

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
- `{"id":"qualification-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Inspect exact-candidate fixtures, checked disposition, migration and performance evidence against the task acceptance criteria. Record live observation after final automated verification.","evidence":"docs/audits/v066-0378-publication-qualification.md"}`

## Documentation updates

- Record focused verified outcomes in the allowed documentation.

## Notes

- Separate registered reviewer must inspect the exact committed diff, evidence and negative cases; record current PASS before Gate and done.
- Formal release dependency pending separate operator approval of the 0361 amendment digest. Release hold and exact-SHA hosted Quality CI are unchanged.
