# Task 0350 - Recover merged task lineage for Nuts Garden integration

State: doing
Owner: codex-dag-recovery-20261203
Mode: product
Lane: implementation
Type: bugfix
Scope: git,lifecycle,provenance,recovery
Risk: high
Parallel: true
Depends on: none
Tags: bugfix

## Goal

Demonstrate safe DAG-aware recovery of the blocked Nuts Garden 0210 integration with complete predecessor ownership and fresh candidate-bound verification.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/task-system.md
- docs/context-system.md
- docs/decisions.md
- docs/guides/dag-integration-recovery.md
- .tasks/0349-reconcile-merged-task-lineage-and-recover-blocked-integrations-safely.md

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/core/tasks/workflow.ts
- src/core/tasks/evidence.ts
- src/core/tasks/provenance.ts
- src/core/tasks/reconciliation.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/agents/index.ts
- src/core/config/mutation-boundary.test.ts
- src/core/repository/lifecycle-sources.ts
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/tasks/diagnostics.ts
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

- A deterministic CLI fixture completes the blocked integration through an approved epoch, verify, independent review and gate.
- Prove exact terminal dependency task-file transitions and predecessor ownership across epochs and release intervals; preserve all unproven or overlapping paths.
- Check the exact Nuts Garden 0210 Git topology and trusted lifecycle sources without mutating the real task. Record the verified recovery path and any live checks that remain.
- Test ambiguous, incomplete and concurrent cases. Document the supported upgrade, recovery and downgrade boundaries.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- The predecessor is an ancestor and every bounded parent edge and merge result is accounted for.
- Only canonically proven foreign changes are excluded. Ambiguity, incomplete sources and stale candidate evidence fail closed.
- Current owner, verified candidate, exact amendments and independent review remain required.
- Epoch publication preserves claims and journal records across retries and interrupted operations.

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits, plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix, and are hypotheses distinguished from proven root cause?
- Does the fix address the root cause rather than only the symptom?

## Counterexample searches

- Search a UI-only defect, an intermittent race, an inaccessible provider, a host without a test framework, and an expensive reproducer.
- Search adjacent inputs, error paths, and repeated execution.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"env NODE_OPTIONS=--max-old-space-size=4096 pnpm quality:ci","evidenceRef":"quality-ci merged recovery and workspace regressions"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- Successor to 0349, authorized by the operator after the original epoch attached five out-of-scope paths present at its first claim.
- Retain the 0349 task and journals. Source checkpoint 9b3508f is the starting point; the successor requires fresh verification and review.
- The validated downstream tag remains v0.6.4 until the successor passes its gate and the release is validated.
