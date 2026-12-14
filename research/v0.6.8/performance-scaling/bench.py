import os, pathlib, tempfile, subprocess, time, json, statistics, concurrent.futures, sys
SRC=pathlib.Path(sys.argv[1]).resolve()
root=pathlib.Path(tempfile.mkdtemp(prefix='r09-fixture-',dir='/tmp'))
repo=root/'repo';repo.mkdir()
trace=root/'trace'
def g(*a):return subprocess.run(['git','-C',str(repo),*a],check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True).stdout
g('init','-b','main');g('config','user.name','Benchmark fixture');g('config','user.email','benchmark@example.invalid')
(repo/'readme.md').write_text('# Fixture\n');g('add','readme.md');g('commit','-qm','synthetic base')
commands={'status':['status','--detail'],'attention':['attention','--json'],'workers':['workers','--json']}
env=dict(os.environ);env.pop('GIT_TRACE2_EVENT',None)
def measure(args,extra=None):
 t=time.perf_counter()
 p=subprocess.run(['node',str(SRC/'dist/cli/index.js'),*args],cwd=repo,env=extra or env,capture_output=True,text=True,timeout=45)
 return (round((time.perf_counter()-t)*1000,1),p.returncode,p.stdout,p.stderr)
for n in [1,8,16,32]:
 registered=len([l for l in g('worktree','list','--porcelain').splitlines() if l.startswith('worktree ')])
 for i in range(registered,n):g('worktree','add','--detach',str(root/f'w{i}'),'HEAD')
 for name,args in commands.items():
  measure(args)
  ms=[measure(args) for _ in range(5)]
  print(json.dumps({'registrations':n,'command':name,'ms':[r[0] for r in ms],'median_ms':statistics.median(r[0] for r in ms),'exits':[r[1] for r in ms],'stderr':ms[0][3][:200]}),flush=True)
 if n in (8,32):
  for jobs in (1,2,4):
   z=time.perf_counter()
   with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as e:
    rr=list(e.map(measure,[commands['status']]*jobs))
   print(json.dumps({'registrations':n,'parallel_readers':jobs,'batch_ms':round((time.perf_counter()-z)*1000,1),'per_cmd_ms':[r[0] for r in rr],'exits':[r[1] for r in rr]}),flush=True)
print(json.dumps({'clean':g('status','--porcelain')==''}),flush=True)
