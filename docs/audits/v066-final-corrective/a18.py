"""From repo root, python3 -B docs/audits/v066-final-corrective/a18.py REF ARCHIVES SEED PROFILE.
Set APK_CLI to the matching extracted dist/cli/index.js. Synthetic fixtures only."""
import concurrent.futures as cf
import argparse,hashlib,json,math,os,random,re,subprocess,sys,tempfile,time
from pathlib import Path
sys.path[:0]=['docs/research/v066-lifecycle/prototypes','docs/research/v066-roadmap/repro']
from fixture import APK,NODE,seed,cli,git,commit,prepare,merge,REGISTER,AUTO,task_text
from qualification_io import historical_proof,artifact_digest,refuse_git_redirects
parser=argparse.ArgumentParser()
ref,n,s,profile=sys.argv[1:]
admitted=profile=="pending-admitted"
if admitted:profile="pending"
offset=0
detail=profile=="history-detail"
if detail:profile="history"
refuse_git_redirects(parser)
n,s=int(n),int(s)
sha=lambda x:hashlib.sha256(x).hexdigest()
hook=str(Path(__file__).resolve().with_name("a18-observe.cjs"))
clock=time.monotonic
stress=profile in ('stress','pending')
count=4 if s%2 else 2
duration={'typical':120,'smoke':15,'stress':30,'pending':30,'idle':30,'history':0,'recovery':0}[profile]
out=dict(ref=ref,archives=n,seed=s,profile=profile,artifact=artifact_digest(APK),revision=git('.', 'rev-parse',ref+'^{commit}'),events=[])
def scrub(msg):
 return msg.replace(str(tmp),'<fixture>').replace(str(Path.cwd()),'<repo>').replace(str(Path.home()),'<home>')[-800:]
def proof(root):
 return sha(json.dumps(historical_proof(cli(root,'task','gate','0001'))).encode())
def archives():
 return {f.name:sha(f.read_bytes()) for f in sorted(receipts.glob('*.json'))}
def finish(task,managed):
 if managed: ws,co=prepare(root,task)
 else:
  co=root
  cli(co,'claim',task,'--owner','owner')
 (co/f'src/{task}.txt').write_text('history\n')
 commit(co,[f'src/{task}.txt'],'change')
 cli(co,'task','verify',task,'--owner','owner')
 cli(co,'done',task,'--owner','owner')
 commit(co,[f'.tasks/{task}-fixture.md'],'completion')
 if managed:
  merge(root,ws)
  return ws['id']
def setup():
 tasks=200 if profile=='history' else 14 if stress else count+1
 seed(root,{f'{i:04}':AUTO for i in range(1,tasks+1)})
 with (root/'.gitignore').open('a') as f:f.write('.apk-workspaces/\n')
 commit(root,['.gitignore'],'sandbox')
 if profile=='history':
  for i in range(100):
   (root/'history.txt').write_text(str(i))
   commit(root,['history.txt'],'synthetic downstream history')
 if n:
  wid=finish('0001',True)
  cli(root,'workspaces','cleanup',wid,'--apply','--json')
  assert len(archives())==1,'cleanup did not produce a preservation receipt'
  head=git(root,'rev-parse','HEAD')
  for i in range(n-1):
   record={'protocol':'apk-lifecycle-preservation-v1','source':{'repositoryId':'repository:'+sha(str(root).encode()),'workspaceId':f'ws-a18-docs-{i}','worktreeId':f'worktree:{1000+i:064x}','taskId':str(1000+i),'branch':f'archive-a18-{i}','registrationHead':head},'files':[]}
   payload=(json.dumps(record,separators=(',',':'))+'\n').encode()
   with os.fdopen(os.open(receipts/(sha(payload)+'.json'),os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),'wb') as f:f.write(payload)
 else:finish('0001',False)
 assert len(archives())==n
 out['proof']=proof(root)
 if stress:
  pending=finish('0014',True)
  for i in range(6,14):live.append(prepare(root,f'{i:04}')[1])
  return pending
 for a in actors.values():cli(root,*REGISTER,'--id',a)
