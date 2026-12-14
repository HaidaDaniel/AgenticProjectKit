#!/bin/bash
set -euo pipefail
sha=$(git rev-parse HEAD)
d=$(head -1 tmp/apk/0388/n1.log)
mkdir -p "$d/failed-import"; mv "$d"/logs/*-"$sha"-{native,restored,locked,extra}.log "$d/failed-import/"
PYTHONPATH="$d" python3 -B - "$sha" <<'PY'
from cli import execute
import sys
for v in ['2.47.3','2.56.1']:
 for fs in ['ext4','tmpfs']:
  for k in ['native','restored','locked','extra']:execute(v,fs,sys.argv[1],k)
PY
