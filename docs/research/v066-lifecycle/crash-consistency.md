# Crash consistency and recovery

Raw data: `measurements/crash-consistency.json`. These are process-crash
experiments, not OS/power-loss guarantees.

## Results

### JSONL partial append

A complete valid record followed by a truncated JSON line caused the production
reader to fail closed with an invalid-JSON diagnostic. APK does not truncate or
repair the journal implicitly; this is the correct authority behavior.

### SQLite transaction

A child process inserted a committed row, began a transaction, inserted an
uncommitted row, then SIGKILLed itself. Reopening the database returned only the
committed row. The uncommitted row was absent. This confirms SQLite WAL/journal
recovery for this process-crash case; it does **not** prove power-loss or network
FS behavior.

### Segment staged without manifest

A content-addressed segment file existed but was not referenced by the manifest;
the prototype's authority view contained zero records. After writing the
manifest, the record became visible. Staged/unreferenced segments must never
extend authority.

### Index rebuild

Deleting the derived SQLite index and rebuilding from the same source produced
the same record count. An index can be treated as derived if rebuild is complete
and validated; a missing/corrupt index must not become PASS.

## Required mutation protocol for a hybrid

1. **Durable intent:** write/record the intended operation and generation.
2. **Stage:** write immutable bytes/segments or DB transaction.
3. **Publish:** atomically publish the manifest/generation/receipt.
4. **Acknowledge:** only after publication is durable.
5. **Native effect:** Git worktree removal is separate; record intent before it.
6. **Settle:** observe the native effect and settle idempotently.
7. **Recovery:** read intent + receipt + registration; do not repeat an uncertain
   native effect blindly.

## Failure matrix

| Cut | Metadata | Native effect | Recovery |
| --- | --- | --- | --- |
| before intent | none | none | retry |
| after intent before stage | intent | none | discard/retry |
| after stage before publish | orphan stage | none | ignore/GC; never authority |
| after publish before ack | published | none | writer may retry idempotently |
| after ack before native | published | none | cleanup resumes |
| during native remove | published | uncertain | inspect registration/path; settle or fail closed |
| after native before settlement | published | removed | settle by observation |
| stale writer after seal | old generation | none | refuse |

## Boundaries

- Process SIGKILL durability is demonstrated for SQLite and JSONL fail-closed
  behavior.
- OS crash/power loss, fsync semantics, NFS/SMB, and Windows file semantics are
  **not** proven by these experiments.
- Native Git/worktree effects are outside any DB transaction; a database alone
  cannot make removal atomic.
- External writers bypassing APK are outside the protocol.
