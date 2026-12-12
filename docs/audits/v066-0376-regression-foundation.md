# v0.6.6 lifecycle qualification fixtures · 0376

The input implementation is `d27b2ba`, including the completed F08 fix.
The Research D checkpoint is `467ad44`. Run the fixtures from the APK
repository root on the qualified local POSIX setup. Set `APK_CLI` to the
absolute path of a built checkpoint CLI. Only disposable repositories are
mutated. Snapshot bytes and owner-only modes are generated deterministically
within each disposable repository.

## Archive coverage and work amplification

```sh
PYTHONDONTWRITEBYTECODE=1 python3 docs/research/v066-roadmap/repro/archive-qualification.py --receipts 100 --live 8
```

The runner first completes a real task in a managed workspace, removes the
workspace through APK, and proves the original completion from the primary
using the actual receipt. It then generates individually identifiable,
digest-bound archived sources. Their padding records are explicitly
non-gating. The fixed 20,000-record default varies physical membership and
directory load while holding record count constant. The archived completion
and verification/review identifiers remain real. Repeat with receipts
31/32/33, then 256/1,000 and optionally 5,000 under controlled bytes. The
runner limits its disposable input sizes independently of production policy.

For 0377 add `--candidate-cli <absolute-path>`, `--samples 20` and the
expected candidate outcome. The same older and newer binaries read the
same fixture, alternating order between samples. Keep filesystem-cache state
explicit and repeat with the distinct and duplicate-heavy controls from
Research C. Export stdout to retain raw per-command subprocess, parse, RSS,
and timing results. Validate historical subject and evidence IDs as well as
exit codes before interpreting performance. The 100+8 case is a minimum.
The 256/1,000 and optional 5,000 cases characterize bounded progress or
typed refusal above it.

Checkpoint smoke results on Linux, one instrumented process per sample,
with 20,000 padding records. Faster blocked cases perform less work.

| Archived sources | Extra live worktrees | Encoded archive bytes | Historical Gate |
| ---: | ---: | ---: | --- |
| 31 | 0 | 14,010,080 | PASS |
| 32 | 0 | 14,010,605 | Blocked, incomplete |
| 33 | 0 | 14,011,130 | Blocked, incomplete |
| 100 | 8 | 14,046,305 | Blocked, incomplete |
| 256 | 0 | 14,128,260 | Blocked, incomplete |
| 1,000 | 0 | 14,519,604 | Blocked, incomplete |

The focused lifecycle suite also uses two separately admitted identical
payloads. It corrupts one disposable receipt after a complete read and
expects incomplete authority while the intact membership remains visible.

## Publication barrier and third-source conflict

```sh
PYTHONDONTWRITEBYTECODE=1 python3 docs/research/v066-roadmap/repro/publication-qualification.py writer --expect checkpoint
PYTHONDONTWRITEBYTECODE=1 python3 docs/research/v066-roadmap/repro/publication-qualification.py conflict --expect checkpoint
```

The writer case pauses the cleanup child at the existing receipt publication
boundary, starts a supported agent registration and verifies its exact shard
entry. Checkpoint results were an acknowledgment and successful removal
with the new shard absent from preservation. The conflict case uses a
source disagreement visible to Gate before cleanup. The checkpoint removed
the workspace despite that conflict.

Run candidate cases with `APK_CLI` and `--expect protected`. The writer case
requires every acknowledged registration to survive in the intact checkout
or as an exact retained receipt entry. The conflict case requires refusal
and an intact workspace. The default publication hook is the existing
Research C barrier. If 0378 moves the publication seam, supply a focused
`--hook` for the candidate that preserves the same ready/resume signaling
and asserts the intended phase.

Extend the candidate barriers as follows. Expose exact phase arrival, hold the
writer before append or cleanup before/after native effect, advance the
competing process, then assert its result and re-prove the original
completion. Recreate the same path with a new generation to challenge a
stale admission token. Interrupt after native removal but before settlement
to try a third-source collision and repeat recovery twice. Require
idempotent settlement and independent-worktree progress only when coverage
proves isolation. These additional acceptance oracles depend on 0378's
protocol implementation. The checkpoint fixtures cover the existing
receipt-linked seam and pre-existing conflict.

## Compatibility and historical proofs

Retain the [F08 integration tests](../../src/core/tasks/task.test.ts) for
direct, handoff, ambiguous and preserved-source historical proof. The
canonical verification selection runs their existing `F08` prefix.
Use the exact old-version tags/artifacts and failure distinctions recorded
by [Research C](../research/v066-lifecycle/measurements/f06-old-cleanup.json)
for candidate comparison. Verify the provenance of the executable being
used and distinguish old-tool refusal on the existing fixture from any
mixed-writer safety claim.
