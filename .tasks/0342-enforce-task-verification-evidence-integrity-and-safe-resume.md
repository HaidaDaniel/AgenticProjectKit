# Task 0342 - Enforce task verification evidence integrity and safe resume

State: done
Owner: opencode-verify-audit
Mode: maintenance
Lane: verification
Type: security
Scope: verification,evidence,gate,ownership,candidate,cli
Risk: high
Parallel: false
Depends on: 0341
Tags: security,verification,evidence,gate,resume,candidate

## Goal

Pin automated verification to the claimed material contract and task owner, add safe opt-in resume reuse of current-candidate pass evidence, prevent partial-run evidence shadowing, and validate task directory inputs.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/evidence.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/evidence.ts
- src/core/tasks/task.test.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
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

1. Reproduce that a post-claim material task-contract change (weakened verification, widened allowed files, removed forbidden files, or changed dependencies) currently permits fresh verify and gate pass without an amendment epoch.
2. Add a shared contract-pin diagnostic that compares the current material task contract to the authoritative claim or latest epoch hash/snapshot, and fails verify and gate closed on a mismatch; accept only a validated amendment epoch.
3. Bind gate-eligible automated verification evidence emitted by verifyTask to the registered task owner when the task has an owner, without breaking diagnostic ownerless verification.
4. Add an explicit opt-in resume mode that reuses only current-candidate, gate-eligible PASS evidence for the same task, owner, check identity, command or apkOperation, artifact, and candidate subject, and never appends fabricated PASS records for reused checks.
5. Ensure resume invalidates on candidate, material contract, baseline/epoch, dependency, owner, check, command, artifact, or reconciliation change, and fails closed on unknown or stale subjects.
6. Stop partial-profile and file-only verification runs from appending not-run records that shadow existing current passes; preserve deliberate manual/live/CI shadowing rules.
7. Validate taskDirectory lexically in findTaskFile and verifyTask so absolute, traversal, Windows-absolute, UNC, and dot-segment values fail with an actionable containment error instead of a generic Task file not found.
8. Add regression tests for contract weakening, owner mismatch, resume reuse, resume invalidation, partial-profile retention, forged-PASS rejection, and absolute/relative task directory handling.
9. Update task-system and CLI documentation for contract pinning, owner-bound evidence, resume invariants, and task directory validation.

## Acceptance criteria

- A post-claim material contract change cannot be re-verified or gated without a validated operator amendment epoch.
- Gate-eligible automated verification evidence is owned by the current task owner; ownerless verification stays diagnostic-only.
- Resume reuses only exact current-candidate gate-eligible passes with matching check identity and provenance, and re-executes anything stale, changed, unknown, or previously failed.
- Resume cannot fabricate automated evidence, cannot bypass the gate, and invalidates on candidate, contract, baseline, dependency, owner, command, artifact, or reconciliation changes.
- Partial-profile and file-only runs do not shadow existing current passes, while documented manual/live/CI shadowing remains intact.
- absolute and traversal taskDirectory values produce an actionable validation error in direct API use.
- Existing focused tests and the full source suite pass.

## Correctness assumptions

- Inputs, callers, and dependencies may be malicious or compromised.

## Invariants

- Unauthorized actors cannot cross the protected capability boundary.

## Required evidence

- Negative-path, fail-closed, leakage, privilege, and auth-boundary results.

## Review questions

- Is any default, error path, or fallback more permissive than the success path?

## Counterexample searches

- Search missing credentials, confused deputy, privilege escalation, injection, and secret-in-log paths.

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source","artifact":"test-report:pnpm-test-source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md

## Notes

- Independent security audit reproduced a post-claim contract weakening that passed verify and the completion gate because verify and gate do not compare the current contract hash with the claim baseline.
- Independent correctness audit reproduced that a partial --profile rerun appends not-run and shadows an earlier current pass.
- No generic force, evidence editing, or gate bypass is permitted; reuse must preserve original provenance and assurance.
