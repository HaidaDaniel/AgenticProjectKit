# Task 0483 - v0.6.13 Promote validated installation guidance after post-tag review

State: todo
Owner: none
Mode: maintenance
Lane: maintenance
Scope: release,documentation,installation
Risk: high
Parallel: false
Depends on: 0482
Tags: v0613,release,invariant

## Goal

Require explicit stable promotion authority and the reviewed post-tag gate before claim. Update the default installation guidance only after the release is proven.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/roadmap.md
- docs/releases/index.md
- docs/releases/intermediate.md
- docs/releases/v0.6.12.md
- docs/releases/orchestration-pin.md
- docs/guides/consumer-migration.md
- docs/guides/installation-identity.md
- docs/delivery/v0612-remote-qualification.md
- docs/delivery/workflow-v0.6.12-post-release.md
- .github/workflows/quality.yml
- scripts/standalone-qualification.mjs
- scripts/qualify-collaboration.mjs
- README.md
- CHANGELOG.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/scope.md

## Files allowed to edit

- README.md
- CHANGELOG.md
- docs/releases/index.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/releases/intermediate.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- src/**
- dist/**
- docs/releases/v0.6.12.md
- docs/releases/v0.6.13.md

## Steps

1. Confirm the original freeze, remote qualification and post-tag records, the annotated object and peeled commit, expert reviews and all prior gates. Check the current remote refs again before changes.
2. Update the stable sentinel, release table, install commands, compatibility notes, CLI guidance and rollback examples together. Preserve v0.6.12 rollback, prior release records, the frozen note and the independent supervised profile. Explain alternate pins, unsupported downgrade data and migration order.
3. Require separate permission for remote changes and integration. Verify hosted checkout and exact documentation tree or proven tree equality. After owner completion and before integration, check the final card-only delta, retained heads and ancestry as a separate follow-up. Never roll consumers forward from this task.

## Acceptance criteria

- The installation index, README, CLI guidance and manual rollback agree with the confirmed release and its original SHA. No new package build, payload edit, tag change, coordinator activation or downstream rollout.
- On missing evidence retain prior guidance. Record the actual hosted and live checks before independent review and gate.

## Verification

- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm quality:static","evidenceRef":"docs/releases/index.md"}`
- `{"id":"stable-proof","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Check separate promotion authority, actual tag identity, post-tag receipts and rollback against the installation examples.","evidenceRef":"docs/releases/index.md"}`
- `{"id":"hosted-tree","type":"manual","required":true,"environment":"ci","profile":"trusted","instruction":"Verify successful hosted quality for the current documentation candidate, checkout revision, job, run attempt and matching tree before review.","evidenceRef":"docs/releases/index.md"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/releases/index.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/guides/dag-integration-recovery.md
- docs/guides/installation-identity.md
- docs/guides/consumer-migration.md
- docs/index.md
- docs/product/maturity-and-compatibility.md
- docs/roadmap.md
- docs/scope.md
- docs/releases/intermediate.md
- docs/progress.md

## Notes

- Target v0.6.13. Follow the pinned planning handoff at docs/handoff/v0.6.13.md. Use a serial task branch from the confirmed integration tip. Preserve existing pins, private data and previous evidence.
- Commit the scoped candidate including progress before verification. Run task verify with --profile all and a suitable timeout. Record real external observations after the final run. Require fresh review under task policy, native gate and owner completion. Commit only the card for the final transition.
