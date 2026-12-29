# Task 0433 - W3 R1 qualify the frozen numeric candidate on its hosted head

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: release,qualification
Risk: high
Parallel: false
Depends on: 0431
Tags: release,invariant

## Goal

Only with remote authorization, qualify the immutable reviewed 0431 candidate. This task records proof, never changes or tags that candidate.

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
- docs/releases/v0.6.8.md

## Files allowed to edit

- docs/delivery/v068-remote-qualification.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Before claiming, require permission to publish the candidate branch and open the designated same-repository PR. Confirm 0431 gate, retained SHA and local receipts. Inspect remote collisions. Do not force updates or merge to main.
2. Verify the repository variable, actual PR head SHA, checked-out SHA, workflow revision, attempt and successful exact candidate Quality job. Reject merge-only, skipped, stale and unrelated jobs. Keep hosted rules unchanged.
3. In a clean full-history checkout of the exact 0431 SHA, verify dist and tree. Run the documented standalone pre-tag-sha mode at that SHA with prior-ref v0.6.6. Inspect exit receipts, versions, offline isolation, aliases, SHA-512, package and dist digests, cold and frozen installs, migration and rollback. Preserve redacted receipts outside that tree.
4. Write the evidence record in this task checkout. Reconcile every SHA including the lifecycle tip. Require separate expert release review of the entire integration and exact retained payload.

## Acceptance criteria

- No automatic retargeting. A changed candidate requires a new freeze and qualification. Preserve the previous install and withhold publication on any missing or inconclusive observation.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/v068-remote-qualification.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/delivery/v068-remote-qualification.md"}`
- `{"id":"hosted-quality","type":"manual","required":true,"environment":"ci","profile":"trusted","instruction":"Inspect and record the exact PR head, checkout SHA, successful exact-candidate job URL, attempt and immutable run identity.","evidenceRef":"docs/delivery/v068-remote-qualification.md"}`
- `{"id":"remote-matrix","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Confirm independent release review, the exact 0431 SHA, actual remote pre-tag-sha report, cold and frozen install identities, migration, offline and rollback results.","evidenceRef":"docs/delivery/v068-remote-qualification.md"}`

## Documentation updates

- docs/delivery/v068-remote-qualification.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No authority is implied. Follow the explicit boundaries in this contract.
- block: PR 12 Quality 52395213208 attempts 1 and 2 skipped the exact job. Require Actions variable APK_RELEASE_CANDIDATE_BRANCH=release/v0.6.8 and a successful retry at 8bd938b. Resume the same workspace and run work-1798495383329-7ju7gd.
