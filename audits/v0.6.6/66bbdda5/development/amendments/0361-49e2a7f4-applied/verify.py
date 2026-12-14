"""Check the public 0361 amendment supplement in its dots/audit tree."""
import hashlib
import json
from pathlib import Path

if not __debug__:
    raise SystemExit("Run without Python optimization")
base = Path(__file__).resolve().parent
dev = base.parents[1]
preview = base.parent / "0361-49e2a7f4"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def load(name):
    return json.loads((base / name).read_bytes())


p = load(preview / "preview.json")
a = load("amendment.json")
i = load("integration.json")
c = load(dev / "candidate.json")
assert sha((preview / "preview.txt").read_bytes()) == a["previewSha256"]
assert p["baselineId"] == a["predecessorBaselineId"]
assert p["toContractHash"] == a["taskContractHash"]
assert p["approvalDigest"] == a["amendment"]["approvalDigest"]
assert a["epochId"] in (base / "epoch.log").read_text()
assert a["baselineId"] == i["provenance"]["baselineId"]
assert i["frozenParent"] == c["frozen"]
assert (i["source"], i["dist"]) == (c["src"], c["dist"])
assert i["onlyChangedPathFromFrozen"] == p["taskFile"]
assert i["releaseCandidate"] is None
for name, text in (("verify-integration", "File scope: fail"),
                   ("merge-epoch", "Cannot establish the scope of active task 0221"),
                   ("live-gate", "Gate: blocked")):
    assert (base / (name + ".exit")).read_text().strip() == "1"
    assert text in (base / (name + ".log")).read_text()
rows = (dev / "evidence/original-completion-records.jsonl").read_bytes().splitlines()
checks = load("legacy/index.json")
assert [x["taskId"] for x in checks] == ["0354", "0355", "0356", "0362"]
for x in checks:
    row, = [r for r in rows if json.loads(r)["id"] == x["id"]]
    assert sha(row) == x["completionLineSha256"]
    assert all(x[k] in p["toSnapshot"] for k in ("id", "completionLineSha256", "completedTaskSha256"))
    gate = (base / "legacy" / (x["taskId"] + ".log")).read_text()
    blockers = gate.split("Blockers:\n")[1].split("Diagnostics:")[0].strip().splitlines()
    assert blockers == [x["soleBlocker"]] and "no completion-time policy snapshot" in blockers[0]
    assert "Gate: blocked" in gate and x["releaseShaRegressions"] == "pending"
print("0361 approved amendment, failed attribution and legacy export checks verified")
