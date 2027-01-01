# Task 0530 - Promote v0.6.15 guidance only after verified publication

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: release,installation
Risk: high
Parallel: false
Depends on: 0529
Tags: v0615,release,provenance

## Goal

Publish the validated installation instructions and a precise readiness record for consumers.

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
- docs/guides/constrained-local-execution.md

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
- docs/guides/constrained-local-execution.md
- docs/assurance-campaign.md
- docs/delivery/v0.6.15.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- package.json
- src/**
- dist/**
- docs/releases/v0.6.15.md

## Steps

1. Inspect the outputs of the completed prerequisites before work. Read scripts/qualify-v0615.mjs, docs/delivery/v0615-consumer-matrix.md, docs/releases/v0.6.15.md, docs/delivery/v0615-remote-qualification.md, docs/delivery/workflow-v0.6.15-post-release.md. Stop on a missing or unverified input.
2. Recheck origin object, peeled SHA and installed proof against the approved release. Promote the sentinel, Quickstart, installation commands, release history, limits and upgrade guidance in one bookkeeping change. State the tested rollback and the review-independent requirement.
3. Keep 0392 evidence as history. Record the exact version, commit, lock integrity, manifest and distribution hashes, protocols, toolchain, recovery and consumer rehearsal steps. Preserve version-specific old guidance where historical.
4. Commit, verify, review and complete. Integrate the approved bookkeeping while preserving the candidate, stage history and separate lifecycle commits. Re-read actual main, stage and tag. Publish a short handoff with remaining holds.

## Acceptance criteria

- The documented default matches the verified tag. Stable and integration histories are reconciled without rewriting the payload. Installation from the published instructions passes in a fresh disposable consumer.
- Release does not authorize supervised client rollout. Existing operations retain their reader. No automatic downstream changes, unrelated roadmap execution or claim of live enrollment.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm quality:static","evidenceRef":"docs/releases/index.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"defaults","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Verify published tag, current validated marker in the candidate documentation, a fresh install following the proposed command and the immutable v0.6.14 rollback proof.","evidenceRef":"docs/delivery/workflow-v0.6.15-post-release.md"}`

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
- docs/guides/constrained-local-execution.md
- docs/assurance-campaign.md
- docs/delivery/v0.6.15.md

## Notes

- After integration report actual refs and the release proof. Do not claim 0397 or move the annotated tag.
