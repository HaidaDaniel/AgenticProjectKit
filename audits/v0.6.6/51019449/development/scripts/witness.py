from pathlib import Path
from hashlib import sha256
import subprocess,json
def git(*args):return subprocess.check_output(['git',*args],text=True).strip()
a=Path(git('rev-parse','--absolute-git-dir'))
c=Path(git('rev-parse','--git-common-dir'))
result={'head':git('rev-parse','HEAD'),'tracking':git('rev-parse','--abbrev-ref','@{u}')}
for name,p in [('pointer',Path('.git')),('admin',a),('common',c),('gitdir',a/'gitdir'),('commondir',a/'commondir'),('config.worktree',a/'config.worktree'),('config',c/'config')]:
 if not p.exists():
  result[name]='missing'
  continue
 s=p.lstat()
 v=[s.st_dev,s.st_ino,s.st_mode]
 if not p.is_dir():v.extend([s.st_size,s.st_mtime_ns,s.st_ctime_ns])
 result[name]={'versionHash':sha256(str(v).encode()).hexdigest(),'changedNs':None if p.is_dir() else s.st_ctime_ns}
print(json.dumps(result,indent=2))
