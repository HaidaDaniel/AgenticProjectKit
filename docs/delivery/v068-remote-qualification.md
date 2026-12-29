# APK v0.6.8 remote qualification

This record covers pre-tag qualification at the frozen 0431 SHA.
Keep v0.6.6 as the validated install and retain the separate [0392 profile](../releases/orchestration-pin.md).
No tag, merge to main, deployment or downstream change is part of R1.

## Subject

The [0431 gate and local freeze](consolidation-v068.md#local-freeze-receipt)
select `8bd938b57f8d7bed5888a3f21a178d9b1735ee40`. The historical gate
returned the same SHA with review `evidence-1798483832075-wb3d6z`.
The 0431 completion `c265db346846b5699e4cde13e0ea53ff88d3ed36`
only changes the task state. The local release branch, origin
`refs/heads/release/v0.6.8`, GitHub PR head and `refs/pull/12/head`
agreed on the reviewed commit. Require a new freeze and fresh evidence
if that commit changes.

## Hosted checks

[Draft PR 12](https://github.com/HaidaDaniel/AgenticProjectKit/pull/12)
is within `HaidaDaniel/AgenticProjectKit`, from `release/v0.6.8` to
`main` at `e6cac35d433667eb6796ec27c535ed7a1f14c1b6`.
The first PR merge test ref `34d8e59da877e3f6b006ba9e8008d8c7a065eb56`
had those base and head parents. It shared tree
`57221f4ad8d884b371427a69629cef5d9b18a581` with the candidate.
The workflow `.github/workflows/quality.yml` in both trees was blob
`2b66db028965dd1fe45151fa4844b920697bd790`.

In [Quality 230, attempt 1](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52395213208/attempts/1)
the [merge job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52395213208/job/162069571408)
checked out `34d8e59` and passed 50 documentation and 1,393 source tests.
The [exact job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52395213208/job/162069574717)
was skipped. Reject this attempt for hosted qualification even though
GitHub displays success and the trees match.

On 2026-12-29 a targeted retry created
[attempt 2](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52395213208/attempts/2).
The [exact job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52395213208/job/162320340343)
again reported `skipped` with zero steps. Both attempts are in the
local receipt directory with suffixes `-quality-52395213208-attempt-1.json`
and `-quality-52395213208-attempt-2.json`. Their job metadata records
the PR head. It cannot establish a checkout for a skipped job.

After the variable update, [attempt 3](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52395213208/attempts/3)
ended with `startup_failure` and no jobs. GitHub reported an internal
error and refused to retry failed jobs. Keep the receipt ending in
`-quality-52395213208-attempt-3.json`. Reject all three attempts.

### New PR run

Closing and reopening the same draft triggered
[Quality 231, attempt 1](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52472593161/attempts/1)
on 2026-12-29. The head, base and branch names stayed fixed. The new
test merge ref observed after reopening, `7c4db0f3aca9c0e3c4d13f793db33c27dd0f902c`, had the same
two parents, tree and workflow blob as the first test merge.
It is a GitHub test ref only. The PR remains unmerged.

The operator confirmed setting the repository variable
`APK_RELEASE_CANDIDATE_BRANCH=release/v0.6.8`. The executed job
confirms the effective selector. Workflow `355576565` requires a PR
in the same repository, a nonempty variable and a matching head branch.
The check uses the PR head SHA for checkout and asserts it against
`git rev-parse --verify HEAD`. The connector exposes workflow results
but cannot read repository variables directly.

The [merge job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52472593161/job/162327591462)
passed. Its checkout log still shows `34d8e59`. Neither test merge
establishes the release checkout.

The [Exact release candidate Quality job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52472593161/job/162327591806)
ran from 07:25:20 to 07:34:38 UTC. All 13 steps succeeded.
The checkout log printed `8bd938b57f8d7bed5888a3f21a178d9b1735ee40`
immediately after `git log -1 --format=%H`. The PR head, run head,
`APK_QUALITY_HEAD_SHA` and checked-out commit agreed. The toolchain
assertion passed for Node 22.24.0 and pnpm 12.29.0.

After frozen dependency installation, `pnpm release:check` passed
50 documentation and 1,393 source tests with no failures or skips.
Coverage reached 91.68% for lines and statements, 98.15% for functions
and 83.97% for branches. Both the committed dist check and the tracked
and untracked drift checks passed. Run 52472593161 concluded successfully.

In the receipt directory below, the candidate SHA prefixes the following
redacted records. The job files contain selected log lines. Inspect the
linked jobs for the complete logs.

| Filename suffix | SHA-256 |
| --- | --- |
| `-quality-52472593161-attempt-1.json` | `325d8ea5b33c997e7296a42372a073be856251f3bc1baa04ac003dccfba75f19` |
| `-quality-52472593161-job-162327591806.json` | `2aa9c5f9f713b0436c27adf6f69b8e94fe9790c61e40589245d27b492453f6bf` |
| `-quality-52472593161-job-162327591462.json` | `5ed7f9265a285af251ee3cc3247fa2e618d8cb10560fb0d7aca09f7b8a54fa5d` |

## Independent install controls

On 2026-12-28 two disposable Linux consumers used Node 22.24.0 and
pnpm 12.29.0 with separate empty stores and isolated home directories.
For each exact GitHub specifier the initial `pnpm install --no-frozen-lockfile`
and then `pnpm install --offline --frozen-lockfile` exited 0 with
`--ignore-scripts` and the same per-consumer store. Locks remained
byte-identical. The parsed importer, package and snapshot keys agreed
on the full codeload URL. An independent download from
`https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/<commit>`
had the lock's SHA-512. Each raw installed manifest matched both the
archive and Git. Each installed dist file matched the corresponding archive
file. The candidate also matched the retained 0431 distribution.

| Observation | Candidate | Prior stable |
| --- | --- | --- |
| GitHub ref | `8bd938b57f8d7bed5888a3f21a178d9b1735ee40` | `v0.6.6` |
| Resolved commit | `8bd938b57f8d7bed5888a3f21a178d9b1735ee40` | `51019449393cf337a1e673926853df79176ae186` |
| Package | `agentic-project-kit@0.6.8` | `agentic-project-kit@0.6.6` |
| Lock SHA-256 | `ca23fac395daffc2e74fe72b39f3ef917385a9bf82b8752e34cbae5c69da66ff` | `ca3b371938f98381ee13c9a295b7eb3f3dcc3a1568cd0f01edffd144c8afaa1e` |
| Archive | `sha512-7y/KkQn/ixKzRQB3I/rEEegO7ZIyi+E9dEOxZozbSNI+hDtzUfnjsbnQMVM7LNSOLj4lceuD7fBxYSkTxKL5bA==` | `sha512-6q2MOvSMgHBzhazSm7N4LwXccpIGq9YewD1hO5rYDpIk1b2oB1/XF1E0wBi/exC7gXU3wcOJbAVx0fArOvldTQ==` |
| Raw manifest SHA-256 | `9678d441231776392a9edc719edb47c1bca87ea4983ff5fd29d6e0ca85f7a75d` | `ddce8b3296a8ffd31a88cdb147133c1c849014ef371498f90fcaf57e06dd2316` |
| Dist files | 130 | 124 |
| Dist SHA-256 | `88dc8586f571ca97e94d3f48a8fa257e753c9574bbd55e9d3a0708f5ab922012` | `5c4a4dccdcd0a30aab3a62a1cff54cebd51cdd47fad294dc19822aa9c52435ae` |

The local and remote annotated v0.6.6 object was
`36660a86664778b1e54621bb91d0f921e0a475d9`. Its peel matched the
prior commit above. In the original 0433 checkout read
`git rev-parse --git-path apk-qualification` for the receipt directory.
The independent files use `<commit>-archive-control.json` and
`<commit>-control-pnpm-lock.yaml`. They are local records outside the
frozen checkout. Keep them with the task journals.

## Rejected standalone attempts

Keep the original reports in the same directory under the candidate
SHA. The first two `pre-tag-sha` runs with script blob
`4d399332c962d8bb231bb4ed71e0f50be3399a46` passed the install and frozen
reinstall but failed to locate `handlebars` from the logical pnpm link.
Installing dependencies in the source checkout did not fix the isolated
consumer. A diagnostic run with retained fixtures under a project
directory reported success while resolving the host's dependency.
None qualifies the release.

| Filename suffix | SHA-256 |
| --- | --- |
| `-pre-tag-sha.json` | `3c941c488c255565fb9ef6bf8e4613db2133603489b66c516cfa475bcb8c638b` |
| `-pre-tag-sha-2.json` | `1b980a152e8a76160ae965e83547b9efe5f77542a4f5d1f3eabf2603eb78bb61` |
| `-pre-tag-sha-repro.json` | `6b548cab53c58b6ec8b01df7f33cf11b81230293a9d146969333d8f8f1dafe5f` |

## Independent qualification tool

0438 verified `a1092267b3668b71efbfa9bb1310676597c6bf67` in
`verify-1798495869556-tuwf89`. All four checks passed. Reviewer
`apk-review-438` tested isolated pnpm resolution and host shadowing
and submitted `evidence-1798496105146-h06uta`. The native gate passed
before owner completion `be5227d9c5a4f8f684ac10efe19ba064c92e4c05`
and again from stage. This separate clean checkout supplies only the
script, blob `213d885f9ffed8f504d7ffe7efdba328898c4813`. Its source,
dist, package manifest, lockfile, README and workflow are unchanged
from the candidate. The tool also includes the multiline help correction
from 0437. Neither tool commit is the release subject.

From the clean full-history checkout of the exact candidate, with
`tool` pointing at the separate completed checkout, use

```sh
node "$tool/scripts/standalone-qualification.mjs" --mode pre-tag-sha --ref 8bd938b57f8d7bed5888a3f21a178d9b1735ee40 --package-dir . --prior-ref v0.6.6 --output "$report"
```

## Remote matrix

The fresh run from 2026-12-28 22:16:08 to 22:16:58 UTC exited 0.
The retained report `8bd938b57f8d7bed5888a3f21a178d9b1735ee40-pre-tag-sha-0438.json`
has SHA-256 `16d6c455ff74d8c5a3f734676f9a75dd41afed356151e36cd893ad30d33fcb2b`.
The full HEAD was unchanged before and after. Both status checks were
empty, including the check for ignored or untracked dist files.
There were no exemptions. Git was
2.43.0. All 215 command exits matched their expectations, including 13
nonzero controls. The report validator returned no issues.

| Exercise | Exits | Expected nonzero | Result |
| --- | ---: | ---: | --- |
| Install and provenance | 8 | 0 | New store, frozen reinstall and every file hash matched. All three aliases printed `agentic-project-kit 0.6.8` from `dist/cli/index.js`. |
| Bootstrap | 29 | 0 | Init, adoption preview and apply, repeat sync, lint, doctor and status passed. Self-adoption preserved source, manifest, lock and dist. |
| Local operation | 30 | 0 | Human and single worker completed tasks under enforced Linux socket denial without a coordinator. |
| Independent review fixture | 27 | 3 | Refused ambiguity and stale evidence. Changes requested, fix, fresh verification, independent pass with advisory and owner completion succeeded. |
| Contracts | 66 | 9 | Both worker v1 replay directions passed. Prior work help exited 0 with multiline usage. Gate text remained readable, with documented refusals for unsupported JSON. |
| Upgrade and recovery | 55 | 1 | Current reads preserved prior tasks, identities, evidence, journal and historical gate. The new task passed gate and owner completion. v0.6.6 read it on an unchanged disposable copy, refusing JSON gate with exit 1. |

The fresh remote lock SHA-256, source, archive integrity and distribution
matched the independent candidate control above. The harness records
remote integrity from the lock. The archive control separately verifies
the actual bytes. Both remote installs resolved `handlebars@4.7.10`
and five transitive packages. A local replay packed from v0.6.6's own
lock uses `handlebars@4.7.9`. There was no preceding intermediate release.
These tests cover the observed Linux toolchain and disposable fixtures.
They give no evidence for other platforms, concurrent mixed writers,
physical power loss or downstream enrollment.

## Expert review of the integrated payload

The independent reviewer `expert-0433` in run
`expert-0433-provisional-8bd938b57f8d` covered the
entire main-to-candidate diff (109 commits, 137 files) and the integration
delta from `de1c6cc239af8adb6b4e5e0f527ab945325b5954` (32 commits, 102
files). For `git diff --no-ext-diff --no-textconv --binary --full-index <base> <candidate> | sha256sum`
the respective digests were
`563c34165ffd073972bc0873db3e44d3d9d576da80289606c17c0f1890481e7e` and
`9a0c06ec904eca1f2ff62457b49b12c0f93411e8e7d6a64674c5268a25497834`.
The reviewer checked the predecessor completion evidence and rejected
copies missing one selected receipt. An in-memory TypeScript 6.0.3 build
matched all 110 shipped JavaScript files. The other 20 files matched
the source templates. This provisional assessment withheld R1 approval.

Follow-up `expert-0433-remote-8bd938b57f8d` accepted the separate
qualification tool and fresh remote matrix. The reviewer matched all
1,172 candidate and 1,082 prior archive entries to Git. All 133 and
127 installed payload files respectively matched, including README,
LICENSE, raw manifests and dist. Both sets of six physical dependencies
matched their lock snapshots. The reviewer withheld final sign-off
pending successful hosted checkout evidence. The independent fixture
review in the matrix provides no release or task-record verdict.

One advisory was independently reproduced. In a project without a branch
policy or with mode `off`, an explicitly empty `--expect-plan ""` can
select the legacy path when no other planning input or saved selection
requires a plan. A stale nonempty ID was refused. Before automation
dispatches a mutation, check that the preview succeeded and validate the
actual ID in Bash with `[[ "$plan_id" =~ ^[0-9a-f]{64}$ ]] || exit 1`.
Pass that ID and the same inputs. Ordinary ownership checks still apply.
Changing the CLI requires a separate candidate and qualification.

### Combined pre-tag verdict

On 2026-12-29 reviewer `expert-0433` returned **pass** in
`expert-0433-r1-8bd938b57f8d-52472593161-1` for the integrated candidate
`8bd938b57f8d7bed5888a3f21a178d9b1735ee40`. The reviewer combined the
previous two assessments with the live PR, workflow revisions, both job
logs and retained receipts. The full checkout SHA and all selected
log excerpts matched. The review excluded the earlier attempts and both
test merges from proof of the candidate checkout. No blocking release finding remained.

The plan ID advisory above still applies. The hosted audit reported one
finding and a passing quality policy. GitHub also warned that the three
v4 setup and checkout actions target a deprecated Node 20 runtime and
ran them on Node 24. The tested CLI used Node 22.24.0.

Check the separate native review, gate and owner completion of the 0433
record in the original Git common directory. Keep that record and its
lifecycle commit distinct from the release SHA. Before 0434 require
separate publication approval naming v0.6.8 and the full 0431 commit.
Only after actual tag proof and a separate decision may 0435 advance
stable guidance. R1 permits no change to main, consumers or production.
