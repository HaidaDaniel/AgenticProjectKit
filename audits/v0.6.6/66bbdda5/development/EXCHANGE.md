# Dots evidence exchange

Use the permanent [dots/audit branch](https://github.com/HaidaDaniel/AgenticProjectKit/tree/dots/audit) in this public repository for every Dots handoff. Use a dedicated local clone outside the APK checkout and managed workspaces. Keep audit files and commits out of production branches. Never merge this branch into them.

1. Fetch `origin dots/audit` and fast-forward the local branch before preparing a handoff. Check that the full candidate SHA matches the intended release and the eight-character directory prefix.
2. Developers publish under `audits/<release-version>/<candidate-short-sha>/development/`. Only Dots writes the sibling `review/` directory. Preserve prior evidence and reference it by commit. Keep private journals and unredacted inputs outside Git.
3. Include the full candidate, implementation commits, updated handoff, findings disposition, verification results and raw logs, reproduction scripts, architecture metrics, limitations and remaining operator decisions. Inspect every payload including nested archives and metadata for secrets and personal or machine information. Label derivatives and retain the original hashes, redactions and verification limits.
4. Hash every published package file except the root `SHA256SUMS` itself. Verify the manifest against committed bytes. Fetch again before publication. If the remote advanced, preserve both histories and check the combined tree before a normal push to `dots/audit`. Never force-push or overwrite auditor results.
5. Confirm the remote commit and report its full SHA, immutable development URL, manifest SHA-256 and contents. No manual transfer is needed. Publication carries no approval, task transition or release authorization.
