from pathlib import Path
import os,sys,hashlib,tempfile,subprocess as sp,json
d=Path(__file__).resolve().parent
logs=d/'logs'
name='C1 a failed native removal fences only its checkout and resumes from proof'
def block(r):
 s=(d/r/'src/core/tasks/task.test.ts').read_bytes()
 i=s.index(f'test("{name}"'.encode())
 return s[i:s.index(b'\ntest("',i+1)]
assert block('4220006')==block('66bbdda')
print('Identical C1 body SHA-256',hashlib.sha256(block('4220006')).hexdigest(),flush=True)
def run(args,env,cwd=None,check=True):
 return sp.run(args,cwd=cwd,env=env,stdout=sp.PIPE,stderr=sp.STDOUT,text=True,check=check)
def scenario(version,fs,case):
 p=d/'ext4' if fs=='ext4' else Path('/dev/shm')
 with tempfile.TemporaryDirectory(prefix='c1-',dir=p) as temp:
  env=dict(os.environ,HOME=str(d/'home'),TMPDIR=temp,PATH=str(d/f'git-{version}')+':'+os.environ['PATH'],GIT_CONFIG_GLOBAL=str(d/'home/global.gitconfig'),GIT_CONFIG_SYSTEM=str(d/'home/system.gitconfig'),GIT_TEMPLATE_DIR='/usr/share/git-core/templates',LC_ALL='C',PYTHONDONTWRITEBYTECODE='1')
  assert run(['git','--version'],env).stdout.strip()==f'git version {version}'
  assert run(['node','--version'],env).stdout.strip()=='v22.22.1'
  assert run(['findmnt','-n','-o','FSTYPE','-T',temp],env).stdout.strip()==fs
  out=logs/f'{version}-{fs}-{case}.log'
  if case=='native':
   root=Path(temp)/'main';root.mkdir()
   def git(*cmd,check=True):return run(['git',*cmd],env,root,check)
   git('init','-q','-b','main')
   (root/'tracked').write_text('tracked\n')
   git('add','tracked')
   git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','commit','-qm','fixture')
   target=root.parent/'linked'
   git('worktree','add','--quiet','--detach',str(target),'HEAD')
   pointer=target/'.git'
   original=pointer.read_bytes()
   admin=Path(original.decode().strip().removeprefix('gitdir: '))
   assert admin.is_dir()
   target.chmod(0o555)
   try: res=git('worktree','remove',str(target),check=False)
   finally: target.chmod(0o755)
   wt=git('worktree','list','--porcelain').stdout
   assert res.returncode==255 and 'Permission denied' in res.stdout and pointer.read_bytes()==original and not os.path.lexists(admin) and str(target) not in wt
   text=res.stdout+'native_rc=255\ngit_pointer_remains\nsealed_admin_absent\n'+wt
   status='native partial'
  else:
   pat=name if case!='N1' else 'N1 recovery accepts only the sealed .git pointer after native registration removal'
   rev='66bbdda' if case=='N1' else case
   res=run(['node','--import','tsx','--test','--test-name-pattern=^'+pat+'$',str(d/rev/'src/core/tasks/task.test.ts')],env,check=False)
   text=res.stdout+f'focused_exit={res.returncode}\n'
   if res.returncode==0 and '# pass 1\n' in text and '# skipped 0\n' in text and 'ok 1 - '+pat in text:status='pass'
   elif res.returncode==1 and 'nor preserved lifecycle bytes (.git)' in text and 'EACCES' in text:status='N1 reproduced'
   else:status='inspect'
  body=f'git version {version}\n{fs}\n'+text
  out.write_text(body.replace(temp,'<fixture>').replace(str(d),'<sources>').replace(str(Path.cwd()),'<repo>'))
  print(version,fs,case,status,flush=True)
  return status
if __name__=='__main__':
 for v in sys.argv[1:]:
  for fs in ['ext4','tmpfs']:
   for case in ['native','13de98a','4220006','66bbdda','N1']:scenario(v,fs,case)
