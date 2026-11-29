/* __partials/widgets/spp/widget.js */
(function(){
  "use strict";
  const W=window,D=document,ID="spp";
  const q=(root,selector)=>root?.querySelector(selector);
  const set=(root,selector,value)=>{const el=q(root,selector),s=String(value??"—");if(el&&el.textContent!==s)el.textContent=s;};
  const finite=value=>W.ZZXWidgetBitcoinMath.finite(value);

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

  function fmt(v,digits=0,minDigits=0){
    const n=finite(v);
    return Number.isFinite(n)?n.toLocaleString(undefined,{minimumFractionDigits:minDigits,maximumFractionDigits:digits}):"—";
  }
  function pct01(v,digits=6){const n=finite(v);return Number.isFinite(n)?`${(n*100).toFixed(digits)}%`:"—"}
  function pct100(v,digits=3){const n=finite(v);return Number.isFinite(n)?`${n.toFixed(digits)}%`:"—"}
  function btc(v,digits=8){const n=finite(v);return Number.isFinite(n)?`${fmt(n,digits,digits)} BTC`:"—"}
  function sats(v,digits=2){const n=finite(v);return Number.isFinite(n)?`${fmt(n,digits)} sats`:"—"}
  function status(root,label,state){
    const el=q(root,"[data-spp-status]");
    if(el){el.textContent=label;el.setAttribute("data-status",state||"offline")}
  }

  function render(root,state){
    if(!state.snapshot)return;

    const m=W.ZZXSppModel.build({
      height:state.snapshot.height,
      issuedSats:state.snapshot.issued,
      populationModel:state.snapshot.populationModel,
      at:Date.now()
    });
    state.model=m;

    set(root,"[data-spp-current]",`${fmt(m.issuedSatsPerPerson,2)} sats/person`);
    set(root,"[data-spp-btc]",`${m.issuedBtcPerPerson.toFixed(8)} BTC`);
    set(root,"[data-spp-cap]",sats(m.nominalSatsPerPerson,2));
    set(root,"[data-spp-terminal]",sats(m.terminalSatsPerPerson,2));
    set(root,"[data-spp-remaining-person]",sats(m.remainingSatsPerPerson,2));

    set(root,"[data-spp-height]",fmt(m.height,0));
    set(root,"[data-spp-supply]",btc(m.issuedBtc,8));
    set(root,"[data-spp-remaining]",btc(m.remainingBtc,8));
    set(root,"[data-spp-progress]",pct01(m.progress,6));
    set(root,"[data-spp-terminal-supply]",`${fmt(W.ZZXSppConstants.terminalSupplyBtc,4,4)} BTC`);

    set(root,"[data-spp-pop]",fmt(m.population,0));
    set(root,"[data-spp-growth]",`${pct100(m.populationEstimate.annualGrowth*100,4)} / year`);
    set(root,"[data-spp-anchor]",`${m.populationEstimate.anchorYear} · ${fmt(state.snapshot.populationModel.anchorPopulation,0)}`);
    set(root,"[data-spp-pop-source]",`${state.snapshot.populationSource}${state.snapshot.populationLiveAnchor?" · live anchor":" · fallback anchor"}`);

    set(root,"[data-spp-people-issued-btc]",`${fmt(m.peoplePerIssuedBtc,2)} people / BTC`);
    set(root,"[data-spp-people-cap-btc]",`${fmt(m.peoplePerNominalBtc,2)} people / BTC`);
    set(root,"[data-spp-people-terminal-btc]",`${fmt(m.peoplePerTerminalBtc,2)} people / BTC`);
    set(root,"[data-spp-one-sat-share]",`${m.oneSatPopulationShare.toExponential(6)}% of world population`);

    set(root,"[data-spp-sub]",`height ${fmt(m.height,0)} · ${pct100(m.populationEstimate.annualGrowth*100,3)}/yr population model`);
    set(root,"[data-spp-meta]",`${state.snapshot.tipSource} · ${state.snapshot.populationSource} · ${state.snapshot.issuanceCrossChecked?"scheduled issuance cross-checked":"scheduled issuance calculated"}`);
    set(root,"[data-spp-updated]",`rendered ${new Date().toLocaleTimeString()}`);

    W.ZZXSppLatest={
      height:m.height,
      issued_sats:m.issuedSats.toString(),
      issued_btc:m.issuedBtc,
      remaining_sats:m.remainingSats.toString(),
      remaining_btc:m.remainingBtc,
      terminal_supply_sats:W.ZZXSppConstants.terminalSupplySats.toString(),
      terminal_supply_btc:W.ZZXSppConstants.terminalSupplyBtc,
      nominal_cap_sats:W.ZZXSppConstants.nominalCapSats.toString(),
      nominal_cap_btc:W.ZZXSppConstants.nominalCapBtc,
      population:m.population,
      population_source:state.snapshot.populationSource,
      population_live_anchor:state.snapshot.populationLiveAnchor,
      issued_sats_per_person:m.issuedSatsPerPerson,
      terminal_sats_per_person:m.terminalSatsPerPerson,
      nominal_sats_per_person:m.nominalSatsPerPerson,
      remaining_sats_per_person:m.remainingSatsPerPerson,
      issuance_progress:m.progress,
      rendered_at:Date.now()
    };
  }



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
    await ensurePublic(core);
    W.ZZXMempoolPublic.guard(root,{destroy(){root.__zzxSppState?.destroy?.();}});
    if(!root)return;
    try{
      const {S,base}=await support(core);
      const retry=root.querySelector("[data-spp-refresh]");if(retry)retry.onclick=null;
      return await S.mount(root,{
        id:ID,stateKey:"__zzxSppState",core,
        status:"[data-spp-status]",meta:"[data-spp-meta]",refresh:"[data-spp-refresh]",
        async prepare(){
          await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);
          for(const [name,path,version] of [["ZZXSppConstants","js/constants.js",6],
["ZZXSppDeps","js/deps.js",7],
["ZZXSppModel","js/model.js",6],
["ZZXSppProvider","js/provider.js",7]])await S.script(new URL(path,base).href,name,version);
        },
        
        initial:{snapshot:null,model:null},tickMs:1000,
        async load(force,state){return W.ZZXSppProvider.load(force,state.core);},accept(r,state){state.snapshot=r;},render,
        health(){return {label:"modeled",status:"warn"};},
        afterDraw(state){if(W.ZZXSppLatest){W.ZZXSppLatest.stale=!!state.error||!!state.result?.stale;W.ZZXSppLatest.fetched_at=state.readAt;}}

      });
    }catch(error){
      set(root,"[data-spp-status]","offline");q(root,"[data-spp-status]")?.setAttribute("data-status","error");
      set(root,"[data-spp-meta]",String(error?.message||error));
      const button=q(root,"[data-spp-refresh]");if(button){button.disabled=false;button.onclick=()=>boot(root,core);}
    }
  }
  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
