# v0.6.3 post-release validation

Status: published tag validated. The GitHub release object remains an operator step
because this environment has no `gh` binary or GitHub API token; the immutable annotated
tag is published and is the release artifact.

## Tag identity

| Item | Value |
| --- | --- |
| Annotated tag object | `7a10aa937c8419a1a1ea8bf1bbe74b057533fcc2` |
| Peeled commit | `aee63e91a1decd57598e376bfd94ba4fb7f21b55` |
| Package version | `0.6.3` |
| Hosted Quality | [run 46290144420](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/46290144420), success on `aee63e9` |
| Main-tree gate | `pnpm release:check` exit 0; 1086 source tests; coverage 90.80/81.74/98.05/90.80; sync clean |
| Clean-clone gate | `aee63e9`; exit 0; 1086/1086; coverage 90.81/81.75/98.05/90.81; sync clean |

The tag is immutable. Post-tag results are recorded only in this file; the tagged release
note is not backfilled.

## Actual-tag cold install and smoke

A fresh clone of the published tag (`--branch v0.6.3 --depth 1`, fresh pnpm store) resolved
to `aee63e9`, `git describe --tags --exact-match` = `v0.6.3`, and package version `0.6.3`.

- `init`, `sync --write`, `sync`, `lint --json` (`hasErrors: false`), `adopt --preview`,
  `status --detail`, and `sync` in the managed checkout all exited 0.
- `pnpm pack` produced `agentic-project-kit-0.6.3.tgz` with 120 entries including committed
  `dist/`, templates, and README; installing it into a fresh consumer yielded version
  `0.6.3` and all three aliases (`apk`, `apkit`, `agentic-project-kit`).

## Lifecycle and workspace smoke

- Task creation, registration, claim, and the shared reservation were exercised in a
  disposable repository. `workspaces prepare` returned a managed checkout, marked the task
  claimed, and recorded reservation owner `post-release` in the Git common directory.
- `workspaces cleanup` refused the active workspace with the expected uncommitted/unmerged
  diagnostic; no removal occurred.
- Terminal reservation recovery tests for done/canceled passed 2/2 from the tagged source,
  including the real SIGKILL path.
- Generated instructions in the managed checkout name `apk workspaces prepare` and do not
  contain separate-clone/manual-worktree guidance; `sync --write` then `sync` is green.

## Upgrade smoke

A disposable repository initialized with v0.6.2 accepted the v0.6.3 tarball, reported
version `0.6.3`, and passed `sync --write`, `sync`, `lint` (`hasErrors: false`), and
`doctor`. The first `sync` after upgrade correctly reported out-of-sync generated files
until `sync --write`; this is the documented upgrade step.

## Compatibility and limitations

Legacy tasks, evidence, markers, generated instructions, and reservations remain readable.
The release note lists the bounded limitations: cooperative policy rather than OS isolation,
checkout-local task visibility, manual evidence retention before cleanup, deferred
repository-scoped storage, unverified native Windows/macOS execution, and unverified
power-loss behavior beyond tested interruption paths.

## GitHub release object

Create the GitHub release for the existing tag after authenticating `gh` or using the GitHub
UI; do not move or recreate the tag. Tag URL:
`https://github.com/HaidaDaniel/AgenticProjectKit/releases/tag/v0.6.3`.
