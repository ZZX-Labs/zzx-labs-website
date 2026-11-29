(function(){
  "use strict";
  const W=window,D=document,ID="bitcoin-ticker";

  function q(root,sel){return root?root.querySelector(sel):null}
  function set(root,sel,value){const el=q(root,sel);if(el)el.textContent=String(value??"—")}
  function finite(v){const n=v==null||v===""?NaN:Number(v);return Number.isFinite(n)?n:NaN}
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
    if(!payload||typeof payload!=="object")return payload;
    const observedAt=new Date().toISOString();
    return {
      ...payload,
      source_updated_at:payload.source_updated_at||payload.updated_at||null,
      observed_at:observedAt
    };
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
      ["ZZXBitcoinTickerConstants","js/constants.js",13],
      ["ZZXBitcoinTickerDeps","js/deps.js",12],
      ["ZZXBitcoinTickerFetch","js/fetch.js"],
      ["ZZXBitcoinTickerSelection","js/selection.js",13],
      ["ZZXBitcoinTickerUnits","js/units.js",8],
      ["ZZXBitcoinTickerExchangeRates","js/exchange-rates.js",2],
      ["ZZXBitcoinTickerExchanges","js/exchanges.js",4],
      ["ZZXBitcoinTickerPurchasingPower","js/purchasing-power.js",2],
      ["ZZXBitcoinTickerNationalDebts","js/national-debts.js",2],
      ["ZZXBitcoinTickerNationalBalances","js/national-balances.js",3],
      ["ZZXBitcoinTickerNationalTrade","js/national-trade.js",2],
      ["ZZXBitcoinTickerPanels","js/panels.js",9],
      ["ZZXBitcoinTickerWidgetModules","js/widget-modules.js",10],
      ["ZZXBitcoinTickerCharts","js/charts.js",4]
    ];

    for(const [globalName,relative,minVersion] of modules){
      if(
        globalName &&
        W[globalName] &&
        (!minVersion || Number(W[globalName].__version||0)>=minVersion)
      )continue;

      const raw=`${base}/${relative}`;
      const src=helperModuleSrc(raw,minVersion);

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
    const now=Date.now();
    if(!force&&state.config&&now-state.configAt<W.ZZXBitcoinTickerConstants.configTtlMs)return state.config;

    // Record attempts too: an unavailable mirror must not be retried every tick.
    state.lastStaticLatestFetchAt=now;
    const E=W.ZZXBitcoinTickerConstants.endpoints;
    const [latest,indexPolicy,exchangesData,currenciesData,ratesData,symbolsData]=await Promise.all([
      W.ZZXBitcoinTickerFetch.json(E.latest,{optional:true}),
      W.ZZXBitcoinTickerFetch.json(E.indexPolicy,{optional:true}),
      W.ZZXBitcoinTickerFetch.json(E.exchanges,{optional:true}),
      W.ZZXBitcoinTickerFetch.json(E.currencies,{optional:true}),
      W.ZZXBitcoinTickerFetch.json(E.rates,{optional:true}),
      W.ZZXBitcoinTickerFetch.json(E.symbols,{optional:true})
    ]);

    const fiat=W.ZZXBitcoinTickerExchangeRates.catalog(currenciesData||{});
    const symbols=W.ZZXBitcoinTickerExchangeRates.symbols(symbolsData||{});
    const rates=W.ZZXBitcoinTickerExchangeRates.localRates(ratesData||{});

    const observed=latest ? observeLatest(latest) : (W.ZZXLiveBPI?.snapshot?.() || state.lastGoodLatest);
    state.config={latest:observed,indexPolicy:indexPolicy||{},exchangesData,currenciesData,ratesData,symbolsData,fiat,symbols,rates};
    state.configAt=now;
    if(observed){
      state.lastGoodLatest=observed;
      state.lastGoodLatestAt=now;
      state.lastStaticLatestFetchAt=now;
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
    const C=W.ZZXBitcoinTickerConstants;
    const now=Date.now();
    if(!force&&Number.isFinite(state.chainHeight)&&now-state.chainAt<C.chainRefreshMs)return;

    try{
      const tip=await W.ZZXChain.tipHeight(false);
      const nextHeight=Number(tip?.height);
      if(Number.isFinite(nextHeight)){
        state.chainHeight=nextHeight;
        state.issuedSats=W.ZZXChain.issuedSatsAtHeight(nextHeight);
        state.chainAt=now;
      }
    }catch(_){
      // Chain metadata is auxiliary; retain the last-known-good height/supply.
    }
  }

  async function refreshAux(root,state,{panel=null,force=false}={}){
    if(!root?.isConnected)return;

    const C=W.ZZXBitcoinTickerConstants;
    const now=Date.now();
    const selected=panel?String(panel):null;
    const relevant=selected||[
      "fx","exchanges","references","debts","balances","imports","exports"
    ].some(name=>panelOpen(root,name));

    if(!relevant)return;
    if(!selected&&!force&&now-state.auxAt<C.auxiliaryRefreshMs)return;

    if(state.auxBusy){
      state.auxQueued={
        panel:selected||state.auxQueued?.panel||null,
        force:!!force||!!state.auxQueued?.force
      };
      return;
    }

    state.auxBusy=true;

    try{
      const wants=name=>selected===name||(!selected&&panelOpen(root,name));

      if(wants("fx"))W.ZZXBitcoinTickerExchangeRates?.render?.(root,state);
      if(wants("exchanges"))W.ZZXBitcoinTickerExchanges?.render?.(root,state);

      if(wants("references")&&Number.isFinite(Number(state.selection?.priceUsd))){
        await W.ZZXBitcoinTickerPurchasingPower.update(
          root,state,Number(state.selection.priceUsd),false
        );
      }

      const needsSovereign=["debts","balances","imports","exports"].some(wants);
      if(needsSovereign){
        await refreshChain(state,false);
      }

      if(wants("debts")){
        await W.ZZXBitcoinTickerNationalDebts.update(
          root,state,state.chainHeight,state.issuedSats,false
        );
      }

      if(wants("balances")||wants("imports")||wants("exports")){
        await W.ZZXBitcoinTickerNationalBalances.update(
          root,state,state.chainHeight,state.issuedSats,false
        );
      }

      if(wants("imports")||wants("exports")){
        W.ZZXBitcoinTickerNationalTrade?.render?.(root,state);
      }

      state.auxAt=Date.now();
    }catch(error){
      const detail=q(root,"[data-provider-detail]");
      if(detail&&!state.selection){
        detail.textContent=`auxiliary data: ${String(error?.message||error)}`;
      }
    }finally{
      state.auxBusy=false;
      const queued=state.auxQueued;
      state.auxQueued=null;
      if(queued){
        W.setTimeout(()=>refreshAux(root,state,queued),0);
      }
    }
  }

  async function render(root,state,force=false){
    const config=await loadConfig(state,force);
    const C=W.ZZXBitcoinTickerConstants;
    const now=Date.now();
    const liveLatest=W.ZZXLiveBPI?.snapshot?.();
    const liveAt=liveLatest?.observed_at||liveLatest?.updated_at;
    const liveTime=liveAt?new Date(liveAt).getTime():NaN;
    const liveAge=Number.isFinite(liveTime)?now-liveTime:Infinity;

    if(liveLatest&&liveAge>=0&&liveAge<C.liveFreshMs){
      config.latest=liveLatest;
      state.lastGoodLatest=liveLatest;
      state.lastGoodLatestAt=now;
    }else if(
      now-state.lastStaticLatestFetchAt>=C.latestFallbackTtlMs
    ){
      state.lastStaticLatestFetchAt=now;
      try{
        const staticLatest=await W.ZZXBitcoinTickerFetch.json(C.endpoints.latest);
        if(staticLatest){
          const observedStatic=observeLatest(staticLatest);
          config.latest=observedStatic;
          state.lastGoodLatest=observedStatic;
          state.lastGoodLatestAt=now;
        }
        state.lastStaticLatestFetchAt=now;
      }catch(error){
        if(state.lastGoodLatest)config.latest=state.lastGoodLatest;
        else throw error;
      }
    }else if(state.lastGoodLatest){
      config.latest=state.lastGoodLatest;
    }

    const sourceId=W.ZZXPrice?.mode?.()||W.ZZXBitcoinTickerSelection.weightingMode();
    const currency=q(root,"[data-currency-select]")?.value||"USD";

    const quote=W.ZZXBitcoinTickerSelection.resolve(config,sourceId);
    if(!quote)throw new Error(`No usable quote for ${sourceId}`);

    const fx=await W.ZZXBitcoinTickerExchangeRates.rate(config,currency);
    const priceQuote=W.ZZXBitcoinTickerExchangeRates.quoteFromUsd(quote.priceUsd,fx.rate);
    const highQuote=W.ZZXBitcoinTickerExchangeRates.quoteFromUsd(quote.highUsd,fx.rate);
    const lowQuote=W.ZZXBitcoinTickerExchangeRates.quoteFromUsd(quote.lowUsd,fx.rate);

    if(!Number.isFinite(priceQuote))throw new Error(`Invalid ${currency} conversion`);

    if(!root.isConnected)return;
    // Discard work for a selection changed while FX conversion was in flight.
    if(currency!==(q(root,"[data-currency-select]")?.value||"USD") ||
       sourceId!==(W.ZZXPrice?.mode?.()||W.ZZXBitcoinTickerSelection.weightingMode())){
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
    const stale=quote.stale||!Number.isFinite(age)||age<0||age>W.ZZXBitcoinTickerConstants.staleAfterMs;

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
      priceSet:quote.priceSet
    });

    state.selection=selection;

    // The live price path ends here. Slow purchasing-power, sovereign, trade,
    // and chain panels refresh independently so they can never stall the quote.
    status(root,stale?"Stale":"Live",stale?"stale":"ok");
    refreshAux(root,state).catch(()=>{});
  }

  async function refresh(root,state,force=false){
    if(!root.isConnected)return;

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
        status(root,state.selection?"Stale":"Offline",state.selection?"stale":"error");
        set(root,"[data-provider-detail]",`ERROR: ${String(error?.message||error)}`);
      }finally{
        state.busy=false;
        state.refreshPromise=null;
        if(state.queued){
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
      core:core||W.ZZXWidgetsCore||null,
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
      state.queued=false;state.auxQueued=null;
    };

    try{
      await ensureModules(state.core);
      // Module controls remain available when market-data services fail.
      await W.ZZXBitcoinTickerWidgetModules.mount(root);
      await W.ZZXBitcoinTickerDeps.ensureShared();

      // Start the shared 2.5 s market feed, but never make the first ticker
      // paint wait for browser/exchange fallback work.
      W.ZZXBitcoinTickerDeps.ensureAuxiliary();
      W.ZZXBitcoinTickerDeps.ensureLive().then(()=>W.ZZXLiveBPI.start()).catch(error=>{
        if(!state.selection){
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
      });

      q(root,"[data-currency-select]")?.addEventListener("change",event=>{
        safeSet(W.ZZXBitcoinTickerConstants.storage.quote,event.currentTarget.value);
        refresh(root,state,false);
      });

      // Price first. Optional subpanels and Chart Lab mount only after the
      // ticker has a usable quote on screen.
      await refresh(root,state,false);

      try{
        W.dispatchEvent(new CustomEvent("zzx:bitcoin-ticker-ready",{
          detail:{root,selection:state.selection}
        }));
      }catch(_){}


      W.ZZXBitcoinTickerCharts.mount(root).catch(error=>{
        set(root,"[data-chart-status]",`chart engine: ${String(error?.message||error)}`);
      });

      async function loop(){
        if(!root.isConnected){state.destroy();return;}
        if(D.visibilityState!=="hidden"){
          await refresh(root,state,false);
          refreshAux(root,state).catch(()=>{});
        }
        state.timer=W.setTimeout(loop,W.ZZXBitcoinTickerConstants.refreshMs);
      }
      state.timer=W.setTimeout(loop,W.ZZXBitcoinTickerConstants.refreshMs);
    }catch(error){
      status(root,"Offline","error");
      set(root,"[data-provider-detail]",String(error?.message||error));
      state.destroy();
      delete root.__zzxBitcoinTickerState;
      throw error;
    }
  }

  if(W.ZZXAPI?.register)W.ZZXAPI.register(ID,boot);
  else if(W.ZZXWidgetsCore?.onMount)W.ZZXWidgetsCore.onMount(ID,boot);
  else if(W.ZZXWidgets?.register)W.ZZXWidgets.register(ID,boot);
})();
