# Task 0435 - Promote numeric stable guidance after published tag proof

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: documentation,delivery
Risk: high
Parallel: false
Depends on: 0434
Tags: release,invariant

## Goal

Prepare the separate stable bookkeeping change only after reviewed numeric post-tag validation and explicit stable promotion authority.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/index.md
- docs/releases/intermediate.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- docs/releases/orchestration-pin.md
- docs/delivery/consolidation-v068.md
- docs/assurance-campaign.md
- docs/delivery/v068-remote-qualification.md
- docs/delivery/workflow-v0.6.8-post-release.md
- docs/releases/v0.6.8.md

## Files allowed to edit

- docs/releases/index.md
- README.md
- CHANGELOG.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Recheck exact remote tag object, peel, post-tag proof and approval. Keep tagged note, package and payload immutable. Verify full ancestry including R1 and R2.
2. Advance the sentinel, stable guidance and matching links together. Keep rollback to the previous validated tag and the separate supervised pin. Check the final promoted tree under the applicable hosted policy. Do not infer main write access or consumer approval.

## Acceptance criteria

- Reject unverified merges, evidence drift or stale refs. Separate downstream and deployment decisions.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm quality:static","evidenceRef":"docs/releases/index.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/releases/index.md"}`
- `{"id":"stable-proof","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Verify remote identity and actual promotion authority against completed R2. Record post-tag proof and the exact target tree.","evidenceRef":"docs/delivery/workflow-v0.6.8-post-release.md"}`

## Documentation updates

- docs/releases/index.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and advance the marker only with validated post-tag proof. No authority is implied. Follow the explicit boundaries in this contract.
