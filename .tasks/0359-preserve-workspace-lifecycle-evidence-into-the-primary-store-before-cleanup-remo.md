# Task 0359 - Preserve workspace lifecycle evidence into the primary store before cleanup removes it

State: done
Owner: opencode-v066-continuation
Mode: maintenance
Lane: workspace-governance
Type: feature
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0354,0358,0362,0363,0364,0365,0366,0367
Tags: lifecycle-sprint,evidence-preservation

## Goal

Workspace cleanup preserves workspace-local lifecycle evidence (evidence.jsonl, task-baselines.jsonl, runs journals) into the primary store before worktree removal: read with containment bounds, parse fail-closed, conflict-check ids against the merged primary view (identical records dedup-skip; same-id-different-content holds with the primary untouched), append verbatim under the evidence append lock, verify the post-append merged read by count and digest, and record a bounded preservation receipt; ignored lifecycle data becomes a preservation trigger instead of a cleanup hold; non-lifecycle ignored artifacts (node_modules, .next, tmp) remain holds unless an explicit owner-authorized discard is provided.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md

## Files allowed to edit

- src/core/workspaces/**
- src/core/tasks/evidence.ts
- src/core/repository/**
- src/cli/commands/workspaces.ts
- docs/task-system.md
- docs/decisions.md
- dist/**

## Files forbidden to edit

- .agentic/**

## Steps

1. Implement the preservation protocol in removeWorkspaceLocked between the final recheck and native git worktree removal.
2. Re-read and digest-compare workspace lifecycle files immediately before removal to close the post-recheck append window.
3. Record a bounded preservation receipt (copied record ids and digest) in an existing durable location (runs journal or preservation note).
4. Make preservation idempotent: re-running cleanup after a partial preservation must not duplicate or conflict (identical records collapse via the existing dedup).
5. Update the unified eligibility model so ignored lifecycle paths trigger preservation instead of holding cleanup; keep the disposable-versus-preservable taxonomy conservative: default hold for non-lifecycle ignored content, with an explicit owner-authorized discard flag design (REQUIRES OWNER DECISION - implement default hold, document the flag proposal, never silently discard).
6. Update docs/task-system.md cleanup contract and add an ADR; document the residual TOCTOU boundary explicitly.
7. Add tests: cleanup of a done workspace with unique evidence yields a primary merged read containing the exact record set; same-id-different-content across workspaces holds with the primary byte-identical; malformed line holds with a diagnostic and zero mutation; concurrent append between preservation and removal is preserved or held, never silently deleted; idempotent rerun.

## Acceptance criteria

- reproduction E/F: cleanup of a workspace with trapped unique evidence succeeds and the evidence survives in the primary merged read
- apk task evidence for the affected task shows the preserved records after removal
- conflict and malformed counterexamples hold fail-closed with the primary untouched
- pnpm quality passes
- an ADR entry records the preservation protocol and the taxonomy decision

## Verification

- `{"id":"focused-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:source"}`
- `{"id":"typecheck","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm typecheck"}`
- `{"id":"lint","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm lint"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md

## Notes

- Avoid unrelated refactors.
- Preservation must account for every new authoritative record format from the corrective tasks (0362 exclusion-set field, 0363 completion-time snapshot, 0364 recovery/idempotency records, 0365-0367 journal validation, publication/recovery protocol, and run-ownership coordination); rewired 2026-12-08 per the corrective audit decision.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
