# Task 0338 - Establish the finite workspace invariant register and release-gate assurance

State: blocked
Owner: none
Mode: maintenance
Lane: governance
Type: docs
Scope: governance,invariants,tests,release-gate,docs
Risk: medium
Parallel: false
Depends on: 0334,0335,0336,0337
Tags: final-stabilization,invariants,release-gate

## Goal

Create the bounded invariant register and deterministic fault matrix, harden discovery guards, and record final integrated evidence for the six P1 corrections.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- scripts/check-test-discovery.test.mjs
- src/core/config/mutation-boundary.test.ts

## Files allowed to edit

- docs/audits/final-stabilization-evidence.md
- docs/task-system.md
- scripts/check-test-discovery.test.mjs
- src/core/config/mutation-boundary.test.ts
- .tasks/0338-*
- dist/**

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- package.json
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**
- docs/adoption-report.md
- docs/reviews/**
- .tasks/0334-*
- .tasks/0335-*
- .tasks/0336-*
- .tasks/0337-*

## Steps

1. Write the bounded invariant register I1-I12 with operations, readers/writers, locks, mutation boundaries, failure states, existing and missing tests.
2. Add a finite deterministic transition/fault matrix and map each original P1 and invariant to regression coverage.
3. Harden the discovery guard so renderer/sync/safety suites cannot be silently excluded and the discovery test itself is guarded by test:docs.
4. Record final integrated verification, downstream-shaped fixtures, performance and limitations in the evidence report.

## Acceptance criteria

- The invariant register and fault matrix cover I1-I12 with concrete operations/tests and no general-purpose formal framework.
- Discovery/release-gate checks cannot silently drop required safety suites; mutation-boundary remains green.
- The evidence report maps all six original P1s, new findings, downstream fixtures, performance and remaining limitations.
- Static, lint, discovery, mutation-boundary and build pass.

## Required evidence

- Invariant register
- fault matrix and final verification in docs/audits/final-stabilization-evidence.md

## Review questions

- Do I1-I12 map to concrete operations/tests; can required suites be silently excluded; are the six P1s covered

## Counterexample searches

- Remove renderer/sync from test:source; exclude a safety suite; mutation-boundary false positive; missing invariant coverage

## Verification

- `{"id":"discovery","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/check-test-discovery.test.mjs"}`
- `{"id":"mutation","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test src/core/config/mutation-boundary.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/final-stabilization-evidence.md","artifact":"docs/audits/final-stabilization-evidence.md","evidenceRef":"final-stabilization-evidence"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/audits/final-stabilization-evidence.md
- docs/task-system.md

## Notes

- Final stabilization Phase 7. Docs/tests only; no production behavior changes.
- block: Independent review found a P1 compiled-runner test-path failure outside the allowed files; corrective task 0339 created.
- block: Invariant register and discovery hardening are committed; task scope lineage is blocked by the intervening 0339 corrective commit. Deliverable remains in docs/audits/final-stabilization-evidence.md; no correctness defect remains.
