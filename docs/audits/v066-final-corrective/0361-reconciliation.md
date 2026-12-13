# 0361 proposal for later review

The [proposal](0361.proposed.md) is a document for Dots. SHA-256 `c962691991a98cc230b540b7c93e111bfe174413fa6586cd6add63e6a438a031` identifies its bytes only. The [diff](0361.proposed.diff) compares it to the audit intake proposal `26b47e54b2ede6722e8b3510338e7b132d8c88d50acab81aa5414ce9e0307cdc`. No APK change to 0361 was requested or applied during this inspection.

The primary task file still hashes to `11456113c75727d89633e4ba04fafbd72ac0753ed6b6488d94ba20e798179ec5` with state todo and dependencies through 0374. Managed checkout `ws-mxkgqms0-927e2ba7` at `29b14b00fa74e2b1675bf8e4f22ddf46ea4b07ae` still has the different task file `60772209bee1517cd00a328951047806b2e56589efa9ed2b6138eb1fb8dbc494` in doing under `codex-v066-release-preview`, through 0379. Both match the respective intake copies. Preserve the existing owner and checkout.

The managed journal contains claim `baseline:8afcb1138fda668bf38e9059929dc1fd5836e78e1972c53ffa10797e604d6398` and epoch `epoch:13b11b1957e4305fd8f23096d92e102f55590ac22292c127f00ddaf695383864`. The latter binds contract `0246259ec7338378247f702cda7bc20f61d9c32adfeea967e69065c2da313218`, matching the intake's applied preview `7f3d7b66…`. There is no subsequent epoch for the `cbb7e56a…` preview in that journal. Approval and application cannot be inferred from a saved preview.

All four exact completion lines from intake file `evidence/legacy/original-completion-records.jsonl` (SHA-256 `ec9144e79e5360018e9ad5c3c45d9eaf339e6896cf4f0f2d0ac7315e0cb5f77a`) match the primary journal byte for byte, once per evidence ID. Each lacks a completion-time snapshot. The journal is ignored, so this establishes identity with intake and cannot establish immutability before intake. The four historical results remain blocked. Independent confirmation and separate operator disposition remain mandatory.

Only after independent delta APPROVED and operator authorization should a current APK preview be generated against the authoritative managed lineage. Reconcile that checkout first. Do not apply this document as a file replacement or reuse either old digest. Release hold remains in force.
