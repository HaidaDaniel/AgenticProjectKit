# Task 0460 - v0.6.13 Unify operational paths for init adoption and diagnostics

State: doing
Owner: apk-v0613
Mode: maintenance
Lane: maintenance
Scope: init,adoption,gitignore,diagnostics
Risk: high
Parallel: false
Depends on: 0457
Tags: v0613,gitignore,safety-diagnostic

## Goal

Account for verification logs, the append lock and the journal on fresh and existing projects without hiding source or rewriting local history.

## Context files

- AGENTS.md
- docs/task-system.md
- src/core/tasks/verification-runs.ts
- src/core/config/paths.ts
- src/core/init/index.ts
- src/core/docs/adopt.ts
- src/core/doctor/index.ts
- src/core/docs/context.ts
- src/core/audit/lint.ts
- .gitignore
- src/core/init/init.test.ts
- src/core/docs/adopt.test.ts
- docs/guides/brownfield-adoption.md
- docs/guides/verification-timeout-recovery.md

## Files allowed to edit

- src/core/init/index.ts
- src/core/init/operational-paths.ts
- src/core/docs/adopt.ts
- src/core/doctor/index.ts
- src/core/docs/context.ts
- src/core/audit/lint.ts
- .gitignore
- src/core/init/init.test.ts
- src/core/docs/adopt.test.ts
- docs/guides/brownfield-adoption.md
- docs/guides/verification-timeout-recovery.md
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

1. Compare init ignore entries, tracked operational inventory, context exclusions, adoption and doctor against paths used by verification. Share an explicit manifest with distinct ignore, inspection and exclusion semantics.
2. Cover .agentic/verify/, .agentic/verification-runs.append.lock and .agentic/verification-runs.jsonl. Preserve configuration, unrelated ignore lines, negations and keep files. Check effective ignoring and tracked entries even when a parent ignore or global rule exists.
3. Offer a read-only diagnosis and an explicit additive adoption preview. Show what to preserve before manual remediation. Never delete logs, remove locks, untrack a file or ignore the whole .agentic directory.

## Acceptance criteria

- Fresh init and repeated adoption are idempotent. A tracked log, stale lock, wildcard log rule and later negation are distinguishable. The config stays trackable.
- Untracked operational files do not leak into content selection. A tracked artifact remains visible to diagnostics without reading its contents.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0460-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0460' src/core/init/init.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0460[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0460-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0460' src/core/docs/adopt.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0460[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/guides/brownfield-adoption.md
- docs/guides/verification-timeout-recovery.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Name the focused top-level regression tests starting with 0613-0460 in each listed test file. Require a named pass per file, inspect the selected cases and reject any skipped or TODO scenario. Record outcomes and limits in docs/progress.md before candidate verification.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
- Regenerate committed dist from source. Limit generated changes to the corresponding inputs. No release, remote mutation or consumer edits.
