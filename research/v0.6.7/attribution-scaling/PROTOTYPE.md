# R04 addendum — isolated proof/projection prototype

**Exact published subject:** `51019449393cf337a1e673926853df79176ae186`. **PROTOTYPE_REQUIRED for production integration.** This experiment does not load or modify APK core, edit a real Git repo, adjudicate ownership, or requalify 0361.

## Executed minimum

[Standalone model](proof-projection-model.mjs) uses **synthetic already-proven rows**; it omits the Git walker, filesystem witnesses, owner derivation, historical branches and raw environment contention. The five oracles were run in a fresh JS isolate. Outcome:

| Synthetic scenario | Coupled presentation gate | Separated result | Full paths delivered |
|---|---|---|---|
| 18/93 | REFUSED | PROVED | 93; 16 rows in diagnostic |
| tail conflict | REFUSED | REFUSED (ownership-conflict) | none; 16 rows in diagnostic |
| incomplete | REFUSED | REFUSED (witness) | none; 16 rows in diagnostic |
| changed HEAD | REFUSED | REFUSED (witness) | none; 16 rows in diagnostic |
| short range | PROVED | PROVED | 78; 15 rows in diagnostic |

This demonstrates type/data flow only. In the clean synthetic 18/93 case the full result delivers 93 path entries while showing 16 rows; on a tail conflict there is no consumer-accessible exclusion set even though the conflicting row is outside the presentation. The oracle flags stand in for existing proof checks; these results do **not** establish that the actual 18/93 case is safe, that 0361 could have passed, or that the full result is cheap.

## Concrete next experiment on the exact tag

1. **Consumer inventory.** `git grep` on exact source locates [epoch digest/exclusions](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/tasks/index.ts#L6974-L6993), [late live HEAD/scope verification](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/tasks/index.ts#L7215-L7242), and [file-scope exclusions and carried path checks](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/tasks/index.ts#L7340-L7368). These use full arrays, not a UI prefix. [Existing parser / output](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/tasks/index.ts#L3890-L3913) shares the field with refusal diagnostics. Before write-worthy prototype, trace status/CLI consumers through `scope.attribution`, candidate hashing and Historical Gate digests as well, not just grep.
2. **Build fixture A.** Reuse the [exact 18/18 lifecycle regression](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/tasks/lifecycle-worktree.test.ts#L486-L567) as baseline. Copy synthetic fixtures and variant code into an explicitly disposable experimental tree; never use an operator workspace. Add synthetic 18/93 paths and a tail overlap at indices 17–18; assert existing refusal plus exact proof counts. Capture fixture generator hash and inputs. If doing this without changing any source copy, first test an adapter at a mocked boundary; that does not replace a later integrated spike.
3. **Build variant B in the disposable prototype only.** Use an internal discriminated result: `Proved` with complete exclusions and exact witness; `Refused` without an exclusion set. Independent static `view(proof)` may cap fields. Feed only `Proved` into consumers; preserve actual DAG, Git and lifecycle byte/path bounds. For clean >16 input, the same full conflict/merge/overlap and final-witness checks run. Cross-run persistence, new CLI switches and a historical-mode ordinary override are excluded.
4. **Compare:** same traces at 15/16/17/18 commits; 127/128/129 path entries; 127/128/129 DAG commits; missing/unreadable or concurrent source; inactive/competing ownership tail, dirty overlap, carried path, merge-resolution path. Compare exact accepted scope and exclusions per mode, candidate IDs/historical digests for pre-existing passing cases, and failure if any required authority was omitted. Record time, peak RSS, command count and fail timing at 1/2/4-agent load. Bound variant worst case before moving a policy cap.
5. **Availability bar:** the genuinely clean over-display cases should be admitted without operator intervention; no extra admitted case with uncertain authority; stable scope and reviewed provenance; proposed p95 ≤+10% on existing supported scope, measured independently before adoption. Count number and duration of blocked operations per 100 synthetic task lifecycles plus classify historical incidents by the first and secondary blockers. If variant workload exceeds budget, use bounded no-mutation fallback, not truncated authority. The separate R06 ambiguity remains a hard refusal; operator can choose an approved R05 successor, not editing a proof.

The first architecture change worth discussing after a passing spike is proof/view separation with zero migration in persisted historical shapes. A persistent checkpoint is a separate option if R09 finds dominant avoidable repeated work.
