# Testing Strategy

The implementation should use tests to protect the CLI and repository generation workflows.

## Test layers

- unit tests for config and task parsing;
- unit tests for template rendering;
- unit tests for exporter logic;
- integration tests for CLI commands;
- smoke tests for CLI help, audit, and sync behavior;
- smoke tests for log migration and analytics summary behavior;
- repository fixture tests for scanning and adoption flows.
- cross-tool quality capability fixtures for TypeScript/pnpm, alternative lint/test commands, missing optional coverage/hooks/CI, and unsupported repositories.
- bounded dogfooding fixtures for prompt/session/result lifecycle, failure preservation, and optional usability metrics.

## v0.1 focus

- ensure the CLI can start;
- ensure config and task schemas validate correctly;
- ensure task and context generation logic is stable;
- ensure exported instruction files match the neutral policy.

## Test rules

- keep tests close to the behavior they verify;
- test task and context contracts explicitly;
- include regression coverage for exporter output where practical.
- keep CLI smoke tests temp-directory based and deterministic.
- Exercise task timeline intervals, missing dates and event bounds in `src/core/tasks/timeline.test.ts`. Keep actual journal reads, redaction and write detection in the CLI fixture. Both files run under `pnpm test:source`.
- verify team analytics with sharded log fixtures.
- keep dogfooding evidence separate from automated tests and benchmark fixtures; never treat a failed session as a pass.
- cover legacy verification evidence round trips, evidenceRef/summary bounds and alias conflicts, and task-create path-overlap preflight with focused parser, lint, and CLI fixtures.
- assert that typecheck-only lint scripts are not source-lint evidence and that quality JSON is deterministic and mutation-free.
- compare source and compiled CLI help and init output; exercise the committed-dist guard with compiled TypeScript and copied template inputs, including stale and rebuilt output.

## Repro-first debugging

Bugfix task contracts (the `bugfix` typed template) default to a repro-first sequence: attempt a failing signal before changing implementation, minimize the reproducer when economical, keep competing hypotheses distinct from proven root cause, add bounded instrumentation only where it distinguishes hypotheses, apply the smallest safe fix, then show the failing signal no longer occurs and add practical regression coverage.

Reproduction is best-effort, not a universal gate. For flaky, UI-only, provider-dependent, or otherwise locally impractical defects, a captured observation with environment, attempts, and explicit unknowns may stand in for a red automated test. A plausible hypothesis plus a successful patch does not by itself establish root cause, and an unreproduced defect is not reported as fact.

## APK-local quality guardrails

AgenticProjectKit itself uses separate `pnpm typecheck` and `pnpm lint` commands. `typecheck` runs `tsc --noEmit`; `lint` runs the TypeScript-aware ESLint configuration against `src/`. `pnpm quality:static` runs those checks, documentation-checker tests, and documentation consistency without application tests. `pnpm quality` adds one uninstrumented source suite for development. `pnpm quality:ci` composes static quality and one source suite under coverage; it does not also run `quality` or uninstrumented source tests.

`pnpm test:coverage` uses c8 with text and `coverage/coverage-summary.json` reporters and runs `pnpm test:source`. It merges V8 coverage incrementally (`--merge-async`); the synchronous merge exceeded the default Node heap on a 7 GB host. The documentation-consistency suite runs separately with `pnpm test:docs`; mixing its `.mjs` file into the source runner previously produced an incorrect measurement. Thresholds remain 90% lines, 90% statements, 95% functions, and 78% branches.

`test:source` compiles the selected source tests and implementation once into a unique ignored `node_modules/.cache/apk-source-tests-*` workspace with source maps and copied template assets. CLI integration subprocesses share that fresh build rather than loading/transpiling the entire source graph again. Core tests and subprocesses use the same compiler so coverage never merges incompatible tsx/tsc function ranges. Subprocesses enable source maps so V8/c8 can map execution to TypeScript even after temporary output cleanup. A direct `tsx --test src/cli/cli.test.ts` run still builds a fresh integration CLI once. Direct source-versus-committed CLI help/init and asset parity smoke remains distinct; tests never silently substitute stale `dist`. Only the two alternate-tsx parity subprocesses disable V8 coverage; all ordinary integration and core tests remain instrumented. The compact source reporter preserves failures, error details, diagnostics, captured output, and totals while omitting successful test names.

