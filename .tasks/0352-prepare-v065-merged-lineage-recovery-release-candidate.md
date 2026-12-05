# Task 0352 - Prepare v0.6.5 merged lineage recovery release candidate

State: doing
Owner: claude-v065-release
Mode: production
Lane: release
Type: release
Scope: release,verification,documentation
Risk: high
Parallel: false
Depends on: 0350,0351
Tags: release,provenance,recovery

## Goal

Prepare and validate the v0.6.5 release candidate for merged-lineage recovery and coverage restoration after independent review and the full release gate.

## Context files

- AGENTS.md
- docs/releases/index.md
- docs/releases/v0.6.4.md
- docs/task-system.md
- docs/decisions.md
- docs/guides/dag-integration-recovery.md
- docs/progress.md
- package.json
- CHANGELOG.md

## Files allowed to edit

- package.json
- pnpm-lock.yaml
- CHANGELOG.md
- docs/releases/v0.6.5.md
- docs/releases/index.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .tasks/archive/**
- .agentic/**
- .github/**
- src/**
- README.md
- docs/getting-started.md

## Steps

1. Confirm tasks 0350 and 0351 are done with candidate-bound verification and independent review evidence.
2. Bump the package version to 0.6.5 and add a pre-publication release note docs/releases/v0.6.5.md that states only facts known before tagging, including mixed-version mutation restrictions and downgrade limitations for proof-bearing merged epochs.
3. Update the release index candidate line and CHANGELOG only as the documentation consistency checker requires; keep the validated-release sentinel and stable install guidance on v0.6.4.
4. Commit the candidate, run the canonical verification (release:check and dist parity) once on the exact committed candidate.
5. Cold install the exact committed candidate with a fresh store outside Git and validate 0.6.5, all aliases, representative init/sync/lint, and a focused merged-lineage recovery smoke.
6. Obtain independent release review and pass the completion gate.

## Acceptance criteria

- package.json version is 0.6.5 and lockfile metadata remains consistent.
- docs/releases/v0.6.5.md is a pre-publication note without post-tag claims and documents mixed-version mutation restrictions and downgrade limitations.
- The validated-release sentinel remains v0.6.4 and stable install guidance is unchanged.
- pnpm release:check passes on the exact committed candidate.
- A cold install of the exact candidate validates 0.6.5, all aliases, representative init/sync/lint and a merged-lineage recovery smoke.
- Independent release review and the APK completion gate pass before completion.

## Correctness assumptions

- Release evidence must identify the exact immutable candidate SHA/tree.
- Some release checks can only execute after publication and must be recorded as post-tag evidence.
- A release-note file committed inside the tag cannot contain its own commit SHA or the later tag/CI/install identity.

## Invariants

- Pre-tag and post-tag evidence are temporally distinct and never conflated.
- A published tag is immutable; the tagged artifact and recorded evidence refer to the same candidate tree.
- Tagged release notes contain only facts knowable before tagging.

## Required evidence

- Pre-tag criteria observed against the frozen candidate SHA, exact-SHA hosted CI, annotated tag peel to that SHA, and a distinct post-tag cold-install/released-consumer record.

## Review questions

- Did every criterion claimed as pre-tag actually run against the exact candidate SHA before tag publication?
- Is post-tag evidence kept separate and never presented as pre-tag?
- Was the published tag left unmoved and the tagged release notes kept free of fabricated future facts?

## Counterexample searches

- Search a release whose downstream or compatibility smoke ran after publication but was claimed pre-tag, a placeholder validation inside the tagged notes, a moved tag, and post-tag install facts written into the immutable tagged file.
- Search a changed candidate that reuses earlier freeze/CI evidence, a tag created on HEAD without an exact-SHA CI pass, and a missing or stale committed dist/asset.

## Verification

- `{"id":"release-check","type":"automated","required":true,"environment":"local","profile":"report","command":"NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check","artifact":"coverage/coverage-summary.json","evidence":"release:check output"}`
- `{"id":"dist-parity","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`
- `{"id":"candidate-install","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Cold install the exact candidate commit with a fresh package store outside Git and validate 0.6.5, all aliases, representative init/sync/lint, and a merged-lineage recovery smoke.","evidenceRef":"candidate cold-install smoke"}`
- `{"id":"independent-review","type":"manual","required":true,"environment":"local","profile":"trusted","instruction":"A separate registered reviewer inspects the exact candidate diff, metadata, and evidence and records PASS.","evidenceRef":"independent review run"}`

## Documentation updates

- CHANGELOG.md
- docs/releases/v0.6.5.md
- docs/releases/index.md
- docs/progress.md

## Notes

- Release scope is merged-lineage recovery and coverage restoration from tasks 0349 (canceled checkpoint), 0350 and 0351.
- No tag, push, or GitHub release is created by this task; publication is operator-authorized and recorded by the follow-up promotion task.
