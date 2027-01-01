# Changelog

This file is a short release entrypoint. Per-version notes are the canonical change
summaries; the [release index](docs/releases/index.md) links each retained note, tagged
source, and separate validation record without copying their details here.

## Current validated release

[v0.6.14](docs/releases/v0.6.14.md) is the latest validated installable release.
The [release index](docs/releases/index.md) tracks the validated tag separately
from the package version during preparation of the next candidate.

## v0.6.14

Upgrade from v0.6.13. The [release note](docs/releases/v0.6.14.md) covers
completion receipts, branch comparisons, legacy dependency lists, hosted
checks and warnings for local files missing from a commit. Export old
receipts again if they identified the commit from a review. See the
[installation and rollback checks](docs/delivery/workflow-v0.6.14-post-release.md)
and the [migration steps](docs/getting-started.md#upgrading-an-existing-installation).

## v0.6.13

Upgrade from v0.6.12. The [release note](docs/releases/v0.6.13.md) covers
safer task creation, an offline upgrade check, a read-only task API, branch
comparison, conditional dependencies and completion receipts. Before upgrading,
read about [free-form dependency text](docs/guides/consumer-migration.md#free-form-dependency-text)
and the [limits of a rollback](docs/guides/consumer-migration.md#outcome-and-conditional-work-downgrade-boundary).
The [post-tag checks](docs/delivery/workflow-v0.6.13-post-release.md) cover
installation, offline replay and rollback to v0.6.12. No hosted CI run checked
the tagged commit.

## v0.6.12

Upgrade directly from v0.6.9. The [release note](docs/releases/v0.6.12.md)
covers pnpm diagnostics for quoted deprecation notices, a bounded retry
when a Linux process disappears and five optional Git collaboration
commands. The [published package checks](docs/delivery/workflow-v0.6.12-post-release.md)
include installation, offline replay and rollback to v0.6.9.

## v0.6.9

The [patch note](docs/releases/v0.6.9.md) explains the workspace reader
fix and how to check archive integrity after upgrading pnpm. The
[post-tag checks](docs/delivery/workflow-v0.6.9-post-release.md)
cover the public install command, frozen offline reinstall, workspace
diagnostics and read-only rollback to v0.6.8.

## v0.6.8

The [release note](docs/releases/v0.6.8.md) covers installation identity,
pnpm resolution, attribution, branch planning, verification and restart
inspection. The [post-tag checks](docs/delivery/workflow-v0.6.8-post-release.md)
confirm the published commit, cold installs, upgrade from v0.6.6 and a
read-only rollback test.

## v0.6.6

The [release note](docs/releases/v0.6.6.md) covers task history, interrupted verification,
workspace removal and worker issuance. See the [post-tag checks](docs/delivery/workflow-v0.6.6-post-release.md)
for the exact commit and installation results.

## Unreleased work

There is no `Unreleased` section. Proposed and active work belongs in task contracts and
the [roadmap](docs/roadmap.md), not in shipped-release history.

For a new release, write `docs/releases/vX.Y.Z.md` before creating its tag and keep it to
facts known at that point. Record actual-tag, cold-install, and downstream results in a
separate `docs/delivery/workflow-vX.Y.Z-self-dogfood.md` file after publication; never
backfill those results into the tagged note. See the [release validation strategy](docs/engineering/testing-strategy.md#release-evidence-ordering).
