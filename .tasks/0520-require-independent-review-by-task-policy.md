# Task 0520 - Allow an explicit independent review requirement on ordinary tasks

State: doing
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: tasks,policy,review
Risk: high
Parallel: false
Depends on: 0519
Tags: v0615,review,provenance

## Goal

Give a project an enforceable review-independent tag for a medium-risk task without changing its risk, routing or budget.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- src/core/tasks/policy.ts
- src/core/tasks/gate.ts
- src/core/work/index.ts
- src/core/tasks/inspect.ts
- docs/cli-commands.md
- scripts/apk-review-regression.mjs

## Files allowed to edit

- src/core/tasks/policy.ts
- src/core/tasks/gate.ts
- src/core/work/index.ts
- src/core/tasks/inspect.ts
- src/core/tasks/index.ts
- src/core/tasks/receipt.ts
- src/core/tasks/review.ts
- src/core/docs/prompt.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- dist/**
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- package.json
- README.md

## Steps

1. Add the exact review-independent task tag as an assurance floor. Keep stricter policy and all existing evidence requirements. Explicitly document that INTERACTIVE only opts in to a client workflow.
2. Project the rule consistently in inspect, worker handoff, gate, review, done and receipt. Model diversity and project launch authority stay with the consumer.
3. Use a synthetic medium test task with INTERACTIVE and review-independent. Test a different registered reviewer, a same-owner refusal, missing evidence, stale pass, rework, restart and clean completion. Test its untagged control.

## Acceptance criteria

- A successful check with no verdict requires nextRole review and blocks completion. The canonical policy is independent, with independentReview true and reviewLevel independent. A current negative requests fix. Only a current eligible pass satisfies review.
- No mandatory semantics are silently downgraded for older tools. Unknown capabilities cannot approve a supervised run. The tag creates no assignment and starts no client. Existing contracts do not change automatically.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"focused","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/task-system.md"}`
- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
- block: Linux guardian boot changed after verify-1798842784294-faevc0. File-only recovery verify-1798844226536-kxc7yw left containment unresolved. Preserve receipts and require supported settlement before full verification.
- block: Progress note restored before reclaim caused an intervening handoff fingerprint. APK refused reboot settlement. Preserve original run verify-1798842784294-faevc0 and full diff pending authorized recovery across verification epochs.
- block: Gate requires proof of the original progress note at the first same-owner handoff. Preserve all evidence pending 0534.
