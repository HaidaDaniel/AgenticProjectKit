# v0.6.4 post-release validation

Status: actual-tag validation passed.

This record supplements the immutable [v0.6.4 release note](../releases/v0.6.4.md).
It records publication identity and post-tag behavior after the v0.6.4 tag was
created; the tagged note was not backfilled.

## Published identity

| Fact | Value |
| --- | --- |
| Annotated tag object | `2e8785fb2961b6c9565c80f1b038cada6337cc5f` |
| Peeled release commit | `f52d3d63afef8f54eaafe8b488e6ad298a30861a` |
| Remote tag | `refs/tags/v0.6.4` (same annotated object and peel) |
| Package version | `0.6.4` |
| Hosted Quality | [run 46925985684](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/46925985684), `success` for `f52d3d6` |
| Tagged note | Not modified after publication |

The release includes corrective task 0346, which closed three reproduced
verification boundary defects before tagging: ownerless and previous-owner
automated evidence is diagnostic-only for the gate, CLI `SIGINT`/`SIGTERM`
aborts the active verification process group, and the output-log target is
revalidated before each check.

## Actual-tag installation

A disposable consumer was created with a fresh pnpm store and cache and
installed directly from the published tag:

```sh
pnpm add -D --store-dir <fresh-store> --cache-dir <fresh-cache> \
  "agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.4"
```

Results:

- Installation succeeded from the actual GitHub tag.
- `apkit --version`, `apk --version`, and `agentic-project-kit --version` all
  reported `agentic-project-kit 0.6.4`.
- Installed package metadata reported version `0.6.4`.
- The installed `dist/` was byte-identical to `git archive v0.6.4 dist`
  (recursive diff: no differences).
- `init`, `sync --write`, `sync`, `lint`, and `doctor` passed in a fresh
  disposable project. `doctor` ended with `Result: pass`, and the second sync
  reported all generated files current.
- A disposable consumer pinned to `v0.6.3` upgraded to `v0.6.4` with the same
  fresh store/cache; package and CLI version moved from `0.6.3` to `0.6.4`.

The host used Node.js `v24.22.3` and the repository toolchain used pnpm
`10.28.1`; the disposable consumer resolved with pnpm `10.30.3`. Hosted Quality
used the declared Node.js `22.22.1` and pnpm `10.28.1`.

## Verification boundary matrix

The installed v0.6.4 CLI was exercised in disposable Git fixtures. All ten
scenarios passed:

| Scenario | Result |
| --- | --- |
| Short deterministic timeout | Fails as `timeout` with the configured `1000 ms` limit, not as an unidentified signal. |
| Successful large output | A 3 MiB stdout command exits zero and passes. |
| Timeout override | `--command-timeout-ms 5000` allows a 1200 ms command; `300` (rejected by validation) and short bounds fail closed. |
| Descendant termination | A SIGTERM-ignoring descendant is gone after timeout escalation. |
| Resume freshness | `--resume` reuses a current owner PASS without executing the command; a candidate change reruns it. |
| Contract pin and amendment epoch | A post-claim contract edit blocks verify; `task amendment preview` plus `task epoch` with the exact operator digest restores verification. |
| Protected output-log paths | `.agentic/evidence.jsonl` and a hardlink alias are refused. |
| High-risk evidence preflight | Creation rejects a high-risk contract without an evidence category; lint warns; legacy claim warns. |
| Workspace prepare and recovery | `workspaces prepare` created a managed checkout and inspection/recovery commands succeeded. |
| Nuts Garden 0195 recovery syntax | Evidence/provenance/gate/recover inspection, release, reclaim, and resume were verified on a disposable 0195 fixture without touching the real task. |

An additional actual-tag check sent `SIGINT` to `apk task verify` while a
detached descendant was running. The CLI exited and the descendant died,
confirming the corrective process-group cancellation path in the published
artifact.

## Release gate evidence

Pre-tag verification at `f52d3d6` passed:

- Task 0347 checks: `release-check`, `docs-tests`, `docs-consistency`, and
  `typecheck` all current PASS; the live `actual-tag-validation` check was
  recorded after publication.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check` passed, covering
  1109 source tests, 36 documentation tests, coverage gates, build, APK lint,
  read-only sync, and audit.
- Independent release review by `opencode-v064-release-reviewer` passed.
- Exact-SHA hosted Quality run 46925985684 passed.
- Task 0346 corrective candidate `78014ae` passed the full source-test command
  set, typecheck, lint, dist parity, and independent review before tag.

## Nuts Garden task 0195 recovery

The documented recovery sequence was validated against the published CLI syntax
in a disposable fixture. For the real downstream repository, run from its root
with its pinned APK and keep `.agentic/` journals:

```sh
pnpm exec apkit task evidence 0195
pnpm exec apkit task provenance 0195 --json
pnpm exec apkit task gate 0195
pnpm exec apkit task recover 0195
```

Then upgrade through the project's exact-pin process, release/reclaim a blocked
or stale claim if needed, and resume only when the candidate is unchanged:

```sh
pnpm exec apkit release 0195 --owner <agent-id>
pnpm exec apkit claim 0195 --owner <agent-id>
pnpm exec apkit task verify 0195 --owner <agent-id> --resume
```

If the declared check is legitimately longer than ten minutes, rerun with a
bounded `--command-timeout-ms` or use the operator-approved amendment epoch;
do not bypass verification. The real task 0195 was not executed or modified.

## GitHub Release object

No GitHub Release object was created or verified because this environment has no
`gh` CLI and no GitHub API token. The immutable annotated tag is published and
validated; creating the GitHub Release remains an operator step. No npm registry
publication is claimed.

## Residual limitations

- Output-log containment is best-effort against a concurrent external process
  between the final recheck and `open`; the verification command itself already
  has repository write access. A prior check's symlink or hardlink swap is
  refused by the per-check revalidation.
- A legacy claim whose historical contract cannot be proven remains recoverable
  with a diagnostic. New claims are contract-pinned; this documented legacy path
  is unchanged.
- Windows process-group and `taskkill` behavior was not exercised in this
  validation.
- The immutable tagged note retains its pre-tag wording by design.
- The independent review noted that the CLI SIGINT regression fixture's command
  length exceeds the 240-character evidence summary bound; the fixture still
  proves process-group cancellation, and the product behavior is not affected.
