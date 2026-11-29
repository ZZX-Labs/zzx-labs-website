// __partials/widgets/mempool/widget.js
(function(){
  "use strict";

  const W=window,D=document,ID="mempool";

  function q(root,sel){return root?root.querySelector(sel):null}

  function setText(root,sel,value){
    const el=q(root,sel);
    if(el)el.textContent=value;
  }

  function finite(v){
    const n=Number(v);
    return Number.isFinite(n)?n:NaN;
  }

  function int(v){
    const n=finite(v);
    return Number.isFinite(n)?Math.round(n).toLocaleString():"—";
  }

  function num(v,d=2){
    const n=finite(v);
    return Number.isFinite(n)
      ? n.toLocaleString(undefined,{
          minimumFractionDigits:0,
          maximumFractionDigits:d
        })
      : "—";
  }

  function btc(v){
    const n=finite(v);
    return Number.isFinite(n)
      ? `${n.toLocaleString(undefined,{maximumFractionDigits:8})} BTC`
      : "—";
  }

  function sats(v){
    const n=finite(v);
    return Number.isFinite(n)
      ? `${Math.round(n).toLocaleString()} sat`
      : "—";
  }

  function usd(v){
    const n=finite(v);
    return Number.isFinite(n)
      ? n.toLocaleString(undefined,{
          style:"currency",
          currency:"USD",
          maximumFractionDigits:2
        })
      : "—";
  }

  function rate(v,d=2){
    const n=finite(v);
    return Number.isFinite(n)?`${num(n,d)} sat/vB`:"—";
  }

  function duration(minutes){
    const n=finite(minutes);
    if(!Number.isFinite(n))return "—";

    const total=Math.max(0,n);
    const days=Math.floor(total/1440);
    const hours=Math.floor((total%1440)/60);
    const mins=Math.round(total%60);

    if(days>0)return `${days}d ${hours}h`;
    if(hours>0)return `${hours}h ${mins}m`;
    return `${mins}m`;
  }

  function status(root,label,state){
    const el=q(root,"[data-mp-status]");
    if(!el)return;
    el.textContent=label;
    el.setAttribute("data-status",state||"offline");
  }

  function tone(root,sel,value){
    const el=q(root,sel);
    if(el)el.setAttribute("data-tone",value||"medium");
  }

  async function loadModule(core,relative,version){
    const base=core?.widgetBase
      ? String(core.widgetBase(ID)).replace(/\/+$/g,"")
      : "/__partials/widgets/mempool";

    const raw=`${base}/${relative}`;
    const resolved=W.ZZXAPI?.url?W.ZZXAPI.url(raw):raw;
    const src=`${resolved}${resolved.includes("?")?"&":"?"}zzxmod=${version}`;

    await new Promise((resolve,reject)=>{
      const s=D.createElement("script");
      s.src=src;
      s.defer=true;
      s.addEventListener("load",resolve,{once:true});
      s.addEventListener("error",reject,{once:true});
      (D.head||D.documentElement).appendChild(s);
    });
  }

  async function ensureModules(core){
    const modules=[
      ["ZZXMempoolProvider","js/provider.js",6],
      ["ZZXMempoolModel","js/model.js",6],
      ["ZZXMempoolChart","js/chart.js",4]
    ];

    for(const [globalName,relative,version] of modules){
      if(Number(W[globalName]?.__version||0)>=version)continue;
      await loadModule(core,relative,version);
    }

    for(const [globalName,_relative,version] of modules){
      if(Number(W[globalName]?.__version||0)<version){
        throw new Error(`${globalName} v${version} failed to load`);
      }
    }
  }

  function draw(root,state){
    if(!state.model)return;

    W.ZZXMempoolChart.draw(
      q(root,"[data-mp-canvas]"),
      state.model.histogram
    );
  }

  function rangeText(candidate){
    const range=Array.isArray(candidate?.feeRange)
      ? candidate.feeRange.filter(Number.isFinite)
      : [];

    if(!range.length)return "range unavailable";

    return `${Math.min(...range).toFixed(1)}–${Math.max(...range).toFixed(1)} sat/vB range`;
  }

  function render(root,state){
    const m=state.model;
    const next=m.nextCandidate;

    setText(root,"[data-mp-vmb]",num(m.vMB,2));
    setText(root,"[data-mp-tx]",int(m.count));
    setText(root,"[data-mp-avg-tx]",
      Number.isFinite(m.avgTxVbytes)
        ? `${int(m.avgTxVbytes)} vB avg`
        : "average size unavailable"
    );

    setText(root,"[data-mp-blocks]",num(m.blockEquivalents,2));
    setText(root,"[data-mp-fees-btc]",btc(m.totalFeeBTC));
    setText(root,"[data-mp-fees-sat]",sats(m.totalFeeSats));
    setText(root,"[data-mp-fees-usd]",usd(m.totalFeeUSD));

    setText(root,"[data-mp-price-basis]",
      Number.isFinite(m.priceUsd)
        ? `${usd(m.priceUsd)} · ${m.priceSource||"shared price"}`
        : "BTC/USD unavailable"
    );

    setText(root,"[data-mp-mean-rate]",rate(m.meanFeeRate,2));
    setText(root,"[data-mp-median-rate]",rate(m.medianFeeRate,2));

    setText(root,"[data-mp-ge10]",
      Number.isFinite(m.ge10Share)
        ? `${num(m.ge10Vbytes/1e6,2)} vMB · ${(m.ge10Share*100).toFixed(2)}%`
        : "—"
    );
    setText(root,"[data-mp-ge10-sub]",
      Number.isFinite(m.vsize)&&m.vsize>0
        ? `${num(m.ge5Vbytes/1e6,2)} vMB ≥5 · ${num(m.ge2Vbytes/1e6,2)} vMB ≥2`
        : "fee-band coverage unavailable"
    );

    setText(root,"[data-mp-fast-fee]",rate(m.fastFee,2));

    setText(root,"[data-mp-condition]",m.condition);
    setText(root,"[data-mp-condition-sub]",
      `depth ${m.depth.label} · pressure ${m.pressure.label}`
    );

    setText(root,"[data-mp-sub]",
      `${int(m.count)} transactions · ${num(m.blockEquivalents,2)} maximum-vsize block equivalents`
    );

    setText(root,"[data-mp-hist-total]",
      Number.isFinite(m.vMB)?`${num(m.vMB,2)} vMB total`:"—"
    );

    setText(root,"[data-mp-next-tx]",
      next&&Number.isFinite(next.nTx)?`${int(next.nTx)} tx`:"—"
    );
    setText(root,"[data-mp-next-vsize]",
      next&&Number.isFinite(next.blockVSize)
        ? `${num(next.blockVSize/1e6,3)} vMB`
        : "candidate unavailable"
    );
    setText(root,"[data-mp-next-median]",
      next?rate(next.medianFee,2):"—"
    );
    setText(root,"[data-mp-next-range]",next?rangeText(next):"candidate unavailable");

    setText(root,"[data-mp-projected-count]",
      m.candidateCount?`${int(m.candidateCount)} blocks`:"—"
    );
    setText(root,"[data-mp-projected-vsize]",
      m.candidateCount?`${num(m.candidateVsize/1e6,2)} vMB represented`:"candidate set unavailable"
    );
    setText(root,"[data-mp-projected-fees]",
      m.candidateCount?btc(m.candidateFees/1e8):"—"
    );
    setText(root,"[data-mp-projected-tx]",
      m.candidateCount?`${int(m.candidateTx)} projected tx`:"candidate set unavailable"
    );

    setText(root,"[data-mp-depth]",
      `${m.depth.label} · ${num(m.blockEquivalents,2)} block-equivalent backlog`
    );
    tone(root,"[data-mp-depth]",m.depth.level);

    setText(root,"[data-mp-pressure]",
      `${m.pressure.label} · score ${m.pressure.score}/12 · median ${rate(m.medianFeeRate,2)}`
    );
    tone(root,"[data-mp-pressure]",m.pressure.level);

    setText(root,"[data-mp-clear]",
      Number.isFinite(m.clearMinutes)
        ? `${duration(m.clearMinutes)} theoretical minimum at 10 min/block, full 1.0-vMB blocks, zero new arrivals`
        : "—"
    );

    setText(root,"[data-mp-source]",m.source||"configured mempool API");

    setText(root,"[data-mp-meta]",
      `${m.priceSource||"price unavailable"}${m.priceMode?` · ${m.priceMode}`:""} · ${m.transport||"live"} · checked ${new Date(m.checkedAt||Date.now()).toLocaleTimeString()} · collector ${new Date(m.observedAt||m.fetchedAt||Date.now()).toLocaleTimeString()}${Number.isFinite(m.sourceUpdatedAt)?` · source ${new Date(m.sourceUpdatedAt).toLocaleTimeString()}`:" · source timestamp unavailable"}`
    );

    draw(root,state);
    status(root,"live","ok");
  }

  const scriptURL=D.currentScript?.src;
  async function support(core){
    const raw=core?.widgetBase?String(core.widgetBase(ID)).replace(/\/+$/,"")+"/":scriptURL?new URL(".",scriptURL).href:"/__partials/widgets/"+ID+"/";
    const resolved=W.ZZXAPI?.url&&!/^https?:/i.test(raw)?W.ZZXAPI.url(raw):raw;
    const base=new URL(resolved,D.baseURI),url=new URL("../_shared/zzx-mempool-session-v1.js?zzx-repair=20261129-mempool-1",base).href;
    if(!W.ZZXMempoolSessionV1){
      W.__zzxMempoolSessionLoadsV1 ||= new Map();
      if(!W.__zzxMempoolSessionLoadsV1.has(url)){
        const task=new Promise((done,fail)=>{
          const script=D.createElement("script");let timer;
          function finish(error){W.clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();fail(error);}else done();}
          script.src=url;script.async=true;
          script.onload=()=>finish(W.ZZXMempoolSessionV1?.__version>=1?null:new Error("Widget support did not initialize"));
          script.onerror=()=>finish(new Error("Install 00-public-mempool-support.zip before this module"));
          timer=W.setTimeout(()=>finish(new Error("Widget support loading timed out")),10000);
          (D.head||D.documentElement).appendChild(script);
        });
        W.__zzxMempoolSessionLoadsV1.set(url,task);
        task.catch(()=>W.__zzxMempoolSessionLoadsV1.delete(url));
      }
      await W.__zzxMempoolSessionLoadsV1.get(url);
    }
    return {S:W.ZZXMempoolSessionV1,base};
  }
  function sampleSetup(state,rebuild){
    const select=rootQuery(state,"[data-zzx-sample]");if(!select)return;
    const key="zzx:widget-repair:"+ID+":sample",allowed=["2","5","8","10","all"];
    try{const saved=W.localStorage.getItem(key);if(allowed.includes(saved))select.value=saved;}catch(_){}
    state.windowBlocks=select.value==="all"?"all":Number(select.value);
    state.listen(select,"change",()=>{
      if(!allowed.includes(select.value))return;
      state.windowBlocks=select.value==="all"?"all":Number(select.value);
      try{W.localStorage.setItem(key,select.value);}catch(_){}
      if(state.result){try{rebuild(state);}catch(e){state.error=String(e?.message||e);}state.draw();}
    });
  }
  const rootQuery=(state,selector)=>state.root.querySelector(selector);



  async function ensurePublic(core){
    if(window.ZZXMempoolPublic?.__version>=1)return;
    if(!window.__zzxMempoolPublicLoading){
      const raw="/__partials/widgets/_shared/zzx-mempool-public-v1.js",url=window.ZZXAPI?.url?window.ZZXAPI.url(raw):raw;
      const task=new Promise((resolve,reject)=>{const s=document.createElement("script");let timer;
        function done(error){clearTimeout(timer);s.onload=s.onerror=null;if(error){s.remove();reject(error);}else resolve();}
        s.src=url;s.async=true;s.onload=()=>done(window.ZZXMempoolPublic?null:new Error("Public mempool transport did not initialize"));
        s.onerror=()=>done(new Error("Install the shared public-mempool support files"));timer=setTimeout(()=>done(new Error("Public mempool transport loading timed out")),12000);
        (document.head||document.documentElement).appendChild(s);
      });window.__zzxMempoolPublicLoading=task;task.catch(()=>{if(window.__zzxMempoolPublicLoading===task)window.__zzxMempoolPublicLoading=null;});
    }
    await window.__zzxMempoolPublicLoading;
  }

  async function boot(root,core){
   if(!root)return;await ensurePublic(core);
   W.ZZXMempoolPublic.guard(root,{destroy(){root.__zzxMempoolState?.destroy?.();}});
   const {S,base}=await support(core);
   return S.mount(root,{id:ID,stateKey:"__zzxMempoolState",core,status:"[data-mp-status]",meta:"[data-mp-meta]",refresh:"[data-mp-refresh]",
    async prepare(){await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);for(const [global,path,v] of [["ZZXMempoolProvider","js/provider.js",6],["ZZXMempoolModel","js/model.js",6],["ZZXMempoolChart","js/chart.js",4]])await S.script(new URL(path,base).href,global,v);},
    
 initial:{model:null,hasGood:false},
 async load(force,state){const payload=await W.ZZXMempoolProvider.load(state.core,force),model=W.ZZXMempoolModel.build(payload);if(!Number.isFinite(model.vsize)&&!Number.isFinite(model.count))throw Error("No usable public mempool summary");return {payload,model,stale:payload.stale};},
 accept(r,state){state.model=r.model;state.hasGood=true;},render,
 setup(state){if("ResizeObserver" in W){const resize=new ResizeObserver(()=>{if(state.active&&state.model)draw(root,state);});const canvas=q(root,"[data-mp-canvas]");if(canvas)resize.observe(canvas);state.listen(W,"pagehide",()=>resize.disconnect());const destroy=state.destroy;state.destroy=()=>{resize.disconnect();destroy();};}}
 
   });
  }

  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