Node parallelizes tests only across files, so `scripts/test-source.mjs` runs the largest files as several shard processes. Each shard registers every Nth top-level test of its file, and together the shards run each test once. Top-level tests in those files must therefore be independent and registered in a deterministic order. Concurrency equals the available CPU count. On a 4-core, 7.6 GB host the uninstrumented suite fell from 13:55 to 6:36 (single runs, with some unrelated load). Do not move fixtures to `/dev/shm`: Git reports a filesystem boundary there, and the attention projection test then failed intermittently under load.

`pnpm release:check` runs `quality:ci`, one clean build, built-CLI contract lint, check-only sync, and report-writing audit. Run it on a disposable checkout when frozen-candidate validation requires no report writes. After installing dependencies, run `pnpm setup:dev` once to install local Husky hooks and restore stub executable permissions. Pre-commit runs staged source lint; pre-push runs only typecheck, source lint, whitespace and committed-`dist`/clean-tree drift checks. Full tests, coverage, and build are not repeated by the hook. Hook success cannot replace candidate-bound verification, independent review, the gate, or hosted CI. Candidate and lifecycle-bookkeeping commits remain separate, and evidence-bound candidates are never amended.

Hooks can be intentionally bypassed for an exceptional commit with `git commit --no-verify`; Husky's supported disable path is `HUSKY=0` for the command (PowerShell sessions can set `$env:HUSKY=0`).

## CLI test layers

`src/cli/command.test.ts` holds parameter/error matrices, calibration precedence and pure routing
checks. It calls the actual public dispatcher and core services in the isolated Node test-file
process. A serialized adapter captures console streams and restores cwd/console in `finally`;
unexpected throws propagate rather than becoming a synthetic successful command. It does not
change environment variables, launch CLI subprocesses, or mock domain behavior.

`src/cli/cli.test.ts` retains real-process smoke for every public command, global help/unknown
command exit streams, source-versus-shipped parity, end-to-end worker/review/gate flow, concurrent
worker-result append, lock/worktree lifecycle, and developer-local language/environment checks.
The handler help-option matrix runs in-process; one real-process help dispatch per public command
still protects entrypoint/registry wiring. Both files run once under the same source compilation
and unchanged coverage thresholds. Only move a scenario when fresh-process or environment
isolation is not the property it proves; document retained boundary coverage. See
[Task 0194 measurements](../research/cli-test-layering.md).

## CI planning by maturity

CI is not a default stage gate. Planning should match checks to the project mode and the task's actual risk:

- discovery/prototype: no CI by default; exercise the experiment with the smallest useful check.
- MVP: prefer local lint, typecheck, focused tests, and build or smoke checks; optional fast hooks are useful when they shorten feedback. Do not add mandatory CI merely because it is a best practice.
- product: after MVP acceptance is recorded or explicitly confirmed, recommend a minimal clean-checkout CI when it adds useful feedback.
- production: use checks sufficient for real users, integration, publication, and security.
- maintenance: preserve existing required checks and add focused regression protection.

A pre-MVP CI exception needs a verifiable reason: automated deployment, multiple active developers, release or security requirements, a reproducible clean-checkout problem, or an established repository quality policy. `quality.required` and explicitly approved task contracts override the default; `quality.recommended` stays recommended. APK does not add a CI engine, a mandatory gate, or a global maturity schema.

## Clean-checkout CI

`.github/workflows/quality.yml` uses one bounded Ubuntu job for pull requests and `main` pushes. It asserts the checked-out revision equals `GITHUB_SHA`, installs Node.js `22.24.0` and pnpm `12.29.0` with `pnpm install --frozen-lockfile`, and runs this deterministic sequence:

```text
pnpm release:check
Verify committed dist is current
git diff --check && reject tracked/unexpected untracked drift
```

The runner is disposable, so audit output cannot affect a developer checkout. `build` clears generated `dist/` before compilation; the currency check rejects tracked, untracked, or ignored build output, including recursively copied `.hbs` assets. The final drift check also catches later mutation. One concurrency group per branch/PR cancels superseded runs; canceled runs are not passes. Hosted status/URL and exact SHA remain separate evidence; CI does not replace task review/gate or frozen-candidate proof. No retry, matrix, credentials, publish, deployment, or adopted-repository workflow generation belongs in this check.

