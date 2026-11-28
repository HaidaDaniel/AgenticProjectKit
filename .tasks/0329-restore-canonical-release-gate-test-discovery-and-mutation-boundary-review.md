# Task 0329 - Restore canonical release-gate test discovery and mutation-boundary review

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: quality
Type: bugfix
Scope: quality,tests,ci,containment
Risk: high
Parallel: true
Depends on: none
Tags: p1-corrective,release-gate,test-discovery,containment

## Goal

Restore release-gate integrity: every safety-critical test suite executes in canonical verification, the mutation-boundary guard is reviewed and green, and future accidental suite exclusion fails closed.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- package.json
- scripts/test-source.mjs
- src/core/config/mutation-boundary.test.ts
- src/core/audit/lint.test.ts
- src/core/security/verdict-oracle.test.ts
- src/core/perf/index.test.ts

## Files allowed to edit

- package.json
- scripts/test-source.mjs
- scripts/check-test-discovery.test.mjs
- src/core/config/mutation-boundary.test.ts
- docs/architecture.md
- docs/task-system.md
- docs/progress.md
- docs/audits/2026-11-28-p1-corrective-sprint.md
- .tasks/0329-*
- dist/**

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- docs/releases/**
- .tasks/archive/**
- .tasks/0326-*
- .tasks/0327-*
- .tasks/0328-*
- docs/adoption-report.md
- docs/reviews/**

## Steps

1. Inventory every tracked src/**/*.test.ts and compare it with the package.json test:source selection and the quality/release:check/CI aggregation.
2. Capture the pre-fix failure of src/core/config/mutation-boundary.test.ts and the pre-fix pass of the three other unselected suites when run directly.
3. Add the four safety-critical suites to test:source; complete the mutation-boundary MUTATION_DECISIONS, SITE_BOUNDARIES and fingerprint entries with explicit trust-boundary reasons; do not weaken any assertion or coverage threshold.
4. Add scripts/check-test-discovery.test.mjs and wire it into test:docs so any tracked src/**/*.test.ts that is neither selected nor explicitly excluded fails the canonical gate.
5. Update docs/architecture.md and docs/task-system.md, record the executed/excluded suite inventory and pre/post evidence in the sprint report, and update docs/progress.md.

## Acceptance criteria

- Every tracked src/**/*.test.ts executes in canonical release verification or appears in one explicit documented exclusion list that is currently empty.
- src/core/config/mutation-boundary.test.ts passes with a reviewed decision, per-site boundary and fingerprint for claim-recovery, reconciliation, workspaces/adoption and workspaces/reservations; the other three previously excluded suites pass when selected.
- A new or moved test file cannot silently disappear from release verification: the discovery meta-test fails until it is selected or explicitly excluded.
- pnpm test, pnpm quality, pnpm release:check and CI run the restored suites; no existing assertion or coverage threshold is weakened.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre-fix failure output; executed/excluded suite inventory; post-fix focused and static results in docs/audits/2026-11-28-p1-corrective-sprint.md

## Review questions

- Does the canonical gate execute every tracked test suite; is the mutation-boundary decision real and not a rubber stamp; can a future suite be silently excluded

## Counterexample searches

- Add a new test file without selecting it; move a mutation call to a new file; remove a suite from test:source

## Verification

- `{"id":"mutation-boundary","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test src/core/config/mutation-boundary.test.ts"}`
- `{"id":"test-discovery","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/check-test-discovery.test.mjs"}`
- `{"id":"restored-suites","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/test-source.mjs src/core/audit/lint.test.ts src/core/config/mutation-boundary.test.ts src/core/perf/index.test.ts src/core/security/verdict-oracle.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/2026-11-28-p1-corrective-sprint.md","artifact":"docs/audits/2026-11-28-p1-corrective-sprint.md","evidenceRef":"p1-sprint-report"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/architecture.md
- docs/task-system.md
- docs/progress.md
- docs/audits/2026-11-28-p1-corrective-sprint.md

## Notes

- Coordinator task for Phase 1 of the P1 corrective sprint.
- Prefer one non-overlapping final verification; do not repeat the full suite through multiple aggregates.
