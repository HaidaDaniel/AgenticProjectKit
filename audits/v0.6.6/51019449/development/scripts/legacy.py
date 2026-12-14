import os,subprocess as sp,json,hashlib
from pathlib import Path
q=Path('tmp/apk/0388'); logs=q/'logs/legacy'; logs.mkdir(exist_ok=True)
def git(*args): return sp.check_output(['git','--no-replace-objects',*args])
def sha(b):return hashlib.sha256(b).hexdigest()
head=git('rev-parse','HEAD').decode().strip()
assert head=='51019449393cf337a1e673926853df79176ae186'
d=Path(os.environ['A'])/'66bbdda5/development'
idx=json.loads((d/'amendments/0361-49e2a7f4-applied/legacy/index.json').read_bytes())
recorded=(d/'evidence/original-completion-records.jsonl').read_bytes().splitlines()
contract=next(Path('.tasks').glob('0388-*')).read_text()
sources=[Path('../../.agentic/evidence.jsonl'),*Path('..').glob('*/.agentic/evidence.jsonl')]
lines=[(json.loads(l),l) for p in sources for l in p.read_bytes().splitlines() if l.strip()]
assert [x['taskId'] for x in idx]==['0354','0355','0356','0362']
for row,rev in zip(idx,['1a77d42','0e07256','9109a98','d59fda0']):
 n=row['taskId'];path=str(next(Path('.tasks').glob(n+'-*')))
 (x,l),=[(x,l) for x,l in lines if x['taskId']==n and x['type']=='completion']
 assert x['id']==row['id'] and sum(xx['id']==x['id'] for xx,_ in lines)==1
 assert sha(l)==row['completionLineSha256'] and recorded.count(l)==1
 m=git('show',rev+':'+path)
 assert m==git('show',head+':'+path) and b'State: done' in m and sha(m)==row['completedTaskSha256']
 for key in ('id','completionLineSha256','completedTaskSha256'):assert row[key] in contract
 r=sp.run(['node','dist/cli/index.js','task','gate',n],stdout=sp.PIPE,stderr=sp.STDOUT,text=True)
 (logs/(n+'.log')).write_text(r.stdout)
 assert r.returncode==1 and 'Gate: blocked' in r.stdout
 assert r.stdout.split('Blockers:\n')[1].split('Diagnostics:')[0].strip()==row['soleBlocker'],r.stdout[-450:]
 row.pop('releaseShaRegressions')
 row.update(releaseHead=head,bookkeeping=git('rev-parse',rev).decode().strip(),completionMatches=1,completionIdMatches=1,rawBytesMatched=True,blockedAsRequired=True)
 print(n,'exact record and sole refusal verified')
(logs/'checks.json').write_text(json.dumps(idx,indent=2)+'\n')
