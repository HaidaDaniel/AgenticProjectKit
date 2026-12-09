# Task 0366 - Prove or fix crash-consistent verification evidence publication

State: doing
Owner: opencode-lifecycle-sprint-2
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: medium
Parallel: false
Depends on: 0354,0356,0365
Tags: lifecycle-sprint,evidence-publication

## Goal

The evidence-to-terminal publication window of apk task verify is proven or fixed with crash-injection tests: the behavior of the gate and verify --resume when gate-eligible evidence is partially written without a terminal run event is established (orphan-evidence gate eligibility, unambiguous recovery, repeatability, handling of partial results of required checks); the CLI help claim that an abnormally killed run writes no evidence is corrected to match the proven behavior before release; an orphan-evidence diagnostic is added to settle/recovery; if the current architecture is proven correct the proof plus documentation fix is the deliverable, otherwise a minimal crash-consistent publication/recovery protocol is implemented; no synthetic PASS.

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

1. Establish a failing signal before the fix: a crash-injection reproducer (real process termination, no mocks for the crash) that SIGKILLs apk task verify in the window between the gate-eligible evidence append and the terminal run-event append (src/core/tasks/index.ts verifyTask path); record the resulting orphan evidence and unsettled run state in the audit directory or task notes.
2. Prove the behavior questions with tests: is the orphan evidence gate-eligible; does verify --resume recover it; is recovery unambiguous and repeatable; how are partial results of required checks handled; does a second crash in the window compound the state.
3. Assess whether the current architecture is correct for the proven behavior, including the nested-lock inversion risk (evidence append holds evidence.append.lock; the run journal holds verification-runs.append.lock) before any protocol change; record the assessment in an ADR.
4. If the architecture is proven correct: keep it, and make the documentation match the proven behavior. Otherwise implement a minimal crash-consistent publication/recovery protocol (no complex distributed transaction).
5. Correct the CLI help text (src/cli/commands/task.ts TASK_VERIFY_HELP_TEXT) so the killed-run claim matches the proven behavior; the false claim must not ship in v0.6.6.
6. Add an orphan-evidence diagnostic to settle/recovery (apk task recover / verify --resume) that names evidence records without a terminal run event and states the supported resolution.
7. Add tests: crash-injection in the window leaves the proven state; resume recovers or fails closed per the proven semantics; recovery is repeatable; help text matches behavior; orphan diagnostic names the records.
8. Record the proof outcome and the publication/recovery design in an ADR (docs/decisions.md) and update docs/guides/verification-timeout-recovery.md.

## Acceptance criteria

- crash-injection tests prove the gate and verify --resume behavior for partially written evidence without a terminal event (no mocks for the crash)
- the CLI help claim matches the proven behavior; the false no-evidence claim does not ship
- an orphan-evidence diagnostic exists in the supported recovery path
- if a protocol change was made it is minimal and assessed against the nested-lock inversion risk; no synthetic PASS in any outcome
- pnpm quality passes; an ADR records the proof outcome and design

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

- Keep the fix narrow. The proof itself is a deliverable: document what was proven, how, and the limits.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- RED attempt 1 (tmp/apk/0366-red-run-1.log, fast-dist harness, Linux node 22): all six window tests failed. The window SIGKILL test asserted the orphan evidence record had result pass; it was fail.
  - Root cause proven with a temporary dump: the evidence record carried summary "candidate changed during verification; result is mixed-revision" and gateEligible false. The harness wrote its CHECK_RUNNING marker at the repository root; the untracked marker changed the candidate subject during the run, so the check legitimately failed at the candidate-stability comparison (src/core/tasks/index.ts mixed-revision branch). Harness defect, not a product defect.
  - Harness fix: the marker now lives outside the git worktree (windowCheckMarker resolves to a sibling of the checkout directory), so verification candidate stability is untouched.
- RED attempt 2 (tmp/apk/0366-red-run-2.log, stable across three full-set reruns, 2 pass / 4 fail each):
  - Proven behavior (tests passed pre-fix): window SIGKILL leaves gate-eligible orphan evidence bound to the recorded candidate; in-process resume recovers it repeatably (mixed required-check results and the zero-evidence report-profile variant both resume correctly).
  - T1 failed: settle classified the run interrupted but its diagnostics did not name the orphan evidence ("appended without a terminal run event" absent).
  - T2 failed: the first settle diagnostic after a window crash did not include the orphan evidence record id.
  - T4 failed: after a second window crash the settle diagnostic did not name the second orphan record id.
  - T5 failed: task verify help still claimed a killed run "writes no evidence".
- Determinism limits: in RED attempt 2 the mixed-results resume test flipped one in-process resume check to fail exactly once; one standalone rerun plus three full-set reruns never reproduced it and the capture dump never fired. Treated as an unexplained one-off flake of the harness resume path, not of the product; if it recurs, capture the resume diagnostics dump before drawing conclusions.
- Fix implemented: settleInterruptedVerificationRuns now performs a best-effort readTaskEvidence(rootDirectory, taskId) inside the settlement lock (readTaskEvidence is lock-free; the verification-runs to evidence import edge already existed, so no new cycle) and emits one aggregate diagnostic naming every evidence record whose runId is started but has no terminal record, listing record and run ids and stating the supported resolution (records remain bound to their recorded candidate; the recovery run settles the owning runs as interrupted when process liveness is proven). A read failure degrades to a skipped-check diagnostic, never a settlement failure.
- Fix implemented: TASK_VERIFY_HELP_TEXT (src/cli/commands/task.ts) now states the proven window semantics: a killed run can leave per-check evidence on disk; that evidence is gate-eligible only while bound to the current candidate; the next verify names such evidence in its settlement diagnostics.
- GREEN (tmp/apk/0366-green-run-1.log): all six window tests pass (4.4 s, fast-dist harness).
- GREEN related subset (tmp/apk/0366-green-run-2.log): 60 verification/journal/signal/verify-pattern tests, 59 pass. The single failure ("diagnostic snapshots share inventory journals registry and candidate without changing gate or provenance") was a fast-dist harness artifact: compiled templates resolved .hbs assets from a nested templates/templates path created by an early cp -r; after merging src/core/templates/. into the fast-dist output the test passes on rerun.
- Full task.test.js run (tmp/apk/0366-green-full-task-file.log, 440 s): 552 of 556 pass. The four failures (docs templates avoid application suites; default APK operation resolver is path-independent and read-only; builtin APK operations ignore unavailable launchers, shims, and spaced roots; verification keeps the ten-minute timeout and lint does not execute task commands) share one environmental cause: currentApkIdentity (src/core/tasks/apk-verification.ts) resolves package.json at a fixed ../../.. depth from the compiled module, which under the fast-dist cache lands on node_modules/.cache/package.json (ENOENT). This is layout-dependent and pre-existing under fast-dist; none of the four touch the changed settle/evidence/help paths, and all four passed under the canonical dist layout in the 0365 full-suite verification. Canonical task verification will re-execute them in the correct layout.
