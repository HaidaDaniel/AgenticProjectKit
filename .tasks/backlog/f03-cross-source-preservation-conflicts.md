# Separate source-local preservation validation from global lifecycle authority conflicts

Backlog-Id: c18a0e1b-6b81-4cbf-8dfc-688178feb1c0
Status: deferred
Priority: release-blocker-pending-research

## Motivation

Preservation validates only primary plus selected workspace. A third worktree or existing receipt can conflict with the new snapshot; removal succeeds, then the global reader fails closed.

## Why not now

Requires a model that validates local integrity without flattening independent chains and without blocking on unrelated unavailable worktrees.

## Promotion criteria

- criterion-1: Research C reproduces the three-source conflict; local and global validation responsibilities are separated; post-removal Gate remains provable or removal is refused before publication

## Proposed outcome

Preservation cannot publish a snapshot that later makes the historical Gate unprovable.

## References

- docs/audits/2026-12-12-v066-corrective-findings/README.md#f03--cross-source-preservation-conflicts
- 0373
- 0361
