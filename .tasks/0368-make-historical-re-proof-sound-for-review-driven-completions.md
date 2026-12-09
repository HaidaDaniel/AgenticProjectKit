# Task 0368 - Make historical re-proof sound for review-driven completions

State: todo
Owner: none
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: none
Tags: lifecycle-sprint,completion-gate,corrective

## Goal

For tasks in done state, make the historical completion gate re-proof sound for review-driven completions: persist all contributing review ids for diverse-assurance tasks so the authoritative evidenceSet retains at least two model/resource families (H5), and validate evidence-set records role-based so the non-passing selected review legitimately persisted by an accept-current completion is not rejected historically (H6); additive optional fields only, no identity-hash input mutation, never synthesize PASS.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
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

1. Establish a failing signal before the fix: a minimal reproducer where a diverse-assurance completion with two families of currently-passing reviews cannot re-prove historically because only the selected review id is persisted (H5), and an accept-current completion on a non-passing selected review is rejected by historical evidence-set validation (H6); record the observation in the audit directory or task notes.
2. In evaluateDoneTaskCompletionGate (src/core/tasks/gate.ts), when the diverse-assurance check passes, add all contributing review ids (every currently-passing review with a resourceFamily bound to the candidate) to evidenceIds, keeping the selected review as the latest current one, so the authoritative evidenceSet contains at least two families.
3. Make evidence-set validation role-based (src/core/tasks/gate.ts): for review-type records, do not require result pass; acceptability is already decided by the review assessment plus the snapshot decisions (exhaustion or accept-current). Keep the result-pass requirement for all other record types (verification, category); preserve the same-candidate and non-completion checks.
4. Additive optional fields only; do not mutate identity-hash inputs; never synthesize PASS.
5. Record the evidenceSet persistence and role-based validation semantics in an ADR (docs/decisions.md).
6. Add tests: diverse-assurance completion re-proves historically (two families within the persisted set); accept-current completion on a non-passing selected review re-proves historically; tampered or out-of-set records still fail closed; legacy empty-set still fails closed.

## Acceptance criteria

- Diverse-assurance completions re-prove historically (H5 fixed): the persisted evidenceSet contains all contributing reviews and at least two families.
- Accept-current completions on a non-passing selected review re-prove historically (H6 fixed): role-based validation accepts review records without requiring result pass.
- Additive optional fields only; no identity-hash input mutation; whole-file fail-closed parsing preserved; never synthesize PASS.
- pnpm quality passes.
- An ADR entry records the evidenceSet persistence and role-based validation semantics.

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

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/task-system.md

## Notes

- Derived from second corrective pass findings H5 and H6 in docs/audits/2026-12-08-lifecycle-corrective.md; operator confirmed 2026-12-09 as release-blocking and bundled.
- Keep the fix narrow. Reproduce in a throwaway repo or test fixture, not by mutating real task state.
- No implementation patch precedes a documented failing-signal attempt (repository invariant).
