// __partials/widgets/_shared/zzx-widget-sync.js
// Wall-clock commit bus v2. Providers stage results; all consumers receive
// the same immutable snapshot at each 5-second boundary. No DOM ownership,
// preference persistence or independent price selection belongs here.
(() => {
  'use strict';
  const W = window;
  if (W.ZZXWidgetSync) return;
  const period = 5000, EVENT = 'zzx:widgets:tick';
  const CONFIG = '/__partials/widgets/_shared/widget-sources.json';
  const CONFIG_TTL = 300000, CONFIG_STALE = 3600000, CONFIG_RETRY = 5000;
  const tasks = new Map(), listeners = new Set(), mediaCache = new Map();
  let snapshot = Object.freeze({epoch:0,price:null,data:Object.freeze({})});
  let timer = null, config = null, configAt = 0, configPending = null;
  let configRetryAt = 0, configError = null, mediaGeneration = 0;
  const ownScript = document.currentScript?.src || '';
  const warn = (...args) => console.warn('[ZZX sync]', ...args);
  const errorText = e => String(e?.message || e || 'Request failed');
  const plain = value => value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

  // Clone before freezing: never freeze a provider's own mutable objects.
  // JSON-like records, arrays and primitive values (including BigInt) are supported.
  function immutable(value, seen = new WeakMap()) {
    if (typeof value === 'function' || typeof value === 'symbol') throw Error('Unsupported task value');
    if (value === null || typeof value !== 'object') return value;
    if (seen.has(value)) return seen.get(value);
    if (!Array.isArray(value) && !plain(value)) throw Error('Task values must be plain records or arrays');
    const out = Array.isArray(value) ? new Array(value.length) : {};
    seen.set(value,out);
    for (const key of Object.keys(value)) Object.defineProperty(out,key,{
      value:immutable(value[key],seen), enumerable:true, writable:false, configurable:false
    });
    return Object.freeze(out);
  }
  function prefix(path) {
    const p = String(path ?? '');
    if (!p.startsWith('/') || p.startsWith('//')) return p;
    if (typeof W.ZZXAPI?.url === 'function') return W.ZZXAPI.url(p);
    if (typeof W.ZZXWidgetsCore?.url === 'function') return W.ZZXWidgetsCore.url(p);
    let base = W.ZZX?.PREFIX ?? document.documentElement?.getAttribute('data-zzx-prefix');
    if (base == null && ownScript) {
      const pathname = new URL(ownScript,W.location.href).pathname;
      const i = pathname.lastIndexOf('/__partials/widgets/_shared/zzx-widget-sync.js');
      if (i >= 0) base = pathname.slice(0,i);
    }
    base = String(base || '').trim().replace(/\/+$/,'');
    if (!/^\/(?!\/)[a-z0-9._~%/-]+$/i.test(base) || /(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f|%5c/i.test(base)) base = '';
    return base && p !== base && !p.startsWith(base+'/') && !p.startsWith(base+'?') && !p.startsWith(base+'#') ? base+p : p;
  }
  function safeURL(raw) {
    if (typeof raw !== 'string' || !raw.trim()) throw Error('URL required');
    const u = new URL(raw,W.location.href);
    if (u.username || u.password || !(u.protocol === 'https:' ||
      (u.protocol === 'http:' && W.location.protocol === 'http:' && u.origin === W.location.origin)))
      throw Error('HTTPS or same-origin development URL required');
    return u.href;
  }
  const sourceURL = raw => safeURL(prefix(raw));
  async function json(raw,opts = {}) {
    const target = safeURL(raw), controller = new AbortController();
    const {signal,timeoutMs=12000,...options} = opts || {};
    const timeout = Number(timeoutMs);
    const ms = Number.isFinite(timeout) && timeout > 0 ? Math.min(120000,Math.max(1,Math.floor(timeout))) : 12000;
    const forward = () => controller.abort(signal?.reason ?? new DOMException('Aborted','AbortError'));
    if (signal?.aborted) forward(); else signal?.addEventListener('abort',forward,{once:true});
    const deadline = W.setTimeout(()=>controller.abort(new DOMException('Request timed out','TimeoutError')),ms);
    try {
      if (controller.signal.aborted) throw controller.signal.reason;
      const r = await W.fetch(target,{...options,credentials:'omit',cache:'no-cache',redirect:'error',signal:controller.signal});
      if (!r.ok) { const e = Error('HTTP '+r.status); e.status = r.status; throw e; }
      return await r.json();
    } finally {
      W.clearTimeout(deadline); signal?.removeEventListener('abort',forward);
    }
  }

  function task(key,load,interval=60000) {
    if (typeof key !== 'string' || !key.trim() || typeof load !== 'function' || tasks.has(key)) return false;
    const ms = Number(interval);
    tasks.set(key,{load,interval:Number.isFinite(ms)?Math.min(2147483647,Math.max(period,ms)):60000,
      next:0,busy:false,queued:false,work:null,result:Object.freeze({status:'loading',value:null,at:null})});
    return true;
  }
  function poll(t,now) {
    if (t.busy || now < t.next) return t.work;
    t.busy = true; t.next = now+t.interval;
    const attemptedAt = now;
    t.work = Promise.resolve().then(()=>t.load()).then(value=>{
      if (!t.queued) t.result = Object.freeze({status:'online',value:immutable(value),at:Date.now(),attemptedAt});
    }).catch(e=>{
      if (!t.queued) t.result = Object.freeze({status:t.result.at===null?'offline':'stale',
        value:t.result.value,at:t.result.at,attemptedAt,error:errorText(e)});
    }).finally(()=>{
      t.busy=false; t.work=null;
      if (t.queued) { t.queued=false; t.next=0; poll(t,Date.now()); }
    });
    return t.work;
  }
  function notify(sub,view) {
    if (!sub.root.isConnected) { listeners.delete(sub); return; }
    try { sub.fn(view); } catch(e) { warn(e); }
  }
  function tick() {
    if (timer !== null) W.clearTimeout(timer);
    timer=null;
    try {
      const now = Date.now();
      for (const t of tasks.values()) poll(t,now);
      const data = Object.freeze(Object.fromEntries([...tasks].map(([k,t])=>[k,t.result])));
      let price = null;
      try { const q = W.ZZXPrice?.current?.(); if (q) price=immutable(q); } catch(e) { warn('price snapshot',e); }
      snapshot = Object.freeze({epoch:Math.floor(now/period)*period,price,data});
      for (const sub of [...listeners]) if (listeners.has(sub)) notify(sub,snapshot);
      W.dispatchEvent(new CustomEvent(EVENT,{detail:snapshot}));
    } finally {
      const remainder = ((Date.now()%period)+period)%period;
      timer=W.setTimeout(tick,period-remainder);
    }
  }
  function subscribe(root,fn) {
    if (!root || typeof fn !== 'function' || !root.isConnected) return ()=>{};
    for (const sub of listeners) if (sub.root===root && sub.fn===fn) return ()=>listeners.delete(sub);
    const sub={root,fn}; listeners.add(sub); notify(sub,snapshot);
    return ()=>listeners.delete(sub);
  }

  async function settings(force=false) {
    const now=Date.now();
    if (configPending) return configPending;
    if (!force && config && now-configAt<CONFIG_TTL) return config;
    if (!force && now<configRetryAt) {
      if (config && now-configAt<=CONFIG_STALE) return config;
      throw configError || Error('Source configuration unavailable');
    }
    configPending = (async()=>{
      try {
        const value = await json(sourceURL(CONFIG));
        if (!plain(value) || (value.feeds!=null&&!plain(value.feeds)) ||
          (value.mediaSources!=null&&!Array.isArray(value.mediaSources))) throw Error('Invalid widget source configuration');
        config=immutable(value); configAt=Date.now(); configRetryAt=0; configError=null;
        return config;
      } catch(e) {
        configError=e; configRetryAt=Date.now()+CONFIG_RETRY;
        if (config && Date.now()-configAt<=CONFIG_STALE) return config;
        throw e;
      }
    })().finally(()=>{configPending=null;});
    return configPending;
  }
  function feed(id,defaultURL=null,interval=60000) {
    return task(id,async()=>{
      let c;
      try { c=await settings(); } catch(e) { if (!defaultURL) throw e; }
      const configured=c?.feeds && Object.hasOwn(c.feeds,id) ? c.feeds[id] : null;
      const raw=configured || defaultURL;
      if (!raw) throw Error('Source not configured');
      return json(sourceURL(raw));
    },interval);
  }

  async function mapLimit(rows,limit,fn) {
    const out=new Array(rows.length); let cursor=0;
    await Promise.all(Array.from({length:Math.min(limit,rows.length)},async()=>{
      for (;;) { const i=cursor++; if(i>=rows.length)return; out[i]=await fn(rows[i]); }
    }));
    return out;
  }
  function mediaItem(item,manifest) {
    if (!plain(item) || typeof item.url!=='string' || !item.url.trim() || typeof item.collection!=='string') return null;
    try { return {...item,url:safeURL(new URL(item.url,manifest).href)}; } catch(_) { return null; }
  }
  function media() {
    return task('media',async()=>{
      const generation=mediaGeneration;
      const c=await settings(), sources=c.mediaSources || [];
      if (!sources.length) throw Error('No media sources configured');
      const now=Date.now(), pending=new Map(), active=new Set();
      for(const s of sources) { try { active.add(sourceURL(s?.manifest)); } catch(_){} }
      for(const key of mediaCache.keys()) if(!active.has(key))mediaCache.delete(key);
      const states=await mapLimit(sources,4,async s=>{
        const name=String(s?.name||s?.manifest||'Unnamed source');
        try {
          const url=sourceURL(s?.manifest); let old=mediaCache.get(url);
          if(s.health) { const h=await json(sourceURL(s.health)); if(h?.status!=='online')throw Error('Health endpoint reports offline'); }
          const ttl=s.health?86400000:30000;
          if(!old || now-old.at>=ttl) {
            if(!pending.has(url)) pending.set(url,(async()=>{
              const m=await json(url);
              if(!Array.isArray(m?.items))throw Error('Invalid media catalog');
              const items=immutable(m.items.map(x=>mediaItem(x,url)).filter(Boolean));
              const entry={items,at:Date.now()};
              if(generation===mediaGeneration){
                mediaCache.delete(url);mediaCache.set(url,entry);
                while(mediaCache.size>64)mediaCache.delete(mediaCache.keys().next().value);
              }
              return entry;
            })());
            old=await pending.get(url);
          }
          return {name,status:'online',items:old.items,at:old.at};
        } catch(e) { return {name,status:'offline',error:errorText(e),items:[]}; }
      });
      return {sources:states,items:states.flatMap(s=>s.items),online:states.some(s=>s.status==='online')};
    },30000);
  }
  function refresh(key) {
    const t=tasks.get(key); if(!t)return false;
    if(key==='media'){ mediaGeneration++;mediaCache.clear(); }
    if(t.busy){t.queued=true;return true;}
    t.next=0;poll(t,Date.now());return true;
  }
  W.ZZXWidgetSync=Object.freeze({__version:2,EVENT,task,feed,media,subscribe,refresh,
    current:()=>snapshot,settings,json,safeURL,prefix,period});
  tick();
})();
