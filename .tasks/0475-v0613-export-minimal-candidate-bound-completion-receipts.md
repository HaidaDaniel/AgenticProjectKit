# Task 0475 - v0.6.13 Export minimal candidate-bound completion receipts

State: done
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: evidence,export,collaboration
Risk: high
Parallel: false
Depends on: 0463,0474
Tags: v0613,provenance,public-api

## Goal

Let a remote reader distinguish a verified completion from a progress note when cards or journals remain private or unpublished.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/gate.ts
- src/core/work/contract.ts
- src/core/collaboration/snapshot.ts
- docs/guides/collaboration.md
- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/commands/task.ts
- src/core/tasks/provenance.ts
- src/core/tasks/diagnostics.ts
- src/core/collaboration/git.ts

## Files allowed to edit

- src/cli/index.ts
- src/cli/command-registry.ts
- src/cli/command.test.ts
- src/cli/commands/task.ts
- src/core/tasks/receipt.ts
- src/core/tasks/provenance.ts
- src/core/tasks/diagnostics.ts
- src/core/collaboration/git.ts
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

1. Define a minimal versioned opt-in JSON receipt for a selected task and candidate. Bind task ID, contract and epoch, reviewed SHA, build identity, required check summaries, review level, gate, lifecycle tip and known omissions. Separate observed, unverified and unavailable.
2. Export to stdout only. Check a receipt against an explicit local revision and independently supplied identity. Make a missing source, changed digest, ambiguous branch and stale review visible. Reuse existing provenance.
3. Test a progress-only claim of completion, missing cards, real current evidence, previous epochs and redaction. Exclude private paths, owners, prompts, arguments, tokens, log contents and arbitrary summaries by default.
4. Test a later HEAD with unchanged task content. Take the reviewed SHA from the review evidence and report historical build identity as unavailable when it cannot be proved. The current launcher alone cannot establish that identity.

## Acceptance criteria

- Only allowlisted fields appear. A missing proof cannot appear as a validated pass. An exported report cannot become gate evidence, restore ownership or prove the identity of its publisher.
- Old worker and snapshot readers remain compatible. Inspection does not append journals, publish a branch or create an automatic reporting channel.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0475-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0475' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0475[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0475-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0475' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0475[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/decisions.md
- docs/guides/collaboration.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0475 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
