# Task 0312 - Align workspace CLI help and return a usable checkout path

State: done
Owner: opencode-corrective-impl
Mode: maintenance
Lane: workspace-governance
Type: bugfix
Scope: workspaces,git,tests,docs
Risk: medium
Parallel: false
Depends on: 0309
Tags: safety-diagnostic

## Goal

Public usage documents unsupported --base and implies status positional support while the handler ignores positionals. Text creation omits the destination.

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
- src/cli/commands/workspaces.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts

## Files allowed to edit

- src/cli/commands/workspaces.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts
- docs/cli-commands.md
- docs/audits/workspace-0312-verification.md
- .tasks/0312-*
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

## Steps

1. Use a single published usage contract and generated reference. Remove --base from public syntax and preserve --baseline and --name.
2. Specify list/status arity and explicit local-path disclosure. Return the usable path after successful creation and use bounded diagnostics when creation does not complete.

## Acceptance criteria

- Root and subcommand help agree with executable parsing and generated docs. Invalid --base, unexpected positionals and malformed input fail before mutation. Valid baseline, name and existing managed JSON remain compatible.
- Test a creation failure or interruption with no misleading success/path receipt and confirm CLI flags never widen the configured ownership boundary.

## Correctness assumptions

- Native Git is authoritative about registration and content observations within its supported inspection boundary.

## Invariants

- CLI help describes only supported behavior
- Local path display neither changes Git ownership nor authorizes cleanup

## Required evidence

- Durable report docs/audits/workspace-0312-verification.md with tested fixture and implementation snapshot identities and tool versions. Include the positive and negative fixture matrix, native Git oracle and downstream compatibility observations. Bind the final committed candidate SHA in canonical verification and review evidence.

## Review questions

- Does every failure or interrupted state preserve data and report uncertainty?
- Do tests prove both allowed and refused behavior against native Git with current candidate evidence?
- Do older APK records and downstream Git topology keep their intended meaning?

## Counterexample searches

- A moving baseline ref is distinguished from --base / an unexpected positional previously ignored is refused / interrupted creation produces recovery output

## Verification

- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"fixture-regression","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern 'workspace CLI|CLI workspaces|CLI help|CLI reference' src/cli/cli.test.ts","evidenceRef":"0312-workspace-fixture-matrix"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/workspace-0312-verification.md","artifact":"docs/audits/workspace-0312-verification.md","evidenceRef":"0312-workspace-verification"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- Update docs/progress.md when task state changes.

## Notes

- No user must change an existing worktree path. Verify legacy scripts using supported flags and versioned JSON.
- Independent reviewer identity must differ from the implementation owner. Review the committed candidate and current evidence before gate and done.
- Preserve all unrelated work and operational state. All destructive and interruption checks run only in newly disposable Git fixtures.
