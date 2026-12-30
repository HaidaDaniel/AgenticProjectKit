# Task 0484 - v0613 Restore upgrade check subcommand help

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: cli,upgrade
Risk: high
Parallel: false
Depends on: 0462,0465
Tags: v0613,regression

## Goal

Keep upgrade check help consistent with the public registry without starting a project inspection.

## Context files

- AGENTS.md
- docs/task-system.md
- src/cli/commands/upgrade.ts
- src/cli/command-registry.ts
- src/cli/index.ts
- src/cli/cli.test.ts
- src/cli/command.test.ts
- docs/cli-commands.md

## Files allowed to edit

- src/cli/commands/upgrade.ts
- src/cli/cli.test.ts
- docs/progress.md
- dist/cli/commands/upgrade.js
- dist/**

## Files forbidden to edit

- .tasks/**
- .agentic/**
- .github/**
- docs/releases/**
- package.json
- pnpm-lock.yaml

## Steps

1. Reproduce the registry help failure found in 0465 for upgrade check. Compare the top-level help and invalid forms.
2. Accept both help spellings at exactly the check subcommand. Preserve strict JSON invocation and read-only dispatch.
3. Test valid and invalid shapes with an invalid project config and verify registry-wide help. Regenerate the distribution.

## Acceptance criteria

- The check subcommand and top-level help produce identical success output without reading the project or writing traces.
- Unsupported arguments fail. The existing registry reference test passes unchanged.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0484-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0484' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0484[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"reference-help","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-reporter=tap --test-name-pattern='^command-handler help options' src/cli/command.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/progress.md

## Notes

- v0.6.13 corrective task after 0465. Follow docs/handoff/v0.6.13.md. Require the named 0613-0484 CLI regression, fresh independent review and historical replay. No remote writes.
