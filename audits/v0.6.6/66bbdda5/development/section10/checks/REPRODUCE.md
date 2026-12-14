# Additional section 10 checks

Start at the repository root on the frozen commit with the locked dependencies and Node 22.22.1. Use a non-root Linux account. Set CHECKS to this directory and d to the scratch directory from [the C1 instructions](../replay/REPRODUCE.md) with both Git builds. The repository's tracked dist must be clean. The Python writer script comes directly from the original Dots delta ZIP. The paired hook is the repository's 0383-matrix.cjs copied under the matching basename. Both use disposable repositories.

```bash
set -e
test "$(git rev-parse HEAD)" = 66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9
git diff --exit-code HEAD
cmp "$CHECKS/writer-oracle-standalone-intent.cjs" docs/audits/v066-final-corrective/replay/0383-matrix.cjs
unset GIT_CONFIG_NOSYSTEM SECOND
export PYTHONDONTWRITEBYTECODE=1
export PYTHONPATH="$PWD/docs/research/v066-lifecycle/prototypes:$PWD/docs/research/v066-roadmap/repro"
export NODE_BINARY="$(command -v node)" APK_CLI="$PWD/dist/cli/index.js"
export TMPDIR="$d/ext4" HOME="$d/home" GIT_TEMPLATE_DIR=/usr/share/git-core/templates
export GIT_CONFIG_SYSTEM="$HOME/system.gitconfig" GIT_CONFIG_GLOBAL="$HOME/global.gitconfig"
PATH="$d/git-2.56.1:$PATH" taskset -c 2,3 python3 -B "$CHECKS/writer-oracle-standalone-intent.py"
for v in 2.56.1 2.47.3; do
  PATH="$d/git-$v:$PATH" taskset -c 2,3 python3 -B "$CHECKS/adjacent.py" "$v"
done
```

For canonical quality use a fresh shell with Node 22.22.1, pnpm 10.28.1 and the full Linux system Git 2.43.0. Use an empty HOME, explicit empty Git config files and a dedicated TMPDIR outside repository ancestry. The local runner assigned CPUs 0 and 1 to this command. All source test files and the standard coverage thresholds are retained.

```bash
set -e
unset GIT_CONFIG_NOSYSTEM
base=$(mktemp -d "$PWD/tmp/apk/n1-ci.XXXXXXXX")
export HOME="$base/home" TMPDIR="$(mktemp -d /tmp/apk-0386-ci.XXXXXXXX)"
mkdir -p "$HOME/.config/git"
export GIT_CONFIG_SYSTEM="$base/system.gitconfig" GIT_CONFIG_GLOBAL="$base/global.gitconfig"
touch "$GIT_CONFIG_SYSTEM" "$GIT_CONFIG_GLOBAL"
taskset -c 0,1 pnpm quality:ci
git diff --exit-code HEAD
git status --porcelain --untracked-files=all --ignored=matching -- dist > "$base/dist-status"
test ! -s "$base/dist-status"
```
