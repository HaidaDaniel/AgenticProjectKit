# Task 0496 - v0.6.13 Bind receipt identity to the actual build

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: tasks,evidence,cli
Risk: high
Parallel: false
Depends on: 0495
Tags: v0613,corrective

## Goal

Make a verified receipt distinguish two different builds that carry the same version, and accept annotated release tags as revisions.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/tasks/apk-verification.ts
- src/core/tasks/receipt.ts
- src/core/tasks/evidence.ts
- scripts/standalone-qualification.mjs

## Files allowed to edit

- src/core/tasks/apk-verification.ts
- src/core/tasks/receipt.ts
- src/core/tasks/index.ts
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- src/cli/commands/task.ts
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

1. Reproduce by copying dist, changing one file and calling currentApkIdentity. Both builds return agentic-project-kit@0.6.13:current-process, so a receipt from one verifies against the other.
2. Include a digest of the loaded package content in the recorded identity. Compute it once per verification run. The stored value must stay within the 120-character limit of v0.6.12 readers.
3. Treat evidence with the old version-only identity as unverified in receipts. Never upgrade it from the current launcher. Document how a checker obtains the expected identity independently.
4. Resolve annotated tags to their commit in --rev and --branch. v0.6.12 is an annotated tag and is currently reported as missing although the message lists tag refs.
5. Keep the check lines printed by task verify for shell checks as they were before 0488. That change inserted resolved=<identity> before artifact= and deterministically breaks the test CLI manual artifact recording keeps artifact and observer evidence references distinct. Do not relax that test.
6. Add 0613-0496 tests in both listed test files for two builds with one version, old evidence, an annotated tag and a tag that does not point to a commit.

## Acceptance criteria

- A receipt made by one build is refused for a different build with the same version.
- Version-only evidence never reaches verified. v0.6.12 still reads the new records.
- An annotated tag resolves to its commit.
- The existing manual artifact test passes unchanged and the full source suite passes.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0496-1.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0496' src/core/tasks/task.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0496[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"regression-2","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0496-2.tap && node --import tsx --test --test-reporter=tap --test-name-pattern='^0613-0496' src/cli/cli.test.ts >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0496[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"suite","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source","evidenceRef":"docs/progress.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/cli-commands.md
- docs/decisions.md
- docs/guides/collaboration.md
- docs/progress.md

## Notes

- Found by the 0492 review of stage eae4adda76b7b1e18b0c74a8cd8183c50fa36fe5. Keep completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
