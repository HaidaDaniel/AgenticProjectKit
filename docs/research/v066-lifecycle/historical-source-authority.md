# Historical source authority and completeness

## Current behavior

- `listLifecycleSources` discovers the current checkout, available linked
  worktrees and preserved receipts.
- Each source file is validated as its own baseline/epoch chain.
- Merged JSONL readers deduplicate identical records and refuse same-key
  conflicts.
- `complete:false` means an unavailable/oversized/over-bound source set.
- Preservation validates only the current checkout + selected workspace, then
  publishes a content-addressed receipt; cleanup removes the workspace.
- Historical Gate reads the merged/preserved sources.

## Reproduced gap (F03)

Fixture: primary and selected workspace had identical `evidence-conflict`
content; a third live worktree had a different record with the same ID.
Preservation scoped to primary+selected passed; cleanup removed the workspace;
the global reader then failed closed with a same-ID conflict
(`measurements/f03-three-source-conflict.json`).

The same global Gate diagnostic occurs before and after cleanup. Cleanup
bypasses an existing conflict because it validates a narrower authority set.
The repeat fixture uses a real recorded completion and records both Gate
results and the successful cleanup.

## Required separation

1. **Source-local validation** — each source's own chain, format, identity and
   containment. It proves internal validity, not global completeness.
2. **Global conflict validation** — compare candidate receipt record keys and
   predecessor identities against all available sources and retained receipts.
3. **Completeness proof** — a generation/manifest proves which sources were
   considered and whether any were unavailable.
4. **Removal authorization** — only after 1–3 for the selected source and a
   safe answer for unrelated unavailable sources.
5. **Historical Gate** — re-proves from the same authority model; an index
   cannot synthesize PASS.

## Conflict keys

At minimum: evidence ID, baseline ID, epoch ID, recovery ID, reconciliation ID,
agent ID (identity tuple), completion run ID. Equal records deduplicate only
after source validation; same key + different normalized record content is a hard conflict. Physical
byte identities remain independently tracked.

## Unavailable unrelated sources

Do not declare global completeness when a source is unavailable. Two safe
policies:

- **Strict:** block removal/historical proof until the source is readable. Any operator policy for an unavailable source
  is separate from proof eligibility.
- **Scoped:** prove that the requested task's authority chain cannot be affected
  by the unavailable source (for example, no key overlap via a trustworthy
  index), and report the scope. This requires a conflict index that is itself
  validated and rebuildable.

A scoped proof is only acceptable if it is genuinely source-scoped and cannot
hide a potential collision. A "skip unavailable" diagnostic is not a proof.

## Recommended design

- Immutable source files/receipts remain authority.
- A rebuildable conflict/completeness index maps keys to source/digest and
  records generation + unavailable sources.
- Preservation builds the candidate receipt, validates it against the index and
  all available sources, and records the generation.
- Removal requires a fresh generation check; if an unavailable source could
  overlap, fail closed.
- The index is derived: corruption/missing index triggers rebuild or refusal,
  never a PASS.
- The Gate uses the same authority model, not a separate shortcut.

## Tests required

- three-source same-ID conflict (reproduced);
- identical duplicate records deduplicate;
- conflicting baseline/epoch/recovery/agent identities;
- missing predecessor;
- malformed receipt;
- incomplete discovery;
- index deleted/corrupt/stale → rebuild or fail closed;
- unavailable unrelated source with no key overlap vs possible overlap.

## Residual limitation

Without a global source registry, APK cannot prove that an unregistered external
copy does not exist. The guarantee applies to discovered Git worktrees and
preserved receipts within the declared model.
