# Task 0482 - v0.6.13 Publish only the approved tag and prove rollback

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: release,publication,post-tag
Risk: high
Parallel: false
Depends on: 0481
Tags: v0613,release,provenance

## Goal

Codex only. OpenCode stops here. Require completed 0481 and separate explicit operator approval naming v0.6.13 and the full qualified 0493 SHA before claim. Follow the repository publication procedure.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.12.md
- docs/releases/orchestration-pin.md
- docs/guides/consumer-migration.md
- docs/guides/installation-identity.md
- docs/delivery/v0612-remote-qualification.md
- docs/delivery/workflow-v0.6.12-post-release.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs

## Files allowed to edit

- docs/delivery/workflow-v0.6.13-post-release.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- src/**
- dist/**
- docs/releases/**

## Steps

1. Recheck authority, independent review, current hosted head, retained original candidate and prior tag locally and on origin. Read the new remote qualification. Reconcile existing refs and receipts before any write or retry. Verify the v0.6.12 tag object 317e9847d4edc27305aea6e11590208b6c0efaee and peeled commit fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8 locally and on origin.
2. Publish only the approved annotated tag on the original payload. Never tag a proof or lifecycle commit. Never replace, move or delete an existing tag. Confirm object identity and peeled commit on both sides.
3. Run standalone qualification with --mode post-tag-ref --package-dir . --ref v0.6.13 --prior-ref v0.6.12 from the approved exact checkout. Repeat cold, frozen and offline installs, independent archive comparisons, all shipped bytes and bins, workspace controls, installed collaboration and consumer checks, worker compatibility, gate replay and rollback.
4. Re-read origin and obtain post-tag expert review. Preserve failed results. Commit only a sanitized post-tag record and progress on the separate branch, retaining private approval out of tree.

## Acceptance criteria

- The observed tag object peels to the approved 0493 payload. Independent retrieval and all post-tag outcomes match. Any uncertainty holds promotion and leaves the tag intact.
- Task planning does not grant tag authority. Keep the old installation guidance and all other repositories unchanged.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/workflow-v0.6.13-post-release.md"}`
- `{"id":"publication","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Verify explicit approval reference, immutable tag and peel, independently retrieved archive hashes, installed package and workspace results, prior replay, rollback and post-tag review.","evidenceRef":"docs/delivery/workflow-v0.6.13-post-release.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/delivery/workflow-v0.6.13-post-release.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Record real external observations after the final run. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Use Node 22.24.0 and pnpm 12.31.0 on a clean exact checkout with verified dist before each mode. Run node scripts/qualify-collaboration.mjs --installed <package-directory> against the actual fresh installation. Preserve every exit and private receipt outside the payload.
