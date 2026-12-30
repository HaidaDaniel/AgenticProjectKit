# Task 0452 - Inspect bounded external contribution proposals without importing them

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: collaboration,cli,contracts
Risk: high
Parallel: false
Depends on: 0451
Tags: public-api,invariant

## Goal

Complete the read-only v0.6.12 interface for externally proposed edits. Keep delegation and acceptance separate.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/roadmap.md
- docs/architecture.md
- docs/cli-commands.md
- docs/guides/branch-policy.md
- src/cli/index.ts
- src/cli/command-registry.ts
- src/core/exporters/index.ts
- src/core/repository/lifecycle-sources.ts
- src/cli/backlog-integration.test.ts
- docs/research/git-collaboration.md
- docs/guides/collaboration.md
- src/cli/commands/collaboration.ts
- src/core/collaboration/git.ts
- src/core/tasks/index.ts
- .tasks/backlog/external-agent-contributions.md
- docs/handoff/portable-task-context.md

## Files allowed to edit

- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/commands/collaboration.ts
- src/cli/backlog-integration.test.ts
- docs/cli-commands.md
- docs/architecture.md
- docs/decisions.md
- docs/guides/collaboration.md
- src/core/exporters/index.ts
- AGENTS.md
- CLAUDE.md
- GEMINI.md
- dist/**
- src/core/collaboration/contribution.ts
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml

## Steps

1. Compare native delegation, apk-worker-v1 and the 0415 preview. Define bounded closed packet and proposed response formats with repository, unique identity, parent, exact baseline, contract digest, path permissions, exclusions, check names, deliverables and packet and patch digests.
2. Inspect explicitly supplied untrusted data against independent expected values. Reject unknown trust and session fields, malformed encoding, duplicate keys, digest changes, path conflicts and ambiguous input. Never execute a supplied command or apply a patch.
3. Document stale ownership, amendment, parent cancellation, scope drift, interrupted or duplicate submission and manual replay limits. Exercise positive and negative cases. Preserve all real review, claim, verification and gate decisions on the canonical side. Regenerate reference, instructions and dist.

## Acceptance criteria

- Result identifies structural compatibility only. No automated decisions, writable imports, claims, workspaces, evidence credit, enrollment or transport. Keep 0415 and the v0.7.0 real harness experiment separate.
- A published release still needs prior stable qualification, new numeric freeze, independent review, hosted exact commit, per-tag authorization and post-tag verification.

## Verification

- `{"id":"collaboration","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test src/cli/backlog-integration.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"instructions","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern 'branch workflow|Git workflow|export|onboarding' src/core/init/init.test.ts src/core/docs/adopt.test.ts src/core/templates/renderer.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/architecture.md
- docs/decisions.md
- docs/guides/collaboration.md
- AGENTS.md
- CLAUDE.md
- GEMINI.md
- docs/progress.md

## Notes

- Plan at ace56ac0271b57a65fec8a41e61c7608cf11945d in docs/handoff/apk-through-v0612.md. Use a serial task branch from stage with a free contract. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Obtain independent review on the committed candidate before gate and owner completion. Preserve the candidate and lifecycle commit separately. No publication or consumer mutation.
