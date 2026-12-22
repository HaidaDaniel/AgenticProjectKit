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

## Intermediate candidates

Candidate [v0.6.6a](docs/releases/v0.6.6a.md) is prepared for package version `0.6.6+a`
with the W1 review-admission and W2 handoff/gate changes. It is not tagged, published
or validated; v0.6.6 remains the latest validated release and the default installation
pin. See the [candidate note](docs/releases/v0.6.6a.md) for scope and limits.

## v0.6.6

The [release note](docs/releases/v0.6.6.md) covers task history, interrupted verification,
workspace removal and worker issuance. See the [post-tag checks](docs/delivery/workflow-v0.6.6-post-release.md)
for the exact commit and installation results.

## Unreleased work

There is no `Unreleased` section. Proposed and active work belongs in task contracts and
the [roadmap](docs/roadmap.md), not in shipped-release history. The next version is not
declared until its release task validates the candidate and repository SemVer state.

For a new release, write `docs/releases/vX.Y.Z.md` before creating its tag and keep it to
facts known at that point. Record actual-tag, cold-install, and downstream results in a
separate `docs/delivery/workflow-vX.Y.Z-self-dogfood.md` file after publication; never
backfill those results into the tagged note. See the [release validation strategy](docs/engineering/testing-strategy.md#release-evidence-ordering).
