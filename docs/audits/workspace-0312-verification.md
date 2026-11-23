# Workspace 0312 verification — CLI contract and usable checkout path

## Snapshot and tools

| Item | Value |
| --- | --- |
| APK baseline | `4227d0e` (0307–0309 integrated above audit baseline `5ef5c6b`) |
| Task | 0312 — Align workspace CLI help and return a usable checkout path |
| Owner | `opencode-corrective-impl` |
| Git / Node / pnpm | 2.43.0 / 24.22.3 / 10.28.1 |

## Original behavior reproduced

- Root help and the generated public reference advertised `--base <dir>` for `workspaces create`; the handler rejected it as an unknown option.
- `workspaces list|status` silently ignored unexpected positional arguments.
- Text creation output omitted the checkout location, so an operator had to parse JSON or inspect records to find the worktree.

## Correction

- A single published usage contract now lives in the command registry and generated reference: `--base` is removed; `--baseline` and `--name` are preserved; `inventory` and `cleanup --target` are included. `--basis` is never confused with `--baseline` in validation.
- The create handler rejects `--base` explicitly with containment guidance and rejects unexpected positionals before any mutation; list/status enforce zero positionals. Root help, subcommand help, registry variants and `docs/cli-commands.md` are asserted equal by existing and new tests.
- Successful text creation prints a `Checkout: <absolute path>` line; JSON creation retains the `worktreePath` field. A failed or interrupted creation prints only bounded diagnostics and no success receipt.
- `--paths` on `workspaces inventory` remains the explicit local-path disclosure; CLI flags never widen the configured ownership boundary.

## Fixture matrix

| Case | Expected | Result |
| --- | --- | --- |
| Root/subcommand help vs registry vs generated docs | Identical, no `--base` usage | Pass |
| `--base` supplied | Explicit refusal before mutation | Pass |
| Create/list unexpected positional | Refused before mutation | Pass |
| Valid `--baseline HEAD` and `--name` | Creation succeeds; checkout path printed and exists | Pass |
| Failed creation (unknown baseline) | Nonzero exit, no `Workspace:`/`Checkout:` receipt | Pass |
| Existing managed workspace JSON | Compatible record shape | Pass (existing suite) |

Focused fixture-regression command:

```
node --import tsx --test --test-name-pattern 'workspace CLI|CLI workspaces|CLI help|CLI reference' src/cli/cli.test.ts
```

The focused group and the broader workspace/status group passed in full at the final candidate.

## Compatibility and limitations

- No existing worktree path changes; legacy invocation scripts using `--baseline`, `--name`, `--run` and `--resource` remain valid. Versioned workspace JSON is unchanged.
- Path disclosure is local only and does not change Git ownership, marker proof or cleanup authority.
- The CLI-parity tests require the committed `dist/**` to be rebuilt from source; canonical verification includes the packaged current-dist check.
