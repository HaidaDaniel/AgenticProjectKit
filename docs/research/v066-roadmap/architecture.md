# Architecture proposals

## Source authority and historical storage

Extend ADR-0141 incrementally. Git's canonical registration defines live
source membership. The repository-bound preservation store provides immutable
archived sources. A logical source and generation establish lineage. A blob
digest establishes physical byte identity. Identical payloads may share
physical storage while their source membership remains independently provable.

Inventory live and archived sources with separate budgets. Enumerate archive
metadata in bounded pages and retain a streaming validation path. Every
receipt that could contribute a requested key or conflict must be included
in the proof of coverage. A page limit, missing source, unsupported format,
or unresolved race is explicit unavailability. A task filter is applied
after coverage has established that omitting the other sources is sound.
Retain a complete bounded verification path when a sidecar is absent or stale.
For cleanup, only a current, complete inventory can authorize removal.

Provide a command-local snapshot of discovery, source versions, parsed
records and diagnostics. Keep checkout-local attribution separate from the
cross-source historical view. Deduplicate exact canonical records only after
source-local validation. Reject same-key disagreement across evidence,
baseline/epoch, completion, recovery, reconciliation, verification and
agent/run identities using their existing domain rules. A filesystem timestamp
alone cannot prove authority. Keep raw formats, hashes, record IDs, independent
chains and completion evidence sets intact.

The first persistent index candidate is a derived task/key/source catalog
behind the snapshot interface. A validated immutable generation can reuse
coverage. Mutable sources require revalidation. The sidecar must be rebuildable
from authoritative bytes and independently checked before scoped lookup.
Escalate backend evaluation only after matched proof-inclusive measurements
show a need. Rebuild and compare with a full validated scan before admitting
an indexed path; stale, corrupt or incomplete state falls back safely or
refuses. Cache state never participates in evidence IDs or Gate policy.

## Writer admission and native removal

A writer captures a token for the canonical checkout identity and a
non-reused generation before starting work that may produce lifecycle
records. A synchronous writer can acquire it in its guarded write path.
Long test and reviewer work stays outside the guard. At every append,
publication and acknowledgment, revalidate the original token and
authority. A stale writer cannot bind itself to a replacement checkout at
the same path. Append to the canonical store under the guard before
acknowledging publication. Cleanup seals the target generation with a
durable intent, waits for in-scope unsettled writers or refuses, and stages
the exact source bytes. Final admission validates the candidate receipt against the
complete source/conflict view, including third checkouts. Source membership
and competing publication are fenced across the final check and the native
effect. A generation check followed by unlocked removal leaves the F03 race.

Start with a bounded common publication guard around final validation,
receipt admission, native effect observation and settlement. Use a compatible
lock order, proposed as workspace mutation → checkout admission → common
publication → shared task → local append. Audit current call paths before
adopting the order, and require lock-order and unrelated-worktree progress
tests before expanding use. No tests, network access or agent sessions run
under the shared guard. If native Git lock ownership or filesystem behavior
cannot be observed, refuse and keep the intent. Bound native execution and publish the acquisition timeout,
expected contention and recovery action for the qualified platform. A
stale lock or timeout never certifies the native outcome. Native removal has no database
transaction. Durable intent precedes effect, and settlement follows proof of
the registered path's actual outcome. The intent survives process exit
and guard release. Every participant checks unresolved intents under the
common guard. Refuse changes that could invalidate the pending conflict,
source membership or native-effect proof. Allow unrelated progress only
when that separation is proved. Recovery revalidates current coverage,
receipt authority and the exact native state before settling idempotently.
A receipt and a settlement establish different facts.

The user-visible recovery states are sealed, receipt published, native effect
unknown, and settled. Preserve the target until the necessary proof exists.
Crash before native removal can resume safely or release the seal only after
proving the native state and honoring the receipt. After removal, recover
from the receipt and settle. A binary rollback cannot undo a native effect.
Ordinary process interruption fixtures do not qualify arbitrary power loss or
external writers. Use a documented filesystem and tool scope for release.

## Retention, repository identity and compatibility

Keep all admitted receipts and referenced manifests. Allow exact-byte reuse.
Certificate age, latest-generation status and duplicate payload bytes alone
cannot make older membership or a conflict witness disposable. Leave physical
packing, private export/import and reachability-based pruning for later parity
and interruption qualification.

Keep the current path-bound instance identity as an explicit v0.6.6 support
boundary. Document that renames, mount moves and cloned Git ancestry do not
rebind receipt authority. A later explicit verified relocation/export
mechanism should separate logical repository identity from writable instance
identity and test conflicting forks and interrupted restores. Maintain private
permissions and containment; a Git push carries no private journal contents.

Preserve reading of supported legacy raw histories and refuse unknown
protocols. New mutators perform version preflight. Old binaries may ignore
markers and fences, so run one qualified generation of mutators on each
shared repository, retire old mutation paths before enabling cleanup and
test the exact documented old-version scopes. New completion snapshot fields
can cause an old reader to refuse the journal, so report tested read and
write compatibility separately. An APK-only fence cannot
constrain arbitrary external Git or file writers.

## Modules, performance and testing

Reuse the current CLI, Git engine, task policy and Gate. Expose a narrow source
catalog interface, a source-domain parser and ownership/attribution proof
boundary, and a publication coordinator with named recovery outcomes.
Dependencies flow from command/transition entrypoints through these seams to
Git and file adapters. Gate owns verdicts; store adapters expose coverage and
records. Keep public facades and existing formats. First extract only the
small helpers needed by the correctness patches. Broader parser, workflow,
workspace and import cycle reduction can proceed after release one seam at a
time with representation parity.

Reuse pinned Git facts in a command and batch documented equivalent
queries. Keep independent checks across trust boundaries. Fixture builders
should exercise real Git, real CLI processes and failure windows without
reducing assertions, coverage or test discovery. Support recovery discovery
with typed, sanitized reasons and read-only inspection commands. Generate
role-specific context from canonical policy and show exact sources, candidate
and verification requirements; measure before shrinking input. SDK or
workflow-runtime dependencies are unnecessary for either change.

## Rejected directions

- Replacing authoritative journals with SQLite or segments introduces a
  migration and a second compatibility problem. An indexed projection is
  cheaper to roll back and keeps source-lineage treatment explicit.
- Raising the existing global limit or dropping old receipts hides F01 or loses
  proof. Separate budgets, verified coverage and explicit diagnostics address
  the actual failure.
- A cross-command verdict cache or task filter that cannot establish negative
  coverage may hide missing records or conflicts.
- A task lock alone misses checkout-wide writers. A daemon or a global
  scheduler across verification would add failure modes and serialize
  unrelated work. Filesystem or binary controls remain outside the cooperative
  guarantee unless separately qualified.
- Flattening histories or deriving an old completion from task state defeats
  candidate and ownership replay. A line-count-driven rewrite adds migration
  exposure while leaving the demonstrated defects unresolved.
