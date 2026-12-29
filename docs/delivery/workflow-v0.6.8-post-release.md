# APK v0.6.8 post-tag qualification

Task 0434 covers publication of the annotated Git tag and qualification
of the package installed by that tag. The [frozen note](../releases/v0.6.8.md)
describes the earlier candidate. Keep the [stable index](../releases/index.md)
and [supervised pin](../releases/orchestration-pin.md) unchanged in this
task. Stable promotion requires separate authority under 0435.

## Release identity

| Observation | Value |
| --- | --- |
| Published ref | [refs/tags/v0.6.8](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.8) |
| Annotated tag object | `d5d3596d28500dd07ad89a6e1d88510513ad6abf` |
| Direct commit target and peel | [8bd938b57f8d7bed5888a3f21a178d9b1735ee40](https://github.com/HaidaDaniel/AgenticProjectKit/commit/8bd938b57f8d7bed5888a3f21a178d9b1735ee40) |
| Tagger time, UTC | 2026-12-29 08:37:53 |
| GitHub install | `github:HaidaDaniel/AgenticProjectKit#v0.6.8` |
| Installed package | `agentic-project-kit@0.6.8` |

The operator separately authorized this exact tag and commit after
[remote R1 qualification](v068-remote-qualification.md). Keep the
authorization reference in the native publication evidence. Before
claim, the historical gates passed for the frozen 0431 subject, the 0433
record `fb86a36a60f626ae92e7253a36c5c98304a788c8` and the 0438 tool
`a1092267b3668b71efbfa9bb1310676597c6bf67`. The local freeze report
matched its recorded digest. The expert review
`expert-0433-r1-8bd938b57f8d-52472593161-1` and live
[exact checkout job](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52472593161/job/162327591806)
for run 52472593161 attempt 1 covered the peeled SHA. That job ran
`pnpm release:check` and passed all 1,443 tests. R2 rechecked the same
commit, job and installation receipts before publication.

The branch `release/v0.6.8` and PR 12 still selected that commit.
The separate 0431 completion `c265db346846b5699e4cde13e0ea53ff88d3ed36`
and the local integration tip `29a933985fd9e89809169580cd06ee9dc0e428a1`
remain outside the tag. The ref was absent locally and on origin before
creation. A single explicit Git refspec published the annotated, unsigned
tag. GitHub's ref API reported type `tag`. Its tag API reported type
`commit` for the target. Local Git and both origin observations agreed
before and after the matrix. Recheck with

```sh
git show-ref --verify --hash refs/tags/v0.6.8
git cat-file -t refs/tags/v0.6.8
git rev-parse --verify 'refs/tags/v0.6.8^{commit}'
git ls-remote origin refs/tags/v0.6.8 'refs/tags/v0.6.8^{}'
```

## Installed package

Two independent consumers used separate empty stores and isolated homes.
Each ran an initial `pnpm install --no-frozen-lockfile` followed by
`pnpm install --offline --frozen-lockfile` with `--ignore-scripts` and
the same per-consumer store. Both commands exited 0 for each package.
The lock bytes stayed unchanged on reinstall. All three aliases
`apk`, `apkit` and `agentic-project-kit` reported the expected version.

| Observation | v0.6.8 | v0.6.6 rollback baseline |
| --- | --- | --- |
| Commit | `8bd938b57f8d7bed5888a3f21a178d9b1735ee40` | `51019449393cf337a1e673926853df79176ae186` |
| Consumer lock SHA-256 | `78738975c0e64ab8bb791e0263a36b135732f423728d804aaeb3a7f0324469cd` | `ca3b371938f98381ee13c9a295b7eb3f3dcc3a1568cd0f01edffd144c8afaa1e` |
| Archive integrity | `sha512-7y/KkQn/ixKzRQB3I/rEEegO7ZIyi+E9dEOxZozbSNI+hDtzUfnjsbnQMVM7LNSOLj4lceuD7fBxYSkTxKL5bA==` | `sha512-6q2MOvSMgHBzhazSm7N4LwXccpIGq9YewD1hO5rYDpIk1b2oB1/XF1E0wBi/exC7gXU3wcOJbAVx0fArOvldTQ==` |
| Raw manifest SHA-256 | `9678d441231776392a9edc719edb47c1bca87ea4983ff5fd29d6e0ca85f7a75d` | `ddce8b3296a8ffd31a88cdb147133c1c849014ef371498f90fcaf57e06dd2316` |
| Distribution files | 130 | 124 |
| Dist SHA-256 | `88dc8586f571ca97e94d3f48a8fa257e753c9574bbd55e9d3a0708f5ab922012` | `5c4a4dccdcd0a30aab3a62a1cff54cebd51cdd47fad294dc19822aa9c52435ae` |

The v0.6.8 importer, package resolution and snapshot selected
`https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/8bd938b57f8d7bed5888a3f21a178d9b1735ee40`.
The lock differs from the R1 control only in the requested specifier.
The harness records remote integrity from the lock. A separate download
and SHA-512 calculation verified the actual bytes for both archives.
Installed manifests matched Git and the archives byte for byte.
The v0.6.8 distribution, manifest, aliases and archive integrity matched
the R1 subject. Both remote installs resolved `handlebars@4.7.10`.

### Offline installation in empty consumers

An additional v0.6.8 install with no `node_modules`, a populated store
and a **new empty metadata cache** exited 1. pnpm 12.29.0 reported
`ERR_PNPM_NO_OFFLINE_META` for `source-map` during its lock policy check.
The store alone was insufficient in this environment.

New empty consumers retaining each original isolated store **and**
metadata cache passed `--offline --frozen-lockfile` for v0.6.8 and v0.6.6.
Both reused seven packages, downloaded zero and preserved the lock.
All package files matched the initial installs, including the four
additional pnpm-generated launchers in each installed tree. All three
APK aliases returned the expected version. Preserve the metadata cache
as well as the store for an offline rebuild. This diagnostic is separate
from the network-denied operation of an installed CLI.

## Post-tag matrix

Run from the clean, full-history checkout of the peeled commit with
Git replacements disabled. The checkout, including ignored dist paths,
was clean before and after, with no exemptions. Use a fresh external
report path. The separate [0438 tool](../releases/intermediate.md#remote-pnpm-installs-after-the-0431-freeze)
ran from clean checkout `be5227d9c5a4f8f684ac10efe19ba064c92e4c05`,
script blob `213d885f9ffed8f504d7ffe7efdba328898c4813`.

```sh
node "$tool/scripts/standalone-qualification.mjs" --mode post-tag-ref --ref v0.6.8 --package-dir . --prior-ref v0.6.6 --output "$report"
```

On 2026-12-29 from 08:38:11 to 08:38:55 UTC the command exited 0 on
Linux x64 with Node.js 22.24.0, pnpm 12.29.0 and Git 2.43.0. All 220
observed exits matched, including 13 expected refusals. The evidence
validator returned no issues. The report's `publicationPerformed: false`
refers to the harness itself. The separate Git publication preceded it.

| Exercise | Exits | Expected nonzero | Observations |
| --- | ---: | ---: | --- |
| Install and provenance | 13 | 0 | Checked annotated object, type, peel, clean HEAD and repeated object and HEAD observations. Fresh store, frozen reinstall, aliases and all dist hashes passed. |
| Bootstrap | 29 | 0 | Init, adoption preview and apply, repeated sync, lint, doctor, status and self-adoption passed. |
| Local operation | 30 | 0 | Human and worker completed tasks through native gates with the Linux socket denial shim enforced. |
| Review fixture | 27 | 3 | Ambiguous and stale proof refused. Fix handoff, fresh verification, independent pass and owner completion succeeded. |
| Contracts | 66 | 9 | Both worker v1 replay directions, multiline prior help, text and versioned gates and documented refusals passed. |
| Upgrade and recovery | 55 | 1 | Current reads left prior tasks and journals intact. A new task passed gate and completion. v0.6.6 read it on an unchanged disposable rollback copy, including owner, evidence and text gate. |

The prior annotated object was `36660a86664778b1e54621bb91d0f921e0a475d9`.
The older binary refused JSON gate with exit 1. There was no preceding
intermediate release. Keep one writer version per Git common directory.
This exercise does not qualify other platforms, physical power loss,
large attribution rollback or downstream enrollment.

## Retained evidence

In the original 0434 checkout use `git rev-parse --git-path apk-qualification`.
The redacted report
`8bd938b57f8d7bed5888a3f21a178d9b1735ee40-post-tag-ref-0438.json`
has SHA-256 `66a8f3ca98c4fc5e82e84bb652c7f69946d7282e2ab352168e40bb7a73803103`.
The directory also contains `<commit>-archive-control.json`,
`<commit>-control-pnpm-lock.yaml`, `v0.6.8-origin-before.txt`,
`v0.6.8-origin-published.txt` and `v0.6.8-origin-after-matrix.txt`.
The last two are byte-identical. Preserve the local receipts and native
journals separately from the frozen checkout.

The extra offline observations are `v0.6.8-offline-empty-cache.json`,
`v0.6.8-offline-clean.json` and `v0.6.6-offline-clean.json`.

## Independent tag proof review

Reviewer `expert-0433` returned **pass** for the published tag and
post-tag matrix in `expert-0434-posttag-d5d3596d-8bd938b5`. The reviewer
checked live GitHub objects and compared both downloads with R1. All
1,172 candidate archive entries matched Git, as did all 133 shipped
package files, including 130 dist files. This review covers the tag and
matrix. The extra offline diagnostics above were added afterward.

Check the separate 0434 record review, gate and owner completion in
the native journal. The immutable tag selects the 0431 commit. No
report commit, stable promotion, main merge or consumer change is
part of that tag. Keep v0.6.6 available for rollback.
