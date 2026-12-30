# Task 0454 - Freeze the unified v0.6.12 candidate after validated v0.6.9

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: packaging,documentation,qualification
Risk: high
Parallel: false
Depends on: 0446,0450,0451,0452,0453
Tags: integration,provenance

## Goal

Combine the reviewed pnpm, Git collaboration and Linux recovery work on one numeric candidate. Preserve all qualification and rollback requirements.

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
- docs/releases/v0.6.10.md
- docs/guides/collaboration.md
- docs/research/git-collaboration.md
- docs/assurance-campaign.md
- docs/progress.md
- src/cli/backlog-integration.test.ts
- src/cli/commands/collaboration.ts
- src/cli/cli.test.ts

## Files allowed to edit

- docs/roadmap.md
- docs/decisions.md
- docs/progress.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.12.md
- package.json
- scripts/qualify-collaboration.mjs
- src/cli/commands/collaboration.ts
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- src/cli/cli.test.ts
- pnpm-lock.yaml
- docs/releases/v0.6.10.md

## Steps

1. Verify prerequisite gates, preserved canceled contracts and the prior annotated tag. Document the approved schedule change. Preserve the .10 candidate and failures, the validated marker, the pnpm version, worker contract and supervised pin.
2. Record one package identity and release note. Include all five installed collaboration commands in a repeatable supplementary smoke test. Check stale inputs, redaction, invalid digests and inert proposals. Limit changes to the approved release files.
3. Run local qualification at the committed candidate, with the actual frozen dependency install and full source and documentation coverage. Check tracked distribution parity and empty drift, standalone outcomes, offline operation, old and new workers, upgrade and rollback from v0.6.9.
4. Preserve reviewed candidate and separate lifecycle commit. Stop on uncertainty. Hold publication until independent remote checks and explicit tag authority.
5. Restore the Usage: heading required by the unmodified public dispatch test for collaboration help. Only src/cli/commands/collaboration.ts and its generated dist/cli/commands/collaboration.js may change in the shipped implementation. Preserve the five forms, refusal behavior and all existing checks. Retain failed f98bd99 and repeat qualification at the corrected SHA.

## Acceptance criteria

- The existing qualified v0.6.9 remains the install target. The combined version is 0.6.12. All release proofs belong to the new freeze. Never promote, publish or change the original .10 candidate here.
- Any changed payload needs fresh qualification. No hidden dependency on a coordinator.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/standalone-qualification.test.mjs >tmp/apk/u612/harness.log 2>&1"}`
- `{"id":"manager","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test $(pnpm --version) = 12.31.0 && pnpm install --frozen-lockfile && git diff --exit-code -- pnpm-lock.yaml"}`
- `{"id":"installed-collaboration","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-collaboration.mjs >tmp/apk/u612/collaboration.log"}`
- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm release:check >tmp/apk/u612/release.log 2>&1 && changes=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$changes\" && git diff --exit-code && git diff --cached --exit-code","evidenceRef":"docs/releases/index.md"}`
- `{"id":"standalone","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.9 --output \"$(git rev-parse --git-path apk-qualification)/$(git rev-parse HEAD).json\"","evidenceRef":"docs/releases/index.md"}`

## Documentation updates

- docs/roadmap.md
- docs/decisions.md
- docs/progress.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.12.md

## Notes

- Approved single release plan e06921031deb654d9e9b7d5605b70ae90763dc2c in docs/handoff/unified-v0612.md. Use a serial task branch from clean stage and the registered owner. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Record actual manual observations only after the final run, with candidate-bound outside references. Require independent review, native gate, owner completion and a separate lifecycle commit. Preserve all earlier attempts and private approvals outside the published tree. No downstream edits, enrollment, deployment or merge to main.
