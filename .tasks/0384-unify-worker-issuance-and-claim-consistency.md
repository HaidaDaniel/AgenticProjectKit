# Task 0384 - Unify worker issuance and claim consistency

State: doing
Owner: codex-v066-final-corrective
Mode: maintenance
Lane: implementation
Scope: v066,lifecycle
Risk: high
Parallel: false
Depends on: 0383,0379,0381
Tags: none

## Goal

Unify worker issuance and claim consistency for the final v0.6.6 corrective sprint against 13de98a.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/context-system.md
- docs/decisions.md
- docs/audits/v066-final-corrective/findings.md

## Files allowed to edit

- docs/progress.md
- docs/decisions.md
- src/core/tasks/task.test.ts
- src/core/config/mutation-boundary.test.ts
- docs/task-system.md
- src/cli/cli.test.ts
- dist/**
- src/core/work/**
- src/core/tasks/index.ts
- src/core/tasks/workflow.ts
- src/core/tasks/dogfood.ts
- src/core/tasks/review.ts
- src/core/tasks/apk-verification.ts
- src/cli/commands/work.ts
- src/cli/commands/workers.ts
- src/cli/commands/task.ts
- docs/audits/v066-final-corrective/worker*

## Files forbidden to edit



## Steps



## Acceptance criteria

- Use one producer/consumer validation contract for material snapshot, context, typed verification, resource and target. Preserve all authority fields, historical and active sessions, and the 100000 UTF-16 material bound independent of Markdown and Notes.
- Exercise all 23 Dots fixtures and every existing APK task contract, including Unicode, multiline and legacy/typed round trips. Every deterministic refusal precedes a new claim, including dogfood auto-claim.
- Inject late failures at claim binding, package publication, run log and activation. Supported repeat recovery retains pre-existing claims, cannot double-spend review budget and converges to at most one active session with complete bound authority.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"integration","command":"pnpm quality:ci"}`
- `{"id":"qualification","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Review the candidate-bound raw qualification and counterexamples specified by this task.","evidenceRef":"docs/audits/v066-final-corrective/","summary":"Record the exact candidate, scenario outcomes and independent review."}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates



## Notes

- Read independent Dots and local audit evidence indexed in the findings ledger. Candidate-bound independent review required before Live Gate and completion. Preserve 0361 and historical completion contracts.
