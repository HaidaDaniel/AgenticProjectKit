# Task 0333 - Harden claim baseline and terminal reservation atomicity

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: tasks,lifecycle,evidence,atomicity
Risk: high
Parallel: false
Depends on: 0329
Tags: v0.6.3,claim-atomicity,terminal-atomicity,recovery

## Goal

Remove the WS-6 orphan-baseline and WS-7 terminal-reservation failure modes while preserving owner/checkout fencing and successful lifecycle behavior.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/workflow.ts
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- src/core/tasks/workflow.ts
- src/core/tasks/task.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- docs/audits/terminal-claim-atomicity-0333-verification.md
- .tasks/0333-*
- dist/**

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- package.json
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**
- docs/adoption-report.md
- docs/reviews/**
- .tasks/0326-*
- .tasks/0327-*
- .tasks/0328-*

## Steps

1. Reproduce WS-6: force the claim baseline append to fail after the task state would be written and confirm the current code leaves or could leave an orphan baseline that a later owner treats as authoritative.
2. Reorder claim publication so the task state is written first, the baseline is appended from the original contract snapshot second, and a baseline failure restores the todo task and releases the self-created reservation; never leave a baseline for a claim that did not publish.
3. Reproduce WS-7: make the run-log append fail after done/cancel/release state publication and confirm the terminal task can be left with an unrecoverable shared reservation.
4. Ensure terminal/release transitions release the shared reservation even when the run-log append fails, without weakening owner/checkout fencing or hiding the run-log error.
5. Add focused regression tests for both failures, update docs/decisions.md and docs/task-system.md, and record the pre/post evidence in the declared audit report.

## Acceptance criteria

- A claim whose baseline publication fails leaves the task todo/none with no shared reservation and no authoritative orphan baseline; a later owner cannot inherit the failed claim's baseline.
- A done/cancel/release transition whose run-log append fails still releases the shared reservation (or fails closed with an actionable diagnostic) and never leaves a terminal task with an unrecoverable reservation.
- Owner and checkout fencing are unchanged; successful claim/terminal behavior, run-log content and gate evidence remain compatible.
- Focused regressions cover both failure paths and the canonical verification passes.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre/post failure evidence in docs/audits/terminal-claim-atomicity-0333-verification.md

## Review questions

- Can a failed claim leave an authoritative baseline; can a failed run log strand a terminal reservation; are owner/checkout fences unchanged

## Counterexample searches

- Baseline append failure; run-log append failure on done/cancel/release; concurrent claim after failed baseline; terminal task with missing run log

## Verification

- `{"id":"atomicity-regressions","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'baseline|run-log|terminal|claim failure' src/core/tasks/task.test.ts","evidenceRef":"0333-atomicity-regressions"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/terminal-claim-atomicity-0333-verification.md","artifact":"docs/audits/terminal-claim-atomicity-0333-verification.md","evidenceRef":"0333-atomicity-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- docs/audits/terminal-claim-atomicity-0333-verification.md

## Notes

- Follow-up to the v0.6.3 residual reassessment (WS-6/WS-7). Keep the fix narrow; do not change 0326-0328 or add a second ownership store.
