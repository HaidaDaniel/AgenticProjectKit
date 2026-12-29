# Task 0434 - W3 R2 publish only authorized v0.6.8 and prove its remote tag

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: release,publication
Risk: high
Parallel: false
Depends on: 0433
Tags: release,invariant

## Goal

Codex only. Require separate explicit approval naming v0.6.8 and the full qualified 0431 SHA before claim. OpenCode stops here.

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
- docs/releases/v0.6.8.md

## Files allowed to edit

- docs/delivery/workflow-v0.6.8-post-release.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Recheck R1, release review, local and hosted exact-SHA receipts, branch ancestry, local and remote tags and current publication authority. Do not tag lifecycle or report commits. No main promotion or deployment under this contract.
2. Only after approval publish that single annotated tag on the qualified candidate. On retry inspect all refs and resume proof only for the exact approved object and peel. Never replace or move a tag.
3. Prove the remote annotated object and peel. Repeat clean cold and frozen installs from the published tag. Run standalone post-tag-ref for v0.6.8 with prior-ref v0.6.6 at the frozen tree. Inspect aliases, lock integrity, package, dist, toolchains, offline isolation, worker v1, upgrade and rollback receipts. Record redacted observations outside the candidate.

## Acceptance criteria

- Keep failed tags immutable. Hold the validated sentinel, deployments and integration pin until their own decisions and gates. Require independent review of both the tag proof and record.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/workflow-v0.6.8-post-release.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/delivery/workflow-v0.6.8-post-release.md"}`
- `{"id":"publication","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Record actual approval reference, tag object and peeled SHA observed on origin, cold/frozen install, remote post-tag report, upgrade and rollback results.","evidenceRef":"docs/delivery/workflow-v0.6.8-post-release.md"}`

## Documentation updates

- docs/delivery/workflow-v0.6.8-post-release.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No authority is implied. Follow the explicit boundaries in this contract.
