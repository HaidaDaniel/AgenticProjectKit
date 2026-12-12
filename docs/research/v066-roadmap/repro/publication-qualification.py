"""Disposable F02/F03 oracles for checkpoint reproduction and candidate qualification."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep

RESEARCH = Path(__file__).resolve().parents[2] / "v066-lifecycle" / "prototypes"
sys.path.insert(0, str(RESEARCH))
from fixture import APK, NODE, REGISTER, cli, commit, git, merge, prepare, seed  # noqa: E402

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("case", choices=("writer", "conflict"))
parser.add_argument("--expect", required=True, choices=("checkpoint", "protected"))
parser.add_argument("--hook", type=Path, default=RESEARCH / "pause-publication.cjs")
args = parser.parse_args()

with TemporaryDirectory(prefix="apk-v066-publication-") as directory:
    scratch = Path(directory)
    root = scratch / "repo"
    seed(root)
    workspace, checkout = prepare(root)
    (checkout / "src/0001.txt").write_text("after\n")
    commit(checkout, ["src/0001.txt"], "fixture candidate")
    cli(checkout, "task", "verify", "0001", "--owner", "owner")
    cli(checkout, "done", "0001", "--owner", "owner")
    commit(checkout, [".tasks/0001-fixture.md"], "terminal fixture")
    merge(root, workspace)
    cleanup = ("workspaces", "cleanup", workspace["id"], "--apply", "--json")
    if args.case == "writer":
        barrier = scratch / "barrier"
        env = dict(os.environ, APK_FIXTURE_BARRIER=str(barrier), APK_FIXTURE_PAUSE="receipt-linked")
        child = subprocess.Popen([NODE, "--require", str(args.hook.resolve(strict=True)), str(APK), *cleanup],
                                 cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            deadline = monotonic() + 15
            while not barrier.with_suffix(".arrived").exists():
                assert child.poll() is None and monotonic() < deadline, "cleanup failed to reach publication barrier"
                sleep(0.02)
            agent = "late-fixture-writer"
            writer = subprocess.Popen([NODE, str(APK), *REGISTER, "--id", agent], cwd=checkout,
                                      stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            try:
                if args.expect == "checkpoint":
                    writer.communicate(timeout=10)
                    assert (checkout / ".agentic/agents" / (agent + ".json")).exists()
                barrier.with_suffix(".resume").touch()
                writer_stdout, writer_stderr = writer.communicate(timeout=30)
            finally:
                barrier.with_suffix(".resume").touch()
                if writer.poll() is None:
                    writer.kill()
                    writer.communicate(timeout=15)
            cleanup_stdout, cleanup_stderr = child.communicate(timeout=30)
        finally:
            barrier.with_suffix(".resume").touch()
            if child.poll() is None:
                child.kill()
                child.communicate(timeout=15)
        common_dir = Path(git(root, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        receipts = [json.loads(p.read_text()) for p in (common_dir / "apk-lifecycle-preservation").glob("*.json")]
        retained = any(file["path"] == f".agentic/agents/{agent}.json"
                       and json.loads(file["content"])["id"] == agent
                       for receipt in receipts for file in receipt["files"])
        acknowledged = writer.returncode == 0
        removed = not checkout.exists()
        surviving = (checkout / ".agentic/agents" / (agent + ".json")).exists()
        report = {"acknowledged": acknowledged, "removed": removed,
                  "retained": retained, "surviving": surviving,
                  "writerStatus": writer.returncode, "cleanupStatus": child.returncode}
        if args.expect == "checkpoint":
            assert acknowledged and removed and not retained and child.returncode == 0, report
        else:
            assert not acknowledged or retained or surviving, (report, writer_stdout, writer_stderr)
            assert not removed or child.returncode == 0, (report, cleanup_stdout, cleanup_stderr)
    else:
        third = scratch / "third"
        git(root, "worktree", "add", "--quiet", "--detach", str(third), "HEAD")
        selected = checkout / ".agentic/evidence.jsonl"
        record = json.loads(selected.read_text().splitlines()[0])
        (root / ".agentic/evidence.jsonl").write_text(json.dumps(record) + "\n")
        record["summary"] = "third-source conflict in disposable test"
        (third / ".agentic/evidence.jsonl").write_text(json.dumps(record) + "\n")
        before = cli(root, "task", "gate", "0001", check=False)
        assert "Lifecycle metadata conflict" in before.stdout + before.stderr
        result = cli(root, *cleanup, check=False)
        removed = not checkout.exists()
        report = {"gateBefore": before.returncode, "cleanupStatus": result.returncode,
                  "removed": removed}
        if args.expect == "checkpoint":
            assert removed and result.returncode == 0, report
        else:
            assert not removed and result.returncode != 0, (report, result.stdout, result.stderr)
    print(json.dumps(report, indent=2))
