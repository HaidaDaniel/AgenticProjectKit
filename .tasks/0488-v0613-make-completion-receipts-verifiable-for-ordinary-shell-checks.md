# Task 0488 - v0.6.13 Make completion receipts verifiable for ordinary shell checks

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: tasks,evidence,cli
Risk: high
Parallel: false
Depends on: 0487
Tags: v0613,corrective

## Goal

Let a genuine completed task with only shell verification checks produce a receipt that can reach verified, without trusting the current launcher as historical proof.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/receipt.ts
- src/core/tasks/apk-verification.ts
- src/core/tasks/evidence.ts
- src/core/tasks/index.ts

## Files allowed to edit

- src/core/tasks/receipt.ts
- src/core/tasks/apk-verification.ts
- src/core/tasks/evidence.ts
- src/core/tasks/index.ts
- src/cli/commands/task.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/cli-commands.md
- docs/decisions.md
- docs/guides/collaboration.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- docs/releases/**

## Steps

1. Reproduce with task 0480. Its gate passes, but build.identity is null because resolvedApkIdentity is recorded only for apkOperation checks, so receipt check always exits 1.
2. Record the identity of the APK process that runs verification on evidence for shell checks too. Confirm that v0.6.12 readers accept the resulting records or document the limit.
3. Resolve HEAD and unambiguous abbreviated commits in --rev, or reject them with a message naming the accepted forms. Currently HEAD is reported as a missing source object.
4. Test the full path through real task verify, review, done, receipt and receipt check with 0613-0488 tests in both listed test files. Do not inject the identity through a stubbed operation runner.

## Acceptance criteria

- A new task with only shell checks reaches verified with the matching identity and is refused with a different one.
- Evidence without a recorded identity stays unavailable. No historical identity is inferred from the current launcher.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0488-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0488' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0488[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0488-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0488' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0488[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/decisions.md
- docs/guides/collaboration.md
- docs/progress.md

## Notes

- Found by the 2026-12-31 review of stage 707ffb1af67acea130b96284e420d66770a77fbc. Corrective work for v0.6.13; keep the completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
