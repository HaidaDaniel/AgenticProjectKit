import os, json, subprocess, tempfile, sys
from pathlib import Path
from fixture import seed, cli, APK,NODE,REGISTER,git
hook=r"""
const f=require('node:fs/promises'),s=require('node:fs'), e=process.env;
const write=f.writeFile,rename=f.rename,read=f.readFile,link=f.link;
let claimed=false;
const fail=()=>{s.writeFileSync(e.HIT,e.MODE);throw Error('synthetic '+e.MODE+' failure')};
const open=f.open,unlink=f.unlink;
f.open=async function(p,...args){
 if(!String(p).includes('/activation.json.')) return open(p,...args);
 if(e.MODE==='activation')fail();
 const fd=await open(p,...args);
 const write=fd.writeFile.bind(fd);
 if(e.MODE==='partial')fd.writeFile=async()=>{await write('{"protocol":');fail()};
 if(e.MODE==='sync')fd.sync=async()=>fail();
 return fd;
};
f.unlink=async function(p,...args){
 if(e.MODE==='cleanup'&&String(p).includes('/activation.json.'))fail();
 return unlink(p,...args);
};
f.writeFile=async function(p,content,...args){
 if(e.MODE==='claim-log'&&String(p).includes('/runs/')&&String(content).includes('"claim"'))fail();
 if(e.MODE==='work-log'&&String(p).includes('/runs/')&&String(content).includes('"worker package '))fail();
 if(String(p).includes('activation.json')){
  if(e.MODE==='partial'){await write(p,'{"protocol":',...args);fail()}
  if(e.MODE==='activation')fail();
  if(e.MODE==='lost'&&String(p).endsWith('/activation.json')){await write(p,content,...args);fail()}
 }
 const result=await write(p,content,...args);
 if(String(p).includes('/runs/')&&String(content).includes('"claim"'))claimed=true;
 return result;
};
f.readFile=async function(p,...args){
 if(e.MODE==='binding' && claimed && String(p).endsWith('.md'))fail();
 return read(p,...args);
};
f.rename=async function(from,to,...args){
 if(e.MODE==='publication'&&String(to).includes('/sessions/work/'))fail();
 return rename(from,to,...args);
};
f.link=async function(from,to,...args){
 if(String(to).endsWith('/activation.json')){
  if(e.MODE==='link')fail();
  if(e.MODE==='lost'){await link(from,to,...args);fail()}
 }
 return link(from,to,...args)
};
require('node:module').syncBuiltinESMExports();
"""
for mode in sys.argv[1:]:
 with tempfile.TemporaryDirectory(prefix='apk-0384-') as name:
    tmp=Path(name);repo=tmp/'fixture';seed(repo)
    script=tmp/'failure.cjs';script.write_text(hook)
    hit=tmp/'hit'
    args=('work','0001','--owner','owner','--target','codex','--role','implement','--json')
    cmd=subprocess.run([NODE,'--require',str(script),str(APK),*args],cwd=repo,env=dict(os.environ,HIT=str(hit),MODE=mode),capture_output=True,text=True,timeout=60)
    def state():
        sessions=repo/'.agentic/sessions/work/0001'
        activated=list(sessions.glob('*/activation.json'))
        return dict(claimed='State: doing' in next((repo/'.tasks').glob('0001-*.md')).read_text(),baselines=len((repo/'.agentic/task-baselines.jsonl').read_text().splitlines()),active=sum(1 for a in activated if json.loads(a.read_text())['packageHash']==json.loads((a.parent/'metadata.json').read_text())['packageHash']),markers=len(activated))
    record=dict(mode=mode,injected=hit.exists(),failed=cmd.returncode,error=cmd.stderr[:450],initial=state())
    for key in ('retry','repeat'):
        r=cli(repo,*args,check=False)
        record[key]=dict(exit=r.returncode,error=r.stderr[:300],**state())
    print(json.dumps(record),flush=True)
