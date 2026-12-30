# Task 0451 - Export and inspect a manually curated advisory development snapshot

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: collaboration,status,cli
Risk: high
Parallel: false
Depends on: 0450
Tags: public-api,invariant

## Goal

Prepare the optional v0.6.12 status workflow without exposing private project work or granting authority.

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
- .tasks/backlog/git-development-snapshot.md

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
- src/core/collaboration/git.ts
- src/core/collaboration/snapshot.ts
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml

## Steps

1. Use the two-reader study and a redacted example to justify a separate manual publication ref. Define a bounded versioned artifact with explicit repository, public baseline, time and selected task summaries.
2. Support explicit generation to stdout and offline inspection from an exact ref. Require deliberate selection and redaction, no automatic writer, paths to private state, unpublished code or journal content.
3. Test stale, future, malformed, foreign, unavailable and divergent snapshots and complete versus incomplete history. Show baseline relation, source, freshness and uncertainty. Show that unpublished work or omitted tasks cannot grant a lease or prove a change.
4. Document publisher permission, safe Git publication and live owner and amendment rechecks. Refresh agent guidance and distribution.

## Acceptance criteria

- Default operation does not change. No implicit synchronization, mutation, push, session, gate credit, task reservation or new dependency.
- Tests cover redaction and invalid fields. Snapshot labels are hints only. Numeric freeze remains separate.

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
