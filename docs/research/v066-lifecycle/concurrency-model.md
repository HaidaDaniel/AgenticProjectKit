# Concurrency and writer-coordination model

## Problem

Cleanup removes a whole checkout, while the existing coordination lock is keyed
by one logical task. Supported writers for registration, review, decisions,
external records, run logs, work/dogfood and reconciliation can write into the
same checkout without that lock. The F02 fixture reproduced lost acknowledged
registrations after preservation publication and before native removal.

The model must preserve:

- independent checkouts/tasks running concurrently;
- no global scheduler or lock across model/test execution;
- no acknowledged write lost during supported cleanup;
- deterministic lock order and fail-closed uncertainty;
- external writers explicitly outside the guarantee.

## Alternatives

### A. Existing per-task lock only (baseline)

Fails F02. A task-scoped lock cannot serialize a different task's writer or
non-task writers in the same checkout. It also does not prevent a writer that
started before cleanup from publishing after the last check.

### B. Global repository lock

Would serialize unrelated checkouts and long tests. Rejected.

### C. Checkout-scoped admission lock

One lock per checkout identity in the Git common store (or a contained fallback
outside Git). All supported lifecycle writers acquire it for their **short
publication critical section**; cleanup acquires it across:

```
seal/deletion intent -> preservation -> final revalidation -> native removal -> settlement
```

Writers that begin after seal observe the intent and fail closed; writers that
already hold the lock finish before cleanup starts. Long tests do not hold it.

**Lock order:**

```
workspace mutation lock (repository-wide)
  -> checkout admission lock
    -> per-task common lock
      -> checkout-local task/evidence/run/baseline lock
```

The per-task lock remains for ownership transitions and task-local serialization.
The checkout lock is a separate resource; it must not be acquired while holding
a local lock.

### D. Durable deletion intent + generation token

Cleanup writes a durable intent with a checkout generation, then publishes the
receipt, then removes. Writers compare the current generation/intent at their
publication boundary. A stale writer (old generation) is refused. Recovery reads
the intent and proves the native effect before settling.

This complements C; it is not sufficient alone if a writer does not check it.

### E. Centralized lifecycle writer service inside the CLI

All writes go through one local process/queue. Strong ordering, but adds a
daemon/queue, failure modes and a new authority. Rejected for local-first APK.

### F. Transactional database publication

A database can serialize metadata and index updates, but native Git/worktree
effects are outside its transaction. It still needs durable intent/settlement.
Useful as an index, not as a complete concurrency solution.

## Recommended model

**C + D**, with the existing per-task lock retained. The checkout admission
fence is short and cooperative:

1. Writer acquires checkout admission for its publication boundary.
2. It verifies no active deletion intent for its generation.
3. It appends/publishes, acknowledges, releases.
4. Cleanup acquires admission, writes deletion intent, seals new admission,
   preserves, revalidates, removes, and settles.
5. A writer arriving after seal sees the intent and fails closed.
6. Recovery is idempotent: inspect intent, receipt, native registration and
   settled record; never repeat an uncertain native effect blindly.

The fence is a **cooperative APK contract**, not OS containment. Direct file
writers and old binaries that do not acquire it remain outside the guarantee.

## Crash cases

| Cut | State | Recovery |
| --- | --- | --- |
| before intent | no seal | writer/cleanup retry normally |
| after intent, before preservation | sealed, no receipt | cleanup retries; writers fail closed |
| after receipt, before removal | receipt + intent | verify receipt, resume removal |
| during native removal | uncertain effect | inspect Git registration/path; never assume success |
| after removal, before settlement | path gone, record exists | settle idempotently after proving absence |
| stale writer after seal | old generation | refuse; do not append |
| damaged lock | unknown | explicit lock recovery; no silent takeover |

## Required tests

- F02 fixture: supported writer after receipt publication must not be lost.
- Two tasks in one checkout, one writer during cleanup.
- Non-task writer (agent registration, review, decision, external record).
- Interrupted cleanup at each cut, repeated recovery.
- Independent checkout remains concurrent (p95 wait bounded).
- Stale generation writer is refused.
- External writer behavior is reported, not claimed safe.

## Residual boundary

An old binary or arbitrary process can still write into `.agentic` or mutate
Git without admission. APK must say so and fail closed where it can detect
uncertainty; it cannot promise retroactive fencing.

## Cross-checkout publication boundary

A checkout fence alone cannot prevent a third checkout from publishing a
collision after cleanup validates a catalog. A final generation check followed
by an unlocked native remove still has that race. The simplest candidate for
testing is a common publication lock held over the final generation check,
receipt admission, native remove and immediate settlement. Prepare and hash
the snapshot outside this common section under the selected checkout fence.
Every supported writer and catalog membership change participates at its own
publish boundary. Lock ordering becomes workspace mutation → checkout
admission → common publication → shared task → local append. Transitional
paths that currently take a shared task lock first must release and revalidate
or acquire the new guard earlier. A writer on B may wait during A's native
remove. Bound that wait experimentally. A key-reservation protocol could
shorten the common section if measurement warrants its added recovery state.

The acknowledged writer linearizes when its validated publication is durable
and its generation is visible under the common guard. Reads linearize at a
validated immutable captured generation, or retry/fail closed when capture
cannot establish coverage. For deletion, the catalog first replaces the
sealed live source with a proven preserved snapshot under an intent. Git's
native effect is observed separately; settlement linearizes completion.
An unresolved intent after interruption fences the affected checkout and
blocks decisions that could invalidate the pending proof until observed
settlement. A temporarily missing checkout alone cannot certify completion.
These are requirements for a future implementation. The current fixture
reproduces the opposite ordering and does not qualify any proposed lock.

Do not hold the shared publication guard while waiting on a checkout or
across tests. Multi-checkout operations acquire any needed checkout fences in
a stable identity order before publication. Recovery follows the same order.
