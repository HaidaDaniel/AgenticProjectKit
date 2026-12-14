#!/usr/bin/env bash
# From the root of a built checkout. Outputs are disposable until reviewed.
set -euo pipefail
mkdir -p tmp/apk
out=$(mktemp -d "$PWD/tmp/apk/0385-regression.XXXXXXXX")
echo "$out"
export TMPDIR="$out" HOME="$out/home" NODE_BINARY="$(command -v node)" PYTHONDONTWRITEBYTECODE=1
mkdir "$HOME"
export PYTHONPATH="$PWD/docs/research/v066-lifecycle/prototypes"
export APK_CLI="$PWD/dist/cli/index.js"
r=docs/research/v066-roadmap/repro
d=docs/audits/v066-final-corrective/replay
git rev-parse HEAD >"$out/head"
for mode in writer conflict; do
  python3 "$r/publication-qualification.py" "$mode" --hook "$d/0383-publication-barrier.cjs" --expect protected >"$out/$mode.json"
done
for name in 0383-matrix 0383-migration-interruption 0383-shard-change registration; do
  python3 "$d/$name.py" >"$out/$name.jsonl"
done
python3 "$d/0384-dots.py" "$PWD" "$NODE_BINARY" >"$out/worker-boundaries.json"
python3 "$d/0384-faults-final.py" claim-log binding publication work-log activation partial sync link lost cleanup >"$out/worker-interrupt.jsonl"
python3 "$d/0384-review-fault.py" >"$out/review-interrupt.jsonl"
mkdir "$out/checkpoint"
git archive 467ad44fdda65f51c6b1ad904bb15c808b38bfc9 dist package.json | tar -C "$out/checkpoint" -xf -
for n in 31 32 33 100; do
  live=0; records=0
  if [[ "$n" == 100 ]]; then live=8; records=20000; fi
  APK_CLI="$out/checkpoint/dist/cli/index.js" python3 "$r/archive-qualification.py" --candidate-cli "$APK_CLI" --expect-candidate complete --receipts "$n" --live "$live" --records "$records" >"$out/archive-$n.json"
done
python3 - "$out" <<'PY'
import json,sys
from pathlib import Path
root=Path(sys.argv[1])
def rows(name):return [json.loads(s) for s in (root/name).read_text().splitlines()]
matrix=rows('0383-matrix.jsonl')
assert len(matrix)==16 and sum(len(r['results']) for r in matrix)==77
cases=json.loads((root/'worker-boundaries.json').read_text())
assert len(cases)==23
for r in cases:
    refused=(r['dimension'],r['length']) in [('task-id',121),('target',9),('resource-id',161),('material',100001)]
    assert (r['workExit'],r['state'],r['activationCount'])==((1,'todo',0) if refused else (0,'doing',1)),r
faults=rows('worker-interrupt.jsonl')
assert len(faults)==10
for r in faults:
    assert r['injected'] and r['failed'] and r['initial']['claimed']
    assert r['retry']['exit']==r['initial']['active'] and r['repeat']['exit']==1
    assert all(r[k]['claimed'] and r[k]['active']==r[k]['markers']==r[k]['baselines']==1 for k in ('retry','repeat'))
assert len(rows('review-interrupt.jsonl'))==4
for n in [31,32,33,100]:
    data=json.loads((root/f'archive-{n}.json').read_text())
    assert [r['status'] for r in data['samples'] if r['build']=='candidate']==[0,0,0]
print('validated 77 barriers, 23 boundaries, 10 issuance interruptions, four budget trials and four archive sizes')
PY
