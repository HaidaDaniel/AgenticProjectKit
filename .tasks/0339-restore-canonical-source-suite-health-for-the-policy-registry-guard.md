# Task 0339 - Restore canonical source-suite health for the policy registry guard

State: doing
Owner: opencode-p1-corrective
Mode: maintenance
Lane: governance
Type: bugfix
Scope: tests,policy,release-gate,docs
Risk: high
Parallel: false
Depends on: none
Tags: final-stabilization,release-gate,test-path,p1

## Goal

Fix the compiled-runner path failure in the policy registry guard, prove the full canonical source suite, and correct the release-gate evidence.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/audits/final-stabilization-evidence.md
- src/core/templates/renderer.test.ts
- scripts/test-source.mjs

## Files allowed to edit

- src/core/templates/renderer.test.ts
- docs/audits/final-stabilization-evidence.md
- .tasks/0339-*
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
- docs/reviews/**
- .tasks/0334-*
- .tasks/0335-*
- .tasks/0336-*
- .tasks/0337-*
- .tasks/0338-*

## Steps

1. Reproduce the renderer test failure under the canonical test-source compiled runner (not only tsx source execution).
2. Make the registry source path resolve from the repository cwd rather than the compiled test module URL; keep the semantic checks unchanged.
3. Run the canonical source suite and record the correct release-gate status; update the evidence checklist to remove the pre-fix overclaim and label the performance SHA.
4. Append exact test counts and release-gate results to the evidence report.

## Acceptance criteria

- The canonical compiled source suite passes fully at the candidate SHA.
- The registry semantic guard still rejects forbidden guidance and checks the real registry source.
- The evidence report no longer claims unverified release gates and names the performance candidate SHA.
- No production behavior change beyond the test path resolution.

## Correctness assumptions

- A reproducer or captured failing observation is usually available but not universally deterministic or economical.
- A plausible hypothesis and a successful patch alone do not establish root cause.

## Invariants

- No implementation patch precedes a documented failing-signal attempt; objective reproduction limits stay explicit.
- No forced red test is required for unsupported, flaky, UI-only, or provider-dependent cases.
- The fix preserves behavior outside the reported defect.

## Required evidence

- Full canonical source-suite output and corrected release-gate status in docs/audits/final-stabilization-evidence.md

## Review questions

- Does the canonical runner pass fully; is the registry source the real one; is the evidence truthful

## Counterexample searches

- Compiled test path; missing registry; source-only tsx pass

## Verification

- `{"id":"canonical-source","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm test:source"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"apk-contract","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
- `{"id":"durable-evidence","type":"automated","required":true,"environment":"local","profile":"report","command":"test -s docs/audits/final-stabilization-evidence.md","artifact":"docs/audits/final-stabilization-evidence.md","evidenceRef":"final-stabilization-evidence"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`

## Documentation updates

- docs/audits/final-stabilization-evidence.md
- docs/progress.md

## Notes

- Final corrective for 0338 review P1. Keep scope to the test path and evidence.
