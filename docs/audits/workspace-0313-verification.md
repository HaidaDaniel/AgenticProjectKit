# Workspace 0313 verification — managed subtree discovery boundary

## Snapshot and tools

| Item | Value |
| --- | --- |
| APK baseline | `c69d51f` (0307–0312 integrated above audit baseline `5ef5c6b`) |
| Task | 0313 — Exclude managed worktree subtrees from parent discovery |
| Owner | `opencode-corrective-impl` |
| Git / Node / pnpm | 2.43.0 / 24.22.3 / 10.28.1 |

## Original behavior reproduced

- Context fallback (`git ls-files` unavailable) walked `.apk-workspaces/` and offered a child checkout's files as parent-project context.
- Non-Git quality fallback discovered Go tests inside `.apk-workspaces/`, while Git-aware enumeration normally excluded them through `.gitignore`.
- Broad runtime directory discovery included the managed workspace base as a top-level project directory.

## Correction

- The canonical `.apk-workspaces/` subtree is added to the hardcoded exclusion sets of runtime scanning, Go test discovery and context enumeration. The exclusion applies to bounded filesystem fallback as well as the contextual path filters, so a failed or unavailable Git enumeration cannot leak child-checkout content.
- Git-aware enumeration remains authoritative and `.gitignore` semantics remain intact. Normal nested project paths (for example `internal/db/db_test.go` or `src/visible.ts`) and explicitly required task context are positive controls and remain available.
- `docs/context-system.md` documents the boundary and states that host/downstream tool exclusions (IDE indexers, watchers, Python lint recursion, Docker build contexts) are separate project-specific decisions; no speculative global ignore rule, dependency, Docker build or host config change was made.

## Fixture matrix

| Case | Expected | Result |
| --- | --- | --- |
| Non-Git Go fixture with workspace test and normal nested test | Only normal test detected | Pass |
| Git Go fixture with forced-added workspace test | Only normal test detected | Pass |
| Repository scan with managed workspace base | Base absent from top-level directories | Pass |
| Non-Git context fallback with workspace and normal source | Only normal source discovered | Pass |
| Git context with forced-added workspace file | Workspace file filtered | Pass |
| Explicitly required context inside workspace subtree | Still included | Pass |
| Scanner/quality/context/audit suites | No regressions | Pass (84 tests) |

Focused fixture-regression command:

```
node scripts/test-source.mjs src/core/quality/quality.test.ts src/core/docs/context.test.ts src/core/audit/audit.test.ts
```

Result: 84 passed, 0 failed.

## Downstream and limitations

- Nuts Garden broad TypeScript paths and explicit Vitest roots, and Translator Agent pytest paths, were used as shape references only; no actual downstream worktree, Docker context or host config was modified.
- Unreadable directories and interrupted enumerations are bounded and read-only by the existing walk caps; ACL/root-specific cases and live watcher behavior were not exercised.
- This change narrows broad discovery only; it does not relocate, rename or delete any workspace directory or record.
