# Task 0364 - Make doneTask crash-consistent and idempotent

State: doing
Owner: opencode-lifecycle-sprint
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0354,0356,0363
Tags: lifecycle-sprint,done-consistency

## Goal

apk task done is crash-consistent and idempotent: a crash between the completion-evidence append and the task-file write does not produce a duplicate completion record that permanently blocks the historical gate (uniqueness-guarded append plus resumable done); a crash between the task-file write and the run-log done append is recoverable without re-appending completion evidence; reservation release is idempotent and covered by supported recovery (verifying whether recoverTerminalReservation already covers Window C); each window gets a crash-injection test without mocks for the crash itself; no synthetic PASS.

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
- src/cli/command-registry.ts
- docs/cli-commands.md
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Establish failing signals before the fix: crash-injection reproducers for Window A (crash between the completion-evidence append and the task-file write in doneTask, src/core/tasks/workflow.ts, leaving a second completion record on re-run and a permanent gate block), Window B (crash between the task-file write and the run-log done append leaving a done task without its done event), and Window C (crash between the run-log append and reservation release); record the observations in the audit directory or task notes.
2. Window A: make the completion append idempotent using appendTaskEvidence's existing uniqueness parameter (src/core/tasks/evidence.ts) keyed on (taskId, candidate subject, agent, type=completion) so a re-run after a crash detects the existing completion record and proceeds to the task-file write instead of appending a duplicate.
3. Window A recovery: extend the supported recovery path (apk task recover / claim-recovery.ts) to detect and classify duplicate completion records left by a crash before the uniqueness guard existed, with an operator-legal repair; manual journal editing stays forbidden.
4. Window B: allow resumable done on a task already in done state that lacks its run-log done event, completing the sequence without re-appending completion evidence (guarded by the same uniqueness key).
5. Window C: verify whether recoverTerminalReservation already releases a leaked reservation on a done task; if it does, add a regression test proving it; if not, make release idempotent and covered by recovery.
6. Add a crash-injection test per window (no mocks for the crash itself) plus a re-run idempotency test; keep the 0355/0362/0363 historical-gate semantics intact (a single gate-eligible completion record).
7. Record the doneTask crash-consistency design and the recovery behavior in an ADR (docs/decisions.md).

## Acceptance criteria

- a crash in any doneTask window leaves a state that a supported command classifies and repairs without manual journal editing
- re-running done after a Window-A crash does not append a duplicate completion record and does not permanently block the gate
- Window B re-run completes the run-log done event without re-appending completion evidence; Window C is proven recoverable or fixed
- crash-injection tests cover all three windows without mocking the crash itself; pnpm quality passes
- an ADR entry records the crash-consistency design and recovery behavior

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

## Notes

- Keep the fix narrow. Crash injection uses real process termination in tests, not mocks; reproduction limits stay explicit.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- Step 1 failing-signal record (pre-fix, HEAD 6281705, dist built from the same tree; Node v24.22.3, pnpm 10.28.1, Linux):
  - Reproducer: tmp/apk/repro-0364.mjs (node --test, 3/3 pass; captured output tmp/apk/repro-0364-prefix.log). Each window's persisted state is produced by a REAL child node process calling the REAL exported doneTask primitives in the exact doneTask persistence order, then terminating itself with a real SIGKILL (the established pattern from task.test.ts:16264). The crash itself is never mocked.
  - Injection-seam limits evaluated and rejected: doneTask has no injectable seam; in-function fault injection was ruled out because lock publication requires a .tasks directory write (lock.ts:340-353), run-log reads degrade to diagnostics instead of throwing (lifecycle-sources.ts:611-616), and FIFO shards are refused by lifecycle discovery (lifecycle-sources.ts:369-371). The child therefore mirrors the doneTask persistence tail (completion append -> task-file write -> run-log done append -> reservation release) with the real functions; this is a faithful state reconstruction, not a call into doneTask itself.
  - Window A observed: after the child SIGKILL between the completion append and the task-file write, a real doneTask re-run appended a SECOND completion record (runIds completion-1796762225455-child and completion-1796762225688-dgbecu); the task reached done but the historical gate then failed closed with "Task 0007 is done but 2 gate-eligible completion records exist; duplicated or forged completion history fails closed." and no supported command could repair it (manual journal editing is forbidden).
  - Window B observed: after the child SIGKILL between the task-file write and the run-log done append, the real doneTask re-run was rejected with "Task 0007 is done; expected one of: doing, review."; the done run event stayed permanently missing (0 done events) and no completion evidence was re-appended.
  - Window C observed: after the child SIGKILL between the run-log done append and reservation release, the existing supported recovery recoverTaskClaim already releases the leaked terminal reservation (applied=true; diagnostic "Released the terminal orphan reservation for done state without changing lifecycle evidence."), leaving the reservation absent. Step 5 is therefore a regression-test task, not new machinery.
  - Hypotheses vs proven root cause: the duplicate-completion block and the missing-done-event rejection are proven by direct observation above, not hypotheses. The root cause is the non-atomic doneTask persistence sequence (three separate durable writes with no idempotent resume path), confirmed by reading workflow.ts:464-580.
