# Task 0337 - Reconcile all live workspace instructions with the canonical coordinator contract

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: docs
Scope: policy,instructions,docs,cli,tests,exporters
Risk: high
Parallel: false
Depends on: 0335
Tags: final-stabilization,policy,instructions,p1

## Goal

Resolve the stale-instruction P1 by removing contradictory separate-worktree guidance from live runtime, CLI, docs and dist and adding semantic contract guards.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- src/core/exporters/index.ts
- src/core/templates/renderer.test.ts
- src/cli/command-registry.ts
- src/core/tasks/workflow.ts
- src/core/work/index.ts
- src/core/proposals/git.ts

## Files allowed to edit

- src/core/exporters/index.ts
- src/core/templates/renderer.test.ts
- src/cli/command-registry.ts
- src/core/tasks/workflow.ts
- src/core/work/index.ts
- src/core/proposals/git.ts
- src/cli/cli.test.ts
- src/core/tasks/task.test.ts
- docs/agent-exporters.md
- docs/proposals.md
- docs/cli-commands.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- scripts/check-docs-consistency.mjs
- scripts/check-docs-consistency.test.mjs
- scripts/check-test-discovery.test.mjs
- docs/audits/final-stabilization-evidence.md
- .tasks/0337-*
- dist/**

## Files forbidden to edit

- .agentic/**
- .apk-workspaces/**
- .git/**
- .github/**
- tmp/apk/**
- package.json
- pnpm-lock.yaml
- .tasks/archive/**
- docs/releases/**
- docs/adoption-report.md
- docs/reviews/**
- .tasks/0334-*
- .tasks/0335-*
- .tasks/0336-*

## Steps

1. Enumerate every live user/agent-facing source with separate-worktree guidance; classify active vs historical.
2. Replace active guidance in runtime errors, CLI registry/reference, work warnings, proposal errors, live docs and committed dist with the canonical `apk workspaces prepare`/cwd/approval contract; rebuild dist.
3. Replace the exact-sentence negative test with a semantic contract check over the neutral policy, generated AGENTS.md and registry descriptions that rejects imperative separate-worktree/sibling-clone paraphrases while allowing historical/negative/approval text.
4. Update tests that pin the old wording; add docs consistency semantic scan for live files; run renderer, sync, docs, static, lint, build.

## Acceptance criteria

- No live agent/user-facing source instructs an agent to use an arbitrary separate Git worktree, sibling clone or independent clone without operator approval.
- The neutral policy and generated AGENTS.md consistently require `apk workspaces prepare`, the canonical `.apk-workspaces/` base, the provided cwd, cwd-local scratch and explicit approval for external paths; adapters remain thin; no isolation claim.
- Semantic contract tests reject paraphrases and stale registry/doc/dist drift; historical documentation is preserved.
- All canonical checks pass.

## Required evidence

- Live-source inventory and semantic guard evidence in docs/audits/final-stabilization-evidence.md

## Review questions

- Any live imperative separate worktree left; does the guard reject paraphrases; are adapters thin; is historical text preserved

## Counterexample searches

- Runtime messages; registry/generated docs; proposal errors; dist; paraphrased rule; removed renderer suite

## Verification

- `{"id":"policy-renderer","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test src/core/templates/renderer.test.ts"}`
- `{"id":"policy-semantic","type":"automated","required":true,"environment":"local","profile":"report","command":"node --test scripts/check-docs-consistency.test.mjs scripts/check-test-discovery.test.mjs","artifact":"docs/audits/final-stabilization-evidence.md","evidenceRef":"final-stabilization-evidence"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"sync-check","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"sync-check"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/agent-exporters.md
- docs/proposals.md
- docs/cli-commands.md
- docs/task-system.md
- docs/decisions.md
- docs/architecture.md
- docs/audits/final-stabilization-evidence.md

## Notes

- Final stabilization Phase 6. Do not rewrite historical ADRs/audits/progress; label historical text where needed.
