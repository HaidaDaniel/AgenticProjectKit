import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
const {taskContractHash,parseTaskMarkdown}=await import(pathToFileURL(resolve('dist/core/tasks/index.js')))
const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{encoding:'utf8',maxBuffer:16<<20}).trimEnd()
const id=r=>git('rev-parse','--verify',r+'^{commit}')
const paths=(a,b)=>git('diff','--no-renames','--name-only',a,b).split('\n').filter(Boolean)
const digest=x=>createHash('sha256').update(x).digest('hex')
const release='51019449393cf337a1e673926853df79176ae186'
const frozen='66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9'
const base=id('4a6deea7'), approved=id('40df2046'), handoff=id('1ba5bf1'), integration=id('cb6bec25'), joined=id('0aaf1bbc')
const predecessor=git('ls-tree','--name-only',release,'.tasks/').split('\n').find(x=>x.startsWith('.tasks/0361-'))
const newCard=git('ls-tree','--name-only',release,'.tasks/').split('\n').find(x=>x.startsWith('.tasks/0388-'))
const card=(rev,path=predecessor)=>parseTaskMarkdown(git('show',rev+':'+path))
const list=git('rev-list','--topo-order','--reverse',frozen+'..'+release).split('\n')
const nodes=list.map(sha=>({sha,tree:git('rev-parse',sha+'^{tree}'),parents:git('show','-s','--format=%P',sha).split(' ').map(parent=>({parent,paths:paths(parent,sha)}))}))
assert.deepEqual([...list].sort(),['29b14b0','40df204','cb6bec2','1ba5bf1','3ce5d6a','3bf92ff','2562db5','479f4ec','0aaf1bb','4a6deea','5101944'].map(id).sort())
for(const n of nodes)assert.equal(n.parents.length,[joined,integration].includes(n.sha)?2:1)
for(const [merge,a,b] of [[integration,approved,frozen],[joined,id('479f4ec'),handoff]]){
 assert.deepEqual(nodes.find(n=>n.sha===merge).parents.map(p=>p.parent),[a,b])
 assert.equal(git('merge-tree','--write-tree',a,b),git('rev-parse',merge+'^{tree}'))
}
for(const [a,b] of [['8cb22ee','29b14b0'],['29b14b0',approved],[frozen,integration],[integration,handoff],['479f4ec',joined]])assert.deepEqual(paths(a,b),[predecessor])
assert.equal(git('show',approved+':'+predecessor),git('show',integration+':'+predecessor))
assert.equal(git('show',handoff+':'+predecessor),git('show',release+':'+predecessor))
assert.equal(card(release).state,'blocked')
const pin=taskContractHash(card(approved))
assert.equal(pin,'642b99414699c0d3871f50d2d43130777818363449fddff9710e336ff1cd7a7f')
assert.equal(taskContractHash(card(release)),pin)
assert.equal(taskContractHash(card('29b14b0')),'0246259ec7338378247f702cda7bc20f61d9c32adfeea967e69065c2da313218')
for(const [rev,tree] of Object.entries({'3ce5d6a':'cdd987cd18381ffce8b9dd5c0bb06ce94d8a0c6e','3bf92ff':'fc0d2e79d870e79c6d228212c471d2ccb3c29efd','2562db5':'e0256cba176740d536cdff506d1ca2415f3c1daf','479f4ec':'af7484422df199bd44cb414e05d1d27dd7dac376'}))assert.equal(git('rev-parse',rev+'^{tree}'),tree)
const successor=card(release,newCard)
assert.deepEqual(successor.dependsOn,[...card(approved).dependsOn,'0387'])
for(const k of ['steps','acceptanceCriteria','requiredEvidence','invariants','correctnessAssumptions','reviewQuestions','counterexampleSearches','verification'])for(const v of card(approved)[k])assert(successor[k].some(x=>JSON.stringify(x)===JSON.stringify(v)),k)
assert.equal(taskContractHash(card(base,newCard)),taskContractHash(successor))
assert.deepEqual(paths(joined,base),[newCard,'docs/progress.md'])
assert.deepEqual(paths(base,release),successor.allowedFiles.slice().sort())
assert.deepEqual(paths('2562db5',release),[...successor.allowedFiles,predecessor,git('ls-tree','--name-only',release,'.tasks/').split('\n').find(x=>x.startsWith('.tasks/0387-'))].sort())
assert.equal(git('show','2562db5:package.json').replace('"version": "0.6.5"','"version": "0.6.6"'),git('show',release+':package.json'))
const tree=git('rev-parse',release+'^{tree}')
assert.equal(tree,'75f3c78b8488d06377386141f00f47592afd1e7d')
const facts={release,tree,frozen,predecessor,approvedPin:pin,successorPin:taskContractHash(successor),newCard,base,dependencyCount:successor.dependsOn.length,nodes}
if(process.argv.includes('--authority')){
 const prior=read('../v066-0361-amendment/.agentic/task-baselines.jsonl','utf8').trimEnd().split('\n')
 const old=prior.map(x=>JSON.parse(x))
 assert.deepEqual(old.map(x=>x.phase),['claim','epoch','epoch','block'])
 assert.equal(digest(prior.slice(0,3).join('\n')+'\n'),'99bf4a25d6d78296dcf810ebb02163a00dd83cc67229680e1afc51791fe1d61f')
 assert.equal(old[3].headSha,integration)
 assert.equal(digest(read('../v066-0361-amendment/.agentic/evidence.jsonl')),'1803eb1a84ece4c69a48c3822ee6420fe8fb49cc51a789e1a24b7dbba63cb19e')
 const [claim]=read('.agentic/task-baselines.jsonl','utf8').trim().split('\n').map(x=>JSON.parse(x))
 assert.equal(claim.headSha,base)
 assert.equal(claim.taskContractHash,taskContractHash(successor))
 assert.equal(claim.owner,successor.owner)
 assert(old.every(x=>x.owner===claim.owner))
 assert.deepEqual(Object.keys(claim.dirtyFiles),[newCard])
 const completion=read('../v066-0387-attribution/.agentic/evidence.jsonl','utf8').trimEnd().split('\n').filter(x=>JSON.parse(x).type==='completion')
 assert.deepEqual(completion.map(digest),['99d123b6b09239ca348191ad2c53beb330fe960be493df0e0a47b7a7883b76cf'])
 assert.equal(JSON.parse(completion[0]).subject.headSha,id('2562db5'))
 facts.authority={owner:claim.owner,successorBaseline:claim.baselineId,initialDirtyPaths:Object.keys(claim.dirtyFiles),predecessorLineHashes:prior.map(digest),approvalDigests:old.slice(1,3).map(x=>x.contractAmendment.approvalDigest),completion0387:digest(completion[0])}
}
console.log(JSON.stringify(facts,null,2))