- Fix design (implemented after this record): Window A - doneTask detects a surviving gate-eligible completion record for the task and reuses its runId instead of appending, with appendTaskEvidence's uniqueness guard as the fail-closed net, and a candidate-change check between the persisted record and the current gate subject; Window B - doneTask on an already-done task with no run-log done event resumes by appending the done event with the surviving completion's runId and releasing the reservation, without re-appending evidence or re-running the gate; duplicate completion records left before this fix are classified with a new supported command surface (apk task recover --keep-run-id ... --apply) that appends a committed deduplication recovery record the historical gate honors; Window C stays covered by recoverTaskClaim and gains a regression test. Crash-injection tests per window use real SIGKILL child processes; the pre-fix reproducers above are flipped to post-fix expectations and re-run as evidence.
- Post-fix evidence (Node v24.22.3, pnpm 10.28.1, Linux; dist rebuilt from the same tree):
  - Focused suite: 6 new crash-consistency tests (real-SIGKILL windows A/B/C, duplicate classification via classifyDuplicateTaskCompletions with idempotent re-application and different-keep refusal, non-gate-eligible completion refusal with no second append, fully-completed re-run legacy rejection) plus the 2 existing done/duplicate tests refactored onto the shared prepareCommittedDoneTask/completeCommittedDoneTask fixtures: 8/8 pass via the compiled-workspace focused runner.
  - Post-fix reproducer: tmp/apk/repro-0364.mjs flipped to post-fix expectations, node --test 3/3 pass (captured output tmp/apk/repro-0364-postfix.log): Window A re-run reuses the persisted completion runId with exactly one completion record and a passing gate; Window B re-run appends exactly one done event bound to the persisted runId with no evidence re-append; Window C keeps the historical rejection and recoverTaskClaim releases the leaked reservation idempotently (applied then alreadyApplied), state stays done.
  - pnpm exec tsc --noEmit -p tsconfig.json clean; pnpm lint clean; rm -rf dist && pnpm build clean.
  - Docs: docs/task-system.md Completion-gate crash-consistency paragraph and the recovery --keep-run-id classification paragraph added; ADR-0133 appended to docs/decisions.md.
- Scope expansion (recorded after candidate 120d88f): canonical verify failed on one suite test, "command-handler help options are represented by the canonical reference registry" (src/cli/command.test.ts:280) — the task recover help now exposes --keep-run-id, but the canonical registry usage for task recover (src/cli/command-registry.ts) did not list it. Adding the flag to the registry usage/description is the minimal fix, so src/cli/command-registry.ts was added to Files allowed to edit. No other suite failure (1226/1227 pass on the candidate).
- Scope expansion 2 (recorded after candidate be95d2d and operator-approved amendment epoch epoch:0e8069bf...): the registry change made the generated CLI reference block in docs/cli-commands.md stale, failing "CLI command registry keeps help and the public reference aligned" and "workspace CLI help, registry and reference agree with executable parsing" (src/cli/cli.test.ts:256,1374) plus scripts/check-docs-consistency.mjs. The block was regenerated from the compiled registry (tmp/apk/regen-cli-reference.mjs; single-line change on the task recover entry; docs consistency check passes; both tests pass in the focused runner). docs/cli-commands.md was added to Files allowed to edit; a second operator-approved amendment epoch is required for the contract change.
