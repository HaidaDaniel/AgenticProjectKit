"""Check published observations without the authority-only journals."""
from pathlib import Path
from hashlib import sha256
import subprocess,json,sys
root=Path(__file__).resolve().parents[1]
logs=root/'logs'
def read(name):return json.loads((logs/name).read_bytes())
def lines(name):return list(map(json.loads,(logs/name).read_bytes().splitlines()))
def data(name):return (logs/name).read_text()
def git(*args):return subprocess.check_output(['git','--no-replace-objects',*args])
def h(b):return sha256(b).hexdigest()
sha='51019449393cf337a1e673926853df79176ae186'
assert git('rev-parse','HEAD').decode().strip()==sha
assert not git('diff','--name-only','HEAD','--','dist')
public=json.loads(subprocess.check_output(['node',str(root/'scripts/lineage.mjs')]))
ledger=read('lineage.json')
authority=ledger.pop('authority')
assert ledger==public
assert read('authority.json')['claim']['baselineId']==authority['successorBaseline']
print('Git DAG, merge trees and contract transfer match the published ledger')
orig=(root.parents[1]/'66bbdda5/development/evidence/original-completion-records.jsonl').read_bytes().splitlines()
card=git('show',sha+':'+ledger['newCard'])
cases=read('legacy/checks.json')
assert [x['taskId'] for x in cases]==['0354','0355','0356','0362']
for row in cases:
 tid=row['taskId']
 l,=[b for b in orig if json.loads(b).get('id')==row['id']]
 assert json.loads(l)['taskId']==tid and json.loads(l)['type']=='completion'
 assert h(l)==row['completionLineSha256'] and h(l).encode() in card and row['id'].encode() in card
 path,=[x for x in git('ls-tree','--name-only',sha,'.tasks/').decode().splitlines() if x.startswith('.tasks/'+tid+'-')]
 m=git('show',row['bookkeeping']+':'+path)
 assert m==git('show',sha+':'+path) and h(m)==row['completedTaskSha256'] and h(m).encode() in card
 text=data('legacy/'+tid+'.log')
 assert 'Gate: blocked' in text and text.split('Blockers:\n')[1].split('Diagnostics:')[0].strip()==row['soleBlocker']
print('Four published completion lines and completed card hashes match. Historical Gates remain BLOCKED.')
assert data('attempt2/before.json')==data('attempt2/after.json')
for check in ['release-check','dist-parity','candidate-install']:
 matches=[x for x in read('authority.json')['evidence'] if x.get('checkId')==check and x['result']=='pass']
 assert matches and all(x['subject']['headSha']==sha and x['gateEligible'] for x in matches)
assert 'tests 1322\nsuites 0\npass 1322\nfail 0' in data('attempt2/release-check.log')
assert '# pass 38' in data('attempt2/release-check.log')
for name,count in [('focused.log',29),('corrective/windows.log',21),('corrective/repro-0362.log',3),('corrective/repro-0363.log',11),('corrective/repro-0364.log',3)]:
 assert '# pass '+str(count)+'\n# fail 0' in data(name)
assert len(lines('f08-preserved.jsonl'))==2
for r in lines('f08-preserved.jsonl'):assert r['live']==r['before']==r['after'] and r['removed']
for v in ['2.47.3','2.56.1']:
 for fs in ['ext4','tmpfs']:
  prefix='n1/'+v+'-'+fs+'-'
  for case in [sha,'N1']:
   r=data(prefix+case+'.log')
   assert '# pass 1' in r and '# skipped 0' in r and 'focused_exit=0' in r
  for variant in ['locked','restored','native']:
   r=read(prefix+sha+'-'+variant+'.log')
   assert r['sameProof'] and r['siblingIntact'] and r['resume']==0
  assert 'pass, identical historical proof and receipt after resume' in data(prefix+sha+'-extra.log')
assert subprocess.check_output([sys.executable,str(root/'scripts/archive-summary.py'),str(logs/'controls')])==(logs/'archives.csv').read_bytes()
print('Local checks, preserved proofs, N1/C1 and archive summaries match')
for name in ['hosted-attempt1.json','hosted.json']:
 s=read(name)
 assert s['run']['head_sha']==sha
 job,=[j for j in s['jobs'] if j['name']=='Exact release candidate Quality']
 assert job['head_sha']==sha
 print(job['html_url'],job['conclusion'])
print('These checks validate recorded observations. They cannot authorize a release.')
