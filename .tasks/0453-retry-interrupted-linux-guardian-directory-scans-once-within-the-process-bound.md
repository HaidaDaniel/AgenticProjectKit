# Task 0453 - Retry interrupted Linux guardian directory scans once within the process bound

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: verification,recovery,workspaces
Risk: high
Parallel: false
Depends on: 0446
Tags: invariant

## Goal

Prevent a transient procfs directory-entry lstat race from leaving a completed native operation fenced. Preserve refusal under uncertain process identity. This is a development-line repair after the frozen v0.6.10 candidate.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/audits/v066-n1/README.md
- docs/guides/branch-policy.md
- src/core/tasks/verification-processes.ts
- src/core/tasks/index.ts
- src/core/repository/lifecycle-removal.ts
- src/core/workspaces/index.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/tasks/verification-processes.ts
- src/core/tasks/task.test.ts
- dist/core/tasks/verification-processes.js
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json
- docs/releases/**
- .tasks/0447-*

## Steps

1. Reproduce the Linux directory iteration failure from main Quality run 52720338478 attempt 1. Distinguish a disappearing numeric PID at lstat from missing procfs, malformed stat data, a foreign host, I/O errors and an incomplete scan.
2. Retry directory enumeration from the start at most once after a numeric PID lstat ENOENT or ESRCH. Require clean end of iteration before reporting no survivors. Preserve the total numeric entry budget across scans, existing identity, session and marker checks, and every other error. Never retry a native Git operation or issue a signal.
3. Use deterministic tests for both transient codes, a survivor after the interruption, retry exhaustion, nonmatching errors, and the cumulative bound. Retain refusal and restart coverage. Refresh the committed build and record scope in progress.

## Acceptance criteria

- Reproduced failure passes only after a complete scan. A survivor still blocks, exhausted or unrelated errors remain unresolved. No change to publication, task protocols, stored receipts, Git execution or frozen release payloads.
- Keep 0447 on hold separately. Include neither its task file nor its evidence in this candidate.

## Verification

- `{"id":"recovery","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'guardian|^guarded verification|^verification detects|^workspace records bind|^C1 .*native|^N1 recovery accepts|^post-restart' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/progress.md

## Notes

- Plan at ace56ac0271b57a65fec8a41e61c7608cf11945d in docs/handoff/apk-through-v0612.md. Use a serial task branch from stage with a free contract. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Obtain independent review on the committed candidate before gate and owner completion. Preserve the candidate and lifecycle commit separately. No publication or consumer mutation.
