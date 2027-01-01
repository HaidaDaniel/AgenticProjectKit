# Release index

<!-- APK_VALIDATED_RELEASE: v0.6.13 -->

The current package/candidate version is `0.6.14`.
See the [v0.6.14 local candidate](v0.6.14.md) for the proposed corrections.

The latest validated tagged release is [v0.6.13](v0.6.13.md).
The annotated tag `d78812979087d27f06fb86d4ec8a056fc74aa3ee` peels to
`81cfe5205fde6d68d4e5b8653c78448680c66c81`. The release note preserves
the candidate description from before publication, including a hosted check that
the operator later waived. No hosted CI run checked the tagged commit. See the
[pre-tag record](../delivery/v0613-remote-qualification.md) for the package
hashes and the [post-tag validation record](../delivery/workflow-v0.6.13-post-release.md)
for installation by tag and rollback.

Upgrade from [v0.6.12](v0.6.12.md), the tested starting version. Keep its
manifest and lock for [rollback testing](../getting-started.md#upgrading-an-existing-installation).
v0.6.12 cannot read a project that uses an `Outcome`. Read the
[downgrade boundary](../guides/consumer-migration.md#outcome-and-conditional-work-downgrade-boundary)
first.

The [supervised 0392 pin](orchestration-pin.md) stays separate from this
[numeric release sequence](../delivery/consolidation-v068.md).

This index lists tags and committed release documentation; the documentation consistency
checker does not query GitHub, the network, or repository tags. Its validated-release
sentinel records the last published release that passed post-tag validation. The package
version may move ahead while a pre-tag candidate is prepared. In that state, keep stable
release claims and install guidance on the sentinel version, and keep the candidate note
separate until publication and post-tag validation succeed. Promote the sentinel later in a
separate bookkeeping change on `main`; never backfill the immutable tagged candidate.

For each release, `docs/releases/vX.Y.Z.md` is its canonical narrative note. A separate
`docs/delivery/workflow-vX.Y.Z-self-dogfood.md` may record candidate, publication, and
post-tag validation evidence; it supplements the note and does not repeat its change list.
The tagged note contains only facts known before publication and is never backfilled with
post-tag results.

## Versioned release records

| Tag | Tagged source | Canonical detailed note or retained historical detail | Additional delivery/evidence record |
| --- | --- | --- | --- |
| `v0.6.13` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.13) | [v0.6.13 release note](v0.6.13.md) | [post-tag validation](../delivery/workflow-v0.6.13-post-release.md) |
| `v0.6.12` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.12) | [v0.6.12 release note](v0.6.12.md) | [post-tag validation](../delivery/workflow-v0.6.12-post-release.md) |
| `v0.6.9` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.9) | [v0.6.9 release note](v0.6.9.md) | [post-tag validation](../delivery/workflow-v0.6.9-post-release.md) |
| `v0.6.8` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.8) | [v0.6.8 release note](v0.6.8.md) | [post-tag validation](../delivery/workflow-v0.6.8-post-release.md) |
| `v0.6.6` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.6) | [v0.6.6 release note](v0.6.6.md) | [post-tag validation](../delivery/workflow-v0.6.6-post-release.md) |
| `v0.6.5` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.5) | [v0.6.5 release note](v0.6.5.md) | [post-tag validation](../delivery/workflow-v0.6.5-post-release.md) |
| `v0.6.4` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.4) | [v0.6.4 release note](v0.6.4.md) | [post-tag validation](../delivery/workflow-v0.6.4-post-release.md) |
| `v0.6.3` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.3) | [v0.6.3 release note](v0.6.3.md) | [post-tag validation](../delivery/workflow-v0.6.3-post-release.md) |
| `v0.6.2` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.2) | [v0.6.2 release note](v0.6.2.md) | [post-tag validation](../delivery/workflow-v0.6.2-post-release.md) |
| `v0.6.1` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.1) | [v0.6.1 release note](v0.6.1.md) | [post-tag validation](../delivery/workflow-v0.6.1-post-release.md) |
| `v0.6.0` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.0) | [v0.6.0 release note](v0.6.0.md) | [post-tag validation](../delivery/workflow-v0.6.0-post-release.md) |
| `v0.5.2` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.5.2) | [v0.5.2 release note](v0.5.2.md) | [post-tag validation](../delivery/workflow-v0.5.2-post-release.md) |
| `v0.5.1` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.5.1) | [v0.5.1 release note](v0.5.1.md) | [post-tag validation](../delivery/workflow-v0.5.1-post-release.md) |
| `v0.5.0` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.5.0) | [v0.5.0 release note](v0.5.0.md) | [post-tag validation](../delivery/workflow-v0.5.0-post-release.md) |
| `v0.4.9` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.9) | [v0.4.9 release note](v0.4.9.md) | [post-tag validation](../delivery/workflow-v0.4.9-post-release.md) |
| `v0.4.8` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.8) | [v0.4.8 release note](v0.4.8.md) | [post-tag validation](../delivery/workflow-v0.4.8-post-release.md) |
| `v0.4.7` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.7) | [v0.4.7 release note](v0.4.7.md) | [post-tag self-dogfood](../delivery/workflow-v0.4.7-self-dogfood.md) |
| `v0.4.6` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.6) | [v0.4.6 release note](v0.4.6.md) | [post-tag self-dogfood](../delivery/workflow-v0.4.6-self-dogfood.md) |
| `v0.4.5` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.5) | [v0.4.5 release note](v0.4.5.md) | [post-tag self-dogfood](../delivery/workflow-v0.4.5-self-dogfood.md) |
| `v0.4.4` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.4) | [v0.4.4 release note](v0.4.4.md) | [post-tag self-dogfood](../delivery/workflow-v0.4.4-self-dogfood.md) |
| `v0.4.3` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.3) | No versioned release note is retained. Corrective details are in [Task 0118](../../.tasks/0118-release-v043-corrective-dogfood-fixes.md) and the [v0.4.2 → v0.4.3 upgrade record](../engineering/apk-upgrade-workflow.md#resledger-v042---v043). | No separate versioned delivery record is retained. |
| `v0.4.2` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.2) | [v0.4.2 release note](v0.4.2.md) | No separate versioned delivery record is retained. |
| `v0.4.1` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.1) | [v0.4.1 release note](v0.4.1.md) | No separate versioned delivery record is retained. |
| `v0.4.0` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.4.0) | [v0.4.0 release note](v0.4.0.md) | No separate versioned delivery record is retained. |
| `v0.3.1` | [source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.3.1) | The [gated-workflow release evidence](../delivery/gated-workflow-release-evidence.md) is the retained detailed release record. | The same file is the retained evidence record. |
| `v0.3.0` | [tagged source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.3.0) | No per-version narrative note or validation report is retained; the source tag is the release artifact. See the [historical milestone record](../delivery/milestones.md) for planning context. | No separate versioned delivery record is retained. |
| `v0.2.0` | [tagged source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.2.0) | No per-version narrative note or validation report is retained; the source tag is the release artifact. See the [historical milestone record](../delivery/milestones.md) for planning context. | No separate versioned delivery record is retained. |
| `v0.1.0` | [tagged source](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.1.0) | No per-version narrative note or validation report is retained; the source tag is the release artifact. See the [historical milestone record](../delivery/milestones.md) for planning context. | No separate versioned delivery record is retained. |

The table retains the historical inventory from 2026-11-21 and subsequent releases. Before each release, recheck
`package.json`, existing local and remote tags, and the exact candidate; do not infer a next
version from this historical list.

## Intermediate Git builds

The unpublished a–d sequence is retired under ADR-0150. No intermediate tag was validated. Retain the [historical pairs and required standalone checks](intermediate.md). Record candidate, failed and validated states separately in the table with the exact Git tag, literal package version, candidate and peeled SHA, annotated tag object, note and post-tag proof. Use `—` for fields that do not exist before publication; only validated or failed rows after publication may carry the proof fields. Retain the stable marker and install guidance above.

| Tag | Package version | State | Note | Candidate SHA | Annotated tag object | Peeled SHA | Post-tag proof |
| --- | --- | --- | --- | --- | --- | --- | --- |
