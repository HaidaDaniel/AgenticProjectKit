# Agentic Project Kit v0.6.14 publication and rollback

## Publication

On 2027-01-01 the operator approved merging [PR 19](https://github.com/HaidaDaniel/AgenticProjectKit/pull/19)
and publishing the reviewed 0515 commit. The [release note](../releases/v0.6.14.md)
preserves the original freeze. Task 0516 records the subsequent checks.

| Git reference | Verified value |
| --- | --- |
| [Annotated tag](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.14) | `13a5397e80d27eec0e2a5e9f98f4eadd2e3c20cf` |
| Direct target, peeled commit and release branch | `aa78143ffb026042a0827e400c3bb5d463497039` |
| Tree | `3bae73ad1b4b2d30707ebc1bdae6e3d2511ef4ce` |
| PR merge on main, same tree | `71fc2cce04777153adb0798f5cd7b6eb5f37d075` |
| Prior tag v0.6.13 | `d78812979087d27f06fb86d4ec8a056fc74aa3ee` |
| Prior commit | `81cfe5205fde6d68d4e5b8653c78448680c66c81` |

The tag was absent before publication. Local and remote objects and peeled
commits agreed after the push and again after installation.

## Hosted checks

[Quality](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/53154258355)
passed on attempt 1. The checkout logs and the workflow's SHA assertions
confirmed both revisions. The [exact job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/53154258355/job/164600195241)
tested the direct target above. The [ordinary job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/53154258355/job/164600194889)
tested the PR merge preview `4e0a4e282f71a585ca5c256580d99e34b5529e46`
with the same tree. Each passed 1,512 tests and 50 documentation checks.
Both verified the committed distribution and left the checkout clean.
The [release proof checker](../releases/intermediate.md#hosted-release-head-preflight)
accepted the two job records.

## Installation by full commit

Before publication the standalone harness installed the full SHA from
GitHub in `pre-tag-sha` mode. After publication the tag resolved to the
same SHA. Both installations matched the following values.

| Installed content | Digest |
| --- | --- |
| Lock integrity and independent SHA-512 of the commit archive | `sha512-peA/t12A65KGxaDJNshAhXViWaaId32yccpz0UJlxMxQ/o+eYGQ3GnVdLC7f8/DFCjUnp6q57dhMIGoEmCdpOQ==` |
| Manifest SHA-256 | `c301192b02b6dbca01b761ed15523a8f5b87059afb5a5db3e18d0db93596b15f` |
| Distribution tree SHA-256 | `c6cc2f201eda1152950c93eb36029f05510b4fd7fd517865fd7ecd362047d75e` |

## Checks of the published tag

On Linux x64 with Node.js 22.24.0, pnpm 12.31.0 and Git 2.43.0 the
clean checkout of the exact target passed all six standalone groups.

```sh
node scripts/standalone-qualification.mjs --mode post-tag-ref --ref v0.6.14 --package-dir . --prior-ref v0.6.13 --output "${reports:?}/post-tag.json"
```

In a separate empty project the following commands succeeded.

```sh
pnpm add -D agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.14
pnpm install --frozen-lockfile --offline
pnpm exec apkit doctor --json
```

The lock stayed unchanged. The declared pin was `pinned`, the lock
`matched` and the installed package and launcher reported the digests
above. The offline check reused the local store and metadata cache.
A separate cold installation and a fresh offline installation both
reported 0.6.14 through `apk`, `apkit` and `agentic-project-kit`.
Independent downloads by tag and commit matched Git for `package.json`,
`README.md`, `LICENSE` and all 144 distribution files.

The installed collaboration checks and 13 consumer scenarios passed.
Their reports matched the pre-tag runs byte for byte. Changing the CLI
while retaining the version made the consumer check reject the package.

## Rollback and limits

After upgrading from v0.6.13 the harness read the tasks, evidence,
identities, status and text and JSON gates with the prior binary on an
unchanged disposable copy. This covers the tested fixtures on Linux.
The installed matrix leaves historical readers to separate checks.
v0.6.13 still rejects some [ambiguous dependency lists](../guides/consumer-migration.md#free-form-dependency-text).
Keep the previous manifest, lock, journals and package. Check a copy before
rollback and use one writer version per Git common directory.
The [supervised pin](../releases/orchestration-pin.md) remains separate.

## Receipt digests

The Git common directory retains these files under the reviewed SHA.
The private approval and raw installation logs stay outside the repository.

| Report | SHA-256 |
| --- | --- |
| Pre-tag standalone | `8441625d922c77a3e56a237eab08d18ccb524d4a2e13b94862ffcb023a739d21` |
| Hosted proof verdict | `4e4b65fa7ff5c1251c90e1810fa46dc67d007e35579a7d1b0029dbd003ea02a8` |
| Post-tag standalone | `87c42673964ac50370d4d36c049f83357dcdad9472611a550c33083538eb48cf` |
| Installed consumers | `561ef3411a20f4076fdbd5a3baf92295f28923eeb6594c3f40552612c69a09fd` |
| Installed collaboration | `d78e6b53eea5d69f3e58ce1ab14cd561c99422cd70606209276fed3a368fefc8` |
