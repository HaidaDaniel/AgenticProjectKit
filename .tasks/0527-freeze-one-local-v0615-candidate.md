# Task 0527 - Freeze and qualify one local v0.6.15 candidate

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: packaging,qualification
Risk: high
Parallel: false
Depends on: 0526,0535,0536,0537,0538
Tags: v0615,provenance

## Goal

Produce one immutable locally qualified payload with a tested v0.6.14 rollback and the existing validated installation marker.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/handoff/v0.6.15.md
- docs/delivery/v0.6.15.md
- docs/releases/index.md
- docs/engineering/documentation-maintenance.md
- docs/releases/intermediate.md
- docs/releases/orchestration-pin.md
- docs/delivery/workflow-v0.6.14-post-release.md
- package.json
- scripts/apk-review-regression.mjs
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs
- scripts/qualify-consumers.mjs
- scripts/check-release-head.mjs
- docs/releases/v0.6.14.md
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts

## Files allowed to edit

- package.json
- src/core/tasks/task.test.ts
- src/cli/cli.test.ts
- docs/releases/index.md
- docs/releases/v0.6.15.md
- dist/**
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- pnpm-lock.yaml
- docs/releases/orchestration-pin.md
- README.md

## Steps

1. Inspect the outputs of the completed prerequisites before work. Read scripts/qualify-v0615.mjs, docs/delivery/v0615-consumer-matrix.md. Stop on a missing or unverified input.
2. Reconcile the released control, every predecessor gate and the accepted matrix. Check tag absence and existing candidate refs. Resolve an unexpected object before writing. Confirm exact Node and pnpm versions from the working release workflow.
3. Set the candidate version to 0.6.15, update only the package statement in the release index and add the candidate note, changed review semantics, migration requirements and limits. Keep the v0.6.14 validated sentinel, examples and historical controls. Rebuild dist and commit the payload before canonical verification.
4. Use the committed candidate in a clean checkout. Run the checks below once with a sufficient command timeout. Keep logs under the Git common directory keyed by SHA. Require independent review of the cumulative release diff, all control results and the actual installed distribution.
5. On success retain the exact reviewed candidate commit and tree for release/v0.6.15. Keep the separate completion commit on stage. Preserve prior evidence on any failure. A changed candidate must repeat qualification.

## Acceptance criteria

- Frozen install, quality and coverage, current dist, standalone six groups, earlier 13 consumer scenarios, new adapter matrix, collaboration, unmodified review regression and v0.6.14 downgrade control pass on the same commit.
- Stage bookkeeping is distinct from the freeze. Record candidate SHA, tree, artifact identities and proof location outside the frozen tree. No tag, remote mutation, default promotion, consumer upgrade or unpublished dependency.

## Verification

- `{"id":"frozen","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test \"$(node -v)\" = v22.24.0 && test \"$(pnpm --version)\" = 12.31.0 && test -z \"$(git status --porcelain)\" && pnpm install --frozen-lockfile && git diff --exit-code -- pnpm-lock.yaml"}`
- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"report","command":"d=$(git rev-parse --git-common-dir)/apk-qualification/$(git rev-parse HEAD) && mkdir -p \"$d\" && pnpm release:check >\"$d/quality.log\" 2>&1 && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\"","evidenceRef":"docs/releases/v0.6.15.md"}`
- `{"id":"harness","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/standalone-qualification.test.mjs scripts/qualify-consumers.test.mjs scripts/consumer-compatibility.test.mjs scripts/check-release-head.test.mjs scripts/qualify-v0615.test.mjs"}`
- `{"id":"standalone","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"d=$(git rev-parse --git-common-dir)/apk-qualification/$(git rev-parse HEAD) && node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.14 --output \"$d/local.json\""}`
- `{"id":"collaboration","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"d=$(git rev-parse --git-common-dir)/apk-qualification/$(git rev-parse HEAD) && node scripts/qualify-collaboration.mjs >\"$d/collaboration.json\""}`
- `{"id":"consumers","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"d=$(git rev-parse --git-common-dir)/apk-qualification/$(git rev-parse HEAD) && node scripts/qualify-consumers.mjs --local >\"$d/consumers.json\""}`
- `{"id":"adapter","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/qualify-v0615.mjs --package-dir ."}`
- `{"id":"review-regression","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/apk-review-regression.mjs ./dist/cli/index.js"}`
- `{"id":"drift","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check HEAD^ HEAD && git diff --exit-code && git diff --cached --exit-code && test -z \"$(git status --porcelain --untracked-files=all)\" && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/releases/index.md
- docs/releases/v0.6.15.md
- docs/progress.md

## Notes

- Check the committed change, get a separate read-only review and complete through the owner gate. Commit the lifecycle change separately. No publication or downstream writes.
