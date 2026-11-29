/* __partials/widgets/themarketbtccreated/widget.js */
(function(){
  "use strict";
  const W=window,D=document,ID="themarketbtccreated";
  const q=(root,selector)=>root?.querySelector(selector);
  const set=(root,selector,value)=>{const el=q(root,selector),s=String(value??"—");if(el&&el.textContent!==s)el.textContent=s;};
  const finite=value=>W.ZZXWidgetBitcoinMath.finite(value);

  const scriptURL=D.currentScript?.src;
  async function support(core){
    const raw=core?.widgetBase?String(core.widgetBase(ID)).replace(/\/+$/,"")+"/":scriptURL?new URL(".",scriptURL).href:"/__partials/widgets/"+ID+"/";
    const resolved=W.ZZXAPI?.url&&!/^https?:/i.test(raw)?W.ZZXAPI.url(raw):raw;
    const base=new URL(resolved,D.baseURI),url=new URL("../_shared/zzx-widget-session-v1.js?zzx-repair=20261129-1",base).href;
    if(!W.ZZXWidgetSessionV1){
      W.__zzxWidgetSessionLoadsV1 ||= new Map();
      if(!W.__zzxWidgetSessionLoadsV1.has(url)){
        const task=new Promise((done,fail)=>{
          const script=D.createElement("script");let timer;
          function finish(error){W.clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();fail(error);}else done();}
          script.src=url;script.async=true;
          script.onload=()=>finish(W.ZZXWidgetSessionV1?.__version>=1?null:new Error("Widget support did not initialize"));
          script.onerror=()=>finish(new Error("Install 00-nine-widget-support.zip before this module"));
          timer=W.setTimeout(()=>finish(new Error("Widget support loading timed out")),10000);
          (D.head||D.documentElement).appendChild(script);
        });
        W.__zzxWidgetSessionLoadsV1.set(url,task);
        task.catch(()=>W.__zzxWidgetSessionLoadsV1.delete(url));
      }
      await W.__zzxWidgetSessionLoadsV1.get(url);
    }
    return {S:W.ZZXWidgetSessionV1,base};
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

  function int(v){
    const n=finite(v);
    return Number.isFinite(n)
      ? Math.trunc(n).toLocaleString()
      : "—";
  }

  function usd(v,digits=2){
    const n=finite(v);
    return Number.isFinite(n)
      ? n.toLocaleString(undefined,{
          style:"currency",
          currency:"USD",
          minimumFractionDigits:digits,
          maximumFractionDigits:digits
        })
      : "—";
  }

  function usd0(v){
    const n=finite(v);
    return Number.isFinite(n)
      ? n.toLocaleString(undefined,{
          style:"currency",
          currency:"USD",
          maximumFractionDigits:0
        })
      : "—";
  }

  function fixed(v,digits=8){
    const n=finite(v);
    return Number.isFinite(n)
      ? n.toLocaleString(undefined,{
          minimumFractionDigits:digits,
          maximumFractionDigits:digits
        })
      : "—";
  }

  function pct(v,digits=2){
    const n=finite(v);
    return Number.isFinite(n)
      ? `${n.toFixed(digits)}%`
      : "—";
  }

  function date(value){
    const d=new Date(String(value||""));
    if(!Number.isFinite(d.getTime()))return "—";

    return d.toLocaleString(undefined,{
      year:"numeric",
      month:"short",
      day:"2-digit",
      hour:"2-digit",
      minute:"2-digit"
    });
  }

  function countdown(value){
    const n=finite(value);
    if(!Number.isFinite(n))return "—";

    const total=Math.max(0,Math.trunc(n));
    const days=Math.floor(total/86400);
    const hours=Math.floor((total%86400)/3600);
    const minutes=Math.floor((total%3600)/60);
    const seconds=total%60;

    return `${days}d ${hours}h ${minutes}m ${seconds}s`;
  }

  function status(root,label,state){
    const el=q(root,"[data-tmbtc-status]");
    if(!el)return;
    el.textContent=label;
    el.setAttribute("data-status",state||"offline");
  }

  function render(root,state){
    const r=state.result;
    const m=r.model;
    const n=m.network;

    set(
      root,
      "[data-tmbtc-headline]",
      `${usd(m.adjusted)} appraised vs ${usd(m.spot)} spot`
    );

    set(
      root,
      "[data-tmbtc-sub]",
      `baseline ${usd(m.theoretical)} · DeadOPop +${usd0(m.deadLoss)}`
    );

    set(root,"[data-tmbtc-total]",usd(m.adjusted));
    set(root,"[data-tmbtc-actual]",usd(m.spot));
    set(
      root,
      "[data-tmbtc-totaldelta]",
      `${usd(m.totalDeltaUSD)} · ${pct(m.totalDeltaPct)}`
    );
    set(
      root,
      "[data-tmbtc-capture]",
      `${pct(m.capturePct)}`
    );

    set(root,"[data-tmbtc-time]",date(m.updatedAt));
    set(root,"[data-tmbtc-height]",int(n.height));
    set(root,"[data-tmbtc-global]",usd0(m.globalCap));
    set(root,"[data-tmbtc-btccap]",usd0(m.btcCap));
    set(root,"[data-tmbtc-alts]",usd0(m.shitcoinCap));
    set(root,"[data-tmbtc-deado]",usd0(m.deadLoss));

    set(
      root,
      "[data-tmbtc-deadocoverage]",
      `${int(m.deadValued)} valued / ${int(m.deadTotal)} dead · ${pct(m.deadCoverage)} coverage · ${int(m.deadUnvalued)} pending`
    );

    set(root,"[data-tmbtc-price]",usd(m.theoretical));
    set(root,"[data-tmbtc-actual-detail]",usd(m.spot));
    set(
      root,
      "[data-tmbtc-delta]",
      `${usd(m.deltaUSD)} · ${pct(m.deltaPct)}`
    );
    set(root,"[data-tmbtc-invdelta]",pct(m.invDeltaPct));

    set(root,"[data-tmbtc-total-detail]",usd(m.adjusted));
    set(
      root,
      "[data-tmbtc-totaldelta-detail]",
      `${usd(m.totalDeltaUSD)} · ${pct(m.totalDeltaPct)}`
    );
    set(
      root,
      "[data-tmbtc-invtotaldelta]",
      pct(m.invTotalDeltaPct)
    );
    set(
      root,
      "[data-tmbtc-capture-detail]",
      `${pct(m.capturePct)} / ${pct(m.inverseCapturePct)}`
    );
    set(
      root,
      "[data-tmbtc-multiple]",
      Number.isFinite(finite(m.multiple))?`${m.multiple.toFixed(4)}× spot`:"—"
    );

    set(root,"[data-tmbtc-supply]",`${fixed(m.supply)} BTC`);
    set(
      root,
      "[data-tmbtc-remaining]",
      `${fixed(n.remaining)} BTC · ${pct(n.remainingPct,6)}`
    );
    set(
      root,
      "[data-tmbtc-yearmine]",
      `${fixed(n.minedYear)} BTC`
    );
    set(
      root,
      "[data-tmbtc-reward]",
      `${fixed(n.reward)} BTC`
    );
    set(
      root,
      "[data-tmbtc-nextreward]",
      `${fixed(n.nextReward)} BTC`
    );
    set(
      root,
      "[data-tmbtc-halving]",
      n.nextHalving===null?"none — scheduled issuance complete":`#${int(n.nextHalving)} · ${int(n.blocksRemaining)} blocks · ${date(n.halvingAt)} (estimate)`
    );
    set(
      root,
      "[data-tmbtc-countdown]",
      countdown(n.nextHalving===null?NaN:(Date.parse(n.halvingAt)-Date.now())/1000)
    );

    set(
      root,
      "[data-tmbtc-source]",
      `${r.transport} · schema ${m.schemaVersion} · market ${m.marketSource} · block ${m.blockSource}`
    );

    set(
      root,
      "[data-tmbtc-meta]",
      m.warning
    );

    W.ZZXTheMarketBTCCreatedLatest={
      ...m,
      transport:r.transport,
      stale:!!r.stale,
      source:r.source
    };


  }


  async function boot(root,core){
    if(!root)return;
    try{
      const {S,base}=await support(core);
      const retry=root.querySelector("[data-tmbtc-refresh]");if(retry)retry.onclick=null;
      return await S.mount(root,{
        id:ID,stateKey:"__zzxTheMarketBTCCreatedState",core,
        status:"[data-tmbtc-status]",meta:"[data-tmbtc-meta]",refresh:"[data-tmbtc-refresh]",
        async prepare(){
          await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);
          for(const [name,path,version] of [["ZZXTheMarketBTCCreatedSources","js/sources.js",5],
["ZZXTheMarketBTCCreatedFetch","js/fetch.js",5],
["ZZXTheMarketBTCCreatedModel","js/model.js",5],
["ZZXTheMarketBTCCreatedProvider","js/provider.js",6]])await S.script(new URL(path,base).href,name,version);
        },
        
        tickMs:1000,async load(force,state){return W.ZZXTheMarketBTCCreatedProvider.load(force,state.core);},
        accept(r,state){
          const prior=state.result?.model?.network,next=r.model.network;
          if(prior&&prior.height===next.height&&prior.nextHalving===next.nextHalving)next.halvingAt=prior.halvingAt;
        },render,
        setup(state){state.listen(W,"zzx:canonical-bitcoin-price",()=>{
          if(!state.result?.model)return;
          state.result={...state.result,model:W.ZZXTheMarketBTCCreatedProvider.applyCanonicalSpot(state.result.model)};state.draw();
        });},
        afterDraw(state){if(W.ZZXTheMarketBTCCreatedLatest)W.ZZXTheMarketBTCCreatedLatest.stale=!!state.error||!!state.result?.stale;}

      });
    }catch(error){
      set(root,"[data-tmbtc-status]","offline");q(root,"[data-tmbtc-status]")?.setAttribute("data-status","error");
      set(root,"[data-tmbtc-meta]",String(error?.message||error));
      const button=q(root,"[data-tmbtc-refresh]");if(button){button.disabled=false;button.onclick=()=>boot(root,core);}
    }
  }
  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
