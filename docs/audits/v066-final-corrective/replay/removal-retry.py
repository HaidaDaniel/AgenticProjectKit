"""Reproduce pre-effect journal churn in an isolated repository, then settle the original intent."""
import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

sys.path[:0] = ["docs/research/v066-lifecycle/prototypes", "docs/research/v066-roadmap/repro"]
from fixture import APK, NODE, cli, commit, invoke, merge, prepare, seed
from qualification_io import historical_proof, refuse_git_redirects

refuse_git_redirects(argparse.ArgumentParser())
with tempfile.TemporaryDirectory(dir=Path("tmp/apk").resolve()) as temp:
    base = Path(temp)
    os.environ["HOME"] = str(base)
    root = base / "repo"
    seed(root)
    workspace, target = prepare(root)
    (target / "src/0001.txt").write_text("candidate\n")
    commit(target, ["src/0001.txt"], "implementation")
    cli(target, "task", "verify", "0001", "--owner", "owner")
    cli(target, "done", "0001", "--owner", "owner")
    commit(target, [".tasks/0001-fixture.md"], "completion")
    merge(root, workspace)
    args = ["workspaces", "cleanup", workspace["id"], "--apply"]
    before = historical_proof(cli(root, "task", "gate", "0001"))
    hook = base / "churn.cjs"
    hook.write_text("""
const f = require("node:fs/promises"), fs = require("node:fs"), link = f.link;
f.link = async (from, to, ...args) => {
  if (String(to).endsWith("/apk-lifecycle-publication.lock") &&
      JSON.parse(fs.readFileSync(from, "utf8")).command === "workspace native admission") {
    fs.appendFileSync(".agentic/evidence.jsonl", "\\n");
  }
  return link(from, to, ...args);
};
require("node:module").syncBuiltinESMExports();
""")
    first = invoke(root, NODE, "--require", str(hook), str(APK), *args, check=False)
    intent = root / ".git/apk-lifecycle-removal.json"
    assert first.returncode and "refused before Git started" in first.stderr, first
    assert "Lifecycle journal inputs changed" in first.stderr, first.stderr
    assert not json.loads(intent.read_bytes())["nativeStarted"] and target.exists()
    assert (target / "src/0001.txt").read_text() == "candidate\n"
    retry = cli(root, *args)
    assert not intent.exists() and not target.exists()
    assert historical_proof(cli(root, "task", "gate", "0001")) == before
    print(json.dumps(dict(refusal=first.stderr.strip(), exit=first.returncode, nativeStarted=False,
                           retry=retry.returncode, settled=True, originalProof=before), indent=2))
