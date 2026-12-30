# Task 0466 - v0.6.13 Expose the read-only task API through the package

State: review
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: api,packaging,contracts
Risk: high
Parallel: false
Depends on: 0465
Tags: v0613,public-api,integration

## Goal

Give JavaScript consumers a supported versioned import for task summaries, policy, graph inspection and contract helpers without dependency on dist internals.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/index.ts
- src/core/tasks/policy.ts
- src/core/work/contract.ts
- tsconfig.build.json
- scripts/standalone-qualification.mjs
- package.json
- scripts/consumer-compatibility.test.mjs
- scripts/standalone-qualification.test.mjs
- docs/architecture.md
- docs/guides/consumer-migration.md

## Files allowed to edit

- package.json
- src/api/v1.ts
- src/core/tasks/inspect.ts
- scripts/consumer-compatibility.test.mjs
- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- src/cli/command.test.ts
- docs/decisions.md
- docs/architecture.md
- docs/guides/consumer-migration.md
- docs/api-v1.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- .github/**
- docs/releases/**

## Steps

1. Expose the same read-only projections as tasks inspect, plus narrow parser, renderer and path-overlap helpers needed by existing planning clients. Publish an import example and cross-language JSON alternative.
2. Ensure the supported subpath works from an actual packaged consumer. Preserve existing imports, legacy paths, three CLI bins, manifest identity checks and module side-effect behavior. Do not restrict legacy paths by introducing a closed exports map.
3. Add an installed-consumer test with no source checkout. Compare API and JSON fields including diagnostics. Verify importing the API never dispatches the CLI or permits mutations.

## Acceptance criteria

- A packed ESM consumer can replace private imports and display scraping. Tests compare success, malformed input, unsupported fields and read-only behavior with CLI results.
- No new dependency, lock change or version bump. Keep exact package-file checks strong and include the public module in the distribution.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0466-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0466' src/cli/command.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0466[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"consumer","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/consumer-compatibility.test.mjs scripts/standalone-qualification.test.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/decisions.md
- docs/architecture.md
- docs/guides/consumer-migration.md
- docs/api-v1.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0466 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
- Use full history and check that the 0392 fixture commit 773b69aee32ba1882299dcc8db797da3dbfa6eaa is present before running consumer compatibility tests. Missing history blocks qualification.
