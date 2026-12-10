# Task 0367 - Define run-level concurrency semantics and ownership for verification runs

State: doing
Owner: opencode-lifecycle-sprint-2
Mode: maintenance
Lane: implementation
Type: feature
Scope: src,docs
Risk: medium
Parallel: false
Depends on: 0354,0356,0365,0366
Tags: lifecycle-sprint,run-ownership

## Goal

Run-level concurrency semantics for verification runs are defined, proven, and enforced at the necessary minimum: the consequences of concurrent runs (same task/checkout, same task/candidate, verify plus verify --resume, linked worktrees, concurrent settlement, rerun while a child process is alive, PID reuse and uncertain liveness) are checked and the admissible semantics documented; the TOCTOU between interruption detection and a new started publication is checked separately; where evidence integrity or recovery is violated, coordination is added through the existing task/checkout ownership architecture plus minimal fencing or mutual exclusion; no global verification lock; parallel development of independent tasks remains possible.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md
- docs/audits/2026-12-08-lifecycle-corrective.md

## Files allowed to edit

- src/core/tasks/**
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Establish failing signals before the fix: reproducers for the V2 scenarios - two concurrent verify runs on the same task (each appends its own started with a distinct runId); concurrent settlement where a transient liveness reading settles a live run and the live run later appends its own terminal (two terminals for one runId with conflicting outcomes); the TOCTOU between settleInterruptedVerificationRuns detection and a new started publication; rerun while a child process is alive; PID reuse with uncertain liveness; linked-worktree concurrent runs; record the observations in the audit directory or task notes.
2. Document the admissible concurrency semantics in an ADR (docs/decisions.md) and docs/guides/verification-timeout-recovery.md: which concurrent combinations are allowed, which are fenced, and what each producer/consumer must assume.
3. Check the consequences of each scenario against evidence integrity and recovery (building on the 0365 structural validation and the 0366 recovery semantics); identify where the journal or gate can be violated or made ambiguous.
4. Where integrity or recovery is violated, add coordination through the existing task/checkout ownership architecture (src/core/tasks/lock.ts patterns, reservation fencing) plus minimal fencing or mutual exclusion scoped to the run or task; do not introduce a global verification lock and do not prevent parallel work on independent tasks.
5. Ensure the TOCTOU between detection and a new started publication is closed within the chosen coordination mechanism (e.g. settle re-checks under the same lock/ownership that publishes started).
6. Add tests: each proven scenario behaves per the documented semantics; fencing rejects or serializes the violating combination; no scenario produces two gate-ambiguous terminals silently; independent tasks still run concurrently.

## Acceptance criteria

- every V2 scenario consequence is checked and the admissible semantics are documented in an ADR and the recovery guide
- the TOCTOU between detection and started publication is checked separately and closed
- any coordination added is minimal, uses the existing ownership architecture, and introduces no global verification lock
- parallel development of independent tasks remains possible (no cross-task serialization)
- pnpm quality passes

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits
- plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix
- and are hypotheses distinguished from proven root cause?

## Counterexample searches

- Search a UI-only defect
- an intermittent race
- an inaccessible provider
- a host without a test framework
- and an expensive reproducer.

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/task-system.md
- docs/guides/verification-timeout-recovery.md

## Notes

- Keep the fix narrow. Semantics documentation is a deliverable, not an afterthought; proven limits stay explicit.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- RED (pre-fix, tmp/apk/0367-repro.mjs + tmp/apk/0367-red-run-1.log, node v24.22.3): G1 a second terminal for one runId was silently ACCEPTED then rejected only at read time as duplicate terminals with conflicting outcomes (invalid journal, gate ambiguity); G2 settlement recorded settledByRunId pointing at a recovery run that had no started record anywhere (dangling reference, unreadable journal); G3 one transient dead liveness reading misclassified a live run as interrupted and the live run then appended a second terminal; G4 a concurrent same-task started was accepted with no append-time signal.
- RED (focused tests, tmp/apk/0367-red-tests-run-1.log): "verification run terminal append refuses a second terminal for an already-settled run" and "verification run settlement re-checks a transient dead reading before classifying interrupted" both failed pre-fix (missing expected rejection; liveness misclassification).
- Design (three V2 races): Race X duplicate terminals for one runId fenced by rejecting a second terminal for a settled runId in appendVerificationRunRecord (TaskVerificationRunConflictError); already-appended evidence stays candidate-bound. Race Y dangling settledByRunId closed by publication order: startVerificationRun appends its own started first, then settles under one append-lock acquisition, so settledByRunId always resolves to a published started. Race Z concurrent same-task runs are admissible, not fenced (journal stays valid, gate reads evidence not journal); settle names the in-progress run via its still-in-progress diagnostic. No global lock; settlement is per-task so independent tasks never serialize.
- HARDENING: settle re-checks a dead classification with a second liveness reading before appending an interrupted terminal; inconsistent readings leave the run unsettled with reason "process liveness readings are inconsistent; interruption cannot be proven".
- GREEN (focused, tmp/apk/0367-green-run-2.log): 25 tests pass (verification-run journal cluster, liveness classification, duplicate-started, corrupt-journal fail-closed, symlink containment, structural table, six new concurrency tests, two former RED tests, and all seven crash/recovery SIGKILL/SIGTERM tests re-ordered for the new journal sequence where a recovery started precedes the settlement terminal it owns). mutation-boundary fingerprint unchanged (no new fs mutation calls; reuses appendVerificationRunRecordUnlocked, reads via open/read/lstat). typecheck and eslint clean.
