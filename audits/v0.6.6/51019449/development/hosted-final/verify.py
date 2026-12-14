"""Validate pre-tag hosted evidence, previous observation bindings and the final APK Gate."""
import json,sys,re
from pathlib import Path
root=Path(__file__).resolve().parent
sha='51019449393cf337a1e673926853df79176ae186'
def get(path):return json.loads((root/path).read_bytes())
def validate_hosted(d):
 r,j=d['run'],d['job']
 assert r['id']==j['run_id']==49293781531 and r['run_attempt']==j['run_attempt']==3
 assert r['event']=='pull_request' and r['path']=='.github/workflows/quality.yml' and r['head_branch']=='release/v0.6.6'
 assert j['name']=='Exact release candidate Quality' and j['id']==151817323009
 assert j['head_sha']==r['head_sha']==sha
 for x in (r,j):
  assert x['status']=='completed' and x['conclusion']=='success'
 steps=[x['name'] for x in j['steps'] if x['status']=='completed' and x['conclusion']=='success' and x['started_at'] and x['completed_at']]
 for name in ['Check out the selected revision','Assert toolchain and exact SHA','Install frozen dependencies','Run authoritative quality, coverage, build, and APK checks once','Verify committed dist is current','Reject tracked drift from checks']:
  assert steps.count(name)==1,name
 assert j['completed_at']>j['started_at']
 print('PASS hosted attempt and exact head job with successful checkout, SHA assertion, aggregate, dist and drift checks',sha)
def validate_gate():
 prior=get('../logs/authority.json')
 current=get('authority.json')
 assert current['release']==prior['release']==sha
 assert current['claim']==prior['claim'] and current['workspace']==prior['workspace']
 assert current['baselineLineHash']==prior['baselineLineHash'] and current['reservationsMatched']
 assert current['verification']==prior['verification']
 assert current['evidence'][:-1]==prior['evidence']
 ci=current['evidence'][-1]
 assert ci['type']=='ci' and ci['checkId']=='hosted-quality' and ci['result']=='pass' and ci['gateEligible']
 gate=(root/'gate.log').read_text()
 assert 'Gate: pass' in gate and 'Policy blockers: 0' in gate
 ids=re.search('^Evidence set: (.+)$',gate,re.M)[1].strip().split(',')
 assert len(ids)==len(set(ids))==6 and ci['id'] in ids
 selected=[e for e in current['evidence'] if e['id'] in ids]
 assert len(selected)==6
 for e in selected:
  assert e['gateEligible'] and e['result']=='pass' and e['subject']['headSha']==sha
  for k in ['baselineId','worktreeId','candidateId']:
   assert e['subject'][k]==ci['subject'][k]
 review,=[e for e in selected if e['type']=='review']
 assert review['agent']!=current['claim']['owner'] and review['id']=='evidence-1797256343280-3k8xnn'
 assert {e['checkId'] for e in selected if 'checkId' in e}=={'release-check','dist-parity','candidate-install','independent-review','hosted-quality'}
 print('PASS unchanged local verification, new CI evidence, independent review and live Gate')
if __name__=='__main__':
 validate_hosted(get('github.json'))
 if '--hosted-only' not in sys.argv:
  log=(root/'job-excerpt.log').read_text()
  assert re.search(r'^[0-9T:.Z-]+ '+sha+'$',log,re.M)
  validate_gate()
