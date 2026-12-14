# Locking and recovery inventory

## Lock domains

| Lock | Scope | Main users | Purpose |
| --- | --- | --- | --- |
| workspace mutation | workspace/common | create, prepare, adopt, cleanup, preserve | serialize topology and destructive workspace work |
| shared task coordination | Git common store per task | claim, epoch, done, recovery, verification admission/terminal, cleanup, handoff, prepare, adoption | fence ownership and the v0.6.6 writer/removal boundary |
| checkout-local task mutation | checkout | transitions, task-file writes | serialize one checkout's task mutation |
| evidence append | checkout | all evidence writers | whole-file append atomicity |
| verification-runs append | checkout | run start/terminal/settlement | run-journal atomicity and terminal fence |
| baseline journal | checkout | claim/epoch baseline publication | baseline append/replacement |
| review budget | checkout per task | review preparation | scarce review/frontier budget |
| worker-review lifecycle | session/worker | worker review issuance/result | worker session consistency |
| reconciliation | common/checkout | operator reconciliation | append-only reconciliation |
| recovery (`<kind>-recovery`) | failure-domain | claim/lock/terminal/workspace recovery | explicit recovery serialization |
| task candidate | checkout | candidate/attribution capture | candidate consistency |

## Documented order

The normal lifecycle order is:

```
workspace mutation lock
  -> shared per-task coordination lock
    -> checkout-local task/evidence/run/baseline lock
```

Claim takes the shared lock, then the reservation, then the local task lock.
Recovery holds the local lock while releasing/rebinding the reservation under
the shared lock. The common lock must not be acquired while holding a local
lock. Verification holds the shared lock only for admission and terminal
publication, not for command execution.

## Recovery boundaries

| Failure | Recovery | Authority |
| --- | --- | --- |
| stale/foreign claim | operator `task recover` with actor/reason | reservation + recovery journal |
| orphan reservation on todo | operator recovery | common store |
| interrupted verification | next verify settlement with liveness/start identity/guardian inspection | run journal + receipts |
| unresolved guardian/session | hold; operator inspects/terminates out of band | process observation, never a saved PID signal |
| duplicate completion | operator `task recover --keep-run-id` classification | recovery record + evidence |
| done crash window | idempotent done resume from persisted completion | completion evidence |
| partial workspace creation | intent reconciliation / prepare resume | workspace intent + Git registration |
| stale workspace metadata | cleanup missing-state retirement | workspace record + Git |
| malformed lock | explicit lock recovery | lock record |
| malformed journal | fail closed; operator repair out of band | journal parser |

## Current gaps

- F02: several supported writers do not take the shared task lock while cleanup
  removes the whole checkout.
- F03: preservation validates a scoped source pair; global conflict validation
  happens later.
- No single recovery-state table; five modules implement recovery with
  overlapping owner/state/reservation checks.
- The shared task lock is per task, not checkout-scoped; a cleanup that removes
  a checkout can race another task's writer in the same checkout.

## Constraints for any future coordination change

- Preserve independent workspaces; no global serialization of test execution.
- Keep a single documented lock order and publish a deadlock analysis.
- Do not hold a lock across user command execution.
- External writers remain outside OS-level containment claims.
- Any checkout-scoped admission fence must not make normal verification hold
  the fence for the whole check.
