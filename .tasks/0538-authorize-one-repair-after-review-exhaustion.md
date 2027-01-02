# Task 0538 - Authorize one repair and independent review after ten objections

State: review
Owner: codex-615-owner
Mode: maintenance
Lane: maintenance
Scope: review,provenance,compatibility
Risk: high
Parallel: false
Depends on: 0535
Tags: corrective,review-independent,provenance

## Goal

Let a human project owner explicitly authorize one bounded continuation of an active Git claim at the hard limit. Require an actual repair and a fresh independent pass. Preserve the full earlier history and give the active 0253 workflow a qualified path before 0265. The owner approved implementation in the main development line for v0.6.15 and qualification on a synthetic analogue only. It grants no continuation or downstream authority.

## Context files

- AGENTS.md
- docs/handoff/review-continuation.md
- docs/task-system.md
- docs/decisions.md
- docs/guides/collaboration.md
- src/core/tasks/policy.ts
- src/core/tasks/review.ts
- src/core/tasks/evidence.ts
- src/core/tasks/gate.ts
- src/core/tasks/receipt.ts
- src/core/work/index.ts
- src/core/work/session.ts
- src/cli/commands/task.ts
- scripts/apk-review-regression.mjs

## Files allowed to edit

- src/core/tasks/policy.ts
- src/core/tasks/review.ts
- src/core/tasks/review-continuation.ts
- src/core/tasks/evidence.ts
- src/core/tasks/gate.ts
- src/core/tasks/index.ts
- src/core/tasks/receipt.ts
- src/core/tasks/workflow.ts
- src/core/status/index.ts
- src/core/status/attention.ts
- src/core/tasks/task.test.ts
- src/core/work/index.ts
- src/core/work/session.ts
- src/cli/commands/task.ts
- src/cli/command-registry.ts
- src/cli/cli.test.ts
- scripts/review-continuation.mjs
- docs/cli-commands.md
- docs/task-system.md
- docs/decisions.md
- docs/guides/collaboration.md
- docs/delivery/review-continuation.md
- docs/progress.md
- dist/**

## Files forbidden to edit

- .agentic/**
- .tasks/**
- .github/**
- package.json
- pnpm-lock.yaml
- docs/releases/**
- README.md

## Steps

1. Reproduce in disposable fixtures with the exact installed predecessor from the handoff. Preserve a real linked checkout, active owner, ten distinct rejected commits, verification, worker sessions and the same ordinary two-pass allowance recorded on successive candidates. Confirm refusal at 10/10. Model the pending-input defect with a failing behavioral test. Never read live consumer journals in tests.
2. Add a distinct operator-asserted decision with explicit human project owner, recorder, reason, out-of-band approval reference, unique identity and expected exhausted subject. Check the original repository, task, contract, claim, worktree, owner, baseline, HEAD, candidate, latest unresolved independent changes_requested run and evidence ID, count and history under existing common task and budget coordination. Refuse missing, ambiguous, stale, concurrent or already consumed authority. Document the cooperative trust boundary. No agent may infer consent or award itself passes.
3. Keep the ordinary 8/10 ceilings, grants, critical policy, assurance and frontier limits intact. Authorize only a fix from this exact exhausted claim and one new independent review of its verified repair. Bind the decision once to the repair run and committed descendant with a material in-scope change relative to the rejected candidate. Freeze that subject before review. Preserve all ten consumed attempts even when earlier candidate grants go stale. No ordinary overrun, unchanged tree, bookkeeping-only change, new claim, transfer, epoch, alternate checkout, substituted commit or unrelated history may use it.
4. Use one structured calculation for status, routing, issuance, standalone and worker results, gate, done and historical proof. Reserve at issuance and consume once across concurrent callers and both submission paths. Recover interruption only for the identical operation with proven state. Preserve refusals and failed or negative results. A second decision cannot stack, renew or reset this single exception. Require fresh full contract verification, an eligible independent reviewer distinct from the implementer and a current pass. Keep every other blocker effective. An accept-current decision cannot complete this continuation.
5. Bind the authorization, repair, spent attempt, new verification and resolving pass to durable append-only evidence. Prove gate, receipt and replay on the exact completion after the lifecycle commit and later unrelated history. Refuse missing, conflicting, duplicated or substituted records. Preserve ordinary tasks, prior completions and strict public wire contracts. Document changes and the compatibility boundary.
6. Qualify a separately pinned APK CLI for the complete continuation on the old active fixture before any consumer migration. Demonstrate installation identity, quiescence of other writers, preflight, activation, fix, verify, review, completion, replay and rollback limits. Test old readers and writers against every phase, including after completion. Require an approved compatible route for every required gate and reader, or refuse before the first write. Never assume an older CLI can validate an eleventh result. Do not update any consumer pin, schema, task, checkout or journal.

## Acceptance criteria

- The fixture reproduces the original block and shows an ordinary +2 cannot exceed ten. The explicit decision alone leaves completion blocked. No previous pass or prior verification satisfies the repair. Only a fresh independent pass on the fixed SHA after all required checks permits done. Replay shows ten historical objections plus one continuation with no discarded records.
- Exercise denial without approval, wrong actor or subject, stale decision, missing history, duplicate identifiers, drift, concurrent issuance, mixed submission paths, interruption and retry, owner review, scarce-resource exhaustion, failed verification, failed or negative verdict and further issuance. No branch resets usage or silently authorizes another attempt.
- Use the actual old installation and the proposed binary in a local isolated compatibility run. Cover old clients that reject new data and clients that silently ignore it. Prove the documented pre-0265 path or report a blocker. Preserve all old pins and existing rollback evidence. Include no downstream implementation, release or publication.
- Independent review inspects the complete committed diff, current verification and adversarial fixtures. Resolve findings through fix, verification and fresh review. Run the owner gate, done and a separate lifecycle commit.

## Verification

- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`
- `{"id":"source","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts","evidenceRef":"docs/task-system.md"}`
- `{"id":"compatibility","type":"automated","required":true,"environment":"local","profile":"report","command":"node scripts/review-continuation.mjs --legacy-commit 773b69aee32ba1882299dcc8db797da3dbfa6eaa --cli ./dist/cli/index.js && node scripts/apk-review-regression.mjs ./dist/cli/index.js","evidenceRef":"docs/delivery/review-continuation.md"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/task-system.md
- docs/decisions.md
- docs/guides/collaboration.md
- docs/delivery/review-continuation.md
- docs/progress.md

## Notes

- Complete before 0527. Do not touch the real 0253 or maintain a parallel APK version. Keep private approval material and fixture artifacts out of tracked files.
