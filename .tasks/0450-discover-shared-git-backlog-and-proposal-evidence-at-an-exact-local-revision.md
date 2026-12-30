# Task 0450 - Discover shared Git backlog and proposal evidence at an exact local revision

State: review
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: collaboration,cli,documentation
Risk: high
Parallel: false
Depends on: 0446
Tags: public-api,invariant

## Goal

Deliver the opt-in v0.6.11 knowledge slice. Use the reviewed design experiment and preserve manual promotion.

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
- .tasks/backlog/git-shared-knowledge.md
- src/core/backlog/index.ts
- src/core/proposals/index.ts
- docs/context-system.md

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
- src/core/collaboration/knowledge.ts
- docs/research/git-collaboration.md
- docs/guides/branch-policy.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml

## Steps

1. Document the independently reviewed two-repository offline study and the one-ref tradeoff. Keep existing idea status, defaults and configured directories intact.
2. Expose an explicit read-only CLI over an exact local named ref and expected commit. List backlog and proposals, search content, retrieve full evidence by ID and show source, revision, status, age and uncertain remote freshness.
3. Pin the object, validate the entire bounded union before filtering, recheck the tip and reject ambiguity. Disable replace objects, network, caller Git overrides and performance writes. Test unexpected modes, duplicate identity, partial or malformed text, bounds, missing and stale refs and legacy operation.
4. Show new agents how to review the expected parent and only permitted paths and publish by normal fast-forward Git with conflict recovery. Regenerate instructions, reference and packaged CLI.

## Acceptance criteria

- Both formats use existing parsers. A reader with only a topic can discover the linked evidence without a checkout switch. No implied authority, automatic fetch, publication, executable task creation, worktree allocation or default scans.
- Validate the complete committed feature with automated tests, independent review and owner gate. Publication and numeric freeze require separate contracts.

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
- docs/research/git-collaboration.md
- docs/guides/branch-policy.md
- docs/progress.md

## Notes

- Plan at ace56ac0271b57a65fec8a41e61c7608cf11945d in docs/handoff/apk-through-v0612.md. Use a serial task branch from stage with a free contract. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Obtain independent review on the committed candidate before gate and owner completion. Preserve the candidate and lifecycle commit separately. No publication or consumer mutation.
