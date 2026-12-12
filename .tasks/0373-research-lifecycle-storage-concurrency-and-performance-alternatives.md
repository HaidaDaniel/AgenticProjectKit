# Task 0373 - Research lifecycle storage concurrency and performance alternatives

State: done
Owner: codex-v066-0373
Mode: discovery
Lane: architecture
Type: audit
Scope: docs
Risk: high
Parallel: true
Depends on: none
Tags: research,lifecycle,storage,concurrency,performance

## Goal

Compare architecture alternatives for lifecycle storage, admission fencing,
provenance, retention, portability and read performance, resolving or bounding
F01-F07 without preselecting technology. Outputs live only under
`docs/research/v066-lifecycle/`.

## Context files

- AGENTS.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/releases/v0.6.6-lifecycle-checkpoint.md
- docs/releases/v0.6.6-architecture-handoff.md
- docs/releases/v0.6.6-release-hold.md
- docs/audits/2026-12-12-v066-corrective-findings/README.md
- docs/audits/2026-12-12-v066-corrective-findings/research-briefs.md
- docs/audits/2026-12-12-v066-corrective-findings/measurements/f01-source-exhaustion.json
- docs/audits/2026-12-12-v066-corrective-findings/measurements/f05-relocation.json
- docs/audits/2026-12-12-v066-corrective-findings/measurements/f07-lifecycle-scaling.json
- .tasks/backlog/f01-lifecycle-source-exhaustion.md
- .tasks/backlog/f02-incomplete-lifecycle-writer-fencing.md
- .tasks/backlog/f03-cross-source-preservation-conflicts.md
- .tasks/backlog/f04-preservation-receipt-accumulation.md
- .tasks/backlog/f05-repository-relocation-portability.md
- .tasks/backlog/f06-mixed-version-mutation-safety.md
- .tasks/backlog/f07-lifecycle-discovery-overhead.md

## Files allowed to edit

- docs/research/v066-lifecycle/**

## Files forbidden to edit

- src/**
- dist/**
- .agentic/**
- .tasks/**
- docs/audits/**
- docs/decisions.md
- docs/releases/**
- docs/research/v066-internal/**
- docs/research/v066-harness/**
- docs/research/v066-roadmap/**

## Steps

1. Reproduce and quantify F01-F07 on disposable fixtures, including live plus preserved sources, writer races and cross-source conflicts.
2. Inventory every lifecycle writer and lock domain; analyze checkout-scoped admission, lock ordering and deadlock behavior.
3. Compare JSONL+receipts, source-preserving indexed journals, consolidated immutable storage, content-addressed segments, embedded transactional storage (SQLite as one investigated option), hybrids, command-local snapshots and scoped readers.
4. Analyze retention, consolidation, relocation/export/import and mixed-version enforcement without destroying provenance.
5. Measure real command cost, Git subprocesses, JSON parse counts, peak RSS and scaling with tasks/worktrees/history.
6. Produce a decision matrix with rejected alternatives, migration phases, rollback and unresolved operator decisions.
7. Run an independent review of the report, measurements and counterexamples before completion.

## Acceptance criteria

- A decision matrix and bounded design options exist under `docs/research/v066-lifecycle/`.
- Every alternative is compared on correctness, crash consistency, concurrency, provenance, performance, storage growth, portability, compatibility, implementation complexity, operational complexity, migration risk, agent-context cost and maintenance cost.
- F01-F07 each have a classification and a bounded design option.
- No storage technology or lock design is selected without evidence.
- Measurements and disposable reproductions are recorded with environment, commands, raw results and limitations.
- No production code, task contract, journal, downstream repository or release artifact is changed.
- Independent review confirms measurements and counterexamples.

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"research-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Review the decision matrix, measurements, counterexamples and rejected alternatives.","evidence":"docs/research/v066-lifecycle/README.md"}`

## Documentation updates

- docs/research/v066-lifecycle/README.md and the report files in that directory.

## Notes

- The common audit/brief/backlog documents are read-only inputs.
- Do not edit other research output directories.
