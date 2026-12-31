# APK v0.6.13 consumer qualification matrix

This matrix is a local, disposable-fixture qualification. It does not prove
live enrollment, remote archive identity, deployment readiness or another
repository's state. Only independent retrieval and byte comparison during
release qualification can establish remote archive identity. No consumer
repository, deployment, profile catalog or hosted run is changed by these
commands.

## Commands

```sh
node scripts/qualify-consumers.mjs --local
node scripts/qualify-consumers.mjs --installed <package-directory>
node --test scripts/consumer-compatibility.test.mjs scripts/qualify-consumers.test.mjs
```

`--installed` verifies the supplied package's raw manifest and distribution
hashes against the expected build (the local checkout by default, or
`--expect-manifest <sha256>` and `--expect-dist <sha256>`), then runs the same
thirteen fixture scenarios against the supplied package's launcher and
exported `dist/api/v1.js` API without repacking it or falling back to local
`dist`. A different build with the same `0.6.6` banner is refused. `--local`
additionally exercises pinned older readers from full Git history: an
observed refusal requires a passing ordinary lint control and a refusal
attributable to the outcome section or conditional edge; a missing commit/tag
is reported as `missing-reader`, never as an observed refusal. Hosted source
tests remain independent of historical refs.

## Executed fixtures

Each scenario builds its own disposable Git fixture with its own lock shape,
integrity record, ignore rules, hooks, task state, instructions, history and
archived task. The script executes the tested package's upgrade check, lock
and installation identity inspection, bulk `tasks inspect --json` CLI, exported
ESM API and preview parity check, archived historical replay, and a create ->
restore rollback check in that fixture. Every observed status, pass, refusal,
count and byte comparison in the report is derived from command exit codes,
parsed JSON output or file hashes; no scenario result is a declared constant.
`--break-fixture <scenario-id>` deliberately corrupts one fixture for the
negative regression test, which must make the report fail and exit nonzero.

| Scenario | Consumer identity | Fixture / failure focus | Failure control | Required action |
| --- | --- | --- | --- | --- |
| 01 | Tag-pinned 0.6.6 (pnpm 10, integrity present) | missing ignores, locked task | Ignore/lock incompleteness is observed | Resolve ignores/locks and retest in a disposable copy |
| 02 | Tag-pinned 0.6.6 (pnpm 10, integrity missing) | missing archive integrity | `unknown` until integrity is independently verified | Recreate lock with reviewed integrity; never hand-edit SRI |
| 03 | Tag-pinned 0.6.6 (pnpm 12, integrity present) | generated/custom exports | Customized bytes are preserved | Compare exports file by file and retest |
| 04 | Tag-pinned 0.6.6 (pnpm 12, integrity missing) | locked task and legacy lock shape | Unknown lock shape refused | Preserve lock, inspect shape, resolve before switching |
| 05 | 0392 supervised consumer 1 | lock shape and workspace metadata | Refuse unknown lock shape | Reconcile lock in isolated copy; keep 0392 profile pinned |
| 06 | 0392 supervised consumer 2 | missing integrity | Unknown until integrity verified | Compare archive SHA-512 to reviewed commit; retest |
| 07 | 0392 supervised consumer 3 | locked lint hook | Refuse hook bypass | Obtain owner-approved hook/command amendment; retest |
| 08 | 0392 supervised consumer 4 | owner amendment and customized exports | Require explicit owner amendment epoch | Preserve provenance, exports and original writer |
| 09 | 0392 supervised consumer 5 | closed-task history beyond prior reader limits | Refuse unproved replacement | Keep closed history; start a scoped corrective task |
| 10 | 0392 supervised consumer 6 | cross-branch drift / private receipts | Refuse identity collision | Compare pinned branches, keep receipts private, retest |
| 11 | Distinct same-banner intermediate | same banner, different dist | Refuse version collision | Keep 0392 and intermediate as separate immutable catalog entries |
| 12 | 0.6.9 installation | quoted workspace deprecation warning | Accept supported metadata only | Verify lock/reader compatibility and retest |
| 13 | Legacy 0.5.0 reader | outcome/conditional unsupported | Refuse unsupported work before dispatch | Keep old operations pinned; use a compatible writer |

The separate **v0.6.12 control** extracts the v0.6.12 package and executes its
instruction exports: three active exports, six legacy generated exports and two
customized variants whose bytes are compared before and after export commands
(eleven instruction-export artifacts total, two customized variants preserved).
Two disposable v0.6.12 fixtures with missing integrity are checked by the
target upgrade check and counted only when the missing-integrity finding is
observed; the target upgrade check is also executed on the control fixture and
its observed readiness and findings are recorded. Its historical replay reads an archived card and its rollback
restores removed legacy exports byte-for-byte. It remains the validated
installation and rollback baseline.

## Remedies and adoption checklist

- **Locks/integrity:** never delete metadata or hand-edit integrity. Recreate
  the lock with the reviewed package manager in an isolated copy and compare
  its SHA-512 SRI to the exact downloaded archive.
- **Hooks/commands:** replace unsupported command or hook assumptions through
  an explicit owner-approved contract amendment; preserve every check.
- **Journals/owner amendments/closed history:** keep append-only journals and
  provenance; use supported amendment epochs or scoped corrective tasks. Do
  not rewrite completed history.
- **Cross-branch drift/private receipts:** compare pinned local refs, keep
  claims and gates local, and never publish private receipts or local paths.
- **Exports:** review generated/customized instructions file by file; never
  overwrite customized local rules automatically.
- **Operations:** retain the reviewed 0392 profile for active operations,
  settle old operations on their original build, keep separate catalog entries
  by immutable manifest/distribution identity, and allow only one writer
  version per Git common directory. Unknown builds receive no new admission.
- **Rollback:** retain the prior archive, manifest, distribution, profile and
  evidence; restore only after proving the old reader can consume current
  records. Local fixture results are not remote archive proof.
