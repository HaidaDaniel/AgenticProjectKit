# One authorized repair after review exhaustion

[0538](../../.tasks/0538-authorize-one-repair-after-review-exhaustion.md) is approved for implementation in the main development line after 0521 and before the v0.6.15 freeze. Use synthetic qualification only.

## Diagnosis

The active Orchestrator 0253 claim is in review in its original managed checkout. The stage card remains todo. Ten independent reviews requested changes on successive candidates. The last candidate passed its checks, but the tenth review found a late stop after worker exit that can retire the reader with pending input and let manual review reuse an old file seal. Keep 0254 blocked.

The consumer pins APK 0.6.6 at `773b69aee32ba1882299dcc8db797da3dbfa6eaa`. The tag of the same version peels to a different commit. Use the exact installation. Three decision records carry the same allowance for reviews nine and ten across candidate changes. Only current grants count and the effective maximum stays ten. Another ordinary grant cannot authorize review eleven. A repair changes the SHA and stales the prior grant, while the ten spent reviews remain in history. A simple ceiling increase or an extra candidate grant cannot safely capture this transition.

## Boundaries

1. First qualify the proposed change on synthetic repositories. Preserve old claim and worker formats, prior evidence and exact installation pins. Test the predecessor on both sides of each transition. Coordinate exclusive access explicitly. The legacy executable cannot be assumed to honor a later lock or decision. Before activation document which exact compatible executable handles every operation, including dependency checks and replay, until a qualified migration. Refuse unsupported mixed writers or readers.
2. Before the first durable write, rollback means staying on the original installation and unchanged history. After activation preserve every record and use a proven compatible recovery path. Hold on an incompatible downgrade. Never edit or truncate a journal to make an older gate pass. The separate migration in 0265 retains its own prerequisites and qualification.
3. Live continuation requires separate downstream authority and a new explicit decision from the human project owner for this particular exhausted claim. Reconfirm checkout, owner, rejected SHA, final review, budget and absence of active operations. Keep private identifiers in the consumer evidence. Never reclaim the stage card.
4. The downstream repair must first reproduce a stop after confirmed exit with input pending. Stop automatic effects immediately. Account for pending input and invalidate stale seals before manual review. Commit the repair, rerun the full task verification and require a fresh independent pass under the bounded authorization. A failed attempt leaves the task blocked.

The implementation approval covers APK and synthetic qualification only. No consumer action, migration, live exception or release is authorized by this handoff.
