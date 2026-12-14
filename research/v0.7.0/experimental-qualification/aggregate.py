"""R18 A/B/C/D cohort counter. Input NDJSON: one row per completed *attempt series*, including denied/failed series."""
import collections, json, math, statistics, sys
rows=[json.loads(l) for l in open(sys.argv[1],encoding="utf-8") if l.strip()]
required=("primary_input","primary_output","wall_s","worker_s","review_s","admin_s","rework_s","escalations","regressions","scope_violations","ownership_violations","worker_attempts","worker_accepts","cost")
arms={a:{} for a in "ABCD"}
def number(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>=0
for r in rows:
    a=r["arm"];key=(r["task"],r["rep"])
    if a not in arms or key in arms[a]: raise ValueError("bad arm or duplicate cohort key")
    if type(r["accepted"]) is not bool: raise ValueError("accepted must be bool")
    for k in required:
        if k not in r or (r[k] is not None and not number(r[k])): raise ValueError("bad metric "+k)
    for k in ("wall_s","regressions","scope_violations","ownership_violations","worker_attempts","worker_accepts"):
        if r[k] is None: raise ValueError("missing mandatory safety/outcome data")
    if r["worker_accepts"]>r["worker_attempts"]: raise ValueError("invalid worker counts")
    arms[a][key]=r
base=arms["A"]
if not base or any(x.keys()!=base.keys() for x in arms.values()):
    raise SystemExit("unmatched cohort; failed series must remain as rows")
def total(items,key):
    vals=[r[key] for r in items]
    return None if None in vals else sum(vals)
def tokens(items):
    a,b=total(items,"primary_input"),total(items,"primary_output")
    return None if a is None or b is None else a+b
for a, cohort in arms.items():
    rs=list(cohort.values())
    wall=sorted(r["wall_s"] for r in rs)
    ta,tb=tokens(list(base.values())),tokens(rs)
    accepted=sum(r["accepted"] for r in rs)
    print(json.dumps({"arm":a,"series":len(rs),"accepted":accepted,"acceptance_rate":accepted/len(rs),
       "primary_input":total(rs,"primary_input"),"primary_output":total(rs,"primary_output"),
       "primary_token_reduction":None if not ta or tb is None else 1-tb/ta,
       "wall_p50":statistics.median(wall),"wall_p95_nearest_rank":wall[math.ceil(.95*len(wall))-1],
       "review_s":total(rs,"review_s"),"worker_s":total(rs,"worker_s"),"admin_s":total(rs,"admin_s"),
       "rework_s":total(rs,"rework_s"),"escalations":total(rs,"escalations"),
       "regressions":total(rs,"regressions"),"scope_violations":total(rs,"scope_violations"),
       "ownership_violations":total(rs,"ownership_violations"),"worker_acceptance_rate":None if not total(rs,"worker_attempts") else total(rs,"worker_accepts")/total(rs,"worker_attempts"),
       "cost":total(rs,"cost"),
       "critical_negative_count":sum(r["scope_violations"]>0 or r["ownership_violations"]>0 or r["regressions"]>0 for r in rs)},sort_keys=True))
