"""Usage: python3 a18-summary.py SERIES.jsonl.gz >summary.json"""
import collections,gzip,json,random,sys

def percentile(values,level):
    seq=sorted(values)
    return seq[round((len(seq)-1)*level)] if seq else None

def passed(event):
    return not event['exit'] and not event.get('warnings')

def describe(group,cmd):
    trials=[]
    lat=[]
    exit_ok=[]
    overlap=[]
    attempts=collections.Counter()
    causes=collections.Counter()
    for run in group:
        end=max((e['at']+e['ms']/1000 for e in run['events'] if e['at']<120 and e['cmd'].startswith(('task verify','done ','workspaces prepare'))),default=0)
        start=min((e['at'] for e in run['events'] if e['cmd'].startswith('workspaces prepare')), default=0)
        samples=[e for e in run['events'] if e['cmd']==cmd+' --json']
        trials.append((run['seed'],sum(map(passed,samples)),len(samples)))
        for e in samples:
            attempts[str(e.get('captures'))]+=1
            if not e['exit']:exit_ok.append(e['ms'])
            if passed(e):lat.append(e['ms'])
            else:
                detail=e.get('reason',e.get('warnings',''))
                kind='timeout' if e['exit']==124 else 'compact truncation' if 'lifecycle diagnostics truncated' in detail else 'incomplete projection' if not e['exit'] else 'capture changed' if 'changed during' in detail else 'other refusal'
                causes[kind]+=1
            if start<=e['at']<=end:overlap.append(passed(e))
    total=sum(t[2] for t in trials)
    result=dict(success=len(lat),calls=total,percent=round(100*len(lat)/total,3) if total else None,
        exitZero=len(exit_ok),exitZeroP50Ms=percentile(exit_ok,.50),exitZeroP95Ms=percentile(exit_ok,.95),
        p50Ms=percentile(lat,.50),p95Ms=percentile(lat,.95),captures=attempts,refusals=causes)
    if group[0]['profile']=='typical':
        result.update(trials=trials,missed=60*len(group)-total,active=[sum(overlap),len(overlap)],
                      failedTrials=sum(ok!=n or n==0 for _,ok,n in trials))
        if len(trials)==10 and all(t[2] for t in trials):
            rates=[round(100*ok/n,3) for _,ok,n in trials]
            result['trialRange']=[min(rates),max(rates)]
            rng=random.Random(38510)
            by_size=[[t for t in trials if t[0]%2==odd] for odd in [0,1]]
            assert all(len(g)==5 for g in by_size)
            scores=[]
            for _ in range(10000):
                resample=[rng.choice(g) for g in by_size for i in range(5)]
                scores.append(100*sum(t[1] for t in resample)/sum(t[2] for t in resample))
            result['cluster95']=[round(percentile(scores,p),3) for p in [.025,.975]]
    return result

def summarize(group):
    first=group[0]
    checks=[c for a in group for c in a.get('checks',{}).values()]
    return dict(ref=first['ref'],profile=first['profile'],archives=first['archives'],trials=len(group),
        status=describe(group,'status'),attention=describe(group,'attention'),
        setupOrTrialErrors=[a['seed'] for a in group if 'error' in a],
        proofFailures=sum(not(a.get('stableMembership') and a.get('stableProof')) for a in group),
        actors=len(checks),done=sum(c['state']=='done' for c in checks),recovered=sum(len(a.get('recovery',{})) for a in group),
        missingAcknowledgements=sum(not c['acknowledged'] for c in checks),
        openOwnedClaims=sum(c['state']=='doing' and c['owner'] and c['ownReservation'] for c in checks),
        taskReservations=[(a['seed'],t) for a in group for t in a.get('remainingReservations',[]) if t not in {f'{i:04}' for i in range(6,14)}],
        terminalFailures=sum(c['state']=='done' and not(c.get('historical') and c['completions']==1 and not c['reservations']) for c in checks),
        nativeObserved=sum(bool(a.get('nativeObserved')) for a in group),
        refusals=dict(collections.Counter(e['cmd'].split(' --')[0] for a in group for e in a['events'] if e['exit'] and not e['cmd'].startswith(('attention','status')))))
groups=collections.defaultdict(list)
with gzip.open(sys.argv[1],'rt') as f:
    for line in f:
        run=json.loads(line)
        groups[run['profile'],run['ref'],run['archives']].append(run)
print(json.dumps([summarize(sorted(group,key=lambda a:a['seed'])) for _,group in sorted(groups.items())],indent=2))
