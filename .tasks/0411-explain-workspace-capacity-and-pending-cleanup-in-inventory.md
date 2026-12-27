# Task 0411 - Explain workspace capacity and pending cleanup in inventory

State: doing
Owner: codex-0411-20261227
Mode: maintenance
Lane: implementation
Scope: workspaces,cli
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Deliver the read-only R01 and R03 diagnostic slice for the independent v0.6.7 preview without VM tooling or changes to destructive cleanup.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/engineering/testing-strategy.md
- docs/research/v067-removal-baseline.md
- src/core/repository/lifecycle-sources.ts
- src/core/workspaces/index.ts
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/workspaces/capacity.ts
- src/cli/commands/workspaces.ts
- src/cli/cli.test.ts
- dist/core/workspaces/**
- dist/cli/commands/workspaces.js
- docs/task-system.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Derive operating headroom from non-bare non-prunable registrations including the primary. Distinguish managed records and observed ownership from lifecycle authority.
2. Report a fixed reason and a non-destructive next step for incomplete, saturated, recovery-only and pending states. Explain scope of a held cleanup.
3. Check limits, incomplete inventory, linked roots, pending removal and read-only behavior. Build and test committed CLI output.

## Acceptance criteria

- Keep inventory fields and exit behavior compatible. No new path disclosure, eligibility grants, auto-cleanup, higher limits or protocol changes.
- Expose numeric headroom only when the inventory supports it. Treat an unreadable removal intent conservatively. Pending cleanup is distinct from writer authority.
- Cover 27/28/31/32/33 and 127/128/129 as well as empty, stale and ambiguous states. No VM execution.
- Obtain independent review of the committed candidate and current evidence. Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"inventory","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern \"workspace inventory|workspace capacity\" src/cli/cli.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"distribution","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm build && test -z \"$(git status --porcelain --untracked-files=all -- dist)\" && node dist/cli/index.js workspaces inventory --json > /dev/null && git diff --check HEAD~1 HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/progress.md

## Notes

- No VM is needed. Hosted and standalone release qualification remain separate.
