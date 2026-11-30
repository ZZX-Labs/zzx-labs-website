(function(){
  "use strict";
  const W=window,D=document,ID="bitcoin-ticker";

  function q(root,sel){return root?root.querySelector(sel):null}
  function set(root,sel,value){const el=q(root,sel);if(el)el.textContent=String(value??"—")}
  function finite(v){return window.ZZXBitcoinTickerRuntime?.finite(v)??NaN}
  function positive(v){const n=finite(v);return n>0?n:NaN}

  function safeGet(key){try{return W.localStorage.getItem(key)}catch(_){return null}}
  function safeSet(key,value){try{W.localStorage.setItem(key,String(value))}catch(_){}}

  function quoteDigits(value){
    const n=Math.abs(Number(value));
    if(!Number.isFinite(n))return 2;
    if(n>=1000)return 2;
    if(n>=1)return 4;
    if(n>=0.01)return 6;
    if(n>=0.0001)return 8;
    if(n>=1e-8)return 12;
    return 16;
  }

  function format(value){
    const n=finite(value);
    if(!Number.isFinite(n))return "—";
    const d=quoteDigits(n);
    return n.toLocaleString(undefined,{maximumFractionDigits:d,minimumFractionDigits:n>=1&&d<=4?2:0});
  }

  function compact(value,d=2){
    const n=finite(value);
    if(!Number.isFinite(n))return "—";
    try{return n.toLocaleString(undefined,{notation:"compact",maximumFractionDigits:d})}
    catch(_){return n.toLocaleString(undefined,{maximumFractionDigits:d})}
  }

  function formatAge(timestamp){
    if(!timestamp)return "time unknown";
    const then=new Date(timestamp).getTime();
    if(!Number.isFinite(then))return "time unknown";
    const sec=Math.max(0,Math.floor((Date.now()-then)/1000));
    if(sec<5)return "updated now";
    if(sec<60)return `updated ${sec}s ago`;
    const min=Math.floor(sec/60);
    if(min<60)return `updated ${min}m ago`;
    return `updated ${Math.floor(min/60)}h ago`;
  }


  function observeLatest(payload){
    if(!payload||typeof payload!=="object"||Array.isArray(payload))return null;
    const at=W.ZZXBitcoinTickerFetch.info(W.ZZXBitcoinTickerConstants.endpoints.latest).fetchedAt;
    return {...payload,source_updated_at:payload.source_updated_at||payload.updated_at||null,observed_at:payload.observed_at||(at?new Date(at).toISOString():null)};
  }

  function status(root,label,state){
    const widget=q(root,"[data-bitcoin-ticker]")||root;
    widget.dataset.status=state;
    set(root,"[data-state-text]",label);
  }

  function helperModuleSrc(raw,minVersion){
    const resolved=W.ZZXAPI?.url?W.ZZXAPI.url(raw):raw;
    if(!minVersion)return resolved;

    try{
      const url=new URL(resolved,W.location.href);
      url.searchParams.set("zzxmod",String(minVersion));
      return url.href;
    }catch(_){
      const sep=resolved.includes("?")?"&":"?";
      return `${resolved}${sep}zzxmod=${encodeURIComponent(minVersion)}`;
    }
  }

  async function ensureModules(core){
    const base=core?.widgetBase
      ? String(core.widgetBase(ID)).replace(/\/+$/g,"")
      : "/__partials/widgets/bitcoin-ticker";

    const modules=[
      ["ZZXBitcoinTickerRuntime","js/runtime.js",1],
      ["ZZXBitcoinTickerConstants","js/constants.js",14],
      ["ZZXBitcoinTickerDeps","js/deps.js",13],
      ["ZZXBitcoinTickerFetch","js/fetch.js",6],
      ["ZZXBitcoinTickerSelection","js/selection.js",14],
      ["ZZXBitcoinTickerUnits","js/units.js",9],
      ["ZZXBitcoinTickerExchangeRates","js/exchange-rates.js",3],
      ["ZZXBitcoinTickerExchanges","js/exchanges.js",5],
      ["ZZXBitcoinTickerPurchasingPower","js/purchasing-power.js",4],
      ["ZZXBitcoinTickerNationalDebts","js/national-debts.js",3],
      ["ZZXBitcoinTickerNationalBalances","js/national-balances.js",4],
      ["ZZXBitcoinTickerNationalTrade","js/national-trade.js",3],
      ["ZZXBitcoinTickerPanels","js/panels.js",10],
      ["ZZXBitcoinTickerWidgetModules","js/widget-modules.js",11],
      ["ZZXBitcoinTickerCharts","js/charts.js",5]
    ];

    for(const [globalName,relative,minVersion] of modules){
      if(
        globalName &&
        W[globalName] &&
        (!minVersion || Number(W[globalName].__version||0)>=minVersion)
      )continue;

      const raw=`${base}/${relative}`;
      const src=helperModuleSrc(raw,minVersion);

      if(W.ZZXBitcoinTickerRuntime&&globalName!=="ZZXBitcoinTickerRuntime"){
        await W.ZZXBitcoinTickerRuntime.script(raw,globalName,minVersion||1);continue;
      }
      await new Promise((done,fail)=>{
        const s=D.createElement("script");
        s.src=src;s.defer=true;
        const timeout=W.setTimeout(()=>{
          s.remove();fail(new Error(`module timed out: ${relative}`));
        },10000);
        s.addEventListener("load",()=>W.clearTimeout(timeout),{once:true});
        s.addEventListener("error",()=>W.clearTimeout(timeout),{once:true});
        s.addEventListener("load",done,{once:true});
        s.addEventListener(
          "error",
          ()=>fail(new Error(`failed to load ${relative} from ${src}`)),
          {once:true}
        );
        (D.head||D.documentElement).appendChild(s);
      });

      if(
        globalName &&
        (!W[globalName] ||
          (minVersion && Number(W[globalName].__version||0)<minVersion))
      ){
        const actual=W[globalName]?.__version??"missing";
        throw new Error(
          `${relative} did not register compatible ${globalName}`+
          (minVersion?` (required >= ${minVersion}, got ${actual})`:"")
        );
      }
    }

  }

  async function loadConfig(state,force=false){
    const C=W.ZZXBitcoinTickerConstants,X=W.ZZXBitcoinTickerExchangeRates;
    if(!state.config)state.config={latest:state.lastGoodLatest||null,indexPolicy:{},fiat:X.catalog({}),symbols:X.symbols({}),rates:new Map([["USD",1]])};
    if(!state.configTask&&(force||!state.configAt||Date.now()-state.configAt>=C.configTtlMs)){
      state.configAt=Date.now();const E=C.endpoints;
      state.configTask=new Promise(resolve=>W.setTimeout(resolve,0)).then(()=>Promise.all([["indexPolicy",E.indexPolicy],["exchangesData",E.exchanges],["currenciesData",E.currencies],["ratesData",E.rates],["symbolsData",E.symbols]].map(async([key,path])=>[key,await W.ZZXBitcoinTickerFetch.json(path,{optional:true,force})]))).then(rows=>{
        if(state.disposed)return;const cfg=state.config;for(const [key,data] of rows)if(data)cfg[key]=data;
        cfg.fiat=X.catalog(cfg.currenciesData||{});cfg.symbols=X.symbols(cfg.symbolsData||{});if(rows.some(([key,data])=>key==="ratesData"&&data)){cfg.rates=X.localRates(cfg.ratesData);cfg.fxMeta=new Map();}
        X.populateCurrencies(state.root,cfg);W.ZZXBitcoinTickerExchanges?.populateSources(state.root,cfg);state.refresh?.();
      }).catch(e=>{state.configError=e.message;}).finally(()=>{state.configTask=null;});
    }
    return state.config;
  }

  function renderDenoms(root,priceQuote,symbol){
    const grid=q(root,"[data-denom-grid]");
    if(!grid)return;
    grid.replaceChildren();

    for(const unit of W.ZZXBitcoinTickerUnits.units){
      const card=D.createElement("div");
      card.className="bitcoin-ticker__denom";

      const label=D.createElement("span");
      label.className="bitcoin-ticker__denom-label";
      label.textContent=unit.label+(unit.displayOnly?" · display-only":"");

      const strong=D.createElement("strong");
      strong.textContent=`${symbol}${format(W.ZZXBitcoinTickerUnits.value(priceQuote,unit))}`;

      card.append(label,strong);
      grid.appendChild(card);
    }
  }

  function spreadPct(high,low){
    const h=positive(high),l=positive(low);
    return Number.isFinite(h)&&Number.isFinite(l)?((h-l)/l)*100:NaN;
  }

  function panelOpen(root,name){
    const panel=q(root,`[data-panel="${name}"]`);
    return !!panel&&!panel.hidden;
  }

  async function refreshChain(state,force=false){
    const C=W.ZZXBitcoinTickerConstants;if(state.chainTask)return state.chainTask;if(!force&&Number.isFinite(state.chainHeight)&&Date.now()-state.chainAt<C.chainRefreshMs)return;
    const get=W.ZZXChain?.tipHeight?()=>W.ZZXChain.tipHeight(force):W.ZZXMempoolPublic?.tip?()=>W.ZZXMempoolPublic.tip(force):null;if(!get)return;
    state.chainTask=(async()=>{try{const tip=await get(),h=finite(tip?.height??tip);if(!Number.isSafeInteger(h)||h<0)throw Error("Invalid chain height");let left=BigInt(h)+1n,sub=5000000000n,total=0n;while(left>0n&&sub>0n){const count=left>210000n?210000n:left;total+=count*sub;left-=count;sub>>=1n;}if(state.disposed)return;state.chainHeight=h;state.issuedSats=total;state.chainAt=Date.now();if(state.debts)W.ZZXBitcoinTickerNationalDebts?.render(state.root,state.debts,h,total);if(state.balances)W.ZZXBitcoinTickerNationalBalances?.render(state.root,state.balances,h,total);}catch(e){state.chainError=e.message;}finally{state.chainTask=null;}})();return state.chainTask;
  }
  async function refreshAux(root,state,{panel=null,force=false}={}){
    const R=W.ZZXBitcoinTickerRuntime;if(state.disposed||!R.visible(root))return;
    const wants=name=>panel?panel===name:panelOpen(root,name),jobs=[];state.auxJobs ||= new Map();
    const run=(key,fn,selector)=>{const job=state.auxJobs.get(key)||{at:0,task:null};if(job.task||!force&&Date.now()-job.at<W.ZZXBitcoinTickerConstants.auxiliaryRefreshMs)return;job.at=Date.now();job.task=Promise.resolve().then(fn).catch(e=>{if(!state.disposed)set(root,selector,"Refresh unavailable · "+e.message);}).finally(()=>{job.task=null;});state.auxJobs.set(key,job);jobs.push(job.task);};
    if(wants("fx"))W.ZZXBitcoinTickerExchangeRates?.render(root,state);if(wants("exchanges"))W.ZZXBitcoinTickerExchanges?.render(root,state);
    if(wants("references")&&state.selection&&W.ZZXBitcoinTickerPurchasingPower)run("references",()=>W.ZZXBitcoinTickerPurchasingPower.update(root,state,state.selection.priceUsd,force),"[data-commodity-source]");
    if(["debts","balances","imports","exports"].some(wants))refreshChain(state,force);
    if(wants("debts")&&W.ZZXBitcoinTickerNationalDebts)run("debts",()=>W.ZZXBitcoinTickerNationalDebts.update(root,state,state.chainHeight,state.issuedSats,force),"[data-debt-source]");
    if(["balances","imports","exports"].some(wants)&&W.ZZXBitcoinTickerNationalBalances)run("balances",async()=>{await W.ZZXBitcoinTickerNationalBalances.update(root,state,state.chainHeight,state.issuedSats,force);if(!state.disposed)W.ZZXBitcoinTickerNationalTrade?.render(root,state);},"[data-balance-source]");
    return Promise.allSettled(jobs);
  }

  async function render(root,state,force=false){
    const config=await loadConfig(state,force);
    const C=W.ZZXBitcoinTickerConstants;
    const now=Date.now();
    let liveLatest;try{liveLatest=W.ZZXLiveBPI?.snapshot?.();}catch(_){}
    const liveAt=liveLatest?.source_updated_at||liveLatest?.updated_at||liveLatest?.observed_at;
    const liveTime=W.ZZXBitcoinTickerRuntime.time(liveAt);
    const liveAge=Number.isFinite(liveTime)?now-liveTime:Infinity;

    if(liveLatest&&liveAge>=0&&liveAge<C.liveFreshMs){
      config.latest=liveLatest;
      state.lastGoodLatest=liveLatest;
      state.lastGoodLatestAt=now;state.latestError="";
    }else if(
      force||now-state.lastStaticLatestFetchAt>=C.latestFallbackTtlMs
    ){
      state.lastStaticLatestFetchAt=now;
      try{
        const staticLatest=await W.ZZXBitcoinTickerFetch.json(C.endpoints.latest,{force});
        if(state.disposed)return;
        if(staticLatest){
          const observedStatic=observeLatest(staticLatest);
          config.latest=observedStatic;
          state.lastGoodLatest=observedStatic;
          state.lastGoodLatestAt=now;
        }
        state.lastStaticLatestFetchAt=now;state.latestError="";
      }catch(error){
        state.latestError=String(error?.message||error);
        if(state.lastGoodLatest)config.latest=state.lastGoodLatest;
        else throw error;
      }
    }else if(state.lastGoodLatest){
      config.latest=state.lastGoodLatest;
    }

    const sourceId=W.ZZXBitcoinTickerSelection.weightingMode();
    const currency=q(root,"[data-currency-select]")?.value||"USD";

    const quote=W.ZZXBitcoinTickerSelection.resolve(config,sourceId);
    if(!quote)throw new Error(`No usable quote for ${sourceId}`);

    const fx=await W.ZZXBitcoinTickerExchangeRates.rate(config,currency);
    const priceQuote=W.ZZXBitcoinTickerExchangeRates.quoteFromUsd(quote.priceUsd,fx.rate);
    const highQuote=W.ZZXBitcoinTickerExchangeRates.quoteFromUsd(quote.highUsd,fx.rate);
    const lowQuote=W.ZZXBitcoinTickerExchangeRates.quoteFromUsd(quote.lowUsd,fx.rate);

    if(!Number.isFinite(priceQuote))throw new Error(`Invalid ${currency} conversion`);

    if(state.disposed||!root.isConnected)return;
    // Discard work for a selection changed while FX conversion was in flight.
    if(currency!==(q(root,"[data-currency-select]")?.value||"USD") ||
       sourceId!==(W.ZZXBitcoinTickerSelection.weightingMode())){
      state.queued=true;return;
    }
    const symbol=config.symbols.get(currency)||`${currency} `;

    set(root,"[data-currency-symbol]",symbol);
    set(root,"[data-currency-label]",currency);
    set(root,"[data-btc]",format(priceQuote));
    set(root,"[data-source-label]",quote.label);
    set(
      root,
      "[data-update-age]",
      `${formatAge(quote.timestamp)}`+
      `${quote.sourceTimestamp?` · source ${formatAge(quote.sourceTimestamp).replace(/^updated /,"")}`:""}`
    );
    set(root,"[data-high]",Number.isFinite(highQuote)?`${symbol}${format(highQuote)}`:"—");
    set(root,"[data-low]",Number.isFinite(lowQuote)?`${symbol}${format(lowQuote)}`:"—");
    set(root,"[data-volume]",Number.isFinite(quote.volumeBtc)?`${compact(quote.volumeBtc,2)} BTC`:"—");

    const spread=spreadPct(quote.highUsd,quote.lowUsd);
    set(root,"[data-spread]",Number.isFinite(spread)?`${spread.toFixed(2)}%`:"—");

    renderDenoms(root,priceQuote,symbol);

    const sourceClock=quote.sourceTimestamp;
    const age=sourceClock?Date.now()-new Date(sourceClock).getTime():NaN;
    const stale=!!state.latestError||fx.stale===true||quote.stale||!Number.isFinite(age)||age<0||age>W.ZZXBitcoinTickerConstants.staleAfterMs;

    set(root,"[data-provider-detail]",
      `${quote.label} · ${quote.mode} · FX ${fx.provider} · 1 USD = ${format(fx.rate)} ${currency}`
    );

    const selection=W.ZZXBitcoinTickerSelection.publish({
      sourceId:quote.sourceId,
      sourceType:quote.sourceType,
      exchangeId:quote.exchangeId||null,
      label:quote.label,
      currency,
      priceUsd:quote.priceUsd,
      priceQuote,
      fxRate:fx.rate,
      fxProvider:fx.provider,
      highUsd:quote.highUsd,
      lowUsd:quote.lowUsd,
      volumeBtc:quote.volumeBtc,
      timestamp:quote.timestamp,
      sourceTimestamp:quote.sourceTimestamp||null,
      stale,
      mode:quote.mode,
      weightingMode:quote.weightingMode||"off",
      weightingApplied:!!quote.weightingApplied,
      weightedPriceUsd:quote.weightedPriceUsd,
      unweightedPriceUsd:quote.unweightedPriceUsd,
      rawPriceUsd:quote.rawPriceUsd,
      bpiWeightedPriceUsd:quote.bpiWeightedPriceUsd,
      globalBpiWeightedPriceUsd:quote.globalBpiWeightedPriceUsd,
      priceSet:quote.priceSet,historySource:quote.historySource
    });

    state.selection=selection;

    // The live price path ends here. Slow purchasing-power, sovereign, trade,
    // and chain panels refresh independently so they can never stall the quote.
    status(root,stale?"Stale":"Live",stale?"stale":"ok");
    if(state.latestError)set(root,"[data-provider-detail]",`${quote.label} · retained quote · ${state.latestError}`);
    if(panelOpen(root,"references")&&state.references)W.ZZXBitcoinTickerPurchasingPower?.render(root,state,quote.priceUsd);
    refreshAux(root,state).catch(()=>{});
  }

  async function refresh(root,state,force=false){
    if(state.disposed||!root.isConnected)return;

    if(W.ZZXBitcoinTickerRuntime&&!W.ZZXBitcoinTickerRuntime.visible(root))return;
    if(state.busy){
      state.queued=true;
      state.queuedForce=state.queuedForce||!!force;
      return state.refreshPromise||null;
    }

    state.busy=true;
    if(!state.selection)status(root,"Loading","stale");

    state.refreshPromise=(async()=>{
      try{
        if(force)state.configAt=0;
        await render(root,state,force);
      }catch(error){
        if(state.disposed)return;
        status(root,state.selection?"Stale":"Offline",state.selection?"stale":"error");
        set(root,"[data-provider-detail]",`ERROR: ${String(error?.message||error)}`);
      }finally{
        state.busy=false;
        state.refreshPromise=null;
        if(state.queued&&!state.disposed){
          const queuedForce=state.queuedForce;
          state.queued=false;
          state.queuedForce=false;
          W.setTimeout(()=>refresh(root,state,queuedForce),0);
        }
      }
    })();

    return state.refreshPromise;
  }

  async function boot(root,core){
    if(!root||root.__zzxBitcoinTickerState)return;

    const state={
      root,disposed:false,core:core||W.ZZXWidgetsCore||null,
      config:null,configAt:0,references:null,debts:null,balances:null,
      chainHeight:NaN,issuedSats:null,chainAt:0,
      lastGoodLatest:null,lastGoodLatestAt:0,lastStaticLatestFetchAt:0,
      selection:null,busy:false,queued:false,queuedForce:false,refreshPromise:null,
      auxBusy:false,auxQueued:null,auxAt:0,timer:null,referenceType:null
    };
    root.__zzxBitcoinTickerState=state;
    const subscriptions=new AbortController();
    function listen(name,handler){
      W.addEventListener(name,handler,{signal:subscriptions.signal});
    }
    state.destroy=()=>{
      subscriptions.abort();W.clearTimeout(state.timer);
      if(state.disposed)return;state.disposed=true;
      state.queued=false;state.auxQueued=null;
      W.ZZXBitcoinTickerRuntime?.destroy(root);if(root.__zzxBitcoinTickerState===state)delete root.__zzxBitcoinTickerState;
    };

    try{
      await ensureModules(state.core);
      if(state.disposed||!root.isConnected){state.destroy();return;}
      const owner=W.ZZXBitcoinTickerRuntime.scope(root,"ticker");
      owner.add(state.destroy);
      state.refresh=()=>refresh(root,state,false);
      W.ZZXBitcoinTickerDeps.ensureShared().then(()=>{if(!state.disposed)state.refresh();}).catch(()=>{});

      // Start the shared 2.5 s market feed, but never make the first ticker
      // paint wait for browser/exchange fallback work.
      W.ZZXBitcoinTickerDeps.ensureAuxiliary().then(()=>refreshAux(root,state,{force:true})).catch(()=>{});
      W.ZZXBitcoinTickerDeps.ensureLive().then(()=>{if(!W.__zzxTickerLiveStarted){W.__zzxTickerLiveStarted=true;try{W.ZZXLiveBPI.start();}catch(e){W.__zzxTickerLiveStarted=false;throw e;}}}).catch(error=>{
        if(!state.disposed&&!state.selection){
          set(root,"[data-provider-detail]",`live feed fallback: ${String(error?.message||error)}`);
        }
      });

      const config=await loadConfig(state,false);
      W.ZZXBitcoinTickerExchanges.populateSources(root,config);
      W.ZZXBitcoinTickerExchangeRates.populateCurrencies(root,config);

      W.ZZXBitcoinTickerPurchasingPower.mount(root,state);
      W.ZZXBitcoinTickerNationalDebts.mount(root,state);
      W.ZZXBitcoinTickerNationalBalances.mount(root,state);
      W.ZZXBitcoinTickerNationalTrade.mount(root,state);
      W.ZZXBitcoinTickerPanels.mount(root,state);

      listen("zzx:live-bpi",event=>{
        if(event?.detail&&state.config){
          state.config.latest=event.detail;
          state.lastGoodLatest=event.detail;
          state.lastGoodLatestAt=Date.now();
          W.ZZXBitcoinTickerExchanges.populateSources(root,state.config);
        }
        refresh(root,state,false);
      });

      listen("zzx:bpi-weighting",()=>{
        W.ZZXBitcoinTickerExchanges.populateSources(root,state.config||{});
        refresh(root,state,false);
      });

      listen("zzx:canonical-bitcoin-price",()=>refresh(root,state,false));

      listen("zzx:bitcoin-ticker-panel",event=>{
        if(event?.detail?.root!==root||event?.detail?.open!==true)return;
        refreshAux(root,state,{panel:event.detail.panel,force:false});
      });

      q(root,"[data-source-select]")?.addEventListener("change",event=>{
        const mode=String(event.currentTarget.value||"off");
        safeSet(W.ZZXBitcoinTickerConstants.storage.source,mode);
        if(W.ZZXBPIWeightingController?.setMode){
          W.ZZXBPIWeightingController.setMode(mode,"bitcoin-ticker");
        }else{
          try{W.localStorage.setItem("zzx.bpi.weighting.mode.v2",mode)}catch(_){}
          W.ZZXBPIWeighting=Object.freeze({
            mode,
            enabled:mode!=="off",
            target:mode==="off"?null:mode,
            source:"bitcoin-ticker",
            updated_at:new Date().toISOString()
          });
          try{W.dispatchEvent(new CustomEvent("zzx:bpi-weighting",{detail:W.ZZXBPIWeighting}))}catch(_){}
        }
        refresh(root,state,false);
      },{signal:subscriptions.signal});

      q(root,"[data-currency-select]")?.addEventListener("change",event=>{
        safeSet(W.ZZXBitcoinTickerConstants.storage.quote,event.currentTarget.value);
        refresh(root,state,false);
      },{signal:subscriptions.signal});

      // Module controls stay usable while optional market services load.
      W.ZZXBitcoinTickerWidgetModules.mount(root).catch(error=>{
        if(!state.disposed)set(root,"[data-widget-modules-status]",`widget modules: ${String(error?.message||error)}`);
      });
      W.ZZXBitcoinTickerCharts.mount(root).catch(error=>{
        if(!state.disposed)set(root,"[data-chart-status]",`chart engine: ${String(error?.message||error)}`);
      });
      await refresh(root,state,false);
      if(state.disposed)return;
      try{W.dispatchEvent(new CustomEvent("zzx:bitcoin-ticker-ready",{detail:{root,selection:state.selection}}));}catch(_){}

      async function loop(){
        if(state.disposed)return;
        if(!root.isConnected){state.destroy();return;}
        if(W.ZZXBitcoinTickerRuntime.visible(root)){
          await refresh(root,state,false);
          refreshAux(root,state).catch(()=>{});
        }
        if(!state.disposed&&W.ZZXBitcoinTickerRuntime.visible(root))state.timer=W.setTimeout(loop,W.ZZXBitcoinTickerConstants.refreshMs);
      }
      W.ZZXBitcoinTickerRuntime.guard(root,owner,active=>{W.clearTimeout(state.timer);if(active){refresh(root,state,false);state.timer=W.setTimeout(loop,W.ZZXBitcoinTickerConstants.refreshMs);}});
    }catch(error){
      state.destroy();
      if(!root.isConnected)return;
      status(root,"Offline","error");
      set(root,"[data-provider-detail]",String(error?.message||error));
    }
  }

  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
