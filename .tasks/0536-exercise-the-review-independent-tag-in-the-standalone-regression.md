# Task 0536 - Exercise the review-independent tag in the standalone regression

State: doing
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: qualification,review
Risk: medium
Parallel: false
Depends on: 0520,0535
Tags: v0615,review,provenance,corrective

## Goal

Make the script used to qualify installed builds prove the explicit review tag and the checkout move. The release plan requires a second control with the explicit tag in 0520, but the 0520 contract does not allow scripts and the script still uses only the invariant tag.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- scripts/apk-review-regression.mjs

## Files allowed to edit

- scripts/apk-review-regression.mjs
- docs/delivery/v0.6.15.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- src/**
- dist/**
- pnpm-lock.yaml
- docs/releases/**
- package.json
- README.md

## Steps

1. Keep the two existing cases and their assertions unchanged. Add a medium-risk case tagged INTERACTIVE,review-independent.
2. For the tagged case assert independentReview true, reviewLevel independent and the review-independent assurance trigger. With passing checks and no verdict, assert that the gate fails, nextRole is review and done is refused. Then assert the same refusal after changes_requested as in the other cases.
3. Add a case that moves an unresolved objection to a prepared workspace and asserts that the gate and done still refuse.
4. Run the script against the built CLI and against an installed v0.6.14 package. Record both results in docs/delivery/v0.6.15.md.

## Acceptance criteria

- The current build exits 0 with all four cases reported. v0.6.14 exits 1 because of product behavior, not exit 2 for a broken fixture. An unsupported tag is reported as a failed case.
- Existing cases are neither removed nor loosened. The script still makes no model or network call and removes its temporary repositories.
- The release plan describes the cases the script actually runs.

## Verification

- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js","evidenceRef":"docs/delivery/v0.6.15.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/delivery/v0.6.15.md
- docs/progress.md

## Notes

- 0527–0529 run this script against the frozen and installed packages, so complete this task before the freeze.
- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
