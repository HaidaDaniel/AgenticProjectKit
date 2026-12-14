from fixture import seed,git,cli,commit,prepare,merge
from qualification_io import historical_proof
from pathlib import Path
from tempfile import TemporaryDirectory
import json,os
assert os.geteuid()!=0
with TemporaryDirectory(prefix='proof λ ') as d:
  p=Path(d)
  root=p/'main'
  seed(root)
  ws,wt=prepare(root)
  (wt/'src/0001.txt').write_text('approved\n')
  commit(wt,['src/0001.txt'],'candidate')
  cli(wt,'task','verify','0001','--owner','owner')
  cli(wt,'done','0001','--owner','owner')
  commit(wt,['.tasks/0001-fixture.md'],'done')
  merge(root,ws)
  def hist():return historical_proof(cli(root,'task','gate','0001'))
  def attempt():return cli(root,'workspaces','cleanup',ws['id'],'--apply',check=False)
  expected=hist()
  pointer=wt/'.git'
  saved=pointer.read_bytes()
  admin=Path(git(wt,'rev-parse','--absolute-git-dir'))
  wt.chmod(0o555)
  try:
    failed=attempt()
    assert failed.returncode and 'native worktree removal returned an error' in failed.stderr,failed
  finally: wt.chmod(0o755)
  assert pointer.read_bytes()==saved and not os.path.lexists(admin)
  pending=root/'.git/apk-lifecycle-removal.json'
  intent=pending.read_bytes()
  receipt,=(root/'.git/apk-lifecycle-preservation').glob('*.json')
  preserved=receipt.read_bytes()
  def reject(name):
    result=attempt()
    assert result.returncode and wt.is_dir() and pending.read_bytes()==intent and receipt.read_bytes()==preserved,(name,result)
    print(name,result.stderr.strip().replace(d,'<temp>'))
  alias=p/'preserved'
  os.link(pointer,alias)
  reject('hardlink')
  assert alias.read_bytes()==pointer.read_bytes()==saved
  pointer.unlink()
  pointer.mkdir()
  reject('empty directory')
  pointer.rmdir()
  os.mkfifo(pointer)
  reject('fifo')
  pointer.unlink()
  for name,b in [('missing LF',saved[:-1]),('CRLF',saved[:-1]+b'\r\n'),('normalized path',saved.replace(b'/worktrees/',b'/worktrees/./')),('encoding',saved.replace(b'\xce\xbb',b'\x80'))]:
    pointer.write_bytes(b)
    reject(name)
    assert pointer.read_bytes()==b
  pointer.write_bytes(saved)
  admin.parent.mkdir(exist_ok=True)
  admin.symlink_to(p/'no-such-entry')
  reject('dangling admin')
  assert admin.is_symlink()
  admin.unlink()
  assert hist()==expected
  completed=attempt()
  assert completed.returncode==0 and not os.path.lexists(wt) and not pending.exists(),completed
  assert hist()==expected and receipt.read_bytes()==preserved and alias.read_bytes()==saved
  print('pass, identical historical proof and receipt after resume')
