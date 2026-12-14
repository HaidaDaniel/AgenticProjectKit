from pathlib import Path
from tempfile import TemporaryDirectory
from fixture import seed,cli,invoke,NODE,APK
import json
with TemporaryDirectory(prefix="apk-0383-shard-") as temp:
    d=Path(temp)
    base=d/'repo'
    seed(base)
    old=base/'.agentic/agents.jsonl'
    old.write_text('{"id":"legacy","platform":"generic","model":"fixture"}\n')
    cli(base,'agent','migrate-logs')
    hook=d/'change.cjs'
    hook.write_text("""
const f=require('node:fs/promises'),read=f.readFile;
f.readFile=async (path,...args)=>{
 const result=await read(path,...args);
 if(String(path).endsWith('/agents/legacy.json'))await f.appendFile(path,' ');
 return result;
};
require('node:module').syncBuiltinESMExports();
""")
    result=invoke(base,NODE,'--require',str(hook),str(APK),'agent','migrate-logs','--remove-legacy',check=False)
    assert result.returncode and 'Agent shard changed' in result.stderr and old.exists(),result.stderr
    retry=cli(base,'agent','migrate-logs','--remove-legacy')
    assert not old.exists()
    print(json.dumps(dict(diagnostic=result.stderr.strip(),exit=result.returncode,retry=retry.returncode,legacyRetiredAfterRetry=True)))
