# Task 0463 - v0.6.13 Diagnose mixed completion commits before reclaim

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: lifecycle,attribution,recovery
Risk: high
Parallel: false
Depends on: 0459
Tags: v0613,provenance,invariant

## Goal

Keep an interrupted task recoverable when another owner finishes work in the interval. Preserve the single-card completion proof required by ADR-0077.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/task.test.ts
- src/core/tasks/attribution.ts
- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/provenance.ts
- src/core/tasks/workflow.ts
- src/cli/commands/task.ts
- src/core/exporters/index.ts
- src/core/tasks/lifecycle-worktree.test.ts
- docs/guides/dag-integration-recovery.md
- docs/guides/restart-inspection.md

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/attribution.ts
- src/core/tasks/provenance.ts
- src/core/tasks/workflow.ts
- src/cli/commands/task.ts
- src/core/exporters/index.ts
- AGENTS.md
- CLAUDE.md
- GEMINI.md
- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/guides/dag-integration-recovery.md
- docs/guides/restart-inspection.md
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

1. Reproduce release A, implement and close B, reclaim A. Contrast the card-only terminal commit with a commit also editing shared progress. Include A already touching progress, an unrelated extra file, a merge and a conflict.
2. Surface the offending commit, affected paths and safe next step at read-only inspection and before another mutation. Guide the owner to commit progress with the candidate when independent or defer the conflicting summary until the paused work is settled.
3. Retain exact reviewed candidate and lifecycle tips. Explain bounded reconciliation and re-verification when attribution cannot be proved. Align generated guidance and do not ignore arbitrary progress commits.

## Acceptance criteria

- The supported sequence succeeds. An ambiguous shared edit stays blocked, with no changed owner, baseline, invented proof or automatic history rewrite.
- Tests cover both the live and historical verdict and a successful approved recovery path. Keep historical recovery research 0218 separate.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0463-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0463' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0463[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0463-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0463' src/core/tasks/lifecycle-worktree.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0463[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/guides/dag-integration-recovery.md
- docs/guides/restart-inspection.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0463 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