## Integrated backlog, scratch, and CI regression

`src/cli/backlog-integration.test.ts` composes the new surfaces on disposable repositories: greenfield init -> backlog -> promote -> verify -> done -> archive, existing-repository adoption preview/apply, deferred backlog separation from blocked tasks, scratch ignore semantics, generated-instruction currency, stage-aware CI guidance, promotion refusal paths, dependency/provenance checks, and Go/Python/Node downstream-shaped doctor fixtures. It also compares `readdir`/`open`/`readFile`/`opendir`/`lstat`/`stat`/`readlink` counts for `status --detail`, `attention --json`, `workers --json`, and `next-task` between identical repositories with zero, one, one hundred, and one thousand backlog cards. The diagnostic witness excludes the backlog subtree, and Git status uses a top-relative exclude pathspec for the configured backlog directory, so tracked, untracked, and renamed backlog worktree entries are absent from the snapshot identity; a companion snapshot test proves actual task-file, other-worktree, HEAD, and index changes are still detected. Staged backlog entries still change the global Git index and fail closed. The readiness decision and limits are recorded in [the integration readiness record](../delivery/backlog-integration-readiness.md).

## Proportional task verification

Run focused checks while changing code. Commit the final candidate before one canonical verification run; do not run an overlapping `pnpm test`/`pnpm quality` immediately before it. APK source tasks can declare `quality:static`, `test:coverage`, read-only APK lint, `build-current`, and diff validation. Coverage runs the source suite once; `build-current` preserves exact package currency. A changed candidate or failed/missing check needs new evidence.

Reviewers inspect the complete candidate diff and current trusted evidence, then test unresolved counterexamples. Repeating every successful full suite is not the default. Documentation-only host tasks use contract and relevant documentation/link/example checks; broader application checks are added for executable examples or runtime/configuration changes. This is exported through neutral policy, prompts, init/adopt documentation, and packaged author/split instructions. APK does not install or mandate its own ESLint, c8, Husky, CI provider, or package manager in host repositories. Other typed templates retain command examples that authors adapt with `--verification-json`.

See [research and measured results](../research/fast-proportional-verification.md).

For downstream repositories, this guard applies only when the package manifest is recognized as shipping `dist` and changed paths match APK's supported classification: compiled `src/**/*.ts` files (excluding `*.test.ts`) or `.hbs` assets under `src/core/templates/`. It does not discover arbitrary JavaScript, TSX, CSS, Rust, or other build inputs, and it is not a general build-graph analyzer. Within that bounded path surface, task contracts derive the build command from `packageManager` or exactly one supported lockfile (`pnpm`, `npm`, `yarn`, or `bun`); payload detection accounts for `files` globs, `main`/`bin` entrypoints, and the default all-files payload when a `dist` tree exists. Malformed metadata fails closed. The contract requires a usable `scripts.build`, permits `dist/**`, clears generated `dist/` before running that build, and checks tracked, untracked, and ignored output. A missing build script, unknown manager, or ambiguous lockfiles blocks an active matching source task; docs-only work is unaffected, and the check remains active if a task removes its build script while changing a packaged input.

## Frozen release validation

Task 0075 uses `prepare -> clean HEAD freeze -> non-mutating validation -> exact evidence -> independent review/gate`. Tracked inputs are frozen at HEAD; ignored build, coverage, and `.agentic` runtime records are non-candidate outputs. Final human-readable result blocks are appended after `done` and explicitly refer to the validated earlier SHA; their evidence-only commit is not a new release candidate. Any earlier tracked mutation forces a new freeze and rerun.

## Release evidence ordering

A release has two temporally distinct evidence classes. Everything claimed as **pre-tag** evidence must actually run against the exact frozen candidate SHA/tree *before* tag creation, including local quality/coverage/build/release checks, committed `dist` currency, package/bin/portable-asset payload, any declared compatibility or downstream smoke, and exact-SHA hosted CI. Only after all pre-tag criteria pass is the annotated tag created, pointing to that exact validated SHA, with the peeled commit verified.

