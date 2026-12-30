# Task 0467 - v0.6.13 Size budgeted context without decoding unrelated assets

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: context,budgets,performance
Risk: high
Parallel: false
Depends on: 0465
Tags: v0613,invariant

## Goal

Remove full-repository UTF-8 reads from budgeted context and prompt selection while retaining required inputs, ordering and budget semantics.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/context-system.md
- src/core/scanners/index.ts
- src/core/docs/context.ts
- src/core/docs/prompt.ts
- src/core/audit/lint.ts
- src/core/docs/context.test.ts
- src/core/docs/prompt.test.ts

## Files allowed to edit

- src/core/docs/context.ts
- src/core/docs/prompt.ts
- src/core/scanners/index.ts
- src/core/audit/lint.ts
- src/core/tasks/inspect.ts
- src/core/docs/context.test.ts
- src/core/docs/prompt.test.ts
- docs/context-system.md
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

1. Instrument file reads and bytes before selection. Filter declared exclusions and operational files, narrow candidates, use metadata for known regular files and load content only for selected operations that need text.
2. Keep canonical rounded UTF-8 byte units, required-over-budget behavior, ties, section selection and missing-file fallback. Define handling of malformed text and binary selections. Preserve containment and bound concurrency.
3. Test multibyte text, CRLF, duplicates, zero-length inputs, missing paths, nonregular files, excluded media and a large synthetic mixed repository. Compare context, prompt and the batch reader.

## Acceptance criteria

- Unselected binary assets incur zero content reads for sizing. Valid text selections and unit totals match the old implementation, including individual rounding. Required files never silently disappear.
- Disabling a budget keeps the previous path. File changes during selection do not produce a false complete result. Record counters as well as elapsed time.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0467-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0467' src/core/docs/context.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0467[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0467-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0467' src/core/docs/prompt.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0467[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/context-system.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0467 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
