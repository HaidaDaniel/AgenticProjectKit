#!/bin/bash
set -euo pipefail
sha=$(git rev-parse HEAD)
test "$sha" = 51019449393cf337a1e673926853df79176ae186
r=$(mktemp -d "$PWD/tmp/apk/n1.XXXXXXXX")
echo "$r"
mkdir -p "$r"/{logs,home,ext4,"$sha",4220006}
touch "$r/home/"{global,system}.gitconfig
cp "$REPLAY"/{cli,paired,native,extra,locked,restored}.py "$r"
git archive "$sha" src dist package.json tsconfig.json | tar -C "$r/$sha" -xf -
git archive 4220006 src/core/tasks/task.test.ts | tar -C "$r/4220006" -xf -
for v in 2.47.3 2.56.1; do ln -s "$GIT_BUILDS/git-$v" "$r/git-$v"; done
python3 - "$r" "$sha" "$REPLAY" <<'PY'
import sys,pathlib,hashlib
d,sha,replay=pathlib.Path(sys.argv[1]),sys.argv[2],pathlib.Path(sys.argv[3])
data=(d/sha/'src/core/tasks/task.test.ts').read_bytes()
for name in ['N1-frozen','C1-original']:
 body=(replay/(name+'.ts.txt')).read_bytes()
 assert data.count(body)==1,(name,len(body))
 print(name,len(body),hashlib.sha256(body).hexdigest())
for name in ['paired','cli']:
 p=d/(name+'.py')
 p.write_text(p.read_text().replace("66bbdda",sha))
PY
cd "$r"
python3 -B - "$sha" <<'PY'
from paired import scenario
from cli import execute
import sys
for v in ['2.47.3','2.56.1']:
 for fs in ['ext4','tmpfs']:
  for case in ['native',sys.argv[1],'N1']:scenario(v,fs,case)
  for k in ['native','restored','locked','extra']:execute(v,fs,sys.argv[1],k)
PY
