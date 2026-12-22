# Task 0400 - Support intermediate Git builds in release tooling

State: review
Owner: opencode-w3-impl
Mode: maintenance
Lane: W3
Scope: release,compatibility
Risk: high
Parallel: false
Depends on: 0399
Tags: W3,invariant

## Goal

Implement the W3.0 intermediate version checks in the existing docs tooling with fixture coverage.

## Context files

- AGENTS.md
- docs/decisions.md
- docs/task-system.md
- docs/releases/intermediate.md
- docs/releases/index.md
- docs/product/maturity-and-compatibility.md
- docs/releases/orchestration-pin.md
- package.json
- .github/workflows/quality.yml
- scripts/check-docs-consistency.mjs
- scripts/check-docs-consistency.test.mjs
- src/cli/version.ts

## Files allowed to edit

- scripts/check-docs-consistency.mjs
- scripts/check-docs-consistency.test.mjs
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml

## Steps

1. Implement the W3.0 intermediate version checks in the existing docs tooling with fixture coverage.
2. Separate the numeric stable sentinel, candidate package claim and intermediate index. Validate tag, build and note mapping from data. Keep historical numeric documents valid.

## Acceptance criteria

- Exercise all a through d pairs, invalid letters, mismatch, duplicate, missing note, accidental stable promotion, earlier numeric candidate and normal next stable fixtures. Reject build-only ordering and premature validation.
- Do not bump the actual version, change CI, publish, modify stable guidance or require a consumer. Explain recovery from a failed qualification.
- An independent expert reviews the full candidate, current native checks and counterexamples. Resolve findings by fix, verify and fresh review before owner gate and done.

## Verification

- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/releases/index.md"}`
- `{"id":"check-1","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null","evidenceRef":"docs/releases/index.md"}`

## Documentation updates

- docs/releases/index.md
- docs/releases/intermediate.md
- docs/progress.md

## Notes

- One task per checkout. Commit before verification. Use task verify --profile all --command-timeout-ms 1800000. Record manual evidence only for observed outcomes. Commit lifecycle separately. No consumer changes, live sessions or implicit publication.
