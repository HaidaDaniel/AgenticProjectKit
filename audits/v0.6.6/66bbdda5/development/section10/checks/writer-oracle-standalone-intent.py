import subprocess, re, json, os, hashlib, shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from fixture import APK,NODE,cli,seed,AUTO,MANUAL,REGISTER,prepare,git,commit,merge
hook=Path(__file__).with_suffix('.cjs').resolve()
def state(where):
    files=[p for path in (where/'.agentic',where/'.tasks',base/'.git/apk-reservations',base/'.git/apk-lifecycle-preservation',base/'.git/apk-lifecycle-removal.json') for p in ([path] if path.is_file() else path.rglob('*')) if p.is_file() and '.lock' not in p.name and '.tmp' not in p.name]
    return {str(p.relative_to(base)):hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
def run(label,argv,where,expect,marker=True,seal=False):
    sibling=base if where!=base else other
    events=[]
    mark=base/'.git/apk-lifecycle-writer'
    original=mark.read_bytes()
    for mode in ['replace','interrupt']+(['marker'] if marker else [])+(['seal'] if seal else [])+['sibling']:
        if mode=='marker':mark.write_text('future writer version\n')
        if mode=='seal':
            intent=base/'.git/apk-lifecycle-removal.json'
            assert not intent.exists()
            intent.write_text(json.dumps(plan))
            intent.chmod(0o600)
        initial=state(where)
        parked=tmp/'parked'
        trace=tmp/'trace'
        trace.write_bytes(b'')
        env=dict(os.environ,ROOT=str(where),PARK=str(parked),MODE=mode,SIB=str(sibling),TRACE=str(trace),OTHER='other-'+str(len(log)))
        result=subprocess.run([NODE,'--require',str(hook),str(APK),*argv],cwd=where,env=env,text=True,capture_output=True,timeout=60)
        code=result.returncode
        final=state(where)
        changed=[p for p in set(initial)|set(final) if initial.get(p)!=final.get(p)]
        records=[json.loads(line) for line in trace.read_text().splitlines()]
        if parked.exists():
            shutil.rmtree(where)
            parked.rename(where)
        if mode=='marker':mark.write_bytes(original)
        if mode=='seal':intent.unlink()
        detail=(result.stderr or result.stdout)
        if mode!='sibling':
            required=dict(replace='Checkout generation changed',interrupt='fixture interrupted',marker='Unsupported lifecycle writer protocol',seal='lifecycle writes here are fenced')[mode]
            assert code and required in detail and not changed,(label,mode,code,changed,detail,records)
        else:
            assert {'sibling':'published'} in records,(label,detail,records)
            retried=False
            if code and 'changed' in detail.lower() and not changed:
                retried=True
                result=cli(where,*argv,check=False)
                final=state(where)
                changed=[p for p in set(initial)|set(final) if initial.get(p)!=final.get(p)]
            assert not result.returncode and all(any(x in f for f in changed) for x in expect),(label,mode,changed,result.stdout[-500:],result.stderr,records)
        events.append(dict(mode=mode,exit=code,events=records,changes=sorted(changed),**({'retry':retried} if mode=='sibling' else {'refusal':required})))
    log.append(dict(entry=label,results=events))
    print(json.dumps(log[-1]),flush=True)
    return result
log=[]
with TemporaryDirectory(prefix='apk-0383-boundaries-') as d:
    tmp=Path(d)
    base=tmp/'repo'
    seed(base,{'0001':AUTO+'\n'+MANUAL.replace('true','false'),'0002':AUTO,'0003':AUTO})
    (base/'.gitignore').write_text('.agentic/*\n!.agentic/config.json\n.apk-workspaces/\n')
    commit(base,['.gitignore'],'ignore workspace')
    cli(base,*REGISTER,'--id','reviewer','--developer','review-team')
    other=tmp/'independent'
    git(base,'worktree','add','--quiet','--detach',str(other),'HEAD')
    run('prepare',('workspaces','prepare','--task','0001','--owner','owner','--json'),base,['workspaces/'])
    record=json.loads(next((base/'.agentic/workspaces').glob('ws-*.json')).read_text())
    target=Path(record['worktreePath'])
    info=target.stat()
    (target/'src/0001.txt').write_text('synthetic change\n')
    commit(target,['src/0001.txt'],'change')
    plan=dict(version=1, workspaceId=record['id'],worktreePath=str(target),binding=hashlib.sha256(json.dumps(record,separators=(',',':')).encode()).hexdigest(),generation=f'{info.st_dev}:{info.st_ino}',head=git(target,'rev-parse','HEAD'),phase='sealed',receipt=None,nativeStarted=False)
    def check(name,cmd,expected):
        return run(name,cmd.split(),target,expected,seal=True)
    if not os.getenv('SECOND'):
        check('register','agent register --id another --platform generic --model fixture',['agents/','runs/'])
        (target/'.agentic/agents.jsonl').write_text('{"id":"legacy","platform":"codex","model":"fixture"}\n')
        (target/'.agentic/runs.jsonl').write_text('{"time":"2026-12-01T00:00:00Z","event":"claim","task":"0001","agent":"legacy","platform":"codex","model":"fixture","outcome":"ok"}\n')
        check('migrate','agent migrate-logs --remove-legacy',['agents/','runs/','agents.jsonl','runs.jsonl'])
        check('epoch','task epoch 0001 --owner owner --reason fixture',['task-baselines'])
        check('verify','task verify 0001 --owner owner',['verification-runs','evidence','runs/'])
        check('manual','task verify 0001 --record --owner owner --check manual --result pass --evidence AGENTS.md',['evidence','runs/'])
        rr=check('review prepare','review 0001 --reviewer reviewer --prompt',['reviews/'])
        rev=re.search('Review run: (.*)',rr.stdout)[1]
        check('review result',f'review 0001 --reviewer reviewer --review-run {rev} --result pass',['evidence','runs/'])
        wr=check('work','work 0001 --owner owner --target codex --role implement --json',['activation.json','runs/'])
        runid=json.loads(wr.stdout)['runId']
        check('worker result',f'work result 0001 --owner owner --run-id {runid} --role implement --status completed',['evidence','runs/'])
        check('decision','task decision 0001 --actor fixture-operator --result changes-required --reason fixture --owner owner',['evidence','runs/'])
    run('preserve',('workspaces','preserve',record['id'],'--apply'),base,['apk-lifecycle-preservation/'])
    check('recover','task recover 0001 --from-owner owner --actor fixture-operator --reason fixture --apply',['task-recoveries','.tasks/'])
    check('reconcile','task reconcile 0001 --base HEAD~1 --head HEAD --actor fixture-operator --reason fixture --operator-confirm --apply',['task-reconciliations'])
    check('claim','claim 0002 --owner owner',['task-baselines','.tasks/','runs/','apk-reservations/'])

    # Independent terminal checkout for native seal and settlement.
    clean,terminal=prepare(base,'0003')
    (terminal/'src/0003.txt').write_text('terminal\n')
    commit(terminal,['src/0003.txt'],'terminal')
    cli(terminal,'task','verify','0003','--owner','owner')
    cli(terminal,'done','0003','--owner','owner')
    commit(terminal,['.tasks/0003-fixture.md'],'done')
    merge(base,clean)
    run('cleanup',('workspaces','cleanup',clean['id'],'--apply'),base,['workspaces/','apk-lifecycle-preservation/'])
    assert not terminal.exists() and not (base/'.git/apk-lifecycle-removal.json').exists()
