# Task 0436 - Bind post-tag observations to the clean candidate checkout

State: review
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: qualification,evidence,documentation
Risk: high
Parallel: false
Depends on: 0430,0432
Tags: provenance,invariant

## Goal

Prevent a tagged source report from asserting a clean candidate on an unrelated or dirty checkout. Clarify the named targets used by the release procedure.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/intermediate.md
- docs/guides/restart-inspection.md
- docs/cli-commands.md
- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- docs/delivery/consolidation-v068.md

## Files allowed to edit

- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- docs/releases/intermediate.md
- docs/guides/restart-inspection.md
- docs/cli-commands.md
- docs/delivery/consolidation-v068.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Reproduce the post-tag-ref claim on a different checkout in a disposable local repository. No publishing, remote or real tag changes. Require exact tag object and peeled commit, matching HEAD and observed clean status. Preserve separate origin confirmation and numeric and letter identity checks.
2. Reject wrong commit even with identical package and dist, changed and staged files, undeclared untracked data and lightweight tags. Retain current local and pre-tag behavior. Use a named integration target in the restart guide and align post-tag examples with the numeric decision.

## Acceptance criteria

- Exercise the source-preparation path offline with disposable fixture refs only. Record the limits of local observation. Retain all hosted, operator, redaction, standalone and rollback requirements.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"source","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test --test-name-pattern 'tag checkout|tag source|release tag|checkout status|evidence report|standalone policy|argument parsing' scripts/standalone-qualification.test.mjs","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/releases/intermediate.md"}`

## Documentation updates

- docs/releases/intermediate.md
- docs/guides/restart-inspection.md
- docs/cli-commands.md
- docs/delivery/consolidation-v068.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
