"""Fetch public GitHub metadata for a specific Quality attempt and exact head job."""
import json,sys,subprocess
from datetime import datetime,timezone
from pathlib import Path
repo='HaidaDaniel/AgenticProjectKit'
base='https://api.github.com/repos/'+repo+'/actions/'
sha='51019449393cf337a1e673926853df79176ae186'
def fetch(path,fields):
 data=json.loads(subprocess.check_output(['curl','-qfsSL','--retry','2','--max-time','45','-H','Cache-Control: no-cache',base+path]))
 return {k:data[k] for k in fields.split()}
def get(run,attempt,job):
 r=fetch(f'runs/{run}/attempts/{attempt}','id run_number run_attempt name path event head_branch head_sha status conclusion html_url run_started_at updated_at')
 j=fetch(f'jobs/{job}','id html_url run_id run_attempt head_sha name status conclusion started_at completed_at steps')
 assert r['id']==j['run_id']==run and r['run_attempt']==j['run_attempt']==attempt
 assert r['name']=='Quality' and r['event']=='pull_request' and r['head_branch']=='release/v0.6.6'
 assert j['name']=='Exact release candidate Quality' and j['id']==job
 assert j['head_sha']==r['head_sha']==sha
 return {'fetched':datetime.now(timezone.utc).isoformat(),'run':r,'job':j}
if __name__=='__main__':
 print(json.dumps(get(*map(int,sys.argv[1:])),indent=2))
