# Task 0425 - Reconcile numeric release contracts and correct qualification redaction

State: review
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: qualification,release-planning
Risk: high
Parallel: false
Depends on: 0401,0406
Tags: invariant,provenance

## Goal

Plan the consolidated numeric candidate, keep the published sentinel and repair qualification without admitting leaks.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/roadmap.md
- docs/assurance-campaign.md
- docs/releases/intermediate.md
- docs/releases/index.md
- docs/releases/orchestration-pin.md
- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- src/core/tasks/task.test.ts

## Files allowed to edit

- docs/delivery/consolidation-v068.md
- docs/roadmap.md
- docs/scope.md
- docs/assurance-campaign.md
- docs/releases/intermediate.md
- docs/decisions.md
- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- src/core/tasks/task.test.ts
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Record audited ancestry, open contracts, accepted vs proposed decisions, evidence boundaries and dependencies. Do not claim 0402 or certify the blocked candidate.
2. Reproduce the redacted fixture path failure first. Validate command and complete serialized report, retaining real path and sensitive value controls.
3. Port the exact manifest version test from 0405 without changing version or importing evidence. Run 0406 boundary and resume regressions.

## Acceptance criteria

- Retain ADR-0149 standalone, exact SHA, hosted and post-tag requirements. Preserve 0394–0397 gates and separate publication authority.
- Accept <fixture>/tmp/apk/tool while rejecting a real path in a second argument or report field. No effect on invalid 241-unit and multiline commands, including resume. Exercise the 240-unit boundary and build metadata.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/standalone-qualification.test.mjs","evidenceRef":"docs/delivery/consolidation-v068.md"}`
- `{"id":"boundaries","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern 'verification command (limits|at 240|preflight)|default APK operation|builtin APK operations ignore' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/delivery/consolidation-v068.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/delivery/consolidation-v068.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/delivery/consolidation-v068.md"}`

## Documentation updates

- docs/delivery/consolidation-v068.md
- docs/roadmap.md
- docs/scope.md
- docs/assurance-campaign.md
- docs/releases/intermediate.md
- docs/decisions.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
