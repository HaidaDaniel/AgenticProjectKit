# APK consolidation and Git workflow

Implementation handoff · 2026-12-28 · planning/apk-consolidation

Start from the current canonical development checkout. Read this handoff by its commit ID. It is planning context for a coordinated change. Execution requires the operator's instruction, repository rules and scoped APK contracts. Nothing here records acceptance, transfers evidence, authorizes publication or reserves a task ID.

**Outcome.** A new agent can determine where work belongs, which APK actually runs, which branch to use, how to return a reviewed change and what remains before release. Routine work follows one integration line. Standalone APK continues to work with no coordinator or remote service.

## Read first

Read the current [agent instructions](../../AGENTS.md), [roadmap](../roadmap.md), [task system](../task-system.md), [decisions](../decisions.md), [assurance campaign](../assurance-campaign.md), [qualified integration pin](../releases/orchestration-pin.md), [intermediate release policy](../releases/intermediate.md) and [release index](../releases/index.md). Check local uncommitted state, managed worktrees, reservations, active runs, locks and pending amendments before changing anything. Preserve unrelated work. A remote checkout alone cannot establish local lifecycle state.

### Starting observations to recheck

| Object at audit time | Interpretation and action |
|---|---|
| `v0.6.6` → `51019449393cf337a1e673926853df79176ae186` | Last validated stable tag. Its CLI rejects `task gate --json`. Keep the tag immutable. |
| `773b69aee32ba1882299dcc8db797da3dbfa6eaa` | Candidate 0392, qualified separately by 0393. Includes W1 review rules and W2 fix handoff and machine-readable gate. Keep as the reference for existing supervised operations. |
| `main` at `e6cac35d433667eb6796ec27c535ed7a1f14c1b6` | Contains the integration pin and the 0406 command preflight. Its package banner is still 0.6.6. |
| `integration/v0.6.8` and `preview/v0.6.8-work` at `de1c6cc239af8adb6b4e5e0f527ab945325b5954` | Same commit, 77 ahead of main. Includes `preview/v0.6.7` at `aa5edaf` and `preview/v0.6.8` at `556a101`. Candidate base for the future stage. Avoid replaying these histories. |
| `preview/v0.6.6a` at `a0e1620ba6cc3f1257b2d046e36400bcb07cfd0b` | Its `dist` tree matches main. The delta includes intermediate metadata, a blocked 0402 and the 0405 version test. Compare semantics even if Git reports a clean merge. |
| `preview/v0.7.0` at `f5cbdec`, `dots/audit` at `b6649b0`, `hotfix/historical-epoch-reader` at `a9e0c7e` | Keep the manual 0415 pilot and research separate. Compare historical fixes by behavior against 0222 and 0224 before any reuse. Preserve unique refs. |

Recheck exact refs, ancestry and tag peels. Capture changed facts in the execution plan. If a newer integration tip is eligible, use that verified successor. If two tips diverged, compare their unique work, open contracts and intended targets before selecting a base. Never discard either side to align branch names.

## Where work goes

Apply these rules to new work after the relevant policy is adopted. Use the existing repository conventions until then. The default workflow should answer “where does this go?” before an agent allocates a branch or task.

| Intent | Place | Exit |
|---|---|---|
| A future idea explicitly requested for later | Existing APK backlog mechanism in `.tasks/backlog/` | Keep as an idea until explicit promotion. No branch per idea. |
| An optional hypothesis or experiment | [Document proposal](../proposals.md) or existing research area. Use `research/<topic>` for a substantial isolated study. | Record the observation, limits and disposition. No implementation authority. |
| A concrete change spanning tasks, releases or repositories | `planning/<topic>` with one entry point in `docs/handoff/<topic>.md` | Reference the immutable handoff in the prompt. Translate selected work into scoped contracts on the designated integration base. No backlog copy. |
| A single executable change, including a small fix or docs change | `task/<id>-<slug>` from the pinned integration tip | Verify, independently review when required, complete and integrate into `stage`. |
| A coordinated set of tasks | Use a milestone and dependencies. Only for indivisible integration use a temporary `sprint/<slug>` from `stage`. | Each writer keeps a task branch. Test the combined result, then integrate the sprint into `stage`. |
| An urgent repair to a stable build | `hotfix/<id>-<slug>` from the stable base | Qualify the repair, promote through the stable path and merge its original history back into integration. |
| A release freeze while integration continues or an exact-SHA job requires a separate head | `release/vX.Y.Z` at the selected candidate | Validate and retain the exact candidate. Retire only when references and outstanding operations permit. |
| Local acceptance and stable delivery | `stage` for integrated work and local QA, `main` for the accepted stable line | Record the tested SHA and artifact. Confirm actual deployment separately. For the kit, the validated tag is the install reference. |

