# Task 0473 - v0.6.13 Expose missing live evidence in production contracts

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: lint,evidence,planning
Risk: high
Parallel: false
Depends on: 0462
Tags: v0613,safety-diagnostic,invariant

## Goal

Distinguish local readiness from an explicit operational acceptance requirement when all declared checks are local.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/policy.ts
- src/core/tasks/gate.ts
- src/core/tasks/index.ts
- src/core/tasks/evidence.ts
- src/core/templates/skills/apk-task-author/SKILL.md.hbs
- src/core/audit/lint.ts
- src/core/config/compatibility.ts
- src/core/audit/lint.test.ts
- docs/guides/consumer-migration.md

## Files allowed to edit

- src/core/audit/lint.ts
- src/core/tasks/policy.ts
- src/core/tasks/gate.ts
- src/core/tasks/index.ts
- src/core/config/compatibility.ts
- src/core/templates/skills/apk-task-author/SKILL.md.hbs
- src/core/doctor/upgrade.ts
- src/core/audit/lint.test.ts
- src/core/tasks/task.test.ts
- docs/task-system.md
- docs/guides/consumer-migration.md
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

1. Exercise a production task with only three local checks but explicit live acceptance, an offline-only production fix and a deployment contract with required live proof. Include a CI-only record and an optional live check.
2. Report an actionable advisory for ambiguous contracts with concrete signals. Use existing deployment and evidence semantics for explicit live requirements. Document how to repair an unclaimed task or amend an owned one. Preserve the original provenance.
3. Teach authors to distinguish deployment, observed behavior, local proof and pending external work. Never grant a live pass from prose, CI or a task title.

## Acceptance criteria

- Explicitly required live evidence cannot be met by local tests. Ordinary offline work stays eligible. A prose heuristic cannot change a gate or rewrite existing task files.
- A test covers local success with operational acceptance still pending and the correct result after a real typed observation in a disposable fixture.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0473-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0473' src/core/audit/lint.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0473[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0473-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0473' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0473[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/guides/consumer-migration.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0473 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
