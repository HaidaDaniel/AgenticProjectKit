"""From project root, use the matching built CLI. Only disposable repositories."""
import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

sys.path[:0] = ["docs/research/v066-lifecycle/prototypes", "docs/research/v066-roadmap/repro"]
from fixture import APK, AUTO, cli, commit, prepare, seed
from qualification_io import artifact_digest, historical_proof, refuse_git_redirects

refuse_git_redirects(argparse.ArgumentParser())
out = {"buildDigest": artifact_digest(APK), "stages": []}
with tempfile.TemporaryDirectory(dir=Path("tmp/apk").resolve()) as directory:
    base = Path(directory)
    os.environ["HOME"] = str(base)
    root = base / "repo"
    seed(root, {"0001": AUTO, "0002": AUTO})
    with (root / ".gitignore").open("a") as ignore:
        ignore.write(".apk-workspaces/\n")
    commit(root, [".gitignore"], "ignore managed worktrees")
    _, linked = prepare(root, "0002")
    cli(root, "claim", "0001", "--owner", "owner")
    (root / "src/0001.txt").write_text("verified change\n")
    cli(root, "task", "verify", "0001", "--owner", "owner")
    evidence = root / ".agentic/evidence.jsonl"

    def proof():
        return historical_proof(cli(root, "task", "gate", "0001"))

    for stage in ["live", "historical"]:
        if stage == "historical":
            commit(root, ["src/0001.txt"], "commit change")
            cli(root, "task", "verify", "0001", "--owner", "owner")
            cli(root, "done", "0001", "--owner", "owner")
            commit(root, [".tasks/0001-fixture.md"], "done")
        original = evidence.read_bytes()
        before = proof()
        result = {"stage": stage, "proof": before, "refusals": []}
        for mode in ["directory", "recovery-directory", "dangling", "oversize", "conflict", "unavailable"]:
            journal = linked / ".agentic" / ("task-recoveries.jsonl" if mode == "recovery-directory" else "evidence.jsonl")
            assert not journal.exists()
            if mode.endswith("directory"):
                journal.mkdir()
            elif mode == "dangling":
                journal.symlink_to("absent")
            elif mode == "oversize":
                with journal.open("xb") as stream:
                    stream.truncate(8 * 1024 * 1024 + 1)
            elif mode == "conflict":
                record = json.loads(original.splitlines()[0])
                record["result"] = "fail"
                journal.write_text(json.dumps(record) + "\n")
            else:
                linked.rename(base / "parked")
            gate = cli(root, "task", "gate", "0001", check=False)
            text = gate.stdout + gate.stderr
            assert gate.returncode and "Gate: pass" not in text, (stage, mode, text)
            detail = [line.strip() for line in text.splitlines() if any(
                word in line.lower() for word in ("incomplete", "conflict", "refused", "bound", "unavailable"))]
            assert detail and (mode != "conflict" or "conflict" in text.lower()), text
            row = {"mode": mode, "exit": gate.returncode, "reason": detail[0][:250]}
            if stage == "live":
                for command in ["status", "attention"]:
                    proc = cli(root, command, "--json", check=False)
                    if proc.returncode:
                        assert not proc.stdout.strip(), proc
                        row[command] = "refused"
                        continue
                    data = json.loads(proc.stdout)
                    if command == "status":
                        task = next(t for t in data["activeTasks"] if t["id"] == "0001")
                        row[command] = task["gate"]["status"]
                        assert row[command] in ("blocked", "unavailable"), task
                    else:
                        item = next(t for t in data["items"] if t["taskId"] == "0001")
                        row[command] = item["nextAction"][:200]
                        assert "mark done" not in row[command] and item["blockers"], item
                done = cli(root, "done", "0001", "--owner", "owner", check=False)
                assert done.returncode and "State: doing" in (root / ".tasks/0001-fixture.md").read_text()
                row["doneExit"] = done.returncode
            if mode.endswith("directory"):
                journal.rmdir()
            elif mode == "unavailable":
                (base / "parked").rename(linked)
            else:
                journal.unlink()
            assert original == evidence.read_bytes() and proof() == before
            row["originalRestored"] = True
            result["refusals"].append(row)
        out["stages"].append(result)
print(json.dumps(out, indent=2))
