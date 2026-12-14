# v0.6.6 actual-tag validation

The operator authorized the merge, annotated tag, publication and post-tag checks after the [pre-tag Gate](../hosted-final/gate.log) passed. The [prior developer package](https://github.com/HaidaDaniel/AgenticProjectKit/tree/6f26ccc31bbfa557e0e31afca62860920fd60584/audits/v0.6.6/51019449/development) has manifest SHA-256 `1379ccc0d16cccc823396386edfb093fa8230a1c1c092c8807622f9e15d9cd1a`.

| Observation | Result |
| --- | --- |
| [PR merge](merge.log) | `9cb5b73e0290aeaa621de7b7b2c89ee3b0535785` on main has the qualified commit as second parent and the same tree `75f3c78b8488d06377386141f00f47592afd1e7d`. |
| [Local](tag-local.log) and [remote](tag-remote.log) | The published annotated tag object `36660a86664778b1e54621bb91d0f921e0a475d9` peels to `51019449393cf337a1e673926853df79176ae186`. |
| [Actual tag](consumer.log) | Node 22.22.1 and pnpm 10.28.1 resolved the published v0.6.6 Git tag to that SHA. The fresh store downloaded all seven packages. Version, bin metadata, all three aliases, identical help and the entire dist tree passed. Init, sync --write, dry sync, lint, doctor and status passed. The minimal child project had eight doctor warnings and zero failures. |
| [Upgrade and adoption](resume-consumer.log) | The upgrade fixture installed the v0.6.5 tag first. Switching pnpm stores on a populated project failed with ERR_PNPM_UNEXPECTED_STORE. Keeping the original project store upgraded it to v0.6.6 with the expected SHA, executable and dist. |
| [Self-adoption](adoption-doctor.log) | The published package passed preview, apply, sync, lint, doctor and status on a disposable tag archive. The 124 dist files matched. Doctor found no failures and three warnings. All 388 cards were parseable. Generated task and report paths in the log belong solely to the disposable fixture. [Candidate smoke](pretag-adopt.log) was performed before the tag. |
| [Completion](completion.json) | APK [done](done.log) recorded one completion for task 0388. Its [separate bookkeeping commit](completion.log) changed only the task state. The [Historical Gate](historical.log) passed with the same six selected evidence IDs as the live Gate. |

## Reproduction

Use a full checkout with v0.6.5 and v0.6.6 tags, Node 22.22.1, pnpm 10.28.1 and local Linux/POSIX storage. Set P to this directory in the audit clone. Compare the public refs and the tagged tree, then run the installation and adoption probes. The first script includes the unsuccessful store-switch probe. Pass the fresh local transcript to the second script so it can find that disposable fixture. The published redacted log cannot locate a local directory.

```sh
git ls-remote origin refs/tags/v0.6.6 'refs/tags/v0.6.6^{}'
git rev-parse 'v0.6.6^{tree}'
mkdir -p tmp/apk
out=$(mktemp "$PWD/tmp/apk/release-consumer.XXXXXXXX")
if ! bash "$P/consumer.sh" >"$out" 2>&1; then
  grep -q ERR_PNPM_UNEXPECTED_STORE "$out" && bash "$P/resume-consumer.sh" "$out"
fi
```

[Redactions](redactions.txt) lists SHA-256 hashes of source logs where disposable absolute paths were replaced. The completion export contains selected fields and a line hash. No private journals are included. Live downstream projects were untouched. The distribution verified here is the public Git tag. No npm publication is claimed.

[Stable installation guidance and main verification](documentation/README.md) were completed separately after the immutable tag checks.
