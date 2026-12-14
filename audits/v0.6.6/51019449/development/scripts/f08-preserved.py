from fixture import cli,git,seed,prepare,commit,merge,REGISTER,APK
from qualification_io import historical_proof,artifact_digest
import tempfile,json,subprocess,hashlib
from pathlib import Path
def h(b):return hashlib.sha256(b).hexdigest()
for test in ['multiple','recovery']:
 with tempfile.TemporaryDirectory() as d:
  primary=Path(d)/'main'
  seed(primary)
  for name in ('successor','last'):cli(primary,*REGISTER,'--id',name)
  ws,p=prepare(primary)
  def change(phase):
   (p/'src/0001.txt').write_text(phase+'\n')
   commit(p,['src/0001.txt'],phase)
  change('early')
  try:
   if test=='recovery':
    cli(p,'task','recover','0001','--actor','fixture-operator','--reason','Disposable transfer','--from-owner','owner','--to-owner','successor','--apply')
    owner='successor'
   else:
    cli(p,'release','0001','--owner','owner')
    cli(p,'claim','0001','--owner','successor')
    cli(p,'block','0001','--owner','successor')
    cli(p,'release','0001','--owner','successor')
    cli(p,'claim','0001','--owner','last')
    owner='last'
   change('late')
   cli(p,'task','verify','0001','--owner',owner)
   live=historical_proof(cli(p,'task','gate','0001'))
   cli(p,'done','0001','--owner',owner)
   commit(p,['.tasks/0001-fixture.md'],'record completion')
   merge(primary,ws)
   before=historical_proof(cli(primary,'task','gate','0001'))
   paths=['.agentic/task-baselines.jsonl','.agentic/evidence.jsonl']
   if test=='recovery':paths.append('.agentic/task-recoveries.jsonl')
   originals={k:(p/k).read_bytes() for k in paths}
   complete,=[r for r in map(json.loads,originals[paths[1]].splitlines()) if r['type']=='completion']
   assert complete['agent']==owner
   result=cli(primary,'workspaces','cleanup',ws['id'],'--apply')
   assert not p.exists() and 'Removed: true' in result.stdout
   receipt,=(primary/'.git/apk-lifecycle-preservation').glob('*.json')
   saved=receipt.read_bytes()
   content={e['path']:e['content'].encode() for e in json.loads(saved)['files']}
   assert h(saved)==receipt.stem
   for k,data in originals.items():assert content[k]==data
   after=historical_proof(cli(primary,'task','gate','0001'))
   assert live==before==after and receipt.read_bytes()==saved
   print(json.dumps(dict(case=test,digest=artifact_digest(APK),owner=owner,completion=complete['id'],removed=True,live=live,before=before,after=after,receipt=h(saved),equalBytes={k:h(v) for k,v in originals.items()})),flush=True)
  except subprocess.CalledProcessError as e:
   print(e.stdout,e.stderr)
   raise
