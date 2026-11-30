(function(){
  "use strict";
  const W=window;
  if(W.ZZXBitcoinTickerSelection?.__version>=14)return;

  const finite=W.ZZXBitcoinTickerRuntime.finite;
  const positive=v=>{const n=finite(v);return n>0?n:NaN};

  function weightingMode(){
    for(const get of [()=>W.ZZXBPIWeightingController?.getMode?.(),()=>W.ZZXBPIWeighting?.mode,()=>W.ZZXPrice?.mode?.()])try{const v=get();if(["off","bpi","global-bpi"].includes(v))return v;}catch(_){}
    try{for(const key of ["zzx.bpi.weighting.mode.v2",W.ZZXBitcoinTickerConstants?.storage.source]){const v=W.localStorage.getItem(key);if(["off","bpi","global-bpi"].includes(v))return v;}}catch(_){}return "off";
  }

  function median(values){
    const rows=values.filter(Number.isFinite).slice().sort((a,b)=>a-b);
    if(!rows.length)return NaN;
    const mid=Math.floor(rows.length/2);
    return rows.length%2?rows[mid]:(rows[mid-1]+rows[mid])/2;
  }

  function localConsensus(latest){
    const rows=latest?.exchanges&&typeof latest.exchanges==="object"
      ? Object.values(latest.exchanges).filter(r=>r&&typeof r==="object"&&r.index_eligible!==false&&!/outlier|quarantin|invalid/i.test(String(r.exclusion_reason||"")))
      : [];

    const prices=rows
      .map(row=>positive(row?.raw_price_usd??row?.price_usd))
      .filter(Number.isFinite);

    const center=median(prices);
    if(!Number.isFinite(center)){
      return {center:NaN,bandPct:20,volumeLimit:1000000};
    }

    const deviations=prices.map(price=>Math.abs(price-center));
    const mad=median(deviations);
    const madPct=prices.length>=3&&Number.isFinite(mad)&&center>0
      ? mad/center*100
      : 0;

    const bandPct=prices.length<3
      ? 20
      : Math.min(20,Math.max(7.5,8*madPct));

    const plausibleVolumes=[];

    for(const row of rows){
      const price=positive(row?.raw_price_usd??row?.price_usd);
      if(!Number.isFinite(price))continue;

      const deviation=Math.abs(price-center)/center*100;
      if(deviation>bandPct)continue;

      const volume=positive(
        row?.raw_volume_24h_btc??row?.volume_24h_btc
      );
      if(Number.isFinite(volume))plausibleVolumes.push(volume);
    }

    const medianVolume=median(plausibleVolumes);
    const volumeLimit=Math.min(
      1000000,
      Math.max(
        100000,
        Number.isFinite(medianVolume)
          ? medianVolume*100
          : 100000
      )
    );

    return {center,bandPct,volumeLimit};
  }

  function exchangeEligible(config,id,rowOverride){
    const policy=config?.exchangesData?.sources?.[id]||{};
    const row=rowOverride??config?.latest?.exchanges?.[id];

    if(!row)return false;
    if(policy.enabled===false)return false;

    if(String(policy.status||"").startsWith("quarantined-")){
      return false;
    }

    if(row.index_eligible===false)return false;

    const reason=String(row.exclusion_reason||"");
    if(/outlier|quarantin|invalid|registry_quarantine/i.test(reason)){
      return false;
    }

    const price=positive(row.price_usd??row.raw_price_usd);
    if(!Number.isFinite(price))return false;

    const volume=finite(
      row.volume_24h_btc??row.raw_volume_24h_btc
    );
    if(Number.isFinite(volume)&&volume<0)return false;

    const sanity=localConsensus(config?.latest);

    if(Number.isFinite(sanity.center)&&sanity.center>0){
      const deviation=Math.abs(price-sanity.center)/sanity.center*100;
      if(deviation>sanity.bandPct)return false;
    }

    if(Number.isFinite(volume)&&volume>sanity.volumeLimit){
      return false;
    }

    return true;
  }

  function exchangeMap(config){
    const out=new Map();
    const e=config?.exchangesData;
    const sources=e?.sources;

    if(sources&&typeof sources==="object"){
      for(const [id,row] of Object.entries(sources)){
        if(row?.enabled===false)continue;
        if(String(row?.status||"").startsWith("quarantined-"))continue;
        out.set(id,{id,label:String(row?.label||row?.name||id)});
      }
    }

    const list=Array.isArray(e?.exchanges)?e.exchanges:Array.isArray(e)?e:null;
    if(list){
      for(const row of list){
        if(typeof row==="string")out.set(row,{id:row,label:row});
        else{
          const id=String(row?.id??row?.source??row?.key??"");
          if(id)out.set(id,{id,label:String(row?.label??row?.name??id)});
        }
      }
    }

    const latest=config?.latest?.exchanges;
    if(latest&&typeof latest==="object"){
      for(const [id,row] of Object.entries(latest)){
        if(!exchangeEligible(config,id,row))continue;
        if(!out.has(id))out.set(id,{id,label:String(row?.label||id)});
      }
    }

    return out;
  }

  function nativeRegion(config){
    const policy=config?.indexPolicy||{};
    const stored=(()=>{
      try{return W.localStorage.getItem("zzx.bpi.native-region.v1")}catch(_){return null}
    })();
    const candidate=String(
      stored ||
      policy?.default_country ||
      policy?.native_bpi?.regions?.[0] ||
      "US"
    ).toUpperCase();
    return /^[A-Z]{2,8}$/.test(candidate)?candidate:"US";
  }

  function bpiWeightsEnabled(){
    return weightingMode()==="bpi";
  }

  function globalWeightsEnabled(){
    return weightingMode()==="global-bpi";
  }

  function weightsEnabled(){
    return bpiWeightsEnabled()||globalWeightsEnabled();
  }

  /*
   * Never rebuild the canonical BPI population in the browser.
   * The Python collector/index engine is authoritative because it owns:
   * exchange geography, policy eligibility, USD normalization, sanity gates,
   * and 24h BTC-volume weights.  Browser code only selects weighted vs
   * unweighted presentation.
   */
  function canonicalUnweighted(config){
    const latest=config?.latest||{};
    const region=nativeRegion(config);
    return positive(
      latest?.national_bpi?.[region]?.unweighted_price_usd ??
      latest?.weighted_average?.unweighted_price_usd
    );
  }

  function canonicalBpi(config){
    const latest=config?.latest||{};
    const region=nativeRegion(config);
    const native=latest?.national_bpi?.[region]||{};
    const weighted=positive(
      native?.weighted_price_usd ??
      latest?.weighted_average?.price_usd ??
      latest?.price_usd
    );
    const unweighted=positive(
      native?.unweighted_price_usd ??
      latest?.weighted_average?.unweighted_price_usd
    );
    const useWeighted=bpiWeightsEnabled();
    const p=useWeighted&&Number.isFinite(weighted)
      ? weighted
      : Number.isFinite(unweighted)
        ? unweighted
        : weighted;

    if(!Number.isFinite(p))return null;

    return {
      sourceId:"bpi",
      sourceType:"bpi",
      region,
      label:useWeighted?"BPI Weighted":"Unweighted",
      priceUsd:p,
      highUsd:finite(native?.high_24h??latest?.high_24h),
      lowUsd:finite(native?.low_24h??latest?.low_24h),
      volumeBtc:finite(native?.volume_24h_btc??latest?.volume_24h_btc),
      timestamp:latest?.observed_at??latest?.updated_at??null,
      sourceTimestamp:latest?.source_updated_at??latest?.updated_at??null,
      mode:useWeighted
        ? "native_24h_btc_volume_weighted"
        : "native_unweighted_arithmetic_mean",
      weightingMode:weightingMode(),
      weightingApplied:useWeighted,
      weightedPriceUsd:weighted,
      unweightedPriceUsd:unweighted,
      exchangeCount:Number(native?.exchange_count||0),
      marketCount:Number(native?.market_count||0),
      exchangeIds:Array.isArray(native?.exchanges)?native.exchanges.slice():[]
    };
  }

  function globalBpi(latest){
    const published=W.ZZXGlobalBPI;
    const global=latest?.global_bpi||{};
    const weighted=positive(
      global?.weighted_price_usd ??
      global?.price_usd ??
      published?.weighted_price_usd
    );
    const unweighted=positive(
      global?.unweighted_price_usd ??
      published?.unweighted_price_usd
    );
    const useWeighted=globalWeightsEnabled();
    const p=useWeighted&&Number.isFinite(weighted)
      ? weighted
      : Number.isFinite(unweighted)
        ? unweighted
        : weighted;

    if(!Number.isFinite(p))return null;

    return {
      sourceId:"global-bpi",
      sourceType:"global-bpi",
      region:"GLOBAL",
      label:useWeighted?"Global BPI Weighted":"Unweighted",
      priceUsd:p,
      highUsd:finite(global?.high_24h??latest?.high_24h),
      lowUsd:finite(global?.low_24h??latest?.low_24h),
      volumeBtc:finite(global?.volume_24h_btc??published?.volume_24h_btc),
      timestamp:latest?.observed_at??published?.observed_at??global?.updated_at??latest?.updated_at??null,
      sourceTimestamp:latest?.source_updated_at??published?.source_updated_at??global?.updated_at??latest?.updated_at??null,
      mode:useWeighted
        ? String(global?.method_weighted??published?.method_weighted??"global_24h_btc_volume_weighted")
        : String(global?.method_unweighted??published?.method_unweighted??"global_unweighted_arithmetic_mean"),
      weightingMode:weightingMode(),
      weightingApplied:useWeighted,
      weightedPriceUsd:weighted,
      unweightedPriceUsd:unweighted,
      exchangeCount:Number(global?.exchange_count||0),
      marketCount:Number(global?.market_count||0),
      exchangeIds:Array.isArray(global?.exchanges)?global.exchanges.slice():[]
    };
  }

  function exchangeQuote(latest,id,label,config){
    const row=latest?.exchanges?.[id];
    if(!row)return null;
    if(!exchangeEligible(config||{latest},id,row))return null;

    const p=positive(row.price_usd);
    if(!Number.isFinite(p))return null;

    return {
      sourceId:`exchange:${id}`,
      exchangeId:id,
      sourceType:"exchange",
      label:String(row?.label||label||id),
      priceUsd:p,
      highUsd:finite(row?.high_24h),
      lowUsd:finite(row?.low_24h),
      volumeBtc:finite(row?.volume_24h_btc),
      timestamp:latest?.observed_at??row?.updated_at??latest?.updated_at??null,
      sourceTimestamp:row?.updated_at??latest?.source_updated_at??latest?.updated_at??null,
      mode:String(row?.mode||"exchange")
    };
  }

  function activeCanonicalQuote(config,requested=weightingMode()){
    if(!["off","bpi","global-bpi"].includes(requested))return null;
    const R=W.ZZXBitcoinTickerRuntime,latest=config?.latest||{},region=nativeRegion(config),native=latest.national_bpi?.[region]||{},global=latest.global_bpi||{};
    let selected;try{selected=W.ZZXPrice?.current?.(latest);}catch(_){}
    const shared=selected&&String(selected.mode||weightingMode())===requested?selected:{};
    const first=(...values)=>{for(const v of values){const n=positive(v);if(Number.isFinite(n))return n;}return NaN;};
    const stamp=(...values)=>{for(const v of values){const n=R.time(v);if(Number.isFinite(n))return new Date(n).toISOString();}return null;};
    const raw=first(shared.raw_price_usd,shared.unweighted_price_usd,latest.raw_price_usd,latest.unweighted_price_usd,global.unweighted_price_usd,latest.weighted_average?.unweighted_price_usd,native.unweighted_price_usd);
    const bpi=first(shared.bpi_weighted_price_usd,native.weighted_price_usd,latest.bpi_weighted_price_usd,latest.weighted_average?.weighted_price_usd,latest.weighted_average?.price_usd);
    const globalPrice=first(shared.global_bpi_weighted_price_usd,global.weighted_price_usd,global.price_usd,latest.global_bpi_weighted_price_usd);
    const price=requested==="off"?raw:requested==="bpi"?bpi:globalPrice;if(!Number.isFinite(price))return null;
    const ref=requested==="bpi"?native:global,sourceTimestamp=stamp(shared.source_updated_at,ref.updated_at,latest.source_updated_at,latest.updated_at),timestamp=stamp(shared.observed_at,latest.observed_at,sourceTimestamp);
    return {sourceId:requested==="off"?"raw":requested,sourceType:requested==="off"?"raw":requested,region:requested==="bpi"?region:"GLOBAL",label:requested==="off"?"Unweighted":requested==="bpi"?"BPI Weighted":"Global BPI Weighted",priceUsd:price,highUsd:finite(ref.high_24h??latest.high_24h),lowUsd:finite(ref.low_24h??latest.low_24h),volumeBtc:finite(ref.volume_24h_btc??latest.volume_24h_btc),timestamp,sourceTimestamp,stale:shared.stale===true||latest.stale===true,mode:requested==="off"?"unweighted":requested==="bpi"?"bpi_weighted":"global_bpi_weighted",weightingMode:requested,weightingApplied:requested!=="off",weightedPriceUsd:requested==="bpi"?bpi:globalPrice,unweightedPriceUsd:raw,rawPriceUsd:raw,bpiWeightedPriceUsd:bpi,globalBpiWeightedPriceUsd:globalPrice,priceSet:Object.freeze({rawUsd:raw,bpiWeightedUsd:bpi,globalBpiWeightedUsd:globalPrice}),historySource:requested==="off"?shared.history_source||null:requested,exchangeCount:finite(ref.exchange_count),marketCount:finite(ref.market_count),exchangeIds:Array.isArray(ref.exchanges)?ref.exchanges.slice():[]};
  }
  function resolve(config,id=weightingMode()){
    if(String(id).startsWith("exchange:"))return exchangeQuote(config?.latest,String(id).slice(9),null,config);
    return activeCanonicalQuote(config,id==="raw"?"off":id);
  }
  let publishing=false,lastSignature="";
  function publish(selection){
    if(!(positive(selection?.priceUsd)>0&&positive(selection?.priceQuote)>0&&positive(selection?.fxRate)>0))throw Error("Invalid ticker selection");
    const signature=JSON.stringify(selection);if(publishing||signature===lastSignature&&W.ZZXBPISelection)return W.ZZXBPISelection;lastSignature=signature;
    const value=Object.freeze({...selection,selected_at:Date.now()});W.ZZXBPISelection=W.ZZXSelectedBPI=value;W.ZZXSelectedPriceUsd=value.priceUsd;
    publishing=true;try{try{if(W.ZZXBPIRegistry?.setSelected)W.ZZXBPIRegistry.setSelected(value);else W.ZZXBPIRegistry?.select?.(value);}catch(_){}W.dispatchEvent(new CustomEvent("zzx:bpi-selection",{detail:value}));}finally{publishing=false;}return value;
  }

  W.ZZXBitcoinTickerSelection=Object.freeze({
    __version:14,
    weightingMode,
    nativeRegion,
    weightsEnabled,
    bpiWeightsEnabled,
    globalWeightsEnabled,
    canonicalUnweighted,
    exchangeMap,
    exchangeEligible,
    localConsensus,
    activeCanonicalQuote,
    resolve,
    publish
  });
})();
