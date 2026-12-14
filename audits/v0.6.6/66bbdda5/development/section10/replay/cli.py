import os,sys,subprocess as sp,json,tempfile
from pathlib import Path
d=Path(__file__).resolve().parent
root=Path.cwd()
def execute(v,fs,rev,kind):
 p=d/'ext4' if fs=='ext4' else Path('/dev/shm')
 with tempfile.TemporaryDirectory(prefix="c1-",dir=p) as tmp:
  env=dict(os.environ,HOME=str(d/'home'),TMPDIR=tmp,PATH=str(d/f'git-{v}')+':'+os.environ['PATH'],GIT_CONFIG_GLOBAL=str(d/'home/global.gitconfig'),GIT_CONFIG_SYSTEM=str(d/'home/system.gitconfig'),GIT_TEMPLATE_DIR='/usr/share/git-core/templates',PYTHONDONTWRITEBYTECODE='1',NODE_BINARY=sp.check_output(['which','node'],text=True).strip(),APK_CLI=str(d/rev/'dist/cli/index.js'),PYTHONPATH=os.pathsep.join([str(root/'docs/research/v066-lifecycle/prototypes'),str(root/'docs/research/v066-roadmap/repro')]))
  assert sp.check_output(['git','--version'],env=env,text=True).strip()==f'git version {v}'
  assert sp.check_output(['findmnt','-n','-o','FSTYPE','-T',tmp],env=env,text=True).strip()==fs
  cmd=[sys.executable,'-B',str(d/(kind+'.py')),'candidate' if rev=='66bbdda' and kind=='native' else rev]
  result=sp.run(cmd,env=env,capture_output=True,text=True)
  log=d/'logs'/f'{v}-{fs}-{rev}-{kind}.log'
  log.write_text((result.stdout+result.stderr).replace(tmp,'<fixture>').replace(str(root),'<repo>'))
  print(v,fs,rev,kind,result.returncode,flush=True)
  if result.returncode:print(result.stderr[-520:],flush=True)
if __name__=='__main__':
 for v in ['2.56.1','2.47.3']:
  for fs in ['ext4','tmpfs']:
   for rev in ['13de98a','4220006','66bbdda']:execute(v,fs,rev,'restored')
   for kind in ['native','extra']:execute(v,fs,'66bbdda',kind)
