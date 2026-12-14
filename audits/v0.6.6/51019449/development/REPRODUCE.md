# Reproduction

Use a full Git history including tags and the candidate branch, a non-root Linux/POSIX host, Node 22.22.1, pnpm 10.28.1 and Python 3.12. Use a separate clone of dots/audit. Set A to the absolute path of audits/v0.6.6 in that clone. Run commands from a fresh checkout of the candidate. No original task journals are needed for the public Git comparison.

```bash
set -euo pipefail
E="$A/51019449/development"
(cd "$E" && sha256sum -c SHA256SUMS)
test "$(git rev-parse HEAD)" = 51019449393cf337a1e673926853df79176ae186
export NODE_OPTIONS=--max-old-space-size=4096
pnpm install --frozen-lockfile
Q=tmp/apk/0388
mkdir -p "$Q/logs"
node "$E/scripts/lineage.mjs" >"$Q/public.json"
python3 - "$Q/public.json" "$E/logs/lineage.json" <<'PY'
import json,sys
public,recorded=[json.load(open(p)) for p in sys.argv[1:]]
del recorded['authority']
assert recorded==public
PY
pnpm release:check
dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist)
test -z "$dist_status"
git diff --exit-code HEAD -- dist
node docs/audits/v066-final-corrective/architecture-metrics.cjs "$PWD" 66bbdda5 2562db52 HEAD
```

The release owner's canonical invocation was `node dist/cli/index.js task verify 0388 --owner codex-v066-release-preview --command-timeout-ms 4000000`. It runs the release aggregate and dist check under the managed claim. A public clone cannot reproduce that local authority by checking out the branch. Avoid repeating the aggregate inside the same qualification.

## Focused probes

Use fresh scratch for each replay. The historical signals use disposable fixtures. The scoped pgrep function keeps the interruption tests within the fixture. The corrective driver adjusts only import paths, preserves first-attempt output and records exits. The standalone window driver supplies the required non-Git temporary location for the two plain journal probes.

```bash
bash "$E/scripts/cold.sh"
bash "$E/scripts/af.sh"
bash "$E/scripts/focused.sh"
bash "$E/scripts/corrective.sh"
bash "$E/scripts/verification-windows.sh"
(
  export APK_CLI="$PWD/dist/cli/index.js" NODE_BINARY=$(command -v node)
  export PYTHONPATH="$PWD/docs/research/v066-lifecycle/prototypes:$PWD/docs/research/v066-roadmap/repro"
  d=$(mktemp -d "$PWD/tmp/apk/proof.XXXXXXXX")
  mkdir "$d/home"
  export HOME="$d/home" TMPDIR="$d"
  python3 -B "$E/scripts/preserve.py"
  python3 -B "$E/scripts/f08-preserved.py"
)
bash "$E/scripts/controls.sh"
bash "$E/scripts/extra.sh"
python3 "$E/scripts/archive-summary.py" "$Q/logs/controls"
```

## Git and filesystem matrix

Use the [original build instructions and Git source hashes](../../66bbdda5/development/section10/replay/REPRODUCE.md). GIT_BUILDS must contain the compiled git-2.47.3 and git-2.56.1 directories. Check that the checkout is on ext4 and /dev/shm is tmpfs. The first wrapper extracts candidate sources and verifies the exact C1 and N1 bytes. Its original supplemental CLI attempts fail to import fixture from the extracted directory. The second wrapper preserves these failures and repeats only the 16 supplemental probes from the project root. Inspect every individual outcome. The wrappers report outcomes without aggregating them into an exit code.

```bash
export REPLAY="$A/66bbdda5/development/section10/replay"
export GIT_BUILDS
bash "$E/scripts/n1.sh" >"$Q/n1.log" 2>&1
bash "$E/scripts/n1-cli.sh" >"$Q/n1-cli.log" 2>&1
d=$(head -1 "$Q/n1.log")
(cd "$d" && sha256sum -c "$E/logs/n1/harness.sha256")
test "$(grep -c ' pass$' "$Q/n1.log")" -eq 8
test "$(grep -c 'native partial$' "$Q/n1.log")" -eq 4
test "$(grep -c ' 0$' "$Q/n1-cli.log")" -eq 16
```

Inspect individual logs under $d/logs. The filesystem label ext2/ext3 from stat -f denotes the Linux family. The wrappers separately assert ext4 with findmnt. Fixture IDs vary by run.

## Local authority and privacy

The full managed environment is required by `lineage.mjs --authority`, `legacy.py` (export A), and `ownership.py`. The first two compare byte hashes with prior pins. The third uses the preserved 0373 checkout and its original journal digests. Publicly verifiable content includes Git trees, contracts, [the original completion lines](../../66bbdda5/development/evidence/original-completion-records.jsonl), bookkeeping revisions, and candidate transcripts. A public reader cannot independently establish local journal completeness from a Git clone.

For `downstream.py` use only a fresh, private disposable root. It needs copies named nuts-garden, translator-agent, media-core and release-watcher containing their own .git directories, .tasks and .agentic, plus separate v0.6.3 through v0.6.5 directories extracted from the corresponding Git tags with dist and package.json. Pass that disposable root as the only argument. The script writes temporary test receipts in the Release Watcher copy. No live downstream checkout is an input. The public package contains aggregate results only.

[Redactions](redactions.txt) lists original SHA-256 digests of logs with host paths replaced. The manifest covers the published bytes. Selected GitHub fields and checkout/test lines are excerpts. No private journals, Git configuration, package stores or unrelated operator data accompany this exchange.

## Canonical retry

After the first lifecycle publication refusal, APK classified the first run as interrupted. The retry added --resume. To retain the command stream, a temporary pnpm wrapper called the same installed pnpm with the original arguments, copied its combined output with tee and propagated failure with pipefail. It only intercepts the exact release:check invocation. The wrapper is in scripts/pnpm. REAL_PNPM was the path from command -v pnpm before prepending the wrapper directory. APK_TRANSCRIPT pointed to an ignored scratch file. The witness.py script hashes the same Git metadata fields before and after without exporting configuration contents. The authority.py script checks the primary checkout's branch reservation and the managed checkout's task reservation separately. Its registry worktree ID binds the real path. The distinct worktree ID in the Gate subject binds changed paths and fingerprints.
