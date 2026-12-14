# Define preserved-receipt retention consolidation and stable source identity

Backlog-Id: daac625f-89a1-4963-a27d-1683b38f273d
Status: deferred
Priority: high

## Motivation

Every changed cleanup can publish a new content-addressed receipt. There is no index, supersession, retention or consolidation, so receipts accumulate toward F01's source ceiling.

## Why not now

Retention or compaction must not destroy provenance; the storage direction belongs to Research C/D.

## Promotion criteria

- criterion-1: Research C compares retention approaches; the chosen design preserves original bytes and source identity; repeated or interrupted preservation has a documented final-authority rule

## Proposed outcome

Receipt growth is bounded and understandable without deleting authoritative history.

## References

- docs/audits/2026-12-12-v066-corrective-findings/README.md#f04--preservation-receipt-accumulation
- 0373
- 0361
