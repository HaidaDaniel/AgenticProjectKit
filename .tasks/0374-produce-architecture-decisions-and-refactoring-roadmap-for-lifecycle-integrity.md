# Task 0374 - Produce architecture decisions and refactoring roadmap for lifecycle integrity

State: done
Owner: codex-roadmap-0374
Mode: discovery
Lane: architecture
Type: audit
Scope: docs
Risk: high
Parallel: false
Depends on: 0371,0372,0373
Tags: research,architecture,roadmap,decisions

## Goal

Consume Research A/B/C and classify F01-F07 into pre-release fixes, one
architecture task, separate corrective work, deferred work or invalid findings,
with ADR proposals and a dependency-aware implementation roadmap. Outputs live
only under `docs/research/v066-roadmap/` plus explicit ADR proposals in
`docs/decisions.md`.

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
- docs/research/v066-internal/README.md
- docs/research/v066-harness/README.md
- docs/research/v066-lifecycle/README.md
- .tasks/0361-qualify-the-lifecycle-sprint-externally-and-release-v066.md

## Files allowed to edit

- docs/research/v066-roadmap/**
- docs/decisions.md
- docs/releases/v0.6.6-architecture-handoff.md

## Files forbidden to edit

- src/**
- dist/**
- .agentic/**
- .tasks/**
- docs/audits/**
- docs/releases/v0.6.6-release-hold.md
- docs/research/v066-internal/**
- docs/research/v066-harness/**
- docs/research/v066-lifecycle/**

## Steps

1. Merge A/B/C evidence and classify every F01-F07 finding explicitly.
2. Draft ADR proposals with alternatives, selected direction, guarantees, risks, migration and acceptance constraints.
3. Define the implementation task set and dependency graph, separating pre-release blockers, one architecture task, separate corrective work, deferred items and invalid findings.
4. Update release relevance and the recommended prerequisites for Task 0361; any contract change to 0361 must use the supported APK claim/amendment workflow, not a direct edit.
5. Record open operator decisions and rejected directions.
6. Run an independent review of the roadmap, ADR proposals and finding dispositions before completion.

## Acceptance criteria

- Every F01-F07 finding has an explicit disposition and rationale.
- Every proposed change has evidence, guarantees, risks, migration, acceptance constraints and dependency relationships.
- ADR proposals and the roadmap exist under the allowed paths.
- Release-blocking fixes are identified as formal future prerequisites; backlog presence alone is not treated as sufficient.
- No production code, task contract, journal, downstream repository or release artifact is changed.
- Independent review confirms the dispositions and roadmap consistency.

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"research-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Review the final ADR proposals, classification of F01-F07 and implementation roadmap.","evidence":"docs/research/v066-roadmap/README.md"}`

## Documentation updates

- docs/research/v066-roadmap/README.md and the report files in that directory.
- docs/decisions.md ADR proposals.
- docs/releases/v0.6.6-architecture-handoff.md only for integration notes.

## Notes

- Research A/B/C outputs and the common audit documents are read-only inputs.
- Do not change Task 0361 by editing its file directly; use the supported claim/amendment workflow after the research is accepted.
- Do not edit other research output directories.
