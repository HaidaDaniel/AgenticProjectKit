# Task 0476 - v0.6.13 Explain incompatible shared knowledge collections

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: collaboration,proposals,diagnostics
Risk: high
Parallel: false
Depends on: 0462
Tags: v0613,safety-diagnostic,public-api

## Goal

Preflight a shared collection without changing the existing all-or-nothing knowledge reader.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/backlog/index.ts
- src/core/proposals/index.ts
- docs/guides/collaboration.md
- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/commands/collaboration.ts
- src/core/collaboration/knowledge.ts
- src/core/collaboration/git.ts
- scripts/qualify-collaboration.mjs
- src/cli/backlog-integration.test.ts

## Files allowed to edit

- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/command.test.ts
- src/cli/commands/collaboration.ts
- src/core/collaboration/knowledge.ts
- src/core/collaboration/git.ts
- scripts/qualify-collaboration.mjs
- src/cli/backlog-integration.test.ts
- src/cli/cli.test.ts
- docs/cli-commands.md
- docs/guides/collaboration.md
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

1. Offer an explicit validation mode tied to a full local ref and expected commit. Report bounded path and reason diagnostics for nested directories, non-schema Markdown, unsupported file modes, duplicate IDs, missing successors and size or count overflow.
2. Use the same traversal and limits as the reader. Separate empty, valid, incompatible and incomplete states. Provide a remedy using curated flat cards or a dedicated ref. Never convert or publish project documents automatically.
3. Cover seven synthetic collections including a nested proposal project and a free-form research note. Recheck the ref before returning and retain existing knowledge, snapshot and packet behaviors.

## Acceptance criteria

- Five valid collections pass and the two incompatible ones give distinct reasons. No partial index or untrusted body escapes through diagnostics.
- A changed ref, missing object or unsupported entry remains a refusal. The installed command smoke test exercises positive and negative cases.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0476-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0476' src/cli/backlog-integration.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0476[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0476-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0476' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0476[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"installed-collaboration","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-collaboration.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/guides/collaboration.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0476 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
