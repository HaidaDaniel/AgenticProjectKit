# Task 0505 - Freeze and qualify the local v0.6.14 candidate

State: doing
Owner: codex-freeze-0505
Mode: maintenance
Lane: maintenance
Scope: packaging,qualification
Risk: high
Parallel: false
Depends on: 0502,0503,0504
Tags: v0614,provenance

## Goal

Freeze the exact local v0.6.14 commit for another review before any remote operation.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0613-corrections.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.13.md
- package.json
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs
- scripts/qualify-consumers.mjs
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- package.json
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- docs/releases/index.md
- docs/releases/v0.6.14.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- .github/**
- docs/releases/v0.6.13.md
- docs/releases/orchestration-pin.md
- README.md

## Steps

1. Confirm 0502–0504 and their gates at integrated stage. Keep the v0.6.13 validated marker and installation instructions.
2. Set 0.6.14 and add the candidate note. Compare real build identities against package metadata while preserving the historical same-version control and exact digest assertions.
3. Use Node 22.24.0 and pnpm 12.31.0 on the clean committed candidate. Run all checks with a sufficient timeout. Keep candidate-bound qualification evidence in the Git common directory.
4. Obtain independent review and owner gate. Retain the exact reviewed candidate on local release/v0.6.14 and the separate completion commit on stage. Return the full SHA and evidence for further local review.

## Acceptance criteria

- The frozen candidate includes the three fixes. Coverage, build parity, standalone installation, upgrade and rollback with v0.6.13, collaboration and consumer qualification pass on that SHA.
- The old consumer matrix keeps its historical v0.6.12 control. No tag, push, GitHub mutation, promotion or downstream change.

## Verification

- `{"id":"frozen","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test \"$(node -v)\" = v22.24.0 && test \"$(pnpm --version)\" = 12.31.0 && test -z \"$(git status --porcelain)\" && pnpm install --frozen-lockfile && git diff --exit-code -- pnpm-lock.yaml"}`
- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"d=$(git rev-parse --git-common-dir)/apk-qualification/$(git rev-parse HEAD) && mkdir -p \"$d\" && pnpm release:check >\"$d/quality.log\" 2>&1 && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\"","evidenceRef":"docs/releases/v0.6.14.md"}`
- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/standalone-qualification.test.mjs scripts/qualify-consumers.test.mjs scripts/consumer-compatibility.test.mjs scripts/check-release-head.test.mjs >\"$(git rev-parse --git-common-dir)/apk-$(git rev-parse HEAD).tap\" 2>&1"}`
- `{"id":"standalone","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"d=$(git rev-parse --git-common-dir)/apk-qualification/$(git rev-parse HEAD) && node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.13 --output \"$d/local.json\""}`
- `{"id":"collaboration","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"d=$(git rev-parse --git-common-dir)/apk-qualification/$(git rev-parse HEAD) && node scripts/qualify-collaboration.mjs >\"$d/collaboration.json\""}`
- `{"id":"consumers","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"d=$(git rev-parse --git-common-dir)/apk-qualification/$(git rev-parse HEAD) && node scripts/qualify-consumers.mjs --local >\"$d/consumers.json\""}`
- `{"id":"drift","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD^ HEAD && git diff --exit-code && git diff --cached --exit-code && test -z \"$(git status --porcelain --untracked-files=all)\" && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/releases/index.md
- docs/releases/v0.6.14.md
- docs/progress.md

## Notes

- Local freeze only. Use the serial task branch from the pinned stage tip in the existing checkout at capacity. Use a separate registered reviewer. Keep evidence and final handoff outside the candidate.
