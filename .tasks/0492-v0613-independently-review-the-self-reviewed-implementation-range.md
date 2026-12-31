# Task 0492 - v0.6.13 Independently review the self-reviewed implementation range

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: review,provenance
Risk: high
Parallel: false
Depends on: 0487,0488,0489,0490,0491
Tags: v0613,corrective

## Goal

Obtain a genuine independent review of tasks 0469 through 0480, 0485 and 0486 plus the corrective tasks before the candidate is frozen again.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.13.md
- docs/decisions.md
- docs/progress.md

## Files allowed to edit

- docs/delivery/v0613-independent-review.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- docs/releases/**
- src/**
- dist/**
- scripts/**

## Steps

1. Do not claim this task until the operator names the reviewer. The operator will decide after 0487 through 0491 are complete. The reviewer must not have implemented this range. Records for 0469 onward come from apk-self-review and carry assuranceLevel independent, while their own findings say not independent review.
2. Review the complete diff from 58a6010 to the corrected stage tip against each contract. Give priority to archive moves, the Git lookup cache, outcome admission and historical replay.
3. Record reviewer identity, exact range, findings and counterexamples per task. State that the earlier records were self-reviews and that work labelled codex/gpt-6 was continued in OpenCode. Do not rewrite journals or completed cards.
4. Open a scoped corrective task for every blocking finding and hold the freeze until it is complete.

## Acceptance criteria

- Every listed task has a result from a reviewer that did not implement it, bound to an exact commit.
- No blocking finding remains open. The document distinguishes the earlier self-reviews from the new review.

## Verification

- `{"id":"independent-review","type":"manual","required":true,"environment":"local","profile":"trusted","instruction":"Confirm the reviewer is independent of the implementation and covered the full range and every listed task.","evidenceRef":"docs/delivery/v0613-independent-review.md"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/delivery/v0613-independent-review.md
- docs/progress.md

## Notes

- Found by the 2026-12-31 review of stage 707ffb1af67acea130b96284e420d66770a77fbc. Corrective work for v0.6.13; keep the completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
