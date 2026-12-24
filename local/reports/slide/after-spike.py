# スライドの図 after-spike.svelte のデータ after-spike.json を作る。計算する機械のコンテナの中で、remote/ から `uv run --no-sync python - < after-spike.py > after-spike.json` と流す（run は読むだけ）。
# 発火からの時間でそろえた平均。元の膜電位の上で ψ だけを走らせ、戻したゲート h と、膜電位を動かす電流の誤差を、KAM と KAM + NN で比べる。
import json, numpy as np, jax, jax.numpy as jnp
from pathlib import Path
from neurosurrogate import store
from neurosurrogate.physics import nets
from neurosurrogate.physics.cells import CELLS
from neurosurrogate.physics.kam import KamRhs
R=Path("/runs"); G=["H","N","A","C"]; c=CELLS["Traub"]; S=list(c.states)
net=nets.NETS["traub19"]; net=net() if callable(net) else net; p=net.nodes[8].resolved_params
comp,rhs=store.load_part(R/"parts"/"2a7e86558cd0")
RUNS=["ce05831c3650","cd2d670fb580","7cc590e75574","eaf82e1f99e8"]
kd=lambda z,vv: comp.decode(z); dec=rhs.decode_at(comp); nd=lambda z,vv: dec(z,vv,p)
M={"kam":(KamRhs("Traub",G).rhs(),kd),"network":(rhs.rhs(),nd)}
LEN,STEP=2000,20
acc={}; n=0
for r in RUNS:
    ds=store.read_waves(R/"inputs"/r/"original"/"waves"); X=ds["vars"].sel(comp_id=8).to_numpy(); dt=float(ds.time[1]-ds.time[0])
    rows=jnp.asarray(X); true=X[:,[1+S.index(g) for g in G]]
    dv=jax.jit(jax.vmap(lambda row,x: c.dv(p,0.0,row[0],{**dict(zip(S,row[1:])),**dict(zip(G,x))})))
    base=np.asarray(dv(rows,jnp.asarray(true)))
    got={"original":(true,np.zeros(len(X)))}
    for name,(step,d) in M.items():
        def f(psi,row,step=step,d=d):
            x=d(psi[None],row[0]); s=dict(zip(S,row[1:])); s.update(zip(G,x))
            return psi+dt*step(psi[None],row[0],s,p)[0],x
        x=np.asarray(jax.lax.scan(f,rows[0,0],rows)[1]); got[name]=(x,np.asarray(dv(rows,jnp.asarray(x)))-base)
    v=X[:,0]; up=np.where((v[1:]>=0)&(v[:-1]<0))[0]+1
    for k,e in enumerate(up):
        nxt=up[k+1] if k+1<len(up) else len(v)
        if nxt-e<=LEN or e+LEN>=len(v): continue
        n+=1
        acc.setdefault("v",[]).append(v[e:e+LEN+1:STEP])
        for name,(x,err) in got.items():
            for j,g in enumerate(G): acc.setdefault(f"{name}.{g.lower()}",[]).append(x[e:e+LEN+1:STEP,j])
            acc.setdefault(f"{name}.error",[]).append(np.convolve(err,np.ones(STEP)/STEP,"same")[e:e+LEN+1:STEP])
m={k:np.mean(a,0) for k,a in acc.items()}
t=np.arange(0,LEN+1,STEP)*dt
print(json.dumps({"spikes":n,"time":t.round(3).tolist(),**{k:a.round(4).tolist() for k,a in m.items()}}))
