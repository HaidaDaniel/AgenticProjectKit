# Task 0399 - W3 standalone release policy and execution contracts

State: doing
Owner: codex-w3-plan-1222
Mode: maintenance
Lane: W3
Scope: release,compatibility
Risk: high
Parallel: false
Depends on: 0393
Tags: W3,invariant

## Goal

Record standalone boundaries, approved intermediate releases and W3 order

## Context files

- AGENTS.md
- docs/decisions.md
- docs/task-system.md
- docs/architecture.md
- docs/roadmap.md
- docs/assurance-campaign.md
- docs/releases/index.md
- docs/product/maturity-and-compatibility.md
- docs/releases/orchestration-pin.md
- .tasks/0394-w4-collect-structured-worker-self-review-in-report-only-mode.md
- .tasks/0395-w4-preserve-typed-findings-and-repeat-keys-through-fix.md
- .tasks/0396-w5-distinguish-reviewer-infrastructure-failures-and-report-resource-use.md
- .tasks/0397-w6-report-diff-risk-and-compare-recorded-assurance-outcomes.md

## Files allowed to edit

- docs/decisions.md
- docs/architecture.md
- docs/roadmap.md
- docs/progress.md
- docs/assurance-campaign.md
- docs/releases/index.md
- docs/product/maturity-and-compatibility.md
- docs/cli-commands.md
- docs/task-system.md
- docs/releases/intermediate.md
- .tasks/0394-w4-collect-structured-worker-self-review-in-report-only-mode.md
- .tasks/0395-w4-preserve-typed-findings-and-repeat-keys-through-fix.md
- .tasks/0396-w5-distinguish-reviewer-infrastructure-failures-and-report-resource-use.md
- .tasks/0397-w6-report-diff-risk-and-compare-recorded-assurance-outcomes.md
- .tasks/0400-support-intermediate-git-builds-in-release-tooling.md
- .tasks/0401-qualify-standalone-cli-and-worker-compatibility.md
- .tasks/0402-w3-r1-qualify-the-intermediate-a-candidate.md
- .tasks/0403-w3-r2-publish-approved-a-and-validate-its-tag.md

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml

## Steps

1. Record standalone boundaries, approved intermediate releases and W3 order
2. Create scoped release tasks and clarify downstream contracts without implementation

## Acceptance criteria

- Keep stable numbering, explicit per-tag authority, v1 compatibility limits and standalone evidence. No runtime, package or tag changes.
- An independent expert reviews the full candidate, current native checks and counterexamples. Resolve findings by fix, verify and fresh review before owner gate and done.

## Verification

- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs && node scripts/check-docs-consistency.mjs && node dist/cli/index.js lint --json > /dev/null","evidenceRef":"docs/decisions.md"}`

## Documentation updates

- docs/decisions.md
- docs/architecture.md
- docs/roadmap.md
- docs/progress.md
- docs/assurance-campaign.md
- docs/releases/index.md
- docs/product/maturity-and-compatibility.md
- docs/cli-commands.md
- docs/task-system.md
- docs/releases/intermediate.md

## Notes

- One task per checkout. Commit before verification. Use task verify --profile all --command-timeout-ms 1800000. Record manual evidence only for observed outcomes. Commit lifecycle separately. No consumer changes, live sessions or implicit publication.
