# Task 0486 - Fix residual release-check test regressions

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Type: test
Scope: testing,diagnostics,verification
Risk: low
Parallel: false
Depends on: none
Tags: tests

## Goal

Repair the four residual test failures that block 0480 release:check without weakening doctor, oracle, reclaim or verification behavior.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/doctor/doctor.test.ts
- src/core/security/verdict-oracle.test.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- src/core/doctor/doctor.test.ts
- src/core/security/verdict-oracle.test.ts
- src/core/tasks/task.test.ts
- docs/progress.md

## Files forbidden to edit

- .tasks/**
- .agentic/**
- package.json
- pnpm-lock.yaml
- .github/**
- docs/releases/**

## Steps

1. Correct stale doctor/oracle expectations to match the separate verification-paths check and proven-entry notes; correct the mode-change fixture to leave a clean committed mode change; make the report-profile SIGKILL window deterministic with a selected blocking check.
2. Run focused tests repeatedly and quality:static.
3. Update docs/progress.md and commit the candidate.

## Acceptance criteria

- All focused tests pass deterministically; no production behavior is weakened; quality:static passes; working tree and dist remain clean.

## Verification

- `{"id":"doctor-oracle","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test src/core/doctor/doctor.test.ts src/core/security/verdict-oracle.test.ts"}`
- `{"id":"task-regressions","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern=\"completion at an epoch anchor|window SIGKILL with no selected evidence\" src/core/tasks/task.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`

## Documentation updates

- docs/progress.md

## Notes

- Operator-authorized corrective task for residual failures found during 0480 freeze qualification.
