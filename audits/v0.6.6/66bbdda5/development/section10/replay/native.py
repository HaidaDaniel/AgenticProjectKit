"""Linux non-root test with a real completed checkout and native Git failure."""
from pathlib import Path
import hashlib, json, os, sys, tempfile, subprocess
from fixture import cli,git,seed,prepare,commit,merge,APK
from qualification_io import historical_proof,artifact_digest
def h(b):return hashlib.sha256(b).hexdigest()
def gate():return historical_proof(cli(root,'task','gate','0001'))
def attempt():return cli(root,'workspaces','cleanup',ws['id'],'--apply',check=False)
assert os.geteuid()!=0
with tempfile.TemporaryDirectory() as scratch:
    root=Path(scratch)/'primary'
    seed(root)
    ws,checkout=prepare(root)
    (checkout/'src/0001.txt').write_text('after\n')
    commit(checkout,['src/0001.txt'],'candidate')
    cli(checkout,'task','verify','0001','--owner','owner')
    cli(checkout,'done','0001','--owner','owner')
    commit(checkout,['.tasks/0001-fixture.md'],'done')
    merge(root,ws)
    other=root.parent/'other'
    git(root,'worktree','add','--quiet','--detach',str(other),'HEAD')
    notes=other/'notes'; notes.write_text('user data')
    sibling=(other/'.git').read_bytes()
    proof=gate()
    pointer=checkout/'.git'
    original=pointer.read_bytes()
    admin=Path(git(checkout,'rev-parse','--absolute-git-dir'))
    checkout.chmod(0o555)
    try:
        first=attempt()
        assert first.returncode and 'native worktree removal returned an error' in first.stderr,first
    finally:
        checkout.chmod(0o755)
    assert not os.path.lexists(admin) and pointer.read_bytes()==original
    assert gate()==proof
    pending=root/'.git/apk-lifecycle-removal.json'
    sealed=pending.read_bytes()
    intent=json.loads(sealed)
    assert intent['phase']=='preserved' and intent['nativeStarted'] and intent['receipt']
    receipt,=list((root/'.git/apk-lifecycle-preservation').glob('*.json'))
    saved=receipt.read_bytes()
    controls=[]
    if sys.argv[1]=='candidate':
        assert intent['registration']['path']==str(admin)
        def refusal(name):
            result=attempt()
            assert result.returncode and pending.read_bytes()==sealed and checkout.exists(),(name,result)
            controls.append(dict(control=name,exit=result.returncode,reason=result.stderr.strip().replace(scratch,'<fixture>')[:360]))
        for bad in [sibling,b'gitdir: ../elsewhere\n',original+b'\n',original[:-1]+b'\0\n']:
            pointer.write_bytes(bad)
            refusal('changed pointer')
            assert pointer.read_bytes()==bad
        pointer.write_bytes(original)
        local=checkout/'unknown.txt'
        local.write_text('must survive')
        refusal('unknown data')
        assert local.read_text()=='must survive'
        local.rename(root.parent/'kept')
        receipt.write_bytes(saved+b'invalid')
        refusal('damaged receipt')
        assert cli(root,'task','gate','0001',check=False).returncode
        receipt.write_bytes(saved)
        assert gate()==proof
        parked=other.rename(root.parent/'parked')
        refusal('missing sibling')
        parked.rename(other)
        assert gate()==proof
        assert pointer.read_bytes()==original and saved==receipt.read_bytes()
    final=attempt()
    if sys.argv[1]=='4220006':
        assert final.returncode and '(.git)' in final.stderr and pointer.read_bytes()==original and pending.read_bytes()==sealed,final
    else:
        assert final.returncode==0 and not os.path.lexists(checkout) and not pending.exists(),final
    assert gate()==proof and receipt.read_bytes()==saved and notes.read_text()=='user data' and (other/'.git').read_bytes()==sibling
    print(json.dumps(dict(build=sys.argv[1],digest=artifact_digest(APK),git=git(root,'--version'),fs=subprocess.check_output(['stat','-f','-c','%T',root],text=True).strip(),native=first.returncode,originalPointerSurvived=True,adminAbsent=True,controls=controls,resume=final.returncode,historical=proof,sameProof=True,receiptSha256=h(saved),siblingIntact=True)))
