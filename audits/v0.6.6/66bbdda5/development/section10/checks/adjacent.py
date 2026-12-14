"""Confirm normal cleanup and independent publication with a real pending removal."""
import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
from fixture import APK, REGISTER, cli, commit, git, merge, prepare, seed
from qualification_io import historical_proof, artifact_digest

def sha(data):
    return hashlib.sha256(data).hexdigest()

def run(kind, fs, version):
    with tempfile.TemporaryDirectory(prefix="n1-", dir=os.environ["TMPDIR"] if fs=="ext4" else "/dev/shm") as scratch:
        assert subprocess.check_output(["findmnt","-n","-o","FSTYPE","-T",scratch],text=True).strip()==fs
        root=Path(scratch)/"primary"
        seed(root)
        assert git(root,"--version")=="git version "+version
        ws,checkout=prepare(root)
        (checkout/"src/0001.txt").write_text("after\n")
        commit(checkout,["src/0001.txt"],"candidate")
        cli(checkout,"task","verify","0001","--owner","owner")
        cli(checkout,"done","0001","--owner","owner")
        commit(checkout,[".tasks/0001-fixture.md"],"done")
        merge(root,ws)
        other=root.parent/"other"
        git(root,"worktree","add","--quiet","--detach",str(other),"HEAD")
        notes=other/"notes"
        notes.write_text("user data")
        sibling=(other/".git").read_bytes()
        def gate():
            return historical_proof(cli(root,"task","gate","0001"))
        def attempt():
            return cli(root,"workspaces","cleanup",ws["id"],"--apply",check=False)
        proof=gate()
        pointer=checkout/".git"
        original=pointer.read_bytes()
        admin=Path(git(checkout,"rev-parse","--absolute-git-dir"))
        assert admin.is_dir() and original==f"gitdir: {admin}\n".encode()
        pending=root/".git/apk-lifecycle-removal.json"
        assert not pending.exists()
        result=dict(case=kind,fs=fs,git=version,digest=artifact_digest(APK),historicalBefore=proof)
        if kind=="sibling":
            checkout.chmod(0o555)
            try:
                first=attempt()
                assert first.returncode and "native worktree removal returned an error" in first.stderr,first
                assert not os.path.lexists(admin) and pointer.read_bytes()==original
                assert str(checkout) not in git(root,"worktree","list","--porcelain")
                sealed=pending.read_bytes()
                intent=json.loads(sealed)
                assert intent["phase"]=="preserved" and intent["nativeStarted"] and intent["registration"]["path"]==str(admin)
                receipt,=(root/".git/apk-lifecycle-preservation").glob("*.json")
                saved=receipt.read_bytes()
                cli(other,*REGISTER,"--id","bystander")
                agent,=(other/".agentic/agents").glob("*.json")
                log,=(other/".agentic/runs").glob("*.jsonl")
                snap=(agent.read_bytes(),log.read_bytes())
                assert json.loads(snap[0])["id"]=="bystander"
                entry,=snap[1].splitlines()
                event=json.loads(entry)
                assert event["event"]=="register" and event["agent"]=="bystander" and event["outcome"]=="ok"
                assert pending.read_bytes()==sealed and pointer.read_bytes()==original and receipt.read_bytes()==saved and gate()==proof
                again=attempt()
                assert again.returncode and "could not be deleted (EACCES). Verified residue remains at " in again.stderr,again
                assert pending.read_bytes()==sealed and pointer.read_bytes()==original and receipt.read_bytes()==saved and gate()==proof
                result.update(firstExit=first.returncode,adminAbsent=True,pointerSurvived=True,unchangedIntentSha256=sha(sealed),lockedRetry=again.stderr.strip().replace(scratch,"<fixture>"),registration=event,receiptBefore=sha(saved))
            finally:
                checkout.chmod(0o755)
        final=attempt()
        assert final.returncode==0 and not os.path.lexists(checkout) and not os.path.lexists(admin) and not pending.exists(),final
        assert not list(checkout.parent.glob(".removing-*"))
        remaining=git(root,"worktree","list","--porcelain")
        assert str(checkout) not in remaining and str(other) in remaining
        receipt,=(root/".git/apk-lifecycle-preservation").glob("*.json")
        assert (other/".git").read_bytes()==sibling and notes.read_text()=="user data"
        if kind=="sibling":
            assert saved==receipt.read_bytes() and snap==(agent.read_bytes(),log.read_bytes())
            result.update(unchangedSiblingSha256=[sha(x) for x in snap])
        after=gate()
        assert after==proof
        result.update(exit=final.returncode,receiptAfter=sha(receipt.read_bytes()),historicalAfter=after,siblingIntact=True,removed=True)
        print(json.dumps(result),flush=True)

assert os.geteuid()!=0 and __debug__
for filesystem in ["ext4","tmpfs"]:
    for scenario in ["ordinary","sibling"]:
        run(scenario,filesystem,sys.argv[1])
