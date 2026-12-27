# Task 0421 - Prevent read-only task diagnostics from refreshing the Git index

State: review
Owner: codex-0421-20261227
Mode: maintenance
Lane: implementation
Scope: verification,diagnostics
Risk: medium
Parallel: false
Depends on: none
Tags: invariant

## Goal

Let a read-only plan observe an otherwise clean file that was rewritten with identical contents, without rewriting the Git index, inventing a scope change or masking a real edit.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/guides/verification-timeout-recovery.md
- docs/engineering/testing-strategy.md
- src/core/tasks/diagnostics.ts
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/core/repository/lifecycle-sources.ts
- docs/research/v068-local-workflows.md

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- dist/core/tasks/index.js
- docs/guides/verification-timeout-recovery.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Reproduce the Git index refresh on a restored tracked file in a temporary fixture. Prove that index and journal identity survive read-only plans and the observed path set matches ordinary comparison.
2. Use a read-only worktree diff within diagnostic snapshots. Preserve NUL-delimited paths, mode changes, additions, removals, binary edits, staged divergence, unchanged content and untracked paths.
3. Keep verification writes, snapshot consistency, ordinary comparison and authority unchanged. Document read-only cost and limitations.

## Acceptance criteria

- No persistent index edits or Git configuration changes by the new read path. Do not weaken existing snapshot validation or retry a failed check. No VMs, network tests or consumer repositories.
- Use both positive and negative controls on real Git fixtures, including a changed candidate after planning.
- Obtain independent review of the committed candidate and current evidence. Keep stable release markers and consumer pins unchanged.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"mkdir -p tmp/apk/0421 && pnpm quality >tmp/apk/0421/quality.log 2>&1"}`
- `{"id":"whitespace","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check 0c2b359 HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/guides/verification-timeout-recovery.md
- docs/progress.md

## Notes

- The paired local study exposed a read-only plan failure on Git 2.43 after a stale edit was restored. A plain diff.autoRefreshIndex=false plus name-only comparison also reports stat-only changes.
