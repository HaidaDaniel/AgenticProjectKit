# Task 0347 - Publish and validate v0.6.4 after corrective 0346

State: doing
Owner: opencode-v064-correction
Mode: production
Lane: release
Type: release
Scope: release,documentation
Risk: high
Parallel: false
Depends on: none
Tags: release

## Goal

Publish and validate v0.6.4 after corrective 0346

## Context files

- AGENTS.md
- docs/releases/index.md
- docs/releases/v0.6.4.md
- docs/progress.md
- docs/getting-started.md
- docs/index.md
- CHANGELOG.md
- README.md
- package.json

## Files allowed to edit

- docs/progress.md
- docs/releases/index.md
- docs/releases/v0.6.4.md
- docs/delivery/workflow-v0.6.4-post-release.md
- docs/getting-started.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- CHANGELOG.md
- README.md
- package.json
- .tasks/0347-*.md

## Files forbidden to edit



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

- Pre-tag criteria observed against the frozen candidate SHA, exact-SHA hosted CI, annotated tag peel to that SHA, and a distinct post-tag cold-install/released-consumer record.

## Review questions

- Did every criterion claimed as pre-tag actually run against the exact candidate SHA before tag publication?
- Is post-tag evidence kept separate and never presented as pre-tag?
- Was the published tag left unmoved and the tagged release notes kept free of fabricated future facts?

## Counterexample searches

- Search a release whose downstream or compatibility smoke ran after publication but was claimed pre-tag, a placeholder validation inside the tagged notes, a moved tag, and post-tag install facts written into the immutable tagged file.
- Search a changed candidate that reuses earlier freeze/CI evidence, a tag created on HEAD without an exact-SHA CI pass, and a missing or stale committed dist/asset.

## Verification

- `{"id":"release-check","type":"automated","required":true,"environment":"local","profile":"report","command":"NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check","artifact":"release-report:pnpm-release-check"}`
- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"actual-tag-validation","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Install the published v0.6.4 tag in disposable repositories with a fresh package cache and run the documented post-tag validation matrix.","evidenceRef":"docs/delivery/workflow-v0.6.4-post-release.md","summary":"Actual published-tag installation, aliases, package/dist parity, lifecycle smoke, upgrade, timeout/output/process/resume/contract checks, and workspace recovery."}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Treat pre-tag evidence as the gate for tag creation and post-tag evidence as a separate record; never fabricate future facts inside an immutable commit.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
