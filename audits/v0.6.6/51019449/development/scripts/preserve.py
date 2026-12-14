from fixture import cli,git,seed,prepare,commit,merge
from qualification_io import historical_proof,artifact_digest
import tempfile,os,hashlib,json
from pathlib import Path
with tempfile.TemporaryDirectory() as d:
 root=Path(d)/'main'
 seed(root)
 ws,wt=prepare(root)
 (wt/'src/0001.txt').write_text('candidate\n')
 commit(wt,['src/0001.txt'],'candidate')
 cli(wt,'task','verify','0001','--owner','owner')
 cli(wt,'done','0001','--owner','owner')
 commit(wt,['.tasks/0001-fixture.md'],'done')
 merge(root,ws)
 sibling=root.parent/'sibling'
 git(root,'worktree','add','--quiet','--detach',str(sibling),'HEAD')
 (sibling/'user').write_text('preserve')
 def gate():return historical_proof(cli(root,'task','gate','0001'))
 before=gate()
 content=(wt/'.agentic/evidence.jsonl').read_bytes()
 print('before',before,hashlib.sha256(content).hexdigest(),flush=True)
 print(cli(root,'workspaces','list').stdout,flush=True)
 print(cli(root,'workspaces','cleanup',ws['id']).stdout,flush=True)
 result=cli(root,'workspaces','cleanup',ws['id'],'--apply')
 print(result.stdout,flush=True)
 assert not wt.exists() and (sibling/'user').read_text()=='preserve'
 receipt,=(root/'.git/apk-lifecycle-preservation').glob('*.json')
 assert receipt.stem==hashlib.sha256(receipt.read_bytes()).hexdigest()
 assert any(e['content'].encode()==content and e['path'].endswith('evidence.jsonl') for e in json.loads(receipt.read_text())['files'])
 after=gate()
 assert before==after
 print('after',after,receipt.stem,'same evidence, sibling intact')
