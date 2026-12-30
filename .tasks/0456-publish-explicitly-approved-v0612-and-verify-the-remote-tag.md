# Task 0456 - Publish explicitly approved v0.6.12 and verify the remote tag

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: release,publication
Risk: high
Parallel: false
Depends on: 0455
Tags: release,invariant

## Goal

Codex only. Require completed 0455 and separate explicit approval of v0.6.12 naming the full qualified 0454 SHA before claim. OpenCode stops here.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/v0.6.12.md
- docs/delivery/workflow-v0.6.9-post-release.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- docs/assurance-campaign.md
- docs/guides/installation-identity.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- docs/delivery/v0612-remote-qualification.md
- docs/guides/collaboration.md
- scripts/qualify-collaboration.mjs

## Files allowed to edit

- docs/delivery/workflow-v0.6.12-post-release.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- src/**
- dist/**
- pnpm-lock.yaml
- package.json
- docs/releases/v0.6.12.md

## Steps

1. Verify the 0455 gate, review, hosted HEAD and installed proof. Reconfirm approval, retained candidate ancestry and clean tree. Inspect local and remote tag objects and peeled refs before any write.
2. Verify v0.6.9 annotated object and peeled commit locally and on origin against the index and prior post-tag record.
3. Publish only the authorized annotated tag on the reviewed 0454 payload. Never tag a lifecycle or proof commit. On interruption reconcile refs and authorization first. Never move, replace or delete a tag. Stop on uncertainty.
4. Compare annotated object and peeled SHA locally and on origin. At the exact commit run standalone post-tag-ref with ref v0.6.12 and prior-ref v0.6.9 using the qualified toolchain. Check cold and frozen installs and repeat the 0455 disposable workspace smoke against the tag including all identity fields and negative controls. Reuse the clean authorized checkout within the worktree limit.
5. Fetch both candidate and prior codeload archives independently. Compare the actual bytes against each generated SHA-512 integrity and verify both manifest and dist against the frozen Git objects and installed files. A recorded integrity field alone cannot establish this.
6. Exercise scripts/qualify-collaboration.mjs against the clean installed candidate. Check all five commands and negative controls. Match README, LICENSE, manifest and the complete distribution file set to the appropriate Git tree and archive. Reinstall in fresh empty directories with the original store and metadata cache using offline frozen mode for both versions and workspace. Require every actual exit and digest.
7. Inspect resolved commit, archive integrity, manifest, all dist files, aliases, offline isolation, contracts, prior gate replay, upgrade and rollback. Re-read origin refs after the matrix. Require separate expert review of the actual published object and installed evidence. Preserve all reports outside the candidate. Record redacted proof separately.

## Acceptance criteria

- Any failure stops promotion. Keep the published tag immutable and v0.6.9 available. Preserve the supervised pin. No stable marker update or main merge here.
- Commit only the scoped record. Obtain fresh independent review of the full diff, current evidence and counterexamples. Require the native gate before owner completion. Commit lifecycle bookkeeping separately.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/workflow-v0.6.12-post-release.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && git diff --check HEAD^ HEAD"}`
- `{"id":"publication","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Check approval reference, origin annotated object, peeled SHA, installed tag and workspace proof, post-tag matrix, upgrade, rollback and post-tag expert review. Include packaged collaboration, all shipped files and fresh offline replays.","evidenceRef":"docs/delivery/workflow-v0.6.12-post-release.md"}`

## Documentation updates

- docs/delivery/workflow-v0.6.12-post-release.md
- docs/progress.md

## Notes

- Approved single release plan e06921031deb654d9e9b7d5605b70ae90763dc2c in docs/handoff/unified-v0612.md. Use a serial task branch from clean stage and the registered owner. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Record actual manual observations only after the final run, with candidate-bound outside references. Require independent review, native gate, owner completion and a separate lifecycle commit. Preserve all earlier attempts and private approvals outside the published tree. No downstream edits, enrollment, deployment or merge to main.
