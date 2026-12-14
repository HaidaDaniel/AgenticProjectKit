# Task 0371 - Research APK internal architecture and technical debt

State: done
Owner: opencode-v066-continuation
Mode: audit
Lane: architecture
Type: audit
Scope: docs
Risk: high
Parallel: true
Depends on: none
Tags: research,architecture,technical-debt,internal

## Goal

Audit the whole APK architecture and produce an evidence-backed internal
architecture map, lifecycle flow map, store/writer/lock inventory, technical
debt register, performance benchmark report, agent-experience report, testing
architecture report and incremental refactoring candidates. Outputs live only
under `docs/research/v066-internal/`.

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
- .tasks/backlog/f01-lifecycle-source-exhaustion.md
- .tasks/backlog/f02-incomplete-lifecycle-writer-fencing.md
- .tasks/backlog/f03-cross-source-preservation-conflicts.md
- .tasks/backlog/f04-preservation-receipt-accumulation.md
- .tasks/backlog/f05-repository-relocation-portability.md
- .tasks/backlog/f06-mixed-version-mutation-safety.md
- .tasks/backlog/f07-lifecycle-discovery-overhead.md

## Files allowed to edit

- docs/research/v066-internal/**

## Files forbidden to edit

- src/**
- dist/**
- .agentic/**
- .tasks/**
- docs/audits/**
- docs/decisions.md
- docs/releases/**
- docs/research/v066-harness/**
- docs/research/v066-lifecycle/**
- docs/research/v066-roadmap/**

## Steps

1. Build the factual module/dependency map: module boundaries, dependency direction, cycles, shared mutable state, cross-module coupling, public/internal APIs, runtime dependencies and source-to-dist architecture.
2. Inventory the large modules (`tasks/index.ts`, `gate.ts`, `workflow.ts`, `task.test.ts`, `workspaces/index.ts`, `lifecycle-sources.ts`, `lifecycle-preservation.ts`, `agents/index.ts`) by actual responsibilities, cohesive/independent duties, shared dependencies, duplication and decomposition seams; do not use line count as proof.
3. Map the complete task/workspace lifecycle and identify duplicated transitions, ownership/candidate/baseline validation, recovery mechanisms, hidden journal dependencies and causes of repeated corrective tasks.
4. Inventory authoritative and transient stores, readers, writers, mutation sites, journal formats, lock domains/order, atomic operations, recovery boundaries, discovery, caches and provenance.
5. Measure the required CLI commands and internal operations on disposable fixtures and read-only downstream copies: latency, peak RSS, Git subprocesses, filesystem reads, repeated reads, JSON parse counts and scaling with tasks/worktrees/history.
6. Assess agent experience and context efficiency: instructions, task contracts, context packs, help, status/attention, approvals, recovery diagnostics, lifecycle command count and ambiguity for Codex, OpenCode, Claude Code and local models.
7. Audit testing/development architecture: large test files, fixture duplication, isolation, integration/unit boundaries, process-crash tests, fault injection, coverage strategy, source/compiled testing, CI duration and the Node 24 coverage OOM.
8. Produce the technical debt register and refactoring candidates with severity, classification, source references, evidence, reproduction, impact, alternatives, complexity, risk, dependencies and release relevance.
9. Record explicitly what should not be refactored because the current solution is correct or the change cost exceeds the benefit.
10. Run an independent review of the report, source references, measurements and counterexamples before completion.

## Acceptance criteria

- A complete architecture map, lifecycle flow map, store/writer/lock inventory, technical debt register, performance report, agent-experience report, testing report and prioritized refactoring candidates exist under `docs/research/v066-internal/`.
- Every material conclusion cites exact source paths or reproducible measurements.
- Confirmed defects, performance defects, architectural debt, design tradeoffs, operational limitations, hypotheses and cosmetic preferences are explicitly distinguished.
- Measurements record environment, commands, methodology, raw results and limitations; empty-vs-populated comparisons are not used as proof of identical-operation slowdown.
- F01-F07 are mapped to internal causes without duplicating Research C's storage-technology selection.
- The report identifies high benefit-to-risk refactoring seams and a "do not refactor" list.
- No production code, task contract, journal, downstream repository or release artifact is changed.
- Independent review confirms source references, measurements and counterexamples.

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"research-report","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Review the internal architecture report, exact source references, measurements, counterexamples and refactoring candidates.","evidence":"docs/research/v066-internal/README.md"}`

## Documentation updates

- docs/research/v066-internal/README.md and the report files in that directory.

## Notes

- Read-only investigation, disposable fixtures and synthetic benchmarks only.
- Do not duplicate Research C's storage comparison or select a storage technology.
- Do not treat file size as architectural evidence.
- The common audit/brief/backlog documents are read-only inputs.
