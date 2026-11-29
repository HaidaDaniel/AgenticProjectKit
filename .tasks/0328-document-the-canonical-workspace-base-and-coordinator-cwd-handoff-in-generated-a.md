# Task 0328 - Document the canonical workspace base and coordinator cwd handoff in generated agent instructions

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: workspace-governance
Type: docs
Scope: docs,instructions,exporters,policy,tests
Risk: medium
Parallel: false
Depends on: 0326,0327
Tags: agent-instructions,workspace-base,operator-approval,rendering,docs

## Goal

Replace the vague separate-worktree rule with an explicit coordinator contract in the single neutral policy: managed worktrees live under the canonical primary checkout's `.apk-workspaces` base, the executing agent receives a ready cwd, scratch stays under that cwd's `tmp/apk`, and any path outside both the assigned checkout and the canonical base requires explicit operator approval. Generated `AGENTS.md` carries the rule and `CLAUDE.md`/`GEMINI.md` remain thin imports. Policy is advisory, not filesystem isolation.

## Context files

- AGENTS.md
- docs/project.md
- docs/task-system.md
- docs/context-system.md
- docs/decisions.md
- docs/cli-commands.md
- docs/architecture.md
- docs/audits/2026-11-28-p1-corrective-sprint.md
- src/core/exporters/index.ts
- src/core/templates/renderer.test.ts
- src/core/sync/index.ts
- src/core/sync/sync.test.ts
- src/core/init/index.ts

## Files allowed to edit

- src/core/exporters/index.ts
- src/core/templates/renderer.test.ts
- AGENTS.md
- CLAUDE.md
- GEMINI.md
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/architecture.md
- docs/progress.md
- .tasks/0328-*
- dist/**

## Files forbidden to edit

- .codex/**
- .opencode/**
- .cursor/**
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
- src/core/workspaces/**
- src/core/tasks/**
- .tasks/0326-*
- .tasks/0327-*

## Steps

1. Edit the single neutral `DEFAULT_AGENT_POLICY` source in `src/core/exporters/index.ts`: replace the unqualified "Use a separate Git worktree for true parallel mutable tasks" rule with one coordinator contract that states one mutable task per checkout, managed worktrees under the canonical primary `.apk-workspaces` base, the ready-cwd handoff, cwd-scoped `tmp/apk` scratch, and explicit operator approval for sibling clones, independent clones, OS paths outside the checkout, or any path outside the assigned checkout and canonical base.
2. Keep the rule vendor-neutral and rendered from the one policy source. Do not recreate or edit `.codex/instructions.md`, `.opencode/AGENTS.md`, or `.cursor/rules/**`; they are retired. Keep `CLAUDE.md` and `GEMINI.md` as thin imports of `AGENTS.md` with no duplicated policy.
3. Add renderer tests that fail if the canonical base, ready-cwd handoff, cwd-scoped scratch, outside-path approval, or one-mutable-task rule disappears from the neutral policy, `AGENTS.md`, or a thin adapter invariant. Add a negative assertion that the old unqualified sentence is gone and that no generated guidance tells an agent to run `git worktree add` with a sibling or `..` path. Split the existing test that pins the old sentence.
4. Define the policy scope precisely relative to the assigned checkout and the primary `.apk-workspaces/` base, and state the non-goal that instructions do not provide OS-level filesystem isolation, sandboxing, or enforcement. Preserve the existing operator-approval boundary for external project paths and the `tmp/apk` scratch rule for tools that genuinely need OS temp.
5. Update `docs/task-system.md`, `docs/cli-commands.md` and `docs/decisions.md` with the end-to-end coordinator prepare, claim and cwd handoff from 0326/0327, the legacy side-checkout migration path, and regenerate committed generated files with `apk sync` until there is no drift.

## Acceptance criteria

- The neutral policy and generated `AGENTS.md` state one checkout per mutable task, the canonical primary `.apk-workspaces` base, the ready-cwd handoff, cwd-scoped `tmp/apk` scratch, and explicit operator approval for any path outside the assigned checkout and canonical base.
- `CLAUDE.md` and `GEMINI.md` remain thin imports with no duplicated workspace policy; no `.codex`, `.opencode` or `.cursor` policy file is recreated.
- Renderer tests fail if the canonical-base, cwd-handoff, scratch, approval or one-mutable-task rules disappear, if the old unqualified separate-worktree sentence returns, or if an adapter duplicates policy.
- Docs describe the coordinator prepare, claim and cwd handoff plus the legacy side-checkout migration; `apk sync` reports no drift.
- The policy states that instructions are advisory and do not provide filesystem isolation or enforcement; explicit operator approval for external project paths is preserved.

## Correctness assumptions

- `apk sync` remains the only writer of generated adapter files; generated policy stays vendor-neutral and deterministic.
- `AGENTS.md` is generated from the single neutral policy; `CLAUDE.md` and `GEMINI.md` are intentionally thin imports.
- The coordinator flow from 0326/0327 is the supported path; generated policy should not direct agents to create sibling clones or raw sibling worktrees.
- Policy text is cooperation guidance only and cannot sandbox an agent or prevent arbitrary filesystem writes.

## Invariants

- One neutral policy source owns every repeated instruction rule; no adapter contains duplicated policy.
- No local absolute paths or secrets appear in generated output.
- Generated instructions never claim filesystem isolation, OS sandboxing or enforcement.
- Explicit operator approval is required for external project paths and any path outside the assigned checkout and canonical base.

## Required evidence

- Renderer and exporter test output proving the canonical base, ready-cwd handoff, scratch, approval and one-mutable-task rules are present in the neutral policy and `AGENTS.md`, that the old sentence is absent, and that `CLAUDE.md`/`GEMINI.md` remain thin imports. A clean `apk sync --check`/sync-check after regeneration.

## Review questions

- Is any rule duplicated or drifting across adapters; does the wording still permit sibling clones or raw sibling worktrees; are the canonical base and ready-cwd handoff unambiguous; does the docs flow match the implemented commands from 0326/0327; is the isolation non-goal explicit.

## Counterexample searches

- Adapter regenerated without the rule; doctored stale adapter; policy rule present but adapters untouched; agent asked to work outside the checkout; scratch written outside the cwd; old unqualified worktree sentence reintroduced; a `.codex`/`.opencode`/`.cursor` file recreated.

## Verification

- `{"id":"renderer","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test src/core/templates/renderer.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"sync-check","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"sync-check"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- docs/architecture.md
- docs/progress.md
- AGENTS.md

## Notes

- Do not change source code outside the neutral policy and renderer tests; do not add enforcement or a sandbox.
- Generated `AGENTS.md` is a build/sync output; edit the neutral policy source, not the generated file by hand.
- Legacy `.codex/.opencode/.cursor` files are retired and must not be recreated; sync/lint do not detect customized stale copies, which remains a documented limitation.
