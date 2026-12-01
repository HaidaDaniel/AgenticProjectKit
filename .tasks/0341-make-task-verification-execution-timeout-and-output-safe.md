# Task 0341 - Make task verification execution timeout- and output-safe

State: done
Owner: opencode-verify-audit
Mode: maintenance
Lane: verification
Type: bugfix
Scope: verification,process,diagnostics,cli,config
Risk: high
Parallel: false
Depends on: none
Tags: bugfix,verification,process,diagnostics,cli,config

## Goal

Correct task-verification process outcome classification, bounded output handling, child-tree termination, configurable timeout/output limits, and actionable diagnostics without weakening candidate binding.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts
- src/core/config/schema.ts
- src/core/config/types.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/core/config/schema.ts
- src/core/config/types.ts
- src/core/config/schema.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .tasks/archive/**
- package.json
- pnpm-lock.yaml
- .github/**
- .agentic/**
- docs/releases/**

## Steps

1. Reproduce the current real Node timeout (code null, SIGTERM, killed true) and maxBuffer overflow separately with short synthetic commands; do not wait ten minutes.
2. Replace the exec-based default task command runner with a spawn-based runner that drains stdout and stderr, keeps bounded sampling, and never fails an otherwise successful command solely for output volume.
3. Add explicit process outcomes and metadata for timeout, output overflow/truncation, external signal, cancellation, spawn failure, and observed exit, including duration and configured limits.
4. Terminate the child process tree on timeout, overflow, and cancellation using a POSIX process group with SIGTERM then SIGKILL escalation and a Windows fallback; drain pipes to avoid hangs.
5. Add a validated CLI command-timeout override and a bounded config default; keep the ten-minute default and reject zero, negative, non-finite, and excessive values.
6. Add optional bounded output capture limits and streaming to an explicit evidence/scratch file only when requested; never store raw output by default.
7. Make timeout, overflow, signal, cancellation, and spawn-failure reasons actionable and distinguish them in verification output and next-step guidance.
8. Add regression tests with synthetic long-running, SIGTERM-ignoring, noisy, cancelled, missing-command, and exiting commands using short millisecond bounds.
9. Update CLI help, command registry, task-system documentation, and decisions for the new limits and flags.

## Acceptance criteria

- A real child-process timeout is reported as timeout with the configured millisecond limit, not as an external signal.
- A command that exits zero while emitting more than the capture limit passes and reports bounded/truncated output instead of an unknown maxBuffer failure.
- Timeout, output overflow, external signal, cancellation, spawn failure, and observed nonzero exit are distinct machine-readable outcomes with duration and limit metadata.
- Long-running descendant processes are terminated on timeout, overflow, and cancellation, with SIGKILL escalation for processes that ignore SIGTERM.
- CLI and config timeout overrides are validated and bounded; the default remains ten minutes and an invalid override fails with actionable guidance.
- No change weakens candidate binding, ownership, or evidence integrity, and no test waits for the default ten-minute timeout.
- Existing focused task verification tests and the full source suite pass.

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

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source","artifact":"test-report:pnpm-test-source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md

## Notes

- Audit evidence: Node exec timeout yields code null, signal SIGTERM, killed true, no timedOut or ETIMEDOUT; the current classifier reports outcome=signal with timeoutUnconfirmed.
- Audit evidence: a zero-exit command writing 3 MiB fails with outcome=unknown and stdout maxBuffer length exceeded; the 2 MiB cap is not documented.
- Keep the default ten-minute timeout; configurability must not disable the bound.
