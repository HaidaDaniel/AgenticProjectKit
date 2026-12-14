# Decision handoff for Research D (0374)

These are candidate directions, not tasks to implement, and no ordering here modifies the hold. A=0371 internal audit, B=this report, C=0373 storage/performance, D=0374 synthesis. Conclusions should be anchored in exact revisions and residual risks; B recommends refusing a wholesale runtime, not choosing a database or migration.

| # | Direction / owner of remaining evidence | Decision question and proposed proof | When to consider |
|---|---|---|---|
| 1 | A/C: inventory supported writers, F02 | Where exactly can bytes be admitted, acknowledged or bypass the task lock? Enumerate non-task and post-terminal writers. | Before release decision |
| 2 | C: checkout generation fence, F02/F06 | Resource matches removed checkout; stamp checked at append; short lock span, crash/restart twice and unrelated-worktree progress. | Before release decision |
| 3 | C: mixed old writer threat model, F06 | Which old binaries and operations technically refuse? Which direct actions cannot be constrained? Test actual tools and interrupted upgrade; explicitly decide unproven topologies. | Before release decision |
| 4 | C: distinct live/archive bounds, F01 | Is authoritative discovery complete above cap without unbounded read? 31/32/33/archive growth plus live pressure, historical old/new tasks, same proof results. | Before release decision |
| 5 | C: source-local validation plus global checks, F03 | Bind collision keys/candidates/predecessor IDs to one generation; never auto-unify independent chains. A receipt contradicting third source cannot silently authorize removal. | Before release decision |
| 6 | A/C: publish and settle primitives | Define staged/admitted/native-effect/settled states and audited recoveries. Durable authority can't come from uptime, mtime, or disappeared PID. | Before release if touching mutation |
| 7 | C: physical packing vs proof roots, F04 | What can be compacted while every completion still re-proves? Compare immutable segments and index; reachability, interruption and rollback before any pruning. | Prototype; phase with F01 |
| 8 | C/D: portability and authorization, F05 | Decide supported live move, restore or explicit import. Separate repo/source logical identity from writable instance, test two forks with same ancestors. | Release scope decision |
| 9 | A/C: command-local discovery reuse, F07 | What duplicates dominate? Bound RSS against matched workloads; keep revalidation and unambiguous generation. | Potential pre-release parity change |
| 10 | A/D: proof regression fixtures | Oracles test acceptance and refusal, exact SHA/current source, correct alternate implementation, corrupt/incomplete proof. | For any mandatory change |
| 11 | A/D: declarative next-step reasons | Explain authority, unavailable and blocked states via existing CLI; only genuine scope/risk decision prompts human. | Low-cost if needed for migration, else later |
| 12 | A/D: role-specific context and handoffs | Paired local/frontier experiment before optional extraction. Keep required rules uncompressed and verdict separate. | Later |
| 13 | D: existing worker envelope conformance | Manual vs first OpenCode adapter with same fixtures. Typed output hazards; measured lower handoff cost without losing exact subject. | Later |
| 14 | D: platform containment and proof export | Optional OS/runner research and separate interoperable typed export only with real host/consumer requirement. | Later, no bundled dependency |

### Questions C should answer explicitly

- Are receipt IDs identifying immutable physical bytes or source lineage? What keys must remain globally searchable across sources, and how do reader and validator prove completeness under one generation without all raw payloads?
- What is the read/write linearization point including native remove? Can unrelated checkout work continue? Which writer classes and exact old versions are supported, read-only, refused, or outside guarantees?
- For every engine including current JSONL, what survives a crash at each file/process/metadata cut? How is rollback different before and after a committed native effect? What is proven with process interruption vs unproven power-loss/FS behavior?
- What determines supported move, restore, fork and adoption? How does recovery handle duplicate identities, changed paths, stale indexes and legacy evidence without rewriting historical bytes?
- Report matched 0/8/31/32/33/large fixture counts, cold/warm p50/p95, Git invocations, JSON parse count, peak RSS and storage; which current commands and exact data sizes generated each figure? Include Node/native binding and filesystem boundaries before recommending SQLite.

D should explicitly classify all F01–F07 and reconcile differences in A/C with one controlled comparison. Do not create implementation contracts or claim release qualification from this external comparison alone.
