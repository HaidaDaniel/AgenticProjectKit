import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const entry=pathToFileURL(resolve(process.argv[2]||'dist/core/tasks/index.js')).href;
registerHooks({load(url,c,next){
 const out=next(url,c);
 if(url!==entry)return out;
 const source=out.source.toString().replace('const provenPathCount =', 'console.log(JSON.stringify({historical:Boolean(historical),commits:dagCommits.length,proofs:proven.length,paths:proven.flatMap(p=>p.files).length,unproven:dagCommits.filter(c=>c.parents.length===1&&c.files.length&&!proofByCommit.has(c.sha)).map(c=>[c.sha,c.files[0]])})); const provenPathCount =');
 return {...out, source:source+'\nexport {proveMergedEpochPredecessor,resolveTaskBaselineLineage};'};
}});
const apk=await import(entry);
const root=process.cwd(), records=await apk.readTaskBaselineHistory(root,'0361'), last=records.at(-1);
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const task=apk.parseTaskMarkdown(readFileSync(last.taskFile,'utf8'));
console.log(head,last.baselineId,last.owner);
try {console.log(await apk.proveMergedEpochPredecessor(root,last,records,head,[],task))}catch(e){console.log(e.message)}
const live=await apk.resolveTaskBaselineLineage(root,last,[last]);
console.log(live.lineageStatus,live.lineageDiagnostic);
