# Choosing and returning a branch

Start with the repository's task system, current Git status, worktree inventory, open tasks and pending recoveries. Preserve uncommitted work. A branch name alone conveys no ownership, deployment status or permission to publish. All commands below run locally.

For a shared research or idea ref, follow the
[collaboration guide](collaboration.md). Read an approved revision
without switching branches. Confirm the task contract separately.

## From a handoff to one task

Read `git show <full-commit>:docs/handoff/<topic>.md` from the approved
source. Check the local task graph, current branch, worktree inventory,
locks, pending recovery and registrations. Use the backlog only on
request, and use `tmp/apk/` for scratch in your assigned checkout.
Translate accepted work to narrowly scoped task files on the designated
integration base. Pin the committed contracts before allocating writers.
A milestone is usually enough for work spanning tasks. Avoid a separate
sprint branch when independent results can integrate directly.

In this kit's consolidation checkout `stage` is the integration line.
Use `node dist/cli/index.js` in place of `apk`. With no enabled profile
the planner shows legacy defaults. Set `TASK_BRANCH` to the agreed
`task/<id>-<slug>` and `BASE_SHA` to the verified local integration tip.
Use both `--branch "$TASK_BRANCH" --baseline "$BASE_SHA"` in the preview
and in preparation. An off-mode preview can have a null target. Confirm
the target from repository policy before proceeding.

For example, with policy absent in the kit, start from the coordination
checkout on stage. Confirm the approved title and branch, then inspect
the complete first response before supplying its plan ID to prepare.
Use no `--intent` or `--target` override for an off-mode task.

```sh
BASE_SHA=$(git rev-parse --verify refs/heads/stage)
node dist/cli/index.js workspaces plan --task "$TASK_ID" \
  --baseline "$BASE_SHA" --branch "$TASK_BRANCH" --json
# Set PLAN_ID from the successful preview after checking the binding.
node dist/cli/index.js workspaces prepare --task "$TASK_ID" --owner "$OWNER" \
  --baseline "$BASE_SHA" --branch "$TASK_BRANCH" --expect-plan "$PLAN_ID" --json
```

## Compare task identities across pinned branches

Before reusing an ID from another local branch, run the opt-in read-only
comparison. Select at least two full local refs and pin each to its expected
full commit; APK never fetches, checks out, claims, cancels, transfers
ownership or updates the active build.

```sh
apk tasks compare \
  --ref refs/heads/stage --expect <full-sha> \
  --ref refs/heads/old-task --expect <full-sha> --json
```

The `apk-task-branch-compare-v1` result reports each source's ref, commit,
commit age, project identity (`.agentic/config.json` `projectName`), declared
APK pin (`package.json` `agentic-project-kit` declaration or source-checkout
version), task counts and bounded task inventory. Pair relations identify the
merge-base (`base`) and whether one branch is a strict ancestor (ancestry lag)
or the branches diverged/unrelated. Per task it compares presence (missing
cards are reported as missing, never as an unused ID), contract hash (lifecycle
state/owner/notes excluded), state, dependencies/outcome requirements, project
and declared APK pin. Differences on a strict ancestor/descendant pair are
classified as harmless `ancestry-lag`; differing contracts, states or
dependencies on diverged/unrelated branches or a project mismatch are
actionable collisions. A different declared APK pin belongs to the whole
source: it sets `pinMismatch`, `hasActionableCollisions` and one warning, and
stays listed in `fieldsDiffering`, but does not make equal cards collide.
`remoteFreshness` is always
`unknown`: a local tracking ref does not prove remote branch state.

Missing objects, shallow history, a ref that moves during the scan, invalid or
duplicate task cards, or a task inventory that reaches its file, per-card or
aggregate byte bound make the result `complete: false` and exit nonzero. The
scan supports more than 128 cards and nested `.tasks/archive/` directories
within the same bounded task-inspection limits while leaving the separate
collaboration collection limits unchanged. Stale `--expect` commits fail
reliably; inspect the minimal evidence paths/contract hashes/refs and resolve
the collision before assigning work.

## Opt in

Add `branchPolicy` to the existing `.agentic/config.json` and commit the change through the project's normal workflow. Keep the project's other fields. For example, an existing repository might use the following roles.

```json
{
  "branchPolicy": {
    "mode": "warn",
    "stable": "master",
    "integration": "staging",
    "prefixes": { "task": "feature" },
    "coordination": ["contracts", "integration", "recovery"]
  }
}
```

