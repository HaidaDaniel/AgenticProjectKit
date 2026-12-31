# APK v0.6.13 pre-tag qualification

Task 0481 checks the [combined candidate](../releases/v0.6.13.md) as installed
from GitHub before publication. Keep [v0.6.12](workflow-v0.6.12-post-release.md)
as the validated installation until post-tag checks and promotion.

## No hosted CI proof

On 2026-12-31 the operator declined the pull request and hosted CI for v0.6.13
and asked for a direct push to `main`. No draft PR exists and the job
`Exact release candidate Quality` never ran. **No hosted run qualified the
candidate before this record.** All results below come from one Linux x64
machine. The push to `main` at `e9e36c52fda7fa6d24a6d3c4689de32f764453e0`
started the ordinary
[Quality run](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52992293269).
That run checks out the `main` commit, not the candidate, and is not used here.

## Reviewed source

| Record | Identity |
| --- | --- |
| 0493 package | [81cfe5205fde6d68d4e5b8653c78448680c66c81](https://github.com/HaidaDaniel/AgenticProjectKit/commit/81cfe5205fde6d68d4e5b8653c78448680c66c81) |
| Candidate tree | `2da9087d826ccd053981c61c1aac61b664e7f75f` |
| Local verification | `verify-1798729343873-m3riuf`, seven checks passed |
| Independent review | `review-1798730493074-ndicye`, passed with four advisories |
| Completion only | `fcee8a4cb5ff28d80dc3316559975382761565c7` |

`refs/heads/release/v0.6.13` on origin holds the exact candidate. The v0.6.12
tag object `317e9847d4edc27305aea6e11590208b6c0efaee` still peels to
`fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8` locally and on origin. No v0.6.13 tag
existed during these checks.

## Installation by full commit

A clean checkout of the candidate ran the standalone harness in `pre-tag-sha`
mode with `--prior-ref v0.6.12`, Node.js 22.24.0, pnpm 12.31.0 and Git 2.43.0,
from 2026-12-31T15:28:33Z to 15:29:19Z. All six groups passed: installation and
provenance, bootstrap, local operation, independent review, contracts, upgrade
and recovery. The last group read data written by v0.6.13 with v0.6.12 on a
disposable copy.

| Observation | Candidate |
| --- | --- |
| Source | `github:HaidaDaniel/AgenticProjectKit#81cfe5205fde6d68d4e5b8653c78448680c66c81` |
| Archive integrity | `sha512-QeOexStgCR6lmdrFGqmwM/6ofhSFr8EmmVAXL7cCYDMxHUZkSWpo6Ywl4LtY3swz8HjXY526lgczBaEGwu0Frg==` |
| Manifest SHA-256 | `ccd1d8e8946778ad51d1a60830c7661e8da2d0323936b6c4564b667b22e80e63` |
| Distribution files | 144 |
| Distribution SHA-256 | `75c318a7b54262323fd0bd24d845b7daca4800211aa63242a7e92bcd4841bcfb` |

A separate project installed the same commit into an empty store. Two direct
downloads of the codeload archive had the SHA-512 value recorded in its lock.
The installed `package.json`, `README.md`, `LICENSE` and every `dist` file
matched Git byte for byte. The aliases `apk`, `apkit` and
`agentic-project-kit` reported 0.6.13. A frozen offline reinstall passed.

## Controls on the installed package

| Control | Result |
| --- | --- |
| Consumer matrix, `--installed` | exit 0. Reading by older packages is `not-run` in this mode; the local matrix in 0493 covers it. |
| Collaboration commands, `--installed` | exit 0, including valid and refused knowledge collections from 0476 |
| Workspace with bundled and transitive peer dependencies and a quoted deprecation notice | identity `observed`, pin `pinned`, lock `matched`; offline frozen reinstall left the lock unchanged |
| Lock without integrity | `unknown`, `missing-integrity` |
| External launcher | `mismatch`, `different-launcher-location` |
| Changed build with the same version | exit 1, refused by the manifest and dist comparison |

## Known limits

- Linux x64 only. No macOS, Windows or hosted runner result.
- A project that records an `Outcome` cannot use v0.6.12 gates that read the
  same journal after a rollback. See the
  [downgrade boundary](../guides/consumer-migration.md#outcome-and-conditional-work-downgrade-boundary).
- After an upgrade `lint` and `sync` exit 1 until `sync --write` refreshes the
  exported instructions.

## Retained evidence

Receipts stay outside the payload in the Git common directory.

| Record | SHA-256 |
| --- | --- |
| local standalone receipt | `c4bcb2e50a053537a1aea7c6e14bc26225b36660af8354033d4e0449c4a2f018` |
| pre-tag standalone receipt | `9c082500065762119fea42cf8774ce58bf22edfa6164218e4415cd123a4d40d0` |
| installed consumer matrix | `a28765a21134598fe0dbc9c01d39d51bc6158fde9142a9a1dd72bea19c42822d` |
| installed collaboration checks | `692024bcbb9dc3c847d926162f7bcdb640b8f12dd04b72e24de85b3b238b00af` |