def wait(t):time.sleep(max(0,start+offset+t-clock()))
def timed(cwd,*args,env=None,timeout=45,preload=None):
 t=clock()
 record=dict(cmd=' '.join(args),at=round(t-start,3))
 diagnostic=args[0] in ('status','attention')
 observe=['--require',hook] if diagnostic else ['--require',preload] if preload else []
 if profile!='history':timeout=min(timeout,max(0.001,180-(clock()-start)))
 try:
  p=subprocess.run([NODE,*observe,str(APK),*args],cwd=cwd,env=env,text=True,capture_output=True,timeout=timeout)
 except subprocess.TimeoutExpired:
  record.update(exit=124,reason='timeout',ms=round(1000*(clock()-t)))
  out['events'].append(record)
  return None
 record.update(exit=p.returncode,ms=round(1000*(clock()-t)))
 if diagnostic:
  match=re.search(r'A18-captures=(\d+)',p.stderr)
  record['captures']=int(match[1]) if match else None
  p.stderr=re.sub(r'A18-captures=\d+\n','',p.stderr)
 if p.returncode:record['reason']=scrub(p.stderr+'\n'+p.stdout)
 elif diagnostic:
  data=json.loads(p.stdout)
  signals=data.get('diagnostics',[])+data.get('warnings',[])
  coverage=data.get('coverage',{})
  gates=[]
  for task in data.get('activeTasks',[])+data.get('items',[]):
   gate=task.get('gate',{})
   gates.append(gate.get('status','item'))
   signals+=task.get('diagnostics',[])+gate.get('blockers',[])+task.get('blockers',[])
  if coverage.get('inventoryComplete') is False or coverage.get('omittedActionable',0)>0:signals.append('incomplete task inventory')
  if 'unavailable' in gates:signals.append('gate unavailable')
  errors=[x for x in signals if not x.startswith(('No declared resource registry','active task status truncated at')) and re.search(r'incomplete|unreadable|truncat|conflict|cannot be proven|changed during|task parse warning|inventory warning|workspace status warning|unavailable|invalid |refused|not a regular file|symbolic link|stopped at|safety bound|task status warning|task provenance warning',x,re.I)]
  record['gates']={g:gates.count(g) for g in set(gates)}
  if errors:record['warnings']=scrub(str(errors))
 elif args[:2]==('task','verify'):
  match=re.search(r'^Run: (.+)$',p.stdout,re.M)
  record['verificationRun']=match[1] if match else None
 elif args[:2]==('task','gate'):
  record['proof']=sha(json.dumps(historical_proof(p)).encode()) if 'Evidence set: none' not in p.stdout and 'Gate: pass' in p.stdout else None
 out['events'].append(record)
 return p if not p.returncode else None
def poll(cmd,phase):
 if profile=='history':
  for _ in range(20):timed(root,cmd,'--json')
  return
 for t in range(phase,duration,2):
  if clock()-start-offset>t+1.99:continue
  wait(t)
  timed(root,cmd,'--json')
def writer(task):
 rng=random.Random(s*100+int(task))
 owner=actors[task]
 wait(rng.uniform(0,10 if profile!='smoke' else 1))
 p=timed(root,'workspaces','prepare','--task',task,'--owner',owner,'--json')
 if not p:return
 co=Path(json.loads(p.stdout)['workspace']['worktreePath'])
 attempts[task]=(co,owner)
 for step in ['commit','verify','done']:
  time.sleep(rng.uniform(10,30) if profile!='smoke' else 1)
  if step=='commit':
   (co/f'src/{task}.txt').write_text(f'actor {task}\n')
   commit(co,[f'src/{task}.txt'],'work')
  elif step=='verify':
   if not timed(co,'task','verify',task,'--owner',owner):return
  else:timed(co,'done',task,'--owner',owner)
