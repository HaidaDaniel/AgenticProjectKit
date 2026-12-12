# Task 0374 - Produce architecture decisions and refactoring roadmap for lifecycle integrity

State: todo
Owner: none
Mode: discovery
Lane: architecture
Type: audit
Scope: docs
Risk: high
Parallel: true
Depends on: 0371,0372,0373
Tags: research,architecture,roadmap,decisions

## Goal

Consume Research A/B/C and classify F01-F07 into pre-release fixes, one architecture task, separate corrective work, deferred work or invalid findings, with ADR proposals and a dependency-aware implementation roadmap.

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
- docs/decisions.md

## Files forbidden to edit



## Steps

1. Merge A/B/C evidence; Classify every F01-F07 finding; Draft ADR proposals and rejected alternatives; Define implementation task set and dependency graph; Update release relevance and Task 0361 prerequisites; Record open operator decisions

## Acceptance criteria

- Every F01-F07 finding has an explicit disposition; Every proposed change has evidence
- guarantees
- risks
- migration and acceptance constraints; ADR proposals and task dependencies are recorded; No implementation or release action is taken

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"research-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Review the final ADR proposals, classification of F01-F07 and implementation roadmap.","evidence":"docs/audits/2026-12-12-v066-corrective-findings/README.md"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Keep audit static unless the task says otherwise.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
