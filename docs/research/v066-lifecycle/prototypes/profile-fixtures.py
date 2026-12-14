"""Profile read-only real CLI commands in synthetic repositories."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import subprocess

from fixture import AUTO, git, seed

with TemporaryDirectory(prefix="apk-profile-repos-") as temp:
    cases = []
    for tasks, worktrees in [(2, 0), (32, 0), (32, 8), (32, 31), (32, 32), (32, 33)]:
        root = Path(temp) / f"tasks-{tasks}-worktrees-{worktrees}"
        seed(root, {f"{i:04d}": AUTO for i in range(1, tasks + 1)})
        for i in range(worktrees):
            git(root, "worktree", "add", "--quiet", "--detach", str(root.parent / f"{root.name}-{i}"))
        profiler = Path(__file__).with_name("profile-downstream.py").resolve()
        cases.append(f"{root.name}={root}")
    print(subprocess.check_output([sys.executable, str(profiler), *cases], text=True, timeout=300), end="")
