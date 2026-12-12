# Bounded lifecycle authority · 0377 qualification

## Mechanism

Existing JSONL journals and immutable receipts retain authority and byte
identity. The archive inventory is charged one fixed entry cost plus actual
name bytes against a separate 1 MiB inventory budget. The live native
registration budget stays unchanged. Per-file and decoded aggregate
archive bounds remain in force. Reads also account for the aggregate
encoded bytes before allocating receipt buffers, with a 256 MiB encoded
bound independent of the 128 MiB decoded payload ceiling. Admitting an
archive no longer consumes one of the 32 live worktree positions. Archive
membership discovery is bounded by resources and covers every source
needed to find disagreements, including conflicts outside the target task.

The command-local diagnostic snapshot shares a validated source inventory
and typed journal results. It witnesses archive directory and receipt
versions, linked checkout bindings and journal changes. Command-end
revalidation retains identity checks without parsing immutable receipt bytes
again. Direct mutation paths still obtain fresh reads. Equal verified
payloads share storage and parsed JSONL inside a read, while each receipt
keeps its source membership and independent baseline lineage. Unknown,
corrupted or incomplete inputs remain unavailable.

The receipt and source readers now share byte limits from a leaf module,
removing their runtime constant cycle. Historical replay retains 0375's
ownership and exact evidence rules. These changes introduce no format
rewrite, sidecar, cache across commands or database. Rollback to the older
reader can restore its availability bound. Retain original receipts and
journals when changing readers.

## Fixtures

The [foundation runner](../research/v066-roadmap/repro/archive-qualification.py)
builds an actual completion, proves it after workspace removal, then adds
digest-bound sources and checks the same subject and evidence identifiers
on each complete Gate result. Padding records are diagnostic-only. The
bounded and large workloads use Node 24.22.3, Git 2.43.0 and a local
Linux filesystem. Invoke the runner with `APK_CLI=<checkpoint>/dist/cli/index.js`,
`--candidate-cli <candidate>/dist/cli/index.js`, `--expect-candidate complete`
and the requested receipt and live-worktree counts. Each builds the same
fixture for both executables and records artifact digests.

Repeated-payload control uses the same runner with 31 receipts and
90,000 padding contributions. To generate it, set the generated task ID
to `0100` and number each source's records starting at zero instead of
`records_written`. This gives 30 separate padding memberships with equal
3,000-record payloads, plus the preserved original completion.

## Paired performance observations

Build tree `9ef5b750e258eaa5c339dc15838b389135748f382803dfb2d91d1d4ed67dfd1d`
was measured before the final Git-routing and recovery-read hardening.
Checkpoint tree digest was
`50807f123c6500962c1e9ee4432c35feccdfdee607e02503fc14fc681b0ea2b1`.
The table uses 20 paired, alternating subprocesses after fixture setup.
Each archive read used equivalent complete authority. These are warm-
filesystem observations rather than a cold-install qualification.

| 31 archives, distinct | Checkpoint p50 / p95 ms | Implementation p50 / p95 ms | Checkpoint / implementation median RSS MiB | Checkpoint / implementation JSON.parse calls |
| --- | ---: | ---: | ---: | ---: |
| status | 1,246 / 1,504 | 704 / 807 | 307 / 157 | 20,227 / 20,041 |
| attention | 1,264 / 1,492 | 700 / 824 | 308 / 157 | 20,228 / 20,042 |
| historical Gate | 1,668 / 1,981 | 585 / 689 | 280 / 159 | 80,323 / 20,038 |

On the repeated-payload fixture (62,743,540 encoded bytes, three samples),
status median RSS fell from 526 to 143 MiB and its JSON parse calls from
90,227 to 3,041. Historical Gate median fell from 7,514 ms and 485 MiB
to 766 ms and 136 MiB. Median Git starts fell from 48 to 43 for synthetic
status/attention, while the checked Gate snapshot used 20 versus 16.
Live read-only self tracing was descriptive: 364 to 304 Git starts for
both status and attention, below the 20% target, and one checkpoint status
returned unavailable during capture. No self latency claim is derived from
that mixed series. Broader Git batching remains an explicit follow-up to
the integrated release qualification. These observations support snapshot
reuse before a persistent index, and do not establish final release
throughput on heavy downstream histories.

## Final authority smoke

Exact build tree SHA-256 `53eebef94b625e9305761bebad4f54dfac35954351be1341a9f3c84bd60447c2`. Each row is a
single coverage check on the disposable fixture, with concurrent runs.

| Archives | Extra live worktrees | Encoded bytes | Historical Gate |
| ---: | ---: | ---: | --- |
| 31 | 0 | 14,010,080 | PASS, exact subject and evidence |
| 32 | 0 | 14,010,605 | PASS, exact subject and evidence |
| 33 | 0 | 14,011,130 | PASS, exact subject and evidence |
| 100 | 8 | 14,046,305 | PASS, exact subject and evidence |
| 256 | 0 | 14,128,260 | PASS, exact subject and evidence |
| 1000 | 0 | 14,519,604 | PASS, exact subject and evidence |

The live directory and each archived shard store retain separate entry and
byte-read budgets. A one-record-per-file shard representation can reach
an entry-work limit before a same-size JSONL journal. Over-budget inputs
remain explicitly incomplete. Archive acquisition binds to Git’s resolved
common directory. Snapshots witness the current administration directory
and pointer; an unsupported pointer fails closed. Completion deduplication
and owner proof share one observed recovery view.
