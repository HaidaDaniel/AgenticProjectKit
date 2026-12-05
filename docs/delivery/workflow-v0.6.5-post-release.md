# v0.6.5 post-release validation

Status: actual-tag validation passed.

This record supplements the immutable [v0.6.5 release note](../releases/v0.6.5.md). It
records the publication identity and the checks run after the v0.6.5 tag was created. The
tagged note was not backfilled.

## Published identity

| Fact | Value |
| --- | --- |
| Annotated tag object | `69cdbdfd4478181b6ac0210954e5b15cbc9c4166` |
| Peeled release commit | `6b38ac307ddd8f067558b1d0700720c4be3c5604` |
| Remote tag | `refs/tags/v0.6.5` (same annotated object and peel) |
| Package version | `0.6.5` |
| Hosted Quality | [run 47558827674](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/47558827674), `success` for `6b38ac3` |
| Tagged note | Not modified after publication |

## Pre-tag gate

Release task 0352 passed its completion gate on `6b38ac3` with this evidence:

- `NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check` passed in 816 s. It covered 1189
  source tests and coverage at 91.83% lines and statements, 98.42% functions and 82.76%
  branches, with thresholds unchanged. It also covered build, APK lint, read-only sync and
  audit.
- Dist parity passed.
- A cold install of the exact commit passed, from a fresh store and cache on Node.js
  `22.22.1` and pnpm `10.28.1`. All three aliases reported 0.6.5. The installed `dist/` was
  identical to the candidate. `init`, `sync --write`, `sync`, `lint` and `doctor` passed. The
  merged-lineage recovery smoke passed.
- Independent release review passed. A first review of `7f9dd4c` requested changes: the
  downgrade section understated its scope. Every epoch v0.6.5 writes, linear included, makes
  the whole checkout journal unreadable to v0.6.4. The note was corrected in `6b38ac3`, which
  received fresh verification, a fresh cold install and a passing fresh review. That review
  reproduced both directions:
  - a v0.6.4 epoch is read and verified by v0.6.5;
  - a v0.6.5 epoch makes v0.6.4 fail closed for unrelated tasks.
- Exact-SHA hosted Quality run 47558827674 passed.

Tasks 0350 and 0351 had passed their own gates first.
- **0350:** candidate `8d7ede6`, hosted Quality run 47554460769, independent review.
- **0351:** candidate `851550a`, independent review.

The hosted Quality failures on `main` from `9b3508f` through `851550a` had two causes:
- merged coverage maps corrupted by a compiled test child that loaded tsx, fixed in `224e25a`;
- a claim-refusal assertion that only matched the older Git wording, fixed in `8d7ede6`.

## Actual-tag installation

A disposable consumer was created with a fresh pnpm store and cache. It was installed from
the published tag:

```sh
pnpm add -D --store-dir <fresh-store> --cache-dir <fresh-cache> \
  "agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.5"
```

Results on Node.js `22.22.1` with pnpm `10.28.1`:

- Installation succeeded from the GitHub tag and resolved commit `6b38ac3`.
- `apkit --version`, `apk --version` and `agentic-project-kit --version` all reported
  `agentic-project-kit 0.6.5`. The installed package metadata reported `0.6.5`.
- The installed `dist/` was byte-identical to `git archive v0.6.5 dist`.
- `init`, `sync --write`, `sync`, `lint` and `doctor` passed in a fresh project. `doctor`
  ended with `Result: pass`, and the second sync reported all generated files current.
- A consumer pinned to `v0.6.4` upgraded to `v0.6.5` with a fresh store. Its package and CLI
  version moved from `0.6.4` to `0.6.5`.

## Merged-lineage recovery smoke

The smoke script drives only the installed CLI through two disposable Git fixtures. The
synthetic operator actor and digests are fixture inputs, not real approval.

| Scenario | v0.6.5 result |
| --- | --- |
| Proven merged history | Two dependencies completed in managed workspaces and were merged into the integration branch. The blocked integration was then released and reclaimed. An amendment epoch with the exact preview digest wrote a merged epoch. Verify passed, and independent review, gate and `done` completed. |
| Unproven sibling commit | Merged history containing an unowned source commit failed `task verify --check-files-only` with an "unproven branch commit" diagnostic, and the gate refused. |

As a negative control, the installed v0.6.4 CLI refused the same proven fixture. It reported
`Epoch recovery found merge or rewritten ancestry ... unsupported history fails closed`. This
confirms that the smoke exercises behavior new in v0.6.5.

## Nuts Garden task 0210

The published v0.6.5 CLI ran a read-only `task gate 0210` in the authoritative workspace
`.apk-workspaces/ws-mx7ih5qx-735cdbda`. At the time:
- the workspace was clean at `5bbd8ba`, with the task blocked and ownerless;
- the primary checkout was at `3066dad` on a different branch.

Lifecycle files in all 27 registered worktrees were hashed before and after: 4893 files,
none changed. The gate read metadata from all 27 worktrees and recognized the operator
reconciliation `0468c56..bc908ee`. It reported:
- an unamended contract;
- scope violations for the `0206` and `0207` task files;
- missing quality, rendered-mobile, live, report and review evidence.

This matches the disposable replica in the [recovery guide](../guides/dag-integration-recovery.md#recovering-the-real-nuts-garden-0210).

Production source and `dist/` are identical between `224e25a`, where the replica proof ran,
and `v0.6.5`. The replica result therefore applies to the published release. It showed a
merged epoch carrying 158 paths, with lineage clean and no `0206`/`0207` scope violation.

The real task was not executed or modified. Its recovery still needs these operator-owned
steps from the guide:
1. a recovery branch at the block anchor `5ced274`;
2. a task-file-only re-record of the block;
3. release and reclaim;
4. operator approval of the exact amendment digest;
5. the real verification checks, independent review and gate.

## GitHub Release object

No GitHub Release object was created or verified: this environment has no `gh` CLI and no
GitHub API token. The immutable annotated tag is published and validated. Creating the GitHub
Release remains an operator step. No npm registry publication is claimed.

## Residual limitations

- Mixed-version mutation and downgrade are unsupported once this version has written any
  epoch, as the release note states. The v0.6.4 lost-append race was not exercised again
  after publication.
- Merged-epoch replay reads current lifecycle sources. A later overlapping claim can make an
  earlier valid merged epoch unprovable; this fails closed.
- Windows journal replacement and platform-level durability were not exercised.
- `apk task reconcile --apply` reports a first application as `alreadyApplied: true`. This
  pre-existing reporting defect, present since `9651891`, was observed during the 0351
  coverage work and is out of this release's scope.
- The immutable tagged note keeps its pre-tag wording by design.
