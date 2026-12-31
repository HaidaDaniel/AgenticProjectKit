# Task 0493 - v0.6.13 Repeat the freeze and qualification after review corrections

State: doing
Owner: claude-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: packaging,standalone,qualification
Risk: high
Parallel: false
Depends on: 0492,0494,0495,0496,0497,0498,0500,0501
Tags: v0613,corrective

## Goal

Freeze and qualify a new exact v0.6.13 candidate that replaces 360140a9465b2e504f81dff218666b647cae236c.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.13.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.13.md
- docs/releases/v0.6.12.md
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs
- package.json

## Files allowed to edit

- package.json
- dist/**
- docs/decisions.md
- docs/roadmap.md
- docs/handoff/v0.6.13.md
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

1. Start only after the 0492 review of the corrected code passes with no open blocking finding. Confirm that 0487 through 0492 and 0494 through 0498, 0500 and 0501 are integrated and their gates pass. 0499 was canceled and replaced by 0500. Update the candidate note for the corrections.
2. Use Node 22.24.0 and pnpm 12.31.0 on a clean checkout. Run every check below on the committed candidate.
3. Keep receipts outside the payload and report the new full candidate SHA after the commit, outside the frozen payload.
4. The operator approved moving 0481 through 0483 to this freeze on 2026-12-31. Update the roadmap, handoff and intermediate release text that still names 0480 as the candidate freeze.

## Acceptance criteria

- One independently reviewed package SHA contains all corrections and replaces the 0480 candidate.
- No tag, hosted mutation, stable promotion or supervised pin change occurs.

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
- docs/handoff/v0.6.13.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.13.md
- docs/progress.md

## Notes

- Found by the 2026-12-31 review of stage 707ffb1af67acea130b96284e420d66770a77fbc. Corrective work for v0.6.13; keep the completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
