# Task 0314 - Make linked-worktree lifecycle metadata visible without copying journals

State: doing
Owner: opencode-deepseek-impl
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,worktrees,metadata,evidence,docs
Risk: high
Parallel: true
Depends on: none
Tags: worktree,metadata,evidence,diagnostics

## Goal

Make linked-worktree lifecycle metadata visible without copying journals

## Context files

- AGENTS.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/index.ts
- src/core/tasks/evidence.ts
- src/core/tasks/gate.ts
- src/core/agents/index.ts
- src/core/work/session.ts

## Files allowed to edit

- src/core/repository/**
- src/core/tasks/**
- src/core/agents/index.ts
- src/core/work/session.ts
- package.json
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- .tasks/0314-*
- dist/**

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**

## Steps

1. Read the linked-worktree lifecycle implementations and existing worktree tests. Add read-only bounded discovery of Git worktrees and merge identical lifecycle records with conflict detection. Keep the current checkout authoritative for its claim/epoch baseline and gate subject. Surface linked-worktree and missing-baseline diagnostics. Add disposable multi-worktree regressions for evidence visibility
2. supersession
3. conflict
4. agents/run logs
5. and unavailable registrations. Update architecture
6. task-system
7. and decision records.

## Acceptance criteria

- Evidence recorded in one linked worktree is readable for the same canonical claim without copying journals. Conflicting evidence or baseline identity fails closed. A missing local baseline with a linked-worktree claim produces an actionable diagnostic and cannot silently satisfy the local gate. Unavailable registrations are skipped with bounded diagnostics. Existing single-checkout behavior and all existing tests remain green.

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

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"linked-worktree-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/lifecycle-worktree.test.ts","evidenceRef":"0314-linked-worktree-regression"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md

## Notes

- Keep the fix narrow. Reproduction is best-effort, not a forced completion gate.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
