# Corrective architecture comparison

[Raw module graphs and counts](architecture.json) use TypeScript 6.0.3. The first four rows are the immutable Dots measurements. The last uses the [same measurement code](architecture-metrics.cjs) with command-line revision selection. From the repository root run `node docs/audits/v066-final-corrective/architecture-metrics.cjs . v0.6.5 467ad44 ada152b 13de98a 3f2723d`. Workspace LOC cover the full production directory. Runtime edges include literal dynamic imports and require calls.

| Runtime | Production files | Production LOC | Workspaces LOC | tasks/index LOC | Runtime edges | Largest runtime SCC | APK lock domains | Mechanisms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| v0.6.5 | 97 | 43471 | 3257 | 8675 | 336 | 25 | 9 | 7 |
| 467ad44 | 101 | 47139 | 3628 | 9171 | 362 | 26 | 10 | 9 |
| ada152b | 104 | 47635 | 3711 | 9180 | 381 | 26 | 11 | 12 |
| 13de98a | 104 | 48273 | 4046 | 9211 | 384 | 26 | 11 | 12 |
| 3f2723d | 104 | 48934 | 4290 | 9216 | 391 | 29 | 11 | 12 |

The sprint adds 661 production lines, 244 in workspace code. Much of the latter checks removal authority, current destinations, residual bounds and safe recovery before proceeding. The increase in coupling is real. The largest runtime cycle now also reaches work/contract, work/session and resources/index. The worker parser consumes canonical task snapshot functions and no longer maintains its own incompatible limits. Avoiding that dependency would require extracting the shared parser from tasks/index. That broader redesign is deferred.

The last two columns are a manual classification under Dots section 3, not a count of call sites. The eleven lock domains remain workspace membership, common task, local task, evidence append, baseline journal, review budget, worker-review lifecycle, reconciliation, proposals, verification journal and common publication. Native Git index and refs add two to every row. Exclusive activation file publication uses the existing session identity, with no lock domain. The per-task lock now also serializes original claim and session issue.

The twelve mechanisms remain checkout mutation discipline, reservation ownership, workspace intent, append and session identities, diagnostic snapshots, claim/completion recovery, epoch publication, archived proof, verification guardian, generation checks, publication protocol and native removal intent. Recheck-before-effect belongs to removal admission. Explicit same-owner issuance retry uses existing claim and activation records. Diagnostic recapture discards one snapshot and starts fresh. No additional durable intent, cache, supervisor, lock namespace or storage engine was added. Technical quiescence remains mandatory after removal of the unsupported attestation path.
