# Task 0511 - Guard completion against uncommitted files hidden from task attribution

State: doing
Owner: codex-0614-final
Mode: maintenance
Lane: maintenance
Scope: tasks,completion
Risk: high
Parallel: false
Depends on: 0513
Tags: corrective

## Goal

Prevent new completions from silently relying on in-scope pre-claim or Git-ignored files absent from the candidate while preserving existing ownership rules.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0614-final.md
- docs/handoff/v0614-capture.md
- docs/releases/v0.6.14.md
- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/workflow.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/gate.ts
- src/core/tasks/workflow.ts
- src/core/tasks/task.test.ts
- docs/task-system.md
- docs/decisions.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- package.json
- pnpm-lock.yaml
- .github/**

## Steps

1. - Reproduce false confidence for unchanged pre-claim dirt and ignored implementation paths. Inspect gate and completion recapture.
2. - Check for in-scope excluded files in active Git tasks without assigning ownership, reading ignored content, changing existing files or altering historical replay.
3. - Test literal paths and patterns, unrelated files and committed recovery. Document tradeoffs and rebuild dist.

## Acceptance criteria

- Active completion refuses ambiguous in-scope pre-existing dirt and ignored files with useful guidance. Unrelated dirt, bookkeeping and historical completions keep their existing semantics.
- No automatic staging or cleaning. Recheck the guard at completion before persisting evidence.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern='^0511|^claim baseline attributes|^release and reclaim keeps|^done task gate fails closed when the committed tree|^050[68]|^0613-04(75|87|88|96)' src/core/tasks/task.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/progress.md

## Notes

- Use independent review and a separate lifecycle commit. Preserve existing evidence.
