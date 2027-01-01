# Task 0517 - Promote validated v0.6.14 installation guidance

State: doing
Owner: codex-v0614-publication
Mode: maintenance
Lane: maintenance
Scope: release,installation
Risk: high
Parallel: false
Depends on: 0516
Tags: release,provenance

## Goal

Promote validated v0.6.14 installation guidance

## Context files

- AGENTS.md
- docs/task-system.md
- docs/releases/intermediate.md
- docs/releases/v0.6.14.md
- docs/releases/index.md
- docs/delivery/workflow-v0.6.14-post-release.md

## Files allowed to edit

- README.md
- CHANGELOG.md
- docs/releases/index.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/releases/intermediate.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- src/**
- dist/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/v0.6.14.md
- docs/releases/orchestration-pin.md

## Steps

1. Check the reviewed publication record, live tag and prior rollback target.
2. Promote the stable marker, installation commands and support guidance together.
3. Preserve the historical notes, separate supervised pin and rollback limitations.

## Acceptance criteria

- All default examples recommend the verified v0.6.14 and identify v0.6.13 as the tested previous version.
- Document the receipt and legacy dependency limitations. No consumer changes.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm quality:static","evidenceRef":"docs/releases/index.md"}`
- `{"id":"publication","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Confirm operator authority, tag and peeled commit on origin, hosted SHA proof, installed package hashes and v0.6.13 rollback against the published record.","evidenceRef":"docs/delivery/workflow-v0.6.14-post-release.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- README.md
- CHANGELOG.md
- docs/releases/index.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/releases/intermediate.md
- docs/progress.md

## Notes

- Use a serial task branch in the stage checkout at capacity. Commit before verification, require independent review and owner gate, then commit the completion card separately.
