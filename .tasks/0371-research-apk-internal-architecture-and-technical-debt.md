# Task 0371 - Research APK internal architecture and technical debt

State: todo
Owner: none
Mode: audit
Lane: architecture
Type: audit
Scope: docs
Risk: medium
Parallel: true
Depends on: none
Tags: research,architecture,technical-debt

## Goal

Audit internal module boundaries, duplicated lifecycle logic, state-machine and recovery complexity, Git attribution, locking, tests and agent-context overhead, and produce an evidence-backed technical-debt register.

## Context files

- AGENTS.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/audits/2026-12-12-v066-corrective-findings/README.md

## Files allowed to edit

- docs/audits/2026-12-12-v066-corrective-findings/**

## Files forbidden to edit



## Steps

1. Map module boundaries and dependency direction; Inventory lifecycle readers
2. writers and duplicated validation; Measure Git subprocess and metadata-read hotspots; Audit recovery
3. locking and state-machine complexity; Audit test architecture and agent-context overhead; Classify findings as defects or tradeoffs with source references

## Acceptance criteria

- Every finding cites exact source paths and evidence; Measurements or reproducible observations accompany scalable claims; The report distinguishes confirmed defects from design tradeoffs; No production code or architecture is changed

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Keep audit static unless the task says otherwise.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
