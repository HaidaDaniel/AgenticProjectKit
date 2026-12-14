import pathlib,subprocess,tempfile,re,json,sys
r,n=sys.argv[1:3]
cli=[n,str(pathlib.Path(r).resolve()/'dist/cli/index.js')]
base='# Task @ID@ - Package contents\n\nState: todo\nOwner: none\nMode: mvp\nLane: implementation\nScope: docs\nRisk: low\nParallel: false\nDepends on: none\nTags: none\n\n## Goal\n\nVerify package.\n\n## Context files\n\n- AGENTS.md\n\n## Files allowed to edit\n\n- docs/**\n\n## Files forbidden to edit\n\n- package.json\n\n## Steps\n\n1. Verify package.\n\n## Acceptance criteria\n\n- Deliver ordinary docs.\n\n## Verification commands\n\n- node --version\n\n## Documentation updates\n\n- docs/progress.md\n\n## Notes\n\n- None.\n'
def cmd(a,d):return subprocess.run(a,cwd=d,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
def ok(a,d):
 p=cmd(a,d)
 assert p.returncode==0,(a,p.returncode,p.stderr[:500])
 return p.stdout
rows=[]
for dim,length in [('task-id',120),('task-id',121),('resource-id',160),('resource-id',161),('target',6),('target',9),('title',320),('title',321),('allowed-files',1024),('allowed-files',1025),('forbidden-files',1024),('forbidden-files',1025),('criteria',1024),('criteria',1025),('verification',1024),('verification',1025),('context-count',10),('context-count',70),('context-path',320),('context-path',321),('material',99999),('material',100000),('material',100001)]:
 with tempfile.TemporaryDirectory(prefix='benign-boundary-',dir=pathlib.Path(tempfile.gettempdir())) as x:
  d=pathlib.Path(x)
  ok(['git','init','-q'],x)
  ok(['git','config','user.name','Audit Fixture'],x)
  ok(['git','config','user.email','audit@example.invalid'],x)
  i='t'+'1'*(length-1) if dim=='task-id' else '0001'
  target='claude' if dim!='target' or length==6 else 'no-target'
  (d/'.tasks').mkdir();(d/'.agentic').mkdir()
  file=d/'.tasks'/(i+'-task.md')
  text=base.replace('@ID@',i)
  if dim=='title': text=text.replace('Package contents','T'*length,1)
  if dim=='allowed-files': text=text.replace('- docs/**','\n'.join(f'- docs/allowed-{j:04}.md' for j in range(length)),1)
  if dim=='forbidden-files': text=text.replace('- package.json','\n'.join(f'- src/excluded-{j:04}.ts' for j in range(length)),1)
  if dim=='criteria': text=text.replace('- Deliver ordinary docs.','\n'.join(f'- Review check {j:04}.' for j in range(length)),1)
  if dim=='verification': text=text.replace('- node --version','\n'.join(f'- node --version # Check {j:04}' for j in range(length)),1)
  if dim=='context-count': text=text.replace('- AGENTS.md','\n'.join(f'- docs/help-{j:04}.md' for j in range(length)),1)
  if dim=='context-path':
   prefix='docs/'+'a'*160+'/'
   text=text.replace('- AGENTS.md','- '+prefix+'b'*(length-len(prefix)-3)+'.md',1)
  material=None
  if dim=='material':
   code="import {parseTaskMarkdown,taskContractSnapshot} from "+json.dumps((pathlib.Path(r).resolve()/'dist/core/tasks/index.js').as_uri())+"; import {readFileSync} from 'node:fs'; console.log(taskContractSnapshot(parseTaskMarkdown(readFileSync(0,'utf8'))).length)"
   def measure(t): return int(subprocess.check_output([n,'--input-type=module','-e',code],input=t,text=True))
   before=measure(text)
   text=text.replace('Verify package.','Verify package.\n'+'я'*(length-before-1),1)
   material=measure(text);assert material==length,(material,length)
  file.write_text(text)
  args=[]
  if dim=='resource-id':
   w='r'+'1'*(length-1)
   config={'projectName':'audit','defaultMode':'mvp','docsDirectory':'docs','taskDirectory':'.tasks','resources':{'models':[{'id':'model-a','roles':['implement']}],'harnesses':[{'id':'harness-a'}],'workers':[{'id':w,'modelId':'model-a','harnessId':'harness-a','location':'local','billingMode':'free','costClass':'local-free','availability':'available','capacity':1,'capabilities':{'roles':['implement']}}]}}
   (d/'.agentic'/'config.json').write_text(json.dumps(config));args=['--resource',w]
  ok(['git','add','--all'],x);ok(['git','commit','-qm','Initialize disposable fixture'],x)
  ok(cli+['agent','register','--id','audit-fixture','--platform','codex','--model','fixture'],x)
  p=cmd(cli+['work',i,'--owner','audit-fixture','--target',target,'--role','implement','--json','--level',('3' if dim.startswith('context') else '1')]+args,x)
  rows.append({'dimension':dim,'length':length,'materialUTF16':material,'workExit':p.returncode,'state':re.search('^State: (.*)$',file.read_text(),re.M)[1],'activationCount':len(list((d/'.agentic').rglob('activation.json'))),'error':p.stderr.strip()[:500]})
print(json.dumps(rows,indent=2))
