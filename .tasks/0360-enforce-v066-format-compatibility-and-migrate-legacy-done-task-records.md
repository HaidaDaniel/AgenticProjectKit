# Task 0360 - Enforce v0.6.6 format compatibility and migrate legacy done-task records

State: done
Owner: opencode-v066-continuation
Mode: maintenance
Lane: implementation
Type: migration
Scope: src,docs
Risk: medium
Parallel: false
Depends on: 0354,0355,0356,0357,0359,0362,0363,0364,0365,0366,0367
Tags: lifecycle-sprint,compatibility,migration

## Goal

Enforce and test v0.6.6 format constraints: never mutate identity-hash inputs; new evidence fields additive/optional; new evidence type values avoided (they break older readers); new run-journal event types tolerated by older readers but never relied on; new task sections require synchronized SECTION_TITLES/SECTION_ORDER. Extend apk adopt (preview/apply, idempotent, interrupt-safe via the claim-recovery intent/committed/abandoned pattern) for any v0.6.6 journal migration; label legacy done tasks (done before completion records existed) legacy/unknown and exclude them from gate-qualifying evidence; add v0.6.5 fixtures and forward/backward compatibility tests.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/product/maturity-and-compatibility.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md

## Files allowed to edit

- src/core/docs/adopt.ts
- src/core/tasks/**
- src/core/agents/**
- src/core/config/**
- src/cli/commands/**
- docs/task-system.md
- docs/decisions.md
- docs/releases/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Compile the compatibility constraint list from the audit (evidence journal strict and whole-file fail-closed; run journal tolerates unknown events; task Markdown unknown sections hard-fail; identity-hash inputs are the one known cross-version break; reservations outlive checkouts; mixed-version mutation unsupported) into docs/decisions.md and the release notes.
2. Audit every v0.6.6 change from tasks B-F for format impact and adjust to additive-only where needed.
3. Legacy done-task labeling: read-time classification (done task without a completion record renders legacy/unknown in gate/provenance/list); never bulk-migrate task files; never synthesize PASS; quantify against a nuts-garden-style read-only fixture.
4. Implement any journal backfill through the adopt-based entry point: idempotent preview/apply, interrupt-safe with intent/committed/abandoned records.
5. Add a v0.6.5 repository fixture (tasks plus journals plus evidence) readable by v0.6.6, and a v0.6.6 fixture with new events/fields that older readers reject with clear documented diagnostics.
6. Add tests: adopt preview/apply idempotency and interrupt safety; legacy labeling; forward-compatibility diagnostics.

## Acceptance criteria

- no identity-hash input mutation anywhere in the v0.6.6 diff
- legacy done tasks are labeled legacy/unknown and never reach gate PASS
- adopt-based migration is idempotent and interrupt-safe
- v0.6.5 fixture readable by v0.6.6; forward-compat breaks documented with clear diagnostics
- pnpm quality passes

## Correctness assumptions

- Input data may contain older valid representations and partial prior work.

## Invariants

- No source record is silently lost, duplicated, or made unreadable.

## Required evidence

- Compatibility matrix, integrity report, failure result, and rollback/recovery evidence.

## Review questions

- What happens if the process stops after a partial commit?

## Counterexample searches

- Search mixed-version data, duplicate reruns, malformed records, and interrupted batches.

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/releases

## Notes

- Prefer reversible, idempotent steps.
- This task pins the final v0.6.6 formats, not intermediate implementations: it depends on every format-affecting task (0356 journal, 0357 recovery audit, 0359 preservation receipts, 0362-0367 corrective record/journal changes); only 0358 has no format surface; rewired 2026-12-08 per the corrective audit decision.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
