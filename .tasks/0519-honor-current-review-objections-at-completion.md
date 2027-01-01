# Task 0519 - Honor current reviewer objections through completion

State: review
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: tasks,review,receipts
Risk: high
Parallel: false
Depends on: 0518
Tags: v0615,review,provenance

## Goal

Keep ordinary self-check available while making a current request for changes binding across result, gate, repair and completion.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- scripts/apk-review-regression.mjs
- src/core/tasks/gate.ts
- src/core/work/index.ts
- src/core/tasks/receipt.ts
- src/core/tasks/review.ts
- src/core/tasks/evidence.ts
- docs/guides/collaboration.md

## Files allowed to edit

- src/core/tasks/gate.ts
- src/core/work/index.ts
- src/core/tasks/receipt.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- src/core/tasks/index.ts
- src/core/tasks/review.ts
- src/core/tasks/evidence.ts
- src/core/tasks/workflow.ts
- src/cli/commands/task-state.ts
- src/cli/commands/work.ts
- docs/guides/collaboration.md
- docs/decisions.md
- dist/**
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- package.json
- README.md

## Steps

1. Reproduce the red self-check case on the unmodified v0.6.14 CLI with the supplied script. Trace the current review and candidate in both API and CLI. Preserve the passing mandatory-review control.
2. Make one selection of the current, valid review authoritative for live gate, worker action and owner completion. Include a current objection even if no independent reviewer was initially required. Make a correction require re-verification and a fresh verdict for the repair. Preserve completed historical evidence and regular unreviewed self-check.
3. Exercise both direct review and worker results. Check changes_requested, an actual negative verdict, advisory pass, stale and unrelated runs, the same content after restart, a newer valid pass and completion receipt replay. Add permanent source tests and document the exact resolution rule.

## Acceptance criteria

- The unchanged regression exits 0. On both paths a current changes_requested returns fix, gate fails with the actual verdict and done leaves the task in review. A missing optional review by itself still permits completion.
- No receipt reports success for a refused completion. A new candidate never inherits an earlier PASS. A repair with passing checks and a fresh authorized review can complete and replay. Preserve 0506 and 0508, including previously completed tasks.
- A transport failure is distinct from a code verdict. Preserve original records and owner, run and evidence binding. Do not loosen the supplied test or update the baseline to silence it.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"focused","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/task-system.md"}`
- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/task-system.md
- docs/guides/collaboration.md
- docs/decisions.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