**Post-tag** checks are a separate class: actual immutable-tag cold install with a fresh store, tag-peel verification, released package/bin identity, downstream install from the tag, and post-release self-adoption. They are recorded in a post-release artifact on `main`, never backfilled into the release-note file committed inside the tag. A release-note file inside the tag contains only facts knowable before tagging and cannot contain its own commit SHA or the later tag/CI/install identity. A published tag is never moved or rewritten, and a changed candidate forces a new freeze, rerun, and CI. This is the declarative default of the `release` typed template and prevents the v0.4.4/0133 ordering defect (Task 0138).

## CI classification regression (Task 0179)

On 2026-10-03, before implementation changes, ten focused tests produced seven failures and three passes: CI report-profile local execution was gate-eligible, manual CI declarations did not declare or emit CI evidence, and historical lower-type records plus an unrelated hosted pass could satisfy the required check. Existing automated CI checks with deterministic/integration/trusted profiles already respected the boundary. Local transcript: `/tmp/apk-0179-repro.log`. The fixtures use disposable Git repositories and synthetic CI references; they prove classification, check identity, freshness, and gate behavior, not remote service authenticity.

The regression matrix covers automated/manual CI across all four profiles, hosted report/artifact preservation, later failed local diagnostics versus a current hosted pass, external failure, and historical lower-type or wrong-check evidence. Existing tests cover stale candidate evidence, optional checks, local-only checks, and manual/live/benchmark compatibility. Task completion additionally requires an independently observed actual hosted Quality run for the committed candidate. APK records the observer's explicit assertion and does not authenticate GitHub or arbitrary evidence text.

The first full Task 0179 run also exposed two older fixtures that implicitly treated local report-profile CI as authoritative. They now record the separate hosted report before expecting a gate pass; live and optional-review assertions remain intact. Their focused rerun passed both tests (`/tmp/apk-0179-existing-fixture-regression.log`).


## Invocation-local diagnostic snapshot (Task 0229)

`status`, `status --detail` and `attention --json` share guarded, read-only inputs for one invocation. Gate/provenance retain their existing scope, attribution, evidence and review rules. Successful JSON fields and healthy projections are unchanged. A transient input change allows one fresh capture if less than five seconds have elapsed. If the deadline has been reached or the second capture also fails, the command reports `Diagnostic snapshot unavailable` without partial output. Standalone `workers` keeps its independent lightweight path.

Regression fixtures cover a 1,001-record journal, shared gate/provenance parity, one read per task/journal/registry file, cross-task isolation, new evidence and commits between invocations, changed contracts, missing/malformed/unreadable data, dirty-file and index changes, linked worktrees and closed-instance refusal. Existing CLI status/attention/workers scenarios are checked separately. Snapshot inputs are immutable; a returned Buffer cannot modify stored bytes.

The CLI fixture for Task 0422 writes to a real evidence journal in a temporary Git repository. A test clock advances on each injected write. At 4,999 ms both commands read the journal twice and succeed only if the second read is stable. At 5,000 ms each command stops after one read. The test restores the clock and journal reader before checking recovery. The core snapshot tests still use the system clock.

The disposable six-task fixture has one claimed and verified task, one registered agent, a legacy run-log location and one run shard. Counts below are instrumented API operations, not a timing claim. Missing legacy files still count as read attempts. The observer preserves `execFile`'s custom promisified `{stdout, stderr}` result. Instrumented and plain outputs match byte-for-byte, and healthy before/after projections match.

| Operation | status before | status after | attention before | attention after |
| --- | ---: | ---: | ---: | ---: |
| Task Markdown opens/reads | 63 | 6 | 69 | 6 |
| Baseline journal reads | 10 | 1 | 10 | 1 |
| Evidence journal reads | 21 | 1 | 21 | 1 |
| Agent registry file reads | 22 | 2 | 22 | 2 |
| Run-log file reads | 8 | 2 | 8 | 2 |
| Git subprocesses | 53 | 39 | 53 | 39 |
| Directory API calls | 49 | 22 | 51 | 22 |
| Metadata API calls | 4 | 252 | 4 | 252 |
| status / gate / provenance entries | 1 / 6 / 1 | 1 / 6 / 1 | 1 / 6 / 1 | 1 / 6 / 1 |

