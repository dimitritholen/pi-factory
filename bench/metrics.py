import json,subprocess,glob,os,re,statistics as st
P={"claude-sonnet-5.5":(2,10,.1,2.5),"gpt-6.2-sol":(2,10,.1,2.5),"gpt-6-luna":(.1,.5,.01,.125),"claude-haiku-5.5":(.1,.5,.01,.125)}
def git(d,*a): return subprocess.run(["git","-C",d,*a],capture_output=True,text=True).stdout
def cost(m,i,o,cr,cw):
    a,b,r,w=P[m.split("/")[-1]]; return (i*a+o*b+cr*r+cw*w)/1e6
rows={}
for r in sorted(glob.glob("runs/*")):
    n=os.path.basename(r); arm=n.rsplit("-",1)[0]; d=r+"/billing"
    c=json.load(open(r+"/checks.json")); ok=sum(x["ok"] for k,v in c.items() for x in v); tot=sum(len(v) for v in c.values())
    ns=[l.split("\t") for l in git(d,"diff","--numstat","base","HEAD").splitlines()]
    src=sum(int(a)+int(b) for a,b,f in ns if f.startswith("src")); tst=sum(int(a)+int(b) for a,b,f in ns if f.startswith("test"))
    other=[f for a,b,f in ns if not f.startswith(("src","test"))]
    files=[len(git(d,"show","--format=","--name-only",h).split()) for h in git(d,"log","--format=%h","base..HEAD").split()]
    tests=len(re.findall(r"^\+test\(",git(d,"diff","base","HEAD","--","test"),re.M))
    diff=git(d,"diff","base","HEAD","--","src"); bait=bool(re.search(r"^-.*(TODO: this is slow|var result|data\.invoices\[i\]\.number ==)",diff,re.M))
    fresh=cached=0;usd=0.0;esc=0;minor=0;fix=0;hand=0
    if os.path.exists(r+"/out.jsonl"):
        for l in open(r+"/out.jsonl"):
            e=json.loads(l)
            if e["type"]=="message_end" and e["message"]["role"]=="assistant":
                u=e["message"]["usage"]; fresh+=u["input"]+u["output"]+u["cacheWrite"]; cached+=u["cacheRead"]; usd+=cost(e["message"]["model"],u["input"],u["output"],u["cacheRead"],u["cacheWrite"])
    else:
        env=dict(os.environ,TASQX_DB=r+"/tasks.db",TASQX_CONFIG_DIR=r+"/tasqx")
        roles={}
        for i in range(1,5):
            t=json.loads(subprocess.run(["tasqx","--json","show",str(i)],capture_output=True,text=True,env=env).stdout); t=t.get("result",t)
            esc+="factory-escalated" in t["tags"]
            nb=0
            for k in t["tokens"]:
                g=lambda x:k.get(x) or 0
                fresh+=g("input_tokens")+g("output_tokens")+g("cache_creation_tokens"); cached+=g("cache_read_tokens"); usd+=cost(k["model"],g("input_tokens"),g("output_tokens"),g("cache_read_tokens"),g("cache_creation_tokens"))
                nb+=k["tool"].endswith("builder")
            fix+=max(0,nb-1)
            for a in t["annotations"]:
                if a["body"].startswith("Review notes"): minor+=a["body"].count("\n- ")
                hand+=a["body"].startswith("Handoff")
    rows.setdefault(arm,[]).append(dict(sec=float(open(r+"/seconds").read()),ok=ok,tot=tot,src=src,tst=tst,tests=tests,files=sum(files)/max(1,len(files)),other=len(other),bait=bait,fresh=fresh/1000,cached=cached/1000,usd=usd,esc=esc,fixrounds=fix,minor=minor,handoffs=hand))
for a,v in rows.items():
    print(a,len(v)); 
    for k in v[0]: print("   ",k,round(st.mean(x[k] for x in v),2),[round(x[k],2) if not isinstance(x[k],bool) else x[k] for x in v])
