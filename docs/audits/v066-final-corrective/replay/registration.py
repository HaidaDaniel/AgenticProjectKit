"""A15. Preserve unrelated registration across a refused and a successful cleanup."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from fixture import seed, cli, git, commit, merge, prepare

with TemporaryDirectory() as temp:
    root = Path(temp) / 'root'
    seed(root)
    workspace, target = prepare(root)
    (target / 'src/0001.txt').write_text('candidate\n')
    commit(target, ['src/0001.txt'], 'change')
    cli(target, 'task', 'verify', '0001', '--owner', 'owner')
    cli(target, 'done', '0001', '--owner', 'owner')
    commit(target, ['.tasks/0001-fixture.md'], 'completion')
    merge(root, workspace)
    other = root.parent / 'other'
    git(root,'worktree','add','--quiet','--detach',str(other),'HEAD')
    registration = Path(git(other, 'rev-parse', '--absolute-git-dir'))
    original = (registration / 'gitdir').read_bytes()
    sentinel = other / 'unsaved.txt'
    sentinel.write_text('synthetic user data')
    moved = other.rename(root.parent / 'parked')
    args = ('workspaces','cleanup',workspace['id'],'--apply')
    refused = cli(root,*args,check=False)
    assert refused.returncode and target.exists()
    assert (registration / 'gitdir').read_bytes() == original
    moved.rename(other)
    success = cli(root,*args)
    assert not target.exists() and sentinel.read_text() == 'synthetic user data'
    assert (registration / 'gitdir').read_bytes() == original
    assert str(other) in git(root,'worktree','list','--porcelain')
    assert 'Gate: pass' in cli(root,'task','gate','0001').stdout
    print(json.dumps(dict(unavailable=refused.returncode,restored=success.returncode,registration='identical',untracked='intact',historical='pass')))
