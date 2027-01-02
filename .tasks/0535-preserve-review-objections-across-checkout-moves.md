# Task 0535 - Preserve review objections when a task moves to another checkout

State: review
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: tasks,review,workspaces
Risk: high
Parallel: false
Depends on: 0520
Tags: v0615,review,provenance,corrective

## Goal

Keep an unresolved independent objection binding after a release and a new claim in another checkout of the same repository. 0519 retains it only for a reclaim in the same checkout and for validated local epochs.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/handoff/v0.6.15.md
- docs/guides/collaboration.md
- scripts/apk-review-regression.mjs
- src/core/tasks/gate.ts
- src/core/tasks/index.ts
- src/core/tasks/evidence.ts
- src/core/tasks/receipt.ts
- src/core/work/index.ts
- src/core/workspaces/index.ts

## Files allowed to edit

- src/core/tasks/gate.ts
- src/core/tasks/index.ts
- src/core/tasks/receipt.ts
- src/core/work/index.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/guides/collaboration.md
- docs/decisions.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/**
- package.json
- README.md

## Steps

1. Reproduce on a disposable repository before changing code. Use a medium-risk self-check task with no policy tags. Claim as writer, commit a candidate, verify, and record changes_requested from a separate registered reviewer. Confirm the gate blocks. Release, run `apk workspaces prepare --task <id> --owner writer` from the candidate commit, then verify in the returned checkout without changing the content. At stage 7b590ca the gate passes with a null verdict and done exits 0.
2. Reproduce the second variant. Create a linked worktree at the original claim base, claim there, commit the card, cherry-pick the rejected commit, run `apk task epoch`, and verify. At 7b590ca the gate reports sample.txt as changed, passes with a null verdict and done exits 0.
3. Fix the selection in the live gate. `selectTaskReview` accepts an objection only from the current baseline or the predecessor set, and that set is built from `readTaskBaselineHistory`, which reads only the local checkout. Evidence is already merged across linked checkouts, so the objection is visible but discarded. Define how a new claim is linked to an earlier released claim of the same task and repository, and record the rule in docs/decisions.md as an amendment to ADR-0177.
4. Add permanent source and CLI tests for both variants, the repair path and the controls below. Update the scope statement in docs/task-system.md.

## Acceptance criteria

- In both variants the gate fails, nextRole never reports completion, done exits nonzero and no completion evidence is appended. The blocker identifies the unresolved objection.
- After a repair, or on unchanged content, only a newer pass by an eligible independent reviewer on the current candidate permits completion. A pass from the earlier claim never counts as current evidence. The completed task replays and exports a receipt naming the resolving pass.
- A move by the same owner, by a different owner and by the objecting reviewer behaves the same way. The owner cannot supply the resolving pass.
- Controls stay unchanged. A moved self-check task without an objection still completes. Same-checkout reclaim, verification epochs, mandatory review, the review-independent tag and previously completed tasks keep their current results. Evidence of another task or repository has no effect.
- Incomplete or conflicting linked history fails closed with a diagnostic when it could hide an objection. No journal is rewritten and no reviewer evidence is copied or synthesized.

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

- Found by a separate audit of stage 7b590ca after 0519 was completed. 0519 stays done and its evidence unchanged.
- Integrate 0520 first. Both tasks change the review selection in src/core/tasks/gate.ts.
- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