def recovery_control(pool):
 assert list(actors)==['0002','0003']
 for task,owner in actors.items():
  p=timed(root,'workspaces','prepare','--task',task,'--owner',owner,'--json')
  co=Path(json.loads(p.stdout)['workspace']['worktreePath'])
  attempts[task]=(co,owner)
  (co/f'src/{task}.txt').write_text(f'actor {task}\n')
  commit(co,[f'src/{task}.txt'],'work')
 marker=tmp/'held'
 holder=pool.submit(timed,attempts['0002'][0],'task','verify','0002','--owner',actors['0002'],
                    env=dict(os.environ,FIXTURE_APPEND=str(marker)),preload=str(Path(hook).with_name('a18-recovery.cjs')))
 try:
  while not marker.is_file() and clock()-start<15:time.sleep(.02)
  assert marker.is_file(),'holder failed to reach publication'
  assert not timed(attempts['0003'][0],'task','verify','0003','--owner',actors['0003'])
  assert 'apk-lifecycle-publication.lock' in out['events'][-1]['reason']
 finally:marker.with_suffix('.resume').touch()
 assert holder.result()
 assert timed(attempts['0002'][0],'done','0002','--owner',actors['0002'])
def registrations():
 for i in range(30):
  wait(i)
  timed(live[i%8],*REGISTER,'--id',f'noise-{i}')
def cycles():
 for i in range(2,6):
  task=f'{i:04}'
  if not timed(root,'claim',task,'--owner','owner'):continue
  attempts[task]=(root,'owner')
  (root/f'src/{task}.txt').write_text('stress\n')
  commit(root,[f'src/{task}.txt'],'work')
  if timed(root,'task','verify',task,'--owner','owner'):
   timed(root,'done',task,'--owner','owner')
   if 'State: done' in (root/f'.tasks/{task}-fixture.md').read_text():commit(root,[f'.tasks/{task}-fixture.md'],'terminal')
def inspect(task,co,owner):
 text=(co/f'.tasks/{task}-fixture.md').read_text()
 state=next(l[7:] for l in text.splitlines() if l.startswith('State: '))
 evidence=co/'.agentic/evidence.jsonl'
 rows=[json.loads(l) for l in evidence.read_text().splitlines() if l] if evidence.exists() else []
 ids=[r['id'] for r in rows if r['taskId']==task]
 completed=sum(r['taskId']==task and r['type']=='completion' for r in rows)
 reserved=[r for r in reservations() if r['taskId']==task]
 ack=[r.get('verificationRun') for r in out['events'] if r['cmd'].startswith('task verify '+task+' ') and not r['exit']]
 durable=[r['runId'] for r in rows if r['taskId']==task and r.get('gateEligible') and r.get('result')=='pass']
 return dict(state=state,acknowledged=all(k in durable for k in ack),owner=('Owner: '+owner+'\n') in text,ids=ids,completions=completed,reservations=len(reserved),ownReservation=len(reserved)==1 and reserved[0]['owner']==owner)
def reservations():
 return [json.loads(f.read_text()) for f in (root/'.git/apk-reservations').glob('*.json')]
