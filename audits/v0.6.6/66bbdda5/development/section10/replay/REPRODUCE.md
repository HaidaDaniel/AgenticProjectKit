# Replaying the checks

Use a non-root Linux account, Node 22.22.1, dependencies from the project lockfile, ext4 for the checkout, tmpfs at /dev/shm, and the three Git objects in results.json. Start at the frozen repository root. All test mutations are confined to disposable fixtures. The only files added locally are under the new scratch directory. Use the included Python scripts from the replay directory, with no existing test sources in the scratch directory.

```bash
set -eo pipefail
d=$(mktemp -d "$PWD/tmp/apk/replay-0386.XXXXXXXX")
cp "$REPLAY"/{paired,cli,restored,native,extra,witness,locked,locked-run}.py "$REPLAY/git-sources.sha256" "$d/"
mkdir -p "$d"/{logs,ext4,home/.config/git}
touch "$d/home/global.gitconfig" "$d/home/system.gitconfig"
for r in 13de98a 4220006 66bbdda; do
  mkdir "$d/$r"
  git archive "$r" src dist tsconfig.json package.json | tar -xf - -C "$d/$r"
done
(
  cd "$d"
  for v in 2.56.1 2.47.3; do
    curl -fsSLO "https://www.kernel.org/pub/software/scm/git/git-$v.tar.xz"
  done
  sha256sum -c git-sources.sha256
  for v in 2.56.1 2.47.3; do
    tar -xf "git-$v.tar.xz"
    make -C "git-$v" -j3 CFLAGS=-O1 NO_RUST=YesPlease NO_GETTEXT=YesPlease NO_CURL=YesPlease NO_EXPAT=YesPlease NO_OPENSSL=YesPlease NO_TCLTK=YesPlease git
  done
)
python3 -B "$d/paired.py" 2.56.1 2.47.3
python3 -B "$d/cli.py"
python3 -B "$d/witness.py"
python3 -B "$d/locked-run.py"
```

Set REPLAY to the absolute directory containing the scripts. Inspect individual outcomes in logs. A driver exit of zero alone is insufficient. The C1 and N1 oracles require one passing test, no skips and exit zero on the fix. On the old subject the traversal order determines whether C1 exposes the failure. The forced pointer oracle always requires a surviving canonical pointer, missing administration and nonzero resume with unexplained .git on 4220006. The baseline and fix must settle successfully. CLI rows ending in zero mean the expected assertions held, including expected product refusals. The observation driver adds a read after native failure to a temporary copy of the test in the extracted source tree. It runs separately from the unmodified C1.

The Git source tarballs were checked against kernel.org SHA-256 entries. The builds use the C implementations, with the host template directory. The reported Git versions match Dots. Binary build options on the Dots host are unknown. The fixture home uses explicit empty system and global config files as in the neutral environment. An initial local environment with GIT_CONFIG_NOSYSTEM omitted a required input from git var -l. Its diagnostic refusals and early Gate failures were excluded from qualification. No production check was changed.
