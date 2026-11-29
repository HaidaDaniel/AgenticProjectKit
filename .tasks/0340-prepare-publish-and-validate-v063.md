# Task 0340 - Prepare, publish, and validate v0.6.3

State: doing
Owner: opencode-release-0340
Mode: production
Lane: implementation
Type: release
Scope: release,docs,packaging
Risk: high
Parallel: false
Depends on: none
Tags: release

## Goal

Prepare the v0.6.3 release metadata/notes, verify the exact candidate, publish by fast-forward and immutable tag, and validate the actual tag.

## Context files

- AGENTS.md
- docs/releases/index.md
- docs/releases/v0.6.2.md
- docs/delivery/workflow-v0.6.2-post-release.md
- docs/audits/2026-11-29-final-workspace-stabilization.md
- docs/engineering/testing-strategy.md

## Files allowed to edit

- package.json
- CHANGELOG.md
- README.md
- docs/releases/**
- docs/delivery/**
- docs/index.md
- docs/getting-started.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/progress.md
- .tasks/0340-*
- dist/**

## Files forbidden to edit

- src/**
- scripts/**
- .github/**
- docs/audits/**
- .tasks/0338-*

## Steps

1. Resolve the free next SemVer target and confirm existing tags are immutable; never move or rewrite a published tag.
2. Freeze the exact candidate SHA/tree and observe every declared PRE-TAG criterion against that exact SHA, including local quality/coverage/build/release checks, committed dist currency, package/bin/asset payload, declared compatibility or downstream smoke, and exact-SHA hosted CI.
3. Create the annotated tag only after all PRE-TAG criteria pass, pointing to the validated candidate SHA, and verify the peeled commit equals that SHA.
4. Run POST-TAG checks separately: actual immutable-tag cold install, tag-peel verification, released package/bin identity, downstream install from the tag, and post-release self-adoption.
5. Record post-tag evidence in a post-release artifact, never backfilled into the release-note file committed inside the tag, and do not mutate the candidate or tag after evidence is captured.

## Acceptance criteria

- The next SemVer target is free and all existing tags remain untouched.
- Every criterion claimed as PRE-TAG evidence actually ran against the exact frozen candidate SHA before tag creation, including exact-SHA hosted CI.
- The annotated tag peels to the validated candidate SHA and is never moved or rewritten afterward.
- POST-TAG evidence (actual-tag cold install, tag peel, released package/bin identity, downstream install, self-adoption) is recorded separately after publication.
- The release-note file committed inside the tag contains only pre-tag-knowable facts and is never backfilled with post-tag identity or results.
- No candidate mutation occurs after final evidence; a changed candidate forces a new freeze, rerun, and CI.

## Correctness assumptions

- Release evidence must identify the exact immutable candidate SHA/tree.
- Some release checks can only execute after publication and must be recorded as post-tag evidence.
- A release-note file committed inside the tag cannot contain its own commit SHA or the later tag/CI/install identity.

## Invariants

- Pre-tag and post-tag evidence are temporally distinct and never conflated.
- A published tag is immutable; the tagged artifact and recorded evidence refer to the same candidate tree.
- Tagged release notes contain only facts knowable before tagging.

## Required evidence

- docs/releases/v0.6.3.md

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
- `{"id":"package-payload","type":"manual","required":true,"environment":"local","profile":"report","instruction":"Inspect the packed 0.6.3 payload, bin aliases, dist and portable assets; run a packaged consumer smoke.","evidence":"pack/consumer output"}`
- `{"id":"candidate-install","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Cold install the exact candidate SHA with a fresh pnpm store outside Git; validate package/CLI version, aliases, init/sync/lint, adopt, and prepare smoke. Repeat from the exact published tag after publication.","evidence":"install and CLI smoke output"}`
- `{"id":"hosted-quality","type":"manual","required":true,"environment":"ci","profile":"report","instruction":"Observe successful hosted GitHub Actions Quality for the exact release commit and tag.","evidence":"hosted run URL/status/SHA"}`
- `{"id":"independent-review","type":"manual","required":true,"environment":"local","profile":"trusted","instruction":"A separate registered reviewer inspects the exact candidate diff, metadata and evidence and records PASS before tag creation.","evidence":"review run"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Treat pre-tag evidence as the gate for tag creation and post-tag evidence as a separate record; never fabricate future facts inside an immutable commit.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
