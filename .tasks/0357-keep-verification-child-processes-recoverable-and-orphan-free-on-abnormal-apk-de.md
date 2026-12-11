# Task 0357 - Keep verification child processes recoverable and orphan-free on abnormal apk death

State: done
Owner: opencode-v066-continuation
Mode: maintenance
Lane: implementation
Type: security
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0354,0356,0365,0366,0367
Tags: lifecycle-sprint,process-lifecycle

## Goal

Verification child processes must not become undetectable orphans when the apk process dies (including SIGKILL): the run journal records child PID plus start identity; a supported recovery path terminates only recorded children whose start identity verifies; never use global pkill/killall; prefer process-group containment on supported platforms so the tree dies with the parent where possible.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/guides/verification-timeout-recovery.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md

## Files allowed to edit

- src/core/tasks/**
- src/cli/commands/task.ts
- src/core/agents/**
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Audit current spawn/terminate paths (runTaskCommand, terminateTaskProcessTree, CLI SIGINT/SIGTERM handlers in src/cli/commands/task.ts) and document the gaps in the audit directory or ADR.
2. On POSIX, spawn checks in a dedicated process group where compatible with existing stream handling; on abort signal the group, not only the direct child.
3. Recovery reads unsettled run records, validates PID liveness and start identity (reject PID reuse), and terminates only those processes with a bounded auditable action; Windows uses taskkill /T against recorded PIDs with the same identity checks.
4. Extend docs/guides/verification-timeout-recovery.md with an apk-death and orphan-process section (the guide currently covers only the timeout case).
5. Add tests: SIGKILL reproduction leaves the child recorded and recoverable; recovery is a no-op under PID reuse; no global kill commands exist in src (grep test).

## Acceptance criteria

- reproduction D: after SIGKILL the orphan is recorded and recoverable via a supported command
- recovery never touches unrelated processes and is a no-op on PID reuse
- no pkill/killall usage in src
- pnpm quality passes
- an ADR entry records the containment and recovery design

## Correctness assumptions

- Inputs, callers, and dependencies may be malicious or compromised.

## Invariants

- Unauthorized actors cannot cross the protected capability boundary.

## Required evidence

- Negative-path, fail-closed, leakage, privilege, and auth-boundary results.

## Review questions

- Is any default, error path, or fallback more permissive than the success path?

## Counterexample searches

- Search missing credentials, confused deputy, privilege escalation, injection, and secret-in-log paths.

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/guides/verification-timeout-recovery.md

## Notes

- Prefer explicit denial over heuristic sanitization.
- Orphan recovery builds on the hardened run journal (0365), the proven crash-consistent recovery semantics (0366), and unambiguous run ownership (0367); rewired 2026-12-08 per the corrective audit decision.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
