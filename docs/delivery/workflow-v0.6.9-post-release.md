# APK v0.6.9 post-tag qualification

Task 0442 covers the published Git tag and installations by that tag.
The [frozen release note](../releases/v0.6.9.md) records the candidate
before publication. Keep the [stable index](../releases/index.md)
on v0.6.8 until separate approval and completion of 0443. Preserve
the [supervised pin](../releases/orchestration-pin.md).

## Publication

| Observation | Value |
| --- | --- |
| Published ref | [refs/tags/v0.6.9](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.9) |
| Annotated tag object | `7e21115352a6c6300d96af5a92d64963bcf86f76` |
| Direct commit target and peel | [d269bd06b674861f04fa33e8ba886b03fee93159](https://github.com/HaidaDaniel/AgenticProjectKit/commit/d269bd06b674861f04fa33e8ba886b03fee93159) |
| Tagger time, UTC | 2026-12-29 14:31:02 |
| GitHub install | `github:HaidaDaniel/AgenticProjectKit#v0.6.9` |
| Installed package | `agentic-project-kit@0.6.9` |

The operator authorized this exact tag and commit after the
[pre-tag qualification](v069-remote-qualification.md). The native
publication evidence records the approval reference. The 0441 gate
passed for `29123db2eb918d97dcbb0addfd51201db11ac249` with independent
review `evidence-1798554470881-rm6uy2`. The completed integration tip
`88f43ea09ec23d25fc0d3d03ad2882698dbd620f` retained the 0440 payload,
the separate lifecycle commits and the 0441 report.

Before publication we checked the original release gates, both standalone
reports and [Quality 235, attempt 2](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52528353668/job/162546934242).
The exact job checked out the 0440 commit. The branch `release/v0.6.9`
and [draft PR 14](https://github.com/HaidaDaniel/AgenticProjectKit/pull/14)
still selected it. The v0.6.9 ref was absent locally and on origin.
A single explicit refspec published the annotated, unsigned tag. GitHub
reported type `tag` for the ref and `commit` for its target. Local and
remote objects and peels agreed immediately after publication and again
after the matrix. The [prior stable tag](workflow-v0.6.8-post-release.md)
retained object `d5d3596d28500dd07ad89a6e1d88510513ad6abf` and commit
`8bd938b57f8d7bed5888a3f21a178d9b1735ee40`.

```sh
git show-ref --verify --hash refs/tags/v0.6.9
git cat-file -t refs/tags/v0.6.9
git rev-parse --verify 'refs/tags/v0.6.9^{commit}'
git ls-remote origin refs/tags/v0.6.9 'refs/tags/v0.6.9^{}'
```

## Installed package

Three isolated consumers installed the published tag, the prior stable
tag and the published tag in a workspace. Each had an empty store and
its own home. Each ran `pnpm install --no-frozen-lockfile` followed by
`pnpm install --offline --frozen-lockfile` with `--ignore-scripts`.
All six commands exited 0. Reinstallation preserved every lock byte.
The aliases `apk`, `apkit` and `agentic-project-kit` printed the
corresponding package version.

| Observation | v0.6.9 | v0.6.8 rollback baseline |
| --- | --- | --- |
| Resolved commit | `d269bd06b674861f04fa33e8ba886b03fee93159` | `8bd938b57f8d7bed5888a3f21a178d9b1735ee40` |
| Single-project lock SHA-256 | `c79def755fb2c9fbaeeb8ef45a0793c0f00d489d9d8fb56651f94e1e85601bdc` | `78738975c0e64ab8bb791e0263a36b135732f423728d804aaeb3a7f0324469cd` |
| Archive integrity | `sha512-qjswQ8cwbKEcelbSalCVUDH7A/g6S79xGAYTEzMzUTBEckQ9UJaBj7ueDlgn/9eemsGiyo4AXkTyg7XwP5hFXA==` | `sha512-7y/KkQn/ixKzRQB3I/rEEegO7ZIyi+E9dEOxZozbSNI+hDtzUfnjsbnQMVM7LNSOLj4lceuD7fBxYSkTxKL5bA==` |
| Raw manifest SHA-256 | `31dfa1836e10f6e94f7bc2785fe28cdf8dd7cda299625946d2e537de790acf6b` | `9678d441231776392a9edc719edb47c1bca87ea4983ff5fd29d6e0ca85f7a75d` |
| Distribution files | 130 | 130 |
| Dist SHA-256 | `5738e1959269199278de769b95a8c8d4ba3ea56166bb251be7e6499d3d9f0dc7` | `88dc8586f571ca97e94d3f48a8fa257e753c9574bbd55e9d3a0708f5ab922012` |

The harness reads integrity from the lock. Independent downloads from
`https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/<commit>`
matched the recorded SHA-512 values. The importer, resolution and
snapshot selected the same commit. Each installed manifest and all
distribution files matched both the archive and Git. In both candidate
fixtures only the requested specifier changed between the SHA and tag
locks. The v0.6.8 lock remained byte-identical.

### Public install command

A fourth isolated consumer pinned pnpm 12.31.0 and ran

```sh
pnpm add -D agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.9
pnpm install --frozen-lockfile --offline
pnpm exec apkit doctor --json
```

pnpm saved the GitHub shorthand above. Its extra package manager
document changed the full lock digest to
`65a10b30e2adfec3c5655d190c8eeef42af70239619f3c0b5876f66f5d6158c7`.
The project document matched the single-project control. The first
supplementary check stopped after installation because it expected
only `tarball` and `integrity` in the resolution. Both real locks also
contained `gitHosted: true`. Keep the initial failure. A fresh run
requiring all three fields produced the identical lock, passed the
offline frozen reinstall and reported `observed` with a matched lock.

### Workspace diagnosis

The workspace pinned pnpm 12.31.0 and included `@tailwindcss/oxide@4.3.3`
and `@babel/helper-module-imports@7.29.7` in a second importer.
pnpm generated one bundled dependency list and two transitive peer
lists. The lock SHA-256 was
`3f4635c8cdecf58e9841eaed563f0dd14b48b51f30f58885fe8e5dcec1510128`.
The package-local `doctor --json` reported `result=observed`,
`locked.status=matched` and `observed` for both installed package
and launcher. Their manifest and distribution digests matched the
published build. Admission remained `unknown`. The fixture had no
installation instructions. Separate copies produced `unknown` after
removing integrity and `mismatch` with an external launcher.

### Offline installation in empty consumers

Three additional installs began without `node_modules` and retained
the respective store and metadata cache. The offline frozen installs
reused seven packages each for v0.6.9 and v0.6.8 and 28 for the
workspace. They downloaded zero packages. Manifests, locks and
distribution hashes stayed unchanged. The workspace still reported
`observed`. Keep both store and metadata cache for offline recovery.
This test does not establish recovery from an empty cache.

## Post-tag matrix

The clean, full-history checkout used the peeled commit and its own
script blob `46f6c03b4de6e7ea3b0f54f56d5a5706b4597b33`. Both checkout
status checks were empty before and after, including ignored dist paths.
Git replacements were disabled. Use a new absolute report path outside
the checkout.

```sh
node scripts/standalone-qualification.mjs --mode post-tag-ref --ref v0.6.9 --package-dir . --prior-ref v0.6.8 --output "$report"
```

The command ran from 14:31:23 to 14:32:16 UTC on 2026-12-29 on
Linux x64 with Node.js 22.24.0, pnpm 12.31.0 and Git 2.43.0. The
validator accepted the report. All 222 exits matched expectations,
including 12 intentional refusals. The harness records
`publicationPerformed: false` because Git published the tag separately.

| Exercise | Exits | Expected nonzero | Result |
| --- | ---: | ---: | --- |
| Install and provenance | 13 | 0 | Tag object, type, peel and repeated HEAD checks, fresh store, frozen install, aliases and dist passed. |
| Bootstrap | 29 | 0 | Init, adoption preview and apply, repeated sync, lint, doctor, status and self-adoption passed. |
| Local operation | 30 | 0 | Human and worker completed local tasks under enforced Linux socket denial. |
| Review fixture | 27 | 3 | Ambiguous and stale evidence refused. Fix, fresh verification, pass and owner completion succeeded. |
| Contracts | 66 | 9 | Worker v1 replay in both directions, prior help, text and JSON gates and expected refusals passed. |
| Upgrade and recovery | 57 | 0 | Reads preserved tasks and journals. The prior gate passed. New work reached completion. The prior CLI read it on an unchanged copy and returned 0 for JSON gate. |

Both installs resolved Handlebars 4.7.10, minimist 1.2.8, neo-async
2.6.2, source-map 0.6.1, uglify-js 3.19.3 and wordwrap 1.0.0. No
preceding intermediate was available. Keep one writer version per
Git common directory. Rollback to v0.6.8 restores its workspace list
limitation. These results cover the tested Linux environment only.
They grant no downstream enrollment or deployment authority.

## Independent post-tag assessment

On 2026-12-29 the independent expert returned **pass** in
`expert-0442-r2-7e211153-d269bd06` for the published object and
its exact commit. The reviewer rechecked the authority, 0441 gate,
hosted checkout and GitHub tag. Fresh downloads matched the stored
archives byte for byte. All 1,179 current and 1,172 prior archive
files matched Git. Each control and its offline replay matched all
133 shipped package files. The reviewer confirmed the corrected
HTTPS probe, the full post-tag matrix and rollback.

The installed patch accepted all eight combinations of the three
workspace lists. The prior reader accepted only the list-free case.
Nineteen incomplete or malformed cases returned `unknown`. A different
archive URL and external launcher each produced `mismatch`. No blocking
finding remained. The 0442 report requires its own independent
review and gate before any decision on stable promotion.

## Retained evidence

In the original 0442 checkout use `git rev-parse --git-path apk-qualification`.
The full release commit prefixes each receipt. Keep the original
reports separate from the pre-tag checks. Control records and generated
locks use `-post-current-`, `-post-prior-` and `-post-workspace-`.
The GitHub record contains the public tag and commit identities.
The two origin observations after publication were byte-identical.

| Filename suffix | SHA-256 |
| --- | --- |
| `-post-tag-ref.json` | `df5f67129399c14798f1061274af3142b4aac01b3780d5c0c5c53818836d5eed` |
| `-post-github.json` | `7640328f34eb7728c40227e6b9eadf8dbb1f6c2b4ee502d490a07dfbdf0462d0` |
| `-post-published.txt` | `78a284b82dca6b4b8eb1829027cc2abd4c6b604e9e08208b50797c7aaabcc660` |
| `-post-after-matrix.txt` | `78a284b82dca6b4b8eb1829027cc2abd4c6b604e9e08208b50797c7aaabcc660` |
| `-post-workspace-archive-control.json` | `08bd7b9eb5577405257d63fb9a7c030f45bdd39a79cbdd8675db13fdd84de8e1` |
| `-post-https.json` | `45833294720d83cc6e5dd0c0223195b1a95e2c72c36849955f9e50fa4c853e48` |
