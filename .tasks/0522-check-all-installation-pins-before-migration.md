# Task 0522 - Detect incomplete client upgrades before a writer starts

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: upgrade,doctor,installation
Risk: high
Parallel: false
Depends on: 0396
Tags: v0615,migration,provenance

## Goal

Show an actionable difference between declared, locked, installed and consumer-expected builds on a read-only upgrade check.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/releases/orchestration-pin.md
- src/core/doctor/identity.ts
- src/core/doctor/upgrade.ts
- src/core/doctor/pnpm.ts
- src/cli/commands/upgrade.ts

## Files allowed to edit

- src/core/doctor/identity.ts
- src/core/doctor/upgrade.ts
- src/core/doctor/pnpm.ts
- src/core/doctor/installation.ts
- src/cli/commands/upgrade.ts
- src/cli/commands/doctor.ts
- src/cli/command-registry.ts
- src/core/doctor/doctor.test.ts
- src/cli/cli.test.ts
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/cli-commands.md
- dist/**
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- package.json
- README.md

## Steps

1. Exercise existing installation and upgrade checks first. Use a trusted expected build supplied by the caller. Where already sufficient, keep the code and add the missing negative cases and documentation.
2. Compare source revision, lock importer, archive integrity, package, CLI, all aliases, distribution and toolchain. Surface stale explicit version expectations in consumer check scripts through a bounded, documented check or a reproducible checklist. Rehearse generated instruction drift and missing verification ignore rules on a copy. Do not execute project scripts for discovery.
3. Cover a legacy SHA with a shared version banner, a numeric tag, mismatched lock, missing metadata, workspace shims and a changed executable. Specify the exact repair followed by cold install, frozen replay and read-only recheck.

## Acceptance criteria

- A correct installation is distinguishable from mismatched or unobservable inputs. The same-banner substituted build fails. A clean manifest and stale consumer assertion cannot be reported as a fully qualified migration.
- Inspecting an untrusted tree runs no consumer code, changes no installation and grants no enrollment. Old supervised operations keep their original reader and identity. Show rollback steps on a copy.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"focused","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/doctor/doctor.test.ts src/cli/cli.test.ts","evidenceRef":"docs/guides/installation-identity.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/cli-commands.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
