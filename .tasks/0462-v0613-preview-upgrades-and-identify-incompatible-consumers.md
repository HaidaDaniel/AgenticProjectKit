# Task 0462 - v0.6.13 Preview upgrades and identify incompatible consumers

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: upgrade,identity,lint,cli
Risk: high
Parallel: false
Depends on: 0459,0461
Tags: v0613,migration,safety-diagnostic

## Goal

Provide a read-only upgrade check from a trusted target build before a project changes its pin, hooks, exports or evidence.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/index.ts
- src/core/doctor/installation.ts
- docs/releases/orchestration-pin.md
- src/cli/index.ts
- src/cli/command-registry.ts
- src/core/doctor/identity.ts
- src/core/doctor/pnpm.ts
- src/core/audit/lint.ts
- src/core/sync/index.ts
- src/core/config/compatibility.ts
- src/core/doctor/doctor.test.ts
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/getting-started.md

## Files allowed to edit

- src/cli/index.ts
- src/core/doctor/installation.ts
- src/cli/command-registry.ts
- src/cli/command.test.ts
- src/cli/commands/upgrade.ts
- src/core/doctor/upgrade.ts
- src/core/doctor/identity.ts
- src/core/doctor/pnpm.ts
- src/core/audit/lint.ts
- src/core/sync/index.ts
- src/core/config/compatibility.ts
- src/core/doctor/doctor.test.ts
- src/cli/cli.test.ts
- docs/cli-commands.md
- docs/decisions.md
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/getting-started.md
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

1. Add upgrade check --json with a documented version, readiness summary, exit behavior and actionable codes. Compare target capabilities to manifest, lock, actual launcher, runtime, task contracts, verification limits, operational ignores and generated exports. Distinguish no installation, unsupported input, missing archive integrity and conflicting bytes.
2. Exercise blocked commands of 466 UTF-16 units, boundaries 240 and 241, canceled and done history, hooks that run lint, mixed writer versions and missing rollback evidence. Suggest a tracked equivalent and an approved amendment for a pinned task. Do not change a contract or waive lint.
3. Report per-file drift and preserve custom instructions. Explain how to regenerate a compatible frozen lock and compare it to the reviewed archive. Model prior readers and supervised profile constraints separately. No installation or network lookup.

## Acceptance criteria

- The blocked specimen identifies its task and check before switching. Terminal history alone does not block for length. A missing integrity field stays unknown with a specific reason.
- A clean fixture, drift, unsupported rollback and ineligible supervised builds are distinct. No alias from the inspected checkout is executed. Files, Git state and journals stay unchanged.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0462-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0462' src/core/doctor/doctor.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0462[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0462-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0462' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0462[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/decisions.md
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/getting-started.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0462 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
