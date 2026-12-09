# Task 0365 - Harden the verification-run journal with containment bounds and structural lifecycle validation

State: doing
Owner: opencode-lifecycle-sprint-2
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: medium
Parallel: false
Depends on: 0354,0356
Tags: lifecycle-sprint,verification-journal

## Goal

The verification-run journal is hardened at its append and read boundaries: append validates journal containment exactly as read does (mirroring the evidence.ts precedent); reads and settle are bounded by generous explicit caps consistent with the lifecycle-sources precedent and fail closed on cap breach with no silent truncation or dropped records; structural started/terminal lifecycle validation (terminal-without-started, duplicate terminals for one runId, conflicting outcomes, endTime before start time, cross-task runId reuse, dangling settledByRunId) fails closed with explicit diagnostics; whole-file fail-closed parsing is preserved.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md
- docs/audits/2026-12-08-lifecycle-corrective.md

## Files allowed to edit

- src/core/tasks/**
- src/core/config/mutation-boundary.test.ts
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Establish failing signals before the fix: a minimal reproducer where a symlinked .agentic/verification-runs.jsonl lets append write through while read rejects (V3 containment asymmetry), and where an oversized journal imposes unbounded reads on gate evaluation (V4); plus fixtures for each structural inconsistency class; record the observations in the audit directory or task notes.
2. Validate the journal path on append exactly as the read path does, mirroring the evidence.ts precedent (lock path and journal path both containment-checked with resolveContainedAgenticPath).
3. Add bounded reads consistent with the lifecycle-sources caps (generous explicit file/record limits) in readVerificationRunRecords and settleInterruptedVerificationRuns; fail closed on cap breach with an explicit diagnostic; no silent truncation and no dropped records; preserve whole-file fail-closed parsing (audit invariant #3).
4. Add structural cross-record lifecycle validation to the read path: terminal-without-started, duplicate terminals for one runId, conflicting outcomes, endTime before start time, cross-task runId reuse, dangling settledByRunId; each fails closed with an explicit diagnostic naming the records.
5. Keep settle semantics unchanged except for the new validation (duplicate-started detection stays; TOCTOU and concurrency semantics are task 0367).
6. Add a sanctioned repair note for torn-write journals to docs/guides/verification-timeout-recovery.md (guide note only, no code change to the parsing contract).
7. Update src/core/config/mutation-boundary.test.ts inventory if new mutation sites are introduced.
8. Add tests: symlinked journal append fails closed; oversized journal fails closed with diagnostic and no truncation; each structural inconsistency fixture fails closed with the named diagnostic; normal journals parse and settle unchanged.

## Acceptance criteria

- append and read enforce identical journal containment (V3 fixed; symlink escape write impossible)
- journal reads are bounded with explicit fail-closed diagnostics; whole-file fail-closed parsing preserved (V4 fixed)
- structural started/terminal inconsistencies fail closed with named diagnostics
- pnpm quality passes
- an ADR entry records the containment, bounds, and structural-validation decisions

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

- Keep the fix narrow. Bounds must be generous; the goal is fail-closed protection, not aggressive truncation.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.

### Failing-signal record (2026-12-09, pre-fix)

Environment: Linux x64, node v24.22.3, uid 1000, checkout at commit 9e4fc26 (post-0370), fast-dist build of `src/core/tasks/verification-runs.ts` at task start. Reproducer: `tmp/apk/0365-repro.mjs` (untracked scratch); captures `tmp/apk/0365-red-run-1.log` (first run; V4 fixture sized 7.52 MB, below the 8 MiB precedent bound) and `tmp/apk/0365-red-run-2.log` (corrected V4 fixture at 9.4 MB). The audit directory is not in this task's allowed files, so observations are recorded here per the 0370 precedent.

- V3 (containment asymmetry, deterministic): with `.agentic/verification-runs.jsonl` symlinked to a file outside the repository, `appendVerificationRunRecord` was ACCEPTED and wrote the record through the symlink into the outside target (escape write confirmed by content inspection), while `readVerificationRunRecords` rejected the same path with the symbolic-link containment refusal. Append validates only the lock path (`verification-runs.ts:303`); read validates the journal path (`verification-runs.ts:320`).
- V4 (unbounded reads, deterministic acceptance): a 9,400,000-byte journal (50,000 valid records, above the 8 MiB lifecycle-sources per-file precedent) was fully parsed and ACCEPTED in ~177 ms with no bound or diagnostic; the first capture also accepted 7,520,000 bytes. No file-size, line, or record cap exists on the read path (`verification-runs.ts:316-346` reads the whole file), and `settleInterruptedVerificationRuns` re-reads it in full. Limitation: the reproducer demonstrates unbounded acceptance rather than measuring resource exhaustion; the defect is the absence of the bound, which the post-fix run shows as fail-closed rejection.
- Structural classes (all deterministic, all ACCEPTED pre-fix where they should fail closed): terminal-without-started, duplicate terminals for one runId, conflicting outcomes for one runId (pass + interrupted), terminal endTime before the started record time, cross-task runId reuse, and dangling settledByRunId (terminal referencing a settledByRunId with no started record anywhere in the journal). A normal started/terminal pair was ACCEPTED as the baseline. Settle detects only duplicate started records (`verification-runs.ts:371-378`).
- Semantic constraints discovered while preparing fixtures (drive the fix): (1) the real verify flow appends the settlement terminal with `settledByRunId = R` before appending the recovery run's own `started(R)` (index.ts:8176 then 8183), and the SIGKILL CLI test asserts that final order, so the dangling-settledByRunId check must be existence-based over the whole journal, not order-based; (2) normal pass/fail terminals legitimately compute `endTime` slightly before the record `time` (index.ts:8487 call site vs the append default), so the temporal class must compare terminal `endTime` against the started record's `time`, not the terminal's own `time`; (3) a crash inside the settle window (terminal appended, recovery `started` never appended) leaves a permanently dangling reference that fails closed until out-of-band repair — recorded for the guide's sanctioned-repair note and the ADR.

### Post-fix verification record (2026-12-09)

- Implementation: `src/core/tasks/verification-runs.ts` — append containment check inside `appendVerificationRunRecordUnlocked` (covers public append and the settlement terminal loop, immediately before each mutation); exported bounds `MAX_VERIFICATION_RUN_JOURNAL_BYTES = 8 MiB` (matching `MAX_LIFECYCLE_FILE_BYTES`) and `MAX_VERIFICATION_RUN_RECORDS = 20_000`; bounded reader (lstat size check, `O_RDONLY | O_NOFOLLOW` open, fstat recheck, size-plus-one sentinel read, changed-while-reading refusal); new `TaskVerificationRunJournalError` with line-number and run-identifier diagnostics; whole-journal structural validation (terminal-without-started, duplicate/outcome-conflicting terminals, endTime before started-record time, cross-task runId reuse, existence-based dangling settledByRunId) running before task filtering; duplicate-started detection unchanged in settle only.
- Post-fix reproducer: `tmp/apk/0365-repro.mjs` post run captured in `tmp/apk/0365-green-run-1.log` — V3 append REJECTED with no escape write, V4 oversized journal REJECTED, all six structural classes REJECTED with named diagnostics, normal-pair baseline ACCEPTED.
- Focused tests: 12/12 pass (pair, round-trip, three settlement tests, corrupted journal, four new hardening tests, CLI SIGKILL, CLI SIGTERM) via fast-dist with `--test-name-pattern="verification run journal|verification run settlement|verification fails closed|unsettled verification run|graceful verification outcome"`.
- Mutation-boundary inventory: 4/4 pass unchanged; `open`/`lstat`/`resolveContainedAgenticPath` are not mutation call sites under the `MUTATION_CALL` pattern, and the existing `verification-runs.ts` file reason is now literally accurate.
- Fixture repairs required by the new temporal class: settlement test pins `appendStarted` time to 2026-01-01 and appends `started(vrun-recovery)` after settlement (mirroring the real settle window order); the skips-settled/duplicate test pins the shared input time. Both pinning changes preserve the asserted behaviors.
- Docs: `docs/task-system.md` journal paragraph extended; ADR-0137 appended to `docs/decisions.md`; `docs/guides/verification-timeout-recovery.md` extended with containment, bounds, structural classes, and the sanctioned repair for a crash inside the settlement window.
