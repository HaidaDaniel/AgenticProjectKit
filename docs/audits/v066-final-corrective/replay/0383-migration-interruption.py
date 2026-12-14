import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from fixture import APK, NODE, cli, invoke, seed

with TemporaryDirectory(prefix="apk-0383-migrate-") as directory:
    base = Path(directory)
    root = base / "repository"
    seed(root)
    legacy_agents = root / ".agentic/agents.jsonl"
    legacy_runs = root / ".agentic/runs.jsonl"
    legacy_agents.write_text('{"id":"legacy","platform":"codex","model":"fixture"}\n')
    legacy_runs.write_text('{"time":"2026-12-01T00:00:00Z","event":"claim","task":"0001","agent":"legacy","platform":"codex","model":"fixture","outcome":"ok"}\n')
    hook = base / "interrupt.cjs"
    hook.write_text("""
const fs = require("node:fs/promises");
const { syncBuiltinESMExports } = require("node:module");
const remove = fs.rm;
fs.rm = async function(path, ...args) {
  if (path === process.env.APK_LEGACY_AGENTS) throw new Error("disposable migration retirement interruption");
  return remove(path, ...args);
};
syncBuiltinESMExports();
""")
    first = invoke(root, NODE, "--require", str(hook), str(APK), "agent", "migrate-logs", "--remove-legacy",
        check=False, env=dict(os.environ, APK_LEGACY_AGENTS=str(legacy_agents)))
    assert first.returncode != 0 and "retirement interruption" in first.stderr
    assert legacy_agents.exists() and not legacy_runs.exists()
    shards = list((root / ".agentic/runs").glob("*legacy*.jsonl"))
    assert len(shards) == 1
    original = shards[0].read_bytes()
    assert len(original.splitlines()) == 1
    resumed = cli(root, "agent", "migrate-logs", "--remove-legacy")
    assert not legacy_agents.exists() and not legacy_runs.exists()
    assert shards[0].read_bytes() == original
    print(json.dumps({"interruptedExit": first.returncode, "resumedExit": resumed.returncode,
                      "runCount": len(original.splitlines()), "legacyRetired": True}, indent=2))
