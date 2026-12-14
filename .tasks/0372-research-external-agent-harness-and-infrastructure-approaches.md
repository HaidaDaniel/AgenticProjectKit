# Task 0372 - Research external agent harness and infrastructure approaches

State: done
Owner: opencode-v066-continuation
Mode: discovery
Lane: research
Type: audit
Scope: docs
Risk: high
Parallel: true
Depends on: none
Tags: research,external,harness,architecture

## Goal

Research current open-source and production approaches to agent harnesses,
durable execution, multi-agent orchestration, event-sourced journals,
provenance, crash recovery and context engineering, and assess applicability to
APK using primary sources. Outputs live only under
`docs/research/v066-harness/`.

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

## Files allowed to edit

- docs/research/v066-harness/**

## Files forbidden to edit

- src/**
- dist/**
- .agentic/**
- .tasks/**
- docs/audits/**
- docs/decisions.md
- docs/releases/**
- docs/research/v066-internal/**
- docs/research/v066-lifecycle/**
- docs/research/v066-roadmap/**

## Steps

1. Collect primary sources for agent harness architecture, durable execution, multi-agent orchestration, task lifecycle, Git worktree coordination, event sourcing, transactional journals, evidence/provenance, crash recovery, resource coordination, context engineering, agent memory, testing/evaluation and developer experience.
2. Extract each mechanism precisely: assumptions, guarantees, failure modes, operational cost and maturity.
3. Assess applicability to APK's invariants and known F01-F07 constraints; reject popularity-only or unproven integrations.
4. Record a source-linked applicability matrix, rejected approaches and open questions.
5. Run an independent review of the report and its source claims before completion.

## Acceptance criteria

- A source-linked external research report exists under `docs/research/v066-harness/`.
- Every approach has primary-source references and exact mechanism notes.
- Applicability is assessed against APK, not novelty or popularity.
- No tool integration or production change is proposed without demonstrated benefit.
- Rejected approaches and open questions are recorded.
- No production code, task contract, journal, downstream repository or release artifact is changed.
- Independent review confirms source quality and applicability claims.

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"research-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Review the external research report, primary-source references and APK applicability matrix.","evidence":"docs/research/v066-harness/README.md"}`

## Documentation updates

- docs/research/v066-harness/README.md and the report files in that directory.

## Notes

- The common audit/brief/backlog documents are read-only inputs.
- This contract was adjusted during Phase 0 for output isolation; Dots remains the independent researcher for this task.
- Do not edit other research output directories.
