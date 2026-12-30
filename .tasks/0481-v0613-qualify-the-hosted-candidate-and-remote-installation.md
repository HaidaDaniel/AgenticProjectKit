# Task 0481 - v0.6.13 Qualify the hosted candidate and remote installation

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: release,qualification,ci
Risk: high
Parallel: false
Depends on: 0480
Tags: v0613,release,provenance

## Goal

Require authority for remote candidate publication and a draft PR before claim. Prove the original reviewed 0480 commit with real hosted and installed checks.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.12.md
- docs/releases/orchestration-pin.md
- docs/guides/consumer-migration.md
- docs/guides/installation-identity.md
- docs/delivery/v0612-remote-qualification.md
- docs/delivery/workflow-v0.6.12-post-release.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs

## Files allowed to edit

- docs/delivery/v0613-remote-qualification.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- src/**
- dist/**
- docs/releases/**

## Steps

1. Read the 0480 release note, freeze gate and independent review. Inspect local and remote refs including v0.6.12, available workspace capacity and the new preflight from 0477. Preserve all existing work and stop on an unexpected tag or branch tip. Verify the v0.6.12 tag object 317e9847d4edc27305aea6e11590208b6c0efaee and peeled commit fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8 locally and on origin.
2. With authority use release/v0.6.13 and the designated same-repository PR. Confirm selector readiness before launch. Require both Quality jobs. Record event, workflow revision, attempt, immutable job links, PR head and actual checked-out SHA. Never substitute a merge-only run or a skipped check.
3. On the exact 0480 payload run standalone qualification with --mode pre-tag-sha --ref <full-0480-SHA> --package-dir . --prior-ref v0.6.12, cold and frozen installs, fresh offline replays, all aliases, the installed collaboration and consumer matrix, upgrade, rollback and historic replay. Compare both archive integrities independently with retrieved bytes, package, README, LICENSE and all dist files. Repeat the 0476 compatibility smoke against the remote installation.
4. Validate workspace lists and quoted deprecations, missing integrity, external launcher and a wrong same-banner build. Require independent expert review of the full change, installation and CI. Commit only redacted proof on the task branch.

## Acceptance criteria

- A changed payload needs fresh qualification. A missing, skipped, stale or ambiguous check stops publication. Keep public proof separate from the pinned candidate and private material.
- Record real hosted and remote evidence against this task after its local verification. No tag creation, main integration or downstream action.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/v0613-remote-qualification.md"}`
- `{"id":"exact-head","type":"manual","required":true,"environment":"ci","profile":"trusted","instruction":"Verify the two hosted jobs, the original frozen checkout, PR head, workflow revision, job URLs and run attempts.","evidenceRef":"docs/delivery/v0613-remote-qualification.md"}`
- `{"id":"remote-install","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Verify archive bytes, installed matrix, cold, frozen and offline runs, controls, historical replay, rollback and independent expert review on the exact candidate.","evidenceRef":"docs/delivery/v0613-remote-qualification.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/delivery/v0613-remote-qualification.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Record real external observations after the final run. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Use Node 22.24.0 and pnpm 12.31.0 on a clean exact checkout with verified dist before each mode. Run node scripts/qualify-collaboration.mjs --installed <package-directory> against the actual fresh installation. Preserve every exit and private receipt outside the payload.
