# Task 0313 - Exclude managed worktree subtrees from parent discovery

State: done
Owner: opencode-corrective-impl
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: workspaces,git,tests,docs
Risk: medium
Parallel: false
Depends on: none
Tags: safety-diagnostic,containment

## Goal

Filesystem fallback discovers nested workspace tests and context while Git-aware enumeration and normal runtime discovery usually exclude the hidden workspace base.

## Context files

- AGENTS.md
- docs/project.md
- docs/scope.md
- docs/architecture.md
- docs/context-system.md
- docs/decisions.md
- docs/task-system.md
- docs/audits/2026-11-23-v0.6.1-workspace-governance.md
- docs/audits/2026-11-23-v0.6.1-workspace-governance-tasks.md
- src/core/workspaces/index.ts
- src/core/scanners/index.ts
- src/core/quality/index.ts
- src/core/quality/quality.test.ts

## Files allowed to edit

- src/core/scanners/index.ts
- src/core/quality/index.ts
- src/core/quality/quality.test.ts
- src/core/docs/context.ts
- src/core/docs/context.test.ts
- src/core/audit/audit.test.ts
- docs/context-system.md
- docs/audits/workspace-0313-verification.md
- .tasks/0313-*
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
- src/core/tasks/workflow.ts
- src/core/work/**
- src/core/workspaces/**

## Steps

1. Exclude the canonical root workspace subtree from broad runtime, quality and context discovery including failed Git or non-Git fallback. Keep explicit task context and tracked-path policy intact.
2. Document tool opt-outs for broad scans and root Docker contexts where inspected config warrants them. Keep task scanning bounded to configured task and archive roots.

## Acceptance criteria

- Verify nested Python, Go and TS fixtures with native Git and with fallback. Keep a normal nested project and explicit required context as positive controls. Unreadable or interrupted scans are bounded and do not mutate anything.
- Test the available downstream-style local tool configs in disposable checkouts. Add no speculative global ignore rules, dependencies, Docker builds or host config changes. Explain watcher/indexer settings as host-specific.

## Correctness assumptions

- Native Git is authoritative about registration and content observations within its supported inspection boundary.

## Invariants

- Discovery does not treat a managed child checkout as parent project evidence
- Required context and legitimate monorepo packages remain available

## Required evidence

- Durable report docs/audits/workspace-0313-verification.md with tested fixture and implementation snapshot identities and tool versions. Include the positive and negative fixture matrix, native Git oracle and downstream compatibility observations. Bind the final committed candidate SHA in canonical verification and review evidence.

## Review questions

- Does every failure or interrupted state preserve data and report uncertainty?
- Do tests prove both allowed and refused behavior against native Git with current candidate evidence?
- Do older APK records and downstream Git topology keep their intended meaning?

## Counterexample searches

- Git enumeration fails and a nested worktree contains the only Go test or high-ranked context / a similarly named but ordinary package must stay visible

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"fixture-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/quality/quality.test.ts src/core/docs/context.test.ts src/core/audit/audit.test.ts","evidenceRef":"0313-workspace-fixture-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-0313-verification.md","artifact":"docs/audits/workspace-0313-verification.md","evidenceRef":"0313-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/context-system.md

## Notes

- Nuts Garden broad TS fixture and explicit Vitest roots plus Translator pytest paths provide controls. Note Docker contexts and IDE settings as separate from Git ignores.
- Independent reviewer identity must differ from the implementation owner. Review the committed candidate and current evidence before gate and done.
- Preserve all unrelated work and operational state. All destructive and interruption checks run only in newly disposable Git fixtures.
