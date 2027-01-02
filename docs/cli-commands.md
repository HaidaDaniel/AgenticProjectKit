# CLI Commands

The canonical public CLI command is `apkit`. The package keeps `apk` and `agentic-project-kit` as compatibility aliases for the same entrypoint.

When Agentic Project Kit is installed as a repository dev dependency, run commands through `pnpm exec apkit` so agents use the project-pinned CLI instead of a global binary.

## Invocation contexts

Use the repository-pinned command for an end-user project:

```sh
pnpm exec apkit init
```

When APK is intentionally installed globally, use the same canonical command name:

```sh
apkit --help
```

Run the TypeScript entrypoint directly only when contributing from the Agentic Project Kit source checkout:

```sh
pnpm exec tsx src/cli/index.ts --help
```

The `apk` and `agentic-project-kit` aliases remain available for existing scripts and local workflows. New public examples use `apkit`.

For first-time use, install an exact release tag into the target repository and then run the local binary with `pnpm exec apkit`; see the [repository-local install and recovery steps](../README.md#install-apk-in-another-repository).

## Installed version

`apkit --version` prints `agentic-project-kit <version>` from APK's own installed package manifest. `apk --version` and `agentic-project-kit --version` are identical. Use the flag alone; it works outside Git and ignores the host project's manifest. Source and packaged entrypoints resolve metadata relative to the CLI module, without loading project diagnostics. Missing, unreadable, malformed or invalid APK metadata produces an error rather than a guessed version.

## Implemented commands

The command synopsis and option list below are rendered from `src/cli/command-registry.ts`. CLI tests require this block to match the registry exactly; the behavior notes below explain defaults and side effects.

<!-- BEGIN GENERATED CLI COMMAND REFERENCE -->
- `apkit agent register --id <id> --platform <platform> --model <model> [--label <label>] [--developer <id>]` - register an agent in the repository-local registry.
- `apkit agent list` - list registered agents.
- `apkit agent migrate-logs [--remove-legacy]` - convert legacy analytics logs to sharded files.
- `apkit agent prompt --platform <platform>` - print compact setup instructions for a platform.
- `apkit adopt [directory] [--preview|--dry-run|--apply]` - add kit files and optionally preview/apply the explicit compatibility migration.
- `apkit analytics summary [--month YYYY-MM] [--write]` - summarize a month of agent activity, optionally writing the report.
- `apkit attention [--json]` - project task, gate, review, policy, and resource state without claiming live process facts.
- `apkit audit [directory]` - write lightweight kit/workflow and repository-readiness reports using static inspection.
- `apkit backlog add --title <title> [--slug <slug>] [--status <status>] [--priority <text>] [--motivation <text>] [--why-not-now <text>] [--criteria <csv>] [--outcome <text>] [--references <csv>] [--json]` - create a Git-tracked Markdown backlog card without allocating a task id.
- `apkit backlog list [--status <idea|deferred|promoted|discarded>] [--json]` - list bounded backlog cards without reading executable task inventories.
- `apkit backlog show <slug> [--json]` - show one backlog card by its stable slug.
- `apkit backlog validate [--json]` - validate backlog cards and report duplicate identities or malformed Markdown.
- `apkit backlog promote <slug> --preview|--apply [task fields] [--lists-json <json>] [--confirm <criterion-id>] [--expect-criteria <fingerprint>] [--reason <text>] [--json]` - preview or explicitly promote one card through the canonical task creator; human-only criteria require operator-asserted confirmations bound to the previewed criteria revision.
- `apkit collaboration knowledge --ref <full-ref> --expect <commit> [--query <text>|--id <id>] [--json]` - search committed ideas and proposals offline or read one untrusted card by ID.
- `apkit collaboration knowledge --ref <full-ref> --expect <commit> --validate [--json]` - validate a shared knowledge collection read-only and report empty, valid, incompatible or incomplete states with bounded diagnostics.
- `apkit collaboration validate --ref <full-ref> --expect <commit> [--json]` - alias for collaboration knowledge --validate.
- `apkit collaboration snapshot --repository <owner/project> --baseline <commit> --tasks <id[:label[:area]],...> [--pending <ids>] [--json]` - print a manually selected public summary for review without writing or publishing.
- `apkit collaboration status --ref <full-ref> --expect <commit> --repository <owner/project> --baseline <commit> [--json]` - inspect an advisory snapshot and compare its declared baseline with local history.
- `apkit collaboration packet --repository <owner/project> --baseline <commit> --task <id> --files <csv> --checks <csv> [--exclude <csv>] [--json]` - draft a manual contribution packet for selected files and inert check names.
- `apkit collaboration inspect --repository <owner/project> --baseline <commit> --expect <packet-sha256> [--json]` - inspect one bounded contribution envelope on stdin without applying or verifying any edit.
- `apkit block <task-id> --owner <agent-id> [--reason <text>]` - block a task with an optional reason.
- `apkit cancel <task-id> --owner <agent-id> [--reason <text>]` - cancel a task with an optional reason.
- `apkit claim <task-id> --owner <agent-id>` - claim a todo task and capture its task baseline; conditional outcome prerequisites are rechecked at admission, and another doing/review task in the same checkout must be released first or work must use the coordinator `workspaces prepare` path.
- `apkit context <task-id> [--level 1|2|3] [--budget <units>] [--section <heading>]` - select task context; budget units approximate tokens, section emits exact heading excerpts, and required files are never dropped.
- `apkit done <task-id> --owner <agent-id>` - evaluate the completion gate and record completion evidence; there is no force bypass.
- `apkit upgrade check --json` - preview a target build against local contracts and installation metadata without writing.
- `apkit doctor [--json]` - inspect local workflow health or use --json for a read-only installation identity report.
- `apkit execution explain <task-id> --role <planning|implementation|review|fix|documentation|triage|verification> [--profile <local|constrained|balanced|abundant>] [--resource <worker-id>] [--complexity <simple|medium|complex>] [--json]` - explain the effective route without starting a worker.
- `apkit execution calibrate [--json]` - emit a bounded calibration package.
- `apkit execution calibrate --recommendation <json> [--apply]` - validate an external recommendation and apply it only when requested.
- `apkit export [agent] [--force]` - export generated instructions; existing files are skipped unless forced.
- `apkit export --report-legacy` - report obsolete generated files without writing.
- `apkit export --cleanup-legacy` - remove only obsolete files whose content exactly matches a known APK rendering.
- `apkit help` - print the same CLI reference as --help.
- `apkit init [directory]` - create starter docs, config, task, ignore rules, and generated instructions.
- `apkit language [show]` - show the resolved local language and its source.
- `apkit language set <tag>` - persist a short developer-local language tag.
- `apkit language reset` - remove the local preference and use the English fallback.
- `apkit lint [--json]` - run read-only contract lint; JSON output is stable for automation.
- `apkit mode [mode]` - inspect or set the repository's current workflow mode.
- `apkit next-task` - select a todo task whose dependencies are complete and whose conditional outcome requirements are proven.
- `apkit perf start --label <label>` - start an opt-in local performance session; APK invocations are recorded automatically.
- `apkit perf status` - show the active local performance session.
- `apkit perf stop` - stop the active local performance session.
- `apkit perf report [--json]` - report observed tooling wall, attribution, coverage, and Amdahl scenarios.
- `apkit perf exec --category <repo-tool|test|lint|typecheck|build|git> -- <command...>` - include one direct repository command in the active local performance session.
- `apkit prompt <agent> --task <task-id> [--level 1|2|3] [--budget <units>] [--language <tag>]` - render bounded task context and an optional invocation-only language override.
- `apkit proposal add --title <title> [--slug <slug>] [--kind <kind>] [--summary <text>] [--context <text>] [--observations <text>] [--hypotheses <text>] [--direction <text>] [--evidence <text>] [--open-questions <text>] [--related-work <text>] [--related <csv>] [--json]` - create one Git-tracked proposal document; no git operation and no task are created.
- `apkit proposal list [--status <status>] [--kind <kind>] [--json]` - list bounded proposals without reading executable task inventories.
- `apkit proposal show <slug|id> [--json]` - show one proposal by stable id or slug.
- `apkit proposal validate [--json]` - validate proposal documents and report duplicate identities or malformed Markdown.
- `apkit proposal accept <slug|id> --actor <operator-id> --reason <text> [--expect-revision <sha256>] [--json]` - record an explicit operator acceptance bound to a verified proposal revision.
- `apkit proposal reject <slug|id> --actor <operator-id> --reason <text> [--expect-revision <sha256>] [--json]` - record an explicit operator rejection bound to a verified proposal revision.
- `apkit proposal supersede <slug|id> --by <successor-id> --actor <operator-id> --reason <text> [--expect-revision <sha256>] [--json]` - mark a proposal superseded with a traceable successor proposal.
- `apkit proposal link <slug|id> [--canonical <path>] [--backlog <slug>] [--expect-revision <sha256>] [--json]` - record a validated canonical-document or backlog link only when the destination already references the proposal.
- `apkit proposal commit <slug|id> [--message <text>] [--expect-revision <sha256>] [--json]` - commit exactly one validated proposal through an isolated Git index; never pushes or rewrites history.
- `apkit quality detect [directory] [--json]` - read declared quality signals and evaluate explicit policy without executing project commands.
- `apkit resources [--json]` - render configured model, harness, and worker records without probing providers.
- `apkit resources detect [--json]` - inventory local markers and declared capabilities without mutation.
- `apkit release <task-id> --owner <agent-id>` - release a task owned by the registered agent.
- `apkit review <task-id> --owner <agent-id>` - move the implementation task to review.
- `apkit review <task-id> --reviewer <reviewer-id> --prompt` - prepare a revision-bound review session and print its review run ID.
- `apkit review <task-id> --reviewer <reviewer-id> --review-run <review-run-id> --result <pass|changes_requested|fail> [--finding <text> | --findings-json <json>] [--implementation-run <run-id>]` - record the prepared review outcome; reviewer must be registered and separate from the owner. On a pass every optional finding must be one line starting with `advisory: `; report defects as changes_requested with a finding.
- `apkit skills list [--json]` - list packaged skills and their canonical source/destination paths.
- `apkit skills show <skill> [--json]` - show one packaged skill without writing project files.
- `apkit skills materialize <skill> [--apply] [--force] [--json]` - preview or explicitly materialize one skill under `.agents/skills/<skill>/SKILL.md`; force is required for conflicts.
- `apkit status [--detail|--json]` - show task and gate state; detail adds bounded evidence/provenance diagnostics, json emits a machine-readable projection, without writing files.
- `apkit suggest-context "<task description>" [--limit <n>]` - rank context candidates from repository paths and task signals; suggestions are not guaranteed impact analysis.
- `apkit sync [agent] [--write]` - check generated files by default; write missing or stale files only with `--write`.
- `apkit task archive <task-id> [--preview|--apply]` - preview or archive a done or canceled task with literal-reference safety checks.
- `apkit task archive --all [--preview|--apply]` - preview or archive all eligible terminal tasks, skipping unsafe moves with reasons.
- `apkit task deps <task-id>` - inspect prerequisites, dependents, graph problems, and conditional outcome requirements with observed versus required results.
- `apkit task evidence <task-id>` - list bounded evidence references and subject identities, including explicit outcome records and their accepted evidence ids.
- `apkit task lock status [--kind <task|evidence>] [--json]` - inspect task/evidence lock ownership and liveness.
- `apkit task lock recover --kind <task|evidence> [--force]` - recover a confirmed-dead lock; uncertain metadata requires `--force` and independent operator inspection.
- `apkit task policy <task-id>` - resolve requirements and show blockers without changing task state.
- `apkit task outcome <task-id> --owner <agent-id> --result <qualified|rejected|inconclusive> --evidence <csv> [--summary <text>]` - record a candidate-bound outcome for a task that declares an Outcome section.
- `apkit task receipt <task-id> [--candidate <full-sha>]` - print a minimal versioned candidate-bound completion receipt to stdout; allowlisted fields only, no journals written.
- `apkit task receipt check <file> --rev <revision> --identity <identity> [--branch <local-ref>] [--json]` - check an exported receipt against an explicit local revision and independently supplied build identity; reports changed digest, missing source, stale review and unavailable proof.
- `apkit task gate <task-id> [--json]` - preview completion blockers for the current candidate; --json emits the versioned apk-task-gate-v1 projection with candidate identity, verification, review verdict, evidence IDs, blockers, and next role without changing text defaults or exit codes. A null next role never means the task is done.
- `apkit task continuation <task-id> [--authorize --actor <human-owner> --owner <recorder> --approval-ref <ref> --reason <text> --expect <digest> --exclusive-build <id>]` - inspect or record one explicit human-authorized repair and independent review after ten objections. Confirm exclusive use of a compatible build by all readers and writers before activation.
- `apkit task decision <task-id> --actor <human-id> --result <accept-current|accept-attribution|grant-review-passes|changes-required|cancel> --reason <text> [--passes <1-2>] [--commits <sha,sha,...>] [--owner <agent-id>]` - record an operator-asserted, candidate-bound decision; attribution approval requires explicit commit SHAs and has no generic force bypass.
- `apkit task reconcile <task-id> --base <ref> --head <ref> --actor <human-id> --reason <text> [--operator-confirm] [--apply] [--json]` - validate and record an explicit linear historical implementation range for already-integrated work without fabricating a claim; fresh verification and independent review remain required.
- `apkit task recover <task-id> [--from-owner <agent-id>] [--to-owner <agent-id>] [--keep-run-id <run-id>] [--actor <human-id>] [--reason <text>] [--apply] [--json]` - inspect a stale claim read-only, then explicitly release or transfer ownership with an operator audit record; missing processes alone never authorize recovery. --keep-run-id --apply classifies duplicate completion records left by a crashed done transition, keeping the named run; inspection never classifies.
- `apkit task timeline <task-id> [--json]` - show recorded task milestones and overlapping local verification time.
- `apkit task provenance <task-id> [--json]` - reconstruct bounded runs, commits, scope, evidence freshness, and completion provenance.
- `apkit task dogfood start <task-id> --owner <agent-id> --tool <tool> --scenario <text> [--session <id>] [--started-at <ISO timestamp>]` - create a bounded dogfooding prompt/session.
- `apkit task dogfood result <task-id> --owner <agent-id> --session <session-id> --outcome <pass|fail> [--ended-at <ISO timestamp>] [--failures <csv>] [--retries <n>] [--observations <csv>] [--issues <csv>] [--metrics-json <json>]` - record an immutable bounded observation for that session.
- `apkit task verify <task-id> --expect-plan <plan-id> --owner <agent-id> [--resume] [--profile <profile|all>]` - compare the current verification plan before starting normal verification.
- `apkit task verify <task-id> --plan --owner <agent-id> [--resume] [--profile <profile|all>] [--output-log <path>] [--json]` - preview check selection and current evidence without starting or settling a run.
- `apkit task verify <task-id> [--check-files-only] [--profile <profile|all>] [--owner <agent-id>] [--resume] [--command-timeout-ms <ms>] [--max-output-bytes <bytes>] [--output-log <path>]` - check task file scope, run eligible checks with bounded timeout/output handling, and append candidate-bound evidence.
- `apkit task verify <task-id> --record --owner <agent-id> --check <check-id> --result <pass|fail> --evidence <reference> [--summary <text>]` - record an externally observed manual/live result for a declared check.
- `apkit task create --title <title> --scope <csv> --allowed <csv> [--type <name>|--template <name>] [--mode <mode>] [--lane <lane>] [--risk <risk>] [--context <csv>] [--forbidden <csv>] [--depends <csv>] [--parallel] [--tags <csv>] [--verification <csv>] [--verification-json <json>] [--lists-json <json>] [--goal <text>] [--steps <csv>] [--acceptance <csv>] [--docs <csv>] [--notes <csv>] [--assumptions <csv>] [--invariants <csv>] [--required-evidence <csv>] [--review-questions <csv>] [--counterexample-searches <csv>] [--outcome <qualified|rejected|inconclusive>]` - generate a validated task file. Supply each option once. Explicit values override typed template defaults.
- `apkit tasks [--all] [--state <state>] [--owner <agent-id>] [--json]` - list active tasks or filter the complete lifecycle set; json emits a machine-readable projection.
- `apkit tasks inspect <--all|--ids ids> [--include <deps,policy,context>] [--level 1|2|3] [--open] [--json]` - read one versioned JSON snapshot of task summaries, dependencies, policy and context paths.
- `apkit tasks compare --ref <local-ref> --expect <full-commit> --ref <local-ref> --expect <full-commit> [--json]` - compare task identities, contract hashes, states, dependencies, project and declared APK pin across explicitly selected local refs pinned to full commits; read-only and never fetches.
- `apkit work <task-id> --owner <agent-id> --target <agent> [--resource <worker-id>] [--role implement|review|fix|verify] [--level 1|2|3|auto] [--budget <units>] [--expect-input <digest>] [--write-session] [--json]` - claim or continue a task and persist an `apk-worker-v1` package; conditional outcome admission is checked before issuance and this does not launch an agent.
- `apkit work preview <task-id> --owner <agent-id> --target <agent> [--resource <worker-id>] [--role implement|review|fix|verify] [--level 1|2|3|auto] [--budget <units>] [--json]` - inspect worker inputs, costs, outputs and a digest without claiming or issuing a session.
- `apkit work result <task-id> --owner <agent-id> --run-id <run-id> --role <implement|review|fix|verify> --status <completed|failed|changes_requested> [--commit-id <sha>] [--diff-id <id>] [--evidence-json <json>] [--finding <text> | --findings-json <json>] [--reason <text>] [--json]` - submit a result for the exact activated worker run; results do not replace canonical verification or review evidence. A completed review pass requires each optional finding and reason to be one line starting with `advisory: `; report defects as changes_requested with a reason.
- `apkit work result <task-id> --owner <agent-id> --result-json <json> [--json]` - submit the complete JSON-compatible result instead of individual result fields; never combine it with conflicting or duplicate result options.
- `apkit workers [--json]` - project declared availability/capacity and canonical issued sessions; does not claim live process state.
- `apkit workspaces plan [--task <task-id>] [--intent <intent>] [--topic <topic>] [--target <branch>] [--branch <name>] [--baseline <ref>] [--json]` - preview local branch intent, baseline and target without reserving or writing.
- `apkit workspaces create --task <task-id> --owner <agent-id> [--resource <worker-id>] [--run <run-id>] [--branch <name>] [--name <dir>] [--baseline <ref>] [--intent task|hotfix] [--target <branch>] [--expect-plan <plan-id>] [--json]` - create a worktree after validating task/run/resource binding and path ownership; returns the usable checkout path.
- `apkit workspaces prepare --task <task-id> --owner <agent-id> [--branch <name>] [--name <dir>] [--baseline <ref>] [--intent task|hotfix] [--target <branch>] [--expect-plan <plan-id>] [--json]` - one-step coordinator prepare: reserve, create the canonical worktree, claim and return the exact cwd.
- `apkit workspaces list [--json]` - list bounded APK-managed workspace state.
- `apkit workspaces status [--json]` - inspect one or all managed workspace states.
- `apkit workspaces inventory [--json] [--paths]` - read-only view of native Git common-store worktree registrations and proved APK ownership.
- `apkit workspaces adopt <workspace-id> --task <task-id> --owner <agent-id> --actor <operator-id> [--authorization <sha256>] [--apply] [--json]` - preview or register exact in-base ownership only with independently verifiable operator proof.
- `apkit workspaces cleanup <workspace-id> [--apply [--rollback] [--expect-proof <digest>]] [--target <local-branch>] [--json]` - read-only preview by default; apply removes only an integrated, settled APK-owned worktree, or resumes a pending removal; --rollback abandons a pending removal while the original checkout is intact.
<!-- END GENERATED CLI COMMAND REFERENCE -->

`apk sync --write` regenerates the committed `AGENTS.md` from the neutral policy; `CLAUDE.md` and `GEMINI.md` remain thin imports. The generated workspace guidance states the canonical primary `.apk-workspaces/` base, the coordinator checkout cwd, cwd-local `tmp/apk/` scratch, explicit operator approval for sibling copies/independent clones/external paths, and that the policy is cooperative rather than OS-level isolation.

### Inspect a queue

`apkit tasks inspect --all --open --include deps,policy,context --level 3 --json`
returns one `apk-tasks-inspect-v1` JSON object. Choose exactly one of
`--all` and `--ids 0001,0002`. Omit `--open` to include terminal and
archived cards. All three projections and level 3 are the defaults.
Use `--include policy` or another comma-separated subset to reduce output.
JSON is automatic. Exit 0 means a complete read, 1 means a missing ID or
an unavailable snapshot and 2 means invalid arguments. Read `diagnostics`
and require `complete` before consuming `tasks`. Missing prerequisites and
cycles are data in the [dependency view](task-system.md#bulk-inspection).

### Workspace commands

`workspaces plan` returns a local [branch plan](guides/branch-policy.md) without claiming, fetching or writing. Use `--task <task-id> --json` for a task or `--intent planning --topic <topic>` for a handoff. Check the exit code and plan ID before passing `--expect-plan <plan-id>` to prepare or create.

`workspaces prepare` is the coordinator path: it reserves an unclaimed todo task, creates the canonical managed worktree, claims and publishes the baseline in the target checkout, and returns the exact cwd. It refuses a committed mutable task in the pinned snapshot and retries record/claim interruptions idempotently.

`workspaces create`, `adopt`, `cleanup`, `status` and `inventory` all resolve the same canonical primary checkout and record store. Bare and separate-git-dir layouts fail closed; a legacy side-checkout `.apk-workspaces` directory is reported read-only as `legacy-side-checkout` and is not migrated or deleted automatically.

`workspaces cleanup <id> --target <local-branch> --json` previews retention
without tracing even in a live perf session. Check `proof.mode`, the target
and the [retention evidence](guides/branch-policy.md#evidence-and-retirement).
With separate removal approval, add `--apply --expect-proof <digest>` using
the full `proof.digest` from this preview. A mismatch stops the operation.
Existing `--apply` still validates current inputs. A pending operation reports
`pending` and its next action. Stale metadata retirement has no checkout proof.

`workspaces cleanup --at-capacity --target <local-branch> [--local-reboot] [--apply] [--json]`
runs from the primary checkout. It previews a batch only at 32 through
128 live registrations. With standing batch authority and no outstanding
use, an agent can apply the batch in one invocation. Each removal consumes
a fresh individual proof. The target must stay clean and checked out.
See [batch recovery](guides/restart-inspection.md#recover-capacity-in-one-batch)
before using the Linux option. JSON reports observed counts, the goal,
steps, proofs, holds and any stop reason. Preview does not change the
reported live count. A stopped batch or an application still at capacity
exits nonzero. Inspect fresh inventory even on a partial result.

When `workspaces create` succeeds for a task that already holds a shared reservation, the reservation is atomically handed to the new checkout so that checkout can claim and transition the task. The creator checkout is fenced out. See [task-system.md](task-system.md) and ADR-0115.

Structured task verification may use `apkOperation` with `lint`, `doctor`, `sync-check`, or `status` for a local read-only APK self-check. This resolves the currently running repository APK implementation and records its package/version identity; use an ordinary explicit shell command for host-project tools or mutating APK commands such as `audit`.

### Optional collaboration

See the [offline discovery guide](guides/collaboration.md) for the
approved ref, exact commit, search and read limits. The JSON output
is advisory. No task state changes.

The [snapshot commands](guides/collaboration.md#inspect-a-snapshot)
export a deliberately selected public view and compare a pinned copy
with local history. They provide no automatic transport or claims.

See the [manual contribution format](guides/collaboration.md#inspect-a-proposed-external-contribution)
for exact JSON ordering, stdin limits and digest inputs. A structural
match never records a worker result.

### Doctor installation identity

**Check an upgrade before changing the pin**

With a target that supports `apk-upgrade-check-v1`, run
`node /trusted/target/dist/cli/index.js upgrade check --json` at the project
Git root. Use trusted Node and Git on a clean PATH. The command performs
offline reads and Git queries. It skips tracing and never invokes a project
alias, hook or package manager. Exit 0 means `local-checks-passed`, 2 means
`blocked` with a JSON report, and 1 means invalid usage or no report.
`findings` give a code, action, level and applicable path or identifiers.
Review notices even on exit 0. The [identity guide](guides/installation-identity.md#upgrade-readiness)
explains the limits. Keep full lint, archive comparison, historical replay
and supervised admission as separate checks.

Use `apkit doctor --json` from a trusted CLI for the offline [installation report](guides/installation-identity.md). It separates the repository declaration, lock metadata, installed files and running CLI. Exit 0 means APK produced a report. Admission remains a separate consumer decision. Omit `--json` to run the normal workflow health checks and receive their usual exit status.

The [v0.6.12 reader](delivery/workflow-v0.6.12-post-release.md#workspace-diagnosis)
accepts plain pnpm deprecation notices with interior quotes on unrelated
packages. v0.6.9 can report `unknown` for those notices. It already
supports bundled and transitive peer name lists that v0.6.8 rejects.

Preserve the generated lock and check the [supported metadata](guides/installation-identity.md#supported-workspace-metadata).
Missing archive integrity still yields `unknown`. A matching lock can
coexist with a different running CLI. If the report says `mismatch`,
compare the installed and launcher digests separately.

### Doctor ignore-entry diagnostic

`apkit doctor` includes a read-only `ignore-entries` check for the canonical APK operational ignore entries. It first compares the exact entry strings with the root `.gitignore`. Inside a Git worktree, a later rule can override a literal entry. Doctor constructs a distinct probe for every canonical entry and checks that exact path in a single bounded `git check-ignore --no-index --verbose --non-matching -z --stdin` invocation; paths are passed only through stdin. A result for one entry never proves a different entry, even when both share a directory prefix. A positive matching rule proves effective ignore for that entry, while the two `!.agentic/.../.gitkeep` entries are evaluated as re-include rules: the exact `.gitkeep` path must be matched by a negation pattern. An equivalent rule from a nested `.gitignore`, `.git/info/exclude`, or a global exclude file is accepted: doctor reports `source:line:pattern` as an informational pass note, not a leak warning. An entry without proven effective behavior produces a warning naming the entry and the safe fix path through `apk init` or `apk adopt`. Doctor never writes `.gitignore` or any other file, never fails solely for a missing or differently expressed ignore rule, and reports `warn` rather than `pass` when Git is absent, `git check-ignore` exits 128, or its output is malformed.

## Example usage

```bash
pnpm exec apkit init
pnpm exec apkit agent register --id codex-a --developer alice --platform codex --model gpt-5.5
pnpm exec apkit mode mvp
pnpm exec apkit next-task
pnpm exec apkit claim 0001 --owner codex-a
pnpm exec apkit context 0001
pnpm exec apkit prompt codex --task 0001
pnpm exec apkit review 0001 --owner codex-a
pnpm exec apkit done 0001 --owner codex-a
pnpm exec apkit tasks --all
pnpm exec apkit export cursor --force
pnpm exec apkit audit
pnpm exec apkit lint --json
pnpm exec apkit context 0067 --budget 12000
pnpm exec apkit doctor
pnpm exec apkit quality detect --json
pnpm exec apkit sync cursor
pnpm exec apkit status
pnpm exec apkit perf start --label agent-work
pnpm exec apkit perf exec --category test -- pnpm test
pnpm exec apkit perf stop
pnpm exec apkit perf report
pnpm exec apkit suggest-context "Add auth middleware"
pnpm exec apkit work 0043 --owner codex-a --target codex
pnpm exec apkit workspaces create --task 0043 --owner codex-a --resource local-worker --run run-123
pnpm exec apkit workspaces status --json
pnpm exec apkit workspaces cleanup ws-abc123
pnpm exec apkit workspaces cleanup ws-abc123 --apply
pnpm exec apkit analytics summary --month 2026-05 --write
pnpm exec apkit task deps 0043
pnpm exec apkit task verify 0043 --owner codex-a
pnpm exec apkit task archive 0001 --preview
pnpm exec apkit task archive 0001 --apply
pnpm exec apkit task archive --all --preview
pnpm exec apkit task archive --all --apply
pnpm exec apkit task create --title "Add Feature" --goal "Implement the smallest useful feature slice." --mode mvp --lane implementation --scope api,docs --risk low --context "AGENTS.md,docs/task-system.md" --allowed "src/api/index.ts" --verification "pnpm test"
pnpm exec apkit task create --template bugfix --title "Fix Parser" --scope cli --allowed src/cli/index.ts
```

`apkit task archive` reports periodic streaming scan progress on stderr. Incomplete scans display `Literal references: incomplete` and block moves; batch apply uses two content scans for the whole batch and rechecks inventory, metadata, Git index, ignore rules and source hashes before each move.
`apkit export` skips existing files by default. Use `--force` to overwrite generated instruction files.
`apkit sync` is check-only by default. Use `--write` to update missing or stale generated files.
`apkit adopt --preview`/`--dry-run` reports compatibility, legacy versus gated task contracts, and every proposed create/update without writing. `apkit adopt --apply` explicitly adds the current config schema marker to a legacy config while preserving all keys, creates only missing kit files, and is idempotent. Existing customized instructions and task Markdown are never overwritten; unsupported future config schemas fail closed.
`apkit lint` composes task/parser, dependency, path/policy, state/owner, and check-only sync findings without writing reports or generated files. Use `--json` for stable CI output; structural or generated-file errors return exit code 1. It also reports bounded advisory context-hygiene estimates and deterministic repetition/legacy/missing-reference findings; those are always `info`/warning-only and never set `hasErrors`.
`apkit context` and `apkit prompt` retain existing `--level` behavior when no budget is supplied. With `--budget`, units approximate tokens as `ceil(UTF-8 bytes / 4)`, required files are never dropped, and an oversized required tier returns a diagnostic and exit code 1. Relevant files use task paths plus explicit changed/dependency/recent signals; no network or model is used.
`apkit work preview` returns [worker inputs](context-system.md#worker-inputs)
and an `inputId` without starting a run, claiming a task or appending
a performance trace. `--budget` accepts 1 to 1,000,000 units. Exit 1
on required overflow includes the selection and diagnostic. Repeat
the options with `apkit work` and `--expect-input <digest>` to refuse
changed inputs. Guarded JSON issuance returns the same `preview` next
to the package. Existing ownership and review requirements still apply.

`apkit work` accepts `--role implement|review|fix|verify` and returns an `apk-worker-v1` package with task context, constraints, output/evidence expectations, and run identity. Every issued package is written in a private temporary directory and atomically renamed under `.agentic/sessions/work/<task-id>/<run-id>/`; an existing run ID is immutable and causes a collision diagnostic. `metadata.json` preserves the issued/input subject and package hash; `activation.json` is written last, after issuance completes, and is required for result submission. `--json` exposes the same serialized package and paths to external harnesses. Worker results are accepted only for that exact issued task/run/owner/role/protocol. Worker results use the same role-independent contract across exporters; APK does not launch or depend on a vendor runtime.

`--role review` prepares the canonical revision-bound review session and puts its `reviewRunId`, reviewer, baseline/HEAD, candidate, worktree, and changed files in the package. The persisted preparation is marked `origin=worker`; standalone `apkit review --prompt` preparations are marked `origin=standalone`. The prompt is an inspection prompt. A newly issued review reports `pending review result`; only the result submission is unconditional, with PASS→gate and changes_requested/fail→fix guidance. Recording a worker-origin review requires the active worker session and exact package/reviewer binding; standalone review remains independent of worker activation. Both paths retain stale-subject rejection. A `completed` review maps to `pass`, `changes_requested` stays `changes_requested`, and `failed` maps to `fail`.

Worker lifecycle records are diagnostic-only (`gateEligible=false`) and cannot satisfy report/live/benchmark/manual/CI/artifact/evidence categories. Implement/fix results capture the output candidate produced by the worker, preserving the issued candidate in package metadata; review results must still match the issued/current candidate. A verify worker result only points back to canonical `apkit task verify`; review is offered after current check-specific verification evidence exists. Issuing review automatically moves `doing` to `review` after preconditions pass, so `changes_requested` can issue `fix` without a hidden manual transition. Same-worktree warnings ignore unactivated/orphan sessions and retain warnings for activated unsettled mutable sessions. No result response invents a next issued package; the next actor must call `apkit work` explicitly. Guidance uses the task owner for verification/gate/done and an independent reviewer/fixer placeholder where ownership must change.

Concurrent terminal submissions for one worker/review run are serialized with evidence append and only one is accepted. If review issuance fails before activation, its exact worker-origin preparation is removed without deleting standalone, successor, or activated state. Standalone review findings recorded while a task is still `doing` produce the exact owner transition command (`apkit review <task-id> --owner <implementation-owner>`) before fixer issuance; no task state is changed implicitly.
`apkit analytics summary` includes active and archived task metadata when grouping task risk, mode, and lane.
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

`apkit tasks compare --ref <local-ref> --expect <full-commit> --ref <local-ref> --expect <full-commit> [--json]`
is a read-only opt-in branch comparison. It accepts full local refs pinned to
full commits, reports `apk-task-branch-compare-v1` evidence, and resolves the
task directory from each ref's committed configuration while validating the
configured path. It reports missing configuration explicitly, warns when refs
use different task directories, and treats a resolved task directory that is
absent or not a tree in a compared commit as an incomplete inventory with a
diagnostic naming the ref and directory. An existing directory with no task
cards remains a complete empty inventory. A different declared APK pin is
reported once for the source and does not make equal cards collide. It exits nonzero for invalid or
unavailable configuration, absent task directories, stale refs,
incomplete/uncertain scans, shallow history or a ref that moves during the
read. It never fetches, checks out, claims or changes the active build.

`apkit task verify` records the loaded APK package identity on executed shell checks as well as builtin APK operations, and completion receipts derive build identity only from recorded evidence; historical records without an identity or with the old version-only `:current-process` identity stay unavailable/unverified. The content-bound identity has the form `<name>@<version>:content-<digest>` (<=120 characters) over the package manifest and `dist/**` bytes; a checker computes the expected value from trusted installed package bytes. `apkit task receipt check --rev` accepts an exact full commit, `HEAD`, an unambiguous abbreviated commit, or an existing local branch, remote or tag ref (annotated tags peel to their commit), rejecting ambiguous prefixes, non-commit tags and unsupported expressions with the accepted forms.

A passing gate before `done` cannot verify completion. An explicit
`--candidate` must agree with recorded evidence to verify. Export again
without the override if an older receipt lists only an explicit revision.
Use one revision option (`--rev` or `--revision`). When supplied, `--branch`
must resolve to the same commit. The checker compares the required checks
and review policy with the card at the requested revision.
When policy does not require independent review, a review of an earlier
candidate is ignored and the completion record identifies the candidate.
Export again if an older receipt reports such a review as stale.

After `done`, the completion record identifies the candidate commit. A review of the
same content may name an earlier commit, for example when the work was not
committed yet. The checker accepts it beside the completion commit and prints
a warning. Receipts exported by v0.6.13 from a reviewed task took the commit
from the review. They no longer verify; export them again from the
repository that holds the task journals. A receipt verifies at descendants of
the candidate even if a later commit reverts the work.

`apkit task create` uses the task lock while allocating ids and writing files so concurrent creates cannot leave duplicate task ids. It preflights allowed/forbidden path overlap before writing; the positive allowlist remains the edit boundary, so a broad forbidden parent must be removed or narrowed when a child is allowed. Overlap remains an error and never becomes allowed-wins semantics.
`apkit task lock status [--kind task|evidence] [--json]` classifies task/evidence locks as absent, live, dead, malformed, or uncertain using the shared local ownership rules. Old age is diagnostic only. `apkit task lock recover --kind <task|evidence>` recovers a confirmed-dead owner; `--force` is required for malformed/uncertain metadata and still refuses a confirmed-live local owner. Normal mutations automatically recover confirmed-dead owners without manual file deletion.
`apkit task create --type` supports `feature`, `bugfix`, `refactor`, `migration`, `async-worker`, `provider-integration`, `deployment`, `benchmark`, `security`, and `release`, plus the existing `docs`, `audit`, and `test` templates. `--template` is an equivalent alias; `provider`/`integration` and `async` are accepted aliases. Typed defaults persist `Type`, structured verification, domain guardrails, and policy tags. Explicit flags override defaults, and generated task files remain editable.
New task creation is rejected when policy has an unresolved evidence-category blocker (high risk or an evidence-requiring tag); `apkit lint` reports the same deficiency as a read-only warning, and claim records a visible `Claim preflight:` diagnostic for legacy tasks while still allowing the amendment recovery path. `--verification` keeps the legacy comma-separated command input and normalizes each command to a required local deterministic automated check. `--verification-json` accepts structured checks with `type`, `required`, `environment`, `profile`, `command` or `instruction`, and optional `artifact`, `evidenceRef` (or legacy `evidence`), and bounded `summary` fields. Evidence references are short single-line locators (at most 240 characters); narrative belongs in summary or Notes, and both evidence aliases together are rejected. `evidenceType: "benchmark"` explicitly declares a local/static automated check as benchmark evidence; ordinary command text does not. A benchmark result may be executed with normal `apkit task verify` or recorded from an external run with `apkit task verify <id> --record --owner <owner> --check <check-id> --result pass|fail --evidence <reference> [--summary <text>]`. The external path rejects checks without an explicit benchmark declaration (except existing manual/live/CI checks), requires the registered task owner and a bounded reference, and binds the result to the current candidate. Legacy `## Verification commands` task files remain readable without migration.
`--assumptions`, `--invariants`, `--required-evidence`, `--review-questions`, and `--counterexample-searches` populate optional correctness-contract sections. They are preserved through task parsing/rendering and included in implementation/review prompts only when non-empty.
`apkit task evidence <task-id>` reads `.agentic/evidence.jsonl`, filters by task ID, and prints bounded references and subject identities without command output blobs.
`apkit task dogfood start` writes a reproducible session prompt and metadata, registers the session/run through the existing agent/run infrastructure, and never launches a model. `apkit task dogfood result` appends a separate vendor-neutral `dogfood` record with bounded observations, failures, retries, discovered issues, and optional metrics (`actionCount`, `toolCallCount`, `contextUnits`, `durationMs`, `latencyMs`). Results are immutable per session: a failed result remains `fail` and cannot be overwritten with `pass`.
`apkit task verify <task-id> --check-files-only --owner <agent-id> --recover-reboot <run-id>` settles one interrupted verification after a [confirmed local Linux reboot](guides/verification-timeout-recovery.md#confirm-a-local-linux-reboot). An original claim also qualifies at its [first proven epoch](guides/verification-timeout-recovery.md#first-epoch-after-handoff-drift). Verify all checks separately.

`apkit task verify` checks `git diff` changed files against task allowed/forbidden files, then runs task verification commands unless `--check-files-only` is set.
Each command is executed with a default 10-minute (600000 ms) timeout; `--command-timeout-ms` or `taskVerification.commandTimeoutMs` overrides it with a validated 1000 ms to 24-hour bound. Command output is drained and captured up to a default 2 MiB limit; `--max-output-bytes` changes the capture bound, and `--output-log <repository .agentic/verify/... path>` streams a bounded, explicitly opted-in copy under `.agentic/verify/`; lifecycle journals are refused, an existing log is tightened to mode `0600`, and the target is revalidated before each check so a prior command cannot redirect it through a new symlink or hardlink. `SIGINT` and `SIGTERM` are forwarded to the active cancellation signal so an interrupted verify aborts the running process group. A successful command is never failed solely because it is verbose. Timeout, output overflow, external signal, cancellation, spawn failure, and observed exit are distinct outcomes with duration and configured limits.
With `--output-log`, use the same contained, untracked and effectively
ignored path under `.agentic/verify/` for planning and execution. Check
`apkit doctor` if Git rules are incomplete. Omit the option to skip log capture.

`apkit task verify <task-id> --plan --owner <task-owner> [--resume] [--output-log <path>] [--json]` previews the selected profile and current evidence. A plan never runs checks, settles earlier runs or satisfies the gate. See [verification planning](guides/verification-timeout-recovery.md).
`apkit task verify <task-id> --owner <task-owner> --expect-plan <plan-id>` compares a fresh plan with the saved ID before ordinary verification. Repeat the same `--profile` and `--resume` choices. Local tracking details and missing external observations are advisory.
`apkit task timeline <task-id> [--json]` shows recent recorded events and the union of observed checkout-local verification intervals. See [timing limits](guides/verification-timeout-recovery.md#inspect-a-task-timeline).
`apkit task verify --profile` selects `deterministic`, `integration`, `trusted`, or `report` checks. Manual/live checks are reported as unavailable and unselected checks as not-run; a partial `--profile` run still fails if a required check was not selected, while `--check-files-only` reports only file scope and never satisfies required checks; neither appends a not-run record that would shadow an existing current pass. Each executed check appends a revision-bound record to `.agentic/evidence.jsonl`; command output is not stored by default.
`apkit task verify --resume` reuses an existing gate-eligible PASS only when run by the registered task owner and the material task contract, candidate subject, check id, exact command, artifact reference, and freshness all match (builtin `apkOperation` checks always rerun) and no newer reconciliation intervenes. A reused check emits no new PASS evidence. Changed or stale candidates, contract or epoch changes, unknown evidence, owner mismatch, or a newer current failure cause a normal rerun; the gate rechecks dependency completion. Automated evidence is gate-eligible only when emitted by the current registered task owner; another registered agent may run diagnostic verification but cannot satisfy the gate, an ownerless task cannot emit gate-eligible automated evidence, and a reclaim cannot consume the previous owner's pass.
`apkit task verify <task-id> --record --owner <task-owner> --check <check-id> --result <pass|fail> --evidence <reference> [--summary <text>]` records an externally-observed result for a declared manual or `live` check. It requires the registered task owner, a bounded (240-character) non-empty observer evidence reference, and a `doing`/`review` task; it binds the current baseline/candidate subject and appends a typed gate-eligible record. `--summary` is bounded narrative (at most 1000 characters) and is stored separately from the short evidence reference. If the check declares `artifact`, that exact single-line (maximum 240 characters) artifact reference is copied separately into the record; APK does not validate external artifact existence or integrity. Automated checks are rejected (run `apkit task verify` instead), so the surface cannot launder automated verification. Record-only flags are rejected unless `--record` is present, and a later `apkit task verify` shadows the recorded observation until it is recorded again.
After `apkit claim`, verification compares changed paths with the claim baseline in `.agentic/task-baselines.jsonl`, excludes unchanged pre-existing dirty files and workflow bookkeeping, and reports attributed scope violations. Baseline diagnostics are included in the machine-readable `verifyTask` result.
`apkit task policy <task-id>` resolves low/medium/high risk defaults and additive classification tags. It prints automated verification, scope, review, and evidence requirements plus actionable blockers and diagnostics; it does not enforce completion or mutate the task.
`apkit review` with `--reviewer` creates a separate `review-...` run, rejects self-review by the implementation owner, and records `pass`, `changes_requested`, or `fail` with optional findings. `--prompt` prints the evaluated HEAD, baseline/candidate/worktree identity, changed paths, acceptance criteria, scope, and adversarial inspection guidance without writing evidence.
`apkit task gate <task-id> [--json]` and `apkit done <task-id> --owner <agent-id>` use the same evaluator. The text default is unchanged. `--json` emits `apk-task-gate-v1` with the existing gate projection (candidate subject and changed files, policy including assurance level and triggers, verification results, review state and `reviewVerdict`, evidence IDs, blockers, diagnostics and comparison status) plus task `state` and canonical `nextRole` (`implement`, `review`, `fix`, `verify`, or null) while preserving the pass/blocked exit code and performing no mutation. A null next role never implies completion; only the owner's passing `apk done` transition can mark a task done. The gate rejects unfinished dependencies, scope violations, unresolved policy blockers, and missing/failed/stale/different-candidate verification or independent-review evidence. A successful done transition records a completion evidence set; there is no `--force` bypass. When the semantic-review budget is exhausted, the gate reports `Review budget exhausted` plus the structured budget/decision state (`Human decision: ...` when one exists); record an operator decision with `apkit task decision`. For an urgent interruption, `accept-attribution` may name full single-parent commit SHAs; each SHA covers only its own commit, every unapproved commit is checked independently, same-path approved/unapproved history and transient reverted paths fail closed, and current working-tree edits remain blockers.

For a task tagged `review-independent`, inspect the installed build before
supervised use. Run `apkit tasks inspect --ids 0007 --include policy --json`
with the actual task ID. Require a complete matching row without policy
blockers. In `policy.requirements` check `assurance` is `independent` or
`diverse`, `independentReview` is true and `reviewLevel` is `independent`.
Require an entry in `policy.requirements.assuranceTriggers` with
`id` equal to `review-independent` and `raisesTo` equal to `independent`.
Confirm the same values and trigger in `apkit task gate 0007 --json`.
Another tag such as `provenance` can produce the same assurance level
on a build that ignores the explicit review requirement. If either reader
is unavailable, inconsistent or weaker, hold the assignment. Older tools
can echo an unknown tag without enforcing it. `INTERACTIVE` alone only
opts in to a client workflow. Clients check launch authority and model
diversity separately.

Task policy output explains canonical assurance (`none`, `self-check`, `fresh-context`, `independent`, `diverse`), stable escalation triggers, and bounded review budgets. Budget exhaustion is a visible gate/status blocker; it never silently downgrades assurance.
`apkit audit` uses static inspection only. It reports lightweight readiness facts such as package scripts, lockfiles, CI presence, env examples, tests, license, README, Docker files, monorepo indicators, and TypeScript strict mode. It writes two canonical report files, `docs/audit-report.md` and `docs/project-map.md`; these paths are fixed and do not follow a custom `docsDirectory`. Both report paths are resolved and contained before the first write, so a symlink final component, a symlinked ancestor, or an escaping path is refused without a partial report write. This is a best-effort pre-mutation check with the same residual TOCTOU boundary as other contained writes.
`apkit attention` next actions are state-aware: a blocked, todo, or ownerless task inherits the lifecycle action from `status` (for example resolving its first blocker) and never receives a review action that its state refuses. Operator-only conditions come from structured gate/review budget facts, not from blocker message text; this also applies to blocked, todo, and ownerless tasks, which keep their lifecycle-derived `nextAction` and set `needsHuman=true` when a structured operator-only condition exists; they do not name a doing/review-only command such as `apk task decision` that their state would refuse.
`apkit quality detect` reports stable capability IDs (`typecheck`, `lint`, `tests`, `build`, `coverage`, `hooks`, `ci`) with sorted evidence and policy disposition. Configure only explicit `quality.required` or `quality.recommended` IDs in `.agentic/config.json`; defaults require nothing. Missing optional capabilities produce recommendations and a successful diagnostic, while missing or unknown required capabilities fail. The detector never executes package scripts, installs dependencies, or writes repository files.
`apkit suggest-context` is heuristic and local. It scans bounded project paths and suggests candidates; it does not guarantee deep code understanding.
It also reads local Git changes and simple relative JavaScript/TypeScript imports when available, then ranks affected modules and related tests ahead of unrelated lexical matches. Unsupported project shapes use deterministic path/keyword fallback. Output separates context suggestions from edit targets and never emits task-forbidden files as edit targets.

## Supported values

Operating modes:

- `discovery`
- `mvp`
- `product`
- `production`
- `maintenance`
- `audit`
- `adopt`

Prompt agents:

- `agents`
- `claude`
- `codex`
- `gemini`
- `opencode`
- `cursor`

Task states:

- `todo`
- `doing`
- `review`
- `done`
- `blocked`
- `canceled`

Export targets:

- `agents` - full common policy (`AGENTS.md`).
- `claude` - writes `AGENTS.md` plus a thin `CLAUDE.md` import.
- `gemini` - writes `AGENTS.md` plus a thin `GEMINI.md` import.
- `codex`, `opencode`, `cursor` - compatibility aliases that write `AGENTS.md`, which those harnesses read directly.

Only `AGENTS.md` contains the full common policy. `CLAUDE.md` and `GEMINI.md`
are thin `@AGENTS.md` imports. Legacy `.codex/instructions.md`,
`.opencode/AGENTS.md`, and `.cursor/rules/*.mdc` files are no longer generated;
`apkit export --report-legacy` previews them and `apkit export --cleanup-legacy`
removes only exact unmodified generated files while preserving customized ones.

Sync targets:

- `agents`
- `claude`
- `codex`
- `gemini`
- `opencode`
- `cursor`

Sync targets use the same canonical set and aliasing as export targets.

`apkit task provenance <task-id>` is read-only. Human output summarizes participants, runs, commits, changed files, evidence freshness, superseding links, and the exact completion evidence set. `--json` emits the same bounded fields for automation; unavailable Git or historical links appear in `diagnostics` rather than causing non-code task history to disappear.

`apkit status` keeps the existing repository counts and latest-run summary, then lists active tasks with owner, risk/effective policy, dependency readiness, verification progress, scope, review, evidence, gate state, and a bounded next action. `apkit status --detail` adds blocker reasons, candidate/provenance identities, and bounded diagnostics. `apkit status --json` and `apkit tasks --json` emit deterministic machine-readable projections with the same filtering as their human output; `apkit help` is an alias for `--help`. Status reuses the completion gate and provenance reader; it does not resolve policy independently.

## Behavior principles

- Commands should be deterministic.
- Commands should read the repository state, not chat history.
- Commands should make the selected context explicit.
- Commands should be usable in both greenfield and brownfield repos.
- Commands should not imply deep code understanding, web UI, SaaS, or autonomous agent execution unless that behavior is implemented.

## Worker cycle for a Git consumer

Use an admitted binary and a registered owner. The table shows the
public surface for [a strict v1 reader](api-v1.md#a-strict-worker-cycle).
Keep stderr separate. Errors may produce no JSON. An exit code alone
cannot distinguish a recorded negative verdict from a rejected request.

| Command | Exit and response | Consumer action |
|---|---|---|
| `tasks inspect --ids <id> --include deps,policy --json` | 0 complete `apk-tasks-inspect-v1`, 1 unavailable, 2 invalid request | Check IDs, dependencies, blockers and actual policy support. |
| `work preview <id> --role <role> --owner <actor> --target <target> --json` | 0 clean `apk-work-preview-v1`, 1 diagnostics or error | Bind resolved role, inputs and digest. No run exists yet. |
| `work <id>` with the same flags and `--expect-input <inputId> --json` | 0 issuance wrapper, 1 refusal | Match the preview and `workerPackage` (`apk-worker-v1`), run, actor and provenance. Save the activation. A review can say `pending review result` here. |
| `work result <id> --owner <actor> --result-json <result> --json` | 0 completed, 1 recorded changes_requested or failed, or refusal | Validate the nested v1 result, evidence and next role. An empty, malformed or lost reply requires reconciliation. |
| `task verify <id> --owner <owner> --profile all --plan --json` | 0 available plan, 1 hold or error | Check `apk-verification-plan-v1`, candidate, blockers, planned checks and missing evidence. |
| `task verify <id> --owner <owner> --profile all --expect-plan <planId>` | Text, 0 pass or 1 failure | Verify the committed output. Read current check IDs and evidence IDs from the gate. |
| `task gate <id> --json` | `apk-task-gate-v1`, 0 pass or 1 blocked when evaluated | Match the subject and current evidence. An explicit null next role can accompany blockers. |
| `task provenance <id> --json` | 0 observation, 1 error | On restart match activated worker runs to evidence, original subjects, findings and output identities. |
| `work <id> --role fix` with the guarded issuance flags above | Same issuance contract | Check handoff run, status and findings against the current objection. Commit, verify and obtain a new review. |
| `done <id> --owner <owner>` | Text, 0 completed or 1 refusal | Require owner authority and the live gate. Commit the lifecycle tail separately. |
| `task receipt <id>` | JSON by default on success | Require an observed receipt for the original reviewed SHA, passing review if required, matching lifecycle tip and a successful historical gate. |

## Review migration after v0.6.6

On main, submit a clean v1 review with `--role review --status completed` and no reason or findings. On pass each optional finding or reason must be a single line beginning with `advisory: ` and nonblank content. Plain LGTM prose, conflicting evidence and extra verdict fields are rejected. Report defects as `changes_requested` with a reason. Never relabel a blocker as advisory. The standalone review command enforces the same rule on pass findings. `apk --help`, `apk work --help` and `apk review --help` print this migration guidance, while historical records remain readable and normal statuses, text gate output and exit codes stay unchanged.

Choose either a complete worker result JSON or individual result fields. Avoid duplicate scalar options. A rejected submission has no new verdict. Check the run before correction. Default gate text and exit codes remain available. The v0.6.6 tag lacks gate JSON. Both v0.6.8 and v0.6.9 support it. A fix may now hold for incomplete provenance or ambiguous ordering. See [examples](assurance-campaign.md).

## Standalone qualification harness

Run `scripts/standalone-qualification.mjs` alongside `pnpm release:check`.
It exercises installed aliases in isolated disposable Git fixtures.
For a new candidate after v0.6.14, explicitly pass `--prior-ref v0.6.14`.
The default remains v0.6.6. To replay the [published v0.6.14](delivery/workflow-v0.6.14-post-release.md)
checks, use a clean full-history checkout with both annotated tags
available. Use Node.js 22.24.0 and pnpm 12.31.0. Set `reports` to the
absolute path of a new directory outside the checkout.

```sh
set -eu
export GIT_NO_REPLACE_OBJECTS=1
candidate=aa78143ffb026042a0827e400c3bb5d463497039
test "$(git rev-parse HEAD)" = "$candidate"
test "$(git rev-parse refs/tags/v0.6.14)" = 13a5397e80d27eec0e2a5e9f98f4eadd2e3c20cf
test "$(git rev-parse 'refs/tags/v0.6.14^{commit}')" = "$candidate"
test "$(git rev-parse refs/tags/v0.6.13)" = d78812979087d27f06fb86d4ec8a056fc74aa3ee
test "$(git rev-parse 'refs/tags/v0.6.13^{commit}')" = 81cfe5205fde6d68d4e5b8653c78448680c66c81
pnpm install --frozen-lockfile
node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.13 --output "${reports:?}/local.json"
node scripts/standalone-qualification.mjs --mode pre-tag-sha --ref "$candidate" --package-dir . --prior-ref v0.6.13 --output "${reports:?}/pre-tag.json"
node scripts/standalone-qualification.mjs --mode post-tag-ref --ref v0.6.14 --package-dir . --prior-ref v0.6.13 --output "${reports:?}/post-tag.json"
```

For v0.6.12 and later, also follow the [installed collaboration checks](releases/intermediate.md#standalone-qualification-harness).
Use `--prior-ref v0.6.13` for all three replays shown above.

The harness records redacted `apk-standalone-qualification-v1` JSON evidence, rejects missing evidence and failed commands, detects stale `dist`, and documents mode, matrix coverage and actual toolchain limits in [the standalone qualification policy](releases/intermediate.md#standalone-qualification-harness).

## Reclaim after interruption

Use `apkit task provenance <task-id>` and `apkit task gate <task-id>`
before `apkit claim <task-id> --owner <agent-id>`. A mixed completion
refusal includes the full offending commit and example paths. Preserve
the branch and review the [recovery procedure](guides/dag-integration-recovery.md#mixed-completion-during-a-pause).
No command splits the commit or infers ownership of shared progress.
