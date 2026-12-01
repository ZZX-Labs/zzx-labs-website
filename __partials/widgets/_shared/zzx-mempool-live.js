// __partials/widgets/_shared/zzx-mempool-live.js
// v5 — one shared REST/WS service, independent field provenance and lifecycle.
(function () {
  "use strict";
  const W = window;
  if (Number(W.ZZXMempoolLive?.__version || 0) >= 5) return;
  const EVENT = "zzx:mempool-live:update";
  const REFRESH = 5000, STALE = 15000, RESIDENT_MAX = 15000;
  const HANDSHAKE = 10000, IDLE = 45000, MAX_FRAME = 8 * 1024 * 1024;
  const state = {
    core:null, snapshot:null, source:null, transport:null, fetchedAt:0,
    ws:null, wsUrl:null, wsIndex:0, attempt:0, reconnectTimer:null,
    watchdog:null, pollTimer:null, subscribers:new Set(), inflight:null,
    controller:null, started:false, generation:0, revision:0,
    fields:Object.create(null), attemptedAt:0, lastRestAt:0, error:null,
    lastMessageAt:0, lastDataAt:0, priceReading:false, failures:new Map()
  };
  const text = v => String(v ?? "").trim();
  function finite(v) {
    if (typeof v !== "number" && (typeof v !== "string" || !v.trim())) return NaN;
    const n = Number(v); return Number.isFinite(n) ? n : NaN;
  }
  const positive = v => { const n=finite(v); return n>0?n:NaN; };
  const height = v => { const n=finite(v); return Number.isSafeInteger(n)&&n>=0?n:NaN; };
  function epoch(v) {
    const n=finite(v);
    if(Number.isFinite(n)) return n>0 ? (n<1e11?n*1000:n) : NaN;
    const t=typeof v==="string"?Date.parse(v):NaN;
    return Number.isFinite(t)?t:NaN;
  }
  const trimSlash = v => text(v).replace(/\/+$/g, "");
  const join = (base,path) => trimSlash(base)+"/"+text(path).replace(/^\/+/, "");
  function localUrl(path) {
    if(W.ZZXAPI?.url) return W.ZZXAPI.url(path);
    const prefix=trimSlash(W.ZZX?.PREFIX ?? W.ZZX?.prefix ?? W.document?.documentElement?.getAttribute("data-zzx-prefix"));
    return /^\/(?!\/)/.test(path)&&/^\/(?!\/)/.test(prefix)&&!prefix.includes("..")&&path!==prefix&&!path.startsWith(prefix+"/") ? prefix+path : path;
  }
  const unique = rows => [...new Set(rows.map(trimSlash).filter(Boolean))];
  function validBase(value) {
    const s=trimSlash(value);
    if(!s || !/^(?:\/(?!\/)|https?:\/\/)/i.test(s) || /[?#\\]/.test(s)) return false;
    try { const u=new URL(localUrl(s),W.location.href); return /^https?:$/.test(u.protocol)&&!u.username&&!u.password; } catch (_) { return false; }
  }
  function isLocal(base) {
    try {return new URL(localUrl(base),W.location.href).origin===new URL(W.location.href).origin;}catch(_){return false;}
  }
  function apiBases(core) {
    const bases=unique([
      core?.ctx?.api?.MEMPOOL,core?.ctx?.api?.MEMPOOL_API,
      W.ZZX?.api?.MEMPOOL,W.ZZX?.api?.MEMPOOL_API,W.ZZX?.API?.MEMPOOL,W.ZZX?.API?.MEMPOOL_API,
      "/bitcoin/mempool/api","/bitcoin/mempool.space/api","https://mempool.space/api"
    ]).filter(validBase);
    return [...bases.filter(isLocal),...bases.filter(b=>!isLocal(b))];
  }
  function wsFromApi(base) {
    try {
      const u=new URL(localUrl(base),W.location.href);
      if(!/^https?:$/.test(u.protocol)||u.username||u.password)return "";
      if(W.location.protocol==="https:"&&u.protocol!=="https:")return "";
      u.protocol=u.protocol==="https:"?"wss:":"ws:";
      let p=trimSlash(u.pathname);
      p+=/\/api\/v1$/i.test(p)?"/ws":/\/api$/i.test(p)?"/v1/ws":"/api/v1/ws";
      u.pathname=p;u.search="";u.hash="";return u.href;
    }catch(_){return "";}
  }
  function wsUrls(core) { return unique(apiBases(core).map(wsFromApi)); }
  function abortError(signal) { return signal?.reason || new DOMException("Aborted","AbortError"); }
  function check(signal) { if(signal?.aborted)throw abortError(signal); }
  // Bound the entire request, including response parsing and shared API retry waits.
  async function request(path,kind,opts={}) {
    const local=opts.local ?? isLocal(path), target=local?localUrl(path):path;
    const ms=Math.min(30000,Math.max(100,finite(opts.timeoutMs)||10000));
    const c=new AbortController(), parent=opts.signal;
    const cancel=()=>c.abort(abortError(parent));
    if(parent?.aborted)cancel();else parent?.addEventListener("abort",cancel,{once:true});
    const timer=W.setTimeout(()=>c.abort(new DOMException("Request timed out","TimeoutError")),ms);
    const options={cache:"no-store",credentials:local?"same-origin":"omit",signal:c.signal};
    try {
      check(c.signal);
      const helper=kind==="json"?W.ZZXAPI?.jsonStrict:W.ZZXAPI?.textStrict;
      let result;
      if(helper)result=await helper(target,{...options,cacheBust:local,timeoutMs:ms,retries:1,retryDelayMs:350});
      else {
        const r=await W.fetch(target,options);
        if(!r.ok){const e=new Error(`HTTP ${r.status} ${target}`);e.status=r.status;throw e;}
        result=await r[kind]();
      }
      check(c.signal);return result;
    }finally{W.clearTimeout(timer);parent?.removeEventListener("abort",cancel);}
  }
  const json=(path,opts)=>request(path,"json",opts);
  const textFetch=(path,opts)=>request(path,"text",opts);
  function canonicalPrice(latest) {
    const q=W.ZZXPrice?.current?.(latest);
    const value=positive(q?.price_usd??q?.priceUsd);
    return {value:q?.available===false?NaN:value,source:text(q?.label)||"price unavailable",mode:q?.mode??null,stale:q?.stale??null,observedAt:epoch(q?.observed_at),sourceUpdatedAt:epoch(q?.source_updated_at)};
  }
  async function price(signal) {
    if(W.ZZXPrice?.current) {
      const q=canonicalPrice();
      if(Number.isFinite(q.value)||W.ZZXPrice.priceSet?.())return q;
    }
    try {
      const data=await json("/bitcoin/bpi/api/latest.json",{local:true,signal,timeoutMs:5000});
      if(W.ZZXPrice?.current)return canonicalPrice(data);
      // Old deployments without ZZXPrice may still use the legacy generic USD field.
      return {value:positive(data?.price_usd??data?.bpi_usd??data?.vwap_usd??data?.price),source:text(data?.source)||"ZZX BPI",mode:null,stale:null,observedAt:epoch(data?.observed_at),sourceUpdatedAt:epoch(data?.source_updated_at??data?.updated_at)};
    }catch(e){check(signal);return {value:NaN,source:"price unavailable",mode:null,stale:null};}
  }
  async function tip(base,signal) {
    // Shared chain helper returns its own provenance and may use another mirror.
    if(W.ZZXChain?.tipHeight) {
      try {const r=await W.ZZXChain.tipHeight(false);check(signal);const h=height(r?.height??r);if(Number.isFinite(h))return {value:h,source:r?.source||"ZZXChain",transport:r?.transport||"chain"};}catch(e){check(signal);}
    }
    const h=height(await textFetch(join(base,"blocks/tip/height"),{local:isLocal(base),signal}));
    if(!Number.isFinite(h))throw new Error("invalid tip height");
    return {value:h,source:base,transport:isLocal(base)?"local-rest":"rest"};
  }
  const arrayAt=(obj,names)=>{for(const name of names)if(Array.isArray(obj?.[name]))return obj[name];return null;};
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  function validBlocks(rows){return Array.isArray(rows)&&rows.every(record);}
  function validSummary(v){return record(v)&&["count","vsize","total_fee","totalFee","bytes","size","tx_count","txCount","total_vsize","total_fee_sats"].some(k=>finite(v[k])>=0);}
  function extractMessage(payload) {
    const msg=typeof payload==="string"?JSON.parse(payload):payload;
    const out={blocks:null,transactions:null,mempool:null,transactionDelta:null,transactionBlock:null,tipHeight:null,raw:msg};
    // Collect independent fields across nested envelopes, not just the first hit.
    const queue=[[msg,0]], seen=new Set();
    for(let i=0;i<queue.length&&i<512;i++){
      const [obj,depth]=queue[i];if(!record(obj)||seen.has(obj)||depth>5)continue;seen.add(obj);
      const blocks=arrayAt(obj,["mempool-blocks","mempoolBlocks","projected-blocks","projectedBlocks"]);
      if(out.blocks===null&&validBlocks(blocks))out.blocks=blocks;
      const summary=obj["mempool-info"]??obj.mempoolInfo??obj.mempool;
      if(out.mempool===null&&validSummary(summary))out.mempool=summary;
      const tracked=obj["mempool-block-transactions"]??obj.mempoolBlockTransactions;
      if(record(tracked)) {
        const b=height(tracked.block??tracked.index??0);
        if(b===0){
          if(out.transactions===null&&Array.isArray(tracked.transactions)){out.transactions=tracked.transactions;out.transactionBlock=b;}
          if(out.transactionDelta===null&&record(tracked.delta)){out.transactionDelta=tracked.delta;out.transactionBlock=b;}
        }
      }else if(Array.isArray(tracked)&&out.transactions===null){out.transactions=tracked;out.transactionBlock=0;}
      const direct=arrayAt(obj,["transactions","txs"]);
      // Do not treat nested confirmed-block tx lists or delta arrays as projected transactions.
      if(depth===0&&out.transactions===null&&direct){out.transactions=direct;out.transactionBlock=0;}
      const h=height(obj.tipHeight??obj.tip_height??obj.block?.height);
      if(out.tipHeight===null&&Number.isFinite(h))out.tipHeight=h;
      if(depth<5)for(const [k,v] of Object.entries(obj))if(record(v)&&!["block","delta","mempool-block-transactions","mempoolBlockTransactions"].includes(k)&&queue.length<512)queue.push([v,depth+1]);
    }
    return out;
  }
  function immutable(value){
    if(value&&typeof value==="object"&&!Object.isFrozen(value)){
      for(const v of Object.values(value))immutable(v);Object.freeze(value);
    }return value;
  }
  const dataFields=["blocks","mempool","transactions","tipHeight"];
  function merge(update,meta,baseline=Infinity,extras={}) {
    const next={blocks:[],transactions:[],mempool:null,...state.snapshot};
    const now=Date.now();let changed=false, telemetry=false;
    for(const [key,value] of Object.entries(update)){
      if((state.fields[key]?.revision||0)>baseline)continue;
      const m=meta[key]||meta;
      next[key]=immutable(value);
      state.fields[key]=Object.freeze({source:m.source??null,transport:m.transport??null,receivedAt:now,observedAt:Number.isFinite(m.observedAt)?m.observedAt:null,sourceUpdatedAt:Number.isFinite(m.sourceUpdatedAt)?m.sourceUpdatedAt:null,revision:++state.revision});
      changed=true;if(dataFields.includes(key))telemetry=true;
    }
    if(!changed)return false;
    if(telemetry){
      state.fetchedAt=now;next.fetchedAt=now;
      next.observedAt=extras.observedAt??now; // legacy receipt-time field when source time is absent
      next.sourceUpdatedAt=extras.sourceUpdatedAt??NaN;
      next.base=extras.base??next.base;
      state.source=extras.source??state.source;state.transport=extras.transport??state.transport;
    }
    state.snapshot=Object.freeze({...next,...extras.snapshotFields,fieldMeta:Object.freeze({...state.fields})});
    return true;
  }
  function age(meta,now){return meta?Math.max(0,now-(meta.observedAt??meta.receivedAt)):null;}
  function view(){
    const now=Date.now(),fieldStatus={};
    for(const k of [...dataFields,"priceUsd"]){
      const m=state.fields[k],a=age(m,now);
      fieldStatus[k]=Object.freeze({available:!!m&&(k!=="priceUsd"||Number.isFinite(state.snapshot?.priceUsd))&&(k!=="transactions"||state.snapshot?.transactionsComplete===true),ageMs:a,stale:a===null?null:a>STALE,...m});
    }
    const summary=[fieldStatus.blocks,fieldStatus.mempool];
    const stale=!summary.some(f=>f.available&&f.stale===false);
    return Object.freeze({snapshot:state.snapshot,source:state.source,transport:state.transport,fetchedAt:state.fetchedAt,wsUrl:state.wsUrl,connected:!!(state.ws&&state.ws.readyState===1),stale,partial:!summary.every(f=>f.available&&f.stale===false),fieldStatus:Object.freeze(fieldStatus),attemptedAt:state.attemptedAt,error:state.error,lastMessageAt:state.lastMessageAt});
  }
  function publish(){
    const detail=view();W.ZZXMempoolLiveLatest=detail;
    try{W.dispatchEvent(new CustomEvent(EVENT,{detail}));}catch(_){}
    for(const fn of [...state.subscribers]){if(state.subscribers.has(fn))try{fn(detail);}catch(_){}}
  }
  function priceUpdate(q){
    return {priceUsd:q.value,priceSource:q.source,priceMode:q.mode??null,priceStale:q.stale??null};
  }
  function priceMeta(q){return {source:q.source,transport:"price",observedAt:q.observedAt,sourceUpdatedAt:q.sourceUpdatedAt};}
  function onPrice(){
    if(!state.snapshot||state.priceReading)return;
    state.priceReading=true;
    try{
      const q=canonicalPrice();
      const old=state.snapshot;
      if(!Object.is(old.priceUsd,q.value)||old.priceMode!==q.mode||old.priceStale!==q.stale||old.priceSource!==q.source||state.fields.priceUsd?.observedAt!==(Number.isFinite(q.observedAt)?q.observedAt:null)||state.fields.priceUsd?.sourceUpdatedAt!==(Number.isFinite(q.sourceUpdatedAt)?q.sourceUpdatedAt:null)){
        merge(priceUpdate(q),priceMeta(q));publish();
      }
    }finally{state.priceReading=false;}
  }
  // An asynchronous REST result may update only fields not superseded since it began.
  function commitRest(data,baseline){
    const {update,meta,source,transport,observedAt,sourceUpdatedAt,base}=data;
    const hasSummary=["blocks","mempool"].some(k=>Object.hasOwn(update,k)&&(state.fields[k]?.revision||0)<=baseline);
    state.lastRestAt=Date.now();state.error=null;
    if(merge(update,meta,baseline,{source:hasSummary?source:state.source,transport:hasSummary?transport:state.transport,base:hasSummary?base:state.snapshot?.base,observedAt,sourceUpdatedAt}))publish();
  }
  async function resident(signal){
    const p=await json("/bitcoin/live/api/mempool.json",{local:true,timeoutMs:5000,signal});
    const observedAt=epoch(p?.observed_at),sourceUpdatedAt=epoch(p?.source_updated_at),now=Date.now();
    if(!Number.isFinite(observedAt)||now-observedAt>RESIDENT_MAX||observedAt-now>5000)throw new Error("resident mempool snapshot is stale or future-dated");
    const source=text(p?.source)||"ZZX resident mempool telemetry",transport="resident-rest",update={};
    if(validBlocks(p?.candidate_blocks))update.blocks=p.candidate_blocks;
    if(validSummary(p?.summary))update.mempool=p.summary;
    if(!Object.keys(update).length)throw new Error("invalid resident mempool snapshot");
    const h=height(p?.tip_height);if(Number.isFinite(h))update.tipHeight=h;
    const m={source,transport,observedAt,sourceUpdatedAt};
    return {update,meta:m,source,transport,observedAt,sourceUpdatedAt,base:p?.source||"resident"};
  }
  async function rest(base,signal){
    const local=isLocal(base),transport=local?"local-rest":"rest";
    const [b,m]=await Promise.allSettled([json(join(base,"v1/fees/mempool-blocks"),{local,signal}),json(join(base,"mempool"),{local,signal})]);check(signal);
    const update={};
    if(b.status==="fulfilled"&&validBlocks(b.value))update.blocks=b.value;
    if(m.status==="fulfilled"&&validSummary(m.value))update.mempool=m.value;
    if(!Object.keys(update).length)throw b.reason||m.reason||new Error("mempool summary unavailable");
    return {update,meta:{source:base,transport},source:base,transport,base};
  }
  function load(core=state.core,force=false){
    state.core=core||state.core||W.ZZXWidgetsCore||null;
    if(state.inflight)return state.inflight;
    if(!force&&state.snapshot&&Date.now()-state.lastRestAt<4000)return Promise.resolve(view());
    const controller=new AbortController(),signal=controller.signal,baseline=state.revision,activeCore=state.core;
    state.controller=controller;state.attemptedAt=Date.now();
    const work=Promise.resolve().then(async()=>{
      let data,lastError;
      // Auxiliary pricing never blocks publishing the mempool summary.
      const priceBaseline=state.revision;
      const priceWork=price(signal).then(q=>{check(signal);if(merge(priceUpdate(q),priceMeta(q),priceBaseline))publish();}).catch(()=>{});
      try{
        try{data=await resident(signal);}catch(e){check(signal);lastError=e;}
        if(!data)for(const base of apiBases(activeCore)){
          if((state.failures.get(base)||0)>Date.now())continue;
          try{data=await rest(base,signal);state.failures.delete(base);break;}catch(e){check(signal);lastError=e;state.failures.set(base,Date.now()+30000);}
        }
        check(signal);
        if(!data)throw lastError||new Error("all mempool summary sources unavailable");
        // A dated resident snapshot cannot roll back newer dated source data.
        if(Number.isFinite(data.observedAt))for(const k of Object.keys(data.update)){
          const previous=state.fields[k]?.observedAt ?? (state.fields[k]?.transport==="websocket"?state.fields[k]?.receivedAt:null);
          if(previous!=null&&previous>data.observedAt)delete data.update[k];
        }
        commitRest(data,baseline);
        if(!Object.hasOwn(data.update,"tipHeight")){
          try{
            const h=await tip(data.base==="resident"?apiBases(activeCore)[0]:validBase(data.base)?data.base:apiBases(activeCore)[0],signal);
            check(signal);if(merge({tipHeight:h.value},h,baseline))publish();
          }catch(e){check(signal);}
        }
        await priceWork;check(signal);return view();
      }catch(e){
        check(signal);state.error=text(e?.message)||"mempool refresh failed";publish();
        if(state.fields.blocks||state.fields.mempool)return view();throw e;
      }finally{await priceWork;}
    });
    state.inflight=work;
    const done=()=>{if(state.inflight===work){state.inflight=null;state.controller=null;}};
    work.then(done,done);return work;
  }
  function sendTrack(ws){for(const msg of [{action:"want",data:["blocks","stats","mempool-blocks"]},{"track-mempool-block":0}])try{ws.send(JSON.stringify(msg));}catch(_){}}
  function clearTimer(k){if(state[k]!==null){W.clearTimeout(state[k]);state[k]=null;}}
  // Apply only unambiguous full-row additions/removals to a complete baseline.
  // Compact "changed" records can be patches, not full rows; do not guess.
  function txKey(row){
    const id=typeof row==="string"?row:Array.isArray(row)?row[0]:row?.txid??row?.id;
    return typeof id==="string"&&id.length>0?id:null;
  }
  function applyTransactionDelta(delta,baseline){
    if(!Array.isArray(baseline)||!record(delta)||Object.keys(delta).some(k=>!["added","removed","changed"].includes(k)))return null;
    const added=delta.added??[],removed=delta.removed??[],changed=delta.changed??[];
    if(![added,removed,changed].every(Array.isArray)||changed.length)return null;
    const rows=new Map();
    for(const row of baseline){const id=txKey(row);if(!id||rows.has(id))return null;rows.set(id,row);}
    for(const row of removed){const id=txKey(row);if(!id||!rows.has(id))return null;rows.delete(id);}
    for(const row of added){const id=txKey(row);if(!id||rows.has(id)||(!Array.isArray(row)&&!record(row)))return null;rows.set(id,row);}
    return [...rows.values()];
  }
  function invalidateTransactions(){
    if(state.snapshot?.transactionsComplete===true)state.snapshot=Object.freeze({...state.snapshot,transactionsComplete:false});
  }
  function closeSocket(){
    clearTimer("watchdog");const ws=state.ws;state.ws=null;state.wsUrl=null;
    if(ws)try{ws.onopen=ws.onmessage=ws.onerror=ws.onclose=null;ws.close();}catch(_){}
    invalidateTransactions();
  }
  function scheduleReconnect(gen){
    clearTimer("reconnectTimer");if(!state.started||!state.subscribers.size||gen!==state.generation)return;
    const wait=Math.min(30000,1000*1.7**Math.min(8,state.attempt++));
    state.reconnectTimer=W.setTimeout(()=>{state.reconnectTimer=null;connect(gen);},wait);
  }
  function connect(gen=state.generation){
    if(!state.started||!state.subscribers.size||gen!==state.generation||typeof W.WebSocket!=="function")return;
    clearTimer("reconnectTimer");closeSocket();const urls=wsUrls(state.core);if(!urls.length)return;
    const url=urls[state.wsIndex++%urls.length];let ws;
    try{ws=new W.WebSocket(url);}catch(_){scheduleReconnect(gen);return;}
    state.ws=ws;state.wsUrl=url;
    const active=()=>state.ws===ws&&state.started&&gen===state.generation;
    const fail=()=>{if(!active())return;closeSocket();publish();scheduleReconnect(gen);};
    function watchdog(ms){clearTimer("watchdog");state.watchdog=W.setTimeout(fail,ms);}
    watchdog(HANDSHAKE);
    ws.onopen=()=>{if(!active())return;sendTrack(ws);watchdog(IDLE);publish();};
    ws.onmessage=e=>{
      if(!active()||typeof e.data!=="string"||e.data.length>MAX_FRAME)return;
      let p;try{p=extractMessage(e.data);}catch(_){return;}
      state.lastMessageAt=Date.now();watchdog(IDLE);
      const update={},extras={};
      if(p.blocks!==null)update.blocks=p.blocks;
      if(p.mempool!==null)update.mempool=p.mempool;
      if(p.tipHeight!==null)update.tipHeight=p.tipHeight;
      if(p.transactions!==null){update.transactions=p.transactions;extras.transactionsComplete=true;extras.transactionBlock=p.transactionBlock;extras.transactionDelta=null;}
      if(p.transactionDelta!==null){
        extras.transactionDelta=immutable(p.transactionDelta);
        const baseline=p.transactions!==null?p.transactions:state.snapshot?.transactionsComplete===true?state.snapshot.transactions:null;
        const applied=applyTransactionDelta(p.transactionDelta,baseline);
        extras.transactionsComplete=applied!==null;
        if(applied!==null){update.transactions=applied;extras.transactionBlock=p.transactionBlock;}
        else if(!Object.hasOwn(update,"transactions"))invalidateTransactions();
      }
      if(Object.keys(update).length){
        state.attempt=0;state.lastDataAt=Date.now();state.error=null;
        merge(update,{source:url,transport:"websocket"},Infinity,{source:url,transport:"websocket",base:url,snapshotFields:extras});publish();
      }else if(p.transactionDelta!==null&&state.snapshot){state.snapshot=Object.freeze({...state.snapshot,...extras});publish();}
    };
    ws.onerror=fail;ws.onclose=fail;
  }
  function schedulePoll(gen){
    clearTimer("pollTimer");if(!state.started||!state.subscribers.size||gen!==state.generation)return;
    state.pollTimer=W.setTimeout(async()=>{
      state.pollTimer=null;if(!state.started||gen!==state.generation)return;
      try{await load(state.core,true);}catch(_){}if(gen===state.generation)schedulePoll(gen);
    },REFRESH);
  }
  function start(core){
    state.core=core||state.core||W.ZZXWidgetsCore||null;if(state.started)return;
    state.started=true;const gen=++state.generation;
    load(state.core,false).catch(()=>{}).finally(()=>{if(gen===state.generation)schedulePoll(gen);});connect(gen);
  }
  function stop(){
    state.started=false;++state.generation;clearTimer("pollTimer");clearTimer("reconnectTimer");closeSocket();
    const c=state.controller;state.inflight=null;state.controller=null;c?.abort();
    if(state.snapshot)publish();
  }
  function subscribe(core,fn,options={}){
    if(typeof core==="function"){options=fn||{};fn=core;core=state.core;}
    if(typeof fn!=="function")return ()=>{};
    // Unique wrapper permits independent subscriptions of the same callback.
    const listener=d=>fn(d);state.subscribers.add(listener);
    if(options.immediate!==false&&state.snapshot)try{listener(view());}catch(_){}
    start(core);let closed=false;
    return ()=>{if(closed)return;closed=true;state.subscribers.delete(listener);if(!state.subscribers.size)stop();};
  }
  function reconnect(core=state.core){state.core=core||state.core;state.wsIndex=0;state.attempt=0;state.failures.clear();if(state.started)connect();}
  W.addEventListener("zzx:canonical-bitcoin-price",onPrice);
  W.ZZXMempoolLive=Object.freeze({__version:5,EVENT,apiBases,wsUrls,extractMessage,load,subscribe,reconnect,current:view,json,text:textFetch,start,stop});
})();
