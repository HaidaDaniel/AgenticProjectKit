# Task 0328 - Document the canonical workspace base and coordinator cwd handoff in generated agent instructions

State: todo
Owner: none
Mode: maintenance
Lane: workspace-governance
Type: docs
Scope: docs,instructions,exporters,policy,tests
Risk: medium
Parallel: false
Depends on: 0326,0327
Tags: agent-instructions,workspace-base,operator-approval,rendering,docs

## Goal

Make generated instructions tell agents where managed parallel worktrees live and that any path outside the repository needs explicit operator approval, so agents stop creating sibling project copies.

## Context files

- AGENTS.md
- docs/project.md
- docs/task-system.md
- docs/context-system.md
- docs/decisions.md
- docs/cli-commands.md
- src/core/exporters/index.ts
- src/core/templates/renderer.test.ts

## Files allowed to edit

- src/core/exporters/index.ts
- src/core/templates/renderer.test.ts
- AGENTS.md
- CLAUDE.md
- GEMINI.md
- .codex/instructions.md
- .opencode/AGENTS.md
- .cursor/rules/**
- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- .tasks/0328-*
- docs/progress.md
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
- .tasks/0285-document-adopted-repository.md
- docs/reviews/**
- src/core/workspaces/**
- src/core/tasks/**
- .tasks/0326-*
- .tasks/0327-*

## Steps

1. Replace the generic separate-worktree rule in the single neutral policy with an explicit coordinator contract: managed worktrees live under the primary checkout's .apk-workspaces base, the executing agent receives a ready cwd, and any sibling clone or path outside the repository requires explicit operator approval.
2. Keep the rule vendor-neutral and rendered from the one policy source across AGENTS.md and every adapter; do not duplicate policy text or hard-code local absolute paths.
3. Add renderer tests that fail if the canonical base, ready-cwd handoff, scratch-under-cwd, or outside-repository approval rules disappear from the neutral policy or generated AGENTS.md and adapters.
4. Update docs/task-system.md and docs/cli-commands.md with the end-to-end coordinator flow from 0326 and 0327, the legacy side-checkout migration path, and regenerate committed generated files with apk sync.

## Acceptance criteria

- Generated AGENTS.md and adapters state one checkout per mutable task, the canonical .apk-workspaces base under the primary checkout, operator approval for any path outside the repository, and cwd-scoped scratch under tmp/apk.
- No generated instruction tells an agent to run git worktree add with a sibling path or to create an independent clone by default.
- Renderer tests fail if the canonical-path and approval rules disappear from the neutral policy or any generated output.
- Docs describe the coordinator prepare, claim, and cwd handoff plus legacy side-checkout migration, and apk sync reports no drift.

## Correctness assumptions

- apk sync remains the only writer of generated adapter files; generated policy stays vendor-neutral and deterministic; the coordinator flow from 0326 and 0327 is the supported path

## Invariants

- One neutral policy source owns every repeated rule; no adapter contains duplicated policy; no local absolute paths or secrets appear in generated output

## Required evidence

- Renderer and exporter test output proving the canonical base and operator-approval rules are present in AGENTS.md and adapters; clean apk sync check after regeneration

## Review questions

- Is any rule duplicated or drifting across adapters; does the wording still permit agents to create sibling clones; are the canonical base and ready-cwd handoff unambiguous; does the docs flow match the implemented commands

## Counterexample searches

- adapter regenerated without the rule; stale doctored adapter; policy rule present but adapters untouched; agent asked to work outside the repo; scratch written outside the cwd

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"renderer","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test src/core/templates/renderer.test.ts"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"sync-check","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"sync-check"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/task-system.md
- docs/cli-commands.md
- docs/decisions.md
- AGENTS.md
- docs/progress.md

## Notes

- Do not change source code unless explicitly required.
- Add the host repository's documentation/link/example checks when relevant; docs-only work does not require unrelated application tests, coverage, or release checks.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
