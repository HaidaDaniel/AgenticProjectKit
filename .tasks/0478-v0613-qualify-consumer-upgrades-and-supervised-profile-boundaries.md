# Task 0478 - v0.6.13 Qualify consumer upgrades and supervised profile boundaries

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: consumers,migration,qualification
Risk: high
Parallel: false
Depends on: 0462,0466,0468,0469,0472,0473,0474,0475,0476
Tags: v0613,integration,migration

## Goal

Make all observed consumer failure modes reproducible in the public kit through disposable projects and give maintainers a safe adoption order.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/releases/orchestration-pin.md
- docs/guides/installation-identity.md
- docs/assurance-campaign.md
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs
- scripts/consumer-compatibility.test.mjs
- scripts/installation-matrix.mjs
- docs/guides/consumer-migration.md

## Files allowed to edit

- scripts/consumer-compatibility.test.mjs
- scripts/installation-matrix.mjs
- scripts/qualify-consumers.mjs
- scripts/qualify-consumers.test.mjs
- docs/guides/consumer-migration.md
- docs/delivery/v0613-consumer-matrix.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- src/**
- dist/**
- docs/releases/**

## Steps

1. Cover 13 distinct consumer scenarios plus a separate v0.6.12 control. Build sanitized fixtures covering the four tag-pinned 0.6.6 installations, six 0392 consumers, a distinct same-banner intermediate, one 0.6.9 installation and a legacy 0.5.0 reader. Model the new baseline v0.6.12 explicitly. Include pnpm 10 and 12 shapes, no integrity, unrelated workspace metadata, missing ignores, customized exports and locked tasks.
2. Exercise the read-only upgrade check, frozen package identity, bulk client JSON, API substitution for private imports, preview parity, historical replay and rollback. Require a matching manifest, archive integrity, launcher and dist. Test stale registration and incomplete settlement. Simulate unsupported historical inputs honestly.
3. Retain the reviewed 0392 profile for active operations. Demonstrate separate catalog entries by immutable identity, old operation settlement, version collision refusal, and no new admission for an unknown build. Include an adoption checklist for independent coordinators.
4. Document per-consumer remedies for locks, hooks, journals, explicit owner amendments, closed-task history, cross-branch drift and private receipts. Use one writer version per Git common directory. Do not publish local app details or change another repository.
5. Support the same matrix through `--installed <package-directory>` for 0481 and 0482. Test this mode on a disposable installation and reject a different build with the same banner. Verify the supplied package and exercise its exported API and launcher without repacking it or falling back to local dist.
6. Use the full-history local qualification to exercise the pinned older readers on both ordinary and conditional contracts. Verify refusal before dispatch of unsupported work. Distinguish a missing reader from an observed refusal. Keep the hosted source tests independent of historical refs.

## Acceptance criteria

- Record all thirteen scenarios individually with failure controls, required action, retest and rollback. Old operations remain pinned. No fixture substitutes for actual live enrollment or changes W2.
- Keep all legacy compatibility checks and prove an unknown identity or incomplete replay cannot be reported as ready. Ship repeatable commands for the final installed build.
- Record the v0.6.12 control separately. Exercise two missing integrity records, eleven generated instruction exports and two customized variants without overwriting any local instructions.
- Distinguish local fixture results from installed-package results. Only independent retrieval and comparison in release qualification can establish remote archive identity.

## Verification

- `{"id":"fixtures","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/consumer-compatibility.test.mjs scripts/qualify-consumers.test.mjs","evidenceRef":"docs/delivery/v0613-consumer-matrix.md"}`
- `{"id":"matrix","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-consumers.mjs --local"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/guides/consumer-migration.md
- docs/delivery/v0613-consumer-matrix.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Use full history and check that the 0392 fixture commit 773b69aee32ba1882299dcc8db797da3dbfa6eaa is present before running consumer compatibility tests. Missing history blocks qualification.
