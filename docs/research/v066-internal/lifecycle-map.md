# Lifecycle flow map

## Task state machine

Declared states: `todo`, `doing`, `review`, `blocked`, `done`, `canceled`.
Mutable states are `doing` and `review`; one mutable task per checkout unless a
managed workspace is used.

```
create(todo)
  -> claim(doing)            owner + reservation + baseline
  -> epoch(doing/review)     fresh contract/HEAD anchor, carried paths
  -> verify(doing/review)    checks + evidence + run journal
  -> review(review)          independent review session/evidence
  -> gate(pass)              live or historical completion proof
  -> done(done)              completion record + task file + run log + release reservation
  -> archive(archived)

claim/review/doing -> release(todo) | block(blocked) | cancel(canceled)
blocked -> claim(doing) or cancel(canceled)
stale/interrupted ownership -> operator recovery -> doing/todo
done -> historical Gate only (no live re-derivation)
```

## Claim and ownership flow

1. `claimTask` acquires the shared per-task coordination lock, then the
   checkout-local task lock.
2. It checks agent registration, task state, current mutable task in the
   checkout, dependency completion, and reservation ownership.
3. It writes/refreshes the shared reservation and records a claim baseline in
   `.agentic/task-baselines.jsonl`.
4. The baseline captures HEAD, dirty-file fingerprints, task file, material
   contract hash and bookkeeping paths.
5. Release/block records a handoff baseline and releases the reservation.
6. Operator recovery can transfer/clear ownership and writes a recovery record.

Ownership is deliberately revalidated in several paths (`workflow`,
`claim-recovery`, `workspaces/reservations`). Some duplication is trust-model
necessary; some is repeated state/owner checks that could share a transition
guard.

## Verification flow

1. `verifyTask` resolves owner/agent, contract, profile, baseline and candidate.
2. Scope and attribution are checked before running commands.
3. A run ID is created; a Linux guardian journal and a `started` verification
   run record are published under the shared task lock.
4. Each selected check runs; per-check evidence is appended with candidate
   binding and freshness metadata.
5. Terminal run record is published under the shared task lock; the run-log
   `verify` event is appended after that lock is released.
6. Resume may reuse an unchanged gate-eligible PASS; builtin operations always
   rerun.
7. Interrupted runs are settled by the next verify: liveness + start identity +
   guardian receipt/session checks; unresolved containment blocks new checks.

Verification has three authorities: check evidence, verification-run journal,
and guardian receipts. They serve different purposes and should not be
collapsed into one record type without preserving those roles.

## Review and decision flow

1. `reviewTask` transitions `doing -> review` and requires reviewer/task
   identity and review budget.
2. `prepareTaskReview` captures the candidate subject and writes a review
   session.
3. `recordTaskReview` appends review evidence and a run-log event.
4. Operator decisions (accept-current, changes-required, pass grants, policy
   changes) are evidence records with actor/trust metadata.
5. Gate assesses current review freshness, independence, diverse assurance and
   frontier budget; historical Gate uses the completion-time snapshot.

Review independence and evidence eligibility are different trust models; a
shared abstraction may reduce duplication but must not merge the two decisions.

## Completion and historical proof

`doneTask` (under the shared task lock + task lock):

1. reads done-time decisions before gate;
2. evaluates the live gate;
3. captures the candidate and re-checks candidate stability;
4. reuses or appends a single completion evidence record with evidence set and
   completion-time policy snapshot;
5. writes the task file `done`;
6. appends the `done` run-log event;
7. releases the reservation.

Historical Gate:

1. reads merged evidence and merged baseline chains;
2. selects exactly one gate-eligible completion record;
3. pins subject/baseline/head/tree/exclusion replay and policy snapshot;
4. validates evidence-set IDs, scope, review/decision usage and attribution;
5. fails closed on legacy, duplicate, inconsistent or unprovable history.

Crash windows around completion are handled by completion reuse/classification
and idempotent reservation release; the order is the core correctness
mechanism.

## Workspace flow

```
prepare:
  reserve task -> canonical worktree add -> rebind reservation -> record/marker
  -> claim in workspace -> baseline in workspace

adopt:
  operator authorization digest -> marker/record only, no ref/content change

cleanup:
  preview -> workspace lock -> common task lock -> full eligibility
  -> preservation preview -> publish receipt -> exact native removal
  -> branch reservation release -> record deletion

preservation:
  ownership proof -> scoped source capture -> merged-reader validation
  -> byte-stable recheck -> content-addressed receipt publication/read-back
```

The workspace flow is the main place where a checkout-scoped resource
(lifecycle journals) is deleted using a per-task lock. F02/F03/F04/F05 are
direct consequences of that boundary.

## Recovery flows

- Claim recovery: operator actor/reason, shared lock, reservation rebind/release,
  recovery journal.
- Lock recovery: inspect stale/malformed local lock; explicit force recovery.
- Verification settlement: liveness + start identity + guardian containment;
  terminal `interrupted` with `settledByRunId`.
- Done recovery: reuse persisted completion, repair missing run-log/release
  steps idempotently; duplicate completion classification via recovery record.
- Workspace intent reconciliation: recover a partially materialized creation;
  cleanup stale metadata only when Git has no registration.

Recovery is intentionally distributed by failure domain. The debt is not that
multiple recovery paths exist; it is that they are implemented in separate
modules with overlapping owner/state/reservation/candidate checks and no single
visible recovery state table.

## Migration and release qualification

- Compatibility is read-time classification plus additive fields, not a bulk
  history migration.
- Old binaries ignore new fields/receipts but cannot take the new fence (F06).
- Release qualification is a separate task (0361) with exact-SHA hosted CI,
  cold install, downstream copies, independent review and explicit publication
  authorization.
- Research completion and local PASS are not publication authorization.

## Where repeated corrective tasks come from

The 0355–0370 sequence repeatedly fixed publication ordering, crash windows,
candidate binding and recovery. The architectural cause is a lifecycle spread
across many append-only journals and task-file transitions with several
independent validators. Each fix added a local fence or snapshot; the system
gained correctness but also duplicated discovery, validation and recovery. A
future refactor should target a single authoritative lifecycle snapshot and a
visible transition pipeline, without flattening independent trust domains.
