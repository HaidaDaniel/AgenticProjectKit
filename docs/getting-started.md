# Getting Started

This guide takes a repository from an exact APK install to one completed sample task. Commands use the package-local `apkit` executable; APK does not launch an AI agent for you.

## Prerequisites and support boundary

A first install needs Git and network access. The package declares Node.js `>=22.22.1`.
The [published tag checks](delivery/workflow-v0.6.14-post-release.md#checks-of-the-published-tag)
used Linux x64, Node.js `22.24.0` and pnpm `12.31.0`. See the
[maturity and compatibility policy](product/maturity-and-compatibility.md)
for other toolchains and platform limits. For an [offline reinstall](delivery/workflow-v0.6.14-post-release.md#checks-of-the-published-tag),
preserve both the pnpm store and the metadata cache.

## 1. Install the exact release in the target repository

From the repository root, install the validated release tag as a development dependency:

```bash
pnpm add -D agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.14
```

Inspect `package.json` and `pnpm-lock.yaml` before committing. pnpm can save
`github:HaidaDaniel/AgenticProjectKit#v0.6.14`. Check that the lock resolves
this tag to `aa78143ffb026042a0827e400c3bb5d463497039`. If pnpm created
a tooling-only manifest, set `"private": true` when it must stay unpublished.
Ignore `node_modules/` in Git.

Confirm the saved lock and the local executable.

```bash
pnpm install --frozen-lockfile
pnpm exec apkit --version
pnpm exec apkit doctor --json
pnpm exec apkit --help
```

Expect `agentic-project-kit 0.6.14` and `result=observed`. Check that
`locked.status` is `matched` and `locked.commit` is the SHA above.
Compare the installed manifest and
distribution hashes with the [published values](delivery/workflow-v0.6.14-post-release.md#installation-by-full-commit).
The launcher and installed package should report the same digests.
An [installation report](guides/installation-identity.md)
describes local observations. It grants no permission to enroll a repository
or change an existing pin. Avoid `#main` for reproducible installs.

### Upgrading an existing installation

The tested upgrade starts at v0.6.13. For older projects, review the
[previous release](releases/v0.6.13.md) and its migration requirements first.
[Git collaboration](guides/collaboration.md)
is optional. Existing projects can keep their branch policy and journals.

Before changing the pin, stop APK writers across linked checkouts. Preserve
the manifest, lockfile, task files, journals and Git common directory.
Keep one writer version per Git common directory. For a supervised project,
follow the [migration guide](guides/consumer-migration.md) before invoking
project aliases. Replacing the [0392 pin](releases/orchestration-pin.md)
requires separate approval.

Run the [upgrade check](guides/installation-identity.md#upgrade-readiness)
of the new version by absolute path from the project root before changing any
files. Check [free-form dependency text](guides/consumer-migration.md#free-form-dependency-text)
on active cards and preserve the history on closed cards.
Resolve reported blockers and review the rollback notices. Keep custom
instructions when comparing the generated files.

Check `node --version` and `pnpm --version` **inside the project**.
A `packageManager` pin can override a newer global pnpm. The kit declares
pnpm `^12.29.0`. For the verified toolchain, use `"packageManager": "pnpm@12.31.0"`
in the root manifest and align CI after checking the host's requirements.
Review any changes to workspace settings, overrides and permitted builds.
On a clean branch with no installed modules, use the install command above.
When migrating an existing installation across pnpm majors, `pnpm add`
can stop with `ERR_PNPM_UNEXPECTED_STORE` because the existing modules
point to the previous store. In a disposable checkout, set both the
manager and the exact APK dependency in `package.json` first. Keep the
lockfile, run `pnpm install --no-frozen-lockfile` and let pnpm recreate
its modules for the new store. Review the generated lock diff. Reject
unexpected dependency changes and repeat with `pnpm install --frozen-lockfile`.

If the upgrade check reports `export-stale`, run `pnpm exec apkit sync --write`,
review the Git diff and restore any custom text by hand. Check again after
rollback with the old binary.

Export [completion receipts](guides/collaboration.md#export-and-check-a-minimal-completion-receipt)
again from the original journals if v0.6.13 took the commit from a review.
Review warnings about local files missing from a commit before closing a
task. The receipt omits these warnings.

Run `pnpm exec apkit doctor --json`. If `locked.status` is `unknown`,
check the [two common causes](guides/installation-identity.md#when-a-git-install-returns-unknown).
Keep the original lock and pause rollout if the reviewed archive and
installed files cannot be confirmed.

Test rollback on a disposable copy first. Restore the previous manifest
and lock together, reinstall with `--frozen-lockfile` and check existing
records read-only. The [v0.6.14 rollback check](delivery/workflow-v0.6.14-post-release.md#checks-of-the-published-tag)
confirmed that v0.6.13 read tasks, evidence and passing gates on the test
copy. v0.6.13 still rejects ambiguous repeated dependencies on closed cards.
Test your own history with that reader before rolling back.
For older releases, also check the [outcome downgrade boundary](guides/consumer-migration.md#outcome-and-conditional-work-downgrade-boundary).
Preserve the lock and check the archive and installed files independently.

The [v0.6.6](releases/v0.6.6.md) rollback test covered
a bounded example. Older readers may reject attribution beyond 64 commits
or 128 paths. Stop on refusal and preserve the records for investigation.

## 2. Initialize or adopt the repository

For a new project, create the starter files:

```bash
pnpm exec apkit init
```

In the walkthrough this printed `Initialized Agentic Project Kit` and `Created 21 file(s).` The exact count may change by release.

For an existing project, first preview and inspect every proposed change, then apply adoption:

```bash
pnpm exec apkit adopt --preview
pnpm exec apkit adopt --apply
```

`init` creates project docs, `.agentic/config.json`, `.tasks/0001-start.md`, `.gitignore`, and `AGENTS.md`. Adoption preserves existing docs and custom instructions and creates only missing kit files plus an explicit compatibility marker when required. Inspect `git status --short` and the generated files. APK's full common policy is `AGENTS.md`; `CLAUDE.md` and `GEMINI.md` are thin imports, while Codex, OpenCode, and Cursor read `AGENTS.md` directly. See [agent exporter behavior](agent-exporters.md).

Check generated instruction files. Only write when they are missing or stale and you have reviewed those paths:

```bash
pnpm exec apkit sync
```

In the v0.4.7 clean-directory run, the first check reported stale `AGENTS.md` and missing `CLAUDE.md` and `GEMINI.md`; `sync --write` updated or created those files, and the next check reported all three current. Review the resulting diff before committing. If the first check already says all generated files are current, skip `--write`.

When the check reports generated files that you reviewed and want to update, write and check them again:

```bash
pnpm exec apkit sync --write
pnpm exec apkit sync
```

Inspect the workflow state:

```bash
pnpm exec apkit status
```

An initialized repository starts in `mvp` mode with task `0001 Start Project` in `todo`. It is a planning prompt, not a completed project task; status may show that it still needs verification evidence. Use it to define the next implementation task. Status and the gate report current evidence instead of implying that setup alone completed work.

After syncing instructions, the walkthrough's status began with:

```text
Mode: mvp
Config: ok
Tasks: todo:1, doing:0, review:0, done:0, blocked:0, canceled:0, archived:0
Next task: 0001 Start Project
Generated instructions: current:3, missing:0, stale:0
```

The sample below creates task `0002` directly and leaves the starter planning task open; in your project, you can instead use `0001` to define the first real task.

Before starting task work, commit the reviewed installation and initialization files so verification has a Git baseline. Stage only the paths you inspected. In an existing project, keep unrelated application changes out of that checkpoint.

## 3. Create and review a task contract

This sample adds one short project note. `--template docs` supplies documentation-oriented context, steps, and acceptance criteria; the explicit verification flag uses APK's local lint instead of assuming the application has a test script.

```bash
pnpm exec apkit task create \
  --template docs \
  --title "Write the first project note" \
  --goal "Add a short note that describes the project." \
  --scope docs \
  --allowed docs/project-note.md \
  --verification "pnpm exec apkit lint --json"
```

Expected result:

```text
Created: .tasks/0002-write-the-first-project-note.md
```

The number depends on the repository's existing tasks. Read the new task file and confirm its goal, allowed path, acceptance criteria, and verification command. Commit the reviewed task contract before claiming it.

Register the agent that will own the work, then claim the task:

```bash
pnpm exec apkit agent register --id codex-a --platform codex --model gpt-6
pnpm exec apkit claim 0002 --owner codex-a
```

Replace the sample agent ID, platform, and model with the identity used in your environment. The task changes to `doing` and records the owner. For the sample above, the output is:

```text
Task: 0002
State: doing
Owner: codex-a
```

## 4. Prepare the implementation handoff

Ask APK for the implementation package and prompt:

```bash
pnpm exec apkit work 0002 --owner codex-a --target codex --role implement
```

The output includes a run ID and paths to `package.json`, `metadata.json`, and `activation.json` under `.agentic/sessions/work/0002/<run-id>/`, followed by the task prompt and next-step commands. Give the prompt/package to the selected agent. APK prepares and records the handoff; it does not start Codex, OpenCode, or another runtime. The rendered prompt contains the task's allowed paths, acceptance criteria, and verification contract.

The v0.4.7 `work` output in this walkthrough printed a follow-up command using the compatibility alias `apk`. That alias remains available, but `apkit` is the canonical public name; continue with the equivalent `pnpm exec apkit` commands shown here.

The sample task allows only `docs/project-note.md`. After the agent creates and reviews that file, commit the task-owned implementation change before final verification:

```markdown
# Project note

This repository keeps project context and work plans alongside the code.
```

Stage only the implementation paths for that commit. Keep the task's lifecycle change separate for the completion bookkeeping after `done`.

## 5. Verify, review when required, gate, and finish

Run the declared verification with the registered owner:

```bash
pnpm exec apkit task verify 0002 --owner codex-a
```

For a long-running check or a verification run that leaves the task blocked, follow [verification timeout and interrupted-run recovery](guides/verification-timeout-recovery.md).

For this sample, the expected result includes `File scope: pass`, `check-1: pass`, and `Result: pass`. Verification evidence is bound to the task and current candidate.

If policy or the gate requires an independent review, first move the verified task to review. Use a different registered identity for the reviewer:

```bash
pnpm exec apkit agent register --id codex-reviewer --platform codex --model gpt-6
pnpm exec apkit review 0002 --owner codex-a
pnpm exec apkit review 0002 --reviewer codex-reviewer --prompt
```

The prompt command prints a `Review run: <review-run-id>`. Give that exact prompt and candidate to the independent reviewer. After it inspects the candidate, record its outcome with the printed run ID:

```bash
pnpm exec apkit review 0002 \
  --reviewer codex-reviewer \
  --review-run <review-run-id> \
  --result pass
```

If the result is `changes_requested`, make the requested fix, commit it, rerun verification, and prepare a fresh review. Low-risk tasks such as this sample do not require an independent reviewer.

Preview the same completion gate that `done` will enforce, then complete the task:

```bash
pnpm exec apkit task gate 0002
pnpm exec apkit done 0002 --owner codex-a
```

For the sample, gate output includes `Gate: pass` and `Review: independent review is not required`; `done` reports `State: done`. Commit the resulting task-file lifecycle update separately if it is tracked. Do not amend the implementation commit after candidate-bound verification or review evidence exists. APK never stages or commits Git changes for you; see the [task lifecycle rules](task-system.md#successful-task-commit-hygiene).

After this walkthrough, `docs/project-note.md` and task `0002` are complete. A fresh `init` also leaves its planning task `0001 Start Project` in `todo` until you use it to define the project's next real task; completing the sample does not claim the whole repository is ready.

## Walkthrough record

The flow above was run on 2026-09-26 in a clean temporary Git repository. pnpm 10.28.1 created `package.json` and `pnpm-lock.yaml` from v0.4.7 at `2797556344eb25cc34d3f51afbe10532147aca85`. `init` created 21 files, and after generated-file sync the repository contained `AGENTS.md`, `CLAUDE.md`, and `GEMINI.md`. The task contract was `.tasks/0002-write-the-first-project-note.md`; the committed output was `docs/project-note.md`. Local verification passed one required lint check, the gate passed with no review required, and `done` recorded task `0002` as complete. The walkthrough host used Node.js 24.14.0; that version is not individually validated by the current compatibility policy, so this observation does not extend the documented support boundary.

For APK source development rather than use inside an application repository, follow the [contributor checkout guide](../CONTRIBUTING.md#start-from-a-checkout).
