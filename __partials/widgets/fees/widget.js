// __partials/widgets/fees/widget.js
(function(){
  "use strict";

  const W=window,D=document,ID="fees";
  const UNIT_KEY="zzx.widget.fees.unit.v3";

  function q(root,sel){return root?root.querySelector(sel):null}
  function qa(root,sel){return root?[...root.querySelectorAll(sel)]:[]}

  function status(root,label,state){
    const el=q(root,"[data-fees-status]");
    if(!el)return;
    el.textContent=label;
    el.setAttribute("data-status",state||"offline");
  }

  function safeGet(){
    try{return localStorage.getItem(UNIT_KEY)}catch(_){return null}
  }

  function safeSet(value){
    try{localStorage.setItem(UNIT_KEY,value)}catch(_){}
  }

  async function ensureModules(core){
    const base=core?.widgetBase
      ? String(core.widgetBase(ID)).replace(/\/+$/g,"")
      : "/__partials/widgets/fees";

    for(const [globalName,minVersion,relative] of [
      ["ZZXFeesSources",2,"js/sources.js"],
      ["ZZXFeesFetch",2,"js/fetch.js"],
      ["ZZXFeesEstimator",4,"js/estimator.js"]
    ]){
      if(Number(W[globalName]?.__version||0)>=minVersion)continue;

      const raw=`${base}/${relative}`;
      const resolved=W.ZZXAPI?.url?W.ZZXAPI.url(raw):raw;
      const sep=resolved.includes("?")?"&":"?";
      const src=`${resolved}${sep}zzxmod=${minVersion}`;

      await new Promise((resolve,reject)=>{
        const s=D.createElement("script");
        s.src=src;
        s.defer=true;
        s.onload=resolve;
        s.onerror=reject;
        (D.head||D.documentElement).appendChild(s);
      });
    }
  }

  function unitSpec(state){
    return W.ZZXFeesSources.units.find(x=>x.id===state.unit)||W.ZZXFeesSources.units[0];
  }

  function fmtRate(value,unit){
    const v=W.ZZXFeesEstimator.convertSatVB(value,unit);
    if(!Number.isFinite(v))return "—";

    if(unit==="btc"){
      return v.toLocaleString(undefined,{
        minimumFractionDigits:8,
        maximumFractionDigits:12
      });
    }

    if(unit==="msat"||unit==="usat"){
      return Math.round(v).toLocaleString();
    }

    return Number(v).toLocaleString(undefined,{
      minimumFractionDigits:Number.isInteger(v)?0:3,
      maximumFractionDigits:3
    });
  }

  function rangeText(r,unit){
    if(!r)return "—";
    const lo=fmtRate(r.lo,unit);
    const hi=fmtRate(r.hi,unit);
    return lo===hi?lo:`${lo}–${hi}`;
  }

  function timeText(minutes){
    const n=Math.round(Number(minutes));
    if(!Number.isFinite(n))return "—";
    if(n<60)return `~${n} min`;
    if(n%1440===0)return `~${n/1440} d`;
    if(n%60===0)return `~${n/60} h`;
    return `~${Math.floor(n/60)}h ${n%60}m`;
  }

  function updateUnitLabels(root,state){
    const label=unitSpec(state).label;
    const button=q(root,"[data-fees-unit]");
    if(button)button.textContent=label;
    qa(root,"[data-fees-unit-text]").forEach(el=>el.textContent=label);
  }

  function renderEstimator(root,state){
    if(!state.model)return;

    const vbytes=Number(q(root,"[data-fees-vbytes]")?.value);
    const requestedMinutes=Number(q(root,"[data-fees-time]")?.value);
    const confirmations=Number(q(root,"[data-fees-confirmations]")?.value);
    const policy=q(root,"[data-fees-tier]")?.value||"auto";

    const plan=W.ZZXFeesEstimator.plan(
      state.model,
      requestedMinutes,
      confirmations,
      policy
    );

    const out=plan
      ? W.ZZXFeesEstimator.transaction(vbytes,plan.rateSatVB,state.priceUsd)
      : null;

    const main=q(root,"[data-fees-estimate]");
    const sub=q(root,"[data-fees-estimate-usd]");
    const planEl=q(root,"[data-fees-estimate-plan]");

    if(!out||!plan){
      if(main)main.textContent="—";
      if(sub)sub.textContent="invalid estimator input";
      if(planEl)planEl.textContent="—";
      return;
    }

    if(main){
      main.textContent=
        `${out.sats.toLocaleString()} sat · ${out.btc.toFixed(8)} BTC · `+
        `${fmtRate(plan.rateSatVB,"sat")} sat/vB`;
    }

    if(sub){
      sub.textContent=Number.isFinite(out.usd)
        ? out.usd.toLocaleString(undefined,{
            style:"currency",
            currency:"USD",
            maximumFractionDigits:2
          })
        : "USD unavailable";
    }

    if(planEl){
      if(policy==="auto"){
        const constraint=plan.constrained
          ? ` · requested ${timeText(plan.requestedTotalMinutes)} is below the ~${timeText(plan.minimumPracticalMinutes).replace(/^~/,"")} ${plan.confirmations}-confirmation block-time expectation`
          : "";

        planEl.textContent=
          `auto · ${plan.confirmations} conf · first confirmation target ${timeText(plan.firstConfirmationTargetMinutes)} · `+
          `${plan.bandLabel} · fractional ${fmtRate(plan.rateSatVB,"sat")} sat/vB · rounded-rate view ${plan.roundedSatVB} sat/vB${constraint}`;
      }else{
        planEl.textContent=
          `manual ${plan.bandLabel} · fractional ${fmtRate(plan.rateSatVB,"sat")} sat/vB · `+
          `rounded-rate view ${plan.roundedSatVB} sat/vB · inclusion remains probabilistic`;
      }
    }
  }

  function renderTable(root,state){
    const body=q(root,"[data-fees-body]");
    if(!body)return;
    body.replaceChildren();

    const labels=[
      ["instant","Instant"],
      ["fast","Fast"],
      ["high","High"],
      ["mid","Mid"],
      ["low","Low"],
      ["economy","Economy"],
      ["min","Minimum"]
    ];

    for(const [key,label] of labels){
      const rate=state.model.tiers[key];
      const tx=W.ZZXFeesEstimator.transaction(250,rate,NaN);
      const rounded=W.ZZXFeesEstimator.roundedRate(rate);

      const row=D.createElement("div");
      row.className="fees__row";
      row.setAttribute("role","row");

      const values=[
        label+(state.model.origins[key]==="derived"?" (estimate)":""),
        `${fmtRate(rate,state.unit)} ${unitSpec(state).label}`,
        Number.isFinite(rounded)?`${rounded} sat/vB`:"—",
        rangeText(state.model.ranges[key],state.unit),
        tx?`${tx.sats.toLocaleString()} sat`:"—"
      ];

      values.forEach((text,index)=>{
        const cell=D.createElement("div");
        cell.setAttribute("role","cell");
        if(index>0)cell.classList.add("fees__num");
        cell.textContent=text;
        row.appendChild(cell);
      });

      body.appendChild(row);
    }
  }

  function render(root,state){
    if(!state.model)return;

    updateUnitLabels(root,state);

    const map=[
      ["[data-fees-fast]",state.model.mean],
      ["[data-fees-instant]",state.model.tiers.instant],
      ["[data-fees-30m]",state.model.tiers.fast],
      ["[data-fees-1h]",state.model.tiers.low],
      ["[data-fees-min]",state.model.tiers.min]
    ];

    for(const [selector,value] of map){
      const el=q(root,selector);
      if(el)el.textContent=fmtRate(value,state.unit);
    }

    const price=q(root,"[data-fees-price]");
    if(price){
      price.textContent=Number.isFinite(state.priceUsd)
        ? `BTC/USD ${state.priceUsd.toLocaleString(undefined,{
            style:"currency",
            currency:"USD",
            maximumFractionDigits:0
          })}`
        : "BTC/USD —";
    }

    const sub=q(root,"[data-fees-sub]");
    if(sub){
      sub.textContent=
        "public API rates preserved · High and Mid are local estimates";
    }

    const meta=q(root,"[data-fees-meta]");
    if(meta){
      meta.textContent=
        `${state.feeSource||"configured mempool API"} · ${state.priceSource||"public price unavailable"} · `+
        `High/Mid and time targets are estimates · whole-sat transaction totals round upward`;
    }

    renderTable(root,state);
    renderEstimator(root,state);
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
   W.ZZXMempoolPublic.guard(root,{destroy(){root.__zzxFeesState?.destroy?.();}});
   const {S,base}=await support(core);
   return S.mount(root,{id:ID,stateKey:"__zzxFeesState",core,status:"[data-fees-status]",meta:"[data-fees-meta]",refresh:"[data-fees-refresh]",
    async prepare(){await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);for(const [global,path,v] of [["ZZXFeesSources","js/sources.js",3],["ZZXFeesFetch","js/fetch.js",4],["ZZXFeesEstimator","js/estimator.js",5]])await S.script(new URL(path,base).href,global,v);},
    
 initial:{unit:"sat",model:null,priceUsd:NaN,priceSource:"",feeSource:""},
 health(state){return {label:state.result?.stale?"stale":"live",status:state.result?.stale?"warn":"ok"};},
 async load(force,state){const fees=await W.ZZXFeesFetch.recommended(state.core,force);const price=await W.ZZXFeesFetch.price();const model=W.ZZXFeesEstimator.build(fees.data);if(!model.sourceValues.length)throw Error("No usable public fee recommendations");return {model,priceUsd:price.value,priceSource:price.source,feeSource:fees.source,stale:W.ZZXMempoolPublic.current().stale};},
 accept(r,state){Object.assign(state,r);},render,
 setup(state){const saved=safeGet();if(["sat","btc","msat","usat"].includes(saved))state.unit=saved;
 state.listen(q(root,"[data-fees-unit]"),"click",()=>{const units=W.ZZXFeesSources?.units;if(!units)return;const index=units.findIndex(v=>v.id===state.unit);state.unit=units[(index+1)%units.length].id;safeSet(state.unit);state.draw();});
 for(const selector of ["[data-fees-vbytes]","[data-fees-time]","[data-fees-confirmations]","[data-fees-tier]"]){const input=q(root,selector);state.listen(input,input?.tagName==="SELECT"?"change":"input",()=>{if(state.model)renderEstimator(root,state);});}}
 
   });
  }

  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
