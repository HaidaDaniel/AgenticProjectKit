# Bound lifecycle source discovery beyond 32 total sources

Backlog-Id: c5c928f8-c28b-4d2f-95bf-c0a0f99b8b62
Status: deferred
Priority: release-blocker-pending-research

## Motivation

Preserved receipts and live worktrees share MAX_LIFECYCLE_WORKTREES=32. At 32 receipts discovery omits one; at 33 all preserved sources are dropped. Historical Gate/status fail closed after accumulated workspace removals.

## Why not now

Requires Research C comparison of indexing, scoped source selection and consolidated storage; do not simply raise the cap.

## Promotion criteria

- criterion-1: Research C decision accepted; a bounded index or scoped-source design preserves provenance and complete authority; reproduction covers live plus preserved sources at 31/32/33+

## Proposed outcome

Lifecycle discovery remains bounded, complete for the required authority, and recoverable as preserved history grows.

## References

- docs/audits/2026-12-12-v066-corrective-findings/README.md#f01--lifecycle-source-exhaustion
- 0373
- 0361
