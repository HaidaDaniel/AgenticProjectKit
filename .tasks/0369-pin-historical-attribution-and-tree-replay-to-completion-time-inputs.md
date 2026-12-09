# Task 0369 - Pin historical attribution and tree replay to completion-time inputs

State: doing
Owner: opencode-lifecycle-sprint-2
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: src,docs
Risk: medium
Parallel: false
Depends on: none
Tags: lifecycle-sprint,completion-gate,corrective

## Goal

For tasks in done state, make historical re-proof use completion-time inputs: extend historical tree replay so it fingerprints the same file classes as live capture (symlink targets and submodule/gitlink commits, resolving the EOL/clean-smudge question), and restrict historical attribution approval to the snapshot decision ids validated against the pinned recorded HEAD rather than live state, so post-completion decisions and a moved HEAD cannot alter a historical verdict (H7, H8); additive optional fields only, no identity-hash input mutation, never synthesize PASS.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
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

1. Establish a failing signal before the fix: a minimal reproducer where a completion whose candidate diff includes a symlink or submodule change cannot re-prove historically because tree replay returns undefined for those modes (H7), and where an accept-attribution decision recorded after completion, or a moved HEAD, is honored in historical re-proof (H8); record the observation in the audit directory or task notes.
2. Extend gitCandidateFingerprint (src/core/tasks/index.ts) to fingerprint symlink targets and gitlink/submodule commits consistently with the hashCandidatePart material shapes used by fingerprintChangedFiles, or record a per-path class map at capture time and replay it; resolve the EOL/clean-smudge question explicitly (git show blob versus worktree bytes).
3. In historical mode, restrict attribution approval to snapshot.decisionIds and validate against the pinned candidate/baseline (recorded HEAD) rather than live rev-parse HEAD; keep the live path for the live gate (src/core/tasks/gate.ts, src/core/tasks/index.ts).
4. Additive optional fields only; do not mutate identity-hash inputs; never synthesize PASS.
5. Add tests: a completion with a symlink or submodule change re-proves historically; a post-completion attribution decision is not honored historically; a moved HEAD does not change historical attribution validation; regular-file/blob re-proof still works.

## Acceptance criteria

- Completions whose candidate diff includes symlink or submodule changes re-prove historically (H7 fixed): tree replay fingerprints those classes consistently with live capture.
- Historical re-proof honors attribution approval only from snapshot decisions and validates against the pinned recorded HEAD, not live state (H8 fixed).
- Additive optional fields only; no identity-hash input mutation; never synthesize PASS.
- pnpm quality passes.
- An ADR entry records the tree-replay fingerprinting and attribution-pinning semantics.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits, plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix, and are hypotheses distinguished from proven root cause?
- Does the fix address the root cause rather than only the symptom?

## Counterexample searches

- Search a UI-only defect, an intermittent race, an inaccessible provider, a host without a test framework, and an expensive reproducer.
- Search adjacent inputs, error paths, and repeated execution.

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/decisions.md
- docs/task-system.md

## Notes

- Derived from second corrective pass findings H7 and H8 in docs/audits/2026-12-08-lifecycle-corrective.md; operator confirmed 2026-12-09 as release-blocking and bundled.
- Keep the fix narrow. Reproduce in a throwaway repo or test fixture, not by mutating real task state.
- No implementation patch precedes a documented failing-signal attempt (repository invariant).
- Failing signal recorded before any implementation patch (2026-12-09, local Linux checkout, node --test on a tsc fast-dist build of src/core/tasks/task.test.js). Five new tests were added first; pre-fix result was 4 fail / 1 pass (raw logs tmp/apk/0369-red-run.log, scratch only):
  - H7a symlink candidate: historical re-proof blocked with "Baseline-aware Git comparison could not be established" because gitCandidateFingerprint returned undefined for tree mode 120000.
  - H7b nested-repository candidate (gitlink staged via update-index --cacheinfo 160000): same blocker; mode 160000 was not fingerprinted.
  - H8a accept-attribution decision appended after completion: gate.evidenceIds contained the appended record id instead of the pinned snapshot decision id, because selection took the latest fresh eligible record from live state.
  - H8b post-done split commit touching an approved out-of-scope path: "Scope violation: urgent-hotfix.md" plus the ownership-split diagnostic, because validation ran against live rev-parse HEAD instead of the pinned completion head.
  - H7c characterization (core.autocrlf=true, CRLF worktree over an LF blob): passed both pre-fix and post-fix by design.
- H7 resolution: gitCandidateFingerprint now replays mode 120000 as {type:"symlink", targetBase64} from the committed blob (new gitRevisionBlob helper, git show without filters) and mode 160000 as {type:"nested-repository", commitSha} from the recorded gitlink entry, matching the live fingerprintChangedFiles material shapes and key order exactly; every other mode still fails closed (undefined). Identity-hash inputs and live capture are untouched.
- EOL/clean-smudge question resolved explicitly: the committed blob is canonical for replay while live capture hashes worktree bytes, so configured EOL conversion or clean filters make the two diverge; divergence yields matches=false, comparisonKnown=false, and the existing "Baseline-aware Git comparison could not be established" blocker (fail closed, never a false pass). This matches the pre-existing staged-candidate behavior in "staged candidate checks fail closed on EOL conversion and never run custom clean filters" (task.test.ts) and the no-custom-filter principle; replay never materializes files or runs clean/smudge filters. Documented in ADR-0135 and docs/task-system.md.
- H8 resolution: currentTaskAttributionApproval gained optional decisionIds and pinnedHeadSha; validateTaskAttributionApproval gained optional pinnedHeadSha (validates the bounded baseline..pinned-head history and skips the live working-tree overlap check, which only applies to live validation). The historical gate path passes snapshot.decisionIds and the completion subject headSha only when a completion-time snapshot exists; live callers (review flows, verifyTask, evidence append) are byte-identical. Selection still requires freshness against the completion subject and a registered, non-self actor, so the pinned decision must have been gate-eligible at completion.
- Out-of-scope observation recorded, not fixed: currentTaskAttributionApproval still consults the live agent registry via requireAgent in historical mode; the completion-time snapshot agentIds are enforced separately by the gate. A future task may pin agent eligibility into historical attribution selection.
- Nested-repository reproducer uses a manually staged gitlink (git update-index --add --cacheinfo 160000) instead of git submodule add: resolveContainedRepositoryPath only enforces path containment, so an unregistered nested repository is a valid fixture and keeps the allowed-files scope narrow (no .gitmodules).
- Verification: pnpm typecheck and pnpm lint clean on the working tree; the five focused tests pass post-fix (tmp/apk/0369-green-run2.log, scratch only). Canonical task verification (pnpm test:source, typecheck, lint, build-current) is run once against the committed candidate via apk task verify.
