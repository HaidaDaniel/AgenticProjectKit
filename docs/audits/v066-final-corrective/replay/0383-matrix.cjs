const f = require("node:fs/promises"), fs=require("node:fs");
const {syncBuiltinESMExports}=require("node:module");
const {execFileSync}=require("node:child_process");
const e=process.env, trace=event=>fs.appendFileSync(e.TRACE,JSON.stringify(event)+"\n");
let seen=false, inside=false;
const link=f.link, rm=f.rm;
f.link=async function(from,to,...rest){
  const p=to.endsWith('/apk-lifecycle-publication.lock');
  const lock=p?'P':to.endsWith('/.apk.lock')?'T':to.endsWith('/workspace.lock')?'W':'';
  if(inside && to.endsWith(".lock")) throw Error("nested lock under P");
  if(lock && !seen){
    seen=true;
    trace({lock});
    if(e.MODE==='replace'){
      fs.renameSync(e.ROOT,e.PARK);
      fs.cpSync(e.PARK,e.ROOT,{recursive:true,dereference:false,verbatimSymlinks:true});
    }
    if(e.MODE==='interrupt')throw new Error("fixture interrupted before admission");
    if(e.MODE==='sibling'){
      const env={...e};delete env.NODE_OPTIONS;
      execFileSync(process.execPath,[e.APK_CLI,'agent','register','--id',e.OTHER,'--platform','generic','--model','fixture'],{cwd:e.SIB,env,timeout:8000});
      trace({sibling:'published'});
    }
  }
  const start=performance.now();
  const r=await link(from,to,...rest);
  if(p) {inside=performance.now();trace({acquire:inside-start,command:JSON.parse(fs.readFileSync(to,"utf8")).command});}
  return r;
};
f.rm=async function(path,...rest){
  if(inside && path.endsWith('/apk-lifecycle-publication.lock')){trace({hold:performance.now()-inside});inside=false;}
  return rm(path,...rest);
};
const cp=require('node:child_process');
for(const op of ['spawn','execFile','execFileSync']){
 const raw=cp[op];cp[op]=function(...args){
 if(inside)throw Error("external process under publication lock");
 return raw.apply(this,args);
 };
 const sym=require("node:util").promisify.custom;if(raw[sym]) cp[op][sym]=function(...a){if(inside) throw Error("execFile under P");return raw[sym](...a)};
}
for(const op of ['open','readFile','readdir']){
 const raw=f[op];f[op]=async function(path,...args){
 if(inside && String(path).includes('/apk-lifecycle-preservation/') && (op!=='open'||args[0]==='r'))throw Error("reading archive under P");
 return raw(path,...args);
 };
}
syncBuiltinESMExports();
