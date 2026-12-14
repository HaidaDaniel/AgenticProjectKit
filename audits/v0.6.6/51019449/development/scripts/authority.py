from pathlib import Path
from hashlib import sha256
import subprocess,json
def git(*args):return subprocess.check_output(['git','--no-replace-objects',*args],text=True).strip()
def read(f):return json.loads(Path(f).read_bytes())
def digest(data):return sha256(data).hexdigest()
def rows(f):
 for b in Path(f).read_bytes().splitlines():
  if b:yield json.loads(b),digest(b)
def select(x,fields):
 return {k:x[k] for k in fields.split() if k in x}
root=Path.cwd().resolve()
primary=root.parents[1]
head=git('rev-parse','HEAD')
assert head=='51019449393cf337a1e673926853df79176ae186'
branch=git('branch','--show-current')
assert branch=='release/v0.6.6'
common=Path(git('rev-parse','--git-common-dir')).resolve()
reserve=common/'apk-reservations'
task=read(reserve/'0388.json')
bkey='branch-'+digest(branch.encode())
br=read(reserve/(bkey+'.json'))
workspace=read(primary/'.agentic/workspaces'/(task['workspaceId']+'.json'))
original=read(primary/'tmp/apk/0388-prepare.json')
assert workspace==original['workspace'] and original['claimed']
assert Path(workspace['worktreePath']).resolve()==root
assert workspace['worktreeId']=='worktree:'+digest(str(root).encode())
assert task['taskId']==workspace['taskId']=='0388' and br['taskId']==bkey
assert task['owner']==br['owner']==workspace['owner']=='codex-v066-release-preview'
assert task['branch']==br['branch']==workspace['branch']==branch
assert task['workspaceId']==br['workspaceId']==workspace['id']
assert br['checkoutId']=='checkout:'+digest(str(primary).encode())
assert task['checkoutId']=='checkout:'+digest(str(root).encode())
assert task['commonId']==br['commonId']=='common:'+digest(str(common).encode())
(claim,line),=rows('.agentic/task-baselines.jsonl')
assert claim['headSha']==workspace['baselineHeadSha']==git('rev-parse','HEAD^')
assert claim['owner']==task['owner'] and claim['phase']=='claim'
assert list(claim['dirtyFiles'])==[claim['taskFile']]
assert not (reserve/'0361.json').exists()
def extract(name,fields):
 result=[]
 for e,h in rows(name):
  if e['taskId']!='0388':continue
  item={**select(e,fields),'lineSha256':h}
  if 'subject' in e:
   assert e['subject']['headSha']==head and e['subject']['baselineId']==claim['baselineId']
   item['subject']=select(e['subject'],'headSha baselineId candidateId worktreeId runId')
  result.append(item)
 return result
info=dict(release=head,workspace=select(workspace,'id taskId branch owner baselineHeadSha worktreeId createdAt'),reservationsMatched=True,active0361Reservation=False,baselineLineHash=line,claim=select(claim,'baselineId taskId owner phase time headSha taskFile taskContractHash'),verification=extract('.agentic/verification-runs.jsonl','time event runId owner outcome settledByRunId'))
if Path('.agentic/evidence.jsonl').exists():
 info['evidence']=extract('.agentic/evidence.jsonl','id type time checkId result runId agent gateEligible profile implementationRunId')
print(json.dumps(info,indent=2))
