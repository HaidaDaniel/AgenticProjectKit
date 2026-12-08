# Task 0362 - Make the historical done gate honor the persisted completion record

State: done
Owner: opencode-lifecycle-sprint
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0354,0355
Tags: lifecycle-sprint,completion-gate

## Goal

For tasks in done state the historical completion gate treats the persisted completion record as the authoritative evidence boundary: verification/category/review selection is restricted to the records declared in the completion record's evidenceSet (empty or absent sets fail closed as legacy/unknown whenever the done-time gate required evidence), and the historical tree match reapplies the proven other-task exclusion set recorded at capture time so interleaved legitimate parallel-workspace history does not permanently block re-proof; additive optional fields only, no identity-hash input mutation, never synthesize PASS.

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

1. Establish a failing signal before the fix: a minimal reproducer where a done task with an interleaved other-task commit inside the baseline..head range is permanently BLOCKED (H3), and a completion with an empty evidenceSet that re-proves with no evidence binding (H1); record the observation in the audit directory or task notes.
2. Make evidenceSet authoritative in evaluateDoneTaskCompletionGate (src/core/tasks/gate.ts): when non-empty, restrict historical verification/category/review selection to records declared in the completion record evidenceSet and cross-check the selected evidenceIds against the set with a documented subset/equality rule for legitimately newer same-candidate re-verifications.
3. Require a non-empty evidenceSet whenever the live gate at done time required evidence; label empty-set completions legacy/unknown and fail closed with an explicit diagnostic; never synthesize PASS.
4. Persist the exclusion set the live capture used (normalized excluded-file list plus proven commit SHAs) into the completion record subject as an additive optional field that is not an input to any identity-hash derivation; the historical tree match (assessCompletionGitTree in src/core/tasks/index.ts) reapplies that exclusion set before fingerprinting so it reproduces the recorded worktreeId.
5. Fail closed or label legacy/unknown when the exclusion field is absent but the live subject had exclusions.
6. Record the evidenceSet selection and exclusion-replay semantics in an ADR (docs/decisions.md).
7. Add tests: interleaved-history regression (other-task commits inside baseline..head on disjoint files -> historical PASS); empty-evidenceSet completion -> blocked legacy/unknown; post-completion verify records outside the set -> selection follows the documented ADR rule; tampered exclusion field -> fail closed.

## Acceptance criteria

- done tasks with interleaved proven other-task commits inside the pinned range pass the historical gate (H3 fixed)
- historical evidence selection is bound to the persisted evidenceSet; empty-set completions fail closed as legacy/unknown (H1 fixed)
- additive optional fields only; no identity-hash input mutation; whole-file fail-closed parsing preserved
- pnpm quality passes
- an ADR entry records the evidenceSet selection and exclusion-replay semantics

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

