# Task 0351 - Restore source coverage to quality gate thresholds

State: todo
Owner: none
Mode: maintenance
Lane: quality
Type: test
Scope: tests,quality,cli,docs
Risk: medium
Parallel: true
Depends on: none
Tags: tests,coverage,quality

## Goal

Restore `pnpm test:coverage` (and therefore `pnpm quality:ci`) to the configured global
thresholds - 90% lines, 90% statements, 95% functions, 78% branches - without lowering any
threshold, excluding files from measurement, or weakening `quality.required`.

## Context files

- AGENTS.md
- docs/project.md
- docs/decisions.md (ADR-0085 verification composition and coverage thresholds)
- docs/progress.md
- package.json
- .tasks/0350-recover-merged-task-lineage-for-nuts-garden-integration.md

## Files allowed to edit

- src/**/*.test.ts
- docs/progress.md

## Files forbidden to edit

## Steps

1. Re-measure the baseline on the current candidate: run `env NODE_OPTIONS=--max-old-space-size=4096 pnpm test:coverage` and record exact lines/statements/functions/branches percentages plus the covered-line and function deltas to the thresholds. Numbers below are from the 0350 candidate run and will have shifted.
2. Rank uncovered source by absolute uncovered lines and uncovered functions, not only by percentage. Known debt hotspots from the 0350 run: `src/core/tasks/index.ts` (~2082 uncovered lines, 33 functions), `src/core/tasks/review.ts` (~566, 17), `src/core/workspaces/index.ts` (~363), `src/cli/commands/task.ts` (~202), `src/core/tasks/workflow.ts` (~182, 11), `src/core/tasks/claim-recovery.ts` (~126, 3).
3. Add behavioral tests for the highest-value gaps first: real assertions on existing contracts, error paths, and state transitions. Do not write coverage-fishing tests that assert nothing meaningful or pin incidental implementation details.
4. Keep the added suite runtime proportional (ADR-0085); reuse existing fixture helpers from the adjacent `*.test.ts` files.
5. When the measured coverage meets all four thresholds, run the canonical verification once and record the result.

## Acceptance criteria

- `pnpm quality:ci` passes on the committed candidate with thresholds and c8 configuration unchanged (empty `git diff` for coverage flags in `package.json` and any CI workflow).
- `quality.required` and the approved CI contracts are unchanged.
- Added tests exercise real behavior; the task records which gaps were closed and any remaining structural blockers.
- Task 0350's `quality` check becomes re-runnable to pass; the 0350 handoff notes this dependency.

## Correctness assumptions

- Coverage debt is inherited and grown: v0.6.4 measured 90.71% (`tmp/apk/quality-ci.log`), the superseded 0349 already measured 89.06% (`tmp/apk/0349-coverage-recovered.log`), and 0350 added roughly 2900 source lines, bringing the 0350 candidate run to 86.75% lines / 94.37% functions (`tmp/apk/0350-coverage-rerun.log`, `coverage/coverage-summary.json`).
- Reaching the thresholds requires approximately +1409 covered lines and +10 covered functions at the 0350 baseline; re-measurement may change this.

## Invariants

- No threshold reduction, no `--exclude` additions, no `quality.required` weakening, no test skips or disabled suites.
- Coverage measurement keeps `--all` and the existing include/exclude filters.
- One covered source suite per verification boundary (ADR-0085); no repeated full coverage runs without a reason.

## Required evidence

- Baseline and final `pnpm test:coverage` outputs with exact percentages and thresholds, on the committed candidate.
- List of test files added or extended with a one-line purpose each.

## Review questions

- Do the new tests assert behavior that matters, or only inflate coverage numbers?
- Are thresholds, c8 flags, and `quality.required` verifiably unchanged?

## Counterexample searches

- Search for tests that pass only because of implementation details and would break on a correct refactor.
- Search for excluded or skipped files that mask remaining debt.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"env NODE_OPTIONS=--max-old-space-size=4096 pnpm quality:ci","evidenceRef":"full static checks plus covered source suite meeting 90/90/95/78 thresholds"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Created at operator direction as a separate task while 0350 remains in `doing`: 0350's gate cannot pass its required `quality` check until this coverage debt is closed.
- The 0350 candidate must have a green source suite (the epoch-anchor fail-closed fix landed) before this task starts; its coverage baseline should be re-measured there.
- Scratch and intermediate coverage reports belong under `tmp/apk/`.
- Production code may be touched only to remove dead or unreachable code with explicit justification in the task notes; no behavioral production changes without an operator decision.
