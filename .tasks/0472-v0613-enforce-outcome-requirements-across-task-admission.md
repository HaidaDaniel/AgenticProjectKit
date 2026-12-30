# Task 0472 - v0.6.13 Enforce outcome requirements across task admission

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: dependencies,admission,workspaces
Risk: high
Parallel: false
Depends on: 0471,0465,0468
Tags: v0613,invariant,provenance

## Goal

Prevent a downstream implementation from becoming runnable when a finished study found no eligible candidate.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/index.ts
- src/core/tasks/workflow.ts
- src/core/tasks/claim-recovery.ts
- src/core/tasks/dogfood.ts
- src/core/tasks/review.ts
- src/core/workspaces/branch-plan.ts
- src/core/tasks/gate.ts
- src/core/status/index.ts
- src/core/status/attention.ts
- src/core/work/index.ts
- src/core/workspaces/index.ts
- src/cli/commands/task.ts
- src/cli/commands/next-task.ts
- src/cli/command-registry.ts
- src/core/audit/lint.ts
- src/core/config/compatibility.ts
- src/core/tasks/evidence.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/api/v1.ts
- src/core/tasks/evidence.ts
- src/core/tasks/outcomes.ts
- src/core/tasks/workflow.ts
- src/core/tasks/claim-recovery.ts
- src/core/tasks/dogfood.ts
- src/core/tasks/review.ts
- src/core/tasks/gate.ts
- src/core/tasks/inspect.ts
- src/core/status/index.ts
- src/core/status/attention.ts
- src/core/work/index.ts
- src/core/workspaces/index.ts
- src/core/workspaces/branch-plan.ts
- src/cli/commands/task.ts
- src/cli/commands/next-task.ts
- src/cli/command-registry.ts
- src/core/audit/lint.ts
- src/core/config/compatibility.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/api-v1.md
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

1. Introduce explicit outcome requirements on existing dependency edges. Validate IDs, duplicate and incompatible requirements, unknown results and cycles at creation and lint. Keep the legacy done-only dependency behavior for ordinary edges.
2. Use one evaluator for graph inspection, recommendations, status, preparation, direct claim, work, verification and gate. Report the blocking parent and observed versus required result. Recheck freshness at mutation time.
3. Use a three-task chain with a qualified-only integration and a later UI task. Test rejected, inconclusive, missing, stale, canceled, ordinary done and verified qualified parents, including archived and amended evidence.
4. Exercise recovery to a new owner, an already-owned dogfood session and standalone review. Missing or stale parent evidence must prevent new admission through each path. Preserve release-only recovery and historical completion replay.
5. Move a completed parent through the normal archive lifecycle. Verify its original evidence after the move and reject an edited or unproved replacement at the archive path.

## Acceptance criteria

- Only a proven qualifying result opens the conditional edge. Other cases cannot claim, start an agent or create a workspace through an alternate entry point.
- Normal dependencies retain prior behavior. A changed parent invalidates a previously positive plan. Public API and CLI agree on the graph.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0472-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0472' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0472[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0472-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0472' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0472[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/api-v1.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0472 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
