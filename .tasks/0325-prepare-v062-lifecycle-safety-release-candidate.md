# Task 0325 - Prepare v0.6.2 lifecycle safety release candidate

State: done
Owner: apk-impl-2026
Mode: maintenance
Lane: release
Type: release
Scope: release,versioning,docs,evidence
Risk: high
Parallel: true
Depends on: 0323,0324
Tags: release,validation,docs

## Goal

Prepare the v0.6.2 release candidate: bump the package version, write the pre-tag release note, update the candidate version in the release index while keeping v0.6.1 as the validated sentinel, and run the full release gate on the exact candidate.

## Context files

- AGENTS.md
- docs/releases/v0.6.1.md
- docs/releases/index.md
- docs/engineering/testing-strategy.md
- docs/delivery/workflow-v0.6.1-post-release.md

## Files allowed to edit

- package.json
- pnpm-lock.yaml
- CHANGELOG.md
- docs/releases/**
- docs/progress.md
- .tasks/0325-*
- docs/delivery/workflow-v0.6.2-post-release.md
- README.md
- docs/getting-started.md
- docs/index.md
- docs/roadmap.md
- docs/scope.md
- docs/product/maturity-and-compatibility.md
- docs/project-map.md
- dist/**

## Files forbidden to edit



## Steps

1. Resolve the free next SemVer target and confirm existing tags are immutable; never move or rewrite a published tag.
2. Freeze the exact candidate SHA/tree and observe every declared PRE-TAG criterion against that exact SHA, including local quality/coverage/build/release checks, committed dist currency, package/bin/asset payload, declared compatibility or downstream smoke, and exact-SHA hosted CI.
3. Create the annotated tag only after all PRE-TAG criteria pass, pointing to the validated candidate SHA, and verify the peeled commit equals that SHA.
4. Run POST-TAG checks separately: actual immutable-tag cold install, tag-peel verification, released package/bin identity, downstream install from the tag, and post-release self-adoption.
5. Record post-tag evidence in a post-release artifact, never backfilled into the release-note file committed inside the tag, and do not mutate the candidate or tag after evidence is captured.

## Acceptance criteria

- package.json is 0.6.2; lockfile unchanged unless required; the pre-tag note describes verified changes
- compatibility/upgrade guidance
- and known limitations without backfilling post-tag results; the release index records 0.6.2 as candidate while the validated sentinel remains v0.6.1; pnpm release:check passes on the exact candidate; committed dist is clean; no tag is created by this task.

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

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"release-check","type":"automated","required":true,"environment":"local","profile":"report","command":"NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check"}`
- `{"id":"dist-parity","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`
- `{"id":"package-payload","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Inspect the packed 0.6.2 payload, bin aliases, dist and portable assets; run a packaged consumer smoke."}`
- `{"id":"candidate-install","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Cold install the exact pushed frozen SHA with a fresh pnpm store outside Git; validate 0.6.2, all aliases, and representative init/sync/lint."}`
- `{"id":"hosted-quality","type":"manual","required":true,"environment":"ci","profile":"report","instruction":"Observe successful hosted GitHub Actions Quality for the exact frozen candidate SHA."}`
- `{"id":"independent-review","type":"manual","required":true,"environment":"local","profile":"trusted","instruction":"A separate registered reviewer inspects the exact candidate diff, metadata and evidence and records PASS before tag creation."}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Mirror the v0.6.1 candidate pattern (2892d70): package.json
- docs/releases/v0.6.2.md
- docs/releases/index.md candidate version
- release task. Do not create the tag or promote the sentinel in this task.
