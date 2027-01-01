# Task 0516 - Record hosted and published v0.6.14 qualification

State: doing
Owner: codex-v0614-publication
Mode: maintenance
Lane: maintenance
Scope: release,qualification
Risk: high
Parallel: false
Depends on: 0515
Tags: release,provenance

## Goal

Record hosted and published v0.6.14 qualification

## Context files

- AGENTS.md
- docs/task-system.md
- docs/releases/intermediate.md
- docs/releases/v0.6.14.md
- docs/releases/index.md
- docs/delivery/workflow-v0.6.13-post-release.md

## Files allowed to edit

- docs/delivery/workflow-v0.6.14-post-release.md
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

1. Recheck PR 19 checkout evidence and tag object against the reviewed 0515 commit.
2. Document the remote SHA and published tag installations with locked integrity and distribution identity.
3. Record upgrade, rollback, counterexamples and platform limits. Leave the default unchanged.

## Acceptance criteria

- Public results distinguish PR checkouts, merge commit and annotated tag.
- Verified live and local reports agree. No private data enters the record.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/workflow-v0.6.14-post-release.md"}`
- `{"id":"publication","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Confirm operator authority, tag and peeled commit on origin, hosted SHA proof, installed package hashes and v0.6.13 rollback against the published record.","evidenceRef":"docs/delivery/workflow-v0.6.14-post-release.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/delivery/workflow-v0.6.14-post-release.md
- docs/progress.md

## Notes

- Use a serial task branch in the stage checkout at capacity. Commit before verification, require independent review and owner gate, then commit the completion card separately.
