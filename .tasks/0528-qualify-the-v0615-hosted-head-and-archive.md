# Task 0528 - Verify hosted checkout and pre-tag installation for v0.6.15

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: release,qualification
Risk: high
Parallel: false
Depends on: 0527
Tags: v0615,release,provenance

## Goal

Bind independent hosted and cold installation evidence to the exact 0527 payload before any tag exists.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/releases/index.md
- docs/engineering/documentation-maintenance.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- docs/delivery/workflow-v0.6.14-post-release.md
- package.json
- scripts/apk-review-regression.mjs
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs
- scripts/qualify-consumers.mjs
- scripts/check-release-head.mjs
- .github/workflows/quality.yml

## Files allowed to edit

- docs/delivery/v0615-remote-qualification.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- package.json
- README.md
- src/**
- dist/**

## Steps

1. Inspect the outputs of the completed prerequisites before work. Read scripts/qualify-v0615.mjs, docs/delivery/v0615-consumer-matrix.md, docs/releases/v0.6.15.md. Stop on a missing or unverified input.
2. Inspect authority, local release ref, the prior tag and live refs. Under release authority publish only the frozen release branch and confirm the authorized APK_RELEASE_CANDIDATE_BRANCH selector matches that exact branch before opening its same-repository PR to main. Run the release-head preflight with --expected-ref and --expected-sha plus observed repository, head and selector arguments. Never waive a check based on an older release.
3. Require distinct successful Quality jobs with observed checkout SHAs for the exact head and merge preview. Check actual evidence via node scripts/check-release-head.mjs --proof <private-file>. Verify the original payload tree, review state and latest head. Any changed payload returns to local qualification.
4. In the exact candidate checkout run pre-tag-sha against the frozen full SHA with --prior-ref v0.6.14. Exercise cold, frozen, offline and rollback paths, compare independent archive bytes to integrity and all shipped files. Run the installed regressions and matrices in the handoff.
5. Capture redacted proof and limitations separately from the payload, have it reviewed, then complete the proof task. Leave tag and promotion for the next steps.

## Acceptance criteria

- Both job identities, attempts, checkout SHAs, actual PR target and payload tree are recorded. A green merge job alone, a mismatched head, or skipped job cannot qualify.
- Only the reviewed full SHA passed cold, frozen and offline verification including all aliases. Earlier reader, substituted artifact and recovery controls are recorded. No tag exists as a result of this card.

## Verification

- `{"id":"record","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/v0615-remote-qualification.md"}`
- `{"id":"proof-contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/check-release-head.test.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"hosted","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Verify the live branch and PR, both checkout proofs, exact candidate, successful pre-tag installations, independent archive comparison and rollback. Retain private reports.","evidenceRef":"docs/delivery/v0615-remote-qualification.md"}`

## Documentation updates

- docs/delivery/v0615-remote-qualification.md
- docs/progress.md

## Notes

- Proof work uses a separate task checkout from the frozen payload. Do not infer authority for a remote action from a todo card.
