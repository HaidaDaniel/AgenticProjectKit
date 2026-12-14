"""Offline checks of the public developer export. No APK state is loaded."""
import gzip
import hashlib
import io
import json
from pathlib import Path
import zipfile

if not __debug__:
    raise SystemExit("Run without Python optimization to enable assertions")

root = Path(__file__).resolve().parent


def sha(data):
    return hashlib.sha256(data).hexdigest()


def digest(value):
    return sha(json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode())


def read(name):
    return (root / name).read_bytes()


def load(name):
    return json.loads(read(name))


def manifest(data):
    lines = data.decode().splitlines()
    sums = {line[66:]: line[:64] for line in lines}
    assert len(sums) == len(lines)
    return sums


def archive(data):
    with zipfile.ZipFile(io.BytesIO(data)) as source:
        files = source.namelist()
        assert len(files) == len(set(files)) and source.testzip() is None
        sums = manifest(source.read("SHA256SUMS"))
        assert set(files) == set(sums) | {"SHA256SUMS"}
        for name, expected in sums.items():
            assert sha(source.read(name)) == expected, name
        return {name: source.read(name) for name in files}


def select(data, *keys):
    return {key: data[key] for key in keys}


for name, expected in manifest(read("SHA256SUMS")).items():
    assert sha(read(name)) == expected, name

info = load("provenance/archive.json")
package = read("developer-public.zip")
assert sha(package) == info["publicDerivativeSha256"]
dev = archive(package)
assert sha(dev["SHA256SUMS"]) == info["publicManifestSha256"]
old = read("provenance/original-developer.SHA256SUMS")
assert sha(old) == info["originalManifestSha256"]
sums = manifest(old)
assert set(sums) == set(dev) - {"SHA256SUMS"}
changes = {k: {"original": h, "published": sha(dev[k])}
           for k, h in sums.items() if h != sha(dev[k])}
assert changes == info["changedPayloads"]
for name, data in dev.items():
    if name.startswith("0386/"):
        assert data == read(name)
    if name.startswith("docs/audits/v066-n1/evidence/"):
        assert data == read("evidence/" + Path(name).name)

prior = load("evidence/archive.json")
nested = dev["prior/" + prior["name"]]
assert sha(nested) == prior["sha256"]
previous = archive(nested)
assert sha(previous["SHA256SUMS"]) == prior["manifestSha256"]
failure = read("0385/first-proc-quality.log")
assert b"ENOENT" in failure and sha(failure) == prior["exportedQualitySha256"]
assert failure == gzip.decompress(read("evidence/first-proc-quality.log.gz"))
assert failure == previous["0385/first-proc-quality.log"]
assert failure == dev["prior/original-0385-62a1487-proc.log.quality"]
assert read("0385/first-proc-verify.log") == dev["prior/original-0385-62a1487-proc.log"]

supplement = manifest(read("section10/SHA256SUMS"))
old = manifest(read("provenance/original-section10.SHA256SUMS"))
assert supplement.keys() == old.keys()
assert [k for k in old if old[k] != supplement[k]] == ["replay/filesystems.txt"]
for k, h in supplement.items():
    assert sha(read("section10/" + k)) == h
candidate = load("candidate.json")
verified = load("section10/checks/verification.json")
assert candidate["frozen"] == verified["commit"] == json.loads(dev["revisions.json"])["head"]
assert select(candidate, "tree", "src", "dist") == select(verified, "tree", "src", "dist")
assert verified["qualityExit"] == verified["buildExit"] == 0
assert load("0386/receipts.json")["completion"]["subject"]["headSha"] == candidate["implementation"]
for number, run in enumerate(load("0386/runs.json"), 1):
    assert [e["event"] for e in run["journal"]] == ["started", "terminal"]
    for name, record in run["retainedLogs"].items():
        assert sha(read(f"0386/verification-{number}/{name}")) == record["publishedSha256"]
    log = read(f"0386/verification-{number}/verify.log")
    assert run["head"] == candidate["implementation"] and run["runId"].encode() in log
    assert run["terminal"] == "fail" and b"Result: fail" in log
    assert (b"outcome=cancelled" in log) == (number < 3)
    assert (b"pass pnpm quality:ci" in log) == (number == 3)

legacy = read("evidence/original-completion-records.jsonl")
index = load("evidence/legacy.json")
assert sha(legacy) == index["sha256"]
proposal = read("0361.proposed.md").decode()
assert sha(proposal.encode()) == load("evidence/0361-read-only.json")["proposedFileSha256"]
deps = proposal.split("Depends on: ")[1].splitlines()[0].split(",")
assert deps == [f"{n:04d}" for n in range(354, 387) if n != 361]
checks = load("evidence/legacy-checks.json")
assert len(legacy.splitlines()) == len(index["records"]) == len(checks) == 4
for line, item, check in zip(legacy.splitlines(), index["records"], checks):
    row = json.loads(line)
    task = row["taskId"]
    assert task == check["task"] == item["task"] and "completionTimeSnapshot" not in row
    assert row["id"] == item["id"] == check["completion"]
    assert sha(line) == item["lineSha256"] and sha(line + b"\n") == item["withNewlineSha256"]
    assert row["evidenceSet"] == [x["id"] for x in check["referencedRecords"]]
    assert all(x["result"] == "pass" for x in check["referencedRecords"])
    assert all(x in proposal for x in (row["id"], sha(line), check["taskSha256"]))
    assert b"no completion-time policy snapshot" in read(f"0386/gates/{task}.log")

capture = load("evidence/0361-read-only.json")
for key in ("managed", "primary"):
    task_bytes = read(f"evidence/0361-{key}.md")
    assert sha(task_bytes) == capture[key]["sha256"]
    git_blob = b"blob " + str(len(task_bytes)).encode() + b"\0" + task_bytes
    assert hashlib.sha1(git_blob).hexdigest() == capture[key]["gitBlob"]
claim, epoch = capture["baselines"]
assert claim["baselineId"] == epoch["predecessorBaselineId"]
assert epoch["taskContractHash"] == capture["managedContractHash"]
assert epoch["lineSha256"] == sha(read("evidence/0361-7f3d7b66.jsonl").rstrip(b"\n"))

amendments = load("evidence/amendments.json")
assert len(amendments) == 6
for item in amendments:
    task = item["task"]
    prefix = item["approval"][:8]
    line, = read(f"evidence/{task}-{prefix}.jsonl").splitlines()
    assert sha(line) == item["lineSha256"]
    assert sha(read("evidence/previews/" + item["preview"])) == item["previewSha256"]
    row = json.loads(line)
    assert row["epochId"] == item["epoch"] and row["baselineId"] == item["baseline"]
    am = row["contractAmendment"]
    assert am["fromContractHash"] == digest(am["fromSnapshot"])
    assert row["taskContractHash"] == am["toContractHash"] == digest(am["toSnapshot"])
    assert am["diffSha256"] == digest(select(am, "fromSnapshot", "toSnapshot"))
    approval = dict(protocol="apk-task-contract-amendment-v1", taskId=task,
                    taskFile=row["taskFile"], baselineId=row["predecessorBaselineId"],
                    **select(am, "fromContractHash", "toContractHash", "diffSha256", "actor", "reason"))
    assert digest(approval) == item["approval"] == am["approvalDigest"]
    receipt = select(am, "approvalDigest", "actor", "recorder", "reason", "time")
    assert digest(receipt) == item["amendment"] == am["amendmentId"]

print("Public files, nested archives, run identities, legacy records and amendments verified.")
