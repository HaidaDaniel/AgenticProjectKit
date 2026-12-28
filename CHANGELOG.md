# Changelog

This file is a short release entrypoint. Per-version notes are the canonical change
summaries; the [release index](docs/releases/index.md) links each retained note, tagged
source, and separate validation record without copying their details here.

## Current validated release

[v0.6.6](docs/releases/v0.6.6.md) is the latest validated installable release. The
release index records that validated version separately from the current package/candidate
version. During pre-tag work, the package may advance while this entry continues to identify
the previous validated release. See the [release index](docs/releases/index.md) for the
canonical version marker and promotion chronology.

## v0.6.8 candidate

The [pre-tag note](docs/releases/v0.6.8.md) covers installation identity,
pnpm resolution, attribution, branch planning, verification and restart
inspection. Follow the [release gates](docs/delivery/consolidation-v068.md)
before changing the stable recommendation.

## v0.6.6

The [release note](docs/releases/v0.6.6.md) covers task history, interrupted verification,
workspace removal and worker issuance. See the [post-tag checks](docs/delivery/workflow-v0.6.6-post-release.md)
for the exact commit and installation results.

## Unreleased work

There is no `Unreleased` section. Proposed and active work belongs in task contracts and
the [roadmap](docs/roadmap.md), not in shipped-release history. The current candidate is recorded separately above.

For a new release, write `docs/releases/vX.Y.Z.md` before creating its tag and keep it to
facts known at that point. Record actual-tag, cold-install, and downstream results in a
separate `docs/delivery/workflow-vX.Y.Z-self-dogfood.md` file after publication; never
backfill those results into the tagged note. See the [release validation strategy](docs/engineering/testing-strategy.md#release-evidence-ordering).
