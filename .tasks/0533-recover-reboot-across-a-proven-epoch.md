# Task 0533 - Recover a rebooted verification through a proven predecessor epoch

State: doing
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: verification,recovery
Risk: high
Parallel: false
Depends on: 0532
Tags: v0615,provenance,recovery

## Goal

Restore 0520 after recorded progress-note drift during a handoff. Preserve the full candidate through a native verification epoch and allow the original owner to settle one interrupted verification from its direct predecessor after a proven Linux reboot.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/handoff/v0.6.15.md
- docs/guides/verification-timeout-recovery.md
- docs/guides/restart-inspection.md
- src/core/tasks/verification-processes.ts
- src/core/tasks/verification-runs.ts
- src/core/tasks/index.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/tasks/verification-runs.ts
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- docs/guides/verification-timeout-recovery.md
- docs/guides/restart-inspection.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .tasks/**
- .agentic/**
- .github/**
- src/core/repository/**
- src/core/workspaces/**
- src/core/tasks/gate.ts
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Inspect the 0520 handoff and test the same block, progress note, release and reclaim sequence on a disposable repository. Preserve all real records.
2. Validate a direct local predecessor of a conservative linear epoch. Keep the current owner, checkout, file scope and baseline checks, contract pin and all 0532 process, receipt and system journal requirements.
3. Test success and refusal, document limits, build dist, verify and obtain independent review. Complete through the native gate before using the reviewed build for 0520.

## Acceptance criteria

- Only an active original owner with a proven direct predecessor on the same local history and unchanged material contract may settle the named prior run. Reject ambiguous chains, amendments, intervening owners, missing carried paths and unrelated history. Leave ordinary verification, same-baseline recovery and workspace operations unchanged.
- No check execution, credit, synthetic approval or rewrite during recovery. Preserve prior evidence and stale results. Run all checks anew on 0520 after settlement.
- Include regression tests for handoff drift, conservative epoch carry and refusal paths. Keep prior history, boot proof and concurrent settlement protections intact.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"recovery","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern '0533|0532|verification epoch|guardian|^guarded verification|^verification detects|verification run journal|interrupted verification' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/guides/verification-timeout-recovery.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync"}`

## Documentation updates

- docs/guides/verification-timeout-recovery.md
- docs/guides/restart-inspection.md
- docs/task-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/progress.md

## Notes

- Operator-approved corrective task for 0520 in v0.6.15. No publication or downstream changes.
