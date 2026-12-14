# v0.6.6 post-release validation

The operator authorized publication on 2026-12-14. The published [Git tag](https://github.com/HaidaDaniel/AgenticProjectKit/tree/v0.6.6) passed installation, upgrade and self-adoption checks. The [release note](../releases/v0.6.6.md) retains the wording from before tag creation.

## Published identity

| Item | Verified value |
| --- | --- |
| Annotated tag object | `36660a86664778b1e54621bb91d0f921e0a475d9` |
| Peeled commit | `51019449393cf337a1e673926853df79176ae186` |
| Release tree | `75f3c78b8488d06377386141f00f47592afd1e7d` |
| [PR 10](https://github.com/HaidaDaniel/AgenticProjectKit/pull/10) merge into main | `9cb5b73e0290aeaa621de7b7b2c89ee3b0535785`, same tree |
| Package | `agentic-project-kit` version `0.6.6` |
| Task 0388 completion bookkeeping | `91b225dda6bca9bead864d128667a4aaedf8b47b` |

The local and remote annotated tag object and peeled commit agreed. The tag points to the qualified PR head. The merge preserves that commit as its second parent. Subsequent bookkeeping stays outside the tag.

## Pre-tag qualification

[Exact release candidate Quality](https://github.com/HaidaDaniel/AgenticProjectKit/actions/runs/49293781531/job/151817323009) checked out the full release SHA and passed all 13 steps on attempt 3. Attempts 1 and 2 skipped that job. The ordinary PR check ran on a separate merge revision. The exact job passed 1,322 source tests and 38 documentation tests. Hosted coverage reached 91.45% lines and statements, 98.36% functions and 83.09% branches. The release build, committed dist parity and drift checks passed.

The [pre-tag evidence](https://github.com/HaidaDaniel/AgenticProjectKit/tree/6f26ccc31bbfa557e0e31afca62860920fd60584/audits/v0.6.6/51019449/development) includes the five passing checks, independent sprint review and full lineage. The release Gate passed before publication. The installed candidate's 124 dist files matched the commit. A disposable copy passed adoption preview, apply, sync, lint, doctor and status.

## Actual tag installation

A fresh consumer outside Git used Node.js `22.22.1`, pnpm `10.28.1` and empty store and cache directories.

```sh
pnpm add -D --store-dir <fresh-store> --cache-dir <fresh-cache> \
  "agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.6"
```

The lockfile resolved the tag to the exact peeled commit. All seven packages were downloaded with zero reused. The installed package metadata and entry points matched the tag. The entire installed dist tree was byte-identical to the Git archive. The commands `apk`, `apkit` and `agentic-project-kit` all reported version `0.6.6` and produced identical help.

A fresh Git project passed init, sync --write, check-only sync, lint, doctor and status with the installed CLI. Doctor reported eight warnings and zero failures on the minimal project. A separate consumer installed v0.6.5 first. pnpm refused to switch stores for an existing node_modules directory. Reusing that consumer's original store upgraded the package to v0.6.6. The lockfile, CLI version and installed dist matched the new tag.

## Self-adoption and completion

The tag-installed CLI ran against a disposable Git fixture populated from the published tag. Adoption preview left the working tree clean. Apply created adoption artifacts only in that fixture. Source, dist, package metadata and lockfile remained unchanged. Sync, lint, doctor and status exited successfully. Lint reported warnings with all 388 task cards parseable. Doctor reported zero failures and three warnings for the empty agent registry, bounded discovery and absent .env.example.

APK completed 0388 after the checks. Its Historical Gate reselected the original five checks and independent review. The [developer evidence directory](https://github.com/HaidaDaniel/AgenticProjectKit/tree/dots/audit/audits/v0.6.6/51019449/development) keeps post-tag observations separate from qualification.

## Limits

This record covers Git-tag distribution. No npm publication is claimed. Tests used disposable projects on Linux. No live downstream repository was upgraded. Use one writer version on local Linux/POSIX storage. Repository identity remains path-bound. Cleanup can remain fenced indefinitely if a native outcome cannot be proved.

Task 0361 remains blocked. Task 0221 gained no inferred ownership boundary. Historical Gates for 0354, 0355, 0356 and 0362 remain blocked under their four approved exceptions. The [qualification matrix](https://github.com/HaidaDaniel/AgenticProjectKit/blob/6f26ccc31bbfa557e0e31afca62860920fd60584/audits/v0.6.6/51019449/development/MATRIX.md) documents the scope of current regression evidence and the accepted availability and coverage limits.
