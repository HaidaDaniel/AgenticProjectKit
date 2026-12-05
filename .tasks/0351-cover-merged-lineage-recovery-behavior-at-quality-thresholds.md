# Task 0351 - Cover merged lineage recovery behavior at quality thresholds

State: done
Owner: claude-0351-coverage
Mode: maintenance
Lane: quality
Type: test
Scope: tests,quality,provenance
Risk: medium
Parallel: true
Depends on: none
Tags: tests,coverage,quality

## Goal

Keep pnpm quality:ci at the unchanged 90/90/95/78 thresholds while adding behavioral coverage for the critical merged-lineage, provenance and lifecycle paths introduced by 0349/0350.

## Context files

- AGENTS.md
- docs/project.md
- docs/decisions.md
- docs/task-system.md
- docs/guides/dag-integration-recovery.md
- package.json
- .tasks/0350-recover-merged-task-lineage-for-nuts-garden-integration.md

## Files allowed to edit

- src/cli/backlog-integration.test.ts
- src/cli/command.test.ts
- src/core/analytics/analytics.test.ts
- src/core/audit/audit.test.ts
- src/core/audit/lint.test.ts
- src/core/backlog/backlog.test.ts
- src/core/backlog/promote.test.ts
- src/core/config/mutation-boundary.test.ts
- src/core/config/schema.test.ts
- src/core/docs/adopt.test.ts
- src/core/docs/context.test.ts
- src/core/docs/prompt.test.ts
- src/core/doctor/doctor.test.ts
- src/core/init/init.test.ts
- src/core/modes/mode.test.ts
- src/core/perf/index.test.ts
- src/core/proposals/proposals.test.ts
- src/core/quality/quality.test.ts
- src/core/security/verdict-oracle.test.ts
- src/core/skills/skills.test.ts
- src/core/sync/sync.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/templates/renderer.test.ts

## Files forbidden to edit

- docs/progress.md
- package.json
- .github/**

## Steps

1. Measure `env NODE_OPTIONS=--max-old-space-size=4096 pnpm test:coverage` on the claimed baseline (which contains the 0350 coverage-map correction 224e25a) and record exact lines/statements/functions/branches.
2. Map uncovered lines in src/core/tasks/index.ts, src/core/repository/lifecycle-sources.ts, src/core/tasks/reconciliation.ts and src/core/tasks/claim-recovery.ts to the 0349/0350 behaviors they implement.
3. Add behavioral tests for uncovered critical paths first: DAG attribution, historical completion proof, dependency chains, epoch replay, canonical lifecycle source discovery, atomic journal publication, interrupted and ambiguous ownership, Git index and committed candidate integrity.
4. Assert observable outcomes (pass/fail, attributed commits, diagnostics, unchanged journals); do not pin incidental wording or internals.
5. Commit the candidate and run the canonical verification once.

## Acceptance criteria

- `pnpm quality:ci` passes on the committed candidate with thresholds, c8 flags, test:source file list and quality.required unchanged.
- Every added test exercises a 0349/0350 provenance or lifecycle behavior and fails if that behavior regresses.
- No test is skipped, excluded or weakened; task.test.ts, cli.test.ts and docs/progress.md are untouched so 0350 lineage attribution stays unambiguous.
- Task notes record baseline and final coverage plus the added test groups.

## Correctness assumptions

- Coverage below threshold was largely a c8 source-map merge defect corrected by 0350 commit 224e25a; remaining gaps must be re-measured before adding tests

## Invariants

- No threshold reduction or exclusion or skipped suite or quality.required weakening;Coverage keeps --all and the existing include/exclude filters;One covered source suite per verification boundary (ADR-0085)

## Required evidence

- Baseline and final pnpm test:coverage percentages on the committed candidate;List of added test groups with the behavior each protects

## Review questions

- Do the new tests assert behavior that matters rather than inflate numbers?;Are thresholds and c8 flags and quality.required verifiably unchanged?

## Counterexample searches

- Tests that pass only because of implementation details;Excluded or skipped files masking remaining debt

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"env NODE_OPTIONS=--max-old-space-size=4096 pnpm quality:ci","evidenceRef":"full static checks plus covered source suite meeting 90/90/95/78 thresholds"}`

## Documentation updates

- Record coverage measurements and added test groups in this task's Notes; 0350 updates docs/progress.md for both tasks.

## Notes

- Final (candidate 851550a, canonical verify run verify-1796490740391-e5ihe5, quality:ci PASS in 1008 s): lines 91.83%, statements 91.83%, functions 98.42%, branches 82.73%. Independent review review-1796491852084-a2s58a by claude-0351-review: pass (2 of 3 source mutations killed; the third was an equivalent guard).
- Baseline (claimed at d23d1c1, canonical `pnpm test:coverage`, tmp/apk/0351-coverage-baseline.log): 1160/1160 tests; lines 91.23%, statements 91.23%, branches 82%, functions 98.14%. The 0350 coverage-map correction alone restored the thresholds; added tests target behavior, not numbers.
- Added in src/core/tasks/lifecycle-worktree.test.ts (18 tests): foreign-commit overlap with dirty files, pre-claim dirty content, bounded attribution output, unhanded second claim, headless release handoff, transient and unparsable contract edits during release, octopus and over-bound merged DAGs, predecessor DAG id/tag/orphan refusals, tampered baseline journal records (unchanged bytes), legacy contract pinning, epoch start refusals, gitlink and staged-deletion candidate integrity, lifecycle source conflict/invalid/non-directory/bound discovery.
- Added in src/cli/command.test.ts (11 tests): claim recovery inspection/refusals, owner transfer idempotence, foreign interrupted intent, unreadable recovery journal, terminal reservation recovery; reconciliation range refusals, idempotent apply and replacement refusal, gate re-derivation of edited/detached records; amendment preview actor/reason/digest binding; accept-attribution refusal of self-authorization, partial SHAs, split path ownership and merge history.
- Pre-existing defect observed, not changed (out of scope): `task reconcile --apply` reports a first application as `alreadyApplied: true` (reconciliation.ts applyHistoricalReconciliation, since 9651891); the journal record itself is correct.
- Recovered from ab4826a / tmp/apk/0351-task-draft.md. The earlier contract assumed ~1409 lines of missing coverage. Independent review of 0350 found that most of that gap was a measurement defect: the epoch process-termination test loaded tsx from the compiled test tree and c8 merged its self-referencing source maps over the tsc maps (review.ts 93% -> 43%). 0350 commit 224e25a corrects the test; replaying the retained 0350 coverage data without the two corrupted process files measured 91.23% lines and statements / 82.01% branches / 98.14% functions.
- Created uncommitted and claimed in the primary checkout after 0350 was released (d23d1c1), so its own completed chain introduces this task file. A workspace flow with a separate creation commit was rehearsed on a disposable clone and failed 0350 scope as same-file ambiguous; the reverted ab4826a/4e1bbe4 path is also avoided by a distinct file name.
- Files changed by 0350 since its claim (task.test.ts, cli.test.ts, docs/progress.md) are forbidden: a completed 0351 commit touching them makes 0350 fail closed as same-file ambiguous (rehearsed).
- Allowed files are every existing source test file except src/core/tasks/task.test.ts and src/cli/cli.test.ts, which 0350 changed since its claim; adding a new test file would require a test:source list change and is out of scope.
