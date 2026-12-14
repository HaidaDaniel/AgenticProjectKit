# Make preserved lifecycle history portable across repository relocation

Backlog-Id: 74d54305-a894-44e3-bcbf-099325e9da7b
Status: deferred
Priority: high

## Motivation

Repository identity is derived from the absolute primary path. Moving or restoring a checkout at another path causes all receipts to be refused, losing historical proof.

## Why not now

A stable repository identity or explicit export/import workflow must be researched without weakening foreign-history rejection.

## Promotion criteria

- criterion-1: Research C defines a relocation/export model; same-repository moves are supported; foreign histories still fail closed; restore and mount-point cases are tested

## Proposed outcome

Routine relocation or restore does not invalidate legitimate historical receipts.

## References

- docs/audits/2026-12-12-v066-corrective-findings/README.md#f05--repository-relocation-and-historical-data-portability
- 0373
- 0361
