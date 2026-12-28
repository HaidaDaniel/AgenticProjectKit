# Choosing and returning a branch

Start with the repository's task system, current Git status, worktree inventory, open tasks and pending recoveries. Preserve uncommitted work. A branch name alone conveys no ownership, deployment status or permission to publish. All commands below run locally.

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

## Start executable work

Commit each new free `todo` contract before preparation. Register an owner. Preview the local plan, then pass the returned values to the same checkout. Repeat any explicit intent or sprint target on both calls.

```sh
apk workspaces plan --task "$TASK_ID" --json
apk workspaces prepare --task "$TASK_ID" --owner "$OWNER" \
  --expect-plan "$PLAN_ID" --baseline "$BASE_SHA" --branch "$TASK_BRANCH" --json
```

With an active policy, the last two flags are optional because APK chooses both values. `--expect-plan` additionally checks the decision observed before the command started. Refresh on a stale result. Never overwrite a conflicting branch or select a different worker merely to obtain a different name.

A successful `apk-branch-plan-v1` result includes `policyVersion`, `policyId`, `mode`, `intent`, `taskId`, `currentRef`, `currentRole`, `baseRef`, `baselineHeadSha`, `branch`, `target`, `planId`, `resume`, `reasons`, `warnings`, `exceptions` and `nextAction`. Inapplicable refs or tasks can be null. Detached HEAD is reported explicitly. The plan ID binds the local repository, observed checkout, policy and task decision. It carries no approval. On refusal check the nonzero exit, null plan ID and reasons. Never treat a valid JSON response alone as success.

Keep the full numeric task ID, including leading zeros and IDs wider than four digits. APK lowercases the title, replaces runs outside ASCII letters and digits with hyphens, bounds the slug at 48 characters and trims edge hyphens. Empty slugs leave just the ID. Actor and model remain provenance. APK checks names, slash-prefix conflicts and case variants against local refs, worktrees, managed records, pending intents and branch reservations.

Validate the returned `apk-workspace-state-v1` receipt. Check `workspace.taskId`, `workspace.owner`, `workspace.branch`, `workspace.baselineHeadSha`, `claimed: true` and that `checkoutPath` equals the managed workspace path. Work only there. Preparation already claimed the task. For a separately owned claim, `create` retains its previous handoff and resource checks. Do not use it to duplicate an existing branch. A direct claim in enforce mode requires an attached task branch at the planned local base. Keep one mutable task per checkout.

## Continue or return the work

After interruption, inspect `apk workspaces inventory --json`, `apk workspaces list`, reservations and the task state. Retry `prepare` from the coordinator checkout with the original owner. The first reservation, creation intent and workspace record carry the selected name and pinned base. A new title, later integration tip or different fixer does not allocate another branch. Old records retain their original paths and names. A deliberately released task with its local release handoff can be reclaimed in the original checkout. Existing epoch, contract and attribution checks continue to apply. Uncertain identity, ownership or partial removal requires inspection. Preserve evidence and avoid duplicate launches.

Keep candidate-bound verification, independent review and gate evidence with the original commit. Commit lifecycle bookkeeping separately. Prefer a fast-forward to the named integration target. When branches diverge, preserve both original histories with a merge and test the combined result. Do not rebase, squash, amend, force push or pull a moving target into an active claim by default.

Confirm the named local target contains both the candidate and actual workspace tip. Inspect dirty and ignored files, active runs, pending intents and lifecycle preservation. Preview `apk workspaces cleanup <id> --target <local-branch>` only. Eligibility grants no deletion permission. Retain branches while a reference, review, release, rollback or interrupted operation needs them. APK never deletes branch refs. See the [task system](../task-system.md#isolated-workspaces) for the complete settlement checks.
