# Task 0345 - Detect incomplete high-risk verification contracts before implementation

State: done
Owner: opencode-verify-audit
Mode: maintenance
Lane: task-authoring
Type: bugfix
Scope: task-contract,policy,lint,claim,verification,authoring
Risk: high
Parallel: false
Depends on: 0342
Tags: bugfix,policy,lint,task-contract,claim,authoring

## Goal

Detect high-risk task contracts that lack a declared evidence category at creation, lint, and claim preflight, while preserving legacy claim and amendment recovery and keeping the completion gate unchanged.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/cli-commands.md
- src/core/tasks/index.ts
- src/core/tasks/policy.ts
- src/core/audit/lint.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/core/audit/lint.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/policy.ts
- src/core/audit/lint.ts
- src/core/audit/lint.test.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .tasks/archive/**
- package.json
- pnpm-lock.yaml
- .github/**
- .agentic/**
- docs/releases/**

## Steps

1. Reproduce that a high-risk task with no declared evidence category can be created and claimed, leaving only a later gate blocker after implementation.
2. Add one shared contract-readiness check for authoring defects, starting with the high-risk evidence-category requirement, reusing resolveTaskPolicy rather than duplicating policy rules.
3. Reject new task creation with an actionable error when the contract is not ready, while preserving canonical template output and explicit authoring paths.
4. Report the same deficiency in read-only task/repository lint with a bounded finding that points to the exact missing category and remediation.
5. Add a claim preflight warning that detects the deficiency before implementation begins but still permits legacy task claim and recovery so an owner can run an amendment epoch.
6. Ensure backlog promotion and typed templates either produce ready contracts or fail with the same actionable diagnostic.
7. Add regression tests for creation rejection, lint detection, claim warning with successful legacy claim, amendment recovery, and unaffected ready or low-risk tasks.
8. Update task-system and CLI documentation with the authoring preflight contract and recovery path.

## Acceptance criteria

- A high-risk task with no declared evidence category is rejected at creation with an actionable message naming the missing category.
- Lint reports the same deficiency for existing tasks without mutating them.
- Claim warns before implementation for a legacy deficient task but still allows claim so the owner can apply a contract amendment epoch.
- Ready high-risk contracts and low-risk contracts are unaffected.
- Backlog promotion and typed template creation cannot silently produce a deficient high-risk contract.
- Completion policy, evidence integrity, ownership, and candidate binding are not weakened.
- The full source suite and focused policy/lint/claim tests pass.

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

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source","artifact":"test-report:pnpm-test-source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/progress.md

## Notes

- Confirmed during the v0.6.3 verification audit: tasks 0341-0344 were created and claimed without an evidence category despite the high-risk policy, and the blocker appeared only at gate time.
- Legacy tasks must remain recoverable; a claim hard-block would prevent the owner from creating the amendment epoch needed to fix the contract.
