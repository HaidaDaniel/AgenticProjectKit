# Task 0430 - Teach branch workflow and qualify synthetic adapter migration

State: review
Owner: apk-consolidation
Mode: maintenance
Lane: consolidation
Scope: adoption,templates,compatibility
Risk: high
Parallel: false
Depends on: 0428,0429
Tags: integration,migration

## Goal

Give new agents standalone workflow guidance and preserve consumer profile boundaries through a controlled rollout.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/orchestration-pin.md
- src/core/exporters/index.ts
- src/core/init/index.ts
- src/core/docs/adopt.ts
- src/core/workspaces/index.ts
- docs/assurance-campaign.md

## Files allowed to edit

- src/core/exporters/index.ts
- src/core/templates/exporters/agents.md.hbs
- src/core/init/index.ts
- src/core/init/init.test.ts
- src/core/docs/adopt.ts
- src/core/docs/adopt.test.ts
- src/core/sync/sync.test.ts
- src/core/templates/renderer.test.ts
- src/core/config/schema.test.ts
- src/cli/cli.test.ts
- AGENTS.md
- CLAUDE.md
- GEMINI.md
- docs/guides/branch-policy.md
- docs/guides/consumer-migration.md
- docs/assurance-campaign.md
- docs/task-system.md
- docs/architecture.md
- docs/decisions.md
- README.md
- scripts/consumer-compatibility.test.mjs
- .gitignore
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Synchronize neutral policy, generated agents and init/adopt templates, opt-in and custom names. Explain ideas, research, handoffs, naming, stage exceptions, parallel work, fast-forward or retained merges, recovery, evidence and cleanup. Ignore kit-local verification journal without changing existing records.
2. Document immutable admission profiles and migration by consumer. Exercise disposable old/new consumers, pinned names/profile, refusal on drift, assignment, pause/resume, cancellation, close and settlement. Preserve 0392, strict v1 contracts, enrollment and actual pilot gates.

## Acceptance criteria

- No runtime dependencies, real consumer data or enrollment edits. A fresh agent can choose the right ref and avoid double claim. Require clean target containing candidate and tip, preview only.
- Account for hardcoded names, IDs, operations and startup probes. Keep release work, W3 and external rollout separately authorized.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"adoption","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test src/core/init/init.test.ts src/core/docs/adopt.test.ts src/core/sync/sync.test.ts src/core/templates/renderer.test.ts","evidenceRef":"docs/guides/branch-policy.md"}`
- `{"id":"adapter","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/consumer-compatibility.test.mjs","evidenceRef":"docs/guides/branch-policy.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/guides/branch-policy.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD && node dist/cli/index.js sync","evidenceRef":"docs/guides/branch-policy.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/guides/branch-policy.md
- docs/guides/consumer-migration.md
- docs/assurance-campaign.md
- docs/task-system.md
- docs/architecture.md
- docs/decisions.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
