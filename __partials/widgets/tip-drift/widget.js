/* __partials/widgets/tip-drift/widget.js */
(function(){
  "use strict";
  const W=window,D=document,ID="tip-drift";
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

  function minutes(seconds,digits=2){
    const n=finite(seconds);
    return Number.isFinite(n)
      ? `${(n/60).toFixed(digits)}m`
      : "—";
  }

  function signedMinutes(seconds,digits=2){
    const n=finite(seconds);
    if(!Number.isFinite(n))return "—";

    const m=n/60;
    return `${m>=0?"+":""}${m.toFixed(digits)}m`;
  }

  function tzLabel(){
    try{
      return Intl.DateTimeFormat().resolvedOptions().timeZone||"Local";
    }catch(_){
      return "Local";
    }
  }

  function fmtUTC(tsSec){
    const d=new Date(Number(tsSec)*1000);
    if(!Number.isFinite(d.getTime()))return "—";

    return d.toLocaleString("en-CA",{
      timeZone:"UTC",
      year:"numeric",
      month:"2-digit",
      day:"2-digit",
      hour:"2-digit",
      minute:"2-digit",
      second:"2-digit",
      hour12:false
    })+" UTC";
  }

  function fmtLocal(tsSec){
    const d=new Date(Number(tsSec)*1000);
    if(!Number.isFinite(d.getTime()))return "—";

    return d.toLocaleString(undefined,{
      year:"numeric",
      month:"2-digit",
      day:"2-digit",
      hour:"2-digit",
      minute:"2-digit",
      second:"2-digit"
    });
  }

  function status(root,label,state){
    const el=q(root,"[data-td-status]");
    if(!el)return;
    el.textContent=label;
    el.setAttribute("data-status",state||"offline");
  }

  function applyDriftState(root,selector,seconds){
    const el=q(root,selector);
    if(!el)return;

    const state=W.ZZXTipDriftModel.driftState(seconds);
    el.setAttribute("data-drift-state",state);
  }

  function render(root,state){
    const r=state.result;
    const m={...r.model,ageSec:Date.now()/1000-r.model.tipTimestamp};

    set(root,"[data-td-height]",int(m.height));
    set(
      root,
      "[data-td-sub]",
      `UTC + ${tzLabel()} · ${r.source}`
    );

    set(root,"[data-td-age]",minutes(m.ageSec,1));
    set(root,"[data-td-avg]",minutes(m.avgSec,2));
    set(
      root,
      "[data-td-avg-drift]",
      signedMinutes(m.avgDriftSec,2)
    );
    set(
      root,
      "[data-td-last-drift]",
      signedMinutes(m.lastDriftSec,2)
    );

    set(
      root,
      "[data-td-tip-utc]",
      fmtUTC(m.tipTimestamp)
    );

    set(
      root,
      "[data-td-tip-local]",
      `${tzLabel()} · ${fmtLocal(m.tipTimestamp)}`
    );

    set(
      root,
      "[data-td-last]",
      `${minutes(m.lastSec,2)} · Δ10 ${signedMinutes(m.lastDriftSec,2)}`
    );

    set(
      root,
      "[data-td-sample]",
      `${m.sampleBlocks} blocks · ${m.sampleIntervals} completed intervals`
    );

    set(
      root,
      "[data-td-source]",
      `${r.source} · ${r.transport}`
    );

    set(
      root,
      "[data-td-meta]",
      "signed header age + consecutive header intervals · "+state.pollMs/1000+"s refresh"
    );

    applyDriftState(
      root,
      "[data-td-avg-drift]",
      m.avgDriftSec
    );

    applyDriftState(
      root,
      "[data-td-last-drift]",
      m.lastDriftSec
    );

    W.ZZXTipDriftLatest={
      ...m,
      source:r.source,
      transport:r.transport,
      updated_at:Date.now()
    };


  }


  async function boot(root,core){
    if(!root)return;
    try{
      const {S,base}=await support(core);
      const retry=root.querySelector("[data-td-refresh]");if(retry)retry.onclick=null;
      return await S.mount(root,{
        id:ID,stateKey:"__zzxTipDriftState",core,
        status:"[data-td-status]",meta:"[data-td-meta]",refresh:"[data-td-refresh]",
        async prepare(){
          await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);
          for(const [name,path,version] of [["ZZXTipDriftSources","js/sources.js",5],
["ZZXTipDriftFetch","js/fetch.js",5],
["ZZXTipDriftModel","js/model.js",5],
["ZZXTipDriftProvider","js/provider.js",5]])await S.script(new URL(path,base).href,name,version);
        },
        
        initial:{windowBlocks:8},tickMs:1000,
        async load(force,state){return W.ZZXTipDriftProvider.load(state.core,force,state.windowBlocks);},render,
        health(state){const m=state.result.model;return m.gaps||m.invalid||!m.sampleIntervals?{label:"partial",status:"warn"}:{label:"live",status:"ok"};},
        setup(state){sampleSetup(state,s=>{s.result={...s.result,model:W.ZZXTipDriftModel.build(undefined,s.result.blocks,Date.now()/1000,s.windowBlocks)};});},
        afterDraw(state){if(W.ZZXTipDriftLatest)W.ZZXTipDriftLatest.stale=!!state.error||!!state.result?.stale;}

      });
    }catch(error){
      set(root,"[data-td-status]","offline");q(root,"[data-td-status]")?.setAttribute("data-status","error");
      set(root,"[data-td-meta]",String(error?.message||error));
      const button=q(root,"[data-td-refresh]");if(button){button.disabled=false;button.onclick=()=>boot(root,core);}
    }
  }
  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
