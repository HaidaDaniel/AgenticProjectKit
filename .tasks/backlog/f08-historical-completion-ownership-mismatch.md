# F08 — Historical completion ownership mismatch after supported task handoff

Backlog-Id: eac6d199-392d-4420-a53c-4be384459f78
Status: idea
Priority: high

## Motivation

A disposable recovery transfer passed verification, independent review and live Gate. Done was published, but Historical Gate compared the completing owner against the original Git attribution anchor and blocked.

## Why not now

Track the defect separately from Research C. Corrective task 0375 owns the narrow fix.

## Promotion criteria

- criterion-1: Prove supported handoffs and refuse unproven ownership without modifying existing evidence

## Proposed outcome

Verified existing completions re-prove and new unprovable completions are refused.

## References

- 0373
- 0375
- docs/audits/2026-12-12-v066-corrective-findings/f08-f09.md
