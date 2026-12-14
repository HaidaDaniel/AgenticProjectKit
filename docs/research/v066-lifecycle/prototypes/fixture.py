"""Small real APK CLI fixtures. All mutating callers use a TemporaryDirectory."""
import json
import os
from pathlib import Path
import subprocess

APK = Path(os.environ.get(
    "APK_CLI", Path(__file__).resolve().parents[4] / "dist/cli/index.js"
)).resolve()
NODE = os.environ.get("NODE_BINARY", "node")
REGISTER = ("agent", "register", "--platform", "generic", "--model", "fixture")


def invoke(cwd, *args, check=True, env=None):
    return subprocess.run(
        args, cwd=cwd, env=env, text=True, capture_output=True, timeout=45, check=check
    )


def git(cwd, *args):
    return invoke(cwd, "git", *args).stdout.strip()


def cli(cwd, *args, check=True, env=None, artifact=APK):
    return invoke(cwd, NODE, str(artifact), *args, check=check, env=env)


def task_text(task_id, verification):
    return f"""# Task {task_id} - Disposable lifecycle fixture

State: todo
Owner: none
Mode: mvp
Lane: implementation
Type: feature
Scope: src
Risk: low
Parallel: true
Depends on: none
Tags: fixture

## Goal

Exercise lifecycle behavior in an isolated repository.

## Context files

- AGENTS.md

## Files allowed to edit

- src/{task_id}.txt

## Files forbidden to edit

- secrets/**

## Steps

1. Change the fixture file.

## Acceptance criteria

- The check completes.

## Verification

{verification}

## Documentation updates

- None.

## Notes

- Disposable research fixture.
"""


AUTO = '- `{"id":"check","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"true"}`'
MANUAL = '- `{"id":"manual","type":"manual","required":true,"environment":"live","profile":"report","instruction":"Inspect fixture.","evidence":"AGENTS.md"}`'


def seed(root, checks=None):
    if checks is None:
        checks = {"0001": AUTO, "0002": AUTO}
    root.mkdir(exist_ok=True)
    git(root, "init", "--quiet", "--initial-branch=main")
    git(root, "config", "user.name", "Fixture")
    git(root, "config", "user.email", "fixture@example.invalid")
    (root / ".agentic").mkdir()
    (root / ".agentic/config.json").write_text(json.dumps({
        "version": 1, "projectName": "Fixture", "taskDirectory": ".tasks",
        "agentsDir": ".agentic/agents"
    }))
    (root / ".gitignore").write_text(".agentic/*\n!.agentic/config.json\n")
    (root / "AGENTS.md").write_text("# Disposable fixture\n")
    (root / ".tasks").mkdir()
    (root / "src").mkdir()
    for task_id, verification in checks.items():
        (root / ".tasks" / f"{task_id}-fixture.md").write_text(task_text(task_id, verification))
        (root / "src" / f"{task_id}.txt").write_text("before\n")
    git(root, "add", ".gitignore", ".agentic/config.json", ".tasks", "src", "AGENTS.md")
    git(root, "commit", "-qm", "fixture baseline")
    cli(root, *REGISTER, "--id", "owner")


def prepare(root, task_id="0001"):
    result = json.loads(cli(root, "workspaces", "prepare", "--task", task_id, "--owner", "owner", "--json").stdout)
    return result["workspace"], Path(result["workspace"]["worktreePath"])


def commit(cwd, paths, message):
    git(cwd, "add", "--", *paths)
    git(cwd, "commit", "-qm", message)


def merge(root, workspace):
    git(root, "merge", "--ff-only", workspace["branch"])


def result(proc):
    return {"code": proc.returncode, "stdout": proc.stdout[-2200:], "stderr": proc.stderr[-2200:]}