Registry and run-log counts represent one pass across their two physical legacy/sharded locations, not two logical reloads. Metadata operations are `lstat`, `stat`, `realpath` and `readlink`; directory operations are `readdir` and `opendir`. These counters do not claim to measure every kernel syscall or the cost of each operation. The consistency witness adds metadata work, including a bounded walk of canonical inputs; repositories exceeding its bound fail closed rather than receiving an unverified reused result. Raw measurements are `/tmp/apk-0229-{status,attention}-{before,after}-complete.json`, with companion output comparisons and `/tmp/apk-0229-observe.mjs` in the implementation session.

Canonical Task 0229 verification exposed the existing unavailable-launcher fixture: requiring Git for an ordinary filesystem-only directory was a regression. Snapshot creation now proves absent Git markers before its filesystem-only fallback when the Git executable is missing. Existing or inaccessible repository metadata remains unavailable; nested repository discovery and a `.git` appearing mid-invocation are regression-tested. `/tmp/apk-0229-nogit-focused.log` records eight passing focused groups including the original counterexample.

Independent review rejected `09e1460`: temporary/restored repository or external excludes could hide an out-of-scope file, and a temporary/restored clean manifest could bypass `build-current`. The witness now includes effective Git config origins and includes, platform default config paths, ignore/attribute inputs, actual alternate/shared index locations, package manifest, supported lockfile paths and dist presence. Parent metadata detects create/remove cycles for absent inputs. Git must expose its configuration input locations; otherwise diagnostics fail closed. The package contract is shared once per invocation without changing its validator. Eleven focused groups pass, including nested exclude creation/removal, included configuration, alternate index, default ignore parent creation/removal and package/lock/dist counterexamples. All three independent reproduction scripts now reject the mixed projection (`/tmp/apk-0229-independent-repros-fixed.log`). The final operation table includes this additional consistency cost.

The second independent review rejected `3596480`: absent canonical journals/stores and dangling external journal targets could be created, consumed, and removed while direct path metadata returned to absence. Canonical inputs and lazy byte inputs now witness parents and complete symlink resolution chains before content loading. Configuration receives the same guard before its first read. Regression coverage adds all seven absent stores, ordinary and linked temporary passing journals, chains, missing target ancestors, symlink ancestors, lazy inputs and cycle refusal. Fourteen focused groups plus the separate lazy-input/cycle group pass; the independent matrix now rejects all eight cases (`/tmp/apk-0229-final-inputs-fixed.log`). Metadata counts include these necessary guards; no elapsed-time improvement is asserted.

The third review rejected `8fe1839` for replacement/restoration of a non-immediate symlink ancestor. Discovery now traverses the complete ancestry and follows every link. Ordinary remote ancestors retain device/inode/mode identity plus directory/parent change-time correlation for rename/restore detection; direct parents and symlinks retain full version comparisons. This avoids treating unrelated temporary siblings as input changes. Tests cover both symlink and ordinary-directory replacement, plus unrelated sibling activity. Path discovery is deduplicated only within the invocation; closing metadata checks are never skipped or refreshed. All sixteen focused groups pass, and all prior independent reproducers reject mixed results (`/tmp/apk-0229-ancestor-focused-final.log`, `/tmp/apk-0229-ancestor-regressions.log`, `/tmp/apk-0229-ancestor-measurements.log`). Namespace counterexamples were exercised on the local Linux filesystem; this is optimistic metadata validation, not a filesystem transaction or a claim of testing every filesystem.

A follow-up implementation audit reproduced the ancestor case in a linked per-agent JSON shard, whose reader does not use the byte loader. Recursive witness discovery now registers every linked file/directory it encounters, covering task inventory, registry, runs and work sessions. Seventeen focused groups pass, including a real gate false/true/false shard reproduction and a file/directory matrix across all four recursive stores. `/tmp/apk-0229-shard-ancestor-before.log` records the pre-fix failure and `-after.log` its refusal; `/tmp/apk-0229-shard-regressions.log` records the complete focused run.
