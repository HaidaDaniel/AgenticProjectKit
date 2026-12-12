# Crash consistency and recovery

Raw data: `measurements/crash-consistency.json`. These are process-crash
experiments, not OS/power-loss guarantees.

## Results

### JSONL partial append

A complete valid record followed by a truncated JSON line caused the production
reader to fail closed with an invalid-JSON diagnostic. APK does not truncate or
repair the journal implicitly; this is the correct authority behavior.

### SQLite transaction

A child process committed a row, started a second transaction, inserted a
second row, and sent itself SIGKILL. The parent checked the exit signal and
reopened the database. Only the committed row was visible, in both explicit
rollback-journal and WAL modes.

### Segment staged without manifest

A content-addressed segment file existed but was not referenced by the manifest;
the prototype's authority view contained zero records. After writing the
manifest, the record became visible. Staged/unreferenced segments must never
extend authority.

### Index rebuild

Deleting and rebuilding the experimental index from the manifest and
digest-checked segment produced the same record ID. The phased workload
separately checks rebuild and lookup for multiple sources. A production
index still needs proof of complete coverage and must fail closed when it
cannot be established.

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

- SQLite survived a process SIGKILL in the tested modes. The JSONL fixture
  directly wrote a truncated tail and measured reader refusal.
- OS crash/power loss, fsync semantics, NFS/SMB, and Windows file semantics are
  **not** proven by these experiments.
- Native Git/worktree effects are outside any DB transaction; a database alone
  cannot make removal atomic.
- External writers bypassing APK are outside the protocol.
