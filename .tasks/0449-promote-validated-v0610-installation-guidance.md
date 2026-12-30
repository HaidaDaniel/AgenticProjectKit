# Task 0449 - Promote validated v0.6.10 installation guidance

State: canceled
Owner: none
Mode: maintenance
Lane: maintenance
Scope: release,documentation
Risk: high
Parallel: false
Depends on: 0448
Tags: release,invariant

## Goal

Require reviewed post-tag success in 0448 and explicit stable promotion authority before claim. Keep the release note and tag unchanged.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/v0.6.10.md
- docs/delivery/workflow-v0.6.9-post-release.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- docs/assurance-campaign.md
- docs/guides/installation-identity.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- docs/delivery/v0610-remote-qualification.md
- docs/delivery/workflow-v0.6.10-post-release.md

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
- docs/releases/v0.6.10.md

## Steps

1. Verify the actual release authority, successful 0447 and 0448 gates and full ancestry. Reconcile remote tag object and peel with the original 0446 SHA and durable receipts.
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

## Notes

- Keep private approvals outside the public tree. Record only actual authority references and results. Run task verify --profile all --command-timeout-ms 1800000 after committing. After the final verification run, use task verify --record for each actual external observation with a bounded reference tied to the committed subject. Retain failures. Reverify after any changes. No enrollment, deployment or consumer update.
- cancel: 2026-12-30 operator decision to consolidate unpublished milestones into v0.6.12. Preserve 0446 and both skipped PR 16 exact checks. No v0.6.10 tag or promotion.
