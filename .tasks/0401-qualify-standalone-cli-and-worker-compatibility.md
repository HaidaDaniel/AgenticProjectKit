# Task 0401 - Qualify standalone CLI and worker compatibility

State: review
Owner: opencode-w3-impl
Mode: maintenance
Lane: W3
Scope: release,compatibility
Risk: high
Parallel: false
Depends on: 0400
Tags: W3,invariant

## Goal

Add a repeatable standalone release harness and migration guidance for CLI help and worker v1. Use installed aliases and isolated disposable Git fixtures.

## Context files

- AGENTS.md
- docs/decisions.md
- docs/task-system.md
- docs/releases/intermediate.md
- docs/releases/index.md
- docs/product/maturity-and-compatibility.md
- docs/releases/orchestration-pin.md
- package.json
- .github/workflows/quality.yml
- docs/delivery/workflow-v0.6.6-post-release.md
- src/core/work/contract.ts
- src/cli/commands/work.ts
- src/cli/cli.test.ts

## Files allowed to edit

- docs/releases/intermediate.md
- docs/task-system.md
- docs/cli-commands.md
- docs/progress.md
- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- src/cli/commands/work.ts
- src/cli/commands/task-state.ts
- src/cli/cli.test.ts
- src/cli/command-registry.ts
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml

## Steps

1. Add a repeatable standalone release harness and migration guidance for CLI help and worker v1. Use installed aliases and isolated disposable Git fixtures.
2. Provide local offline replay plus explicit install modes for pre-tag SHA and post-tag ref. Use the policy matrix and include the prior stable build. Test the harness itself, document invocations and require it alongside release:check.

## Acceptance criteria

- Cover every standalone row with repeatable commands, exit checks and redacted evidence. Verify no runtime integration dependency. Preserve text output, normal statuses, historical reading and intentional submission refusals.
- Use local disposable fixtures only for automated checks. Propagate command failures, reject missing evidence and detect stale dist. Document actual supported toolchain limits.
- An independent expert reviews the full candidate, current native checks and counterexamples. Resolve findings by fix, verify and fresh review before owner gate and done.

## Verification

- `{"id":"check-0","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"check-1","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/standalone-qualification.test.mjs && node scripts/test-source.mjs src/cli/cli.test.ts","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"check-2","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm build && changes=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$changes\"","evidenceRef":"docs/releases/intermediate.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/releases/intermediate.md
- docs/task-system.md
- docs/cli-commands.md
- docs/progress.md

## Notes

- One task per checkout. Commit before verification. Use task verify --profile all --command-timeout-ms 1800000. Record manual evidence only for observed outcomes. Commit lifecycle separately. No consumer changes, live sessions or implicit publication.
