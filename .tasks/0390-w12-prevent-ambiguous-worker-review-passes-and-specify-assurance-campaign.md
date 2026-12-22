# Task 0390 - W1.2 Prevent ambiguous worker review passes and specify assurance campaign

State: doing
Owner: codex-kit-w12
Mode: maintenance
Lane: implementation
Scope: work,review,docs
Risk: high
Parallel: false
Depends on: none
Tags: none

## Goal

W1.2 Prevent ambiguous worker review passes and specify assurance campaign

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/work/index.ts
- src/core/tasks/review.ts

## Files allowed to edit

- src/core/work/index.ts
- src/core/work/contract.ts
- src/core/tasks/review.ts
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- dist/**
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- docs/architecture.md
- docs/roadmap.md
- docs/assurance-campaign.md

## Files forbidden to edit

- .agentic/**
- package.json
- pnpm-lock.yaml

## Steps

1. Exercise CLI and standalone review
2. Fix shared authority and rebuild dist
3. Verify compatibility and obtain independent review

## Acceptance criteria

- Reproduce Orchestrator 0244 and reject ambiguous or blocking findings before evidence publication
- Preserve advisory notes and existing history
- Document policy and future OpenCode dependencies without enabling W2 to W6

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/assurance-campaign.md"}`
- `{"id":"review","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts"}`
- `{"id":"build","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm build && git diff --exit-code -- dist"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates



## Notes


