/* Shared wall-clock commit bus. Providers stage results; widgets render one immutable view per tick. */
(()=>{
'use strict'; if(window.ZZXWidgetSync)return;
const W=window, tasks=new Map(), listeners=new Set(), period=5000;
let snapshot=Object.freeze({epoch:0,price:null,data:{}}), timer;
const prefix=p=>W.ZZXWidgetsCore?.url(p)||p;
function safeURL(raw){const u=new URL(raw,location.href);if(u.username||u.password||!(u.protocol==='https:'||(u.protocol==='http:'&&location.protocol==='http:'&&u.origin===location.origin)))throw Error('HTTPS or same-origin development URL required');return u.href;}
async function json(raw,opts={}){const u=safeURL(raw);const r=await fetch(u,{...opts,credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
function task(key,load,interval=60000){if(tasks.has(key))return;tasks.set(key,{load,interval,next:0,busy:false,result:{status:'loading',value:null,at:null}});}
function poll(t,now){if(t.busy||now<t.next)return;t.busy=true;t.next=now+t.interval;Promise.resolve().then(t.load).then(value=>{t.result=Object.freeze({status:'online',value,at:Date.now()});}).catch(e=>{t.result=Object.freeze({status:t.result.value===null?'offline':'stale',value:t.result.value,at:t.result.at,error:String(e.message||e)});}).finally(()=>{t.busy=false;});}
function tick(){const now=Date.now();for(const t of tasks.values())poll(t,now);const data=Object.freeze(Object.fromEntries([...tasks].map(([k,t])=>[k,t.result])));let price=null;try{const q=W.ZZXPrice?.current?.();if(q)price=Object.freeze({...q});}catch(_){}snapshot=Object.freeze({epoch:Math.floor(now/period)*period,price,data});for(const sub of listeners){if(!sub.root.isConnected){listeners.delete(sub);continue;}try{sub.fn(snapshot);}catch(e){console.warn('[ZZX sync]',e);}}W.dispatchEvent(new CustomEvent('zzx:widgets:tick',{detail:snapshot}));clearTimeout(timer);timer=setTimeout(tick,period-Date.now()%period);}
function subscribe(root,fn){const sub={root,fn};listeners.add(sub);fn(snapshot);return()=>listeners.delete(sub);}
const configPromise=()=>json(prefix('/__partials/widgets/_shared/widget-sources.json'));
let config;async function settings(){if(!config)config=configPromise().catch(e=>{config=null;throw e;});return config;}
function feed(id,defaultURL=null,interval=60000){task(id,async()=>{const c=await settings();const raw=c.feeds?.[id]||defaultURL;if(!raw)throw Error('Source not configured');return json(raw.startsWith('/')?prefix(raw):raw);},interval);}
const mediaCache=new Map();
function media(){
 const cached=mediaCache;
 task('media',async()=>{const c=await settings();const sources=c.mediaSources||[];if(!sources.length)throw Error('No media sources configured');const now=Date.now();const states=await Promise.all(sources.map(async s=>{try{const url=safeURL(s.manifest);let old=cached.get(url);if(s.health){const h=await json(s.health);if(h.status!=='online')throw Error('Health endpoint reports offline');}if(!old||!s.health||now-old.at>=86400000){const m=await json(url);if(!Array.isArray(m.items))throw Error('Invalid media catalog');const items=m.items.filter(x=>x&&typeof x.url==='string'&&typeof x.collection==='string').map(x=>({...x,url:safeURL(new URL(x.url,url).href)}));old={items,at:now};cached.set(url,old);}return {name:s.name,status:'online',items:old.items};}catch(e){return {name:s.name,status:'offline',error:e.message,items:[]};}}));return {sources:states,items:states.flatMap(s=>s.items),online:states.some(s=>s.status==='online')};},30000);
}

function refresh(key){if(key==='media')mediaCache.clear();const t=tasks.get(key);if(t){t.next=0;poll(t,Date.now());}}
W.ZZXWidgetSync=Object.freeze({task,feed,media,subscribe,refresh,current:()=>snapshot,settings,json,safeURL,prefix,period});tick();
})();