def run():
 pending=setup()
 if detail:
  data=json.loads(cli(root,'status','--json').stdout)
  out['profile']='history-detail'
  out['projection']=dict(coverage=data.get('coverage'),warnings=data.get('warnings'),tasks=[
    dict(id=t.get('id'),diagnostics=t.get('diagnostics',[])) for t in data.get('activeTasks',[])])
  out['stableProof']=out['proof']==proof(root)
  return
 before=archives()
 out['membership']=sha(json.dumps(before).encode())
 global start,offset
 start=clock()
 with cf.ThreadPoolExecutor(8) as pool:
  jobs=[]
  if profile=='pending':
   wrapper=tmp/'git'
   wrapper.write_text('#!/bin/sh\ncase " $* " in *" worktree remove "*) date +%s >"'+str(tmp/'native')+'"; sleep 60;; esac\nexec /usr/bin/git "$@"\n')
   wrapper.chmod(0o700)
   jobs.append(pool.submit(timed,root,'workspaces','cleanup',pending,'--apply',env=dict(os.environ,PATH=str(tmp)+':'+os.environ['PATH']),timeout=110))
   if admitted:
    out['profile']='pending-admitted'
    while not (tmp/'native').is_file() and clock()-start<30 and not jobs[0].done():time.sleep(.02)
    assert (tmp/'native').is_file(),'native effect never started'
    offset=out['nativeAt']=round(clock()-start,3)
  if profile=='recovery':recovery_control(pool)
  if stress:jobs.extend([pool.submit(registrations),pool.submit(cycles)])
  elif profile in ('typical','smoke'):jobs.extend(pool.submit(writer,t) for t in actors)
  if profile=='history':poll('status',0);poll('attention',0)
  else:jobs.extend([pool.submit(poll,'status',0),pool.submit(poll,'attention',1)])
  for j in jobs:j.result()
 if profile=='pending':out['nativeObserved']=(tmp/'native').is_file()
 out['checks']={}
 for task,(co,owner) in sorted(attempts.items()):
  check=out['checks'][task]=inspect(task,co,owner)
  # Never retry by exit alone. Only resume an uncompleted owned task with a passing fresh gate.
  if check['state']=='doing' and check['owner'] and check['ownReservation'] and check['completions']==0:
   gate=timed(co,'task','gate',task)
   previous=[r for r in out['events'] if r['cmd']==f'task verify {task} --owner {owner}']
   expected=task_text(task,AUTO).replace('State: todo','State: doing').replace('Owner: none','Owner: '+owner)
   content='stress\n' if stress else f'actor {task}\n'
   # Only the known idempotent true fixture after the first process has exited.
   # Do not replay a timed-out process, foreign task or arbitrary verification.
   if (not gate and len(previous)==1 and previous[0]['exit']==1
       and (co/f'.tasks/{task}-fixture.md').read_text()==expected
       and (co/f'src/{task}.txt').read_text()==content and git(co,'show',f'HEAD:src/{task}.txt')==content.strip()):
    check['pureReverification']=True
    if timed(co,'task','verify',task,'--owner',owner):gate=timed(co,'task','gate',task)
   if gate and 'Gate: pass' in gate.stdout and out['events'][-1].get('proof'):
    out.setdefault('recovery',{})[task]=check
    timed(co,'done',task,'--owner',owner)
    check=out['checks'][task]=inspect(task,co,owner)
  if check['state']=='done':
   gate=timed(co,'task','gate',task)
   check['historical']=bool(gate and out['events'][-1].get('proof'))
 out['remainingReservations']=[r['taskId'] for r in reservations() if not r['taskId'].startswith('branch-')]
 out['workspaceBranches']=sum(r['taskId'].startswith('branch-') for r in reservations())
 out['stableMembership']=before.items()<=archives().items() and (profile=='pending' or len(archives())==n)
 out['stableProof']=out['proof']==proof(root)
 out['elapsed']=round(clock()-start,3)
 if profile!='history' and out['elapsed']>180:out['error']='watchdog exceeded'
with tempfile.TemporaryDirectory(dir=Path('tmp/apk').resolve()) as w:
 tmp=Path(w);root=tmp/'repo';receipts=root/'.git/apk-lifecycle-preservation'
 home=tmp/"home";home.mkdir();os.environ["HOME"]=str(home)
 live=[];attempts={};actors={f'{i:04}':f'actor-{i}' for i in range(2,count+2)}
 try:run()
 except subprocess.CalledProcessError as e:out['error']=scrub(str(e.cmd)+' '+e.stderr+' '+e.stdout)
 except Exception as e:out['error']=scrub(repr(e))
 print(json.dumps(out,ensure_ascii=False))
