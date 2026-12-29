# Task 0403 - W3 R2 publish approved a and validate its tag

State: canceled
Owner: none
Mode: maintenance
Lane: W3
Scope: release,compatibility
Risk: high
Parallel: false
Depends on: 0402
Tags: W3,invariant,release

## Goal

Codex only. Before claim require separate explicit operator approval naming v0.6.6a and the exact 0402 candidate SHA. OpenCode stops here.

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
- docs/delivery/workflow-v0.6.6-post-release.md
- docs/releases/v0.6.6a.md
- scripts/standalone-qualification.mjs

## Files allowed to edit

- docs/delivery/workflow-v0.6.6a-post-release.md
- docs/releases/index.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml

## Steps

1. Codex only. Before claim require separate explicit operator approval naming v0.6.6a and the exact 0402 candidate SHA. OpenCode stops here.
2. Check native gate, independent review, integration ancestry, exact hosted evidence, remote and local refs and authorization again before creating and pushing only that annotated tag. Never tag lifecycle HEAD. On retry inspect existing refs, never move or replace a tag.
3. Verify published tag object and peeled SHA. Repeat cold and frozen installation and the standalone matrix from the actual tag. Record hashes, CLI, upgrade and rollback results. Only then mark the intermediate index validated.

## Acceptance criteria

- Stop on mismatch or missing evidence. Preserve failed tags and report hold. No stable promotion or consumer changes. R3 and R4 can use this release only after reviewed post-tag evidence and integration.
- An independent expert reviews the full candidate, current native checks and counterexamples. Resolve findings by fix, verify and fresh review before owner gate and done.

## Verification

- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm quality:static","evidenceRef":"docs/delivery/workflow-v0.6.6a-post-release.md"}`
- `{"id":"check-1","type":"automated","required":true,"environment":"local","profile":"report","command":"node dist/cli/index.js lint --json > /dev/null","evidenceRef":"docs/delivery/workflow-v0.6.6a-post-release.md"}`
- `{"id":"qualification","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Record actual approval reference, published annotated object and peeled SHA, cold and frozen lock resolution, SHA-512, dist and CLI identities, upgrade, offline replay and standalone evidence.","evidenceRef":"docs/delivery/workflow-v0.6.6a-post-release.md"}`

## Documentation updates

- docs/delivery/workflow-v0.6.6a-post-release.md
- docs/releases/index.md
- docs/progress.md

## Notes

- One task per checkout. Commit before verification. Use task verify --profile all --command-timeout-ms 1800000. Record manual evidence only for observed outcomes. Commit lifecycle separately. No consumer changes, live sessions or implicit publication.
- cancel: ADR-0150 operator decision on 2026-12-28 retires the unpublished letter sequence. Use numeric 0431, 0433 and 0434. Preserve the original branch and evidence.
