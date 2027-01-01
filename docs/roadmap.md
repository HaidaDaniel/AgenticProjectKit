# Roadmap

This page separates released capabilities from work on `main` and future plans. Task contracts define lifecycle state and dependencies; release notes and delivery records define what has shipped. Roadmap grouping does not override either source.

## Next development priority

The release starts with [0519](delivery/v0.6.15.md). Keep
[0531, safe repository relocation](../.tasks/0531-migrate-repository-identity-after-a-full-move-f05.md)
as a separate priority outside v0.6.15. [F05](audits/f05-relocation.md)
blocks verification of unrelated new work after a full move. The release
covers diagnosis in 0523. Full migration remains in 0531.
Use `node dist/cli/index.js context 0531 --level 3` for that contract.

## Shipped

### Latest validated installable release

[v0.6.14](releases/v0.6.14.md) is the latest validated installable release.
It corrects receipt verification and branch comparison, keeps ambiguous
historical dependencies readable and warns about missing local files.
The [publication record](delivery/workflow-v0.6.14-post-release.md) covers
hosted CI, tag installation, offline replay and rollback to v0.6.13.

### Gated workflow foundation

Tasks 0057-0081 are complete. Task 0075 validated frozen v0.3.1 candidate `5f65faa6a46c0e48e9586540b943898269fb78f7`; the [release evidence](delivery/gated-workflow-release-evidence.md) records candidate-bound checks, dogfood, review, gate, and hosted CI. The detailed milestone history and dependency graph are in the [historical delivery record](delivery/milestones.md).

### Resource-aware execution

Tasks 0082-0088 are complete and included in the [v0.4.0 release](releases/v0.4.0.md). The accepted design and current behavior are documented in [execution profiles](execution-profiles.md). Task 0092's canonical instruction-export consolidation is also complete ([contract](../.tasks/archive/0092-consolidate-agent-instruction-exports-around-canonical-agentsmd.md)).

## Consolidated release

The [consolidation campaign](delivery/consolidation-v068.md) brought the v0.6.7
availability work and v0.6.8 verification improvements into one numeric release.
It includes installation identity, pnpm lockfile diagnostics, attribution,
restart inspection and [opt-in branch planning](guides/branch-policy.md).
The 0415 pilot and full recovery after physical power loss remain separate.

## Release sequence

0399–0401 established the [standalone policy and tooling](releases/intermediate.md).
ADR-0150 retired the letter schedule, including 0402 and 0403. After 0430,
0432 and the 0436 checkout correction, 0431 froze the numeric candidate.
0433 recorded remote R1 qualification and 0434 published and validated the
tag under R2. 0435 updated the stable guidance separately.

### Patch and collaboration planning

0439 fixed detection of APK in workspace lockfiles with bundled
dependencies or transitive peers. [Task 0440](../.tasks/0440-freeze-the-numeric-v069-patch-for-pnpm-workspace-diagnosis.md)
froze that patch with pnpm 12.31.0. After 0441 verified the exact
checkout and installation by SHA, 0442 published and tested v0.6.9.
0443 updated the installation guidance separately. Changes to the
[supervised pin](releases/orchestration-pin.md) still require their own review.

### Targets through v0.6.12

