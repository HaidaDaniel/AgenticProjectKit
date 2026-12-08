# Task 0356 - Journal verification run start and terminal outcomes durably

State: doing
Owner: opencode-lifecycle-sprint
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0354,0355
Tags: lifecycle-sprint,verification-journal

## Goal

apk task verify persists a run-started record (runId, taskId, owner, child PID with start identity, start time, checkout identity) before running checks and a terminal record (pass/fail/interrupted) afterwards; a crashed or SIGKILLed verify leaves a durable trace; interrupted runs are classifiable and recoverable through supported commands; existing SIGTERM behavior (gate-eligible fail record plus terminal run event) is preserved.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md

## Files allowed to edit

- src/core/tasks/**
- src/core/agents/**
- src/core/config/mutation-boundary.test.ts
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Append a run-started event before checks execute and a terminal event after; reuse existing append-lock and bounded JSONL patterns; prefer extending the agent run journal (new RUN_EVENTS values are tolerated by older readers but must never be relied on by them) or a dedicated .agentic verification-run journal - record the choice in the ADR.
2. Record child PID plus start identity (boot/process start token) to defend against PID reuse; reuse the liveness and start-identity pattern from src/core/tasks/lock.ts.
3. On abnormal death the started record remains unsettled; a supported recovery path (extend apk task recover or verify resume) classifies it as interrupted and offers safe rerun.
4. Keep evidence-journal semantics unchanged: evidence is still written only after checks complete; interrupted runs produce no gate-eligible evidence.
5. Keep appends bounded and atomic; whole-file fail-closed parsing preserved; no identity-hash input mutation.
6. Add tests: SIGKILL mid-verify leaves an unsettled started record with no evidence and recovery classifies interrupted; SIGTERM preserves the current fail record plus terminal event; normal run writes started and terminal; corrupted journal fails closed.

## Acceptance criteria

- reproduction B: SIGKILL mid-verify leaves a durable started record (no zero-trace death)
- a supported recovery command identifies interrupted runs and allows safe rerun
- SIGTERM behavior unchanged; normal runs unchanged
- pnpm quality passes
- an ADR entry records the journal format and the compatibility decision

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
