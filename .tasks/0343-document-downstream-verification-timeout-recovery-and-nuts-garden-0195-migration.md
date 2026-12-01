# Task 0343 - Document downstream verification timeout recovery and Nuts Garden 0195 migration

State: done
Owner: opencode-verify-audit
Mode: maintenance
Lane: documentation
Type: docs
Scope: docs,verification,recovery,downstream,cli
Risk: medium
Parallel: false
Depends on: 0341,0342
Tags: docs,recovery,migration,downstream,usability

## Goal

Publish the canonical supported recovery and migration workflow for blocked downstream verification, including the Nuts Garden task 0195 sequence, without weakening evidence or the completion gate.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/engineering/apk-upgrade-workflow.md
- src/cli/command-registry.ts

## Files allowed to edit

- docs/guides/verification-timeout-recovery.md
- docs/task-system.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/engineering/apk-upgrade-workflow.md
- docs/progress.md

## Files forbidden to edit

- src/**
- dist/**
- package.json
- pnpm-lock.yaml
- .github/**
- .agentic/**
- .tasks/archive/**
- docs/releases/**

## Steps

1. Document the public supported way to run long verification with a bounded timeout and without importing internal dist modules.
2. Document precise diagnostic meanings for timeout, output overflow/truncation, external signal, cancellation, spawn failure, and observed exit, including defaults and remediation.
3. Write a canonical downstream recovery workflow that distinguishes retry-after-fix, release and reclaim, stale-claim recovery, operator-approved contract amendment epoch, and fresh successor task.
4. Include a concrete Nuts Garden task 0195 migration/recovery sequence that preserves journals, does not forge evidence, does not weaken required checks, and does not use a decision or epoch as a timeout bypass.
5. Document when a current candidate PASS can be reused without rerun and what invalidates it, including the append-only failure that shadows an earlier pass.
6. Add the guide to the documentation index or cross-links and update progress.

## Acceptance criteria

- The guide gives exact commands and flags for a downstream agent to recover a blocked verification task using only documented APK surfaces.
- The Nuts Garden 0195 sequence covers both preserving the implementation candidate via amendment/epoch and falling back to a fresh successor task.
- The guide explicitly forbids forged evidence, editing .agentic journals, absolute taskDirectory deep imports, decision-based verification bypass, and deleting required checks.
- Diagnostics and defaults match implemented behavior, and documentation checks pass.

## Verification

- `{"id":"docs-consistency","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node scripts/check-docs-consistency.mjs"}`
- `{"id":"docs-tests","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm test:docs","artifact":"test-report:pnpm-test-docs"}`

## Documentation updates

- docs/guides/verification-timeout-recovery.md
- docs/task-system.md
- docs/cli-commands.md
- docs/getting-started.md
- docs/engineering/apk-upgrade-workflow.md
- docs/progress.md

## Notes

- Downstream incident: Nuts Garden task 0195 on APK v0.6.3 passed pnpm quality:gate directly but repeated apk task verify ended with outcome=signal (compatibility exit code 1; not observed).
- The recovery guide must explicitly say the ten-minute per-command timeout is the likely cause and that absolute taskDirectory and internal dist imports are unsupported.
