# Task 0369 - Pin historical attribution and tree replay to completion-time inputs

State: todo
Owner: none
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: medium
Parallel: false
Depends on: none
Tags: lifecycle-sprint,completion-gate,corrective

## Goal

For tasks in done state, make historical re-proof use completion-time inputs: extend historical tree replay so it fingerprints the same file classes as live capture (symlink targets and submodule/gitlink commits, resolving the EOL/clean-smudge question), and restrict historical attribution approval to the snapshot decision ids validated against the pinned recorded HEAD rather than live state, so post-completion decisions and a moved HEAD cannot alter a historical verdict (H7, H8); additive optional fields only, no identity-hash input mutation, never synthesize PASS.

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

1. Establish a failing signal before the fix: a minimal reproducer where a completion whose candidate diff includes a symlink or submodule change cannot re-prove historically because tree replay returns undefined for those modes (H7), and where an accept-attribution decision recorded after completion, or a moved HEAD, is honored in historical re-proof (H8); record the observation in the audit directory or task notes.
2. Extend gitCandidateFingerprint (src/core/tasks/index.ts) to fingerprint symlink targets and gitlink/submodule commits consistently with the hashCandidatePart material shapes used by fingerprintChangedFiles, or record a per-path class map at capture time and replay it; resolve the EOL/clean-smudge question explicitly (git show blob versus worktree bytes).
3. In historical mode, restrict attribution approval to snapshot.decisionIds and validate against the pinned candidate/baseline (recorded HEAD) rather than live rev-parse HEAD; keep the live path for the live gate (src/core/tasks/gate.ts, src/core/tasks/index.ts).
4. Additive optional fields only; do not mutate identity-hash inputs; never synthesize PASS.
5. Add tests: a completion with a symlink or submodule change re-proves historically; a post-completion attribution decision is not honored historically; a moved HEAD does not change historical attribution validation; regular-file/blob re-proof still works.

## Acceptance criteria

- Completions whose candidate diff includes symlink or submodule changes re-prove historically (H7 fixed): tree replay fingerprints those classes consistently with live capture.
- Historical re-proof honors attribution approval only from snapshot decisions and validates against the pinned recorded HEAD, not live state (H8 fixed).
- Additive optional fields only; no identity-hash input mutation; never synthesize PASS.
- pnpm quality passes.
- An ADR entry records the tree-replay fingerprinting and attribution-pinning semantics.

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

- Derived from second corrective pass findings H7 and H8 in docs/audits/2026-12-08-lifecycle-corrective.md; operator confirmed 2026-12-09 as release-blocking and bundled.
- Keep the fix narrow. Reproduce in a throwaway repo or test fixture, not by mutating real task state.
- No implementation patch precedes a documented failing-signal attempt (repository invariant).
