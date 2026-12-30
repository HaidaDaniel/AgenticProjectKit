# Task 0445 - Read quoted fragments of plain pnpm package deprecation notices

State: doing
Owner: apk-collaboration
Mode: maintenance
Lane: maintenance
Scope: doctor,installation,documentation
Risk: high
Parallel: false
Depends on: 0443
Tags: provenance,public-api

## Goal

Handle embedded quotes in single-line unrelated deprecation messages without widening the grammar of identity inputs.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/guides/installation-identity.md
- docs/cli-commands.md
- src/core/doctor/pnpm.ts
- src/core/doctor/installation.ts
- src/core/doctor/identity.ts
- src/core/doctor/doctor.test.ts

## Files allowed to edit

- src/core/doctor/pnpm.ts
- src/core/doctor/doctor.test.ts
- docs/guides/installation-identity.md
- docs/cli-commands.md
- docs/decisions.md
- dist/**
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .github/**
- pnpm-lock.yaml

## Steps

1. Reproduce the v0.6.9 refusal with a synthetic warning. Compare the four existing private simulations by digest without changing a consumer.
2. Keep the general scalar grammar intact. Support bounded plain deprecation text only on unrelated package records. Reject ambiguous delimiters, comments, unsupported YAML, duplicates, manager prefaces and misplaced metadata.
3. Test CRLF and LF with and without a preface and list siblings. Test malformed evidence, mismatch precedence, independent launcher identity and missing SRI. Regenerate dist and document limits.

## Acceptance criteria

- All four generated locks retain exact commit and SRI. Missing or ambiguous identity stays unknown. No changes to admission, ownership, package, configuration or any published build.
- A different launcher remains distinguishable. Preserve the original failed result. Keep private consumer content out of the repository.

## Verification

- `{"id":"doctor","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test src/core/doctor/doctor.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"cli","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern 'doctor|installation identity' src/cli/cli.test.ts src/cli/command.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD"}`
- `{"id":"workspace","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Replay the four private generated v0.6.9 locks against the original and rebuilt readers. Verify input hashes, exact commit, SRI, distinct launcher and admission. Retain redacted evidence outside scratch.","evidenceRef":"docs/progress.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/guides/installation-identity.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md

## Notes

- Plan at ace56ac0271b57a65fec8a41e61c7608cf11945d in docs/handoff/apk-through-v0612.md. Use a serial task branch from stage with a free contract. Commit before canonical verification with --profile all --command-timeout-ms 1800000. Obtain independent review on the committed candidate before gate and owner completion. Preserve the candidate and lifecycle commit separately. No publication or consumer mutation.
