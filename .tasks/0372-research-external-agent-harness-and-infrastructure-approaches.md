# Task 0372 - Research external agent harness and infrastructure approaches

State: todo
Owner: none
Mode: discovery
Lane: research
Type: audit
Scope: docs
Risk: medium
Parallel: true
Depends on: none
Tags: research,external,harness,architecture

## Goal

Research current open-source and production approaches to agent harnesses, durable execution, multi-agent orchestration, event-sourced journals, provenance, crash recovery and context engineering, and assess applicability to APK using primary sources.

## Context files

- AGENTS.md
- docs/architecture.md
- docs/task-system.md
- docs/decisions.md
- docs/audits/2026-12-12-v066-corrective-findings/README.md

## Files allowed to edit

- docs/research/v066-harness/**
- docs/audits/2026-12-12-v066-corrective-findings/**

## Files forbidden to edit



## Steps

1. Collect primary sources for each required area; Extract exact mechanisms and failure modes; Test applicability against APK invariants and constraints; Reject popularity-only or unproven integrations; Record a source-linked applicability matrix

## Acceptance criteria

- Every approach has primary-source references and exact mechanism notes; Applicability is assessed against APK
- not novelty; No tool integration or production change is proposed without demonstrated benefit; The report records rejected approaches and open questions

## Verification

- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`
- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Keep audit static unless the task says otherwise.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
