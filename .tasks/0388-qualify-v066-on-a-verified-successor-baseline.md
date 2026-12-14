# Task 0388 - Qualify v0.6.6 on a verified successor baseline

State: doing
Owner: codex-v066-release-preview
Mode: production
Lane: release
Type: release
Scope: release,documentation
Risk: high
Parallel: false
Depends on: 0354,0355,0356,0357,0358,0359,0360,0362,0363,0364,0365,0366,0367,0368,0369,0370,0371,0372,0373,0374,0375,0376,0377,0378,0379,0380,0381,0382,0383,0384,0385,0386,0387
Tags: lifecycle-sprint,release

## Goal

Qualify the integrated v0.6.6 release candidate on its exact SHA. Report readiness and stop before merging into main, tagging or publishing. These actions require separate final operator authorization. Keep downstream Nuts Garden unchanged.

## Context files

- AGENTS.md
- docs/releases
- docs/decisions.md
- docs/research/v066-roadmap/operator-acceptance.md
- docs/product/maturity-and-compatibility.md
- docs/audits/2026-12-07-lifecycle-integrity/README.md
- .tasks/0361-qualify-the-lifecycle-sprint-externally-and-release-v066.md
- docs/audits/v066-n1/README.md
- docs/audits/v066-final-corrective/findings.md

## Files allowed to edit

- .tasks/0388-qualify-v066-on-a-verified-successor-baseline.md
- docs/releases/v0.6.6.md
- docs/releases/index.md
- docs/progress.md
- CHANGELOG.md
- package.json

## Files forbidden to edit

