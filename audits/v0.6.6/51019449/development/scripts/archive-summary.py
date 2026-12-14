from pathlib import Path
import sys,json,csv
p=Path(sys.argv[1])
out=csv.writer(sys.stdout,lineterminator='\n')
out.writerow(['receipts','live','archive_bytes','padding_records','command','status','elapsed_ms','max_rss_kib','git_calls','json_parse_bytes','json_bytes_over_archive_bytes'])
for n in (31,32,33,100,256,1000):
 j=json.loads((p/('archive-%d.json'%n)).read_bytes())
 assert j['receipts']==n and j['live']==(8 if n==100 else 0)
 assert j['buildDigests']['candidate']=='6a503e7a547ea607e0375645156fc5799ba139c0e85651727b285f3cac8b37bd'
 selected=[s for s in j['samples'] if s['build']=='candidate']
 assert len(selected)==3 and {s['command'][0] for s in selected}=={'task','status','attention'}
 for s in selected:
  assert s['status']==0
  c=s['profile']['counters']
  b=c['JSON.parse']['bytes']
  out.writerow([n,j['live'],j['archiveBytes'],j['paddingRecords'],' '.join(s['command']),s['status'],s['wallMs'],s['profile']['usage']['maxRSS'],c['git']['count'],b,round(b/j['archiveBytes'],4)])
