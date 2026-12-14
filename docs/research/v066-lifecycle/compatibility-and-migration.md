# Compatibility requirements

Use the [migration sequence](incremental-migration-roadmap.md) for rollout
and the [portability model](repository-identity-and-portability.md) for moves.
Legacy readers may ignore receipts or new fields. Test each supported old
mutation path against interruption and new-format state; the observed old
cleanup refusal applies to one scenario. A preflight in a new binary can
reject an incompatible repository. An older binary that lacks that check
requires an operating restriction or stronger containment.

Keep known legacy formats and historical replay semantics in the journal
reader. Unsupported formats and missing source generations must surface
typed unavailability. Version recognition alone cannot prove writer
compatibility or preserve chain identity.
