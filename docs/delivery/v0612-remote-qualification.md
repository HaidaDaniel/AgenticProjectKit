# APK v0.6.12 pre-tag qualification

Task 0455 checks the [combined candidate](../releases/v0.6.12.md) before
publication. Keep [v0.6.9](workflow-v0.6.9-post-release.md) as the
validated install until separate post-tag checks and promotion. Preserve
the [supervised pin](../releases/orchestration-pin.md). Changing the
candidate requires a new freeze and fresh evidence.

## Reviewed source

| Record | Identity |
| --- | --- |
| 0454 package | [fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8](https://github.com/HaidaDaniel/AgenticProjectKit/commit/fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8) |
| Candidate tree | `61085a38b1ecb50cc06542d536421330d055f10e` |
| Standalone script | `46f6c03b4de6e7ea3b0f54f56d5a5706b4597b33` |
| Collaboration checks | `3f053e1c10ad7eda81c11a9031828a127901c025` |
| Local verification | `verify-1798626167750-zle2kk` |
| Independent review | `evidence-1798627787759-ja3j83` |
| Completion only | `46fbbc54f56ea14ce5e510ce7249c5b16055031b` |

Historical gates passed for 0445, 0446 and 0450 through 0454. The
release branch retains the payload. Only the 0454 task state changed
in the completion commit. The earlier `f98bd99` failed the public
help test and its verification was interrupted. The corrected build
restored the usage heading. All six required checks ran on the new SHA.

The local run passed 23 harness tests, 50 documentation tests and
1,402 source tests. Coverage reached 91.80% for lines and statements,
84.24% for branches and 98.18% for functions. The clean rebuild matched
the tracked distribution. Installation with a frozen lock and the
drift checks passed. Audit reported the existing informational finding
about the absent `.env.example`. Quality policy passed.

## Hosted checkout

[Draft PR 17](https://github.com/HaidaDaniel/AgenticProjectKit/pull/17) targets `main` at
`7346e4745b34515b994b897f877c3fc1517e53ef`. The PR head,
`refs/pull/17/head` and `refs/heads/release/v0.6.12` matched the
reviewed commit. Test merge `a14f29aea1876a6e458760a1f51dd98e5dfe991f`
had the base and head as parents and the same tree as the candidate.
Both use [Quality](https://github.com/HaidaDaniel/AgenticProjectKit/blob/fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8/.github/workflows/quality.yml)
blob `66b04b78ab484249f86c8f3072677da3c87ef62f`.

[Attempt 1](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/attempts/1)
[skipped the exact job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/job/163212400777)
with no checkout steps. The ordinary job alone cannot qualify the
candidate. The selector `APK_RELEASE_CANDIDATE_BRANCH` must match the
same-repository branch `release/v0.6.12`.

The [ordinary job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/job/163212398121)
passed all 13 steps. The checkout log printed
`a14f29aea1876a6e458760a1f51dd98e5dfe991f` immediately after
`git log -1 --format=%H`. The job passed 50 documentation and 1,402
source tests. Coverage was 91.78% for lines and statements, 84.22%
for branches and 98.18% for functions. GitHub warned that the v4 setup
and checkout actions targeted Node.js 20 and ran on Node.js 24.
The tested CLI used Node.js 22.24.0.

[Attempt 2](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/attempts/2)
retried the exact job. It was
[skipped again](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/job/163217620963)
with zero steps. The [carried job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/job/163217557677)
preserved every step and timestamp of the first ordinary job. Count the
merge checkout once. Neither of the first two attempts checked out the payload.
The PR head and base stayed unchanged and the release tag was absent.

### Exact candidate checkout

After the operator updated the selector for `release/v0.6.12`,
[attempt 3](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/attempts/3)
ran the [exact job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/job/163227341550)
from 11:19:10 to 11:30:22 UTC on 2026-12-30. All 13 steps passed.
The checkout log printed `fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8`
immediately after `git log -1 --format=%H`. This matches the PR head,
the release ref and the reviewed package. Node.js 22.24.0 and pnpm
12.31.0 executed the frozen install and quality checks. All 50
documentation and 1,402 source tests passed. Coverage reached 91.76%
for lines and statements, 84.21% for branches and 98.18% for functions.
Both distribution parity and working-tree drift checks passed.

The [ordinary job carried into attempt 3](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/job/163227344184)
retained all steps and timestamps from attempt 1. The two distinct
checkouts therefore cover the test merge and the exact candidate.
After the run, origin still reported the same base, PR head, test merge,
release branch and v0.6.9 tag. The v0.6.12 tag remained absent locally
and remotely.

## Installation by full commit

A clean full-history checkout at the payload ran the
[standalone procedure](../releases/intermediate.md) in `pre-tag-sha`
mode with `--prior-ref v0.6.9`, Linux x64, Node.js 22.24.0, pnpm 12.31.0
and Git 2.43.0. The checks ran from 2026-12-30T10:51:27.987Z to
2026-12-30T10:53:34.434Z. The checkout stayed clean, including ignored and
untracked entries under `dist`. There were no untracked exemptions.
The previous local and remote annotated object
`7e21115352a6c6300d96af5a92d64963bcf86f76` peeled to
`d269bd06b674861f04fa33e8ba886b03fee93159`.

| Observation | Candidate | Rollback |
| --- | --- | --- |
| Source | `github:HaidaDaniel/AgenticProjectKit#fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8` | `github:HaidaDaniel/AgenticProjectKit#v0.6.9` |
| Lock SHA-256 | `e92cc927357dcd7370cdb0e03862bf96fea01b0b10dedf994b1d32a90f901ea2` | `c79def755fb2c9fbaeeb8ef45a0793c0f00d489d9d8fb56651f94e1e85601bdc` |
| Archive integrity | `sha512-Pob7lwN+28OUvMpQODkhwNDiybOTfoXlxVsBZRXgGMZDxLx8u0kJ64UqeGe/O8+2B/8QLxATZTGlZ2aJtDAuDg==` | `sha512-qjswQ8cwbKEcelbSalCVUDH7A/g6S79xGAYTEzMzUTBEckQ9UJaBj7ueDlgn/9eemsGiyo4AXkTyg7XwP5hFXA==` |
| Manifest SHA-256 | `91e6c736f89473b4e8255e6094a99b14211b42b13b6ead310883fbae0c3cac97` | `31dfa1836e10f6e94f7bc2785fe28cdf8dd7cda299625946d2e537de790acf6b` |
| Distribution files | `135` | `130` |
| Distribution SHA-256 | `637c7abd07ccc180236c205b2c34204f0a45e26150c481f542100055b7b04c63` | `5738e1959269199278de769b95a8c8d4ba3ea56166bb251be7e6499d3d9f0dc7` |

The harness records the lock integrity field. A separate comparison
downloaded both codeload archives by resolved commit, calculated SHA-512
over the bytes and matched the values to the locks. The candidate control
lock also matched the standalone lock byte for byte. In each control,
the manifest, README, LICENSE, paths and contents of every distribution
file agreed across Git, the archive, the initial fresh-store install,
the offline frozen reinstall and a second empty directory using the
original store and metadata cache. Lock bytes stayed unchanged.

All three aliases resolved to the package CLI. The remote manifest
retained `pnpm@12.31.0`. Local replay bundled the six locked production
packages. Both runs observed identical dependency versions and no
install lifecycle scripts.

## Workspace and collaboration

A disposable workspace included `bundledDependencies`,
`transitivePeerDependencies` and the plain `lodash.isequal@4.5.0`
deprecation notice containing `require('node:util')`. Its lock SHA-256
was `3b5434ab943d71c0f8b0081a761085711e7b8f400f2f3a5e26f84f1c1024e541`.
Both installs and the fresh-directory offline replay matched the
candidate archive. The local launcher returned `observed`. The declared
source was `pinned`, the lock `matched` and the installed package and
launcher both `observed` with equal manifest and distribution digests.
The fixture lacks installation instructions. Admission remained
`unknown` and requires a separate consumer profile.

In independent copies, missing integrity yielded `unknown` and an
external launcher yielded `mismatch` with `different-launcher-location`.
The installed CLI passed `snapshot`, `knowledge`, `status`, `packet` and
`inspect`. It refused a stale Git expectation and an invalid patch
digest. No proposal was executed or imported.

## Standalone outcomes

| Exercise | Local commands | Remote commands | Expected refusals per run |
| --- | ---: | ---: | ---: |
| `install-and-provenance` | 7 | 8 | 0 |
| `bootstrap` | 29 | 29 | 0 |
| `local-operation` | 30 | 30 | 0 |
| `independent-review` | 27 | 27 | 3 |
| `contracts` | 66 | 66 | 9 |
| `upgrade-and-recovery` | 58 | 57 | 0 |

Each run returned the expected exit on all 217 commands, including 12
refusals. Bootstrap, adoption preview, repeat sync, local task completion,
independent rejection, repair and fresh review passed. The old and new
workers exchanged v1 packages and results in both directions. Both text
and JSON gates retained their documented blocked and passing behavior.

The Linux socket shim denied IPv4 and IPv6 calls for local command
exercises. Downloads occurred during dependency preparation. Upgrade
read existing state, wrote with the candidate and used v0.6.9 on a
disposable copy to read tasks, evidence, identities, status and gates.
The copy stayed unchanged. Keep one writer per Git common directory.
The direct upgrade has no preceding intermediate release.

## Independent assessment

Independent inspection `0455-HOLD-fc1ea77-52734602816-A2` covered all
19 commits and 52 files since the common base, the first two attempts and the
installation assessment `0455-install-fc1ea77756c1-50411b23cfad`.
It found no blocking code or installation issue but held the release
because neither attempt had run the exact job.

After attempt 3, independent assessment `0455-PRE-fc1ea77-A3`
confirmed both checkouts, the full patch, the 14 receipt hashes,
three archive integrity values and six installed copies. Both
standalone runs and the negative controls met the pre-tag requirements
on Linux x64. Tag creation requires separate operator approval for
the full package SHA after task review and gate.

## Retained evidence

Keep redacted receipts outside the frozen tree under the full payload
SHA. The following digests identify the original records.

| Suffix | SHA-256 |
| --- | --- |
| `.json` | `a57034d08a712f28ae5359b23365d63d37b0c05ea83ef3ef0469ab1bb85c458f` |
| `-pre-tag-sha.json` | `50411b23cfad1ba9b2f77ec8dde7a9cba5a77daafc0b98457b9c5cf8550bd51e` |
| `-pre-matched.json` | `587538c6f920142fc5f587f666b3a8827dde4ce0cbe2104b20d5f5e35e06e397` |
| `-pre-current-archive-control.json` | `251f3ea662f795db15c695de520a48dd4da30e83a63376b75ba2a6934c41393e` |
| `-pre-current-offline-fresh.json` | `d1bd3ba3e02e652fea4ee7bb09d5d091323379ec9341e929495dfaf49e9889f9` |
| `-pre-prior-archive-control.json` | `4bf99c775bfa80120f2c6fdc46cd27e09b76a1920959df786d39524e373277bb` |
| `-pre-prior-offline-fresh.json` | `938f90717107a019c7ae200209a12f9babeee0776424de478273a6c1d94628ca` |
| `-pre-workspace-archive-control.json` | `f6af736f1a39a026bc651f3929cbc14a442d5476552ee290e794fe54601bdffb` |
| `-pre-workspace-offline-fresh.json` | `11661eb8b6f5cfe2552888a3ab9a6de12624451a2468ef25be5faa41433a6caa` |
| `-quality-52734602816-1-completed.json` | `4a2d11c1dd820ffebe0113387e6c11f8df4ab191d6f76f1e472893765e1531d5` |
| `-job-163212398121-lines.json` | `12e998efc6a2b44b2b78d625c54a38ad741fca3d382d5e2d8c07bd501b67d1dd` |
| `-quality-52734602816-2-completed.json` | `7b44f8fc3557a038e33d240397efafc3853c9822148b8d81643889466ad0d30d` |
| `-quality-52734602816-3-final.json` | `52e1d1b3163bbbcd3e0aa80f9d453a25d54b8c79c6d497a075961811542fed83` |
| `-job-163227341550-lines.json` | `31ccefc1ae1ba3aa4b24cb26ae545df974491773e42d937ddbe3c3ae862d4914` |
