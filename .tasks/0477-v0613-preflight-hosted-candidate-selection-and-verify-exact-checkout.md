# Task 0477 - v0.6.13 Preflight hosted candidate selection and verify exact checkout

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: ci,qualification,tooling
Risk: high
Parallel: false
Depends on: 0457
Tags: v0613,safety-diagnostic,provenance

## Goal

Catch a missing or stale release branch selector before wasting a hosted attempt and prevent an ordinary merge job from being mistaken for the release job.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/delivery/v0612-remote-qualification.md
- docs/releases/intermediate.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- scripts/check-docs-consistency.test.mjs

## Files allowed to edit

- scripts/check-release-head.mjs
- scripts/check-release-head.test.mjs
- .github/workflows/quality.yml
- scripts/check-docs-consistency.test.mjs
- docs/releases/intermediate.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- src/**
- dist/**
- docs/releases/v0.6.12.md

## Steps

1. Reproduce the skipped exact job from PR 17 attempts 1 and 2 with sanitized fixtures. Compare the expected release ref, explicitly observed APK_RELEASE_CANDIDATE_BRANCH, repository and exact PR head. Provide an actionable read-only preflight for missing, stale or inaccessible settings.
2. Check run, job, attempt, checkout and expected commit before accepting proof. Require both clean-checkout and exact-head successes. Distinguish reused successful jobs from new attempts. Keep event and same-repository restrictions.
3. Document the local command and the external observation procedure. Keep secrets and administrative changes out of the tool. Change workflow code only if needed for preflight observability. Preserve the quality composition, current toolchain, dist and drift guards.

## Acceptance criteria

- Tests cover correct selection, unset and wrong selector, skipped, failed, canceled and merge-only jobs, forked head, stale SHA and a successful retry on the same payload.
- A local preview never grants hosted proof. No generic push hook, selector mutation or additional hosted run for ordinary development.

## Verification

- `{"id":"selector","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/check-release-head.test.mjs","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"workflow","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/releases/intermediate.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
