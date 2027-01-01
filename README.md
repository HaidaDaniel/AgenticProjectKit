# Agentic Project Kit

Agentic Project Kit (APK) is a repository-local CLI for structured AI-assisted development. It helps individual developers and teams keep project context, bounded tasks, and review evidence available across coding agents and sessions.

APK gives maintainers a repeatable way to describe work, limit the files a task may change, verify a committed candidate, and see whether required review and evidence are current. Repository documents and configuration remain the source of truth.

## Quickstart

Check `pnpm --version` in the target repository. The source checkout pins
pnpm `12.31.0`. For an older project, read the [upgrade procedure](docs/getting-started.md#upgrading-an-existing-installation)
before changing its pin. Install the validated release tag in the target repository:

```bash
pnpm add -D agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.14
pnpm install --frozen-lockfile
pnpm exec apkit doctor --json
pnpm exec apkit --help
```

Check for `result=observed` and `locked.status=matched` at commit
`aa78143ffb026042a0827e400c3bb5d463497039`. Compare the installed
manifest and distribution hashes with the [published values](docs/delivery/workflow-v0.6.14-post-release.md#installation-by-full-commit).
See [installation diagnostics](docs/guides/installation-identity.md) if
the result is `unknown` or `mismatch`.

For a new project, create the starter files:

```bash
pnpm exec apkit init
```

For an existing project, preview adoption first with `pnpm exec apkit adopt --preview`. Review the proposed changes before applying them. The [Getting Started guide](docs/getting-started.md) covers the full workflow; the [brownfield guide](docs/guides/brownfield-adoption.md) explains safe adoption.

The CLI also supports `pnpm exec apkit --version` (aliases `apk` and `agentic-project-kit`). It reports the installed APK package version independently of the host project's manifest and Git state.

## What APK provides

- `init` and conservative `adopt` commands for repository-local project context.
- Task contracts with dependencies, allowed paths, acceptance criteria, and declared verification.
- Bounded context selection and prompts for external coding agents.
- Candidate-bound verification, review, evidence, and a completion gate that checks scope and freshness.
- Generated agent instructions from shared repository policy, contract lint, readiness reports, and a quality inventory.
- Optional packaged planning skills, including `apk-task-author`, `apk-task-split`, and task/project clarification assets; they are manually invoked and never replace the task lifecycle.
- `apkit skills` lists and previews packaged skills; `apkit skills materialize <skill> --apply` explicitly writes a project-local `.agents/skills/<skill>/SKILL.md` without touching provider-global state.

Skill apply uses descriptor-relative traversal with no-follow flags where Node exposes it. On
Windows and other platforms without that API, APK uses a bounded path-based fallback: it rejects
pre-existing symlink/junction/reparse redirects, validates the canonical parent immediately before
mutation, creates files exclusively, and replaces updates through a same-parent temporary file.
Node cannot prevent a hostile concurrent namespace replacement in that fallback, so the guarantee
does not cover that threat model. Preview and show remain available on every supported platform.

APK prepares and records the workflow around coding agents; it does not launch or supervise their models, sessions, or processes. It has no hosted account or project database. The task system keeps unavailable or stale evidence visible instead of treating it as a pass.

## Git workflow

Run `pnpm exec apkit doctor --json` to check the [installed package](docs/guides/installation-identity.md).
For an existing task, inspect `pnpm exec apkit workspaces plan --task <id> --json`
before creating a branch. The [branch guide](docs/guides/branch-policy.md)
explains how to map existing branches in `warn` mode, check the baseline
and integration target, and prepare a checkout using the returned plan ID.
For automation, require a successful plan and a `planId` of 64 lowercase
hexadecimal characters before passing it to `--expect-plan`. Without a
policy, projects keep their existing conventions. APK works independently
of Orchestrator.

## Maturity and compatibility

The current validated installable release is [v0.6.14](docs/releases/v0.6.14.md).
This release fixes completion receipts and branch comparisons. It warns
when files in task scope are missing from the commit. Review the
[upgrade and rollback steps](docs/getting-started.md#upgrading-an-existing-installation)
before switching from v0.6.13.
The release note preserves the pre-publication snapshot. Use the
[release index](docs/releases/index.md) for current status.
The package declares Node.js `>=22.22.1`. The [published tag installation](docs/delivery/workflow-v0.6.14-post-release.md#checks-of-the-published-tag)
was verified on Linux x64 with Node.js `22.24.0` and pnpm `12.31.0`.
End-to-end macOS and Windows installs remain unverified. A first install
needs Git and network access. For an [offline rebuild](docs/delivery/workflow-v0.6.14-post-release.md#checks-of-the-published-tag),
retain both the pnpm store and its metadata cache.

See the [maturity and compatibility policy](docs/product/maturity-and-compatibility.md) for the evidence and support limits.

## Explore the documentation

- [Documentation home](docs/index.md) — choose a guide by audience and question.
- [Core concepts](docs/concepts.md) — understand tasks, repository context, evidence, and gates.
- [CLI and configuration reference](docs/cli-commands.md) — find command syntax and workflow settings.
- [Constrained and local-first execution](docs/guides/constrained-local-execution.md) — review offline and limited-environment guidance.
- [Release index](docs/releases/index.md) — browse versioned release notes and validation records.
- [Roadmap](docs/roadmap.md) — distinguish shipped capabilities, current readiness work, and deferred plans.

## Open source

- [GitHub repository](https://github.com/HaidaDaniel/AgenticProjectKit)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [MIT License](LICENSE)

## Install APK in another repository

APK is distributed as a repository-local development dependency pinned to a validated Git tag. `pnpm exec apkit` selects that repository's installed executable; the `apk` and `agentic-project-kit` names remain compatibility aliases. This tooling dependency does not make the application itself a Node.js project.

Before upgrading, read [restart inspection](docs/guides/restart-inspection.md)
and [consumer migration](docs/guides/consumer-migration.md). Keep one APK writer
version across linked checkouts and test [rollback](docs/getting-started.md#upgrading-an-existing-installation)
on a disposable copy. The [supervised pin](docs/releases/orchestration-pin.md) stays separate.

For upgrades, use a validated release tag and review both `package.json` and `pnpm-lock.yaml`. Do not use `#main` for a reproducible project pin. See the [install and recovery instructions](docs/getting-started.md) and [distribution research](docs/research/non-node-apk-installation-and-distribution.md).