- A missing policy leaves legacy commands unchanged. `off` uses the same defaults of `HEAD` and `apk/workspace/<workspace-id>`. A configured protected role cannot be allocated as a new managed workspace.
- `warn` selects the configured base and name, warns about direct work and permits a different safe task branch. `enforce` also rejects wrong names and direct implementation on protected refs, an unrelated branch or detached HEAD. Both active modes require a valid local base, full Git history, the same committed policy and task directory at HEAD and base, and the same committed free task contract for new work. They reject foreign collisions. Commit policy changes before use.
- With only `{"mode":"warn"}`, the roles are `main` and `stage`. Map existing local branches explicitly. Use distinct short names or slash-separated components made of ASCII letters, digits, underscores, dots and hyphens. Avoid overlapping names and prefixes, including case variants. Prefix keys match the six branch-producing intents below and default to the intent name.
- Never create or rename a stable branch to satisfy a preview. If the intended local integration branch is missing, establish its approved tip explicitly under repository rules. Inspect upstream divergence separately. The plan never fetches. A local tracking ref does not establish remote freshness.
- Before switching profiles, account for pending operations, old writer versions and stored branch names. Keep one compatible writer per Git common directory. Git hosting permissions and branch protections remain separate.

## Choose the intent

Run `apk workspaces plan --intent <intent> --json` with the applicable arguments. Use the default task intent with `--task <id>`. APK also recognizes the task tag `hotfix`. A deliberate `--intent hotfix` selects the stable base for an urgent repair. Prefixes and role names below are defaults.

| Intent and input | Destination | Return path |
| --- | --- | --- |
| `idea` | `.tasks/backlog/`, only when requested | Explicit future promotion only |
| `research --topic <topic>` | Optional proposal or isolated `research/<topic>` | Record observations and limits when requested |
| `planning --topic <topic>` | `planning/<topic>` and one `docs/handoff/<topic>.md` | Reference the immutable commit and translate selected work into scoped contracts on integration |
| `task --task <id>` | `task/<id>-<slug>` from local integration | Reviewed history to integration |
| `sprint --topic <topic>` | `sprint/<topic>` for an indivisible group | Each writer uses its own task branch with `--target sprint/<topic>`. Test the combined result before integration |
| `hotfix --task <id>` | `hotfix/<id>-<slug>` from local stable | Qualify through stable, then return original commits to integration |
| `release --topic vX.Y.Z --baseline <full-sha>` | Exact candidate on `release/vX.Y.Z` when a separate head is required | Preserve the frozen SHA for review. Publication requires separate authority |
| `contracts`, `integration`, `recovery` | Only those explicitly allowed by the coordination list on integration | Commit definitions, integrate reviewed history or inspect recovery respectively |

The three coordination actions are enabled by default. A repository can restrict the list or use an empty list. Coordination previews never authorize task implementation on stage. Only `task` and `hotfix` can drive managed creation. Other intents describe placement. APK never creates a planning, research, sprint, release or protected branch from these previews.

## Start executable work with an active profile

Commit each new free `todo` contract before preparation. Register an owner. Preview the local plan, then pass the returned values to the same checkout. Repeat any explicit intent or sprint target on both calls.

```sh
apk workspaces plan --task "$TASK_ID" --json
apk workspaces prepare --task "$TASK_ID" --owner "$OWNER" \
  --expect-plan "$PLAN_ID" --baseline "$BASE_SHA" --branch "$TASK_BRANCH" --json
```

With an active policy, the explicit baseline and branch are optional because APK chooses both values. `--expect-plan` additionally checks the decision observed before the command started. Refresh on a stale result. Never overwrite a conflicting branch or select a different worker merely to obtain a different name.

A successful `apk-branch-plan-v1` result includes `policyVersion`, `policyId`, `mode`, `intent`, `taskId`, `currentRef`, `currentRole`, `baseRef`, `baselineHeadSha`, `branch`, `target`, `planId`, `resume`, `reasons`, `warnings`, `exceptions` and `nextAction`. Inapplicable refs or tasks can be null. Detached HEAD is reported explicitly. The plan ID binds the local repository, observed checkout, policy and task decision. It carries no approval. On refusal check the nonzero exit, null plan ID and reasons. Never treat a valid JSON response alone as success.

Keep the full numeric task ID, including leading zeros and IDs wider than four digits. APK lowercases the title, replaces runs outside ASCII letters and digits with hyphens, bounds the slug at 48 characters and trims edge hyphens. Empty slugs leave just the ID. Actor and model remain provenance. APK checks names, slash-prefix conflicts and case variants against local refs, worktrees, managed records, pending intents and branch reservations.

