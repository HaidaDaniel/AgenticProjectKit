# Testing architecture report

## Inventory

- 25 test files, 38,958 lines, 1,275 tests at the qualified checkpoint.
- Largest files:
  - `src/core/tasks/task.test.ts` — 19,842 lines, 542 tests, 487
    `withTempDirectory` mentions, 15 setup helpers;
  - `src/cli/cli.test.ts` — 6,069 lines, 173 tests;
  - `src/cli/command.test.ts` — 2,778 lines;
  - `src/core/templates/renderer.test.ts` — 1,065 lines;
  - `src/core/tasks/lifecycle-worktree.test.ts` — 904 lines.
- `scripts/test-source.mjs` compiles TypeScript to a temporary cache directory
  and runs compiled tests with source maps.
- `pnpm test:coverage` uses c8 with thresholds 90/78/95/90. The canonical release
  check passed at 91.45/82.68/98.26/91.45 on Node 22.22.1.

Raw data: `measurements/test-toolchain.json`.

## What works well

- Real Git repositories and real process tests are used for crash/guardian
  behavior; not mock-only.
- Candidate/baseline/historical-gate tests are strong and fail closed.
- Source and compiled parity is tested through the source runner.
- Coverage thresholds are enforced and were not lowered.
- Crash injection covers SIGKILL/SIGTERM, publication windows, guardian death,
  PID reuse and preservation removal.

## Observed problems

### Monolithic test files

`task.test.ts` contains contract parsing, ownership, verification, gate,
history, review, recovery, workspaces and preservation tests. A failure gives
limited domain isolation, and the file is expensive to read/change.

### Fixture duplication

487 `withTempDirectory` uses and 15 setup helpers create similar repositories,
task files, agents and Git commits. Some duplication is valuable for isolation,
but there is no small shared fixture library for common lifecycle shapes.

### Coverage/toolchain fragility

On Node 24.22.3, c8 coverage OOMed at 4 GB and 6 GB heap. The same suite passed
under pinned Node 22.22.1. This is a real CI/toolchain risk, not a reason to
lower coverage. It should be investigated as test architecture + runtime
memory, not hidden by reducing thresholds.

### Flaky timing in process tests

A CLI SIGKILL test asserted recovery immediately after the orphan died while
the guardian could still be exiting. It was stabilized by waiting for the
guardian identity to clear. This is a class of risk: process tests should wait
on observable state, not fixed delays.

### Expensive real-Git fixtures

Many tests create real repositories, commits, worktrees and journals. This is
appropriate for correctness but makes the suite slow and sensitive to host load.

## Coverage gaps / weak spots

- No committed end-to-end dependent-task test before this phase; a legacy
  dependency regression was added in 0360.
- No committed three-source preservation conflict fixture (F03).
- No committed writer-race test for every F02 writer.
- No committed relocation/export test (F05).
- No large-history performance test in the normal suite; F07 is a separate
  measurement.
- No test that exercises a complete checkout-scoped writer fence under
  contention.
- Node 24 memory behavior is not covered by a portable CI job.

## Recommended direction

1. Split `task.test.ts` by domain: contract, ownership, verification, gate,
   review, recovery, workspaces, preservation.
2. Extract a fixture library for: task file, registered agent, claimed repo,
   committed implementation, verification evidence, review, done, managed
   workspace, preservation receipt, crash/guardian harness.
3. Add focused fault-injection helpers that pause at named publication
   boundaries instead of fixed sleeps.
4. Keep real process tests for containment and crash consistency.
5. Add a bounded large-history benchmark as a separate optional report, not a
   mandatory slow unit test.
6. Investigate Node 24 c8 memory with heap profiling; keep Node 22 pinned until
   resolved.
7. Do not reduce coverage thresholds or delete regression tests.

## Cost/risk

Splitting tests and extracting fixtures is low-risk and high-benefit. Changing
the source runner or coverage tool is medium-risk and should be separate.
