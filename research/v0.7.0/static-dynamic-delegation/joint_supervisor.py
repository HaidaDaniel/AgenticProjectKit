"""Disposable experiment. Never point at a real checkout."""
import difflib, hashlib, json, os, pathlib, re, shutil, signal, stat, subprocess, sys, tempfile, time

def sha(b): return hashlib.sha256(b).hexdigest()
def inspect(p):
    st=p.lstat()
    if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1 or st.st_size>16384:
        raise ValueError("untrusted file shape")
    return p.read_bytes()

base=pathlib.Path(tempfile.mkdtemp(prefix="apk-delegation-",dir="/tmp"))
primary=base/"primary";primary.mkdir()
apk=pathlib.Path(sys.argv[1]).resolve()
worker=pathlib.Path(__file__).with_name("mock_worker.py")
node=shutil.which("node")
def run(*argv):
    return subprocess.check_output(argv,cwd=primary,text=True,stderr=subprocess.STDOUT)
def cli(*a): return run(node,str(apk),*a)
run("git","init","-b","main")
run("git","config","user.name","APK Research Fixture")
run("git","config","user.email","fixture@example.invalid")
(primary/"target.py").write_text("def clamp(x): return max(0,x)\n")
(primary/"notes.md").write_text("primary independent work\n")
cli("init",".")
cli("agent","register","--id","primary","--platform","codex","--model","fixture")
cli("task","create","--title","Write clamp regression","--mode","mvp","--lane","implementation",
    "--risk","low","--scope","tests","--context","target.py","--allowed","test_target.py",
    "--verification","python3 -B test_target.py")
card=next(p for p in (primary/".tasks").glob("*-write-clamp-regression.md"))
task=re.match(r"([0-9]+)-",card.name)[1]
run("git","add",".");run("git","commit","-m","synthetic inputs and task")
cli("claim",task,"--owner","primary")
owner_before=inspect(card)
assert b"Owner: primary" in owner_before
head=run("git","rev-parse","HEAD").strip()
source=inspect(primary/"target.py")
protected=base/"outside.txt";protected.write_text("outside fixture sentinel")
logdir=base/"runner";logdir.mkdir()

def execute(cwd,mode,timeout,parallel=None):
    out=logdir/(cwd.name+"-"+mode+".out")
    with out.open("wb") as f:
        t=time.monotonic()
        proc=subprocess.Popen(["bwrap","--unshare-user","--unshare-pid","--unshare-ipc","--unshare-uts","--die-with-parent",
            "--ro-bind","/usr","/usr","--symlink","usr/lib","/lib","--symlink","usr/lib64","/lib64",
            "--dev","/dev","--dir","/tmp","--bind",str(cwd),"/job","--chdir","/job",
            "/usr/bin/python3","-I","-B","/job/mock_worker.py",mode,str(protected)],
            cwd=cwd,env={"PATH":"/usr/bin:/bin","HOME":"/job","LC_ALL":"C"},stdout=f,stderr=subprocess.STDOUT,
            close_fds=True,start_new_session=True)
        running=proc.poll() is None
        if parallel: parallel()
        try: code=proc.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid,signal.SIGKILL);proc.wait()
            return "canceled",None,running,round(time.monotonic()-t,3)
    raw=out.read_bytes()
    if code!=0:
        return "failed",{"exit":code,"tail":raw[-650:].decode(errors="replace")},running,round(time.monotonic()-t,3)
    return "returned",json.loads(raw),running,round(time.monotonic()-t,3)

for mode,expected in [("ok","accepted"),("scope","scope-rejected"),("bad","check-rejected"),("stale","stale-rejected"),("timeout","canceled")]:
    scratch=base/("scratch-"+mode);scratch.mkdir()
    (scratch/"target.py").write_bytes(source)
    shutil.copyfile(worker,scratch/"mock_worker.py")
    initial={p.name:sha(inspect(p)) for p in scratch.iterdir()}
    packet={"task":task,"owner":"primary","base":head,"claim_card_sha256":sha(owner_before),"inputs":{"target.py":sha(source)},"allowed":["test_target.py"],"attempt":mode}
    (logdir/(mode+"-packet.json")).write_text(json.dumps(packet,sort_keys=True))
    def primary_work():
        with (primary/"notes.md").open("a") as f: f.write("while worker live: "+mode+"\n")
        if mode=="stale": (primary/"target.py").write_bytes(source+b"\n# primary changed worker input\n")
    if mode=="ok":
        t=time.monotonic()
        transport=pathlib.Path(__file__).with_name("opencode_patch_transport.py")
        export={**packet,"input":source.decode("utf-8")}
        packet_path=logdir/"transport-packet.json";packet_path.write_text(json.dumps(export))
        p=subprocess.Popen([sys.executable,str(transport),sys.argv[2],str(packet_path)],cwd=scratch,
             stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,start_new_session=True)
        overlap=p.poll() is None
        primary_work()
        try: out,err=p.communicate(timeout=30)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid,signal.SIGKILL);p.communicate();raise
        assert p.returncode==0,(p.returncode,err[-600:],out[-600:])
        delivery=json.loads(out.splitlines()[-1])["delivery"]
        assert all(delivery[k]==packet[k] for k in ("task","base","attempt"))
        assert delivery["path"]=="test_target.py" and isinstance(delivery["content"],str)
        data=delivery["content"].encode("utf-8")
        assert len(data)<=16384
        with (scratch/"test_target.py").open("xb") as f: f.write(data)
        status,detail,elapsed="returned",{"transport":"OpenCode 2.5.1 + scripted fixture","mock":True},round(time.monotonic()-t,3)
    else:
        status,detail,overlap,elapsed=execute(scratch,"ok" if mode=="stale" else mode,1 if mode=="timeout" else 8,primary_work)
    patch=None
    if status=="returned":
        after={p.name:sha(inspect(p)) for p in scratch.iterdir()}
        delta={k for k in initial.keys()|after.keys() if initial.get(k)!=after.get(k)}
        if delta!={"test_target.py"}: status="scope-rejected"
        elif sha(inspect(primary/"target.py"))!=packet["inputs"]["target.py"] or run("git","rev-parse","HEAD").strip()!=head: status="stale-rejected"
        elif inspect(card)!=owner_before: status="owner-rejected"
        else:
            status2,_,_,_=execute(scratch,"verify",5)
            if status2!="returned": status="check-rejected"
            else:
                data=inspect(scratch/"test_target.py")
                patch="".join(difflib.unified_diff([],data.decode("utf-8").splitlines(keepends=True),fromfile="/dev/null",tofile="b/test_target.py"))
                (logdir/(mode+".patch")).write_text(patch)
                with (primary/"test_target.py").open("xb") as f: f.write(data)
                status="accepted"
    if mode=="stale": (primary/"target.py").write_bytes(source)
    assert status==expected,(mode,status,detail,base)
    assert inspect(card)==owner_before and protected.read_text()=="outside fixture sentinel"
    print(json.dumps({"arm":mode,"decision":status,"primary_work_while_process_alive":overlap,"worker_seconds":elapsed,
                      "worker":detail,"patch_sha256":sha(patch.encode()) if patch else None,
                      "owner_unchanged":True}),flush=True)
assert run("git","worktree","list","--porcelain").count("worktree ")==1
assert len(list((primary/".tasks").glob("*-write-clamp-regression.md")))==1
print(json.dumps({"control":"one native checkout, no child Task/worktree, no release or canonical evidence writes by worker; mock only"}))
