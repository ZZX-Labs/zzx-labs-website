/* ZZX historical market client v9. Python owns aggregation; browser fallback
 * preserves observations without inventing candles or interval trade volume. */
(function () {
  'use strict';
  const W = window, D = document;
  if (W.ZZXHistoryClient?.__version >= 9) return;
  const BASE = '/bitcoin/bpi/history', STATIC = '/bitcoin/bpi/api/history-live.json';
  const TTL = 5000, SOURCE_TTL = 60000, MAX_POINTS = 150000, MAX_ROWS = 250000;
  const MAX_BYTES = 32 * 1024 * 1024, MAX_CACHE_BYTES = 32 * 1024 * 1024;
  const cache = new Map(), pending = new Map(), cooldown = new Map();
  let cacheBytes = 0;
  const script = D.currentScript?.src || '';
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const record = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const finite = v => (typeof v === 'number' || typeof v === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())) && Number.isFinite(Number(v)) ? Number(v) : NaN;
  const positive = v => finite(v) > 0 ? finite(v) : null;
  const nonnegative = v => finite(v) >= 0 ? finite(v) : null;
  const clone = v => typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v));
  const reason = s => s?.reason ?? new DOMException('History request aborted','AbortError');
  function alive(s) { if (s?.aborted) throw reason(s); }
  function abortable(task, signal) {
    if (!signal) return Promise.resolve(task);
    if (signal.aborted) return Promise.reject(reason(signal));
    return new Promise((resolve,reject) => {
      const stop = () => { signal.removeEventListener('abort',stop); reject(reason(signal)); };
      signal.addEventListener('abort',stop,{once:true});
      Promise.resolve(task).then(v => { signal.removeEventListener('abort',stop); resolve(v); },e => { signal.removeEventListener('abort',stop); reject(e); });
    });
  }
  function local(path) {
    let p = W.ZZX?.PREFIX ?? W.ZZX?.prefix ?? D.documentElement?.getAttribute('data-zzx-prefix');
    if (p == null && script) {
      const u = new URL(script,D.baseURI), i = u.pathname.lastIndexOf('/__partials/widgets/_shared/zzx-history-client.js');
      p = i >= 0 ? u.pathname.slice(0,i) : '';
    }
    p = String(p || '').replace(/\/+$/,'');
    if (!/^\/(?!\/)[\w.~%/-]+$/.test(p) || /(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(p)) p = '';
    const target = new URL(W.ZZXAPI?.url ? W.ZZXAPI.url(path) : p + path,D.baseURI);
    if (target.origin !== W.location.origin || target.username || target.password) throw Error('History endpoint must be same-origin');
    return target.href;
  }
  async function readJSON(response,signal) {
    const length = finite(response.headers?.get('content-length'));
    if (length > MAX_BYTES) { try { response.body?.cancel().catch(()=>{}); } catch (_) {} throw Error('History response exceeds 32 MiB'); }
    if (!response.body?.getReader) {
      const text = await abortable(response.text(),signal);
      if (new TextEncoder().encode(text).length > MAX_BYTES) throw Error('History response exceeds 32 MiB');
      return JSON.parse(text);
    }
    const reader = response.body.getReader(), decoder = new TextDecoder();
    const chunks = []; let size = 0, done = false;
    try {
      for (;;) {
        alive(signal);
        const part = await abortable(reader.read(),signal);
        if (part.done) { done = true; break; }
        size += part.value.byteLength;
        if (size > MAX_BYTES) throw Error('History response exceeds 32 MiB');
        chunks.push(decoder.decode(part.value,{stream:true}));
      }
      chunks.push(decoder.decode()); alive(signal);
      return JSON.parse(chunks.join(''));
    } finally {
      if (!done) { try { reader.cancel().catch(()=>{}); } catch (_) {} }
      try { reader.releaseLock(); } catch (_) {}
    }
  }
  async function json(path,signal,timeoutMs) {
    alive(signal);
    const controller = new AbortController();
    const forward = () => controller.abort(reason(signal));
    signal?.addEventListener('abort',forward,{once:true});
    const timer = W.setTimeout(() => controller.abort(new DOMException('History request timed out','TimeoutError')),timeoutMs);
    try {
      const target = local(path), opts = {method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal};
      const work = W.ZZXAPI?.fetchRaw ? W.ZZXAPI.fetchRaw(target,{...opts,cacheBust:true,retries:0,timeoutMs:0}) : W.fetch(target,opts);
      const r = await abortable(work,controller.signal);
      if (!r.ok) { const e = Error('History HTTP '+r.status); e.status=r.status; e.response=r; throw e; }
      return await readJSON(r,controller.signal);
    } finally { W.clearTimeout(timer); signal?.removeEventListener('abort',forward); }
  }
  function retryDelay(error) {
    const status = finite(error?.status);
    const header = error?.response?.headers?.get('Retry-After');
    const seconds = finite(header), date = typeof header === 'string' ? Date.parse(header) : NaN;
    const wait = Number.isFinite(seconds) ? Math.max(0,seconds*1000) : Number.isFinite(date) ? Math.max(0,date-Date.now()) : 0;
    if (status === 429 || status === 503) return Math.max(60000,wait);
    if (status === 401 || status === 403) return Math.max(300000,wait);
    if (status === 404 || status === 405 || status === 501) return 15000;
    if (status >= 500 || status === 408 || !Number.isFinite(status)) return Math.max(15000,wait);
    return 0;
  }
  async function endpoint(kind,path,signal,timeoutMs) {
    const until = cooldown.get(kind) || 0;
    if (until > Date.now()) { const e = Error(kind+' history endpoint cooling down'); e.retryAt=until; throw e; }
    try { return await json(path,signal,timeoutMs); }
    catch (e) {
      alive(signal); const delay = retryDelay(e);
      if (delay) cooldown.set(kind,Math.max(cooldown.get(kind)||0,Date.now()+delay));
      throw e;
    }
  }
  function evict(key) { const old=cache.get(key); if(old) { cacheBytes-=old.bytes; cache.delete(key); } }
  function prune() { const now=Date.now(); for(const [k,e] of cache) if(e.expires<=now)evict(k); }
  function store(key,value,ttl) {
    evict(key); prune();
    const bytes = JSON.stringify(value).length*2;
    if (bytes > MAX_CACHE_BYTES) return;
    cache.set(key,{value,expires:Date.now()+ttl,bytes}); cacheBytes+=bytes;
    while(cache.size>32 || cacheBytes>MAX_CACHE_BYTES) evict(cache.keys().next().value);
  }
  // Each caller owns its cancellation. Only abandon shared work when the last
  // interested caller leaves. A replacement may start after abandonment.
  async function shared(key,ttl,force,signal,work,copy=true) {
    alive(signal); prune();
    const saved=cache.get(key);
    if (!force && saved) { cache.delete(key);cache.set(key,saved);return copy?clone(saved.value):saved.value; }
    let job=pending.get(key);
    if (!job || job.controller.signal.aborted) {
      if(pending.size>=32 && !job) throw Error('Too many concurrent history requests');
      job={controller:new AbortController(),users:0,done:false};
      pending.set(key,job);
      const thisJob=job;
      job.task=Promise.resolve().then(()=>work(thisJob.controller.signal)).then(value=>{
        alive(thisJob.controller.signal);store(key,value,ttl);return value;
      }).finally(()=>{thisJob.done=true;if(pending.get(key)===thisJob)pending.delete(key);});
      job.task.catch(()=>{});
    }
    job.users++;
    try { const value=await abortable(job.task,signal);return copy?clone(value):value; }
    finally { if(--job.users===0&&!job.done){if(pending.get(key)===job)pending.delete(key);job.controller.abort();} }
  }
  const SPANS=Object.freeze({'10s':10000,'30s':30000,'1m':60000,'5m':300000,'15m':900000,'1h':3600000,'4h':14400000,'24h':86400000,'7d':604800000,'30d':2592000000,'90d':7776000000,'1y':31536000000,'5y':157680000000});
  function spanMs(t) { return own(SPANS,t) ? SPANS[t] : null; }
  function token(v,label,empty=false) {
    if(empty&&v==='')return '';
    if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:/+\-]{0,255}$/.test(v))throw Error('Invalid '+label);
    return v;
  }
  function bound(v) {
    if(v==null)return null;
    const n=finite(v), t=Number.isFinite(n)?n:typeof v==='string'?Date.parse(v):NaN;
    if(!Number.isSafeInteger(t)||t<0||t>8640000000000000)throw Error('Invalid history time bound (milliseconds)');
    return t;
  }
  function optionsFor(o) {
    const source=token(o.source??'global-bpi','history source'),market=token(o.market??'','history market',true);
    const timeframe=token(o.timeframe??'24h','timeframe'),resolution=token(o.resolution??'auto','resolution');
    if(timeframe!=='all'&&spanMs(timeframe)==null)throw Error('Unsupported history timeframe');
    const maxPoints=finite(o.maxPoints??5000),from=bound(o.from),to=bound(o.to);
    if(!Number.isInteger(maxPoints)||maxPoints<1||maxPoints>MAX_POINTS)throw Error('maxPoints must be an integer between 1 and '+MAX_POINTS);
    if(from!==null&&to!==null&&from>to)throw Error('History start exceeds end');
    return {source,market,timeframe,resolution,maxPoints,from,to};
  }
  function timestamp(row) {
    const explicit=row.ts_ms??row.timestamp_ms, raw=row.t??explicit??row.timestamp??row.updated_at??row.time??row.date;
    const n=finite(raw);
    let t=Number.isFinite(n)?(row.t==null&&explicit!=null?n:Math.abs(n)<1e11?n*1000:n):typeof raw==='string'?Date.parse(raw):NaN;
    return Number.isSafeInteger(t)&&t>=0&&t<=8640000000000000?t:NaN;
  }
  function normalize(row,source,origin) {
    if(!record(row))return null;
    const t=timestamp(row);
    // Never substitute another index's named price for the requested series.
    const named=source==='global-bpi'?row.global_bpi_usd:source==='global-bpi-unweighted'?row.global_bpi_unweighted_usd:source==='bpi'?row.bpi_usd:source==='bpi-unweighted'?row.unweighted_bpi_usd:null;
    const price=positive(row.close)??positive(row.price)??positive(row.price_usd)??positive(named);
    if(!Number.isFinite(t)||price===null)return null;
    const open=positive(row.open),high=positive(row.high),low=positive(row.low),close=positive(row.close);
    // Older static archives sometimes contain flat pseudo-candles from the
    // browser sampler. Without an explicit validity marker, treat those
    // indistinguishable rows conservatively as price observations.
    const ambiguousFlat=origin==='static-history'&&row.ohlc_valid!==true&&row.sample_kind!=='ohlc'&&open!==null&&open===high&&high===low&&low===close;
    const pointSample=origin==='browser-live'||row.sample_kind==='point'||ambiguousFlat;
    const valid=!pointSample&&row.ohlc_valid!==false&&[open,high,low,close].every(v=>v!==null)&&high>=Math.max(open,close,low)&&low<=Math.min(open,close,high);
    const out={...row,t,price,close:price,open:valid?open:null,high:valid?high:null,low:valid?low:null,ohlc_valid:valid,
      volume_24h_btc:nonnegative(row.volume_24h_btc),interval_volume_btc:pointSample?null:nonnegative(row.interval_volume_btc),
      source:row.source??source,history_origin:origin,sample_kind:pointSample?'point':row.sample_kind??(valid?'ohlc':'point'),gap_before:row.gap_before===true,gap_ms:nonnegative(row.gap_ms)??0};
    for(const k of ['volume_open_24h_btc','volume_high_24h_btc','volume_low_24h_btc','volume_close_24h_btc','buy_volume_btc','sell_volume_btc'])if(own(row,k))out[k]=nonnegative(row[k]);
    return out;
  }
  function nominalFor(resolution,points) {
    const m=/^(\d+)(ms|s|m|h|d|w)$/.exec(String(resolution));
    if(m){const n=Number(m[1])*({ms:1,s:1000,m:60000,h:3600000,d:86400000,w:604800000}[m[2]]);if(Number.isFinite(n)&&n>0)return n;}
    const deltas=[];for(let i=1;i<points.length;i++){const d=points[i].t-points[i-1].t;if(d>0&&!points[i].gap_before)deltas.push(d);}
    if(deltas.length<2)return 0;deltas.sort((a,b)=>a-b);const i=Math.floor(deltas.length/2);return deltas.length%2?deltas[i]:(deltas[i-1]+deltas[i])/2;
  }
  function assemble(groups,source,start,end,maxPoints,resolution) {
    const map=new Map();let invalid=0,duplicates=0,outside=0,received=0;
    for(const [rows,origin] of groups){
      if(!Array.isArray(rows))continue;
      if(rows.length>MAX_ROWS || received+rows.length>MAX_ROWS)throw Error('History exceeds '+MAX_ROWS+' input observations');
      received+=rows.length;
      for(const row of rows){const p=normalize(row,source,origin);if(!p){invalid++;continue;}
        if((start!=null&&p.t<start)||p.t>end){outside++;continue;}
        const old=map.get(p.t);if(old){duplicates++;if(old.ohlc_valid&&!p.ohlc_valid){old.gap_before ||= p.gap_before;old.gap_ms=Math.max(old.gap_ms,p.gap_ms);continue;} p.gap_before ||= old.gap_before;p.gap_ms=Math.max(p.gap_ms,old.gap_ms);}
        map.set(p.t,p);
      }
    }
    const sorted=[...map.values()].sort((a,b)=>a.t-b.t),nominal=nominalFor(resolution,sorted);
    for(let i=0;i<sorted.length;i++){const p=sorted[i],delta=i?p.t-sorted[i-1].t:0;
      if(i&&nominal>0&&delta>nominal*1.5)p.gap_before=true;
      p.gap_ms=p.gap_before?Math.max(p.gap_ms,delta):0;
    }
    const points=sorted.slice(-maxPoints);
    return {points,diagnostics:{received,invalid,duplicates,outside,truncated:sorted.length>maxPoints,nominal_ms:nominal||null,coverage_from:points[0]?.t??null,coverage_to:points.at(-1)?.t??null,gap_count:points.filter(p=>p.gap_before).length}};
  }
  function query(path,params){const q=new URLSearchParams();for(const [k,v] of Object.entries(params))if(v!=null&&v!=='')q.set(k,String(v));return BASE+'/'+path+'?'+q.toString();}
  async function dynamic(o,start,end,signal){
    const params={source:o.source,market:o.market};
    // Bounds are advisory, not a prerequisite for the series endpoint. Never
    // replace explicit caller dates or use archive bounds to clip live fallback.
    if(o.timeframe==='all'&&start==null){
      try{const b=await endpoint('bounds',query('bounds',params),signal,2500);const min=bound(b?.min_ts);if(min!=null&&min<=end)start=min;}catch(e){alive(signal);}
    }
    const data=await endpoint('series',query('series',{...params,resolution:o.resolution,max_points:o.maxPoints,from:start,to:end}),signal,4500);
    if(!record(data)||!Array.isArray(data.points))throw Error('Invalid dynamic history contract');
    if(data.source!=null&&data.source!==o.source || data.market!=null&&String(data.market)!==o.market)throw Error('Dynamic history identity mismatch');
    const {points,diagnostics}=assemble([[data.points,'python-history']],o.source,start,end,o.maxPoints,data.resolution??o.resolution);
    return {...data,source:o.source,market:o.market,resolution:data.resolution??o.resolution,from:data.from??start,to:data.to??end,points,transport:'python-sqlite-history-api',diagnostics,partial:diagnostics.invalid>0||diagnostics.truncated||data.partial===true};
  }
  async function fallback(o,start,end,signal,dynamicError){
    const groups=[],errors=[];
    // LiveBPI v12 publishes explicit exchange::pair keys. Never fall back to
    // an exchange aggregate when the caller requested an individual market.
    const key=o.market?(o.market.startsWith(o.source+'::')?o.market:o.source+'::'+o.market):o.source;
    try{
      const payload=await shared('static',TTL,false,signal,s=>endpoint('static',STATIC,s,2500),false);
      if(!record(payload?.series))throw Error('Invalid static history contract');
      const rows=own(payload.series,key)?payload.series[key]:[];
      if(!Array.isArray(rows))throw Error('Invalid static history series');
      groups.push([rows,'static-history']);
    }catch(e){alive(signal);errors.push(String(e.message||e));}
    try{const rows=W.ZZXLiveBPI?.history?.(key,start,end)??[];if(Array.isArray(rows))groups.push([rows,'browser-live']);}
    catch(e){errors.push(String(e.message||e));}
    alive(signal);
    const {points,diagnostics}=assemble(groups,o.source,start,end,o.maxPoints,'raw-fallback');
    return {source:o.source,market:o.market,resolution:'raw-fallback',points,from:start,to:end,transport:'static-emergency-fallback',partial:true,
      diagnostics:{...diagnostics,dynamic_error:dynamicError,errors,series_key:key}};
  }
  async function series(o={}){
    const opts=optionsFor(o),key='series:'+JSON.stringify(opts);
    return shared(key,TTL,o.force===true,o.signal,async signal=>{
      const end=opts.to??Date.now(),start=opts.from??(opts.timeframe==='all'?null:Math.max(0,end-spanMs(opts.timeframe)));
      if(start!=null&&start>end)throw Error('History start exceeds end');
      let failure='Dynamic history returned no valid observations';
      try{const value=await dynamic(opts,start,end,signal);if(value.points.length)return value;}catch(e){alive(signal);failure=String(e.message||e);}
      return fallback(opts,start,end,signal,failure);
    });
  }
  async function sources(o={}){
    return shared('sources',SOURCE_TTL,o.force===true,o.signal,async signal=>{
      const values=new Map([
        ['bpi',{source:'bpi',scope:'native',weighted:true}],['bpi-unweighted',{source:'bpi-unweighted',scope:'native',weighted:false}],
        ['global-bpi',{source:'global-bpi',scope:'global',weighted:true}],['global-bpi-unweighted',{source:'global-bpi-unweighted',scope:'global',weighted:false}]
      ]);
      let transport='python-sqlite-history-api',error=null;
      try{const data=await endpoint('sources',BASE+'/sources',signal,2500);if(!Array.isArray(data?.sources)||data.sources.length>4096)throw Error('Invalid history sources contract');
        for(const row of data.sources){if(!record(row))continue;try{token(row.source,'source');values.set(row.source,{...values.get(row.source),...row});}catch(_){} }
      }catch(e){alive(signal);transport='default-catalog';error=String(e.message||e);}
      return {sources:[...values.values()],transport,error};
    });
  }
  W.ZZXHistoryClient=Object.freeze({__version:9,series,sources,spanMs});
})();
