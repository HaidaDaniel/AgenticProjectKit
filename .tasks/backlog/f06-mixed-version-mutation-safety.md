# Enforce a truthful mixed-version mutation boundary for v0.6.6 storage

Backlog-Id: c3964c51-5212-49a5-877e-d3eb411960c9
Status: deferred
Priority: release-blocker-pending-research

## Motivation

Old APK binaries do not take the new writer fence or publish preservation receipts. Current protection is documentation only; downgrade cleanup can remove evidence.

## Why not now

Already-shipped binaries cannot be changed retroactively; the enforceable boundary and operator process need research and explicit acceptance.

## Promotion criteria

- criterion-1: Research C classifies enforceable versus operator-only controls; a storage-version marker or refusal path is evaluated; upgrade/downgrade and active-claim cases are documented; no impossible guarantee is claimed

## Proposed outcome

The release states exactly what mixed-version mutation is safe and enforces what can be enforced.

## References

- docs/audits/2026-12-12-v066-corrective-findings/README.md#f06--mixed-version-mutation-safety
- 0373
- 0360
- 0361
