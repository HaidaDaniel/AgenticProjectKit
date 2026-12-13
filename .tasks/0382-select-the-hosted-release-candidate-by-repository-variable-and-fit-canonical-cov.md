# Task 0382 - Select the hosted release candidate by repository variable and fit canonical coverage in memory

State: done
Owner: claude-v066-independent-audit
Mode: maintenance
Lane: bugfix
Type: deployment
Scope: ci,tooling,docs
Risk: high
Parallel: false
Depends on: 0378,0380
Tags: v066-corrective,ci,a14,c6

## Goal

Keep the exact-SHA hosted Quality guarantees of 0380 while removing its hard-coded release branch, and make pnpm quality:ci complete within ordinary runner memory and time without weakening tests, thresholds or coverage inputs (audit A14 and the canonical-quality heap failure found during 0378).

## Context files

- AGENTS.md
- .github/workflows/quality.yml
- package.json
- docs/engineering/testing-strategy.md
- docs/decisions.md
- .tasks/0380-qualify-exact-release-candidate-sha-in-hosted-quality.md
- scripts/check-docs-consistency.test.mjs

## Files allowed to edit

- .github/workflows/quality.yml
- package.json
- docs/engineering/testing-strategy.md
- docs/progress.md
- docs/decisions.md
- docs/audits/v066-c6-hosted-quality-qualification.md

## Files forbidden to edit

- src/**
- dist/**
- scripts/**
- .agentic/**
- .tasks/**
- docs/releases/**

## Steps

1. Record the failing signal: on a 7 GB Linux host the canonical coverage command aborts with exit 134 while c8 merges V8 coverage on the default heap, and the release-candidate job hard-codes the feature branch name.
2. Add c8 --merge-async to test:coverage without changing thresholds, include/exclude sets, reporters or the test command.
3. Select the release-candidate job by the repository variable APK_RELEASE_CANDIDATE_BRANCH instead of a hard-coded branch, keeping the same-repository, pull-request and exact head SHA conditions from 0380.
4. Set job timeouts from the measured canonical duration with margin and record the decision and measurements in docs/decisions.md.
5. Record the qualification report; the hosted run on the integrated candidate stays with 0361.

## Acceptance criteria

- pnpm quality:ci completes on the default Node heap on a 7 GB Linux host, with thresholds 90/95/78/90, reporters, include/exclude sets and the test list unchanged.
- The release-candidate job runs only for same-repository pull requests whose head ref equals a non-empty APK_RELEASE_CANDIDATE_BRANCH; an unset or empty variable, a fork, a push and any other head ref select no release-candidate job; the checked SHA still equals the pull request head SHA.
- The pull_request and main push quality jobs, their pins, permissions and checks are otherwise unchanged.
- Job timeouts exceed the measured canonical duration with recorded margin.
- The operator inputs required for the hosted run are listed: the repository variable value and the candidate pull request.

## Correctness assumptions

- The deployed environment may restart or contain configuration from a prior version.

## Invariants

- A failed rollout does not leave an unready or irrecoverable deployment.

## Required evidence

- Install, restart, upgrade, readiness, permissions, persistence, and rollback evidence.

## Review questions

- What state remains if deployment fails after configuration or schema mutation?

## Counterexample searches

- Search clean-host, restart-during-upgrade, missing-permission, stale-config, and rollback paths.

## Verification

- `{"id":"canonical-quality","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:ci"}`
- `{"id":"workflow-selection","type":"manual","required":true,"environment":"live","profile":"deterministic","instruction":"Evaluate the committed release-candidate job condition against fixture events (matching same-repository PR, fork PR, other head ref, unset and empty variable, push) and inspect that the other jobs, pins and permissions are unchanged.","evidence":"docs/audits/v066-c6-hosted-quality-qualification.md"}`

## Documentation updates

- docs/engineering/testing-strategy.md
- docs/decisions.md
- docs/progress.md
- docs/audits/v066-c6-hosted-quality-qualification.md

## Notes

- Treat live evidence as candidate-bound and immutable.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
