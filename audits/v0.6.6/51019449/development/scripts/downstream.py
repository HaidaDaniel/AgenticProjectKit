import hashlib,sys,subprocess as sp,json,os
from pathlib import Path
from collections import Counter
base=Path(sys.argv[1]).resolve()
head=Path('dist/cli/index.js').resolve()
h=lambda data:hashlib.sha256(data).hexdigest()
def inventory(p):
 return {str(f.relative_to(p)):h(f.read_bytes()) for name in ['.agentic','.tasks'] for f in (p/name).rglob('*') if f.is_file()}
def run(exe,*args):
 return sp.run(['node',str(exe),*args],cwd=p,capture_output=True,text=True,timeout=150,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'})
def current(label):
 r=run(head,'tasks','--all','--json')
 assert r.returncode==0,r.returncode
 x=json.loads(r.stdout)
 count=Counter(t['completionFormat'] for t in x if t['state']=='done')
 print(json.dumps(dict(fixture=n,case=label,listed=len(x),done=dict(count))),flush=True)
 return x,count
def old(label):
 r=run(base/v/'dist/cli/index.js','tasks','--all')
 print(json.dumps(dict(fixture=n,case=label,old=v,exit=r.returncode,lines=len(r.stdout.splitlines()))),flush=True)
 assert r.returncode==0
 return r.stdout
for n,v,total,done in [('nuts-garden','v0.6.5',224,161),('translator-agent','v0.6.4',588,493),('media-core','v0.6.4',96,95),('release-watcher','v0.6.3',32,26)]:
 p=base/n
 assert p.is_dir() and not p.is_symlink() and (p/'.git').is_dir()
 before=inventory(p)
 records=[json.loads(l) for l in (p/'.agentic/evidence.jsonl').read_bytes().splitlines() if l.strip()]
 x,counts=current('baseline')
 assert len(x)==total and counts=={'legacy/unknown':done}
 original=old('baseline')
 ids={t['id'] for t in x if t['state']=='done'}
 completions=[t['taskId'] for t in records if t['type']=='completion' and t['taskId'] in ids]
 print(json.dumps(dict(fixture=n,records=len(records),eligibleCompletionIds=len(set(completions)))),flush=True)
 for tid in (['0002'] if n=='nuts-garden' else [])+[completions[0]]:
  g=run(head,'task','gate',tid)
  missing='snapshot' in g.stdout
  print(json.dumps(dict(fixture=n,positiveRecord=tid in completions,gate=g.returncode,blocked='Gate: blocked' in g.stdout,missingSnapshot=missing,missingRecord='no completion record' in g.stdout)),flush=True)
  assert g.returncode==1 and 'Gate: blocked' in g.stdout
  assert ('no completion record' in g.stdout if tid not in completions else missing)
 if n=='release-watcher':
  archive=p/'.git/apk-lifecycle-preservation'
  archive.mkdir(mode=0o700)
  for variant in ['valid','foreign','unknown']:
   repo='repository:'+h(str(p if variant!='foreign' else p.parent).encode())
   src=dict(repositoryId=repo,workspaceId='fixture',worktreeId='worktree:'+'1'*64,taskId='0001',branch='fixture',registrationHead=sp.check_output(['git','rev-parse','HEAD'],cwd=p,text=True).strip())
   data=json.dumps(dict(protocol='apk-lifecycle-preservation-v1' if variant!='unknown' else 'apk-lifecycle-preservation-future',source=src,files=[])).encode()
   path=archive/(h(data)+'.json')
   path.write_bytes(data);path.chmod(0o600)
   try:
    assert old(variant)==original
    _,counter=current(variant)
    assert counter=={'legacy/unknown' if variant=='valid' else 'evidence-unavailable':done}
   finally:path.unlink()
  archive.rmdir()
 assert inventory(p)==before
 print(json.dumps(dict(fixture=n,metadataAndTasksUnchanged=True)),flush=True)
