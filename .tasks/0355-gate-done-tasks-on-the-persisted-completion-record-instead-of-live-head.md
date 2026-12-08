# Task 0355 - Gate done tasks on the persisted completion record instead of live HEAD

State: doing
Owner: opencode-lifecycle-sprint
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0354
Tags: lifecycle-sprint,completion-gate

## Goal

For tasks in done state the completion gate validates the single persisted gate-eligible completion evidence record (pinned candidate retained, ancestor of HEAD, recorded tree matches Git, evidenceSet bound, contract pin, review/decision policy at completion time) instead of re-deriving the candidate from live HEAD/worktree; later unrelated commits must not invalidate a completed task; done tasks lacking a completion record are labeled legacy/unknown and fail closed with an explicit diagnostic; never synthesize PASS.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md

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

1. Add a done-state branch to evaluateTaskCompletionGate (src/core/tasks/gate.ts): resolve the single gate-eligible type=completion record for the task; require exactly one with result=pass, gateEligible=true, complete subject (headSha required).
2. Historical validation: pinned commit retained and ancestor of current HEAD; recorded worktree content matches the pinned tree (reuse the completionMatchesGitTree pattern from workflow.ts); evidenceSet records exist, are gate-eligible, and bound to the same subject; contract pin and review/decision policy evaluated against the pinned subject, not current HEAD.
3. When no completion record exists: emit a legacy/unknown diagnostic naming the task and the missing record and block with an explicit reason; never auto-pass.
4. Fix attribution so a done task is not failed closed by later commits touching shared or bookkeeping paths outside the pinned candidate (reproduction A4: ownership-ambiguous fail-closed).
5. Do not change identity-hash inputs, evidence schema enums, or run-event semantics (compatibility constraints).
6. Add tests: reproduction A (done + later unrelated commit -> historical PASS); later commit touching a task-owned file with retained candidate -> PASS; legacy done task -> blocked with legacy diagnostic; tampered/forged completion record (wrong tree, missing record, duplicate records, non-owner) -> fail closed.

## Acceptance criteria

- done tasks pass the gate after later unrelated commits (reproduction A4 fixed)
- legacy done tasks fail closed with an explicit legacy/unknown diagnostic
- tampered or missing completion records fail closed; no synthetic PASS is possible
- pnpm quality passes
- an ADR entry in docs/decisions.md records the historical-completion semantics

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

- Keep the fix narrow. Reproduction is best-effort, not a forced completion gate.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
