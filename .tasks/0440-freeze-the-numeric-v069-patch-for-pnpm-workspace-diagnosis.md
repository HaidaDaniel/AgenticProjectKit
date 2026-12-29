# Task 0440 - Freeze the numeric v0.6.9 patch for pnpm workspace diagnosis

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: maintenance
Scope: packaging,qualification,documentation
Risk: high
Parallel: false
Depends on: 0439
Tags: integration,provenance

## Goal

Prepare a local 0.6.9 candidate with the reviewed workspace reader and a reproducible supported Git install path.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- docs/engineering/testing-strategy.md
- docs/guides/installation-identity.md
- docs/getting-started.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- pnpm-workspace.yaml
- package.json

## Files allowed to edit

- scripts/standalone-qualification.mjs
- scripts/standalone-qualification.test.mjs
- pnpm-lock.yaml
- .github/workflows/quality.yml
- examples/public-readiness/smoke.mjs
- docs/roadmap.md
- CONTRIBUTING.md
- docs/engineering/testing-strategy.md
- docs/examples.md
- docs/product/maturity-and-compatibility.md
- docs/guides/constrained-local-execution.md
- package.json
- docs/releases/index.md
- docs/releases/v0.6.9.md
- docs/releases/intermediate.md
- CHANGELOG.md
- docs/getting-started.md
- docs/guides/installation-identity.md
- README.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- src/**
- dist/**

## Steps

1. Pin pnpm 12.31.0 in this checkout, the public example and CI. Generate the lockfile with pnpm and verify a frozen install without dependency churn. Keep historical records. Preserve the collaboration ideas for future assessment outside this corrective release.
2. Check prior qualification and reproduce the supported install path. Separate a missing Git archive checksum from the workspace list reader fix in 0439. Require automatic lock generation without hand edits.
3. Prepare package and candidate note with the numeric version and unambiguous rollback and upgrade guidance. Keep the validated v0.6.8 marker and installation examples. Preserve the supervised integration pin.
4. Materialize the tagged prior workspace configuration alongside its lock when present. Reject unsafe workspace files. Preserve frozen production installation, isolation and compatibility with v0.6.6 without this file. Add a regression test and document the failure and repair.
5. Freeze the committed candidate. Require full release checks, clean distribution and local standalone qualification from v0.6.8. Inspect individual rows, offline isolation and rollback. Keep receipts under the Git administration directory.

## Acceptance criteria

- Keep the runtime and release checks intact after 0439. Require exact-SHA remote qualification, consumer smoke, expert review and explicit separate tag approval later. No tag, remote operation or downstream mutation here.
- Retain all failed runs. Require fresh independent review of the full candidate, verification and scope. Preserve the candidate and commit only task completion after native gate and done.

## Verification

- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/standalone-qualification.test.mjs >tmp/apk/patch-069/harness.log 2>&1"}`
- `{"id":"manager","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test $(pnpm --version) = 12.31.0 && pnpm install --frozen-lockfile && git diff --exit-code -- pnpm-lock.yaml"}`
- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm release:check >tmp/apk/patch-069/release.log 2>&1 && changes=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$changes\" && git diff --exit-code && git diff --cached --exit-code","evidenceRef":"docs/releases/index.md"}`
- `{"id":"standalone","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.8 --output \"$(git rev-parse --git-path apk-qualification)/$(git rev-parse HEAD).json\"","evidenceRef":"docs/releases/index.md"}`

## Documentation updates

- docs/roadmap.md
- CONTRIBUTING.md
- docs/engineering/testing-strategy.md
- docs/examples.md
- docs/product/maturity-and-compatibility.md
- docs/guides/constrained-local-execution.md
- docs/releases/index.md
- docs/releases/v0.6.9.md
- docs/releases/intermediate.md
- CHANGELOG.md
- docs/getting-started.md
- docs/guides/installation-identity.md
- README.md
- docs/progress.md

## Notes

- Run task verify with profile all and 1800000 ms command timeout after commit. Keep stable promotion separate from tag validation.
