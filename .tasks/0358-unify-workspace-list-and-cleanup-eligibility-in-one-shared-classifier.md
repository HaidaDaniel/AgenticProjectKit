# Task 0358 - Unify workspace list and cleanup eligibility in one shared classifier

State: done
Owner: opencode-v066-continuation
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: src,docs
Risk: medium
Parallel: false
Depends on: 0354
Tags: lifecycle-sprint,workspace-eligibility

## Goal

apk workspaces list and apk workspaces cleanup derive verdicts from one shared eligibility classifier; list must not render cleanup=safe (and must not instruct --apply) for a workspace cleanup would refuse; if list skips expensive content checks it renders cleanup=unverified instead of safe; blocked verdicts name the blocking gate (for example blocked:content-ignored with the path count).

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md

## Files allowed to edit

- src/core/workspaces/**
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/decisions.md
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Extract a shared assessWorkspaceEligibility(record, stage) classifier from assessWorkspaceSafety and assessWorkspaceCleanup with graded gates: ownership/registration, content (complete status plus independent inventory), settlement (terminal task proof, candidate retention, branch-tip ancestry), preservation (input for task F).
2. Render the first blocking gate and reason in list; cleanup apply re-runs the identical classifier under the existing lock, preserving revalidation.
3. Keep the strict ignored-content hold; do not weaken fail-closed behavior; the preservation-trigger interaction belongs to the evidence-preservation task.
4. Update docs/task-system.md workspace lifecycle section and extend ADR-0044 (or add an ADR) so list and cleanup are documented as one model.
5. Add tests: worktree with ignored artifacts renders blocked:content with count in list, matching the cleanup refusal; clean done-and-integrated workspace renders safe in both; open-task workspace renders blocked in both; verdict equality across the fixture matrix.

## Acceptance criteria

- for every workspace record the list verdict equals the cleanup dry-run verdict or is explicitly unverified
- reproduction E: ignored-artifact workspaces render blocked:content instead of safe
- no behavior change for clean workspaces
- pnpm quality passes
- docs and ADR updated to describe the single eligibility model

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

- docs/task-system.md
- docs/decisions.md

## Notes

- Keep the fix narrow. Reproduction is best-effort, not a forced completion gate.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
