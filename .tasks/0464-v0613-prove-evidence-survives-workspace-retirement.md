# Task 0464 - v0.6.13 Prove evidence survives workspace retirement

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: workspaces,cleanup,evidence
Risk: high
Parallel: false
Depends on: 0463
Tags: v0613,provenance,containment

## Goal

Show exactly which candidate, ownership and review evidence will remain available before a workspace is retired, especially near the live worktree limit.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/guides/restart-inspection.md
- src/core/workspaces/capacity.ts
- src/core/repository/lifecycle-sources.ts
- src/core/workspaces/index.ts
- src/core/repository/lifecycle-preservation.ts
- src/core/repository/lifecycle-removal.ts
- src/cli/commands/workspaces.ts
- src/core/tasks/lifecycle-worktree.test.ts
- docs/guides/branch-policy.md

## Files allowed to edit

- src/cli/index.ts
- src/cli/command-registry.ts
- src/core/workspaces/index.ts
- src/core/workspaces/capacity.ts
- src/core/repository/lifecycle-preservation.ts
- src/core/repository/lifecycle-removal.ts
- src/cli/commands/workspaces.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/cli/cli.test.ts
- docs/cli-commands.md
- docs/guides/restart-inspection.md
- docs/guides/branch-policy.md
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

1. Trace existing capacity and preservation checks first. Extend cleanup preview with proof coverage for original claim, baseline, verified candidate, lifecycle tip, integration and recovery receipts. Surface incomplete, conflicting and pending removal state.
2. Revalidate the preview inputs under the existing mutation guard. Retain unproved workspaces and evidence. Do not retry an uncertain native removal or expand ordinary writer capacity.
3. Exercise 28, 32, 33 and recovery-limit boundaries using bounded fixtures. Include an interrupted cleanup, missing journal, changed target, unresolved merge, boot mismatch and completed cleanup with historical replay.

## Acceptance criteria

- The clean case preserves identical historical proof. A missing required source, pending process or changed registration blocks destructive work with reasons.
- Preview has no disk effects. Existing warning and recovery-only semantics remain distinct. No simulated reboot is reported as a physical power-loss test.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0464-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0464' src/core/tasks/lifecycle-worktree.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0464[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0464-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0464' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0464[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/guides/restart-inspection.md
- docs/guides/branch-policy.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0464 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
