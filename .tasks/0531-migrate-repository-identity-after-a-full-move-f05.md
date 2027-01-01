# Task 0531 - Migrate repository identity after a full move (F05)

State: todo
Owner: none
Mode: maintenance
Lane: implementation
Type: migration
Scope: workspaces,lifecycle,cli
Risk: high
Parallel: false
Depends on: none
Tags: corrective,f05,migration

## Goal

Let the owner of a complete relocated APK repository continue existing and new work without replaying completed tasks or trusting foreign history.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/architecture.md
- docs/decisions.md
- docs/audits/f05-relocation.md
- docs/research/v066-lifecycle/repository-identity-and-portability.md
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/repository/lifecycle-preservation.ts
- src/core/repository/lifecycle-sources.ts
- src/core/repository/lifecycle-publication.ts
- src/core/tasks/gate.ts

## Files allowed to edit

- src/core/repository/lifecycle-*.ts
- src/core/workspaces/index.ts
- src/core/workspaces/reservations.ts
- src/core/workspaces/branch-plan.ts
- src/core/workspaces/relocation*.ts
- src/core/tasks/lock.ts
- src/core/tasks/index.ts
- src/core/tasks/claim-recovery.ts
- src/core/status/index.ts
- src/core/doctor/index.ts
- src/cli/commands/workspaces.ts
- src/cli/command-registry.ts
- src/core/config/mutation-boundary.test.ts
- src/core/tasks/lifecycle-worktree.test.ts
- src/core/tasks/task.test.ts
- src/core/doctor/doctor.test.ts
- src/cli/cli.test.ts
- scripts/qualify-f05.mjs
- docs/task-system.md
- docs/architecture.md
- docs/decisions.md
- docs/cli-commands.md
- docs/product/maturity-and-compatibility.md
- docs/guides/repository-relocation.md
- docs/progress.md
- docs/audits/f05-qualification.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- src/core/tasks/gate.ts
- package.json
- pnpm-lock.yaml
- docs/releases/**

## Steps

1. Reproduce the v0.6.14 failure in disposable Git repositories with real APK verification, review and cleanup. Pin the pre-move proof and inventory. Include a previously moved backup with no source host or prior export.
2. Specify the trust boundary and crash protocol in an ADR. Diagnose relocation from status and doctor, including receipts without live records. Add a bounded read-only CLI preview with exact blockers and a plan digest.
3. Check source membership and destination bindings. Require explicit owner confirmation of the exact plan. Revalidate under writer exclusion and publish a recoverable mapping for immutable receipts and current ownership.
4. Exercise retry, interruption and rollback. Add a self-checking scripts/qualify-f05.mjs that exercises old and new tasks through the built CLI on disposable repositories under tmp/apk/. Document backup, Git repair, APK upgrade, migration, validation and recovery. Rebuild dist.

## Acceptance criteria

- Preview changes no files or refs. Bind the original root, canonical destination, Git objects, native registrations and administrative pointers, branches, workspace markers, owners, claims, reservations, journals and exact receipt digests. Detect incomplete, mixed or changed inputs before writing.
- Prove continuity against independent source or backup evidence and a confirmed owner decision. Refuse foreign data, a matching remote or ancestry alone, stale approval, duplicate authority, path escapes, broken links, conflicting ownership, pending operations and concurrent writers. Explain what a byte-identical copy cannot prove.
- Keep historical IDs, journals, reviews, verification and receipts byte-for-byte intact. Admit only individually proven sources. Never skip a rejected receipt, relax Gate, rewrite history, infer new ownership or synthesize a pass.
- Restore managed registrations, checkout and branch reservations and active claims with the same owners. Preserve dirty work and unmanaged trees. Repeated apply is a no-op. Faults at each publication step permit resume or guarded rollback without losing later writes or exposing partial authority.
- Test Linux rename, mount change and cross-host-style restore with different file identities. Exercise 32 live trees including 29 managed and three preserved receipts, plus a receipt-only case. Recheck historical Gate and identical selected evidence without replaying old commands. Resume an open task and verify, independently review and complete a fresh task in an existing checkout.
- Record before and after observations, negative tests and rollback in docs/audits/f05-qualification.md. Supply exact tested commands for an already moved Image Agent using a pinned fixed build. Never operate on Image Agent or publish a release in this task.

## Correctness assumptions

- A complete offline backup may be available only at its new path. The old machine can be unavailable.

## Invariants

- Historical proof is immutable. One mapping cannot authorize an unlisted source or a second writer.

## Required evidence

- Record the Linux migration matrix and independent adverse cases in docs/audits/f05-qualification.md.

## Review questions

- Can a foreign receipt acquire authority or an interrupted update make two owners valid?

## Counterexample searches

- Try a copied fork with identical refs and a substituted receipt. Interrupt publication and introduce a conflicting owner before retry.

## Verification

- `{"id":"quality","type":"automated","required":true,"environment":"local","profile":"integration","command":"pnpm quality:ci"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`
- `{"id":"qualification","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/qualify-f05.mjs && test -s docs/audits/f05-qualification.md && test -s docs/guides/repository-relocation.md","evidenceRef":"docs/audits/f05-qualification.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/task-system.md
- docs/architecture.md
- docs/decisions.md
- docs/cli-commands.md
- docs/product/maturity-and-compatibility.md
- docs/guides/repository-relocation.md
- docs/progress.md

## Notes

- P1 development priority. The reported Image Agent incident is related to .tasks/backlog/f05-repository-relocation-portability.md. Its broader portability criterion remains unconfirmed.
- Use a separate reviewer. Preserve the v0.6.14 failure as a control. The 32-worktree limit remains in force.
