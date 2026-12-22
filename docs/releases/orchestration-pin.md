# Immutable APK integration pin for Orchestrator (W2 qualification)

Status: qualification evidence for Task 0393. This record freezes a reviewed
source SHA and observes disposable installations only. It publishes no tag,
creates no release, and does not edit Orchestrator or any other consumer. The
consumer pin update belongs to Orchestrator Task 0248 under the campaign
contract.

## Frozen pin and rollback

| Purpose | Specifier | Resolved source |
| --- | --- | --- |
| Frozen Orchestrator pin | `github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa` | Full 40-character reviewed candidate SHA from Task 0392 (`773b69aee32ba1882299dcc8db797da3dbfa6eaa`) |
| Rollback pin | `github:HaidaDaniel/AgenticProjectKit#v0.6.6` | Tag peel `51019449393cf337a1e673926853df79176ae186` |

The frozen SHA is the exact reviewed 0392 candidate commit, which also includes
the reviewed 0391 handoff changes and the earlier W1.2 review-submission
changes. Its package version remains `0.6.6`; the pin is the immutable commit
identity, not a version tag. The later 0392 completion bookkeeping commit
changes only the task Markdown lifecycle state and is not part of the frozen
package payload.

## Cold installation

In a disposable pnpm 12.29.0 consumer under ignored scratch, with fresh
isolated XDG cache/data/state/config directories, the manifest contained:

```json
{
  "name": "apk-pin-qualification-0393",
  "private": true,
  "packageManager": "pnpm@12.29.0",
  "devDependencies": {
    "agentic-project-kit": "github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa"
  }
}
```

The exact install command was:

```bash
XDG_CACHE_HOME=<fresh>/cache \
XDG_DATA_HOME=<fresh>/data \
XDG_STATE_HOME=<fresh>/state \
XDG_CONFIG_HOME=<fresh>/config \
pnpm install --no-frozen-lockfile
```

Observed output (exit 0): Corepack downloaded pnpm `12.29.0`; the fresh store
was `<fresh>/data/pnpm/store/v11`; pnpm reported
`Progress: resolved 7, reused 1, downloaded 6, added 7, done`, `Packages: +7`,
and `Done in 2.1s using pnpm v12.29.0`.

The generated lockfile resolved the exact full SHA and pin shape:

```yaml
  .:
    devDependencies:
      agentic-project-kit:
        specifier: github:HaidaDaniel/AgenticProjectKit#773b69aee32ba1882299dcc8db797da3dbfa6eaa
        version: https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/773b69aee32ba1882299dcc8db797da3dbfa6eaa

  agentic-project-kit@https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/773b69aee32ba1882299dcc8db797da3dbfa6eaa:
    resolution: {gitHosted: true, integrity: sha512-LkfXPwP8w88HITKc2TC2XU54Cklq9qsP5wgNX9plMECSqz3FjKq/pY6rdZgM3TiLu6g1rV5AKpU2iHgARw1nqg==, tarball: https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/773b69aee32ba1882299dcc8db797da3dbfa6eaa}
    version: 0.6.6
    engines: {node: '>=22.22.1', pnpm: ^12.29.0}
    hasBin: true
```

The manifest specifier, lockfile importer specifier, importer version,
snapshot key and packages tarball URL all name the same full 40-character SHA.
The historical Orchestrator tag-pin reader in
`internal/projectapk/apkpins.go` matches a tag suffix against the lock package
version; it therefore does not accept this SHA form as-is. Task 0248 must add
the separately versioned SHA-pin reader and adapter while preserving that
historical tag reader. This task performs no consumer edit.

## Installed CLI, source and packaged dist

All three installed aliases resolved through the disposable consumer:

```text
apk: agentic-project-kit 0.6.6
apkit: agentic-project-kit 0.6.6
agentic-project-kit: agentic-project-kit 0.6.6
```

The installed `node_modules/agentic-project-kit` payload contains the packaged
`dist`, `package.json`, `README.md`, `LICENSE` and runtime dependencies; source
files are not included in the packaged dependency payload. The committed source
and `dist` tree at the frozen SHA is identical to the current integrated main
tree (`git diff --quiet 773b69a HEAD -- dist src package.json` exited 0), and
the 0392 canonical `build-current` check passed for that candidate. The
installed packaged `dist` files matched the committed `dist` at the frozen SHA
by SHA-256:

| File | SHA-256 |
| --- | --- |
| `dist/core/tasks/gate.js` | `38071cb55e5ff01a1e6b30206f55510f793ac7bb5726831357415375f8746f92` |
| `dist/core/work/index.js` | `bfdad31aa169f42fb5bec716ff8690b752b77c453153c1ed2318e81572284eec` |
| `dist/cli/commands/task.js` | `259e928335c0ea820e5109c0628f0f7ac49b62662485f624504d1eefb67de6c3` |

