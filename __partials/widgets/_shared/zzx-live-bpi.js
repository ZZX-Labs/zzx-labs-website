// __partials/widgets/_shared/zzx-live-bpi.js
// Resident-first BPI telemetry. Currency markets are not geographic user counts.
// All browser index samples use rolling BTC volume, not executed-trade VWAP.
(function () {
  'use strict';
  const W = window;
  if (W.ZZXLiveBPI?.__version >= 12) return;
  // Stop the previous scheduler if this file is installed over a live v11.
  try { W.ZZXLiveBPI?.stop?.(); } catch (_) {}
  const CYCLE = 2500, LIVE_AGE = 15000, MARKET_AGE = 30000, FX_TTL = 60000,
    CONFIG_TTL = 300000, FUTURE = 5000, MAX_MARKETS = 512, MAX_HISTORY = 250000;
  const ALL_ORIGINS = 'https://api.allorigins.win/raw?url=';
  const paths = {latest:'/bitcoin/bpi/api/latest.json', markets:'/bitcoin/bpi/api/markets.json',
    providers:'/bitcoin/bpi/api/provider_urls.json', exchanges:'/bitcoin/bpi/api/exchanges.json',
    countries:'/bitcoin/bpi/api/bpi_country_currencies.json', fx:'/bitcoin/bpi/api/exchange_rates.json'};
  const state = {running:false,timer:null,inflight:null,controller:null,generation:0,
    config:null,configAt:0,fx:{USD:1},fxAt:0,fxSourceAt:null,due:new Map(),
    direct:new Map(),resident:new Map(),publishedMarkets:new Map(),health:new Map(),snapshot:null,history:new Map(),
    historyCount:0,activeTransport:null};
  const record = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const finite = v => (typeof v === 'number' || typeof v === 'string' && /^[-+]?\s*(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(v.trim())) && Number.isFinite(Number(v)) ? Number(v) : NaN;
  const positive = v => finite(v)>0 ? Number(v) : NaN;
  const nonnegative = v => finite(v)>=0 ? Number(v) : NaN;
  const iso = t => Number.isFinite(t) ? new Date(t).toISOString() : null;
  function stamp(v) {
    if (v == null || v === '') return NaN;
    const n = finite(v), t = Number.isFinite(n) ? (n < 1e12 ? n*1000 : n) : typeof v==='string' ? Date.parse(v) : NaN;
    return t>0 && t<=8.64e15 ? t : NaN;
  }
  const fresh = (t,age,now=Date.now()) => Number.isFinite(t) && t<=now+FUTURE && now-t<=age;
  const first = (obj,...keys) => {for(const k of keys)if(obj?.[k]!=null&&obj[k]!=='')return obj[k];return null;};
  const idOK = v => typeof v==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(v) && !['constructor','prototype','__proto__'].includes(v);
  const quoteOK = v => /^[A-Z]{3,5}$/.test(v);
  const copy = v => typeof structuredClone==='function' ? structuredClone(v) : JSON.parse(JSON.stringify(v));
  function freeze(v) {if(v && typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
  function alive(signal) {if(signal?.aborted)throw signal.reason||new Error('Aborted');}
  function safeURL(raw,external) {
    let path=raw;
    if(!external){const prefix=String(W.ZZX?.PREFIX||'').replace(/\/+$/,'');path=W.ZZXAPI?.url?.(raw)||(/^\/(?!\/)/.test(raw)&&/^\/(?!\/)[A-Za-z0-9._~%/-]+$/.test(prefix)&&!/(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(prefix)&&!raw.startsWith(prefix+'/')?prefix+raw:raw);}
    const u=new URL(path,W.location.href);
    if(u.username||u.password||u.hash||!(u.protocol==='https:'||u.protocol==='http:'&&u.origin===W.location.origin&&W.location.protocol==='http:'))throw Error('Unsafe BPI URL');
    if(!external&&u.origin!==W.location.origin)throw Error('Local endpoint must be same-origin');
    return u.href;
  }
  async function json(path,signal,{external=false,timeoutMs=7000}={}) {
    alive(signal);const url=safeURL(path,external);
    const opts={signal,timeoutMs,retries:0,cacheBust:false,cache:'no-store',credentials:external?'omit':'same-origin',redirect:'error'};
    if(W.ZZXAPI?.jsonStrict)return W.ZZXAPI.jsonStrict(url,opts);
    const ctl=new AbortController(),abort=()=>ctl.abort(signal?.reason),timer=W.setTimeout(()=>ctl.abort(),timeoutMs);
    if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
    try{const r=await W.fetch(url,{signal:ctl.signal,cache:'no-store',credentials:opts.credentials,redirect:'error'});
      if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;e.response=r;throw e;}return await r.json();
    }finally{W.clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  async function external(url,signal) {
    const target=safeURL(url,true),prefix=String(W.ZZX_BPI_PROXY_PREFIX||'').trim();
    // An explicitly configured proxy is the transport, not a way around throttling.
    if(prefix)return {payload:await json(prefix+encodeURIComponent(target),signal,{external:true}),transport:'configured-proxy'};
    try{return {payload:await json(target,signal,{external:true}),transport:'direct-rest'};}
    catch(e){alive(signal);if(!W.ZZX_BPI_ALLOW_ALLORIGINS||e.status)throw e;
      return {payload:await json(ALL_ORIGINS+encodeURIComponent(target),signal,{external:true,timeoutMs:9000}),transport:'allorigins'};}
  }
  function market(c,price,volume,high=null,low=null) {
    const p=positive(price);let v=nonnegative(volume),hi=positive(high),lo=positive(low);
    if(c.volume_unit==='quote')v/=p;
    if(!Number.isFinite(p))throw Error('Invalid price');
    if(!Number.isFinite(v))throw Error('Invalid BTC volume');
    if(Number.isFinite(hi)&&Number.isFinite(lo)&&hi<lo){hi=NaN;lo=NaN;}
    return {exchange:c.id,market_key:c.market_key,label:c.label||c.id,quote:c.quote,pair:c.pair,
      native_price:p,volume_24h_btc:v,high_24h_native:hi,low_24h_native:lo,
      volume_basis:c.volume_unit==='quote'?'quote_volume_divided_by_last_price':'reported_base_volume'};
  }
  const pairKey=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^XBT/,'BTC').replace(/^XXBTZ?/,'BTC');
  function pick(rows,c,keys=['symbol','market','pair','currency_pair','product_code','marketId','currencyPair']) {
    if(!Array.isArray(rows)||!rows.length)throw Error('Missing market rows');
    const matches=rows.filter(r=>keys.some(k=>r?.[k]&&pairMatches(r[k],c))||(r?.target_currency&&r?.quote_currency&&pairMatches(r.target_currency+r.quote_currency,c)));
    if(matches.length===1)return matches[0];
    if(rows.length===1&&!keys.some(k=>rows[0]?.[k])&&!rows[0]?.target_currency)return rows[0];
    throw Error('Configured BTC market not uniquely identified');
  }
  function keyed(obj,c){if(!record(obj))throw Error('Missing keyed market');const hit=Object.entries(obj).filter(([k])=>pairMatches(k,c));if(hit.length===1)return hit[0][1];throw Error('Configured BTC market not uniquely identified');}
  // Legacy adapters retain their field mappings. Multi-market payloads must select the configured pair.
  function parse(c,p) {
    let r=p;const m=(...a)=>market(c,...a),v=(...k)=>first(r,...k);
    switch(c.adapter){
      case 'coinbase_exchange':return m(r.price,r.volume);
      case 'kraken':if(p?.error?.length)throw Error('Kraken returned an error');r=keyed(p?.result,c);return m(r?.c?.[0],r?.v?.[1],r?.h?.[1],r?.l?.[1]);
      case 'gemini':return m(r.last,first(r.volume,'BTC','btc')??(record(r.volume)?null:r.volume),r.high,r.low);
      case 'bitstamp':case 'coincheck':case 'zaif':case 'korbit':case 'cexio':return m(r.last,r.volume,r.high,r.low);
      case 'bitfinex':return m(r?.[6],r?.[7],r?.[8],r?.[9]);
      case 'binance_24h':return m(r.lastPrice,r.volume,r.highPrice,r.lowPrice);
      case 'bitflyer':return m(r.ltp,r.volume_by_product);
      case 'upbit':r=pick(p,c);return m(r.trade_price,r.acc_trade_volume_24h,r.high_price,r.low_price);
      case 'bithumb':r=p?.data;return m(r?.closing_price,r?.units_traded_24H,r?.max_price,r?.min_price);
      case 'btcmarkets':return m(r.lastPrice,r.volume24h,r.high24h,r.low24h);
      case 'independent_reserve':return m(r.LastPrice,r.DayVolumeXbt,r.DayHighestPrice,r.DayLowestPrice);
      case 'bitso':r=p?.payload;return m(r?.last,r?.volume,r?.high,r?.low);
      case 'btcturk':r=pick(p?.data,c,['pair','pairSymbol','symbol']);return m(r.last,r.volume,r.high,r.low);
      case 'bitkub':r=keyed(p,c);return m(r.last,r.baseVolume,r.high24hr,r.low24hr);
      case 'indodax':r=p?.ticker;return m(r?.last,r?.vol_btc,r?.high,r?.low);
      case 'luno':return m(r.last_trade,r.rolling_24_hour_volume);
      case 'valr':return m(r.lastTradedPrice,r.baseVolume,r.highPrice,r.lowPrice);
      case 'mercado_bitcoin':r=p?.ticker;return m(r?.last,r?.vol,r?.high,r?.low);
      case 'whitebit':r=first(p,'last_price')!=null?p:keyed(p,c);return m(r.last_price,r.base_volume??r.volume,r.high,r.low);
      case 'bitbank':r=p?.data||p;return m(r.last,r.vol,r.high,r.low);
      case 'gmo_coin':r=pick(p?.data,c);return m(r.last,r.volume,r.high,r.low);
      case 'coinone':r=p?.tickers||p?.ticker||p?.data;r=Array.isArray(r)?pick(r,c):r;return m(v('last','last_price','close'),v('target_volume','volume','yesterday_last_volume'),v('high','high_price'),v('low','low_price'));
      case 'buda':r=p?.ticker;return m(Array.isArray(r?.last_price)?r.last_price[0]:r?.last_price,Array.isArray(r?.volume)?r.volume[0]:r?.volume);
      case 'bitvavo':r=Array.isArray(p)?pick(p,c):p;return m(r.last,r.volume,r.high,r.low);
      case 'paymium':return m(v('price','last','midpoint','vwap'),r.volume,r.high,r.low);
      case 'max_exchange':r=p?.ticker||p;return m(r.last,r.volume,r.high,r.low);
      case 'bitopro':r=p?.data||p;r=Array.isArray(r)?pick(r,c):r;return m(v('lastPrice','last_price','last'),v('volume24hr','volume24h','volume'),v('high24hr','high24h','high'),v('low24hr','low24h','low'));
      case 'novadax':r=pick(p?.data,c);return m(v('lastPrice','last_price','last'),v('amount24h','baseVolume','volume'),v('high24h','high'),v('low24h','low'));
      case 'coindcx':r=pick(Array.isArray(p)?p:p?.data,c);return m(v('last_price','lastPrice','last'),v('volume','base_volume','baseVolume'),v('high','high24h'),v('low','low24h'));
      case 'coins_ph':return m(v('lastPrice','last_price','last'),v('volume','baseVolume','base_volume'),v('highPrice','high24h','high'),v('lowPrice','low24h','low'));
      default:throw Error('Unsupported adapter '+c.adapter);
    }
  }
  // Some exchanges express the quote first (e.g. KRW-BTC). Accept only exact reverse pair identifiers.
  function pairMatches(value,c){const key=pairKey(value);return key===pairKey(c.pair)||key===c.quote+'BTC'||key==='BTC'+c.quote;}
  function normalize(row,now=Date.now()){
    const q=row.quote,rate=q==='USD'?1:positive(state.fx[q]);
    if(q!=='USD'&&(!fresh(state.fxAt,FX_TTL*2,now)||Number.isFinite(state.fxSourceAt)&&!fresh(state.fxSourceAt,48*3600000,now)))throw Error('Stale FX '+q);
    if(!Number.isFinite(rate))throw Error('Missing FX '+q);
    const price=positive(row.native_price/rate);if(!Number.isFinite(price))throw Error('Invalid USD price');
    return {...row,price_usd:price,high_24h_usd:Number.isFinite(row.high_24h_native)?row.high_24h_native/rate:null,
      low_24h_usd:Number.isFinite(row.low_24h_native)?row.low_24h_native/rate:null,fx_rate:rate,
      fx_source_updated_at:q==='USD'?null:iso(state.fxSourceAt),fx_fetched_at:q==='USD'?null:iso(state.fxAt)};
  }
  function median(values){const a=values.filter(Number.isFinite).slice().sort((x,y)=>x-y),m=Math.floor(a.length/2);return a.length?(a.length%2?a[m]:(a[m-1]+a[m])/2):NaN;}
  function sanity(rows){
    rows=Array.isArray(rows)?rows:[];const prices=rows.map(r=>positive(r?.price_usd)).filter(Number.isFinite),center=median(prices);
    const mad=median(prices.map(p=>Math.abs(p-center))),madPct=prices.length>=3?mad/center*100:0;
    const bandPct=prices.length<3?20:Math.min(20,Math.max(7.5,8*madPct));
    const medianVolume=median(rows.filter(r=>Math.abs(positive(r?.price_usd)-center)/center*100<=bandPct).map(r=>positive(r.volume_24h_btc)));
    const volumeLimit=Math.min(1000000,Math.max(100000,Number.isFinite(medianVolume)?medianVolume*100:0));
    const accepted=[],quarantined=[];
    for(const source of rows){const r={...source},p=positive(r.price_usd),v=nonnegative(r.volume_24h_btc),dev=(p-center)/center*100,reasons=[];
      if(!Number.isFinite(p))reasons.push('invalid_price');else if(Math.abs(dev)>bandPct)reasons.push('price_consensus_outlier');
      if(!Number.isFinite(v))reasons.push('invalid_volume');else if(v>volumeLimit)reasons.push('volume_outlier');
      Object.assign(r,{consensus_price_usd:Number.isFinite(center)?center:null,consensus_deviation_pct:Number.isFinite(dev)?dev:null,consensus_price_band_pct:bandPct,volume_sanity_limit_btc:volumeLimit,index_eligible:!reasons.length,exclusion_reason:reasons.join(',')||null,weight:0});
      (reasons.length?quarantined:accepted).push(r);}
    return {accepted,quarantined,center,madPct,bandPct,medianVolume,volumeLimit};
  }
  function indexCalc(rows){
    const a=(Array.isArray(rows)?rows:[]).filter(r=>r?.index_eligible!==false&&positive(r?.price_usd)>0&&Number.isFinite(nonnegative(r?.volume_24h_btc)));
    const sum=f=>a.reduce((s,r)=>s+f(r),0),w=r=>nonnegative(r.weight_ratio)||0,weight=sum(w),volume=sum(r=>Number(r.volume_24h_btc));
    const metric=(field,weighted)=>{const pairs=a.map(r=>[positive(r[field]),weighted?w(r):1]).filter(([p,x])=>Number.isFinite(p)&&x>0);const total=pairs.reduce((s,r)=>s+r[1],0);return total?pairs.reduce((s,r)=>s+r[0]*r[1],0)/total:null;};
    const weighted=metric('price_usd',true),unweighted=metric('price_usd',false);
    return {weighted_price_usd:weighted,unweighted_price_usd:unweighted,price_usd:weighted,volume_24h_btc:volume,market_count:a.length,exchange_count:new Set(a.map(r=>r.exchange)).size,global_weight_share_ratio:weight,global_weight_share_percent:weight*100,high_24h:metric('high_24h_usd',true),low_24h:metric('low_24h_usd',true),method_weighted:'global_volume_weighted_subset_renormalized',method_unweighted:'arithmetic_mean'};
  }
  function pushHistory(source,price,volume,high,low,time){
    if(!Number.isFinite(positive(price))||!Number.isFinite(time))return;
    let list=state.history.get(source);if(!list){list=[];state.history.set(source,list);}
    const prev=list.at(-1);if(prev&&time<=prev.t)return;
    const v=Number.isFinite(nonnegative(volume))?Number(volume):null,change=prev?price-prev.price:null;
    list.push({t:time,open:price,high:price,low:price,close:price,price,high_24h:positive(high)||null,low_24h:positive(low)||null,volume_24h_btc:v,volume_open_24h_btc:v,volume_high_24h_btc:v,volume_low_24h_btc:v,volume_close_24h_btc:v,change,change_pct:prev?change/prev.price*100:null,sample_kind:'point',volume_kind:'rolling_24h_btc'});state.historyCount++;
    const max=/^(?:bpi|global-bpi)(?:$|[:\-])/.test(source)?34560:7200;
    const cutoff=Date.now()-86400000;let remove=Math.max(0,list.length-max);while(remove<list.length&&list[remove].t<cutoff)remove++;
    if(remove){list.splice(0,remove);state.historyCount-=remove;}
    while(state.historyCount>MAX_HISTORY||state.history.size>1024){let oldest=null;for(const [k,a] of state.history)if(!oldest||((a[0]?.t??0)<oldest[1]))oldest=[k,a[0]?.t??0];if(!oldest)break;const a=state.history.get(oldest[0]);if(a.length){const n=Math.min(256,a.length);a.splice(0,n);state.historyCount-=n;}if(!a.length)state.history.delete(oldest[0]);}
  }
  function addIndexHistory(s,t){const g=s.global_bpi||{},b=s.bpi||{};
    pushHistory('global-bpi',positive(g.weighted_price_usd??s.global_bpi_usd),g.volume_24h_btc,g.high_24h,g.low_24h,t);
    pushHistory('global-bpi-unweighted',positive(g.unweighted_price_usd??s.global_bpi_unweighted_usd),g.volume_24h_btc,g.high_24h,g.low_24h,t);
    pushHistory('bpi',positive(b.weighted_price_usd??s.bpi_weighted_price_usd),b.volume_24h_btc,b.high_24h,b.low_24h,t);
    for(const [country,i] of Object.entries(s.national_bpi||{}))if(/^[A-Z]{2}$/.test(country)){pushHistory('bpi:'+country,positive(i.weighted_price_usd),i.volume_24h_btc,i.high_24h,i.low_24h,t);pushHistory('bpi-unweighted:'+country,positive(i.unweighted_price_usd),i.volume_24h_btc,i.high_24h,i.low_24h,t);}
  }
  function commit(s){state.snapshot=freeze(s);W.ZZXLiveBPISnapshot=state.snapshot;try{W.dispatchEvent(new CustomEvent('zzx:live-bpi',{detail:state.snapshot}));}catch(_){}return state.snapshot;}
  function stale(reason){if(state.snapshot&&!state.snapshot.stale)return commit({...state.snapshot,stale:true,error:reason});return state.snapshot;}
  function healthSet(k,info){state.health.set(k,freeze({...info,checked_at:iso(Date.now())}));while(state.health.size>MAX_MARKETS+32)state.health.delete(state.health.keys().next().value);}
  function policy(c){const p=state.config?.exchanges?.sources||{},v=p[c.market_key]||p[c.id]||{};return c.enabled_poll&&c.browser_enabled!==false&&v.enabled!==false&&!String(v.status||'').startsWith('quarantined-');}
  function derive(providers){const regions={US:'USD'};for(const c of providers)if(/^[A-Z]{2}$/.test(c.region)&&!regions[c.region])regions[c.region]=c.quote;return {default_country:'US',regions};}
  async function config(signal){if(state.config&&fresh(state.configAt,CONFIG_TTL))return;
    const [p,e,c]=await Promise.allSettled([json(paths.providers,signal),json(paths.exchanges,signal),json(paths.countries,signal)]);alive(signal);
    if(p.status!=='fulfilled'||e.status!=='fulfilled'||!record(p.value?.providers)||!record(e.value)){
      healthSet('config',{ok:false,error:'Provider configuration unavailable'});if(state.config&&fresh(state.configAt,CONFIG_TTL*2))return;throw Error('Provider configuration unavailable');}
    const providers=[],seen=new Set(),pairs=new Set();for(const [key,x] of Object.entries(p.value.providers).slice(0,MAX_MARKETS)){
      if(!record(x))continue;const id=x.id||key,quote=String(x.quote||'USD').toUpperCase(),pair=String(x.pair||x.symbol||'BTC'+quote),market_key=x.market_key||`${id}::${pairKey(pair)}`;
      if(!idOK(id)||!idOK(market_key)||!quoteOK(quote)||!x.adapter||!x.price_volume_url||seen.has(market_key))continue;
      const pairID=id+'::'+quote;if(pairs.has(pairID))continue;
      if(!pairMatches(pair,{pair:'BTC'+quote,quote}))continue;
      try{safeURL(x.price_volume_url,true);}catch(_){continue;}seen.add(market_key);pairs.add(pairID);providers.push({...x,id,quote,pair,market_key,region:String(x.region||'').toUpperCase()});}
    const fallback=derive(providers),regions=Object.create(null),raw=c.status==='fulfilled'?c.value:null;
    for(const [k,v] of Object.entries(record(raw?.regions)?raw.regions:fallback.regions))if(/^[A-Z]{2}$/.test(k)&&quoteOK(String(v)))regions[k]=v;
    const country=/^[A-Z]{2}$/.test(raw?.default_country||'')?raw.default_country:'US';
    state.config={providers,exchanges:e.value,countryCurrencies:{regions,default_country:country}};state.configAt=Date.now();
    // A provider change invalidates old observations rather than reviving old pairs.
    for(const [key,row] of state.direct){const cfg=providers.find(x=>x.market_key===key);if(!cfg||!policy(cfg)||row.config_signature!==JSON.stringify([cfg.adapter,cfg.price_volume_url,cfg.quote,cfg.volume_unit]))state.direct.delete(key);}
    for(const key of state.due.keys())if(!seen.has(key))state.due.delete(key);
    healthSet('config',{ok:true,market_count:providers.length});healthSet('country-currency-map',{ok:!!raw,optional:true,derived:!raw});
  }
  async function fx(signal){if(fresh(state.fxAt,FX_TTL))return;
    try{const d=await json(paths.fx,signal);alive(signal);if(!record(d?.rates)||['base','base_currency','baseCurrency','base_code'].some(k=>d[k]!=null&&String(d[k]).toUpperCase()!=='USD')||d.rates?.USD!=null&&positive(d.rates.USD)!==1)throw Error('Expected USD-base FX');
      const sourceAt=stamp(d.source_updated_at??d.updated_at??d.date);if(Number.isFinite(sourceAt)&&!fresh(sourceAt,48*3600000))throw Error('FX observation stale');
      const rates={USD:1};for(const [k,v] of Object.entries(d.rates))if(k!=='USD'&&quoteOK(k)&&positive(v)>0)rates[k]=Number(v);
      state.fx=rates;state.fxAt=Date.now();state.fxSourceAt=Number.isFinite(sourceAt)?sourceAt:null;healthSet('fx',{ok:true,source_updated_at:iso(sourceAt)});
    }catch(e){alive(signal);healthSet('fx',{ok:false,error:String(e.message||e)});}}
  async function resident(signal){
    const [l,m]=await Promise.allSettled([json(paths.latest,signal,{timeoutMs:4500}),json(paths.markets,signal,{timeoutMs:4500})]);alive(signal);
    if(l.status!=='fulfilled')throw l.reason;const latest=l.value,now=Date.now(),time=stamp(latest?.source_updated_at??latest?.updated_at);
    if(!record(latest)||latest.stale===true||!fresh(time,LIVE_AGE,now))throw Error('Resident observation stale or invalid');
    const global=positive(latest.global_bpi?.weighted_price_usd??latest.global_bpi_usd),local=positive(latest.national_bpi?.[latest.default_country||latest.bpi_country||'US']?.weighted_price_usd??latest.bpi?.weighted_price_usd??latest.weighted_average?.price_usd);
    if(!Number.isFinite(global)&&!Number.isFinite(local))throw Error('Resident index missing explicit weighted price');
    if(state.activeTransport==='resident'&&time<stamp(state.snapshot?.source_updated_at))throw Error('Resident observation regressed');
    const rows=m.status==='fulfilled'&&Array.isArray(m.value?.markets)?m.value.markets:[],marketTime=stamp(m.value?.source_updated_at??m.value?.updated_at);
    const batchA=latest.snapshot_id??latest.batch_id,batchB=m.value?.snapshot_id??m.value?.batch_id;
    const match=Number.isFinite(marketTime)&&Math.abs(marketTime-time)<=CYCLE&&fresh(marketTime,LIVE_AGE,now)&&(batchA==null||batchB==null||batchA===batchB);
    const map=new Map();for(const raw of rows.slice(0,MAX_MARKETS)){if(!record(raw)||!idOK(raw.exchange)||!Number.isFinite(positive(raw.price_usd)))continue;const key=String(raw.market_key||`${raw.exchange}::${raw.pair||raw.quote||''}`);if(!idOK(key)||map.has(key))continue;map.set(key,freeze({...copy(raw),market_key:key,coherence:match?'timestamp_matched':'unverified',stale:!match}));}
    if(state.activeTransport!=='resident'){state.direct.clear();state.due.clear();state.publishedMarkets.clear();}
    state.resident=map;state.activeTransport='resident';
    const s={...copy(latest),source_updated_at:iso(time),observed_at:iso(now),transport:'resident-rest',stale:false,market_rows_coherent:match,market_rows_available:map.size};
    healthSet('local-bpi-api',{ok:true,age_ms:now-time,source_updated_at:iso(time),market_rows:map.size,market_rows_coherent:match});
    addIndexHistory(s,time);if(match)for(const row of map.values())if(row.index_eligible!==false){pushHistory(row.market_key,Number(row.price_usd),row.volume_24h_btc,row.high_24h_usd,row.low_24h_usd,time);if([...map.values()].filter(x=>x.exchange===row.exchange).length===1)pushHistory(row.exchange,Number(row.price_usd),row.volume_24h_btc,row.high_24h_usd,row.low_24h_usd,time);}
    return commit(s);
  }
  async function poll(c,signal){const started=performance.now(),key=c.market_key;
    try{const {payload,transport}=await external(c.price_volume_url,signal);alive(signal);const now=Date.now(),row=parse(c,payload);
      const ts=c.timestamp_field?stamp(payload?.[c.timestamp_field]):NaN;if(c.timestamp_field&&!fresh(ts,MARKET_AGE,now))throw Error('Market source observation stale or invalid');
      const item={...row,transport,fetched_at:iso(now),updated_at:iso(now),source_updated_at:iso(ts),observation_basis:Number.isFinite(ts)?'source_timestamp':'retrieval_time',config_signature:JSON.stringify([c.adapter,c.price_volume_url,c.quote,c.volume_unit])};
      state.direct.set(key,freeze(item));healthSet(key,{ok:true,exchange:c.id,elapsed_ms:performance.now()-started,updated_at:item.updated_at,source_updated_at:item.source_updated_at});
    }catch(e){alive(signal);const retry=e.response?.headers?.get('Retry-After'),n=finite(retry),wait=Number.isFinite(n)?n*1000:Date.parse(retry)-Date.now();const backoff=e.status===429?Math.max(60000,Number.isFinite(wait)?wait:0):10000;
      state.due.set(key,Math.max(state.due.get(key)||0,Date.now()+backoff));healthSet(key,{ok:false,exchange:c.id,error:String(e.message||e),http_status:e.status||null,elapsed_ms:performance.now()-started});}
  }
  function publishDirect(){
    const now=Date.now(),rows=[],rejected=[];
    for(const c of state.config.providers){const raw=state.direct.get(c.market_key);if(!raw)continue;
      if(!policy(c)||!fresh(stamp(raw.source_updated_at??raw.fetched_at),MARKET_AGE,now)){rejected.push({...raw,index_eligible:false,exclusion_reason:!policy(c)?'policy_excluded':'stale_market'});continue;}
      try{rows.push(normalize(raw,now));}catch(e){rejected.push({...raw,index_eligible:false,exclusion_reason:'fx_unavailable'});healthSet(c.market_key,{ok:false,error:String(e.message||e)});}}
    const checked=sanity(rows),a=checked.accepted,excluded=[...checked.quarantined,...rejected],total=a.reduce((s,r)=>s+r.volume_24h_btc,0);
    if(new Set(a.filter(r=>r.volume_24h_btc>0).map(r=>r.exchange)).size<2||!(total>0)){healthSet('browser-bpi',{ok:false,error:'Insufficient eligible independent exchanges',market_count:a.length});return stale('Insufficient eligible independent exchanges');}
    for(const r of a){const w=r.volume_24h_btc/total;Object.assign(r,{weight:w,weight_ratio:w,weight_decimal:w,weight_percent_decimal:w,weight_percent:w*100,weighted_price_contribution_usd:r.price_usd*w,global_volume_24h_btc:total});}
    const global=indexCalc(a);global.global_weight_share_ratio=1;global.global_weight_share_percent=100;global.method_weighted='global_24h_btc_volume_weighted';
    const national=Object.create(null),exchanges=Object.create(null),countries=state.config.countryCurrencies,defaultCountry=countries.default_country;
    for(const [country,currency] of Object.entries(countries.regions)){const group=a.filter(r=>r.quote===currency);if(group.length)national[country]={country_code:country,currency,scope_method:'national_currency_market',...indexCalc(group)};}
    const bpi=national[defaultCountry]||{country_code:defaultCountry,...indexCalc([])},time=Math.min(...a.map(r=>stamp(r.source_updated_at??r.fetched_at))),updated=iso(now);
    for(const r of [...a,...excluded]){const k=r.exchange;if(!exchanges[k])exchanges[k]=[];exchanges[k].push(r);
      const old=state.health.get(r.market_key)||{};healthSet(r.market_key,{...old,index_eligible:r.index_eligible,quarantined:!r.index_eligible,exclusion_reason:r.exclusion_reason||null,consensus_deviation_pct:r.consensus_deviation_pct??null});}
    for(const [k,group] of Object.entries(exchanges)){const ok=group.filter(r=>r.index_eligible),i=indexCalc(ok),ratio=i.global_weight_share_ratio,raw=group[0];
      exchanges[k]={label:raw.label,price_usd:i.weighted_price_usd,raw_price_usd:group.length===1?positive(raw.price_usd)||null:null,quote:group.length===1?raw.quote:null,fiat_quotes:[...new Set(group.map(r=>r.quote))],market_count:group.length,eligible_market_count:ok.length,volume_24h_btc:i.volume_24h_btc,raw_volume_24h_btc:group.reduce((s,r)=>s+(nonnegative(r.volume_24h_btc)||0),0),high_24h:i.high_24h,low_24h:i.low_24h,weight:ratio,weight_ratio:ratio,weight_decimal:ratio,weight_percent_decimal:ratio,weight_percent:ratio*100,weighted_price_contribution_usd:ok.reduce((s,r)=>s+r.weighted_price_contribution_usd,0),global_volume_24h_btc:total,index_eligible:!!ok.length,exclusion_reason:ok.length?null:[...new Set(group.map(r=>r.exclusion_reason))].join(','),updated_at:iso(Math.max(...group.map(r=>stamp(r.fetched_at)))),mode:'browser-live-national-global-weighted'};}
    const latest={schema:'zzx-bpi-browser-live-v5-national-global-weighted',updated_at:updated,source_updated_at:iso(time),observed_at:updated,transport:'browser-rest',mode:'browser-live',stale:false,default_country:defaultCountry,weights_enabled_default:true,weight_basis:'eligible 24h BTC volume / eligible global 24h BTC volume',price_method:'rolling_volume_weighted_last_trade_quotes',source_time_basis:a.every(r=>r.observation_basis==='source_timestamp')?'source_timestamps':'source_or_retrieval_timestamps',weighted_average:{price_usd:bpi.weighted_price_usd,vwap_usd:bpi.weighted_price_usd,unweighted_price_usd:bpi.unweighted_price_usd,method:'bpi_24h_btc_volume_weighted',vwap_usd_is_legacy_alias:true,updated_at:updated},price_usd:bpi.weighted_price_usd,bpi_usd:bpi.weighted_price_usd,bpi_weighted_price_usd:bpi.weighted_price_usd,raw_price_usd:global.unweighted_price_usd,unweighted_bpi_usd:bpi.unweighted_price_usd,bpi_country:defaultCountry,volume_24h_btc:bpi.volume_24h_btc,high_24h:bpi.high_24h,low_24h:bpi.low_24h,bpi_exchange_count:bpi.exchange_count,bpi_market_count:bpi.market_count,bpi,national_bpi:national,global_bpi:{...global,updated_at:updated,method:'browser-live-global-24h-btc-volume-weighted'},global_bpi_usd:global.weighted_price_usd,global_bpi_unweighted_usd:global.unweighted_price_usd,quarantined_exchange_count:new Set(excluded.map(r=>r.exchange)).size,quarantined_market_count:excluded.length,sanity:{consensus_price_usd:checked.center,median_absolute_deviation_pct:checked.madPct,price_band_pct:checked.bandPct,median_positive_volume_btc:Number.isFinite(checked.medianVolume)?checked.medianVolume:null,volume_limit_btc:checked.volumeLimit},exchanges};
    state.activeTransport='browser';state.resident.clear();state.publishedMarkets=new Map([...a,...excluded].map(r=>[r.market_key,freeze({...r})]));healthSet('browser-bpi',{ok:true,market_count:a.length,source_updated_at:iso(time)});
    // History uses actual newest contributing retrieval, not the scheduler clock.
    const sampleTime=Math.max(...a.map(r=>stamp(r.source_updated_at??r.fetched_at)));
    addIndexHistory(latest,sampleTime);for(const r of a){const t=stamp(r.source_updated_at??r.fetched_at);pushHistory(r.market_key,r.price_usd,r.volume_24h_btc,r.high_24h_usd,r.low_24h_usd,t);if(exchanges[r.exchange].market_count===1)pushHistory(r.exchange,r.price_usd,r.volume_24h_btc,r.high_24h_usd,r.low_24h_usd,t);}
    return commit(latest);
  }
  async function run(signal){
    try{return await resident(signal);}catch(e){alive(signal);healthSet('local-bpi-api',{ok:false,error:String(e.message||e)});}
    try{await Promise.all([config(signal),fx(signal)]);alive(signal);const now=Date.now();
      // Prioritize oldest due markets, bound fan-out, and honor configured intervals above the minimum.
      const due=state.config.providers.filter(c=>policy(c)&&now>=(state.due.get(c.market_key)||0)).sort((a,b)=>(state.due.get(a.market_key)||0)-(state.due.get(b.market_key)||0)).slice(0,12);
      let index=0;await Promise.all(Array.from({length:Math.min(6,due.length)},async()=>{while(index<due.length){alive(signal);const c=due[index++],interval=Math.max(CYCLE,Math.min(86400000,positive(c.poll_interval_ms)||CYCLE));state.due.set(c.market_key,Date.now()+interval);await poll(c,signal);}}));alive(signal);return publishDirect();
    }catch(e){alive(signal);healthSet('browser-bpi',{ok:false,error:String(e.message||e)});return stale(String(e.message||e));}
  }
  function cycle(){if(state.inflight)return state.inflight;const ctl=new AbortController();state.controller=ctl;
    const work=run(ctl.signal).finally(()=>{if(state.inflight===work){state.inflight=null;state.controller=null;}});state.inflight=work;return work;}
  function schedule(g){if(!state.running||g!==state.generation)return;state.timer=W.setTimeout(async()=>{state.timer=null;try{await cycle();}catch(_){}finally{schedule(g);}},CYCLE);}
  async function start(){if(state.running)return state.inflight||state.snapshot;state.running=true;const g=++state.generation;
    try{if(state.inflight&&state.controller?.signal.aborted)await state.inflight.catch(()=>{});if(!state.running||g!==state.generation)return state.snapshot;return await cycle();}catch(e){if(g===state.generation&&!state.controller?.signal.aborted)healthSet('browser-bpi',{ok:false,error:String(e.message||e)});return state.snapshot;}finally{schedule(g);}}
  function stop(){state.running=false;state.generation++;W.clearTimeout(state.timer);state.timer=null;state.controller?.abort();}
  function snapshot(){const s=state.snapshot;if(s&&!s.stale&&!fresh(stamp(s.source_updated_at??s.updated_at),s.transport==='resident-rest'?LIVE_AGE:MARKET_AGE))return freeze({...s,stale:true,error:'Snapshot expired'});return s;}
  function history(source='global-bpi',from=null,to=null){const a=state.history.get(source)||[];return a.filter(p=>p.t>=Date.now()-86400000&&(from==null||p.t>=Number(from))&&(to==null||p.t<=Number(to))).map(p=>({...p}));}
  function markets(){const isResident=state.activeTransport==='resident',expired=snapshot()?.stale===true;return [...(isResident?state.resident:state.publishedMarkets.size?state.publishedMarkets:state.direct).values()].map(r=>({...copy(r),stale:expired||r.stale===true||!isResident&&!fresh(stamp(r.source_updated_at??r.fetched_at),MARKET_AGE)}));}
  function health(){const out=Object.fromEntries(state.health);for(const c of state.config?.providers||[]){if(state.config.providers.filter(x=>x.id===c.id).length===1&&out[c.market_key]&&!Object.hasOwn(out,c.id))out[c.id]=out[c.market_key];}return copy(out);}
  W.ZZXLiveBPI=Object.freeze({__version:12,start,stop,cycle,snapshot,history,health,markets,sanity,indexCalc});
})();
