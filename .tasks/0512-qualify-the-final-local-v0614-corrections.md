# Task 0512 - Qualify the final local v0.6.14 corrections

State: doing
Owner: codex-0614-final
Mode: maintenance
Lane: maintenance
Scope: packaging,qualification
Risk: high
Parallel: false
Depends on: 0513,0511
Tags: v0614,provenance

## Goal

Replace the superseded local v0.6.14 freeze with a qualified candidate that contains 0513 and 0511.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0613-corrections.md
- docs/handoff/v0614-corrections.md
- docs/handoff/v0614-final.md
- docs/handoff/v0614-capture.md
- docs/cli-commands.md
- docs/guides/collaboration.md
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

- docs/releases/v0.6.14.md
- docs/guides/collaboration.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- .github/**
- package.json
- src/**
- dist/**
- docs/releases/v0.6.13.md
- docs/releases/orchestration-pin.md
- README.md

## Steps

1. Confirm gates for 0502–0509, 0513 and 0511 at integrated stage. Preserve the canceled 0510 record. Keep version 0.6.14, the v0.6.13 validated marker and installation instructions.
2. Add 0513 and 0511 to the candidate note. Correct the candidate source and old receipt migration guidance in the collaboration guide.
3. Use Node 22.24.0 and pnpm 12.31.0 on the clean committed candidate. Run all checks with a sufficient timeout. Keep candidate-bound qualification evidence in the Git common directory.
4. Obtain independent review and owner gate. Fast-forward local release/v0.6.14 from `da77e8241b02b3c2c36fa5f834421f3bd6f4afcf` to the exact reviewed candidate. Keep the separate completion commit on stage. Return the full SHA and evidence for further local review.

## Acceptance criteria

- The frozen candidate includes corrections 0502–0504, 0506–0508, 0513 and 0511. Coverage, build parity, standalone installation, upgrade and rollback with v0.6.13, collaboration and consumer qualification pass on that SHA.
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

- docs/releases/v0.6.14.md
- docs/guides/collaboration.md
- docs/progress.md

## Notes

- Local freeze only. Keep the earlier qualification directory. Use a separate registered reviewer. Keep evidence and the final handoff outside the candidate.
