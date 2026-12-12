# Task 0379 - Normalize multiline goals in worker packages

State: done
Owner: codex-v066-f09
Mode: maintenance
Lane: bugfix
Type: bugfix
Scope: src,docs
Risk: high
Parallel: false
Depends on: 0374
Tags: v066-corrective,worker-goal

## Goal

Fix F09 at the worker summary producer boundary, preserving the stored goal, protocol validation, candidate identity, and role context; narrow DX work connected to D12/R8.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/research/v066-roadmap/implementation.md
- docs/research/v066-roadmap/operator-acceptance.md
- src/core/work/contract.ts
- src/cli/cli.test.ts
- docs/audits/2026-12-12-v066-corrective-findings/f08-f09.md

## Files allowed to edit

- src/core/work/contract.ts
- src/cli/cli.test.ts
- dist/core/work/contract.js
- docs/task-system.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- docs/releases/**

## Steps

1. Reproduce short multiline failure; normalize the summary within existing bound, preserve Unicode and full Markdown context; keep parser and package identity rules.
2. Use existing worker issuance and review protections. The additive producer correction needs no journal migration; previously issued packages remain valid.

## Acceptance criteria

- Real work --write-session issues valid packages for short and long multiline goals while short single-line output stays stable.
- Check LF and CRLF handling, summary length, Unicode boundaries and retained canonical goal in context. Summary stays within existing 320-character envelope without additional IO or subprocesses.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Pre-fix failing signal or captured best-effort observation with environment and limits, plus the post-fix result and regression output where practical.

## Review questions

- Was a failing signal attempted before the fix, and are hypotheses distinguished from proven root cause?
- Does the fix address the root cause rather than only the symptom?

## Counterexample searches

- Search a UI-only defect, an intermittent race, an inaccessible provider, a host without a test framework, and an expensive reproducer.
- Search adjacent inputs, error paths, and repeated execution.

## Verification

- `{"id":"worker-goals","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test --test-name-pattern=F09 src/cli/cli.test.ts"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`
- `{"id":"docs","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:docs"}`

## Documentation updates

- Record focused verified outcomes in the allowed documentation.

## Notes

- Separate registered reviewer must inspect the exact committed diff, evidence and negative cases; record current PASS before Gate and done.
- Formal release dependency pending separate operator approval of the 0361 amendment digest. Release hold and exact-SHA hosted Quality CI are unchanged.
