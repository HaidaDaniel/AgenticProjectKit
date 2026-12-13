# Task 0385 - Restore diagnostic availability and qualification integrity

State: doing
Owner: codex-v066-final-corrective
Mode: maintenance
Lane: implementation
Scope: v066,lifecycle
Risk: high
Parallel: false
Depends on: 0383,0384,0380,0382
Tags: none

## Goal

Restore diagnostic availability and qualification integrity for the final v0.6.6 corrective sprint against 13de98a.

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
- src/core/tasks/diagnostics.ts
- src/core/tasks/package-contract.ts
- src/cli/command.test.ts
- src/cli/cli.test.ts
- dist/**
- src/core/status/**
- src/core/repository/lifecycle-*.ts
- src/core/tasks/index.ts
- src/core/tasks/workflow.ts
- src/core/tasks/evidence.ts
- src/core/tasks/gate.ts
- src/core/tasks/lifecycle-worktree.test.ts
- .github/workflows/quality.yml
- .husky/pre-push
- scripts/**
- package.json
- docs/audits/v066-final-corrective/**

## Files forbidden to edit



## Steps



## Acceptance criteria

- Predeclare sample sizes, seeds, elapsed budget and outcome rubric. Compare v0.6.5, 467ad44, ada152b, 13de98a and candidate on matched idle, typical 2–4 agents, stress, pending cleanup and representative downstream histories at 0/24/100 archived sources.
- Reach at least 99% observed typical status and attention success after eligible bounded recapture, with explicit statistical uncertainty. Separate transient changes from corruption, incomplete authority and conflicts. Done settles or recovers through supported commands with zero false PASS, lost acknowledged writes, duplicate completions or stranded reservations.
- Fix unchecked Git-status parity oracles. Preserve all thresholds and check raw coverage inventory and conservative same-input merge; document branch variance. Run integrated canonical quality CI, source/dist parity, affected F/A/R, dynamic writer matrix, relevant A–F/H/V and disposable downstream checks.
- Publish before/after architecture metrics, review disposition, raw qualification, Live/Historical Gate evidence and exact candidate. Prepare a preview-only 0361 proposal with exact legacy evidence and preserved hosted exact-SHA and pre-tag/post-tag gates.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"integration","command":"pnpm quality:ci"}`
- `{"id":"qualification","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Review the candidate-bound raw qualification and counterexamples specified by this task.","evidenceRef":"docs/audits/v066-final-corrective/","summary":"Record the exact candidate, scenario outcomes and independent review."}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates



## Notes

- Read independent Dots and local audit evidence indexed in the findings ledger. Candidate-bound independent review required before Live Gate and completion. Preserve 0361 and historical completion contracts.