- Keep the fix narrow. Reproduce interleaved history in a throwaway repo or test fixture, not by mutating real task state.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- Step 1 failing signals recorded 2026-12-08 (pre-fix). Environment: Node v24.22.3, git, dist built from HEAD 2865145. Reproducer: scratch script tmp/apk/repro-0362.mjs (ignored scratch, not committed; run `node --test tmp/apk/repro-0362.mjs`), three tests, all RED against desired behavior as of the pre-fix build.
- H3 confirmed via a fully legitimate single-checkout flow, no tampering: claim 0007 -> release -> fully complete 0008 (candidate commit docs/task-b/change.md + bookkeeping commit .tasks/0008-bounded-task.md) -> reclaim 0007 -> implement src/impl.ts -> verify -> done. The reclaim retains the stale claim anchor (initial commit); readTaskBaseline reports lineageStatus "attributed" with provenOtherTaskCommits covering both 0008 commits. The live done gate passes (proven exclusions applied live), but the historical gate blocks with comparisonKnown=false: blockers "Baseline-aware Git comparison could not be established; gate-eligible evidence is blocked." plus "Scope violation: .tasks/0008-bounded-task.md." and "Scope violation: docs/task-b/change.md." The historical raw diff assessCompletionGitTree(baseline.headSha..subject.headSha) does not reapply provenOtherTaskCommits, and another task's bookkeeping file is not excluded as baseline bookkeeping. Control: 0008 (no interleaving inside its own pinned range) re-proves with passed=true, confirming the signal is specific to interleaved history.
- H1 confirmed via journal tampering (evidence journal has no hash chain; tests already edit it directly): with a completion record whose evidenceSet field was deleted (legacy shape) or emptied, the historical gate still returns passed=true with zero blockers, and the delegated re-selection picks evidenceIds outside the declared set (re-reads the whole journal). Desired: fail closed as legacy/unknown with an explicit diagnostic.
- Limits and design implications for steps 2-5: (a) the task-file parser requires at least one verification check, so a legitimately empty evidenceSet was not demonstrated through the live gate; the "live gate required evidence at done time" condition needs a persisted, additive marker (or equivalent) on the completion record because the historical gate cannot re-derive done-time policy safely; (b) the historical gate's baseline lookup resolves the claim record by subject.baselineId, which matches the stale anchor, so replaying the persisted exclusion set (proven SHAs + normalized excluded files) against the raw diff reproduces the live subject changedFiles and the recorded worktreeId; (c) exclusion-field absence with a live subject that had exclusions must fail closed or be labeled legacy/unknown (step 5); (d) newer same-candidate re-verifications after done need a documented subset/extension rule in the ADR so legitimate re-verification is not blocked by strict set equality.
- Steps 2-5 fix implemented 2026-12-08 (post-fix). Changed files: src/core/tasks/evidence.ts (additive optional subject fields `excludedFiles`/`excludedCommitShas` and record field `evidenceRequiredAtDone`, parsed via bounded validators, absent -> undefined); src/core/tasks/gate.ts (capture attaches normalized+deduped+sorted exclusions to the subject only when non-empty; `HistoricalGateContext.evidenceSet`; empty/absent-set fail-closed with tampered-vs-legacy/unknown distinction driven by the persisted `evidenceRequiredAtDone` marker; tree-mismatch diagnostics split into replay-mismatch vs legacy/unknown-missing-metadata; verification/category/review selection incl. diverse-family assurance restricted to set ids via `reviewSelectionRecords`, passesUsed/frontierUsage accounting intentionally unconstrained; completion record now persists `evidenceRequiredAtDone`); src/core/tasks/index.ts (`assessCompletionGitTree` subtracts persisted `excludedFiles` from the raw diff path set before fingerprinting); src/core/tasks/workflow.ts (`doneTask` persists `evidenceRequiredAtDone` from the evaluated gate).
- Post-fix signals: reproducer tmp/apk/repro-0362.mjs now 3/3 GREEN (H3 interleaved flow re-proves via persisted-exclusion replay; H1 emptied evidenceSet fails closed with explicit blocker naming the missing-evidence check; legacy/absent-set variant fails closed as legacy/unknown; control passes). Regression tests added to src/core/tasks/task.test.ts (6): emptied-evidenceSet fail-closed, legacy empty-set fail-closed, out-of-set journal records ignored (post-completion same-candidate re-verification not selected), interleaved proven other-task commits re-prove (asserts persisted excludedFiles/excludedCommitShas and `evidenceRequiredAtDone`), tampered exclusion replay fails closed, legacy missing-exclusion-metadata labeled. `node scripts/test-source.mjs src/core/tasks/task.test.ts` -> 517/517 pass; earlier combined run with lifecycle-worktree.test.ts -> 536 pass; `pnpm typecheck`, `pnpm lint`, `pnpm build` clean.
- Design decision recorded in ADR-0131 (docs/decisions.md) + docs/task-system.md completion-gate section: same-candidate re-verifications appended after done are never selected as historical proof (diagnostic-only) rather than a subset/extension rule — strict set membership is the boundary; operator-amended completion paths remain the only way to declare newer evidence.
- Canonical verification run once against committed candidate 245edfc (verify-1796734060482-2xu2tt): all 4 declared checks pass — focused-tests `pnpm test:source` (full suite, 507s), typecheck (7.5s), lint (7.6s), build-current (6.3s); 4 gate-eligible evidence records; result pass.
- Independent review by separate registered identity opencode-0362-review (review run review-1796734689505-da7rgn, reviewer re-ran counterexamples: reproducer 3/3, task.test.ts 517/517): pass with zero findings; review evidence evidence-1796735739108-j80gy7. Gate: pass (5-record evidence set). `apk done` completed by opencode-lifecycle-sprint; task file state change committed as lifecycle bookkeeping.
