# Task 0386 - Recover partial native Git removal with sealed workspace identity

State: doing
Owner: codex-0386-n1
Mode: maintenance
Lane: implementation
Scope: v066,lifecycle
Risk: high
Parallel: false
Depends on: 0385
Tags: none

## Goal

Correct the Dots N1/C1 partial native Git removal regression in workspace recovery at 4220006.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/context-system.md
- docs/decisions.md
- docs/audits/v066-final-corrective/0383-publication.md

## Files allowed to edit

- src/core/workspaces/index.ts
- src/core/tasks/task.test.ts
- src/core/repository/lifecycle-removal.ts
- dist/core/workspaces/index.js
- dist/core/repository/lifecycle-removal.js
- docs/task-system.md
- docs/progress.md
- docs/audits/v066-n1/**
- dist/**

## Files forbidden to edit



## Steps



## Acceptance criteria

- Reproduce N1/C1 on the Dots subject, check the positive 13de98a baseline and qualify the correction in disposable repositories across two Git versions and filesystems. Record test provenance and any missing external artifacts.
- Preserve sealed checkout and registration identity, quiescence, byte checks, full historical authority and fail-closed handling. Exercise positive and negative controls including F02, F03 and F08. No new recovery subsystem.
- Require canonical quality, clean source/dist parity, independent review and Live and Historical Gates. Supply Dots with verified prior evidence separately. Keep 0361, historical records, release hold and release scope unchanged.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"integration","command":"pnpm quality:ci"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"qualification","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Inspect N1 reproduction, positive and negative controls and F02/F03/F08 results.","evidenceRef":"docs/audits/v066-n1/","summary":"Check recovery and receipt preservation against the candidate."}`

## Documentation updates



## Notes
