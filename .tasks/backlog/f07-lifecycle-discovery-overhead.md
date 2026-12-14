# Make lifecycle discovery and parsing bounded for large preserved histories

Backlog-Id: 605d45c3-3356-4029-86b7-f345d132767b
Status: deferred
Priority: high

## Motivation

Every lifecycle read re-discovers and re-parses all preserved receipts. A 31-receipt fixture with 3.4 MB journals took about 2.4 s and 749 MB RSS for one discovery plus evidence read.

## Why not now

Indexing, scoping or caching requires the storage comparison and must not return stale authority before destructive operations.

## Promotion criteria

- criterion-1: Research C profiles real commands; a bounded index/scoped-reader design is selected; peak RSS and latency targets are defined; cache invalidation and provenance constraints are proven

## Proposed outcome

Status, attention and historical Gate remain predictable as task, worktree and preserved-history counts grow.

## References

- docs/audits/2026-12-12-v066-corrective-findings/README.md#f07--lifecycle-discovery-and-parsing-overhead
- docs/audits/2026-12-12-v066-corrective-findings/measurements/f07-lifecycle-scaling.json
- 0373
- 0361
