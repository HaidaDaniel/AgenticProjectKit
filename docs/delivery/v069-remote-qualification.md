# APK v0.6.9 pre-tag qualification

Task 0441 checks the [frozen patch](../releases/v0.6.9.md) before
publication. Keep [v0.6.8](workflow-v0.6.8-post-release.md) as the
validated install and preserve the [supervised integration pin](../releases/orchestration-pin.md).
A new candidate requires a new freeze and fresh checks.

## Reviewed source

| Record | Identity |
| --- | --- |
| 0439 reader | `1ef9c31ed5db2e2db5461aedd3dff754d0d71817` |
| 0440 candidate | [d269bd0](https://github.com/HaidaDaniel/AgenticProjectKit/commit/d269bd06b674861f04fa33e8ba886b03fee93159) |
| Candidate tree | `af219c0ab427400c1f26a6cd57f9e097a37b1c1b` |
| Standalone script blob | `46f6c03b4de6e7ea3b0f54f56d5a5706b4597b33` |
| Local verification | `verify-1798547838673-9qx3nn` |
| Independent 0440 review | `evidence-1798549772327-a0824s` |
| Lifecycle only | `f13a85c4b9cc687d7e6ccac1f31cbc076a9f23ec` |

Both historical gates passed on the integration line. Only the 0440
task state changed in the lifecycle commit. The release branch retains
`d269bd06b674861f04fa33e8ba886b03fee93159`.

The earlier candidate `e854a6dd029ff4a8998261aeb82e60c85a3611b3` failed
the frozen prior install. It omitted the workspace overrides from
v0.6.8. The diagnostic run using a preinstalled directory bypassed that
step. Both reports were retained. On the new candidate the extracted
workspace matched Git blob `2197d7e298d4914d9ed42c00794c4692c09b263b`
and the prior production install used its frozen lock with scripts disabled.

The local run passed 23 harness tests, 50 documentation tests and
1,395 source tests. Coverage was 91.71% for lines and statements,
84.01% for branches and 98.16% for functions. The build matched committed
dist and the working tree stayed clean. Audit reported the existing
informational finding about the absent `.env.example`. No interrupted
run counted toward the four required checks. The local standalone
report SHA-256 was `667776335a4c18a0ec5a850cad21667fe5f3f798c3b4cdaa34d5a2feeeeac5ff`.

## Hosted checkout

[Draft PR 14](https://github.com/HaidaDaniel/AgenticProjectKit/pull/14)
targets `main` at `ce07d0f30cbc0819a6b2a5bd158f779526cf43be`.
The GitHub head, `refs/pull/14/head` and `refs/heads/release/v0.6.9`
agreed on the frozen commit. GitHub test merge
`22f6640d1d37d71d3f3e8e1770e5c852a301ae54` had those base and head
parents and the same tree as the candidate. The Quality workflow blob
was `66b04b78ab484249f86c8f3072677da3c87ef62f`.

[Quality 235, attempt 1](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52528353668/attempts/1)
[skipped the exact job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52528353668/job/162515094727).
It recorded no checkout steps. The [ordinary job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52528353668/job/162515090738)
passed all 13 steps on the test merge. The checkout log printed
`22f6640d1d37d71d3f3e8e1770e5c852a301ae54` after `git log -1 --format=%H`.
It reported 50 passing documentation tests and 1,395 passing source
tests. Reject this attempt for release qualification. A successful
workflow conclusion alone does not establish the exact candidate checkout.

### Targeted retry

The operator confirmed updating `APK_RELEASE_CANDIDATE_BRANCH` to
`release/v0.6.9`. Workflow `355576565` runs the exact job only on a
same-repository PR with a nonempty selector matching the head branch.
Execution confirmed the effective setting. The GitHub connector
does not expose the variable directly.

[Attempt 2](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52528353668/attempts/2)
retried only the [exact job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52528353668/job/162546934242).
GitHub carried over the ordinary job as [162546936822](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52528353668/job/162546936822).
All its step results and timestamps matched the first attempt, including
the original interval from 13:14:29 to 13:25:22 UTC on 2026-12-29.
Count that checkout of the test merge once.

The exact job ran from 14:07:42 to 14:19:03 UTC on 2026-12-29. Its
checkout log printed `d269bd06b674861f04fa33e8ba886b03fee93159`
immediately after `git log -1 --format=%H`. The PR head, run head and
`APK_QUALITY_HEAD_SHA` agreed. The job checked `git rev-parse --verify HEAD`
against that value and verified Node.js 22.24.0 and pnpm 12.31.0.

All 13 steps passed. After frozen dependency installation,
`pnpm release:check` passed 50 documentation tests and 1,395 source
tests with zero failures or skips. Coverage reached 91.69% for lines
and statements, 84.02% for branches and 98.16% for functions. The
committed dist and working tree checks passed. The audit counted one
finding and the quality policy passed. GitHub warned that the three
v4 checkout and setup actions target Node.js 20 and ran them on
Node.js 24. The tested CLI used Node.js 22.24.0.

The run concluded successfully. A subsequent origin check confirmed
the unchanged head, base, test merge and v0.6.8 tag. The local and
remote refs had no v0.6.9 tag. The draft remained open and unmerged.

| Redacted record suffix | SHA-256 |
| --- | --- |
| `-quality-52528353668-1-final.json` | `13e33784cea74dcdfdf0f878c7614dbc901a20159ec6ca5028a1f145f308e16a` |
| `-job-162515090738-lines.json` | `cf3c4594e353d33be5221d56c057ecef1c3bda57877a18ea325d2596018869a3` |
| `-quality-52528353668-2-final.json` | `abb5b37da9a7b683f4b3c6e661678b1255cc963f66399ab0d02d80202f194c9f` |
| `-job-162546934242-lines.json` | `3cb0bc326345a63f6605a56ad2c88522dbe0fe22bed3b98c962fc2984acee0ed` |

## Installation by full commit

The clean full-history checkout used Linux x64, Node.js 22.24.0,
pnpm 12.31.0 and Git 2.43.0. The [standalone procedure](../releases/intermediate.md)
ran in `pre-tag-sha` mode with the full candidate SHA and explicit
`--prior-ref v0.6.8`. The local and remote annotated object
`d5d3596d28500dd07ad89a6e1d88510513ad6abf` peeled to
`8bd938b57f8d7bed5888a3f21a178d9b1735ee40`.
The run started at 13:11:59 UTC and finished at 13:13:12 UTC on
2026-12-29. Both checkout status checks were empty before and after the
run, including ignored files under `dist/`. No exemptions were used.
The report SHA-256 was
`363aa0bc2191e85bdd0c4eaa0939875421631b5eb476d1e3d5cf29e03155f403`.

To repeat the check, run this command from the clean candidate checkout
with `report` set to a new absolute path outside it.

```sh
node scripts/standalone-qualification.mjs --mode pre-tag-sha --ref d269bd06b674861f04fa33e8ba886b03fee93159 --package-dir . --prior-ref v0.6.8 --output "$report"
```

| Exercise | Observations | Result |
| --- | ---: | --- |
| Install and provenance | 8 | Fresh store, frozen reinstall, three aliases and 130 matching dist files |
| Bootstrap | 29 | Init, adoption, sync, lint, diagnostics and self-adoption |
| Local operation | 30 | Human and worker tasks with network denial enforced |
| Independent review | 27 | Three expected refusals, correction and current pass |
| Contracts | 66 | Nine expected refusals and worker v1 replay in both directions |
| Upgrade and recovery | 57 | Old gate, unchanged task and journal, new write and rollback copy |

All 217 observed exits matched their expectations. Prior help showed
`apk work <task-id>`. The previous CLI supported JSON gate and returned
exit 0 on the unchanged rollback copy. Both installs resolved Handlebars
4.7.10, minimist 1.2.8, neo-async 2.6.2, source-map 0.6.1, uglify-js 3.19.3
and wordwrap 1.0.0. No preceding intermediate release was available.

## Independent archive and workspace controls

The remote harness records `integrityVerifiedAgainstTarball: false`.
Separate controls fetched both archives directly from codeload. Each
computed SHA-512 matched the generated lock. The installed manifest
and every distribution file matched both the archive and the Git tree.
Each clean install and offline frozen reinstall used an isolated store
and kept identical lock bytes. All three aliases reported the expected
version for each build.

| Digest | Candidate by SHA | Prior v0.6.8 |
| --- | --- | --- |
| Archive | `sha512-qjswQ8cwbKEcelbSalCVUDH7A/g6S79xGAYTEzMzUTBEckQ9UJaBj7ueDlgn/9eemsGiyo4AXkTyg7XwP5hFXA==` | `sha512-7y/KkQn/ixKzRQB3I/rEEegO7ZIyi+E9dEOxZozbSNI+hDtzUfnjsbnQMVM7LNSOLj4lceuD7fBxYSkTxKL5bA==` |
| Raw manifest SHA-256 | `31dfa1836e10f6e94f7bc2785fe28cdf8dd7cda299625946d2e537de790acf6b` | `9678d441231776392a9edc719edb47c1bca87ea4983ff5fd29d6e0ca85f7a75d` |
| Distribution SHA-256 | `5738e1959269199278de769b95a8c8d4ba3ea56166bb251be7e6499d3d9f0dc7` | `88dc8586f571ca97e94d3f48a8fa257e753c9574bbd55e9d3a0708f5ab922012` |
| Clean lock SHA-256 | `282833378193319b72a590c5cae3831d482ec91549d9cc2c7fdd94966d8c4d24` | `78738975c0e64ab8bb791e0263a36b135732f423728d804aaeb3a7f0324469cd` |

A disposable workspace installed the candidate at the root with
`@tailwindcss/oxide@4.3.3` and `@babel/helper-module-imports@7.29.7` in a
second importer. pnpm generated one bundled dependency list and two
transitive peer lists. Its lock SHA-256 was
`942a34caf6deade0991ee39cfad7223c590403b61d1cdfd8530aeb1cd2717759`.
The installed CLI reported `result=observed`, `locked.status=matched`,
`installed.status=observed` and `launcher.status=observed`. Both
manifest and distribution digests agreed. Admission stayed `unknown`.
The fixture had no project instructions, which produced the separate
diagnostic `installation-instructions-missing`. Two isolated
negative controls returned `unknown` for missing integrity and `mismatch`
for an external launcher. The original workspace lock remained intact.

Three more installations started with no `node_modules` in new directories.
Each used its original store and metadata cache with
`--offline --frozen-lockfile --ignore-scripts`. The candidate, prior tag
and workspace all reproduced their original manifest and distribution
digests without changing a manifest or lock. The workspace still reported
`observed`. An empty cache was outside this replay.

An independent reviewer repeated that exercise with the Linux socket
shim enforcing network denial. The three runs downloaded zero packages
and matched every installed file. The receipt ending in
`-expert-offline-rebuild.json` has SHA-256
`fc566a2c1e6c27b615bae0311de199e18e644964b536e98a82ef047b31e90e03`.

## Independent assessment

The first expert assessment, `expert-0441-r1-d269bd06b674`, covered all
seven commits and 27 changed files between the PR base and head.
For `git diff <base> <head> | sha256sum` the digest was
`291dd5d57ebebbb0cd4acd7b0a8660b111532d21451d83c48297912c974d7e1a`.
The reviewer matched 1,179 candidate and 1,172 prior archive files to
Git and 133 shipped files to each installation. All eight metadata
combinations matched under the patch. The prior reader matched only
the case without lists. All 41 malformed or incomplete cases returned
`unknown`. A different archive URL returned `mismatch`. The reviewer
withheld a final verdict after the skipped job.

On 2026-12-29, the same expert completed `expert-0441-r1-d269bd06b674`
with **pass** for `d269bd06b674861f04fa33e8ba886b03fee93159`. The
reviewer compared the live PR, both executed jobs, checkout logs,
workflow and retained records. The two ordinary job entries had
byte-identical logs. Only the exact job in attempt 2 established
checkout of the candidate. No blocking release finding remained.

These checks cover the observed Linux toolchain and isolated fixtures.
They do not establish compatibility with other platforms, concurrent
writers or a specific downstream enrollment.

Task 0441 requires its own independent review and native gate. A
separate operator decision naming the exact tag and commit is required
before task 0442. Keep v0.6.8 as the validated install until the
published tag passes qualification and stable promotion is approved.

## Evidence location

Private reports are in the task checkout's Git administration
area under `apk-qualification`, prefixed with the candidate SHA.
The remote report ends in `-pre-tag-sha.json`. Control receipts and generated
locks use `-pre-current-`, `-pre-prior-` and `-pre-workspace-`.
The additional replay receipts end in `-offline-fresh.json`.
Keep these records separate from any later post-tag evidence.
