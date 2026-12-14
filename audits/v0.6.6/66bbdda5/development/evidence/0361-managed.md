# Task 0361 - Qualify the lifecycle sprint externally and release v0.6.6

State: doing
Owner: codex-v066-release-preview
Mode: production
Lane: release
Type: release
Scope: release,documentation
Risk: high
Parallel: false
Depends on: 0354,0355,0356,0357,0358,0359,0360,0362,0363,0364,0365,0366,0367,0368,0369,0370,0371,0372,0373,0374,0375,0376,0377,0378,0379
Tags: lifecycle-sprint,release

## Goal

Qualify the integrated v0.6.6 candidate externally, then release: canonical quality gate on the exact candidate commit; cold install outside Git with version and alias validation; replay reproductions A-F against the candidate in throwaway repos; regression-check the preserved v0.6.2-v0.6.5 guarantees; validate migration on a read-only nuts-garden-style copy without mutating the real downstream repository; independent review of the full sprint diff; then tag and publish v0.6.6 per the release process. Do not update downstream Nuts Garden until qualification passes.

## Context files

- AGENTS.md
- docs/releases
- docs/decisions.md
- docs/research/v066-roadmap/operator-acceptance.md
- docs/product/maturity-and-compatibility.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md

## Files allowed to edit

- docs/releases/**
- docs/decisions.md
- docs/progress.md
- CHANGELOG.md
- package.json
- .tasks/**

## Files forbidden to edit

- .agentic/**
- src/**

## Steps

1. Run the canonical gate on the candidate commit: pnpm quality, release:check (NODE_OPTIONS=--max-old-space-size=4096), and dist parity.
2. Cold-install the exact candidate commit with a fresh package store outside Git; validate version 0.6.6, all CLI aliases, and representative init/sync/lint flows.
3. Replay reproductions A-F from the audit directory against the candidate build in throwaway repos; every scenario must demonstrate the fixed behavior.
4. Run the guarantee regression matrix for v0.6.2-v0.6.5 (existing suites plus targeted probes for claim ownership, epochs, amendments, baseline-aware verification, candidate identity, review independence, approvals, workspace lifecycle, integration atomicity, rollback, ancestry fail-closed, recovery).
5. Validate migration behavior on a read-only copy of a nuts-garden-style repository; do not mutate the real downstream repository.
6. Have a separate registered independent reviewer inspect the complete sprint diff and record PASS.
7. Release bookkeeping: CHANGELOG, docs/releases/v0.6.6.md, version bump, tag per process; commit post-tag bookkeeping separately from the candidate commit.

## Acceptance criteria

- all gates green on the exact candidate SHA
- reproductions A-F demonstrate fixed behavior on the candidate
- no v0.6.2-v0.6.5 guarantee regressions
- Complete bounded historical Gate at 31/32/33 archive boundaries and at least 100 archives plus eight live worktrees within the accepted byte envelope; report controlled 256- and 1,000-source stress results, coverage, RSS, latency, Git calls and parse amplification.
- Supported writer and cleanup barrier fixtures prove lossless acknowledgment, stale-generation and conflicting-source refusal, pending-intent fencing after process interruption, exact native outcome observation and idempotent recovery.
- Qualify supported single-version mutation and the documented path-bound POSIX/local-filesystem scope; record exact old-tool probes and explicit unavailable or refused outcomes.
- Re-prove original F08 multi-hop and recovery completion evidence from preserved independent sources, and verify F09 short and long multiline worker package issuance.
- independent review PASS recorded
- v0.6.6 tagged and published per the release process

## Correctness assumptions

- Release evidence must identify the exact immutable candidate SHA/tree.
- Some release checks can only execute after publication and must be recorded as post-tag evidence.
- A release-note file committed inside the tag cannot contain its own commit SHA or the later tag/CI/install identity.

## Invariants

- Pre-tag and post-tag evidence are temporally distinct and never conflated.
- A published tag is immutable; the tagged artifact and recorded evidence refer to the same candidate tree.
- Tagged release notes contain only facts knowable before tagging.

## Required evidence

- Pre-tag criteria observed against the frozen candidate SHA, exact-SHA hosted CI, annotated tag peel to that SHA, and a distinct post-tag cold-install/released-consumer record.

## Review questions

- Did every criterion claimed as pre-tag actually run against the exact candidate SHA before tag publication?
- Is post-tag evidence kept separate and never presented as pre-tag?
- Was the published tag left unmoved and the tagged release notes kept free of fabricated future facts?

## Counterexample searches

- Search a release whose downstream or compatibility smoke ran after publication but was claimed pre-tag, a placeholder validation inside the tagged notes, a moved tag, and post-tag install facts written into the immutable tagged file.
- Search a changed candidate that reuses earlier freeze/CI evidence, a tag created on HEAD without an exact-SHA CI pass, and a missing or stale committed dist/asset.

## Verification

- `{"id":"release-check","type":"automated","required":true,"environment":"local","profile":"report","command":"NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check"}`
- `{"id":"dist-parity","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"test -z \"$(git status --porcelain --untracked-files=all --ignored=matching -- dist)\""}`
- `{"id":"candidate-install","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Cold install the exact candidate commit with a fresh package store outside Git and validate 0.6.6, all aliases, representative init/sync/lint, and a replay of reproductions A-F in throwaway repos.","evidenceRef":"candidate cold-install and reproduction replay"}`
- `{"id":"independent-review","type":"manual","required":true,"environment":"local","profile":"trusted","instruction":"A separate registered reviewer inspects the exact candidate diff, metadata, and evidence and records PASS.","evidenceRef":"independent review run"}`

## Documentation updates

- CHANGELOG.md
- docs/releases/v0.6.6.md

## Notes

- Treat pre-tag evidence as the gate for tag creation and post-tag evidence as a separate record; never fabricate future facts inside an immutable commit.
- Eligibility covers the integrated result of the whole sprint including corrective tasks 0362-0367 (all release-blocking per the 2026-12-08 corrective audit); qualification replays reproductions A-F plus the corrective failing-signal reproducers against the integrated candidate; rewired 2026-12-08.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- Release hold 2026-12-12: do not publish until Research A-D complete and the operator accepts the architecture decisions. Corrective findings F01-F07 are preserved in `docs/audits/2026-12-12-v066-corrective-findings/README.md` and `.tasks/backlog/f01...f07`. F01, F02, F03 and F06 are potential release blockers until Research D classifies them. Confirmed mandatory fixes must be added as formal dependencies before publication; this task must not treat backlog presence as sufficient evidence.
- Exact-SHA hosted Quality CI is mandatory before publication. A local PASS or a run on another SHA does not substitute. Research completion is not release authorization. Any post-research change to this contract uses the supported claim/amendment workflow, not a direct task-file edit.
