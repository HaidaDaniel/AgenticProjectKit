# Standalone qualification and intermediate Git releases

The standalone requirements of ADR-0149 continue under [ADR-0150](../decisions.md#adr-0150---consolidate-the-unpublished-release-sequence). This is a release requirement for every stable and intermediate APK build. Intermediate metadata checks are implemented in 0400 and the standalone harness in 0401. No intermediate build is qualified by this document.

## Release identity

The [consolidation plan](../delivery/consolidation-v068.md) delivered numeric v0.6.8. The following retired pairs document historical intent and supported parsing only. They authorize no work. All standalone requirements below apply to numeric candidates, including the exact checked-out SHA, separate publication authority and post-tag evidence.

| Git tag | Literal package version | Former scope |
| --- | --- | --- |
| `v0.6.6a` | `0.6.6+a` | W1 review admission and W2 current handoff and JSON gate |
| `v0.6.6b` | `0.6.6+b` | W4 optional self-review and typed findings |
| `v0.6.6c` | `0.6.6+c` | W5 resource observations and failure classification |
| `v0.6.6d` | `0.6.6+d` | W6 report-only risk |

The numeric plan includes the v0.6.7 milestone. 0435 moved the stable marker and default installation to v0.6.8. After [post-tag validation](../delivery/workflow-v0.6.9-post-release.md), 0443 moved them to v0.6.9.
0457 promoted v0.6.12 after [published tag checks](../delivery/workflow-v0.6.12-post-release.md). 0483 promoted v0.6.13 after [its own](../delivery/workflow-v0.6.13-post-release.md). 0517 promotes v0.6.14 after [tag verification](../delivery/workflow-v0.6.14-post-release.md). Track intermediate candidates and validated builds in the [index](index.md#intermediate-git-builds). Use explicit pairs and exact Git refs. Build metadata has equal SemVer precedence. Never use ranges, sorting, package version alone or patch/minor/major bump helpers to choose these builds. Keep published tags immutable. A replacement needs a new agreed identity and approval.

## Candidate and validation records

Track each planned build as an explicit tag/package pair in the intermediate
index table: the exact Git tag `vX.Y.Z<letter>`, literal package version
`X.Y.Z+<letter>` with a letter `a` through `d`, note
`docs/releases/vX.Y.Z<letter>.md`, and state `candidate`, `validated`, or
`failed`. The package/candidate claim in `package.json` and the index must use
the same literal version, and that intermediate version must have a matching
index row. The candidate note uses the tag label as its heading
(`# Agentic Project Kit vX.Y.Z<letter>`).

Build metadata has equal SemVer precedence. Never select, order, promote, or
validate a build by comparing build suffixes, package version alone, ranges,
or bump helpers; only explicit pairs and qualification records establish
identity. The numeric stable sentinel, stable release table and default
install guidance remain numeric. A candidate row cannot carry validation
proof and must use `—`. A validated or failed row requires the candidate commit
SHA to equal the peeled commit SHA, a distinct annotated tag object SHA, and an
existing separate post-tag proof record that names the build and is not the
release index, any release note, or another canonical summary document. Missing
or inconsistent proof rejects premature validation. An earlier numeric
candidate fails against the numeric stable sentinel, while the normal next
stable numeric candidate remains valid. Explicit premature publication,
availability, validation, stable-promotion, or latest-release claims are
rejected in each candidate or failed intermediate note until its matching row
is validated; post-validation availability statements remain allowed for a
validated row. The documentation checker uses bounded text checks for common
explicit claim forms and is not a general natural-language proof; ambiguous or
indirect prose still requires release review.

## Recovery from a failed qualification

A failed build never becomes validated and never changes the stable sentinel,
default install examples, or roadmap baseline. Freeze rollout and keep the
prior qualified build available. Preserve the published immutable tag and its
objects, record the failure evidence in the post-tag proof, and mark its index
row `failed` rather than rewriting or deleting it. Do not reuse or move that
tag and never auto-update consumers. A replacement needs a new agreed
tag/build identity with its own review and separate operator confirmation
under the publication procedure below.

## Required standalone matrix

Run against a clean installed distribution with no coordinator, client daemon, hosted project service or sibling repository. Use disposable local Git projects, including a fresh project and an adopted copy. Isolate Git discovery, caches, home and store from the host. Record commands, exits, exact revisions, toolchains and redacted evidence. Missing or skipped required results hold release.

| Exercise | Required observation |
| --- | --- |
| Install and provenance | Fresh pnpm store, frozen reinstall from the resulting lock, exact source resolution and integrity, installed manifest, all shipped dist hashes and all three CLI aliases agree. Exercise supported Node and pnpm combinations and record unsupported floors. |
| Bootstrap | Init, adoption preview with no writes, apply, generated instructions, sync twice, lint, doctor and status work. Self-adoption on a disposable APK copy leaves source, lock and distribution intact. |
| Local operation | Disable network access after installation. A human and a single registered worker can each complete a permitted task via CLI with native verification and owner gate. Use local checks. No external scheduling, subscription or optional service is required. |
| Independent review | Separate identities exercise rejection, current fix handoff, new candidate verification, fresh pass and owner completion. Reject ambiguous completed reviews without new verdicts. Preserve advisory notes. Missing proof, stale evidence and technical failure never earn a pass. |
| Contracts | Replay old and current worker packages and results in both directions. Check help, default gate text, exits 0 and 1, versioned JSON when supported, blocked roles, omission markers and documented refusals. Treat null next role as no assignment. Never infer completion from it. |
| Upgrade and recovery | Upgrade the previous stable and preceding intermediate when available. Check existing tasks, journals, identities, historical gate and completion evidence without bulk conversion. Check rollback reading on copies and document unavailable features. Keep one writer version across participating checkouts. |

Use [W2 qualification](orchestration-pin.md) and [prior publication evidence](../delivery/workflow-v0.6.6-post-release.md) as examples. A downstream integration run cannot replace this matrix. A missing external pilot is not a dependency of the installed CLI.

## Standalone qualification harness

`scripts/standalone-qualification.mjs` implements repeatable local qualification with redacted, revision-bound JSON evidence (`apk-standalone-qualification-v1`). Its self-tests live in `scripts/standalone-qualification.test.mjs`. Run it **alongside `pnpm release:check`** for every candidate; neither command replaces the other. `release:check` remains the canonical quality, coverage, build, lint, sync and audit composition, while the harness exercises installed artifacts in isolated disposable Git fixtures. A passing harness never substitutes for hosted exact-candidate CI, independent review, owner gate or separate per-tag operator approval.

| Mode | Install source | Required use |
| --- | --- | --- |
| `local` | Local package snapshot packed with its locked production dependencies | Offline replay, targeted verification and the harness self-test; the current install is offline and does not resolve a remote published tag. |
| `pre-tag-sha` | `github:...#<sha>` using the full 40-character candidate SHA | Candidate qualification before tag creation, run from the clean checkout at that exact SHA with matching committed `dist/`. |
| `post-tag-ref` | `github:...#<tag>` using an explicit release tag | Post-publication qualification against the actual annotated tag; the local tag object and peeled commit must agree with the installed lock resolution. |

For the next candidate after v0.6.14, explicitly set `--prior-ref v0.6.14`.
The harness default remains v0.6.6.

To [repeat the v0.6.14 checks](../cli-commands.md#standalone-qualification-harness),
use pnpm `12.31.0` and the 0515 checkout at
`aa78143ffb026042a0827e400c3bb5d463497039`. The [pre-tag report](../delivery/workflow-v0.6.14-post-release.md#installation-by-full-commit)
and [published object](../delivery/workflow-v0.6.14-post-release.md#publication)
identify the two remote sources. Pass `--prior-ref v0.6.13` explicitly
in all three modes. Use the full frozen SHA for `pre-tag-sha`. Run
`post-tag-ref` only after approval and publication of that exact commit.
Keep reports outside the frozen tree.

For v0.6.12 and later also run `node scripts/qualify-collaboration.mjs` from
the kit checkout. It packs the local build with locked production
dependencies and installs it offline in a disposable consumer.
For each remote mode pass `--installed <package-directory>` pointing to
the verified `node_modules/agentic-project-kit` of the fresh installation.
Verify archive integrity, package and distribution bytes against Git
before executing that copy. This additional check compares the entire
installed distribution to the build and exercises the five collaboration
commands, stale refs, public fields, tampered edits and absence of import.
Retain the output separately. The standalone matrix remains required.

For historical v0.6.9 replays,
use `--prior-ref v0.6.8`, pnpm `12.31.0` and the 0440 checkout at
`d269bd06b674861f04fa33e8ba886b03fee93159`. The [pre-tag report](../delivery/v069-remote-qualification.md)
and [published object](../delivery/workflow-v0.6.9-post-release.md#publication)
identify the two remote sources.

### Preparing a prior workspace

In local mode pnpm compares the frozen lock with the overrides in
`pnpm-workspace.yaml`. The first 0440 run omitted that file from the
v0.6.8 snapshot and stopped with `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`.
The harness now checks the workspace entry in the resolved commit and
compares the extracted bytes with the original Git blob before installing.
Check `snapshot-workspace-entry`, `snapshot-workspace-blob` and
`snapshot-prior-production-install` in the upgrade evidence for v0.6.8.
For v0.6.6 the entry lookup succeeds with empty output and no blob is
expected. Keep the lock frozen. A preinstalled directory can help diagnose
a failure but cannot prove that extraction from the tag worked.

Historical v0.6.8 invocations (use `--output tmp/apk/<file>.json` for scratch evidence or a durable external evidence location for release records):

```sh
node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.6 --output tmp/apk/standalone-local.json
node scripts/standalone-qualification.mjs --mode pre-tag-sha --ref <40-character-candidate-sha> --package-dir . --prior-ref v0.6.6 --output tmp/apk/standalone-pretag.json
node scripts/standalone-qualification.mjs --mode post-tag-ref --ref v0.6.8 --package-dir . --prior-ref v0.6.6 --output tmp/apk/standalone-posttag.json
```

`--prior-ref` defaults to `v0.6.6`; supply `--prior-package-dir` for a preinstalled local snapshot or `--prior-ref` for a Git ref. A materialized prior/preceding ref runs a frozen production-only install of that snapshot's own `pnpm-lock.yaml` so its exact locked dependencies (for example `handlebars@4.7.9` for v0.6.6) are packed; this preparation may access the registry when those exact packages are not already available. For fully offline local replay, pass `--prior-package-dir` (and `--preceding-package-dir`) pointing at snapshots whose locked production dependencies are already installed. Supply `--preceding-ref` or `--preceding-package-dir` for a preceding intermediate build when one exists; otherwise the report records `preceding.status: unavailable`. `--json` prints the full report, `--keep-fixtures` retains disposable fixtures and prints their path on stderr for inspection only, and `--allow-network-fallback` records a non-authoritative local-operation limitation when enforced network denial is unavailable.

`pre-tag-sha` requires an exact full-SHA `HEAD` and a clean checkout: any staged, modified or untracked path fails except untracked files explicitly declared with repeatable `--allow-untracked <relative-path>` for unrelated pre-existing operator files. Declared paths are recorded in evidence and do not permit tracked changes or undeclared drift.

The harness covers every matrix row as follows:

- **Install and provenance**: isolated fresh pnpm store, initial install, frozen reinstall from the resulting lockfile with unchanged lock bytes, exact source specifier and lockfile integrity/origin, installed manifest/engines and no install lifecycle scripts, no packaged source tree, every shipped `dist` file SHA-256 compared with the expected snapshot, and all three CLI aliases agreeing on version output. A stale `dist` working tree or a mismatched installed/expected hash fails closed. Local snapshots record the exact Git `HEAD` (or unversioned status), worktree status SHA-256 and declared untracked paths; materialized prior/preceding snapshots record their exact commit and annotated tag object. Install evidence records exact direct and transitive production dependency versions, and local tarball packing verifies direct installed versions against the snapshot's lockfile.
- **Bootstrap**: init, two syncing writes with an idempotence hash check, sync check, lint, doctor and status; adoption preview leaves the repository byte-identical before apply; apply, sync, lint, doctor and status pass; self-adoption on a disposable APK copy leaves source, lock and distribution hashes unchanged.
- **Local operation**: a registered human identity and a single registered worker each complete a permitted task through installed aliases using native verification and owner gate. Production dependencies are checked for forbidden coordinator/consumer integrations and the workflow runs without coordinator, daemon, client or network access.
- **Independent review**: separate identities exercise ambiguous pass refusal without a new verdict, `changes_requested`, current fix handoff, stale-evidence rejection, new-candidate re-verification, fresh pass with preserved `advisory:` note, owner gate and owner completion; a null next role never marks the task done.
- **Contracts**: help output, default gate text with exit 0/1, versioned `apk-task-gate-v1` JSON (or a documented unknown-option refusal when an older binary lacks it), old and current `apk-worker-v1` packages/results replayed in both directions, long-goal omission marker, blocked roles, duplicate/mixed flag refusals with unchanged journals, and ordinary statuses and text output.
- **Upgrade and recovery**: the previous stable build is installed, used to create tasks and evidence, then sequentially replaced by the candidate build; historical tasks, evidence, agent registry and owner identities, provenance and gate remain readable without bulk conversion or file mutation. The candidate writes another task; the prior binary reads it on a disposable rollback copy, accepting either a valid `apk-task-gate-v1` probe or a documented refusal when the prior binary lacks JSON. A preceding intermediate build is exercised when supplied. Mixed writer versions in one common directory remain unsupported.

Every command records a redacted command/cwd, expected and observed exit, duration, and stdout/stderr SHA-256 plus bounded redacted summaries; missing observations, evidence fields, toolchain identity or limitations fail closed. A failed command propagates a non-zero exit and is written into the failed row; it never becomes a pass. The harness creates no Git tags, pushes no refs and edits no consumer repository.

Actual toolchain limits: the harness is qualified on Linux with Node.js satisfying the package engine (`>=22.22.1`; evidence records the observed Node, pnpm and Git), the pinned pnpm toolchain (`12.29.0` for v0.6.8 and `12.31.0` for v0.6.9 and v0.6.12), Git, `tar` for local ref snapshots, and a C compiler (`cc` or `gcc`) to build the temporary `LD_PRELOAD` socket shim that denies `AF_INET`/`AF_INET6` connections during local-operation commands while preserving `fsync`. Offline npm configuration and a dead proxy provide additional guidance, not the primary boundary. macOS, Windows, musl/static binaries and environments without a C compiler are not blanket-supported by this harness; without the shim it fails closed unless the operator explicitly records the non-authoritative `--allow-network-fallback` limitation. A materialized prior/preceding local snapshot whose exact locked production dependencies are not already present needs registry access for its frozen production install; supply preinstalled snapshot directories for fully offline replay. The harness self-tests cover mode-sensitive upgrade environment selection, lockfile and remote provenance validation, JSON-capable prior gate probes, pre-tag checkout drift, stale `dist`, network-isolation fallback and evidence redaction.

### Prior work help

Inspect `contracts-prior-work-help` in the contracts row for a successful
exit and the `apk work <task-id>` invocation under `Usage:`. In the
[frozen 0431 tool](../delivery/consolidation-v068.md#local-freeze-receipt)
the summary flag misses v0.6.6's multiline format. Keep that report
unchanged. The stage tool after 0437 recognizes inline and multiline
usage. A result-only example cannot establish worker issuance.
Confirm actual worker compatibility separately through both replay
directions.

### Remote pnpm installs after the 0431 freeze

The frozen script starts dependency lookup at the logical pnpm link.
With an isolated install it can miss `handlebars` or observe a host copy.
Reject those reports even if every row passed. Keep the original files.
The 0438 tool follows the physical installed package and its dependencies
within the disposable consumer. It rejects dependencies outside the
consumer and conflicting resolutions for the same name.

For 0433 and 0434 use the reviewed 0438 script with the same arguments
as above. Run from the clean, full-history **candidate** checkout. Set
`tool` to the absolute path of the separate, clean, reviewed tools
checkout. Check its commit and script blob against the review and record
both alongside the report. For example, for pre-tag qualification run

```sh
git -C "$tool" rev-parse HEAD HEAD:scripts/standalone-qualification.mjs
node "$tool/scripts/standalone-qualification.mjs" --mode pre-tag-sha --ref "$candidate" --package-dir . --prior-ref v0.6.6 --output "$report"
```

Use a new external report location and fresh stores. For post-tag proof
use `--mode post-tag-ref --ref v0.6.8` after the separate authorization,
publication and object checks. Never copy the tool into the candidate or
substitute its checkout for the candidate. Keep the installed CLI, lock,
distribution and hosted checkout checks bound to the original release.

## v0.6.13 candidate freeze

Task 0493 froze the numeric `0.6.13` candidate and its pre-tag note. It
replaced the 0480 candidate, which had blocking defects. The freeze itself
authorized no tag, promotion or supervised pin change. 0481–0483 record the
later publication. To repeat the freeze checks, run the standalone harness
with `--mode local --package-dir . --prior-ref v0.6.12`, the collaboration and
consumer qualification commands, and `pnpm release:check` at the exact
candidate commit under Node.js 22.24.0 and pnpm 12.31.0. Keep receipts outside
the payload and retain v0.6.12 for rollback. Any payload correction requires a
separately scoped change and repeating the entire freeze.

## Hosted release-head preflight

Before opening or retrying the same-repository release-candidate PR, run the
read-only local preflight. It compares the expected release ref, explicitly
observed `APK_RELEASE_CANDIDATE_BRANCH`, canonical repository, PR head
repository/ref and exact PR head SHA. It reports unset, wrong, inaccessible,
forked, stale and event-mismatch reasons with an actionable repair; it never
changes repository variables, pushes, fetches, starts a hosted run or grants
hosted proof.

```sh
node scripts/check-release-head.mjs \
  --expected-ref release/v0.6.14 --expected-sha <full-reviewed-sha> \
  --repository HaidaDaniel/AgenticProjectKit \
  --selector "${APK_RELEASE_CANDIDATE_BRANCH:-}" \
  --head-repository HaidaDaniel/AgenticProjectKit \
  --head-ref release/v0.6.14 --head-sha <observed-pr-head-sha>
```

The JSON result `apk-release-head-preflight-v1` always has
`authority: "none"`, `localPreview: true` and `hostedProof: false`; exit 0 only
means the local inputs select the expected release job. After the hosted run,
construct a sanitized local proof fixture containing the expected SHA/branch/
repository/merge payload, observed selector accessibility, run id/attempt/
event/repository/head-repository/head-ref/head-sha/merge-sha and both job
records (`Clean-checkout quality` and `Exact release candidate Quality`) with
job id, run id, attempt, status, conclusion, event and checkout SHA.
Use the exact workflow names, distinct positive decimal job IDs and positive
integer attempts. Quote IDs that exceed the safe integer range. An optional
role must agree with the name (`ordinary` and `exact` respectively). Preserve
selector whitespace and avoid conflicting spellings of the same field. The
expected SHA, branch, repository and merge SHA must be supplied explicitly in
the proof fixture; missing expectations are rejected with explicit reasons and
observed run fields never substitute for them. Both job records need the run
id, the pull_request event and the SHA that the job checked out, on every
attempt. The head SHA of a job record is not checkout evidence. Check it with:

```sh
node scripts/check-release-head.mjs --proof <fixture.json>
```

`apk-release-proof-check-v1` accepts only a pull_request run from the same
repository with matching selector and exact reviewed SHA, a successful
fresh-attempt exact-head job whose checkout equals the expected SHA, and a
successful clean-checkout job whose checkout equals the merge payload. The
observed merge payload must equal the expected one. An
ordinary merge/PR job alone is `merge-only-job`; skipped, failed and canceled
jobs are refused. A carried successful clean-checkout job from an earlier
attempt is accepted only when the merge payload matches (distinguishing reused
successful jobs from a new attempt). PR 17 attempts 1 and 2 skipped the exact
job and are rejected; attempt 3 succeeded on the same payload. Keep secrets,
tokens, administrative settings and raw logs out of the fixture; do not edit
workflow selectors or trigger extra hosted runs for ordinary development.

## Publication procedure

Use the exact frozen commit throughout (0431 for v0.6.8, 0440 for v0.6.9, 0454 for v0.6.12, 0493 for v0.6.13, 0515 for v0.6.14). In post-tag-ref mode the
harness disables Git object replacements, reads the exact local annotated
ref with `git show-ref --verify --hash`, peels that object,
requires matching HEAD and a clean checkout, and confirms both refs again.
The post-tag checkout cannot exempt untracked files. The report records
the local head and status hash. This is a local observation during source
preparation. Exclude concurrent writers and confirm the remote separately.
Independently compare `git rev-parse HEAD` to the recorded full candidate
SHA and require empty `git status --porcelain --untracked-files=all` and
`git status --porcelain --untracked-files=all --ignored=matching -- dist`
before every qualification. Reject a different checkout even when its
package bytes match. For R2 compare the local annotated object and commit
to both records from `git ls-remote origin "refs/tags/$tag" "refs/tags/$tag^{}"` for the approved tag.
Keep private approvals outside the public repository. Record the authority reference and tested target in native evidence. Preserve the original post-tag reports.


1. Freeze the candidate and release note. Preserve release:check, coverage, build parity, drift checks and the hosted exact-candidate job. Confirm its checked-out SHA on the designated same-repository PR. A skipped job or merge-only result is insufficient. Requalify after any candidate change.
2. Run `pnpm release:check` and the standalone qualification harness by SHA against that exact candidate commit. Record post-commit results outside the frozen tree. Require independent expert review, native gate and integration retaining the candidate. Keep lifecycle commits separate.
3. For **each** tag request separate operator confirmation naming the tag and full candidate SHA. Stop before creation or push without it. A campaign approval, successful check, previous tag permission or push access cannot grant this authority.
4. Check refs and publish only the approved annotated tag. Verify remote tag object and peeled SHA. Repeat the matrix using `post-tag-ref` against the actual published ref, including cold install and the prior stable upgrade. Preserve the exact lock resolution, SHA-512, installed distribution identity and migration evidence in a separate post-tag record.
5. After successful checks update numeric stable guidance in separate approved bookkeeping. The intermediate index applies only to separately authorized letter builds. Require independent review and owner gate on that record before downstream adoption. On failure freeze rollout, preserve the tag, report evidence and keep the prior qualified build. Never auto-update consumers.
