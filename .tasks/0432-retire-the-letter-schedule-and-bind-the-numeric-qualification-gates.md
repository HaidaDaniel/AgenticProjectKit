# Task 0432 - Retire the letter schedule and bind the numeric qualification gates

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: release-planning,contracts
Risk: high
Parallel: false
Depends on: 0428,0429
Tags: invariant,provenance

## Goal

Apply the operator acceptance of the numeric plan only. Retain all historic releases and standalone checks.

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
- .tasks/0394-w4-collect-structured-worker-self-review-in-report-only-mode.md
- .tasks/0402-w3-r1-qualify-the-intermediate-a-candidate.md
- .tasks/0403-w3-r2-publish-approved-a-and-validate-its-tag.md
- .tasks/0431-freeze-local-numeric-apk-candidate-for-independent-release-review.md
- docs/roadmap.md

## Files allowed to edit

- docs/decisions.md
- docs/releases/intermediate.md
- docs/releases/index.md
- docs/roadmap.md
- docs/assurance-campaign.md
- docs/delivery/consolidation-v068.md
- .tasks/0394-w4-collect-structured-worker-self-review-in-report-only-mode.md
- .tasks/0402-w3-r1-qualify-the-intermediate-a-candidate.md
- .tasks/0403-w3-r2-publish-approved-a-and-validate-its-tag.md
- .tasks/0431-freeze-local-numeric-apk-candidate-for-independent-release-review.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Record the operator decision, preserving ADR-0149 except for superseded scheduling. Separate qualification, publication and stable bookkeeping. No remote mutation or downstream change.
2. Inspect unclaimed state and the common history. Retire the two unused stage contracts by owner cancellation without claiming the blocked work or touching its checkout, journals or evidence. Keep 0393 and external W3 acceptance. Rebind unclaimed 0394 to the new numeric R2. Require this decision before the local freeze.
3. Check actual allocated task numbers, dependencies, manual live and CI proof, rollback requirements and unmodified stable marker. Keep W4 through W6 subject to separate decisions.

## Acceptance criteria

- No edits to claimed material. Preserve specific tag approval, candidate SHA, rollback, expiry on change, previous pin, deferred work and independent review.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/decisions.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/decisions.md"}`
- `{"id":"chain","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js tasks --all --json > /dev/null && git diff --check b6bf697 HEAD","evidenceRef":"docs/decisions.md"}`

## Documentation updates

- docs/decisions.md
- docs/releases/intermediate.md
- docs/releases/index.md
- docs/roadmap.md
- docs/assurance-campaign.md
- docs/delivery/consolidation-v068.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No authority is implied. Follow the explicit boundaries in this contract.
