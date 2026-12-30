# Task 0446 - Freeze the v0.6.10 pnpm metadata compatibility patch

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: packaging,qualification,documentation
Risk: high
Parallel: false
Depends on: 0445
Tags: integration,provenance

## Goal

Freeze the local numeric candidate for the reader correction and publish the development roadmap in the source tree.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- docs/releases/v0.6.9.md
- docs/roadmap.md
- docs/guides/installation-identity.md
- docs/delivery/workflow-v0.6.9-post-release.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- pnpm-workspace.yaml
- package.json

## Files allowed to edit

- docs/roadmap.md
- docs/releases/index.md
- docs/releases/v0.6.10.md
- docs/releases/intermediate.md
- docs/guides/installation-identity.md
- docs/getting-started.md
- CHANGELOG.md
- package.json
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- src/**
- dist/**
- pnpm-lock.yaml

## Steps

1. Confirm the previous tag and gate. Keep pnpm 12.31.0. Update the literal candidate and release note. Preserve v0.6.9 as the validated release. Record the collaboration sequence and separate rollout conditions.
2. Run the full release contract and local installed matrix against v0.6.9. Check every required row, negative controls, offline operation, rollback and the tracked distribution. Preserve all failure and pass receipts outside the frozen tree.
3. Require independent review and gate. Preserve the exact commit for separate remote and tag tasks.

## Acceptance criteria

- Keep the delivered patch independent of collaboration features. No dependency churn, simulated hosting results, tag, stable change or supervised pin change.
- A changed candidate requires new qualification. Only actual reviewed receipts count.

## Verification

- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/standalone-qualification.test.mjs >tmp/apk/c612/harness.log 2>&1"}`
- `{"id":"manager","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test $(pnpm --version) = 12.31.0 && pnpm install --frozen-lockfile && git diff --exit-code -- pnpm-lock.yaml"}`
- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm release:check >tmp/apk/c612/release.log 2>&1 && changes=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$changes\" && git diff --exit-code && git diff --cached --exit-code","evidenceRef":"docs/releases/index.md"}`
- `{"id":"standalone","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.9 --output \"$(git rev-parse --git-path apk-qualification)/$(git rev-parse HEAD).json\"","evidenceRef":"docs/releases/index.md"}`

## Documentation updates

- docs/roadmap.md
- docs/releases/index.md
- docs/releases/v0.6.10.md
- docs/releases/intermediate.md
- docs/guides/installation-identity.md
- docs/getting-started.md
- CHANGELOG.md
- docs/progress.md

## Notes

- Plan at ace56ac0271b57a65fec8a41e61c7608cf11945d in docs/handoff/apk-through-v0612.md. Use a serial task branch from stage with a free contract. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Obtain independent review on the committed candidate before gate and owner completion. Preserve the candidate and lifecycle commit separately. No publication or consumer mutation.