Validate the returned `apk-workspace-state-v1` receipt. Check `workspace.taskId`, `workspace.owner`, `workspace.branch`, `workspace.baselineHeadSha`, `claimed: true` and that `checkoutPath` equals the managed workspace path. Work only there. Preparation already claimed the task. For a separately owned claim, `create` retains its previous handoff and resource checks. Do not use it to duplicate an existing branch. A direct claim in enforce mode requires an attached task branch at the planned local base. Keep one mutable task per checkout.

## Continue or return the work

After interruption, follow [restart inspection](restart-inspection.md). Inspect `apk workspaces inventory --json`, `apk workspaces list`, reservations and the task state. Before retrying `prepare`, preview again from the coordinator checkout
with the original arguments. A legacy retry can yield a different plan
ID. Match the original binding, SHA, owner, workspace and receipt first.
Use the refreshed ID only for that same selection. A changed proposal
without a provable binding requires inspection. If the claim and receipt
are already confirmed, continue in the assigned checkout. The first reservation, creation intent and workspace record carry the selected name and pinned base. A new title, later integration tip or different fixer does not allocate another branch. Old records retain their original paths and names. A deliberately released task with its local release handoff can be reclaimed in the original checkout. Existing epoch, contract and attribution checks continue to apply. After an intentional release, verify the handoff before reclaiming in the original checkout. Uncertain identity, ownership or partial removal requires inspection. Preserve evidence and avoid duplicate launches.

Keep candidate-bound verification, independent review and gate evidence with the original commit. Commit lifecycle bookkeeping separately. Prefer a fast-forward to the named integration target. When branches diverge, preserve both original histories with a merge and test the combined result. Do not rebase, squash, amend, force push or pull a moving target into an active claim by default.

Confirm the named local target contains both the candidate and actual workspace tip. Inspect dirty and ignored files, active runs, pending intents and lifecycle preservation. Preview `apk workspaces cleanup <id> --target <local-branch>` only. Eligibility grants no deletion permission. Retain branches while a reference, review, release, rollback or interrupted operation needs them. APK never deletes branch refs. See the [task system](../task-system.md#isolated-workspaces) for the complete settlement checks.

### Evidence and retirement

Use `apk task verify <id> --owner <owner> --profile all --plan --json`
to inspect intended checks. This verification plan has its own ID.
Keep the selection and owner fixed when passing it to verification.
A workspace plan ID cannot serve as a verification plan ID. Use
`apk task timeline <id> --json`, provenance and the current gate to
identify missing evidence. Ask a distinct reviewer to inspect the
complete candidate and evidence. On changes requested issue a fix,
commit, verify and obtain fresh review. A passing review still needs
a passing gate, owner completion and a separate card-only commit.

From the clean target checkout check the following before a preview.
Require both ancestry tests to exit zero. Inspect the integrated files,
including any conflict resolutions. Retain the original candidate and
actual tip even if the resulting tree looks equivalent.

```sh
git --no-optional-locks status --short --branch
git merge-base --is-ancestor "$CANDIDATE" "refs/heads/$TARGET"
git merge-base --is-ancestor "$WORKSPACE_TIP" "refs/heads/$TARGET"
apk task gate "$TASK_ID" --json
apk workspaces inventory --json
```

Open the integration tip in a surviving checkout. For a managed completion
require `proof.mode` equal to `verified`. Compare `originalClaim` (including
its owner and SHA), the effective `baselineId`, `candidate`, `lifecycleTip`,
`target`, selected `evidenceIds`, `reviewId` when applicable,
`verificationRunIds`, `recoveryIds` and the planned archive `receipt`.
The creation record's `candidateRevision` can still be the starting revision.
Both started and terminal events for each verification run must agree
with its selected evidence. A missing required journal, ambiguous recovery
or staged or unstaged tracked edit on the integration checkout blocks
retirement of a verified candidate, including on resume.
The preview detects dropped or fully reverted candidate paths.
Review all later edits counted by `integration.subsequentlyEdited` and
inspect merge resolutions manually. Paths and ancestry alone cannot prove
semantic equivalence. A canceled card or an unchanged branch with only
a terminal primary card (`external-card`) has no verified candidate claim.

Save the full `proof.digest` with your inspection. Use `--expect-proof`
with `--apply` to check the same task, checkout and registration generations,
integration tip and evidence. Refresh the preview if inputs change.
The digest detects drift and grants no authority.

Use the primary checkout for the cleanup preview. Keep every pending
operation, preserved journal and rollback reference available. After
separate approval, perform only the targeted native cleanup, check the
inventory again and confirm the historical gate still passes. Branch
retirement is a separate decision after every worktree and consumer
has released it. Never force a deletion to clear a reservation.
