# Task 0480 - v0.6.13 Freeze and qualify the combined local candidate

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: packaging,standalone,qualification
Risk: high
Parallel: false
Depends on: 0477,0478,0479,0484
Tags: v0613,integration,provenance

## Goal

Freeze one numeric v0.6.13 candidate containing every approved audit fix. Keep v0.6.12 as the validated install and rollback reference pending publication and separate promotion.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.12.md
- docs/releases/orchestration-pin.md
- docs/guides/consumer-migration.md
- docs/guides/installation-identity.md
- docs/delivery/v0612-remote-qualification.md
- docs/delivery/workflow-v0.6.12-post-release.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs
- package.json

## Files allowed to edit

- package.json
- dist/**
- docs/decisions.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.13.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- .github/**
- docs/releases/v0.6.12.md

## Steps

1. Reconcile all 0458 through 0479 contracts, original reviewed commits, gates and lifecycle tips against the integration tree. Read the new consumer matrix and performance evidence. Reject gaps, accidental consumer changes, missing docs or mixed pins.
2. Confirm exact prior tag identity and clean full history. Freeze package 0.6.13 and the candidate note, keep the stable sentinel intact and record any adopted architecture decisions. Require the existing Node and pnpm toolchain.
3. Run frozen install, standalone harness tests, release:check, committed dist checks, collaboration and the installed consumer exercises. Test upgrade and rollback with v0.6.12 including old contracts and incompatible opt-in data. Retain independent failure controls.
4. Keep receipts outside the payload and verify every exit. Preserve the exact original candidate after review, gate and owner completion. Hold on any payload correction until the change is separately scoped and the entire freeze repeated.

## Acceptance criteria

- All implementation paths reach this freeze. There is one unambiguous reviewed package SHA. No tag, hosted mutation, stable promotion or supervised pin change.
- All old entrypoints and offline workflows remain supported, the public API is packaged, the prior version stays recoverable and no fixture enters published dist.

## Verification

- `{"id":"frozen","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test \"$(node -v)\" = v22.24.0 && test \"$(pnpm --version)\" = 12.31.0 && pnpm install --frozen-lockfile && git diff --exit-code -- pnpm-lock.yaml"}`
- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/standalone-qualification.test.mjs scripts/qualify-consumers.test.mjs scripts/consumer-compatibility.test.mjs"}`
- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm release:check && changes=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$changes\" && git diff --exit-code && git diff --cached --exit-code","evidenceRef":"docs/releases/index.md"}`
- `{"id":"standalone","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"d=$(git rev-parse --git-common-dir) && h=$(git rev-parse HEAD) && f=$(mktemp \"$d/apk-qualification-$h-XXXXXX.json\") && node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.12 --output \"$f\""}`
- `{"id":"collaboration","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-collaboration.mjs"}`
- `{"id":"consumers","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-consumers.mjs --local"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/decisions.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.13.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
