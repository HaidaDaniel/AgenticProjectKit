"""Run real read-only commands on paths passed as NAME=/absolute/path."""
import json
import os
from pathlib import Path
import platform
import subprocess
import tempfile
import time
import sys

from fixture import APK, NODE, git

profile = Path(__file__).with_name("profile-cli.cjs").resolve()
report = {"node": subprocess.check_output([NODE, "-v"], text=True).strip(),
          "git": subprocess.check_output(["git", "--version"], text=True).strip(),
          "kernel": platform.release(), "runs": []}
for arg in sys.argv[1:]:
    name, path = arg.split("=", 1)
    root = Path(path)
    if not root.is_dir():
        report["runs"].append({"repository": name, "available": False})
        continue
    for command in [("status", "--json"), ("attention", "--json"), ("tasks", "--all", "--json")]:
        for sample in range(3):
            with tempfile.TemporaryDirectory(prefix="apk-c-profile-") as temp:
                trace = Path(temp) / "trace.json"
                env = dict(os.environ, APK_PROFILE_OUT=str(trace), GIT_OPTIONAL_LOCKS="0")
                head = git(root, "rev-parse", "HEAD")
                start = time.monotonic()
                proc = subprocess.run([NODE, "--require", str(profile), str(APK), *command],
                                      cwd=root, env=env, stdout=subprocess.DEVNULL,
                                      stderr=subprocess.PIPE, text=True, timeout=120)
                wall = time.monotonic() - start
                report["runs"].append({
                    "repository": name, "head": head, "sameHeadAfter": head == git(root, "rev-parse", "HEAD"),
                    "command": command, "sample": sample, "wallMs": round(wall * 1000, 2),
                    "status": proc.returncode, "stderr": proc.stderr[-500:] if proc.returncode else "", "trace": json.loads(trace.read_text()) if trace.exists() else None
                })
print(json.dumps(report, indent=2))
