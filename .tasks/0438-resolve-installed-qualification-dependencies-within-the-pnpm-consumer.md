# Task 0438 - Resolve installed qualification dependencies within the pnpm consumer

State: doing
Owner: apk-tooling-438
Mode: maintenance
Lane: consolidation
Scope: qualification,documentation
Risk: high
Parallel: false
Depends on: 0437
Tags: invariant,provenance

## Goal

Repair the installed dependency observation used by remote standalone qualification. Preserve the frozen payload, every original report and all release gates.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/intermediate.md
- docs/delivery/consolidation-v068.md
- docs/releases/v0.6.8.md
- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs

## Files allowed to edit

- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- docs/releases/intermediate.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Reproduce the pre-tag-sha dependency observation failure with the isolated pnpm layout. Resolve direct and transitive dependencies from their real installed parents. Refuse missing or external dependencies, including a host copy which could mask a missing package. Retain local pack and installed bundled replay.
2. Test symlinks, direct and transitive production versions, host shadowing and missing dependencies. Document the use of the separately committed tool from the unchanged exact checkout in both remote modes. Retain strict checkout, isolation, version and integrity checks.

## Acceptance criteria

- Exercise the observed isolated consumer with the corrected resolver. Do not reuse diagnostic fixtures as release proof. Require a fresh clean remote run under 0433. Prove no shipping change. Preserve all release refs.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/standalone-qualification.test.mjs","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"payload","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --exit-code 8bd938b57f8d7bed5888a3f21a178d9b1735ee40 HEAD -- src dist package.json pnpm-lock.yaml README.md","evidenceRef":"docs/releases/intermediate.md"}`

## Documentation updates

- docs/releases/intermediate.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