- .agentic/**
- src/**
- dist/**
- .tasks/0361-qualify-the-lifecycle-sprint-externally-and-release-v066.md

## Steps

1. Prove the 0361 approved amendments and the APK block at 1ba5bf1. Account for every parent and tree from frozen 66bbdda5 through cb6bec25 and reviewed 0387 (2562db52, done 479f4ecc) to 0aaf1bbc and the successor claim. Keep the original scope refusals visible. Do not assign historical ownership to 0221.
2. After separate approval and application of the new 0361 amendment, reconcile the existing managed lineage with the frozen implementation under APK ownership, scope and attribution checks. Prepare version 0.6.6, CHANGELOG and pre-tag documentation. Commit and freeze the exact release SHA and tree.
3. Run NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check including quality:ci, verify source/dist parity and require a successful hosted Quality release-candidate-head job on that exact SHA.
4. Cold-install the exact candidate commit with a fresh package store outside Git; validate version 0.6.6, all CLI aliases, and representative init/sync/lint flows.
5. Replay reproductions A-F from the audit directory against the candidate build in throwaway repos; every scenario must demonstrate the fixed behavior.
6. Run the guarantee regression matrix for v0.6.2-v0.6.5 (existing suites plus targeted probes for claim ownership, epochs, amendments, baseline-aware verification, candidate identity, review independence, approvals, workspace lifecycle, integration atomicity, rollback, ancestry fail-closed, recovery).
7. Run the documented downstream compatibility and migration matrix on an isolated read-only nuts-garden-style copy. Preserve the actual downstream repository and its lifecycle state.
8. Have a separate registered independent reviewer inspect the complete sprint diff and record PASS.
9. Publish safe qualification evidence via the separate dots/audit clone. Present the release SHA, hosted run and job, all verification results, remaining limits and readiness verdict. Stop for final operator authorization before any merge to main, tag or publication.
10. Only after final authorization follow the release process. Check the annotated tag peel against the qualified release SHA. Record post-tag install and consumer checks separately after publication.

## Acceptance criteria

- The operator accepted Dots APPROVED_WITH_OPERATOR_DECISIONS at audit commit 7f149335e17311e369043fcfedd37b319180539a for frozen candidate 66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9 as satisfying independent delta approval. Formal qualification requires separate approval of this new amendment digest and its application on the existing managed lineage.
- Before release require every applicable candidate gate green, actual hosted Quality success on the full release SHA, an independent full-sprint review PASS and separate final operator authorization. A skipped job, local result or different SHA cannot satisfy hosted qualification. Any SHA change requires fresh qualification.
- The operator approved only the four exact legacy cases below, subject to the Dots final verdict. Verify unique completion IDs and original line hashes, completed task Markdown hashes, the sole missing completion-time policy snapshot refusal and passing current regressions for each task on the actual release SHA. Record all four Historical Gates as BLOCKED. Current qualification cannot establish historical PASS. Any discrepancy, additional refusal or missing evidence blocks release. Never synthesize snapshots or alter completion records.
- Verify F01–F09 and integrated 0383–0386 writer and recovery boundaries, worker issuance and recovery, diagnostic availability under concurrent lifecycle updates, proof integrity and source/dist parity on the qualified candidate.
- Replay unchanged C1 and permanent N1 for 0386 on the exact release candidate. Verify ordinary removal and independent sibling publication during partial removal. Require safe refusal of changed pointers, replaced administration and unexplained residue. Repeated EACCES must preserve the intent and receipt. After permissions are restored, require recovery with the original Historical Gate subject and evidence set, unchanged receipt and intact sibling data.
- reproductions A-F demonstrate fixed behavior on the candidate
- no v0.6.2-v0.6.5 guarantee regressions
- Complete bounded historical Gate at 31/32/33 archive boundaries and at least 100 archives plus eight live worktrees within the accepted byte envelope; report controlled 256- and 1,000-source stress results, coverage, RSS, latency, Git calls and parse amplification.
- Supported writer and cleanup barrier fixtures prove lossless acknowledgment, stale-generation and conflicting-source refusal, pending-intent fencing after process interruption, exact native outcome observation and idempotent recovery.
- Qualify the accepted single-version mutation boundary on local Linux/POSIX with path-bound repository identity. Record old-tool probes and unavailable or refused outcomes. If the prior native result cannot be proven, keep cleanup fenced even indefinitely. No operator attestation or manual bypass may replace proof.
- The operator accepts observed A18 availability at the qualified paced workload with 0/24/100 archives. Keep the required stress measurements. Saturation optimization and broad refactoring move to v0.6.7. No saturation SLA is implied.
- Preserve coverage thresholds and disclose async/batch differences. The operator accepts the documented coverage semantics and limits of the redacted package and stopped runs. Do not infer original ZIP authentication, signal sender, exact cancellation cause or serial execution from partial logs.
- Re-prove original F08 multi-hop and recovery completion evidence from preserved independent sources, and verify F09 short and long multiline worker package issuance.
- independent review PASS recorded
- Only after final operator authorization, complete release publication and post-tag validation per the release process. Pre-tag readiness reporting stops before these actions.
- The operator approved a distinct successor after the 0361 amendment was applied. Preserve its original claim, both approved amendments and block. Require an exact 0387 completion proof and no unaudited tree delta. Do not attribute earlier work to 0388 or change the 16-commit projection limit.
- Retain 0387 regression coverage for bounded attribution and pinned competing scope. Verify that the release tree differs from the reviewed correction only by the declared task and release documents and version.

## Correctness assumptions

- Release evidence must identify the exact immutable candidate SHA/tree.
- Some release checks can only execute after publication and must be recorded as post-tag evidence.
- A release-note file committed inside the tag cannot contain its own commit SHA or the later tag/CI/install identity.

## Invariants

- Pre-tag and post-tag evidence are temporally distinct and never conflated.
- A published tag is immutable; the tagged artifact and recorded evidence refer to the same candidate tree.
- Tagged release notes contain only facts knowable before tagging.

## Required evidence

- For dependency 0386 retain exact release SHA, Git and filesystem versions, unmodified C1 and N1 results, raw logs of refusal, EACCES retry and successful settlement, ordinary removal and sibling publication controls, and before/after receipt, Historical Gate subject and evidence set comparisons.
- Retain the Dots FINAL-VERDICT.md reference, release SHA and tree, exact hosted job URL and checked head, full-sprint review, release matrix results, limitations and the separate operator decisions.
- For each legacy case require exactly one matching original completion. Hash original JSON bytes excluding LF and the entire completed task Markdown after completion bookkeeping. Use the completed card from the bookkeeping commit. The earlier subject.headSha predates that card. Retain the single snapshot refusal and separate release-SHA regression results.
- 0354 evidence `evidence-1796687849326-qk2hhw`, line SHA-256 `96b77d17619031b328d8144b62b51b250fc348a24c8d2cb930b847c7c247995d`, task SHA-256 `7214fc4e7caff5eeda53a3cd2f042d5bf62824da74e5603db8d9667e986f9f07`.
- 0355 evidence `evidence-1796694963704-6exz4u`, line SHA-256 `28c424b1e65d9baab615d91ca54c6613eb6abb1cdbb2edac0fe8e51d71089e9e`, task SHA-256 `21569b679ad42cdfb29315e6cea16681e941931552de802fa092b85a8d4776cb`.
- 0356 evidence `evidence-1796719685692-0xmn3o`, line SHA-256 `475e89d7e684b411db198edafb4414f6c7211d6e26ee68f8cdf8cbd23414e9ce`, task SHA-256 `8ca8774bc953a0dbf918d3913c56da2abd9287e55856506f70ce844cf71c2e97`.
- 0362 evidence `evidence-1796735809522-d0c1e9`, line SHA-256 `8d084f0114c515f6d559476caae6a836a6f173112edca7e83f148190f4c0ae27`, task SHA-256 `ce398c2fff16638aba9b647d7e3ac02f5b95b81dd65f6f42e1a08ac0cfab221c`.
- Pre-tag criteria observed against the actual release candidate SHA, exact-SHA hosted CI, annotated tag peel to that SHA, and a distinct post-tag cold-install/released-consumer record.
- Retain the full parent and tree ledger and the original refusal subjects, the clean successor baseline and evidence for 0387. Keep older results bound to their original subject.

## Review questions

- Did every criterion claimed as pre-tag actually run against the exact candidate SHA before tag publication?
- Is post-tag evidence kept separate and never presented as pre-tag?
- Was the published tag left unmoved and the tagged release notes kept free of fabricated future facts?

## Counterexample searches

- Search a release whose downstream or compatibility smoke ran after publication but was claimed pre-tag, a placeholder validation inside the tagged notes, a moved tag, and post-tag install facts written into the immutable tagged file.
- Search a changed candidate that reuses earlier freeze/CI evidence, a tag created on HEAD without an exact-SHA CI pass, and a missing or stale committed dist/asset.

## Verification

- `{"id":"release-check","type":"automated","required":true,"environment":"local","profile":"report","command":"NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check"}`
- `{"id":"dist-parity","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"candidate-install","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Cold install the exact candidate commit with a fresh package store outside Git and validate 0.6.6, all aliases, representative init/sync/lint, and a replay of reproductions A-F in throwaway repos.","evidenceRef":"candidate cold-install and reproduction replay"}`
- `{"id":"independent-review","type":"manual","required":true,"environment":"local","profile":"trusted","instruction":"A separate registered reviewer inspects the full sprint diff on the exact release SHA, metadata, and evidence and records PASS.","evidenceRef":"independent review run"}`
- `{"id":"hosted-quality","type":"manual","required":true,"environment":"ci","profile":"trusted","instruction":"Check successful Exact release candidate Quality job and run head at this exact release commit.","evidenceRef":"GitHub Actions exact release-candidate-head job"}`

## Documentation updates

- CHANGELOG.md
- docs/releases/v0.6.6.md

## Notes

- Treat pre-tag evidence as the gate for tag creation and post-tag evidence as a separate record; never fabricate future facts inside an immutable commit.
- Eligibility covers the integrated result of the whole sprint including corrective tasks 0362-0367 (all release-blocking per the 2026-12-08 corrective audit); qualification replays reproductions A-F plus the corrective failing-signal reproducers against the integrated candidate; rewired 2026-12-08.
- Select runnable host-repository checks with --verification-json; template shell commands are examples. Prefer focused feedback and a non-overlapping final set; do not repeat a suite through test, coverage, quality, and release aggregates. Report checks must execute the relevant tests and produce the declared artifact in one host command. Preserve required domain evidence.
- Release hold continues through readiness reporting. Independent delta acceptance, amendment approval, qualification and final release authorization are distinct decisions.
- Exact-SHA hosted Quality CI is mandatory before publication. A local PASS or a run on another SHA does not substitute. Research completion is not release authorization. Any post-research change to this contract uses the supported claim/amendment workflow, not a direct task-file edit.
- Operator-approved successor of blocked 0361. Amendment 49e2a7f44992515cdbc4037b0365d3df78b1a25f7da468dcd53ac12042f94cda was applied on the predecessor. Retain historical refusals and all operator decisions. No predecessor PASS, no independent approval transfer to a new release SHA.
