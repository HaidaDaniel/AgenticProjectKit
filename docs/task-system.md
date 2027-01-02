# Task System

The task system is the unit of execution for Agentic Project Kit.

Tasks use compact metadata so agents can coordinate without spending much context.

## Start here in the kit source repository

Use `node dist/cli/index.js` as `apk` from a verified build. The local
consolidation line uses `stage`, with `main` reserved for stable delivery.
Check current refs and [the campaign](delivery/consolidation-v068.md)
before selecting a base. During migration the kit config leaves enforcement
off. Follow the [branch guide](guides/branch-policy.md) and explicitly
supply the same task branch and full stage SHA to plan and prepare.
Do not silently fall back to a different checkout's HEAD. For a project
without the profile follow its own existing rules.

Read a planning handoff by immutable Git commit and path. Keep its branch
separate. Check the approved dependencies and actual card, register the
owner, then choose one claim path. A successful managed preparation has
already claimed the task. A second owner or a changed branch requires
inspection. For a lost result start with [restart inspection](guides/restart-inspection.md).
A new worker has no authority to certify a previous result.

## Compact task layout

```md
# Task 0001 - Title

State: todo
Owner: none
Mode: mvp
Lane: implementation
Scope: api,docs
Risk: low
Parallel: true
Depends on: none
Tags: mvp,api

## Goal

## Context files

## External evidence

## Files allowed to edit

## Files forbidden to edit

## Steps

## Acceptance criteria

## Verification commands

## Documentation updates

## Notes
```

List sections accept both `- ` bullet items and `1. ` numbered items. Parsing normalizes peer markers to plain items and rendering emits bullets. In prose-oriented sections (acceptance criteria, correctness fields, review and counterexample fields, documentation updates, and notes), the shallowest list-marker indentation in a section establishes peer indentation. A continuation must be indented at least two columns deeper than that baseline and belongs to the preceding item; rendering uses two spaces for each continuation line. More-indented nested markers remain text inside that item, including nested lists and fenced/code-like content. Tabs expand to four-column tab stops when indentation is measured.

Blank lines between peer items are separators and are discarded. One blank line before an indented continuation is retained as a paragraph break inside that item; multiple blank lines before a continuation are rejected. Blank lines at the end of a section are ignored. Nonblank prose without a list marker or valid continuation indentation is rejected rather than silently dropped; a prose section with no list markers is preserved as one item for legacy compatibility. Unknown and duplicate `## <known section>` boundaries are rejected with a bounded diagnostic. Unsupported Markdown headings before the first task section, including tab-separated `##` headings, also fail closed so their text cannot disappear during parsing or mutation. `Context files`, `External evidence`, `Files allowed to edit`, and `Files forbidden to edit` are single-line records. `External evidence` is an optional list of read-only, operator-owned locators outside the repository (for example absolute benchmark run roots). It is preserved through parse/render round trips and excluded from repository-relative context-reference checks in `apk lint`; APK never opens, mutates, validates trust, or executes those paths. Structured `Verification` entries are also single-line records: continuation text is rejected before task mutation, and each check remains one JSON object per physical list line. Legacy `Verification commands` may use indented command continuation lines; `Steps` uses its separate ordered parser and does not acquire shared-list continuation semantics.

## States

- `todo` - ready to claim.
- `doing` - claimed by one registered agent.
- `review` - implementation done, waiting for review.
- `done` - verified and complete.
- `blocked` - waiting on a decision or dependency.
- `canceled` - no longer planned.

## Owner rules

- `Owner` is a compact registered agent id.
- `Owner: none` is allowed for `todo`, `blocked`, and `canceled`.
- `doing` and `review` require a registered owner.
- `claim`, `release`, `block`, `review`, `done`, and `cancel` require `--owner`.
- Task lifecycle, create, and archive mutations share transient `.tasks/.apk.lock`; evidence appends use the same primitive at `.agentic/evidence.append.lock`.
- Lock schema v1 records a random owner id, PID, hostname, process-start identity, creation time, command, and optional task id. Fully formed metadata is staged and linked into place atomically; readers never accept an initializing/partial owner file.
- A local PID confirmed absent is recovered automatically on mutation retry. Age over five minutes is diagnostic only and never authorizes stealing a live lock.
- Foreign hosts, PID reuse/identity mismatch, unavailable liveness, and malformed metadata fail closed. Inspect with `apk task lock status`; after independently verifying no owner runs, use `apk task lock recover --kind <task|evidence> --force`. A malformed shared task-coordination lock under `<git-common-dir>/apk-task-locks/` is not managed by that command; the error prints its exact path and manual removal is required after inspection. Dead shared coordination locks are still auto-recovered by the normal stale-lock path.
- Cleanup and recovery share a serialized recovery guard and recheck the caller's owner id before removal, so an old owner or competing recoverer cannot remove a successor lock. A responding local PID is `live` only when its observed process-start identity also matches.
- Lock reads retry transient Windows `EPERM`/`EBUSY` contention four times with a bounded delay. Persistent unreadability still fails closed and is never projected as an absent lock.

## Switching tasks in one checkout

Before claiming another mutable task in the same checkout, release the current
`doing`/`review` task first. For true parallel mutable work, use the coordinator `apk workspaces prepare` path: the managed checkout lives under the canonical primary `.apk-workspaces/` base, and the executing agent works in the provided cwd with task scratch under that cwd's `tmp/apk/`. The claim guard enforces one mutable task per checkout; generated agent instructions carry the same rule from the neutral policy. Sibling copies, independent clones, and manual worktrees outside the assigned checkout and canonical base require explicit operator approval. APK policy and Git/worktree containment are cooperative controls, not OS-level sandboxing or filesystem isolation.

A normal interrupt and return uses existing lifecycle commands:

```bash
pnpm exec apkit release A --owner <agent>
pnpm exec apkit claim B --owner <agent>
# Implement, commit, verify, and satisfy B's review/gate requirements.
pnpm exec apkit done B --owner <agent>
# Commit B's completion bookkeeping before returning to A.
pnpm exec apkit claim A --owner <agent>
```

