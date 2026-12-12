# Task 0380 - Qualify exact release candidate SHA in hosted Quality

State: done
Owner: codex-v066-ci
Mode: maintenance
Lane: implementation
Type: deployment
Scope: ci,docs
Risk: medium
Parallel: true
Depends on: none
Tags: deployment

## Goal

Qualify the exact v0.6.6 candidate SHA on hosted GitHub Actions without merging to main.

## Context files

- AGENTS.md
- .github/workflows/quality.yml
- docs/task-system.md

## Files allowed to edit

- .github/workflows/quality.yml
- docs/progress.md

## Files forbidden to edit

- src/**
- dist/**
- docs/releases/**

## Steps

1. Preserve the existing Quality job and add same-repository PR head qualification for the feature branch.
2. Pin the exact checkout and bind run identity to the checked SHA.

## Acceptance criteria

- Existing PR merge and main push checks keep their semantics and name.
- Only the agreed same-repository feature branch gains the exact PR head check using the full release check and unchanged permissions, pins, thresholds and parity checks.
- The job rejects revision mismatch before qualification and reports its checked full SHA and run identity.

## Correctness assumptions

- The deployed environment may restart or contain configuration from a prior version.

## Invariants

- A failed rollout does not leave an unready or irrecoverable deployment.

## Required evidence

- Install, restart, upgrade, readiness, permissions, persistence, and rollback evidence.

## Review questions

- What state remains if deployment fails after configuration or schema mutation?

## Counterexample searches

- Search clean-host, restart-during-upgrade, missing-permission, stale-config, and rollback paths.

## Verification

- `{"id":"diff","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD^ HEAD"}`
- `{"id":"workflow-observation","type":"manual","required":true,"environment":"live","profile":"deterministic","instruction":"Inspect actual revision-selection fixture output, security boundary, and unchanged suite on the committed workflow.","evidence":"docs/progress.md"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Obtain independent review before completion. Hosted proof on the future integrated release candidate belongs to 0361.
