# Task 0503 - Require distinct designated jobs in hosted release proof

State: doing
Owner: codex-0614-fix
Mode: maintenance
Lane: maintenance
Scope: qualification,ci
Risk: high
Parallel: false
Depends on: 0502
Tags: corrective

## Goal

Accept only the two documented workflow jobs with distinct identities and valid attempts.

## Context files

- AGENTS.md
- docs/task-system.md
- scripts/check-release-head.mjs
- scripts/check-release-head.test.mjs
- docs/releases/intermediate.md

## Files allowed to edit

- scripts/check-release-head.mjs
- scripts/check-release-head.test.mjs
- docs/releases/intermediate.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- package.json
- pnpm-lock.yaml
- .github/**
- dist/**
- src/**

## Steps

1. Reproduce acceptance of a similar name, repeated or missing IDs and attempt zero.
2. Match the workflow names exactly and check role consistency, selector, job IDs and attempts. Preserve retry and checkout checks.
3. Exercise the proof CLI and update the observation procedure.

## Acceptance criteria

- An unrelated job, ambiguous identity or invalid attempt cannot qualify. Correct first attempts and retries still pass.
- No hosted changes or additional workflow runs.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/check-release-head.test.mjs","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/releases/intermediate.md
- docs/progress.md

## Notes

- Use the pinned handoff in docs/handoff/v0613-corrections.md. Require a separate reviewer. Preserve published release evidence.
