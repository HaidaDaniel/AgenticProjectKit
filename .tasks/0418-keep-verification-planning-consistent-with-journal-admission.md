# Task 0418 - Keep verification planning consistent with journal admission

State: doing
Owner: codex-0418-20261227
Mode: maintenance
Lane: implementation
Scope: verification,cli
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Ensure opt-in read-only verification planning cannot recommend reuse or execution for duplicate verification starts that the ordinary verifier would refuse.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/guides/verification-timeout-recovery.md
- src/core/tasks/index.ts
- src/core/tasks/timeline.ts
- src/core/tasks/verification-runs.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- dist/core/tasks/index.js
- docs/guides/verification-timeout-recovery.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Reproduce a duplicate start after a pass and after an interruption. Reject ambiguous run IDs before reporting actions or comparing a plan. Preserve ordinary journal readers and settlement.
2. Verify refusal, redaction and no side effects, including guarded verification. Cover ordinary reuse and unambiguous interrupted histories.

## Acceptance criteria

- No check is launched, settled or reused for an ambiguous journal by planning or the optional guard. The failure must not expose run IDs or private journal text.
- Do not add automatic retry or change developer or consumer configuration. Use local fixtures only.
- Obtain independent review of the committed candidate and current evidence. Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"plan","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-concurrency=1 --test-name-pattern 'verification plan|guarded verification|verification run settlement skips|CLI task timeline' src/core/tasks/task.test.ts src/cli/cli.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check 0c2b359 HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/guides/verification-timeout-recovery.md
- docs/progress.md

## Notes

- A duplicate started record with a single terminal is accepted by the parser but rejected during settlement. Keep the existing per-task isolation.
