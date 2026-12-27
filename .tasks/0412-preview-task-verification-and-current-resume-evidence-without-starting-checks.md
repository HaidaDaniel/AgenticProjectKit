# Task 0412 - Preview task verification and current resume evidence without starting checks

State: doing
Owner: codex-0412-20261227
Mode: maintenance
Lane: implementation
Scope: verification,cli
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Provide a read-only verification preflight for the v0.6.8 preview. Explain profile selection, external checks, current reuse and scope issues before expensive execution.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/guides/verification-timeout-recovery.md
- src/core/tasks/index.ts
- src/core/tasks/verification-runs.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts
- dist/core/tasks/index.js
- dist/cli/commands/task.js
- dist/cli/command-registry.js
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

1. Expose apk task verify --plan for an active task and its registered owner. Support text and JSON, optional --profile and --resume.
2. Share the same evidence reuse predicate with verification. Classify external, skipped, run, reusable and blocked checks. Fail closed on unknown scope and unsettled runs without writing or settling anything.
3. Test fresh and stale evidence, owner mismatch, profile filtering, manual or live checks, CLI parsing, no checks run and unchanged journals.

## Acceptance criteria

- Plan mode never runs checks, grants a pass, appends evidence, settles prior runs or changes a task. Reject mixed plan and recording or execution-only flags before any mutations.
- No change to the real verification path or freshness policy. Report candidate and check identifiers with no raw command text or journal data. Document advisory scope and limitations.
- Obtain independent review of the committed candidate and current evidence. Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"planning","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-concurrency=1 --test-name-pattern \"verification plan|resume reuses|resume does not reuse|resume is not used|ownerless resume|CLI task verify\" src/core/tasks/task.test.ts src/cli/cli.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD~1 HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/guides/verification-timeout-recovery.md
- docs/progress.md

## Notes

- This is a separate development branch. No external CI prediction, automatic retry, persistent cache or new authority.
