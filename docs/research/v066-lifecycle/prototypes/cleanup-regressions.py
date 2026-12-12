"""Real APK workspace cleanup regressions on synthetic fixtures."""
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from fixture import APK, NODE, REGISTER, cli, commit, git, merge, prepare, seed

mode, *old = sys.argv[1:]
assert mode in {"race", "conflict", "old"}
assert (mode == "old") == bool(old)
with TemporaryDirectory(prefix="apk-cleanup-regression-") as temp:
    root = Path(temp) / "repo"
    seed(root)
    workspace, checkout = prepare(root)
    (checkout / "src/0001.txt").write_text("after\n")
    commit(checkout, ["src/0001.txt"], "fixture candidate")
    cli(checkout, "task", "verify", "0001", "--owner", "owner")
    cli(checkout, "done", "0001", "--owner", "owner")
    commit(checkout, [".tasks/0001-fixture.md"], "fixture completion")
    merge(root, workspace)
    cleanup = ("workspaces", "cleanup", workspace["id"], "--apply", "--json")
    if mode == "race":
        barrier = Path(temp) / "barrier"
        hook = Path(__file__).with_name("pause-publication.cjs")
        env = dict(os.environ, APK_FIXTURE_BARRIER=str(barrier), APK_FIXTURE_PAUSE="receipt-linked")
        child = subprocess.Popen([NODE, "--require", str(hook), str(APK), *cleanup],
                                 cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        acknowledged = []
        try:
            deadline = monotonic() + 15
            while not barrier.with_suffix(".arrived").exists():
                assert child.poll() is None and monotonic() < deadline
                sleep(0.02)
            for i in range(10):
                agent = f"fixture-race-{i}"
                cli(checkout, *REGISTER, "--id", agent)
                assert (checkout / ".agentic/agents" / f"{agent}.json").is_file()
                acknowledged.append(agent)
        finally:
            barrier.with_suffix(".resume").touch()
            stdout, stderr = child.communicate(timeout=45)
            if child.returncode:
                print(stderr or stdout, file=sys.stderr)
        common = Path(git(root, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        receipts = list((common / "apk-lifecycle-preservation").glob("*.json"))
        assert receipts
        preserved = [agent for agent in acknowledged if any(agent in p.read_text() for p in receipts)]
        report = {"registeredObserved": len(acknowledged), "removed": not checkout.exists(),
                  "preservedRegisteredIds": preserved, "exit": child.returncode}
        assert report["removed"] and not preserved and child.returncode == 0, report
    elif mode == "conflict":
        third = Path(temp) / "third"
        git(root, "worktree", "add", "--quiet", "--detach", str(third))
        selected = checkout / ".agentic/evidence.jsonl"
        record = json.loads(selected.read_text().splitlines()[0])
        (root / ".agentic/evidence.jsonl").write_text(json.dumps(record) + "\n")
        record["summary"] = "third source conflict"
        (third / ".agentic/evidence.jsonl").write_text(json.dumps(record) + "\n")
        before = cli(root, "task", "gate", "0001", check=False)
        result = cli(root, *cleanup, check=False)
        after = cli(root, "task", "gate", "0001", check=False)
        before_diagnostic = before.stdout + before.stderr
        after_diagnostic = after.stdout + after.stderr
        report = {"removed": not checkout.exists(), "exit": result.returncode,
                  "cleanup": json.loads(result.stdout),
                  "gateBefore": {"exit": before.returncode, "diagnostic": before_diagnostic},
                  "gateAfter": {"exit": after.returncode, "diagnostic": after_diagnostic}}
        assert report["removed"] and result.returncode == 0, report
        assert before.returncode == after.returncode == 1, report
        assert "Lifecycle metadata conflict" in before_diagnostic, report
        assert before_diagnostic == after_diagnostic, report
    else:
        artifact = Path(old[0]).resolve(strict=True)
        result = cli(root, *cleanup, artifact=artifact, check=False)
        report = {"version": cli(root, "--version", artifact=artifact).stdout.strip(),
                  "removed": not checkout.exists(), "exit": result.returncode,
                  "stdout": result.stdout, "stderr": result.stderr}
    print(json.dumps(report, indent=2))
