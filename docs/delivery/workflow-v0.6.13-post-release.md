# APK v0.6.13 post-tag qualification

Task 0482 verifies the published tag and the package installed from it. The
[release note](../releases/v0.6.13.md) keeps the original candidate text. Keep
[v0.6.12](workflow-v0.6.12-post-release.md) as the validated installation until
0483 is complete. The [supervised pin](../releases/orchestration-pin.md) is
unchanged.

## Publication

| Observation | Value |
| --- | --- |
| Published ref | [refs/tags/v0.6.13](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.13) |
| Annotated tag object | `d78812979087d27f06fb86d4ec8a056fc74aa3ee`, unsigned |
| Direct target and peeled commit | [81cfe5205fde6d68d4e5b8653c78448680c66c81](https://github.com/HaidaDaniel/AgenticProjectKit/commit/81cfe5205fde6d68d4e5b8653c78448680c66c81) |
| Git tree | `2da9087d826ccd053981c61c1aac61b664e7f75f` |
| Installed source | `github:HaidaDaniel/AgenticProjectKit#v0.6.13` |
| Package | `agentic-project-kit@0.6.13` |

On 2026-12-31 the operator approved this tag, this full commit and, after
successful post-tag checks, the change of installation guidance on `main`. The
tag followed the completed [pre-tag qualification](v0613-remote-qualification.md).
It was absent locally and on origin before one explicit refspec published it.
The local and remote object and peel agreed after the push and after the checks.
The v0.6.12 tag keeps object `317e9847d4edc27305aea6e11590208b6c0efaee` and
commit `fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8`.

## Hosted CI

The operator waived the pull request and hosted CI before publication. The
release note still names hosted qualification as a condition; that text is frozen
and does not describe what happened. **No hosted run checked the tagged commit.**

The push to `main` started an ordinary
[Quality run](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52992293269).
`Clean-checkout quality` passed there at 15:51 UTC, before the tag. It tested
`e9e36c52fda7fa6d24a6d3c4689de32f764453e0`, which differs from the package only
in two task cards. The exact-candidate job was skipped. This supports the same
source and `dist` but is not proof of the exact commit.

## Checks of the published tag

A clean checkout of the tag ran the standalone harness on Linux x64 with
Node.js 22.24.0, pnpm 12.31.0 and Git 2.43.0, from 2026-12-31T16:00:57Z to
16:01:44Z:

```sh
node scripts/standalone-qualification.mjs --mode post-tag-ref --package-dir . --ref v0.6.13 --prior-ref v0.6.12 --output "$report"
```

All six groups passed: installation and provenance, bootstrap, local operation,
independent review, contracts, upgrade and recovery. The last group upgraded a
v0.6.12 project and read the new data with v0.6.12 on a disposable copy.

The public command below ran in a separate project with an empty store:

```sh
pnpm add -D agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.13
pnpm install --frozen-lockfile --offline
```

| Check | Result |
| --- | --- |
| Commit resolved in the lock | `81cfe5205fde6d68d4e5b8653c78448680c66c81` |
| Lock integrity and SHA-512 of a direct archive download | equal, `sha512-QeOexStgCR6lmdrFGqmwM/6ofhSFr8EmmVAXL7cCYDMxHUZkSWpo6Ywl4LtY3swz8HjXY526lgczBaEGwu0Frg==` |
| `package.json`, `README.md`, `LICENSE` and 144 `dist` files | same as Git |
| `dist` in the archive downloaded by tag name | same as Git |
| `apk`, `apkit`, `agentic-project-kit` | 0.6.13 |
| Frozen offline reinstall | exit 0, lock unchanged |
| Installed consumer matrix and collaboration checks | exit 0, output identical to the pre-tag run |
| Workspace lock with bundled and transitive peer dependencies | `observed`, pin `pinned`, lock `matched` |
| Lock without integrity | `unknown`, `missing-integrity` |
| External launcher | `mismatch`, `different-launcher-location` |

`doctor` reports `observed` for a changed build with the same version. Compare
the installed files with the release to detect such a change.

## Limits and rollback

- Linux x64 only. Upgrade coverage starts at v0.6.12; no earlier or
  intermediate version was tested.
- Once a project records an `Outcome`, v0.6.12 rejects the evidence journal and
  its gates fail for tasks that share it. Read the
  [downgrade boundary](../guides/consumer-migration.md#outcome-and-conditional-work-downgrade-boundary)
  before using outcomes.
- After an upgrade `lint` and `sync` exit 1 until `sync --write` refreshes the
  exported instructions. A rollback needs the same step with the old version.
- Keep one writer version per Git common directory.

## Retained evidence

Receipts stay in the Git common directory under the payload SHA.

| Record | SHA-256 |
| --- | --- |
| `post-tag-ref.json` | `ca37c5f0e02160da6b5743e8b6706c092d294776f4c417ba2ad2e079aeb55999` |
| `post-consumers.json` | `a28765a21134598fe0dbc9c01d39d51bc6158fde9142a9a1dd72bea19c42822d` |
| `post-collaboration.json` | `692024bcbb9dc3c847d926162f7bcdb640b8f12dd04b72e24de85b3b238b00af` |
