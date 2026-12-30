# APK v0.6.12 post-tag qualification

Task 0456 verifies the published tag and the package installed from it.
The [release note](../releases/v0.6.12.md) preserves the original
candidate description. Keep [v0.6.9](workflow-v0.6.9-post-release.md)
as the validated install pending separate approval and completion of
0457. The [supervised pin](../releases/orchestration-pin.md) is unchanged.

## Publication

| Observation | Value |
| --- | --- |
| Published ref | [refs/tags/v0.6.12](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.12) |
| Annotated tag object | `317e9847d4edc27305aea6e11590208b6c0efaee` |
| Direct target and peeled commit | [fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8](https://github.com/HaidaDaniel/AgenticProjectKit/commit/fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8) |
| Git tree | `61085a38b1ecb50cc06542d536421330d055f10e` |
| Tagger time | 2026-12-30T12:25:44Z |
| Installed source | `github:HaidaDaniel/AgenticProjectKit#v0.6.12` |
| Package | `agentic-project-kit@0.6.12` |

The operator authorized this tag and full commit after
[pre-tag qualification](v0612-remote-qualification.md). The native
publication evidence references that decision. The 0455 gate passed
for `3020d0eea84a7541e9c4ff29364736978bc48ac4`
with independent review `evidence-1798630683406-s97w2a`.
Its completion commit `3296a95eaa0edbe68f03d4373903ffab5a577e05`
retains the payload, the report and separate task bookkeeping.

Before publication, the [exact Quality checkout](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/52734602816/job/163227341550),
[PR 17](https://github.com/HaidaDaniel/AgenticProjectKit/pull/17) and `release/v0.6.12` all selected the
0454 payload. Both GitHub jobs had passed. The v0.6.12 tag was absent
locally and on origin. A single explicit refspec published the
annotated, unsigned tag. GitHub reported a tag object pointing directly
to a commit. The local and remote object and peel agreed immediately
after publication and after the installation matrix. The prior v0.6.9
tag retained object `7e21115352a6c6300d96af5a92d64963bcf86f76`
and commit `d269bd06b674861f04fa33e8ba886b03fee93159`.

```sh
git show-ref --verify --hash refs/tags/v0.6.12
git cat-file -t refs/tags/v0.6.12
git rev-parse --verify 'refs/tags/v0.6.12^{commit}'
git ls-remote origin refs/tags/v0.6.12 'refs/tags/v0.6.12^{}'
```

## Archive and package checks

Three disposable projects installed the new tag, v0.6.9 and the new
tag in a pnpm workspace. Each started with a separate empty home and
store. Initial installation used `--no-frozen-lockfile`. Reinstallation
used `--offline --frozen-lockfile`. Both disabled install scripts.
Each case also ran an offline frozen install in an empty directory
using its original store and metadata cache. All nine installs exited
zero and each frozen run preserved the lock bytes.

| Observation | v0.6.12 | v0.6.9 |
| --- | --- | --- |
| Resolved commit | `fc1ea77756c12d2c3857f3d57aa4650b2c00a0f8` | `d269bd06b674861f04fa33e8ba886b03fee93159` |
| Single-project lock SHA-256 | `313f441d50f383d086199c0b9edf94842d172f471b23dfa4dcbddcaed2f8b287` | `c79def755fb2c9fbaeeb8ef45a0793c0f00d489d9d8fb56651f94e1e85601bdc` |
| Archive integrity | `sha512-Pob7lwN+28OUvMpQODkhwNDiybOTfoXlxVsBZRXgGMZDxLx8u0kJ64UqeGe/O8+2B/8QLxATZTGlZ2aJtDAuDg==` | `sha512-qjswQ8cwbKEcelbSalCVUDH7A/g6S79xGAYTEzMzUTBEckQ9UJaBj7ueDlgn/9eemsGiyo4AXkTyg7XwP5hFXA==` |
| Git archive files checked | 1212 | 1179 |
| Package manifest SHA-256 | `91e6c736f89473b4e8255e6094a99b14211b42b13b6ead310883fbae0c3cac97` | `31dfa1836e10f6e94f7bc2785fe28cdf8dd7cda299625946d2e537de790acf6b` |
| Distribution files | 135 | 130 |
| Distribution SHA-256 | `637c7abd07ccc180236c205b2c34204f0a45e26150c481f542100055b7b04c63` | `5738e1959269199278de769b95a8c8d4ba3ea56166bb251be7e6499d3d9f0dc7` |

The standalone report records the integrity declared in the lock.
A separate check computed SHA-512 over each freshly downloaded codeload
archive and compared it with the lock. The standalone lock matched the
v0.6.12 single-project control byte for byte. The prior lock stayed
unchanged. In the two new-version controls, switching from the commit
to the tag changed only the declared source specifier.

Both archives matched the corresponding Git paths, executable bits and
blob contents. The package manifest, README, LICENSE and every file
under `dist` matched Git, the archives and the initial and offline
installs. All three aliases, `apk`, `apkit` and `agentic-project-kit`,
reported the expected version. The installed collaboration checks
exercised `snapshot`, `knowledge`, `status`, `packet` and `inspect`.
They rejected a stale Git expectation and a modified patch. The test
fixture kept the original Git state and applied no proposal.

### Public install command

A fourth isolated project pinned pnpm 12.31.0 and ran the following.

```sh
pnpm add -D agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.12
pnpm install --frozen-lockfile --offline
pnpm exec apkit doctor --json
```

pnpm saved `github:HaidaDaniel/AgenticProjectKit#v0.6.12`.
The project lock document matched the single-project control.
The complete lock SHA-256 was
`71377cf53b1f59a0d98fcc6d1ca9e4cc7417df38fb1364dedea09e56a4e8e7bd`.
The offline reinstall preserved it. The launcher and installed package
matched the Git-backed control and the lock resolved to the published
commit.

### Workspace diagnosis

The workspace included `@tailwindcss/oxide@4.3.3`,
`@babel/helper-module-imports@7.29.7` and `lodash.isequal@4.5.0`.
It contained both `bundledDependencies` and `transitivePeerDependencies`
and the unquoted deprecation notice containing `require('node:util')`.
The workspace lock SHA-256 was
`a08d06825cdbc0673576eb8bb0d7063a6e86c2708301f25630e8ae24654ab144`.

The installed doctor returned `observed`, with declared source `pinned`,
lock `matched` and both launcher and installed package `observed`.
Their manifest and distribution digests agreed. The fixture lacks
installation instructions and admission remained `unknown`. Separate
copies returned `unknown` for missing integrity and `mismatch` for an
external launcher, leaving the original lock unchanged.

## Post-tag matrix

A clean full-history checkout of the published commit used Linux x64,
Node.js 22.24.0, pnpm 12.31.0 and Git 2.43.0. Git replacements were
disabled. Status was empty before and after, including ignored paths
under `dist`. No untracked exemptions were used. Set `report` to a new
absolute path outside the checkout.

```sh
node scripts/standalone-qualification.mjs --mode post-tag-ref --ref v0.6.12 --package-dir . --prior-ref v0.6.9 --output "$report"
```

The run started at 2026-12-30T12:25:59.046Z and finished at
2026-12-30T12:27:27.138Z. All 222 commands returned the expected exit
code, including 12 intentional nonzero outcomes.

| Exercise | Commands | Expected nonzero |
| --- | ---: | ---: |
| `install-and-provenance` | 13 | 0 |
| `bootstrap` | 29 | 0 |
| `local-operation` | 30 | 0 |
| `independent-review` | 27 | 3 |
| `contracts` | 66 | 9 |
| `upgrade-and-recovery` | 57 | 0 |

Bootstrap, adoption preview, repeat sync, human and single-worker tasks,
independent rejection, repair and fresh review passed. Both versions
exchanged worker v1 packages and results in both directions. Text and
JSON gates distinguished blocked and passing tasks. A Linux socket
shim denied IPv4 and IPv6 calls during the local operation exercises.
Remote installs required network access.

The two versions resolved identical production dependency versions.
The prior build's historical gate passed. After the upgrade the new
CLI completed work. On a disposable copy v0.6.9 read the resulting
tasks, evidence, identities, status and passing gates without changing
that copy. Keep one writer per Git common directory. There was no
intermediate upgrade step. Rolling back to v0.6.9 removes collaboration
commands and can restore the quoted deprecation diagnostic limitation.
No consumer enrollment or deployment follows from these observations.

## Independent post-tag assessment

Independent assessment `0456-POST-317e9847-f001dc5700c0` confirmed
the published object, direct target, 14 pre-tag receipt hashes, the
post-tag matrix and the archive and installed file comparisons. The
reviewer repeated focused workspace and alias checks and confirmed
the worker exchange and sequential rollback evidence. No blocking
finding remained for post-tag qualification on the tested platform.
Stable guidance and downstream admission require separate decisions.

## Retained evidence

The following SHA-256 digests identify the records retained outside the
published tree under the full payload commit.

| Suffix | SHA-256 |
| --- | --- |
| `-0456-published-tag.json` | `943ae692fca5665d08cb587940a4afb58d02e20af9036da378a649cee40e4736` |
| `-0456-after-matrix.refs` | `f2ee1911d53d5f387bae8894324b569b7b5ff464fa6342d6140fee740a1f687c` |
| `-0456-full-trees.json` | `14f4df48be567d62d88a679e086590bf50a27d3cb274b2f584426de73203ae66` |
| `-post-tag-ref.json` | `f001dc5700c0489256391dd79c9b7df2cb94ef6695e462d44d79dc46205b6bd9` |
| `-post-matched.json` | `915d0a01cdaa8d0c90f5a2e8927e7f2be041c5aed59d8a97495e55f229ef12c5` |
| `-post-https.json` | `d71dada2b7db21841592d83fb9483ec84d7f0538b2be7e175ec4df2d3ba024e7` |
| `-post-current-archive-control.json` | `d99988f1d64b26239449aa303719e5b5573e4d4c2972e2358518c7749d4624d5` |
| `-post-current-offline-fresh.json` | `d1bd3ba3e02e652fea4ee7bb09d5d091323379ec9341e929495dfaf49e9889f9` |
| `-post-prior-archive-control.json` | `4bf99c775bfa80120f2c6fdc46cd27e09b76a1920959df786d39524e373277bb` |
| `-post-prior-offline-fresh.json` | `938f90717107a019c7ae200209a12f9babeee0776424de478273a6c1d94628ca` |
| `-post-workspace-archive-control.json` | `004965655152ff87769bf261b43d2dfeefd5b1fba14427c7e39060cb5646c97b` |
| `-post-workspace-offline-fresh.json` | `11661eb8b6f5cfe2552888a3ab9a6de12624451a2468ef25be5faa41433a6caa` |
| `-0456-expert.json` | `e5ce8a6c53f519717dda2be2c0e670a11d5e263cf3b45ebbbe269e5baeae8fc3` |
