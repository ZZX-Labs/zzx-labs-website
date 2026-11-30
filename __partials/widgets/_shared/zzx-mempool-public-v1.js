/* Shared mempool.space public transport. Conservative client budgets are not server quotas. */
(function(){
 "use strict";
 const W=window,D=document;
 if(W.ZZXMempoolPublic?.__version>=1)return;
 const API="https://mempool.space/api",WS="wss://mempool.space/api/v1/ws",PACE=5000;
 const ownScript=D.currentScript?.src;
 if(ownScript&&!D.querySelector('link[data-zzx-mempool-uniform]')){const link=D.createElement("link");link.rel="stylesheet";link.href=new URL("./zzx-mempool-uniform-v1.css",ownScript).href;link.dataset.zzxMempoolUniform="1";(D.head||D.documentElement).appendChild(link);}
 const cached=new Map(),inflight=new Map(),queue=[],listeners=new Set(),projectors=new Set(),roots=new Set(),transactions=new Map();
 const fields={},state={mempool:null,blocks:[],fees:null,tipHeight:NaN,priceUsd:NaN,projectedComplete:false,sequence:null,connected:false,transport:"waiting",lastError:"",blockedUntil:0};
 let draining=false,lastStart=0,socket=null,retryTimer=0,retry=5000,emitTimer=0,lastResync=0,closed=false,tracking=false;
 const finite=v=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v))?Number(v):NaN;
 const validId=id=>/^[0-9a-f]{64}$/i.test(String(id||""));
 function height(v){const n=finite(v);if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid public chain-tip height");return n;}
 function stamp(){return Date.now();}
 function readBudget(){try{const v=JSON.parse(W.localStorage.getItem("zzx:mempool-public:budget:v1"));if(v){lastStart=Math.max(lastStart,finite(v.lastStart)||0);state.blockedUntil=Math.max(state.blockedUntil,finite(v.blockedUntil)||0);}}catch(_){} }
 function saveBudget(){try{W.localStorage.setItem("zzx:mempool-public:budget:v1",JSON.stringify({lastStart,blockedUntil:state.blockedUntil}));}catch(_){} }
 function endpoint(value){
  const u=new URL(String(value),API+"/");
  if(u.origin!=="https://mempool.space"||u.username||u.password||u.search||u.hash)throw Error("Only mempool.space public API URLs are permitted");
  const p=u.pathname.replace(/^\/api\//,"");
  if(u.pathname!=="/api/"+p||!(/^(mempool(?:\/recent)?|v1\/fees\/(?:recommended|precise|mempool-blocks)|blocks\/tip\/height|v1\/prices|tx\/[0-9a-f]{64}(?:\/hex|\/status)?|block\/[0-9a-f]{64})$/i.test(p)))throw Error("Unsupported public API endpoint");
  return p;
 }
 function minimumTTL(p){return p==="v1/prices"?300000:(p.startsWith("tx/")&&!p.endsWith("/hex"))?60000:p.startsWith("tx/")||p.startsWith("block/")?600000:p==="blocks/tip/height"?60000:p.includes("recommended")||p.includes("precise")?60000:30000;}
 function notify(){
  if(emitTimer)return;
  emitTimer=W.setTimeout(()=>{emitTimer=0;const view=current();for(const fn of [...listeners]){try{fn(view);}catch(error){W.console?.error?.("Widget subscriber failed",error);}}},500);
 }
 function seed(p,value,at=stamp()){cached.set(p,{value,at});if(cached.size>1024){const key=cached.keys().next().value;cached.delete(key);} }
 function accept(p,value,at=stamp()){
  if(p==="mempool"){
   if(!value||!Number.isSafeInteger(value.count)||value.count<0||!Number.isFinite(value.vsize)||value.vsize<0||!Number.isFinite(value.total_fee)||value.total_fee<0)throw Error("Invalid public mempool summary");
   if(value.fee_histogram!==undefined&&(!Array.isArray(value.fee_histogram)||value.fee_histogram.some(row=>!Array.isArray(row)||!Number.isFinite(row[0])||row[0]<0||!Number.isFinite(row[1])||row[1]<0)))throw Error("Invalid fee histogram");
   state.mempool=value;fields.mempool=at;
  }else if(p==="v1/fees/mempool-blocks"){
   if(!Array.isArray(value)||value.length>128||value.some(v=>!v||typeof v!=="object"||finite(v.blockVSize)<0))throw Error("Invalid projected blocks");
   state.blocks=value;fields.blocks=at;
  }else if(p==="v1/fees/recommended"||p==="v1/fees/precise"){
   if(!value||!["fastestFee","halfHourFee","hourFee","economyFee","minimumFee"].some(k=>Number.isFinite(value[k])&&value[k]>=0))throw Error("Invalid public fee recommendations");
   state.fees=value;fields.fees=at;
  }else if(p==="blocks/tip/height"){state.tipHeight=height(value);fields.tip=at;}
  else if(p==="v1/prices"){
   if(!(finite(value?.USD)>0))throw Error("Invalid public BTC/USD price");state.priceUsd=finite(value.USD);fields.price=at;
  }else if(p.startsWith("tx/")&&!p.endsWith("/hex")&&!p.endsWith("/status")){
   if(!value||!validId(value.txid)||value.txid.toLowerCase()!==p.slice(3).toLowerCase())throw Error("Transaction response identity mismatch");
  }
  seed(p,value,at);state.lastError="";notify();return value;
 }
 function current(){
  const observedAt=fields.mempool||fields.transactions||fields.blocks||0;
  const stale=state.blockedUntil>stamp()||!!state.lastError||(observedAt>0&&stamp()-observedAt>90000);
  const rows=[...transactions.values()];
  const snapshot={base:API,source:API,mempool:state.mempool,blocks:state.blocks,feeRecommendations:state.fees,
   tipHeight:state.tipHeight,priceUsd:state.priceUsd,priceSource:"mempool.space public price",transactions:rows,
   projectedComplete:state.projectedComplete,stale,fetchedAt:observedAt,observedAt,sourceUpdatedAt:observedAt,fieldTimes:{...fields}};
  return {snapshot,source:API,transport:state.connected?"websocket + shared REST":"shared REST",connected:state.connected,
   wsUrl:WS,fetchedAt:observedAt,stale,error:state.lastError,retryAt:state.blockedUntil};
 }
 function abortError(){return new DOMException("Aborted","AbortError");}
 function waiter(task,signal){
  if(!signal)return task;if(signal.aborted)return Promise.reject(abortError());
  return new Promise((resolve,reject)=>{const abort=()=>{signal.removeEventListener("abort",abort);reject(abortError());};signal.addEventListener("abort",abort,{once:true});task.then(v=>{signal.removeEventListener("abort",abort);resolve(v);},e=>{signal.removeEventListener("abort",abort);reject(e);});});
 }
 function delay(ms){return new Promise(resolve=>W.setTimeout(resolve,ms));}
 async function perform(job){
  readBudget();
  if(state.blockedUntil>stamp()){const e=Error("Public API cooling down until "+new Date(state.blockedUntil).toLocaleTimeString());e.status=429;e.retryAt=state.blockedUntil;throw e;}
  if(D.hidden||(job.requireDemand&&!demand()))throw Error("Network reads paused while widgets are hidden");
  const latest=cached.get(job.path);if(latest&&stamp()-latest.at<job.ttl)return latest.value;
  const fresh=cached.get(job.path);
  if(fresh&&stamp()-fresh.at<job.ttl)return fresh.value;
  const wait=Math.max(0,PACE-(stamp()-lastStart));if(wait)await delay(wait);
  readBudget();if(state.blockedUntil>stamp())throw Error("Public API cooldown is active");
  if(D.hidden||(job.requireDemand&&!demand()))throw Error("Network reads paused while widgets are hidden");
  lastStart=stamp();saveBudget();
  const ctl=new AbortController(),timer=W.setTimeout(()=>ctl.abort(),12000);
  try{
   const r=await W.fetch(API+"/"+job.path,{method:"GET",credentials:"omit",redirect:"error",cache:"default",referrerPolicy:"no-referrer",signal:ctl.signal,headers:{accept:job.kind==="text"?"text/plain":"application/json"}});
   if(!r.ok){
    const e=Error("mempool.space HTTP "+r.status);e.status=r.status;
    if(r.status===429||r.status===503){
     const raw=r.headers?.get?.("Retry-After"),seconds=finite(raw),until=Number.isFinite(seconds)?stamp()+seconds*1000:Date.parse(String(raw||""));
     state.blockedUntil=Math.max(stamp()+60000,Number.isFinite(until)?until:stamp()+60000);saveBudget();notify();
    }else if(r.status===403){state.blockedUntil=Math.max(state.blockedUntil,stamp()+900000);saveBudget();notify();}
    throw e;
   }
   const value=await(job.kind==="text"?r.text():r.json());return accept(job.path,value);
  }finally{W.clearTimeout(timer);}
 }
 async function drain(){
  if(draining)return;draining=true;
  while(queue.length){
   queue.sort((a,b)=>a.priority-b.priority||a.order-b.order);const job=queue.shift();
   try{
    const run=()=>perform(job),locks=W.navigator?.locks;
    const value=locks?.request?await locks.request("zzx-mempool-public-http-v1",run):await run();job.resolve(value);
   }catch(e){if(job.path==="mempool"||job.path==="v1/fees/mempool-blocks")state.lastError=String(e?.message||e);notify();job.reject(e);}
   finally{inflight.delete(job.path);}
  }
  draining=false;
 }
 let order=0;
 function request(value,{kind="json",ttlMs,force=false,signal,priority=10}={}){
  let p;try{p=endpoint(value);}catch(e){return Promise.reject(e);}
  if(signal?.aborted)return Promise.reject(abortError());
  const floor=force?5000:minimumTTL(p),ttl=Math.max(floor,Number.isFinite(ttlMs)?ttlMs:floor),saved=cached.get(p);
  if(saved&&stamp()-saved.at<ttl)return Promise.resolve(saved.value);
  if(inflight.has(p))return waiter(inflight.get(p),signal);
  if(queue.length>=64)return Promise.reject(Error("Public API request queue is full; select fewer transaction details"));
  const task=new Promise((resolve,reject)=>queue.push({path:p,kind,ttl,priority,order:order++,requireDemand:demand(),resolve,reject}));
  inflight.set(p,task);drain();return waiter(task,signal);
 }
 function normalizeTx(raw,index=0){
  if(Array.isArray(raw))raw={txid:raw[0],fee:raw[1],vsize:raw[2],value:raw[3],rate:raw[4],flags:raw[5],time:raw[6]};
  if(!raw||!validId(raw.txid||raw.id))return null;
  const txid=String(raw.txid||raw.id).toLowerCase(),vsize=finite(raw.vsize??raw.vbytes??(finite(raw.weight)>0?Math.ceil(raw.weight/4):NaN));
  const fee=finite(raw.fee??raw.feeSats),rate=finite(raw.rate??raw.feeRate??raw.effectiveFeePerVsize??(vsize>0?fee/vsize:NaN));
  if(!(vsize>0)||!(fee>=0))return null;
  const value=finite(raw.value??raw.valueSats),time=finite(raw.time??raw.firstSeen);
  return {...raw,txid,id:txid,vsize,vbytes:vsize,fee,feeSats:fee,value:value>=0?value:NaN,valueSats:value>=0?value:NaN,
   feeRate:rate,rate,packageFeeRate:rate,effectiveFeePerVsize:rate,firstSeen:Number.isFinite(time)?time:NaN,projectedBlockIndex:0,projectedRank:index};
 }
 function resync(){
  state.projectedComplete=false;state.lastError="Projected transaction stream needs a complete snapshot";notify();
  if(stamp()-lastResync<30000)return;lastResync=stamp();
  disconnect();scheduleConnect(30000);
 }
 function ingest(message){
  if(!message||typeof message!=="object")return;
  const at=stamp(),blocks=message["mempool-blocks"];
  if(Array.isArray(blocks)){try{accept("v1/fees/mempool-blocks",blocks,at);}catch(e){state.lastError=e.message;}}
  if(message.mempool?.count!==undefined){try{accept("mempool",message.mempool,at);}catch(e){state.lastError=e.message;}}
  if(message.fees){try{accept("v1/fees/recommended",message.fees,at);}catch(_){} }
  if(message.conversions?.USD){try{accept("v1/prices",message.conversions,at);}catch(_){} }
  const tip=message.block?.height??(Array.isArray(message.blocks)?message.blocks[0]?.height:undefined);
  if(tip!==undefined){try{accept("blocks/tip/height",height(tip),at);}catch(_){} }
  const p=message["projected-block-transactions"]??message["mempool-block-transactions"];
  if(p){
   const index=Array.isArray(p)?0:finite(p.index??0);if(index!==0)return;
   const full=Array.isArray(p)?p:p.blockTransactions??p.transactions??p.txs;
   const seq=finite(p.sequence);
   if(Array.isArray(full)){
    const next=new Map();for(const raw of full){const row=normalizeTx(raw,next.size);if(row)next.set(row.txid,row);}
    if(full.length&&next.size!==full.length){resync();return;}
    transactions.clear();for(const pair of next)transactions.set(...pair);state.projectedComplete=true;
    state.sequence=Number.isSafeInteger(seq)?seq:null;
   }else{
    if(!state.projectedComplete){resync();return;}
    if(Number.isSafeInteger(seq)&&state.sequence!==null){if(seq<=state.sequence)return;if(seq!==state.sequence+1){resync();return;}}
    const delta=p.delta||p,next=new Map(transactions);
    for(const id of delta.removed||[])next.delete(String(typeof id==="string"?id:id?.txid||id?.id||"").toLowerCase());
    for(const raw of delta.added||[]){const row=normalizeTx(raw,transactions.size);if(row)next.set(row.txid,row);else{resync();return;}}
    for(const raw of delta.changed||[]){
     const changed=Array.isArray(raw)?{txid:raw[0],rate:raw[1],flags:raw[2]}:raw,id=String(changed?.txid||changed?.id||"").toLowerCase();
     const old=next.get(id);if(!old){resync();return;}
     const rate=finite(changed.rate??changed.feeRate??changed.effectiveFeePerVsize??old.rate);
     const row=normalizeTx({...old,...changed,feeRate:rate,packageFeeRate:rate,rate},old.projectedRank);if(row)next.set(id,row);else{resync();return;}
    }
    transactions.clear();for(const pair of next)transactions.set(...pair);
    if(Number.isSafeInteger(seq))state.sequence=seq;
   }
   // Preserve the delivered snapshot order; use package priority for deltas without an explicit new order.
   if(!Array.isArray(full)){
    const sorted=[...transactions.values()].sort((a,b)=>b.packageFeeRate-a.packageFeeRate||a.projectedRank-b.projectedRank||a.txid.localeCompare(b.txid));
    transactions.clear();sorted.forEach((row,i)=>transactions.set(row.txid,{...row,projectedRank:i}));
   }
   fields.transactions=at;state.lastError="";notify();
  }
 }
 function demand(){return roots.size>0||listeners.size>0;}
 function disconnect(){const old=socket;socket=null;tracking=false;state.connected=false;if(old){old.onopen=old.onclose=old.onerror=old.onmessage=null;try{old.close(1000,"Widget session paused");}catch(_){}} }
 function scheduleConnect(ms){W.clearTimeout(retryTimer);retryTimer=0;if(!closed&&!D.hidden&&demand())retryTimer=W.setTimeout(connect,ms);}
 function connect(){
  if(closed||socket||D.hidden||!demand()||typeof W.WebSocket!=="function")return;
  readBudget();if(state.blockedUntil>stamp()){scheduleConnect(state.blockedUntil-stamp());return;}
  let ws;try{ws=new W.WebSocket(WS);}catch(e){state.lastError=e.message;scheduleConnect(retry);retry=Math.min(300000,retry*2);return;}
  socket=ws;
  ws.onopen=()=>{if(socket!==ws)return;state.connected=true;state.projectedComplete=false;state.sequence=null;retry=5000;
   ws.send(JSON.stringify({action:"want",data:["stats","blocks","mempool-blocks"]}));if(projectors.size){ws.send(JSON.stringify({"track-mempool-block":0}));tracking=true;}notify();};
  ws.onmessage=event=>{if(socket!==ws||typeof event.data!=="string"||event.data.length>16000000)return;try{ingest(JSON.parse(event.data));}catch(e){state.lastError="Invalid public stream message";notify();}};
  ws.onerror=()=>{if(socket===ws){state.lastError="Public WebSocket unavailable; using shared REST data";notify();}};
  ws.onclose=event=>{if(socket!==ws)return;socket=null;state.connected=false;state.projectedComplete=false;state.lastError="Public WebSocket disconnected";
   let wait=retry;if(event.code===1008||event.code===1013){wait=Math.max(wait,event.code===1008?300000:60000);state.blockedUntil=Math.max(state.blockedUntil,stamp()+wait);saveBudget();}
   scheduleConnect(wait+Math.floor(Math.random()*1000));retry=Math.min(300000,retry*2);notify();};
 }
 function subscribe(core,fn,{immediate=true,projected=false}={}){
  if(typeof core==="function"){fn=core;core=null;}
  listeners.add(fn);if(projected)projectors.add(fn);if(immediate)fn(current());connect();if(projectors.size&&!tracking&&socket?.readyState===1){socket.send(JSON.stringify({"track-mempool-block":0}));tracking=true;}
  return()=>{listeners.delete(fn);projectors.delete(fn);if(!projectors.size&&tracking&&socket?.readyState===1){socket.send(JSON.stringify({"track-mempool-block":-1}));tracking=false;}if(!demand()){W.clearTimeout(retryTimer);disconnect();}};
 }
 let loading=null;
 async function load(core,force=false){
  connect();if(loading)return ready(loading);
  const jobs=[["mempool",0],["v1/fees/mempool-blocks",1],["v1/fees/recommended",2],["blocks/tip/height",3],["v1/prices",20]];
  loading=Promise.allSettled(jobs.map(([p,priority])=>request(API+"/"+p,{force,priority,kind:p==="blocks/tip/height"?"text":"json"}))).then(()=>{
   const view=current();if(!view.snapshot.mempool&&!view.snapshot.blocks.length&&!view.snapshot.projectedComplete)throw Error(state.lastError||"No public mempool data available");return view;
  }).finally(()=>{loading=null;});
  if(state.mempool||state.blocks.length||state.projectedComplete){loading.catch(()=>{});return current();}
  return ready(loading);
 }
 function ready(task){
  if(state.mempool||state.blocks.length||state.projectedComplete){task.catch(()=>{});return Promise.resolve(current());}
  return new Promise((resolve,reject)=>{const receive=view=>{if(view.snapshot.mempool||view.snapshot.blocks.length||view.snapshot.projectedComplete){listeners.delete(receive);resolve(view);}};listeners.add(receive);task.then(v=>{listeners.delete(receive);resolve(v);},e=>{listeners.delete(receive);reject(e);});});
 }
 class LiveNextBlock{
  constructor(opts={}){this.opts=opts;this.url=WS;this.unsubscribe=null;this.lastUpdate=0;this.lastConnected=null;this.lastComplete=null;this.lastStale=null;this.hadFull=false;}
  start(){this.stop();this.opts.onState?.({state:"connecting",url:WS});this.unsubscribe=subscribe(null,view=>{
   const s=view.snapshot;const received=s.fieldTimes.transactions||0,changed=received!==this.lastUpdate||view.connected!==this.lastConnected||s.projectedComplete!==this.lastComplete||view.stale!==this.lastStale;this.lastUpdate=received;this.lastConnected=view.connected;this.lastComplete=s.projectedComplete;this.lastStale=view.stale;if(s.projectedComplete)this.hadFull=true;
   this.opts.onState?.({state:view.connected&&!view.stale&&s.projectedComplete?"live":view.connected?"connecting":"reconnecting",url:WS,detail:view.error||""});
   if(this.hadFull&&changed)this.opts.onUpdate?.({transactions:s.transactions,candidates:s.blocks,blocks:s.blocks,updatedAt:this.lastUpdate,url:WS,
    complete:s.projectedComplete,connected:view.connected,stale:view.stale||!s.projectedComplete});
  },{projected:true});load().catch(()=>{});return true;}
  stop(){this.unsubscribe?.();this.unsubscribe=null;}
 }
 function guard(root,hooks={}){
  const card=root.matches?.(".btc-card")?root:root.querySelector?.(".btc-card");card?.classList.add("zzx-mempool-uniform");
  root.__zzxPublicGuard?.destroy();let dead=false,active=null,ancestry=[];
  const observer=new MutationObserver(sync);
  function watch(){observer.disconnect();ancestry=[];for(let n=root;n;n=n.parentElement){ancestry.push(n);observer.observe(n,{attributes:true,childList:true,attributeFilter:["hidden","aria-hidden","class","style"]});}}
  function sync(){
   if(dead)return;if(!root.isConnected){destroy();return;}
   const list=[];for(let n=root;n;n=n.parentElement)list.push(n);if(list.some((n,i)=>ancestry[i]!==n)||list.length!==ancestry.length)watch();
   const next=!D.hidden&&!root.closest('[hidden],[aria-hidden="true"]')&&root.getClientRects().length>0&&W.getComputedStyle(root).visibility!=="hidden";
   if(next===active)return;active=next;root.__zzxPublicPaused=!next;
   if(next){roots.add(root);connect();hooks.resume?.();}else{roots.delete(root);hooks.pause?.();if(!demand()){W.clearTimeout(retryTimer);disconnect();}}
  }
  function destroy(){if(dead)return;dead=true;roots.delete(root);observer.disconnect();D.removeEventListener("visibilitychange",sync);W.removeEventListener("resize",sync);hooks.destroy?.();if(!demand()){W.clearTimeout(retryTimer);disconnect();}}
  watch();D.addEventListener("visibilitychange",sync);W.addEventListener("resize",sync);root.__zzxPublicGuard={destroy,sync};sync();return root.__zzxPublicGuard;
 }
 D.addEventListener("visibilitychange",()=>{if(D.hidden){W.clearTimeout(retryTimer);disconnect();}else connect();});
 W.addEventListener("pagehide",()=>{closed=true;W.clearTimeout(retryTimer);disconnect();});
 W.addEventListener("pageshow",()=>{closed=false;connect();});
 async function assetJSON(url){const u=new URL(url,D.baseURI);if(u.origin!==new URL(D.baseURI).origin||!u.pathname.includes("/__partials/widgets/"))throw Error("Invalid widget asset URL");const r=await W.fetch(u.href,{credentials:"same-origin",cache:"default"});if(!r.ok)throw Error("Widget asset HTTP "+r.status);return r.json();}
 W.ZZXMempoolPublic=Object.freeze({__version:1,API,WS,finite,height,current,load,subscribe,request,assetJSON,
  json:(url,opts)=>request(url,opts),text:(url,opts)=>request(url,{...opts,kind:"text"}),apiBases:()=>[API],
  reconnect:()=>{connect();return current();},guard,LiveNextBlock,normalizeTx,
  tip:async(force=false)=>({height:height(await request(API+"/blocks/tip/height",{kind:"text",force,priority:3})),source:API,stale:current().stale}),
  diagnostics:()=>({activeRoots:roots.size,subscribers:listeners.size,queued:queue.length,inflight:inflight.size,connected:state.connected,retryAt:state.blockedUntil,restMinimumSpacingMs:PACE})});
})();
