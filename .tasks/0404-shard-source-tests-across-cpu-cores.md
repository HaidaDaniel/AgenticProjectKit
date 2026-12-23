# Task 0404 - Shard source tests across CPU cores

State: doing
Owner: claude-test-speed
Mode: maintenance
Lane: tooling
Scope: tests,tooling
Risk: low
Parallel: false
Depends on: none
Tags: none

## Goal

Reduce source suite wall time by running large test files as parallel shards with RAM-backed fixtures

## Context files

- AGENTS.md
- docs/engineering/testing-strategy.md
- scripts/test-source.mjs
- package.json

## Files allowed to edit

- scripts/test-source.mjs
- docs/engineering/testing-strategy.md
- docs/progress.md

## Files forbidden to edit

- src/**
- .github/**
- dist/**

## Steps



## Acceptance criteria

- Every selected source test still runs exactly once
- Coverage thresholds are unchanged and still met
- Fixture and compiler scratch is removed after normal and interrupted runs

## Verification

- `{"id":"check-1","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"check-2","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check"}`

## Documentation updates

- docs/engineering/testing-strategy.md
- docs/progress.md

## Notes

- Operator requested this as a hotfix to main. Two known version-regex failures in task.test.ts belong to blocked task 0402 and predate this change.
