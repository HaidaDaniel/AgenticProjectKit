# Task 0490 - v0.6.13 Execute the consumer qualification scenarios instead of declaring them

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: qualification,compatibility
Risk: high
Parallel: false
Depends on: 0487,0488
Tags: v0613,corrective

## Goal

Replace the hardcoded results in scripts/qualify-consumers.mjs with observations from thirteen executed fixtures and an executed v0.6.12 control, as contract 0478 requires.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/delivery/v0613-consumer-matrix.md
- docs/guides/consumer-migration.md
- scripts/qualify-consumers.mjs
- scripts/qualify-consumers.test.mjs
- scripts/installation-matrix.mjs
- scripts/consumer-compatibility.test.mjs

## Files allowed to edit

- scripts/qualify-consumers.mjs
- scripts/qualify-consumers.test.mjs
- scripts/installation-matrix.mjs
- scripts/consumer-compatibility.test.mjs
- docs/delivery/v0613-consumer-matrix.md
- docs/guides/consumer-migration.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- docs/releases/**
- src/**
- dist/**

## Steps

1. Read contract 0478. Note that scenariosFor returns literal checks, failure controls and statuses, and that the control block is also literal. Only one shared package probe and the older reader checks run.
2. Build a disposable fixture per scenario with its own lock shape, integrity, ignores, hooks, exports and history. Run upgrade check, identity, bulk JSON, API, replay and rollback there and derive every reported value from exit codes, output and file hashes.
3. Exercise the v0.6.12 control for two missing integrity records, eleven generated exports and two customized variants. Compare file bytes before and after.
4. Fix the conditional reader check. The 0392 reader already fails lint on the ordinary fixture, so a nonzero exit does not prove refusal. Require a passing ordinary control and a refusal attributable to the conditional edge.
5. Mark anything not executed as not-run and make acceptance depend on required scenarios. Add a negative test that breaks one fixture and expects the report to fail.

## Acceptance criteria

- No observed, pass or refused value is a constant. Breaking any single scenario fixture changes its result and the exit status.
- Installed mode runs the same scenarios against the supplied package. The matrix document describes only executed observations.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0490-1.tap && node --test --test-reporter=tap --test-name-pattern='^0613-0490' scripts/qualify-consumers.test.mjs >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0490[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"fixtures","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/consumer-compatibility.test.mjs scripts/qualify-consumers.test.mjs"}`
- `{"id":"matrix","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-consumers.mjs --local"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/delivery/v0613-consumer-matrix.md
- docs/guides/consumer-migration.md
- docs/progress.md

## Notes

- Found by the 2026-12-31 review of stage 707ffb1af67acea130b96284e420d66770a77fbc. Corrective work for v0.6.13; keep the completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
