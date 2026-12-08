# Task 0362 - Make the historical done gate honor the persisted completion record

State: todo
Owner: none
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0354,0355
Tags: lifecycle-sprint,completion-gate

## Goal

For tasks in done state the historical completion gate treats the persisted completion record as the authoritative evidence boundary: verification/category/review selection is restricted to the records declared in the completion record's evidenceSet (empty or absent sets fail closed as legacy/unknown whenever the done-time gate required evidence), and the historical tree match reapplies the proven other-task exclusion set recorded at capture time so interleaved legitimate parallel-workspace history does not permanently block re-proof; additive optional fields only, no identity-hash input mutation, never synthesize PASS.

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

1. Establish a failing signal before the fix: a minimal reproducer where a done task with an interleaved other-task commit inside the baseline..head range is permanently BLOCKED (H3), and a completion with an empty evidenceSet that re-proves with no evidence binding (H1); record the observation in the audit directory or task notes.
2. Make evidenceSet authoritative in evaluateDoneTaskCompletionGate (src/core/tasks/gate.ts): when non-empty, restrict historical verification/category/review selection to records declared in the completion record evidenceSet and cross-check the selected evidenceIds against the set with a documented subset/equality rule for legitimately newer same-candidate re-verifications.
3. Require a non-empty evidenceSet whenever the live gate at done time required evidence; label empty-set completions legacy/unknown and fail closed with an explicit diagnostic; never synthesize PASS.
4. Persist the exclusion set the live capture used (normalized excluded-file list plus proven commit SHAs) into the completion record subject as an additive optional field that is not an input to any identity-hash derivation; the historical tree match (assessCompletionGitTree in src/core/tasks/index.ts) reapplies that exclusion set before fingerprinting so it reproduces the recorded worktreeId.
5. Fail closed or label legacy/unknown when the exclusion field is absent but the live subject had exclusions.
6. Record the evidenceSet selection and exclusion-replay semantics in an ADR (docs/decisions.md).
7. Add tests: interleaved-history regression (other-task commits inside baseline..head on disjoint files -> historical PASS); empty-evidenceSet completion -> blocked legacy/unknown; post-completion verify records outside the set -> selection follows the documented ADR rule; tampered exclusion field -> fail closed.

## Acceptance criteria

- done tasks with interleaved proven other-task commits inside the pinned range pass the historical gate (H3 fixed)
- historical evidence selection is bound to the persisted evidenceSet; empty-set completions fail closed as legacy/unknown (H1 fixed)
- additive optional fields only; no identity-hash input mutation; whole-file fail-closed parsing preserved
- pnpm quality passes
- an ADR entry records the evidenceSet selection and exclusion-replay semantics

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

## Notes

- Keep the fix narrow. Reproduce interleaved history in a throwaway repo or test fixture, not by mutating real task state.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
