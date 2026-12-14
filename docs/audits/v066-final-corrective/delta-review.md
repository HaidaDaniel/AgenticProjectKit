# APK v0.6.6 corrective delta review

Compare `13de98a29b1f080f29f7db4ab7ebbb041490264f..HEAD` on the frozen feature branch. The separate qualification bundle names the final commit and contains the canonical runs, same-input coverage reports, independent decisions and Gate receipts. No release action follows from these results.

| Task | Implementation | Evidence and scope |
| --- | --- | --- |
| 0383 | `2e6e02e`, completed in `29e1b75` | [Publication protocols, writer and lock order matrix, interruptions and timings](0383-publication.md) |
| 0384 | `06bca32`, completed in `3e642ed` | [Validation, canonical contract projection, activation, recovery and compatibility](worker-issuance.md) |
| 0385 | Runtime `37feb68` | [Final requalification](0385-final.md), [integrated replay](0385-regressions.md), [matched A18 series](0385-availability.md), [architecture](architecture.md) |

## Disposition

The [ledger](findings.md) gives root causes and evidence levels. The following rows combine related findings under the original local IDs. Audited counterexamples, earlier regressions and unresolved limits are distinguished.

| IDs | Disposition at the corrective runtime |
| --- | --- |
| F02, F06, R1, Q1 | Migration now participates in generation admission, marker and seal enforcement through shard publication and legacy retirement. The late writer and 14-family matrix exercise both refusal and independent publication. Run telemetry may follow committed evidence. An interrupted telemetry write does not invalidate the durable record. Mixed marker-blind writers remain unsupported. Q1 describes risks at publication boundaries. There is no demonstrated Q1 loss of acknowledged data. |
| F03, A01, A04, A12, A13, R5, R7 | Original intent, receipt, registration, attempt, native outcome, current complete source set and destination witnesses govern further effects and settlement. Missing sources and conflicts refuse progress. There is no arbitrary 30-second deadline on native removal and no attestation override. An unverifiable guardian after reboot, namespace change or loss of its identity can leave a permanent fence. Preserve the original artifacts. Fresh destructive cleanup requires a supported Linux guardian. |
| A02, R6 | Heavy proof preparation precedes publication. Lock ordering and commit-time checks cover both generation and input changes. The sibling and deliberate stall experiments passed. Residual latency can still exhaust a lock deadline. See the timeouts and recovery control in the measurement report. |
| F05, A05, A08, A09, R3 | Pending, malformed, incompatible and quarantined states surface limitations in operator diagnostics. Relocation remains path-bound. The recovery ceiling of 128 live sources is conditional on complete proof. Restore the original locations and compatible writers before attempting supported recovery. |
| F01, F04, F07 | Paired 31/32/33 and 100-plus-eight archive experiments retained the original completion identity. The largest fixture also exercised 20,000 diagnostic records. Caches are invocation-local. Compaction and deep Git optimization remain deferred. |
| F08, A07 | Retain the ownership digest and chain oracles. The canonical suite includes the ownership mutation cases, conflicting chains and completion-time policy tests. The earlier mutation study remains historical evidence. |
| F09, A06, R2 | Shared preflight before claim and exclusive publication of a complete activation fix deterministic rejection and interrupted issuance. The consumer checks the material snapshot and typed operations. Explicit same-owner retry of an inactive issue preserves the claim. A live activation blocks duplication. No automatic release or overwrite of corrupt history. See the 23 boundaries, interruption probes, review budget and all-contract scan. |
| A03, A14, R4 | Git status failure now propagates in the generated command, hosted steps and local hook. Workflow failure injection and dist drift controls remain separate from the full canonical checks. The raw inventory and conservative batch comparison use unchanged thresholds. Branch models can differ. Hosted exact-SHA qualification remains mandatory in 0361. |
| A15 | Keep focused synthetic CLI races reproducible outside routine CI. The stale-registration experiment requires refusal while the required source is unavailable and checks the successful path after restoration with user bytes intact. Existing duplicate suite imports remain debt. |
| A10, A11, A18 | One fresh bounded diagnostic capture after eligible churn. Report invocations, skipped ticks, adverse controls, supported settlement and uncertainty separately. No acceleration claim for long real histories or saturated stress. The earlier large-history issue is deferred. |
| A16 | The measured runtime dependency cycle grew. Shared validation and admission reuse the existing lock domains and records. No new persistent coordination subsystem. |
| A17 | Preserve local Git settings and unrelated files. Compare rebuilt dist using checked Git exits, including ignored files. Local results do not establish hosted environment parity. |

## Reproduction and remaining decisions

1. Use an isolated checkout, frozen lockfile, Node 22.22.1 and pnpm 10.28.1. Compare `git rev-parse HEAD:src HEAD:dist` with the [runtime trees](0385-final.md). Run `pnpm quality:ci`. Before another coverage run, execute `node docs/audits/v066-final-corrective/0385-coverage.mjs` and retain stdout. Rebuild and run the checked build-current oracle from 0385.
2. The source suite in `src/core/tasks/task.test.ts` covers A/B and H1–H3 with later commits, missing records, empty or unrelated evidence, completion-time policy and proven exclusions. H4 includes killed terminal reservation recovery. C/D and V1–V4 cover interrupted verification, guardian identity and orphan recovery, evidence-to-terminal crash windows, inconsistent records, symlink refusal, byte and record limits. E/F include workspace inspection, preservation before removal, unsettled runs and proof after cleanup. Use the committed synthetic [CLI replays](replay/run.sh) for additional actual writer and recovery barriers. No live downstream repository is required.
3. The local APK evidence journals are private and checkout-bound. A clean clone cannot recreate these Gates from tracked Markdown alone. Compare the exported evidence IDs and proof subjects with the qualification bundle. Do not install these receipts as local authority.
4. [0361 reconciliation](0361-reconciliation.md) records the two distinct checkout states, prior epoch and four exact missing-snapshot cases. The [proposal](0361.proposed.md) adds 0375–0385 and preserves pre-tag, post-tag and hosted checks. It has no operator approval. A new independent APPROVED and separate operator decisions on these four records, the authoritative contract and any release action remain necessary. No 0361, tag, main merge, sentinel or downstream update is part of this delta.
