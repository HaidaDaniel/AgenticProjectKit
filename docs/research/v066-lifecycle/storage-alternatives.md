# Storage architecture alternatives

The comparison is against APK's actual authority model: append-only journals,
independent claim/epoch chains, candidate-bound evidence, content-addressed
preservation receipts and historical Gate. A candidate is not viable if it
cannot prove completeness/conflicts or loses provenance.

## A. Improved current JSONL

- Source of truth: existing JSONL files + receipts.
- Changes: command-local immutable snapshot, separate live/archive discovery,
  bounded task/source selection, deduplicated reads, checkout admission.
- Correctness: preserves all current semantics; no migration.
- Performance: removes repeated discovery/parse within a command, but each
  command still scans selected sources.
- Storage: unchanged.
- Risk: low; cannot alone solve addressable lookup/large-history growth.
- Evidence: Research A finds repeated discovery and reads. The earlier prototype
  times a simpler merge kernel and does not directly measure snapshot reuse.

## B. Source-preserving indexed JSONL

- Source of truth: existing immutable JSONL/receipts.
- Derived: JSONL-specific mapping from task and record keys to file offsets
  and a source generation. Archive and live discovery still follow the current
  source model. This is the smallest persistent index option.
- Correctness: index is derived; missing/stale/corrupt index forces rebuild or
  fail-closed, never PASS. Source chains remain independently validated.
- Performance: addressable lookup avoids full scan; duplicate-heavy and
  task-scoped reads improve most.
- Storage: index overhead; rebuildable.
- Risk: medium; index/source consistency and rebuild testing.
- Evidence: the phased offset index first lookup is 14.84 ms at 100 unique
  sources versus 34.76 ms for JSONL scans. Full offset rebuild is 46.41 ms.

## C. Consolidated immutable segments

- Source of truth: content-addressed immutable segments + manifests + source
  lineage. Existing journals can be imported into segments.
- Correctness: manifest must prove which segments are authoritative; unreferenced
  staged segments are not authority. Independent chains need per-source segment
  metadata.
- Performance: deduplication and bounded fan-out; manifest lookup.
- Storage: best for duplicate-heavy histories (prototype duplicate-100: 136 KB
  segments vs 176 KB SQLite; unique-100: 13.8 MB segments vs 16.9 MB SQLite).
- Risk: high; migration, compaction, reachability and historical proof.
- Evidence: prototype segments; crash test shows staged segment without
  manifest is not authority.

## D. SQLite or embedded transactional store

- Source of truth options:
  1. **Derived index only** (recommended investigation): authoritative bytes
     stay in JSONL/receipts; DB can be deleted/rebuilt.
  2. **Full authority**: journals imported into DB; much larger migration and
     new trust boundary.
- Strengths: transactions, indexed lookup, uniqueness/conflict constraints,
  backup API, no server, `node:sqlite` is available in pinned Node 22.22.1.
- Limits: WAL/durability depends on FS/platform; native Git/worktree effects are
  outside the transaction; schema/migration/versioning; Windows/macOS and
  network FS behavior; Node experimental API and packaging.
- Performance: prototype SQLite was not automatically faster than an in-memory
  index for unique data (35/105/261 ms at 8/31/100 sources); it was competitive
  for duplicate-heavy data (72 ms at 31 sources vs 100 ms JSONL).
- Risk: high for full authority; medium for derived index.
- Evidence: phased authority build and lookup, phased derived hybrid,
  and crash test (committed row survives SIGKILL, uncommitted row absent).
  Research B covers SQLite operational semantics separately.

## E. Hybrid

- Authoritative journals and receipts behind a source catalog, with an
  independent rebuildable index and command-local validated snapshots.
  Apply checkout admission to all options. This option separates proof
  validation from any physical layout or index backend.
- Correctness: one source of truth (immutable bytes); index is derived and
  rebuildable; generation/conflict proof; native effects use durable intent.
- Performance: best combination for addressable lookup and bounded reads.
- Risk: two authority models only if the index is allowed to decide PASS/removal.
  Keep the rule explicit: **index never authorizes**.
- Evidence: the phased SQLite sidecar first lookup is 15.39 ms at 100 unique
  sources and full rebuild is 185.88 ms. The JSON offset implementation is
  cheaper to rebuild in these fixtures. F03 motivates independent coverage
  validation in either implementation.

## F. Other approaches

- External workflow engine/daemon/cloud CAS: rejected for local-first APK
  without a measured need (Research B).
- Global read cache: rejected; stale verdict before destructive operation.
- Git refs as lifecycle storage: private-data/access/retention problems; not
  selected.
- Record-level content addressing without a manifest: deduplication only, no
  completeness proof.

## Source-of-truth rule

For any hybrid:

1. Immutable source bytes + source identity are authority.
2. Index/manifest is derived, generation-bound and rebuildable.
3. A missing/stale/corrupt index is an incomplete read, never a PASS.
4. Native removal uses durable intent + post-effect observation; a database
   transaction does not cover it.
5. Historical record IDs and provenance are never rewritten.

## Comparison summary

| Criterion | A JSONL+snapshot | B indexed JSONL | C segments | D SQLite authority | E hybrid |
| --- | --- | --- | --- | --- | --- |
| Correctness | high | high if derived | high with manifest | medium/high | high |
| Provenance | unchanged | unchanged | needs lineage | import bytes and memberships | unchanged |
| Completeness | bounded scan | index+generation | manifest | index+generation | index+generation |
| Read performance | improved | high | high lookup, parse payload | high indexed | high |
| Write performance | unchanged | index write | segment+manifest | transaction | segment/index |
| Storage growth | baseline | +index | dedup | +DB | +index/segments |
| Portability | high | medium | medium | medium | medium |
| Migration | none | index rebuild | import/compaction | schema/migration | staged |
| Runtime deps | none | none/low | none | Node sqlite/experimental | none/low |
| Risk | low | medium | high | high | medium-high |

No final technology selection is made here. Research D decides after packaging,
portability and migration review.
