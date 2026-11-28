(function(){
  "use strict";
  const W=window,D=document;
  if(W.ZZXBitcoinTickerCharts?.__version>=4)return;

  const SHARED=[
    ["ZZXHistoryClient","/__partials/widgets/_shared/zzx-history-client.js",7],
    ["ZZXChartEngine","/__partials/widgets/_shared/zzx-chart-engine.js",5]
  ];

  function resolved(path){return W.ZZXAPI?.url?W.ZZXAPI.url(path):path}

  function loadScript(path,test,version){
    if(test())return Promise.resolve();

    return new Promise((done,fail)=>{
      const src=resolved(path);
      const address=new URL(src,location.href);
      if(version)address.searchParams.set("zzxdep",String(version));
      const target=address.href;
      const existing=[...D.scripts].find(s=>s.src===target);

      if(existing){
        let n=0;
        const poll=()=>{
          if(test())return done();
          if(++n>300)return fail(new Error(`${path} global unavailable`));
          setTimeout(poll,25);
        };
        poll();
        return;
      }

      const s=D.createElement("script");
      s.src=target;s.defer=true;
      const timeout=W.setTimeout(()=>{s.remove();fail(new Error(`${path} timed out`));},12000);
      s.addEventListener("load",()=>W.clearTimeout(timeout),{once:true});
      s.addEventListener("error",()=>W.clearTimeout(timeout),{once:true});
      s.addEventListener("load",()=>test()?done():fail(new Error(`${path} loaded without global`)),{once:true});
      s.addEventListener("error",()=>fail(new Error(`failed to load ${path}`)),{once:true});
      (D.head||D.documentElement).appendChild(s);
    });
  }

  async function ensureShared(){
    for(const [name,path,version] of SHARED){
      await loadScript(
        path,
        ()=>Number(W[name]?.__version||0)>=Number(version||1),version
      );
    }
  }

  async function json(path){
    const target=resolved(path);
    if(W.ZZXAPI?.jsonStrict){
      return await W.ZZXAPI.jsonStrict(target,{cacheBust:true,timeoutMs:8000,retries:1});
    }
    const r=await fetch(target,{cache:"no-store"});
    if(!r.ok)throw new Error(`HTTP ${r.status}`);
    return await r.json();
  }

  function populateRecipes(root,recipes){
    const select=root.querySelector("[data-chart-recipe]");
    if(!select)return;
    select.replaceChildren();

    for(const recipe of recipes){
      const o=D.createElement("option");
      o.value=recipe.id;
      o.textContent=recipe.label;
      select.appendChild(o);
    }

    const preferred=recipes.find(r=>r.id==="price__raw__line")||recipes[0];
    if(preferred)select.value=preferred.id;
  }

  async function populateSources(root){
    const select=root.querySelector("[data-chart-source]");
    if(!select)return;

    const current=select.value;
    const values=new Map([
      ["bpi","BPI"],
      ["global-bpi","Global BPI"]
    ]);

    try{
      const result=await W.ZZXHistoryClient.sources();
      for(const row of result.sources||[]){
        const id=String(row.source||"");
        if(id&&!values.has(id))values.set(id,id);
      }
    }catch(_){}

    const tickerSource=root.querySelector("[data-source-select]");
    if(tickerSource){
      for(const o of tickerSource.options){
        const id=String(o.value||"");
        if(id.startsWith("exchange:")){
          const source=id.slice("exchange:".length);
          values.set(source,o.textContent.replace(/^Exchange · /,""));
        }
      }
    }

    select.replaceChildren();
    for(const [id,label] of values){
      const o=D.createElement("option");
      o.value=id;o.textContent=label;
      select.appendChild(o);
    }

    if(current&&[...select.options].some(o=>o.value===current))select.value=current;
    else if(W.ZZXBPISelection?.sourceType==="global-bpi")select.value="global-bpi";
    else if(W.ZZXBPISelection?.sourceType==="exchange")select.value=W.ZZXBPISelection.exchangeId||"bpi";
    else select.value="bpi";
  }

  function recipeFor(state,id){
    return state.recipes.find(r=>r.id===id)||state.recipes[0];
  }

  async function refresh(root,state){
    if(state.busy){state.queued=true;return;}
    state.busy=true;

    const status=root.querySelector("[data-chart-status]");
    const button=root.querySelector("[data-chart-refresh]");
    if(button)button.disabled=true;
    if(status)status.textContent="loading history";

    let requestKey;
    const currentKey=()=>["source","timeframe","resolution","recipe"].map(name=>root.querySelector(`[data-chart-${name}]`)?.value||"").join("|");
    try{
      requestKey=currentKey();
      const source=root.querySelector("[data-chart-source]")?.value||"global-bpi";
      const timeframe=root.querySelector("[data-chart-timeframe]")?.value||"24h";
      const resolution=root.querySelector("[data-chart-resolution]")?.value||"auto";
      const recipe=recipeFor(state,root.querySelector("[data-chart-recipe]")?.value);

      const data=await W.ZZXHistoryClient.series({
        source,timeframe,resolution,maxPoints:6000
      });

      if(!root.isConnected||requestKey!==currentKey()){state.queued=true;return;}
      if(!Array.isArray(data.points)||!data.points.length)throw new Error("No history samples for selected source/timeframe");
      state.source=source;
      state.recipe=recipe;
      // Keep the view on periodic reconciliation; reset for changed controls.
      const preserve=state.appliedKey===requestKey;
      state.appliedKey=requestKey;
      state.chart.setData(data.points||[],recipe,{preserveView:preserve,followRight:true});
      requestAnimationFrame(()=>state.chart.resize?.());

      if(status){
        status.textContent=`${data.points?.length||0} points · ${data.resolution||resolution} · ${recipe.label} · ${data.transport||"history"}`;
      }

      const range=root.querySelector("[data-chart-range]");
      if(range&&data.points?.length){
        range.textContent=`${new Date(data.points[0].t).toLocaleString()} → ${new Date(data.points[data.points.length-1].t).toLocaleString()}`;
      }else if(range){
        range.textContent="—";
      }
    }catch(error){
      if(requestKey===currentKey()&&status){
        status.textContent=`history unavailable · ${state.chart.points?.length?"previous series retained · ":""}${String(error?.message||error)}`;
      }
    }finally{
      state.busy=false;
      if(button)button.disabled=false;
      if(state.queued&&root.isConnected){state.queued=false;W.setTimeout(()=>refresh(root,state),0);}
    }
  }

  function sourceForSelection(detail){
    if(!detail||typeof detail!=="object")return null;
    if(detail.sourceType==="exchange")return detail.exchangeId||null;
    return detail.sourceId||detail.sourceType||null;
  }

  function appendLiveSelection(root,state,detail){
    const panel=root.querySelector('[data-panel="charts"]');
    if(!panel||panel.hidden||D.visibilityState==="hidden")return;

    const selected=root.querySelector("[data-chart-source]")?.value||state.source||"bpi";
    const incoming=sourceForSelection(detail);
    if(!incoming||incoming!==selected)return;

    const price=Number(detail.priceUsd);
    if(!(Number.isFinite(price)&&price>0))return;

    const volume=detail.volumeBtc==null?NaN:Number(detail.volumeBtc);
    const sourceTime=detail.sourceTimestamp||detail.timestamp;
    const t=sourceTime?new Date(sourceTime).getTime():NaN;
    if(detail.stale||!Number.isFinite(t)||Date.now()-t>W.ZZXBitcoinTickerConstants.staleAfterMs||t>Date.now())return;
    if(t-Number(state.lastLiveAt||0)<500)return;
    state.lastLiveAt=t;

    const recipe=recipeFor(
      state,
      root.querySelector("[data-chart-recipe]")?.value
    );

    state.chart.append({
      t,
      open:price,
      high:price,
      low:price,
      close:price,
      price,
      volume_24h_btc:Number.isFinite(volume)?volume:null,
      high_24h:detail.highUsd!=null&&Number.isFinite(Number(detail.highUsd))?Number(detail.highUsd):null,
      low_24h:detail.lowUsd!=null&&Number.isFinite(Number(detail.lowUsd))?Number(detail.lowUsd):null
    },recipe,{maxPoints:6000,followRight:true});

    const status=root.querySelector("[data-chart-status]");
    if(status){
      status.textContent=`${state.chart.points?.length||0} points · live edge · ${recipe.label}`;
    }

    const range=root.querySelector("[data-chart-range]");
    if(range&&state.chart.points?.length){
      const points=state.chart.points;
      range.textContent=`${new Date(points[0].t).toLocaleString()} → ${new Date(points[points.length-1].t).toLocaleString()}`;
    }
  }

  async function mount(root){
    await ensureShared();

    const presetData=await json("/__partials/widgets/bitcoin-ticker/chart-presets.json");
    const recipes=Array.isArray(presetData?.recipes)?presetData.recipes:[];
    if(!recipes.length)throw new Error("chart preset registry unavailable");

    populateRecipes(root,recipes);
    await populateSources(root);

    const canvas=root.querySelector("[data-chart-canvas]");
    const tooltip=root.querySelector("[data-chart-tooltip]");
    if(!canvas)throw new Error("chart canvas missing");

    const state={
      recipes,
      chart:new W.ZZXChartEngine.Chart(canvas,tooltip),
      busy:false,
      refreshTimer:null,
      source:null,
      recipe:null,
      lastLiveAt:0
    };
    root.__zzxTickerChartState=state;

    for(const sel of [
      "[data-chart-source]",
      "[data-chart-timeframe]",
      "[data-chart-resolution]",
      "[data-chart-recipe]"
    ]){
      root.querySelector(sel)?.addEventListener("change",()=>refresh(root,state));
    }

    root.querySelector("[data-chart-refresh]")?.addEventListener("click",()=>refresh(root,state));
    root.querySelector("[data-chart-reset]")?.addEventListener("click",()=>state.chart.resetZoom());

    const subscriptions=new AbortController();
    W.addEventListener("zzx:bpi-selection",event=>{
      appendLiveSelection(root,state,event?.detail);
    },{signal:subscriptions.signal});

    W.addEventListener("zzx:bitcoin-ticker-panel",event=>{
      if(event?.detail?.root!==root||event?.detail?.panel!=="charts"||event?.detail?.open!==true)return;
      requestAnimationFrame(()=>state.chart.resize?.());
      refresh(root,state);
    },{signal:subscriptions.signal});

    // Keep Chart Lab responsive without refetching a full multi-thousand-point
    // history payload every market tick. Live ticker state updates elsewhere;
    // the historical series is reconciled on a bounded cadence only while the
    // pane is actually visible.
    async function loop(){
      if(!root.isConnected){subscriptions.abort();state.chart.destroy?.();return;}
      const panel=root.querySelector('[data-panel="charts"]');
      if(D.visibilityState!=="hidden"&&panel&&!panel.hidden){
        await refresh(root,state);
      }
      state.refreshTimer=setTimeout(loop,15000);
    }
    state.refreshTimer=setTimeout(loop,15000);

    const initialPanel=root.querySelector('[data-panel="charts"]');
    if(initialPanel&&!initialPanel.hidden)await refresh(root,state);
    return state;
  }

  W.ZZXBitcoinTickerCharts=Object.freeze({
    __version:4,
    mount,
    refresh
  });
})();
