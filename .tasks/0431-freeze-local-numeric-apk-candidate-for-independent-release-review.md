# Task 0431 - Freeze local numeric APK candidate for independent release review

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: packaging,qualification
Risk: high
Parallel: false
Depends on: 0430,0432,0436
Tags: integration,provenance

## Goal

Prepare the single 0.6.8 local pre-tag candidate, retaining all remote qualification and authority requirements.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- package.json
- src/cli/cli.test.ts
- docs/guides/dag-integration-recovery.md

## Files allowed to edit

- src/cli/cli.test.ts
- docs/guides/dag-integration-recovery.md
- docs/releases/index.md
- docs/releases/v0.6.8.md
- package.json
- CHANGELOG.md
- docs/roadmap.md
- docs/assurance-campaign.md
- docs/delivery/consolidation-v068.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml

## Steps

1. Update package, note and index without changing the stable marker. Freeze exact candidate and retain it separately from completion.
2. Run release:check with clean dist and the local installed standalone matrix on that SHA. Inspect actual receipts, old worker, migration, offline and rollback results. Keep the redacted report in the checkout Git administration directory under apk-qualification/<candidate>.json, outside the frozen tree.

## Acceptance criteria

- Require the merged-epoch CLI regression to show both dependency cards on failed lineage, preserve the diagnostic observation and prove no exclusions in gate JSON. Update the recovery guide for ADR-0152. Preserve production behavior and all existing release checks.
- Independent local review checks the combined history. Do not claim release qualification. Require authorized remote pre-tag-sha, exact hosted head, release review and explicit publication authorization later. No tags, deployment or marker change.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && pnpm release:check >tmp/apk/release.log 2>&1 && changes=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$changes\" && git diff --exit-code","evidenceRef":"docs/releases/index.md"}`
- `{"id":"standalone","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.6 --output \"$(git rev-parse --git-path apk-qualification)/$(git rev-parse HEAD).json\"","evidenceRef":"docs/releases/index.md"}`

## Documentation updates

- docs/guides/dag-integration-recovery.md
- docs/releases/index.md
- docs/releases/v0.6.8.md
- docs/roadmap.md
- docs/assurance-campaign.md
- docs/delivery/consolidation-v068.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
