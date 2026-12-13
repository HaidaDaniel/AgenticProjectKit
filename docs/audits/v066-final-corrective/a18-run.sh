#!/usr/bin/env bash
# Run at the project root with dependencies installed. Requires all listed Git objects.
set -euo pipefail
mkdir -p tmp/apk
dir=$(mktemp -d "$PWD/tmp/apk/0385-series.XXXXXXXX")
echo "$dir"
candidate=$(git rev-parse --verify "${1:-HEAD}^{commit}")
refs=(v0.6.5 467ad44 ada152b 13de98a "$candidate")
export NODE_BINARY=$(command -v node) PYTHONDONTWRITEBYTECODE=1
scripts=docs/audits/v066-final-corrective
for ref in "${refs[@]}"; do
  mkdir "$dir/$ref"
  git archive "$ref" dist package.json | tar -C "$dir/$ref" -xf -
done
trial() {
  local ref="$1" n="$2" seed="$3" profile="$4" file="$dir/$1-$2-$3-$4.json"
  if [[ "$ref" == v0.6.5 && "$n" != 0 || "$ref" == 467ad44 && "$n" == 100 ]]; then
    if [[ -s "$dir/$ref-$n-38500-typical.json" ]] && grep -q '"error":' "$dir/$ref-$n-38500-typical.json"; then return; fi
  fi
  export APK_CLI="$dir/$ref/dist/cli/index.js"
  timeout 300 python3 "$scripts/a18.py" "$ref" "$n" "$seed" "$profile" >"$file"
  cat "$file" >> "$dir/events.jsonl"
}
for seed in {38500..38509}; do
  for n in 0 24 100; do
    for i in {0..4}; do trial "${refs[$(((i+seed)%5))]}" "$n" "$seed" typical; done
  done
done
for n in 0 24 100; do
  for profile in idle stress pending history; do
    for ref in "${refs[@]}"; do trial "$ref" "$n" 38511 "$profile"; done
  done
done
gzip -n "$dir/events.jsonl"
python3 "$scripts/a18-summary.py" "$dir/events.jsonl.gz" > "$dir/summary.json"
# Supplemental controls have separate denominators.
export APK_CLI="$dir/$candidate/dist/cli/index.js"
python3 "$scripts/a18.py" "$candidate" 24 38510 recovery >"$dir/recovery.json"
for n in 24 100; do
  python3 "$scripts/a18.py" "$candidate" "$n" 38511 history-detail >"$dir/detail-$n.json"
done
for n in 0 24 100; do
  for ref in ada152b 13de98a "$candidate"; do
    export APK_CLI="$dir/$ref/dist/cli/index.js"
    timeout 300 python3 "$scripts/a18.py" "$ref" "$n" 38511 pending-admitted >>"$dir/admitted.jsonl"
  done
done
gzip -n "$dir/admitted.jsonl"
python3 "$scripts/a18-summary.py" "$dir/admitted.jsonl.gz" > "$dir/admitted.json"
