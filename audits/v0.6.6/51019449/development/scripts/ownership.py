from pathlib import Path
from hashlib import sha256
import json,subprocess as sp
root=Path.cwd()
p=Path('../v066-0373')
saved=Path('../../tmp/apk/f08')
def check():
 hashes=[]
 for line in (saved/'0373-original-journals.sha256').read_text().splitlines():
  digest,name=line.split('  ')
  assert sha256((p/name).read_bytes()).hexdigest()==digest
  hashes.append(digest)
 return hashes
def proof(text):
 return [l for l in text.splitlines() if l.startswith(('Gate:','Subject:','Evidence set:'))]
orig=proof((saved/'0373-corrected-historical.txt').read_text())
assert len(orig)==3 and orig[0]=='Gate: pass'
before=check()
for checkout in (p,root):
 out=sp.check_output(['node',str(root/'dist/cli/index.js'),'task','gate','0373'],cwd=checkout,text=True)
 assert proof(out)==orig,out[-500:]
assert before==check()
print(json.dumps(dict(sourceLocalAndMerged=orig,beforeAndAfterHashes=before,release=sp.check_output(['git','rev-parse','HEAD'],text=True).strip()),indent=2))
