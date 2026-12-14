# Evidence intake and current disposition

Audited candidate SHA: `66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9`. Status at publication: **BLOCKED_WITH_EVIDENCE**. No new product-code blocker was observed; maintain the release hold.

N1/C1 4/4 on the original matrix, independent canonical CI 1315/1315 source + 38/38 docs, and rebuild parity 124/124 are carried forward. Do not rerun without a specific conflict in evidence.

| Remaining gap | Proof needed |
|---|---|
| Developer archive and manifest | Verify expected ZIP SHA-256 `8a0e078f4936feaeecce097f04b60a613f274025fb90310f9031326f4edf1e21` if the ZIP itself is published. If only individual artifacts are published, verify those bytes and manifest; leave exact ZIP identity explicitly unverified. Bind all evidence to the candidate and distinguish the prior archive. |
| Two earlier stopped runs | Timestamped full logs, invocation and exit or signal, and the subsequent sequential invocation with same candidate, effective runtime and coverage. The earlier reproduced guardian ENOENT is not evidence of either stop. |
| Four legacy completions | Original bytes or a public-safe independently verifiable provenance export for 0354, 0355, 0356, 0362. Previously checked exported hashes, not historical immutable lineage or a live authoritative journal. Historical Gate remains blocked without the completion-time snapshot. |
| Managed 0361 and applied amendments | Fresh state, authoritative Git/checkout identity, task digest, claim/reservation and latest epoch, redacted where necessary. Compare historical applied records to authoritative chain. Prior 6/6 exports do not authorize a new amendment. |
| Current proposed 0361 | Versioned non-applied proposal including dependency 0386 plus explicit N1 regression/qualification evidence. Preserve exact-head hosted qualification, pre-tag/post-tag split, and limited separately approved legacy disposition. |

Pending decisions: treatment of the four legacy records; acceptance of fail-closed recovery when native outcome cannot be established after process/host restart; observed typical A18 envelope vs any separate saturation SLA; exact hosted qualification and separate authority to begin 0361 and later release. Do not change contracts, journals, ownership or release state.
