"""Disposable, paired lifecycle qualification fixture. Run with python3."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from qualification_io import artifact_digest, historical_proof, refuse_git_redirects

RESEARCH = Path(__file__).resolve().parents[2] / "v066-lifecycle" / "prototypes"
sys.path.insert(0, str(RESEARCH))
from fixture import APK, NODE, cli, commit, git, merge, prepare, seed  # noqa: E402

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--receipts", type=int, required=True)
parser.add_argument("--live", type=int, default=0)
parser.add_argument("--records", type=int, default=20_000)
parser.add_argument("--samples", type=int, default=1)
parser.add_argument("--candidate-cli", type=Path)
parser.add_argument("--expect-candidate", choices=("complete", "incomplete"))
args = parser.parse_args()
refuse_git_redirects(parser)
candidate = args.candidate_cli.resolve(strict=True) if args.candidate_cli else None
if not (2 <= args.receipts <= 5_000 and 0 <= args.live <= 33
        and 0 <= args.records <= 100_000 and 1 <= args.samples <= 30):
    parser.error("fixture size must be bounded")
if args.expect_candidate and candidate is None:
    parser.error("--expect-candidate requires --candidate-cli")
if not APK.is_file():
    parser.error("build the checkpoint CLI or set APK_CLI")

build_digests = {"checkpoint": artifact_digest(APK)}
if candidate:
    build_digests["candidate"] = artifact_digest(candidate)


def digest(content):
    if isinstance(content, str):
        content = content.encode()
    return sha256(content).hexdigest()


def evidence(task_id, index, head):
    # Diagnostic-only records fill the archive. Only the real task 0001
    # completion constructed below can authorize a historical Gate.
    identity = f"padding-{index}"
    return {"id": identity, "taskId": task_id, "runId": identity,
            "agent": "owner", "type": "automated-test", "result": "pass",
            "time": "2026-12-12T00:00:00.000Z", "gateEligible": False,
            "subject": {"taskId": task_id, "repository": "git",
                        "baselineId": "baseline:" + "a" * 64,
                        "candidateId": "candidate:" + "a" * 64,
                        "worktreeId": "worktree:" + "a" * 64,
                        "headSha": head, "runId": identity},
            "checkId": "check", "profile": "deterministic", "command": "true"}


with tempfile.TemporaryDirectory(prefix="apk-v066-qualification-") as scratch:
    scratch = Path(scratch)
    root = scratch / "repository"
    seed(root)
    workspace, checkout = prepare(root)
    (checkout / "src/0001.txt").write_text("completed fixture\n")
    commit(checkout, ["src/0001.txt"], "candidate")
    cli(checkout, "task", "verify", "0001", "--owner", "owner")
    cli(checkout, "done", "0001", "--owner", "owner")
    commit(checkout, [".tasks/0001-fixture.md"], "terminal bookkeeping")
    merge(root, workspace)
    cli(root, "workspaces", "cleanup", workspace["id"], "--apply", "--json")
    assert not checkout.exists()
    control = cli(root, "task", "gate", "0001")
    original_proof = historical_proof(control)
    common_dir = Path(git(root, "rev-parse", "--path-format=absolute", "--git-common-dir"))
    head = git(root, "rev-parse", "HEAD")
    archives = common_dir / "apk-lifecycle-preservation"
    assert len(list(archives.glob("*.json"))) == 1
    repository_identity = "repository:" + digest(str(common_dir.parent))
    records_written = 0
    for source in range(args.receipts - 1):
        task_id = str(source + 100).zfill(4)
        count, extra = divmod(args.records, args.receipts - 1)
        count += source < extra
        lines = (json.dumps(evidence(task_id, index, head), separators=(",", ":")) + "\n"
                 for index in range(records_written, records_written + count))
        payload = "".join(lines)
        records_written += count
        record = {"protocol": "apk-lifecycle-preservation-v1", "source": {
            "repositoryId": repository_identity, "workspaceId": f"ws-fixture-{source}",
            "worktreeId": f"worktree:{source:064x}", "taskId": task_id,
            "branch": f"archive-fixture-{source}", "registrationHead": head,
        }, "files": [{"path": ".agentic/evidence.jsonl", "bytes": len(payload.encode()),
                      "sha256": digest(payload), "content": payload}] if payload else []}
        encoded = (json.dumps(record, separators=(",", ":")) + "\n").encode()
        target = archives / (digest(encoded) + ".json")
        with os.fdopen(os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as handle:
            handle.write(encoded)
    for i in range(args.live):
        git(root, "worktree", "add", "--quiet", "--detach", str(scratch / f"live-{i}"), "HEAD")
    paths = sorted(archives.glob("*.json"))
    report = {"node": subprocess.check_output([NODE, "--version"], text=True).strip(),
              "git": subprocess.check_output(["git", "--version"], text=True).strip(),
              "buildDigests": build_digests,
              "archivedProof": original_proof, "primaryHead": head, "receipts": len(paths), "live": args.live,
              "archiveBytes": sum(path.stat().st_size for path in paths),
              "paddingRecords": records_written, "samples": []}
    assert report["archiveBytes"] <= 128 * 1024 * 1024
    assert len(paths) == args.receipts and records_written == args.records
    profile = RESEARCH / "profile-cli.cjs"
    for index in range(args.samples):
        builds = [("checkpoint", APK)]
        if candidate:
            builds.append(("candidate", candidate))
        if index % 2:
            builds.reverse()
        for label, tool in builds:
            for command in (("task", "gate", "0001"), ("status", "--json"), ("attention", "--json")):
                trace = scratch / "trace.json"
                trace.unlink(missing_ok=True)
                env = dict(os.environ, APK_PROFILE_OUT=str(trace), GIT_OPTIONAL_LOCKS="0")
                start = time.monotonic()
                process = subprocess.run([NODE, "--require", str(profile), str(tool), *command],
                                         cwd=root, env=env, capture_output=True, text=True, timeout=120)
                sample = {"build": label, "sample": index, "command": command,
                          "wallMs": round((time.monotonic() - start) * 1000, 2),
                          "status": process.returncode, "profile": json.loads(trace.read_text())}
                if command[0] == "task":
                    sample["gate"] = process.stdout
                    expected = (args.expect_candidate if label == "candidate"
                                else ("complete" if args.receipts + args.live <= 31 else "incomplete"))
                    if expected == "complete":
                        assert historical_proof(process) == original_proof, sample
                    elif expected == "incomplete":
                        assert process.returncode == 1 and "Gate: blocked" in process.stdout, sample
                        assert "incomplete" in process.stdout.lower(), sample
                    elif process.returncode == 0:
                        assert historical_proof(process) == original_proof, sample
                elif process.returncode:
                    sample["error"] = process.stderr[-500:]
                report["samples"].append(sample)
    print(json.dumps(report, indent=2))
