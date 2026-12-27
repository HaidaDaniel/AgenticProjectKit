# Task 0415 - Preview a single bounded test edit for manual delegation

State: doing
Owner: codex-0415-20261227
Mode: maintenance
Lane: implementation
Scope: work,tests
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Give the v0.7.0 preview a local, manual way to inspect a proposed test change for an active APK claim before trusting any code.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/engineering/testing-strategy.md
- src/core/work/contract.ts
- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/core/repository/lifecycle-sources.ts

## Files allowed to edit

- scripts/patch-preview.mjs
- scripts/patch-preview.test.mjs
- docs/guides/patch-preview.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Issue a read-only packet for one small tracked regular UTF-8 test file inside the active owner's allowed scope. Bind a fresh attempt, current candidate, task contract and checkout.
2. Inspect a size-limited JSON proposal against trusted local receipt data and recheck current authority and bytes. Show a review-only literal change or refuse.
3. Provide deterministic local examples and tests for the success and refusal paths without a real worker, network, VM or automatic edits.

## Acceptance criteria

- Reject stale inputs, invalid or expired attempts, out-of-scope files, symlinks, malformed or oversized input and mismatched ownership. No edits, new worktrees, execution of proposals, worker dispatch or task/evidence writes by the preview.
- Document the manual review boundary, validation required after owner edits and the lack of sandboxing, approvals, replay settlement or economic claims.
- Obtain independent review of the committed candidate and current evidence. Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"pilot","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/patch-preview.test.mjs"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD~1 HEAD"}`

## Documentation updates

- docs/guides/patch-preview.md
- docs/progress.md

## Notes

- This is an off-core local pilot on a development branch. Keep APK worker v1 and package publishing behavior unchanged.
