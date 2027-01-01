# Task 0508 - Bind completion receipts to the completion commit

State: doing
Owner: claude-0614-fix
Mode: maintenance
Lane: maintenance
Scope: tasks,receipts
Risk: high
Parallel: false
Depends on: 0507
Tags: corrective

## Goal

Never verify a receipt at a commit that lacks the completed implementation.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/receipt.ts
- docs/cli-commands.md

## Files allowed to edit

- src/core/tasks/receipt.ts
- src/core/tasks/task.test.ts
- docs/cli-commands.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- package.json
- pnpm-lock.yaml
- .github/**

## Steps

1. Reproduce verification and review of uncommitted work, followed by the commit and done. The receipt names the earlier review commit and verifies there.
2. Take the candidate from the completion record when it exists. Keep the review commit as review data. Accept a different review commit only beside a completion-bound candidate with a passing review.
3. Reject receipts whose candidate came from review evidence and ask for a new export. Document the rule and rebuild dist.
4. Repeat the receipt group with full logs to look for the cause of its single unexplained failure. Record the result without guessing.

## Acceptance criteria

- The reproduced task verifies at the completion commit and its descendants only. The earlier commit and a side branch without the work fail, also with an explicit candidate.
- An older receipt bound to review evidence fails with a request to export again. Stale or missing required reviews and unrelated explicit candidates still fail. Superseded optional reviews still pass.

## Verification

- `{"id":"regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern='^050[68]|^0613-04(75|87|88|96)' src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/progress.md

## Notes

- Use the handoff in docs/handoff/v0614-corrections.md. Require a separate reviewer. Keep release/v0.6.14 and published evidence unchanged until 0509.
