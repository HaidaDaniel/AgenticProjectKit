from pathlib import Path
import subprocess as sp, json, tempfile
wf=Path('.github/workflows/quality.yml')
old=sp.check_output(['git','show','3e642ed:'+str(wf)],text=True)
rows=[]
for label,yml in [('3e642ed',old),('0385',wf.read_text())]:
 for case in ['clean','modified','staged','missing','untracked','ignored','fail-short','fail-porcelain']:
  with tempfile.TemporaryDirectory(dir='tmp/apk') as t:
   root=Path(t)
   def git(*args):sp.run(['git',*args],cwd=t,check=True,capture_output=True)
   git('init','-q')
   (root/'dist').mkdir()
   target=root/'dist/cli.js'
   target.write_text('initial\n')
   (root/'.gitignore').write_text('/dist/ignored\n')
   git('add','dist','.gitignore')
   git('-c','user.name=Fixture','-c','user.email=f@example.invalid','commit','-qm','initial')
   if case in ['modified','staged']:target.write_text('modified\n')
   if case=='staged':git('add','dist')
   if case=='missing':target.unlink()
   if case in ['ignored','untracked']:(root/'dist'/case).write_text('drift')
   for step in ['Verify committed dist is current','Reject tracked drift from checks']:
    script=yml.split('- name: '+step+'\n')[1].split('run: |\n')[1].split('\n\n')[0]
    if case=='fail-short' and step.startswith('Verify'): continue
    if case.startswith('fail-'):script='git() { if [[ $1 == status && $2 == --'+case[5:]+' ]]; then echo injected >&2; return 73; fi; command git "$@"; }\n'+script
    run=sp.run(['bash','-eo','pipefail','-c',script],text=True,cwd=t,capture_output=True)
    rows.append(dict(build=label,case=case,step=step,exit=run.returncode,stderr=run.stderr.strip(),stdout=run.stdout.strip()))
    assert (run.returncode==0)==(case=='clean' or (label=='3e642ed' and case.startswith('fail-'))),rows[-1]
    if case.startswith('fail-'): assert 'injected' in run.stderr
print(json.dumps(rows,indent=2))
