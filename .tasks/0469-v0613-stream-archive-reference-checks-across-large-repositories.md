# Task 0469 - v0.6.13 Stream archive reference checks across large repositories

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: archive,tasks,scaling
Risk: high
Parallel: false
Depends on: 0459
Tags: v0613,containment,provenance

## Goal

Make safe task retirement practical above the current 1 MiB per-file, 16 MiB aggregate and 4096-entry scan thresholds.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/task.test.ts
- src/core/tasks/archive-git-safety.ts
- src/core/tasks/index.ts
- src/cli/commands/task.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/archive-references.ts
- src/core/tasks/archive-git-safety.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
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

1. Reproduce each refusal independently. Replace all-in-memory byte limits with bounded streaming or paged traversal, explicit resource ceilings, progress diagnostics and complete reference coverage. Never treat partial work as no references.
2. Track literal path matches across chunks including both separator forms and binary bytes. Reuse immutable blob results only for identical search inputs and proven unchanged material. Read modified and untracked files from the actual working tree.
3. Test references in the last file and across boundaries, many small files, a large binary, an unreadable path, a changed index, interrupted scan, duplicate blobs, non-Git fallback and concurrent edits between preview and apply.

## Acceptance criteria

- A clean corpus above each legacy limit can archive a permitted task. Any actual reference still blocks. Unreadable, incomplete, stale or exhausted scans move nothing and explain safe retry.
- Preserve existing eligible states, archive identity, scope, link handling and Git safety. Measure peak memory and bytes processed without checking large fixtures into Git.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0469-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0469' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0469[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0469-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0469' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0469[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0469 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
