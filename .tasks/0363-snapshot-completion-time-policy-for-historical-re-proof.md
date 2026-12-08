# Task 0363 - Snapshot completion-time policy for historical re-proof

State: doing
Owner: opencode-lifecycle-sprint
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
- Step 1 failing signal (2026-12-08, pre-fix dist): reproducer `tmp/apk/repro-0363.mjs` (node --test, throwaway git fixtures, no real task state mutated). S0 control passes; S1-S5 each flip a legitimately completed risk-high/low task to BLOCKED via the audit's H2 invalidation paths: S1 "Frontier review budget exhausted: 2 scarce-frontier review passes recorded against a maximum of 1" (post-completion frontier spend); S2 "Human decision changes-required (actor=operator-1) requires further changes" (later decision journal append); S3 reconciliation head-not-ancestor + predates-reconciliation blockers (later reconciliation); S4 "Dependency 0007 is doing, not done." (dependency task-file state edit); S5 "completion record is not gate-eligible" (agent-registry shard removal). S6/S7 (legacy fail-closed, forged snapshot) are staged behind APK_REPRO_0363_POST_FIX=1. Environment: Linux, node v24.22.3, repo HEAD d59fda0 + uncommitted repro only; limits: S5 registry tamper simulates deregistration by deleting `.agentic/agents/<id>.json` shards (no deregistration API exists); later decisions are journal appends because recordTaskHumanDecision requires doing/review state.
- Design (step 2, recorded in ADR-0132): completion record gains additive optional `completionTimeSnapshot` written by doneTask under the existing task lock: `agentIds` (registered agents at done time), `dependencyIds` (task.dependsOn at done time), `decisionIds` (human-decision record ids at done time), `reconciliationId` (latest reconciliation record id at done time, null = none), `reviewUsage` ({passesUsed, frontierPasses, frontierRuns} counted at done time). Historical gate re-proves against the snapshot: eligibility uses agentIds, budget accounting uses snapshot reviewUsage, decisions filter to decisionIds (later decisions -> diagnostic only), reconciliation resolves by snapshot id from the journal (missing id -> tamper blocker; later records -> diagnostic only), dependency check verifies snapshot.dependencyIds equals live task.dependsOn then skips live dependency-state checks (dependency integrity is the dependency's own lifecycle responsibility). Stays live: contract pin, package contract, attribution approval, evidence-set-bounded selection + freshness, provenance/ownership/candidate checks, resolveTaskPolicy (contract-pin-backed). Snapshot absent -> legacy/unknown fail-closed blocker (no synthesis, no migration subsystem); malformed snapshot -> whole-file fail-closed parse; forged fields (agent set without completion agent, dependency mismatch, dangling reconciliation id) -> fail-closed blockers. No identity-hash input changes.
- Implementation (2026-12-08): `src/core/tasks/evidence.ts` adds the `TaskCompletionTimeSnapshot`/`TaskCompletionTimeSnapshotReviewUsage` types, strict `parseCompletionTimeSnapshot` (unknown-key and missing-field rejection with explicit issues; bounded lists: agentIds 4096x120, dependencyIds 128x120, decisionIds 128x160, reconciliationId <=160; completion-record-only restriction) wired into `normalizeEvidenceRecord`, `TaskEvidenceRecord`, and `AddTaskEvidenceInput`. `src/core/tasks/workflow.ts` `doneTask` computes the snapshot inside the existing double lock after the gate passes (all-or-nothing: any unreadable input aborts completion) and persists it on the completion record; `TaskCompletionGateResult` gains required `resourceUsageAtEval` so done-time usage is always available. `src/core/tasks/gate.ts` historical re-proof branches on snapshot presence: registry from snapshot.agentIds; dependency-set equality against the live declaration then no dependency-state reads; decisions filtered to snapshot.decisionIds with a diagnostics-only note for later records; reconciliation resolved by snapshot id via `readTaskReconciliations` (incomplete discovery -> blocker; missing/ambiguous id -> tamper blocker; later records -> diagnostics only); frontier/budget accounting from snapshot.reviewUsage (no live session-history read). Live path unchanged. Legacy snapshot-less completions fail closed with the explicit legacy/unknown blocker.
- Verification signals (2026-12-08, post-fix): reproducer `tmp/apk/repro-0363.mjs` with `APK_REPRO_0363_POST_FIX=1` runs 11/11 green — S0 control passes; S1-S5 legitimately completed tasks re-prove PASS despite post-completion frontier spend, a later changes-required decision, a later reconciliation, a dependency task-file state edit, and agent-registry shard removal; S6 legacy snapshot-less completion fails closed (legacy/unknown); S7 forged agent-set/dependency-set/dangling-reconciliation-id fail closed as inconsistent, and malformed `reviewUsage` rejects the whole gate evaluation via whole-file parsing. Host tests: `src/core/tasks/task.test.ts` 528/528 pass (517 existing + 11 new regressions mirroring S0-S7, including snapshot-shape, frontier-budget, decision, reconciliation, dependency-state, registry, legacy, and forged-field cases); `src/cli/cli.test.ts` 200/200; `src/core/tasks/lifecycle-worktree.test.ts` 25/25; `tsc --noEmit` clean; `check-docs-consistency` pass. Docs: ADR-0132 appended; `docs/task-system.md` completion-gate section updated (snapshot persistence at done, historical snapshot semantics, legacy/forged fail-closed behavior, live-vs-historical boundary).
- Real-registry bound fix (2026-12-08): after candidate 2b0dfe3 passed verify (verify-1796741986368-pqd437) and independent review (review-1796742703665-8y12ad, pass, with one non-blocking TOCTOU observation), the first real `apk done 0363` attempt failed closed during the completion write: this repository's agent registry holds 341 agents, exceeding the initial 256-item `agentIds` bound ("Evidence.completionTimeSnapshot.agentIds must contain at most 256 items"). The all-or-nothing design worked as specified — no completion record and no state change were written. Fix: raise the `agentIds` bound to 4096x120 (the bound exists to constrain record size and detect tampering, not to practically limit registry growth; dependencyIds/decisionIds bounds are unchanged as per-task counts stay small), and add regression test "done task snapshot accepts a registry larger than the historical agent-id bound" (257-agent fixture registry, full done + historical re-proof PASS). This fix invalidates candidate 2b0dfe3-bound evidence; the task proceeds fix -> commit -> canonical verify -> fresh review -> gate -> done.
