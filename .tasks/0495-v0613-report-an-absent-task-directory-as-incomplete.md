# Task 0495 - v0.6.13 Report an absent task directory as an incomplete comparison

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: tasks,cli
Risk: medium
Parallel: false
Depends on: 0494
Tags: v0613,corrective

## Goal

Prevent apk tasks compare from reporting a complete empty inventory when the task directory does not exist in a compared commit.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/branch-comparison.ts

## Files allowed to edit

- src/core/tasks/branch-comparison.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- docs/releases/**

## Steps

1. Reproduce with a readable APK pin, one card in work/tasks and taskDirectory set to nonexist. Current output is complete, tasks=0, no diagnostic and exit 0. Removing the configuration gives the same complete result.
2. Check that the resolved directory exists as a tree in each commit. If it does not, set complete=false and name the ref and directory in a diagnostic.
3. Keep a comparison complete when the directory exists but holds only non-card files. Keep the default directory working without a configuration file when it exists.
4. Add 0613-0495 tests in both listed test files with a readable pin, so an unknown pin cannot hide the result.

## Acceptance criteria

- A missing directory yields complete=false, a diagnostic and a nonzero exit on either side of the comparison.
- Default and custom directories that exist keep their current output.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0495-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0495' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0495[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0495-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0495' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0495[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/progress.md

## Notes

- Found by the 0492 review of stage eae4adda76b7b1e18b0c74a8cd8183c50fa36fe5. Keep completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
