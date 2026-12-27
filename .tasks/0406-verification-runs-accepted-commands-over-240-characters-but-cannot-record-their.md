# Task 0406 - Verification runs accepted commands over 240 characters but cannot record their evidence

State: doing
Owner: codex-0406-20261227
Mode: maintenance
Lane: implementation
Type: bugfix
Scope: verification,evidence
Risk: high
Parallel: false
Depends on: none
Tags: invariant,bugfix

## Goal

Prevent verification side effects when the existing evidence format cannot store the command. Preserve compatibility with the installed Orchestrator pin.

## Context files

- AGENTS.md
- .tasks/backlog/verification-command-evidence-limit.md
- docs/task-system.md
- docs/architecture.md
- docs/guides/verification-timeout-recovery.md
- src/core/tasks/index.ts
- src/core/tasks/evidence.ts
- src/core/audit/lint.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/core/tasks/index.ts
- src/core/tasks/evidence.ts
- src/core/audit/lint.ts
- src/core/tasks/task.test.ts
- src/core/audit/lint.test.ts
- src/cli/cli.test.ts
- docs/task-system.md
- docs/guides/verification-timeout-recovery.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Reproduce a 241-unit command and repeated side effects on resume. Check old reader compatibility.
2. Apply the existing evidence command boundary during creation, lint and verification admission before executing any checks.
3. Exercise the CLI and pinned contracts, document recovery and verify the committed distribution.

## Acceptance criteria

- Keep the exact command and existing evidence format. Reject commands over 240 UTF-16 code units or containing CR or LF in structured and legacy input. Leave historical tasks readable.
- Identify the task and check, measured length, unit, limit and remedy. Lint edited active cards. Refuse unsafe verification before starting a run or executing any command, including on resume. Never change existing claims or evidence.
- Cover 240, 241, 293, Unicode, multiline, prior evidence and multiple checks with side effects. Preserve legitimate pass, failure and resume behavior. Obtain independent review and native gate.

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static","evidenceRef":"docs/task-system.md"}`
- `{"id":"regressions","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-concurrency=1 --test-name-pattern \"verification command|structured verification|resume |partial profile|task create|post-claim\" src/core/tasks/task.test.ts src/cli/cli.test.ts src/core/audit/lint.test.ts","evidenceRef":"docs/task-system.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\"","evidenceRef":"docs/task-system.md"}`
- `{"id":"lint-kit","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && node dist/cli/index.js backlog validate && git diff --check HEAD~1 HEAD","evidenceRef":"docs/task-system.md"}`

## Documentation updates

- docs/task-system.md
- docs/guides/verification-timeout-recovery.md
- docs/progress.md

## Notes

- P0 is limited to preventing unrecordable commands. Longer command storage and generic publication failure recovery require separate compatibility work. No release or consumer edits.
- Source backlog: .tasks/backlog/verification-command-evidence-limit.md (Backlog-Id: b411bc2e-95f4-46a7-9e2c-cd71e1456a7f)
- Backlog promotion confirmation: operator-asserted criteria criterion-1, criterion-2, criterion-3; reason: Operator requested the proposed P0 first to avoid interfering with Orchestrator. Reproduced duplicate effects. Keep the 240-unit contract and stop before execution. Use approved amendment and fresh verification for pinned tasks.
