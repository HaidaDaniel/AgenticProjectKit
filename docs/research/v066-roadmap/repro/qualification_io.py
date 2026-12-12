"""Common safety and identity checks for disposable qualification fixtures."""
from hashlib import sha256
import os


def refuse_git_redirects(parser):
    routing = {"GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE",
               "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES",
               "GIT_NAMESPACE", "GIT_QUARANTINE_PATH", "GIT_REPLACE_REF_BASE"}
    overrides = sorted(key for key in os.environ if key in routing or key.startswith("GIT_CONFIG"))
    if overrides:
        parser.error("remove inherited Git routing/config overrides: " + ", ".join(overrides))


def historical_proof(result):
    assert result.returncode == 0 and "Gate: pass" in result.stdout, result
    lines = [line for line in result.stdout.splitlines()
             if line.startswith(("Subject: ", "Evidence set: "))]
    assert len(lines) == 2 and lines[1] != "Evidence set: none", result.stdout
    return lines


def artifact_digest(entrypoint):
    entrypoint = entrypoint.resolve(strict=True)
    root = entrypoint.parent.parent
    if (entrypoint.name, entrypoint.parent.name, root.name) != ("index.js", "cli", "dist"):
        raise ValueError("use the APK dist/cli/index.js entrypoint of a dedicated build")
    if not (root / "core/tasks/workflow.js").is_file():
        raise ValueError("APK build tree is missing core/tasks/workflow.js")
    digest = sha256()
    total = 0
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise ValueError("APK build identity requires a symlink-free dist tree")
        if path.is_file():
            total += path.stat().st_size
            if total > 64 * 1024 * 1024:
                raise ValueError("APK build tree exceeds the fixture identity byte bound")
            digest.update(path.relative_to(root).as_posix().encode() + b"\0")
            digest.update(sha256(path.read_bytes()).digest())
    return digest.hexdigest()
