# Task 0457 - Promote validated v0.6.12 installation guidance

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: release,documentation
Risk: high
Parallel: false
Depends on: 0456
Tags: release,invariant

## Goal

Require reviewed post-tag success in 0456 and explicit stable promotion authority before claim. Keep the release note and tag unchanged.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/v0.6.12.md
- docs/delivery/workflow-v0.6.9-post-release.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- docs/assurance-campaign.md
- docs/guides/installation-identity.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- docs/delivery/v0612-remote-qualification.md
- docs/delivery/workflow-v0.6.12-post-release.md
- docs/guides/collaboration.md
- scripts/qualify-collaboration.mjs

## Files allowed to edit

- docs/releases/index.md
- README.md
- CHANGELOG.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/guides/installation-identity.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/releases/intermediate.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- src/**
- dist/**
- pnpm-lock.yaml
- package.json
- docs/releases/v0.6.12.md

## Steps

1. Verify the actual release authority, successful 0455 and 0456 gates and full ancestry. Reconcile remote tag object and peel with the original 0454 SHA and durable receipts.
2. Update the stable sentinel, installation examples, CLI reader guidance, prior-ref examples, pnpm guidance and links together. Keep v0.6.9 rollback limitations, the historical qualification records, approved collaboration plan and the supervised integration pin.
3. Require separate permission for any push and draft PR. Record the checked-out SHA, job and attempt in native evidence. For a PR merge result prove tree equality with the committed docs candidate or require separately authorized exact-head Quality. Recheck the lifecycle-only delta and target ancestry before any later integration. Do not infer authority to merge, deploy or update other projects.

## Acceptance criteria

- Hold the previous stable guidance on any inconclusive observation. Verify release index, install instructions, rollback and published identity together.
- Commit only the scoped record. Obtain fresh independent review of the full diff, current evidence and counterexamples. Require the native gate before owner completion. Commit lifecycle bookkeeping separately.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm quality:static","evidenceRef":"docs/releases/index.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && git diff --check HEAD^ HEAD"}`
- `{"id":"stable-proof","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Check explicit promotion authority and remote object, peeled candidate and original post-tag receipts.","evidenceRef":"docs/releases/index.md"}`
- `{"id":"hosted-tree","type":"manual","required":true,"environment":"ci","profile":"trusted","instruction":"Verify the committed documentation tree and current successful hosted checks with run, attempt and checked-out revision.","evidenceRef":"docs/releases/index.md"}`

## Documentation updates

- docs/releases/index.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/guides/installation-identity.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/releases/intermediate.md
- docs/progress.md

## Notes

- Approved single release plan e06921031deb654d9e9b7d5605b70ae90763dc2c in docs/handoff/unified-v0612.md. Use a serial task branch from clean stage and the registered owner. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Record actual manual observations only after the final run, with candidate-bound outside references. Require independent review, native gate, owner completion and a separate lifecycle commit. Preserve all earlier attempts and private approvals outside the published tree. No downstream edits, enrollment, deployment or merge to main.
