# Identify an APK installation

Run the CLI you trust in the directory to inspect. For an unknown installation, use a separately verified APK with this command and expect the launcher location to differ.

```sh
apkit doctor --json
```

Exit 0 means the report was produced. Plain `apkit doctor` retains its text workflow checks and their exit status. The JSON command reads local files without starting project commands, launcher shims, Git, network requests or performance tracing. It never enrolls the project or approves an operation.

For v0.6.14 compare the installed and launcher fingerprints with the
[verified package hashes](../delivery/workflow-v0.6.14-post-release.md#installation-by-full-commit).
The resolved commit should be `aa78143ffb026042a0827e400c3bb5d463497039`.

## Reading apk-installation-v1

| Field | Meaning |
| --- | --- |
| `declared` | Single project manifest dependency. A supported exact source distinguishes the kit's GitHub repository, other GitHub repositories and the registry. A Git tag and its literal package version are separate values. |
| `locked` | Project root importer, locator and resolution. A matched Git source records the full codeload commit and SHA-512 integrity recorded by pnpm. Remote tag identity and archive bytes still need verification. |
| `installed` | The physical package inside this project's `node_modules`, with its own version, raw manifest hash, distribution hash and file count. |
| `launcher` | The package containing the current Node entrypoint. A wrapper with an unrecognized entrypoint or a TypeScript development invocation leaves its packaged identity unknown. |
| `protocolMarkers` | Literal exports observed in specific distribution files for gate, worker, workspace state and inventory. A marker alone cannot establish runtime behavior. |
| `admission` | Always unknown. Only the consumer can check the selected operation against an independently reviewed profile. |

Start with `result`. For `mismatch`, inspect `reasons` for a different launcher location, different bytes, version conflict or inconsistent lock. For `unknown`, inspect each observation's status, reason and diagnostic codes. Restore missing metadata or files from a trusted installation. For `observed`, compare both fingerprints and lock fields to the reviewed record before use. No report field maps arbitrary installed bytes to a proven source commit. Replacing both the launcher and local package together can change the hashes and still yield `observed`. Recheck after changes and avoid concurrent installation during inspection.

The manifest digest is SHA-256 over raw installed `package.json` bytes. For each regular file below `dist`, record its slash-separated relative path, one NUL byte, its lowercase hex SHA-256 and one LF byte. Sort by relative path in byte order. SHA-256 over the concatenated records gives `distSha256`. The reader supports portable ASCII path components made of letters, digits, dots, underscores, hyphens and `@`. It refuses links and partial trees. Bounds are 64 KiB per manifest or instruction file, 1 MiB per lock, 2,048 tree entries, 16 nested directories, 4 MiB per file and 16 MiB total per distribution.

## Upgrade readiness

From the project root, invoke the trusted **target** directly, before
installing it. v0.6.12 itself lacks this command.

```sh
node /trusted/target/dist/cli/index.js upgrade check --json
```

Read `readiness` and `blockers`, then `findings`. The nested `identity`
uses the doctor format. Different launcher location and bytes are expected
when comparing two versions. `same-version-conflict` requires comparing both
manifest and dist hashes against independently reviewed archives, even when
both banners and protocol markers agree. `installation-absent` means no local
payload was seen. `lock-unknown` can signal unsupported pnpm input.
`missing-integrity` specifically means the resolution lacks archive SRI.
Keep the original lock. Follow the [frozen install procedure](../getting-started.md#upgrading-an-existing-installation)
in isolation. Compare the lock's SHA-512 SRI to the exact downloaded archive
for the reviewed commit before comparing installed fingerprints.

The project manager declaration and the running Node version are separate
observations. Verify the actual manager independently. Inspection includes
bounded task parsing, dependencies and command lengths. The command limit
is 240 UTF-16 units per line for nonterminal tasks, including blocked work.
`verification-command-invalid` supplies the file, task, check and unit count.
Put the equivalent operation in a tracked script. Preserve every check and
obtain the operator's approval for the exact amendment to a pinned contract.
Use the original writer for the transition. Review `lint-hook` before
attempting the commit. This static scan samples pre-commit and pre-push
files and common Husky locations. It cannot follow dynamic hook dispatch.

Inspect `exports.missing` and `exports.stale` file by file. Compare a
separately generated copy and preserve local rules. Review effective Git
rules for `ignore-incompatible`, including later exceptions. Probe names
cannot prove all future log destinations or a different machine's excludes.
The check never applies an adoption preview or writes exports.

## When a Git install returns unknown

1. Inspect the APK package resolution in the project lock. In isolated
   upgrades to v0.6.8 with the same dependency declaration, pnpm 10.30.3
   recorded a Git tarball without its SHA-512 integrity. pnpm 12.29.0
   recorded both and the installed CLI reported `observed`. Use the
   [project upgrade procedure](../getting-started.md#upgrading-an-existing-installation).
   Let pnpm generate integrity and compare it to the reviewed archive.
   Never hand-edit the checksum.
2. If the integrity is present, check for the workspace lists below.
   The v0.6.8 reader can refuse these even with a complete resolution.
   On v0.6.9, check for a deprecation notice containing quotes.
   Keep all entries. Unsupported documents remain `unknown`.

## Supported workspace metadata

The reader accepts a conventional pnpm v9 mapping subset with printable
ASCII and LF or CRLF. The project document can follow one v9 pnpm
manager document with its own package and snapshot sections. Require a
unique root dependency, package key, release version, resolution and
canonical SHA-512 integrity in the project document. A snapshots section
must reference the same locator if present. Git pins require an exact
matching codeload tarball and any declared SHA must agree. Explicit
letter tags a through d map to build metadata, for example `v0.6.6a` to
`0.6.6+a`. Use `{}` for an empty snapshot.

The published v0.6.8 CLI returns `unknown` for YAML block lists.
[v0.6.9](../delivery/workflow-v0.6.9-post-release.md#workspace-diagnosis)
accepts two lists on other packages in the project document. The
published installation used Node.js 22.24.0 and pnpm 12.31.0.

- `packages.<package>.bundledDependencies` lists bundled packages.
- `snapshots.<package>.transitivePeerDependencies` lists indirect peers.

Use nonempty lists with six spaces before each `- `. Names must be
unique within a list and at most 214 characters. Each name component
starts with an ASCII letter and continues with letters, digits, periods,
underscores or hyphens. Quote scoped names such as `'@scope/native'`.
The reader rejects `true`, `false` and `null` as package names.
These lists carry no APK identity evidence. The reader still rejects
lists on APK records, other block lists, mixed lists and mappings,
aliases, duplicate keys, null mappings and split evidence.

The [v0.6.12 reader](../delivery/workflow-v0.6.12-post-release.md#workspace-diagnosis)
also accepts literal quotes inside plain
single-line `packages.<other-package>.deprecated` text such as
`Use require('node:util') instead.` The new form must begin with an
ASCII letter or digit. Comments, mapping separators, trailing colons,
backslashes and flow brackets or braces remain unsupported in that form.
This extension excludes the manager preface and all APK identity fields.
The v0.6.9 reader can return `unknown` for this otherwise valid warning.

Bounds are 1 MiB per lock, 32,768 lines, 8,192 characters per line
and 16 levels of two-space indentation. Recheck the original lock if
`locked.status` is `unknown`. A missing integrity field still leaves
the lock unresolved. Never delete metadata to obtain a match.
An external build may report a matched lock and a different running
CLI at the same time. Check both observations before relying on the
installed package.

## Four isolated builds

On 2026-12-28, Node 26.15.0 and pnpm 12.29.0 installed each exact GitHub SHA in a separate disposable project with fresh caches and store. To repeat this **networked** experiment in the source checkout, run `node scripts/installation-matrix.mjs`. It writes under `tmp/apk/`. The script checks every installed distribution file and raw package manifest against the corresponding Git tree before invoking any generated aliases. All three aliases printed `agentic-project-kit 0.6.6` for each build and exited 0.

| Source commit | Manifest SHA-256 | Files | Distribution SHA-256 | Gate probe |
| --- | --- | ---: | --- | --- |
| `51019449393cf337a1e673926853df79176ae186` | `ddce8b3296a8ffd31a88cdb147133c1c849014ef371498f90fcaf57e06dd2316` | 124 | `5c4a4dccdcd0a30aab3a62a1cff54cebd51cdd47fad294dc19822aa9c52435ae` | unsupported |
| `773b69aee32ba1882299dcc8db797da3dbfa6eaa` | `822aa9a069dcb201c1bf40b8b3bc622cc9058ac9b3a18816e2597ce8d3ef76ad` | 124 | `272902219a27f9018411fba415072896561332ef119b27ce9108d015399a13a0` | apk-task-gate-v1 refused |
| `e6cac35d433667eb6796ec27c535ed7a1f14c1b6` | `822aa9a069dcb201c1bf40b8b3bc622cc9058ac9b3a18816e2597ce8d3ef76ad` | 124 | `6a64621f5e4cfabbd7aeba7614cafc977cb79065ce8589dc89d6fbc834b70b60` | apk-task-gate-v1 refused |
| `de1c6cc239af8adb6b4e5e0f527ab945325b5954` | `abeef90c327560a6a832a4c279c57253102dcd6a59b83fcbc2c04ed0694a57ee` | 126 | `c4ffc05e86f5b2d93bcf56f46a79088983c6c8b9b4dbb8d8685d1f872c8a66c4` | apk-task-gate-v1 refused |

The probe ran `apk task gate 0001 --json` in each new, unclaimed starter project. All four probes exited 1. The stable build rejected the option. Each later build returned `apk-task-gate-v1`, `passed: false` and blockers. A pass requires a successful exit and a valid, current affirmative gate bound to the expected candidate. A null next role grants no completion credit. The [0392 integration pin](../releases/orchestration-pin.md) remains the supervised reference. This comparison leaves release qualification and downstream admission separate.