Planning and research branches carry no runtime dependencies. Do not merge a whole planning tree just to read it. Keep one durable handoff per initiative, link to it by Git ref, commit and path, and avoid copying the same plan across branches. When a plan is accepted, move its lasting rules into the canonical decision record, templates and guides through reviewed tasks. Keep proposals, backlog, contracts and execution evidence distinct.

## Delivery order

The labels below are work packages, not task numbers or existing wave IDs. Reconcile them with current cards. For each missing contract use APK to allocate a free ID, declare scope and forbidden files, dependencies, risk, verification and reviewer requirements. Do not infer unused numbers from gaps. A blocked publication decision must not stop unrelated diagnostics or tests.

### A. Reconcile history and release decisions

1. Inspect the source checkout with `node dist/cli/index.js` and check build currency. Compare the remote and local integration lines, primary branch, app defaults and active writer versions. Do not change a writer while an operation in the same common Git directory is active.
2. Identify a single stage base. If no stage exists and creation is authorized, use the verified integration tip, never the planning commit. If stage exists, verify ancestry, pending work and enrollment first. Do not reset, rename or delete branches to impose a convention. Keep `main` and all published tags unchanged during development.
3. Record the difference between 0402 blocked on the intermediate branch and 0402/0403 todo on the integration line. Check the canonical claim journal before any claim. Preserve the full-version test from [0405](https://github.com/HaidaDaniel/AgenticProjectKit/commit/85c0502144c76ac8e74a3d35c0551ffe22838189) with a reviewed integration or a new scoped equivalent test. Do not import the intermediate version, release statements or a different task's evidence.
4. Draft an explicit successor decision to ADR-0149. Recommend one numeric `v0.6.8` candidate containing the useful availability and throughput work, treating `0.6.7` as an included milestone and retiring the unshipped letter sequence only if accepted. Preserve the standalone qualification requirement. Map 0402/0403, 0394's publication dependency and 0395–0397, plus any downstream packaging prerequisites. If the old policy stays, qualify its candidate separately under that policy. Do not mark an unpublished release done. Keep the validated stable marker unchanged until post-tag proof.
5. Keep the kit release process and the coordinator's autonomous review work separately identified by repository and task. The coordinator may continue supported work on the already qualified pin while the kit evolves.

### B. Make installation identity observable

Start with [installation inspection](../../src/core/doctor/installation.ts). Reproduce the lockfile problem with sanitized fixtures before changing the reader.

- Support a single pnpm lock v9 document and a recognized package-manager preface followed by one project document. Bind the root importer's APK entry to the exact source, resolved tarball and appropriate package metadata inside the same document. Retain bounded reads. Reject ambiguity, repeated project roots, conflicting locators, split-document matches, unsupported constructs and duplicate fields. A missing observation stays unknown. Test CRLF, single and double documents, wrong SHA, conflicting integrity and unrelated dependencies. Never choose the last document blindly.
- Add a versioned read-only installation report, for example `apk doctor --json`. Preserve current text and exit behavior. Separate declared source, locked source, installed package, actual launcher and coordinator admission. Include version, commit when proven, integrity when available, manifest and distribution fingerprints, known protocols, evidence origin and reasons for unknown or mismatch. Never execute an untrusted launcher to inspect it. Avoid remote calls, secrets, private paths and expensive hashing on ordinary status or claim.
- Recreate isolated installs of the four numeric-banner builds above. All reported `0.6.6`. The tag rejected JSON gate, the other three exposed `apk-task-gate-v1`. The integration pin and main had identical installed manifests and different distribution contents. A valid JSON refusal is different from a passing gate. Test missing, altered and stale packages. If letter tags remain supported, cover `v0.6.6a` paired with `0.6.6+a` explicitly.
- Keep the 0406 preflight. Exercise 240 and 241 UTF-16 units and a multiline command before launch and on resume. Confirm that invalid input creates no execution effects. Keep longer procedures in tracked scripts.
- Add a focused regression for [qualification evidence](../../scripts/standalone-qualification.mjs). A redacted `<fixture>/tmp/apk/tool` path can trip the absolute-path detector. Preserve refusal of actual absolute paths and sensitive values. Exercise the command and the complete report, including a real temporary path in a separate argument.

### C. Let APK own the branch plan

Start with [workspace creation and prepare](../../src/core/workspaces/index.ts), [workspace commands](../../src/cli/commands/workspaces.ts), the config schema, the direct claim and work entry points, and neutral instruction templates. Today a caller can supply `--branch` and `--baseline`. Creation can default to `apk/workspace/<id>` and `HEAD`. The new behavior below is proposed.

1. Add a small repository policy for roles, naming, allowed exceptions and `off`, `warn`, `enforce`. Existing repositories with no policy keep today's behavior. Offer a visible opt-in profile for new projects. Map existing names such as `master` or `staging` to roles during migration. Never assume a default branch is the deployed build. Report ambiguous or absent bases. Never silently create or rename stable branches.
2. Provide a shared read-only resolver and versioned machine output for the CLI and coordinator. For a given repository, operation intent, task and target, show the actual ref, pinned base commit, proposed branch, integration target, policy version, reasons, exceptions and next action. A preview must not claim, reserve, create a worktree, fetch or write. A stale tracking ref is an observation, never proof of current remote state.
3. Generate `task/<id>-<slug>` once. Preserve the canonical ID, allow wider IDs, use a bounded deterministic ASCII slug and fall back to the ID. Check Git ref validity, case and prefix collisions, branch reservations, managed records, worktrees and pending intents. Persist the selected branch and base for retries. A title change or worker switch must not create another branch. Keep actor and model in metadata. On a foreign collision, stop with a diagnostic.
4. Feed the same plan into create, prepare, claim and mutable work issuance. Recheck the approved base and policy under the existing coordination locks before mutation. Reject a changed plan without side effects. Apply enforcement to direct implementation on stable and integration refs. Allow explicitly scoped coordination work such as committing task definitions, integration and recovery under repository rules. Keep read-only commands usable. Git host protections are separate from CLI enforcement.
5. Require full history and a committed free `todo` contract visible at the pinned base and current checkout. Preserve current mutable-task exclusions. One task per managed checkout. After the contract lands, the existing CLI supports the following invocation for a new task.

```sh
node dist/cli/index.js workspaces prepare --task "$TASK_ID" --owner "$OWNER" \
  --baseline "$BASE_SHA" --branch "$TASK_BRANCH" --json
```

Check `workspace.branch`, `workspace.baselineHeadSha`, `checkoutPath`, owner, task and `claimed` against the plan. Resume may return a previously recorded workspace. Continue only in the returned checkout. Do not issue a second claim. For existing operations preserve their stored branch, paths and admission profile through resume, cancellation and settlement.

6. Prefer fast-forward. When parallel work diverges, preserve original commits with a merge and test the integrated tree. Avoid pulling a moving stage into an active claim by default. A bound candidate must retain its SHA. No amend, squash, rebase or force push of evidence-bound work. Keep lifecycle bookkeeping separate. Before any cleanup preview, verify a named local target containing both candidate and workspace tip. An eligible preview conveys no deletion authority.
7. Update neutral policy, generated agent instructions, CLI help, examples and tests together. Cover two parallel tasks, same-task races, duplicate slugs, detached HEAD, stale local and remote observations, missing stage, custom role names, protected refs, retries after interruption, old records and dirty worktrees. Demonstrate that a fresh agent starting with only the handoff reference chooses the correct destination without reading chat history.

### D. Preserve complete verification when reports are shortened

Investigate R04 independently before broad multi-agent rollout. At the audited base [live attribution](../../src/core/tasks/index.ts) can refuse proven unrelated work above the display limit of 16 commits or 128 path entries. This bound applies to the proof interval of a resumed task. The overall history of stage can be longer. See [existing failure fixtures](../../src/core/tasks/lifecycle-worktree.test.ts) and the [R04 study](https://github.com/HaidaDaniel/AgenticProjectKit/blob/b6649b0e8fce7c52333457c31632bb54fb278f34/research/v0.6.7/attribution-scaling/PROTOTYPE.md).

- Reproduce the current refusal first. Keep the full bounded proof through ownership, overlap, merge, freshness, persistence and historical revalidation. Limit only presentation, with totals and an explicit truncation marker. Never consume a partial view as authority.
- Cover 16/17 commits, 128/129 path entries, 18/18, 18/93, hidden-tail overlap, missing ownership, reordered evidence, a new process, historical gate and hard internal limits. Retain the existing technical bounds and fail closed on ambiguity. Never reopen or certify 0221 or 0361 based on a new fixture.
- Keep [verification planning](../guides/verification-timeout-recovery.md), optional `--expect-plan`, timeline, evidence reuse and bounded per-command Git batching. [Guard measurements](../research/v068-local-workflows.md) prevented five deliberately stale launches with added overhead on short checks. The [merge-heavy comparison](../research/v068-verification-cost.md) saw 31.63% median paired savings in ten synthetic pairs, including eight merges. Measure representative linear and merged workflows with equal proof outcomes before generalizing. Avoid persistent result caches and blanket reruns.
- Retain [capacity and pending-removal diagnostics](../../src/core/workspaces/capacity.ts). The [cleanup study](../research/v067-removal-baseline.md) simulated a permission failure. Add a concise post-restart inspection guide and a read-only repeated-inspection test. Preserve the receipt, intent and checkout on uncertain completion. Keep automatic destructive recovery after a reboot outside this release until a separate VM study demonstrates reliable terminal proof. An absent PID alone is insufficient.

### E. Qualify the coordinator separately

Define the kit side of a compatibility contract and test it with synthetic consumers. Keep downstream adapters and real project records in their own authorized repositories. No consumer checkout, coordinator or network is required for ordinary local APK operation.

- Retain the reviewed 0392 pin while qualifying its successor. The adapter should recognize explicitly reviewed profiles keyed by exact source, archive integrity, version, manifest and distribution hashes, protocol and naming policy. Record the chosen profile at operation creation. Do not accept arbitrary newer builds on a version banner or protocol name. Never silently switch a running operation to a new profile.
- In the adapter, replace assumptions about vendor-specific branch names in creation, assignment validation, observation, restart, fix, integration and settlement. Read recorded names for legacy operations and use the shared resolver for new ones. Verify old and new operation formats through pause, resume, cancellation and close. Change enrollment only after accounting for open operations. Keep one writer version per Git common directory.
- Exercise owner and reviewer separation, rejected ambiguous pass, current fix handoff, re-verification, `apk-task-gate-v1` including null role, stale evidence, missing external proof, inventory compatibility, historical completion and an interrupted operation that closes without duplicate launch. Validate a disposable project before one authorized low-risk real pilot. Capture the deployed hash and acceptance separately from Git state.
- Keep 0394–0397 behind their actual dependencies. In order, test optional structured self-review, typed findings and repeat keys, infrastructure failure versus review outcome, then report-only diff risk. Self-review cannot earn independent review credit. Do not invent observations for required pilots.

### F. Qualify and promote

1. Each contract gets a committed implementation candidate, canonical verification, the required independent review, a current native gate and owner completion. Commit tracked lifecycle updates separately. Check final integration for regressions. Respect risk-specific verification and existing evidence. A fresh clone cannot regenerate missing historical approval.
2. Freeze package identity, scope and note on one exact candidate. Run `pnpm release:check`, verify a clean tracked distribution, then run [standalone qualification](../releases/intermediate.md) in the required modes. Validate old and current worker contracts, installation, offline operation, migration and rollback reads. Inspect actual exit receipts, runtime versions and exact SHAs.
3. [Hosted Quality](../../.github/workflows/quality.yml) currently checks push to main and PRs. The exact candidate job requires a same-repository PR whose head matches `APK_RELEASE_CANDIDATE_BRANCH`. Confirm the actual checkout SHA and job result. A skipped job, merge-only run or unrelated green SHA cannot satisfy exact-candidate evidence. Any proposed change to hosting rules belongs in a separate scoped task.
4. Require the applicable explicit authority before publication. Keep annotated tags immutable. Verify the remote tag object, peeled SHA, clean post-tag install and rollback before moving the validated marker in a separate record. Preserve the prior qualified build on failure. The coordinator rollout remains a separate decision.
5. Promote only a tested commit or a separately checked final merge result. In applications track environment, commit, artifact digest, actual health observation and last working rollback target. A branch update alone does not establish deployment. Roll out one authorized consumer at a time with manifest and lock together. Stop rollout on incompatibility.

## Handoff at the end of a run

Return the selected base, policy and branch decisions, task IDs, owners, dependencies, candidate and completion SHAs, exact checks run, review and gate outcomes, remaining blockers and the smallest next action. Separate local results, remote observations, publication and deployment. Keep private consumer names, installation inventories, runtime records and approvals outside this public repository. Continue independent work while a decision is pending. No release, merge to main, downstream mutation or infrastructure action is implied by this handoff.
