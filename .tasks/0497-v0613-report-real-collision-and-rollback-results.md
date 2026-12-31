# Task 0497 - v0.6.13 Report real collision and rollback results in the consumer matrix

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: qualification,compatibility
Risk: high
Parallel: false
Depends on: 0496
Tags: v0613,corrective

## Goal

Make the consumer matrix report what the tested package actually did for a same-version collision and for rollback.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/delivery/v0613-consumer-matrix.md
- scripts/qualify-consumers.mjs
- scripts/qualify-consumers.test.mjs

## Files allowed to edit

- scripts/qualify-consumers.mjs
- scripts/qualify-consumers.test.mjs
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

1. Reproduce scenario-11. The package upgrade check exits 0 with readiness local-checks-passed, but the script writes refused-version-collision and status refused because it compared two copies it had altered itself.
2. Report the package verdict unchanged. Use the real 773b69a and e6cac35 packages from Git and exercise a check that really refuses a different build with the same version, such as the expected manifest and dist comparison. If no command refuses it, record that gap and do not write refused.
3. Replace the rollback check, which only deletes the file it created. In local mode let the target write, then run the pinned prior package from Git on the same fixture and record what it can read. Name anything that installed mode cannot run as not-run.
4. Make scenario-01 depend on missing ignores alone. It currently still passes with complete ignores because a writer lock also satisfies it.
5. Add 0613-0497 tests that remove the defining condition of each scenario, not only its configuration, and expect that scenario to fail.

## Acceptance criteria

- No scenario reports a refusal that the executed command did not return.
- Removing the defining condition of any scenario changes its result and rejects the report.
- The matrix document matches the executed checks and names each gap.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0497-1.tap && node --test --test-reporter=tap --test-name-pattern='^0613-0497' scripts/qualify-consumers.test.mjs >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0497[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"fixtures","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/consumer-compatibility.test.mjs scripts/qualify-consumers.test.mjs"}`
- `{"id":"matrix","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-consumers.mjs --local"}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/delivery/v0613-consumer-matrix.md
- docs/guides/consumer-migration.md
- docs/progress.md

## Notes

- Found by the 0492 review of stage eae4adda76b7b1e18b0c74a8cd8183c50fa36fe5. Keep completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
