# Task 0383 - Coordinate lifecycle publication and recovery authority

State: doing
Owner: codex-v066-final-corrective
Mode: maintenance
Lane: implementation
Scope: v066,lifecycle
Risk: high
Parallel: false
Depends on: 0375,0376,0377,0378
Tags: none

## Goal

Coordinate lifecycle publication and recovery authority for the final v0.6.6 corrective sprint against 13de98a.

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
- src/cli/cli.test.ts
- dist/**
- src/core/repository/lifecycle-*.ts
- src/core/agents/index.ts
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/workspaces/adoption.ts
- src/cli/commands/workspaces.ts
- src/cli/command-registry.ts
- docs/cli-commands.md
- docs/task-system.md
- src/core/tasks/index.ts
- src/core/tasks/workflow.ts
- src/core/tasks/review.ts
- src/core/tasks/evidence.ts
- src/core/tasks/reconciliation.ts
- src/core/tasks/claim-recovery.ts
- src/core/tasks/verification-runs.ts
- src/core/tasks/verification-processes.ts
- src/core/tasks/lock.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/work/index.ts
- src/core/work/session.ts
- src/core/tasks/dogfood.ts
- src/core/status/**
- docs/audits/v066-final-corrective/**

## Files forbidden to edit



## Steps



## Acceptance criteria

- Exercise all 14 Dots writer families from entrypoint through sink at admission, generation replacement, marker refusal, seal, competing publication and interruption. Record completion proof or justified exclusions, including migration copy and unlink, review, manual verification, decisions, worker results, reconciliation and reservations.
- Require current complete cross-source authority before every resumed irreversible native effect and revalidate for settlement. Inject a late conflict or unavailable source and prove zero further native effects. Preserve F02/F03/F08, exact intent/receipt/generation/registration binding and idempotent supported recovery.
- Require technical quiescence. Reject bare attestation and refuse fresh destructive cleanup where supervised removal cannot be established. Exercise active, unverifiable, malformed, changed and absent intents, rollback eligibility, bounded residue and exact quarantine location.
- Publish an acquire-order matrix and hold/wait measurements. Exercise manual preservation, seal, uniqueness, verification, review and worker publication. Common mutex excludes heavy reads, hashing, nested waits and native operations. Show a stalled checkout does not prevent unrelated valid publication.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"integration","command":"pnpm quality:ci"}`
- `{"id":"qualification","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Review the candidate-bound raw qualification and counterexamples specified by this task.","evidenceRef":"docs/audits/v066-final-corrective/","summary":"Record the exact candidate, scenario outcomes and independent review."}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates



## Notes

- Read independent Dots and local audit evidence indexed in the findings ledger. Candidate-bound independent review required before Live Gate and completion. Preserve 0361 and historical completion contracts.
