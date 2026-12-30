# Task 0455 - Qualify the unified v0.6.12 candidate on the hosted candidate head

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: release,qualification
Risk: high
Parallel: false
Depends on: 0454
Tags: release,invariant

## Goal

Require operator authority for the candidate push and draft PR before claim. Verify the exact reviewed 0454 payload in a clean full-history checkout. Keep publication separate.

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
- docs/guides/collaboration.md
- scripts/qualify-collaboration.mjs

## Files allowed to edit

- docs/delivery/v0612-remote-qualification.md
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

1. Verify 0445, 0446, 0450 through 0453 and 0454 gates, the original candidate SHA, release check and standalone receipts. Distinguish the 0454 lifecycle commit from the payload. Use serial task branches from stage. Inspect the 32-worktree discovery limit. Reuse a clean, idle, authorized qualification checkout at the exact SHA and preserve prior refs and receipts. Inspect remote refs and preserve existing work. Never force a push.
2. Verify v0.6.9 annotated object and peeled commit locally and on origin against the index and prior post-tag record.
3. Use release/v0.6.12 and the designated same-repository PR into main. Change APK_RELEASE_CANDIDATE_BRANCH only with authorization. Require successful Quality and release-candidate-head checks. Record workflow revision, exact checked-out SHA, PR head, job URL, run and attempt. Reject skipped or merge-only proof.
4. Check clean tree, dist and tag absence. Run standalone pre-tag-sha with the full 0454 SHA, prior-ref v0.6.9, Node 22.24.0 and pnpm 12.31.0. Inspect each command and row, including offline denial, alias and dependency identity, worker contracts, upgrade and rollback. Preserve receipts outside the candidate.
5. Exercise a disposable workspace with both unrelated metadata lists and a plain deprecation message with interior quotes against the actual remote SHA. Compare cold and frozen installs, archive SHA-512, package and all dist bytes. Require locked.status=matched, installed.status=launcher.status=result=observed, equal digests, local launcher and admission.status=unknown. In separate copies require unknown for missing integrity and mismatch for an external launcher.
6. Fetch both candidate and prior codeload archives independently. Compare the actual bytes against each generated SHA-512 integrity and verify both manifest and dist against the frozen Git objects and installed files. A recorded integrity field alone cannot establish this.
7. Exercise scripts/qualify-collaboration.mjs against the clean installed candidate. Check all five commands and negative controls. Match README, LICENSE, manifest and the complete distribution file set to the appropriate Git tree and archive. Reinstall in fresh empty directories with the original store and metadata cache using offline frozen mode for both versions and workspace. Require every actual exit and digest.
8. Obtain independent expert release review of the entire patch, hosted job and installed proof. Record redacted results on the task branch. Do not tag, merge to main or alter the frozen candidate.

## Acceptance criteria

- A different SHA requires a fresh freeze and all checks. Hold publication on failed, missing, skipped or ambiguous evidence.
- Commit only the scoped record. Obtain fresh independent review of the full diff, current evidence and counterexamples. Require the native gate before owner completion. Commit lifecycle bookkeeping separately.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/check-docs-consistency.mjs","evidenceRef":"docs/delivery/v0612-remote-qualification.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && git diff --check HEAD^ HEAD"}`
- `{"id":"hosted-head","type":"manual","required":true,"environment":"ci","profile":"trusted","instruction":"Verify actual checkout and PR head against the 0454 SHA, successful jobs, immutable URLs, workflow revision and attempt.","evidenceRef":"docs/delivery/v0612-remote-qualification.md"}`
- `{"id":"remote-install","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Verify remote standalone results, exact lock, cold and frozen workspace smoke, negative controls, rollback and independent expert release review. Include packaged collaboration, all shipped files and fresh offline replays.","evidenceRef":"docs/delivery/v0612-remote-qualification.md"}`

## Documentation updates

- docs/delivery/v0612-remote-qualification.md
- docs/progress.md

## Notes

- Approved single release plan e06921031deb654d9e9b7d5605b70ae90763dc2c in docs/handoff/unified-v0612.md. Use a serial task branch from clean stage and the registered owner. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Record actual manual observations only after the final run, with candidate-bound outside references. Require independent review, native gate, owner completion and a separate lifecycle commit. Preserve all earlier attempts and private approvals outside the published tree. No downstream edits, enrollment, deployment or merge to main.
- block: PR 17, Quality 52734602816 attempts 1 and 2 skipped the exact candidate job. Check APK_RELEASE_CANDIDATE_BRANCH=release/v0.6.12. Retry job 163217620963 and verify checkout fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8 before fresh expert review and gate.
