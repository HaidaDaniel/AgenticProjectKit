#!/usr/bin/env node
// Usage: node architecture-metrics.cjs /path/to/exact/clone > architecture-metrics.json
// Requires TypeScript from the frozen subject's lockfile; never checks out another ref.
const {execFileSync}=require('node:child_process');
const {posix,resolve}=require('node:path');
const repo=resolve(process.argv[2]||process.cwd());
const ts=require(require.resolve('typescript',{paths:[repo]}));
const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',maxBuffer:64<<20});
const refs=process.argv.slice(3);
const list=(s)=>s.split('\0').filter(Boolean);
const lines=(s)=>s ? s.replace(/\r?\n$/,'').split(/\r?\n/).length:0;
const key=['tasks/index','tasks/workflow','tasks/evidence','tasks/diagnostics','tasks/verification-runs','workspaces/index','work/index','work/session','agents/index','repository/lifecycle-publication','repository/lifecycle-authority','repository/lifecycle-removal','repository/lifecycle-preservation'];
function stats(edges) {
 let ix=0;const index=new Map(),low=new Map(),on=new Set(),stack=[],C=[];
 function walk(n) {
  index.set(n,ix);low.set(n,ix++);on.add(n);stack.push(n);
  for(const e of edges.get(n)){
   if(!index.has(e)){walk(e);low.set(n,Math.min(low.get(n),low.get(e)));}
   else if(on.has(e))low.set(n,Math.min(low.get(n),index.get(e)));
  }
  if(low.get(n)===index.get(n)){const c=[];let x;do{x=stack.pop();on.delete(x);c.push(x);}while(x!==n);if(c.length>1||edges.get(n).has(n))C.push(c.sort());}
 }
 for(const n of edges.keys()) if(!index.has(n)) walk(n);
 const fan={};for(const x of key){const k='src/core/'+x+'.ts';if(edges.has(k))fan[x]=[Array.from(edges.values()).filter(e=>e.has(k)).length,edges.get(k).size];}
 C.sort((a,b)=>b.length-a.length||a[0].localeCompare(b[0]));
 return {modules:edges.size,edges:[...edges.values()].reduce((s,x)=>s+x.size,0),cyclicSccs:C.length,largest:C[0]?.length??0,fan,components:C};
}
const result=refs.map(ref=>{
 const sha=git('rev-parse',ref+'^{commit}').trim();
 const paths=list(git('ls-tree','-rz','--name-only',sha));
 const src=paths.filter(p=>/^src\/.*\.ts$/.test(p));
 const tests=paths.filter(p=>/^src\/.*\.test\.ts$|^scripts\/.*\.test\.mjs$/.test(p));const prod=src.filter(p=>!tests.includes(p));
 const get=p=>git('show',sha+':'+p);
 const staticGraph=new Map(prod.map(p=>[p,new Set()]));
 const fullGraph=new Map(prod.map(p=>[p,new Set()]));
 const body=new Map([...prod,...tests].map(p=>[p,get(p)]));
 for(const p of prod) {
  const js=ts.transpileModule(body.get(p),{fileName:p,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext,esModuleInterop:true}}).outputText;
  const sf=ts.createSourceFile(p+'.js',js,ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);
  function add(spec,dynamic){if(!spec?.startsWith('.'))return;const base=posix.normalize(posix.join(posix.dirname(p),spec)).replace(/\.js$/,'.ts');
   const target=[base,base+'.ts',base+'/index.ts'].find(t=>staticGraph.has(t));if(!target)return;
   fullGraph.get(p).add(target);if(!dynamic)staticGraph.get(p).add(target);
  }
  function visit(n) {
   if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)) add(n.moduleSpecifier.text,false);
   if(ts.isCallExpression(n)&&n.arguments.length&&ts.isStringLiteral(n.arguments[0])){
    if(n.expression.kind===ts.SyntaxKind.ImportKeyword) add(n.arguments[0].text,true);
    if(ts.isIdentifier(n.expression)&&n.expression.text==='require') add(n.arguments[0].text,false);
   }
   ts.forEachChild(n,visit);
  }
  visit(sf);
 }
 const total=(ps)=>ps.reduce((s,p)=>s+lines(body.get(p)),0);
 return {ref,sha,prodFiles:prod.length,prodLoc:total(prod),srcTestFiles:tests.filter(p=>p.startsWith('src/')).length,srcTestLoc:total(tests.filter(p=>p.startsWith('src/'))),scriptTestFiles:tests.filter(p=>p.startsWith('scripts/')).length,scriptTestLoc:total(tests.filter(p=>p.startsWith('scripts/'))),taskIndexLoc:lines(body.get('src/core/tasks/index.ts')),workspaceIndexLoc:lines(body.get('src/core/workspaces/index.ts')),workspaceDirLoc:total(prod.filter(p=>p.startsWith('src/core/workspaces/'))),static:stats(staticGraph),runtimeIncludingDynamic:stats(fullGraph)};
});console.log(JSON.stringify({typescript:ts.version,result},null,2));
