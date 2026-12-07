# Task 0354 - Record lifecycle integrity reproduction and v0.6.6 architecture decisions

State: doing
Owner: opencode-lifecycle-sprint
Mode: audit
Lane: governance
Type: audit
Scope: docs
Risk: medium
Parallel: false
Depends on: none
Tags: lifecycle-sprint,reproduction

## Goal

Persist the controlled v0.6.5 reproductions, finding classifications, and the v0.6.6 invariant register under docs/audits so implementation tasks B-G have a durable contract.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md

## Files allowed to edit

- docs/audits/**

## Files forbidden to edit

- docs/reviews/**
- docs/adoption-report.md
- .tasks/0285-document-adopted-repository.md

## Steps

1. Create docs/audits/2026-12-07-lifecycle-integrity/ with README.md, the adapted reproducer (run-repro.sh), and raw outputs from the controlled v0.6.5 reproduction; sanitize absolute paths.
2. Classify each finding: A gate-stale-after-bookkeeping CONFIRMED DEFECT; B legacy completion-record gap CONFIRMED (quantify: ~85 done tasks in self-repo lack completion records; nuts-garden sample 147 done tasks with zero records); C verify-journal-missing-on-crash CONFIRMED DEFECT (SIGKILL leaves zero durable trace); D orphan-process-on-SIGKILL CONFIRMED DEFECT; E list-cleanup eligibility divergence CONFIRMED DEFECT; F trapped-evidence cleanup deadlock CONFIRMED DEFECT; SIGTERM-fail-record discrepancy NOT A DEFECT (repro grep counted CLI output, not JSONL records).
3. Record the invariant register: preserved guarantees (claim ownership, ownership epochs, amendments, baseline-aware verification, candidate identity, review independence, operator approvals, workspace lifecycle, integration atomicity, rollback, ancestry fail-closed, recovery) and new v0.6.6 invariants (no synthetic PASS, no identity-hash input mutation, whole-file fail-closed evidence, preservation-before-removal, unified eligibility).
4. Record implementation guardrails per workstream from the audit (compatibility constraints: additive fields only, new evidence types break older readers, run events tolerated but invisible to old consumers, task sections require synchronized SECTION_TITLES/SECTION_ORDER).

## Acceptance criteria

- docs/audits/2026-12-07-lifecycle-integrity exists with reproducer, raw outputs, and classified findings
- each confirmed defect cites concrete reproduction evidence lines
- invariant register lists preserved and new invariants
- no changes outside docs/audits

## Verification

- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`

## Documentation updates

- docs/audits/2026-12-07-lifecycle-integrity/README.md

## Notes

- Keep audit static unless the task says otherwise.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
