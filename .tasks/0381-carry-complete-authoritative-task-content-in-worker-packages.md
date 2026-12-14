# Task 0381 - Carry complete authoritative task content in worker packages

State: done
Owner: claude-v066-independent-audit
Mode: maintenance
Lane: bugfix
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0379
Tags: v066-corrective,worker-package,a06

## Goal

Fix A06 systemically: every valid task contract must issue a valid apk-worker-v1 package without losing authority-bearing content. 0379 fixed only the goal summary; acceptance criteria and verification entries that are long or multiline still make apk work fail.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/work/contract.ts
- src/core/work/index.ts
- src/core/tasks/index.ts
- src/cli/cli.test.ts
- .tasks/0379-normalize-multiline-goals-in-worker-packages.md

## Files allowed to edit

- src/core/work/**
- src/cli/cli.test.ts
- docs/task-system.md
- docs/progress.md
- docs/audits/v066-c5-worker-package-qualification.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- docs/releases/**
- src/core/tasks/**
- src/core/workspaces/**
- src/core/repository/**

## Steps

1. Reproduce A06 on the current candidate: build worker packages in memory for every active and archived APK task and record which fields fail (baseline 38 of 379: 32 acceptance criteria, 6 verification entries).
2. Separate authority-bearing package fields (acceptance criteria, verification commands and instructions, allowed and forbidden files) from presentation fields (title, goal summary, findings, diagnostics) with one shared rule in src/core/work/contract.ts.
3. Carry authority-bearing content complete and byte-exact, bounded only by the canonical task contract bounds shared from one place, multiline allowed; keep presentation fields single-line and bounded with an explicit truncation marker, as 0379 does for the goal.
4. Keep consumer validation of apk-worker-v1: reject unbounded or malformed packages, and never raise presentation bounds globally.
5. Add regressions and record the qualification report.

## Acceptance criteria

- Every task contract accepted by the canonical task parser issues a valid worker package, including all APK tasks that fail today; apk work --write-session succeeds for them in a disposable copy.
- No acceptance criterion, verification command or instruction, or file rule is truncated, summarized or reworded in a package; regressions compare package content byte-exactly with the parsed task for multiline, CRLF, Unicode and boundary-length items.
- Presentation fields stay single-line within their existing bounds with an explicit marker; previously issued packages remain valid and short single-line packages are unchanged.
- Consumer validation still refuses oversize, multiline-presentation and malformed packages; the package and session byte sizes are bounded and measured for the largest APK task.
- pnpm quality:ci passes with unchanged coverage thresholds.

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
- `{"id":"worker-package-qualification","type":"manual","required":true,"environment":"live","profile":"report","instruction":"In a disposable copy of the repository, run apk work --write-session for every active and archived APK task with the exact built candidate CLI and record results, package sizes and build digest.","evidence":"docs/audits/v066-c5-worker-package-qualification.md"}`

## Documentation updates

- docs/task-system.md
- docs/progress.md
- docs/audits/v066-c5-worker-package-qualification.md

## Notes

- Keep the fix narrow. Reproduction is best-effort, not a forced completion gate.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
