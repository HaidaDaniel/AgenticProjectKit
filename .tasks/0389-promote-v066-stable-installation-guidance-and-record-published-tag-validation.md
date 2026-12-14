# Task 0389 - Promote v0.6.6 stable installation guidance and record published tag validation

State: doing
Owner: codex-v066-release-docs
Mode: production
Lane: documentation
Type: docs
Scope: release,documentation
Risk: medium
Parallel: false
Depends on: 0388
Tags: docs

## Goal

Record the validated v0.6.6 Git release on main and synchronize the stable tag and install guidance after the actual tag passed consumer checks.

## Context files

- AGENTS.md
- docs/releases/index.md
- docs/releases/v0.6.6.md
- docs/progress.md
- docs/delivery/workflow-v0.6.5-post-release.md
- docs/engineering/testing-strategy.md
- .tasks/0388-qualify-v066-on-a-verified-successor-baseline.md

## Files allowed to edit

- .tasks/0389-*.md
- CHANGELOG.md
- README.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/progress.md
- docs/releases/index.md
- docs/releases/v0.6.6-release-hold.md
- docs/roadmap.md
- docs/scope.md
- docs/delivery/workflow-v0.6.6-post-release.md

## Files forbidden to edit

- src/**
- dist/**
- .agentic/**
- package.json
- docs/releases/v0.6.6.md
- .github/**

## Steps

1. Verify the immutable tag and release evidence
2. Record post-tag validation separately
3. Promote the sentinel and synchronize current installation guidance
4. Check docs and release identity

## Acceptance criteria

- Stable install pins and release links agree on v0.6.6
- The post-tag record identifies the tag object and checked release SHA and actual consumer results
- The tagged release note remains unchanged

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"release-binding","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test \"$(git rev-parse refs/tags/v0.6.6)\" = 36660a86664778b1e54621bb91d0f921e0a475d9 && test \"$(git rev-parse v0.6.6^{commit})\" = 51019449393cf337a1e673926853df79176ae186 && git diff --exit-code v0.6.6 HEAD -- docs/releases/v0.6.6.md dist src package.json pnpm-lock.yaml"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Do not change source code unless explicitly required.
- Add the host repository's documentation/link/example checks when relevant; docs-only work does not require unrelated application tests, coverage, or release checks.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
