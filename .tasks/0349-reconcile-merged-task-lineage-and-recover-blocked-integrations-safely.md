# Task 0349 - Reconcile merged task lineage and recover blocked integrations safely

State: canceled
Owner: none
Mode: product
Lane: implementation
Type: bugfix
Scope: lifecycle,git,provenance,recovery
Risk: high
Parallel: false
Depends on: none
Tags: bugfix

## Goal

Implement and demonstrate safe auditable DAG-aware integration recovery with complete predecessor ownership and fresh candidate-bound verification.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/context-system.md
- docs/decisions.md
- src/core/agents/index.ts
- src/core/config/mutation-boundary.test.ts
- src/core/repository/lifecycle-sources.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/evidence.ts
- src/core/tasks/index.ts
- src/core/tasks/provenance.ts
- src/core/tasks/reconciliation.ts
- src/core/tasks/workflow.ts
- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts

## Files allowed to edit

- src/core/agents/index.ts
- src/core/config/mutation-boundary.test.ts
- src/core/repository/lifecycle-sources.ts
- src/core/tasks/diagnostics.ts
- src/core/tasks/evidence.ts
- src/core/tasks/index.ts
- src/core/tasks/provenance.ts
- src/core/tasks/reconciliation.ts
- src/core/tasks/workflow.ts
- src/core/tasks/task.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/cli/cli.test.ts
- docs/decisions.md
- docs/task-system.md
- docs/guides/dag-integration-recovery.md
- docs/progress.md
- dist/**

## Files forbidden to edit



## Steps

1. Capture a failing signal first: reproduce the old behavior and record the exact failing observation before changing implementation.
2. Minimize the reproducer when it is economical; otherwise record why full reproduction is impractical and what was attempted.
3. List competing hypotheses and let evidence from the failing signal choose among them; do not treat the first hypothesis as proven root cause.
4. Add bounded instrumentation only where it distinguishes hypotheses, then remove or justify it.
5. Implement the smallest safe fix; do not refactor unrelated code.
6. Show the failing signal now passes, or state the explicit best-effort limit, and add practical regression protection.

## Acceptance criteria

- Complete deterministic CLI lifecycle reproduction before and after
- Prove integration of completed dependency task files without blanket exemptions
- Test adversarial DAG and atomicity cases
- Document recovery and architecture

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- Anchor ancestry is explicitly validated
- All historical paths and merge resolutions remain accounted for
- Foreign task ownership requires canonical proof
- Ambiguous ownership fails closed
- Claims and transactions remain fenced

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits, plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix, and are hypotheses distinguished from proven root cause?
- Does the fix address the root cause rather than only the symptom?

## Counterexample searches

- Search a UI-only defect, an intermittent race, an inaccessible provider, a host without a test framework, and an expensive reproducer.
- Search adjacent inputs, error paths, and repeated execution.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm quality:ci","evidenceRef":"quality-ci DAG reconciliation and workspace regressions"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\"","evidenceRef":"generated dist matches the committed candidate"}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Keep the fix narrow. Reproduction is best-effort, not a forced completion gate.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- cancel: Operator authorized successor 0350 after the verification epoch carried five out-of-scope paths present at the original claim. Preserve this task and its journals.
