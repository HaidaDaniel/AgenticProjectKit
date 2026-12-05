# Task 0353 - Promote v0.6.5 validated release and publish post-tag report

State: doing
Owner: claude-v065-release
Mode: production
Lane: documentation
Type: docs
Scope: release,documentation
Risk: medium
Parallel: false
Depends on: none
Tags: docs

## Goal

Promote the validated-release sentinel and stable install guidance to v0.6.5 after publication and post-tag validation, and record the post-tag evidence separately from the immutable tagged note.

## Context files

- AGENTS.md
- docs/releases/index.md
- docs/progress.md
- docs/delivery/workflow-v0.6.4-post-release.md
- docs/releases/v0.6.5.md

## Files allowed to edit

- CHANGELOG.md
- README.md
- docs/getting-started.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/progress.md
- docs/releases/index.md
- docs/roadmap.md
- docs/scope.md
- docs/guides/dag-integration-recovery.md
- docs/delivery/workflow-v0.6.5-post-release.md
- .tasks/0353-*.md

## Files forbidden to edit



## Steps

1. Read relevant docs.
2. Update documentation.
3. Run verification.

## Acceptance criteria

- Docs are accurate and scoped.

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Do not change source code unless explicitly required.
- Add the host repository's documentation/link/example checks when relevant; docs-only work does not require unrelated application tests, coverage, or release checks.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
