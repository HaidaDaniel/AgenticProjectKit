# Task 0402 - W3 R1 qualify the intermediate a candidate

State: blocked
Owner: none
Mode: maintenance
Lane: W3
Scope: release,compatibility
Risk: high
Parallel: false
Depends on: 0401
Tags: W3,invariant,release

## Goal

Prepare the W1 and W2 release candidate with package version 0.6.6+a and candidate note. Preserve the stable sentinel and default install examples.

## Context files

- AGENTS.md
- docs/decisions.md
- docs/task-system.md
- docs/releases/intermediate.md
- docs/releases/index.md
- docs/product/maturity-and-compatibility.md
- docs/releases/orchestration-pin.md
- package.json
- .github/workflows/quality.yml
- docs/delivery/workflow-v0.6.6-post-release.md
- scripts/standalone-qualification.mjs
- docs/assurance-campaign.md

## Files allowed to edit

- docs/releases/v0.6.6a.md
- docs/releases/index.md
- docs/progress.md
- package.json
- CHANGELOG.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml

## Steps

1. Prepare the W1 and W2 release candidate with package version 0.6.6+a and candidate note. Preserve the stable sentinel and default install examples.
2. Commit first. Follow the existing exact-SHA hosted workflow on an authorized release branch. Check the selected commit rather than a merge ref. Attach post-commit proof to native verification outside the candidate. Hold for missing hosted authority or proof.

## Acceptance criteria

- The note describes tightened review admission, toolchain, migration, capabilities and limits. No implicit publish, tag or consumer edit. Reject stale dist, untracked drift and skipped CI.
- Handoff the reviewed full candidate hash separately from lifecycle SHA with links to immutable checks.
- An independent expert reviews the full candidate, current native checks and counterexamples. Resolve findings by fix, verify and fresh review before owner gate and done.

## Verification

- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm release:check && changes=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$changes\" && git diff --exit-code","evidenceRef":"docs/releases/v0.6.6a.md"}`
- `{"id":"qualification","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Confirm the exact immutable 0402 candidate SHA, independent release inspection, clean install by SHA, standalone matrix, aliases, frozen reinstall and migration. Record actual commands, hashes, run links, toolchains and rollback evidence in native verification. No tag.","evidenceRef":"docs/releases/v0.6.6a.md"}`
- `{"id":"hosted-quality","type":"manual","required":true,"environment":"ci","profile":"trusted","instruction":"Verify successful Exact release candidate Quality job, run head and checked-out SHA for this candidate. Record run URL and attempt.","evidenceRef":"GitHub Actions exact candidate job"}`

## Documentation updates

- docs/releases/v0.6.6a.md
- docs/releases/index.md
- docs/progress.md

## Notes

- One task per checkout. Commit before verification. Use task verify --profile all --command-timeout-ms 1800000. Record manual evidence only for observed outcomes. Commit lifecycle separately. No consumer changes, live sessions or implicit publication.
- block: pnpm release:check fails in src/core/tasks/task.test.ts: APK identity assertions only allow numeric versions, while 0402 requires package version 0.6.6+a; that test/source path is outside 0402 allowed files and operator amendment authority is absent. Exact hosted release-candidate CI also requires an authorized same-repository release branch/PR with no available operator authority.
