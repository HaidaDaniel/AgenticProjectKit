# Fence every supported lifecycle writer against checkout removal

Backlog-Id: 9a3de783-6b11-4a2b-b25e-5d9168f974c4
Status: deferred
Priority: release-blocker-pending-research

## Motivation

Cleanup holds the per-task common lock, but review, decision, external record, agent registration and post-terminal run-log writers can still append into the checkout outside that fence.

## Why not now

A correct fence needs a full writer inventory and checkout-scoped coordination analysis, including lock ordering and deadlock behavior.

## Promotion criteria

- criterion-1: Research C writer inventory is complete; a checkout-scoped admission model is selected; lock order and deadlock analysis are accepted; regression tests cover each supported writer during cleanup

## Proposed outcome

Every supported APK writer is either coordinated with checkout removal or explicitly out of scope with a truthful boundary.

## References

- docs/audits/2026-12-12-v066-corrective-findings/README.md#f02--incomplete-lifecycle-writer-fencing
- 0373
- 0361