The installed `dist/core/tasks/gate.js` contains
`TASK_GATE_JSON_PROTOCOL = "apk-task-gate-v1"`, confirming the 0392 gate JSON
capability is present in the packaged dependency.

## Installed-alias replay

Disposable Git fixtures used only the installed consumer binaries. All fixture
state remained outside the repository; no production project was changed.

### Review rejection, advisory acceptance and JSON gate (Task 0001)

- `apk claim 0001` and `apk task verify 0001 --owner fixture-owner` passed.
- Review issuance transitioned the task to `review`.
- Submitting a passing worker review with the non-advisory finding
  `blocking: missing edge` exited `1` with:
  `A passing review requires each finding and reason to start with 'advisory: ' on one line. For defects submit changes_requested with a reason.`
  The evidence journal record count was unchanged.
- Submitting the same review run through `apkit` with the advisory finding
  `advisory: document later` exited `0`, recorded evidence
  `evidence-1797956997822-nygvav` with result `pass`, and preserved the
  advisory finding.
- `agentic-project-kit task gate 0001 --json` exited `0` and returned:
  `protocol=apk-task-gate-v1`, `passed=true`, `state=review`,
  `reviewVerdict=pass`, explicit `nextRole=null`,
  `candidateId=candidate:81d49cba26951877efa7b0cdd0dd34b711846451bb0d69be51c65f5c5165eb5f`,
  and `evidenceIds=[evidence-1797956996359-yune6r,evidence-1797956997822-nygvav]`.
  The command left the task in `review`; a null next role did not imply done.

### Fix handoff and blocked JSON gate (Task 0002)

- A separate disposable fixture claimed and verified task `0002`, prepared a
  standalone review and recorded `changes_requested` with finding
  `Current fix finding.` (exit `1` for the non-pass outcome), then moved the
  task to `review`.
- `apk work 0002 --owner fixture-fixer --target opencode --role fix --json`
  exited `0` with fix run `work-1797957000899-buuzdb` and handoff
  `fromRunId=review-1797957000000-i4fe4l`, `fromRole=review`,
  `status=changes_requested`, and finding `Current fix finding.`.
- `apkit task gate 0002 --json` exited `1` with
  `protocol=apk-task-gate-v1`, `passed=false`, `state=review`,
  `reviewVerdict=changes_requested`, `nextRole=fix`,
  `candidateId=candidate:fbceacd52164e33f17de35992a863cd21b24a773a6ffc457bac9c13882029b40`,
  blocker `Independent review is changes_requested; pass review evidence is required.`,
  and `evidenceIds=[evidence-1797956999610-x8uj9l,evidence-1797957000467-ih8zc1]`.

## v0.6.6 migration comparison

A second disposable consumer cold-installed the rollback tag
`github:HaidaDaniel/AgenticProjectKit#v0.6.6` with fresh XDG directories
(exit 0, `Done in 3.5s using pnpm v12.29.0`). Its lockfile resolved tarball
`https://codeload.github.com/HaidaDaniel/AgenticProjectKit/tar.gz/51019449393cf337a1e673926853df79176ae186`
with integrity
`sha512-6q2MOvSMgHBzhazSm7N4LwXccpIGq9YewD1hO5rYDpIk1b2oB1/XF1E0wBi/exC7gXU3wcOJbAVx0fArOvldTQ==`,
package version `0.6.6`, and `engines: {node: '>=22.22.1'}`.

- The v0.6.6 CLI read the new-pin-written fixture and its text gate passed,
  confirming that the existing evidence/baseline/completion format remains
  forward readable. No evidence schema migration is introduced.
- The v0.6.6 CLI rejected the new gate option with `Unknown option: --json`
  (exit 1). The pinned SHA adds the versioned JSON gate, current-candidate fix
  handoff selection, and the stricter advisory review submission rules from
  W1.2/W2; old binaries do not enforce them.
- The pinned SHA package also carries the main-branch toolchain update to
  `pnpm@12.29.0` and engine `pnpm: ^12.29.0` (the v0.6.6 tag declared
  `pnpm@10.28.1` and only the Node engine). Orchestrator already pins pnpm
  12.29.0 and Node 22.22.1+, so the environment floor is compatible. Existing
  repositories and journals do not need rewriting.

Compatibility limits: the full-SHA pin requires the consumer's SHA-pin reader
(Orchestrator 0248); a tag-only reader refuses it as a version mismatch. The
pin is immutable only while the source history retains that commit; this task
creates no tag or hosted release. Rollback is the v0.6.6 tag pin above, which
restores the tag-based resolution but loses the W1.2/W2 guards. Source code is
verified from the frozen Git tree and packaged execution from the matching
installed `dist`; the installed git dependency itself carries only the packaged
payload.
