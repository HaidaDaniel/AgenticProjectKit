# Task 0526 - Replay the common build across independent clients and branch policies

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: consumers,qualification
Risk: high
Parallel: false
Depends on: 0525
Tags: v0615,integration,provenance

## Goal

Add an offline compatibility matrix for the installable kit. A downstream production switch has no place in this test.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/releases/orchestration-pin.md
- docs/guides/consumer-migration.md
- docs/guides/installation-identity.md
- docs/guides/restart-inspection.md
- scripts/apk-review-regression.mjs
- docs/delivery/v0613-consumer-matrix.md
- scripts/qualify-consumers.mjs
- scripts/installation-matrix.mjs
- scripts/consumer-compatibility.test.mjs

## Files allowed to edit

- scripts/qualify-v0615.mjs
- scripts/qualify-v0615.test.mjs
- scripts/installation-matrix.mjs
- scripts/qualify-consumers.mjs
- scripts/qualify-consumers.test.mjs
- scripts/consumer-compatibility.test.mjs
- docs/delivery/v0615-consumer-matrix.md
- docs/guides/consumer-migration.md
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

1. Add a runner accepting --package-dir for both the built checkout and a separately installed distribution. Use public CLI only, a strict adapter fixture, synthetic task IDs and disposable local Git remotes. Preserve the existing 13 scenarios and the distinct 0.6.12 control.
2. Exercise upgrade fixtures for 0392 SHA, generic tag 0.6.6, 0.6.9, 0.6.0 and the validated 0.6.14 control. Label modeled inputs separately from real package installs. Refuse new work on mismatches. Restore the prior manifest, lock and matching reader in isolation. Model a maintenance-only migration from 0.6.9. Use a verified external candidate as sole writer while the old pin is present. Refuse the old CLI and unrelated work. Hand over to the matching installed writer only after settlement.
3. Prove serial and managed preparation including plan → --expect-plan, exact target stage versus staging, different feature branch prefixes, opt-in with review-independent, self-check control, typed findings and interruption recovery. Rehearse conflict, candidate drift, duplicate issue, lost reply, stale origin tracking ref and exact remote readback.
4. Make the runner fail on missing cases, skipped controls, wrong content, wrong role or unverified delivery. Record the expected matrix and failure behavior. Require a fresh run on the actual freeze and installed builds.

## Acceptance criteria

- An independent CLI user and simulated coordinator can complete one valid task, including a negative review and repair, without live workers or private repositories. Self-report cannot replace an independent verdict. One writer version per common directory.
- No misleading live pilot or deployment claim. The report lists each result, expected refusal, evidence, command, rollback, remaining gap and real deployment owner. The earlier verified pin stays unchanged.

## Verification

- `{"id":"matrix-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/qualify-v0615.test.mjs scripts/qualify-consumers.test.mjs scripts/consumer-compatibility.test.mjs","evidenceRef":"docs/delivery/v0615-consumer-matrix.md"}`
- `{"id":"adapter","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-v0615.mjs --package-dir ."}`
- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/delivery/v0615-consumer-matrix.md
- docs/guides/consumer-migration.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
