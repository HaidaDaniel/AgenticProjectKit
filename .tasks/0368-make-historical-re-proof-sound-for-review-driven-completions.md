# Task 0368 - Make historical re-proof sound for review-driven completions

State: done
Owner: opencode-lifecycle-sprint-2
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
- H6 failing signal captured before the fix (2026-12-09, local, `pnpm test:source src/core/tasks/task.test.ts`): new test "done task gate re-proves historical completion after accept-current on an exhausted review budget" built a done task via an exhausted review budget (8 changes_requested reviews) plus a current `accept-current` decision; the live gate passed, but the historical re-proof failed with blocker "Completion evidence-set id evidence-<run-specific id> is not a passing non-completion record bound to the completion candidate." (fail 1 / pass 1227). Post-fix: the same test passes, and the full focused file is green (1229/1229).
- H5 reproduction limit: the canonical policy resolver cannot emit `diverse` assurance (the risk map caps at `independent`, every trigger raise and rule floor caps at `independent`, tag rules carry no assurance field, and gate call sites resolve policy without options), so an end-to-end diverse-assurance red test is unreachable without changing policy semantics, which is out of scope. The defect was addressed at the code level: the done gate now persists every contributing review id when the diverse check passes, and the contribution predicate is covered directly by the unit test "diverse-assurance contributing reviews retain every current passing family-bound review" (stale-family, family-less, and failing reviews excluded; both current family-bound passing reviews retained).
- Adjacent observation, pre-existing and out of scope for 0368 (needs confirmation before any follow-up): if every review id is stripped from a persisted evidence set, the selected-review lookup reports a budget-exhausted blocker that a current `accept-current` decision can clear, which may let the historical gate pass with no review evidence in the set. This behavior predates the 0368 changes and is recorded here only as a possible follow-up.
- Independent review follow-up observation (opencode-reviewer-0368, review run review-1796812386181-btzcne, result pass, non-blocking): the other evidence-set validators in src/core/tasks/index.ts — resolveTaskCandidateCommit, competingCompletedTaskClaim, and resolveTaskBaselineLineage — still require `result=pass` for every persisted evidence-set record including reviews, so an accept-current completion that legitimately re-proves at the historical gate is skipped by those epoch/lineage/ownership diagnostic paths. The divergence predates 0368, fails conservatively (skip/diagnostic, never synthesizes a PASS), and is outside the declared 0368 scope; recorded as a follow-up confirmation item only.
