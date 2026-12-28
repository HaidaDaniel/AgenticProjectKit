# Task 0426 - Bind pnpm project lock and report installed APK identity

State: review
Owner: apk-installation-426
Mode: maintenance
Lane: consolidation
Scope: doctor,installation
Risk: high
Parallel: true
Depends on: 0425
Tags: provenance,public-api

## Goal

Diagnose the exact running and installed build without trusting a version banner or executing a shim.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/orchestration-pin.md
- src/core/doctor/installation.ts
- src/core/doctor/doctor.test.ts
- src/cli/commands/doctor.ts
- src/cli/index.ts

## Files allowed to edit

- src/core/doctor/**
- src/cli/commands/doctor.ts
- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/command.test.ts
- src/cli/cli.test.ts
- scripts/installation-matrix.mjs
- docs/cli-commands.md
- docs/guides/installation-identity.md
- docs/decisions.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml
- package.json

## Steps

1. Reproduce the pnpm v9 preface failure using a sanitized fixture. Require one supported project with root importer, exact locator, resolution and corresponding metadata in that document.
2. Expose versioned doctor --json. Separate declaration, lock, installation, actual launcher, known protocols, admission and origin. Bound all I/O and use the reviewed SHA-256 manifest and dist algorithm. Preserve text and exit behavior.
3. Recreate isolated installs at 5101944, 773b69a, e6cac35 and de1c6cc in scratch. Compare alias, raw manifest, dist and actual JSON gate refusals. Record sanitized results in guide.

## Acceptance criteria

- Exercise CRLF, duplicates, split matches, unrelated dependencies, wrong commit, integrity conflicts, missing and altered installs, stale launcher and explicit letter pair. Unknown stays unknown. No untrusted execution, paths, secrets, network or tracing in report.
- Distinguish a valid negative gate from unsupported JSON and a passing gate. No hashing added to status or claim.
- Commit a scoped candidate. Obtain fresh independent review of the complete diff, current verification and negative controls. Require native gate before owner done and a separate lifecycle commit.

## Verification

- `{"id":"doctor","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test src/core/doctor/doctor.test.ts","evidenceRef":"docs/cli-commands.md"}`
- `{"id":"cli","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern 'doctor|command-handler help options|installation identity' src/cli/command.test.ts src/cli/cli.test.ts","evidenceRef":"docs/cli-commands.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/cli-commands.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD","evidenceRef":"docs/cli-commands.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/guides/installation-identity.md
- docs/decisions.md
- docs/progress.md

## Notes

- Planning reference bf18a9ef4f138ab7b429e76b88b27d639c2eff08 docs/handoff/apk-consolidation.md. Use task verify --profile all --command-timeout-ms 1800000 after committing. Keep stage history and validated marker. No publication, main or consumer changes.
