/* ZZX shared public mempool transport v2. Client budgets, not upstream quotas. */
(function(){
  "use strict";
  const W=window,D=document;
  if(W.ZZXMempoolPublic?.__version>=2)return;
  const API="https://mempool.space/api",WS="wss://mempool.space/api/v1/ws";
  const PACE=5000, DEADLINE=12000, MAX_BODY=16*1024*1024, MAX_TX=50000;
  const BUDGET="zzx:mempool-public:budget:v1",LOCK="zzx-mempool-public-http-v1";
  const ownScript=D.currentScript?.src;
  if(ownScript&&!D.querySelector('link[data-zzx-mempool-uniform]')){
    const link=D.createElement("link");link.rel="stylesheet";
    link.href=new URL("./zzx-mempool-uniform-v1.css",ownScript).href;
    link.dataset.zzxMempoolUniform="1";(D.head||D.documentElement).appendChild(link);
  }
  const cached=new Map(),inflight=new Map(),queue=[],listeners=new Set(),roots=new Set(),transactions=new Map();
  const fields=Object.create(null),errors=new Map();
  const state={mempool:null,blocks:[],fees:null,tipHeight:NaN,priceUsd:NaN,projectedComplete:false,sequence:null,connected:false,blockedUntil:0};
  let draining=false,lastStart=0,socket=null,retryTimer=null,watchdog=null,retry=5000,emitTimer=null,lastResync=0,closed=false,tracking=false,order=0,loading=null,lastMessageAt=0,wsError="",cacheBytes=0;
  const finite=v=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v))?Number(v):NaN;
  const validId=id=>typeof id==="string"&&/^[0-9a-f]{64}$/i.test(id);
  const stamp=()=>Date.now();
  const abortError=()=>new DOMException("Aborted","AbortError");
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  function height(v){const n=finite(v);if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid public chain-tip height");return n;}
  function immutable(v){if(v&&typeof v==="object"&&!Object.isFrozen(v)){for(const x of Object.values(v))immutable(x);Object.freeze(v);}return v;}
  function copy(v){return typeof W.structuredClone==="function"?W.structuredClone(v):JSON.parse(JSON.stringify(v));}
  function readBudget(){try{const v=JSON.parse(W.localStorage.getItem(BUDGET));if(v){const now=stamp(),a=finite(v.lastStart),b=finite(v.blockedUntil);if(a>=0&&a<=now+PACE)lastStart=Math.max(lastStart,a);if(b>=0&&b<=now+86400000)state.blockedUntil=Math.max(state.blockedUntil,b);}}catch(_){} }
  function saveBudget(){readBudget();try{W.localStorage.setItem(BUDGET,JSON.stringify({lastStart,blockedUntil:state.blockedUntil}));}catch(_){} }
  function endpoint(value){
    const u=new URL(String(value),API+"/");
    if(u.origin!=="https://mempool.space"||u.username||u.password||u.search||u.hash)throw Error("Only mempool.space public API URLs are permitted");
    const p=u.pathname.replace(/^\/api\//,"");
    if(u.pathname!=="/api/"+p||!(/^(mempool(?:\/recent)?|v1\/fees\/(?:recommended|precise|mempool-blocks)|blocks\/tip\/height|v1\/prices|tx\/[0-9a-f]{64}(?:\/hex|\/status)?|block\/[0-9a-f]{64})$/i.test(p)))throw Error("Unsupported public API endpoint");
    return p.toLowerCase();
  }
  function minimumTTL(p){return p==="v1/prices"?300000:(p.startsWith("tx/")&&!p.endsWith("/hex"))?60000:p.startsWith("tx/")||p.startsWith("block/")?600000:p==="blocks/tip/height"?60000:p.includes("recommended")||p.includes("precise")?60000:30000;}
  function kindFor(p){return p==="blocks/tip/height"||p.endsWith("/hex")?"text":"json";}
  function fieldFor(p){return p==="mempool"?"mempool":p==="v1/fees/mempool-blocks"?"blocks":p==="v1/fees/recommended"||p==="v1/fees/precise"?"fees":p==="blocks/tip/height"?"tip":p==="v1/prices"?"price":null;}
  function notify(){if(emitTimer!==null)return;emitTimer=W.setTimeout(()=>{emitTimer=null;const v=current();for(const sub of [...listeners]){if(!listeners.has(sub))continue;try{sub.fn(v);}catch(e){W.console?.error?.("Widget subscriber failed",e);}}},500);}
  function seed(p,value,at){
    const bytes=typeof value==="string"?value.length*2:JSON.stringify(value).length*2;
    if(cached.has(p)){cacheBytes-=cached.get(p).bytes;cached.delete(p);}
    if(bytes>8*1024*1024)return;
    cached.set(p,{value,at,bytes});cacheBytes+=bytes;
    while(cached.size>1024||cacheBytes>32*1024*1024){const key=cached.keys().next().value;cacheBytes-=cached.get(key).bytes;cached.delete(key);}
  }
  function validate(p,v){
    if(p==="mempool"){
      if(!record(v)||!Number.isSafeInteger(v.count)||v.count<0||!Number.isFinite(v.vsize)||v.vsize<0||!Number.isFinite(v.total_fee)||v.total_fee<0)throw Error("Invalid public mempool summary");
      if(v.fee_histogram!==undefined&&(!Array.isArray(v.fee_histogram)||v.fee_histogram.some(r=>!Array.isArray(r)||!Number.isFinite(r[0])||r[0]<0||!Number.isFinite(r[1])||r[1]<0)))throw Error("Invalid fee histogram");
    }else if(p==="v1/fees/mempool-blocks"){
      if(!Array.isArray(v)||v.length>128||v.some(r=>!record(r)||!(finite(r.blockVSize)>=0)))throw Error("Invalid projected blocks");
    }else if(p==="v1/fees/recommended"||p==="v1/fees/precise"){
      const keys=["fastestFee","halfHourFee","hourFee","economyFee","minimumFee"];
      if(!record(v)||!keys.some(k=>Number.isFinite(v[k])&&v[k]>=0)||keys.some(k=>own(v,k)&&!(Number.isFinite(v[k])&&v[k]>=0)))throw Error("Invalid public fee recommendations");
    }else if(p==="blocks/tip/height")height(v);
    else if(p==="v1/prices"){if(!(finite(v?.USD)>0))throw Error("Invalid public BTC/USD price");}
    else if(p==="mempool/recent"){if(!Array.isArray(v)||v.some(r=>!validId(r?.txid)))throw Error("Invalid recent transactions");}
    else if(p.endsWith("/hex")){if(typeof v!=="string"||! /^(?:[0-9a-f]{2})+$/i.test(v.trim()))throw Error("Invalid transaction hex");}
    else if(p.endsWith("/status")){if(!record(v)||typeof v.confirmed!=="boolean")throw Error("Invalid transaction status");}
    else if(p.startsWith("tx/")){if(!validId(v?.txid)||v.txid.toLowerCase()!==p.slice(3))throw Error("Transaction response identity mismatch");}
    else if(p.startsWith("block/")){if(!validId(v?.id)||v.id.toLowerCase()!==p.slice(6))throw Error("Block response identity mismatch");}
  }
  function accept(p,v,at=stamp()){
    validate(p,v);const field=fieldFor(p),old=cached.get(p);
    // A REST request that began before a stream observation cannot overwrite it.
    if(field&&fields[field]>at){if(old&&old.at>=at)return old.value;return immutable(copy(v));}
    if(old&&old.at>at)return old.value;
    v=immutable(copy(v));
    if(field){fields[field]=at;errors.delete(field);if(field==="mempool")state.mempool=v;else if(field==="blocks")state.blocks=v;else if(field==="fees")state.fees=v;else if(field==="tip")state.tipHeight=height(v);else if(field==="price")state.priceUsd=finite(v.USD);}
    seed(p,v,at);notify();return v;
  }
  const ttlFields={mempool:90000,blocks:90000,transactions:90000,fees:120000,tip:120000,price:600000};
  function current(){
    const now=stamp(),fieldStatus={};
    for(const [k,ttl] of Object.entries(ttlFields)){const at=fields[k]||0;fieldStatus[k]={available:!!at,at,ageMs:at?Math.max(0,now-at):null,stale:!at||now-at>ttl||errors.has(k)||(k==="transactions"&&!state.projectedComplete),error:errors.get(k)||null};}
    const observedAt=Math.max(fields.mempool||0,fields.blocks||0,fields.transactions||0);
    const stale=state.blockedUntil>now||(fieldStatus.mempool.stale&&fieldStatus.blocks.stale&&fieldStatus.transactions.stale);
    const error=[...errors.values(),wsError].filter(Boolean).join(" | ");
    const snapshot={base:API,source:API,mempool:state.mempool,blocks:state.blocks,feeRecommendations:state.fees,tipHeight:state.tipHeight,priceUsd:state.priceUsd,priceSource:"mempool.space public price",transactions:[...transactions.values()],projectedComplete:state.projectedComplete&&!fieldStatus.transactions.stale,stale,fetchedAt:observedAt,observedAt,sourceUpdatedAt:observedAt,fieldTimes:{...fields},fieldStatus};
    return immutable({snapshot,source:API,transport:state.connected?"websocket + shared REST":"shared REST",connected:state.connected,wsUrl:WS,fetchedAt:observedAt,stale,error,retryAt:state.blockedUntil,fieldStatus});
  }
  function demand(){return roots.size>0||listeners.size>0;}
  function available(job){return !closed&&!D.hidden&&(!job.requireDemand||demand())&&!job.controller.signal.aborted;}
  function delay(ms,signal){return new Promise((resolve,reject)=>{if(signal.aborted)return reject(abortError());const done=()=>{signal.removeEventListener("abort",abort);resolve();};const timer=W.setTimeout(done,ms);function abort(){W.clearTimeout(timer);signal.removeEventListener("abort",abort);reject(abortError());}signal.addEventListener("abort",abort,{once:true});});}
  async function body(r,limit=MAX_BODY){
    if(finite(r.headers?.get("content-length"))>limit)throw Error("Public response too large");
    if(!r.body?.getReader){const s=await r.text();if(new TextEncoder().encode(s).length>limit)throw Error("Public response too large");return s;}
    const reader=r.body.getReader(),decoder=new TextDecoder(),chunks=[];let total=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error("Public response too large");}chunks.push(decoder.decode(value,{stream:true}));}chunks.push(decoder.decode());return chunks.join("");}finally{reader.releaseLock();}
  }
  function cooldown(status,raw){const now=stamp(),seconds=finite(raw),until=Number.isFinite(seconds)?now+Math.max(0,seconds)*1000:Date.parse(String(raw||""));const floor=status===403?900000:60000;state.blockedUntil=Math.max(state.blockedUntil,now+floor,Number.isFinite(until)?Math.min(now+86400000,until):0);saveBudget();disconnect();scheduleConnect(state.blockedUntil-now);notify();}
  function cachedFresh(job){const x=cached.get(job.path);return x&&stamp()-x.at<job.ttl?x:null;}
  async function perform(job){
    const signal=job.controller.signal;
    for(;;){
      if(!available(job))throw abortError();
      const saved=cachedFresh(job);if(saved)return saved.value;
      readBudget();if(state.blockedUntil>stamp()){const e=Error("Public API cooldown is active");e.status=429;e.retryAt=state.blockedUntil;throw e;}
      if(lastStart>stamp()+PACE)lastStart=0;const wait=PACE-(stamp()-lastStart);if(wait<=0)break;await delay(wait,signal);
    }
    if(!available(job))throw abortError();
    const started=stamp();lastStart=started;saveBudget();
    const ctl=new AbortController(),abort=()=>ctl.abort();signal.addEventListener("abort",abort,{once:true});
    let timedOut=false;const timer=W.setTimeout(()=>{timedOut=true;abort();},DEADLINE);
    try{
      const r=await W.fetch(API+"/"+job.path,{method:"GET",credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",signal:ctl.signal,headers:{accept:job.kind==="text"?"text/plain":"application/json"}});
      if(!r.ok){const e=Error("mempool.space HTTP "+r.status);e.status=r.status;if([429,503,403].includes(r.status))cooldown(r.status,r.headers?.get("Retry-After"));throw e;}
      const text=await body(r);if(ctl.signal.aborted||!available(job))throw abortError();
      return accept(job.path,job.kind==="text"?text:JSON.parse(text),started);
    }catch(e){if(timedOut&&!signal.aborted)throw Error("Public API request timed out");throw e;}finally{W.clearTimeout(timer);signal.removeEventListener("abort",abort);}
  }
  function finishJob(job,error,value){if(inflight.get(job.path)===job)inflight.delete(job.path);for(const w of [...job.waiters]){w.cleanup();error?w.reject(error):w.resolve(value);}job.waiters.clear();}
  async function drain(){
    if(draining)return;draining=true;
    try{while(queue.length){queue.sort((a,b)=>a.priority-b.priority||a.order-b.order);const job=queue.shift();
      if(job.controller.signal.aborted){finishJob(job,abortError());continue;}
      try{const run=()=>perform(job),locks=W.navigator?.locks;const value=locks?.request?await locks.request(LOCK,{signal:job.controller.signal},run):await run();finishJob(job,null,value);}
      catch(e){const field=fieldFor(job.path);if(field&&!job.controller.signal.aborted&&e?.name!=="AbortError"&&(fields[field]||0)<=job.created){errors.set(field,String(e?.message||e));notify();}finishJob(job,e);}
    }}finally{draining=false;}
  }
  function waiter(job,signal){return new Promise((resolve,reject)=>{const w={resolve,reject,cleanup:()=>signal?.removeEventListener("abort",abort)};function abort(){w.cleanup();job.waiters.delete(w);reject(abortError());if(!job.waiters.size){job.controller.abort();if(inflight.get(job.path)===job)inflight.delete(job.path);const i=queue.indexOf(job);if(i>=0)queue.splice(i,1);}}job.waiters.add(w);if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});});}
  function request(value,{kind,ttlMs,force=false,signal,priority=10}={}){
    let p;try{p=endpoint(value);if(kind!==undefined&&kind!==kindFor(p))throw Error("Endpoint response type mismatch");}catch(e){return Promise.reject(e);}
    if(signal?.aborted)return Promise.reject(abortError());
    const floor=force?PACE:minimumTTL(p),ttl=Math.max(floor,Number.isFinite(ttlMs)?ttlMs:floor),saved=cached.get(p);
    if(saved&&stamp()-saved.at<ttl)return Promise.resolve(saved.value);
    let job=inflight.get(p);if(job&&!job.controller.signal.aborted){job.priority=Math.min(job.priority,Number.isFinite(priority)?priority:10);return waiter(job,signal);}
    if(queue.length>=64)return Promise.reject(Error("Public API request queue is full; select fewer transaction details"));
    job={path:p,kind:kindFor(p),ttl,priority:Number.isFinite(priority)?priority:10,order:order++,created:stamp(),requireDemand:demand(),controller:new AbortController(),waiters:new Set()};
    inflight.set(p,job);queue.push(job);const task=waiter(job,signal);void drain();return task;
  }
  function cancelReads(all=false){for(const job of [...inflight.values()])if(all||job.requireDemand){job.controller.abort();const i=queue.indexOf(job);if(i>=0){queue.splice(i,1);finishJob(job,abortError());}}}
  function normalizeTx(raw,index=0){
    // Retain the supplied legacy full-row tuple convention. Unknown compact formats are rejected.
    if(Array.isArray(raw))raw={txid:raw[0],fee:raw[1],vsize:raw[2],value:raw[3],rate:raw[4],flags:raw[5],time:raw[6]};
    if(!record(raw)||!validId(raw.txid||raw.id))return null;
    const txid=(raw.txid||raw.id).toLowerCase(),vsize=finite(raw.vsize??raw.vbytes??(finite(raw.weight)>0?Math.ceil(raw.weight/4):NaN)),fee=finite(raw.fee??raw.feeSats),rate=finite(raw.rate??raw.feeRate??raw.effectiveFeePerVsize??(vsize>0?fee/vsize:NaN));
    if(!(vsize>0)||!(fee>=0)||!(rate>=0))return null;
    const value=finite(raw.value??raw.valueSats),time=finite(raw.time??raw.firstSeen);
    return {...raw,txid,id:txid,vsize,vbytes:vsize,fee,feeSats:fee,value:value>=0?value:NaN,valueSats:value>=0?value:NaN,feeRate:rate,rate,packageFeeRate:rate,effectiveFeePerVsize:rate,firstSeen:Number.isFinite(time)?time:NaN,projectedBlockIndex:0,projectedRank:index};
  }
  function invalidateProjection(reason){state.projectedComplete=false;state.sequence=null;if(reason)errors.set("transactions",reason);notify();}
  function resync(){invalidateProjection("Projected transaction stream needs a complete snapshot");if(stamp()-lastResync<30000)return;lastResync=stamp();disconnect();scheduleConnect(30000);}
  function ingest(message){
    if(!record(message))return;
    const at=stamp();
    for(const [p,v] of [["v1/fees/mempool-blocks",message["mempool-blocks"]],["mempool",message.mempool??message["mempool-info"]],["v1/fees/recommended",message.fees],["v1/prices",message.conversions]])if(v!==undefined&&v!==null){try{accept(p,v,at);}catch(e){errors.set(fieldFor(p),e.message);}}
    const tip=message.block?.height??(Array.isArray(message.blocks)?message.blocks[0]?.height:undefined);
    if(tip!==undefined){try{accept("blocks/tip/height",String(height(tip)),at);}catch(_){} }
    const p=message["projected-block-transactions"]??message["mempool-block-transactions"];
    if(p==null||!tracking)return;
    const index=Array.isArray(p)?0:finite(p.index??0);if(index!==0)return;
    const full=Array.isArray(p)?p:p.blockTransactions??p.transactions??p.txs,seq=finite(p.sequence);
    let next;
    if(Array.isArray(full)){
      if(full.length>MAX_TX)return resync();next=new Map();
      for(const raw of full){const row=normalizeTx(raw,next.size);if(!row||next.has(row.txid))return resync();next.set(row.txid,row);}
    }else{
      if(!state.projectedComplete||!record(p))return resync();
      if(Number.isSafeInteger(seq)&&state.sequence!==null){if(seq<=state.sequence)return;if(seq!==state.sequence+1)return resync();}
      const delta=p.delta??p;
      if(!record(delta)||!['removed','added','changed'].some(k=>own(delta,k))||['removed','added','changed'].some(k=>own(delta,k)&&(!Array.isArray(delta[k])||delta[k].length>MAX_TX)))return resync();
      next=new Map(transactions);
      for(const raw of delta.removed||[]){const id=typeof raw==="string"?raw:raw?.txid??raw?.id;if(!validId(id)||!next.delete(id.toLowerCase()))return resync();}
      for(const raw of delta.added||[]){const row=normalizeTx(raw,next.size);if(!row||next.has(row.txid))return resync();next.set(row.txid,row);}
      for(const raw of delta.changed||[]){
        // A compact change is ambiguous across upstream protocol versions. Do not guess its columns.
        if(!record(raw))return resync();const id=raw.txid??raw.id;if(!validId(id))return resync();const old=next.get(id.toLowerCase());if(!old)return resync();
        const rate=finite(raw.rate??raw.feeRate??raw.effectiveFeePerVsize??old.rate),row=normalizeTx({...old,...raw,txid:old.txid,rate},old.projectedRank);if(!row)return resync();next.set(row.txid,row);
      }
      if(next.size>MAX_TX)return resync();
      next=new Map([...next.values()].sort((a,b)=>b.packageFeeRate-a.packageFeeRate||a.projectedRank-b.projectedRank||a.txid.localeCompare(b.txid)).map((r,i)=>[r.txid,{...r,projectedRank:i}]));
    }
    transactions.clear();for(const [id,row] of next)transactions.set(id,immutable(copy(row)));
    state.projectedComplete=true;state.sequence=Number.isSafeInteger(seq)?seq:null;fields.transactions=at;errors.delete("transactions");notify();
  }
  function clearRetry(){if(retryTimer!==null)W.clearTimeout(retryTimer);retryTimer=null;}
  function disconnect(){const old=socket;socket=null;tracking=false;state.connected=false;if(watchdog!==null)W.clearTimeout(watchdog);watchdog=null;invalidateProjection();if(old){old.onopen=old.onclose=old.onerror=old.onmessage=null;try{old.close(1000,"Widget session paused");}catch(_){}}}
  function scheduleConnect(ms){clearRetry();if(!closed&&!D.hidden&&demand())retryTimer=W.setTimeout(()=>{retryTimer=null;connect();},Math.max(0,ms));}
  function failedSocket(ws,reason){if(socket!==ws)return;wsError=reason;disconnect();scheduleConnect(retry);retry=Math.min(300000,retry*2);notify();}
  function arm(ws,ms){if(watchdog!==null)W.clearTimeout(watchdog);watchdog=W.setTimeout(()=>failedSocket(ws,"Public WebSocket timeout"),ms);}
  function projectedDemand(){return [...listeners].some(s=>s.projected);}
  function syncTracking(){if(!socket||socket.readyState!==1)return;const wanted=projectedDemand();if(wanted===tracking)return;try{socket.send(JSON.stringify({"track-mempool-block":wanted?0:-1}));tracking=wanted;invalidateProjection();}catch(_){failedSocket(socket,"Public WebSocket subscription failed");}}
  function connect(){
    if(closed||socket||retryTimer!==null||D.hidden||!demand()||typeof W.WebSocket!=="function")return;
    readBudget();if(state.blockedUntil>stamp()){scheduleConnect(state.blockedUntil-stamp());return;}
    let ws;try{ws=new W.WebSocket(WS);}catch(e){wsError=e.message;scheduleConnect(retry);retry=Math.min(300000,retry*2);return;}
    socket=ws;arm(ws,12000);
    ws.onopen=()=>{if(socket!==ws)return;state.connected=true;invalidateProjection();wsError="";arm(ws,90000);try{ws.send(JSON.stringify({action:"want",data:["stats","blocks","mempool-blocks"]}));syncTracking();}catch(_){failedSocket(ws,"Public WebSocket subscription failed");}notify();};
    ws.onmessage=event=>{if(socket!==ws||typeof event.data!=="string"||event.data.length>16000000)return;try{const msg=JSON.parse(event.data);if(!record(msg))return;lastMessageAt=stamp();retry=5000;arm(ws,90000);ingest(msg);notify();}catch(_){wsError="Invalid public stream message";notify();}};
    ws.onerror=()=>failedSocket(ws,"Public WebSocket unavailable; using shared REST data");
    ws.onclose=event=>{if(socket!==ws)return;wsError="Public WebSocket disconnected";disconnect();let wait=retry;if(event.code===1008||event.code===1013){wait=Math.max(wait,event.code===1008?300000:60000);state.blockedUntil=Math.max(state.blockedUntil,stamp()+wait);saveBudget();}scheduleConnect(wait+Math.floor(Math.random()*1000));retry=Math.min(300000,retry*2);notify();};
  }
  function idle(){if(!demand()){clearRetry();disconnect();cancelReads();}}
  function subscribe(core,fn,options={}){
    if(typeof core==="function"){options=fn&&typeof fn==="object"?fn:options;fn=core;}
    if(typeof fn!=="function")return ()=>{};
    const sub={fn,projected:options.projected===true};listeners.add(sub);if(options.immediate!==false)try{fn(current());}catch(e){W.console?.error?.("Widget subscriber failed",e);}
    connect();syncTracking();return ()=>{listeners.delete(sub);syncTracking();idle();};
  }
  function hasData(){return !!(fields.mempool||fields.blocks||state.projectedComplete);}
  function load(core,force=false){
    connect();if(!loading){const jobs=[["mempool",0],["v1/fees/mempool-blocks",1],["v1/fees/recommended",2],["blocks/tip/height",3],["v1/prices",20]];
      const tasks=jobs.map(([p,priority])=>request(p,{force,priority}));
      loading=Promise.allSettled(tasks).then(()=>{if(!hasData())throw Error(current().error||"No public mempool data available");return current();}).finally(()=>{loading=null;});
      loading.catch(()=>{});
      if(!hasData())return Promise.any([tasks[0].then(()=>current()),tasks[1].then(()=>current()),loading]).catch(()=>{throw Error(current().error||"No public mempool data available");});
    }
    return hasData()?Promise.resolve(current()):loading;
  }
  class LiveNextBlock{
    constructor(opts={}){this.opts=opts;this.url=WS;this.unsubscribe=null;this.lastUpdate=0;this.lastConnected=null;this.lastComplete=null;this.lastStale=null;this.hadFull=false;}
    start(){this.stop();this.lastUpdate=0;this.lastConnected=this.lastComplete=this.lastStale=null;this.hadFull=false;this.opts.onState?.({state:"connecting",url:WS});this.unsubscribe=subscribe(null,view=>{const s=view.snapshot,received=s.fieldTimes.transactions||0,changed=received!==this.lastUpdate||view.connected!==this.lastConnected||s.projectedComplete!==this.lastComplete||view.stale!==this.lastStale;this.lastUpdate=received;this.lastConnected=view.connected;this.lastComplete=s.projectedComplete;this.lastStale=view.stale;if(s.projectedComplete)this.hadFull=true;this.opts.onState?.({state:view.connected&&!view.stale&&s.projectedComplete?"live":view.connected?"connecting":"reconnecting",url:WS,detail:view.error||""});if(this.hadFull&&changed)this.opts.onUpdate?.({transactions:s.transactions,candidates:s.blocks,blocks:s.blocks,updatedAt:received,url:WS,complete:s.projectedComplete,connected:view.connected,stale:view.stale||!s.projectedComplete});},{projected:true});load().catch(()=>{});return true;}
    stop(){this.unsubscribe?.();this.unsubscribe=null;}
  }
  function guard(root,hooks={}){
    if(!root?.matches)throw Error("Widget root required");const card=root.matches(".btc-card")?root:root.querySelector(".btc-card");card?.classList.add("zzx-mempool-uniform");root.__zzxPublicGuard?.destroy();let dead=false,active=null,ancestry=[],queued=false;
    const call=k=>{try{hooks[k]?.();}catch(e){W.console?.error?.("Widget guard hook failed",e);}};
    const observer=new MutationObserver(()=>{if(!queued){queued=true;queueMicrotask(()=>{queued=false;sync();});}});
    function watch(){observer.disconnect();ancestry=[];for(let n=root;n;n=n.parentElement){ancestry.push(n);observer.observe(n,{attributes:true,childList:true,attributeFilter:["hidden","aria-hidden","class","style"]});}}
    function sync(){if(dead)return;if(!root.isConnected){destroy();return;}const list=[];for(let n=root;n;n=n.parentElement)list.push(n);if(list.length!==ancestry.length||list.some((n,i)=>ancestry[i]!==n))watch();const next=!D.hidden&&!closed&&!root.closest('[hidden],[aria-hidden="true"]')&&root.getClientRects().length>0&&W.getComputedStyle(root).visibility!=="hidden";if(next===active)return;active=next;root.__zzxPublicPaused=!next;if(next){roots.add(root);connect();call("resume");}else{roots.delete(root);call("pause");idle();}}
    function destroy(){if(dead)return;dead=true;roots.delete(root);observer.disconnect();D.removeEventListener("visibilitychange",sync);W.removeEventListener("resize",sync);W.removeEventListener("pageshow",sync);W.removeEventListener("pagehide",sync);if(root.__zzxPublicGuard===api)delete root.__zzxPublicGuard;root.__zzxPublicPaused=true;call("destroy");idle();}
    const api={destroy,sync};watch();D.addEventListener("visibilitychange",sync);W.addEventListener("resize",sync);W.addEventListener("pageshow",sync);W.addEventListener("pagehide",sync);root.__zzxPublicGuard=api;sync();return api;
  }
  D.addEventListener("visibilitychange",()=>{if(D.hidden){clearRetry();disconnect();cancelReads(true);}else connect();});
  W.addEventListener("pagehide",()=>{closed=true;clearRetry();disconnect();cancelReads(true);});
  W.addEventListener("pageshow",()=>{closed=false;connect();});
  W.addEventListener("storage",e=>{if(e.key===BUDGET||e.key===null){readBudget();if(state.blockedUntil>stamp()){disconnect();scheduleConnect(state.blockedUntil-stamp());notify();}}});
  async function assetJSON(url){const u=new URL(url,D.baseURI);if(u.origin!==new URL(D.baseURI).origin||u.username||u.password||!u.pathname.includes("/__partials/widgets/"))throw Error("Invalid widget asset URL");const c=new AbortController(),timer=W.setTimeout(()=>c.abort(),DEADLINE);try{const r=await W.fetch(u.href,{credentials:"same-origin",cache:"default",redirect:"error",signal:c.signal});if(!r.ok)throw Error("Widget asset HTTP "+r.status);return JSON.parse(await body(r,2*1024*1024));}finally{W.clearTimeout(timer);}}
  W.ZZXMempoolPublic=Object.freeze({__version:2,API,WS,finite,height,current,load,subscribe,request,assetJSON,json:(url,opts)=>request(url,{...opts,kind:"json"}),text:(url,opts)=>request(url,{...opts,kind:"text"}),apiBases:()=>[API],reconnect:()=>{connect();return current();},guard,LiveNextBlock,normalizeTx,tip:async(force=false)=>({height:height(await request("blocks/tip/height",{kind:"text",force,priority:3})),source:API,stale:current().fieldStatus.tip.stale}),diagnostics:()=>({activeRoots:roots.size,subscribers:listeners.size,queued:queue.length,inflight:inflight.size,connected:state.connected,retryAt:state.blockedUntil,restMinimumSpacingMs:PACE,lastMessageAt,cacheEntries:cached.size,cacheBytes,webLocks:!!W.navigator?.locks?.request})});
})();
