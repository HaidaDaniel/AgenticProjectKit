# Task 0378 - Fence lifecycle publication and settle workspace removal

State: doing
Owner: claude-v066-independent-audit
Mode: maintenance
Lane: bugfix
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0377
Tags: v066-corrective,lifecycle

## Goal

Fix F02, F03 and F06; address D06/D07/D10/D14/D19/R6 with unified checkout admission, exact conflict authority and durable recovery. Keep the F05 path-bound compatibility scope. Corrective scope from the independent audit of ada152b (A01-A05, A07-A09, A12, A13): a handled removal failure in one workspace must not seal unrelated lifecycle writers indefinitely; partial native effects need a supported proof-bound recovery; shared publication critical sections cover only publication; the canonical suite is green; Historical Gate ownership proof is mutation-sensitive; relocation, live-source exhaustion and unknown writer markers are diagnosable with a supported recovery path.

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
- src/cli/command.test.ts
- src/cli/command-registry.ts
- src/core/status/**
- src/core/config/mutation-boundary.test.ts
- dist/**
- docs/task-system.md
- docs/cli-commands.md
- docs/product/maturity-and-compatibility.md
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
- A handled removal failure in one workspace leaves supported writers outside the pending removal's sources able to publish; F02 and F03 guarantees still hold: no acknowledged write is lost and conflicting or incomplete sources are refused.
- Partial native removal effects have a supported recovery that requires the original receipt, original generation and registration evidence, guardian quiescence and fresh complete source authority; residual tracked-file equality alone never authorizes deletion; unproven states stay fenced and repeated recovery is idempotent.
- A supervised native removal is not terminated by a fixed wall-clock deadline; status and attention report every unresolved removal intent with its classification and exact next command.
- No shared publication guard spans Gate evaluation, Git history analysis, preservation hashing, lock waits for other domains or native Git; report p50/p95/max guard wait and hold plus claim/verify/done latency against v0.6.5 and 467ad44 on comparable fixtures.
- Exceeding the live-source bound never forbids the supported operations needed to reduce the worktree count; admission warns before the bound, and relocated repositories and unknown writer markers produce explicit diagnostics with documented recovery.
- Canonical test:source and test:docs pass; tests detect removal of the Historical Gate ownership proof, the pinned ownership-trail digest check and the chain-ambiguity refusal.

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

- `{"id":"canonical-quality","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:ci"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`
- `{"id":"multiprocess-regressions","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Run the disposable seal, partial-removal, slow-removal, contention, cleanup race and live-source bound fixtures against the exact built candidate CLI and record outcomes with build digest.","evidence":"docs/audits/v066-0378-publication-qualification.md"}`
- `{"id":"qualification-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Inspect exact-candidate fixtures, checked disposition, migration and performance evidence against the task acceptance criteria. Record live observation after final automated verification.","evidence":"docs/audits/v066-0378-publication-qualification.md"}`

## Documentation updates

- Record focused verified outcomes in the allowed documentation.

## Notes

- Separate registered reviewer must inspect the exact committed diff, evidence and negative cases; record current PASS before Gate and done.
- Formal release dependency pending separate operator approval of the 0361 amendment digest. Release hold and exact-SHA hosted Quality CI are unchanged.
- Corrective input: independent audit package /home/nodecall/projects/audits/2026-12-12-apk-v066-independent-audit (outside the repository; immutable).
