# Task 0344 - Prepare v0.6.4 verification reliability release candidate

State: done
Owner: opencode-verify-audit
Mode: production
Lane: release
Type: release
Scope: release,verification,documentation
Risk: high
Parallel: false
Depends on: 0341,0342,0343
Tags: release,verification,reliability

## Goal

Prepare and validate the v0.6.4 release candidate for verification timeout, output, process-lifecycle, evidence-integrity, resume, and downstream recovery fixes after independent review and the full release gate.

## Context files

- AGENTS.md
- docs/releases/index.md
- docs/releases/v0.6.3.md
- docs/task-system.md
- docs/progress.md
- package.json
- CHANGELOG.md

## Files allowed to edit

- package.json
- pnpm-lock.yaml
- CHANGELOG.md
- docs/releases/v0.6.4.md
- docs/releases/index.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .tasks/archive/**
- .agentic/**
- .github/**
- src/**

## Steps

1. Confirm tasks 0341, 0342, and 0343 are done with candidate-bound verification and independent review evidence.
2. Run the full local release gate pnpm release:check from the exact release candidate and record the result.
3. Bump the package version to 0.6.4 and add a pre-publication release note that states only facts known before tagging.
4. Cold install the exact committed candidate with a fresh store outside Git and record the live candidate-install evidence before completion.
5. Keep the validated-release sentinel on v0.6.3 until publication and post-tag validation succeed; do not backfill the tagged note.
6. Commit the release candidate and report exact SHA and verification evidence.

## Acceptance criteria

- package.json version is 0.6.4 and any lockfile metadata remains consistent.
- docs/releases/v0.6.4.md is a pre-publication note without post-tag claims.
- The validated-release sentinel remains v0.6.3 and stable install guidance is unchanged.
- pnpm release:check passes on the exact committed candidate.
- A cold install of the exact candidate validates 0.6.4, all aliases, and representative init/sync/lint.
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
- `{"id":"candidate-install","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Cold install the exact candidate commit with a fresh package store outside Git and validate 0.6.4, all aliases, and representative init/sync/lint.","evidenceRef":"candidate cold-install smoke"}`
- `{"id":"independent-review","type":"manual","required":true,"environment":"local","profile":"trusted","instruction":"A separate registered reviewer inspects the exact candidate diff, metadata, and evidence and records PASS.","evidenceRef":"independent review run"}`

## Documentation updates

- CHANGELOG.md
- docs/releases/v0.6.4.md
- docs/releases/index.md
- docs/progress.md

## Notes

- Release scope is the timeout/output/process reliability and evidence-integrity fixes from tasks 0341-0343.
- No tag, push, or GitHub release is created by this task.
