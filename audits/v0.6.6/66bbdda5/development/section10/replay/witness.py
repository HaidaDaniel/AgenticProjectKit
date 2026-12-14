from paired import *
for rev in ['4220006','66bbdda']:
 base=d/rev/'src/core/tasks'
 path=base/'observation.ts'
 test=(base/'task.test.ts').read_text()
 marker='      assert.equal(intent?.nativeStarted, true);'
 assert test.count(marker)==1
 path.write_text(test.replace(marker,marker+'''
      const pointer = await readFile(join(workspace, ".git")).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      const registration = await fsPromises.lstat(beforeRemovalAdmin).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      console.log("POST_NATIVE", JSON.stringify({
        pointer: !pointer ? "absent" : pointer.equals(Buffer.from("gitdir: " + beforeRemovalAdmin + "\\n")) ? "canonical" : "different",
        admin: registration ? "present" : "absent",
        preserved: intent?.phase === "preserved",
      }));'''))
 try:
  for v in ['2.56.1','2.47.3']:
   for fs in ['ext4','tmpfs']:
    with tempfile.TemporaryDirectory(prefix='observed-',dir=d/'ext4' if fs=='ext4' else '/dev/shm') as tmp:
     e=dict(os.environ,HOME=str(d/'home'),TMPDIR=tmp,PATH=str(d/f'git-{v}')+':'+os.environ['PATH'],GIT_CONFIG_GLOBAL=str(d/'home/global.gitconfig'),GIT_CONFIG_SYSTEM=str(d/'home/system.gitconfig'),GIT_TEMPLATE_DIR='/usr/share/git-core/templates',LC_ALL='C')
     result=run(['node','--import','tsx','--test','--test-name-pattern=^'+name+'$',str(path)],e,check=False)
     log=logs/f'{v}-{fs}-{rev}-observation.log'
     log.write_text(result.stdout.replace(tmp,'<fixture>').replace(str(Path.cwd()),'<repo>'))
     obs=[line for line in result.stdout.splitlines() if 'POST_NATIVE' in line]
     print(v,fs,rev,result.returncode,obs,flush=True)
 finally:
  path.unlink()
