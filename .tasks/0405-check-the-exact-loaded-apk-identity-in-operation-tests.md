# Task 0405 - Check the exact loaded APK identity in operation tests

State: doing
Owner: codex-w2-version
Mode: maintenance
Lane: tooling
Type: bugfix
Scope: tests
Risk: medium
Parallel: false
Depends on: 0400,0404
Tags: bugfix

## Goal

Unblock local checks for 0402 by comparing operation identities against the exact package version in source tests for numeric and intermediate builds.

## Context files

- AGENTS.md
- docs/engineering/testing-strategy.md
- docs/releases/intermediate.md
- package.json
- src/core/tasks/task.test.ts
- src/core/tasks/apk-verification.ts
- scripts/test-source.mjs

## Files allowed to edit

- src/core/tasks/task.test.ts
- docs/progress.md

## Files forbidden to edit

- dist/**
- .github/**
- package.json
- pnpm-lock.yaml
- src/core/tasks/apk-verification.ts
- docs/releases/**

## Steps

1. Reproduce the failure on the local build with metadata
2. Check the exact expected package name and complete manifest version including metadata in both tests
3. Retain shim isolation and read-only checks
4. Record scope and limitations without treating this as release qualification

## Acceptance criteria

- Both tests pass on 0.6.6+a and accept the correct stable package
- Missing or substituted version metadata would fail
- No production or release contract changes
- Preserve all operation and path assertions

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- Tests must not hard-code a candidate version or accept an arbitrary version
- No publication or tag
- Preserve local and remote release history

## Required evidence

- Reproducer and focused tests
- Static checks and independent review

## Review questions

- Can an incorrect package name or different metadata pass? Does the fixture read the right package after compilation?

## Counterexample searches

- Missing suffix or wrong version
- Wrong package name
- Spaces and unavailable client paths

## Verification

- `{"id":"operations","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern \"default APK operation resolver|builtin APK operations\" src/core/tasks/task.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD~1 HEAD"}`

## Documentation updates

- Record the test-only correction and qualification boundary in docs/progress.md

## Notes

- Independent of the held 0402 contract. This task does not change any package or release. Existing release branch and exact SHA qualification requirements remain in effect.
