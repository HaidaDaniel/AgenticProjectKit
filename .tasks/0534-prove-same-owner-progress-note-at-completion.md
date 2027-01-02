# Task 0534 - Prove a same-owner progress note across a blocked handoff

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

Prove the original 0520 progress note for completion after conservative recovery. Preserve ADR-0142, mandatory checks and independent review. Never rewrite ownership records or infer an operator override.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/handoff/v0.6.15.md
- docs/guides/restart-inspection.md
- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/workflow.ts
- src/core/tasks/task.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- docs/guides/restart-inspection.md
- docs/task-system.md
- docs/decisions.md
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

1. Reproduce the refusal after a same-owner block, progress note, release, claim and conservative epoch in a disposable Git fixture. Check the saved 0520 note against the recorded fingerprint.
2. Require positive proof of a single inserted progress note from a dedicated committed snapshot on the reviewed history. Preserve ordinary handoff rules, source-local ownership, candidate checks and review. Reuse the proof for live gate, done and historical replay.
3. Test adverse inputs, successful completion, historical replay and later unrelated work. Document boundaries. Independently review and complete the corrective task through APK before using its reviewed build on 0520.

## Acceptance criteria

- Only an unchanged owner, contract and handoff HEAD can qualify. Require exact agreement between release and reclaim. The sole discrepancy at block must be the allowed docs/progress.md, carried through a validated direct epoch. Require a regular non-executable text file and exact fingerprint on a bounded linear committed history.
- Reject a missing or changed note, extra discrepancies, changed owners or contracts, ambiguous or incomplete proof. No authorization from stashes, live files or later history. Keep the pinned ownership trail, existing audit checks, current evidence and independent review requirements.
- Preserve the exact note on the original 0520 branch after 0534 completion. Verify and review the complete candidate again, require a passing native gate and check historical replay after completion and integration.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"recovery","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern '0534|0533|F08 completion ownership|completion ownership|ownership history|handoff|verification epoch' src/core/tasks/task.test.ts","evidenceRef":"docs/guides/restart-inspection.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync"}`

## Documentation updates

- docs/guides/restart-inspection.md
- docs/task-system.md
- docs/decisions.md
- docs/progress.md

## Notes

- Operator-approved corrective task for 0520 in v0.6.15. No publication or downstream changes.
