# Task 0373 - Research lifecycle storage concurrency and performance alternatives

State: todo
Owner: none
Mode: discovery
Lane: architecture
Type: audit
Scope: docs
Risk: high
Parallel: true
Depends on: none
Tags: research,lifecycle,storage,concurrency,performance

## Goal

Compare architecture alternatives for lifecycle storage, admission fencing, provenance, retention, portability and read performance, resolving or bounding F01-F07 without preselected technology.

## Context files

- AGENTS.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/audits/2026-12-12-v066-corrective-findings/README.md
- docs/audits/2026-12-12-v066-corrective-findings/research-briefs.md

## Files allowed to edit

- docs/audits/2026-12-12-v066-corrective-findings/**
- docs/releases/v0.6.6-architecture-handoff.md

## Files forbidden to edit



## Steps

1. Reproduce and quantify F01-F07; Inventory every lifecycle writer and lock; Compare JSONL+receipts
2. indexed journals
3. segmented storage
4. SQLite and hybrids; Analyze relocation
5. export/import and mixed-version enforcement; Measure real command cost and peak RSS; Produce a decision matrix with rejected alternatives and migration phases

## Acceptance criteria

- Every alternative is compared on correctness
- crash consistency
- concurrency
- provenance
- performance
- growth
- portability
- compatibility
- complexity and migration risk; F01-F07 each have a classification and a bounded design option; No storage technology or lock design is selected without evidence; Measurements and disposable reproductions are recorded

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"research-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Review the recorded decision matrix, measurements and reproducer references in the audit directory.","evidence":"docs/audits/2026-12-12-v066-corrective-findings/README.md"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Keep audit static unless the task says otherwise.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
