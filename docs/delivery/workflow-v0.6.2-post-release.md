# v0.6.2 post-release validation

Status: published and validated.

## Tag identity

| Item | Value |
| --- | --- |
| Annotated tag object | `bedff6e5b8b83794e8614b0dca1c0ca674adc2ed` |
| Peeled commit | `b4df405205e6ea66ae88c1093ea9bd6ae28080a0` |
| Package version | `0.6.2` |
| Hosted Quality | [run 46094922012](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/46094922012), success on the exact candidate |
| Local candidate gates | `pnpm release:check` exit 0 in a clean checkout; 1007 source tests and 31 docs tests passed, with 91.24% line/statement, 98.01% function, and 81.74% branch coverage |

The tag is immutable. Post-tag results are recorded only in this file; the tagged release note is not backfilled.

## Actual-tag cold install and smoke

A fresh clone of the published tag used a fresh pnpm store:

- `git clone --branch v0.6.2 --depth 1`, HEAD `b4df405`, `git describe --tags --exact-match` = `v0.6.2`.
- `pnpm install --frozen-lockfile --store-dir <fresh>` exit 0; package version `0.6.2`.
- `--help`, `lint --json` (`hasErrors: false`), `status`, `status --detail`, `tasks --json`, `attention --json`, `workers --json`, `sync`, `doctor`, `quality detect`, and `adopt --preview` all exited 0.
- `init` → `sync --write` → `sync` → `lint --json` in a fresh directory all exited 0 with generated files in sync and no lint errors.

## Packaged consumer

- `pnpm pack` produced `agentic-project-kit-0.6.2.tgz` with `dist/` and `README.md`, 116 dist entries, and the three bins `apkit`, `apk`, `agentic-project-kit`.
- Installing the tarball into a fresh consumer project yielded version `0.6.2`, all three aliases, and a working `apk --help`.

## Lifecycle and multi-worktree smoke

- Task lifecycle: created a task with an automated check, then `claim → verify → review → gate → done` passed end to end.
- Multi-worktree: `workspaces create`, `workspaces list`, and `workspaces inventory --json` succeeded; `workspaces cleanup` preview refused while the task was doing with the expected terminal-lifecycle diagnostic.
- Historical reconciliation: `task reconcile --apply` accepted a linear in-scope range and returned the same record on re-application (idempotent).
- Stale claim recovery: inspection reported the claim and reservation; `task recover --apply` released it to `todo` with an immutable recovery transaction and released the recovery lock.

## Compatibility

Pre-release compatibility audit covered 0.6.0 and 0.6.1 tasks, baselines, evidence, workspace markers, generated instructions, sessions, legacy checkout identities, and legacy reservations using isolated fixtures. No destructive upgrade path was found; Windows legacy adoption failures are fail-closed and recoverable with `apk task recover` followed by re-running adoption. Native Windows execution and a full post-tag 0.6.0/0.6.1 upgrade replay were not available in this cycle; the pre-release audit is the retained evidence.

## Limitations

- The post-tag checks are CLI-level and synthetic; no production downstream repository was upgraded.
- The v0.6.2 release note lists the remaining architectural follow-ups (0317 durable storage, 0318 optional bootstrap, bounded merge-base limitation) and checkout-local historical evidence caveats.
- Performance evidence is retained from the measured `be15a0a` → `618d5d4` pair; see [the benchmark report](../benchmarks/2026-11-28-lifecycle-performance.md).