On 2026-12-30 the operator consolidated the unpublished milestones into
[one v0.6.12 candidate](releases/v0.6.12.md) under
[ADR-0160](decisions.md#adr-0160---qualify-one-release-after-v069).
The verified upgrade runs directly from v0.6.9 to v0.6.12.

| Original target | Included work | Verification |
| --- | --- | --- |
| v0.6.10 | 0445–0446, pnpm warnings with quotes | Keep the original freeze and both skipped exact checks. Repeat installation and negative controls at the new SHA. |
| v0.6.11 | 0450, [shared backlog and research](guides/collaboration.md) | Check pinned local reads, stale refs and reviewed publication after the [two-repository study](research/git-collaboration.md). |
| v0.6.12 | 0451–0452, advisory status and proposed edits | Verify explicit selection, redaction, history, current contracts, digests and inert proposals. |
| Recovery | 0453, disappearing procfs entries | Check one bounded retry, live survivors, interrupted scans and continued cleanup refusal on uncertainty. |

Tasks 0447–0449 were canceled. Preserve the historical planning
commit `ace56ac0271b57a65fec8a41e61c7608cf11945d`. The replacement
handoff is `e06921031deb654d9e9b7d5605b70ae90763dc2c:docs/handoff/unified-v0612.md`
on the local planning branch.

0454 froze the combined build. 0455 verified the exact hosted checkout
and remote installation. With separate approval, 0456 published and
tested the annotated tag. 0457 updates stable guidance under the
[release procedure](releases/intermediate.md#publication-procedure).
Each consumer needs its own reviewed lock changes, checks and rollback.

Keep the 0415 manual delegation pilot separate for evaluation in v0.7.0.
Reconsider automatic status publication in v0.7.1 after the manual trial.
Neither experiment changes the supervised pin or authorizes a rollout.

## v0.6.13 audit fixes

The [audit plan](handoff/v0.6.13.md) assigns all 0458–0483 to v0.6.13.
Tasks 0458–0464 cover contracts, verification, upgrades and evidence recovery.
Tasks 0465–0470 cover the public task interface, worker budgets, archive
scaling and verification cost. Tasks 0471–0477 cover conditional admission,
operational proof, branch comparison, collaboration and hosted checks.
The consumer matrix and paired measurements in 0478–0479 are recorded. The
0480 candidate had blocking defects. After the corrections and the independent
review 0492, task 0493 froze and locally qualified its replacement. 0481 checked
the remote installation, 0482 published the approved tag and 0483 updated the
stable guidance. The supervised pin is unchanged.

## Planned v0.6.15

Use the [single release plan](delivery/v0.6.15.md) and [operator handoff](handoff/v0.6.15.md).
The first task addresses a disagreement between a review result and owner completion.
The current stable installation remains v0.6.14 pending post-tag qualification.

## Current state

AgenticProjectKit remains the product identity. Tasks 0149 and 0150 remain
deferred. The [integration readiness record](delivery/backlog-integration-readiness.md)
preserves the earlier assessment of backlog, scratch, CI and planning tasks 0244–0249.

Tasks 0216 (bounded Go startup prototype), 0218 (historical provenance recovery research), and 0223 (opt-in exact-push CI parity) remain todo after v0.6.0. Task 0223 requires a separate substantial feature candidate; it is not a patch-release prerequisite. Task 0221 remains blocked historical attribution; Task 0224 completed the bounded remaining epoch repair.

## Public Readiness (current work)

The public-readiness milestone below is historical. Its contracts through 0173 are complete. See the [consolidated release](#consolidated-release) for the later work.

## Future work backlog

Durable ideas that are not ready to execute live in `.tasks/backlog/<slug>.md` as Git-tracked Markdown cards with an immutable `Backlog-Id`, a status of `idea`, `deferred`, `promoted`, or `discarded`, and explicit promotion criteria. They are not executable tasks: they have no numeric task ID, owner, review, verification, or gate, and they never appear in `apk tasks`, `apk next-task`, status, attention, or the dependency graph. Planning agents offer backlog cards only when the human asks to remember or defer work; they never auto-promote a card or turn every idea into a mandatory stage. Use `apk backlog add`, `list`, `show`, `validate`, and the explicit `promote --preview|--apply` flow.

### Task state rows

Each row repeats its contract's lifecycle state so readers can compare the roadmap with the task source of truth. The documentation consistency check validates every row against task metadata discovered from `.tasks/`.

| Workstream | Task | State | Contract |
| --- | --- | --- | --- |
| Product and current truth | 0151 | done | [0151](../.tasks/archive/0151-separate-apk-requirements-from-downstream-project-templates.md) |
| Product and current truth | 0152 | done | [0152](../.tasks/archive/0152-define-public-maturity-and-compatibility-policy.md) |
| Product and current truth | 0153 | done | [0153](../.tasks/archive/0153-make-progressmd-a-concise-current-state-document.md) |
| Product and current truth | 0154 | done | [0154](../.tasks/archive/0154-modernize-scopemd-around-current-and-historical-scope.md) |
| Product and current truth | 0155 | done | [0155](../.tasks/archive/0155-reframe-roadmapmd-as-shipped-current-planned-and-deferred.md) |
| Product and current truth | 0156 | done | [0156](../.tasks/archive/0156-mark-old-delivery-milestones-as-historical.md) |
| Product and current truth | 0157 | done | [0157](../.tasks/archive/0157-clarify-architecture-truth-and-normalize-adr-lifecycle.md) |
| Documentation front door | 0158 | done | [0158](../.tasks/archive/0158-add-a-documentation-home.md) |
| Documentation front door | 0159 | done | [0159](../.tasks/archive/0159-write-a-canonical-getting-started-guide.md) |
| Documentation front door | 0160 | done | [0160](../.tasks/archive/0160-explain-apk-core-concepts-and-trust-boundaries.md) |
| Documentation front door | 0161 | done | [0161](../.tasks/archive/0161-document-safe-brownfield-adoption.md) |
| Documentation front door | 0162 | done | [0162](../.tasks/archive/0162-document-constrained-and-local-first-execution.md) |
| Documentation front door | 0163 | done | [0163](../.tasks/archive/0163-redesign-readme-as-the-public-front-door.md) |
| Documentation front door | 0164 | done | [0164](../.tasks/archive/0164-explain-when-to-use-apk-and-compare-alternatives.md) |
| CLI consistency | 0165 | done | [0165](../.tasks/archive/0165-establish-one-canonical-public-cli-name.md) |
| CLI consistency | 0167 | done | [0167](../.tasks/archive/0167-keep-cli-reference-aligned-with-the-command-registry.md) |
| OSS contribution readiness | 0169 | done | [0169](../.tasks/archive/0169-add-contributor-docs-and-lightweight-github-contribution-ux.md) |
| OSS contribution readiness | 0170 | done | [0170](../.tasks/0170-publish-a-truthful-security-reporting-policy.md) |
| OSS contribution readiness | 0171 | done | [0171](../.tasks/archive/0171-establish-a-release-changelog-and-index-strategy.md) |
| Acquisition and examples | 0166 | done | [0166](../.tasks/archive/0166-simplify-first-run-acquisition-while-keeping-exact-pins.md) |
| Acquisition and examples | 0172 | done | [0172](../.tasks/archive/0172-add-runnable-greenfield-brownfield-and-local-first-showcases.md) |
| Documentation consistency and release gate | 0168 | done | [0168](../.tasks/archive/0168-add-deterministic-documentation-consistency-checks.md) |
| Documentation consistency and release gate | 0178 | done | [0178](../.tasks/0178-separate-release-candidate-version-from-latest-validated-release.md) |
| Documentation consistency and release gate | 0179 | done | [0179](../.tasks/0179-require-externally-observed-ci-for-every-declared-ci-verification-check.md) |
| Workflow decision correctness | 0181 | done | [0181](../.tasks/0181-prefer-current-operator-decisions-over-stale-candidate-history.md) |
| Documentation consistency and release gate | 0173 | done | [0173](../.tasks/0173-validate-the-next-public-readiness-release.md) |
| Post-release documentation promotion | 0204 | done | [0204](../.tasks/0204-promote-validated-v048-release-documentation.md) |

Task contracts carry the exact prerequisite graph; use `apk task deps <task-id>` to inspect it. In particular, Task 0173 depends on completed Tasks 0178 and 0179, and its existing guide, CLI, contribution, consistency, and security prerequisites. Task 0181 completed the current-versus-stale operator decision correction after 0179; it remains a separate workflow correctness task, not an added release prerequisite. Task 0173 validates an exact frozen candidate only after its dependencies pass; it does not assign a version or date in advance. Its PRE-TAG state may have `packageVersion` ahead of `validatedReleaseVersion`; promotion follows successful post-tag validation in a separate change on `main`.

## Deep backlog / deferred product identity

Tasks 0149 and 0150 are blocked and deferred identity work, not public-readiness prerequisites. Reconsidering the name requires a new explicit human decision; research does not authorize a rebrand ([0149](../.tasks/0149-research-and-recommend-a-public-project-name.md), [0150](../.tasks/0150-implement-a-human-approved-project-rebrand.md)).

The external-runtime dogfood recorded by Task 0097 is deferred until the APK backlog is complete. It is a validation exercise, not an adapter implementation or dependency ([Task 0097](../.tasks/archive/0097-align-apk-with-external-agent-runtimes-and-persistent-dev-hosts.md), [ADR-0039](decisions.md#adr-0039---apk-is-a-repository-local-semantic-control-plane-not-an-external-runtime)).

## Blocked work

Task 0173 completed its declared prerequisites, exact PRE-TAG checks, exact-SHA hosted CI, independent review, immutable v0.4.8 tag peel, and POST-TAG cold-install/self-adoption validation. Task 0204 records the separate post-release artifact and promotes the validated-release sentinel; the immutable tagged candidate remains unchanged ([reassessment](delivery/backlog-reassessment-2026-10-07.md)). Public readiness is complete; Tasks 0149 and 0150 remain deferred identity work.

## Excluded from current scope

Web UI or SaaS, global/cloud project state, cloud sync, issue-tracker synchronization, multi-repository orchestration, provider/model runtime, and remote execution remain excluded. See the [current scope](scope.md#current-non-goals) and [runtime boundary decision](decisions.md#adr-0039---apk-is-a-repository-local-semantic-control-plane-not-an-external-runtime).

## Historical roadmap phases

The old v0.1-v0.3 sections are historical planning summaries, not upcoming release plans:

- **v0.1:** initial CLI, project files, task/context/prompt flows, templates, and agent-file exporters.
- **v0.2:** broader repository inspection, audit, validation, context selection, and prompt generation.
- **v0.3:** improved adoption/audit, mode-aware behavior, synchronization, templates, and tests.

The earlier gated-workflow and resource-aware dependency maps remain available in the [historical delivery milestone record](delivery/milestones.md).

## Orchestration assurance campaign

[W1.2](assurance-campaign.md) tightened review admission. W2 provides the current gate and a qualified 0392 pin. The [supervised pin](releases/orchestration-pin.md) stays unchanged pending separate downstream review. Under ADR-0176, 0394 follows 0393, 0434 and the local cycle in 0521.
0395 and 0396 complete the workflow work for this plan. Keep 0397 outside
the release until the required two-pilot evidence is available.
