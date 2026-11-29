/* __partials/widgets/mining-rewards/widget.js */
(function(){
  "use strict";
  const W=window,D=document,ID="mining-rewards";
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

  const TOP_N=25,PAGE_SIZE=5;
  function btc(v) {
    const n=finite(v);
    return Number.isFinite(n)
      ? n.toLocaleString(undefined,{minimumFractionDigits:4,maximumFractionDigits:8})
      : "—";
  }

  function usd(v) {
    const n=finite(v);
    return Number.isFinite(n)
      ? n.toLocaleString(undefined,{style:"currency",currency:"USD",maximumFractionDigits:0})
      : "—";
  }

  function status(root,label,state) {
    const el=q(root,"[data-mr-status]");
    if (!el) return;
    el.textContent=label;
    el.setAttribute("data-status",state||"offline");
  }

  function renderRows(root,state) {
    const body=q(root,"[data-mr-body]");
    if (!body) return;

    body.replaceChildren();

    const rows=(state.model?.rows || []).slice(0,TOP_N);
    const pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
    state.page=Math.max(0,Math.min(state.page,pages-1));

    const start=state.page*PAGE_SIZE;
    const slice=rows.slice(start,start+PAGE_SIZE);

    if (!slice.length) {
      const empty=D.createElement("div");
      empty.className="mining-rewards__empty";
      empty.textContent="No mining pool data available.";
      body.appendChild(empty);
    } else {
      slice.forEach((row,index)=>{
        const line=D.createElement("div");
        line.className="mining-rewards__row";
        line.setAttribute("role","row");

        const values=[
          String(start+index+1),
          row.name,
          Number.isFinite(row.blocks) ? Math.round(row.blocks).toLocaleString() : "—",
          Number.isFinite(row.share) ? `${(row.share*100).toFixed(2)}%` : "—",
          btc(row.btc),
          usd(row.usd)
        ];

        values.forEach((value,i)=>{
          const cell=D.createElement("div");
          cell.setAttribute("role","cell");
          if (i>=2) cell.classList.add("mining-rewards__num");
          cell.textContent=value;

          if (i===1 && row.mode && row.mode !== "reported") {
            const badge=D.createElement("span");
            badge.className="mining-rewards__badge";
            badge.textContent="est";
            badge.title=row.mode;
            cell.appendChild(badge);
          }

          line.appendChild(cell);
        });

        body.appendChild(line);
      });
    }

    q(root,"[data-mr-page]").textContent=`page ${state.page+1} / ${pages}`;
    q(root,"[data-mr-prev]").disabled=state.page<=0;
    q(root,"[data-mr-next]").disabled=state.page>=pages-1;
  }

  function render(root,state) {
    const m=state.model;
    if (!m) return;

    q(root,"[data-mr-summary]").textContent=
      `${m.partial?"known subtotal ":""}${btc(m.totalBTC)} BTC · ${usd(m.totalUSD)}`;

    q(root,"[data-mr-sub]").textContent=
      `top ${Math.min(TOP_N,m.rows.length)} pools/miners · ${
        m.rows.some(r=>r.mode!=="reported") ? "includes explicitly marked estimates" : "reported rewards where available"
      }`;

    q(root,"[data-mr-blocks]").textContent=Math.round(m.totalBlocks).toLocaleString();
    q(root,"[data-mr-subsidy]").textContent=Number.isFinite(m.subsidyBTC)?`${m.subsidyBTC.toFixed(8)} BTC`:"—";
    q(root,"[data-mr-fees]").textContent=Number.isFinite(m.avgFeeSats)?`${Math.round(m.avgFeeSats).toLocaleString()} sat`:"—";
    q(root,"[data-mr-price]").textContent=usd(m.priceUsd);

    q(root,"[data-mr-meta]").textContent=
      `${state.poolSource || "pool source unavailable"} · ${state.priceSource || "USD unavailable"} · read ${new Date(state.readAt).toLocaleTimeString()}${state.optionalErrors.length?" · "+state.optionalErrors.join(" · "):""}`;

    renderRows(root,state);

  }


  async function boot(root,core){
    if(!root)return;
    try{
      const {S,base}=await support(core);
      const retry=root.querySelector("[data-mr-refresh]");if(retry)retry.onclick=null;
      return await S.mount(root,{
        id:ID,stateKey:"__zzxMiningRewardsState",core,
        status:"[data-mr-status]",meta:"[data-mr-meta]",refresh:"[data-mr-refresh]",
        async prepare(){
          await S.script(new URL("../_shared/zzx-widget-bitcoin-math-v1.js",base).href,"ZZXWidgetBitcoinMath",1);
          for(const [name,path,version] of [["ZZXMiningRewardSources","js/sources.js",3],
["ZZXMiningRewardsFetch","js/fetch.js",4],
["ZZXMiningRewardsModel","js/model.js",2]])await S.script(new URL(path,base).href,name,version);
        },
        
        initial:{model:null,page:0,poolRows:[],subsidyBTC:NaN,avgFeeSats:NaN,priceSource:"",poolSource:"",optionalErrors:[]},
        async load(force,state){
          const sources=W.ZZXMiningRewardSources.list(state.core),F=W.ZZXMiningRewardsFetch;
          const results=await Promise.allSettled([F.fetchPools(sources.pools24h,force),F.fetchPrice(sources.price,force),F.fetchFeeSummary(sources.blockFees,force),S.tip(force,state.core),S.recent(force,state.core)]);
          if(results[0].status!=="fulfilled")throw results[0].reason;
          const pools=results[0].value,price=results[1].status==="fulfilled"?results[1].value:null;
          let avgFeeSats=results[2].status==="fulfilled"?finite(results[2].value.avgFeeSats):NaN;
          if(!Number.isFinite(avgFeeSats)&&results[4].status==="fulfilled"){
            const fees=results[4].value.blocks.map(b=>finite(b?.extras?.totalFees??b?.total_fees)).filter(n=>Number.isFinite(n)&&n>=0);
            if(fees.length)avgFeeSats=fees.reduce((a,b)=>a+b,0)/fees.length;
          }
          const subsidyBTC=results[3].status==="fulfilled"?Number(W.ZZXWidgetBitcoinMath.subsidy(results[3].value.height))/1e8:NaN;
          const model=W.ZZXMiningRewardsModel.build(pools.rows,{subsidyBTC,avgFeeSats,priceUsd:price?.price});
          const optionalErrors=[];if(!price)optionalErrors.push("USD unavailable");if(!Number.isFinite(avgFeeSats))optionalErrors.push("fees unavailable; subsidy-only estimates");if(!Number.isFinite(subsidyBTC))optionalErrors.push("subsidy unavailable");
          return {model,poolRows:pools.rows,subsidyBTC,avgFeeSats,poolSource:pools.source,priceSource:price?.source||"",optionalErrors};
        },
        accept(r,state){Object.assign(state,r);},render,
        health(state){return state.model.partial||state.optionalErrors.length||state.model.rows.some(r=>r.mode!=="reported")?{label:"estimated / partial",status:"warn"}:{label:"live",status:"ok"};},
        setup(state){
          state.listen(q(state.root,"[data-mr-prev]"),"click",()=>{state.page=Math.max(0,state.page-1);renderRows(state.root,state);});
          state.listen(q(state.root,"[data-mr-next]"),"click",()=>{state.page++;renderRows(state.root,state);});
          state.listen(W,"zzx:canonical-bitcoin-price",event=>{
            const value=finite(event?.detail?.price_usd??event?.detail?.priceUsd);if(!(value>0)||!state.poolRows.length)return;
            state.priceSource=String(event?.detail?.label||"BitAvg");state.optionalErrors=state.optionalErrors.filter(x=>x!=="USD unavailable");
            state.model=W.ZZXMiningRewardsModel.build(state.poolRows,{subsidyBTC:state.subsidyBTC,avgFeeSats:state.avgFeeSats,priceUsd:value});state.draw();
          });
        }

      });
    }catch(error){
      set(root,"[data-mr-status]","offline");q(root,"[data-mr-status]")?.setAttribute("data-status","error");
      set(root,"[data-mr-meta]",String(error?.message||error));
      const button=q(root,"[data-mr-refresh]");if(button){button.disabled=false;button.onclick=()=>boot(root,core);}
    }
  }
  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
