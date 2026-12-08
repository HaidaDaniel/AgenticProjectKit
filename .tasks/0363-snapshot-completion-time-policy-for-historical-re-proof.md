# Task 0363 - Snapshot completion-time policy for historical re-proof

State: todo
Owner: none
Mode: maintenance
Lane: implementation
Type: feature
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0354,0355,0362
Tags: lifecycle-sprint,completion-gate

## Goal

The completion record snapshots the completion-time policy inputs (review/decision policy, reconciliation state, dependency state, budget/usage inputs, agent-eligibility inputs, or immutable references that already suffice) at done time, and the historical gate re-proves against the snapshot instead of live registry/budget/decision/reconciliation/dependency state; the snapshot never becomes an unconditionally trusted PASS, provenance/ownership/candidate/contract/evidence integrity remain verifiable, post-completion evidence cannot impersonate historical evidence, existing completion records are handled as explicit legacy/unknown, and no identity-hash input changes without separate justification.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md
- docs/audits/2026-12-08-lifecycle-corrective.md

## Files allowed to edit

- src/core/tasks/**
- src/cli/commands/task.ts
- docs/task-system.md
- docs/decisions.md
- docs/guides/**
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Establish a failing signal before the fix: a minimal reproducer where a legitimately completed task flips to BLOCKED after later unrelated activity (post-completion frontier budget exhaustion, a later changes-required decision, a later conflicting reconciliation, a dependency task-file state edit, or an agent-registry change); record the observation in the audit directory or task notes.
2. Design the snapshot minimally: prefer immutable references, evidence identifiers, or identities where they already suffice over duplicating full state; record the design choice in an ADR.
3. Record the completion-time snapshot in the completion record as additive optional fields when doneTask persists it (src/core/tasks/workflow.ts): review/decision policy inputs, reconciliation state, dependency state, budget/usage inputs, and agent-eligibility inputs as of the done moment.
4. Make evaluateDoneTaskCompletionGate (src/core/tasks/gate.ts) re-prove against the snapshot for the historical subject; retain live evaluation only for inputs that are inherently current and cannot silently invalidate a completion (e.g. the package contract), and document that boundary.
5. Ensure the snapshot is not an unconditionally trusted PASS: provenance, ownership, candidate, contract, and evidence integrity checks still run against the pinned subject; evidence that appears after completion cannot be selected as historical evidence.
6. Handle existing completion records without snapshots as explicit legacy/unknown with a diagnostic; never synthesize PASS and never build a complex compatibility subsystem without necessity.
7. Do not change identity-hash inputs without separate justification recorded in the ADR.
8. Add tests: post-completion frontier budget exhaustion -> historical PASS retained; later changes-required decision -> historical re-proof uses the snapshot per the documented rule (a decision demanding reopening remains an explicit operator path, not silent invalidation); later conflicting reconciliation and dependency-state edits -> no silent invalidation; legacy completion without snapshot -> blocked legacy/unknown; forged snapshot fields -> fail closed.

## Acceptance criteria

- a legitimately completed task is not flipped to BLOCKED by later unrelated activity (invalidation paths 1-4 of the H2 audit section)
- the snapshot is additive/optional, minimal, and not an unconditionally trusted PASS; integrity checks still bind the pinned subject
- legacy completion records fail closed as explicit legacy/unknown; no synthetic PASS
- no identity-hash input mutation without a recorded separate justification; pnpm quality passes
- an ADR entry records the snapshot design, the snapshot-vs-live boundary, and the compatibility decision

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits
- plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix
- and are hypotheses distinguished from proven root cause?

## Counterexample searches

- Search a UI-only defect
- an intermittent race
- an inaccessible provider
- a host without a test framework
- and an expensive reproducer.

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/task-system.md

## Notes

- Keep the fix narrow. Reproduce invalidation in a throwaway repo or test fixture, not by mutating real task state.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
