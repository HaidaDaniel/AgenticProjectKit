# Task 0529 - Publish the authorized v0.6.15 tag and verify the installed result

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: release,publication
Risk: high
Parallel: false
Depends on: 0528
Tags: v0615,release,provenance

## Goal

Publish the exact reviewed payload once and prove its reproducibility before changing any installation guidance.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/releases/index.md
- docs/engineering/documentation-maintenance.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- docs/delivery/workflow-v0.6.14-post-release.md
- package.json
- scripts/apk-review-regression.mjs
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs
- scripts/qualify-consumers.mjs
- scripts/check-release-head.mjs
- .github/workflows/quality.yml

## Files allowed to edit

- docs/delivery/workflow-v0.6.15-post-release.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- package.json
- README.md
- src/**
- dist/**

## Steps

1. Inspect the outputs of the completed prerequisites before work. Read scripts/qualify-v0615.mjs, docs/delivery/v0615-consumer-matrix.md, docs/releases/v0.6.15.md, docs/delivery/v0615-remote-qualification.md. Stop on a missing or unverified input.
2. Re-read the approved scope, exact 0527 SHA and 0528 proofs. Confirm current refs, PR state and independent review. Require authority covering merge and annotated tag for this payload. Confirm the integrated main tree matches the candidate and preserves it in history. Keep all proof and lifecycle commits out of the tag.
3. Verify tag absence. Publish only the new annotated v0.6.15 on the exact candidate. If a response is lost, inspect local and origin object, direct target and peeled SHA before any further effect. Continue only with a proved identical authorized publication. Never force, replace, move or delete a tag.
4. Requalify from the exact tree with post-tag-ref and --prior-ref v0.6.14. Compare the tag and full-SHA archive and distribution identities, aliases, installed harnesses, verification regression, offline reinstall, historic replay and rollback. Record measured results and the matrix comparison.
5. Recheck live objects after installation. Obtain independent review of the redacted record. If post-tag verification fails, hold promotion, preserve the evidence and report the defect for a new numeric version.

## Acceptance criteria

- The approved tag object and peeled original commit agree locally and on origin. Merge SHA, frozen SHA, tree and lifecycle tip are distinguished. No proof was inherited across changed payloads.
- Post-tag installations and controls match the pre-tag record. No second publication on restart, no stable marker change and no consumer enrollment here.

## Verification

- `{"id":"record","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/workflow-v0.6.15-post-release.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"publication","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Verify actual release authority, main integration, annotated origin tag, peeled candidate, cold and offline artifacts, installed matrices and rollback after publication.","evidenceRef":"docs/delivery/workflow-v0.6.15-post-release.md"}`

## Documentation updates

- docs/delivery/workflow-v0.6.15-post-release.md
- docs/progress.md

## Notes

- If release authority is incomplete, preserve the verified state and request the missing decision with the exact SHA. Never self-approve a tag or a failing check.