Commit independent progress in B's candidate. When A has edits to the
same file, defer B's note until A settles. Commit B's terminal card
alone. Before reclaim, inspect A's provenance and gate. A mixed
completion during the paused interval blocks the claim before the
reservation, owner and baseline change. The diagnostic names the commit
and a bounded sample of paths. An incoming mixed commit remains visible
through a merge. Inherited parent differences alone are insufficient to
diagnose one. Preserve the original tips and follow the
[recovery procedure](guides/dag-integration-recovery.md#mixed-completion-during-a-pause).

Release does not reset A's original baseline or waive scope attribution. Commit
owned changes and preserve unrelated dirty work before switching; verification
on reclaim still fails closed on ambiguous ownership or material contract changes.

## Automatic review orchestration

When effective task policy requires review, a primary agent may automatically launch a separate read-only reviewer and continue without routine user confirmation. The reviewer uses a different registered agent identity and isolated review context; changing only the label on the implementation process is not independent review.

The primary loop is `implement -> verify -> review`. A PASS continues through `gate -> done`; `changes_requested` continues through `fix -> verify -> fresh review`. Every result remains bound to the exact candidate. APK prepares and validates packages/evidence but does not launch or own model runtime, so the primary orchestrator must have an available delegation mechanism.

Verification is proportional to changed behavior and uses the host repository's actual tools. During edits, use focused checks; after committing the final candidate, run the declared canonical verification set once. Do not first run the same complete suite through separate test, quality, coverage, and release commands. A coverage command that executes the full suite already proves that suite ran. Changed candidates, failed checks, and missing evidence require fresh verification; this guidance adds no caching or freshness bypass.

Test discovery is complete by default. Every tracked `src/**/*.test.ts` must execute through `test:source` or appear in the explicit exclusion list in `scripts/check-test-discovery.test.mjs` with a reason. The check runs through `test:docs`, so a new safety suite cannot silently fall out of `quality`, `release:check`, or CI; the discovery guard also self-tests that a newly added unselected suite is detected.

Independent review inspects the full baseline-to-current diff, task acceptance, and current registered, gate-eligible verification evidence (`apk task gate <id>` / `apk task provenance <id> --json`). Run focused counterexamples for remaining risks. Broader reruns are appropriate when the evidence is absent, stale, failed, untrusted, or insufficient, rather than automatic for every review. Give reviewers a fresh context containing the contract, diff, selected relevant files, and evidence, not the implementation conversation or successful test output.

The `docs` template requires read-only APK contract lint by default. Add applicable host documentation, link, or runnable-example checks; unrelated application tests, coverage, build, and release checks are not a blanket requirement for documentation-only work. Other typed templates retain compatibility command examples, which authors must replace or narrow with `--verification-json` for the actual host tools, artifacts, and risk. Required domain evidence, hosted CI, independent assurance, and packaged-output guards remain authoritative. See [verification research](research/fast-proportional-verification.md).

Migration, async-worker, provider-integration, and security templates use one required automated report check instead of two identical `pnpm test` commands. The author must select one host command that both exercises the relevant regression behavior and produces the declared report artifact. Combining execution does not remove the report or the behavioral acceptance criteria.

Terminal review/worker result uniqueness is decided inside the evidence append lock: one run can append at most one terminal result, and concurrent losers receive an already-recorded diagnostic. Failed worker-review issuance cleans only its exact unactivated worker preparation; standalone replacements, changed successor preparations, and matching activated review sessions are preserved. If standalone review records findings while the task remains `doing`, worker auto-role output names the explicit `apk review <task-id> --owner <implementation-owner>` transition before a fixer can start; APK does not rewrite lifecycle state implicitly.

## Agent registry

Agents register before task work:

```bash
pnpm exec apk agent register --id codex-a --developer alice --platform codex --model gpt-5.5
```

Registry path:

```txt
.agentic/agents/<agent-id>.json
```

Run log path:

```txt
.agentic/runs/YYYY-MM-DD_<developer-id>_<agent-id>.jsonl
```

Run logs are compact JSONL events for later developer/platform/model analysis. They do not store prompts, stdout, stderr, diffs, absolute paths, or context lists.

Lifecycle transition reasons (`claim`, `release`, `block`, `cancel`, `done`, `review`) are stored as a single whitespace-normalized line. Authoritative storage (task Notes and the run-log `reason` field) is bounded to 2048 characters so an actionable blocker is preserved instead of being cut at the UI width. Compact status summaries remain bounded to 160 characters and append `…` when truncated; presentation truncation never replaces authoritative storage.

Legacy `.agentic/agents.jsonl` and `.agentic/runs.jsonl` are migration inputs only and should not be committed.

## Task rules

- Use one task file per unit of work.
- Keep allowed files narrow.
- Keep forbidden files explicit.
- Include exact context files.
- Include concrete verification commands.
- Do not mark a task done until verification passes.
- Use `pnpm exec apk task verify <task-id>` to check changed files against allowed/forbidden files before review or done.
- Use `pnpm exec apk lint` for the read-only repository/task-contract lint surface before review or done.
- Update `docs/progress.md` when task status changes.
- Use `Lane`, `Scope`, `Tags`, and `Parallel` to split work across agents.

## Backlog items

Future ideas can be stored as lightweight Markdown cards under `<taskDirectory>/backlog/<slug>.md`. They are ordinary Git-tracked documents with an immutable opaque `Backlog-Id`, a human-readable slug filename, a status of `idea`, `deferred`, `promoted`, or `discarded`, and stable promotion-criterion IDs.

Backlog cards are not tasks: they have no numeric task ID, owner, review, gate, verification, or evidence requirements, and they never enter `listTaskFiles`, `inspectTaskContracts`, `next-task`, status, attention, workers, lint, audit, doctor, adopt, archive, or the dependency graph. Creating one does not allocate a task ID. The CLI surface is `apk backlog add`, `list`, `show`, and `validate`; `--json` is available for automation. The parser is bounded and fails closed on malformed cards, escaping paths, and symlinks; `validate` reports duplicate `Backlog-Id` values. Manual Markdown editing through Git is supported; a slug rename does not change `Backlog-Id`. Bounded reads require strict UTF-8 and compare size plus available file identity and timestamps before and after reading; same-size rewrites with unchanged coarse metadata remain a documented filesystem TOCTOU limit.

Promotion to a canonical task is a separate explicit operation and is not automatic. `apk backlog promote <slug> --preview` is read-only and reports missing task fields, unconfirmed criteria, duplicate `Backlog-Id` values, and any existing task backlink. Implementation steps and task acceptance criteria must be supplied explicitly; promotion criteria describe when work may start and are never copied into implementation steps or acceptance criteria. `--apply` reuses the canonical task creator and task mutation lock, creates an ordinary `todo` task, and records `Promoted-Task: NNNN (four or more digits)` on the card plus a `Source backlog:` backlink in the task notes. The whole re-read/validate/create/card-update operation is serialized; a crash after task creation is recovered by finding the Backlog-Id backlink and repairing the card without creating a second task.

Human-only promotion criteria require explicit `--confirm <criterion-id>` values plus an operator-supplied bounded `--reason`; `--apply` alone is not confirmation. Preview prints a criteria fingerprint, and apply requires `--expect-criteria <fingerprint>` so a confirmation cannot silently apply to edited criterion text. The CLI records this as an operator assertion, not cryptographic authentication. The card replacement checks the previewed Markdown revision immediately before rename and refuses a detectable concurrent edit; an external editor can still race the final rename, which is an explicit residual boundary rather than a claim of full cross-process atomicity. Promotion does not claim, implement, review, or mark the task done, and creates no verification or evidence record. The card records only the numeric `Promoted-Task` id, not the task's literal path, so archiving the promoted task does not leave a blocking backlog reference; a repeated promotion resolves active or archived tasks by `Backlog-Id`. The backlog is not a second task database and has no service, daemon, cron job, API, or model inference.

## Document proposals

Document proposals are Git-tracked Markdown at `<docsDirectory>/proposals/<slug>.md`. They preserve optional engineering ideas, research, experiment observations, adapter sketches, and future documentation plans without creating an executable task, backlog item, ADR, or canonical document. The stable `Proposal-Id` is independent of the filename, and creation allocates no task ID.

A proposal is not a task. It has no owner, claim, verification, review, gate, or completion transition. It becomes `accepted`, `rejected`, or `superseded` only through an explicit operator action bound to a verified revision; acceptance is an operator assertion, not implementation or canonical truth. Rejected and superseded proposals remain readable.

Planning agents use proposals only as bounded optional context: a request to save technical information may create a proposal only with explicit permission; a relevant proposal is inspected only when named or returned by a filtered lookup; ordinary implementation, verification, review, status, gate, and next-task work does not scan the proposal inventory. Promotion follows `proposal -> backlog -> canonical task` and remains manual. Validated linking requires the canonical document or backlog card to already contain a verifiable reference to the proposal; APK never edits that destination automatically.

Planning agents treat backlog work as bounded planning context: a request to remember or defer an idea may produce a card only with explicit permission; an existing contract is not duplicated; reaching promotion criteria produces a proposal, not automatic promotion. A blocked executable task is not a backlog item. Ordinary implementation, verification, review, and status work does not scan the backlog or create persistent model memory.

## CI planning by project stage

Task authoring must choose CI proportionally to the current project stage. This is planning guidance, not a new lifecycle state or runtime policy engine.

| Project stage | Default CI expectation |
| --- | --- |
| discovery | No CI by default; use checks proportional to the experiment and its risk. |
| mvp | Relevant local lint, typecheck, focused tests, and build or smoke checks; optional fast hooks when useful. Do not add mandatory CI merely because it is conventional. |
| product | After MVP acceptance is recorded or explicitly confirmed, recommend a minimal clean-checkout CI when useful. |
| production | Sufficient checks for real users, integration, publication, and security. |
| maintenance | Preserve existing required checks and add focused regression protection. |

A pre-MVP CI exception requires a verifiable reason: automated deployment, multiple active developers, release or security requirements, a reproducible clean-checkout problem, or an established repository quality policy. `quality.required` and explicitly approved task contracts remain authoritative; `quality.recommended` never becomes required. A premature CI need may be recorded as a deferred backlog candidate instead of an executable task. APK does not add a CI engine or a mandatory gate for this policy.

### Operational acceptance advisories

Local tests, lint, typecheck, build, and hosted CI prove local or CI readiness; they do not prove that a deployed service, production environment, real-user flow, or rollout works. Explicit deployment or release contracts continue to use the existing policy and evidence semantics: `deployment`/`release` tags or the deployment template require the `live` category, a required check with `environment: "live"` requires a typed live observation, optional live checks do not declare a required category, and a CI record or local test pass never satisfies live evidence. The gate blocks pending live checks until an operator records a real typed observation bound to the candidate.

For ambiguous production contracts (production mode or deployment lane) whose required checks are all local/CI but whose acceptance criteria or required evidence mention concrete live signals such as live acceptance, operational acceptance, deployed service, post-deploy/rollout, real users, or production traffic, lint emits a warning-only `operational-acceptance-advisory` finding (also reported as a policy diagnostic). The advisory names the signals and explains that local/CI checks, CI records, optional live checks, prose, and titles never grant a live pass. It never adds a gate blocker, changes task state, or rewrites task files; offline-only production contracts that explicitly state no deployment/live acceptance stay eligible without the advisory.

Repair an unclaimed `todo` contract before claim by adding a required live check (`type: manual`, `environment: live`, `profile: trusted`, instruction and evidenceRef) or a deployment/release tag or type. Repair an owned `doing`/`review` contract through the supported `apk task amendment preview` and `apk task epoch` flow so the new contract is operator-approved and original provenance and evidence remain append-only; never hand-edit history or weaken verification. The optional task-author skill repeats this distinction between deployment, observed behavior, local proof, and pending external work.

## Contract lint

`pnpm exec apk lint` is a read-only aggregate check for task graph, metadata, path/policy, ownership, and generated-instruction drift. It reports malformed task files, duplicate or invalid dependencies, path contradictions, policy conflicts, state/owner violations, and missing or stale generated files through check-only sync. Exact planned output paths remain valid, and free-form steps are not interpreted with NLP guesses. Human output is concise; `--json` emits stable machine-readable findings. The command does not write reports, task files, or generated instructions; structural and sync errors return exit code 1.

Human and JSON output also include bounded **advisory context-hygiene estimates** using canonical APK units (`ceil(UTF-8 bytes / 4)`): canonical always-loaded instructions, task-contract files, unique required context, and selected relevant/optional context. Initial-load totals count each normalized selected file once and expose overlap, missing, and unavailable sizes without claiming real model/harness token use. Deterministic hygiene findings flag exact repeated command lines, repeated normalized context references, generated legacy full-policy copies, and decidable missing references with paths, and are intentionally conservative and labelled as potentially intentional. These findings are always `info`/warning-only: they never set `hasErrors`, fail `done`, lower assurance, or add evidence requirements, and no universal size limit or threshold config is introduced.

## Legacy dependency text

v0.6.12 accepted any text in `Depends on`. The reader uses the card state to
distinguish historical text from active requirements.

- Done and canceled cards keep every token that is not a valid outcome
  annotation, including `jira:ABC-12` and `0001:maybe`. When an annotated
  id occurs more than once as a plain or annotated edge, the reader keeps
  those tokens in their original order as legacy text. It preserves unique
  annotations on other ids. New and active cards reject such duplicates.
- Active cards keep text that cannot be an outcome annotation, such as
  `0001 (see notes)`, `ext:9` or `a:b:c`. It is an ordinary missing
  dependency: lint reports `dependency-missing` and `apk next-task` skips the
  card. An explicit claim behaves as in v0.6.12.
- Active cards with text that may be a mistyped outcome, such as `0001:maybe`
  or `jira:ABC-12`, are invalid. So is any text after a numeric task id and a
  colon unless it names a valid outcome. Correct the card before using the project.

New tasks accept only plain ids and valid outcome annotations.

## Dependency graph rules

- Every `Depends on` id must reference an existing task file.
- Dependency edges must not contain cycles.
- Missing dependencies are reported as audit warnings.
- Cycles are reported as audit errors.
- A task with a higher-numbered dependency is valid when that dependency exists.
- Run `pnpm exec apk audit` to validate the dependency graph.

## Task inventory fail-closed

Configured task storage is also checked for filesystem containment before task mutations: the repository root is resolved, existing configured components and ancestors are inspected with `lstat`, and any symbolic link is refused instead of followed. The check is best-effort, not a lock; replacing a missing component after the check remains a residual TOCTOU boundary.

A missing active or archive directory is treated as an empty optional inventory during initial setup. Any other read failure (`EACCES`, `EPERM`, `ENOTDIR`, `ELOOP`, I/O error) surfaces as `Task inventory unavailable (path): code`; it is never silently converted to an empty list. A file or symlink loop at the archive path is rejected, and task creation refuses to allocate a new ID while either active or archive inventory is unavailable. Healthy archived IDs remain part of the allocation sequence.

### Bulk inspection

`apk tasks inspect` reads configured active and archived Markdown in one
invocation. The `apk-tasks-inspect-v1` envelope contains `complete`,
`inventory` (counts by location), `tasks` and `diagnostics`. Rows follow
the ordinary numeric ID and path order, active directory first. `--ids`
filters that order. `--open` then keeps nonarchived todo, doing, review
and blocked cards. Each row gives ID, title, state, owner, lane, risk,
parallel eligibility, relative path and archive flag.

`deps` preserves prerequisite order and repetitions. It includes archived
neighbors in both directions and lists dependents once in ID order.
Use `missingDeps` to distinguish unknown parents from completed work.
The legacy edge placeholder has title `(unknown)` and state `done`.
`cycleIssues` follows actual membership in the active graph. Both views
exclude false matches on a fragment of another ID. `policy` is the effective policy,
including diagnostic blockers. `context.files` selects paths exactly as the
unbudgeted single command at level 1, 2 or 3, without opening those files.
Completion and claim eligibility still require the canonical lifecycle reads.

Select unique IDs of up to 128 letters, numbers, underscores, dots or
hyphens starting with a letter, number or underscore. Filenames must
start with the card ID followed by a hyphen. Duplicate IDs, ambiguous
hyphen prefixes, invalid cards, unsupported options, absent selected
IDs and incomplete reads return zero rows, null inventory and a diagnostic
code with an optional ID or path. Both task directories are optional
during setup. Missing parent edges remain visible on a complete read.

Bounds are 4,096 entries per directory, 1,024 cards, 256 KiB per input
including config, 16 MiB total input, 16,384 edges and 8 MiB JSON.
Reduce the selection or the requested fields on `output-limit`. An
`input-limit` requires inventory inspection even for a single requested
ID. On `changed` retry the entire invocation. The metadata comparison
detects ordinary concurrent replacement and edits. Linux and Android
enumerate the verified directory via `/proc/self/fd`. Other platforms
also check ancestor metadata around enumeration and can refuse during
unrelated directory changes. This inspection cannot lock out
other writers or certify that a snapshot is still current after return.

## APK runtime containment

All APK-owned runtime state under `.agentic/` is treated as a sensitive mutation target. The shared containment helper in `src/core/config/paths.ts` resolves the real repository root and rejects a symlinked `.agentic` ancestor, a symlinked final component, a dangling link, or any path that does not name `.agentic/`. Evidence appends, evidence-lock recovery, task baselines, agent and run records, configuration writes, review and dogfood sessions, worker sessions, workspace records, optional performance traces, and init starter files check containment immediately before mutation.

A refusal fails closed: it does not create or delete external files, append external journals, or remove or replace a lock marker. Normal first-run creation and normal Git linked worktrees remain supported because missing final components are allowed. This is a pre-mutation inspection, not a lock or sandbox; an external process that replaces a missing component after the inspection remains a residual TOCTOU boundary.

## Task file writes

Task Markdown reads and updates refuse a symlinked final path; `O_NOFOLLOW` is used where available and the refusal is actionable rather than silently following the link. The configured task directory, archive directory, lock publication, and task file target are all checked immediately before mutation, and a refusal leaves the original bytes and any external target unchanged.

Existing task lifecycle updates are written to a same-directory temporary file, fully populated, given the original permission bits where available, and published with a rename. A pre-publication write or rename failure removes the temporary file and leaves the original contract bytes intact. New task creation uses a separate exclusive-publication path: the Markdown is written to a same-directory temporary file with an exclusive flag, its file contents are synced when the platform supports it, the handle is closed, and the temporary path is hard-linked to the final target. Hard links never replace an existing target, so a target that appears after inventory preflight produces an actionable `TaskCreateError` and preserves the existing bytes. Unsupported hard-link publication (`EPERM`, `EOPNOTSUPP`, `ENOTSUP`, `ENOSYS`, `EXDEV`) fails closed rather than falling back to an overwrite-capable rename. Temporary files are removed on write, publication, and collision failures. This protects against partial final Markdown and replacement, but it does not fsync the parent directory entry and does not claim directory-level crash durability; Windows replace semantics and hard-link support are not separately validated in this repository.

## Filename slugs

Task and backlog filenames use deterministic ASCII slugs. Cyrillic titles are transliterated with a small built-in map; titles that still produce no usable ASCII component fall back to `item-<sha256-prefix>`. Existing ASCII filenames are unchanged, and path traversal/reserved-name checks still apply after slug generation.

## Task creation

Use `pnpm exec apk task create` to generate new task files with validated metadata:

```bash
pnpm exec apk task create \
  --title "Add Feature" \
  --mode mvp \
  --lane implementation \
  --scope cli,docs \
  --risk low \
  --context "AGENTS.md,docs/task-system.md" \
  --allowed "src/api/index.ts,docs/progress.md" \
  --verification "pnpm test"
```

The command:

- Auto-selects the next numeric task id.
- Generates a slugged filename under the configured task directory.
- Uses the task lock while selecting ids and writing files.
- Publishes a new task with an exclusive create; an external target that appears after the precheck is refused without overwriting its bytes.
- Defaults to `State: todo` and `Owner: none`.
- Requires `--scope` and `--allowed` to include at least one value.
- Validates the rendered task against the parser before writing.
- Validates the dependency graph including the new task.
- Rejects duplicate slugs, invalid metadata, missing dependencies, and cycles.
- Preflights path contracts before writing: an allowed pattern overlapping a forbidden pattern remains an error. Keep the positive `allowedFiles` list as the edit boundary; remove or narrow a broad forbidden parent such as `internal/app/**` when allowing `internal/app/assets/**`.

### Scope path patterns

`allowedFiles` and `forbiddenFiles` are repository-relative path patterns. Literal paths and the existing `*`/`**` operators are supported. Interior `.` segments such as `src/./file.ts` and repeated leading prefixes such as `././src/file.ts` are invalid because they look like repository paths but do not match the corresponding canonical Git path. Validation reports the original pattern; it never rewrites it or broadens its match set.

Exactly one leading `./` remains a backward-compatible alias: `./src/file.ts` has the same match set as `src/file.ts`. This preserves the existing `normalizeRepoPath` behavior, which removes one leading prefix. A second prefix is not an alias and remains invalid.

Task 0220's read-only preflight at main commit `139826621d33d7d2051e912e03672c5198fbcfd0` parsed all 224 active and archived task contracts (65 active, 159 archived). The active contracts contained 704 allowed and 525 forbidden patterns; archived contracts contained 1,464 allowed and 830 forbidden patterns. All patterns were canonical: there were zero single-leading-`./`, interior-dot, or repeated-leading-`./` cases. The task-template source had no `allowedFiles`/`forbiddenFiles` pattern entries or examples. A temporary fixture on Node 22.22.1 reproduced the authoring gap: task creation wrote contracts for `src/./file.ts` and `././src/file.ts`, and lint emitted no `path-pattern-invalid` finding for either pattern in either field. `verifyTaskFileScope` then rejected `src/file.ts` as out of scope for both malformed allowed patterns, while the single-prefix and canonical forms both matched it. The code normalizes by removing only one initial `./`, leaves interior dots untouched, and did not previously reject either case.

Supply each creation option once and quote values containing spaces. Extra
arguments, repeated options and combining `--verification` with
`--verification-json` fail before ID allocation. Use one `--lists-json` object
and one `--verification-json` array for compound inputs. CSV flags may supply
other fields. A field present in both forms is ambiguous even if one is empty.

```bash
pnpm exec apk task create --title "Check docs" --type docs \
  --lists-json '{"scope":["docs"],"allowed":["README.md"],"steps":["Read, then edit","Check links"]}' \
  --verification-json '[{"id":"check","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check"}]'
```

`--lists-json <json>` accepts a JSON object of string arrays for `scope`, `context`, `allowed`, `forbidden`, `steps`, `acceptance`, `docs`, `notes`, `tags`, and `depends`. JSON keeps commas in prose and filenames and preserves quotes and Unicode.
CSV flags split at commas and trim each entry.

Creation and backlog promotion compare the effective task after defaults and
package checks with its parsed Markdown before publishing. All fields, including
ordered checks, notes and repeated list items, must survive. Prose can contain
continuations and a blank paragraph separator. CRLF in prose becomes LF.
Use one physical line per step and per file path. Scope, tags and dependencies
use comma-separated Markdown metadata even with JSON input. Avoid embedded
commas in those fields and a single literal `none`, which means an empty list.
Values that lose whitespace, a list item, enclosing backticks or a check property
are rejected. Correct the named field and retry. A rejection writes no task
or promotion backlink. These creation checks leave existing cards and their
contract hashes unchanged.

Task templates reduce repetitive flags for common work:

```bash
pnpm exec apk task create --template bugfix --title "Fix Parser" --scope cli --allowed src/cli/index.ts
```

Supported templates:

- `bugfix`
- `feature`
- `refactor`
- `docs`
- `audit`
- `test`
- `migration`
- `async-worker`
- `provider-integration`
- `deployment`
- `benchmark`
- `security`
- `release`

`--type` is the canonical typed-template flag; `--template` remains an equivalent alias. `provider` and `integration` resolve to `provider-integration`, while `async` resolves to `async-worker`. A typed template persists its canonical `Type` metadata and maps its domain to deterministic policy tags, even when explicit `--tags` overrides the default tag list.

Domain templates populate structured verification and, where useful, the optional correctness contract. Their guardrails cover the relevant failure and review surfaces: migrations include compatibility, integrity, rollback/recovery, and idempotency; async workers include retries, cancellation, bounded concurrency, shutdown, and partial commits; provider integrations include timeout, fallback, malformed responses, and capability mismatch; deployments and releases include live candidate checks; benchmarks include comparability and leakage; security includes fail-closed and secret-boundary checks. Generated Markdown remains editable after creation.

The `bugfix` template defaults to repro-first debugging: attempt a failing signal before changing implementation, minimize the reproducer when economical, keep competing hypotheses distinct from proven root cause, add bounded instrumentation only when it distinguishes hypotheses, apply the smallest fix, and protect the result with regression coverage where practical. For flaky, UI-only, provider-dependent, or otherwise locally impractical cases, a captured observation with environment, attempts, and limits may replace a red automated test; reproduction is best-effort, not a forced completion gate.

Templates provide default mode, lane, risk, tags, context, verification, steps, acceptance criteria, documentation updates, and notes. Explicit flags override template defaults. `--title`, `--scope`, and `--allowed` remain required.

For a package whose `package.json` ships `dist`, task creation recognizes allowed paths that may include compiled `src/**/*.ts` files or `.hbs` assets under `src/core/templates/`. It adds `dist/**` to the allowed paths and a required `build-current` check. Payload detection covers explicit `dist` paths, `files` globs that can include the `dist` directory, `main`/`bin`/`directories.bin` references into `dist`, and an existing `dist` tree when npm's default all-files payload applies. Malformed payload metadata fails closed for active source tasks. The build command comes from the declared `packageManager` field or, when that is absent, exactly one supported lockfile (`pnpm`, `npm`, `yarn`, or `bun`); ambiguous or unknown package-manager metadata is an error. The package must define a usable `scripts.build`. The check clears generated `dist/` before running that manager's build command, so a successful no-op build cannot inherit stale committed output, then rejects tracked, untracked, or ignored output that differs from committed `dist`. Repository contract lint reports an active task that allows packaged source without the complete contract, and the completion gate independently checks it whenever the candidate changes a packaged input. This catches manually written or later-edited contracts as well as generated tasks, including a task that removes the build script while changing packaged source. The deterministic path classification covers APK's compiled TypeScript inputs (excluding `*.test.ts`) and recursively copied `.hbs` assets below `src/core/templates/`; it does not discover arbitrary JavaScript, TSX, CSS, Rust, or other downstream build inputs. A downstream repository receives this guard only for changes matched by those supported path rules and when its package metadata is recognized as shipping `dist`. Docs-only paths do not trigger the build contract. See the [npm package metadata rules](https://docs.npmjs.com/files/package.json/) for `files`, `main`, and `bin` inclusion behavior.

## Verification contract

New tasks store verification checks in a `## Verification` section. Each check is one JSON object in a readable Markdown bullet:

```md
## Verification

- `{"id":"unit-tests","type":"automated","required":true,"environment":"ci","profile":"deterministic","command":"pnpm test","artifact":"reports/test.xml"}`
- `{"id":"release-smoke","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Check the deployed release.","evidenceRef":"release URL","summary":"Confirm the exact candidate, readiness, and rollback signal."}`
```

Checks declare `type` (`automated` or `manual`), `required`, `environment` (`static`, `ci`, `local`, or `live`), and `profile` (`deterministic`, `integration`, `trusted`, or `report`). Automated checks require `command` unless they use one bounded read-only `apkOperation`; manual checks require `instruction`. `artifact` and `evidenceRef` are optional short locator/reference requirements; legacy `evidence` remains a backward-compatible alias, but both aliases cannot be supplied together. Each reference is non-empty, single-line, and at most 240 characters. Use optional single-line `summary` for bounded narrative context (up to 1000 characters), not for command output; task Notes remain the place for longer authoring guidance. The optional `evidenceType: "benchmark"` explicitly declares a benchmark-capable automated check and is valid only for `local` or `static` environments; it overrides the profile's ordinary evidence type for that check. Command or summary text never declares a benchmark.

An APK-owned check may use the stable structured form instead of embedding a package manager, `node_modules/.bin` path, `PATH` lookup, or the compatibility alias:

```md
- `{"id":"apk-lint","type":"automated","required":true,"environment":"local","profile":"deterministic","apkOperation":"lint"}`
```

The bounded `apkOperation` vocabulary is `lint`, `doctor`, `sync-check`, and `status`. The verifier dispatches these operations inside the already-running repository/current APK implementation and records `apkOperation` plus a package identity such as `agentic-project-kit@0.4.7:current-process` in evidence. The version is read from that loaded APK package metadata; if it cannot be resolved, verification fails closed. `sync-check` is the non-writing default; `audit` is intentionally not a builtin because `apk audit` writes reports and must remain an explicit command whose mutation is visible in the contract. APK builtin checks are local-only and cannot be combined with `command`; ordinary host-project commands remain explicit shell commands. No builtin performs global executable discovery or silently selects another APK version.

The legacy `## Verification commands` section remains valid and is normalized in memory to required automated checks with `environment: local` and `profile: deterministic`. Legacy task files are not migrated automatically. The compatible `verificationCommands` projection remains available to existing command execution until profile-aware verification is enabled.

Each verification command must fit a single line (no CR or LF) and at most **240 UTF-16 code units**. Measure the decoded command with JavaScript `command.length`. A supplementary character such as 🚀 counts as two units. Evidence stores the exact command. Truncation would lose its identity, and longer entries would make the shared journal unreadable to older APK versions.

`task create` rejects an invalid command before writing the task. `lint` reports `verification-command-invalid` on unfinished tasks, including edited Markdown. Before opening a run, `task verify` checks the entire command list, including on `--resume` and with a profile selected. An invalid command prevents every check in that invocation from starting. Historical contracts remain readable. For previously claimed tasks, follow the [recovery guide](guides/verification-timeout-recovery.md#command-length-and-missing-evidence).

Adoption compatibility is explicit: newly generated config writes `schemaVersion: 2`; a missing marker or version `1` is a legacy v0.3.1-style config. `apk adopt --preview`/`--dry-run` reports the exact missing files and optional config-marker update without writing. `apk adopt --apply` applies that marker update only when explicitly requested, preserves unknown config keys and customized files, and is idempotent. Invalid or newer config schemas fail closed for migration.

Use structured verification directly from the API or through the CLI:

```bash
pnpm exec apk task create --title "Release smoke" --mode product --lane release --scope release --risk high --context AGENTS.md --allowed docs/release.md --verification-json '[{"id":"smoke","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Check the deployed release.","evidenceRef":"release URL","summary":"Confirm the exact candidate and readiness."}]'
```

Malformed JSON or check metadata reports the check number and invalid field. An overlong evidence/evidenceRef error directs narrative text to summary or Notes. Structured summaries are copied into the existing bounded evidence-record summary; the short reference is copied to the record's evidence field. Prompts include the full structured requirement and retain the flat command list for compatible workflows.

### Verification process termination outcomes

Verification keeps the numeric `exitCode` field and the injected `runCommand` callback contract. Runner errors may add a structured `processOutcome` with `kind` `exit`, `timeout`, `signal`, `spawn-failure`, or `unknown`, plus only observed details. Timeout is recognized only when the runner supplies `timedOut: true` or `code: "ETIMEDOUT"`; `killed: true`, a signal, a timeout option, or timeout-like message alone is not authoritative. A signal with `killed: true` but no timeout metadata is reported as signal termination with the timeout cause unconfirmed. Unknown and contradictory runner data stay `unknown`.

The legacy numeric `exitCode` remains the observed code when available. For outcomes without an observed process exit code, APK keeps the numeric field as compatibility projection `1` and adds `exitCodeObserved: false`; the agent-facing reason names the structured outcome. When the `exec` runner does not expose authoritative timeout metadata, APK reports only the observed signal and explicitly leaves the timeout cause unconfirmed.

## Correctness contract

Tasks may add optional Markdown list sections for `Correctness assumptions`, `Invariants`, `Required evidence`, `Review questions`, and `Counterexample searches`. These fields describe claims an implementation and independent reviewer must inspect; they do not add mandatory ceremony to low-risk tasks by themselves.

An investigation may opt in to an explicit result with a single-line `Outcome` section containing exactly one of `qualified`, `rejected`, or `inconclusive`. The declaration is part of the material task contract and hash; ordinary cards without the section retain their previous bytes, semantics, and contract hashes. After verification, the task owner records the matching result while the task is `doing` or `review` with `apk task outcome <task-id> --owner <agent-id> --result <qualified|rejected|inconclusive> --evidence <csv> [--summary <text>]`. The result must match the declared outcome and cite current, gate-eligible, passing accepted evidence from the same task (outcome, completion, and human-decision records cannot be cited). The new `outcome` evidence record is bound through its subject to the task, contract epoch/baseline, reviewed candidate, and worktree, and only one current outcome is allowed; conflicting, stale, wrong-candidate, or mismatched outcomes are refused rather than reassigned.

The completion gate requires a current matching outcome record and revalidates every cited accepted evidence id, while still enforcing all required verification, evidence categories, and review independently. Outcome evidence never substitutes for verification or review, never changes a historical completion, and is never inferred from prose, stdout, or `done`. Completion pins the outcome and its cited evidence ids in the completion evidence set so historical replay and provenance retain the proof; evidence inspection renders the outcome and accepted evidence, and archiving the card does not delete the append-only record. A changed candidate, contract amendment epoch, or new baseline makes the old outcome stale.

Downgrade boundary: pre-0471 readers reject the unknown `Outcome` section before dispatch (`Unsupported task section heading ... "Outcome"`) while still accepting ordinary tasks. Pre-0471 writers cannot parse or rewrite an outcome-annotated card, so they cannot silently strip the requirement; an evidence journal containing the new `outcome` record type is likewise refused by older evidence readers rather than ignored. Do not downgrade an active outcome task or share its journal with an older writer; finish it on a compatible build or use the separate upgrade/rollback checks.

Existing dependency edges may carry an explicit outcome requirement as `Depends on: <task-id>:<qualified|rejected|inconclusive>` (ordinary `<task-id>` edges retain their legacy done-only behavior). The parser, task creation, lint and graph validation reject malformed IDs, duplicate or incompatible requirements, unknown outcomes, missing parents, self-dependencies and cycles; existing cards follow the [legacy dependency text](#legacy-dependency-text) rules; the requirement is stored separately from the legacy ID list and is included in the task contract hash. The single shared admission evaluator resolves each edge against the parent card and its completion/evidence history: an ordinary edge is satisfied by `done`, while a conditional edge requires a `done` parent whose completion gate proves a current outcome record matching the required result and pinned in the parent's completion evidence set. Blockers name the parent, required outcome and observed result (including rejected, inconclusive, missing, stale, unproved or canceled). Recommendations, status, API/CLI graph inspection, workspace planning/preparation, direct claim, worker issuance, dogfood, standalone review, verification planning/execution, completion gate, recovery to a new owner and historical replay use this evaluator. Release-only recovery remains available, and ordinary dependency admission keeps its previous behavior. A parent outcome or contract change makes a previously positive plan/admission stale and fails closed; archived parent cards must still re-prove their original contract and completion evidence, and an edited or unproved replacement is rejected. Downgrade warning: pre-0472 readers do not understand the colon syntax and treat it as a missing dependency id rather than an unconditional edge; they cannot evaluate the outcome, and their older direct-claim path lacks dependency admission, so finish conditional work on a compatible build.

The canonical parser and renderer preserve these fields, omit empty sections, and leave legacy task objects and round-trips unchanged when no correctness fields are present. Implementation and independent-review prompts include only populated groups under `Correctness requirements:`. The task-create CLI accepts the matching comma-separated flags:

```bash
pnpm exec apk task create --title "Harden worker" --scope worker --allowed src/worker.ts --assumptions "queue delivery is at-least-once" --invariants "duplicate jobs are idempotent" --required-evidence "retry test output" --review-questions "What happens after a process crash?" --counterexample-searches "replayed message during shutdown"
```

These requirements are descriptive review inputs. They reuse the existing evidence records and completion policy; `Required evidence` does not create a proof artifact unless a verification check or policy explicitly declares one.

## Evidence records

Verification, review, and dogfood results can be stored as append-only JSONL records in `.agentic/evidence.jsonl`. Records include task, agent, run, evidence type, result, timestamp, check/profile identity, and a subject containing:

- `taskId`, `baselineId`, `candidateId`, and `worktreeId`;
- `repository: git` plus `headSha` for repository-backed work; or `repository: none` with explicit equivalent identities.

Evidence results are `pass`, `changes_requested` (review only), `fail`, `pending`, `unavailable`, or `not-run`. `readTaskEvidence` filters by task ID, while `compareTaskEvidenceFreshness` classifies a record as `current`, `stale`, or `unknown` against a candidate subject. Mismatched candidates remain in history but cannot be treated as current. Commands and short references are bounded; large stdout/stderr is not stored.

Ordinary candidate identity uses the normalized task contract and material scoped file fingerprints. Advancing HEAD alone preserves freshness for identical content. Lifecycle-only task fields and `docs/progress.md` remain bookkeeping. For [progress handoff recovery](guides/restart-inspection.md#prove-a-restored-progress-note-at-completion), ADR-0181 also binds the exact HEAD because the committed history supplies the required proof. During capture, staged task-contract content must agree with the worktree contract, staged material content must have no further unstaged edits, and Git index modes must agree with worktree file type and executable status even when `core.filemode=false`; ambiguous or unmerged index entries fail closed.

Use `apk task evidence <task-id>` for a safe summary of records. The append-only store keeps repeated runs and failed evidence instead of overwriting history.

### Bounded dogfooding

`apk task dogfood start <task-id> --owner <agent-id> --tool <tool> --scenario <text>` requires a registered agent, claims a todo task when needed, writes a reproducible protocol prompt and session metadata under `.agentic/sessions/dogfood/<task-id>/<session-id>/`, and records the session/run identity in the existing run shards. APK does not launch a model or external service.

After the controlled session, `apk task dogfood result <task-id> --owner <agent-id> --session <session-id> --outcome <pass|fail>` appends one distinct `dogfood` evidence record. It stores scenario, tool and agent identity, task goal, start/end timestamps, bounded failures, retries, observations, discovered issues, and optional action/tool/context/duration/latency metrics. A completed session cannot be recorded again, so a failed session cannot be promoted to pass. The schema is vendor-neutral and supports comparison by agent/tool without making dogfood a required completion gate.

APK-local pre-commit and pre-push hooks are developer feedback only. Hook success never creates candidate-bound verification evidence and cannot satisfy review, CI, release, or the completion gate; use `apk task verify`, independent review, and `apk task gate` for authoritative workflow proof.

The repository-only `.github/workflows/quality.yml` job is clean-checkout reproducibility evidence: it binds the run to `GITHUB_SHA`, installs with a frozen lockfile, builds the package, runs local quality/release checks, and invokes the built `node dist/cli/index.js` for contract lint, check-only sync, and report-writing audit before failing on tracked drift. A clean root checkout does not assume its own package bin is linked or globally installed. CI success never creates task evidence or substitutes for current APK verification, independent review, gate, or Task 0075 frozen-candidate proof. APK adoption/init/templates never generate this workflow.

## Profile-aware verification

`apk task verify <task-id>` runs all eligible automated checks by default. Pass `--profile deterministic|integration|trusted|report` to select one profile; `--profile all` is equivalent to the default. Automated checks in `static`, `ci`, or `local` environments can run. Manual checks and `live` environment checks remain `unavailable`, while checks outside the selected profile remain `not-run`.

If activity in the home directory disturbs a diagnostic read, APK discards
the read. When only metadata on the same ordinary external home directory
changed, built-in read-only projections may take one fresh snapshot. This
includes the separate reads before and after verification. The check itself
runs once. If activity continues, retry once the directory is quiet and
inspect the run journal first to see which commands already ran. See ADR-0173.

Each command has a bounded execution contract. The default timeout is ten minutes (`600000` ms); `--command-timeout-ms` or `taskVerification.commandTimeoutMs` overrides it within `1000` ms to 24 hours. stdout and stderr are always drained so a long build cannot deadlock on a full pipe, and only a bounded sample is retained for diagnostics. The default capture limit is 2 MiB; `--max-output-bytes` sets a value from 1024 bytes to 64 MiB, and `--output-log .agentic/verify/<name>.log` streams an explicit, bounded copy with mode `0600`. Output verbose enough to exceed the capture limit is truncated for diagnostics but does not fail an otherwise successful command and is not stored in evidence by default. The log path must stay under `.agentic/verify/`; lifecycle journals such as `evidence.jsonl` and baseline files are refused, and an existing log is tightened to mode `0600`. Timeout, output overflow, external signal, cancellation, spawn failure, and an observed nonzero exit are reported as distinct process outcomes with duration and the configured limit. On timeout or cancellation APK terminates the child process group with `SIGTERM`, escalates to `SIGKILL` after a short grace period, and still drains the pipes. The CLI forwards `SIGINT` and `SIGTERM` to the active cancellation signal, so an interrupted `apk task verify` aborts the running check instead of leaving its detached process group behind. The output-log target is revalidated immediately before each check so an earlier command cannot redirect it through a newly created parent symlink or hardlink alias. A failed run suggests inspection of `apk task gate` and recording a blocker with `apk block` when the failure is environmental or repeats.

The optional output log must be a regular, single-link file under
`.agentic/verify/` or a safe new path there. In Git, the exact destination
must be untracked and effectively ignored. APK checks before admitting a
run and again at each check. Planning validates the same path and binds
it to the plan ID. Outside Git, containment and link checks still apply.
These checks grant no extra task scope. A source edit still affects
candidate identity and the gate.

Automated verification evidence is gate-eligible only when the emitting agent is the current registered task owner. A different registered agent may execute verification for diagnosis, but its records remain diagnostic-only and cannot satisfy the completion gate. A task with no owner cannot emit gate-eligible automated verification evidence at all; ownerless verification is diagnostic-only until the task is claimed. The gate applies the same owner comparison when it selects current evidence, so a reclaim cannot consume another owner's earlier pass. Verify and gate also compare the current material task contract with the authoritative claim or latest epoch hash/snapshot (or its Git historical contract); a proven mismatch fails closed until an operator-approved amendment epoch records the new contract. A legacy baseline whose historical contract cannot be proven stays recoverable with a diagnostic rather than being silently accepted.

For a guarded run interrupted by a confirmed reboot, follow the
[local Linux procedure](guides/verification-timeout-recovery.md#confirm-a-local-linux-reboot).
An explicit file-only request can settle one pending run by the original
registered owner on the same baseline or from the initial claim at its
[proven first epoch](guides/verification-timeout-recovery.md#first-epoch-after-handoff-drift).
It cannot produce check evidence
or authorize workspace cleanup.

`apk task verify --resume` may reuse an existing gate-eligible PASS without rerunning an expensive check only when run by the registered task owner and the material contract, candidate subject, check id, exact command, artifact reference, freshness, and reconciliation ordering all still match. Builtin `apkOperation` checks always rerun because their current tool identity is not reused. A reused check does not append fabricated PASS evidence and reports the source evidence id. A changed candidate, material contract, baseline or epoch, owner, command, artifact, newer current failure, or newer reconciliation forces a normal rerun; the gate independently rechecks dependency completion. Partial `--profile` and `--check-files-only` runs do not append `not-run` records for intentionally unselected checks, so they cannot shadow a current pass. A partial `--profile` run still fails on its own when a required check was not selected; a `--check-files-only` run reports only its file-scope result and never satisfies required checks or the gate. See [verification timeout and interrupted-run recovery](guides/verification-timeout-recovery.md) for the supported downstream recovery and migration sequence.

An `environment: ci` check is hosted-CI evidence. A local `apk task verify` may still execute it as a local diagnostic, but that run is recorded as automated/local diagnostic evidence and is never gate-eligible and never typed `ci`. The authoritative hosted outcome must be recorded explicitly, so a local PASS cannot satisfy a required `ci` check or its `ci` category. This boundary applies to every CI declaration, including `type: manual` and `profile: report`. Its external record is typed `ci`; report profile and artifact references remain metadata. A hosted `ci` record with `profile: report` also satisfies the `report` category, while local diagnostic report output cannot substitute. Non-CI report, live, and manual checks retain their existing categories.

Each check produces a distinct `pass`, `fail`, `pending`, `unavailable`, or `not-run` result. Required non-pass checks fail verification; optional failures do not. Optional checks also do not declare completion-gate evidence categories or create evidence requirements of their own; `required: false` remains an explicit opt-out for that check surface and never cancels an independent risk, type, or tag policy requirement. A verification run records one run ID and subject identity for every check. If the candidate changes during execution, pass results are converted to mixed-revision failures.

Every verification run is also journaled durably in `.agentic/verification-runs.jsonl`: a `started` record is appended before any check executes, binding the run ID, task, owner, resolved agent identity, the verifying process PID with its start identity, and the checkout identity (repository, HEAD, baseline, candidate, worktree), and a `terminal` record is appended once the run resolves with its outcome (`pass`, `fail`, or `interrupted`), end time, and bounded reason. A crashed or SIGKILLed verification therefore leaves a durable trace: its `started` record stays unsettled until the next `apk task verify` for that task classifies it. Settlement is diagnostic-only — a provably dead process, or a live PID whose start identity no longer matches (PID reuse), is settled `interrupted` by the recovery run's ID, while a live run whose start identity still matches is left unsettled — so settlement never refuses the current run and never fabricates evidence. A dead classification requires two consecutive dead liveness readings; an inconsistent reading leaves the run unsettled with an explicit "liveness readings are inconsistent" diagnostic. Concurrent runs are admissible: each run owns its own run ID and journal pair, settlement is per-task, a still-running run is left unsettled and named by the settlement diagnostics, a second terminal for an already-settled run ID is refused at append time with an explicit conflict error, and a recovery run publishes its own `started` record before settling under a single append-lock acquisition, so its `settledByRunId` always resolves to a published record. A run killed inside the publication window between per-check evidence appends and the terminal run event can leave gate-eligible evidence on disk without a terminal record; settlement names each such orphan record in its diagnostics (appended without a terminal run event), listing the record and run IDs, and the evidence stays bound to its recorded candidate and is honored by the gate and by `--resume`, which keeps a safe rerun always available; a graceful SIGTERM cancellation keeps its existing fail record plus terminal run event. The journal is parsed whole-file and fail-closed: a malformed or schema-invalid record fails verification until an operator repairs it out of band, and the `--record` external-result path writes no run records. Appends resolve the journal through the same containment guard as reads immediately before the write, so a symlinked journal is refused on both paths and never written through. Reads and settlement are bounded by generous safety caps — an 8 MiB file bound matching the lifecycle-sources precedent and a 20,000-record bound — and refuse with an explicit journal diagnostic instead of truncating or dropping records. The whole journal is also structurally validated before any task filtering: a terminal record without a started record, duplicate or outcome-conflicting terminal records for one run, a terminal `endTime` before the started record time, a run identifier reused across tasks, and a `settledByRunId` reference with no started record anywhere in the journal all fail closed until repaired out of band. See [verification timeout and interrupted-run recovery](guides/verification-timeout-recovery.md) and ADR-0130, ADR-0137, ADR-0138, ADR-0139.

### Benchmark verification

Benchmark evidence uses the same structured check, append-only evidence record, candidate subject, and completion gate as other verification. A check opts in with `"evidenceType":"benchmark"`; APK then records its result as type `benchmark` and declares the `benchmark` category for required checks. This explicit field overrides a `report` profile's ordinary `report` type, so the check and category are satisfiable by the same typed record. The built-in `benchmark` task template declares `benchmark-run` with this field and a replaceable `pnpm benchmark` command.

```json
{"id":"benchmark-run","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm benchmark","evidenceType":"benchmark"}
```

Create a task with that contract (replace the command with the repository's real benchmark runner):

```bash
pnpm exec apk task create --type benchmark --title "Compare request planner" \
  --scope planner --allowed "src/planner/**" \
  --verification-json '[{"id":"benchmark-run","type":"automated","required":true,"environment":"local","profile":"report","command":"pnpm benchmark","evidenceType":"benchmark"}]'
```

Run the declared command normally with `pnpm exec apk task verify <task-id> --owner <task-owner>`. For a benchmark measured outside the local command runner, record the declared check through the supported external-result path:

```bash
pnpm exec apk task verify <task-id> --record --owner <task-owner> \
  --check benchmark-run --result pass \
  --evidence "https://benchmark.example/runs/42 candidate=<candidate-id>"
```

Both paths preserve check ID, registered owner, run ID, baseline, candidate, worktree, repository HEAD, result, and freshness. A recording made while the candidate changes is retained but is not gate-eligible. Failures, unselected checks, unavailable results, stale subjects, and non-pass records remain history and cannot satisfy the per-check result or benchmark category; the gate requires a current passing `benchmark` record for the explicitly declared check. Report, manual, live, artifact, or ordinary automated-test evidence cannot substitute based on check ID or text. APK proves declaration, execution or external-record provenance, result status, and candidate freshness; it does not validate benchmark methodology, workload quality, or scientific validity.

Lifecycle journals remain checkout-local files, but APK reads the registered linked worktrees of the same Git repository so that task state and supporting metadata do not silently diverge. The current checkout remains authoritative for its own claim/epoch baseline, candidate, and gate subject. Baselines, evidence, agents, run events, and worker sessions from linked worktrees are merged for visibility, foreign-active-task attribution, and completed-history proofs. Identical duplicate records are collapsed; a conflicting evidence or baseline identity fails closed. Unavailable or pruned linked worktrees are skipped with bounded diagnostics; malformed lifecycle records still fail closed so corrupt or partially written journals cannot be silently ignored. Live discovery is bounded to 32 worktrees including the current checkout and to 64 MiB of active lifecycle text per read. Preserved sources have a separate bounded inventory, encoded-byte and decoded-payload budget. Diagnostic commands share a witnessed source view for one invocation. Archive witnesses bind to the checkout’s Git common directory, and an incomplete view cannot authorize Gate. A task with no local baseline receives an explicit diagnostic when a claim/epoch exists only in another linked worktree; evidence may be inspected there but cannot become current in the wrong checkout.

Release and block publish the task state before the handoff record; a handoff failure restores the prior state, and a trailing handoff on a doing/review task is reported as intervening rather than clean. A terminal done/canceled task with an orphan reservation can be released by an explicit actor/reason recovery that changes no lifecycle state, proves the exact reservation identity, refuses a live sibling checkout, journals intent/committed records and is idempotent. See ADR-0122.

Claim publication writes the task state before the baseline and appends the baseline from the original contract snapshot; a baseline failure restores the todo task and releases the self-created reservation, so a baseline never outlives a claim that did not publish. Release, block, and cancel transitions release the shared reservation even when the run-log append fails, fall back to a force release only when the reservation is still bound to the invoking checkout, and then surface the combined run-log and/or release error; an OS-level unlink failure is reported with the exact reservation to inspect. The done transition is the exception: a caught run-log append failure keeps the terminal reservation held so a done re-run can resume the missing event (see Completion gate). See ADR-0120 and ADR-0136.

Claiming a task records a baseline in `.agentic/task-baselines.jsonl`: HEAD when available, dirty-file fingerprints, task file, material task-contract hash, and workflow bookkeeping paths. Before a mutable claim, APK rejects another `doing` or `review` task in the same checkout with guidance to release it first or use `apk workspaces prepare`. `blocked`, `todo`, `done`, and `canceled` tasks do not hold that mutable slot. APK does not commit, stash, reset, or silently force a switch. Later scope verification compares committed, working-tree, new, deleted, and renamed paths against that baseline. Unchanged pre-claim dirty files are reported as `preExistingFiles` and excluded from violations; edits after claim are attributed to the task. Task/evidence/run/agent/session/review bookkeeping paths, including the transient `.agentic/evidence.append.lock`, are excluded explicitly. A non-Git baseline without explicit candidate paths remains `comparisonKnown=false`; diagnostic checks may run, but their PASS cannot satisfy the gate. Explicit non-Git callers may provide changed paths for fingerprinted comparison.

For a claimed Git task in doing or review, APK also warns about local files
in allowed paths that the commit does not include: paths changed before the
claim and still uncommitted, and paths ignored by Git. A check can pass
because of such a file. The warning appears after `task verify`, in the live
`task gate` and after `done`. It names up to five paths per case and does not
block or change ownership. An ignored directory such as `node_modules/` is
named once and its contents are not inspected. Commit any deliverable and
verify again. Use a clean checkout when the result must not depend on local
files. Paths outside the allowed files, bookkeeping and files that a command
creates and removes are not reported. Neither are ignored files inside
submodules. Staged files count as changes of the task and appear in its
changed files instead. Receipts do not carry the warning.
See ADR-0175.

When a long-lived task's bounded lineage becomes unusable, its owner may run `apk task epoch <task-id> --owner <agent-id> --reason <text>`. This writes a new `phase: epoch` record with a stable epoch ID, predecessor baseline and epoch links, contract hash, and carried-forward candidate identity. Verify, gate, review, status, and provenance select the new anchor. Older evidence remains in the append-only history and becomes stale because its baseline subject differs. Linear recovery carries every historically touched path and newly owned worktree path, including paths later restored or deleted. Carried files stay attributed at the new anchor and still have to fit the task contract. Active ownership, an explicit reason, a stable Git and index snapshot, and the pinned contract or an exact approved amendment are required. Tasks without epochs continue to use earliest-claim behavior.

A merged predecessor requires a complete bounded DAG proof and canonical attribution for every incoming branch. APK can recognize an exact operator-reconciled commit, a task-file-only copy of a previously approved amendment, or a dependency with verified completion across a contract-only owner handoff. The merged epoch carries source paths for fresh verification, including shared paths. It may omit an exact terminal task-file transition of a declared dependency when no other non-merge commit touched that path and the path has no prior carry or live change. The proof binds the Git graph, ownership evidence, contract and carried paths to the epoch and baseline. Verify, review, gate and later epochs rebuild the proof. A missing dependency journal or an unproved merge blocks recovery. The [recovery investigation](guides/dag-integration-recovery.md) records the release, upgrade and downgrade boundaries.

For a single unresolved legacy Git claim with no snapshot and a task file proven absent at its anchor, merged recovery can check competing scope against the exact target tree. It requires a full Git commit ID, a matching recomputed claim baseline ID, a recorded dirty fingerprint for that path, a descendant target, a regular non-executable blocked card without an owner at the same path, and matching task ID and pinned material contract hash. The claim remains a possible competing owner. The proof binds that claim and target for replay. No lifecycle boundary, completion or snapshot is inferred. Ambiguous ownership still blocks recovery.

For a resumed task, APK proves the whole interval from its authoritative claim or epoch. The limit is 128 commits in the DAG. The sums of foreign commit path entries and merge path entries are each bounded by 512. Repeated paths count each time. Historical replay also needs the committed diff plus carried paths to fit in 512 distinct entries. The live reader checks that bound when foreign work and the task's own changes could exceed it. A failed ownership, merge, overlap, Git or journal check prevents ordinary attribution. Commit observations on a failed lineage grant no file exclusions.

The attribution section of `task verify`, `task gate` and `task provenance` text shows at most 16 commits and 128 path entries across excluded and merge rows. It gives shown and total counts and marks `truncated=true` when either list is incomplete. Use `task gate <id> --json` or `task provenance <id> --json` for full bounded arrays. Gate v1 keeps its fields and candidate subject. Shortened text never drives scope, evidence selection or replay.

Before excluding another task’s files, APK checks the ordered evidence IDs against that task’s required checks, evidence categories, independent review and completion-time agent and dependency snapshot. This also applies when the other task excluded no files of its own. Missing, duplicate, ineligible or reordered selections cannot prove ownership. Later evidence cannot fill a gap.

**Completion and rollback.** Completion records with exclusions carry sorted, unique paths and commit SHAs. An additive `exclusionDigest` on the evidence record binds them to the subject and ordered evidence IDs. Historical Gate checks these inputs before replaying the committed tree. Older records without that field use the legacy format within its original live limits of 16 commits and 128 paths. The digest detects accidental changes under the append-only journal contract. It cannot authenticate a rewritten journal.

Before downgrading, stop writers across the Git common directory and inspect a disposable copy. Both v0.6.6 and the qualified 0392 build limit persisted exclusions to 64 SHAs and 128 paths. A larger list can make the entire journal unreadable to either build. Keep the current reader and original journal on refusal. Never truncate, split or overwrite evidence for a downgrade.

New claim baselines also retain the canonical material task-contract snapshot used for their contract hash. A material contract change after claim remains fail-closed for ordinary epoch recovery. When an operator intentionally approves a contract correction, first run `apk task amendment preview <task-id> --actor <human-id> --reason <text> [--prior-snapshot <path>]`. The read-only preview prints both complete normalized contracts and an approval digest bound to the task path, predecessor baseline, before/after hashes, exact snapshots, actor, and reason. If no snapshot is stored and the claim's Git anchor cannot supply one, provide a prior Markdown snapshot; APK normalizes it and checks its hash against the original claim record. After reviewing that exact output, the operator must explicitly run `apk task epoch` with the same actor, reason, prior snapshot when needed, and digest. The epoch appends the amendment record and new snapshot without rewriting the original claim, preserves normal carried-path and scope checks, and makes predecessor evidence stale. The actor field is an operator assertion recorded by the local CLI, not a cryptographic identity or signature; the digest detects changes to the approved amendment content but does not authenticate who typed the command. Missing, mismatched, reordered, duplicated, branched, replayed, or tampered epoch/amendment records fail closed. This procedure does not waive allowed/forbidden paths or other verification requirements.

Each lifecycle record carries a `phase` (`claim`, `release`, `block`, or `epoch`). Without an epoch, the authoritative scope baseline for an unfinished task is the earliest `claim` record, not the newest. With an epoch, the latest epoch anchor and its suffix are current while the earlier records remain historical. `release` and `block` append handoff snapshots (HEAD and dirty fingerprints); a reclaim appends a new `claim` marker but never rebases the current epoch, so `release -> reclaim` cannot turn task-created work into `preExistingFiles`.

APK walks at most 128 commits in a bounded two-parent Git DAG from that baseline. Git path lists are read with NUL delimiters and preserved exactly; invalid UTF-8 or literal backslash paths fail closed because the task path contract cannot represent them unambiguously. A commit can be excluded from the active task's file set only when Git proves it is a direct child of another task's recorded baseline and that task has a `done` state, a PASS completion record written by successful `done` and bound to that exact commit and baseline, matching gate evidence IDs, and a matching successful `done` run event. The other task's material contract must be unchanged from the commit's parent to the candidate tree and must match its current task file apart from lifecycle state/owner and freeform `Notes` narrative. The changed paths must fit the other task's allowed and non-forbidden scope. One direct child containing only that task file's terminal state/owner bookkeeping may follow the candidate commit. A completed task may also be proven as a whole single-parent chain: when the bound candidate commit is not a direct child of its recorded baseline, Git must connect baseline to candidate through an unbroken single-parent walk inside the bounded DAG, every commit's changed paths (except that task's bookkeeping paths and files with the same pre-existing fingerprint at that task's baseline) must fit the task's allowed and non-forbidden scope, and the task's material contract must be stable equal, apart from lifecycle state/owner and freeform `Notes` narrative, from its first appearance in the chain (or its baseline when already tracked) through the candidate tree; then every chain commit is excluded together with the candidate. A single-commit proof and a chain proof merge only when they agree on the owning task, a commit covered by proven chains of two different tasks is ambiguous and fails closed, and a chain that touched a forbidden or out-of-scope path at any commit, even in a later deleted file, is not proven at all. A clean merge may be attributed only when every changed merge path is inherited from a proven parent branch; octopus merges, unproven branch commits, same-file branch changes, and conflict-resolution paths fail closed. Author, message, timestamp, branch, and task naming never establish ownership. The attribution is recomputed from Git, baselines, evidence, run logs, and task files; APK adds no ownership database.

When a currently mutable task is checked as a possible competing owner, APK also proves that the commit falls inside that task's recorded active lifecycle segment. A prior `claim`/`epoch` segment ends at its recorded `release` or `block` HEAD; a later reclaim starts a new segment. Overlapping allowed paths are therefore ambiguous while the task was active, but a commit in a proven release-to-reclaim interval is not claimed by that task merely because its old baseline is an ancestor. Missing or structurally ambiguous lifecycle boundaries fail closed.

For release/reclaim intervals, every intervening commit must satisfy that completed-task proof, and handoff dirty fingerprints must match the next claim. Task-file-only commits are ignored as lifecycle bookkeeping only after their material contract is compared at every commit; state, owner, and allowed narrative `Notes` changes are acceptable, while a material contract change fails closed even when a later commit restores the endpoint text. The lineage result is bound to the exact HEAD it evaluated; scope discovery and candidate capture recheck that HEAD and current dirty paths that overlap excluded commits. A commit arriving between lineage, scope, or subject capture therefore makes comparison unknown. Anonymous, incomplete, ambiguous, same-file, conflict-resolved, criss-cross, octopus, rewritten/non-descendant, or over-limit history fails closed with the commit/parent/path diagnostic. A proven task commit that overlaps another task's attributed, pre-existing, handoff-dirty, or current dirty file also fails closed; a file already dirty at the other task's claim is ambiguous unless it has the same pre-existing fingerprint at this task's authoritative baseline. APK never splits same-file edits by guesswork. While a task remains claimed, proven other-task candidate commits can be excluded by the same rule and the remaining files stay in the active task's scope. Legacy files with multiple unphased claim records deterministically select the earliest record; a changed HEAD between claims without a recorded handoff fails closed. A released task that is never reclaimed stays `clean`, and a different owner may reclaim while preserving the same authoritative baseline and `baselineId`.

`verifyTask`, the completion gate, and task provenance share the same `TaskScopeAttribution`: baseline ID, lineage status, task-attributed files, pre-existing files, bookkeeping files, excluded files and commit/task/kind references, and diagnostics. Candidate file fingerprints cover attributed and previously established paths. ADR-0181 also binds HEAD for the recovered progress handoff. Repository activity in provenance continues to show the broad baseline-to-HEAD range. No-git or unavailable-HEAD work remains supported but reports limited attribution instead of claiming certainty.

### Historical epoch identity compatibility

The original snapshot-free epoch writer hashed a timestamp before Git validation, then stored a second timestamp when capturing the baseline. Carried paths were written in default JavaScript string order; reading must preserve that order rather than apply locale sorting. Current writing and reading share the same identity function and use one exact timestamp. Epoch paths must be canonical, unique, and in the writer's order; aliases, duplicates, and reordered lists are rejected without silently normalizing identity inputs.

For an epoch and predecessor that both omit contract snapshots and amendments, the reader can recover the earlier timestamp by testing the preceding 1–1000 milliseconds. It accepts only an exact match to the stored epoch digest, including all carried paths and fingerprints, and first checks the baseline digest against the unchanged stored timestamp and dirty-path set. Both timestamps must be canonical ISO values. Recovery preserves stored records, timestamps, IDs, chain checks, contract checks, scope, ownership, and evidence freshness. It does not grant operator approval or establish authenticated writer identity: the existing local hashes are unkeyed.

Compatibility is deliberately bounded to 100000 UTF-8 bytes per legacy record and 10000 recovery hash attempts across one history read. Larger records, a timestamp outside the window, exhausted attempts, malformed data, or an unmatched digest fail closed. Snapshot-bearing and amended records require the exact stored timestamp and never use this compatibility search. Historical records are never rewritten to make validation pass.

### Externally observed manual, live, and benchmark evidence

`apk task verify` never infers a pass for a manual or `live` check; those remain `unavailable`. When such a required check can only be observed outside APK, the task owner records the observed outcome explicitly:

```bash
pnpm exec apk task verify 0075 --record --owner <task-owner> \
  --check clean-checkout-ci --result pass \
  --evidence "https://ci.example/runs/42 status=success sha=abc123"
```

Recording validates a registered owner that matches the current task owner while the task is `doing` or `review`, an existing check declared `manual`, `environment: live`, `environment: ci`, or `evidenceType: "benchmark"`, an explicit bounded (240-character) observer evidence reference, and `--result pass|fail`. The structured check's `evidenceRef` (or legacy `evidence`) remains a short declared locator; `--evidence` records the externally observed reference. `--summary` is bounded narrative and is stored in the existing evidence-record summary field. It captures the current baseline/candidate subject and appends a typed, candidate-bound evidence record through the same append lock, freshness, and completion-gate path as executed checks. A `manual`/`live` record is typed `live` or `manual`; an `environment: ci` record is typed `ci`; an explicitly benchmark-declared check is typed `benchmark`. Records are gate-eligible only when candidate comparison is known and remains stable during recording. For CI, environment takes precedence over type/profile: every required CI check declares `ci`, and `profile: report` additionally declares `report`, both satisfied by the same externally recorded CI report. The per-check gate requires `type: ci` with the exact check ID, current subject, and declared artifact; unrelated CI passes or historical local report/manual records cannot substitute. Other checks declare the evidence category their verifier emits, so a required `manual`+`live` check declares `live` and one recorded observation satisfies both the per-check pass and `live` category. Ordinary local automated checks are rejected and must be run with `apk task verify`. An unregistered or non-owner agent, a missing reference, or an unknown/local-only check fails closed. Record after the final verification run: for `manual`/`live` checks a later `apk task verify` appends a fresh `unavailable` record that shadows the observation until it is recorded again, while a later local diagnostic of an `environment: ci` check stays non-gate-eligible and never shadows a current hosted `ci` PASS.

An `artifact` on a verification check is a separate reference from the observer-supplied `--evidence` value. Structured `artifact`, `evidenceRef`, and legacy `evidence` references must be non-empty single-line strings no longer than 240 characters; narrative `summary` is separately bounded at 1000 characters and is never treated as a locator. Local verification copies declared evidenceRef/legacy evidence and summary values to their result record; external manual/live recording copies the check's summary when no `--summary` override is supplied. External artifact recording still copies the check's declared artifact reference automatically, so no second artifact flag can disagree with the task contract. For required checks, policy declares the `artifact`/`evidence` categories and the gate requires a current passing, gate-eligible record that retains the exact declared reference. APK records the reference but does not assert that an external file exists, is intact, or is trustworthy. Failed/unavailable records and stale, mismatched, or different-candidate references remain history and do not satisfy the artifact category.

## Effective task policy

`resolveTaskPolicy(task)` calculates completion requirements without changing task state. `pnpm exec apk task policy <task-id>` prints the same read-only result, including reasons, blockers, diagnostics, and legacy compatibility.

- Low risk requires at least one required automated verification check and `none` assurance; no separate semantic reviewer is required.
- Medium risk adds scope checking and `self-check` assurance. An ordinary medium task needs no separate reviewer and never consumes frontier review capacity.
- High risk adds scope checking and `fresh-context` assurance: a separate isolated context reviews the exact candidate (it may use the same model family), plus declared evidence categories. Missing categories are blocking until declared by structured verification checks (`profile: report`, `environment: ci|live`, `type: manual`, `evidenceType: benchmark`, `artifact`, or `evidence`).
- Critical risk requires `independent` assurance, with `diverse` preferred or allowed when policy raises it.
- Classification tags and stable escalation triggers raise canonical assurance monotonically: `security`/`auth`/`authorization`, `release`/`integration`, and safety-verdict work raise to `independent`; `migration`, `async`/`worker`, `api`, large semantic diffs, weak tests, invariant changes, worker/reviewer uncertainty, unexpected scope, and repeated deterministic failures raise to `fresh-context`. Safety-verdict work is recognized generally by `containment`, `provenance`, `security-verdict`, `safety-diagnostic`, `security-diagnostic`, or by a `diagnostics` task that also reports on `gitignore`, `gate`, `verdict`, or `safety`; no rule is tied to a particular task id, title or historical task. Tag rules also declare evidence categories: `deployment` and `release` require live evidence; `benchmark` and `evaluation` require benchmark evidence; `provider` and `integration` require report evidence. A category declared only by optional checks creates no requirement and never cancels a matching tag requirement; required categories remain fail-closed until declared by a required check and satisfied by current passing evidence.
- Legacy `independentReview`/`reviewLevel` fields are a projection of canonical assurance, not a second policy engine: `none`/`self-check` require no independent semantic review, `fresh-context` requires a separate isolated reviewer at the lightweight level, and `independent`/`diverse` require independent review.

Review budgets are bounded by one canonical policy definition: ordinary tasks have `maxReviewPasses = 8`, while critical tasks have `maxReviewPasses = 10`. A current operator grant may add one or two passes, but the effective total can never exceed 10. These total-review limits are independent from scarce-resource limits: ordinary tasks retain `maxFrontierReviewPasses = 1` and `maxFrontierRuns = 1`; critical tasks retain the existing `2`/`2` frontier allowance. Extra local or cheap fix/re-review headroom never authorizes another frontier pass or run.

Tag rules are additive and can be extended through the resolver API. Contradictory rules and incompatible tags such as `no-review`, `no-verification`, or `local-only` produce actionable blockers. Legacy `## Verification commands` tasks remain readable and receive local deterministic automated defaults; high-risk legacy tasks still report missing evidence instead of silently passing. Policy resolution is also an authoring preflight for the high-risk evidence-category requirement. New task creation rejects a contract whose policy has an unresolved evidence-category blocker, `apk lint` reports it as a read-only warning, and claim records a visible `Claim preflight:` diagnostic for a legacy task. A legacy deficient task remains claimable so its owner can apply an operator-approved amendment epoch; the completion gate is unchanged and still fails closed until the contract declares and satisfies the required category.

## Independent review

Use `Tags: INTERACTIVE,review-independent` for a medium-risk task that
needs a separate registered reviewer. The case-sensitive tag
`review-independent` raises the minimum assurance to `independent`
and preserves stronger requirements. It leaves risk, budgets, evidence
categories and routing unchanged. `INTERACTIVE` only opts in to a
client workflow. Neither tag grants launch or deployment permission.

With current verification, a missing pass routes to review. Only a
current independent or diverse pass by a different registered agent
satisfies the explicit requirement. An exhausted-budget decision cannot
substitute for it. Older tools may ignore the tag. Before dispatch,
require the `review-independent` trigger in both inspection and gate as
described in the [CLI guide](cli-commands.md).
Keep the original writer for active work. No card is upgraded automatically.

An optional review can block completion. For the same task, repository and
claim baseline, a registered reviewer's gate-eligible `changes_requested`
or `fail` requires repair. The reviewer must be the recorded agent and
different from the owner at submission. A handoff to the objecting reviewer
preserves the objection. The current owner cannot supply a resolving pass.
Across a verification epoch, objections from the validated local predecessor
chain remain stale and require a fresh verdict. After release and claim
in another checkout of the same Git repository, the same task ID carries
that obligation even with no changed files or a cherry-picked candidate.
The earlier claim or epoch and release must be proven together in one
source. An incomplete or conflicting handoff blocks completion. Only a
newer eligible independent pass on the current candidate resolves the
objection. A predecessor pass cannot satisfy this requirement. See ADR-0183.
The latest current verdict by recorded time
applies to both gate and fixer. Equal latest times block completion.
A worker report or a missing transport reply supplies no review verdict.
In worker v1 a submitted review status of `failed` records an actual
negative verdict. Do not submit it for a lost connection.

Unchanged candidate and worktree hashes keep the verdict across a restart
or a new HEAD. Changed content needs current verification and a fresh
independent pass after the objection, even when restoring a previously
approved version. A stale objection routes to review after verification
and supplies no current fix findings. Without an objection a self-check
task still permits an absent or superseded optional pass. Replay uses
the evidence selected at completion.

The existing `apk review <task-id> --owner <agent-id>` transition moves an implementation task to `review`. A separate reviewer can prepare a review prompt or append review evidence without changing lifecycle state:

```bash
pnpm exec apk review 0063 --reviewer codex-reviewer --prompt
pnpm exec apk review 0063 --reviewer codex-reviewer --review-run <review-run-id> --result pass --implementation-run verify-123
pnpm exec apk review 0063 --reviewer codex-reviewer --review-run <review-run-id> --result changes_requested --finding "Cover the rollback path."
```

`apk review --prompt` prepares and persists a revision-bound review session and prints its `reviewRunId` as `Review run: <review-run-id>`. Recording a result requires that exact `--review-run <review-run-id>`; a missing or stale preparation is rejected.

Reviewers must be registered and cannot equal the implementation owner. Review records use a distinct `review-...` run ID, retain reviewer identity, optional implementation-run linkage, findings, and the same baseline/candidate/worktree subject used by verification. `listTaskReviews` and `assessTaskReviews` expose history and `current`/`stale`/`unknown` freshness; changing dirty implementation content makes earlier review PASS evidence stale. Review prompts name the evaluated HEAD and baseline-to-current changed paths and require inspection of acceptance criteria, assumptions, failure paths, scope, and counterexamples. They explicitly reject green tests alone as correctness proof.

One prepared review presents two explicit axes: **Spec correctness** (goal and acceptance criteria, external and missing behavior, scope creep, invariants, required claims/evidence) and **Engineering quality** (repository conventions, unnecessary complexity or duplication, poor abstraction, speculative generality, primitive obsession, leaky boundaries, coupling/module ownership, avoidable smells or dependencies, maintainability). Reviewers label findings with the axis they concern and disclose coverage limits rather than implying completeness. They submit one conservative Overall outcome: if either axis requires changes or fails, the Overall outcome cannot be pass. This is presentation guidance only—one reviewer, one prepared run, one canonical outcome and evidence record; finding text is never parsed to decide gate semantics, and legacy unlabelled findings remain valid.

## Human decisions for review-budget exhaustion and interrupted attribution

When the bounded semantic-review budget (`maxReviewPasses`) is exhausted without a passing independent review, the completion gate emits a structured `review-budget-exhausted` condition and asks for an explicit human decision. APK supports a first-class, operator-asserted decision record:

```bash
pnpm exec apk task decision <task-id> --actor <human-id> --result accept-current --reason "<why>" --owner <recording-agent-id>
pnpm exec apk task decision <task-id> --actor <human-id> --result accept-attribution --commits <full-sha,full-sha,...> --reason "<why these commits are external urgent work>" --owner <recording-agent-id>
pnpm exec apk task decision <task-id> --actor <human-id> --result grant-review-passes --passes 1 --reason "<why one more pass>" --owner <recording-agent-id>
pnpm exec apk task decision <task-id> --actor <human-id> --result changes-required --reason "<what must change>"
pnpm exec apk task decision <task-id> --actor <human-id> --result cancel --reason "<why>" --owner <task-owner>
```

Semantics and boundaries:

- every decision is an append-only `human-decision` evidence record bound to the exact task candidate (`baseline`/`candidate`/`worktree`/`HEAD`); a decision recorded for candidate A becomes stale and non-resolving after a candidate mutation;
- gate/status select the latest current decision by timestamp, then evidence ID for ties, regardless of append order. Only when no current decision exists is the latest stale decision displayed as history; stale decisions cannot change grants or blockers;
- `accept-current` resolves only the structured `review-budget-exhausted` condition. Failed deterministic verification, scope or forbidden-file violations, missing dependencies, missing required evidence or hosted-CI/live evidence, diverse-assurance gaps, and owner-as-reviewer blockers remain hard blockers;
- `accept-attribution` is a separate emergency boundary for an interrupted Git task. It requires a distinct operator identity and a comma-separated list of full commit SHAs. APK proves every bounded linear commit independently: an approved SHA approves only that exact commit, while an unapproved commit must fit the active task scope. Approved and unapproved commits that touch the same path are ambiguous and fail closed, and a transient create/delete or revert remains visible because endpoint diff paths are never the only input. APK also proves that every named commit is a single-parent descendant of the task baseline. Current working-tree edits, failed deterministic verification, missing dependencies, missing evidence, review blockers, and candidate mutation remain hard blockers;
- external manual/live/CI/benchmark recording validates disputed scope with the same current `accept-attribution` validator as automated verification. Approval-dependent recording recaptures the candidate after validation and rejects concurrent candidate changes. Absent, stale, incomplete, self-authored approvals and unapproved dirty edits cannot make the record gate-eligible; existing artifact/benchmark recapture still applies;
- `grant-review-passes` extends the effective review budget additively by 1-2 passes without resetting review history; per-candidate total extension is bounded at +2 passes and the effective total is capped at 10. Only a current `accept-current` decision with the structured `review-budget-exhausted` marker supersedes earlier current grants;
- frontier review passes and activated frontier worker runs are counted from the task's append-only review/session records, including stale history. Issued worker packages retain the resource cost class, and review evidence retains the recorded class; legacy resource-bound records whose class is unavailable are counted conservatively. Reaching a frontier cap removes scarce-frontier reviewers from subsequent routing and issuance; exceeding a cap is a hard gate blocker. A current passing review recorded exactly at the cap remains valid, while total-review grants and `accept-current` cannot lift a frontier cap;
- `changes-required` records a human demand for more changes, never satisfies the gate, and is surfaced in status, gate, and provenance;
- `cancel` is routed into the canonical `apk cancel` transition rather than duplicating cancellation logic;
- provenance honestly labels the trust model as `operator-asserted`. APK does not authenticate humans; the implementation agent may only relay a decision the operator explicitly communicated. An agent cannot record itself as the actor, no automatic fallback generates a decision, and absent an operator decision the task stays blocked;
- gate correctness is driven by structured review/budget/decision state (required, budget, passes used, granted passes, exhaustion, current outcome, current decision), never by matching blocker text; rewording a diagnostic cannot change decision semantics;
- there is no `--force-done`, `--ignore-gate`, or `--skip-verification`; attribution approval is an explicit, append-only, commit-scoped operator assertion rather than a generic force-completion path.

`apk task gate`, `apk status --detail`, and `apk task provenance` expose the decision, actor, the structured blocker it resolves, and whether it is current or stale.

## Completion gate

`pnpm exec apk task gate <task-id> [--json]` previews the evaluator used by `done` without changing text defaults or exit codes. Text reports the exact candidate subject, dependency status, required verification evidence, scope violations, policy blockers, and independent review status. `--json` emits protocol `apk-task-gate-v1` reusing the gate projection: candidate subject and changed files, policy including assurance level and triggers, verification results, review state and `reviewVerdict`, evidence IDs, dependencies, blockers, diagnostics, comparison status, task state, and canonical `nextRole` (`implement`, `review`, `fix`, `verify`, or null). Null next role never implies completion; only the owner's passing completion transition can mark a task done. Exit code remains 0 for pass and 1 for blocked, and the command stays read-only. `apk done` runs this evaluator under the task mutation lock and has no force bypass.

Completion accepts only current PASS evidence for the evaluated task/baseline/candidate/worktree. Missing, failed, pending, unavailable, not-run, stale, or different-candidate verification/review evidence blocks completion. A successful transition appends a `completion` evidence record containing the exact evidence ID set — for a passing diverse-assurance check, every current passing review bound to a model/resource family, so the persisted set retains at least two families for historical re-proof — and the completion-time policy snapshot (registered agent set, declared dependency set, existing decision IDs, done-time reconciliation id or its explicit absence, and gate-computed review/frontier usage) before writing `State: done`. The pinned decision set is read before gate evaluation and re-read immediately before the completion append; if the append-only set changed in between, completion fails closed instead of pinning decisions the gate never evaluated. The snapshot write is all-or-nothing, so a completion whose snapshot inputs cannot be read is never recorded. Persistence or candidate-mutation errors fail closed. Existing task readability is preserved, but legacy tasks still need current verification evidence and any policy-required review/evidence.

The done transition is crash-consistent and the persisted completion record is the durable proof of the gate decision. Its sequence — completion-evidence append, task-file `State: done` write, run-log done-event append, shared-reservation release — is resumable at every step:

- A crash between the completion append and the task-file write leaves a completion record behind. A `done` re-run reuses that record (same run id) and never appends a second one; the completion append is itself guarded inside the append lock and refuses a duplicate completion record for the same task, so repeated or concurrent appends fail closed. A single existing record that is not a gate-eligible pass, was recorded by a different agent, or is bound to a different candidate or a superseded baseline also fails closed instead of appending.
- A crash between the task-file write and the run-log done append leaves a done task without its done event. A `done` re-run resumes the sequence: it appends the missing done event bound to the persisted completion run id, never re-appends completion evidence, and never re-runs the gate — the done state is already published and the historical gate re-proves the record downstream. Resuming requires the registered task owner and either a live reservation held by that owner in this checkout or a committed terminal recovery that released it. A caught run-log append failure leaves exactly this resumable state: the terminal reservation stays held, the error names the run-log failure and the kept reservation, and the re-run resumes without operator recovery. Any other run-log ambiguity fails closed.
- A crash between the run-log append and the reservation release leaves a fully published transition with a leaked reservation. A `done` re-run keeps the historical rejection (`done` on a completed transition is a caller error), and the supported terminal recovery releases the leaked reservation idempotently without changing lifecycle state.

Duplicate completion records left behind by a pre-fix crash fail closed at both the historical gate and `done`. The supported operator path is the completion-deduplication classification mode of `apk task recover` below, which appends one committed classification of the duplicates; APK never rewrites or deletes journal records to resolve ambiguity. See ADR-0133.

A single progress note restored between block and release can be proved
by the [committed snapshot procedure](guides/restart-inspection.md#prove-a-restored-progress-note-at-completion)
after a conservative first epoch. This requires the same owner, unchanged
contract and a dedicated snapshot in the reviewed history. The original
attribution failure before the epoch remains visible.

Completion uses the shared reservation to fence the current owner. It also
checks the append-only ownership trail before appending completion evidence.
The first claim or current epoch still anchors Git attribution. A change of
owner requires a source-local release or block followed by a claim, with
matching settled operator recovery records when a recovery made the transfer.
Ordinary owner changes also require release and claim audit events. Epochs
carry attribution and must preserve the active owner. New completion
snapshots pin the baseline trail by digest. Historical Gate validates it with the
same proof. For older completion records it can derive the trail from records
through the recorded completion time. To recover an otherwise valid terminal
handoff completion from an older CLI, run `apk task gate <task-id>` with the
corrected binary while keeping the original journals or preservation receipt.
This re-proves the existing record and requires no second `done`.

For a task already in the `done` state the gate does not re-derive the candidate from live HEAD or the worktree; it re-proves the completion from the single persisted gate-eligible `completion` record. It requires exactly one `result=pass` record from an agent included in the record's completion-time snapshot with a complete subject bound to a committed Git candidate including `headSha`; the pinned commit must still be retained and be an ancestor of the current HEAD; the committed tree at the pinned commit must match the recorded baseline-aware worktree fingerprints with bookkeeping paths excluded, replaying the exclusion set persisted at capture time so that interleaved proven other-task commits inside the pinned range reproduce the recorded candidate; the replay fingerprints every candidate file class with the same material shapes as live capture — regular blobs from committed content, symlinks from their committed target bytes, and gitlink/nested-repository entries from their recorded commit — and because the committed blob is the canonical replay material, worktree-byte divergence from configured EOL conversion or clean filters fails closed through the comparison blocker instead of re-proving against smudged content, with replay never materializing files or running custom filters; every evidence-set ID must resolve to exactly one journal record bound to the same candidate that is not a completion record — verification, category, and attribution roles still require `result=pass`, while review-type records are accepted regardless of result because review acceptability is decided by the review assessment plus the completion-time snapshot decisions (exhaustion or `accept-current`); historical evidence selection is bounded by the persisted evidence set, so verification-check, evidence-category, and review records appended after completion — including legitimate same-candidate re-verifications — are never selected as proof and remain diagnostic-only, and an empty or absent evidence set fails closed as tampered or legacy/unknown according to the persisted done-time evidence-requirement marker; and the material contract pin, scope verification, and review/decision policy are evaluated against the pinned subject. Policy inputs that later activity may legitimately move are evaluated from the completion-time snapshot pinned into the completion record: the done-time registered-agent set governs gate eligibility instead of the live registry; the declared dependency set must still match the snapshot, but dependency task states are not re-read because a dependency's current lifecycle belongs to its own completion proof; only decisions that existed at done time are assessed, later decisions are diagnostics only, and reopening stays an explicit operator path; attribution approval follows the same pinning — historical selection considers only `accept-attribution` decisions whose ids the snapshot pinned and validates them against the baseline-to-pinned-completion-head history recorded in the completion subject, so a decision appended after completion is diagnostics only and post-completion HEAD movement cannot alter the historical verdict in either direction, while the live working-tree overlap check applies only to live validation; the done-time reconciliation (or its explicit absence) is authoritative, and later reconciliations are diagnostics only; and review pass and frontier usage accounting uses the usage pinned at done time instead of re-counting the live journal or worker session history. A completion record without a snapshot fails closed as legacy/unknown; a snapshot that omits its recording agent, disagrees with the live dependency declaration, or references a missing or ambiguous reconciliation id fails closed as tampered/inconsistent; and a malformed snapshot fails the whole evidence-journal read closed. Live gate evaluation is unchanged and still reads live state. Later unrelated task commits therefore cannot invalidate a completed task, and a live `changedFiles` override is ignored. A done task whose journal contains no completion record is reported as legacy/unknown and fails closed with an explicit diagnostic. Duplicated completion records, completion ownership inconsistent with the task file or the bound baseline, an unretained or rewritten (non-ancestor) pinned commit, a recorded tree that does not match the pinned commit, an inconsistent evidence set, and a persisted exclusion replay that does not reproduce the recorded candidate each fail closed with a distinct reason; the gate never synthesizes a PASS. See ADR-0129, ADR-0131, ADR-0132, ADR-0134, and ADR-0135.

For packages that ship committed `dist`, changing a compiled source file or copied `.hbs` asset adds one completion requirement: a current passing `build-current` record plus `dist/**` in the task's allowed scope. The check removes generated `dist/` before running the derived package-manager build command, then checks tracked, untracked, and ignored output. A no-op build therefore cannot pass by leaving stale committed files in place. Package-payload detection stays active if a task removes `scripts.build` or narrows package metadata while `main`, `bin`, a broad `files` glob, or the default npm payload still includes `dist`; the gate reports missing or uncertain metadata. A task that excludes or forbids `dist/**`, omits the check, or leaves generated changes uncommitted receives an actionable lint or gate blocker before `done`.

## Successful task commit hygiene

APK does not run Git itself: no `git commit`, `git add`, `git push`, or `git rm`. The workflow invariant lives in the canonical generated agent policy (`DEFAULT_AGENT_POLICY.taskRules`) so every harness receives the same rule.

A successfully completed task must not be handed back with uncommitted task-owned implementation or fix changes. Commit task-owned changes before final verify/review/gate so candidate-bound evidence refers to the committed candidate. Candidate and worktree identities are derived from the normalized task contract and Git-relevant material file entries: regular-file bytes and executable status, symlink type and stored target bytes, or the entry type for other filesystem objects. Baseline-aware discovery includes staged index paths even when the worktree matches the claim baseline, and capture fails closed when a staged scoped path differs from the worktree in content or mode; tests against one snapshot cannot approve another. Ordinary unstaged-only candidate changes remain verifiable. The recorded `headSha` is usually audit metadata. For the same-owner progress handoff in ADR-0181, a new commit requires fresh verification and review even when the final bytes match. Task state/owner/notes, APK bookkeeping, and `docs/progress.md` are lifecycle bookkeeping. A change to the task contract or any other scoped file still changes candidate identity and requires new evidence. Terminal `apk done` bookkeeping may follow as an intentional follow-up commit; the reviewed implementation candidate, terminal APK bookkeeping, and final repository cleanliness are distinct.

### Candidate and completion bookkeeping commits

The canonical lifecycle is: implementation/fix work -> candidate commit -> `apk task verify` -> independent review -> gate -> `apk done` -> completion/bookkeeping commit (only when tracked content changed). APK does not promise one task equals one Git commit: the tracked task Markdown represents task state on disk, so `apk done` may leave a lifecycle-only dirty state. Commit that lifecycle-only bookkeeping change in its own commit; it is not another implementation commit and must never amend, rebase, or squash the candidate commit, because amend changes the candidate SHA and invalidates candidate-bound evidence. Report both the implementation candidate SHA and the bookkeeping commit SHA when both exist; if a task has no task-owned changes, no commit is required. Unrelated and pre-existing dirty state stays untouched and excluded from both commits. A future design possibility (not implemented here) is an immutable tracked task contract plus runtime/untracked task-lifecycle state, which could remove the second commit; do not treat the two-commit pattern as a defect of either commit.

Commit safety rules:

- stage only files attributable to the current task; never run `git add -A` or `git add .` to absorb unrelated or pre-existing dirty state;
- leave unrelated and pre-existing dirty changes untouched and never discard, rewrite, force-push, or amend unrelated work;
- do not create an empty commit when the task has no task-owned changes;
- report the resulting commit SHA(s) in the final handoff;
- if a required commit fails (hook, conflict, missing identity, permission), surface the blocker and do not report a clean successful handoff;
- blocked, released-unfinished, canceled, or failed tasks do not require a completion commit; an explicit checkpoint commit is allowed only when policy requires it.

## Task provenance

`apk task provenance <task-id>` reconstructs a bounded end-to-end trace from the task file, claim baseline, existing run log, evidence records, worker-session metadata, and local Git state. The trace connects:

- implementation/reviewer/completion runs to registered agent, developer, platform, model, and run IDs;
- baseline HEAD, dirty-file attribution, bookkeeping exclusions, resulting commits, and changed paths;
- verification, review, dogfood, and completion evidence without retaining raw stdout/stderr;
- each APK worker run's issued/input subject to its matching output subject, activation status, status, agent, and evidence ID;
- each evidence subject to its current `current`/`stale`/`unknown` freshness, decision-time freshness when selected by completion, and later superseding evidence IDs;
- the exact completion evidence set and candidate subject used by the gate.

Human output is the default. `apk task provenance <task-id> --json` returns the same bounded structure for automation. Missing Git commits, baseline HEAD, or run-log links are reported as explicit diagnostics; they do not discard non-code task history. Task lifecycle writes are bookkeeping and do not create a false implementation revision, while changed implementation files do.

## Workflow status

`apk status` retains the repository-level mode, task counts, next task, generated-instruction drift, and latest run, and adds one bounded line for every active task. Each line exposes state, owner, risk, effective policy summary, dependency readiness, required verification progress, scope result, review freshness, evidence current/total counts, gate status and the next action. Gate blockers come directly from `evaluateTaskCompletionGate`, so missing independent review and pending/unavailable live evidence use the same reasons as `apk task gate` and `done`.

`apk status --detail` expands each active task with policy classifications/categories, dependency lists, verification counters (including stale/unknown), scope counts, review reason, evidence freshness counts, bounded gate blockers, provenance baseline/candidate/worktree/run counts, and diagnostics. It does not include raw command output or full run logs. Scope is `unavailable` when candidate comparison is unknown; low-risk review is `not-required`; task-level provenance counts task-attributed files, while repository activity remains separate. Todo tasks are evaluated with an empty implementation path set so unrelated worktree changes do not make an unclaimed task appear to have implementation scope violations.

Status and attention share a detailed projection of at most 32 non-terminal tasks, selected by state (`doing`, `review`, `blocked`, then `todo`), numeric task ID, and path. Only selected tasks receive gate/provenance evaluation. Truncation warnings report the exact total omitted and omitted actionable counts; attention carries the same warning. Counts include all parsed active and archived tasks, and next-task selection remains independent of this display budget. Diagnostic inventory reads are limited to 10,000 directory entries per active/archive directory and 1 MiB per task. A malformed or unreadable task, or an inventory limit, produces bounded diagnostics, explicitly partial counts, unknown next-task selection, and unavailable gates; healthy parsed tasks remain visible. Lifecycle commands retain strict parsing. Missing/empty task directories have no truncation warning. Missing evidence remains a gate blocker; malformed or unavailable evidence produces an unavailable gate instead of a successful result.

`apk attention [--json]` projects canonical status/gate/review/policy/resource state into a bounded, runtime-neutral view. `apk workers [--json]` uses a separate lightweight projection of the resource registry, canonical worker sessions, and task states only; it never evaluates status, gate, provenance, evidence journals, or run logs. Attention items are priority-ordered with reason, blockers, assurance status, review state, run count, budget, and next action. Worker state is semantic `ready`/`busy`/`unknown`/`unavailable` derived from declared availability/capacity/occupancy plus issued work sessions: an active APK-recorded run for an open task is `busy` with its proven task/run, an unactivated or orphaned session is `unknown` with a bounded diagnostic, a malformed session identity is `unknown`, a completed/canceled run does not hold a slot, a failure to read canonical session state fails closed to `unknown` (never `ready`), and only a resource with no conflicting canonical run/session is `ready`. Worker output exposes bounded `capabilities`, effective `occupied`, `declaredOccupied`, and `remainingSlots`. Neither command polls processes or claims live PID, terminal, or SSH state.

Generated fix-worker handoffs summarize canonical failed-worker or standalone review records bound to the current candidate. Stale records are excluded, a newer current passing review clears older failures, and fix issuance holds on missing or contradictory provenance or ambiguous ordering such as identical timestamps. `handoff.reason` and findings are bounded to the existing 320 UTF-16 code-unit limit; shortened text ends with `… [full: .agentic/evidence.jsonl; fromRunId]`. Look up the complete canonical record by `handoff.fromRunId` (also visible through task provenance); the source journal and candidate identities remain unchanged. Short single-line text is retained byte-for-byte, and supplementary Unicode characters are not split. Worker summary fallback findings use the same bound. Canonical evidence still rejects multiline text, findings longer than 320, more than 32 findings and summaries longer than 1000; this change does not make malformed sources valid. External package parsing retains its strict reason, finding and list bounds.


Attention separates three facts: `assuranceStatus` says whether independent review is satisfied (`satisfied`, `unavailable`, or `not-required`); `reviewEscalation` identifies required review whose freshness is missing, stale, or unknown; `needsHuman` requires a positive operator-only condition. Unavailable assurance alone never requests a human. Agents may arrange independent review within the available budget without routine operator confirmation; a missing review still blocks completion.

| Attention condition | needsHuman | nextAction |
| --- | --- | --- |
| Missing independent review, budget available | false | request independent review |
| Stale review, budget available | false | request independent review |
| Current changes_requested, budget available | false | run fixer, then request independent review |
| Exhausted non-passing review budget | true | explicit operator decision with `apk task decision <id>` |
| Frontier cap requiring more work, budget overrun, or explicit operator approval requirement | true | request the explicit operator policy change or approval |
| Independent review not required | false | retain the status action for the actual blocker |
| Current passing review with another non-operator blocker | false | retain the status action for that blocker |
| Unknown/unavailable evidence or worker-session history | false | inspect diagnostics and retry attention |

Structured review counts retain genuine operator blockers even when the displayed blocker list is truncated. A passing review exactly at a cap remains valid; an overrun still requires policy change. An unknown session-usage sentinel is not proof of actual budget consumption. Current grants and acceptance of the structured exhaustion condition are respected; stale decisions do not reopen the budget. Existing human `changes-required` decisions request implementation and review work, not a new approval. Attention refines its own action without changing `status --detail`, gate rules, evidence, or lifecycle.

Task 0230's disposable pre-fix fixture had a sole `Missing independent review evidence.` blocker, `needsHuman: true`, `assuranceStatus: unavailable`, `reviewEscalation: true`, and `nextAction: request independent review for 0001`. The regression matrix records actual post-fix JSON for the eight conditions above and budget/decision/truncation counterexamples. Assurance and review-escalation fields remain independent: current `changes_requested` is unavailable assurance with no freshness escalation; unknown review is unavailable assurance with escalation, yet neither alone requires an operator.


Worker task discovery reuses the bounded compatibility inspector: at most 4,096 directory entries per active/archive directory, 1,024 task files, and 256 KiB per file. Each inspected contract is read once; invalid, unreadable, or truncated inventories make readiness unknown. A session binds a task ID, not a task path. Duplicate IDs anywhere in the active/archive inventory therefore make that session ambiguous, even when both states are terminal; no active-over-archive preference is safe. Affected workers are `unknown` and omit unproven current task/run identities. Malformed sessions with no attributable resource also prevent confident readiness. A missing top-level canonical session store is an empty inventory. Once a per-task directory has been discovered, any failure to enumerate it (including concurrent disappearance) invalidates the whole session inventory; it is never silently skipped. With no declared workers, task and session inventories are not read. Every invocation obtains fresh state, with no persistent or process-wide cache. The public worker JSON still contains only `workers` and `diagnostics`.

Task 0228 operation report (Node 22.22.1, disposable Git repository with an empty baseline commit and 100 untracked contracts: 32 doing and 68 todo, empty evidence/run journals, one declared free worker; identical fixture without registry). Counts instrument real filesystem reads and Git subprocesses, plus temporary function-entry probes in a disposable compiled copy. Before is `baf9546`; after uses the lightweight projection. These are operation counts, not elapsed-time acceptance thresholds. The corrected probe preserves the custom promisified `execFile` result, and instrumented output is compared byte-for-byte with uninstrumented output. It supersedes the initial probe and its invalid 3464 task-read / 321 Git-call totals.

| Operation per `workers --json` | Before, registry | After, registry | Before, no registry | After, no registry |
| --- | ---: | ---: | ---: | ---: |
| Task-file reads/opens | 9800 | 100 | 9800 | 0 |
| Evidence-journal reads | 128 | 0 | 128 | 0 |
| Run-log reads | 33 | 0 | 33 | 0 |
| Git subprocesses | 546 | 0 | 546 | 0 |
| `summarizeStatus` calls | 1 | 0 | 1 | 0 |
| `evaluateTaskCompletionGate` calls | 32 | 0 | 32 | 0 |
| `buildTaskProvenance` calls | 32 | 0 | 32 | 0 |

The command-layer regression measures real task opens, journal reads, Git calls, and session-store enumeration on a 100-task fixture with malformed journals; it also proves freshness across independent calls. Function-entry instrumentation is temporary diagnostic code, not a production observer or cache.

## Isolated workspaces

Use [branch policy](guides/branch-policy.md) for the opt-in `off`, `warn` and `enforce` profiles. Preview `apk workspaces plan --task <task-id> --json`. Supply the resulting `--expect-plan <plan-id>` on prepare or create to detect changed input. New policy-managed work binds the named local baseline, committed task and policy before reservation. Retry from the coordinator checkout to recover the stored selection. Legacy repositories continue to use existing defaults.

`apk workspaces` is the optional safe Git worktree lifecycle for parallel top-level workers. `create` resolves one canonical primary checkout from the shared Git common store (not the first porcelain entry and not the invoking linked checkout), fails closed for bare, separate-git-dir and ambiguous layouts, and uses a contained target under the primary checkout's gitignored `.apk-workspaces/` base. Records and creation intents live in the primary `.agentic/workspaces` store; create, adoption, cleanup and intent reconciliation serialize under one common-scope workspace mutation lock; inventory and status resolve the same base, records and repository identity from primary, linked and managed checkouts. Legacy side-checkout `.apk-workspaces` data is reported read-only as `legacy-side-checkout` and is never migrated or deleted automatically. It validates task ownership, worker/resource identity, branch/ref, existing worktrees, path and marker collisions, then runs native `git worktree add -b`. When `--run` is supplied it first proves the canonical task/run/resource binding against issued `apk-worker-v1` session records: the session must exist for the exact task and run, and a supplied `--resource` must match the canonical session `resourceId`; a missing, malformed, mismatched, or unreadable session is refused before any mutation, and `--resource` requires `--run`. When `--resource` is omitted, the matched session's canonical `resourceId` is captured automatically onto the record and marker; a legacy session without resource identity yields no resource binding (nothing is invented). It writes an ownership marker into the worktree's Git administrative directory and an APK record under `.agentic/workspaces/` bound to `taskId`, optional `runId`/`resourceId`, branch, hashed `worktreeId`/`repositoryId`, baseline, and candidate revision. When the task already holds a shared task reservation, creation atomically rebinds it to the new checkout (`checkoutId`, branch, `workspaceId`) under the shared coordination lock after the native worktree add; the creator checkout is then fenced out and the workspace can claim, epoch, review, release, or complete its own task. A failure before record publication rebinds the reservation back to the creator and preserves the worktree and marker for inspection. A handoff is refused unless the invoking checkout currently owns the reservation. Legacy claims without a shared reservation are unchanged: the workspace claim creates the reservation in its own checkout. The default single-worktree workflow is unchanged when no workspace is selected.

`apk workspaces prepare --task <task-id> --owner <agent-id> [--branch <name>] [--name <dir>] [--baseline <ref>] [--json]` is the one-step coordinator path. It acquires the canonical workspace lock and the shared task coordination lock, requires an unclaimed todo task whose contract exists at the pinned commit, refuses a pinned snapshot that already contains another committed doing/review task, reserves the task, creates the canonical worktree, atomically rebinds the reservation to the new checkout, claims the task and publishes its baseline there, and prints the exact checkout path. The primary checkout may hold another uncommitted mutable task. Retry after reservation, worktree creation, rebind, record publication or claim is idempotent; a same-owner materialized creation intent is finalized from its surviving registered worktree, while an unreadable, unregistered or foreign-owned surviving path fails closed and never creates a duplicate.

The canonical resolver proves the relationship between the invoking checkout, its Git directory, the shared common directory, the primary candidate and the native registration set; a separate-git-dir administrative directory cannot be canonical. One base-containment gate rejects a lexical base outside the repository, symlinked/junction ancestors and a resolved base outside the repository, and is used by create, prepare, adopt, cleanup, status, inventory and intent reconciliation. Adoption and cleanup revalidate under the lock and immediately before destructive work; outside intents are preserved. See ADR-0121.

Prepare resume validates an existing record or intent against the canonical repository identity, base containment, exact path, worktree identity, live registration, branch, administration and ownership marker before acquiring a reservation or rebinding; copied or foreign records fail closed without changing either repository. See ADR-0123.

`apk workspaces list|status` reports a bounded state (`active`/`missing`/`unregistered`/`foreign`/`unsafe`/`unknown`/`ambiguous`) plus a cleanup/merge/human next action without exposing broad absolute paths. `apk workspaces cleanup <id>` is a dry-run preview by default and requires `--apply`; cleanup proves the record, ownership marker (including `runId`/`resourceId`), Git registration, registered branch (detached is refused), contained real path, worktree identity/hash, repository identity, task/run binding, the canonical session resource binding (the record `resourceId` must still equal the session `resourceId`), and a clean (no unmerged) Git state all agree. A bound run is `active` only while its task is open; a done/canceled task makes the activation historical, and unreadable/malformed/mismatched session state fails closed to `unknown`. It refuses the repository root, path escape, foreign/user or unmarked worktrees, dirty/unmerged work, open active runs, unknown lifecycle state, and ambiguous metadata, removing stale metadata only when Git has no registration. `apk status` surfaces bounded non-safe workspace diagnostics and `apk task provenance` lists bounded workspace bindings. APK starts no PTY, SSH, multiplexer, process supervisor, scheduler, automatic merge, or remote executor; an external runtime may open an APK-managed worktree path as a cwd.

`apk workspaces preserve <id> [--apply] [--json]` is a non-destructive lifecycle checkpoint. The default previews file paths, byte counts and hashes. Apply writes a content-addressed virtual-source receipt to the canonical Git common directory without modifying a source journal or deleting any workspace. It rejects incomplete/ambiguous data and unsettled verification. A published receipt is admitted by lifecycle readers as an immutable, read-only historical source: evidence, independent baseline/epoch chains, recoveries, reconciliations, agent/run records, verification runs and guardian receipts retain their original bytes, per-file SHA-256, and source binding. The reader validates protocol, containment, owner-private storage, content address, per-file size and digest, and total bounds; a malformed receipt makes lifecycle discovery incomplete and the historical Gate fails closed instead of ignoring it. Guardian receipts in a preserved source are diagnostics only and never authorize signals. Receipts do not travel with a Git push and never authorize cleanup. Ordinary cleanup publishes the same receipt immediately before exact native removal under the common task lock, so a completed linked workspace remains historically provable afterward. Keep the source workspace, and do not bypass an existing cleanup refusal.

List/status and cleanup preview use the same eligibility assessment for the same checkout snapshot and default cleanup target. Inventory reuses one command-local snapshot of branch tips, the default target and reservation context; that snapshot is never reused by apply. An explicit cleanup target can change the ancestry verdict. A clean structural registration alone is not enough: reservation ownership, unsettled verification, candidate and branch retention, native Git locks, the independent content inventory, and lifecycle preservation feasibility can still hold cleanup. Inventory does not run the preservation parser, so a workspace that still holds lifecycle state is rendered explicitly **unverified** rather than safe; preview and apply validate the same preservation read, and apply repeats the assessment under the workspace mutation lock before exact Git removal. It never forces deletion.

The complete content inventory still rejects non-lifecycle ignored artifacts such as build output, `node_modules`, `.next`, unrelated `tmp` content, symlinks and nested repositories. Only exact APK-owned lifecycle files and known APK lifecycle directories are excluded from that structural dirty check. `agents`/`runs` and the journals are validated and preserved immediately before removal. `reviews`, `sessions`, `perf`, `task-locks` and `verify` are transient coordination/observation state: they are removed with the checkout but are never treated as completion evidence (review evidence lives in the evidence journal). Unknown files under `.agentic` and an untracked `.agentic/config.json` still hold cleanup. This is not a general force-cleanup and does not treat ignored content as safe by category.

Workspace removal is fenced with lifecycle writers for the same logical task. Verification admission, its terminal publication, completion, claim/epoch and operator recovery take the shared per-task coordination lock; cleanup holds that lock across preservation, final revalidation and native removal. The lock order is workspace mutation lock, then shared task lock, then checkout-local append/task lock. A verification admitted before cleanup is visible as an unsettled run and refuses removal; admission that starts after cleanup has the lock either observes the removal and fails closed, or completes before removal begins. Concurrent append and completion cannot slip into the removal window for supported APK commands. Independent workspaces and tasks remain unserialized. External programs that write directly into `.agentic` or mutate Git without APK coordination are outside this fence; APK cannot promise containment against such writers and refuses to infer their state.

Exact worktree removal additionally requires settlement proof beyond a structurally clean worktree. Preview is read-only and binds the requested id to the record filename, embedded id, schema, marker and native registration. Apply requires an authoritative terminal task lifecycle in the target checkout, retention of the recorded candidate commit, and reachability of both the candidate and the actual managed branch tip from a frozen named local target branch (`--target`, defaulting to the primary checkout's current branch). A clean worktree alone, a terminal task alone, a detached HEAD, a stale remote-tracking ref, or a branch that is merely ahead of its creation point is never disposal authority. Complete status is read with explicit `--untracked-files=all --ignored=matching` flags and cross-checked against an bounded independent filesystem inventory, so configuration-hidden untracked files, ignored nested repositories, symlinks, unreadable paths and in-flight Git operations hold the cleanup. The exact native removal is re-verified immediately before it; APK never runs a global prune, deletes a branch, or unlinks unrelated metadata, and it distinguishes failure before native removal from an uncertain partial success afterwards. Stale metadata retirement is a separate, narrowly bound path that preserves all unrelated records and Git administration byte-for-byte. Both stale-metadata retirement and full removal release the workspace branch reservation with an owner-fenced common-store operation, so cleanup from a linked or primary checkout cannot leave a wedged branch reservation.

`apk workspaces inventory [--json] [--paths]` is a read-only view of the native Git common store. It resolves the primary worktree and common directory separately from the invoking cwd, parses `git worktree list --porcelain -z` with NUL-delimited fields (preserving paths with whitespace or newlines, and falling back explicitly to a line parser with a diagnostic when unsupported Git lacks NUL porcelain), and joins exact APK records, marker/admin proof and creation intents. It reports primary, proved managed, unmanaged internal and external, stale/prunable, locked, detached, damaged and ambiguous registrations with bounded HEAD or branch observations and an explicit binding confidence. A matching name, branch or commit never proves ownership; an independent clone with the same SHA has a different common directory and is a separate input. Absolute local paths are disclosed only with `--paths`; discovery never reads untrusted external checkout configuration to launch code and makes no file, ref, index, lock or Git-registration changes. Status and task provenance surface only proved ownership, while locked, missing, damaged and empty inventories remain distinguishable.

Inventory includes a read-only `capacity` summary. Count the primary and all live non-bare, non-prunable Git registrations, including unmanaged and locked ones. The warning begins at 28 of 32. At 32 no new slot remains. Above 32 only count-reducing workflows have the higher recovery ceiling of 128. Above 128, reduce registrations through their owning workflows first. Incomplete or conflicting observations give `remaining: null`. Managed records and proved registrations are separate counts. Neither proves that a checkout can be removed.

When capacity blocks work, an authorized agent can invoke
[batch recovery](guides/restart-inspection.md#recover-capacity-in-one-batch).
A single invocation aims to recover eight free slots using independent
retention proofs for older completed workspaces. Age orders candidates.
The same preservation, integration and native admission checks still
apply. The optional Linux check covers completed verification from a
proven earlier local boot under ADR-0182.

A pending removal serializes other cleanup requests. Its state appears as `pendingCleanup`. An unreadable intent or an unverifiable native attempt needs inspection. Independent publication still requires its own checks. Inspect `apk workspaces list` and use `apk workspaces cleanup <id>` for a current dry run. Inventory never grants permission or replays a removal.

Parallel mutable work is serialized by one shared per-task coordination lock in the Git common administration. `claim`, every ownership transition, `done`, `epoch`, operator recovery, and adoption acquire the same shared lock. The shared lock is always acquired first; no operation acquires it while holding the reservation or a checkout-local task lock. Inside it, `claim` acquires the reservation before the checkout-local lock, recovery holds the checkout-local lock while it releases or rebinds the reservation, and adoption mutates the reservation under the shared lock. `claim`, recovery-to-owner, and adoption acquire the reservation inside the shared lock. `claim` binds task, owner and checkout identity; a different owner or checkout in the same common store is refused, while a distinct clone is a separate coordination domain. Managed creation also reserves the exact branch and verifies the task reservation owner. Worker-run binding proves canonical role and owner together with task/run/resource, so a session issued to a different role, owner or location cannot authorize a workspace. Reserved state survives interruption and is released only by its owner; ownership is never inferred from names, branches or equal commits. These are cooperative APK contracts, not OS-enforced confinement of external writers.

`apk workspaces adopt <id>` is an explicit, operator-authorized path for existing in-base worktrees. Preview is read-only and reports the exact registration, administration directory, common identity, branch, observed HEAD, owner, claim baseline and reservation facts. Apply requires a SHA-256 authorization digest computed independently by an operator over that canonical fact set; a mismatch, a different owner, a detached/locked/prunable/damaged or unregistered target, an external or independent clone, a changed HEAD, an uncertain marker, or a conflicting reservation all fail closed. Registration writes an exclusive ownership marker and record without touching Git refs, branches, checkout content or prior journals; a failed write removes only the just-written marker and leaves the prior state intact. An adopted workspace stays cleanup-ineligible until the normal terminal lifecycle and integration proof are separately established. No candidate, approval or review history is inferred.

## APK operational ignore contract

`apk init` and `apk adopt` establish the canonical APK-owned operational/generated ignore rules in `.gitignore`. The rules cover only APK runtime state, the repository-local agent scratch area, and generated reports: `.tasks/.apk.lock`, `.agentic/agents.jsonl`, `.agentic/runs.jsonl`, `.agentic/agents/*` (with `!.agentic/agents/.gitkeep`), `.agentic/runs/*` (with `!.agentic/runs/.gitkeep`), `.agentic/evidence.jsonl`, `.agentic/task-baselines.jsonl`, `.agentic/evidence.append.lock`, `.agentic/reviews/*`, `.agentic/sessions/*`, `.agentic/workspaces/*`, `.apk-workspaces/`, `/tmp/apk/`, `docs/audit-report.md`, and `docs/project-map.md`. They never include the host repository's own build output, environment files, or package-manager artifacts.

`/tmp/apk/` is the canonical repository-local scratch area for agent research, reproducers, temporary scripts, and working notes. It is rooted at the current worktree, is not the operating-system temp directory, and is not a file sandbox. `apk init` creates the directory when absent and `apk adopt --preview` reports the additive directory change; repeated init/adopt is a no-op. Existing scratch content is preserved and never cleaned automatically. A symlinked or non-directory `tmp` or `tmp/apk` path is reported and left unchanged instead of being followed outside the worktree. Ignored scratch is not task-attributable scope, evidence, or a durable handoff location; required reports, evidence, and final artifacts must remain outside it. Tools that genuinely require operating-system temp may still use it.

The update is additive, idempotent, deterministic, and byte-preserving: existing content, comments, ordering, and line endings are retained and only missing entries are appended (with the file's dominant EOL). A missing `.gitignore` is created. `.apk-workspaces/` is the only canonical workspace base; `.apk-worktrees/` is never generated.

Adding ignore rules cannot untrack files Git already tracks. After writing, init/adopt run a read-only `git ls-files` query over the APK-owned operational paths (excluding intentional `.gitkeep` files) and surface a bounded warning when tracked runtime state remains, naming representative paths and suggesting a manual `git rm --cached` decision. APK never runs `git rm --cached`, never deletes files, and never mutates the index; the repository is not reported as fully hygiene-clean while such paths remain tracked.

## CLI work loop

`pnpm exec apk work <task-id> --owner <agent-id> --target <agent>` connects the existing task workflow:

- validates the owner is registered;
- validates the target, selected context, configured resource binding, applicable budgets and projected package before claiming a todo task. Auto-claim checks the prior baseline or epoch pin on released tasks and rechecks the material contract while holding the task lock. The sentinel `none` cannot act as an owner. Worker and dogfood actors must fit the 120-unit evidence identity limit. Dogfood validates its own inputs and destination before auto-claim as well
- continues an existing claim subject to the role and ownership rules
- renders the task prompt;
- persists every issued package and metadata through a private temporary directory followed by an atomic rename to `.agentic/sessions/work/<task-id>/<run-id>/`; an existing run ID is an explicit collision and is never deleted or overwritten; the run is accepted only after the final `activation.json` marker is written; `--write-session` additionally writes `prompt.md`;
- omitting `--role` resolves the next role from the current canonical gate projection: current failed review -> `fix`, missing/stale/failed canonical verification -> `verify`, missing independent review -> `review`, otherwise no worker role; an implementation owner receives an actionable independent-review command instead of a silent fallback;
- `--json` exposes the exact serialized package, run ID, session paths, next role/action, and same-worktree warnings; a newly issued review reports `pending review result` and conditional PASS/fix guidance. `--resource <worker-id>` binds a validated executable resource ID into package and session provenance;
- prints next commands for `pnpm exec apk task verify`, `pnpm exec apk review`, and `pnpm exec apk done`.

It does not launch external AI agents.

### Interrupted worker issuance

A claim can survive a failed command. Inspect `apk task provenance <task-id> --json` in the issuing checkout. Check the task owner, exact run ID, activation status and any terminal evidence. The CLI issues packages without launching a worker. A work log entry or package directory alone gives no authorization to submit a result.

* If activation is absent, correct the reported problem and retry `apk work` in the original checkout with the same owner, target, level, resource selection and explicit role. For a failed auto-claim use `--role implement`. Automatic role selection on a doing task may select verification. Retry creates a fresh run bound to the current candidate. It leaves earlier inactive directories untouched and retains the existing claim.
* If activation succeeded but the command failed or the response was lost, use the existing run and its package. Read `.agentic/sessions/work/<task-id>/<run-id>/package.json` and submit the result against that run. A retry for the same unfinished assignment and candidate can report an active run or exhausted budget. It does not authorize a second run. Review retries use the original reviewer. If an unfinished run survived release of the task, explicitly reclaim the unchanged task with its original owner before submitting the existing result. Check provenance before retrying result submission.
* For an unreadable marker, conflicting identity, failed hash check, changed owner or uncertain outcome, preserve the files and resolve the reported inconsistency before continuing. Never delete or fabricate activation, claim or review metadata to obtain another run. The automatic retry procedure covers absent activation and intact existing sessions. Corrupt historical metadata requires separate investigation.

Activation uses a private file in the run directory. APK writes and syncs the bytes before linking the final name exclusively. A filesystem without hard-link support will refuse publication. A process interruption can leave a staging name or an inactive directory. Neither is an activation. The original marker remains authoritative if cleanup of the temporary name fails. These guarantees cover process interruption on cooperating local filesystems. They do not guarantee durability against arbitrary hardware or filesystem failure.

## Model-agnostic worker handoff

`src/core/work/contract.ts` defines the shared `apk-worker-v1` boundary for any coding harness. `createWorkerPackage` supplies task identity, selected context, constraints, acceptance and verification requirements, output/evidence expectations, role, and issued/input provenance. The allowed roles are `implement`, `review`, `fix`, and `verify`; vendor or harness identity stays outside the role field. Issued package metadata binds protocol, task, run, owner, target, role, issued time, issued subject, worktree identity, comparison status, and a package hash. Result submission loads that immutable record; mutable implement/fix runs recapture and store their output subject, while review results must match the issued/current subject.

`parseWorkerPackage`/`serializeWorkerPackage` and `parseWorkerResult`/`serializeWorkerResult` provide bounded JSON-compatible round trips. A worker result includes `taskId`, `role`, `runId`, `status`, optional `commitIds`, `diffId`, evidence references, review findings, provenance identities, and a reason. Failed or `changes_requested` results require a reason. The contract is core-only and has no Codex, OpenCode, Claude, or other vendor SDK dependency.

The optional resource registry defines distinct model, harness, and executable worker records. `resourceId` is an opaque validated worker identity carried in issued package/session provenance; it does not replace owner, target, role, task, run, candidate, or review identity. Legacy configurations and sessions without a registry or resource ID remain valid.

Execution routing is a separate projection over task policy and the registry. `executionProfile` defaults compatibly to `constrained` when absent, while `defaultMode` retains project-mode semantics. `apk execution explain` is read-only and reports deterministic, worker, wait, or needs-human routes; it never substitutes for verification, review evidence, or the completion gate.

Task policy exposes canonical assurance as `none`, `self-check`, `fresh-context`, `independent`, or `diverse`, plus stable trigger IDs and bounded review/frontier budgets. Existing `lightweight` and `independent` review fields remain in the compatibility projection. Critical risk is parsed explicitly; minimum assurance is monotonic, so classifications and triggers can raise but never lower it. Gate review freshness, separate reviewer identity, candidate binding, and append-only evidence remain unchanged.

Review worker packages reference the exact prepared review session (`reviewRunId`, reviewer, baseline/HEAD, candidate, worktree, and changed files) with `origin=worker`; standalone prepared reviews use `origin=standalone`. Review issuance transitions `doing` to `review`, recaptures the candidate, and writes the activation marker only after the subject remains unchanged; transition or confirmation failures leave the persisted run inactive. `recordTaskReview` requires the active worker session for worker-origin reviews but keeps standalone review independent of worker sessions. Review results map through `recordTaskReview`; APK never appends a worker-created review PASS from the current candidate. A review run is stale when its prepared subject no longer matches the current candidate.

Worker implement/fix/verify records are orchestration/provenance only and are always non-gating. A result for any worker run must reference a safe compact run ID and a completed activation marker. Issuing an independent review package transitions `doing` to `review` only after reviewer, candidate, and canonical-verification preconditions pass; failed issuance does not leave an active result behind. A worker `verify` result does not advance to review until current check-specific canonical verification evidence exists. Only canonical verification and prepared independent-review evidence can satisfy completion policy. Gate trust requires both `gateEligible=true` and a currently registered local agent; the flag alone is not authentication.

`Parallel: true` means tasks are semantically parallelizable. Concurrent mutable tasks in one working tree are unsafe for baseline attribution; the claim guard requires the current task to be released before another mutable claim, while coordinator-prepared managed worktrees remain the supported parallel workflow. Issued worker metadata records a hashed worktree location and `apk work` warns only for another successfully activated, unsettled mutable run in the same location; failed/unactivated sessions remain diagnostic history without becoming permanent concurrency blockers. APK does not silently exclude another task's files or claim certain attribution.

The work loop selects a role independently of the target; the independent-review command keeps reviewer ownership separate:

```bash
pnpm exec apk work 0072 --owner codex-a --target codex --role implement
pnpm exec apk review 0072 --reviewer review-a --prompt
```

Exporter templates add shared contract guidance to Codex and OpenCode outputs. Run identity and task provenance remain the APK workflow's responsibility, so implementation and independent review can use different harnesses without losing continuity.

## Optional project grill

APK ships `apk-project-grill`, an optional, manually invoked instruction asset packaged at
`dist/core/templates/skills/apk-project-grill/SKILL.md.hbs`. It is a repository-grounded design
checkpoint for a whole project, the current milestone, or one bounded subsystem/topic, usable at
project start and re-runnable as a periodic checkpoint after a milestone or material change.

It resolves the requested scope, reads canonical project truth with bounded context (using
existing `apk status`, `apk tasks`, `apk task deps`, `apk context`, and `apk suggest-context`
rather than a new scanner), and asks one high-value question at a time instead of dumping a
questionnaire. Every non-trivial question carries compact decision context first: what repository
evidence already establishes, what material ambiguity remains, and why the answer changes the
decision or contract; a terse/caveman presentation may shorten that wording but must not suppress
it. It challenges stale or inconsistent assumptions while labeling every point as
evidence, inference, hypothesis, or human preference, and it distinguishes intentional evolution
and validated learning from accidental drift. It writes nothing before explicit human approval of
a concrete proposal; approved decisions go to discovered canonical owners, never a parallel
`PROJECT_GRILL.md` or session store. Approved future ideas become backlog cards with an immutable
`Backlog-Id`; approved executable work uses fresh canonical task IDs, and promotion is the explicit
conversion between them, without rewriting completed history. It never implements product code, auto-activates, or becomes a
mandatory stage or gate. It is distinct from task grill (one task before implementation),
task-split (decomposition), prototype (a bounded experiment), and the milestone semantic audit
(cross-contract consistency of completed tasks); none requires another.

## Optional task-grill clarification

APK ships one optional, manually invoked instruction asset, `apk-task-grill`, for clarifying a
single existing task before implementation. It is plain Markdown packaged at
`dist/core/templates/skills/apk-task-grill/SKILL.md.hbs`; there is no `apk task grill` command.

- Planning creates, splits, and orders work.
- Task grill resolves material uncertainty in one bounded task contract before implementation.
- The work loop (`apk work`) implements that contract.
- Review verifies the implementation against that contract.

Task grill runs only on an explicit human request naming a task. It uses existing context
interfaces (`apk context`, the task Context files, `apk task deps`, and optional
`apk suggest-context`), asks only materially unresolved questions, and writes nothing until it
presents a bounded proposal and the human explicitly approves it. Each non-trivial question states
the established repository fact, the remaining ambiguity, and the downstream consequence before
the single question, and terse/caveman presentation may compress wording but not remove that
context. It never edits runtime/product
code, never produces a worker role, review result, verification evidence, or completion
certificate, and introduces no lifecycle state or completion requirement. An ordinary task
proceeds through claim/work/verify/review/gate/done without it.

## Optional task-author planning

APK ships `apk-task-author`, an optional, manually invoked portable instruction asset packaged at
`dist/core/templates/skills/apk-task-author/SKILL.md.hbs`. It is for a planning agent that can
read repository files and invoke the repository-local `apkit` CLI through a terminal, including
Hermes-class agents without requiring a Hermes runtime or provider integration.

Task author establishes bounded project, architecture, roadmap, context, and task-graph truth;
checks active and relevant archived tasks for duplicates or material overlap; asks one material
clarification at a time; and previews the complete contract before any write. The preview covers
the outcome, type/template, mode, lane, risk, scope, context, allowed/forbidden paths,
dependencies, steps, acceptance, structured verification, correctness assumptions/invariants,
evidence, review questions, counterexamples, docs updates, and notes as applicable.

The human must explicitly approve that concrete preview before the skill calls canonical
`apkit task create`; it never allocates IDs or writes `.tasks/<id>-<slug>.md` directly. After
creation it runs `apkit lint --json`, inspects `apkit task deps <new-id>`, reports the actual ID
and path, and stops. It does not claim or implement the task, issue a worker package, run
verification or review, fabricate evidence, pass a gate, or mark work done. Large requests are
handed to `apk-task-split` instead of being hidden in a giant catch-all task. Completed history
remains immutable and defects become fresh corrective tasks.

## Project-local packaged skills

APK keeps optional skill source in the packaged `SKILL.md.hbs` assets, but a standards-based
harness needs a literal project-local `SKILL.md`. Use `apkit skills list` to discover the package
registry or `apkit skills show <skill>` to inspect one without writing. Materialization is generic
for every packaged APK skill:

```bash
pnpm exec apkit skills materialize apk-task-author
pnpm exec apkit skills materialize apk-task-author --apply
```

The first command previews the canonical source, `.agents/skills/apk-task-author/SKILL.md`
destination, and create/update/no-op/conflict status. `--apply` is the explicit write path and is
idempotent; a differing project-local file is preserved and requires `--force` for replacement
after review. Rendered output is a literal `SKILL.md` with no unresolved template syntax. On Unix,
APK uses descriptor-relative traversal with no-follow flags when Node exposes it. Windows and
other platforms without that API use a bounded fallback that rejects detectable pre-existing
redirects, validates the canonical parent immediately before mutation, creates exclusively, and
updates through a same-parent temporary file. Node core cannot prevent hostile concurrent namespace
replacement in that fallback. APK does not materialize from `init`/`adopt`, alter ignore rules,
install provider-global skills, or change Hermes trust/configuration. The repository decides
whether its generated project-local file is committed or ignored, while the packaged asset remains
APK's source of truth.

## Optional task-split decomposition

APK ships `apk-task-split`, an optional, manually invoked instruction asset packaged at
`dist/core/templates/skills/apk-task-split/SKILL.md.hbs`. It turns an explicitly named large
task, spec/design input, approved grill output, or planning target into a proposed set of small
executable tasks, preferring tracer-bullet vertical slices with observable outcomes over
horizontal DB/API/tests fragments.

It inspects existing task/dependency/context truth first, previews each slice's outcome, paths,
bounded context, acceptance/verification/evidence and a dependency DAG, and writes nothing before
explicit human approval of the structural proposal. Approved creation uses canonical task ID
allocation and graph validation; symbolic preview edges resolve to real IDs, parent ownership and
historical evidence are preserved, and no parent is auto-canceled, reopened, or claimed. It adds
no CLI, orchestration runtime, state machine, or automatic decomposition, and stops before
implementation. It is distinct from task grill (clarifies one task) and from the milestone
semantic audit (analyses completed contracts).

## Optional prototype experiments

APK ships `apk-prototype`, an optional, manually invoked instruction asset packaged at
`dist/core/templates/skills/apk-prototype/SKILL.md.hbs`. It runs one small, explicitly authorized,
bounded throwaway experiment for a feasibility question. It checks repository truth first, states
the question, observation, finite time/cost/context and temporary-path bounds and stop conditions,
keeps the experiment isolated, and reports observations and supported/refuted hypotheses separately
from production design and unknowns.

It never promotes prototype code, changes root dependencies/config, runs live migrations/workers,
or becomes production verification or gate evidence. Cleanup touches only proven experiment-owned
artifacts and preserves foreign/pre-existing work. Durable architecture/docs/task changes require
an explicit human-approved canonical proposal; production work follows its own ordinary
task/verification. It adds no CLI, runtime, state store, or mandatory spike.

## Optional milestone semantic audit

APK also ships `apk-milestone-semantic-audit`, an optional, manually invoked instruction asset
packaged at `dist/core/templates/skills/apk-milestone-semantic-audit/SKILL.md.hbs`. It audits
cross-contract semantic consistency across a finite set of completed tasks or a completed
milestone portion, after or during a milestone.

It resolves a visible completed-task selection (explicit IDs/range or a Git-ref-bounded
milestone), inspects only bounded context, and returns bounded findings with references,
concrete counterexamples, confidence, coverage, and proposed corrective contracts. It writes
nothing until a concrete proposal is explicitly approved; approval creates fresh tasks through
the normal graph/ownership rules. It never rewrites historical contracts or evidence, reopens
completed work, fixes product code, or adds a mandatory gate, worker role, lifecycle state, or
evidence schema. It is distinct from task grill (which clarifies one task before implementation)
and from per-task review (which remains authoritative for its own contract).

## Task archiving

Completed tasks can be archived to reduce noise in the active task list.

```bash
pnpm exec apk task archive 0001 --preview
pnpm exec apk task archive 0001 --apply
pnpm exec apk task archive --all --preview
pnpm exec apk task archive --all --apply
```

Archive rules:

- Tasks in `done` or `canceled` state can be archived; terminal state is preserved byte-for-byte.
- Archived tasks are moved to `.tasks/archive/`.
- In Git worktrees, preview and apply reject destinations excluded by effective Git ignore rules, including nested `.gitignore`, `.git/info/exclude`, and configured global excludes. Each blocker names the destination and matching rule; `--all` skips blocked plans. Apply checks again under the task lock before each move and rolls back earlier moves on a later failure. Git inspection errors block moves; an unavailable Git executable is not proof of a non-Git directory.
- Repair the reported ignore rule manually, ensuring ignored parent directories are also unignored, then rerun preview. APK never changes ignore rules, force-adds files, or stages the move. After a safe move, the operator must stage and commit the archive for clone portability. Existing tracked archives remain tracked despite an ignore rule; lint still warns because new archives at that destination would be omitted.
- `apk lint` emits advisory `archive-destination-ignored` findings for terminal destinations and existing archive contracts, or `archive-git-inspection-failed` when safety cannot be inspected. A confirmed non-Git directory retains filesystem-only archival; no Git portability is claimed. Checks are bounded to 4096 destinations / 1 MiB input per batch, 4 MiB subprocess output, and five seconds per Git command. External changes after the final check cannot be made atomic with a filesystem move; the task lock coordinates APK mutations, not external Git/config writers.
- `pnpm exec apk tasks` default output shows only active top-level tasks (excludes archive).
- `pnpm exec apk tasks --all` includes both active and archived tasks.
- Dependency resolution treats archived done tasks as completed prerequisites.
- `pnpm exec apk next-task` considers archived done tasks when checking `Depends on`.
- `pnpm exec apk task deps` marks archived prerequisites and dependents with `(archived)` tag.
- `pnpm exec apk task create` includes archived tasks in the id sequence.
- Archived tasks cannot be overwritten; an existing archive path is a preview blocker and is skipped by `--all` with its exact destination.
- `--preview` is read-only and reports each exact source/destination path, terminal state, ID-based dependents, and bounded literal path references. `--apply` is explicit; omitting it keeps the compatible apply behavior for a single task or `--all`.
- Literal references to the current `.tasks/<file>.md` path block a single-task move and are skipped by `--all`, with the source path and line reported. The scan includes tracked and non-ignored untracked working-tree files, plus active task files when no Git repository is available. Modified and untracked files are read from their actual working-tree bytes. Files are streamed in 64 KiB chunks with lookahead across chunk and binary boundaries, both `/` and `\` path separators, and line numbers for the last file as well as the first. Invalid UTF-8 and binary files are searched as raw bytes so a literal cannot be hidden in them.
- The streaming scan has explicit ceilings: 65,536 files, 8 MiB of path bytes, 16,384 directories and 64 levels in a non-Git fallback, 512 MiB of aggregate file bytes, 256 reported matches, and 120 seconds. Archive preflight task-card reads are bounded to 1 MiB per card, 64 MiB aggregate card bytes and 65,536 cards within the shared 120-second operation budget, and use non-blocking, no-follow reads after an lstat regular-file check, so oversized cards, FIFOs, exhausted budgets and first-card read failures fail with safe-retry guidance instead of unbounded reads or blocking opens. Verified eligibility reads enforce the same 1 MiB card bound, every parsed active and archived card is bound to its verified scanned bytes, discovered task-card paths are bound to the scanned inventory (including intentionally excluded archive-collision paths), and multiple active files sharing one task id are rejected before reference expansion or mutation. Shared parser diagnostics are bounded, and apply compares plans field-by-field without serializing one expanded array; when revalidation throws before returning a plan, bounded preview diagnostics and known reference locations are retained. Preview and apply share one operation deadline, including the post-scan destination checks, instead of granting each inspection a fresh budget. A target card's references to its own current path are excluded before the match ceiling is counted. Identical file content shares one search result only within the same task-search input and after its own bytes and file identity were checked; at most 4,096 results are cached, and a file with self-matches is not cached so an identical file elsewhere still reports its references. When more matches exist than the ceiling, the earliest 256 known locations across all needles are retained while the scan is marked incomplete. A partial, unreadable, missing, changed or exhausted scan reports an incomplete scan with files, bytes, current path and safe-retry guidance, propagates final scan blockers to every plan and retains bounded known reference locations from both scans, and blocks every candidate without moving files or omitting known references.
- Preview and `--all` apply report periodic scan progress on stderr (every 64 MiB of bytes or 1,024 files) as files, bytes and repeated inputs. An incomplete preview prints `Literal references: incomplete` instead of claiming there are no references.
- ID-based `Depends on` references are safe across the move and remain resolvable from `.tasks/archive/`. `--all` computes one deterministic preview and applies only unblocked terminal moves, so it never partially guesses through a literal reference.

Before choosing `--all`, inspect the preview and its skipped reasons. Apply binds each candidate's parsed state to the same identity- and digest-verified source bytes that are scanned, so a parser/scan race cannot archive a nonterminal card. It scans file content for its preview and final revalidation, then for each moved task revalidates the repository inventory including Git-ignored task cards, metadata witness, Git index, destination ignore rules and exact source bytes without rereading every file in the repository. Those final source and ignore checks run after the metadata walk and immediately before the move, including deadline checks inside the move helper before linking and after post-move verification; preflight read and parse failures preserve safe-retry guidance, and preview failures wrap with the same guidance. Before linking and again before unlinking, both linked paths are verified as the same regular-file identity with the expected bytes; cleanup re-verifies both names with matching fingerprints and link counts and removes a newly created link only while the other name still preserves the original material or still shares the created link; failed verification preserves the surviving material, and a post-unlink verification error is recorded for verified recovery instead of abandoning an archived card outside rollback. The destination must be a regular file with the source's identity and expected bytes before its path is accepted into the snapshot. Shared-inode aliases refreshed by the verified move are tracked only when their identity and content still agree. The completed batch is validated again after the long validation work, including card inventory, metadata, Git index, ignore rules and moved destinations in both directions, using forward and reverse metadata witnesses plus two final content-verification passes and closing destination, inventory and ignore checks so edits to earlier-sorted files, late cards, removed destinations or replaced destinations during the walk are detected. Partial known reference locations, including matches in retained overlap bytes or read before the EOF probe, are published before an interrupted read fails the scan. The batch work therefore does not add one full content scan per moved task; per-move metadata and Git checks remain proportional to the moved tasks. Apply rolls back earlier moves if a later check or move fails, but only after verifying that each archived file still matches the moved identity and bytes; a changed, replaced or missing destination is preserved for recovery instead of being copied back over the active task path. Dependencies resolve by ID across the archive, but explicit `.tasks/<file>.md` context paths do not relocate themselves. Retain those referenced completed contracts at their current paths; archive the remaining eligible tasks individually.

Completed-task provenance retains the historical contract path only when bounded Git evidence proves one single-parent canonical archive move, byte-identical terminal content, removal of the original path, unchanged current archive bytes, and unchanged task identity/owner. Mutation/restore, copies, and ambiguous moves fail closed. The archive move itself remains separately attributable maintenance work; it is not absorbed into the earlier task's completion proof.

Keep archived contracts byte-identical so lifecycle history and old acceptance criteria remain intact. Update affected current documentation links, then run `apk lint --json`, `apk task deps <active-task-id>`, and `node scripts/check-docs-consistency.mjs`. The docs checker covers only its listed documentation sources; inspect other affected links separately. Archive maintenance belongs to its own scoped task, outside a frozen release candidate: moving files changes the candidate and makes existing evidence stale.


## Upgrade compatibility

Pinned-tag upgrades, legacy config/task-contract migrations, and unpinned external installations are distinct procedures. Use `apk doctor` and `apk adopt --preview` for bounded compatibility facts, preserve task bytes and evidence, and follow the [safe upgrade acceptance](delivery/downstream-upgrade-acceptance.md) instead of adding a migration engine or rewriting history. Unavailable private repositories remain explicitly unverified.

The W2 orchestration pin in [orchestration-pin.md](releases/orchestration-pin.md) freezes reviewed source SHA `773b69aee32ba1882299dcc8db797da3dbfa6eaa` for Orchestrator as a full 40-character `github:` SHA specifier, not a new tag. Cold install resolves the codeload tarball and integrity; installed aliases expose packaged `dist` matching the committed tree. Orchestrator's historical tag-pin reader rejects the SHA form until Task 0248 adds a separately versioned consumer adapter preserving the old reader; rollback remains `github:HaidaDaniel/AgenticProjectKit#v0.6.6` (peel `51019449393cf337a1e673926853df79176ae186`). No tag, publication or consumer edit is part of 0393.

## Read-only task compatibility

`apk adopt --preview` and `apk lint` use one bounded canonical-parser inspection of active and archived contracts. Their reports distinguish supported legacy verification headings from invalid metadata or sections, enumerate inspected parser issues, and disclose unreadable/not-inspected files and incomplete coverage. They preserve existing tasks and local evidence; no lifecycle alias or automatic history migration is introduced. Follow the [manual compatibility repair sequence](adoption-flow.md#task-compatibility-and-manual-repair) for explicit semantic decisions, scoped edits, and independent provenance revalidation. A config schema-marker update cannot repair an incompatible task contract.


## Operational artifacts already tracked by Git

Doctor and init/adopt share bounded index inspection for APK operational files and generated reports. Reports distinguish agent/run records, evidence/baselines/reviews/sessions, generated docs, and other operational paths. Counts exclude `.gitkeep` and untracked ignored files; sizes are indexed blob bytes, with symlink link text counted without following targets. Incomplete, unavailable and non-Git outcomes are explicit and never reported as clean zero. These are advisory diagnostics and do not change task gates or evidence trust. See [tracked operational artifacts](adoption-flow.md#tracked-operational-artifacts) for limits, byte semantics, and manual backup/ignore/path-specific untracking guidance. Existing ignore rules do not untrack files, and untracking does not erase history or provide cross-machine handoff for unfinished work.


New `apk-worker-v1` packages include `contractSnapshot`, the canonical material task Markdown bound by the package hash. Read it with `parseTaskContractSnapshot` and `getTaskVerification` for full scope, approval requirements and typed checks, including required flags, APK operations, environment, profile and evidence. The flat verification strings display commands, instructions or operation names and do not encode the complete check policy. APK checks the supplied summaries and constraint projection against the snapshot. Older v1 sessions without a snapshot retain their original decoding and hash. Do not infer missing historical verification semantics from a later task file.

The material bound is 100,000 UTF-16 code units, excluding Notes and normalizing lifecycle state and owner. The file itself may be longer. Title and goal summaries occupy at most 320 units each and preserve Unicode character boundaries. The canonical snapshot retains both in full. Task IDs are limited to 120 units and resource IDs to 160 for worker exchange. An explicit resource ID must be nonempty and exist in the validated registry. A declared model family must fit the same 160-unit evidence envelope. Both review result entrypoints take the family and cost from the issued package. A missing historical family remains unknown. Execution routing separately evaluates role aliases, capacity and availability.

Authority lists preserve multiline items without truncation. The combined projection is bounded by the material limit. Snapshot-backed lists can exceed 1,024 entries. Legacy packages retain the 1,024-item bound and their 64 context paths of at most 320 units each. New selected context paths and review change paths have separate aggregate limits of 200,000 units per list, with at most 100,000 nonempty entries and 100,000 units per entry. Dogfood retains its single-line metadata limits, including 160 units for the task ID and 320 units for the normalized task goal.

Invocation-local diagnostic snapshots accept an optional `configReader` in `withDiagnosticSnapshot`. It defaults to the ordinary UTF-8 config read, so production behavior is unchanged; tests can inject a bounded reader to simulate a configuration change during capture without patching global `node:fs/promises` bindings. This keeps the configuration-change consistency assertion deterministic and avoids cross-test interference from `syncBuiltinESMExports()` monkeypatching.

## Historical implementation reconciliation

`apk task reconcile <task-id> --base <ref> --head <ref> --actor <human-id> --reason <text> [--operator-confirm] [--apply] [--json]` supports work that was implemented and integrated before APK recorded a lifecycle. Preview is read-only; `--apply` appends an immutable `apk-task-reconciliation-v1` record to `.agentic/task-reconciliations.jsonl`.

The base and head must resolve to commits, the base must be an ancestor of the head, and the range must be a single-parent linear chain within bounded commit and path limits. Merge commits, empty ranges, out-of-scope or forbidden paths, and ranges that touch another task's contract file fail closed. A range that does not touch the task's own contract file additionally requires `--operator-confirm` and is recorded as operator-asserted attribution.

Reconciliation never fabricates a claim, baseline, verification, review, completion, or `done` state, and never backdates a timestamp. The completion gate treats a reconciliation as implementation linkage only: the recorded head must still be an ancestor of current HEAD, the recorded paths must still satisfy the current task contract, and current verification, required evidence, and independent review must be newer than the reconciliation record. Without a claim baseline and without a reconciliation, a zero-diff candidate is blocked.

## Stale claim inspection and recovery

`apk task recover <task-id> [--json]` is a read-only inspection of a doing, review, or blocked task, and also recognizes a `todo` task with no owner but a live shared reservation (an interrupted claim that published the reservation before the task state). It reports owner registration, claim baseline/epoch, linked claim records, shared reservation, worker sessions, last recorded activity, and any held shared coordination lock. None of these facts authorizes automatic takeover; a missing process, heartbeat, or session is only a signal.

`apk task recover <task-id> --actor <human-id> --reason <text> [--from-owner <agent-id>] [--to-owner <agent-id>] --apply` performs an explicit recovery. It serializes through the same shared per-task coordination lock used by claim and every ownership transition (`apk-task-locks/<task>.lock` in the Git common directory, or `.agentic/task-locks/` outside Git), re-validates the observed owner, records a release handoff baseline, force-removes the shared reservation only after verifying its common store, and then either releases the task to `todo` or binds a fresh claim baseline and reservation to the named registered `--to-owner` with state `doing`. The coordination lock serializes; the reservation remains the ownership authority. A sibling checkout refuses to recover a reservation still bound to another registered checkout and names the checkout that must run the recovery; it may clear a reservation only when the invoking checkout owns it or the registered owning checkout is no longer present or is marked prunable (for example after its directory was deleted or `git worktree prune` ran). Every recovery is a two-record `apk-task-recovery-v1` transaction in `.agentic/task-recoveries.jsonl`: a durable `intent` record (deterministic `recovery-tx` identity, actor, reason, previous/target owner) is appended before mutation, and a `committed` record is appended after the state, reservation, and baseline changes succeed. Inspection reports pending intents. Re-applying the same actor/reason/from-owner/to-owner completes an interrupted intent when the state already matches the intended transition, resumes it idempotently when the state still matches the pre-transaction state, and fails closed otherwise. A later legitimate repeat gets a new transaction id; a partially applied attempt resumes without releasing a target-owned reservation; a stale intent that was released/reclaimed afterwards is marked abandoned and requires a fresh explicit reason. Release-type recovery records no claimed baseline. Identical committed re-application is idempotent; an existing shared coordination lock is surfaced and never replaced automatically. Recovery never writes verification, review, or `done` state and never deletes a worktree or Git ref.

`apk task recover <task-id> --keep-run-id <run-id> --actor <human-id> --reason <text> --apply` is the completion-deduplication classification mode for duplicate gate-eligible completion records left behind by a pre-fix crashed done transition. It requires `--apply` (read-only inspection never classifies), rejects `--from-owner`/`--to-owner` because classification never transfers ownership, and requires the named run id to be a gate-eligible completion record for the task. The command appends one committed recovery record classifying the named run as kept and the remaining gate-eligible completion records as duplicates; the historical done gate and the done transition both select completion records through the committed classification, and the gate then re-proves completion from the kept record. Re-applying the same classification is idempotent; re-classification with a different kept run id is refused because the recovery journal is append-only and a classification is a permanent operator decision. Classification writes no evidence and changes no lifecycle state.

## Bounded lifecycle projections

Status and provenance bound merged lifecycle projections and report the bound instead of silently omitting records. Evidence provenance keeps the most recent 512 records and computes supersession within a bounded recent window; compact status promotes lifecycle bound, truncation, limit, conflict, and omission diagnostics into its warnings. Recovery inspection fails closed when critical lifecycle evidence, run, agent, or session metadata is unreadable, and it surfaces conflict or truncation diagnostics rather than reporting a recoverable claim. The configured worktree, per-file, and total byte limits remain unchanged and are always reported when hit.


## Integration invariants

`.agentic/task-reconciliations.jsonl` and `.agentic/task-recoveries.jsonl` are canonical ignored operational/bookkeeping paths. Shared reservations fence both owner and invoking checkout, so a same-owner sibling checkout cannot transition the claim. Recovery may clear an orphan reservation on a `todo` task without inventing a claim. A concurrent claim and recovery can no longer both win because both acquire the shared per-task coordination lock before reading or changing ownership. See ADR-0111 and ADR-0114.

## Operational context exclusions

Reconciliation and recovery journals (`.agentic/task-reconciliations.jsonl`, `.agentic/task-recoveries.jsonl`) are operational state, like baselines and evidence. They are not selected as task prompt context, so operator actor/reason text does not leak into prompts; use the dedicated inspection commands instead.

## Failure atomicity

Claim, adoption, and workspace preparation are failure-atomic: a failed claim keeps a consistent doing reservation when the state was published; adoption restores the exact prior reservation if marker/record publication fails; aborted workspace preparation releases its branch reservation; and current-checkout lifecycle/baseline journals must be regular files (symlinks and directories fail closed). See ADR-0113.

An ownerless blocked task with no reservation has no claim for `apk task recover` to transfer. An existing registered agent can use the supported release and claim transitions to resume it. The transition retains historical records and still requires candidate-bound verification and review. The [merged integration investigation](guides/dag-integration-recovery.md) documents the additional constraints when predecessor branches have merged and the release depends on their completion records.

### Historical evidence and version compatibility

`apk tasks --state done` (or `--all`) and `apk task provenance <id>` report a
completion format for done tasks. `legacy/unknown` means no completion-time policy
snapshot was found after complete bounded evidence discovery. `evidence-unavailable`
means the inventory could not establish the format. Provenance still refuses a
malformed current journal rather than emitting a partial report. `snapshot-present` identifies
the format only; the historical Gate still checks eligibility, exact candidate,
identity, evidence selection, consistency and policy. None of the labels issues PASS,
mutates a task, or backfills historical records.

Before changing APK versions, stop verification and other lifecycle writers, and
preserve the repository-local journals and Git worktree state. Use tagged
`v0.6.5` and the candidate in a disposable copy first. Do not mix old and new
mutating clients; seeing an additive record with an older reader does not qualify
old writes, rollback, or new recovery/cleanup formats.

### Lifecycle writer compatibility and interrupted workspace cleanup

Use one APK writer version per Git common directory, including all linked
worktrees. Mutators that understand the lifecycle writer marker refuse an
unknown protocol. Released v0.6.3–v0.6.5 binaries ignore the marker. Stop any
older APK writer processes and replace their binaries before using this
protocol. The marker does not exclude external Git commands, editors, or
marker-blind binaries.

Cleanup seals only the workspace it removes. It publishes one durable intent
in the Git common directory (`apk-lifecycle-removal.json`) while holding that
checkout's task lock and, for that instant only, the repository-wide
publication guard. From then on supported writers inside that checkout are
refused; writers in every other checkout continue. Cleanups run one at a time.
`apk status`, `apk attention` and `apk workspaces list` report a pending
removal with its state and any supported next action.

The intent moves through two phases. In `sealed`, the checkout's live
journals stay authoritative and nothing has been preserved yet. In
`preserved`, the verified receipt in the common directory replaces the
checkout's live journals for every reader, so Gate, verification attribution
and completion elsewhere stay consistent while native Git deletes files. The
intent file is a witnessed discovery input: a phase change during a read
invalidates that read.

Native removal reuses the verification process guardian. On Linux, cleanup
records the guardian's PID, start ticks, boot ID, PID namespace and an attempt
token before Git starts. The guardian monitors the cleanup process through a control pipe.
An interruption requests termination. Recovery still has to prove quiescence.
A running removal has no fixed wall-clock deadline.

Rerun `apk workspaces cleanup <id> --apply` from the primary checkout to
resume. It never trusts residual file equality on its own:

| State | Recovery |
| --- | --- |
| `sealed` | Re-run the cleanup eligibility checks against the frozen checkout, then preserve and continue; or `--rollback`. |
| `preserved`, native removal not started | Require the original directory generation and registration, then continue; or `--rollback` if the live lifecycle bytes still equal the receipt. |
| `native-running` (guardian or supervised descendant present) | Keep the fence. Retry after it finishes. |
| `native-interrupted` (attempt proven quiescent) | Require the original seal binding, the verified receipt, the original directory generation (a different directory at the path is refused) and a registration that, if present, still names the sealed head. Every residual entry must be tracked content at the sealed head (byte-identical blob or symlink target), byte-identical receipt content or the checkout's verified original Git pointer. Any other entry is listed and refused; move or delete it deliberately. APK proves complete current source authority before moving the checkout to a contained `.removing-<workspace-id>` sibling and rechecks authority after verifying the residue there, before deleting it. On verification failure APK attempts to restore the checkout path and reports where the residue remains. APK checks source authority before retiring the matching unlocked Git administration entry and again before settlement. |
| `native-unverifiable` (missing identity, other boot or PID namespace, inspection failure) | Keep the checkout, intent and receipt. Resume requires technical proof that the original guardian and its native operation have stopped. If that proof is permanently unavailable, destructive recovery stays unsupported. |

The seal records the original Git administration directory identity. If Git
removed that entry but left the checkout pointer, recovery accepts only a
regular, single-link `.git` file containing exactly `gitdir: `, the sealed
absolute path and a final LF. The original administration entry must be
proven absent or still match the seal. A replacement at the same path cannot
authorize removal. Pending intents from
older builds can lack that witness. An intact pre-native checkout can use
the guarded rollback path. A native-started intent without the witness
stays fenced with no supported destructive recovery.

If verification or deletion fails after quarantine, APK attempts to restore
the remaining files to the original checkout path. Restoration can fail.
Inspect the reported location, including the contained
`.removing-<workspace-id>` directory if it remains. Keep the receipt and the
intent. After resolving the cause, a supported retry verifies the remaining
files again. After settlement, repeating cleanup reports the missing record.

`apk workspaces cleanup <id> --apply --rollback` abandons a `sealed` or
`preserved` removal while the original checkout and registration are intact
and, for `preserved`, the live lifecycle bytes still equal the receipt.
Rollback is unavailable once native removal may have started, even if the
directory and registration survive. Tracked content may already be gone.

Fresh destructive cleanup requires the Linux guardian. An interrupted
attempt can stay fenced indefinitely after a reboot, a PID namespace change
or loss of access to the original guardian identity. There is no operator
override for missing technical proof. Other cleanups cannot start while the
intent is pending. Preserve the original state for inspection. Never delete
the intent or prune registrations by hand to bypass a refusal.

### Live worktree bound

Lifecycle commands read every live linked worktree, bounded at 32 sources
(the primary included) plus the per-file and total byte budgets. `apk status`
warns from 28 live worktrees; `apk workspaces prepare` refuses a workspace
that would exceed 32. If a repository exceeds the bound anyway (for example
through `git worktree add`), Gate, verification and completion fail closed
until it is reduced, but `apk workspaces list`, `preserve` and `cleanup`
run under a recovery bound of 128 sources with the same byte budgets and
complete coverage. Above that ceiling, reduce excess non-APK registrations
through their owning workflows before retrying cleanup.

### Repository relocation, backup and restore

Lifecycle identity is bound to the repository path: the repository identity
is derived from the absolute Git common directory. After a move or copy,
claims, reservations, verification attribution and historical Gate for the
existing history refuse in the new location, and `apk status` reports the
path the workspace records were created for. Moving the repository back to
that path restores access unchanged. APK does not migrate identity, and a
copy at another path starts a separate lifecycle history.

Back up and restore a repository as a whole, at the same absolute path, with
no APK writer running: the primary checkout, every linked worktree and the Git
common directory, which holds the preservation receipts, reservations, the
writer marker and any removal intent. Restoring only part of that set, or to
another path, is outside the supported boundary. Upgrade with the same rule
as above: stop writers, keep one writer version per common directory, and
keep the writer marker.

## Reviewer and operator instructions for v1 after task 0390

Use [the review submission rules](assurance-campaign.md) for all new passes, including standalone review. On a rejected ambiguous submission inspect the original result and resubmit the same active run with the correct disposition. Do not relabel a defect advisory or open another run to bypass validation.

## Review migration after v0.6.6

On main, submit a clean v1 review with `--role review --status completed` and no reason or findings. On pass each optional finding or reason must be a single line beginning with `advisory: ` and nonblank content. Plain LGTM prose, conflicting evidence and extra verdict fields are rejected. Report defects as `changes_requested` with a reason. Never relabel a blocker as advisory. The standalone review command enforces the same rule on pass findings. `apk --help`, `apk work --help` and `apk review --help` print this migration guidance while preserving historical record reading, normal statuses and the intentional submission refusals; older binaries may omit newer guidance and JSON options.

The [standalone qualification harness](releases/intermediate.md#standalone-qualification-harness) exercises installed `apk`, `apkit` and `agentic-project-kit` aliases in isolated disposable Git fixtures, replays old and current `apk-worker-v1` packages/results in both directions, and checks help, default gate text, exits 0/1, versioned gate JSON when supported, blocked roles, omission markers and documented refusals. Run it alongside `pnpm release:check`; it creates no tags or consumer changes and fails closed on failed commands, stale `dist`, missing evidence or unavailable enforced network isolation.

Choose either a complete worker result JSON or individual result fields. Avoid duplicate scalar options. A rejected submission has no new verdict. Check the run before correction. Default gate text and exit codes remain available. The old tag lacks gate JSON. A fix may now hold for incomplete provenance or ambiguous ordering. See [examples](assurance-campaign.md).

## Optional self-report

An implementer or fixer, human or agent, can attach a short
[self-report](api-v1.md#optional-author-self-report) to a worker result.
Reviewers can read it as a list of places to look. A missing report is
normal. A favourable one leaves verification, the gate, the review budget
and the required reviewer exactly as they were. Put a reason the next
fixer needs in `--reason` because a report never enters a handoff.

## Typed findings

A reviewer can record [typed findings](api-v1.md#typed-review-findings)
instead of strings. Mark a defect that this task must fix as `blocking` and
`in-scope`. Record an older or unrelated defect as `advisory`, which keeps
it in evidence without sending it to the fixer. Reuse the key when a defect
returns and name the earlier review run in `repeats`. The current review
still decides its severity.

## Technical review failures

A reviewer process can stop without a verdict. Record that with a
[`failure`](api-v1.md#technical-failures-and-resource-use) on the failed
result. The task then needs a fresh review rather than a fix. The attempt
counts against the same review and scarce limits as any other, so a failing
provider cannot be retried without end. APK starts no retry itself.

## One repair after ten objections

The project owner can separately authorize one repair and one independent
review in an active Git claim after ten independent worker reviews on ten
different verified commits requested changes. The last verdict must still
be current and the effective ordinary limit must be 10/10. This narrow
profile uses a clean, named, reserved checkout, local automated required
checks and an independent review policy. Any earlier external `--record`
evidence on the task, even for an optional check, prevents a plan.
Ordinary grants remain capped.
Every actor must preserve all existing evidence. No change to an APK
version, a task approval, a recommendation, a previous grant or an
`accept-current` decision constitutes this authorization.

1. Read the [compatibility report](delivery/review-continuation.md).
   Quiesce every writer sharing the common Git directory. Qualify a
   single trusted build for all commands, dependency checks, reads,
   recovery and replay. Keep an immutable backup and prove that all
   readers can use that build. Hold if this cannot be done.
2. With that executable run `apk task continuation <id>`. The read-only
   `apk-review-continuation-v1` projection identifies the expected
   exhausted subject, history digest, build, active owner, final objection,
   evidence ID and budget. Inspect `earlierOpen` for prior implementation
   sessions belonging to released owners. Confirm independently that
   their processes have stopped. An activation record cannot prove liveness.
3. Obtain explicit human project-owner approval out of band for the
   exact plan, reason and compatible route. The registered active owner
   relays that decision once. The following placeholders must come from
   the operator and the observed plan.

```sh
apk task continuation <id> --authorize --actor <human-owner> --owner <recorder> \
  --approval-ref <opaque-reference> --reason "<reason>" \
  --expect <expected> --exclusive-build <build>
```

The actor is distinct from all registered workers. The reference locates
the approval privately. Keep sensitive material out of the reason and
reference. Supplying `--exclusive-build` asserts exclusive use of this
exact content identity, including qualified readers and a quiet legacy
writer. APK checks the identity and local records. It cannot authenticate
the human, revoke an old binary, observe external coordinators or prevent
an operator from rewriting all local history. Never infer approval from
these checks.

4. Inspect `task continuation` after each mutation or lost reply. Follow
   only the phase for that operation. A null role carries no authority.
   The general budget display counts historical consumption, including
   stale attempts. Use the dedicated projection for this exception.
   After reservation, `status --detail` and `attention` direct recovery
   of the existing run. The legacy gate and worker v1 envelopes stay unchanged.

| Phase | Permitted action |
|---|---|
| `fix` | Issue `apk work <id> --role fix --owner <recorder> --target <target>` in the same checkout. Verify the handoff against the tenth review. |
| `fix-issued` | Recover that exact active package by run ID. Reproduce the defect. Make one direct child commit with an in-scope content change. Submit that fix run with `--status completed --commit-id <full-sha>`. |
| `verify` | Run `apk task verify <id> --owner <recorder> --profile all` on the frozen repair. Resolve environmental failures only on that same commit. Remove any files a failed check left behind before the rerun. Losing power or killing APK itself before the run settles blocks the continuation, so use a stable host. A previous or partial run gives no permission. Optional checks run and stay on record without credit. External `--record` evidence is refused. |
| `review` | Issue one `apk work <id> --role review --owner <independent-reviewer> --target <target>`. Choose a reviewer who has never owned, implemented or repaired this task. Preserve assurance and all resource limits. No scarce-frontier continuation. |
| `review-issued` | Recover only the reserved reviewer, run and package. Inspect the full candidate, checks and original finding. Submit exactly one verdict through `work result` or `review --review-run` for that worker. No standalone replacement. |
| `passed` | Require a successful owner gate, then `done` and a separate lifecycle commit. Check historical gate and receipt against the same reviewed SHA and evidence. |
| `blocked` | Stop. Preserve every record and inspect the cause. Never replace a missing activation, retry a spent review, grant more passes or substitute a commit. |

A result is unique across both entrypoints. A refusal before recording a
result leaves the original operation subject to revalidation. Do not issue
a second package after a lost reply. Uncertain publication, changed
ownership, an epoch, alternate checkout, mixed history, missing session
or failed repair or verdict cannot grant another operation. Preserve
the original live journal and checkout through replay. Preserve previous
completions and pins without conversion.
