# Task 0437 - Report multiline prior worker usage accurately after the freeze

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: qualification,documentation
Risk: high
Parallel: false
Depends on: 0431
Tags: invariant,provenance

## Goal

Correct the prior work help observation in the standalone tool on stage. Preserve the reviewed 0431 ref, original qualification report and package bytes.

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
- docs/delivery/consolidation-v068.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Reproduce the false flag against the observed 0431 prior work help exit and multiline usage. Accept documented inline and multiline formats, including CRLF. Reject unrelated usage and result-only examples. Keep exit checks, redaction and all release gates.
2. Assert the actual installed v0.6.6 observation. Document the frozen result and separate harness correction for future reviewers. Record the local 0431 subject, checks, review and completion, keeping private journals and approvals out of Git.

## Acceptance criteria

- Preserve local release/v0.6.8 and all evidence. Do not promote the tool checkout as a candidate. Prove that src, dist, manifest and lock still match the freeze. No publication or consumer changes.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/standalone-qualification.test.mjs","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"payload","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --exit-code 8bd938b57f8d7bed5888a3f21a178d9b1735ee40 HEAD -- src dist package.json pnpm-lock.yaml README.md","evidenceRef":"docs/releases/intermediate.md"}`

## Documentation updates

- docs/releases/intermediate.md
- docs/delivery/consolidation-v068.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
